import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

const PROD_FILES = [
  'index.html',
  'manifest.webmanifest',
  'sw.js',
  'css/styles.css',
  'assets/icon.svg',
  'js/icons.js',
  'js/scoring.js',
  'js/omr.js',
  'js/pdf-extract.js',
  'js/reports.js',
  'js/xlsx.js',
  'js/store.js',
  'js/assistant.js',
  'js/chart.js',
  'js/app.js'
];

test('all production files exist and contain zero external CDN/API URLs', () => {
  // SVG & OOXML namespace URIs are fixed XML namespace identifiers, not network requests
  const forbiddenPatterns = [
    /https?:\/\/(?!www\.w3\.org\/2000\/svg|schemas\.openxmlformats\.org\/)/i,
    /cdn\.tailwindcss/i,
    /cdnjs\.cloudflare/i,
    /cdn\.jsdelivr/i,
    /fonts\.googleapis/i,
    /generativelanguage\.googleapis/i,
    /font-awesome/i
  ];

  for (const rel of PROD_FILES) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing production file: ${rel}`);
    const content = fs.readFileSync(full, 'utf8');
    for (const pat of forbiddenPatterns) {
      assert.equal(pat.test(content), false, `Forbidden external reference ${pat} found in ${rel}`);
    }
  }
});

test('index.html loads only classic local scripts (file:// compatible) and every script exists', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(/type\s*=\s*["']module["']/i.test(html), false, 'index.html must not use type="module" so file:// works');

  const scriptMatches = [...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)];
  assert.ok(scriptMatches.length >= 8, 'Expected all 8 modular scripts in index.html');
  for (const m of scriptMatches) {
    const src = m[1];
    assert.ok(src.startsWith('./'), `Expected relative local path, got: ${src}`);
    assert.ok(fs.existsSync(path.join(ROOT, src)), `Missing script referenced by index.html: ${src}`);
  }
});

test('sw.js precaches all local assets and every precached file exists', () => {
  const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const assetMatches = [...swText.matchAll(/'(\.\/[^']+)'/g)];
  assert.ok(assetMatches.length >= 10);
  for (const m of assetMatches) {
    const rel = m[1];
    if (rel === './') continue;
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing file precached in sw.js: ${rel}`);
  }
});

test('branding is consistently SIKOREKSI with zero leftover SIPERIKSA references', () => {
  for (const rel of PROD_FILES) {
    const content = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/SIPERIKSA/i.test(content), false, `Leftover SIPERIKSA branding found in ${rel}`);
  }
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('SIKOREKSI'));
});

test('all JavaScript files and manifest pass syntax/JSON validation', () => {
  const jsFiles = PROD_FILES.filter(f => f.endsWith('.js'));
  for (const rel of jsFiles) {
    execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
  }
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.short_name, 'SIKOREKSI');
});

