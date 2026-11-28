import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const scoring = require('../js/scoring.js');

test('getMaxPossibleScore sums PG weights and essay max scores', () => {
  const answerKey = {
    pgKeys: [
      { num: 1, key: 'A', weight: 2 },
      { num: 2, key: 'B', weight: 1.5 },
      { num: 3, key: 'C', weight: 2.5 }
    ],
    essayKeys: [
      { num: 1, rubric: 'test', maxScore: 10 },
      { num: 2, rubric: 'test2', maxScore: 4 }
    ]
  };
  assert.equal(scoring.getMaxPossibleScore(answerKey), 20);
  assert.equal(scoring.getMaxPossibleScore({ pgKeys: [], essayKeys: [] }), 0);
});

test('recalculateSheetScore computes weighted PG, clamped Essay, and finalGrade safely', () => {
  const answerKey = {
    pgKeys: [
      { num: 1, key: 'A', weight: 2 },
      { num: 2, key: 'C', weight: 3 },
      { num: 3, key: 'D', weight: 2 },
      { num: 4, key: 'E', weight: 3 }
    ],
    essayKeys: [{ num: 1, rubric: 'rubrik', maxScore: 10 }]
  };

  const sheet = {
    pgAnswers: ['a', 'C', 'B', ''],
    essayScores: [7.5]
  };

  const stats = scoring.recalculateSheetScore(sheet, answerKey);
  assert.deepEqual(stats, {
    correct: 2,
    wrong: 1,
    empty: 1,
    pgScore: 5,
    pgKompleksScore: 0,
    benarSalahScore: 0,
    menjodohkanScore: 0,
    isianSingkatScore: 0,
    essayScore: 7.5,
    objectiveScore: 5,
    totalScore: 12.5,
    maxScore: 20,
    finalGrade: 62.5
  });

  // Clamp out-of-bounds essay scores
  const clampedSheet = { pgAnswers: ['A', 'C', 'D', 'E'], essayScores: [99] };
  const clampedStats = scoring.recalculateSheetScore(clampedSheet, answerKey);
  assert.equal(clampedStats.essayScore, 10);
  assert.equal(clampedStats.finalGrade, 100);

  const negSheet = { pgAnswers: ['', '', '', ''], essayScores: [-5] };
  assert.equal(scoring.recalculateSheetScore(negSheet, answerKey).essayScore, 0);
});

test('recalculateSheetScore handles zero maxScore without NaN or Infinity', () => {
  const emptyKey = { pgKeys: [], essayKeys: [] };
  const sheet = { pgAnswers: [], essayScores: [] };
  const stats = scoring.recalculateSheetScore(sheet, emptyKey);
  assert.equal(stats.maxScore, 0);
  assert.equal(stats.finalGrade, 0);
  assert.equal(Number.isNaN(stats.finalGrade), false);
});

test('normalizeSheetArrays resizes answer arrays cleanly while preserving surviving entries', () => {
  const sheet = {
    pgAnswers: ['A', 'B', 'C'],
    pgFlags: ['ok', 'ok', 'double'],
    essayAnswers: ['jawab 1'],
    essayScores: [8],
    essayAiNotes: ['catatan 1']
  };

  // Expand to 5 PG, 2 Essay
  const expandedKey = {
    pgKeys: Array.from({ length: 5 }, (_, i) => ({ num: i + 1, key: 'A', weight: 1 })),
    essayKeys: [
      { num: 1, rubric: '', maxScore: 10 },
      { num: 2, rubric: '', maxScore: 10 }
    ]
  };
  scoring.normalizeSheetArrays(sheet, expandedKey);
  assert.deepEqual(sheet.pgAnswers, ['A', 'B', 'C', '', '']);
  assert.deepEqual(sheet.pgFlags, ['ok', 'ok', 'double', 'empty', 'empty']);
  assert.deepEqual(sheet.essayAnswers, ['jawab 1', '']);
  assert.deepEqual(sheet.essayScores, [8, 0]);
  assert.deepEqual(sheet.essayAiNotes, ['catatan 1', '']);

  // Shrink to 2 PG, 0 Essay
  const shrunkKey = {
    pgKeys: [{ num: 1, key: 'A', weight: 1 }, { num: 2, key: 'B', weight: 1 }],
    essayKeys: []
  };
  scoring.normalizeSheetArrays(sheet, shrunkKey);
  assert.deepEqual(sheet.pgAnswers, ['A', 'B']);
  assert.deepEqual(sheet.pgFlags, ['ok', 'ok']);
  assert.deepEqual(sheet.essayAnswers, []);
  assert.deepEqual(sheet.essayScores, []);
  assert.deepEqual(sheet.essayAiNotes, []);
});

test('computeClassStats ignores unverified sheets and calculates KPI + 5 buckets', () => {
  const sheets = [
    { verified: true, stats: { finalGrade: 55 } },
    { verified: true, stats: { finalGrade: 65 } },
    { verified: true, stats: { finalGrade: 75 } },
    { verified: true, stats: { finalGrade: 84 } },
    { verified: true, stats: { finalGrade: 95 } },
    { verified: false, stats: { finalGrade: 10 } }
  ];

  const res = scoring.computeClassStats(sheets, 75);
  assert.equal(res.totalVerified, 5);
  assert.equal(res.passCount, 3);
  assert.equal(res.failCount, 2);
  assert.equal(res.passPct, 60);
  assert.equal(res.avg, 74.8);
  assert.equal(res.max, 95);
  assert.equal(res.min, 55);
  assert.deepEqual(res.buckets, [1, 1, 1, 1, 1]);

  const empty = scoring.computeClassStats([{ verified: false, stats: { finalGrade: 90 } }], 75);
  assert.equal(empty.totalVerified, 0);
  assert.deepEqual(empty.buckets, [0, 0, 0, 0, 0]);
});

