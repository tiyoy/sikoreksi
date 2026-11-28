(function (global) {
  'use strict';

  const XML_DECL = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const NS_CONTENT_TYPES = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const NS_PKG_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const NS_DOC_RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS_MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

  const CRC_TABLE = (() => {
    const tbl = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[i] = c >>> 0;
    }
    return tbl;
  })();

  function getDeps() {
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      return { scoring: require('./scoring.js') };
    }
    const ns = (global && global.SIKOREKSI) || {};
    return { scoring: ns.scoring };
  }

  function resolveExam(stateOrExam) {
    if (!stateOrExam || typeof stateOrExam !== 'object') {
      return { examInfo: {}, answerKey: {}, sheets: [] };
    }
    if (Array.isArray(stateOrExam.exams) && stateOrExam.exams.length > 0) {
      const found = stateOrExam.exams.find(ex => ex && ex.id === stateOrExam.activeExamId);
      return found || stateOrExam.exams[0];
    }
    return stateOrExam;
  }

  function utf8Bytes(str) {
    const s = String(str == null ? '' : str);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(s);
    }
    const out = [];
    for (let i = 0; i < s.length; i++) {
      let cp = s.charCodeAt(i);
      if (cp < 0x80) {
        out.push(cp);
      } else if (cp < 0x800) {
        out.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
      } else if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < s.length) {
        const next = s.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          i++;
          cp = 0x10000 + (((cp & 0x3ff) << 10) | (next & 0x3ff));
          out.push(
            0xf0 | (cp >> 18),
            0x80 | ((cp >> 12) & 0x3f),
            0x80 | ((cp >> 6) & 0x3f),
            0x80 | (cp & 0x3f)
          );
        } else {
          out.push(0xef, 0xbf, 0xbd);
        }
      } else {
        out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      }
    }
    return new Uint8Array(out);
  }

  function crc32(bytes) {
    const arr = bytes instanceof Uint8Array ? bytes : utf8Bytes(bytes);
    let c = 0xffffffff;
    for (let i = 0; i < arr.length; i++) {
      c = CRC_TABLE[(c ^ arr[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function writeU16(view, offset, val) {
    view.setUint16(offset, val & 0xffff, true);
  }

  function writeU32(view, offset, val) {
    view.setUint32(offset, val >>> 0, true);
  }

  function buildZipArchive(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const prepared = list.map(entry => {
      const nameBytes = utf8Bytes(entry.name);
      const dataBytes = entry.data instanceof Uint8Array ? entry.data : utf8Bytes(entry.data);
      return {
        nameBytes,
        dataBytes,
        crc: crc32(dataBytes)
      };
    });

    let localSize = 0;
    let cdSize = 0;
    prepared.forEach(p => {
      localSize += 30 + p.nameBytes.length + p.dataBytes.length;
      cdSize += 46 + p.nameBytes.length;
    });

    const totalSize = localSize + cdSize + 22;
    const buf = new Uint8Array(totalSize);
    const view = new DataView(buf.buffer);

    const dosTime = 0x0000;
    const dosDate = 0x5d7b; // 2026-11-27
    const offsets = [];
    let pos = 0;

    // 1. Local File Headers + Uncompressed Data (Method 0 = Store)
    prepared.forEach(p => {
      offsets.push(pos);
      writeU32(view, pos, 0x04034b50);
      writeU16(view, pos + 4, 20);
      writeU16(view, pos + 6, 0x0800); // UTF-8 filename flag
      writeU16(view, pos + 8, 0);      // Store (no compression)
      writeU16(view, pos + 10, dosTime);
      writeU16(view, pos + 12, dosDate);
      writeU32(view, pos + 14, p.crc);
      writeU32(view, pos + 18, p.dataBytes.length);
      writeU32(view, pos + 22, p.dataBytes.length);
      writeU16(view, pos + 26, p.nameBytes.length);
      writeU16(view, pos + 28, 0);
      buf.set(p.nameBytes, pos + 30);
      pos += 30 + p.nameBytes.length;
      buf.set(p.dataBytes, pos);
      pos += p.dataBytes.length;
    });

    // 2. Central Directory Headers
    const cdOffset = pos;
    prepared.forEach((p, idx) => {
      writeU32(view, pos, 0x02014b50);
      writeU16(view, pos + 4, 20);
      writeU16(view, pos + 6, 20);
      writeU16(view, pos + 8, 0x0800);
      writeU16(view, pos + 10, 0);
      writeU16(view, pos + 12, dosTime);
      writeU16(view, pos + 14, dosDate);
      writeU32(view, pos + 16, p.crc);
      writeU32(view, pos + 20, p.dataBytes.length);
      writeU32(view, pos + 24, p.dataBytes.length);
      writeU16(view, pos + 28, p.nameBytes.length);
      writeU16(view, pos + 30, 0);
      writeU16(view, pos + 32, 0);
      writeU16(view, pos + 34, 0);
      writeU16(view, pos + 36, 0);
      writeU32(view, pos + 38, 0);
      writeU32(view, pos + 42, offsets[idx]);
      buf.set(p.nameBytes, pos + 46);
      pos += 46 + p.nameBytes.length;
    });

    // 3. End of Central Directory Record
    writeU32(view, pos, 0x06054b50);
    writeU16(view, pos + 4, 0);
    writeU16(view, pos + 6, 0);
    writeU16(view, pos + 8, prepared.length);
    writeU16(view, pos + 10, prepared.length);
    writeU32(view, pos + 12, cdSize);
    writeU32(view, pos + 16, cdOffset);
    writeU16(view, pos + 20, 0);

    return buf;
  }

  function escapeXml(value) {
    // Strip illegal XML 1.0 control characters before escaping entities
    return String(value == null ? '' : value)
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function guardSpreadsheetFormula(str) {
    const s = String(str == null ? '' : str);
    if (/^[\t\r ]*[=+@]|^[\t\r ]*-(?!$)|^[\t\r]/.test(s)) {
      return "'" + s;
    }
    return s;
  }

  function sliceWithoutBrokenSurrogate(str, maxCodeUnits) {
    let out = '';
    for (const cp of Array.from(str)) {
      if (out.length + cp.length > maxCodeUnits) break;
      out += cp;
    }
    return out;
  }

  function sanitizeSheetName(name, usedLowerSet) {
    const used = usedLowerSet instanceof Set ? usedLowerSet : new Set();
    const cleanBoundary = str => {
      const cleaned = String(str || '').trim().replace(/^'+|'+$/g, '').trim();
      return cleaned || 'Sheet';
    };
    let base = String(name || '')
      .replace(/[\u0000-\u001F\u007F\uFFFE\uFFFF]/g, '')
      .replace(/[:\\/?*\[\]]/g, ' ')
      .replace(/\s+/g, ' ');
    base = cleanBoundary(base);
    base = cleanBoundary(sliceWithoutBrokenSurrogate(base, 31));

    let candidate = base;
    let suffix = 2;
    while (used.has(candidate.toLowerCase())) {
      const tag = ` (${suffix++})`;
      const prefixMax = Math.max(1, 31 - tag.length);
      const prefix = cleanBoundary(sliceWithoutBrokenSurrogate(base, prefixMax));
      candidate = prefix + tag;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  }

  function colIndexToLetter(idx) {
    let n = Math.max(0, parseInt(idx, 10) || 0);
    let out = '';
    while (n >= 0) {
      out = String.fromCharCode((n % 26) + 65) + out;
      n = Math.floor(n / 26) - 1;
    }
    return out;
  }

  function buildWorksheetXml(rows) {
    const safeRows = Array.isArray(rows) ? rows : [];
    const colWidths = [];

    safeRows.forEach(row => {
      if (!Array.isArray(row)) return;
      row.forEach((cell, cIdx) => {
        const len = String(cell == null ? '' : cell).length;
        if (!colWidths[cIdx] || len > colWidths[cIdx]) colWidths[cIdx] = len;
      });
    });

    const colsXml = colWidths.length > 0
      ? '<cols>' + colWidths.map((maxLen, i) => {
          const w = Math.max(10, Math.min(44, maxLen + 3));
          return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
        }).join('') + '</cols>'
      : '';

    const rowsXml = safeRows.map((row, rIdx) => {
      const rowNum = rIdx + 1;
      const isHeader = rIdx === 0;
      const styleAttr = isHeader ? ' s="1"' : '';
      const cells = (Array.isArray(row) ? row : []).map((val, cIdx) => {
        const ref = `${colIndexToLetter(cIdx)}${rowNum}`;
        if (val === null || val === undefined || val === '') {
          return `<c r="${ref}"${styleAttr}/>`;
        }
        if (typeof val === 'number' && Number.isFinite(val)) {
          const cleanNum = Object.is(val, -0) ? 0 : val;
          return `<c r="${ref}"${styleAttr}><v>${cleanNum}</v></c>`;
        }
        if (typeof val === 'boolean') {
          return `<c r="${ref}" t="b"${styleAttr}><v>${val ? 1 : 0}</v></c>`;
        }
        const safeStr = escapeXml(guardSpreadsheetFormula(String(val)));
        return `<c r="${ref}" t="inlineStr"${styleAttr}><is><t xml:space="preserve">${safeStr}</t></is></c>`;
      }).join('');
      return `<row r="${rowNum}">${cells}</row>`;
    }).join('');

    return `${XML_DECL}<worksheet xmlns="${NS_MAIN}">${colsXml}<sheetData>${rowsXml}</sheetData></worksheet>`;
  }

  function buildStylesXml() {
    return `${XML_DECL}<styleSheet xmlns="${NS_MAIN}">` +
      '<fonts count="2">' +
        '<font><sz val="11"/><color rgb="FF0F172A"/><name val="Calibri"/></font>' +
        '<font><b/><sz val="11"/><color rgb="FF0A192F"/><name val="Calibri"/></font>' +
      '</fonts>' +
      '<fills count="3">' +
        '<fill><patternFill patternType="none"/></fill>' +
        '<fill><patternFill patternType="gray125"/></fill>' +
        '<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/><bgColor indexed="64"/></patternFill></fill>' +
      '</fills>' +
      '<borders count="2">' +
        '<border><left/><right/><top/><bottom/><diagonal/></border>' +
        '<border>' +
          '<left style="thin"><color rgb="FFCBD5E1"/></left>' +
          '<right style="thin"><color rgb="FFCBD5E1"/></right>' +
          '<top style="thin"><color rgb="FFCBD5E1"/></top>' +
          '<bottom style="thin"><color rgb="FF94A3B8"/></bottom>' +
          '<diagonal/>' +
        '</border>' +
      '</borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="2">' +
        '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
        '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
      '</cellXfs>' +
    '</styleSheet>';
  }

  function buildWorkbookBytes(sheets) {
    const rawSheets = Array.isArray(sheets) && sheets.length > 0
      ? sheets
      : [{ name: 'Sheet1', rows: [['Kosong']] }];
    const usedNames = new Set();
    const cleanSheets = rawSheets.map(s => ({
      name: sanitizeSheetName(s && s.name, usedNames),
      rows: Array.isArray(s && s.rows) ? s.rows : []
    }));

    const contentTypes = `${XML_DECL}<Types xmlns="${NS_CONTENT_TYPES}">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      cleanSheets.map((_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
      ).join('') +
      '</Types>';

    const rootRels = `${XML_DECL}<Relationships xmlns="${NS_PKG_RELS}">` +
      `<Relationship Id="rId1" Type="${NS_DOC_RELS}/officeDocument" Target="xl/workbook.xml"/>` +
      '</Relationships>';

    const workbookXml = `${XML_DECL}<workbook xmlns="${NS_MAIN}" xmlns:r="${NS_DOC_RELS}"><sheets>` +
      cleanSheets.map((s, i) => `<sheet name="${escapeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
      '</sheets></workbook>';

    const wbRels = `${XML_DECL}<Relationships xmlns="${NS_PKG_RELS}">` +
      cleanSheets.map((_, i) =>
        `<Relationship Id="rId${i + 1}" Type="${NS_DOC_RELS}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
      ).join('') +
      `<Relationship Id="rId${cleanSheets.length + 1}" Type="${NS_DOC_RELS}/styles" Target="styles.xml"/>` +
      '</Relationships>';

    const entries = [
      { name: '[Content_Types].xml', data: utf8Bytes(contentTypes) },
      { name: '_rels/.rels', data: utf8Bytes(rootRels) },
      { name: 'xl/workbook.xml', data: utf8Bytes(workbookXml) },
      { name: 'xl/_rels/workbook.xml.rels', data: utf8Bytes(wbRels) },
      { name: 'xl/styles.xml', data: utf8Bytes(buildStylesXml()) }
    ];

    cleanSheets.forEach((s, i) => {
      entries.push({
        name: `xl/worksheets/sheet${i + 1}.xml`,
        data: utf8Bytes(buildWorksheetXml(s.rows))
      });
    });

    return buildZipArchive(entries);
  }

  function buildExamWorkbookBytes(stateOrExam, options) {
    const { scoring } = getDeps();
    const opts = (options && typeof options === 'object') ? options : {};
    const exam = resolveExam(stateOrExam);
    const answerKey = exam.answerKey || { kktp: 75, pgKeys: [], essayKeys: [] };
    const sheets = Array.isArray(exam.sheets) ? exam.sheets : [];
    const verified = sheets.filter(s => s && s.verified);
    const rawKktp = parseFloat(answerKey.kktp);
    const kktp = Number.isFinite(rawKktp) ? rawKktp : 75;
    const isMultiPacket = answerKey.packetMode === 'ab';
    const packetFilter = (opts.packetFilter === 'A' || opts.packetFilter === 'B') ? opts.packetFilter : 'ALL';

    // Sheet 1: Daftar Nilai
    const gradesHeader = isMultiPacket
      ? ['No', 'Nama Siswa', 'No Peserta', 'Kelas', 'Paket', 'Benar Obj', 'Salah Obj', 'Kosong Obj', 'Skor PG', 'Skor PGK', 'Skor B/S', 'Skor Jodoh', 'Skor Isian', 'Skor Essay', 'Total Skor', 'Nilai Akhir', 'Status']
      : ['No', 'Nama Siswa', 'No Peserta', 'Kelas', 'Benar Obj', 'Salah Obj', 'Kosong Obj', 'Skor PG', 'Skor PGK', 'Skor B/S', 'Skor Jodoh', 'Skor Isian', 'Skor Essay', 'Total Skor', 'Nilai Akhir', 'Status'];

    const gradesRows = [gradesHeader];
    let sumGrade = 0;
    let sumTotal = 0;
    let passCount = 0;

    const finiteNum = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : 0;
    };

    verified.forEach((s, i) => {
      const st = s.stats || {};
      const finalGrade = Number(finiteNum(st.finalGrade).toFixed(1));
      const totalScore = Number(finiteNum(st.totalScore).toFixed(2));
      const pass = finalGrade >= kktp;
      sumGrade += finalGrade;
      sumTotal += totalScore;
      if (pass) passCount++;

      const row = [
        i + 1,
        s.studentName || '',
        s.studentNumber || '-',
        s.studentClass || '-'
      ];
      if (isMultiPacket) row.push(s.packet === 'B' ? 'B' : 'A');
      row.push(
        finiteNum(st.correct),
        finiteNum(st.wrong),
        finiteNum(st.empty),
        finiteNum(st.pgScore),
        finiteNum(st.pgKompleksScore),
        finiteNum(st.benarSalahScore),
        finiteNum(st.menjodohkanScore),
        finiteNum(st.isianSingkatScore),
        finiteNum(st.essayScore),
        totalScore,
        finalGrade,
        pass ? 'Tuntas' : 'Belum Tuntas'
      );
      gradesRows.push(row);
    });

    if (verified.length > 0) {
      const avgGrade = Number((sumGrade / verified.length).toFixed(1));
      const avgTotal = Number((sumTotal / verified.length).toFixed(2));
      const passPct = Math.round((passCount / verified.length) * 100);
      const summaryRow = ['', 'Rata-Rata Kelas', '', ''];
      if (isMultiPacket) summaryRow.push('');
      summaryRow.push('', '', '', '', '', '', '', '', '', avgTotal, avgGrade, `${passCount}/${verified.length} Tuntas (${passPct}%)`);
      gradesRows.push(summaryRow);
    } else {
      gradesRows.push(['Belum ada data nilai siswa terverifikasi.']);
    }

    // Sheet 2: Analisis Butir
    const analysis = scoring
      ? scoring.computeItemAnalysis(sheets, answerKey, { packetFilter })
      : { items: [], sampleSize: 0, tpMastery: { groups: [] } };

    const analysisHeader = ['Butir Soal', 'TP / KD', 'Kunci', 'Benar', 'Salah', '% Benar', 'Kesukaran', 'Daya Pembeda (D)', 'Kategori Daya Pembeda', 'Distribusi Pengecoh'];
    const analysisRows = [analysisHeader];
    if (analysis.items.length > 0) {
      analysis.items.forEach(it => {
        let distText = '-';
        if (it.distractors) {
          if (it.distractors.mixedPacketKeys) {
            distText = 'Filter Paket A/B';
          } else {
            const parts = (it.distractors.options || []).map(o => `${o.opt}:${o.pct}%${o.isKey ? '*' : (o.status === 'misleading' ? '!' : '')}`);
            if (it.distractors.emptyCount > 0) parts.push(`Kos:${it.distractors.emptyPct}%`);
            distText = parts.length ? parts.join(' ') : '-';
          }
        }
        analysisRows.push([
          it.typeLabel || `Soal #${it.num}`,
          it.tpTag || '-',
          it.key || '-',
          finiteNum(it.correctCount),
          finiteNum(it.wrongCount),
          finiteNum(it.pctCorrect),
          it.difficulty || '-',
          it.discrimination === null ? '-' : finiteNum(it.discrimination),
          it.discriminationLabel ? `${it.discriminationLabel}${it.discriminationInverted ? ' (Terbalik)' : ''}` : '-',
          distText
        ]);
      });
    } else {
      analysisRows.push(['Belum ada data analisis butir soal objektif.']);
    }
    const activePacketTag = isMultiPacket && (packetFilter === 'A' || packetFilter === 'B')
      ? `Filter Paket: Paket ${packetFilter} (Sampel: ${analysis.sampleSize} siswa terverifikasi)`
      : null;
    if (activePacketTag) {
      analysisRows.push(['Catatan Filter', activePacketTag]);
    }

    // Sheet 3: Ketuntasan TP-KD
    const tpHeader = ['TP / KD', 'Butir Soal', 'Jml Soal', 'Rata-Rata (%)', 'Tuntas KKTP', '% Tuntas', 'Status'];
    const tpRows = [tpHeader];
    const tpGroups = (analysis.tpMastery && Array.isArray(analysis.tpMastery.groups)) ? analysis.tpMastery.groups : [];
    if (tpGroups.length > 0) {
      tpGroups.forEach(g => {
        tpRows.push([
          g.label,
          (g.itemLabels || []).join(', '),
          finiteNum(g.itemCount),
          Number(finiteNum(g.avgPct).toFixed(1)),
          `${g.passCount}/${analysis.sampleSize}`,
          finiteNum(g.passPct),
          g.status || '-'
        ]);
      });
    } else {
      tpRows.push(['Belum ada soal yang diberi tag TP/KD.']);
    }
    if (activePacketTag) {
      tpRows.push(['Catatan Filter', activePacketTag]);
    }

    return buildWorkbookBytes([
      { name: 'Daftar Nilai', rows: gradesRows },
      { name: 'Analisis Butir', rows: analysisRows },
      { name: 'Ketuntasan TP-KD', rows: tpRows }
    ]);
  }

  const api = {
    crc32,
    buildZipArchive,
    escapeXml,
    guardSpreadsheetFormula,
    sanitizeSheetName,
    colIndexToLetter,
    buildWorkbookBytes,
    buildExamWorkbookBytes
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.SIKOREKSI = global.SIKOREKSI || {};
    global.SIKOREKSI.xlsx = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
