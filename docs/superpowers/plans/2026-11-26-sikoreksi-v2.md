# SIKOREKSI v2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade **SIKOREKSI** with multi-mark local OMR detection (filled bubbles, crosses `×`, and checkmarks `✓`), 6 full question types (PG, PG Kompleks, Benar/Salah, Menjodohkan, Isian Singkat, Essay with configurable box height), live real-time LJK preview, pre-save validation, and a multi-exam Draft/Detail workflow where unscanned drafts can be re-edited via the **Edit** button.

**Architecture:** Extends the existing classic-script `window.SIKOREKSI` modules (`scoring.js`, `omr.js`, `store.js`, `reports.js`, `app.js`) with zero external dependencies, preserving full `file://` and cache-first PWA offline compatibility plus seamless auto-migration of v1 IndexedDB state and `.json` backups.

**Tech Stack:** Vanilla HTML5, CSS3 (mobile-first + `@media print` A4), Vanilla JS (ES2020+, HTML5 Canvas 2D, IndexedDB + `localStorage` fallback, Service Worker `sikoreksi-v2`), Node.js built-in `node:test`.

**Spec:** `docs/superpowers/specs/2026-11-26-sikoreksi-v2-design.md`

## Global Constraints

- Vanilla JavaScript murni: tanpa framework JS/CSS, tanpa akun, tanpa API key, tanpa dependency eksternal/CDN.
- Zero external URLs (`http://`/`https://` selain SVG XML namespace) pada seluruh berkas produksi.
- Mobile-first (`360px+`, tanpa *horizontal overflow*, target sentuh `≥ 44×44px`, jarak `≥ 8px`, safe-area inset).
- 100% offline: berjalan langsung via `file://` (classic `<script defer>`, tanpa `type="module"`) dan via PWA Service Worker (`sikoreksi-v2`).
- Kompatibilitas mundur penuh terhadap data & backup `.json` v1, serta sanitasi anti-XSS & CSV formula-injection tetap terjaga.

## Review Focus

1. **Printed guide letter inside empty cells vs real `×` / `✓` pen strokes**: Faint printed letters (`A..H`) inside empty LJK circles/boxes must never false-trigger `'cross'` or `'check'`, while real crosses and checkmarks over printed letters must classify accurately. *(Covered in Task 2)*
2. **PG Kompleks partial scoring clamping & option-count shrinking**: Wrong extra picks in `partial` mode must clamp item score at `>= 0` (never negative); reducing `pgKompleksOptionsCount` must strip out-of-range keys and trigger validation if an item ends up with 0 keys. *(Covered in Task 1)*
3. **Draft edit lock invariant**: `isExamEditable(exam)` is `true` iff `exam.sheets.length === 0`; unscanned drafts open into full edit mode via the Detail page **Edit** button, while scanned exams lock structure editing and offer duplicate-as-draft. *(Covered in Task 3 & Task 6)*
4. **v1 → v2 backup & storage auto-migration**: Restoring a v1 `.json` backup (without `exams[]` or new question arrays/essay `boxHeight`) must seamlessly migrate to `schemaVersion: 2` without crashing or bypassing XSS/corner sanitization. *(Covered in Task 3)*
5. **Pre-save validation blocking invalid drafts cleanly**: `validateExamDraft()` must reject 0 total questions, invalid KKTP, non-positive weights/scores, empty PG Kompleks keys, empty Isian Singkat keys, empty Essay rubrics, or out-of-range `boxHeight` (`< 2` or `> 15`) with clickable field-level errors while keeping user edits intact. *(Covered in Task 1 & Task 6)*

---

### Task 1: 6-Type Scoring, Multi-Type Item Analysis & Pre-Save Validation

**Files:**
- Modify: `js/scoring.js`
- Test: `tests/scoring.test.mjs`

