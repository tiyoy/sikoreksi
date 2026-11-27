import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const reports = require('../js/reports.js');

const sampleState = {
  examInfo: {
    school: 'SMA <script>alert(1)</script> Nusantara',
    teacher: 'Dra. Siti Aminah, M.Pd.',
    subject: 'Biologi',
    className: 'XI MIPA 2',
    semester: 'Ganjil',
    year: '2026/2027',
    type: 'Penilaian Harian (PH)',
    studentsCount: 3,
    date: '2026-11-26'
  },
  answerKey: {
    pgCount: 3,
    essayCount: 1,
    optionsCount: 5,
    kktp: 75,
    pgKeys: [
      { num: 1, key: 'A', weight: 2 },
      { num: 2, key: 'C', weight: 2 },
      { num: 3, key: 'B', weight: 2 }
    ],
    essayKeys: [
      { num: 1, rubric: 'Arteri tebal, vena tipis.', maxScore: 4 }
    ]
  },
  sheets: [
    {
      id: 's1',
      verified: true,
      studentName: 'Budi, "Jr" <b>Santoso</b>',
      studentNumber: '001',
      studentClass: 'XI MIPA 2',
      pgAnswers: ['A', 'C', 'B'],
      essayAnswers: ['Arteri tebal & vena tipis'],
      essayScores: [4],
      stats: { correct: 3, wrong: 0, empty: 0, pgScore: 6, essayScore: 4, totalScore: 10, maxScore: 10, finalGrade: 100.0 }
    },
    {
      id: 's2',
      verified: true,
      studentName: 'Citra Dewi',
      studentNumber: '002',
      studentClass: 'XI MIPA 2',
      pgAnswers: ['A', 'D', ''],
      essayAnswers: ['Kurang lengkap'],
      essayScores: [1],
      stats: { correct: 1, wrong: 1, empty: 1, pgScore: 2, essayScore: 1, totalScore: 3, maxScore: 10, finalGrade: 30.0 }
    },
    {
      id: 's3',
      verified: false,
      studentName: 'Belum Diverifikasi',
      studentNumber: '003',
      studentClass: 'XI MIPA 2',
      pgAnswers: ['A', 'C', 'B'],
      essayAnswers: [''],
      essayScores: [0],
      stats: { correct: 3, wrong: 0, empty: 0, pgScore: 6, essayScore: 0, totalScore: 6, maxScore: 10, finalGrade: 60.0 }
    }
  ]
};

test('escapeHtml neutralizes HTML and quote characters', () => {
  const escaped = reports.escapeHtml('<script>alert("x" & \'y\')</script>');
  assert.equal(escaped, '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;');
});

test('buildGradesCsv adds UTF-8 BOM, includes only verified students, and escapes commas/quotes', () => {
  const csv = reports.buildGradesCsv(sampleState);
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const lines = csv.slice(1).trim().split('\n');
  assert.equal(
    lines[0],
    'No,Nama Siswa,No Peserta,Kelas,Benar Obj,Salah Obj,Kosong Obj,Skor PG,Skor PGK,Skor B/S,Skor Jodoh,Skor Isian,Skor Essay,Total Skor,Nilai Akhir,Status'
  );
  assert.equal(lines.length, 3); // header + 2 verified students (s3 excluded)
  assert.ok(lines[1].includes('"Budi, ""Jr"" <b>Santoso</b>"'));
  assert.ok(lines[1].endsWith(',100.0,Tuntas'));
  assert.ok(lines[2].endsWith(',30.0,Belum Tuntas'));
});

