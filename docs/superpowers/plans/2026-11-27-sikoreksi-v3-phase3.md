# SIKOREKSI v3 — Fase 3 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver pure-JS offline multi-sheet `.xlsx` export, Indonesian CSV (`;` vs `,`) & e-Rapor clipboard copy (Option A), verified-photo Storage Saver, per-exam MGMP export/import, persistent Dark Mode (with Canvas chart & print guard), resolution of all 10 deferred minors from Phases 1 & 2, and refreshed README/screenshots.

**Architecture:** Add a single focused zero-dependency binary/OOXML module `js/xlsx.js` (`window.SIKOREKSI.xlsx`) loaded via `<script defer>` and precached by `sw.js` (`sikoreksi-v3.3`). Extend `js/reports.js` (CSV delimiter + clipboard formatter + null-guard), `js/store.js` (attachment stats/pruning + single-exam MGMP package), `js/scoring.js` (`-0` normalization + `cleanTpTag` trailing trim), `js/icons.js`, `js/chart.js`, `css/styles.css`, `index.html`, and `js/app.js`.

**Tech Stack:** Vanilla JavaScript (classic `<script defer>` UMD-style IIFE on `window.SIKOREKSI`), HTML5, CSS3, Canvas 2D, Service Worker (`sw.js`), Node.js built-in `node:test` runner, Python `zipfile` + `xml.etree.ElementTree` (verification only).

**Spec:** `docs/superpowers/specs/2026-11-27-sikoreksi-v3-phase3-design.md`

## Global Constraints

- 100% Vanilla JavaScript, zero external frameworks, zero npm runtime dependencies, zero CDN links, zero API keys, zero accounts.
- Must run directly via `file://` (classic `<script defer src="./js/...">`, never `type="module"`) and as an offline PWA (`sw.js`, `CACHE_NAME = 'sikoreksi-v3.3'`, precaching `./js/xlsx.js`).
- Preserve `SCHEMA_VERSION = 3` backward compatibility for all `v1`, `v2`, and `v3` JSON backups.
- Escape every user-supplied string for HTML (`escapeHtml`), XML (`escapeXml`), CSV (`escapeCsvCell`), and spreadsheet formula injection (`guardSpreadsheetFormula`).
- Mobile-first responsive UI with `>= 44px` interactive touch targets (including `.roster-row-input` and `.tp-tag-input`) and zero leftover `SIPERIKSA` references.
- Workspace is not a git repository (skip `git commit` steps; verify with `node --check`, `node --test`, and local HTTP smoke checks across all 15 production assets).

## Review Focus

1. **Binary ZIP / OOXML integrity & XML/formula safety in `js/xlsx.js`:** Invalid sheet names (`:/?*[]`, >31 chars, duplicates), UTF-8 Indonesian strings, illegal XML control chars (`\x00`, `\x0B`), negative numeric values (e.g. `D = -0.5` must remain native numeric `<v>-0.5</v>`), and formula strings (`=SUM(A1)`) must yield a `.xlsx` ZIP that extracts via Python `zipfile` and parses via `xml.etree.ElementTree` without errors (`Task 1`).
2. **Semicolon CSV escaping & `file://` clipboard fallback:** Cells containing `;` must be quoted when `delimiter === ';'`, formula injection must be guarded for both `,` and `;`, clipboard TSV must sanitize `\t\r\n`, and `app.js` must include a textarea `execCommand('copy')` fallback when `navigator.clipboard` is unavailable (`Task 2`, `Task 5`).
3. **Storage Saver safety:** `pruneVerifiedAttachments` must delete `imageData`/`pdfDataUrl` ONLY on `verified === true` sheets, leaving unverified sheet photos and all verified scores/answers/`stats` untouched (`Task 3`).
4. **MGMP single-exam package isolation:** `exportSingleExamPackage(exam, { includeSheets: false })` must strip `sheets` and `rosterId`; `importSingleExamPackage` must assign a new unique `id`, strip unknown `rosterId`, and reject malformed inputs cleanly (`Task 3`).
5. **Dark Mode print/paper preservation & numeric hygiene:** `@media print` must force white background/dark text, `.report-doc`/`.report-ljk` must remain white paper in Dark Mode, `computeDiscrimination` must never return `-0`, and `cleanTpTag` must never leave a trailing space at the 80-char boundary (`Task 2`, `Task 4`).

