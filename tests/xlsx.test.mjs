import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('xlsx primitives: crc32, colIndexToLetter, sanitizeSheetName, and escapeXml handle edge cases', () => {
  const xlsx = require('../js/xlsx.js');

  const vec = new Uint8Array(Array.from('123456789', c => c.charCodeAt(0)));
  assert.equal(xlsx.crc32(vec), 0xcbf43926, 'CRC32 must match standard IEEE-802.3 vector');

  assert.equal(xlsx.colIndexToLetter(0), 'A');
  assert.equal(xlsx.colIndexToLetter(25), 'Z');
  assert.equal(xlsx.colIndexToLetter(26), 'AA');
  assert.equal(xlsx.colIndexToLetter(27), 'AB');

  const used = new Set();
  const s1 = xlsx.sanitizeSheetName('Daftar: Nilai / [2026]*?\\ Sangat Panjang Sekali', used);
  assert.ok(s1.length <= 31, `Sheet name exceeded 31 chars: ${s1}`);
  assert.equal(/[:\\/?*\[\]]/.test(s1), false, `Illegal Excel sheet chars remained: ${s1}`);
  const s2 = xlsx.sanitizeSheetName('Daftar: Nilai / [2026]*?\\ Sangat Panjang Sekali', used);
  assert.notEqual(s1.toLowerCase(), s2.toLowerCase(), 'Duplicate sheet names must be deduplicated');

  const cleaned = xlsx.escapeXml('A & B <tag> "q" \'s\'\x00\x0B\x1F');
  assert.equal(cleaned, 'A &amp; B &lt;tag&gt; &quot;q&quot; &apos;s&apos;');
});

