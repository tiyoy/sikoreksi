import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('KNOWLEDGE_BASE contains >= 30 valid unique pure-text SIKOREKSI FAQ topics', () => {
  const assistant = require('../js/assistant.js');
  assert.ok(Array.isArray(assistant.KNOWLEDGE_BASE));
  assert.ok(assistant.KNOWLEDGE_BASE.length >= 30, `Expected >= 30 FAQ topics, got ${assistant.KNOWLEDGE_BASE.length}`);

  const ids = new Set();
  const rawHtmlRe = /<\/?[a-z][^>]*>/i;
  for (const entry of assistant.KNOWLEDGE_BASE) {
    assert.ok(entry.id && typeof entry.id === 'string');
    assert.equal(ids.has(entry.id), false, `Duplicate FAQ topic id: ${entry.id}`);
    ids.add(entry.id);
    assert.ok(entry.category && entry.title && entry.summary, `Incomplete FAQ entry: ${entry.id}`);
    assert.ok(Array.isArray(entry.keywords) && entry.keywords.length >= 3, `Missing keywords on ${entry.id}`);
    assert.ok(Array.isArray(entry.phrases) && entry.phrases.length >= 1, `Missing phrases on ${entry.id}`);
    assert.ok(Array.isArray(entry.steps) && entry.steps.length >= 2, `Missing steps on ${entry.id}`);
    assert.ok(Array.isArray(entry.followUps) && entry.followUps.length >= 2, `Missing followUps on ${entry.id}`);
    assert.equal(rawHtmlRe.test(entry.summary), false, `Raw HTML forbidden in summary of ${entry.id}`);
    for (const st of entry.steps) {
      assert.equal(rawHtmlRe.test(st), false, `Raw HTML forbidden in step of ${entry.id}`);
    }
  }
});

test('normalizeText, tokenize, and editDistanceBounded handle Indonesian synonyms and typos accurately', () => {
  const assistant = require('../js/assistant.js');

  assert.ok(assistant.normalizeText('Salin nilai ke e-Rapor!').includes('erapor'));
  assert.ok(assistant.normalizeText('Donlot file Exel (.xlsx)').includes('excel'));
  assert.ok(assistant.normalizeText('Siswa remidi di bawah KKM').includes('remedial'));

  const tokens = assistant.tokenize('Bagaimana cara kalibrasi OMR dan LJK PG?');
  assert.ok(tokens.includes('kalibrasi'));
  assert.ok(tokens.includes('omr'));
  assert.ok(tokens.includes('ljk'));
  assert.ok(tokens.includes('pg'));
  assert.equal(tokens.includes('bagaimana'), false, 'Stopword should be excluded from TF-IDF tokens');

  assert.equal(assistant.editDistanceBounded('kalbirasi', 'kalibrasi', 2), 1);
  assert.equal(assistant.editDistanceBounded('ekpsor', 'ekspor', 2), 1);
  assert.equal(assistant.editDistanceBounded('excel', 'exel', 2), 1);
  assert.ok(assistant.editDistanceBounded('abc', 'xyz123', 2) > 2);
});

test('answerQuestion matches natural Indonesian FAQ queries, handles typos, and keeps procedural questions in FAQ', () => {
  const assistant = require('../js/assistant.js');
  const store = require('../js/store.js');
  const sample = store.createSampleState();
  const ctx = {
    activeTab: 'dashboard',
    state: sample,
    exam: store.getActiveExam(sample),
    roster: sample.rosters[0]
  };

  const cases = [
    ['cara cetak ljk batch paket a dan b', ['print-ljk-batch', 'multi-packet-ab']],
    ['kalbirasi omr foto miring', ['omr-calibration', 'omr-troubleshooting']],
    ['salin nilai ke erapor desimal koma', ['copy-erapor']],
    ['unduh exel 3 sheet', ['export-xlsx']],
    ['hapus foto biar memori lega tapi nilai aman', ['storage-saver']],
    ['bagikan soal ke guru mgmp', ['mgmp-sharing']],
    ['apakah butuh api key atau internet', ['offline-backup-privacy']],
    ['pintasan keyboard koreksi cepat', ['keyboard-shortcuts']],
    ['mode gelap dan cetak putih', ['dark-mode']],
    ['perbedaan pemisah csv titik koma indonesia', ['export-csv-indonesia']],
    ['cara bikin tag tp kd cepat per rentang', ['tp-kd-tagging']],
    ['cara impor daftar siswa roster dari excel', ['roster-import']]
  ];

  for (const [q, allowedIds] of cases) {
    const res = assistant.answerQuestion(q, ctx);
    assert.equal(res.kind, 'faq', `Expected faq for "${q}", got ${res.kind} (${res.topicId})`);
    assert.ok(
      allowedIds.includes(res.topicId),
      `Expected topic in ${JSON.stringify(allowedIds)} for "${q}", got "${res.topicId}"`
    );
    assert.ok(res.steps.length >= 2);
    assert.ok(res.confidence >= 0.4);
  }

  // Review Focus #1: Procedural questions must NOT be hijacked by live-context resolvers
  const procRem = assistant.answerQuestion('bagaimana cara melihat siswa remedial dan TP terlemah?', ctx);
  assert.equal(procRem.kind, 'faq', 'Procedural remedial question must route to FAQ guide');
  const procD = assistant.answerQuestion('apa itu daya pembeda dan analisis pengecoh?', ctx);
  assert.equal(procD.kind, 'faq', 'Conceptual psychometrics question must route to FAQ guide');
  assert.equal(procD.topicId, 'psychometrics-d-distractor');
});

