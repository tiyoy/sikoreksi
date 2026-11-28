import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const store = require('../js/store.js');

test('createDefaultState initializes valid v3 SIKOREKSI multi-exam and roster defaults', () => {
  const state = store.createDefaultState();
  assert.equal(store.DB_NAME, 'SIKOREKSI_DB');
  assert.equal(store.FALLBACK_KEY, 'SIKOREKSI_STATE_FALLBACK');
  assert.equal(store.SCHEMA_VERSION, 3);
  assert.equal(state.schemaVersion, 3);
  assert.deepEqual(state.rosters, []);
  assert.equal(state.exams.length, 1);
  assert.equal(state.activeExamId, state.exams[0].id);

  const exam = store.getActiveExam(state);
  assert.equal(exam.rosterId, null);
  assert.equal(exam.answerKey.pgCount, 10);
  assert.equal(exam.answerKey.essayCount, 2);
  assert.equal(exam.answerKey.optionsCount, 5);
  assert.equal(exam.answerKey.kktp, 75);
  assert.equal(exam.answerKey.ljkOptionShape, 'circle');
  assert.equal(exam.answerKey.ljkIdMode, 'none');
  assert.equal(exam.answerKey.packetMode, 'single');
  assert.equal(exam.answerKey.packetB, null);
  assert.equal(exam.answerKey.pgKompleksScoring, 'partial');
  assert.equal(exam.answerKey.defaultEssayBoxHeight, 4);
  assert.equal(exam.answerKey.pgKeys.length, 10);
  assert.equal(exam.answerKey.essayKeys.length, 2);
  assert.equal(exam.answerKey.essayKeys[0].boxHeight, 4);
  assert.deepEqual(exam.answerKey.pgKompleksKeys, []);
  assert.deepEqual(exam.answerKey.benarSalahKeys, []);
  assert.deepEqual(exam.answerKey.menjodohkanKeys, []);
  assert.deepEqual(exam.answerKey.isianSingkatKeys, []);
  assert.deepEqual(exam.sheets, []);
  assert.equal(store.isExamEditable(exam), true);
  assert.equal(state.currentReportType, 'daftar-nilai');
});