test('computeItemAnalysis classifies Mudah/Sedang/Sulit, easiest/hardest, remedial/enrichment', () => {
  const answerKey = {
    kktp: 75,
    pgKeys: [
      { num: 1, key: 'A', weight: 1 },
      { num: 2, key: 'B', weight: 1 },
      { num: 3, key: 'C', weight: 1 }
    ],
    essayKeys: []
  };

  const sheets = [
    { verified: true, studentName: 'Ani', pgAnswers: ['A', 'B', 'C'], stats: { finalGrade: 100 } },
    { verified: true, studentName: 'Budi', pgAnswers: ['A', 'B', 'A'], stats: { finalGrade: 66.7 } },
    { verified: true, studentName: 'Citra', pgAnswers: ['A', 'D', 'A'], stats: { finalGrade: 33.3 } },
    { verified: true, studentName: 'Dodi', pgAnswers: ['A', 'D', 'A'], stats: { finalGrade: 33.3 } },
    { verified: false, studentName: 'Unverified', pgAnswers: ['D', 'D', 'D'], stats: { finalGrade: 0 } }
  ];

  const analysis = scoring.computeItemAnalysis(sheets, answerKey);
  assert.equal(analysis.items.length, 3);
  assert.equal(analysis.items[0].pctCorrect, 100);
  assert.equal(analysis.items[0].difficulty, 'Mudah');
  assert.equal(analysis.items[1].pctCorrect, 50);
  assert.equal(analysis.items[1].difficulty, 'Sedang');
  assert.equal(analysis.items[2].pctCorrect, 25);
  assert.equal(analysis.items[2].difficulty, 'Sulit');
  assert.equal(analysis.easiest.num, 1);
  assert.equal(analysis.hardest.num, 3);
  assert.deepEqual(analysis.enrichmentStudents.map(s => s.studentName), ['Ani']);
  assert.deepEqual(analysis.remedialStudents.map(s => s.studentName), ['Budi', 'Citra', 'Dodi']);

  // Empty edge case
  const emptyAnalysis = scoring.computeItemAnalysis([], { kktp: 75, pgKeys: [], essayKeys: [] });
  assert.deepEqual(emptyAnalysis.items, []);
  assert.equal(emptyAnalysis.easiest, null);
  assert.equal(emptyAnalysis.hardest, null);
});

test('evaluateEssayByRubric scores based on Indonesian keyword overlap with stem matching', () => {
  const rubric = 'Menjelaskan perbedaan pembuluh arteri dinding tebal mengalirkan darah keluar jantung dan vena dinding tipis memiliki katup menuju jantung.';
  const strongAnswer = 'Arteri memiliki dinding tebal dan mengalir darah keluar jantung, sedangkan vena berdinding tipis punya katup menuju jantung.';
  const resStrong = scoring.evaluateEssayByRubric(strongAnswer, rubric, 10);
  assert.ok(resStrong.recommendedScore >= 7 && resStrong.recommendedScore <= 10);
  assert.equal((resStrong.recommendedScore * 2) % 1, 0); // multiple of 0.5
  assert.ok(resStrong.matchedKeywords.includes('arteri'));
  assert.ok(resStrong.matchedKeywords.includes('vena'));
  assert.ok(resStrong.note.length > 0);

  const weakAnswer = 'Belum sempat menjawab.';
  const resWeak = scoring.evaluateEssayByRubric(weakAnswer, rubric, 10);
  assert.equal(resWeak.recommendedScore, 0);
  assert.ok(resWeak.missingKeywords.length > 0);

  const noRubric = scoring.evaluateEssayByRubric('Jawaban apa saja', '', 10);
  assert.equal(noRubric.recommendedScore, 0);
  assert.match(noRubric.note, /manual/i);
});

test('normalizeSheetArrays sanitizes invalid pgAnswers and pgFlags against XSS payloads', () => {
  const key4 = {
    optionsCount: 4,
    pgKeys: [
      { num: 1, key: 'A', weight: 1 },
      { num: 2, key: 'B', weight: 1 }
    ],
    essayKeys: []
  };
  const sheet = {
    pgAnswers: ['<img src=x onerror=alert(1)>', 'E'],
    pgFlags: ['<script>', 'unclear']
  };
  scoring.normalizeSheetArrays(sheet, key4);
  assert.deepEqual(sheet.pgAnswers, ['', '']);
  assert.deepEqual(sheet.pgFlags, ['empty', 'unclear']);
});

test('scorePgKompleksItem supports partial AKM scoring (clamped >= 0) and exact mode', () => {
  assert.equal(scoring.scorePgKompleksItem(['A', 'C'], ['A', 'C'], 4, 'partial'), 4);
  assert.equal(scoring.scorePgKompleksItem(['A', 'C'], ['A', 'C'], 4, 'exact'), 4);
  assert.equal(scoring.scorePgKompleksItem(['A'], ['A', 'C'], 4, 'partial'), 2);
  assert.equal(scoring.scorePgKompleksItem(['A'], ['A', 'C'], 4, 'exact'), 0);
  // 1 right, 2 wrong -> (1 - 2) / 2 = -0.5 -> clamped to 0
  assert.equal(scoring.scorePgKompleksItem(['A', 'B', 'D'], ['A', 'C'], 4, 'partial'), 0);
  assert.equal(scoring.scorePgKompleksItem([], ['A', 'C'], 4, 'partial'), 0);
});