test('buildReportHtml escapes XSS and generates daftar-nilai, analisis-soal, and lembar-siswa', () => {
  const daftar = reports.buildReportHtml('daftar-nilai', sampleState);
  assert.ok(!daftar.includes('<script>'));
  assert.ok(daftar.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(daftar.includes('Tuntas'));
  assert.ok(daftar.includes('Belum Tuntas'));
  assert.ok(!daftar.includes('Belum Diverifikasi'));

  const analisis = reports.buildReportHtml('analisis-soal', sampleState);
  assert.ok(analisis.includes('Analisis Butir Soal'));
  assert.ok(analisis.includes('Citra Dewi')); // remedial
  assert.ok(analisis.includes('Mudah') || analisis.includes('Sedang'));

  const single = reports.buildReportHtml('lembar-siswa', sampleState, 's2');
  assert.ok(single.includes('Citra Dewi'));
  assert.ok(!single.includes('Santoso'));
  assert.ok(single.includes('Skor Essay'));
});

test('buildReportHtml template-ljk renders 4 fiducials and exact PG bubble count', () => {
  const html = reports.buildReportHtml('template-ljk', sampleState);
  assert.ok(html.includes('<svg'));
  const fiducialMatches = html.match(/data-fiducial="/g) || [];
  assert.equal(fiducialMatches.length, 4);
  const bubbleMatches = html.match(/data-bubble="/g) || [];
  assert.equal(bubbleMatches.length, 3 * 5);
});

test('buildGradesCsv honors kktp=0 and guards spreadsheet formula injection including - and tab', () => {
  const zeroKktpState = {
    ...sampleState,
    answerKey: { ...sampleState.answerKey, kktp: 0 },
    sheets: [
      {
        id: 'f1',
        verified: true,
        studentName: '-2+3+cmd',
        studentNumber: '',
        studentClass: '\t=SUM(A1:A2)',
        pgAnswers: ['', '', ''],
        essayAnswers: [''],
        essayScores: [0],
        stats: { correct: 0, wrong: 0, empty: 3, pgScore: 0, essayScore: 0, totalScore: 0, maxScore: 10, finalGrade: 0 }
      }
    ]
  };
  const csv = reports.buildGradesCsv(zeroKktpState);
  const row = csv.slice(1).trim().split('\n')[1];
  assert.ok(row.includes("'-2+3+cmd"), `Expected formula guard on leading -, got: ${row}`);
  assert.ok(row.includes(",-,"), `Expected standalone '-' placeholder preserved, got: ${row}`);
  assert.ok(row.includes("'\t=SUM(A1:A2)"), `Expected formula guard on leading tab, got: ${row}`);
  assert.ok(row.endsWith(',0.0,Tuntas'), `Expected kktp=0 to mark 0.0 as Tuntas, got: ${row}`);
});

test('buildLjkSvg and template-ljk render box option shapes, 4 OMR sections, Isian Singkat, and variable Essay boxHeight', () => {
  const multiExam = {
    examInfo: {
      school: 'SMA 1',
      teacher: 'Ibu Sari',
      subject: 'IPA AKM',
      className: 'X-1',
      semester: 'Ganjil',
      year: '2026/2027',
      type: 'STS',
      date: '2026-11-26'
    },
    answerKey: {
      kktp: 75,
      ljkOptionShape: 'box',
      optionsCount: 4,
      pgKompleksOptionsCount: 4,
      menjodohkanOptionsCount: 4,
      defaultEssayBoxHeight: 4,
      pgKeys: [{ num: 1, key: 'A', weight: 1 }, { num: 2, key: 'B', weight: 1 }],
      pgKompleksKeys: [{ num: 1, keys: ['A', 'C'], weight: 2 }],
      benarSalahKeys: [{ num: 1, key: 'B', weight: 1 }],
      menjodohkanKeys: [{ num: 1, key: 'D', weight: 1 }],
      isianSingkatKeys: [{ num: 1, key: 'Fotosintesis', weight: 2, rubric: '', caseSensitive: false }],
      essayKeys: [
        { num: 1, rubric: 'Rubrik 1', maxScore: 5, boxHeight: 3 },
        { num: 2, rubric: 'Rubrik 2', maxScore: 10, boxHeight: 8 }
      ]
    },
    sheets: [
      {
        id: 'm1',
        verified: true,
        studentName: 'Nadia',
        studentNumber: '010',
        studentClass: 'X-1',
        pgAnswers: ['A', 'B'],
        pgKompleksAnswers: [['A', 'C']],
        benarSalahAnswers: ['B'],
        menjodohkanAnswers: ['D'],
        isianSingkatAnswers: ['Fotosintesis'],
        isianSingkatScores: [2],
        essayAnswers: ['Jawab 1', 'Jawab 2'],
        essayScores: [5, 8],
        stats: {
          correct: 5, wrong: 0, empty: 0,
          pgScore: 2, pgKompleksScore: 2, benarSalahScore: 1, menjodohkanScore: 1,
          isianSingkatScore: 2, essayScore: 13, objectiveScore: 6, totalScore: 21, maxScore: 23, finalGrade: 91.3
        }
      }
    ]
  };

  const ljkHtml = reports.buildReportHtml('template-ljk', multiExam);
  assert.ok(ljkHtml.includes('<rect data-shape="box"'), 'Expected square box option shapes for ljkOptionShape=box');
  assert.ok(ljkHtml.includes('PG KOMPLEKS'), 'Expected PG Kompleks header in LJK SVG');
  assert.ok(ljkHtml.includes('BENAR / SALAH'), 'Expected Benar/Salah header in LJK SVG');
  assert.ok(ljkHtml.includes('MENJODOHKAN'), 'Expected Menjodohkan header in LJK SVG');
  assert.ok(ljkHtml.includes('ISIAN SINGKAT'), 'Expected Isian Singkat section in LJK');
  assert.ok(ljkHtml.includes('data-essay-lines="3"'), 'Expected Essay #1 to render 3 answer lines');
  assert.ok(ljkHtml.includes('data-essay-lines="8"'), 'Expected Essay #2 to render 8 answer lines');

  const csv = reports.buildGradesCsv(multiExam);
  const header = csv.slice(1).trim().split('\n')[0];
  assert.ok(header.includes('Skor PGK'), `Expected Skor PGK column in CSV header, got: ${header}`);
  assert.ok(header.includes('Skor B/S'), `Expected Skor B/S column in CSV header, got: ${header}`);
  assert.ok(header.includes('Skor Jodoh'), `Expected Skor Jodoh column in CSV header, got: ${header}`);
  assert.ok(header.includes('Skor Isian'), `Expected Skor Isian column in CSV header, got: ${header}`);

  const studentHtml = reports.buildReportHtml('lembar-siswa', multiExam, 'm1');
  assert.ok(studentHtml.includes('PG Kompleks'));
  assert.ok(studentHtml.includes('Benar/Salah'));
  assert.ok(studentHtml.includes('Menjodohkan'));
  assert.ok(studentHtml.includes('Isian Singkat'));
});

test('buildLjkSvg uses light guide color (#cbd5e1), separates multi-section headers, and prevents dense box overlap', () => {
  const denseKey = {
    ljkOptionShape: 'box',
    optionsCount: 5,
    pgKompleksOptionsCount: 5,
    menjodohkanOptionsCount: 8,
    pgKeys: Array.from({ length: 40 }, (_, i) => ({ num: i + 1, key: 'A', weight: 1 })),
    pgKompleksKeys: Array.from({ length: 30 }, (_, i) => ({ num: i + 1, keys: ['A'], weight: 1 })),
    benarSalahKeys: Array.from({ length: 20 }, (_, i) => ({ num: i + 1, key: 'B', weight: 1 })),
    menjodohkanKeys: Array.from({ length: 20 }, (_, i) => ({ num: i + 1, key: 'A', weight: 1 }))
  };
  const svg = reports.buildLjkSvg(denseKey);
  assert.ok(svg.includes('fill="#cbd5e1"'), 'Expected light guide letter color #cbd5e1 (gray ~211 > OMR threshold)');
  assert.equal(svg.includes('fill="#94a3b8"'), false, 'Darker #94a3b8 guide letters must not be used inside OMR cells');

  // Check dense 5-col 8-option Menjodohkan rects do not overlap horizontally (width <= center-to-center spacing)
  const jodohRow1 = [...svg.matchAll(/data-bubble="menjodohkan-1-[A-H]"><rect[^>]*\sx="([\d.]+)"[^>]*\swidth="([\d.]+)"/g)];
  assert.equal(jodohRow1.length, 8);
  for (let i = 0; i < jodohRow1.length - 1; i++) {
    const rightEdge = parseFloat(jodohRow1[i][1]) + parseFloat(jodohRow1[i][2]);
    const nextLeft = parseFloat(jodohRow1[i + 1][1]);
    assert.ok(rightEdge <= nextLeft + 0.01, `Menjodohkan boxes overlap: ${rightEdge} > ${nextLeft}`);
  }
});

test('buildLjkSvg renders asymmetric 24x24 TL fiducial, 12-bit binary ID strip, and bubble2 + Packet A/B cells', () => {
  const binaryKey = {
    ljkIdMode: 'binary',
    packetMode: 'ab',
    ljkOptionShape: 'box',
    optionsCount: 4,
    pgKeys: [{ num: 1, key: 'A', weight: 1 }],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: []
  };
  const svgBin = reports.buildLjkSvg(binaryKey, { absen: 12, packet: 'B' });
  assert.ok(svgBin.includes('data-fiducial="tl"') && /data-fiducial="tl"[^>]*width="24"/.test(svgBin), 'Expected 24x24 asymmetric TL fiducial');
  assert.ok(/data-fiducial="tr"[^>]*width="18"/.test(svgBin), 'Expected 18x18 TR fiducial');
  const bitMatches = svgBin.match(/data-id-bit="/g) || [];
  assert.equal(bitMatches.length, 12, 'Expected 12 binary strip cells');
  assert.ok(svgBin.includes('data-id-bit="0" data-bit-val="1"'), 'Sync bit 0 must be 1');
  assert.ok(svgBin.includes('data-id-bit="9" data-bit-val="1"'), 'Packet B bit 9 must be 1');

  const bubbleKey = {
    ljkIdMode: 'bubble2',
    packetMode: 'ab',
    ljkOptionShape: 'circle',
    optionsCount: 4,
    pgKeys: [{ num: 1, key: 'A', weight: 1 }],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: []
  };
  const svgBub = reports.buildLjkSvg(bubbleKey);
  assert.equal((svgBub.match(/data-absen-row="tens"/g) || []).length, 10);
  assert.equal((svgBub.match(/data-absen-row="ones"/g) || []).length, 10);
  assert.ok(svgBub.includes('data-packet-bubble="A"'));
  assert.ok(svgBub.includes('data-packet-bubble="B"'));
});

test('buildReportHtml template-ljk batchMode=roster prints personalized pages with alternate A/B packets and escapes XSS', () => {
  const roster = {
    id: 'r1',
    className: 'X Fase E',
    students: [
      { id: 'u1', absen: 1, name: 'Ani <script>x</script>', nisn: '101' },
      { id: 'u2', absen: 2, name: 'Budi Santoso', nisn: '102' },
      { id: 'u3', absen: 3, name: 'Citra Dewi', nisn: '103' }
    ]
  };
  const exam = {
    id: 'ex1',
    rosterId: 'r1',
    examInfo: { school: 'SMAN 1', teacher: 'Ibu Rina', subject: 'IPA', className: 'X Fase E', semester: 'Ganjil', year: '2026/2027', type: 'STS' },
    answerKey: {
      kktp: 75,
      ljkIdMode: 'binary',
      packetMode: 'ab',
      ljkOptionShape: 'box',
      optionsCount: 4,
      pgKeys: [{ num: 1, key: 'A', weight: 2 }],
      pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: []
    },
    sheets: []
  };

  const html = reports.buildReportHtml('template-ljk', exam, {
    batchMode: 'roster',
    packetAssign: 'alternate',
    roster
  });

  assert.equal((html.match(/class="report-doc report-ljk/g) || []).length, 3);
  assert.equal((html.match(/print-page-break/g) || []).length, 2);
  assert.ok(!html.includes('<script>'), 'XSS payload in student name must be escaped');
  assert.ok(html.includes('Ani &lt;script&gt;x&lt;/script&gt;'));
  assert.ok(html.includes('Budi Santoso'));
  assert.ok(html.includes('Paket A'));
  assert.ok(html.includes('Paket B'));
  // Student 1 (absen 1 -> Packet A: bit 9 = 0), Student 2 (absen 2 -> Packet B: bit 9 = 1)
  assert.ok(html.includes('data-id-bit="9" data-bit-val="0"'));
  assert.ok(html.includes('data-id-bit="9" data-bit-val="1"'));
});

test('buildGradesCsv adds Paket column only for packetMode=ab, lembar-siswa resolves Packet B keys, and daftar-nilai notes missing students', () => {
  const roster = {
    id: 'r2',
    className: 'XI IPA',
    students: [
      { id: 'u1', absen: 1, name: 'Ani', nisn: '001' },
      { id: 'u2', absen: 2, name: 'Fajar Belum Hadir', nisn: '002' }
    ]
  };
  const multiPacketState = {
    activeExamId: 'ex_ab',
    rosters: [roster],
    exams: [
      {
        id: 'ex_ab',
        rosterId: 'r2',
        examInfo: { school: 'SMAN 1', teacher: 'Pak Dedi', subject: 'Fisika', className: 'XI IPA', semester: 'Ganjil', year: '2026/2027', type: 'PH' },
        answerKey: {
          kktp: 75,
          packetMode: 'ab',
          optionsCount: 4,
          pgKeys: [{ num: 1, key: 'A', weight: 5 }],
          pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: [],
          packetB: {
            pgKeys: [{ num: 1, key: 'D', weight: 5 }],
            pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: []
          }
        },
        sheets: [
          {
            id: 'shB',
            verified: true,
            rosterStudentId: 'u1',
            detectedAbsen: 1,
            packet: 'B',
            studentName: 'Ani',
            studentNumber: '001',
            studentClass: 'XI IPA',
            pgAnswers: ['D'],
            stats: { correct: 1, wrong: 0, empty: 0, pgScore: 5, essayScore: 0, totalScore: 5, maxScore: 5, finalGrade: 100 }
          }
        ]
      }
    ]
  };

  const csv = reports.buildGradesCsv(multiPacketState);
  const lines = csv.slice(1).trim().split('\n');
  assert.equal(lines[0].split(',').length, 17, 'Expected 17 columns with Paket in packetMode=ab');
  assert.ok(lines[0].includes(',Kelas,Paket,Benar Obj'));
  assert.ok(lines[1].includes(',XI IPA,B,1,'));

  const studentHtml = reports.buildReportHtml('lembar-siswa', multiPacketState, 'shB');
  assert.ok(studentHtml.includes('Paket B'));
  assert.ok(studentHtml.includes('(Knc: D)'), 'Packet B student must compare against Packet B key D');
  assert.ok(studentHtml.includes('is-ok'), 'Packet B answer D must be marked correct');

  const daftarHtml = reports.buildReportHtml('daftar-nilai', multiPacketState);
  assert.ok(daftarHtml.includes('Fajar Belum Hadir'), 'Missing roster student should be listed in daftar-nilai note');
});

test('v3 Phase 2: buildReportHtml analisis-soal renders TP/KD, Daya Pembeda, Pengecoh, TP Mastery table, weak-TP remedial, packetFilter, and escapes XSS', () => {
  const psychExam = {
    examInfo: {
      school: 'SMA Negeri 1 Merdeka',
      teacher: 'Ibu Sari',
      subject: 'Biologi',
      className: 'XI MIPA 2',
      semester: 'Ganjil',
      year: '2026/2027',
      type: 'PH',
      date: '2026-11-27'
    },
    answerKey: {
      kktp: 75,
      packetMode: 'ab',
      optionsCount: 4,
      pgKeys: [
        { num: 1, key: 'A', weight: 5, tpTag: 'TP 1 - <script>alert(1)</script> Pembuluh' },
        { num: 2, key: 'B', weight: 5, tpTag: 'TP 2 - Sirkulasi' }
      ],
      pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: [],
      packetB: {
        pgKeys: [
          { num: 1, key: 'D', weight: 5, tpTag: 'TP 1 - <script>alert(1)</script> Pembuluh' },
          { num: 2, key: 'C', weight: 5, tpTag: 'TP 2 - Sirkulasi' }
        ],
        pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: []
      }
    },
    sheets: [
      { id: 'p1', verified: true, packet: 'A', studentName: 'Ani', pgAnswers: ['A', 'B'], stats: { finalGrade: 100, totalScore: 10 } },
      { id: 'p2', verified: true, packet: 'A', studentName: 'Budi', pgAnswers: ['A', 'B'], stats: { finalGrade: 100, totalScore: 10 } },
      { id: 'p3', verified: true, packet: 'A', studentName: 'Citra', pgAnswers: ['A', 'C'], stats: { finalGrade: 50, totalScore: 5 } },
      { id: 'p4', verified: true, packet: 'A', studentName: 'Dodi', pgAnswers: ['B', 'C'], stats: { finalGrade: 0, totalScore: 0 } },
      { id: 'p5', verified: true, packet: 'B', studentName: 'Eka', pgAnswers: ['D', 'C'], stats: { finalGrade: 100, totalScore: 10 } }
    ]
  };

  const htmlAll = reports.buildReportHtml('analisis-soal', psychExam);
  assert.ok(!htmlAll.includes('<script>alert(1)</script>'), 'XSS in tpTag must be escaped');
  assert.ok(htmlAll.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'Escaped tpTag text must be rendered');
  assert.ok(htmlAll.includes('TP / KD'));
  assert.ok(htmlAll.includes('Daya Pembeda'));
  assert.ok(htmlAll.includes('Distribusi Pengecoh'));
  assert.ok(htmlAll.includes('Rekap Ketuntasan per TP / KD'));
  assert.ok(htmlAll.includes('Perlu ulang:'));
  assert.ok(htmlAll.includes('Filter Paket A/B'));

  const htmlPktA = reports.buildReportHtml('analisis-soal', psychExam, { packetFilter: 'A' });
  assert.ok(htmlPktA.includes('Paket A'));
  assert.ok(htmlPktA.includes('Baik Sekali'), 'N=4 Packet A should classify D=1.0 as Baik Sekali');
  assert.ok(htmlPktA.includes('A:75%*'), 'Packet A distractor summary should show key A percentage');
  assert.ok(!htmlPktA.includes('Eka'), 'Packet B student must be excluded when packetFilter is A');
});

test('v3 Phase 3: buildGradesCsv supports Indonesian semicolon delimiter, buildClipboardGradesText formats e-Rapor/TSV safely, and analisis-soal guards missing stats', () => {
  const exam = {
    examInfo: { school: 'SMAN 1', teacher: 'Guru', subject: 'IPA', className: 'X-1', semester: 'Ganjil', year: '2026/2027', type: 'PH' },
    answerKey: {
      kktp: 75,
      packetMode: 'ab',
      optionsCount: 4,
      pgKeys: [{ num: 1, key: 'A', weight: 10 }],
      pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: [],
      packetB: { pgKeys: [{ num: 1, key: 'B', weight: 10 }], pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: [] }
    },
    sheets: [
      { id: 's1', verified: true, packet: 'A', studentName: 'Ani; Putri\tX\n', studentNumber: '001', studentClass: 'X-1', pgAnswers: ['A'], stats: { correct: 1, wrong: 0, empty: 0, pgScore: 10, totalScore: 10, finalGrade: 92.5 } },
      { id: 's2', verified: true, packet: 'B', studentName: '=SUM(A1)', studentNumber: '002', studentClass: 'X-1', pgAnswers: ['A'], stats: { correct: 0, wrong: 1, empty: 0, pgScore: 0, totalScore: 0, finalGrade: 40.0 } }
    ]
  };

  const semiCsv = reports.buildGradesCsv(exam, { delimiter: ';' });
  const lines = semiCsv.slice(1).trim().split('\n');
  assert.ok(lines[0].startsWith('No;Nama Siswa;No Peserta;Kelas;Paket;'), 'Expected semicolon-delimited header');
  assert.ok(lines[1].includes('"Ani; Putri\tX\n"') || lines[1].includes('"Ani; Putri'), 'Cell containing semicolon must be quoted');
  assert.ok(semiCsv.includes("'=SUM(A1)"), 'Formula injection must be guarded in semicolon CSV');

  // Clipboard: grades-only with comma decimal vs dot decimal
  const gradesComma = reports.buildClipboardGradesText(exam.sheets, 'grades-only', { decimalComma: true });
  assert.equal(gradesComma, '92,5\n40,0');
  const gradesDot = reports.buildClipboardGradesText(exam.sheets, 'grades-only', { decimalComma: false });
  assert.equal(gradesDot, '92.5\n40.0');

  // Clipboard: full-tsv sanitizes tabs/newlines, guards formulas, includes Paket when multi-packet
  const tsv = reports.buildClipboardGradesText(exam.sheets, 'full-tsv', { decimalComma: true, isMultiPacket: true });
  const tsvLines = tsv.split('\n');
  assert.equal(tsvLines.length, 2);
  assert.equal(tsvLines[0], '001\tAni; Putri X\tA\t92,5');
  assert.equal(tsvLines[1], "002\t'=SUM(A1)\tB\t40,0");

  // Null-guard on missing sheet.stats in analisis-soal report
  const rawNoStatsExam = {
    ...exam,
    answerKey: { ...exam.answerKey, packetMode: 'single', packetB: null },
    sheets: [{ id: 'ns1', verified: true, studentName: 'Tanpa Stats', pgAnswers: ['B'] }]
  };
  const noStatsHtml = reports.buildReportHtml('analisis-soal', rawNoStatsExam);
  assert.ok(noStatsHtml.includes('Tanpa Stats (0.0)'), 'Missing stats must fall back safely to 0.0');
});
