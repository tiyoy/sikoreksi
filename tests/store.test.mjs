import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const store = require('../js/store.js');

test('createDefaultState initializes valid v2 SIKOREKSI multi-exam defaults', () => {
  const state = store.createDefaultState();
  assert.equal(store.DB_NAME, 'SIKOREKSI_DB');
  assert.equal(store.FALLBACK_KEY, 'SIKOREKSI_STATE_FALLBACK');
  assert.equal(store.SCHEMA_VERSION, 2);
  assert.equal(state.schemaVersion, 2);
  assert.equal(state.exams.length, 1);
  assert.equal(state.activeExamId, state.exams[0].id);

  const exam = store.getActiveExam(state);
  assert.equal(exam.answerKey.pgCount, 10);
  assert.equal(exam.answerKey.essayCount, 2);
  assert.equal(exam.answerKey.optionsCount, 5);
  assert.equal(exam.answerKey.kktp, 75);
  assert.equal(exam.answerKey.ljkOptionShape, 'circle');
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
  assert.equal(migrated.schemaVersion, 2);
  assert.equal(migrated.exams.length, 1);

  const exam = store.getActiveExam(migrated);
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
});
