(function (global) {
  'use strict';

  const DB_NAME = 'SIKOREKSI_DB';
  const DB_VERSION = 1;
  const STORE_NAME = 'appData';
  const STATE_KEY = 'currentState';
  const FALLBACK_KEY = 'SIKOREKSI_STATE_FALLBACK';
  const SCHEMA_VERSION = 2;

  const SAFE_IMAGE_DATA_RE = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i;
  const SAFE_PDF_DATA_RE = /^data:application\/pdf;base64,[A-Za-z0-9+/=]+$/i;
  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  let dbInstance = null;
  let activeEngine = 'memory';

  function getScoring() {
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      return require('./scoring.js');
    }
    return global && global.SIKOREKSI && global.SIKOREKSI.scoring;
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function newExamId(prefix) {
    return `${prefix || 'exam'}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function sanitizeCorners(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const keys = ['tl', 'tr', 'br', 'bl'];
    const clean = {};
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const pt = raw[k];
      if (!pt || typeof pt !== 'object') return null;
      const x = Number(pt.x);
      const y = Number(pt.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
      clean[k] = { x, y };
    }
    return clean;
  }

  function sanitizeDataUrl(value, regex) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return regex.test(trimmed) ? trimmed : null;
  }

  function clampInt(val, min, max, fallback) {
    const n = parseInt(val, 10);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
  }

  function createDefaultAnswerKey() {
    const pgCount = 10;
    const essayCount = 2;
    const defaultEssayBoxHeight = 4;
    return {
      kktp: 75,
      markStyle: 'auto',
      ljkOptionShape: 'circle',
      pgKompleksScoring: 'partial',
      optionsCount: 5,
      pgKompleksOptionsCount: 5,
      menjodohkanOptionsCount: 5,
      defaultEssayBoxHeight,
      pgCount,
      pgKompleksCount: 0,
      benarSalahCount: 0,
      menjodohkanCount: 0,
      isianSingkatCount: 0,
      essayCount,
      pgKeys: Array.from({ length: pgCount }, (_, i) => ({ num: i + 1, key: 'A', weight: 1 })),
      pgKompleksKeys: [],
      benarSalahKeys: [],
      menjodohkanKeys: [],
      isianSingkatKeys: [],
      essayKeys: Array.from({ length: essayCount }, (_, i) => ({
        num: i + 1,
        rubric: 'Tuliskan kata kunci jawaban atau kriteria penskoran.',
        maxScore: 10,
        boxHeight: defaultEssayBoxHeight
      }))
    };
  }

  function createExamDraft(overrides) {
    const ov = overrides || {};
    const now = new Date().toISOString();
    const baseInfo = {
      school: '',
      teacher: '',
      subject: '',
      className: '',
      semester: 'Ganjil',
      year: '2026/2027',
      type: 'Penilaian Harian (PH)',
      studentsCount: 32,
      date: todayIso()
    };
    return {
      id: ov.id || newExamId('exam'),
      createdAt: ov.createdAt || now,
      updatedAt: ov.updatedAt || now,
      examInfo: { ...baseInfo, ...(ov.examInfo || {}) },
      answerKey: ov.answerKey ? ov.answerKey : createDefaultAnswerKey(),
      sheets: Array.isArray(ov.sheets) ? ov.sheets : []
    };
  }

  function createDefaultState() {
    const firstExam = createExamDraft({ id: 'exam_default' });
    return {
      schemaVersion: SCHEMA_VERSION,
      activeExamId: firstExam.id,
      exams: [firstExam],
      currentReportType: 'daftar-nilai'
    };
  }

  function getActiveExam(state) {
    if (!state || !Array.isArray(state.exams) || state.exams.length === 0) return null;
    const found = state.exams.find(ex => ex && ex.id === state.activeExamId);
    return found || state.exams[0];
  }

  function isExamEditable(exam) {
    return Boolean(exam && (!Array.isArray(exam.sheets) || exam.sheets.length === 0));
  }

  function duplicateExamAsDraft(exam) {
    if (!exam) return createExamDraft();
    const copy = JSON.parse(JSON.stringify({
      examInfo: exam.examInfo,
      answerKey: exam.answerKey
    }));
    const baseSubject = String((copy.examInfo && copy.examInfo.subject) || 'Ujian').trim();
    copy.examInfo.subject = `${baseSubject} (Salinan)`;
    copy.examInfo.date = todayIso();
    return createExamDraft({
      examInfo: copy.examInfo,
      answerKey: copy.answerKey,
      sheets: []
    });
  }

  function normalizeSingleExam(rawExam, fallbackIdx) {
    if (!rawExam || typeof rawExam !== 'object') return null;
    if (!rawExam.examInfo || typeof rawExam.examInfo !== 'object') return null;
    if (!rawExam.answerKey || typeof rawExam.answerKey !== 'object') return null;
    if (!Array.isArray(rawExam.sheets)) return null;

    const scoring = getScoring();
    const rawInfo = rawExam.examInfo;
    const rawKey = rawExam.answerKey;

    const examInfo = {
      school: String(rawInfo.school || '').trim(),
      teacher: String(rawInfo.teacher || '').trim(),
      subject: String(rawInfo.subject || '').trim(),
      className: String(rawInfo.className || '').trim(),
      semester: rawInfo.semester === 'Genap' ? 'Genap' : 'Ganjil',
      year: String(rawInfo.year || '2026/2027').trim(),
      type: String(rawInfo.type || 'Penilaian Harian (PH)').trim(),
      studentsCount: clampInt(rawInfo.studentsCount, 1, 500, 32),
      date: String(rawInfo.date || todayIso()).trim()
    };

    const optionsCount = clampInt(rawKey.optionsCount, 3, 5, 5);
    const pgKompleksOptionsCount = clampInt(rawKey.pgKompleksOptionsCount, 3, 6, 5);
    const menjodohkanOptionsCount = clampInt(rawKey.menjodohkanOptionsCount, 2, 8, 5);
    const defaultEssayBoxHeight = clampInt(rawKey.defaultEssayBoxHeight, 2, 15, 4);
    const kktpRaw = parseFloat(rawKey.kktp);
    const kktp = Number.isFinite(kktpRaw) ? Math.max(0, Math.min(100, kktpRaw)) : 75;
    const markStyle = ['auto', 'fill', 'cross', 'check'].includes(rawKey.markStyle) ? rawKey.markStyle : 'auto';
    const ljkOptionShape = rawKey.ljkOptionShape === 'box' ? 'box' : 'circle';
    const pgKompleksScoring = rawKey.pgKompleksScoring === 'exact' ? 'exact' : 'partial';

    const validPgOpts = LETTERS.slice(0, optionsCount);
    const validPgkOpts = LETTERS.slice(0, pgKompleksOptionsCount);
    const validJodohOpts = LETTERS.slice(0, menjodohkanOptionsCount);

    let pgKeys = [];
    if (Array.isArray(rawKey.pgKeys)) {
      pgKeys = rawKey.pgKeys.slice(0, 100).map((k, idx) => {
        const letter = String((k && k.key) || 'A').toUpperCase().trim();
        const weight = parseFloat(k && k.weight);
        return {
          num: idx + 1,
          key: validPgOpts.includes(letter) ? letter : 'A',
          weight: Number.isFinite(weight) && weight >= 0 ? weight : 1
        };
      });
    } else {
      const pgCount = clampInt(rawKey.pgCount, 0, 100, 0);
      pgKeys = Array.from({ length: pgCount }, (_, i) => ({ num: i + 1, key: 'A', weight: 1 }));
    }

    const pgKompleksKeys = Array.isArray(rawKey.pgKompleksKeys)
      ? rawKey.pgKompleksKeys.slice(0, 50).map((k, idx) => {
          const arr = Array.isArray(k && k.keys)
            ? Array.from(new Set(k.keys.map(v => String(v || '').toUpperCase().trim()).filter(v => validPgkOpts.includes(v)))).sort()
            : [];
          const weight = parseFloat(k && k.weight);
          return {
            num: idx + 1,
            keys: arr,
            weight: Number.isFinite(weight) && weight >= 0 ? weight : 2
          };
        })
      : [];

    const benarSalahKeys = Array.isArray(rawKey.benarSalahKeys)
      ? rawKey.benarSalahKeys.slice(0, 50).map((k, idx) => {
          const val = String((k && k.key) || 'B').toUpperCase().trim();
          const weight = parseFloat(k && k.weight);
          return {
            num: idx + 1,
            key: val === 'S' ? 'S' : 'B',
            weight: Number.isFinite(weight) && weight >= 0 ? weight : 1
          };
        })
      : [];

    const menjodohkanKeys = Array.isArray(rawKey.menjodohkanKeys)
      ? rawKey.menjodohkanKeys.slice(0, 30).map((k, idx) => {
          const val = String((k && k.key) || 'A').toUpperCase().trim();
          const weight = parseFloat(k && k.weight);
          return {
            num: idx + 1,
            key: validJodohOpts.includes(val) ? val : 'A',
            weight: Number.isFinite(weight) && weight >= 0 ? weight : 1
          };
        })
      : [];

    const isianSingkatKeys = Array.isArray(rawKey.isianSingkatKeys)
      ? rawKey.isianSingkatKeys.slice(0, 30).map((k, idx) => {
          const weight = parseFloat(k && k.weight);
          return {
            num: idx + 1,
            key: String((k && k.key) || ''),
            weight: Number.isFinite(weight) && weight >= 0 ? weight : 2,
            rubric: String((k && k.rubric) || ''),
            caseSensitive: Boolean(k && k.caseSensitive)
          };
        })
      : [];

    let essayKeys = [];
    if (Array.isArray(rawKey.essayKeys)) {
      essayKeys = rawKey.essayKeys.slice(0, 20).map((e, idx) => {
        const ms = parseFloat(e && e.maxScore);
        return {
          num: idx + 1,
          rubric: String((e && e.rubric) || ''),
          maxScore: Number.isFinite(ms) && ms >= 0 ? Math.min(100, ms) : 10,
          boxHeight: clampInt(e && e.boxHeight, 2, 15, defaultEssayBoxHeight)
        };
      });
    } else {
      const essayCount = clampInt(rawKey.essayCount, 0, 20, 0);
      essayKeys = Array.from({ length: essayCount }, (_, i) => ({
        num: i + 1,
        rubric: '',
        maxScore: 10,
        boxHeight: defaultEssayBoxHeight
      }));
    }

    const answerKey = {
      kktp,
      markStyle,
      ljkOptionShape,
      pgKompleksScoring,
      optionsCount,
      pgKompleksOptionsCount,
      menjodohkanOptionsCount,
      defaultEssayBoxHeight,
      pgCount: pgKeys.length,
      pgKompleksCount: pgKompleksKeys.length,
      benarSalahCount: benarSalahKeys.length,
      menjodohkanCount: menjodohkanKeys.length,
      isianSingkatCount: isianSingkatKeys.length,
      essayCount: essayKeys.length,
      pgKeys,
      pgKompleksKeys,
      benarSalahKeys,
      menjodohkanKeys,
      isianSingkatKeys,
      essayKeys
    };

    const sheets = rawExam.sheets
      .filter(s => s && typeof s === 'object')
      .map((s, idx) => {
        const sheet = {
          id: String(s.id || `sheet_${Date.now()}_${idx}`),
          fileName: String(s.fileName || `Lembar_${idx + 1}`),
          imageData: sanitizeDataUrl(s.imageData, SAFE_IMAGE_DATA_RE),
          pdfDataUrl: sanitizeDataUrl(s.pdfDataUrl, SAFE_PDF_DATA_RE),
          processed: Boolean(s.processed),
          verified: Boolean(s.verified),
          omrMode: ['auto', 'calibrated', 'manual'].includes(s.omrMode) ? s.omrMode : 'manual',
          omrCorners: sanitizeCorners(s.omrCorners),
          studentName: String(s.studentName || `Siswa ${idx + 1}`).trim(),
          studentNumber: String(s.studentNumber || '').trim(),
          studentClass: String(s.studentClass || examInfo.className || '').trim(),
          pgAnswers: Array.isArray(s.pgAnswers) ? s.pgAnswers : [],
          pgFlags: Array.isArray(s.pgFlags) ? s.pgFlags : [],
          pgMarks: Array.isArray(s.pgMarks) ? s.pgMarks : [],
          pgKompleksAnswers: Array.isArray(s.pgKompleksAnswers) ? s.pgKompleksAnswers : [],
          pgKompleksFlags: Array.isArray(s.pgKompleksFlags) ? s.pgKompleksFlags : [],
          pgKompleksMarks: Array.isArray(s.pgKompleksMarks) ? s.pgKompleksMarks : [],
          benarSalahAnswers: Array.isArray(s.benarSalahAnswers) ? s.benarSalahAnswers : [],
          benarSalahFlags: Array.isArray(s.benarSalahFlags) ? s.benarSalahFlags : [],
          benarSalahMarks: Array.isArray(s.benarSalahMarks) ? s.benarSalahMarks : [],
          menjodohkanAnswers: Array.isArray(s.menjodohkanAnswers) ? s.menjodohkanAnswers : [],
          menjodohkanFlags: Array.isArray(s.menjodohkanFlags) ? s.menjodohkanFlags : [],
          menjodohkanMarks: Array.isArray(s.menjodohkanMarks) ? s.menjodohkanMarks : [],
          isianSingkatAnswers: Array.isArray(s.isianSingkatAnswers) ? s.isianSingkatAnswers : [],
          isianSingkatScores: Array.isArray(s.isianSingkatScores) ? s.isianSingkatScores : [],
          isianSingkatAutoNotes: Array.isArray(s.isianSingkatAutoNotes) ? s.isianSingkatAutoNotes : [],
          essayAnswers: Array.isArray(s.essayAnswers) ? s.essayAnswers : [],
          essayScores: Array.isArray(s.essayScores) ? s.essayScores : [],
          essayAiNotes: Array.isArray(s.essayAiNotes) ? s.essayAiNotes : [],
          stats: {}
        };
        scoring.normalizeSheetArrays(sheet, answerKey);
        scoring.recalculateSheetScore(sheet, answerKey);
        return sheet;
      });

    const now = new Date().toISOString();
    return {
      id: String(rawExam.id || `exam_migrated_${fallbackIdx}`),
      createdAt: String(rawExam.createdAt || now),
      updatedAt: String(rawExam.updatedAt || now),
      examInfo,
      answerKey,
      sheets
    };
  }

  function validateAndNormalizeState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const validReports = ['daftar-nilai', 'analisis-soal', 'lembar-siswa', 'template-ljk'];
    const currentReportType = validReports.includes(raw.currentReportType)
      ? raw.currentReportType
      : 'daftar-nilai';

    // v2 multi-exam schema
    if (Array.isArray(raw.exams)) {
      const normalizedExams = raw.exams
        .map((ex, i) => normalizeSingleExam(ex, i))
        .filter(Boolean);
      if (normalizedExams.length === 0) return null;
      const activeExists = normalizedExams.some(ex => ex.id === raw.activeExamId);
      return {
        schemaVersion: SCHEMA_VERSION,
        activeExamId: activeExists ? raw.activeExamId : normalizedExams[0].id,
        exams: normalizedExams,
        currentReportType
      };
    }

    // Legacy v1 single-exam auto-migration
    const single = normalizeSingleExam(raw, 0);
    if (!single) return null;
    return {
      schemaVersion: SCHEMA_VERSION,
      activeExamId: single.id,
      exams: [single],
      currentReportType
    };
  }

  function createSampleState() {
    const scoring = getScoring();
    const now = new Date().toISOString();

    // Exam 1: Biology verified sample (5 students, preserves exact v1 demo scores)
    const bioKey = {
      kktp: 75,
      markStyle: 'auto',
      ljkOptionShape: 'circle',
      pgKompleksScoring: 'partial',
      optionsCount: 5,
      pgKompleksOptionsCount: 5,
      menjodohkanOptionsCount: 5,
      defaultEssayBoxHeight: 4,
      pgCount: 5,
      pgKompleksCount: 0,
      benarSalahCount: 0,
      menjodohkanCount: 0,
      isianSingkatCount: 0,
      essayCount: 1,
      pgKeys: [
        { num: 1, key: 'A', weight: 2 },
        { num: 2, key: 'C', weight: 2 },
        { num: 3, key: 'B', weight: 2 },
        { num: 4, key: 'E', weight: 2 },
        { num: 5, key: 'D', weight: 2 }
      ],
      pgKompleksKeys: [],
      benarSalahKeys: [],
      menjodohkanKeys: [],
      isianSingkatKeys: [],
      essayKeys: [
        {
          num: 1,
          rubric: 'Menjelaskan perbedaan pembuluh arteri (dinding tebal, mengalirkan darah keluar jantung) dan vena (dinding tipis, memiliki katup, menuju jantung).',
          maxScore: 10,
          boxHeight: 5
        }
      ]
    };

    const sampleStudents = [
      { name: 'Ahmad Fauzi', num: '001', pg: ['A', 'C', 'B', 'E', 'D'], essay: 'Arteri berdinding tebal dan membawa darah dari jantung, sedangkan vena berdinding tipis dan membawa darah kembali ke jantung.', eScore: 10 },
      { name: 'Bella Permata Sari', num: '002', pg: ['A', 'C', 'B', 'A', 'D'], essay: 'Pembuluh arteri darahnya kaya oksigen dan keluar jantung, vena menuju jantung.', eScore: 8 },
      { name: 'Candra Wijaya', num: '003', pg: ['A', 'B', 'D', 'A', 'D'], essay: 'Arteri pembuluh nadi, vena pembuluh balik.', eScore: 5 },
      { name: 'Dina Maharani', num: '004', pg: ['A', 'C', 'B', 'E', 'C'], essay: 'Arteri memiliki dinding elastis tebal tanpa katup sepanjang saluran, vena berdinding tipis berkatup.', eScore: 9 },
      { name: 'Eko Prasetyo', num: '005', pg: ['B', 'C', '', 'A', 'D'], essay: 'Belum sempat menjawab lengkap.', eScore: 3 }
    ];

    const bioSheets = sampleStudents.map((st, idx) => {
      const evalRes = scoring.evaluateEssayByRubric(st.essay, bioKey.essayKeys[0].rubric, 10);
      const sheet = {
        id: 'sample_' + idx,
        fileName: `LJK_${st.name.replace(/\s+/g, '_')}.jpg`,
        imageData: null,
        pdfDataUrl: null,
        processed: true,
        verified: true,
        omrMode: 'manual',
        omrCorners: null,
        studentName: st.name,
        studentNumber: st.num,
        studentClass: 'XI MIPA 2',
        pgAnswers: st.pg,
        pgFlags: st.pg.map(a => (a ? 'ok' : 'empty')),
        pgMarks: st.pg.map(a => (a ? 'fill' : 'none')),
        essayAnswers: [st.essay],
        essayScores: [st.eScore],
        essayAiNotes: [evalRes.note],
        stats: {}
      };
      scoring.normalizeSheetArrays(sheet, bioKey);
      scoring.recalculateSheetScore(sheet, bioKey);
      return sheet;
    });

    const bioExam = {
      id: 'exam_sample_bio',
      createdAt: now,
      updatedAt: now,
      examInfo: {
        school: 'SMA Negeri 1 Merdeka',
        teacher: 'Dra. Siti Aminah, M.Pd.',
        subject: 'Biologi - Sistem Peredaran Darah',
        className: 'XI MIPA 2',
        semester: 'Ganjil',
        year: '2026/2027',
        type: 'Penilaian Harian (PH)',
        studentsCount: 5,
        date: todayIso()
      },
      answerKey: bioKey,
      sheets: bioSheets
    };

    // Exam 2: Editable unscanned 6-type AKM draft so teachers can test Detail -> Edit & Live LJK immediately
    const akmDraft = {
      id: 'exam_sample_akm_draft',
      createdAt: now,
      updatedAt: now,
      examInfo: {
        school: 'SMA Negeri 1 Merdeka',
        teacher: 'Dra. Siti Aminah, M.Pd.',
        subject: 'IPA Terpadu - Draf AKM 6 Tipe Soal',
        className: 'X Fase E',
        semester: 'Ganjil',
        year: '2026/2027',
        type: 'Sumatif Tengah Semester (STS)',
        studentsCount: 32,
        date: todayIso()
      },
      answerKey: {
        kktp: 75,
        markStyle: 'auto',
        ljkOptionShape: 'box',
        pgKompleksScoring: 'partial',
        optionsCount: 4,
        pgKompleksOptionsCount: 5,
        menjodohkanOptionsCount: 5,
        defaultEssayBoxHeight: 5,
        pgCount: 5,
        pgKompleksCount: 3,
        benarSalahCount: 3,
        menjodohkanCount: 3,
        isianSingkatCount: 2,
        essayCount: 2,
        pgKeys: [
          { num: 1, key: 'A', weight: 2 },
          { num: 2, key: 'C', weight: 2 },
          { num: 3, key: 'B', weight: 2 },
          { num: 4, key: 'D', weight: 2 },
          { num: 5, key: 'A', weight: 2 }
        ],
        pgKompleksKeys: [
          { num: 1, keys: ['A', 'C'], weight: 4 },
          { num: 2, keys: ['B', 'D', 'E'], weight: 4 },
          { num: 3, keys: ['A', 'D'], weight: 4 }
        ],
        benarSalahKeys: [
          { num: 1, key: 'B', weight: 2 },
          { num: 2, key: 'S', weight: 2 },
          { num: 3, key: 'B', weight: 2 }
        ],
        menjodohkanKeys: [
          { num: 1, key: 'C', weight: 2 },
          { num: 2, key: 'A', weight: 2 },
          { num: 3, key: 'E', weight: 2 }
        ],
        isianSingkatKeys: [
          { num: 1, key: 'Fotosintesis', weight: 3, rubric: 'Proses pembentukan glukosa oleh tumbuhan.', caseSensitive: false },
          { num: 2, key: 'Klorofil | Zat hijau daun', weight: 3, rubric: 'Pigmen penyerap cahaya matahari.', caseSensitive: false }
        ],
        essayKeys: [
          { num: 1, rubric: 'Menjelaskan peran cahaya matahari, air, dan CO2 dalam fotosintesis.', maxScore: 10, boxHeight: 4 },
          { num: 2, rubric: 'Menyebutkan dampak pencemaran air terhadap rantai makanan ekosistem sungai.', maxScore: 10, boxHeight: 7 }
        ]
      },
      sheets: []
    };

    return {
      schemaVersion: SCHEMA_VERSION,
      activeExamId: bioExam.id,
      exams: [bioExam, akmDraft],
      currentReportType: 'daftar-nilai'
    };
  }

  function initStorage() {
    return new Promise((resolve) => {
      if (typeof indexedDB === 'undefined') {
        activeEngine = typeof localStorage !== 'undefined' ? 'localStorage' : 'memory';
        resolve(activeEngine);
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = (e) => {
          dbInstance = e.target.result;
          activeEngine = 'indexedDB';
          resolve(activeEngine);
        };
        req.onerror = () => {
          activeEngine = typeof localStorage !== 'undefined' ? 'localStorage' : 'memory';
          resolve(activeEngine);
        };
      } catch (_err) {
        activeEngine = typeof localStorage !== 'undefined' ? 'localStorage' : 'memory';
        resolve(activeEngine);
      }
    });
  }

  function saveToLocalStorageFallback(state) {
    if (typeof localStorage === 'undefined') return { ok: false, engine: 'memory' };
    try {
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(state));
      return { ok: true, engine: 'localStorage' };
    } catch (_err) {
      try {
        const light = {
          ...state,
          exams: (state.exams || []).map(ex => ({
            ...ex,
            sheets: (ex.sheets || []).map(s => ({ ...s, imageData: null, pdfDataUrl: null }))
          }))
        };
        localStorage.setItem(FALLBACK_KEY, JSON.stringify(light));
        return {
          ok: true,
          engine: 'localStorage',
          warning: 'Kuota localStorage penuh: data nilai disimpan tanpa lampiran foto.'
        };
      } catch (_err2) {
        return { ok: false, engine: 'memory', warning: 'Penyimpanan perangkat penuh.' };
      }
    }
  }

  function saveState(state) {
    return new Promise((resolve) => {
      if (dbInstance) {
        let settled = false;
        const finish = (val) => {
          if (settled) return;
          settled = true;
          resolve(val);
        };
        try {
          const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(state, STATE_KEY);
          tx.oncomplete = () => finish({ ok: true, engine: 'indexedDB' });
          tx.onerror = () => finish(saveToLocalStorageFallback(state));
          tx.onabort = () => finish(saveToLocalStorageFallback(state));
          return;
        } catch (_err) {
          finish(saveToLocalStorageFallback(state));
          return;
        }
      }
      resolve(saveToLocalStorageFallback(state));
    });
  }

  function loadFromLocalStorageFallback() {
    if (typeof localStorage === 'undefined') return null;
    try {
      const raw = localStorage.getItem(FALLBACK_KEY);
      if (!raw) return null;
      return validateAndNormalizeState(JSON.parse(raw));
    } catch (_err) {
      return null;
    }
  }

  function loadState() {
    return new Promise((resolve) => {
      if (dbInstance) {
        try {
          const tx = dbInstance.transaction(STORE_NAME, 'readonly');
          const req = tx.objectStore(STORE_NAME).get(STATE_KEY);
          req.onsuccess = () => {
            if (req.result) {
              const normalized = validateAndNormalizeState(req.result);
              if (normalized) {
                resolve(normalized);
                return;
              }
            }
            resolve(loadFromLocalStorageFallback());
          };
          req.onerror = () => resolve(loadFromLocalStorageFallback());
          return;
        } catch (_err) {
          resolve(loadFromLocalStorageFallback());
          return;
        }
      }
      resolve(loadFromLocalStorageFallback());
    });
  }

  function clearStorage() {
    return new Promise((resolve) => {
      try {
        if (typeof localStorage !== 'undefined') localStorage.removeItem(FALLBACK_KEY);
      } catch (_e) { /* ignore */ }

      if (dbInstance) {
        try {
          const tx = dbInstance.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).delete(STATE_KEY);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
          return;
        } catch (_e) {
          resolve(false);
          return;
        }
      }
      resolve(true);
    });
  }

  async function getStorageMeta(currentState) {
    const serializedSize = currentState ? new Blob([JSON.stringify(currentState)]).size : 0;
    let usage = serializedSize;
    let quota = null;
    if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') usage = Math.max(est.usage, serializedSize);
        if (typeof est.quota === 'number') quota = est.quota;
      } catch (_e) { /* ignore */ }
    }
    return {
      engine: activeEngine,
      estimatedBytes: usage,
      quotaBytes: quota
    };
  }

  const api = {
    DB_NAME,
    FALLBACK_KEY,
    SCHEMA_VERSION,
    createDefaultAnswerKey,
    createExamDraft,
    createDefaultState,
    getActiveExam,
    isExamEditable,
    duplicateExamAsDraft,
    validateAndNormalizeState,
    createSampleState,
    initStorage,
    saveState,
    loadState,
    clearStorage,
    getStorageMeta
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.SIKOREKSI = global.SIKOREKSI || {};
    global.SIKOREKSI.store = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