test('buildWorkbookBytes and buildExamWorkbookBytes produce valid multi-sheet OOXML .xlsx verified by Python zipfile + ElementTree', () => {
  const xlsx = require('../js/xlsx.js');
  const store = require('../js/store.js');

  const sample = store.createSampleState();
  const bioExam = store.getActiveExam(sample);
  // Inject edge-case characters & formula injection payload into a cloned exam
  const testExam = JSON.parse(JSON.stringify(bioExam));
  testExam.answerKey.packetMode = 'ab';
  testExam.answerKey.packetB = JSON.parse(JSON.stringify({
    pgKeys: testExam.answerKey.pgKeys,
    pgKompleksKeys: [],
    benarSalahKeys: [],
    menjodohkanKeys: [],
    isianSingkatKeys: [],
    essayKeys: testExam.answerKey.essayKeys
  }));
  testExam.sheets[0].studentName = '=HYPERLINK("http://evil") & Budi\x00';
  testExam.sheets[0].packet = 'A';
  testExam.sheets[1].packet = 'B';

  const bytes = xlsx.buildExamWorkbookBytes(testExam);
  assert.ok(bytes instanceof Uint8Array);
  assert.ok(bytes.length > 500);
  // ZIP Local File Header signature PK\x03\x04
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
  assert.equal(bytes[2], 0x03);
  assert.equal(bytes[3], 0x04);

  // Also test raw negative numeric values stay native numeric <v>-0.5</v> and not formula-guarded strings
  const rawBook = xlsx.buildWorkbookBytes([
    {
      name: 'Tes Angka',
      rows: [
        ['Label', 'Nilai D', 'Rumus'],
        ['Terbalik', -0.5, '=SUM(A1:A2)'],
        ['Negatif Teks', 0, '-2+3']
      ]
    }
  ]);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sikoreksi-xlsx-'));
  try {
    const examFile = path.join(tmpDir, 'exam.xlsx');
    const rawFile = path.join(tmpDir, 'raw.xlsx');
    fs.writeFileSync(examFile, bytes);
    fs.writeFileSync(rawFile, rawBook);

    const pyCheck = `
import sys, zipfile, xml.etree.ElementTree as ET, json
def inspect(p):
    with zipfile.ZipFile(p, 'r') as zf:
        bad = zf.testzip()
        assert bad is None, f'Corrupt zip entry: {bad}'
        names = zf.namelist()
        xml_texts = {}
        for n in names:
            raw = zf.read(n).decode('utf-8')
            ET.fromstring(raw)
            xml_texts[n] = raw
        return {'names': names, 'xml': xml_texts}
out = {'exam': inspect(sys.argv[1]), 'raw': inspect(sys.argv[2])}
print(json.dumps(out))
`;
    const parsed = JSON.parse(execFileSync('python', ['-c', pyCheck, examFile, rawFile], { encoding: 'utf8' }));
    assert.ok(parsed.exam.names.includes('[Content_Types].xml'));
    assert.ok(parsed.exam.names.includes('xl/workbook.xml'));
    assert.ok(parsed.exam.names.includes('xl/worksheets/sheet1.xml'));
    assert.ok(parsed.exam.names.includes('xl/worksheets/sheet2.xml'));
    assert.ok(parsed.exam.names.includes('xl/worksheets/sheet3.xml'));

    const wbXml = parsed.exam.xml['xl/workbook.xml'];
    assert.ok(wbXml.includes('Daftar Nilai'));
    assert.ok(wbXml.includes('Analisis Butir'));
    assert.ok(wbXml.includes('Ketuntasan TP-KD'));

    const s1Xml = parsed.exam.xml['xl/worksheets/sheet1.xml'];
    assert.ok(s1Xml.includes('&apos;=HYPERLINK'), 'Formula injection in studentName must be guarded');
    assert.ok(s1Xml.includes('Paket'), 'Multi-packet exam must include Paket column');
    assert.ok(s1Xml.includes('Rata-Rata Kelas'), 'Daftar Nilai sheet must include class average summary row');

    const s3Xml = parsed.exam.xml['xl/worksheets/sheet3.xml'];
    assert.ok(s3Xml.includes('TP 1 - Struktur Pembuluh'), 'Ketuntasan TP-KD sheet must include TP groups');

    const rawS1 = parsed.raw.xml['xl/worksheets/sheet1.xml'];
    assert.ok(rawS1.includes('<v>-0.5</v>'), 'Negative finite numbers must stay native numeric cells');
    assert.ok(rawS1.includes('&apos;=SUM(A1:A2)'), 'Formula string must be prefixed with apostrophe');
    assert.ok(rawS1.includes('&apos;-2+3'), 'Leading minus payload string must be prefixed with apostrophe');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // Untagged exam gracefully populates Sheet 3 with info row
  const noTpExam = JSON.parse(JSON.stringify(bioExam));
  noTpExam.answerKey.pgKeys.forEach(k => { k.tpTag = ''; });
  noTpExam.answerKey.essayKeys.forEach(k => { k.tpTag = ''; });
  const noTpBytes = xlsx.buildExamWorkbookBytes(noTpExam);
  assert.ok(noTpBytes instanceof Uint8Array && noTpBytes.length > 500);
});

test('v3 Phase 3 review regression: sanitizeSheetName strips control chars before dedup, avoids trailing apostrophe, and never splits surrogates', () => {
  const xlsx = require('../js/xlsx.js');

  // 1. Control chars stripped BEFORE dedup so xl/workbook.xml never gets duplicate sheet names
  const used = new Set();
  const n1 = xlsx.sanitizeSheetName('Sheet\x00One', used);
  const n2 = xlsx.sanitizeSheetName('SheetOne', used);
  assert.equal(n1, 'SheetOne');
  assert.notEqual(n1.toLowerCase(), n2.toLowerCase(), 'Control chars must be stripped prior to sheet-name deduplication');

  const wbBytes = xlsx.buildWorkbookBytes([
    { name: 'Sheet\x00One', rows: [['A']] },
    { name: 'SheetOne', rows: [['B']] }
  ]);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sikoreksi-xlsx-reg-'));
  try {
    const f = path.join(tmpDir, 'dedup.xlsx');
    fs.writeFileSync(f, wbBytes);
    const pyNames = `
import sys, zipfile, xml.etree.ElementTree as ET, json
with zipfile.ZipFile(sys.argv[1], 'r') as zf:
    assert zf.testzip() is None
    root = ET.fromstring(zf.read('xl/workbook.xml').decode('utf-8'))
    ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
    names = [el.attrib['name'] for el in root.findall('.//m:sheet', ns)]
print(json.dumps(names))
`;
    const sheetNames = JSON.parse(execFileSync('python', ['-c', pyNames, f], { encoding: 'utf8' }));
    assert.equal(sheetNames.length, 2);
    assert.equal(new Set(sheetNames.map(s => s.toLowerCase())).size, 2, `Duplicate sheet names in xl/workbook.xml: ${JSON.stringify(sheetNames)}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 2. Trailing apostrophe after 31-char slice must be stripped
  const apos = xlsx.sanitizeSheetName("'" + 'A'.repeat(30) + "'BBB");
  assert.ok(apos.length <= 31, `Expected <= 31 chars, got ${apos.length}`);
  assert.equal(apos.startsWith("'"), false, `Sheet name must not start with apostrophe: ${apos}`);
  assert.equal(apos.endsWith("'"), false, `Sheet name must not end with apostrophe: ${apos}`);

  // 3. Emoji surrogate pair at 31-code-unit boundary must never be split into a lone surrogate
  const emoji = xlsx.sanitizeSheetName('A'.repeat(30) + '🎉');
  assert.ok(emoji.length <= 31, `Expected <= 31 code units, got ${emoji.length}`);
  assert.equal(/[\uD800-\uDFFF]/.test(emoji), false, 'Must not emit lone UTF-16 surrogate in sheet name');
});

test('v3.5 minor polish: buildExamWorkbookBytes labels active packetFilter on Sheets 2-3 and guards non-finite stats', () => {
  const xlsx = require('../js/xlsx.js');
  const store = require('../js/store.js');
  const sample = store.createSampleState();
  const exam = JSON.parse(JSON.stringify(store.getActiveExam(sample)));
  exam.answerKey.packetMode = 'ab';
  exam.answerKey.packetB = JSON.parse(JSON.stringify({
    pgKeys: exam.answerKey.pgKeys,
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [],
    essayKeys: exam.answerKey.essayKeys
  }));
  exam.sheets[0].packet = 'A';
  exam.sheets[0].stats.pgScore = 'corrupt';
  exam.sheets[0].stats.finalGrade = 'NaN_val';
  exam.sheets[1].packet = 'B';

  const bytes = xlsx.buildExamWorkbookBytes(exam, { packetFilter: 'A' });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sikoreksi-xlsx-min-'));
  try {
    const f = path.join(tmpDir, 'pkt.xlsx');
    fs.writeFileSync(f, bytes);
    const py = `
import sys, zipfile, json
with zipfile.ZipFile(sys.argv[1], 'r') as zf:
    assert zf.testzip() is None
    print(json.dumps({
      's1': zf.read('xl/worksheets/sheet1.xml').decode('utf-8'),
      's2': zf.read('xl/worksheets/sheet2.xml').decode('utf-8'),
      's3': zf.read('xl/worksheets/sheet3.xml').decode('utf-8')
    }))
`;
    const out = JSON.parse(execFileSync('python', ['-c', py, f], { encoding: 'utf8' }));
    assert.equal(out.s1.includes('NaN'), false, 'Sheet 1 must never emit NaN on malformed stats');
    assert.ok(out.s2.includes('Filter Paket: Paket A'), 'Sheet 2 must label active packetFilter');
    assert.ok(out.s3.includes('Filter Paket: Paket A'), 'Sheet 3 must label active packetFilter');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
