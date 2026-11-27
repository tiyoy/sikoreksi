# SIKOREKSI v3 — Fase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add TP/KD tagging (Option C: free-text + range-apply + automatic normalization), Distractor Analysis (with Multi-Packet A/B guard), 27% Upper/Lower Discrimination Index, A4 psychometric report upgrades, and Fast Review Mode with keyboard shortcuts to SIKOREKSI.

**Architecture:** Extend the pure-JS analytics module in `js/scoring.js` with `cleanTpTag`, `normalizeTpTagKey`, `classifyDiscrimination`, `computeDistractorStats`, `computeDiscrimination`, `computeTpMastery`, and a backward-compatible `computeItemAnalysis(sheets, answerKey, options)` consumed by both `js/app.js` and `js/reports.js`. Persist optional `tpTag` fields additively on `SCHEMA_VERSION = 3` in `js/store.js` and wire TP range editing, psychometric displays, and modal/input-safe keyboard shortcuts in `index.html`, `css/styles.css`, `sw.js`, and `js/app.js`.

**Tech Stack:** Vanilla JavaScript (classic `<script defer>` UMD-style IIFE on `window.SIKOREKSI`), HTML5, CSS3, Service Worker (`sw.js`), Node.js built-in `node:test` runner (`node --test`).

**Spec:** `docs/superpowers/specs/2026-11-27-sikoreksi-v3-phase2-design.md`

## Global Constraints

- 100% Vanilla JavaScript, zero external frameworks, zero npm runtime dependencies, zero CDN links, zero API keys, zero accounts.
- Must run directly via `file://` (classic `<script defer src="./js/...">`, never `type="module"`) and as an offline PWA (`sw.js`, `CACHE_NAME = 'sikoreksi-v3.2'`).
- Preserve `SCHEMA_VERSION = 3` backward compatibility for all `v1`, `v2`, and `v3` JSON backups (missing `tpTag` defaults cleanly to `''`).
- Escape every user-supplied string (especially free-text `tpTag`) via `escapeHtml` before inserting into HTML.
- Mobile-first responsive UI with `>= 44px` interactive touch targets and zero leftover `SIPERIKSA` references.
- Workspace is not a git repository (skip `git commit` steps; verify with `node --check`, `node --test`, and local HTTP smoke checks).

## Review Focus

1. **Whitespace/casing drift & blank TP tags:** `"  TP 1 - Fotosintesis "` and `"tp 1 -  fotosintesis"` must collapse into one TP group preserving the first clean label, while `"   "` is treated as untagged (`Task 1`, `Task 2`).
2. **Multi-Packet A/B distractor mixing & empty filtered packet:** `packetFilter: 'ALL'` when Packet A key ≠ Packet B key must set `mixedPacketKeys: true` instead of blending mismatched option letters, and `packetFilter: 'B'` with 0 Packet B sheets must return safe empty defaults with zero `NaN` (`Task 2`).
3. **Essay/Isian-only TP mastery & small-sample (`N < 4`) discrimination:** `computeItemAnalysis` must still compute `tpMastery` and `remedialDetails` when `totalObjectiveItems === 0` and `verified.length > 0`, and must return `discrimination: null` (`'Sampel < 4'`) for `N < 4` (`Task 2`).
4. **XSS payload inside free-text `tpTag`:** HTML/script characters in `tpTag` (e.g. `<script>alert(1)</script>`) must be escaped across item rows, TP mastery table, and remedial list in `js/reports.js` and `js/app.js` (`Task 3`).
5. **Fast Review keyboard guard & `tpTag` retention on edit:** Keyboard shortcuts must ignore events inside `#custom-modal`, `#omr-calibration-modal`, `#manual-entry-modal`, and text inputs (except `Ctrl+Enter`), and `cloneKeyArrays` + `syncCountsAndOptionsIntoDraft` must preserve `tpTag` (`Task 5`).

---

### Task 1: TP/KD Tag Data Model & Backward-Compatible Normalization

**Files:**
- Modify: `js/scoring.js:219-304` (helpers `cleanTpTag`, `normalizeTpTagKey`, `syncPacketBStructure` TP sync, exports)
- Modify: `js/store.js:15-90,399-550,700-910` (`createDefaultAnswerKey`, `normalizeSingleExam`, `createSampleState`)
- Test: `tests/store.test.mjs`