test('answerQuestion resolves all 8 live active-exam context intents accurately on sample state and empty exams', () => {
  const assistant = require('../js/assistant.js');
  const store = require('../js/store.js');

  const sample = store.createSampleState();
  const bioExam = store.getActiveExam(sample);
  const bioRoster = sample.rosters.find(r => r.id === bioExam.rosterId) || null;
  const ctx = {
    activeTab: 'dashboard',
    state: sample,
    exam: bioExam,
    roster: bioRoster,
    attachmentStats: store.computeAttachmentStats(sample)
  };

  // 1. Live Status
  const st = assistant.answerQuestion('status ujian saya sekarang', ctx);
  assert.equal(st.kind, 'live-context');
  assert.equal(st.topicId, 'live-status');
  assert.ok(st.summary.includes('Biologi'), 'Summary must include active exam subject');
  assert.ok(st.steps.some(s => s.includes('5')), 'Steps must reflect 5 verified sheets');

  // 2. Live Unverified
  const unv = assistant.answerQuestion('berapa lembar yang belum diverifikasi?', ctx);
  assert.equal(unv.kind, 'live-context');
  assert.equal(unv.topicId, 'live-unverified');
  assert.ok(unv.summary.includes('0') || /sudah terverifikasi/i.test(unv.summary));

  // 3. Live Remedial
  const rem = assistant.answerQuestion('siapa saja siswa remedial sekarang?', ctx);
  assert.equal(rem.kind, 'live-context');
  assert.equal(rem.topicId, 'live-remedial');
  const remText = [rem.summary, ...rem.steps].join(' ');
  assert.ok(remText.includes('Candra Wijaya') && remText.includes('Eko Prasetyo'), 'Must list remedial students');
  assert.ok(remText.includes('TP 2'), 'Must include weak TP details');

  // 4. Live Missing Roster
  const miss = assistant.answerQuestion('siapa yang belum mengumpulkan sekarang?', ctx);
  assert.equal(miss.kind, 'live-context');
  assert.equal(miss.topicId, 'live-missing');
  const missText = [miss.summary, ...miss.steps].join(' ');
  assert.ok(missText.includes('Fajar Nugroho'), 'Must list missing student from linked roster');

  // 5. Live Grades / Class Average
  const gr = assistant.answerQuestion('berapa rata-rata nilai kelas sekarang?', ctx);
  assert.equal(gr.kind, 'live-context');
  assert.equal(gr.topicId, 'live-grades');
  const grText = [gr.summary, ...gr.steps].join(' ');
  assert.ok(grText.includes('69.0') || grText.includes('69,0'));
  assert.ok(grText.includes('60%'));

  // 6. Live Hardest / Revision Items
  const hard = assistant.answerQuestion('soal mana yang paling sulit dan perlu revisi sekarang?', ctx);
  assert.equal(hard.kind, 'live-context');
  assert.equal(hard.topicId, 'live-hard-revision');
  const hardText = [hard.summary, ...hard.steps].join(' ');
  assert.ok(hardText.includes('PG #4'), 'Must identify hardest item PG #4');

  // 7. Live TP Mastery
  const tp = assistant.answerQuestion('bagaimana ketuntasan TP/KD kelas sekarang?', ctx);
  assert.equal(tp.kind, 'live-context');
  assert.equal(tp.topicId, 'live-tp-mastery');
  const tpText = [tp.summary, ...tp.steps].join(' ');
  assert.ok(tpText.includes('TP 1') && tpText.includes('TP 2'));

  // 8. Live Storage Usage
  const mem = assistant.answerQuestion('berapa ukuran foto memori tersimpan sekarang?', ctx);
  assert.equal(mem.kind, 'live-context');
  assert.equal(mem.topicId, 'live-storage');
  assert.ok([mem.summary, ...mem.steps].join(' ').includes('foto'));

  // Graceful handling on brand-new empty default state (zero sheets, no roster)
  const emptyState = store.createDefaultState();
  const emptyCtx = {
    activeTab: 'dashboard',
    state: emptyState,
    exam: store.getActiveExam(emptyState),
    roster: null,
    attachmentStats: store.computeAttachmentStats(emptyState)
  };
  for (const q of [
    'status ujian saya sekarang',
    'berapa lembar yang belum diverifikasi?',
    'siapa saja siswa remedial sekarang?',
    'siapa yang belum mengumpulkan sekarang?',
    'berapa rata-rata nilai kelas sekarang?',
    'soal mana yang paling sulit sekarang?',
    'bagaimana ketuntasan TP/KD sekarang?',
    'berapa ukuran memori foto sekarang?'
  ]) {
    const r = assistant.answerQuestion(q, emptyCtx);
    assert.equal(r.kind, 'live-context', `Empty state query should still return live-context: ${q}`);
    assert.equal(r.summary.includes('NaN'), false, `Output must never include NaN for ${q}`);
  }
});

