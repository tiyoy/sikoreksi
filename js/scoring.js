(function (global) {
  'use strict';

  const ID_STOPWORDS = new Set([
    'yang', 'dan', 'atau', 'dengan', 'pada', 'dari', 'untuk', 'adalah', 'dalam',
    'sebagai', 'oleh', 'bahwa', 'karena', 'juga', 'tidak', 'dapat', 'akan',
    'ini', 'itu', 'tersebut', 'yaitu', 'yakni', 'antara', 'sehingga', 'agar',
    'serta', 'namun', 'tetapi', 'tapi', 'sedangkan', 'sementara', 'jika', 'bila',
    'kalau', 'maka', 'lebih', 'kurang', 'sangat', 'paling', 'semua', 'setiap',
    'suatu', 'sebuah', 'para', 'telah', 'sudah', 'sedang', 'belum', 'harus',
    'bisa', 'memiliki', 'punya', 'menjadi', 'secara', 'tentang', 'menjelaskan',
    'sebutkan', 'jelaskan', 'perbedaan', 'pengertian', 'contoh', 'ialah',
    'merupakan', 'ada', 'nya', 'pun', 'lah', 'kah'
  ]);

  const VALID_PG_FLAGS = new Set(['ok', 'empty', 'double', 'unclear']);
  const VALID_MARKS = new Set(['fill', 'cross', 'check', 'double', 'none']);
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  function getOptionLetters(count, min, max, fallback) {
    const n = parseInt(count, 10);
    const clamped = Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    return LETTERS.slice(0, clamped);
  }

  function getMaxPossibleScore(answerKey) {
    if (!answerKey) return 0;
    const sumW = (arr, field) => (Array.isArray(arr) ? arr : [])
      .reduce((acc, item) => acc + Math.max(0, parseFloat(item && item[field]) || 0), 0);

    const total =
      sumW(answerKey.pgKeys, 'weight') +
      sumW(answerKey.pgKompleksKeys, 'weight') +
      sumW(answerKey.benarSalahKeys, 'weight') +
      sumW(answerKey.menjodohkanKeys, 'weight') +
      sumW(answerKey.isianSingkatKeys, 'weight') +
      sumW(answerKey.essayKeys, 'maxScore');

    return Number(total.toFixed(4));
  }

  function scorePgKompleksItem(selectedArr, keyArr, weight, mode) {
    const w = Math.max(0, parseFloat(weight) || 0);
    const keys = Array.from(new Set(
      (Array.isArray(keyArr) ? keyArr : []).map(x => String(x || '').toUpperCase().trim()).filter(Boolean)
    )).sort();
    const sel = Array.from(new Set(
      (Array.isArray(selectedArr) ? selectedArr : []).map(x => String(x || '').toUpperCase().trim()).filter(Boolean)
    )).sort();

    if (w === 0 || keys.length === 0 || sel.length === 0) return 0;

    if (mode === 'exact') {
      const exact = sel.length === keys.length && sel.every((v, i) => v === keys[i]);
      return exact ? Number(w.toFixed(2)) : 0;
    }

    const keySet = new Set(keys);
    let hits = 0;
    let wrong = 0;
    sel.forEach(s => {
      if (keySet.has(s)) hits++;
      else wrong++;
    });

    const ratio = Math.max(0, (hits - wrong) / keys.length);
    return Number((ratio * w).toFixed(2));
  }

  function normalizeShortText(text, caseSensitive) {
    const collapsed = String(text || '').trim().replace(/\s+/g, ' ');
    return caseSensitive ? collapsed : collapsed.toLowerCase();
  }

  function evaluateShortAnswer(studentText, keyText, weight, caseSensitive) {
    const w = Math.max(0, parseFloat(weight) || 0);
    const variants = String(keyText || '')
      .split('|')
      .map(v => normalizeShortText(v, Boolean(caseSensitive)))
      .filter(Boolean);

    const studentNorm = normalizeShortText(studentText, Boolean(caseSensitive));
    if (!studentNorm) {
      return {
        matched: false,
        recommendedScore: 0,
        note: 'Jawaban isian singkat masih kosong.'
      };
    }
    if (variants.length === 0) {
      return {
        matched: false,
        recommendedScore: 0,
        note: 'Kunci isian singkat kosong. Berikan skor manual guru.'
      };
    }

    const matched = variants.includes(studentNorm);
    return {
      matched,
      recommendedScore: matched ? w : 0,
      note: matched
        ? 'Cocok dengan kunci jawaban isian singkat.'
        : `Belum persis cocok dengan kunci (${String(keyText || '').trim()}). Guru dapat mengonfirmasi manual.`
    };
  }

  function normalizeSheetArrays(sheet, answerKey) {
    const key = answerKey || {};
    const pgKeys = Array.isArray(key.pgKeys) ? key.pgKeys : [];
    const pgkKeys = Array.isArray(key.pgKompleksKeys) ? key.pgKompleksKeys : [];
    const bsKeys = Array.isArray(key.benarSalahKeys) ? key.benarSalahKeys : [];
    const jodohKeys = Array.isArray(key.menjodohkanKeys) ? key.menjodohkanKeys : [];
    const isianKeys = Array.isArray(key.isianSingkatKeys) ? key.isianSingkatKeys : [];
    const essayKeys = Array.isArray(key.essayKeys) ? key.essayKeys : [];

    const validPgOpts = new Set(getOptionLetters(key.optionsCount, 3, 5, 5));
    const validPgkOpts = new Set(getOptionLetters(key.pgKompleksOptionsCount, 3, 6, 5));
    const validBsOpts = new Set(['B', 'S']);
    const validJodohOpts = new Set(getOptionLetters(key.menjodohkanOptionsCount, 2, 8, 5));

    const normSingleAnswers = (oldArr, len, validSet) => {
      const src = Array.isArray(oldArr) ? oldArr : [];
      return Array.from({ length: len }, (_, i) => {
        const val = typeof src[i] === 'string' ? src[i].toUpperCase().trim() : '';
        return validSet.has(val) ? val : '';
      });
    };

    const normFlags = (oldArr, len, hasValFn) => {
      const src = Array.isArray(oldArr) ? oldArr : [];
      return Array.from({ length: len }, (_, i) => {
        const flag = typeof src[i] === 'string' ? src[i].trim() : '';
        if (VALID_PG_FLAGS.has(flag)) return flag;
        return hasValFn(i) ? 'ok' : 'empty';
      });
    };

    const normMarks = (oldArr, len) => {
      const src = Array.isArray(oldArr) ? oldArr : [];
      return Array.from({ length: len }, (_, i) => {
        const m = typeof src[i] === 'string' ? src[i].trim() : '';
        return VALID_MARKS.has(m) ? m : 'none';
      });
    };

    // 1. PG Tunggal
    sheet.pgAnswers = normSingleAnswers(sheet.pgAnswers, pgKeys.length, validPgOpts);
    sheet.pgFlags = normFlags(sheet.pgFlags, pgKeys.length, i => Boolean(sheet.pgAnswers[i]));
    sheet.pgMarks = normMarks(sheet.pgMarks, pgKeys.length);

    // 2. PG Kompleks (multi-select arrays)
    const oldPgk = Array.isArray(sheet.pgKompleksAnswers) ? sheet.pgKompleksAnswers : [];
    sheet.pgKompleksAnswers = Array.from({ length: pgkKeys.length }, (_, i) => {
      const item = Array.isArray(oldPgk[i]) ? oldPgk[i] : [];
      const clean = item
        .map(v => (typeof v === 'string' ? v.toUpperCase().trim() : ''))
        .filter(v => validPgkOpts.has(v));
      return Array.from(new Set(clean)).sort();
    });
    sheet.pgKompleksFlags = normFlags(
      sheet.pgKompleksFlags,
      pgkKeys.length,
      i => sheet.pgKompleksAnswers[i].length > 0
    );
    const oldPgkMarks = Array.isArray(sheet.pgKompleksMarks) ? sheet.pgKompleksMarks : [];
    sheet.pgKompleksMarks = Array.from({ length: pgkKeys.length }, (_, i) => {
      const item = Array.isArray(oldPgkMarks[i]) ? oldPgkMarks[i] : [];
      return item.map(m => (VALID_MARKS.has(m) ? m : 'none'));
    });

    // 3. Benar / Salah
    sheet.benarSalahAnswers = normSingleAnswers(sheet.benarSalahAnswers, bsKeys.length, validBsOpts);
    sheet.benarSalahFlags = normFlags(sheet.benarSalahFlags, bsKeys.length, i => Boolean(sheet.benarSalahAnswers[i]));
    sheet.benarSalahMarks = normMarks(sheet.benarSalahMarks, bsKeys.length);

    // 4. Menjodohkan
    sheet.menjodohkanAnswers = normSingleAnswers(sheet.menjodohkanAnswers, jodohKeys.length, validJodohOpts);
    sheet.menjodohkanFlags = normFlags(sheet.menjodohkanFlags, jodohKeys.length, i => Boolean(sheet.menjodohkanAnswers[i]));
    sheet.menjodohkanMarks = normMarks(sheet.menjodohkanMarks, jodohKeys.length);

    // 5. Isian Singkat
    const oldIsianAns = Array.isArray(sheet.isianSingkatAnswers) ? sheet.isianSingkatAnswers : [];
    const oldIsianScores = Array.isArray(sheet.isianSingkatScores) ? sheet.isianSingkatScores : [];
    const oldIsianNotes = Array.isArray(sheet.isianSingkatAutoNotes) ? sheet.isianSingkatAutoNotes : [];
    sheet.isianSingkatAnswers = Array.from({ length: isianKeys.length }, (_, i) =>
      typeof oldIsianAns[i] === 'string' ? oldIsianAns[i] : ''
    );
    sheet.isianSingkatScores = Array.from({ length: isianKeys.length }, (_, i) => {
      const maxW = Math.max(0, parseFloat(isianKeys[i] && isianKeys[i].weight) || 0);
      const val = parseFloat(oldIsianScores[i]);
      if (Number.isNaN(val)) return 0;
      return Math.min(maxW, Math.max(0, val));
    });
    sheet.isianSingkatAutoNotes = Array.from({ length: isianKeys.length }, (_, i) =>
      typeof oldIsianNotes[i] === 'string' ? oldIsianNotes[i] : ''
    );

    // 6. Essay
    const oldEssayAns = Array.isArray(sheet.essayAnswers) ? sheet.essayAnswers : [];
    const oldEssayScores = Array.isArray(sheet.essayScores) ? sheet.essayScores : [];
    const oldEssayNotes = Array.isArray(sheet.essayAiNotes) ? sheet.essayAiNotes : [];
    sheet.essayAnswers = Array.from({ length: essayKeys.length }, (_, i) =>
      typeof oldEssayAns[i] === 'string' ? oldEssayAns[i] : ''
    );
    sheet.essayScores = Array.from({ length: essayKeys.length }, (_, i) => {
      const maxS = Math.max(0, parseFloat(essayKeys[i] && essayKeys[i].maxScore) || 0);
      const val = parseFloat(oldEssayScores[i]);
      if (Number.isNaN(val)) return 0;
      return Math.min(maxS, Math.max(0, val));
    });
    sheet.essayAiNotes = Array.from({ length: essayKeys.length }, (_, i) =>
      typeof oldEssayNotes[i] === 'string' ? oldEssayNotes[i] : ''
    );

    return sheet;
  }

  function syncPacketBStructure(answerKey) {
    const key = answerKey || {};
    const validPg = new Set(getOptionLetters(key.optionsCount, 3, 5, 5));
    const validPgk = new Set(getOptionLetters(key.pgKompleksOptionsCount, 3, 6, 5));
    const validJodoh = new Set(getOptionLetters(key.menjodohkanOptionsCount, 2, 8, 5));
    const oldB = (key.packetB && typeof key.packetB === 'object') ? key.packetB : {};

    const pgKeys = (Array.isArray(key.pgKeys) ? key.pgKeys : []).map((base, idx) => {
      const kb = Array.isArray(oldB.pgKeys) ? oldB.pgKeys[idx] : null;
      const rawL = kb && typeof kb.key === 'string' ? kb.key.toUpperCase().trim() : '';
      const fallbackL = validPg.has(String(base.key || '').toUpperCase().trim()) ? String(base.key).toUpperCase().trim() : 'A';
      return {
        num: idx + 1,
        key: validPg.has(rawL) ? rawL : (kb ? 'A' : fallbackL),
        weight: base.weight
      };
    });

    const pgKompleksKeys = (Array.isArray(key.pgKompleksKeys) ? key.pgKompleksKeys : []).map((base, idx) => {
      const kb = Array.isArray(oldB.pgKompleksKeys) ? oldB.pgKompleksKeys[idx] : null;
      const arr = kb && Array.isArray(kb.keys)
        ? Array.from(new Set(kb.keys.map(x => String(x || '').toUpperCase().trim()).filter(x => validPgk.has(x)))).sort()
        : (Array.isArray(base.keys) ? base.keys.filter(x => validPgk.has(x)) : []);
      return {
        num: idx + 1,
        keys: arr,
        weight: base.weight
      };
    });

    const benarSalahKeys = (Array.isArray(key.benarSalahKeys) ? key.benarSalahKeys : []).map((base, idx) => {
      const kb = Array.isArray(oldB.benarSalahKeys) ? oldB.benarSalahKeys[idx] : null;
      const val = kb && typeof kb.key === 'string' ? kb.key.toUpperCase().trim() : '';
      const fb = base.key === 'S' ? 'S' : 'B';
      return {
        num: idx + 1,
        key: (val === 'B' || val === 'S') ? val : fb,
        weight: base.weight
      };
    });

    const menjodohkanKeys = (Array.isArray(key.menjodohkanKeys) ? key.menjodohkanKeys : []).map((base, idx) => {
      const kb = Array.isArray(oldB.menjodohkanKeys) ? oldB.menjodohkanKeys[idx] : null;
      const val = kb && typeof kb.key === 'string' ? kb.key.toUpperCase().trim() : '';
      const fb = validJodoh.has(String(base.key || '').toUpperCase().trim()) ? String(base.key).toUpperCase().trim() : 'A';
      return {
        num: idx + 1,
        key: validJodoh.has(val) ? val : (kb ? 'A' : fb),
        weight: base.weight
      };
    });

    const isianSingkatKeys = (Array.isArray(key.isianSingkatKeys) ? key.isianSingkatKeys : []).map((base, idx) => {
      const kb = Array.isArray(oldB.isianSingkatKeys) ? oldB.isianSingkatKeys[idx] : null;
      return {
        num: idx + 1,
        key: kb && typeof kb.key === 'string' ? kb.key : String(base.key || ''),
        weight: base.weight,
        rubric: kb && typeof kb.rubric === 'string' ? kb.rubric : String(base.rubric || ''),
        caseSensitive: Boolean(base.caseSensitive)
      };
    });

    const essayKeys = (Array.isArray(key.essayKeys) ? key.essayKeys : []).map((base, idx) => {
      const kb = Array.isArray(oldB.essayKeys) ? oldB.essayKeys[idx] : null;
      return {
        num: idx + 1,
        rubric: kb && typeof kb.rubric === 'string' ? kb.rubric : String(base.rubric || ''),
        maxScore: base.maxScore,
        boxHeight: base.boxHeight
      };
    });

    const synced = {
      pgKeys,
      pgKompleksKeys,
      benarSalahKeys,
      menjodohkanKeys,
      isianSingkatKeys,
      essayKeys
    };
    if (answerKey && typeof answerKey === 'object') {
      answerKey.packetB = synced;
    }
    return synced;
  }

  function resolveEffectiveAnswerKey(answerKey, packet) {
    const key = answerKey || {};
    if (key.packetMode === 'ab' && packet === 'B' && key.packetB && typeof key.packetB === 'object') {
      const b = key.packetB;
      return {
        ...key,
        pgKeys: Array.isArray(b.pgKeys) ? b.pgKeys : (key.pgKeys || []),
        pgKompleksKeys: Array.isArray(b.pgKompleksKeys) ? b.pgKompleksKeys : (key.pgKompleksKeys || []),
        benarSalahKeys: Array.isArray(b.benarSalahKeys) ? b.benarSalahKeys : (key.benarSalahKeys || []),
        menjodohkanKeys: Array.isArray(b.menjodohkanKeys) ? b.menjodohkanKeys : (key.menjodohkanKeys || []),
        isianSingkatKeys: Array.isArray(b.isianSingkatKeys) ? b.isianSingkatKeys : (key.isianSingkatKeys || []),
        essayKeys: Array.isArray(b.essayKeys) ? b.essayKeys : (key.essayKeys || [])
      };
    }
    return key;
  }

  function recalculateSheetScore(sheet, answerKey) {
    const key = resolveEffectiveAnswerKey(answerKey, sheet && sheet.packet);
    const pgKeys = Array.isArray(key.pgKeys) ? key.pgKeys : [];
    const pgkKeys = Array.isArray(key.pgKompleksKeys) ? key.pgKompleksKeys : [];
    const bsKeys = Array.isArray(key.benarSalahKeys) ? key.benarSalahKeys : [];
    const jodohKeys = Array.isArray(key.menjodohkanKeys) ? key.menjodohkanKeys : [];
    const isianKeys = Array.isArray(key.isianSingkatKeys) ? key.isianSingkatKeys : [];
    const essayKeys = Array.isArray(key.essayKeys) ? key.essayKeys : [];

    const pgAnswers = Array.isArray(sheet && sheet.pgAnswers) ? sheet.pgAnswers : [];
    const pgkAnswers = Array.isArray(sheet && sheet.pgKompleksAnswers) ? sheet.pgKompleksAnswers : [];
    const bsAnswers = Array.isArray(sheet && sheet.benarSalahAnswers) ? sheet.benarSalahAnswers : [];
    const jodohAnswers = Array.isArray(sheet && sheet.menjodohkanAnswers) ? sheet.menjodohkanAnswers : [];
    const isianScores = Array.isArray(sheet && sheet.isianSingkatScores) ? sheet.isianSingkatScores : [];
    const essayScores = Array.isArray(sheet && sheet.essayScores) ? sheet.essayScores : [];

    let correct = 0;
    let wrong = 0;
    let empty = 0;

    let pgScore = 0;
    pgKeys.forEach((kObj, idx) => {
      const ans = String(pgAnswers[idx] || '').toUpperCase().trim();
      const expected = String((kObj && kObj.key) || '').toUpperCase().trim();
      const weight = Math.max(0, parseFloat(kObj && kObj.weight) || 0);
      if (!ans) empty++;
      else if (ans === expected) {
        correct++;
        pgScore += weight;
      } else {
        wrong++;
      }
    });

    let pgKompleksScore = 0;
    const pgkMode = key.pgKompleksScoring === 'exact' ? 'exact' : 'partial';
    pgkKeys.forEach((kObj, idx) => {
      const sel = Array.isArray(pgkAnswers[idx]) ? pgkAnswers[idx] : [];
      const weight = Math.max(0, parseFloat(kObj && kObj.weight) || 0);
      if (sel.length === 0) {
        empty++;
      } else {
        const earned = scorePgKompleksItem(sel, kObj.keys, weight, pgkMode);
        pgKompleksScore += earned;
        if (weight > 0 && Math.abs(earned - weight) < 1e-6) correct++;
        else wrong++;
      }
    });

    let benarSalahScore = 0;
    bsKeys.forEach((kObj, idx) => {
      const ans = String(bsAnswers[idx] || '').toUpperCase().trim();
      const expected = String((kObj && kObj.key) || '').toUpperCase().trim();
      const weight = Math.max(0, parseFloat(kObj && kObj.weight) || 0);
      if (!ans) empty++;
      else if (ans === expected) {
        correct++;
        benarSalahScore += weight;
      } else {
        wrong++;
      }
    });

    let menjodohkanScore = 0;
    jodohKeys.forEach((kObj, idx) => {
      const ans = String(jodohAnswers[idx] || '').toUpperCase().trim();
      const expected = String((kObj && kObj.key) || '').toUpperCase().trim();
      const weight = Math.max(0, parseFloat(kObj && kObj.weight) || 0);
      if (!ans) empty++;
      else if (ans === expected) {
        correct++;
        menjodohkanScore += weight;
      } else {
        wrong++;
      }
    });

    let isianSingkatScore = 0;
    isianKeys.forEach((kObj, idx) => {
      const maxW = Math.max(0, parseFloat(kObj && kObj.weight) || 0);
      const raw = parseFloat(isianScores[idx]);
      isianSingkatScore += Number.isNaN(raw) ? 0 : Math.min(maxW, Math.max(0, raw));
    });

    let essayScore = 0;
    essayKeys.forEach((eObj, idx) => {
      const maxS = Math.max(0, parseFloat(eObj && eObj.maxScore) || 0);
      const raw = parseFloat(essayScores[idx]);
      essayScore += Number.isNaN(raw) ? 0 : Math.min(maxS, Math.max(0, raw));
    });

    pgScore = Number(pgScore.toFixed(4));
    pgKompleksScore = Number(pgKompleksScore.toFixed(4));
    benarSalahScore = Number(benarSalahScore.toFixed(4));
    menjodohkanScore = Number(menjodohkanScore.toFixed(4));
    isianSingkatScore = Number(isianSingkatScore.toFixed(4));
    essayScore = Number(essayScore.toFixed(4));

    const objectiveScore = Number((pgScore + pgKompleksScore + benarSalahScore + menjodohkanScore).toFixed(4));
    const totalScore = Number((objectiveScore + isianSingkatScore + essayScore).toFixed(4));
    const maxScore = getMaxPossibleScore(key);
    const finalGrade = maxScore > 0 ? Number(((totalScore / maxScore) * 100).toFixed(1)) : 0;

    const stats = {
      correct,
      wrong,
      empty,
      pgScore,
      pgKompleksScore,
      benarSalahScore,
      menjodohkanScore,
      isianSingkatScore,
      essayScore,
      objectiveScore,
      totalScore,
      maxScore,
      finalGrade
    };

    if (sheet && typeof sheet === 'object') {
      sheet.stats = stats;
    }
    return stats;
  }

  function computeClassStats(sheets, kktp) {
    const threshold = Number.isFinite(parseFloat(kktp)) ? parseFloat(kktp) : 75;
    const verified = (Array.isArray(sheets) ? sheets : []).filter(s => s && s.verified);
    const buckets = [0, 0, 0, 0, 0];

    if (verified.length === 0) {
      return {
        totalVerified: 0,
        passCount: 0,
        failCount: 0,
        passPct: 0,
        avg: 0,
        max: 0,
        min: 0,
        buckets
      };
    }

    const grades = verified.map(s => {
      const g = s.stats && Number.isFinite(Number(s.stats.finalGrade)) ? Number(s.stats.finalGrade) : 0;
      return g;
    });

    let passCount = 0;
    let sum = 0;
    let max = -Infinity;
    let min = Infinity;

    grades.forEach(g => {
      if (g >= threshold) passCount++;
      sum += g;
      if (g > max) max = g;
      if (g < min) min = g;

      if (g < 60) buckets[0]++;
      else if (g < 70) buckets[1]++;
      else if (g < 80) buckets[2]++;
      else if (g < 90) buckets[3]++;
      else buckets[4]++;
    });

    const failCount = grades.length - passCount;
    const passPct = Math.round((passCount / grades.length) * 100);
    const avg = Number((sum / grades.length).toFixed(1));

    return {
      totalVerified: grades.length,
      passCount,
      failCount,
      passPct,
      avg,
      max: Number(max.toFixed(1)),
      min: Number(min.toFixed(1)),
      buckets
    };
  }

  function classifyDifficulty(pctCorrect) {
    if (pctCorrect >= 75) return 'Mudah';
    if (pctCorrect <= 35) return 'Sulit';
    return 'Sedang';
  }

  function computeItemAnalysis(sheets, answerKey) {
    const verified = (Array.isArray(sheets) ? sheets : []).filter(s => s && s.verified);
    const key = answerKey || {};
    const kktp = Number.isFinite(parseFloat(key.kktp)) ? parseFloat(key.kktp) : 75;

    const remedialStudents = verified.filter(s => (s.stats ? s.stats.finalGrade : 0) < kktp);
    const enrichmentStudents = verified.filter(s => (s.stats ? s.stats.finalGrade : 0) >= kktp);

    const pgKeys = Array.isArray(key.pgKeys) ? key.pgKeys : [];
    const pgkKeys = Array.isArray(key.pgKompleksKeys) ? key.pgKompleksKeys : [];
    const bsKeys = Array.isArray(key.benarSalahKeys) ? key.benarSalahKeys : [];
    const jodohKeys = Array.isArray(key.menjodohkanKeys) ? key.menjodohkanKeys : [];

    const totalObjectiveItems = pgKeys.length + pgkKeys.length + bsKeys.length + jodohKeys.length;
    if (verified.length === 0 || totalObjectiveItems === 0) {
      return {
        items: [],
        easiest: null,
        hardest: null,
        remedialStudents,
        enrichmentStudents
      };
    }

    const items = [];
    const isMultiPacket = key.packetMode === 'ab' && key.packetB && typeof key.packetB === 'object';
    const keyB = isMultiPacket ? resolveEffectiveAnswerKey(key, 'B') : null;

    pgKeys.forEach((kObj, idx) => {
      const expectedA = String(kObj.key || '').toUpperCase().trim();
      const expectedB = keyB && keyB.pgKeys[idx] ? String(keyB.pgKeys[idx].key || '').toUpperCase().trim() : expectedA;
      let correctCount = 0;
      verified.forEach(s => {
        const expected = (isMultiPacket && s.packet === 'B') ? expectedB : expectedA;
        if (String((s.pgAnswers && s.pgAnswers[idx]) || '').toUpperCase().trim() === expected && expected) {
          correctCount++;
        }
      });
      const wrongCount = verified.length - correctCount;
      const pctCorrect = Math.round((correctCount / verified.length) * 100);
      items.push({
        type: 'pg',
        typeLabel: `PG #${kObj.num}`,
        num: kObj.num,
        key: isMultiPacket ? `${expectedA} | ${expectedB}` : expectedA,
        correctCount,
        wrongCount,
        pctCorrect,
        pctWrong: 100 - pctCorrect,
        difficulty: classifyDifficulty(pctCorrect)
      });
    });

    pgkKeys.forEach((kObj, idx) => {
      const normKeyArr = (arr) => Array.from(new Set(
        (Array.isArray(arr) ? arr : []).map(x => String(x || '').toUpperCase().trim()).filter(Boolean)
      )).sort();
      const expectedArrA = normKeyArr(kObj.keys);
      const expectedArrB = keyB && keyB.pgKompleksKeys[idx] ? normKeyArr(keyB.pgKompleksKeys[idx].keys) : expectedArrA;
      const expectedStrA = expectedArrA.join(',');
      const expectedStrB = expectedArrB.join(',');
      let correctCount = 0;
      verified.forEach(s => {
        const expArr = (isMultiPacket && s.packet === 'B') ? expectedArrB : expectedArrA;
        const expStr = (isMultiPacket && s.packet === 'B') ? expectedStrB : expectedStrA;
        const sel = Array.isArray(s.pgKompleksAnswers && s.pgKompleksAnswers[idx])
          ? normKeyArr(s.pgKompleksAnswers[idx])
          : [];
        if (expArr.length > 0 && sel.join(',') === expStr) correctCount++;
      });
      const wrongCount = verified.length - correctCount;
      const pctCorrect = Math.round((correctCount / verified.length) * 100);
      items.push({
        type: 'pgKompleks',
        typeLabel: `PGK #${kObj.num}`,
        num: kObj.num,
        key: isMultiPacket ? `${expectedStrA || '-'} | ${expectedStrB || '-'}` : (expectedStrA || '-'),
        correctCount,
        wrongCount,
        pctCorrect,
        pctWrong: 100 - pctCorrect,
        difficulty: classifyDifficulty(pctCorrect)
      });
    });

    bsKeys.forEach((kObj, idx) => {
      const expectedA = String(kObj.key || '').toUpperCase().trim();
      const expectedB = keyB && keyB.benarSalahKeys[idx] ? String(keyB.benarSalahKeys[idx].key || '').toUpperCase().trim() : expectedA;
      let correctCount = 0;
      verified.forEach(s => {
        const expected = (isMultiPacket && s.packet === 'B') ? expectedB : expectedA;
        if (String((s.benarSalahAnswers && s.benarSalahAnswers[idx]) || '').toUpperCase().trim() === expected && expected) {
          correctCount++;
        }
      });
      const wrongCount = verified.length - correctCount;
      const pctCorrect = Math.round((correctCount / verified.length) * 100);
      items.push({
        type: 'benarSalah',
        typeLabel: `B/S #${kObj.num}`,
        num: kObj.num,
        key: isMultiPacket ? `${expectedA} | ${expectedB}` : expectedA,
        correctCount,
        wrongCount,
        pctCorrect,
        pctWrong: 100 - pctCorrect,
        difficulty: classifyDifficulty(pctCorrect)
      });
    });

    jodohKeys.forEach((kObj, idx) => {
      const expectedA = String(kObj.key || '').toUpperCase().trim();
      const expectedB = keyB && keyB.menjodohkanKeys[idx] ? String(keyB.menjodohkanKeys[idx].key || '').toUpperCase().trim() : expectedA;
      let correctCount = 0;
      verified.forEach(s => {
        const expected = (isMultiPacket && s.packet === 'B') ? expectedB : expectedA;
        if (String((s.menjodohkanAnswers && s.menjodohkanAnswers[idx]) || '').toUpperCase().trim() === expected && expected) {
          correctCount++;
        }
      });
      const wrongCount = verified.length - correctCount;
      const pctCorrect = Math.round((correctCount / verified.length) * 100);
      items.push({
        type: 'menjodohkan',
        typeLabel: `Jodoh #${kObj.num}`,
        num: kObj.num,
        key: isMultiPacket ? `${expectedA} | ${expectedB}` : expectedA,
        correctCount,
        wrongCount,
        pctCorrect,
        pctWrong: 100 - pctCorrect,
        difficulty: classifyDifficulty(pctCorrect)
      });
    });

    const sortedByEase = [...items].sort((a, b) => b.pctCorrect - a.pctCorrect || a.num - b.num);
    return {
      items,
      easiest: sortedByEase[0],
      hardest: sortedByEase[sortedByEase.length - 1],
      remedialStudents,
      enrichmentStudents
    };
  }

  function tokenizeIndonesian(text) {
    const cleaned = String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ');
    const tokens = cleaned.split(/\s+/).filter(w => w.length >= 3 && !ID_STOPWORDS.has(w));
    return Array.from(new Set(tokens));
  }

  function keywordMatches(rubricWord, studentTokens) {
    for (let i = 0; i < studentTokens.length; i++) {
      const st = studentTokens[i];
      if (st === rubricWord) return true;
      if (rubricWord.length >= 5 && st.length >= 5 && st.slice(0, 5) === rubricWord.slice(0, 5)) {
        return true;
      }
      if (rubricWord.length >= 4 && st.includes(rubricWord)) return true;
      if (st.length >= 4 && rubricWord.includes(st)) return true;
    }
    return false;
  }

  function evaluateEssayByRubric(studentText, rubricText, maxScore) {
    const maxS = Math.max(0, parseFloat(maxScore) || 0);
    const rubricKeywords = tokenizeIndonesian(rubricText);

    if (rubricKeywords.length === 0) {
      return {
        recommendedScore: 0,
        matchRatio: 0,
        matchedKeywords: [],
        missingKeywords: [],
        note: 'Rubrik belum diisi. Silakan lakukan penilaian manual guru.'
      };
    }

    const studentTokens = tokenizeIndonesian(studentText);
    if (studentTokens.length === 0) {
      return {
        recommendedScore: 0,
        matchRatio: 0,
        matchedKeywords: [],
        missingKeywords: rubricKeywords.slice(0, 8),
        note: 'Transkrip jawaban masih kosong. Isi transkrip atau berikan skor manual.'
      };
    }

    const matchedKeywords = [];
    const missingKeywords = [];

    rubricKeywords.forEach(kw => {
      if (keywordMatches(kw, studentTokens)) matchedKeywords.push(kw);
      else missingKeywords.push(kw);
    });

    const matchRatio = matchedKeywords.length / rubricKeywords.length;
    const rawScore = matchRatio * maxS;
    const recommendedScore = Math.min(maxS, Math.max(0, Math.round(rawScore * 2) / 2));
    const pct = Math.round(matchRatio * 100);

    const parts = [`Kecocokan kata kunci rubrik: ${pct}% (${matchedKeywords.length}/${rubricKeywords.length}).`];
    if (matchedKeywords.length > 0) {
      parts.push(`Terpenuhi: ${matchedKeywords.slice(0, 6).join(', ')}.`);
    }
    if (missingKeywords.length > 0) {
      parts.push(`Belum tampak: ${missingKeywords.slice(0, 5).join(', ')}.`);
    }

    return {
      recommendedScore,
      matchRatio: Number(matchRatio.toFixed(3)),
      matchedKeywords,
      missingKeywords,
      note: parts.join(' ')
    };
  }

  function validateExamDraft(examInfo, answerKey, opts) {
    const options = opts || {};
    const errors = [];
    const info = examInfo || {};
    const key = answerKey || {};

    if (options.requireExamInfo) {
      if (!String(info.school || '').trim()) {
        errors.push({ section: 'identitas', fieldId: 'exam-school', message: 'Nama Sekolah wajib diisi.' });
      }
      if (!String(info.teacher || '').trim()) {
        errors.push({ section: 'identitas', fieldId: 'exam-teacher', message: 'Nama Guru wajib diisi.' });
      }
      if (!String(info.subject || '').trim()) {
        errors.push({ section: 'identitas', fieldId: 'exam-subject', message: 'Mata Pelajaran wajib diisi.' });
      }
      if (!String(info.className || '').trim()) {
        errors.push({ section: 'identitas', fieldId: 'exam-class', message: 'Kelas / Fase wajib diisi.' });
      }
      const sc = parseInt(info.studentsCount, 10);
      if (!Number.isFinite(sc) || sc < 1 || sc > 500) {
        errors.push({ section: 'identitas', fieldId: 'exam-students-count', message: 'Jumlah Peserta Didik harus antara 1 sampai 500.' });
      }
    }

    const kktp = parseFloat(key.kktp);
    if (!Number.isFinite(kktp) || kktp < 0 || kktp > 100) {
      errors.push({ section: 'global', fieldId: 'cfg-kktp', message: 'KKTP harus berupa angka antara 0 sampai 100.' });
    }

    const pgOptsCount = parseInt(key.optionsCount, 10);
    if (!Number.isFinite(pgOptsCount) || pgOptsCount < 3 || pgOptsCount > 5) {
      errors.push({ section: 'global', fieldId: 'cfg-pg-options', message: 'Jumlah opsi PG Tunggal harus 3, 4, atau 5.' });
    }
    const pgkOptsCount = parseInt(key.pgKompleksOptionsCount, 10);
    if (!Number.isFinite(pgkOptsCount) || pgkOptsCount < 3 || pgkOptsCount > 6) {
      errors.push({ section: 'global', fieldId: 'cfg-pgk-options', message: 'Jumlah opsi PG Kompleks harus 3 sampai 6.' });
    }
    const jodohOptsCount = parseInt(key.menjodohkanOptionsCount, 10);
    if (!Number.isFinite(jodohOptsCount) || jodohOptsCount < 2 || jodohOptsCount > 8) {
      errors.push({ section: 'global', fieldId: 'cfg-jodoh-options', message: 'Jumlah pilihan Menjodohkan harus 2 sampai 8.' });
    }
    const defHeight = parseInt(key.defaultEssayBoxHeight, 10);
    if (key.defaultEssayBoxHeight !== undefined && (!Number.isFinite(defHeight) || defHeight < 2 || defHeight > 15)) {
      errors.push({ section: 'global', fieldId: 'cfg-essay-default-height', message: 'Tinggi kotak Essay default harus 2 sampai 15 baris.' });
    }

    const pgKeys = Array.isArray(key.pgKeys) ? key.pgKeys : [];
    const pgkKeys = Array.isArray(key.pgKompleksKeys) ? key.pgKompleksKeys : [];
    const bsKeys = Array.isArray(key.benarSalahKeys) ? key.benarSalahKeys : [];
    const jodohKeys = Array.isArray(key.menjodohkanKeys) ? key.menjodohkanKeys : [];
    const isianKeys = Array.isArray(key.isianSingkatKeys) ? key.isianSingkatKeys : [];
    const essayKeys = Array.isArray(key.essayKeys) ? key.essayKeys : [];

    const totalQ = pgKeys.length + pgkKeys.length + bsKeys.length + jodohKeys.length + isianKeys.length + essayKeys.length;
    if (totalQ === 0) {
      errors.push({ section: 'global', fieldId: 'cfg-pg-count', message: 'Minimal harus ada 1 soal aktif dari salah satu tipe soal.' });
    }

    const validPgOpts = new Set(getOptionLetters(pgOptsCount, 3, 5, 5));
    const validPgkOpts = new Set(getOptionLetters(pgkOptsCount, 3, 6, 5));
    const validJodohOpts = new Set(getOptionLetters(jodohOptsCount, 2, 8, 5));

    const validateKeySet = (keySet, packetTag) => {
      const prefix = packetTag === 'B' ? '[Paket B] ' : '';
      const pushErr = (section, fieldId, msg) => {
        const entry = { section, fieldId, message: prefix + msg };
        if (packetTag === 'B') entry.packet = 'B';
        errors.push(entry);
      };

      const pList = Array.isArray(keySet.pgKeys) ? keySet.pgKeys : [];
      const pkList = Array.isArray(keySet.pgKompleksKeys) ? keySet.pgKompleksKeys : [];
      const bList = Array.isArray(keySet.benarSalahKeys) ? keySet.benarSalahKeys : [];
      const jList = Array.isArray(keySet.menjodohkanKeys) ? keySet.menjodohkanKeys : [];
      const iList = Array.isArray(keySet.isianSingkatKeys) ? keySet.isianSingkatKeys : [];
      const eList = Array.isArray(keySet.essayKeys) ? keySet.essayKeys : [];

      pList.forEach((item, idx) => {
        const k = String(item && item.key || '').toUpperCase().trim();
        const w = parseFloat(item && item.weight);
        if (!validPgOpts.has(k)) {
          pushErr('pg', `pg-row-${idx}`, `PG #${item.num || idx + 1}: kunci tidak valid untuk opsi aktif.`);
        }
        if (packetTag !== 'B' && (!Number.isFinite(w) || w <= 0)) {
          pushErr('pg', `pg-weight-${idx}`, `PG #${item.num || idx + 1}: bobot harus lebih dari 0.`);
        }
      });

      pkList.forEach((item, idx) => {
        const keys = Array.isArray(item && item.keys) ? item.keys.map(x => String(x || '').toUpperCase().trim()).filter(Boolean) : [];
        const w = parseFloat(item && item.weight);
        if (keys.length === 0 || keys.some(k => !validPgkOpts.has(k))) {
          pushErr('pgKompleks', `pgk-row-${idx}`, `PG Kompleks #${item.num || idx + 1}: pilih minimal 1 kunci jawaban yang valid.`);
        }
        if (packetTag !== 'B' && (!Number.isFinite(w) || w <= 0)) {
          pushErr('pgKompleks', `pgk-weight-${idx}`, `PG Kompleks #${item.num || idx + 1}: bobot harus lebih dari 0.`);
        }
      });

      bList.forEach((item, idx) => {
        const k = String(item && item.key || '').toUpperCase().trim();
        const w = parseFloat(item && item.weight);
        if (k !== 'B' && k !== 'S') {
          pushErr('benarSalah', `bs-row-${idx}`, `Benar/Salah #${item.num || idx + 1}: pilih kunci B (Benar) atau S (Salah).`);
        }
        if (packetTag !== 'B' && (!Number.isFinite(w) || w <= 0)) {
          pushErr('benarSalah', `bs-weight-${idx}`, `Benar/Salah #${item.num || idx + 1}: bobot harus lebih dari 0.`);
        }
      });

      jList.forEach((item, idx) => {
        const k = String(item && item.key || '').toUpperCase().trim();
        const w = parseFloat(item && item.weight);
        if (!validJodohOpts.has(k)) {
          pushErr('menjodohkan', `jodoh-row-${idx}`, `Menjodohkan #${item.num || idx + 1}: kunci pasangan tidak valid.`);
        }
        if (packetTag !== 'B' && (!Number.isFinite(w) || w <= 0)) {
          pushErr('menjodohkan', `jodoh-weight-${idx}`, `Menjodohkan #${item.num || idx + 1}: bobot harus lebih dari 0.`);
        }
      });

      iList.forEach((item, idx) => {
        const variants = String(item && item.key || '').split('|').map(v => v.trim()).filter(Boolean);
        const w = parseFloat(item && item.weight);
        if (variants.length === 0) {
          pushErr('isianSingkat', `isian-key-${idx}`, `Isian Singkat #${item.num || idx + 1}: kunci jawaban wajib diisi.`);
        }
        if (packetTag !== 'B' && (!Number.isFinite(w) || w <= 0)) {
          pushErr('isianSingkat', `isian-weight-${idx}`, `Isian Singkat #${item.num || idx + 1}: bobot harus lebih dari 0.`);
        }
      });

      eList.forEach((item, idx) => {
        const ms = parseFloat(item && item.maxScore);
        const rub = String(item && item.rubric || '').trim();
        const bh = parseInt(item && item.boxHeight, 10);
        if (packetTag !== 'B' && (!Number.isFinite(ms) || ms <= 0)) {
          pushErr('essay', `essay-max-${idx}`, `Essay #${item.num || idx + 1}: skor maksimal harus lebih dari 0.`);
        }
        if (!rub) {
          pushErr('essay', `essay-rubric-${idx}`, `Essay #${item.num || idx + 1}: kunci / rubrik penilaian wajib diisi.`);
        }
        if (packetTag !== 'B' && (!Number.isFinite(bh) || bh < 2 || bh > 15)) {
          pushErr('essay', `essay-height-${idx}`, `Essay #${item.num || idx + 1}: tinggi kotak essay harus antara 2 sampai 15 baris.`);
        }
      });
    };

    validateKeySet(key, 'A');
    if (key.packetMode === 'ab') {
      if (!key.packetB || typeof key.packetB !== 'object') {
        errors.push({ section: 'global', fieldId: 'btn-edit-packet-b', packet: 'B', message: '[Paket B] Kunci Paket B belum dilengkapi.' });
      } else {
        validateKeySet(key.packetB, 'B');
      }
    }

    if (totalQ > 0 && getMaxPossibleScore(key) <= 0) {
      errors.push({ section: 'global', fieldId: 'key-total-max-score', message: 'Total skor maksimal seluruh soal harus lebih dari 0.' });
    }

    return {
      valid: errors.length === 0,
      errors
    };
  }

  const api = {
    getOptionLetters,
    getMaxPossibleScore,
    scorePgKompleksItem,
    evaluateShortAnswer,
    normalizeSheetArrays,
    syncPacketBStructure,
    resolveEffectiveAnswerKey,
    recalculateSheetScore,
    computeClassStats,
    computeItemAnalysis,
    evaluateEssayByRubric,
    validateExamDraft
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.SIKOREKSI = global.SIKOREKSI || {};
    global.SIKOREKSI.scoring = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