**Interfaces:**
- Consumes: none
- Produces (`window.SIKOREKSI.scoring` and `module.exports`):
  - `getMaxPossibleScore(answerKey) -> number`
  - `scorePgKompleksItem(selectedArr, keyArr, weight, mode) -> number`
  - `evaluateShortAnswer(studentText, keyText, weight, caseSensitive) -> { matched, recommendedScore, note }`
  - `normalizeSheetArrays(sheet, answerKey) -> sheet`
  - `recalculateSheetScore(sheet, answerKey) -> sheet.stats`
  - `computeClassStats(sheets, kktp) -> { totalVerified, passCount, failCount, passPct, avg, max, min, buckets }`
  - `computeItemAnalysis(sheets, answerKey) -> { items, easiest, hardest, remedialStudents, enrichmentStudents }`
  - `evaluateEssayByRubric(studentText, rubricText, maxScore) -> { recommendedScore, matchRatio, matchedKeywords, missingKeywords, note }`
  - `validateExamDraft(examInfo, answerKey, opts?) -> { valid, errors }`

- [ ] **Step 1: Add failing v2 tests in `tests/scoring.test.mjs`**

Assertions to add (keeping all existing v1 tests intact):
- `scorePgKompleksItem`: `['A','C']` vs `['A','C']` weight `4` → `4` in both `'partial'` & `'exact'`; `['A']` vs `['A','C']` weight `4` → `2` in `'partial'`, `0` in `'exact'`; `['A','B','D']` vs `['A','C']` weight `4` → `0` (clamped non-negative, `(1-2)/2 < 0`).
- `evaluateShortAnswer`: `'  dki   jakarta '` vs `'Jakarta | DKI Jakarta'` weight `2` (`caseSensitive: false`) → `matched: true, recommendedScore: 2`; with `caseSensitive: true` → `matched: false, recommendedScore: 0`.
- `recalculateSheetScore` across all 6 types (`pgKeys`, `pgKompleksKeys`, `benarSalahKeys`, `menjodohkanKeys`, `isianSingkatKeys`, `essayKeys`) sums `pgScore`, `pgKompleksScore`, `benarSalahScore`, `menjodohkanScore`, `isianSingkatScore`, `essayScore`, `objectiveScore`, `totalScore`, `maxScore`, and `finalGrade` accurately.
- `normalizeSheetArrays` sanitizes `pgKompleksAnswers` (unique valid letters), `benarSalahAnswers` (`''|'B'|'S'`), `menjodohkanAnswers` (`''|'A'..'H'`), `isianSingkatScores` (`0..weight`), and rejects XSS strings across all new arrays.
- `computeItemAnalysis` includes items from `PG`, `PGK`, `B/S`, and `Jodoh` with `typeLabel` and accurate `% Benar` / `difficulty`.
- `validateExamDraft`: rejects empty examInfo (when `requireExamInfo: true`), 0 total questions, empty PG Kompleks `keys`, empty Isian Singkat `key`, empty Essay `rubric`, Essay `boxHeight: 1` or `20`, weight `0`, and passes a complete valid 6-type draft.

- [ ] **Step 2: Run test to verify new v2 tests fail (RED)**

Run: `node --test tests/scoring.test.mjs`  
Expected: FAIL on missing `scorePgKompleksItem` / `evaluateShortAnswer` / `validateExamDraft`.

- [ ] **Step 3: Implement v2 upgrades in `js/scoring.js`**

Extend `js/scoring.js` preserving 100% of v1 behavior when new arrays are absent/empty, adding the 3 new exported functions and 6-type support in `getMaxPossibleScore`, `normalizeSheetArrays`, `recalculateSheetScore`, and `computeItemAnalysis`.

- [ ] **Step 4: Run test to verify GREEN**

Run: `node --test tests/scoring.test.mjs`  
Expected: PASS (all v1 + v2 tests green).

---

### Task 2: Multi-Mark OMR Engine (Fill, Cross `×`, Checklist `✓`) & Unified Multi-Section Geometry

**Files:**
- Modify: `js/omr.js`
- Test: `tests/omr.test.mjs`