**Interfaces:**
- Consumes: existing `window.SIKOREKSI.scoring` and `window.SIKOREKSI.store` modules.
- Produces:
  - `scoring.cleanTpTag(raw: unknown) -> string` (trimmed, collapsed whitespace, max 80 chars)
  - `scoring.normalizeTpTagKey(raw: unknown) -> string` (`cleanTpTag(raw).toLowerCase()`)
  - `scoring.syncPacketBStructure(answerKey)` copies `tpTag: cleanTpTag(base.tpTag)` onto all 6 Packet B item arrays
  - `store.normalizeSingleExam(rawExam)` preserves & cleans `tpTag` on every item in `pgKeys`, `pgKompleksKeys`, `benarSalahKeys`, `menjodohkanKeys`, `isianSingkatKeys`, `essayKeys` (default `''`)
  - `store.createSampleState()` seeds non-empty `tpTag` values on both `bioExam` and `akmDraft`

- [ ] **Step 1: Write failing tests in `tests/store.test.mjs`**

Add tests asserting:
1. `tpTag` persists and normalizes (trims, collapses multiple spaces, caps at 80 chars, defaults missing to `''`) across all 6 question types in `validateAndNormalizeState`, including legacy v1/v2 backups without `tpTag` and Packet B sync.
2. `createSampleState()` keeps `SCHEMA_VERSION === 3` and seeds realistic `tpTag` values on `bioExam` (PG + Essay) and `akmDraft` (all 6 types).

- [ ] **Step 2: Run store tests to verify failure**

Run: `node --test tests/store.test.mjs`
Expected: FAIL (`tpTag` stripped/undefined on normalized items and sample state).

- [ ] **Step 3: Implement `cleanTpTag`, `normalizeTpTagKey`, Packet B `tpTag` sync in `js/scoring.js`, and `tpTag` normalization + sample tags in `js/store.js`**

- In `js/scoring.js`:
  - Add `cleanTpTag(raw)` returning `String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 80)`.
  - Add `normalizeTpTagKey(raw)` returning `cleanTpTag(raw).toLowerCase()`.
  - Update `syncPacketBStructure(answerKey)` to include `tpTag: cleanTpTag(base && base.tpTag)` on all 6 synced arrays.
  - Export `cleanTpTag` and `normalizeTpTagKey` in `api`.
- In `js/store.js`:
  - Add local fallback `cleanTag(raw)` matching `cleanTpTag(raw)` (using `scoring.cleanTpTag` if available).
  - Include `tpTag: ''` in `createDefaultAnswerKey()` item constructors.
  - Preserve `tpTag: cleanTag(k && k.tpTag)` across all 6 arrays in `normalizeSingleExam`, and sync `tpTag: base.tpTag` onto `packetB` arrays.
  - Seed sample `tpTag` values in `createSampleState()`:
    - `bioExam`: PG #1–2 → `'TP 1 - Struktur Pembuluh'`, PG #3–5 → `'TP 2 - Mekanisme Sirkulasi'`, Essay #1 → `'TP 1 - Struktur Pembuluh'`.
    - `akmDraft`: tag items with `'TP 1 - Fotosintesis'` and `'TP 2 - Ekosistem Air'` (and matching `packetB` tags).

- [ ] **Step 4: Run tests to verify pass**

Run: `node --test tests/store.test.mjs tests/scoring.test.mjs`
Expected: PASS (all existing + new TP normalization tests green).

---

### Task 2: Psychometric Engine — Distractor Analysis, 27% Discrimination Index & 6-Type TP Mastery

**Files:**
- Modify: `js/scoring.js:505-655,890-922` (`classifyDiscrimination`, `computeDistractorStats`, `computeDiscrimination`, `computeTpMastery`, upgraded `computeItemAnalysis`, exports)
- Test: `tests/scoring.test.mjs`