test('validateAndNormalizeState auto-migrates v1 backups to v2 and rejects malformed/XSS payloads', () => {
  assert.equal(store.validateAndNormalizeState(null), null);
  assert.equal(store.validateAndNormalizeState({}), null);
  assert.equal(store.validateAndNormalizeState({ examInfo: {}, answerKey: {}, sheets: 'bad' }), null);

  const legacyV1 = {
    examInfo: { school: 'SMP 1', teacher: 'Pak Budi', subject: 'IPA', className: 'VIII A', studentsCount: 9999 },
    answerKey: {
      pgCount: 2,
      essayCount: 1,
      optionsCount: 4,
      kktp: 0,
      pgKeys: [
        { num: 1, key: 'a', weight: 2 },
        { num: 2, key: 'd', weight: 3 }
      ],
      essayKeys: [{ num: 1, rubric: 'Rubrik', maxScore: 5 }]
    },
    sheets: [
      {
        id: 'sh1',
        fileName: 'a.jpg',
        verified: true,
        studentName: 'Rina',
        imageData: 'data:image/jpeg," onerror="alert(1)',
        pdfDataUrl: 'data:application/pdf," onload="alert(1)',
        omrCorners: { tl: { x: 10, y: 10 } }, // malformed
        pgAnswers: ['<img src=x>'],
        pgFlags: ['bad-flag'],
        essayScores: [99]
      },
      {
        id: 'sh2',
        fileName: 'ok.jpg',
        verified: true,
        studentName: 'Budi',
        imageData: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        pdfDataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
        omrCorners: {
          tl: { x: 1, y: 2 },
          tr: { x: 100, y: 2 },
          br: { x: 100, y: 200 },
          bl: { x: 1, y: 200 }
        },
        pgAnswers: ['A'],
        essayScores: [5]
      }
    ]
  };

  const migrated = store.validateAndNormalizeState(legacyV1);
  assert.ok(migrated);
  assert.equal(migrated.schemaVersion, 3);
  assert.deepEqual(migrated.rosters, []);
  assert.equal(migrated.exams.length, 1);

  const exam = store.getActiveExam(migrated);
  assert.equal(exam.rosterId, null);
  assert.equal(exam.answerKey.ljkIdMode, 'none');
  assert.equal(exam.answerKey.packetMode, 'single');
  assert.equal(exam.sheets[0].detectedRotation, 0);
  assert.equal(exam.sheets[0].packet, 'A');
  assert.equal(exam.examInfo.studentsCount, 500);
  assert.equal(exam.answerKey.kktp, 0);
  assert.equal(exam.answerKey.pgKeys[0].key, 'A');
  assert.equal(exam.answerKey.essayKeys[0].boxHeight, 4);
  assert.equal(exam.sheets[0].imageData, null);
  assert.equal(exam.sheets[0].pdfDataUrl, null);
  assert.equal(exam.sheets[0].omrCorners, null);
  assert.equal(exam.sheets[0].pgAnswers[0], '');
  assert.equal(exam.sheets[0].pgFlags[0], 'empty');
  assert.equal(exam.sheets[0].essayScores[0], 5);

  assert.equal(exam.sheets[1].imageData, 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');
  assert.equal(exam.sheets[1].pdfDataUrl, 'data:application/pdf;base64,JVBERi0xLjQ=');
  assert.deepEqual(exam.sheets[1].omrCorners.br, { x: 100, y: 200 });
  assert.equal(exam.sheets[1].stats.totalScore, 7);
  assert.equal(exam.sheets[1].stats.finalGrade, 70);
  assert.equal(store.isExamEditable(exam), false);
});

test('duplicateExamAsDraft clones exam into a new editable draft with zero sheets', () => {
  const sample = store.createSampleState();
  const active = store.getActiveExam(sample);
  assert.equal(store.isExamEditable(active), false);

  const dup = store.duplicateExamAsDraft(active);
  assert.notEqual(dup.id, active.id);
  assert.equal(dup.sheets.length, 0);
  assert.equal(store.isExamEditable(dup), true);
  assert.equal(dup.answerKey.pgKeys.length, active.answerKey.pgKeys.length);
  assert.match(dup.examInfo.subject, /Salinan/i);
});

test('createSampleState includes 5 Biology verified students AND an editable 6-type draft', () => {
  const sample = store.createSampleState();
  assert.equal(sample.exams.length, 2);

  const bioExam = store.getActiveExam(sample);
  assert.equal(bioExam.examInfo.school, 'SMA Negeri 1 Merdeka');
  assert.equal(bioExam.sheets.length, 5);
  assert.deepEqual(
    bioExam.sheets.map(s => s.studentName),
    ['Ahmad Fauzi', 'Bella Permata Sari', 'Candra Wijaya', 'Dina Maharani', 'Eko Prasetyo']
  );
  assert.deepEqual(
    bioExam.sheets.map(s => s.stats.finalGrade),
    [100, 80, 45, 85, 35]
  );

  const draftExam = sample.exams[1];
  assert.equal(store.isExamEditable(draftExam), true);
  assert.ok(draftExam.answerKey.pgKompleksKeys.length > 0);
  assert.ok(draftExam.answerKey.benarSalahKeys.length > 0);
  assert.ok(draftExam.answerKey.menjodohkanKeys.length > 0);
  assert.ok(draftExam.answerKey.isianSingkatKeys.length > 0);
  assert.ok(draftExam.answerKey.essayKeys.length > 0);
  assert.equal(draftExam.answerKey.ljkIdMode, 'binary');
  assert.equal(draftExam.answerKey.packetMode, 'ab');
  assert.ok(draftExam.answerKey.packetB);
  assert.equal(sample.rosters.length, 2);
  assert.ok(bioExam.rosterId);
  assert.ok(draftExam.rosterId);
});

test('parseRosterText handles Excel tab, semicolon, CSV, headers, duplicates, CRLF, and special text safely', () => {
  const messy = [
    'No\tNama Siswa\tNISN',
    '1\tAhmad Fauzi\t001234',
    '02; Bella Permata; 001235',
    '2, Duplicate Absen, 001236',
    '',
    '  Candra <script>alert(1)</script>  ',
    '300\tOver Limit Absen\t009'
  ].join('\r\n');

  const students = store.parseRosterText(messy);
  assert.equal(students.length, 5);
  assert.deepEqual(
    students.map(s => s.absen),
    [1, 2, 3, 4, 255]
  );
  assert.equal(students[0].name, 'Ahmad Fauzi');
  assert.equal(students[0].nisn, '001234');
  assert.equal(students[1].name, 'Bella Permata');
  assert.equal(students[2].name, 'Duplicate Absen');
  assert.equal(students[3].name, 'Candra <script>alert(1)</script>');
  assert.equal(students[4].name, 'Over Limit Absen');
});

test('matchStudentByAbsen and computeMissingRosterStudents reconcile scanned sheets with class roster', () => {
  const roster = store.createRoster('XI MIPA 2', [
    { absen: 1, name: 'Ahmad Fauzi', nisn: '001' },
    { absen: 2, name: 'Bella Permata', nisn: '002' },
    { absen: 3, name: 'Candra Wijaya', nisn: '003' },
    { absen: 4, name: 'Dina Maharani', nisn: '004' }
  ]);

  assert.equal(store.matchStudentByAbsen(roster, 2).name, 'Bella Permata');
  assert.equal(store.matchStudentByAbsen(roster, 99), null);

  const sheets = [
    { id: 's1', rosterStudentId: roster.students[0].id, studentName: 'Ahmad Fauzi', detectedAbsen: 1 },
    { id: 's2', rosterStudentId: null, studentName: 'bella permata', detectedAbsen: null },
    { id: 's3', rosterStudentId: null, studentName: 'Lain', detectedAbsen: 4 }
  ];

  const missing = store.computeMissingRosterStudents(roster, sheets);
  assert.equal(missing.length, 1);
  assert.equal(missing[0].absen, 3);
  assert.equal(missing[0].name, 'Candra Wijaya');
});

test('validateAndNormalizeState migrates v2 multi-exam backups to v3 without losing data', () => {
  const legacyV2 = {
    schemaVersion: 2,
    activeExamId: 'ex_v2',
    currentReportType: 'analisis-soal',
    exams: [
      {
        id: 'ex_v2',
        examInfo: { school: 'SMAN 2', teacher: 'Ibu Rina', subject: 'Kimia', className: 'X 1' },
        answerKey: {
          kktp: 70,
          optionsCount: 4,
          pgKeys: [{ num: 1, key: 'B', weight: 2 }],
          essayKeys: []
        },
        sheets: [
          { id: 'sh1', verified: true, studentName: 'Sari', pgAnswers: ['B'] }
        ]
      }
    ]
  };

  const migrated = store.validateAndNormalizeState(legacyV2);
  assert.ok(migrated);
  assert.equal(migrated.schemaVersion, 3);
  assert.deepEqual(migrated.rosters, []);
  assert.equal(migrated.exams[0].rosterId, null);
  assert.equal(migrated.exams[0].answerKey.ljkIdMode, 'none');
  assert.equal(migrated.exams[0].answerKey.packetMode, 'single');
  assert.equal(migrated.exams[0].answerKey.packetB, null);
  assert.equal(migrated.exams[0].sheets[0].packet, 'A');
  assert.equal(migrated.exams[0].sheets[0].detectedRotation, 0);
  assert.equal(migrated.exams[0].sheets[0].idConfidence, 'none');
});

test('v3 review regression: parseRosterText handles leading blank lines & quoted CSV; computeMissingRosterStudents avoids studentNumber collisions', () => {
  const withLeadingBlank = '\r\n\r\nNo\tNama Siswa\tNISN\r\n"1","Ahmad, S.Pd","006"\r\n"2","Bella ""B"" Sari","002"';
  const parsed = store.parseRosterText(withLeadingBlank);
  assert.equal(parsed.length, 2, 'Header after leading blank line must be skipped, not imported as a student');
  assert.equal(parsed[0].absen, 1);
  assert.equal(parsed[0].name, 'Ahmad, S.Pd');
  assert.equal(parsed[0].nisn, '006');
  assert.equal(parsed[1].absen, 2);
  assert.equal(parsed[1].name, 'Bella "B" Sari');

  // Student #1 has NISN '006' copied into sheet.studentNumber; student #6 has NOT submitted -> must remain missing!
  const roster = store.createRoster('XI IPA', [
    { id: 'stu1', absen: 1, name: 'Ahmad', nisn: '006' },
    { id: 'stu6', absen: 6, name: 'Fajar', nisn: '012' }
  ]);
  const sheets = [
    { id: 'sh1', rosterStudentId: 'stu1', detectedAbsen: 1, studentName: 'Ahmad', studentNumber: '006' }
  ];
  const missing = store.computeMissingRosterStudents(roster, sheets);
  assert.equal(missing.length, 1, '3-digit studentNumber on already-matched student must not hide missing student #6');
  assert.equal(missing[0].absen, 6);
});

test('v3 Phase 2: tpTag persists and normalizes across all 6 question types, legacy backups, Packet B, and sample state', () => {
  const longTag = '  TP   1 - ' + 'A'.repeat(100) + '  ';
  const rawV3 = {
    schemaVersion: 3,
    activeExamId: 'ex_tp',
    rosters: [],
    exams: [
      {
        id: 'ex_tp',
        examInfo: { school: 'SMAN 1', teacher: 'Guru', subject: 'IPA', className: 'X-1' },
        answerKey: {
          kktp: 75,
          packetMode: 'ab',
          optionsCount: 4,
          pgKompleksOptionsCount: 5,
          menjodohkanOptionsCount: 5,
          pgKeys: [{ num: 1, key: 'A', weight: 2, tpTag: longTag }, { num: 2, key: 'B', weight: 2, tpTag: '   ' }],
          pgKompleksKeys: [{ num: 1, keys: ['A', 'C'], weight: 4, tpTag: '  TP 2   -  Kompleks ' }],
          benarSalahKeys: [{ num: 1, key: 'B', weight: 2, tpTag: 'TP 3 - BS' }],
          menjodohkanKeys: [{ num: 1, key: 'C', weight: 2, tpTag: 'TP 4 - Jodoh' }],
          isianSingkatKeys: [{ num: 1, key: 'Klorofil', weight: 3, tpTag: 'TP 5 - Isian' }],
          essayKeys: [{ num: 1, rubric: 'Rubrik', maxScore: 10, boxHeight: 4, tpTag: 'TP 6 - Essay' }],
          packetB: {
            pgKeys: [{ num: 1, key: 'D', weight: 2 }, { num: 2, key: 'C', weight: 2 }]
          }
        },
        sheets: []
      }
    ]
  };

  const norm = store.validateAndNormalizeState(rawV3);
  assert.ok(norm);
  assert.equal(norm.schemaVersion, 3);
  const k = norm.exams[0].answerKey;
  assert.equal(k.pgKeys[0].tpTag.length, 80);
  assert.ok(k.pgKeys[0].tpTag.startsWith('TP 1 - A'));
  assert.equal(k.pgKeys[1].tpTag, '');
  assert.equal(k.pgKompleksKeys[0].tpTag, 'TP 2 - Kompleks');
  assert.equal(k.benarSalahKeys[0].tpTag, 'TP 3 - BS');
  assert.equal(k.menjodohkanKeys[0].tpTag, 'TP 4 - Jodoh');
  assert.equal(k.isianSingkatKeys[0].tpTag, 'TP 5 - Isian');
  assert.equal(k.essayKeys[0].tpTag, 'TP 6 - Essay');
  // Packet B inherits base tpTag
  assert.equal(k.packetB.pgKeys[0].tpTag, k.pgKeys[0].tpTag);
  assert.equal(k.packetB.essayKeys[0].tpTag, 'TP 6 - Essay');

  // Default state initializes empty tpTag
  const def = store.createDefaultState();
  assert.equal(def.exams[0].answerKey.pgKeys[0].tpTag, '');
  assert.equal(def.exams[0].answerKey.essayKeys[0].tpTag, '');

  // Sample state seeds realistic TP tags on both bioExam and akmDraft
  const sample = store.createSampleState();
  assert.ok(sample.exams[0].answerKey.pgKeys.some(x => x.tpTag && x.tpTag.length > 0), 'bioExam PG should have sample tpTag');
  assert.ok(sample.exams[0].answerKey.essayKeys[0].tpTag.length > 0, 'bioExam Essay should have sample tpTag');
  assert.ok(sample.exams[1].answerKey.pgKompleksKeys[0].tpTag.length > 0, 'akmDraft PGK should have sample tpTag');
  assert.equal(sample.exams[1].answerKey.packetB.pgKeys[0].tpTag, sample.exams[1].answerKey.pgKeys[0].tpTag);
});

test('v3 Phase 3: computeAttachmentStats and pruneVerifiedAttachments clear ONLY verified sheet images/PDFs without losing scores', () => {
  const sample = store.createSampleState();
  const bio = store.getActiveExam(sample);
  const fakeImg = 'data:image/jpeg;base64,' + 'A'.repeat(2000);
  const fakePdf = 'data:application/pdf;base64,' + 'B'.repeat(1000);

  bio.sheets[0].verified = true;
  bio.sheets[0].imageData = fakeImg;
  bio.sheets[1].verified = true;
  bio.sheets[1].pdfDataUrl = fakePdf;
  bio.sheets[2].verified = false;
  bio.sheets[2].imageData = fakeImg;

  const beforeScore0 = bio.sheets[0].stats.finalGrade;
  const beforeAns0 = bio.sheets[0].pgAnswers.slice();

  const statsBefore = store.computeAttachmentStats(sample);
  assert.equal(statsBefore.verifiedCount, 2);
  assert.equal(statsBefore.verifiedBytes, fakeImg.length + fakePdf.length);
  assert.equal(statsBefore.unverifiedCount, 1);
  assert.equal(statsBefore.unverifiedBytes, fakeImg.length);
  assert.equal(statsBefore.totalCount, 3);

  const res = store.pruneVerifiedAttachments(sample);
  assert.equal(res.prunedCount, 2);
  assert.equal(res.freedBytes, fakeImg.length + fakePdf.length);
  assert.equal(bio.sheets[0].imageData, null);
  assert.equal(bio.sheets[1].pdfDataUrl, null);
  assert.equal(bio.sheets[2].imageData, fakeImg, 'Unverified sheet photo must remain intact');
  assert.equal(bio.sheets[0].stats.finalGrade, beforeScore0, 'Verified score must remain intact');
  assert.deepEqual(bio.sheets[0].pgAnswers, beforeAns0, 'Verified answers must remain intact');

  const statsAfter = store.computeAttachmentStats(sample);
  assert.equal(statsAfter.verifiedCount, 0);
  assert.equal(statsAfter.verifiedBytes, 0);
  assert.equal(statsAfter.unverifiedCount, 1);
});

test('v3 Phase 3: exportSingleExamPackage and importSingleExamPackage support MGMP template & full exam sharing cleanly', () => {
  const sample = store.createSampleState();
  const bio = store.getActiveExam(sample);
  const akm = sample.exams[1];

  // Default template export strips sheets and foreign rosterId, keeps keys/tpTag/packetB
  const tplPkg = store.exportSingleExamPackage(akm);
  assert.equal(tplPkg.format, 'sikoreksi-exam-package');
  assert.equal(tplPkg.schemaVersion, 3);
  assert.equal(tplPkg.includeSheets, false);
  assert.equal(tplPkg.exam.sheets.length, 0);
  assert.equal(tplPkg.exam.rosterId, null);
  assert.ok(tplPkg.exam.answerKey.packetB);
  assert.ok(tplPkg.exam.answerKey.pgKeys[0].tpTag.length > 0);

  // Full export retains student sheets
  const fullPkg = store.exportSingleExamPackage(bio, { includeSheets: true });
  assert.equal(fullPkg.includeSheets, true);
  assert.equal(fullPkg.exam.sheets.length, 5);

  // Import into a different teacher's device (no matching roster) -> new unique ID, rosterId & sheet.rosterStudentId cleared
  const imp1 = store.importSingleExamPackage(fullPkg, []);
  assert.ok(imp1 && imp1.exam);
  assert.notEqual(imp1.exam.id, bio.id);
  assert.equal(imp1.exam.rosterId, null, 'Foreign rosterId must be cleared on import');
  assert.equal(imp1.exam.sheets.every(s => s.rosterStudentId === null), true, 'Foreign sheet.rosterStudentId must be cleared when exam.rosterId is cleared');
  assert.equal(imp1.sheetsCount, 5);
  assert.equal(imp1.exam.sheets[0].stats.finalGrade, 100);

  // Import when matching roster exists locally -> preserves rosterId & sheet.rosterStudentId
  const imp2 = store.importSingleExamPackage(fullPkg, sample.rosters);
  assert.equal(imp2.exam.rosterId, bio.rosterId);
  assert.equal(imp2.exam.sheets[0].rosterStudentId, bio.sheets[0].rosterStudentId);
  assert.notEqual(imp2.exam.id, imp1.exam.id);

  // Import also accepts bare v2/v3 backup or single exam object, and rejects garbage
  const impFromBackup = store.importSingleExamPackage(sample, []);
  assert.ok(impFromBackup && impFromBackup.exam.examInfo.subject.includes('Biologi'));
  assert.equal(store.importSingleExamPackage(null), null);
  assert.equal(store.importSingleExamPackage({ format: 'bad' }), null);
});