**Interfaces:**
- Consumes: none
- Produces (`window.SIKOREKSI.omr` and `module.exports`):
  - Existing v1 APIs preserved identically: `computeLjkLayout`, `getBubbleNormalizedPos`, `computeOtsuThreshold`, `detectFiducialCorners`, `sampleGridOMR`
  - New v2 APIs:
    - `buildUnifiedOmrLayout(answerKey) -> { cols, rowsPerCol, sections, rows }` where each row has `{ section, index, num, label, options, multiSelect, cells: [{ opt, u, v, rU, rV }] }`
    - `classifyOptionCell(gray, width, height, cx, cy, bubbleR, localThreshold) -> { darkRatio, spanX, spanY, diagMain, diagAnti, centerDark, tlDark, trDark, blDark, brDark, bottomMidDark }`
    - `sampleUnifiedGridOMR(imageData, answerKey, corners) -> { pgAnswers, pgFlags, pgMarks, pgKompleksAnswers, pgKompleksFlags, pgKompleksMarks, benarSalahAnswers, benarSalahFlags, benarSalahMarks, menjodohkanAnswers, menjodohkanFlags, menjodohkanMarks, details }`
    - Upgraded `analyzeOmrImageData(imageData, configOrAnswerKey, manualCorners?)` supporting both legacy `{ pgCount, optionsCount }` and full v2 `answerKey`.

- [ ] **Step 1: Add failing v2 tests in `tests/omr.test.mjs`**

Extend synthetic sheet builder with helpers to draw:
- Faint printed guide glyph inside every empty cell (gray `185`, thin stroke)
- A **cross (`×`)** stroke (`drawCross`) inside a circle or square box
- A **checkmark (`✓`)** stroke (`drawCheckmark`) inside a circle or square box

Test cases:
- Single-select PG sheet with Q1=filled `A`, Q2=crossed `×` `C`, Q3=checked `✓` `E`, Q4=empty (with faint printed guide glyphs), Q5=crossed `B` + checked `D` (double) → returns `pgAnswers: ['A','C','E','','']`, `pgFlags: ['ok','ok','ok','empty','double']`, `pgMarks: ['fill','cross','check','none','double']`.
- Multi-section LJK containing PG (2), PG Kompleks (2, 4 options), Benar/Salah (2), Menjodohkan (2, 4 options `A–D`):
  - PG Kompleks Q1 has `A` crossed (`×`) AND `C` checked (`✓`) → `pgKompleksAnswers[0]` equals `['A', 'C']`, `pgKompleksFlags[0] === 'ok'` (NOT `'double'`).
  - Benar/Salah Q1 has `B` checked (`✓`), Q2 has `S` crossed (`×`) → `benarSalahAnswers` equals `['B', 'S']`.
  - Menjodohkan Q1 has `D` filled, Q2 has `B` crossed (`×`) → `menjodohkanAnswers` equals `['D', 'B']`.

- [ ] **Step 2: Run test to verify new v2 OMR tests fail (RED)**

Run: `node --test tests/omr.test.mjs`  
Expected: FAIL on missing `buildUnifiedOmrLayout` / `pgMarks` / cross & checkmark detection.

- [ ] **Step 3: Implement multi-mark detection & unified geometry in `js/omr.js`**

Implement `buildUnifiedOmrLayout(answerKey)` (falling back to identical v1 coordinates when only `pg` is active), `classifyOptionCell` extracting diagonal/quadrant/span ink features inside `0.76 * bubbleR`, row-baseline excess subtraction so faint printed guide letters stay `'none'`, multi-mark resolution (`fill`, `cross`, `check`, `unclear`, `double`, `none`), and `sampleUnifiedGridOMR` wired into `analyzeOmrImageData`.

- [ ] **Step 4: Run test to verify GREEN**

Run: `node --test tests/omr.test.mjs`  
Expected: PASS (all v1 + v2 tests green).

---

### Task 3: Multi-Exam Draft Store & v1 → v2 Auto-Migration

**Files:**
- Modify: `js/store.js`
- Test: `tests/store.test.mjs`

