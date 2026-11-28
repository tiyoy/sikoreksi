(function (global) {
  'use strict';

  const DB_NAME = 'SIKOREKSI_DB';
  const DB_VERSION = 1;
  const STORE_NAME = 'appData';
  const STATE_KEY = 'currentState';
  const FALLBACK_KEY = 'SIKOREKSI_STATE_FALLBACK';
  const SCHEMA_VERSION = 3;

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

  function cleanTpTag(raw) {
    const sc = getScoring();
    if (sc && typeof sc.cleanTpTag === 'function') return sc.cleanTpTag(raw);
    return String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 80).trim();
  }

  function createDefaultAnswerKey() {
    const pgCount = 10;
    const essayCount = 2;
    const defaultEssayBoxHeight = 4;
    return {
      kktp: 75,
      markStyle: 'auto',
      ljkOptionShape: 'circle',
      ljkIdMode: 'none',
      packetMode: 'single',
      packetB: null,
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
      pgKeys: Array.from({ length: pgCount }, (_, i) => ({ num: i + 1, key: 'A', weight: 1, tpTag: '' })),
      pgKompleksKeys: [],
      benarSalahKeys: [],
      menjodohkanKeys: [],
      isianSingkatKeys: [],
      essayKeys: Array.from({ length: essayCount }, (_, i) => ({
        num: i + 1,
        rubric: 'Tuliskan kata kunci jawaban atau kriteria penskoran.',
        maxScore: 10,
        boxHeight: defaultEssayBoxHeight,
        tpTag: ''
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
      rosterId: typeof ov.rosterId === 'string' && ov.rosterId.trim() ? ov.rosterId.trim() : null,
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
      rosters: [],
      exams: [firstExam],
      currentReportType: 'daftar-nilai'
    };
  }

  function nextAvailableAbsen(usedSet, preferred) {
    if (Number.isInteger(preferred) && preferred >= 1 && preferred <= 255 && !usedSet.has(preferred)) {
      usedSet.add(preferred);
      return preferred;
    }
    for (let n = 1; n <= 255; n++) {
      if (!usedSet.has(n)) {
        usedSet.add(n);
        return n;
      }
    }
    return null;
  }

  function splitDelimitedLine(line, delim) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQuotes) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delim) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function parseRosterText(rawText) {
    const lines = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const headerRe = /^(no\.?|absen|urut|nomor)\b/i;
    const usedAbsen = new Set();
    const out = [];
    let checkedFirstNonEmpty = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      let cols;
      if (line.includes('\t')) cols = splitDelimitedLine(line, '\t');
      else if (line.includes(';')) cols = splitDelimitedLine(line, ';');
      else if (line.includes(',')) cols = splitDelimitedLine(line, ',');
      else cols = [line.replace(/^"(.*)"$/, '$1').replace(/""/g, '"').trim()];

      // Skip common header rows on the first non-empty line (even after leading blank lines)
      if (!checkedFirstNonEmpty) {
        checkedFirstNonEmpty = true;
        if (headerRe.test(cols[0]) || /^nama(\s+siswa|\s+lengkap)?$/i.test(cols[0])) {
          continue;
        }
      }

      let preferredAbsen = null;
      let name = '';
      let nisn = '';

      if (cols.length >= 2 && /^\d+$/.test(cols[0])) {
        preferredAbsen = clampInt(cols[0], 1, 255, null);
        name = cols[1] || '';
        nisn = cols[2] || '';
      } else if (cols.length >= 2) {
        name = cols[0] || '';
        nisn = cols[1] || '';
      } else {
        const numbered = line.match(/^(\d{1,3})[\.\)\-\s]+\s*(.+)$/);
        if (numbered) {
          preferredAbsen = clampInt(numbered[1], 1, 255, null);
          name = numbered[2].trim();
        } else {
          name = line;
        }
      }

      name = String(name || '').trim();
      if (!name) continue;

      const absen = nextAvailableAbsen(usedAbsen, preferredAbsen);
      if (absen === null) break;

      out.push({
        id: newExamId('stu'),
        absen,
        name,
        nisn: String(nisn || '').trim()
      });
    }

    out.sort((a, b) => a.absen - b.absen);
    return out;
  }

  function createRoster(className, students, overrides) {
    const ov = overrides || {};
    const now = new Date().toISOString();
    const usedAbsen = new Set();
    const cleanStudents = (Array.isArray(students) ? students : [])
      .map((s) => {
        if (!s || typeof s !== 'object') return null;
        const name = String(s.name || '').trim();
        if (!name) return null;
        const pref = Number.isFinite(parseInt(s.absen, 10)) ? clampInt(s.absen, 1, 255, null) : null;
        const absen = nextAvailableAbsen(usedAbsen, pref);
        if (absen === null) return null;
        return {
          id: String(s.id || newExamId('stu')),
          absen,
          name,
          nisn: String(s.nisn || '').trim()
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.absen - b.absen);

    return {
      id: String(ov.id || newExamId('roster')),
      className: String(className || 'Kelas Baru').trim() || 'Kelas Baru',
      createdAt: String(ov.createdAt || now),
      updatedAt: String(ov.updatedAt || now),
      students: cleanStudents
    };
  }

  function normalizeRoster(raw, fallbackIdx) {
    if (!raw || typeof raw !== 'object') return null;
    const className = String(raw.className || '').trim();
    if (!className && (!Array.isArray(raw.students) || raw.students.length === 0)) return null;
    return createRoster(className || `Kelas ${fallbackIdx + 1}`, raw.students, {
      id: raw.id || `roster_${fallbackIdx + 1}`,
      createdAt: raw.createdAt,
      updatedAt: raw.updatedAt
    });
  }

  function matchStudentByAbsen(roster, absenInt) {
    if (!roster || !Array.isArray(roster.students)) return null;
    const n = parseInt(absenInt, 10);
    if (!Number.isFinite(n) || n < 1 || n > 255) return null;
    const direct = roster.students.find(s => s && s.absen === n);
    if (direct) return direct;
    const byNum = roster.students.find(s => {
      if (!s) return false;
      const nisnStr = String(s.nisn || '').trim();
      return /^\d+$/.test(nisnStr) && parseInt(nisnStr, 10) === n;
    });
    return byNum || null;
  }

  function computeMissingRosterStudents(roster, sheets) {
    if (!roster || !Array.isArray(roster.students) || roster.students.length === 0) return [];
    const list = Array.isArray(sheets) ? sheets : [];
    const matchedIds = new Set();
    const matchedAbsens = new Set();
    const matchedNames = new Set();

    list.forEach(s => {
      if (!s) return;
      if (s.rosterStudentId) matchedIds.add(String(s.rosterStudentId));
      const abs = parseInt(s.detectedAbsen, 10);
      if (Number.isFinite(abs) && abs >= 1 && abs <= 255) matchedAbsens.add(abs);
      // Only fall back to 1..3-digit numeric studentNumber when sheet has neither rosterStudentId nor detectedAbsen
      if (!s.rosterStudentId && !(Number.isFinite(abs) && abs >= 1 && abs <= 255)) {
        const numStr = String(s.studentNumber || '').trim();
        if (/^\d{1,3}$/.test(numStr)) {
          const numAbs = parseInt(numStr, 10);
          if (numAbs >= 1 && numAbs <= 255) matchedAbsens.add(numAbs);
        }
      }
      const normName = String(s.studentName || '').trim().toLowerCase();
      if (normName) matchedNames.add(normName);
    });

    return roster.students.filter(stu => {
      if (!stu) return false;
      if (matchedIds.has(String(stu.id))) return false;
      if (matchedAbsens.has(stu.absen)) return false;
      if (matchedNames.has(String(stu.name || '').trim().toLowerCase())) return false;
      return true;
    });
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
      rosterId: exam.rosterId || null,
      examInfo: exam.examInfo,
      answerKey: exam.answerKey
    }));
    const baseSubject = String((copy.examInfo && copy.examInfo.subject) || 'Ujian').trim();
    copy.examInfo.subject = `${baseSubject} (Salinan)`;
    copy.examInfo.date = todayIso();
    return createExamDraft({
      rosterId: copy.rosterId,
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
    const ljkIdMode = ['none', 'binary', 'bubble2'].includes(rawKey.ljkIdMode) ? rawKey.ljkIdMode : 'none';
    const packetMode = rawKey.packetMode === 'ab' ? 'ab' : 'single';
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
          weight: Number.isFinite(weight) && weight >= 0 ? weight : 1,
          tpTag: cleanTpTag(k && k.tpTag)
        };
      });
    } else {
      const pgCount = clampInt(rawKey.pgCount, 0, 100, 0);
      pgKeys = Array.from({ length: pgCount }, (_, i) => ({ num: i + 1, key: 'A', weight: 1, tpTag: '' }));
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
            weight: Number.isFinite(weight) && weight >= 0 ? weight : 2,
            tpTag: cleanTpTag(k && k.tpTag)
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
            weight: Number.isFinite(weight) && weight >= 0 ? weight : 1,
            tpTag: cleanTpTag(k && k.tpTag)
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
            weight: Number.isFinite(weight) && weight >= 0 ? weight : 1,
            tpTag: cleanTpTag(k && k.tpTag)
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
            caseSensitive: Boolean(k && k.caseSensitive),
            tpTag: cleanTpTag(k && k.tpTag)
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
          boxHeight: clampInt(e && e.boxHeight, 2, 15, defaultEssayBoxHeight),
          tpTag: cleanTpTag(e && e.tpTag)
        };
      });
    } else {
      const essayCount = clampInt(rawKey.essayCount, 0, 20, 0);
      essayKeys = Array.from({ length: essayCount }, (_, i) => ({
        num: i + 1,
        rubric: '',
        maxScore: 10,
        boxHeight: defaultEssayBoxHeight,
        tpTag: ''
      }));
    }

    let packetB = null;
    if (packetMode === 'ab') {
      const rawB = (rawKey.packetB && typeof rawKey.packetB === 'object') ? rawKey.packetB : {};
      packetB = {
        pgKeys: pgKeys.map((base, idx) => {
          const kb = Array.isArray(rawB.pgKeys) ? rawB.pgKeys[idx] : null;
          const letter = String((kb && kb.key) || base.key || 'A').toUpperCase().trim();
          return {
            num: idx + 1,
            key: validPgOpts.includes(letter) ? letter : 'A',
            weight: base.weight,
            tpTag: base.tpTag
          };
        }),
        pgKompleksKeys: pgKompleksKeys.map((base, idx) => {
          const kb = Array.isArray(rawB.pgKompleksKeys) ? rawB.pgKompleksKeys[idx] : null;
          const arr = Array.isArray(kb && kb.keys)
            ? Array.from(new Set(kb.keys.map(v => String(v || '').toUpperCase().trim()).filter(v => validPgkOpts.includes(v)))).sort()
            : base.keys.slice();
          return {
            num: idx + 1,
            keys: arr,
            weight: base.weight,
            tpTag: base.tpTag
          };
        }),
        benarSalahKeys: benarSalahKeys.map((base, idx) => {
          const kb = Array.isArray(rawB.benarSalahKeys) ? rawB.benarSalahKeys[idx] : null;
          const val = String((kb && kb.key) || base.key || 'B').toUpperCase().trim();
          return {
            num: idx + 1,
            key: val === 'S' ? 'S' : 'B',
            weight: base.weight,
            tpTag: base.tpTag
          };
        }),
        menjodohkanKeys: menjodohkanKeys.map((base, idx) => {
          const kb = Array.isArray(rawB.menjodohkanKeys) ? rawB.menjodohkanKeys[idx] : null;
          const val = String((kb && kb.key) || base.key || 'A').toUpperCase().trim();
          return {
            num: idx + 1,
            key: validJodohOpts.includes(val) ? val : 'A',
            weight: base.weight,
            tpTag: base.tpTag
          };
        }),
        isianSingkatKeys: isianSingkatKeys.map((base, idx) => {
          const kb = Array.isArray(rawB.isianSingkatKeys) ? rawB.isianSingkatKeys[idx] : null;
          return {
            num: idx + 1,
            key: kb && typeof kb.key === 'string' ? kb.key : base.key,
            weight: base.weight,
            rubric: kb && typeof kb.rubric === 'string' ? kb.rubric : base.rubric,
            caseSensitive: base.caseSensitive,
            tpTag: base.tpTag
          };
        }),
        essayKeys: essayKeys.map((base, idx) => {
          const kb = Array.isArray(rawB.essayKeys) ? rawB.essayKeys[idx] : null;
          return {
            num: idx + 1,
            rubric: kb && typeof kb.rubric === 'string' ? kb.rubric : base.rubric,
            maxScore: base.maxScore,
            boxHeight: base.boxHeight,
            tpTag: base.tpTag
          };
        })
      };
    }

    const answerKey = {
      kktp,
      markStyle,
      ljkOptionShape,
      ljkIdMode,
      packetMode,
      packetB,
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
        const rawRot = parseInt(s.detectedRotation, 10);
        const detectedRotation = [0, 90, 180, 270].includes(rawRot) ? rawRot : 0;
        const rawAbs = parseInt(s.detectedAbsen, 10);
        const detectedAbsen = Number.isFinite(rawAbs) && rawAbs >= 1 && rawAbs <= 255 ? rawAbs : null;
        const idConfidence = ['ok', 'unclear', 'none'].includes(s.idConfidence) ? s.idConfidence : 'none';
        const packet = s.packet === 'B' ? 'B' : 'A';
        const packetConfidence = ['ok', 'unclear', 'none'].includes(s.packetConfidence) ? s.packetConfidence : 'none';
        const sheet = {
          id: String(s.id || `sheet_${Date.now()}_${idx}`),
          fileName: String(s.fileName || `Lembar_${idx + 1}`),
          imageData: sanitizeDataUrl(s.imageData, SAFE_IMAGE_DATA_RE),
          pdfDataUrl: sanitizeDataUrl(s.pdfDataUrl, SAFE_PDF_DATA_RE),
          processed: Boolean(s.processed),
          verified: Boolean(s.verified),
          omrMode: ['auto', 'calibrated', 'manual'].includes(s.omrMode) ? s.omrMode : 'manual',
          omrCorners: sanitizeCorners(s.omrCorners),
          detectedRotation,
          detectedAbsen,
          idConfidence,
          packet,
          packetConfidence,
          rosterStudentId: typeof s.rosterStudentId === 'string' && s.rosterStudentId.trim() ? s.rosterStudentId.trim() : null,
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
      rosterId: typeof rawExam.rosterId === 'string' && rawExam.rosterId.trim() ? rawExam.rosterId.trim() : null,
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

    const rosters = Array.isArray(raw.rosters)
      ? raw.rosters.map((r, i) => normalizeRoster(r, i)).filter(Boolean)
      : [];
    const rosterIdSet = new Set(rosters.map(r => r.id));

    // v2/v3 multi-exam schema
    if (Array.isArray(raw.exams)) {
      const normalizedExams = raw.exams
        .map((ex, i) => normalizeSingleExam(ex, i))
        .filter(Boolean)
        .map(ex => ({
          ...ex,
          rosterId: ex.rosterId && rosterIdSet.has(ex.rosterId) ? ex.rosterId : null
        }));
      if (normalizedExams.length === 0) return null;
      const activeExists = normalizedExams.some(ex => ex.id === raw.activeExamId);
      return {
        schemaVersion: SCHEMA_VERSION,
        activeExamId: activeExists ? raw.activeExamId : normalizedExams[0].id,
        rosters,
        exams: normalizedExams,
        currentReportType
      };
    }

    // Legacy v1 single-exam auto-migration
    const single = normalizeSingleExam(raw, 0);
    if (!single) return null;
    single.rosterId = null;
    return {
      schemaVersion: SCHEMA_VERSION,
      activeExamId: single.id,
      rosters,
      exams: [single],
      currentReportType
    };
  }

  function createSampleState() {
    const scoring = getScoring();
    const now = new Date().toISOString();

    const bioRoster = createRoster('XI MIPA 2', [
      { id: 'stu_bio_1', absen: 1, name: 'Ahmad Fauzi', nisn: '001' },
      { id: 'stu_bio_2', absen: 2, name: 'Bella Permata Sari', nisn: '002' },
      { id: 'stu_bio_3', absen: 3, name: 'Candra Wijaya', nisn: '003' },
      { id: 'stu_bio_4', absen: 4, name: 'Dina Maharani', nisn: '004' },
      { id: 'stu_bio_5', absen: 5, name: 'Eko Prasetyo', nisn: '005' },
      { id: 'stu_bio_6', absen: 6, name: 'Fajar Nugroho', nisn: '006' }
    ], { id: 'roster_sample_xi_mipa_2', createdAt: now, updatedAt: now });

    const akmRoster = createRoster('X Fase E', [
      { id: 'stu_akm_1', absen: 1, name: 'Rina Kusuma', nisn: '101' },
      { id: 'stu_akm_2', absen: 2, name: 'Dimas Pratama', nisn: '102' },
      { id: 'stu_akm_3', absen: 3, name: 'Salsabila Putri', nisn: '103' },
      { id: 'stu_akm_4', absen: 4, name: 'Bagas Mahendra', nisn: '104' },
      { id: 'stu_akm_5', absen: 5, name: 'Nadia Lestari', nisn: '105' }
    ], { id: 'roster_sample_x_fase_e', createdAt: now, updatedAt: now });

    // Exam 1: Biology verified sample (5 students + 1 missing in Roster XI MIPA 2)
    const bioKey = {
      kktp: 75,
      markStyle: 'auto',
      ljkOptionShape: 'circle',
      ljkIdMode: 'none',
      packetMode: 'single',
      packetB: null,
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
        { num: 1, key: 'A', weight: 2, tpTag: 'TP 1 - Struktur Pembuluh' },
        { num: 2, key: 'C', weight: 2, tpTag: 'TP 1 - Struktur Pembuluh' },
        { num: 3, key: 'B', weight: 2, tpTag: 'TP 2 - Mekanisme Sirkulasi' },
        { num: 4, key: 'E', weight: 2, tpTag: 'TP 2 - Mekanisme Sirkulasi' },
        { num: 5, key: 'D', weight: 2, tpTag: 'TP 2 - Mekanisme Sirkulasi' }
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
          boxHeight: 5,
          tpTag: 'TP 1 - Struktur Pembuluh'
        }
      ]
    };

    const sampleStudents = [
      { id: 'stu_bio_1', absen: 1, name: 'Ahmad Fauzi', num: '001', pg: ['A', 'C', 'B', 'E', 'D'], essay: 'Arteri berdinding tebal dan membawa darah dari jantung, sedangkan vena berdinding tipis dan membawa darah kembali ke jantung.', eScore: 10 },
      { id: 'stu_bio_2', absen: 2, name: 'Bella Permata Sari', num: '002', pg: ['A', 'C', 'B', 'A', 'D'], essay: 'Pembuluh arteri darahnya kaya oksigen dan keluar jantung, vena menuju jantung.', eScore: 8 },
      { id: 'stu_bio_3', absen: 3, name: 'Candra Wijaya', num: '003', pg: ['A', 'B', 'D', 'A', 'D'], essay: 'Arteri pembuluh nadi, vena pembuluh balik.', eScore: 5 },
      { id: 'stu_bio_4', absen: 4, name: 'Dina Maharani', num: '004', pg: ['A', 'C', 'B', 'E', 'C'], essay: 'Arteri memiliki dinding elastis tebal tanpa katup sepanjang saluran, vena berdinding tipis berkatup.', eScore: 9 },
      { id: 'stu_bio_5', absen: 5, name: 'Eko Prasetyo', num: '005', pg: ['B', 'C', '', 'A', 'D'], essay: 'Belum sempat menjawab lengkap.', eScore: 3 }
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
        detectedRotation: 0,
        detectedAbsen: st.absen,
        idConfidence: 'ok',
        packet: 'A',
        packetConfidence: 'none',
        rosterStudentId: st.id,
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
      rosterId: bioRoster.id,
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
        studentsCount: 6,
        date: todayIso()
      },
      answerKey: bioKey,
      sheets: bioSheets
    };

    // Exam 2: Editable unscanned 6-type AKM draft with Binary Auto-ID + Packet A/B + linked Roster
    const akmDraft = {
      id: 'exam_sample_akm_draft',
      rosterId: akmRoster.id,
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
        studentsCount: 5,
        date: todayIso()
      },
      answerKey: {
        kktp: 75,
        markStyle: 'auto',
        ljkOptionShape: 'box',
        ljkIdMode: 'binary',
        packetMode: 'ab',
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
          { num: 1, key: 'A', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
          { num: 2, key: 'C', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
          { num: 3, key: 'B', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
          { num: 4, key: 'D', weight: 2, tpTag: 'TP 2 - Ekosistem Air' },
          { num: 5, key: 'A', weight: 2, tpTag: 'TP 2 - Ekosistem Air' }
        ],
        pgKompleksKeys: [
          { num: 1, keys: ['A', 'C'], weight: 4, tpTag: 'TP 1 - Fotosintesis' },
          { num: 2, keys: ['B', 'D', 'E'], weight: 4, tpTag: 'TP 1 - Fotosintesis' },
          { num: 3, keys: ['A', 'D'], weight: 4, tpTag: 'TP 2 - Ekosistem Air' }
        ],
        benarSalahKeys: [
          { num: 1, key: 'B', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
          { num: 2, key: 'S', weight: 2, tpTag: 'TP 2 - Ekosistem Air' },
          { num: 3, key: 'B', weight: 2, tpTag: 'TP 2 - Ekosistem Air' }
        ],
        menjodohkanKeys: [
          { num: 1, key: 'C', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
          { num: 2, key: 'A', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
          { num: 3, key: 'E', weight: 2, tpTag: 'TP 2 - Ekosistem Air' }
        ],
        isianSingkatKeys: [
          { num: 1, key: 'Fotosintesis', weight: 3, rubric: 'Proses pembentukan glukosa oleh tumbuhan.', caseSensitive: false, tpTag: 'TP 1 - Fotosintesis' },
          { num: 2, key: 'Klorofil | Zat hijau daun', weight: 3, rubric: 'Pigmen penyerap cahaya matahari.', caseSensitive: false, tpTag: 'TP 1 - Fotosintesis' }
        ],
        essayKeys: [
          { num: 1, rubric: 'Menjelaskan peran cahaya matahari, air, dan CO2 dalam fotosintesis.', maxScore: 10, boxHeight: 4, tpTag: 'TP 1 - Fotosintesis' },
          { num: 2, rubric: 'Menyebutkan dampak pencemaran air terhadap rantai makanan ekosistem sungai.', maxScore: 10, boxHeight: 7, tpTag: 'TP 2 - Ekosistem Air' }
        ],
        packetB: {
          pgKeys: [
            { num: 1, key: 'D', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
            { num: 2, key: 'B', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
            { num: 3, key: 'A', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
            { num: 4, key: 'C', weight: 2, tpTag: 'TP 2 - Ekosistem Air' },
            { num: 5, key: 'B', weight: 2, tpTag: 'TP 2 - Ekosistem Air' }
          ],
          pgKompleksKeys: [
            { num: 1, keys: ['B', 'D'], weight: 4, tpTag: 'TP 1 - Fotosintesis' },
            { num: 2, keys: ['A', 'C', 'E'], weight: 4, tpTag: 'TP 1 - Fotosintesis' },
            { num: 3, keys: ['B', 'E'], weight: 4, tpTag: 'TP 2 - Ekosistem Air' }
          ],
          benarSalahKeys: [
            { num: 1, key: 'S', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
            { num: 2, key: 'B', weight: 2, tpTag: 'TP 2 - Ekosistem Air' },
            { num: 3, key: 'S', weight: 2, tpTag: 'TP 2 - Ekosistem Air' }
          ],
          menjodohkanKeys: [
            { num: 1, key: 'E', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
            { num: 2, key: 'B', weight: 2, tpTag: 'TP 1 - Fotosintesis' },
            { num: 3, key: 'D', weight: 2, tpTag: 'TP 2 - Ekosistem Air' }
          ],
          isianSingkatKeys: [
            { num: 1, key: 'Respirasi sel | Respirasi', weight: 3, rubric: 'Proses pelepasan energi dari glukosa.', caseSensitive: false, tpTag: 'TP 1 - Fotosintesis' },
            { num: 2, key: 'Stomata | Mulut daun', weight: 3, rubric: 'Lubang pertukaran gas pada daun.', caseSensitive: false, tpTag: 'TP 1 - Fotosintesis' }
          ],
          essayKeys: [
            { num: 1, rubric: 'Menjelaskan perbedaan reaksi terang dan reaksi gelap fotosintesis.', maxScore: 10, boxHeight: 4, tpTag: 'TP 1 - Fotosintesis' },
            { num: 2, rubric: 'Menjelaskan upaya pencegahan eutrofikasi pada ekosistem perairan.', maxScore: 10, boxHeight: 7, tpTag: 'TP 2 - Ekosistem Air' }
          ]
        }
      },
      sheets: []
    };

    return {
      schemaVersion: SCHEMA_VERSION,
      activeExamId: bioExam.id,
      rosters: [bioRoster, akmRoster],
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

  function computeAttachmentStats(state) {
    const exams = state && Array.isArray(state.exams) ? state.exams : [];
    let verifiedCount = 0;
    let verifiedBytes = 0;
    let unverifiedCount = 0;
    let unverifiedBytes = 0;

    exams.forEach(ex => {
      if (!ex || !Array.isArray(ex.sheets)) return;
      ex.sheets.forEach(s => {
        if (!s || typeof s !== 'object') return;
        const imgLen = typeof s.imageData === 'string' ? s.imageData.length : 0;
        const pdfLen = typeof s.pdfDataUrl === 'string' ? s.pdfDataUrl.length : 0;
        const bytes = imgLen + pdfLen;
        if (bytes <= 0) return;
        if (s.verified) {
          verifiedCount++;
          verifiedBytes += bytes;
        } else {
          unverifiedCount++;
          unverifiedBytes += bytes;
        }
      });
    });

    return {
      verifiedCount,
      verifiedBytes,
      unverifiedCount,
      unverifiedBytes,
      totalCount: verifiedCount + unverifiedCount,
      totalBytes: verifiedBytes + unverifiedBytes
    };
  }

  function pruneVerifiedAttachments(state, targetExamId) {
    const exams = state && Array.isArray(state.exams) ? state.exams : [];
    let prunedCount = 0;
    let freedBytes = 0;

    exams.forEach(ex => {
      if (!ex || !Array.isArray(ex.sheets)) return;
      if (targetExamId && ex.id !== targetExamId) return;
      ex.sheets.forEach(s => {
        if (!s || typeof s !== 'object' || !s.verified) return;
        const imgLen = typeof s.imageData === 'string' ? s.imageData.length : 0;
        const pdfLen = typeof s.pdfDataUrl === 'string' ? s.pdfDataUrl.length : 0;
        const bytes = imgLen + pdfLen;
        if (bytes <= 0) return;
        s.imageData = null;
        s.pdfDataUrl = null;
        prunedCount++;
        freedBytes += bytes;
      });
    });

    return { prunedCount, freedBytes };
  }

  function exportSingleExamPackage(exam, options) {
    const opts = (options && typeof options === 'object') ? options : {};
    const includeSheets = Boolean(opts.includeSheets);
    const normalized = normalizeSingleExam(exam ? JSON.parse(JSON.stringify(exam)) : null, 0);
    if (!normalized) return null;

    if (!includeSheets) {
      normalized.sheets = [];
      normalized.rosterId = null;
    }

    return {
      format: 'sikoreksi-exam-package',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      includeSheets,
      exam: normalized
    };
  }

  function importSingleExamPackage(raw, existingRosters) {
    if (!raw || typeof raw !== 'object') return null;

    let candidate = null;
    if (raw.format === 'sikoreksi-exam-package' && raw.exam && typeof raw.exam === 'object') {
      candidate = raw.exam;
    } else if (Array.isArray(raw.exams) && raw.exams.length > 0) {
      candidate = raw.exams.find(ex => ex && ex.id === raw.activeExamId) || raw.exams[0];
    } else if (raw.examInfo && raw.answerKey && Array.isArray(raw.sheets)) {
      candidate = raw;
    }
    if (!candidate) return null;

    const normalized = normalizeSingleExam(JSON.parse(JSON.stringify(candidate)), 0);
    if (!normalized) return null;

    const rosterIds = new Set(
      (Array.isArray(existingRosters) ? existingRosters : [])
        .map(r => r && r.id)
        .filter(Boolean)
    );
    const now = new Date().toISOString();
    normalized.id = newExamId('exam_imp');
    normalized.createdAt = now;
    normalized.updatedAt = now;
    normalized.rosterId = (normalized.rosterId && rosterIds.has(normalized.rosterId)) ? normalized.rosterId : null;
    if (!normalized.rosterId && Array.isArray(normalized.sheets)) {
      normalized.sheets.forEach(s => {
        if (s && typeof s === 'object') s.rosterStudentId = null;
      });
    }

    return {
      exam: normalized,
      sheetsCount: normalized.sheets.length
    };
  }

  const api = {
    DB_NAME,
    FALLBACK_KEY,
    SCHEMA_VERSION,
    createDefaultAnswerKey,
    createExamDraft,
    createDefaultState,
    parseRosterText,
    createRoster,
    matchStudentByAbsen,
    computeMissingRosterStudents,
    computeAttachmentStats,
    pruneVerifiedAttachments,
    exportSingleExamPackage,
    importSingleExamPackage,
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