**Interfaces:**
- Consumes: `cleanTpTag`, `normalizeTpTagKey`, `resolveEffectiveAnswerKey`, `scorePgKompleksItem`, `getOptionLetters` from `js/scoring.js` (Task 1).
- Produces:
  - `scoring.classifyDiscrimination(d: number | null) -> 'Baik Sekali' | 'Baik' | 'Cukup' | 'Jelek / Revisi' | 'Sampel < 4'`
  - `scoring.computeTpMastery(verifiedSheets, answerKey) -> { groups, weakestTp, studentWeakTps }`
  - `scoring.computeItemAnalysis(sheets, answerKey, options?: { packetFilter?: 'ALL' | 'A' | 'B' }) -> { packetFilter, sampleSize, items, easiest, hardest, revisionItems, tpMastery, remedialStudents, enrichmentStudents, remedialDetails }`
  - Each `items[i]` adds `tpTag`, `discrimination`, `discriminationLabel`, `discriminationInverted`, `upperPct`, `lowerPct`, `groupSize`, and `distractors: { options, emptyCount, emptyPct, effectiveCount, nonFunctionalOpts, misleadingOpts, mixedPacketKeys }`.

- [ ] **Step 1: Write failing unit tests in `tests/scoring.test.mjs`**

Add tests pinning every spec requirement & Review Focus item:
1. **Discrimination Index (27% Upper/Lower):**
   - `N = 3` (`< 4`): `discrimination === null`, `discriminationLabel === 'Sampel < 4'`, `groupSize === 0`.
   - `N = 8` (`groupSize = Math.round(8 * 0.27) = 2`): verify exact `D = 1.0` (`'Baik Sekali'`), `D = 0.5` (`'Baik Sekali'`), `D = 0.0` (`'Jelek / Revisi'`), and negative `D = -0.5` (`'Jelek / Revisi'`, `discriminationInverted === true`).
   - `N = 10` (`groupSize = 3`): verify boundary classifications `0.33` (`'Baik'`), `0.20` (`'Cukup'`), and PG Kompleks partial-credit discrimination ratio.
2. **Distractor Analysis & Multi-Packet A/B Guard:**
   - PG with 20 students: verify exact option `count`, `pct`, `isKey`, and statuses `'key'`, `'effective'` (`>= 5%`), `'non-functional'` (`< 5%` / `0%`), `'misleading'` (`count > keyCount`), plus `emptyCount` / `emptyPct`.
   - Multi-Packet A/B where Q1 has key A=`'A'` and key B=`'D'`:
     - `packetFilter: 'ALL'` → `distractors.mixedPacketKeys === true`, `distractors.options.length === 0`.
     - `packetFilter: 'A'` → evaluates only Packet A sheets with `mixedPacketKeys === false` and key `'A'`.
     - `packetFilter: 'B'` when 0 Packet B sheets exist → `sampleSize === 0`, `items.length === 0`, `tpMastery.groups.length === 0`, zero `NaN`.
3. **6-Type TP/KD Mastery & Remedial Details:**
   - Whitespace/casing normalization (`"  TP 1 - Fotosintesis "` vs `"tp 1 -  fotosintesis"` merge into one group; `"   "` ignored).
   - Multi-type TP spanning PG + PGK + Isian Singkat + Essay computes exact `avgPct`, `passCount`, `passPct`, `status` (`'Tuntas Klasikal'` vs `'Perlu Penguatan'`), `weakestTp`, and `remedialDetails[i].weakTps`.
   - Essay/Isian-only exam (`totalObjectiveItems === 0`) with `tpTag` still computes `tpMastery.groups` and `remedialDetails`.

- [ ] **Step 2: Run scoring tests to verify failure**

Run: `node --test tests/scoring.test.mjs`
Expected: FAIL (missing discrimination, distractors, tpMastery, and packetFilter behavior).

- [ ] **Step 3: Implement psychometric analytics helpers and upgrade `computeItemAnalysis` in `js/scoring.js`**

- Implement `classifyDiscrimination(d)`, `computeDiscrimination(sortedVerified, ratioFn)`, `computeDistractorStats(verified, spec)`, and `computeTpMastery(verified, answerKey)` matching Section 4 of the spec verbatim.
- Update `computeItemAnalysis(sheets, answerKey, options)`:
  - Normalize `packetFilter` to `'A' | 'B' | 'ALL'`; filter `verified` when `isMultiPacket && (packetFilter === 'A' || packetFilter === 'B')`.
  - Compute `tpMastery` whenever `verified.length > 0` (even if `totalObjectiveItems === 0`).
  - Sort `verified` deterministically once (`finalGrade` desc, `totalScore` desc, `studentName` asc) for `computeDiscrimination`.
  - Populate all new fields on each `items[]` entry (`pg`, `pgKompleks`, `benarSalah`, `menjodohkan`) plus `revisionItems`, `tpMastery`, `remedialDetails`, `packetFilter`, `sampleSize`.