test('answerQuestion handles greetings, out-of-scope fallbacks, XSS payloads, and tab-aware suggestions safely', () => {
  const assistant = require('../js/assistant.js');

  const hi = assistant.answerQuestion('Halo selamat pagi!', { activeTab: 'dashboard' });
  assert.equal(hi.kind, 'greeting');
  assert.ok(hi.followUps.length >= 3);

  const offTopic = assistant.answerQuestion('resep nasi goreng spesial untuk makan siang', { activeTab: 'dashboard' });
  assert.equal(offTopic.kind, 'fallback', 'Unrelated query must return fallback rather than false-positive FAQ');
  assert.equal(offTopic.followUps.length, 3, 'Fallback must provide 3 clickable nearest topics');

  const xss = assistant.answerQuestion('<img src=x onerror=alert(1)> <script>evil()</script>', { activeTab: 'dashboard' });
  assert.ok(['fallback', 'greeting'].includes(xss.kind));
  assert.equal(xss.summary.includes('<script>'), false);

  const sScan = assistant.getSuggestedQuestions('scan-jawaban');
  const sAnalysis = assistant.getSuggestedQuestions('analisis-soal');
  const sReport = assistant.getSuggestedQuestions('laporan');
  assert.ok(sScan.length >= 4 && sAnalysis.length >= 4 && sReport.length >= 4);
  assert.notDeepEqual(sScan, sAnalysis, 'Suggested questions must adapt to active tab');
  assert.notDeepEqual(sAnalysis, sReport, 'Suggested questions must adapt to active tab');

  const welcome = assistant.getWelcomeMessage('pemeriksaan');
  assert.equal(welcome.kind, 'greeting');
  assert.ok(welcome.followUps.length >= 3);
});