**Interfaces:**
- Consumes: `scoring.normalizeSheetArrays`, `scoring.recalculateSheetScore`
- Produces (`window.SIKOREKSI.store` and `module.exports`):
  - `DB_NAME`, `FALLBACK_KEY`, `SCHEMA_VERSION` (`2`)
  - `createDefaultAnswerKey()`, `createExamDraft(overrides?)`, `createDefaultState()`
  - `getActiveExam(state)`, `isExamEditable(exam)`, `duplicateExamAsDraft(exam)`
  - `validateAndNormalizeState(raw)` (handles both v1 & v2 formats, XSS & corner sanitization)
  - `createSampleState()` (returns v2 state with `exams[0]` = 5 Biology students matching existing assertions + `exams[1]` = unscanned 6-type sample draft ready for Detail → Edit testing)
  - `initStorage()`, `saveState(state)`, `loadState()`, `clearStorage()`, `getStorageMeta(state)`

- [ ] **Step 1: Add failing v2 tests in `tests/store.test.mjs`**

Test cases (keeping existing v1 assertions passing via `getActiveExam` or top-level migration tests):
- `createDefaultState()` has `schemaVersion: 2`, `exams.length === 1`, `activeExamId === exams[0].id`, and default `answerKey` includes `ljkOptionShape: 'circle'`, `pgKompleksScoring: 'partial'`, `defaultEssayBoxHeight: 4`, and all 6 key arrays.
- `validateAndNormalizeState(v1Raw)` migrates a v1 backup object (`{ examInfo, answerKey, sheets }`) into `schemaVersion: 2` with `exams.length === 1`, preserves all student answers & scores, adds `boxHeight: 4` on `essayKeys`, and still rejects XSS `imageData` and malformed `omrCorners`.
- `isExamEditable(exam)` returns `true` when `exam.sheets.length === 0` and `false` when `exam.sheets.length > 0`.
- `duplicateExamAsDraft(exam)` clones `examInfo` and `answerKey` into a brand-new exam ID with `sheets: []` (`isExamEditable === true`).
- `createSampleState()` preserves the 5 Biology students with grades `[100, 80, 45, 85, 35]` in the active exam and includes a 2nd unscanned 6-type draft (`isExamEditable === true`).

- [ ] **Step 2: Run test to verify RED**

Run: `node --test tests/store.test.mjs`  
Expected: FAIL on missing `SCHEMA_VERSION`, `getActiveExam`, `isExamEditable`, `duplicateExamAsDraft`.

- [ ] **Step 3: Implement v2 store & migration in `js/store.js`**

Implement multi-exam `exams[]` + `activeExamId` structure, automatic v1 → v2 normalization, strict sanitization of all 6 question types (`pgKompleksKeys`, `benarSalahKeys`, `menjodohkanKeys`, `isianSingkatKeys`, `essayKeys.boxHeight`), `isExamEditable`, and `duplicateExamAsDraft`.

- [ ] **Step 4: Run test to verify GREEN**

Run: `node --test tests/store.test.mjs`  
Expected: PASS (all tests green).

---

### Task 4: Multi-Section Printable LJK SVG (`circle`/`box` + Essay `boxHeight`), Reports & CSV

**Files:**
- Modify: `js/reports.js`
- Test: `tests/reports.test.mjs`

**Interfaces:**
- Consumes: `scoring.computeItemAnalysis`, `omr.buildUnifiedOmrLayout`
- Produces (`window.SIKOREKSI.reports` and `module.exports`):
  - `escapeHtml`, `escapeCsvCell`, `buildGradesCsv`, `buildLjkSvg`, `buildReportHtml` (accepting either a single exam `{ examInfo, answerKey, sheets }` or full v2 state `{ activeExamId, exams }` cleanly via helper `resolveExam(input)`!)

- [ ] **Step 1: Add failing v2 tests in `tests/reports.test.mjs`**