---

### Task 1: Pure-JS Multi-Sheet `.xlsx` Generator (`js/xlsx.js`)

**Files:**
- Create: `js/xlsx.js`
- Test: `tests/xlsx.test.mjs`

**Interfaces:**
- Consumes: `scoring.computeItemAnalysis(sheets, answerKey, { packetFilter })` from `js/scoring.js`.
- Produces on `window.SIKOREKSI.xlsx` and `module.exports`:
  - `crc32(bytes: Uint8Array) -> number`
  - `buildZipArchive(entries: Array<{ name: string, data: Uint8Array }>) -> Uint8Array`
  - `escapeXml(value: unknown) -> string`
  - `sanitizeSheetName(name: string, usedLowerSet?: Set<string>) -> string`
  - `colIndexToLetter(idx: number) -> string`
  - `buildWorkbookBytes(sheets: Array<{ name: string, rows: Array<Array<unknown>> }>) -> Uint8Array`
  - `buildExamWorkbookBytes(stateOrExam, options?: { packetFilter?: 'ALL' | 'A' | 'B' }) -> Uint8Array`

- [ ] **Step 1: Write failing tests in `tests/xlsx.test.mjs`**

Tests asserting:
1. `crc32` matches known vector (`crc32('123456789') === 0xCBF43926`), `colIndexToLetter(0) === 'A'`, `colIndexToLetter(26) === 'AA'`, `sanitizeSheetName` strips `[:\\/?*\[\]]`, truncates to 31 chars, and deduplicates.
2. `buildWorkbookBytes` handles UTF-8 Indonesian text, XML entities (`& < > "`), illegal XML control chars (`\x00`, `\x0B`), formula injection (`=SUM(A1)`, `-2+3`), and keeps negative numbers (`-0.5`) as native `<v>-0.5</v>` numeric cells.
3. `buildExamWorkbookBytes` produces a valid `.xlsx` `Uint8Array` (PK header `0x50 0x4B 0x03 0x04`) that unpacks cleanly with Python `zipfile.ZipFile` (testing `testzip() === None`) and parses every `.xml` entry with `xml.etree.ElementTree`, verifying 3 sheets (`Daftar Nilai`, `Analisis Butir`, `Ketuntasan TP-KD`), multi-packet `Paket` column, `Rata-Rata Kelas` row, and graceful fallback row when an exam has no TP tags.

- [ ] **Step 2: Run test to verify failure**

Run: `node --test tests/xlsx.test.mjs`
Expected: FAIL (`Cannot find module '../js/xlsx.js'`).

- [ ] **Step 3: Implement `js/xlsx.js`**

Implement UMD/IIFE module matching Section 2 of the spec verbatim:
- IEEE CRC32 lookup table, UTF-8 byte encoder (`TextEncoder` + manual fallback), ZIP Store archive builder (`0x04034b50`, `0x02014b50`, `0x06054b50`, UTF-8 flag `0x0800`).
- OOXML generator (`[Content_Types].xml`, `_rels/.rels`, `xl/workbook.xml`, `xl/_rels/workbook.xml.rels`, `xl/styles.xml` with bold shaded header `s="1"`, `xl/worksheets/sheet1..N.xml` with `<cols>` auto-width `[10, 44]`, native numeric `<v>`, and `<is><t xml:space="preserve">` inline strings).
- `buildExamWorkbookBytes(stateOrExam, options)` constructing `Daftar Nilai`, `Analisis Butir`, and `Ketuntasan TP-KD` directly from `scoring.computeItemAnalysis`.

