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