test('evaluateShortAnswer matches pipe-separated variants with optional case sensitivity', () => {
  const resInsensitive = scoring.evaluateShortAnswer('  dki   jakarta ', 'Jakarta | DKI Jakarta', 2, false);
  assert.equal(resInsensitive.matched, true);
  assert.equal(resInsensitive.recommendedScore, 2);

  const resSensitive = scoring.evaluateShortAnswer('dki jakarta', 'Jakarta | DKI Jakarta', 2, true);
  assert.equal(resSensitive.matched, false);
  assert.equal(resSensitive.recommendedScore, 0);

  const resEmpty = scoring.evaluateShortAnswer('', 'Jakarta', 2, false);
  assert.equal(resEmpty.matched, false);
  assert.equal(resEmpty.recommendedScore, 0);
});

test('recalculateSheetScore and computeItemAnalysis handle all 6 question types accurately', () => {
  const answerKey = {
    kktp: 75,
    optionsCount: 4,
    pgKompleksOptionsCount: 4,
    pgKompleksScoring: 'partial',
    menjodohkanOptionsCount: 4,
    pgKeys: [{ num: 1, key: 'A', weight: 2 }],
    pgKompleksKeys: [{ num: 1, keys: ['A', 'C'], weight: 4 }],
    benarSalahKeys: [{ num: 1, key: 'B', weight: 2 }],
    menjodohkanKeys: [{ num: 1, key: 'D', weight: 2 }],
    isianSingkatKeys: [{ num: 1, key: 'Fotosintesis', weight: 2, rubric: '', caseSensitive: false }],
    essayKeys: [{ num: 1, rubric: 'Klorofil menyerap cahaya matahari', maxScore: 8, boxHeight: 5 }]
  };

  assert.equal(scoring.getMaxPossibleScore(answerKey), 20);

  const sheet = {
    verified: true,
    studentName: 'Sari',
    pgAnswers: ['A'],
    pgKompleksAnswers: [['A']], // partial: 2/4
    benarSalahAnswers: ['B'],   // 2/2
    menjodohkanAnswers: ['D'],  // 2/2
    isianSingkatAnswers: ['fotosintesis'],
    isianSingkatScores: [2],    // 2/2
    essayAnswers: ['Klorofil menyerap cahaya'],
    essayScores: [6]            // 6/8
  };

  scoring.normalizeSheetArrays(sheet, answerKey);
  const stats = scoring.recalculateSheetScore(sheet, answerKey);
  assert.equal(stats.pgScore, 2);
  assert.equal(stats.pgKompleksScore, 2);
  assert.equal(stats.benarSalahScore, 2);
  assert.equal(stats.menjodohkanScore, 2);
  assert.equal(stats.isianSingkatScore, 2);
  assert.equal(stats.essayScore, 6);
  assert.equal(stats.totalScore, 16);
  assert.equal(stats.maxScore, 20);
  assert.equal(stats.finalGrade, 80);

  const analysis = scoring.computeItemAnalysis([sheet], answerKey);
  assert.equal(analysis.items.length, 4); // PG + PGK + B/S + Menjodohkan
  assert.equal(analysis.items[0].typeLabel, 'PG #1');
  assert.equal(analysis.items[1].typeLabel, 'PGK #1');
  assert.equal(analysis.items[1].pctCorrect, 0); // partial is not full correct
  assert.equal(analysis.items[2].typeLabel, 'B/S #1');
  assert.equal(analysis.items[3].typeLabel, 'Jodoh #1');
});

test('validateExamDraft blocks invalid configs and passes complete 6-type drafts', () => {
  const validInfo = { school: 'SMAN 1', teacher: 'Ibu Ani', subject: 'IPA', className: 'X-1', studentsCount: 30 };
  const badKey = {
    kktp: 120,
    optionsCount: 4,
    pgKompleksOptionsCount: 4,
    menjodohkanOptionsCount: 4,
    defaultEssayBoxHeight: 4,
    pgKeys: [],
    pgKompleksKeys: [{ num: 1, keys: [], weight: 2 }],
    benarSalahKeys: [{ num: 1, key: 'X', weight: 0 }],
    menjodohkanKeys: [{ num: 1, key: 'Z', weight: 1 }],
    isianSingkatKeys: [{ num: 1, key: '   ', weight: 2 }],
    essayKeys: [{ num: 1, rubric: '', maxScore: 0, boxHeight: 1 }]
  };

  const invalidRes = scoring.validateExamDraft({ school: '', teacher: '', subject: '', className: '' }, badKey, { requireExamInfo: true });
  assert.equal(invalidRes.valid, false);
  assert.ok(invalidRes.errors.length >= 8, `Expected >= 8 validation errors, got ${invalidRes.errors.length}`);

  const emptyKey = {
    kktp: 75, optionsCount: 5, pgKompleksOptionsCount: 5, menjodohkanOptionsCount: 5, defaultEssayBoxHeight: 4,
    pgKeys: [], pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: []
  };
  const zeroQ = scoring.validateExamDraft(validInfo, emptyKey, { requireExamInfo: false });
  assert.equal(zeroQ.valid, false);

  const goodKey = {
    kktp: 75,
    optionsCount: 4,
    pgKompleksOptionsCount: 5,
    menjodohkanOptionsCount: 5,
    defaultEssayBoxHeight: 5,
    pgKeys: [{ num: 1, key: 'A', weight: 2 }],
    pgKompleksKeys: [{ num: 1, keys: ['A', 'D'], weight: 3 }],
    benarSalahKeys: [{ num: 1, key: 'S', weight: 1 }],
    menjodohkanKeys: [{ num: 1, key: 'C', weight: 2 }],
    isianSingkatKeys: [{ num: 1, key: 'Jakarta | DKI', weight: 2, rubric: '', caseSensitive: false }],
    essayKeys: [{ num: 1, rubric: 'Jelaskan proses fotosintesis', maxScore: 10, boxHeight: 6 }]
  };
  const validRes = scoring.validateExamDraft(validInfo, goodKey, { requireExamInfo: true });
  assert.equal(validRes.valid, true, `Unexpected errors: ${JSON.stringify(validRes.errors)}`);
  assert.equal(validRes.errors.length, 0);
});