- [ ] **Step 4: Run test to verify pass**

Run: `node --test tests/xlsx.test.mjs`
Expected: PASS (including live Python `zipfile` + `xml.etree.ElementTree` structural validation).

---

### Task 2: CSV Indonesia (`;` / `,`), Salin e-Rapor (Opsi A), & Minor Scoring/Report Fixes

**Files:**
- Modify: `js/scoring.js:25-35,540-565` (`cleanTpTag` trailing `.trim()`, `computeDiscrimination` `-0` → `0`)
- Modify: `js/reports.js:48-105,555-580,780-796` (`escapeCsvCell(val, delimiter)`, `buildGradesCsv(stateOrExam, options)`, `buildClipboardGradesText(sheets, mode, options)`, null-guard `s.stats` in `analisis-soal`, exports)
- Test: `tests/scoring.test.mjs`, `tests/reports.test.mjs`

**Interfaces:**
- Consumes: existing `js/scoring.js` and `js/reports.js`.
- Produces:
  - `reports.buildGradesCsv(stateOrExam, options?: { delimiter?: ',' | ';' }) -> string`
  - `reports.buildClipboardGradesText(sheets, mode: 'grades-only' | 'full-tsv', options?: { decimalComma?: boolean, isMultiPacket?: boolean }) -> string`
  - `scoring.cleanTpTag` strips trailing space after 80-char slice; `computeDiscrimination` never returns `-0`.

- [ ] **Step 1: Write failing tests in `tests/scoring.test.mjs` and `tests/reports.test.mjs`**

- In `tests/scoring.test.mjs`: assert `cleanTpTag('A'.repeat(79) + ' B')` has no trailing space (`.length === 79`), and `computeItemAnalysis` on a large-N partial-credit PGK tie where `upperMean - lowerMean` is in `(-0.005, 0)` yields `Object.is(item.discrimination, -0) === false` (`=== 0`).
- In `tests/reports.test.mjs`:
  - `buildGradesCsv(exam, { delimiter: ';' })` uses `;` delimiter, quotes cells containing `;`, guards formulas, and preserves default `,` when omitted.
  - `buildClipboardGradesText(sheets, 'grades-only', { decimalComma: true })` outputs one comma-decimal grade per line (`100,0\n30,0`), and `'full-tsv'` outputs tab-separated rows with formula guard, `\t\r\n` sanitization, and optional `Paket` column.
  - `buildReportHtml('analisis-soal', examWithMissingStats)` does not throw when a verified sheet lacks `.stats`.

- [ ] **Step 2: Run tests to verify failure**

Run: `node --test tests/scoring.test.mjs tests/reports.test.mjs`
Expected: FAIL on the new Phase 3 tests.

- [ ] **Step 3: Implement fixes in `js/scoring.js` and features in `js/reports.js`**

- `js/scoring.js`: update `cleanTpTag` to `.slice(0, 80).trim()`, and normalize `const rawIdx = Number((upperMean - lowerMean).toFixed(2)); const index = Object.is(rawIdx, -0) ? 0 : rawIdx;` in `computeDiscrimination`.
- `js/reports.js`: parameterize `escapeCsvCell(value, delimiter)` and `buildGradesCsv(stateOrExam, options)`, implement `buildClipboardGradesText(sheets, mode, options)`, add null-guard `(s.stats && s.stats.finalGrade) || 0` in `analisis-soal`, and export `buildClipboardGradesText`.

- [ ] **Step 4: Run tests to verify pass**

Run: `node --test tests/scoring.test.mjs tests/reports.test.mjs`
Expected: PASS.

---

### Task 3: Storage Saver & Per-Exam MGMP Export/Import (`js/store.js`)

**Files:**
- Modify: `js/store.js` (`computeAttachmentStats`, `pruneVerifiedAttachments`, `exportSingleExamPackage`, `importSingleExamPackage`, exports)
- Test: `tests/store.test.mjs`