- Export `classifyDiscrimination`, `computeTpMastery` alongside `computeItemAnalysis` on `api`.

- [ ] **Step 4: Run scoring tests to verify pass**

Run: `node --test tests/scoring.test.mjs`
Expected: PASS (all existing + new psychometric tests green).

---

### Task 3: Printable A4 Analysis Report Upgrade

**Files:**
- Modify: `js/reports.js:495-548` (`buildReportHtml` for `'analisis-soal'`)
- Test: `tests/reports.test.mjs`

**Interfaces:**
- Consumes: `scoring.computeItemAnalysis(sheets, answerKey, { packetFilter })` from Task 2 and existing `escapeHtml`.
- Produces: `reports.buildReportHtml('analisis-soal', stateOrExam, options)` accepting optional `{ packetFilter: 'ALL' | 'A' | 'B' }` (or string `selectedStudentId` for backward compatibility).

- [ ] **Step 1: Write failing tests in `tests/reports.test.mjs`**

Add tests asserting:
1. `buildReportHtml('analisis-soal', state)` renders columns `TP / KD`, `Daya Pembeda`, and `Distribusi Pengecoh`, renders the `Rekap Ketuntasan per TP / KD` table when tags exist, and appends weak-TP notes next to remedial students.
2. `buildReportHtml('analisis-soal', multiPacketExam, { packetFilter: 'A' })` filters analysis to Packet A and displays the active packet note.
3. Malicious `tpTag` (`TP <script>alert(1)</script>`) is HTML-escaped (`&lt;script&gt;`) with zero raw `<script>` tags anywhere in the generated report HTML.

- [ ] **Step 2: Run reports tests to verify failure**

Run: `node --test tests/reports.test.mjs`
Expected: FAIL (missing Daya Pembeda, Pengecoh, TP/KD columns/table, and weak-TP remedial output).

- [ ] **Step 3: Upgrade `'analisis-soal'` branch in `js/reports.js`**

- Accept `options` object (`packetFilter = opts.packetFilter || 'ALL'`) while keeping backward compatibility when 3rd arg is a string.
- Pass `{ packetFilter }` into `scoring.computeItemAnalysis(sheets, answerKey, { packetFilter })`.
- Render 9-column item analysis table (`Butir Soal`, `TP / KD`, `Kunci`, `Benar`, `Salah`, `% Benar`, `Kesukaran`, `Daya Pembeda`, `Distribusi Pengecoh`), formatting `D` as `0.50 (Baik Sekali)` or `Sampel < 4`, and formatting distractor pills text cleanly (`A:60%* B:20% ...`, or `Filter Paket A/B` when `mixedPacketKeys`).
- When `analysis.tpMastery.groups.length > 0`, render `Rekap Ketuntasan per TP / KD` table below the item table.
- Render `remedialDetails` with escaped weak TP labels (`Perlu ulang: ...`) when present.

- [ ] **Step 4: Run reports tests to verify pass**

Run: `node --test tests/reports.test.mjs`
Expected: PASS (all existing + new report & XSS tests green).

---

### Task 4: Service Worker, CSS & HTML Scaffolding for Phase 2

**Files:**
- Modify: `sw.js:3` (`CACHE_NAME = 'sikoreksi-v3.2'`)
- Modify: `index.html:700-805,944-1095,1169-1230` (TP datalist & range bar, Fast Review toolbar/buttons/shortcuts panel, Analisis Soal packet filter / 4 KPI cards / TP mastery panel / extended table headers)
- Modify: `css/styles.css` (styles for `.tp-range-bar`, `.tp-tag-input`, `.dist-pill-*`, `.tp-mastery-grid`, `.tp-progress-*`, `.fast-review-bar`, `.rev-pg-card.is-kbd-active`, `.shortcuts-panel`, `.remedial-card-item`, and print rules)
- Test: `tests/offline-audit.test.mjs`