test('syncPacketBStructure and resolveEffectiveAnswerKey keep Packet B aligned with Packet A changes', () => {
  const key = {
    kktp: 75,
    packetMode: 'ab',
    optionsCount: 4,
    pgKompleksOptionsCount: 4,
    menjodohkanOptionsCount: 4,
    pgKompleksScoring: 'partial',
    pgKeys: [
      { num: 1, key: 'A', weight: 2 },
      { num: 2, key: 'C', weight: 3 },
      { num: 3, key: 'D', weight: 2 }
    ],
    pgKompleksKeys: [{ num: 1, keys: ['A', 'C'], weight: 4 }],
    benarSalahKeys: [{ num: 1, key: 'B', weight: 2 }],
    menjodohkanKeys: [{ num: 1, key: 'D', weight: 2 }],
    isianSingkatKeys: [{ num: 1, key: 'Fotosintesis', weight: 3, rubric: 'A', caseSensitive: false }],
    essayKeys: [{ num: 1, rubric: 'Rubrik A', maxScore: 10, boxHeight: 5 }],
    packetB: {
      pgKeys: [
        { num: 1, key: 'E', weight: 1 }, // E out of range for 4 opts -> resets cleanly
        { num: 2, key: 'B', weight: 1 }  // weight syncs to 3
      ],
      pgKompleksKeys: [{ num: 1, keys: ['B', 'F'], weight: 1 }], // F out of range -> kept ['B']
      benarSalahKeys: [{ num: 1, key: 'S', weight: 1 }],
      menjodohkanKeys: [{ num: 1, key: 'A', weight: 1 }],
      isianSingkatKeys: [{ num: 1, key: 'Respirasi', weight: 1, rubric: 'B', caseSensitive: true }],
      essayKeys: [{ num: 1, rubric: 'Rubrik B', maxScore: 5, boxHeight: 2 }]
    }
  };

  const synced = scoring.syncPacketBStructure(key);
  assert.equal(synced.pgKeys.length, 3);
  assert.equal(synced.pgKeys[0].key, 'A'); // clamped out-of-range E
  assert.equal(synced.pgKeys[0].weight, 2);
  assert.equal(synced.pgKeys[1].key, 'B'); // preserved
  assert.equal(synced.pgKeys[1].weight, 3);
  assert.equal(synced.pgKeys[2].key, 'D'); // initialized from Packet A
  assert.deepEqual(synced.pgKompleksKeys[0].keys, ['B']);
  assert.equal(synced.pgKompleksKeys[0].weight, 4);
  assert.equal(synced.benarSalahKeys[0].key, 'S');
  assert.equal(synced.menjodohkanKeys[0].key, 'A');
  assert.equal(synced.isianSingkatKeys[0].key, 'Respirasi');
  assert.equal(synced.isianSingkatKeys[0].caseSensitive, false); // synced with A
  assert.equal(synced.essayKeys[0].rubric, 'Rubrik B');
  assert.equal(synced.essayKeys[0].maxScore, 10);
  assert.equal(synced.essayKeys[0].boxHeight, 5);

  const effA = scoring.resolveEffectiveAnswerKey(key, 'A');
  const effB = scoring.resolveEffectiveAnswerKey(key, 'B');
  assert.equal(effA.pgKeys[1].key, 'C');
  assert.equal(effB.pgKeys[1].key, 'B');
  assert.equal(effB.kktp, 75);
});

test('recalculateSheetScore and computeItemAnalysis evaluate Packet A and Packet B students together', () => {
  const key = {
    kktp: 75,
    packetMode: 'ab',
    optionsCount: 4,
    pgKompleksOptionsCount: 4,
    pgKompleksScoring: 'partial',
    menjodohkanOptionsCount: 4,
    pgKeys: [
      { num: 1, key: 'A', weight: 2 },
      { num: 2, key: 'B', weight: 2 }
    ],
    pgKompleksKeys: [{ num: 1, keys: ['A', 'C'], weight: 4 }],
    benarSalahKeys: [{ num: 1, key: 'B', weight: 2 }],
    menjodohkanKeys: [{ num: 1, key: 'D', weight: 2 }],
    isianSingkatKeys: [],
    essayKeys: [],
    packetB: {
      pgKeys: [
        { num: 1, key: 'D', weight: 2 },
        { num: 2, key: 'C', weight: 2 }
      ],
      pgKompleksKeys: [{ num: 1, keys: ['B', 'D'], weight: 4 }],
      benarSalahKeys: [{ num: 1, key: 'S', weight: 2 }],
      menjodohkanKeys: [{ num: 1, key: 'A', weight: 2 }],
      isianSingkatKeys: [],
      essayKeys: []
    }
  };

  const stuA = {
    verified: true,
    studentName: 'Ani (A)',
    packet: 'A',
    pgAnswers: ['A', 'B'],
    pgKompleksAnswers: [['A', 'C']],
    benarSalahAnswers: ['B'],
    menjodohkanAnswers: ['D']
  };
  const stuB = {
    verified: true,
    studentName: 'Budi (B)',
    packet: 'B',
    pgAnswers: ['D', 'A'], // #1 right, #2 wrong for Packet B
    pgKompleksAnswers: [['B', 'D']],
    benarSalahAnswers: ['S'],
    menjodohkanAnswers: ['A']
  };

  const stA = scoring.recalculateSheetScore(stuA, key);
  const stB = scoring.recalculateSheetScore(stuB, key);
  assert.equal(stA.finalGrade, 100);
  assert.equal(stB.correct, 4);
  assert.equal(stB.wrong, 1);
  assert.equal(stB.totalScore, 10);
  assert.equal(stB.finalGrade, 83.3);

  const analysis = scoring.computeItemAnalysis([stuA, stuB], key);
  assert.equal(analysis.items[0].pctCorrect, 100); // Both got #1 right on their own packet
  assert.equal(analysis.items[0].key, 'A | D');
  assert.equal(analysis.items[1].pctCorrect, 50);  // Ani right, Budi wrong
  assert.equal(analysis.items[2].pctCorrect, 100); // PGK #1 both right
  assert.equal(analysis.items[2].key, 'A,C | B,D');
});