**Interfaces:**
- Consumes: existing `normalizeSingleExam`, `newExamId`, `SCHEMA_VERSION` in `js/store.js`.
- Produces on `window.SIKOREKSI.store` and `module.exports`:
  - `store.computeAttachmentStats(state) -> { verifiedCount, verifiedBytes, unverifiedCount, unverifiedBytes, totalCount, totalBytes }`
  - `store.pruneVerifiedAttachments(state, targetExamId?) -> { prunedCount, freedBytes }`
  - `store.exportSingleExamPackage(exam, options?: { includeSheets?: boolean }) -> { format: 'sikoreksi-exam-package', schemaVersion: 3, exportedAt, includeSheets, exam }`
  - `store.importSingleExamPackage(raw, existingRosters?) -> { exam, sheetsCount } | null`

- [ ] **Step 1: Write failing tests in `tests/store.test.mjs`**

Add tests asserting:
1. `computeAttachmentStats` accurately sums verified vs unverified `imageData` + `pdfDataUrl` sizes and counts; `pruneVerifiedAttachments` nulls ONLY `verified === true` attachments, preserves unverified sheet photos and all verified answers/`stats`/`finalGrade`, and returns exact `{ prunedCount, freedBytes }`.
2. `exportSingleExamPackage(exam)` defaults to `includeSheets: false` (strips `sheets` & `rosterId`, preserves `tpTag` & `packetB`), while `{ includeSheets: true }` retains sheets.
3. `importSingleExamPackage` normalizes official package, bare single exam, and legacy v2/v3 backup, assigns a fresh unique `id`, drops foreign `rosterId` not present in `existingRosters` (keeps matching `rosterId`), and returns `null` on invalid payloads.

- [ ] **Step 2: Run store tests to verify failure**

Run: `node --test tests/store.test.mjs`
Expected: FAIL (`store.computeAttachmentStats is not a function`).

- [ ] **Step 3: Implement Storage Saver & MGMP package functions in `js/store.js`**

Implement and export all 4 functions matching Section 4 of the spec verbatim.

- [ ] **Step 4: Run store tests to verify pass**

Run: `node --test tests/store.test.mjs`
Expected: PASS.

---

### Task 4: Dark Mode Tokens, Icons, Canvas Chart & SW / HTML Scaffolding

**Files:**
- Modify: `js/icons.js` (add `sun`, `moon`, `spreadsheet`, `share`)
- Modify: `js/chart.js` (theme-aware `drawChart` palette for `[data-theme="dark"]`)
- Modify: `sw.js` (`CACHE_NAME = 'sikoreksi-v3.3'`, add `'./js/xlsx.js'` to `PRECACHE_ASSETS`)
- Modify: `index.html` (add `<script defer src="./js/xlsx.js"></script>` after `reports.js`, add all Phase 3 DOM IDs, update Restore hint to `v1, v2, maupun v3`)
- Modify: `css/styles.css` (add `[data-theme="dark"]` design system, paper preservation for `.report-doc`/`.report-ljk`, `@media print` light override, `min-height: 44px` on `.roster-row-input` & `.tp-tag-input`, styles for MGMP/Storage Saver/Excel/Clipboard bars)
- Test: `tests/offline-audit.test.mjs`

**Interfaces:**
- Consumes: `js/xlsx.js` (Task 1).
- Produces exact DOM IDs consumed by Task 5 (`js/app.js`):
  - Theme toggles: `btn-theme-toggle-sidebar`, `btn-theme-toggle-mobile`, `btn-theme-toggle-settings`
  - Hasil Nilai copy controls: `btn-copy-grades-only`, `btn-copy-grades-tsv`, `cfg-clipboard-decimal-comma`
  - Laporan export controls: `btn-export-xlsx`, `cfg-csv-delimiter`, `btn-report-copy-grades`, `btn-report-copy-tsv`
  - MGMP Exam Package controls: `btn-import-exam-pkg`, `import-exam-pkg-input`, `btn-detail-export-template`, `btn-detail-export-full`
  - Storage Saver controls: `set-attachment-usage`, `btn-prune-verified-attachments`
  - Review Empty State controls: `review-empty-title`, `review-empty-desc`, `btn-disable-unverified-filter`