test('security, mobile PDF fallback, print A4 LJK, and touch target invariants hold', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
  const storeJs = fs.readFileSync(path.join(ROOT, 'js/store.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  assert.ok(html.includes('id="btn-open-pdf-tab"'), 'Missing mobile PDF open-in-new-tab fallback link');
  assert.ok(css.includes('@page'), 'Missing @page A4 print sizing rule');
  assert.ok(css.includes('break-inside: avoid'), 'Missing break-inside: avoid for printable LJK');
  assert.ok(storeJs.includes('tx.onabort'), 'Missing IndexedDB tx.onabort handler in store.js');
  assert.ok(appJs.includes('!s.verified'), 'processAllQueuedSheets must exclude already-verified sheets');
  assert.ok(appJs.includes('setTimeout(() => URL.revokeObjectURL'), 'Must defer revokeObjectURL for Safari/iOS compatibility');
});

test('SIKOREKSI v2 & v3 Phase 1 features (Detail/Edit, 6 types, Roster, Auto-ID LJK, Homography/Auto-Capture, Paket A/B, SW v3) are wired', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  assert.ok(swText.includes("CACHE_NAME = 'sikoreksi-v3.4'"), 'Expected Service Worker cache bumped to sikoreksi-v3.4');
  assert.ok(swText.includes("'./js/xlsx.js'"), 'Expected sw.js to precache ./js/xlsx.js');
  assert.ok(swText.includes("'./js/assistant.js'"), 'Expected sw.js to precache ./js/assistant.js');
  assert.ok(html.includes('src="./js/xlsx.js"'), 'Expected index.html to load ./js/xlsx.js');
  assert.ok(html.includes('src="./js/assistant.js"'), 'Expected index.html to load ./js/assistant.js');
  for (const requiredId of [
    'exam-list-view',
    'exam-detail-view',
    'btn-detail-edit',
    'live-ljk-preview',
    'key-validation-summary',
    'cfg-ljk-shape',
    'cfg-essay-default-height',
    'rev-pgk-grid',
    'rev-bs-grid',
    'rev-jodoh-grid',
    'rev-isian-list',
    // v3 Phase 1 DOM IDs
    'subtab-exams',
    'subtab-rosters',
    'roster-manager-view',
    'roster-list-grid',
    'roster-editor-card',
    'roster-class-name',
    'roster-paste-input',
    'btn-parse-roster-paste',
    'roster-students-tbody',
    'btn-save-roster',
    'exam-roster-select',
    'cfg-ljk-id-mode',
    'cfg-packet-mode',
    'packet-editor-bar',
    'btn-edit-packet-a',
    'btn-edit-packet-b',
    'btn-copy-packet-a-to-b',
    'camera-overlay',
    'cfg-camera-autocapture',
    'camera-lock-status',
    'rev-student-packet',
    'rev-id-status-badge',
    'rev-rotation-badge',
    'dash-missing-box',
    'dash-missing-list',
    'grades-missing-box',
    'grades-missing-list',
    'report-ljk-controls',
    'report-ljk-batch-mode',
    'report-ljk-packet-assign',
    // v3 Phase 2 DOM IDs
    'tp-tag-datalist',
    'tp-range-bar',
    'tp-range-active-type',
    'tp-range-from',
    'tp-range-to',
    'tp-range-label',
    'btn-apply-tp-range',
    'btn-clear-tp-range',
    'rev-filter-unverified',
    'rev-unverified-counter',
    'rev-fast-bar',
    'btn-rev-filter-flagged',
    'rev-flagged-count',
    'btn-rev-jump-flagged',
    'btn-rev-shortcuts-help',
    'rev-shortcuts-panel',
    'rev-flagged-empty-note',
    'btn-verify-next-student',
    'analysis-packet-filter-bar',
    'analysis-revision-count',
    'analysis-revision-desc',
    'analysis-weakest-tp',
    'analysis-weakest-tp-desc',
    'tp-mastery-section',
    'tp-mastery-list',
    // v3 Phase 3 DOM IDs
    'btn-theme-toggle-sidebar',
    'btn-theme-toggle-mobile',
    'btn-theme-toggle-settings',
    'btn-copy-grades-only',
    'btn-copy-grades-tsv',
    'cfg-clipboard-decimal-comma',
    'btn-export-xlsx',
    'cfg-csv-delimiter',
    'btn-report-copy-grades',
    'btn-report-copy-tsv',
    'btn-import-exam-pkg',
    'import-exam-pkg-input',
    'btn-detail-export-template',
    'btn-detail-export-full',
    'set-attachment-usage',
    'btn-prune-verified-attachments',
    'review-empty-title',
    'review-empty-desc',
    'btn-disable-unverified-filter',
    // v3.4 Local Assistant DOM IDs
    'btn-assistant-fab',
    'btn-assistant-sidebar',
    'btn-assistant-mobile',
    'assistant-panel',
    'assistant-messages',
    'assistant-quick-chips',
    'assistant-form',
    'assistant-input',
    'btn-assistant-send',
    'btn-assistant-reset',
    'btn-assistant-close'
  ]) {
    assert.ok(html.includes(`id="${requiredId}"`), `Missing required DOM ID in index.html: ${requiredId}`);
  }
  assert.ok(html.includes('v1, v2, maupun v3'), 'Restore JSON hint should mention v1, v2, maupun v3');
  assert.ok(appJs.includes('validateExamDraft'), 'app.js must run validateExamDraft before saving');
  assert.ok(appJs.includes('isExamEditable'), 'app.js must enforce isExamEditable on Detail Edit flow');
  assert.ok(appJs.includes('parseRosterText'), 'app.js must wire Roster Excel/CSV paste via store.parseRosterText');
  assert.ok(appJs.includes('computeHomography'), 'app.js must use omr.computeHomography for calibration overlay');
  assert.ok(appJs.includes('computeFrameSharpness'), 'app.js must check sharpness during camera auto-capture');
  assert.ok(appJs.includes('resolveEffectiveAnswerKey'), 'app.js must resolve active Packet A/B key in review');

  // v3 Phase 2 app.js wiring & Review Focus invariants
  assert.ok(appJs.includes('applyTpTagRange'), 'app.js must implement TP/KD range assignment');
  assert.ok(appJs.includes('refreshTpTagDatalist'), 'app.js must refresh TP/KD datalist suggestions');
  assert.ok(appJs.includes('analysisPacketFilter'), 'app.js must support Packet A/B filter in Analisis Soal');
  assert.ok(appJs.includes('handleReviewKeydown'), 'app.js must implement Fast Review keyboard shortcuts');
  assert.ok(appJs.includes('jumpToNextFlaggedCard'), 'app.js must implement jump-to-next-flagged item');
  assert.ok(appJs.includes('applyReviewFlagFilter'), 'app.js must implement Perlu Perhatian filter');
  assert.ok(appJs.includes('isAnyModalOpen'), 'app.js keyboard handler must guard against open modals');
  assert.ok(
    appJs.includes('custom-modal') && appJs.includes('omr-calibration-modal') && appJs.includes('manual-entry-modal'),
    'app.js must guard all 3 modal IDs in keyboard shortcut handling'
  );
  assert.match(appJs, /function cloneKeyArrays[\s\S]*?tpTag:/, 'cloneKeyArrays must preserve tpTag across all question types');
  assert.match(appJs, /function syncCountsAndOptionsIntoDraft[\s\S]*?tpTag:/, 'syncCountsAndOptionsIntoDraft must preserve tpTag');

  // v3 Phase 3 app.js & CSS invariants (Dark Mode, .xlsx, e-Rapor copy, Storage Saver, MGMP, all minor fixes)
  assert.ok(appJs.includes('exportToExcelXlsx'), 'app.js must wire .xlsx download');
  assert.ok(appJs.includes('copyGradesForERapor'), 'app.js must wire e-Rapor / Excel clipboard copy with fallback');
  assert.ok(appJs.includes('handlePruneVerifiedAttachments'), 'app.js must wire Storage Saver prune flow');
  assert.ok(appJs.includes('handleImportExamPackage'), 'app.js must wire MGMP single-exam import');
  assert.ok(appJs.includes('applyTheme'), 'app.js must wire persistent Dark Mode toggle');
  assert.ok(appJs.includes('isRotatingReviewImage'), 'app.js must guard manual 90-degree rotation against double clicks');
  assert.ok(appJs.includes('stashedPacketB'), 'app.js must stash Packet B during ab->single toggle in editor');

  // v3.4 Local AI/FAQ Assistant invariants
  assert.ok(appJs.includes('openAssistantPanel'), 'app.js must implement openAssistantPanel');
  assert.ok(appJs.includes('handleAssistantSubmit'), 'app.js must implement handleAssistantSubmit');
  assert.ok(appJs.includes('refreshAssistantSuggestions'), 'app.js must refresh assistant suggestions on tab changes');
  assert.ok(appJs.includes("closest('#assistant-panel')"), 'app.js must isolate Fast Review shortcuts when focus is inside #assistant-panel');

  // v2 & v3 review regression invariants
  const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
  assert.ok(css.includes('[data-theme="dark"]'), 'css/styles.css must define [data-theme="dark"] theme tokens');
  assert.match(css, /\.assistant-fab\s*\{[^}]*display:\s*none;/, '.assistant-fab must be hidden by default on mobile so .bottom-nav is never obscured');
  assert.ok(css.includes('[data-theme="dark"] .assistant-panel'), 'css/styles.css must define Dark Mode styling for .assistant-panel');
  assert.match(css, /\.roster-row-input\s*\{[^}]*min-height:\s*44px;/, '.roster-row-input must meet 44px touch target');
  assert.match(css, /\.tp-tag-input\s*\{[^}]*min-height:\s*44px;/, '.tp-tag-input must meet 44px touch target');
  assert.match(css, /@media print\s*\{[\s\S]*?background:\s*#ffffff\s*!important;/, '@media print must force light paper background even in Dark Mode');
  assert.match(css, /\.ljk-svg-wrap,\s*\.ljk-isian-item,\s*\.ljk-essay-item\s*\{\s*break-inside:\s*avoid;/, 'Print break-inside: avoid must target .ljk-svg-wrap, .ljk-isian-item, and .ljk-essay-item rather than clipping whole .report-ljk');
  assert.equal(/\.report-ljk\s*\{\s*break-inside:\s*avoid/.test(css), false, 'Whole .report-ljk must not lock multi-page LJKs with break-inside: avoid');
  assert.match(css, /\.camera-overlay-canvas\s*\{[^}]*object-fit:\s*cover;/, 'Camera overlay canvas must use object-fit: cover to match cropped <video>');
  assert.ok(html.includes('id="rev-packet-status-badge"'), 'Review header must display packet confidence warning badge in multi-packet mode');
  assert.ok(appJs.includes('cameraSessionToken'), 'startCameraWithFacing must guard async getUserMedia against tab-switch race');
  assert.ok(appJs.includes('isCapturingCamera'), 'captureCameraPhoto must guard against overlapping capture calls');
  assert.ok(appJs.includes('packetConfidence'), 'app.js must surface packetConfidence warnings and preserve manual packet during recalibration');
});

test('v3 Phase 2 review regression: Fast Review shortcuts let F select option F on 6+ option cards and do not hijack Enter on focused buttons', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  req('../js/icons.js');
  req('../js/scoring.js');
  req('../js/omr.js');
  req('../js/pdf-extract.js');
  req('../js/reports.js');
  req('../js/xlsx.js');
  req('../js/store.js');
  req('../js/assistant.js');
  const appMod = req('../js/app.js');
  assert.equal(typeof appMod.resolveFastReviewShortcut, 'function', 'app.js must expose resolveFastReviewShortcut');

  // Important #2: Pressing F on a 6-option PG Kompleks card toggles option F instead of toggling Perlu Perhatian filter
  const pgkF = appMod.resolveFastReviewShortcut({
    key: 'f', ctrlKey: false, metaKey: false, altKey: false,
    isTypingTarget: false, isButtonTarget: false,
    activeSection: 'pgKompleks', validOpts: ['A', 'B', 'C', 'D', 'E', 'F']
  });
  assert.deepEqual(pgkF, { type: 'pgk-toggle', opt: 'F' });

  // Pressing F on an 8-option Menjodohkan card picks option F and advances
  const jodohF = appMod.resolveFastReviewShortcut({
    key: 'F', ctrlKey: false, metaKey: false, altKey: false,
    isTypingTarget: false, isButtonTarget: false,
    activeSection: 'menjodohkan', validOpts: ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
  });
  assert.deepEqual(jodohF, { type: 'single-pick', section: 'menjodohkan', opt: 'F', advance: true });

  // Pressing F on a 5-option PG card (no option F) or with no active card still toggles Perlu Perhatian filter
  const pgFilterF = appMod.resolveFastReviewShortcut({
    key: 'f', ctrlKey: false, metaKey: false, altKey: false,
    isTypingTarget: false, isButtonTarget: false,
    activeSection: 'pg', validOpts: ['A', 'B', 'C', 'D', 'E']
  });
  assert.deepEqual(pgFilterF, { type: 'toggle-flag-filter' });

  // Important #3: Plain Enter while focus is on a button/link must NOT be hijacked even when a pgKompleks card is active
  const enterOnBtn = appMod.resolveFastReviewShortcut({
    key: 'Enter', ctrlKey: false, metaKey: false, altKey: false,
    isTypingTarget: false, isButtonTarget: true,
    activeSection: 'pgKompleks', validOpts: ['A', 'B', 'C', 'D', 'E']
  });
  assert.equal(enterOnBtn, null, 'Plain Enter on focused button must let native button click proceed');

  // Plain Enter when focus is NOT on a button still advances from pgKompleks card
  const enterOnCard = appMod.resolveFastReviewShortcut({
    key: 'Enter', ctrlKey: false, metaKey: false, altKey: false,
    isTypingTarget: false, isButtonTarget: false,
    activeSection: 'pgKompleks', validOpts: ['A', 'B', 'C', 'D', 'E']
  });
  assert.deepEqual(enterOnCard, { type: 'advance-card' });

  // Ctrl+Enter always triggers verify-next even inside typing inputs or buttons
  const ctrlEnter = appMod.resolveFastReviewShortcut({
    key: 'Enter', ctrlKey: true, metaKey: false, altKey: false,
    isTypingTarget: true, isButtonTarget: false,
    activeSection: 'pg', validOpts: ['A', 'B', 'C', 'D', 'E']
  });
  assert.deepEqual(ctrlEnter, { type: 'verify-next' });
});

test('v3 Phase 3 review regression: Dark Mode contrast (.checklist-item, .report-action-card, semantic ink) and @media print .print-preview-card overrides hold', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  // Important #1: .checklist-item must override light slate-50 background in Dark Mode
  assert.match(
    css,
    /\[data-theme="dark"\]\s+\.checklist-item\s*\{[^}]*background:\s*#162338/,
    '[data-theme="dark"] .checklist-item must define a dark background so white text is readable'
  );

  // Important #2: .report-action-card dark mode text/active rules and zero hardcoded dark inline text colors on surfaces
  assert.match(css, /\[data-theme="dark"\]\s+\.report-action-card\s+h4/, 'Missing Dark Mode heading override for .report-action-card h4');
  assert.match(css, /\[data-theme="dark"\]\s+\.report-action-card\.is-active/, 'Missing Dark Mode active state for .report-action-card.is-active');
  assert.match(css, /\[data-theme="dark"\]\s+\.ink-navy/, 'Missing Dark Mode semantic .ink-navy class');

  const inlineDarkColorRe = /color:\s*var\(--(?:navy|amber|rose|emerald)-(?:800|900)\)/;
  const htmlLines = html.split(/\r?\n/);
  for (let i = 0; i < htmlLines.length; i++) {
    const line = htmlLines[i];
    if (inlineDarkColorRe.test(line) && !/background:\s*var\(--(?:amber-500|rose-100)\)/.test(line)) {
      assert.fail(`Hardcoded dark inline text color in index.html:${i + 1} breaks Dark Mode: ${line.trim()}`);
    }
  }
  const appLines = appJs.split(/\r?\n/);
  for (let i = 0; i < appLines.length; i++) {
    const line = appLines[i];
    if (inlineDarkColorRe.test(line)) {
      assert.fail(`Hardcoded dark inline text color in js/app.js:${i + 1} breaks Dark Mode: ${line.trim()}`);
    }
  }

  // Important #3: @media print must force .print-preview-card to light white paper even in Dark Mode
  assert.match(
    css,
    /@media print\s*\{[\s\S]*?\[data-theme="dark"\]\s+\.print-preview-card[\s\S]*?background:\s*#ffffff\s*!important;/,
    '@media print must force [data-theme="dark"] .print-preview-card to white background'
  );
});

test('v3.4 review regression: Assistant stacking z-index, 44px touch targets, mobile header fit, single Escape priority, and focus-drop shortcut guard', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');

  // Important #3: .assistant-panel z-index must sit strictly below modal-overlay (50) and toast-container (60)
  assert.match(css, /\.assistant-panel\s*\{[^}]*z-index:\s*45;/, '.assistant-panel must use z-index: 45 so modals (50) and toasts (60) stay above it');

  // Important #4: focus restoration in refreshAssistantSuggestions + open-panel body-focus guard in handleReviewKeydown
  assert.match(appJs, /function refreshAssistantSuggestions[\s\S]*?host\.contains\(document\.activeElement\)/, 'refreshAssistantSuggestions must restore focus when rebuilding chips');
  assert.match(appJs, /function handleReviewKeydown[\s\S]*?assistant-panel[\s\S]*?!t\.closest\('#tab-pemeriksaan'\)/, 'handleReviewKeydown must ignore keys when assistant panel is open and focus dropped outside #tab-pemeriksaan');

  // Important #5: Single consolidated Escape handler (modals first, then assistant panel)
  const escapeMatches = appJs.match(/e\.key\s*===\s*'Escape'/g) || [];
  assert.equal(escapeMatches.length, 1, `Expected 1 consolidated Escape handler, found ${escapeMatches.length}`);

  // Important #6: .chat-action-btn and .chat-chip must meet >= 44px touch target
  assert.match(css, /\.chat-action-btn\s*\{[^}]*min-height:\s*44px;/, '.chat-action-btn must meet 44px minimum touch target');
  assert.match(css, /\.chat-chip\s*\{[^}]*min-height:\s*44px;/, '.chat-chip must meet 44px minimum touch target');

  // Important #7: Compact mobile header below 480px so brand title is never crushed
  assert.match(css, /@media\s*\(max-width:\s*480px\)\s*\{[\s\S]*?#mobile-net-text\s*\{\s*display:\s*none;/, 'Must hide #mobile-net-text on <= 480px screens so SIKOREKSI title stays intact');
});

test('v3.5 minor polish: Dark Mode polish (.chip-amber, .max-score-pill, active draft border, text-emerald/rose), iOS copy/safe-area, rapid chat flush, and delete-exam filter reset', () => {
  const css = fs.readFileSync(path.join(ROOT, 'css/styles.css'), 'utf8');
  const appJs = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
  const storeJs = fs.readFileSync(path.join(ROOT, 'js/store.js'), 'utf8');

  assert.match(css, /\.chip-amber\s*\{/, 'Missing .chip-amber CSS rule');
  assert.match(css, /\[data-theme="dark"\]\s+\.draft-card\.is-active-exam/, 'Missing Dark Mode active draft border override');
  assert.match(css, /\[data-theme="dark"\]\s+\.max-score-pill/, 'Missing Dark Mode .max-score-pill override');
  assert.match(css, /\[data-theme="dark"\]\s+\.text-emerald/, 'Missing Dark Mode .text-emerald contrast override');
  assert.match(css, /\[data-theme="dark"\]\s+\.text-rose/, 'Missing Dark Mode .text-rose contrast override');
  assert.match(css, /\.assistant-head\s*\{[^}]*env\(safe-area-inset-top\)/, '.assistant-head should respect iOS safe-area-inset-top');

  assert.match(appJs, /ta\.setSelectionRange\(0,\s*text\.length\)/, 'copyTextToClipboard should call setSelectionRange for iOS Safari');
  assert.match(appJs, /function initUI\(\)\s*\{[\s\S]*?refreshAssistantSuggestions\(\);/, 'initUI should refresh assistant quick chips after state changes');
  assert.match(appJs, /pendingAssistantReply/, 'handleAssistantSubmit should flush pendingAssistantReply on rapid double-submit');
  assert.match(appJs, /exam-delete[\s\S]*?analysisPacketFilter\s*=\s*'ALL';/, 'Deleting active exam must reset analysisPacketFilter to ALL');
  assert.match(storeJs, /\.slice\(0,\s*80\)\.trim\(\)/, 'store.js fallback cleanTpTag must trim trailing space after 80-char slice');
});