test('validateExamDraft checks Packet B keys when packetMode is ab and marks errors with packet B', () => {
  const key = {
    kktp: 75,
    packetMode: 'ab',
    optionsCount: 4,
    pgKompleksOptionsCount: 4,
    menjodohkanOptionsCount: 4,
    defaultEssayBoxHeight: 4,
    pgKeys: [{ num: 1, key: 'A', weight: 2 }],
    pgKompleksKeys: [{ num: 1, keys: ['A'], weight: 2 }],
    benarSalahKeys: [{ num: 1, key: 'B', weight: 1 }],
    menjodohkanKeys: [{ num: 1, key: 'C', weight: 1 }],
    isianSingkatKeys: [{ num: 1, key: 'Jakarta', weight: 2, rubric: '', caseSensitive: false }],
    essayKeys: [{ num: 1, rubric: 'Rubrik A', maxScore: 10, boxHeight: 4 }],
    packetB: {
      pgKeys: [{ num: 1, key: 'Z', weight: 2 }],
      pgKompleksKeys: [{ num: 1, keys: [], weight: 2 }],
      benarSalahKeys: [{ num: 1, key: 'B', weight: 1 }],
      menjodohkanKeys: [{ num: 1, key: 'C', weight: 1 }],
      isianSingkatKeys: [{ num: 1, key: '   ', weight: 2 }],
      essayKeys: [{ num: 1, rubric: '', maxScore: 10, boxHeight: 4 }]
    }
  };

  const res = scoring.validateExamDraft({}, key, { requireExamInfo: false });
  assert.equal(res.valid, false);
  const bErrors = res.errors.filter(e => e.packet === 'B');
  assert.equal(bErrors.length, 4);
  assert.ok(bErrors.every(e => e.message.startsWith('[Paket B] ')));
});

test('v3 Phase 2: computeItemAnalysis computes 27% Discrimination Index, classifications, and N < 4 guard', () => {
  const key = {
    kktp: 75,
    optionsCount: 4,
    pgKompleksOptionsCount: 4,
    pgKompleksScoring: 'partial',
    pgKeys: [
      { num: 1, key: 'A', weight: 2, tpTag: 'TP 1' }, // perfect discriminator (D=1.0)
      { num: 2, key: 'B', weight: 2, tpTag: 'TP 1' }, // moderate (D=0.5)
      { num: 3, key: 'C', weight: 2, tpTag: 'TP 2' }, // flat (D=0.0 -> Jelek/Revisi)
      { num: 4, key: 'D', weight: 2, tpTag: 'TP 2' }  // inverted (D=-0.5 -> Jelek/Revisi + inverted)
    ],
    pgKompleksKeys: [{ num: 1, keys: ['A', 'C'], weight: 4, tpTag: 'TP 2' }],
    benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: []
  };

  // N = 3 (< 4) -> Sampel < 4
  const smallSheets = [
    { id: 's1', verified: true, studentName: 'A', pgAnswers: ['A', 'B', 'C', 'D'], pgKompleksAnswers: [['A', 'C']], stats: { finalGrade: 100, totalScore: 12 } },
    { id: 's2', verified: true, studentName: 'B', pgAnswers: ['A', 'B', 'C', 'A'], pgKompleksAnswers: [['A']], stats: { finalGrade: 75, totalScore: 9 } },
    { id: 's3', verified: true, studentName: 'C', pgAnswers: ['B', 'A', 'C', 'A'], pgKompleksAnswers: [[]], stats: { finalGrade: 16.7, totalScore: 2 } }
  ];
  const smallRes = scoring.computeItemAnalysis(smallSheets, key);
  assert.equal(smallRes.items[0].discrimination, null);
  assert.equal(smallRes.items[0].discriminationLabel, 'Sampel < 4');
  assert.equal(smallRes.items[0].groupSize, 0);
  assert.equal(smallRes.revisionItems.length, 0);

  // N = 8 -> groupSize = Math.round(8 * 0.27) = 2 (top 2 vs bottom 2)
  const sheets8 = [
    { id: 'u1', verified: true, studentName: 'Top 1', pgAnswers: ['A', 'B', 'C', 'A'], pgKompleksAnswers: [['A', 'C']], stats: { finalGrade: 95, totalScore: 11 } },
    { id: 'u2', verified: true, studentName: 'Top 2', pgAnswers: ['A', 'A', 'C', 'A'], pgKompleksAnswers: [['A', 'C']], stats: { finalGrade: 85, totalScore: 10 } },
    { id: 'm1', verified: true, studentName: 'Mid 1', pgAnswers: ['A', 'B', 'C', 'D'], pgKompleksAnswers: [['A']], stats: { finalGrade: 70, totalScore: 8 } },
    { id: 'm2', verified: true, studentName: 'Mid 2', pgAnswers: ['A', 'B', 'C', 'A'], pgKompleksAnswers: [['A']], stats: { finalGrade: 65, totalScore: 7 } },
    { id: 'm3', verified: true, studentName: 'Mid 3', pgAnswers: ['B', 'B', 'C', 'A'], pgKompleksAnswers: [['A']], stats: { finalGrade: 55, totalScore: 6 } },
    { id: 'm4', verified: true, studentName: 'Mid 4', pgAnswers: ['B', 'A', 'C', 'A'], pgKompleksAnswers: [[]], stats: { finalGrade: 45, totalScore: 5 } },
    { id: 'l1', verified: true, studentName: 'Low 1', pgAnswers: ['B', 'A', 'C', 'D'], pgKompleksAnswers: [['A']], stats: { finalGrade: 30, totalScore: 3 } },
    { id: 'l2', verified: true, studentName: 'Low 2', pgAnswers: ['C', 'A', 'C', 'A'], pgKompleksAnswers: [[]], stats: { finalGrade: 20, totalScore: 2 } }
  ];
  const res8 = scoring.computeItemAnalysis(sheets8, key);
  assert.equal(res8.sampleSize, 8);
  assert.equal(res8.items[0].groupSize, 2);
  assert.equal(res8.items[0].discrimination, 1);
  assert.equal(res8.items[0].discriminationLabel, 'Baik Sekali');
  assert.equal(res8.items[0].upperPct, 100);
  assert.equal(res8.items[0].lowerPct, 0);

  assert.equal(res8.items[1].discrimination, 0.5);
  assert.equal(res8.items[1].discriminationLabel, 'Baik Sekali');

  assert.equal(res8.items[2].discrimination, 0);
  assert.equal(res8.items[2].discriminationLabel, 'Jelek / Revisi');
  assert.equal(res8.items[2].discriminationInverted, false);

  assert.equal(res8.items[3].discrimination, -0.5);
  assert.equal(res8.items[3].discriminationLabel, 'Jelek / Revisi');
  assert.equal(res8.items[3].discriminationInverted, true);

  // PGK partial credit discrimination: Upper=[1.0, 1.0]=1.0, Lower=[0.5, 0]=0.25 -> D = 0.75
  assert.equal(res8.items[4].discrimination, 0.75);
  assert.equal(res8.items[4].discriminationLabel, 'Baik Sekali');
  assert.equal(res8.revisionItems.length, 2);

  // Boundary classification helper checks
  assert.equal(scoring.classifyDiscrimination(0.4), 'Baik Sekali');
  assert.equal(scoring.classifyDiscrimination(0.33), 'Baik');
  assert.equal(scoring.classifyDiscrimination(0.2), 'Cukup');
  assert.equal(scoring.classifyDiscrimination(0.19), 'Jelek / Revisi');
  assert.equal(scoring.classifyDiscrimination(null), 'Sampel < 4');
});