Test cases:
- `buildLjkSvg` with `ljkOptionShape: 'box'` renders `<rect` option boxes (`data-bubble="..."`) instead of `<circle` for all 4 OMR sections (`pg`, `pgKompleks`, `benarSalah`, `menjodohkan`) inside 4 fiducials (`data-fiducial`).
- `buildReportHtml('template-ljk', multiTypeExam)` renders:
  - OMR SVG with all 4 sections
  - Isian Singkat section with numbered short-answer boxes
  - Essay section where Essay #1 (`boxHeight: 3`) renders 3 answer lines and Essay #2 (`boxHeight: 8`) renders 8 answer lines (`data-essay-lines="3"` / `data-essay-lines="8"`).
- `buildGradesCsv` includes all 6 score columns (`Skor PG,Skor PGK,Skor B/S,Skor Jodoh,Skor Isian,Skor Essay`) while maintaining UTF-8 BOM, `kktp = 0`, and formula-injection guards.
- `buildReportHtml('lembar-siswa', multiTypeExam, studentId)` renders breakdown for PG, PG Kompleks, Benar/Salah, Menjodohkan, Isian Singkat, and Essay.

- [ ] **Step 2: Run test to verify RED**

Run: `node --test tests/reports.test.mjs`  
Expected: FAIL on box option shapes, essay `boxHeight` lines, Isian Singkat section, and 6-type CSV columns.

- [ ] **Step 3: Implement v2 `js/reports.js`**

Update `buildLjkSvg` to render via `omr.buildUnifiedOmrLayout(answerKey)` supporting both `circle` and `box` (`<rect>`) shapes with light-gray printed guide letters (`#94a3b8`) so OMR cross/check detection stays crisp; render Isian Singkat boxes and variable-height Essay boxes (`boxHeight` lines); update `lembar-siswa`, `analisis-soal`, `daftar-nilai`, and `buildGradesCsv`.

- [ ] **Step 4: Run test to verify GREEN**

Run: `node --test tests/reports.test.mjs`  
Expected: PASS (all tests green).

---

### Task 5: Mobile-First UI Shell, Stylesheet & SW v2 for Multi-Drafts, Detail Page, 6-Type Editor & Live LJK Preview

**Files:**
- Modify: `index.html`
- Modify: `css/styles.css`
- Modify: `js/icons.js`
- Modify: `sw.js`

**Interfaces:**
- Produces complete semantic DOM for:
  - Tab **Ujian & Draf** (`tab-data-ujian`): `#exam-list-view` (list of drafts/exams + `#btn-new-draft`), `#exam-detail-view` (full read-only detail summary + `#btn-detail-edit` [active only if unscanned] + `#btn-detail-duplicate` + `#btn-detail-scan` + `#btn-detail-print-ljk` + `#btn-detail-back` + `#detail-ljk-preview`), and `#exam-editor-view` (identity form + continue to Kunci Jawaban).
  - Tab **Kunci Jawaban** (`tab-kunci-jawaban`): Edit-lock banner (`#key-locked-banner` when scanned), Global LJK/Scoring controls (`#cfg-kktp`, `#cfg-ljk-shape`, `#cfg-mark-style`, `#cfg-pgk-scoring`, `#cfg-essay-default-height`, 6 count inputs & option selectors), 6 question-type editor tabs/panels (`#panel-type-pg`, `#panel-type-pgk`, `#panel-type-bs`, `#panel-type-jodoh`, `#panel-type-isian`, `#panel-type-essay`), **Pratinjau LJK Live** (`#live-ljk-panel`, `#live-ljk-preview`, `#btn-toggle-live-ljk`, `#btn-print-live-ljk`), accessible validation error summary (`#key-validation-summary`), and `#btn-save-answer-key`.
  - Tab **Pemeriksaan** (`tab-pemeriksaan`): 6 answer/grading containers (`#rev-pg-section`, `#rev-pgk-section`, `#rev-bs-section`, `#rev-jodoh-section`, `#rev-isian-section`, `#rev-essay-container`).
  - `sw.js`: `CACHE_NAME = 'sikoreksi-v2'`.

- [ ] **Step 1: Add copy/edit/lock icons in `js/icons.js` and bump `CACHE_NAME` in `sw.js`**
- [ ] **Step 2: Add responsive mobile-first styles in `css/styles.css`**