**Interfaces:**
- Consumes: existing CSS variables & component tokens in `css/styles.css`.
- Produces exact DOM IDs consumed by Task 5 (`js/app.js`):
  - Key Editor: `tp-tag-datalist`, `tp-range-bar`, `tp-range-active-type`, `tp-range-from`, `tp-range-to`, `tp-range-label`, `btn-apply-tp-range`, `btn-clear-tp-range`.
  - Pemeriksaan Fast Review: `rev-filter-unverified`, `rev-unverified-counter`, `rev-fast-bar`, `btn-rev-filter-flagged`, `rev-flagged-count`, `btn-rev-jump-flagged`, `btn-rev-shortcuts-help`, `rev-shortcuts-panel`, `rev-flagged-empty-note`, `btn-verify-next-student`, `btn-verify-student`.
  - Analisis Soal: `analysis-packet-filter-bar`, `analysis-revision-count`, `analysis-revision-desc`, `analysis-weakest-tp`, `analysis-weakest-tp-desc`, `tp-mastery-section`, `tp-mastery-list`.

- [ ] **Step 1: Add Phase 2 DOM & SW assertions to `tests/offline-audit.test.mjs`**

Update the SW cache assertion to `sikoreksi-v3.2` and assert all new Phase 2 DOM IDs in `index.html` and Phase 2 symbols in `js/app.js` (`handleReviewKeydown`, `applyTpTagRange`, `computeTpMastery` / `tpMastery`).

- [ ] **Step 2: Run offline-audit test to verify failure**

Run: `node --test tests/offline-audit.test.mjs`
Expected: FAIL (SW cache still `sikoreksi-v3` and new DOM IDs missing).

- [ ] **Step 3: Update `sw.js`, `index.html`, and `css/styles.css`**

- Bump `CACHE_NAME` to `'sikoreksi-v3.2'` in `sw.js`.
- Add `<datalist id="tp-tag-datalist">` and `#tp-range-bar` right below `.qtype-tabs` in `index.html`.
- Add Fast Review controls (`#rev-filter-unverified`, `#rev-unverified-counter`, `#rev-fast-bar`, `#rev-shortcuts-panel`, `#rev-flagged-empty-note`, and `#btn-verify-next-student` alongside `#btn-verify-student`) in `#tab-pemeriksaan`.
- Add `#analysis-packet-filter-bar`, 2 additional highlight cards (`#analysis-revision-count`, `#analysis-weakest-tp`), `#tp-mastery-section`, and updated table headers (`TP / KD`, `Daya Pembeda`, `Distribusi Pengecoh`) in `#tab-analisis-soal`.
- Add responsive & print styles in `css/styles.css` preserving `>= 44px` touch targets and clean A4 print formatting.

- [ ] **Step 4: Check CSS/HTML and run tests (expect only `app.js` checks remaining in `offline-audit`)**

Run: `node --check sw.js`
Expected: exit 0.

---

### Task 5: UI Controller Wiring — TP/KD Editor, Psychometric Analytics & Fast Review Keyboard Engine

**Files:**
- Modify: `js/app.js` (`cloneKeyArrays`, `syncCountsAndOptionsIntoDraft`, `renderAllKeyEditorsUI`, `applyTpTagRange`, `refreshTpTagDatalist`, `renderItemAnalysis`, `updatePrintPreview`, `populateReviewSelector`, `stepReviewStudent`, `renderReviewWorkspace`, `confirmAndVerifyStudent`, `applyReviewFlagFilter`, `jumpToNextFlaggedCard`, `handleReviewKeydown`, `bindEvents`)
- Test: `tests/offline-audit.test.mjs` + full test suite + HTTP smoke test

**Interfaces:**
- Consumes: all helpers from Tasks 1–3 (`scoring.cleanTpTag`, `scoring.computeItemAnalysis`, `reports.buildReportHtml`) and all DOM IDs from Task 4.
- Produces: complete interactive Phase 2 workflow in `js/app.js`.

- [ ] **Step 1: Add UI wiring checks (modal guard, `tpTag` cloning, `handleReviewKeydown`) to `tests/offline-audit.test.mjs`**

Assert `js/app.js` includes:
- `tpTag` preserved inside `cloneKeyArrays` and `syncCountsAndOptionsIntoDraft`
- `applyTpTagRange`, `refreshTpTagDatalist`, `analysisPacketFilter`, `handleReviewKeydown`, `jumpToNextFlaggedCard`, `applyReviewFlagFilter`
- All 3 modal guards (`custom-modal`, `omr-calibration-modal`, `manual-entry-modal`) inside `isAnyModalOpen()` / keyboard handler.