test('v3 Phase 2: Distractor Analysis detects key, effective, non-functional, misleading, and guards Multi-Packet A/B', () => {
  // 20 students answering PG #1 (key 'A'): A=6 (30%), B=10 (50% misleading > key), C=3 (15% effective), D=0 (0% non-functional), Empty=1 (5%)
  const pgKey = {
    kktp: 75,
    optionsCount: 4,
    pgKeys: [{ num: 1, key: 'A', weight: 2 }],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: []
  };
  const answers = [
    ...Array(6).fill('A'),
    ...Array(10).fill('B'),
    ...Array(3).fill('C'),
    ''
  ];
  const sheets = answers.map((ans, i) => ({
    id: `s${i}`, verified: true, studentName: `Siswa ${i}`, pgAnswers: [ans], stats: { finalGrade: ans === 'A' ? 100 : 0, totalScore: ans === 'A' ? 2 : 0 }
  }));

  const res = scoring.computeItemAnalysis(sheets, pgKey);
  const d = res.items[0].distractors;
  assert.equal(d.mixedPacketKeys, false);
  assert.equal(d.emptyCount, 1);
  assert.equal(d.emptyPct, 5);
  const byOpt = Object.fromEntries(d.options.map(o => [o.opt, o]));
  assert.equal(byOpt.A.status, 'key');
  assert.equal(byOpt.A.pct, 30);
  assert.equal(byOpt.B.status, 'misleading');
  assert.equal(byOpt.B.pct, 50);
  assert.equal(byOpt.C.status, 'effective');
  assert.equal(byOpt.C.pct, 15);
  assert.equal(byOpt.D.status, 'non-functional');
  assert.equal(byOpt.D.pct, 0);
  assert.deepEqual(d.misleadingOpts, ['B']);
  assert.deepEqual(d.nonFunctionalOpts, ['D']);
  assert.equal(d.effectiveCount, 1);

  // Multi-packet A/B guard
  const abKey = {
    kktp: 75,
    packetMode: 'ab',
    optionsCount: 4,
    pgKeys: [{ num: 1, key: 'A', weight: 2 }],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: [],
    packetB: {
      pgKeys: [{ num: 1, key: 'D', weight: 2 }],
      pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: []
    }
  };
  const abSheets = [
    { id: 'a1', verified: true, packet: 'A', studentName: 'Ani', pgAnswers: ['A'], stats: { finalGrade: 100 } },
    { id: 'a2', verified: true, packet: 'A', studentName: 'Budi', pgAnswers: ['B'], stats: { finalGrade: 0 } }
  ];
  const allRes = scoring.computeItemAnalysis(abSheets, abKey, { packetFilter: 'ALL' });
  assert.equal(allRes.items[0].distractors.mixedPacketKeys, true);
  assert.equal(allRes.items[0].distractors.options.length, 0);

  const pktARes = scoring.computeItemAnalysis(abSheets, abKey, { packetFilter: 'A' });
  assert.equal(pktARes.packetFilter, 'A');
  assert.equal(pktARes.items[0].distractors.mixedPacketKeys, false);
  assert.equal(pktARes.items[0].key, 'A');
  assert.equal(pktARes.items[0].distractors.options.find(o => o.opt === 'A').status, 'key');

  // Filtering Packet B when 0 Packet B sheets exist -> clean empty, zero NaN
  const pktBRes = scoring.computeItemAnalysis(abSheets, abKey, { packetFilter: 'B' });
  assert.equal(pktBRes.sampleSize, 0);
  assert.equal(pktBRes.items.length, 0);
  assert.equal(pktBRes.tpMastery.groups.length, 0);
  assert.equal(pktBRes.remedialDetails.length, 0);
});