- [ ] **Step 1: Add Phase 3 assertions to `tests/offline-audit.test.mjs`**

Update `PROD_FILES` to include `'js/xlsx.js'`, update SW cache assertion to `sikoreksi-v3.3`, assert `js/xlsx.js` is precached & loaded via `<script defer>`, assert all Phase 3 DOM IDs, assert `[data-theme="dark"]` & `@media print` light force & `>= 44px` on `.roster-row-input` / `.tp-tag-input`, assert Restore hint mentions `v3`, and assert Phase 3 symbols in `js/app.js` (`exportToExcelXlsx`, `copyGradesForERapor`, `handlePruneVerifiedAttachments`, `handleImportExamPackage`, `applyTheme`, `isRotatingReviewImage`, `stashedPacketB`).

- [ ] **Step 2: Run offline-audit test to verify failure**

Run: `node --test tests/offline-audit.test.mjs`
Expected: FAIL on SW `sikoreksi-v3.3` and new Phase 3 DOM/CSS/script checks.

- [ ] **Step 3: Implement updates in `js/icons.js`, `js/chart.js`, `sw.js`, `index.html`, and `css/styles.css`**

- Add `sun`, `moon`, `spreadsheet`, `share` to `js/icons.js`.
- Update `js/chart.js` `drawChart` to detect `document.documentElement.dataset.theme === 'dark'` for crisp dark-mode contrast.
- Bump `sw.js` to `'sikoreksi-v3.3'` and precache `'./js/xlsx.js'`.
- Wire `<script defer src="./js/xlsx.js"></script>` right after `./js/reports.js` and add all Phase 3 DOM controls in `index.html`.
- Add `[data-theme="dark"]`, `@media print` light overrides, `min-height: 44px` on `.roster-row-input` and `.tp-tag-input`, and Phase 3 component styles in `css/styles.css`.

- [ ] **Step 4: Run syntax checks on updated JS files**

Run: `node --check sw.js; node --check js/icons.js; node --check js/chart.js`
Expected: exit 0.

---

### Task 5: UI Controller Wiring & All Remaining Phase 1 & 2 Minor Fixes (`js/app.js`)

**Files:**
- Modify: `js/app.js`
- Test: `tests/offline-audit.test.mjs` + full suite + 15-asset HTTP smoke test

**Interfaces:**
- Consumes: `window.SIKOREKSI.xlsx` (Task 1), `reports.buildGradesCsv` / `buildClipboardGradesText` (Task 2), `store.computeAttachmentStats` / `pruneVerifiedAttachments` / `exportSingleExamPackage` / `importSingleExamPackage` (Task 3), and all DOM IDs (Task 4).
- Produces: complete interactive Phase 3 UI + all 10 deferred minor fixes resolved.

- [ ] **Step 1: Implement Phase 3 controllers & all 10 deferred minor fixes in `js/app.js`**