Styles for draft cards, detail page summary grid, edit-lock banner, 6-type horizontal scrollable pill bar (≥ 44px touch targets), split editor + sticky Live LJK Preview (`≥ 1024px`), validation error summary box, mark-type pill badges (`Bulatan`, `Silang ×`, `Centang ✓`), and LJK Isian Singkat + variable-height Essay print boxes.

- [ ] **Step 3: Update `index.html` with all v2 sections and controls**
- [ ] **Step 4: Validate syntax & manifest**

Run: `node --check sw.js; node --check js/icons.js`  
Expected: exit code 0.

---

### Task 6: v2 Application Controller (`js/app.js`) & Complete Audit/Verification

**Files:**
- Modify: `js/app.js`
- Modify: `tests/offline-audit.test.mjs`

**Interfaces:**
- Consumes all v2 APIs from `icons`, `scoring`, `omr`, `pdfExtract`, `reports`, `store`, `chart`.
- Produces complete interactive v2 workflow: multi-exam draft list, Detail page with **Edit** button for unscanned drafts, full 6-type editor with live LJK preview & pre-save validation, multi-mark OMR batch + 4-corner calibration, 6-type review workspace, updated grades/analysis/reports/CSV/backup-restore.

- [ ] **Step 1: Add v2 structural/offline invariant assertions in `tests/offline-audit.test.mjs` (RED)**

Verify new DOM IDs (`exam-detail-view`, `btn-detail-edit`, `live-ljk-preview`, `key-validation-summary`, `rev-pgk-list`, `rev-bs-list`, `rev-jodoh-list`, `rev-isian-list`), `CACHE_NAME = 'sikoreksi-v2'`, `validateExamDraft` call before save in `js/app.js`, and zero external URLs across all files.

- [ ] **Step 2: Run audit test to verify RED**

Run: `node --test tests/offline-audit.test.mjs`  
Expected: FAIL before `js/app.js` is updated.

- [ ] **Step 3: Implement v2 `js/app.js`**

Wire:
- Active exam resolution via `store.getActiveExam(appState)` everywhere.
- **Ujian & Draf** views: list all exams/drafts, **Halaman Detail** showing full config/stats/LJK preview + **Edit** button (enabled only when `store.isExamEditable(exam)` -> opens Draft Editor & Kunci Jawaban in edit mode), **Duplikat jadi Draf Baru**, **Buat Draf Baru**, **Hapus**.
- **Kunci Jawaban**: 6-type builder (PG, PG Kompleks multi-toggle, Benar/Salah, Menjodohkan, Isian Singkat, Essay with `boxHeight` per item + apply default height to all), real-time **Pratinjau LJK Live** updated on every edit, **Validasi Sebelum Simpan** calling `scoring.validateExamDraft()` and blocking save with clickable error summary links on failure, edit-lock guard when `sheets.length > 0`.
- **Scan & OMR**: uses `omr.analyzeOmrImageData(imgData, exam.answerKey, manualCorners)` populating all 4 OMR sections + mark types (`fill`/`cross`/`check`), and Calibration Canvas overlays every cell from `omr.buildUnifiedOmrLayout(exam.answerKey)`.
- **Pemeriksaan**: quick-tap editors for all 6 types with live score calculation, mark-type badges (`Bulatan`, `Silang ×`, `Centang ✓`), auto-check button for Isian Singkat (`scoring.evaluateShortAnswer`), auto-score button for Essay (`scoring.evaluateEssayByRubric`), auto-save on identity/answers/scores.
- **Hasil Nilai, Analisis Soal, Laporan, Pengaturan**: synced with active exam, full v2 multi-exam JSON backup + v1/v2 restore.

- [ ] **Step 4: Run complete test suite + HTTP smoke test**

Run: `node --test tests/*.test.mjs` + Python HTTP 200 check for all 14 assets.  
Expected: 100% tests PASS, 0 failures, 14/14 assets HTTP 200 OK.