test('v3 Phase 2: TP/KD Mastery groups case-insensitively across all 6 types, maps remedial weakTps, and works on Essay-only exams', () => {
  const key = {
    kktp: 75,
    optionsCount: 4,
    pgKompleksOptionsCount: 4,
    pgKompleksScoring: 'partial',
    menjodohkanOptionsCount: 4,
    pgKeys: [
      { num: 1, key: 'A', weight: 2, tpTag: '  TP 1 - Fotosintesis ' },
      { num: 2, key: 'B', weight: 2, tpTag: '   ' } // untagged
    ],
    pgKompleksKeys: [{ num: 1, keys: ['A', 'C'], weight: 4, tpTag: 'tp 1 -  fotosintesis' }],
    benarSalahKeys: [{ num: 1, key: 'B', weight: 2, tpTag: 'TP 2 - Ekosistem' }],
    menjodohkanKeys: [],
    isianSingkatKeys: [{ num: 1, key: 'Klorofil', weight: 2, tpTag: 'TP 1 - Fotosintesis' }],
    essayKeys: [{ num: 1, rubric: 'Ekosistem', maxScore: 8, boxHeight: 4, tpTag: 'TP 2 - Ekosistem' }]
  };

  // TP 1 max = 2 + 4 + 2 = 8; TP 2 max = 2 + 8 = 10; Total max = 20
  const sPass = {
    id: 'sp', verified: true, studentName: 'Rina',
    pgAnswers: ['A', 'B'], pgKompleksAnswers: [['A', 'C']], benarSalahAnswers: ['B'],
    isianSingkatScores: [2], essayScores: [8]
  };
  const sRem = {
    id: 'sr', verified: true, studentName: 'Eko',
    pgAnswers: ['A', 'B'], pgKompleksAnswers: [['A', 'C']], benarSalahAnswers: ['S'],
    isianSingkatScores: [2], essayScores: [2]
  };
  scoring.recalculateSheetScore(sPass, key); // 100
  scoring.recalculateSheetScore(sRem, key);  // TP1 = 8/8 (100%), TP2 = 2/10 (20%), finalGrade = 60

  const res = scoring.computeItemAnalysis([sPass, sRem], key);
  assert.equal(res.tpMastery.groups.length, 2, 'Casing/spacing variants must merge into one TP group, blank ignored');
  const tp1 = res.tpMastery.groups.find(g => g.tagKey === 'tp 1 - fotosintesis');
  const tp2 = res.tpMastery.groups.find(g => g.tagKey === 'tp 2 - ekosistem');
  assert.equal(tp1.label, 'TP 1 - Fotosintesis');
  assert.deepEqual(tp1.itemLabels, ['PG #1', 'PGK #1', 'Isian #1']);
  assert.equal(tp1.avgPct, 100);
  assert.equal(tp1.passPct, 100);
  assert.equal(tp1.status, 'Tuntas Klasikal');

  assert.equal(tp2.avgPct, 60);
  assert.equal(tp2.passPct, 50);
  assert.equal(tp2.status, 'Perlu Penguatan');
  assert.equal(res.tpMastery.weakestTp.tagKey, 'tp 2 - ekosistem');

  assert.equal(res.remedialDetails.length, 1);
  assert.equal(res.remedialDetails[0].sheet.id, 'sr');
  assert.equal(res.remedialDetails[0].weakTps.length, 1);
  assert.equal(res.remedialDetails[0].weakTps[0].label, 'TP 2 - Ekosistem');
  assert.equal(res.remedialDetails[0].weakTps[0].pct, 20);

  // Essay/Isian-only exam (totalObjectiveItems === 0) must still compute tpMastery & remedialDetails
  const essayOnlyKey = {
    kktp: 70,
    pgKeys: [], pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [],
    isianSingkatKeys: [{ num: 1, key: 'Air', weight: 5, tpTag: 'TP Essay' }],
    essayKeys: [{ num: 1, rubric: 'Uraian', maxScore: 5, boxHeight: 4, tpTag: 'TP Essay' }]
  };
  const eSheet = { id: 'es1', verified: true, studentName: 'Tono', isianSingkatScores: [2], essayScores: [2] };
  scoring.recalculateSheetScore(eSheet, essayOnlyKey); // 40%
  const essayOnlyRes = scoring.computeItemAnalysis([eSheet], essayOnlyKey);
  assert.equal(essayOnlyRes.items.length, 0);
  assert.equal(essayOnlyRes.tpMastery.groups.length, 1);
  assert.equal(essayOnlyRes.tpMastery.groups[0].avgPct, 40);
  assert.equal(essayOnlyRes.remedialDetails.length, 1);
  assert.equal(essayOnlyRes.remedialDetails[0].weakTps[0].label, 'TP Essay');
});