1. **Dark Mode:** `THEME_STORAGE_KEY = 'SIKOREKSI_THEME'`, `resolveInitialTheme()`, `applyTheme(theme, persist)`, `toggleTheme()`, wired on `#btn-theme-toggle-sidebar`, `#btn-theme-toggle-mobile`, `#btn-theme-toggle-settings` and called early in `boot()`.
2. **Excel `.xlsx`, CSV `;`/`,`, & Salin e-Rapor:**
   - `exportToExcelXlsx()`: calls `xlsx.buildExamWorkbookBytes(appState, { packetFilter: analysisPacketFilter })`, triggers `.xlsx` download (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`) with deferred `revokeObjectURL`.
   - `exportToExcelCSV()`: passes `{ delimiter: $('cfg-csv-delimiter').value === ';' ? ';' : ',' }` to `reports.buildGradesCsv(exam, ...)`.
   - `getFilteredSortedVerifiedSheets(exam)`: shared helper used by `renderGradesTable()` AND `copyGradesForERapor(mode)` so copied grades match the exact table order/filter! Includes `navigator.clipboard.writeText` with hidden `<textarea>` + `document.execCommand('copy')` fallback for `file://`.
3. **Storage Saver:** Update `updateStorageStatusUI()` to populate `#set-attachment-usage` via `store.computeAttachmentStats(appState)` and wire `#btn-prune-verified-attachments` with confirmation modal (`handlePruneVerifiedAttachments`).
4. **MGMP Single-Exam Package:** Implement `exportExamPackage(includeSheets)` (wired to `#btn-detail-export-template` and `#btn-detail-export-full`) and `handleImportExamPackage(event)` (wired to `#import-exam-pkg-input` / `#btn-import-exam-pkg`) adding imported exam without overwriting existing exams.
5. **All Remaining Phase 1 & 2 Minors:**
   - Phase 1 #1: Render Paket A/B badge in `renderGradesTable()` desktop rows and mobile cards when `exam.answerKey.packetMode === 'ab'`.
   - Phase 1 #2: Allow `openCalibrationModal()` whenever `layout.rows.length > 0 || layout.binaryStrip || (layout.idBubbleRows && layout.idBubbleRows.length > 0) || (layout.packetCells && layout.packetCells.length > 0)`.
   - Phase 1 #3: Add `isRotatingReviewImage` lock on `#btn-rotate-img` click and reset `sheet.detectedRotation = 0` + hide `#rev-rotation-badge`.
   - Phase 1 #4: Stash `stashedPacketB` when toggling `ab` → `single` and restore if toggling back `single` → `ab` in the same edit session; confirm via `showConfirmModal` before overwriting non-empty `draftRosterStudents` on `#btn-parse-roster-paste`.
   - Phase 2 #1: Call `populateReviewSelector()` in `stepReviewStudent()` and `#select-student-review` `change` when `reviewOnlyUnverified` is active; show contextual `#review-empty-title`, `#review-empty-desc`, and `#btn-disable-unverified-filter` when sheets exist but all are verified.
   - Phase 2 #2: Null-guard `s.stats` (`Number((s.stats && s.stats.finalGrade) || 0)`) in `renderItemAnalysis()`.
   - Phase 2 #4: Reset `analysisPacketFilter = 'ALL'` in `setActiveExamById`, `applySampleData`, `restoreDataJSON`, and `confirmResetAllData`.
   - Phase 2 #5: In `renderItemAnalysis()`, distinguish `analysis.items.length === 0` (`"Tidak ada butir soal objektif untuk dianalisis"`) from `analysis.sampleSize < 4` on `#analysis-revision-desc`.

- [ ] **Step 2: Run full syntax, unit test suite, and 15-asset HTTP smoke verification**

Run:
1. `node --check` on all 10 JS files (`sw.js`, `js/*.js` including `js/xlsx.js`) → Expected: 10/10 exit 0.
2. `node --test tests/*.test.mjs` → Expected: ALL tests PASS (0 fail).
3. Local Python HTTP smoke test across all 15 production assets (including `/js/xlsx.js`) → Expected: 15/15 HTTP 200 OK.

---

### Post-Review Wrap-Up (After Independent Final Code Review + TDD Fix Pass)

- Refresh `docs/screenshots/` via headless Chrome CDP script (capturing updated Phase 2 & 3 views: Analisis Psikometri, Mode Pemeriksaan Cepat, Dark Mode, Ekspor Excel `.xlsx`/CSV/e-Rapor, MGMP, & Storage Saver) and update `README.md` with final feature summary, updated structure (`js/xlsx.js`, `sikoreksi-v3.3`), and final test count.