- [ ] **Step 2: Implement Phase 2 controller logic in `js/app.js`**

1. **TP/KD Editor (Option C):**
   - Preserve `tpTag` in `cloneKeyArrays` and `syncCountsAndOptionsIntoDraft` across all 6 arrays.
   - Add `refreshTpTagDatalist()` populating `#tp-tag-datalist` with unique cleaned tags across all 6 arrays in `draftAnswerKey`.
   - Add `syncTpRangeBarContext()` updating `#tp-range-active-type` label & `#tp-range-to` max/default when switching `.qtype-tab`.
   - Add `applyTpTagRange(clearOnly)` applying `scoring.cleanTpTag(label)` (or `''`) to `from..to` on the active question type array, syncing `packetB` if `packetMode === 'ab'`, re-rendering editors, and refreshing datalist.
   - Add compact `.tp-tag-input[list="tp-tag-datalist"]` in `renderAllKeyEditorsUI()` for PG, PGK, B/S, Menjodohkan, Isian Singkat, and Essay, wired to update `draftAnswerKey` (and `packetB` sync) on `input`/`change`.
2. **Analisis Soal & Report Filter:**
   - Add runtime state `analysisPacketFilter = 'ALL'`. Reset to `'ALL'` when switching exams or when `packetMode !== 'ab'`.
   - Wire `#analysis-packet-filter-bar` buttons to set `analysisPacketFilter` and call `renderItemAnalysis()`.
   - Update `renderItemAnalysis()` to call `scoring.computeItemAnalysis(exam.sheets, exam.answerKey, { packetFilter: analysisPacketFilter })`, populate the 4 highlight cards (Easy, Hard, Revision `D < 0.20`, Weakest TP/KD), render `#tp-mastery-section` progress cards, render 10-column table rows (including TP badge, Discrimination `D` + badge, color-coded Distractor pills), and render `#remedial-list` with per-student weak TP sub-chips.
   - Update `updatePrintPreview()` to pass `{ packetFilter: analysisPacketFilter }` when `appState.currentReportType === 'analisis-soal'`.
3. **Mode Pemeriksaan Cepat & Keyboard Shortcuts:**
   - Add runtime states: `reviewOnlyUnverified = false`, `reviewOnlyFlagged = false`, `activeReviewCardKey = null`.
   - Update `populateReviewSelector()` and `stepReviewStudent(delta)` to respect `reviewOnlyUnverified` (always keeping the currently displayed sheet selectable until the teacher moves on) and update `#rev-unverified-counter`.
   - Add `data-rev-section`, `data-rev-idx`, and `data-rev-flagged` attributes onto every objective `.rev-pg-card` rendered in `renderReviewWorkspace()`.
   - Implement `applyReviewFlagFilter()` to update `#rev-flagged-count`, toggle visibility of non-flagged cards when `reviewOnlyFlagged` is true, and toggle `#rev-flagged-empty-note`.
   - Implement `setActiveReviewCard(cardEl)` and `jumpToNextFlaggedCard()` to highlight `.is-kbd-active` and scroll smoothly into view.
   - Update `confirmAndVerifyStudent(advanceNext)`: `advanceNext === true` (`#btn-verify-next-student` & `Ctrl+Enter`) advances to next unverified sheet (wrapping around if earlier ones remain, or toasting `"Semua lembar jawaban telah diverifikasi!"`); `advanceNext === false` (`#btn-verify-student`) stays on the verified sheet.
   - Implement `isAnyModalOpen()` checking `custom-modal`, `omr-calibration-modal`, and `manual-entry-modal`, and `handleReviewKeydown(e)` enforcing all spec shortcut rules (`Ctrl/Cmd+Enter`, `[`/`]`/`Alt+←/→`, `F`, `N`, `?`, and quick option entry `A`–`H` / `1`–`5` / `B`/`S` / `0`/`Backspace` + auto-advance on active objective card).

- [ ] **Step 3: Run full syntax, unit test suite, and HTTP smoke verification**

Run:
1. `node --check` on all 9 JS files (`sw.js`, `js/*.js`) → Expected: 9/9 exit 0.
2. `node --test tests/*.test.mjs` → Expected: ALL tests PASS (0 fail).
3. Local Python HTTP smoke test across all 14 production assets → Expected: 14/14 HTTP 200 OK.