test('v3 Phase 2 review regression: remedialDetails aligns weakTps accurately when sheets omit or duplicate sheet.id', () => {
  const key = {
    kktp: 75,
    optionsCount: 4,
    pgKeys: [
      { num: 1, key: 'A', weight: 5, tpTag: 'TP 1 - Dasar' },
      { num: 2, key: 'B', weight: 5, tpTag: 'TP 2 - Lanjut' }
    ],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: [
      { num: 1, rubric: 'Rubrik', maxScore: 10, boxHeight: 4, tpTag: 'TP 1 - Dasar' }
    ]
  };

  // No sheet.id on either sheet:
  // verified[0] passes overall (80 >= 75) but fails TP 2 (0%);
  // verified[1] fails overall (25 < 75) by failing TP 1 (0%) while passing TP 2 (100%)!
  const sPassNoId = {
    verified: true, studentName: 'Lulus Tanpa ID',
    pgAnswers: ['A', 'C'], essayScores: [10],
    stats: { finalGrade: 75, totalScore: 15 }
  };
  const sFailNoId = {
    verified: true, studentName: 'Remedial Tanpa ID',
    pgAnswers: ['D', 'B'], essayScores: [0],
    stats: { finalGrade: 25, totalScore: 5 }
  };

  const resNoId = scoring.computeItemAnalysis([sPassNoId, sFailNoId], key);
  assert.equal(resNoId.remedialDetails.length, 1);
  assert.equal(resNoId.remedialDetails[0].sheet.studentName, 'Remedial Tanpa ID');
  assert.deepEqual(
    resNoId.remedialDetails[0].weakTps.map(t => t.label),
    ['TP 1 - Dasar'],
    'Remedial student without sheet.id must receive its own weak TP (TP 1), not verified[0] weak TP (TP 2)'
  );

  // Duplicate sheet.id across two verified sheets
  const sDupPass = {
    id: 'dup_id', verified: true, studentName: 'Dup Pass',
    pgAnswers: ['A', 'C'], essayScores: [10],
    stats: { finalGrade: 75, totalScore: 15 }
  };
  const sDupFail = {
    id: 'dup_id', verified: true, studentName: 'Dup Fail',
    pgAnswers: ['D', 'B'], essayScores: [0],
    stats: { finalGrade: 25, totalScore: 5 }
  };
  const resDup = scoring.computeItemAnalysis([sDupPass, sDupFail], key);
  assert.equal(resDup.remedialDetails.length, 1);
  assert.deepEqual(
    resDup.remedialDetails[0].weakTps.map(t => t.label),
    ['TP 1 - Dasar'],
    'Duplicate sheet.id must not merge or overwrite another student weakTps in remedialDetails'
  );
});

test('v3 Phase 3: cleanTpTag trims trailing space after 80-char slice and computeDiscrimination never emits -0', () => {
  const padded = 'A'.repeat(79) + ' B';
  const cleaned = scoring.cleanTpTag(padded);
  assert.equal(cleaned.length, 79, 'Trailing space at 80-char boundary must be trimmed');
  assert.equal(cleaned.endsWith(' '), false);

  // Construct PGK partial scores where upperMean - lowerMean is in (-0.005, 0) -> must normalize -0 to 0
  // N = 400 -> groupSize = 108; let upper have 107/108 with 0.5 and 1/108 with 0.0 -> diff = -0.5/108 = -0.00463 -> toFixed(2) = '-0.00'
  const key = {
    kktp: 75,
    pgKompleksOptionsCount: 4,
    pgKompleksScoring: 'partial',
    pgKeys: [],
    pgKompleksKeys: [{ num: 1, keys: ['A', 'C'], weight: 2 }],
    benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: []
  };
  const sheets = [];
  for (let i = 0; i < 400; i++) {
    // Upper 108: index 0..106 get 0.5 (['A']), index 107 gets 0 ([]) -> upperMean = 53.5 / 108 = 0.49537
    // Lower 108: index 292..399 all get 0.5 (['A']) -> lowerMean = 54 / 108 = 0.50000
    // upperMean - lowerMean = -0.004629 -> Number((-0.004629).toFixed(2)) === -0 without normalization!
    const ans = i === 107 ? [] : ['A'];
    sheets.push({
      id: `n${i}`,
      verified: true,
      studentName: `S${String(i).padStart(3, '0')}`,
      pgKompleksAnswers: [ans],
      stats: { finalGrade: 100 - i * 0.1, totalScore: 100 - i * 0.1 }
    });
  }
  const res = scoring.computeItemAnalysis(sheets, key);
  assert.equal(res.items[0].discrimination, 0);
  assert.equal(Object.is(res.items[0].discrimination, -0), false, 'Discrimination index must never be negative zero (-0)');
});

test('v3.5 minor polish: computeItemAnalysis treats partial stats:{} without finalGrade as 0 in remedial/enrichment classification', () => {
  const key = {
    kktp: 75,
    pgKeys: [{ num: 1, key: 'A', weight: 1 }],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: [], isianSingkatKeys: [], essayKeys: []
  };
  const sheets = [
    { id: 's1', verified: true, studentName: 'Parsial', pgAnswers: [''], stats: {} },
    { id: 's2', verified: true, studentName: 'Tuntas', pgAnswers: ['A'], stats: { finalGrade: 100 } }
  ];
  const res = scoring.computeItemAnalysis(sheets, key);
  assert.equal(res.remedialStudents.length, 1, 'Sheet with empty stats:{} must be classified as remedial (< 75)');
  assert.equal(res.remedialStudents[0].studentName, 'Parsial');
  assert.equal(res.enrichmentStudents.length, 1);
  assert.equal(res.enrichmentStudents[0].studentName, 'Tuntas');
});