test('v3.4 review regression: null answerKey/kktp safety, unrelated fallback precision, honorific greetings, and exact followUp routing', () => {
  const assistant = require('../js/assistant.js');
  const store = require('../js/store.js');
  const sample = store.createSampleState();
  const ctx = {
    activeTab: 'dashboard',
    state: sample,
    exam: store.getActiveExam(sample),
    roster: sample.rosters[0]
  };

  // Critical #1: null answerKey must not crash; null/"" kktp defaults to 75; kktp=0 is honored
  const nullKeyRes = assistant.answerQuestion('status ujian saya sekarang', {
    exam: { examInfo: null, answerKey: null, sheets: [] }
  });
  assert.equal(nullKeyRes.kind, 'live-context');
  assert.ok(nullKeyRes.steps.some(s => s.includes('KKTP 75')), 'null answerKey must default KKTP to 75');

  const emptyKktpRes = assistant.answerQuestion('status ujian saya sekarang', {
    exam: { examInfo: { subject: 'Kimia' }, answerKey: { kktp: '' }, sheets: [] }
  });
  assert.ok(emptyKktpRes.steps.some(s => s.includes('KKTP 75')), 'Empty string kktp must default to 75');

  const zeroKktpRes = assistant.answerQuestion('status ujian saya sekarang', {
    exam: { examInfo: { subject: 'Kimia' }, answerKey: { kktp: 0 }, sheets: [] }
  });
  assert.ok(zeroKktpRes.steps.some(s => s.includes('KKTP 0')), 'Explicit kktp=0 must be honored');

  // Important #1: Unrelated queries must return fallback (no false positives on body words like hari/sekolah/indonesia)
  for (const off of [
    'cuaca hari ini',
    'harga beras hari ini',
    'kapan libur sekolah',
    'siapa presiden indonesia sekarang'
  ]) {
    const r = assistant.answerQuestion(off, ctx);
    assert.equal(r.kind, 'fallback', `Unrelated query "${off}" must return fallback, got ${r.kind} (${r.topicId})`);
  }

  // Important #1: Greetings & thanks with Indonesian honorifics
  for (const greet of [
    'halo kak',
    'selamat pagi ibu',
    'assalamualaikum wr wb',
    'terima kasih banyak bu',
    'makasih ya pak'
  ]) {
    const r = assistant.answerQuestion(greet, ctx);
    assert.equal(r.kind, 'greeting', `Honorific greeting/thanks "${greet}" must return greeting, got ${r.kind} (${r.topicId})`);
  }

  // Important #2: Clickable followUps & typo 'erpor' must route accurately without double-count or self-loop
  const sixTypes = assistant.answerQuestion('Bagaimana cara mengatur 6 tipe soal?', { ...ctx, activeTab: 'data-ujian' });
  assert.equal(sixTypes.kind, 'faq');
  assert.equal(sixTypes.topicId, 'six-question-types', `Expected six-question-types, got ${sixTypes.topicId}`);

  const readTp = assistant.answerQuestion('Bagaimana cara membaca ketuntasan TP/KD?', { ...ctx, activeTab: 'kunci-jawaban' });
  assert.equal(readTp.kind, 'faq');
  assert.equal(readTp.topicId, 'tp-mastery-remedial', `Expected tp-mastery-remedial, got ${readTp.topicId}`);

  const erpor = assistant.answerQuestion('erpor', ctx);
  assert.equal(erpor.kind, 'faq');
  assert.equal(erpor.topicId, 'copy-erapor', `Expected copy-erapor for typo "erpor", got ${erpor.topicId}`);
});

test('v3.5 minor polish: live enrichment, berapa persen tuntas, null sheet safety, and unnamed roster fallback', () => {
  const assistant = require('../js/assistant.js');
  const store = require('../js/store.js');
  const sample = store.createSampleState();
  const bio = store.getActiveExam(sample);
  const ctx = { activeTab: 'analisis-soal', state: sample, exam: bio, roster: sample.rosters[0] };

  // Enrichment query lists passing students (>= KKTP), not failing remedial students
  const enr = assistant.answerQuestion('siapa siswa pengayaan sekarang?', ctx);
  assert.equal(enr.kind, 'live-context');
  assert.equal(enr.topicId, 'live-enrichment');
  const enrText = [enr.summary, ...enr.steps].join(' ');
  assert.ok(enrText.includes('Ahmad Fauzi') && enrText.includes('Dina Maharani'), 'Must list passing enrichment students');
  assert.equal(enrText.includes('Eko Prasetyo'), false, 'Must not list failing student under enrichment');

  // "berapa persen tuntas sekarang?" routes to live-grades
  const pct = assistant.answerQuestion('berapa persen tuntas sekarang?', ctx);
  assert.equal(pct.kind, 'live-context');
  assert.equal(pct.topicId, 'live-grades');
  assert.ok([pct.summary, ...pct.steps].join(' ').includes('60%'));

  // Null element in sheets must not crash getSuggestedQuestions
  const sug = assistant.getSuggestedQuestions('dashboard', {
    exam: { sheets: [null, { verified: false }] }
  });
  assert.ok(Array.isArray(sug) && sug.length >= 4);

  // Roster without className falls back to "Kelas" instead of "undefined"
  const miss = assistant.answerQuestion('siapa yang belum mengumpulkan sekarang?', {
    activeTab: 'dashboard',
    exam: bio,
    roster: { id: 'r_anon', className: '', students: [{ absen: 9, name: 'Gita' }] }
  });
  assert.equal(miss.kind, 'live-context');
  assert.equal(miss.title.includes('undefined'), false);
  assert.ok(miss.title.includes('Kelas'));
});
