# SIKOREKSI Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **SIKOREKSI**, a zero-dependency, offline-capable, mobile-first vanilla JavaScript clone of SIPERIKSA with all 9 exam-grading workflows plus local Canvas OMR, local rubric essay recommendations, printable fiducial LJK sheets, and pure-JS scanned PDF extraction.

**Architecture:** Modular classic-script vanilla JS under a single `window.SIKOREKSI` namespace (so it runs both directly from `file://` without ES-module CORS errors and as an installable cache-first PWA over HTTP/HTTPS). Pure business-logic modules (`scoring`, `omr`, `pdf-extract`, `reports`, `store`) use dual browser/CommonJS exports so they are tested directly with Node's built-in `node:test` runner with zero external packages.

**Tech Stack:** Vanilla HTML5, CSS3 (mobile-first custom properties + `@media print`), Vanilla JS (ES2020+, IndexedDB + `localStorage` fallback, HTML5 Canvas 2D, WebRTC `getUserMedia`, Service Worker), Node.js `node:test` + `node:assert/strict` for unit verification.

**Spec:** `docs/superpowers/specs/2026-11-26-sikoreksi-design.md`

## Global Constraints

- Vanilla JavaScript murni: tanpa framework JS/CSS (tanpa Tailwind, React, Vue, jQuery).
- Zero dependency: nol URL eksternal (`http://` atau `https://`) ke CDN, font, ikon, library, atau API pada seluruh berkas produksi.
- Tanpa akun dan tanpa API key: 100% berjalan lokal di perangkat pengguna.
- Penamaan aplikasi: **SIKOREKSI** (database IndexedDB `SIKOREKSI_DB`, fallback key `SIKOREKSI_STATE_FALLBACK`, berkas backup `Backup_SIKOREKSI_YYYY-MM-DD.json`, cache SW `sikoreksi-v1`).
- Mobile-first: responsif mulai `360px` tanpa gulir horizontal, target sentuh ≥ `44×44px`, jarak kontrol ≥ `8px`, `safe-area-inset`, kontras teks ≥ `4.5:1`, nol emoji struktural (seluruh ikon pakai SVG inline).
- Offline penuh: berjalan lancar saat dibuka langsung via `file://` maupun via HTTP/HTTPS dengan Service Worker.
- Seluruh input dinamis wajib di-escape (`escapeHtml`) sebelum masuk DOM/laporan cetak.

## Review Focus

1. **Zero-question or zero-max-score answer key**: `pgCount = 0` and `essayCount = 0` (or total weight `0`) must yield `finalGrade = 0` (never `NaN`/`Infinity`) and empty item analysis without throwing. *(Covered in Task 1)*
2. **Resizing answer key after student sheets exist**: Increasing/decreasing `pgCount` or `essayCount` must preserve existing answers up to the new length, pad new slots cleanly (`''`, `'empty'`, `0`), and recalculate all sheet scores without `undefined` entries. *(Covered in Task 1 & Task 5)*
3. **XSS and CSV special-character payloads**: Student/school/rubric strings containing `<script>`, quotes `"`, commas `,`, or newlines must be HTML-escaped in reports and RFC-4180 quote-escaped in CSV output with UTF-8 BOM. *(Covered in Task 4)*
4. **Scanned PDF with EXIF `FF D9` thumbnail bytes or small embedded logos**: JPEG extraction must walk JPEG segment lengths before `SOS` (`FF DA`) so EXIF thumbnails don't prematurely end the image, and filter out images `< 4096` bytes. *(Covered in Task 3)*
5. **Non-standard, blank, double-marked, or unclear OMR sheets**: Absent fiducials must return `omrMode: 'manual'` without throwing or fabricating answers; valid fiducials must accurately classify `ok`, `empty`, `double`, and `unclear`. *(Covered in Task 2)*

---

### Task 1: Core Scoring, Class Stats, Item Analysis & Local Essay Rubric Evaluator

**Files:**
- Create: `js/scoring.js`
- Test: `tests/scoring.test.mjs`

**Interfaces:**
- Consumes: none
- Produces (`window.SIKOREKSI.scoring` and `module.exports`):
  - `getMaxPossibleScore(answerKey) -> number`
  - `normalizeSheetArrays(sheet, answerKey) -> sheet`
  - `recalculateSheetScore(sheet, answerKey) -> sheet.stats`
  - `computeClassStats(sheets, kktp) -> { totalVerified, passCount, failCount, passPct, avg, max, min, buckets }`
  - `computeItemAnalysis(sheets, answerKey) -> { items, easiest, hardest, remedialStudents, enrichmentStudents }`
  - `evaluateEssayByRubric(studentText, rubricText, maxScore) -> { recommendedScore, matchRatio, matchedKeywords, missingKeywords, note }`

- [ ] **Step 1: Write failing tests in `tests/scoring.test.mjs`**

Test cases and exact assertions:
- `getMaxPossibleScore` sums `pgKeys[].weight` and `essayKeys[].maxScore`; returns `0` when both arrays are empty.
- `recalculateSheetScore` computes `{ correct: 2, wrong: 1, empty: 1, pgScore: 5, essayScore: 7.5, totalScore: 12.5, maxScore: 20, finalGrade: 62.5 }` for 4 PG weights `[2, 3, 2, 3]` (answers `['A','C','B','']` vs keys `['A','C','D','E']`) and 1 essay `maxScore: 10` (score `7.5`), clamps essay score outside `0..maxScore`, and yields `finalGrade: 0` (not `NaN`) when `maxScore === 0`.
- `normalizeSheetArrays` shrinks or expands `pgAnswers`, `pgFlags`, `essayAnswers`, `essayScores`, `essayAiNotes` to match `answerKey.pgKeys.length` and `answerKey.essayKeys.length` while preserving existing entries.
- `computeClassStats` ignores unverified sheets (`verified: false`), computes `passCount`, `failCount`, `passPct`, `avg`, `max`, `min`, and 5 distribution `buckets` (`[<60, 60-69.9, 70-79.9, 80-89.9, 90-100]`) with `kktp = 75`.
- `computeItemAnalysis` calculates per-PG `correctCount`, `wrongCount`, `pctCorrect`, `pctWrong`, classifies `difficulty` (`>= 75` `'Mudah'`, `<= 35` `'Sulit'`, else `'Sedang'`), identifies `easiest` and `hardest`, splits `remedialStudents` (`< kktp`) and `enrichmentStudents` (`>= kktp`), and handles empty verified sheets / empty `pgKeys` safely.
- `evaluateEssayByRubric` ignores Indonesian stopwords, matches exact and ≥5-char prefix stems (e.g. `mengalirkan` ↔ `mengalir`), rounds `recommendedScore` to nearest `0.5` within `0..maxScore`, returns `matchedKeywords` and `missingKeywords`, and returns `recommendedScore: 0` with manual-grading note when rubric is empty.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/scoring.test.mjs`  
Expected: FAIL with module-not-found for `../js/scoring.js`.

- [ ] **Step 3: Implement `js/scoring.js`**

Implement UMD wrapper exposing `window.SIKOREKSI.scoring` and `module.exports` with all 6 functions matching the exact formulas and thresholds in Spec §5.1 and §4.7.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/scoring.test.mjs`  
Expected: PASS (all assertions green).

---

### Task 2: Local Offline OMR Engine & Shared LJK Geometry

**Files:**
- Create: `js/omr.js`
- Test: `tests/omr.test.mjs`

**Interfaces:**
- Consumes: none
- Produces (`window.SIKOREKSI.omr` and `module.exports`):
  - `computeLjkLayout(pgCount, optionsCount) -> { cols, rowsPerCol, options, total }`
  - `getBubbleNormalizedPos(questionIdx, optIdx, pgCount, optionsCount) -> { u, v, rU, rV }`
  - `computeOtsuThreshold(grayUint8Array) -> number`
  - `detectFiducialCorners(imageData) -> { tl, tr, br, bl } | null`
  - `sampleGridOMR(imageData, config, corners) -> { pgAnswers, pgFlags, details }`
  - `analyzeOmrImageData(imageData, config, manualCorners?) -> { omrMode, corners, pgAnswers, pgFlags, details }`

- [ ] **Step 1: Write failing tests in `tests/omr.test.mjs`**

Include a small test helper that generates a synthetic RGBA `ImageData`-like object (`{ width, height, data: Uint8ClampedArray }`) representing a white A4-proportioned LJK sheet with 4 solid black fiducial squares at known corners and filled black circles at chosen bubble coordinates using `getBubbleNormalizedPos`:
- `computeLjkLayout` returns `cols: 1, rowsPerCol: 10` for `pgCount: 10`, `cols: 2, rowsPerCol: 20` for `pgCount: 25`, `cols: 5, rowsPerCol: 20` for `pgCount: 100`.
- `detectFiducialCorners` recovers `(tl, tr, br, bl)` within ±6px of ground-truth fiducial centers on a synthetic sheet, and returns `null` on a blank/featureless image.
- `analyzeOmrImageData` on a 10-question 5-option synthetic sheet with Q1=`A`, Q2=`C`, Q3 empty, Q4 double-marked (`B`+`D`), Q5 faint/borderline mark returns `omrMode: 'auto'`, `pgAnswers[0] === 'A'` (`flag: 'ok'`), `pgAnswers[1] === 'C'` (`flag: 'ok'`), `pgAnswers[2] === ''` (`flag: 'empty'`), `pgAnswers[3] === ''` (`flag: 'double'`), and `pgFlags[4] === 'unclear'`.
- `analyzeOmrImageData` with `manualCorners` uses `omrMode: 'calibrated'` even if fiducials aren't drawn; with no fiducials and no `manualCorners` returns `omrMode: 'manual'` and all `pgFlags` set to `'unclear'`, `pgAnswers` to `''`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/omr.test.mjs`  
Expected: FAIL with module-not-found for `../js/omr.js`.

- [ ] **Step 3: Implement `js/omr.js`**

Implement shared deterministic grid geometry (`computeLjkLayout`, `getBubbleNormalizedPos`), grayscale + Otsu threshold (`computeOtsuThreshold`), 4-quadrant dense-dark fiducial centroid detection with quadrilateral sanity validation (`detectFiducialCorners`), bilinear corner mapping + circular ink-density sampling (`sampleGridOMR` with thresholds `EMPTY < 0.22`, `MARK >= 0.32`, `MIN_GAP >= 0.12` per Spec §5.2), and top-level `analyzeOmrImageData`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/omr.test.mjs`  
Expected: PASS (all assertions green).

---

### Task 3: Zero-Dependency Scanned PDF Image Extractor

**Files:**
- Create: `js/pdf-extract.js`
- Test: `tests/pdf-extract.test.mjs`

**Interfaces:**
- Consumes: none
- Produces (`window.SIKOREKSI.pdfExtract` and `module.exports`):
  - `extractJpegStreamsFromPdf(uint8Array, minBytes = 4096) -> Uint8Array[]`
  - `extractImagesFromPdfBuffer(arrayBuffer, minBytes = 4096) -> { jpegs: Uint8Array[], pageCount: number }`

- [ ] **Step 1: Write failing tests in `tests/pdf-extract.test.mjs`**

Test cases using synthetic PDF byte buffers:
- Extracts 2 valid JPEG streams (each ≥ 5 KB) wrapped inside dummy PDF object headers/trailers and ignores a tiny 500-byte thumbnail JPEG.
- Does NOT prematurely truncate a JPEG whose `APP1` (`0xFF 0xE1`) metadata segment contains an embedded `0xFF 0xD9` byte pair before `SOS` (`0xFF 0xDA`), nor on byte-stuffed `0xFF 0x00` inside entropy-coded scan data.
- Returns `{ jpegs: [], pageCount: 0 }` cleanly for a text-only PDF containing no JPEG markers.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/pdf-extract.test.mjs`  
Expected: FAIL with module-not-found for `../js/pdf-extract.js`.

- [ ] **Step 3: Implement `js/pdf-extract.js`**

Implement pure `Uint8Array` JPEG stream scanner per Spec §5.3: find `FF D8 FF`, parse JPEG segment headers (`FF <marker>` + 2-byte big-endian length for variable-length markers) until `SOS` (`FF DA`), then scan entropy-coded data skipping `FF 00` stuffing and `FF D0..D7` restart markers until `EOI` (`FF D9`), filtering slices shorter than `minBytes` (default `4096`).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/pdf-extract.test.mjs`  
Expected: PASS (all assertions green).

---

### Task 4: Reports HTML Generator, Printable LJK Template & Excel CSV Exporter

**Files:**
- Create: `js/reports.js`
- Test: `tests/reports.test.mjs`

**Interfaces:**
- Consumes: `scoring.computeItemAnalysis`, `omr.computeLjkLayout`, `omr.getBubbleNormalizedPos`
- Produces (`window.SIKOREKSI.reports` and `module.exports`):
  - `escapeHtml(str) -> string`
  - `escapeCsvCell(val) -> string`
  - `buildGradesCsv(appState) -> string`
  - `buildLjkSvg(answerKey) -> string`
  - `buildReportHtml(type, appState, selectedStudentId = 'ALL') -> string`

- [ ] **Step 1: Write failing tests in `tests/reports.test.mjs`**

Test cases:
- `escapeHtml` escapes `&`, `<`, `>`, `"`, `'` so `<script>alert("x")</script>` becomes inert text.
- `buildGradesCsv` starts with UTF-8 BOM `\uFEFF`, includes exact 12-column header (`No,Nama Siswa,No Peserta,Kelas,Benar PG,Salah PG,Kosong PG,Skor PG,Skor Essay,Total Skor,Nilai Akhir,Status`), exports only `verified` sheets, and safely quotes names containing commas and double quotes (`"Budi, ""Jr"""`).
- `buildReportHtml('daftar-nilai', state)` renders escaped school/student data and Tuntas/Belum Tuntas labels.
- `buildReportHtml('analisis-soal', state)` renders item difficulty rows plus Remedial and Pengayaan sections.
- `buildReportHtml('lembar-siswa', state, studentId)` filters to a single student when `studentId !== 'ALL'` and includes both PG detail and Essay scores.
- `buildReportHtml('template-ljk', state)` renders an SVG with 4 solid black fiducial markers and the exact number of PG option circles (`pgCount * optionsCount`) positioned via `omr.getBubbleNormalizedPos`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/reports.test.mjs`  
Expected: FAIL with module-not-found for `../js/reports.js`.

- [ ] **Step 3: Implement `js/reports.js`**

Implement UMD module resolving `scoring` and `omr` from `window.SIKOREKSI` in browser or `require('./scoring.js')` / `require('./omr.js')` in Node, implementing all 5 exported functions cleanly with strict HTML/CSV escaping.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/reports.test.mjs`  
Expected: PASS (all assertions green).

---

### Task 5: Local Storage Layer, Inline SVG Icons & HiDPI Bar Chart

**Files:**
- Create: `js/store.js`
- Create: `js/icons.js`
- Create: `js/chart.js`
- Test: `tests/store.test.mjs`

**Interfaces:**
- Consumes: `scoring.normalizeSheetArrays`, `scoring.recalculateSheetScore`
- Produces:
  - `window.SIKOREKSI.store` & `module.exports`: `DB_NAME` (`'SIKOREKSI_DB'`), `FALLBACK_KEY` (`'SIKOREKSI_STATE_FALLBACK'`), `createDefaultState()`, `validateAndNormalizeState(raw)`, `createSampleState()`, `initStorage()`, `saveState(state)`, `loadState()`, `clearStorage()`, `getStorageMeta()`
  - `window.SIKOREKSI.icons`: `icon(name, className = '') -> string`
  - `window.SIKOREKSI.chart`: `renderDistributionChart(canvas, buckets, options?) -> void`

- [ ] **Step 1: Write failing tests in `tests/store.test.mjs`**

Test cases:
- `createDefaultState()` returns valid `examInfo`, `answerKey` (`pgCount: 10`, `essayCount: 2`, `optionsCount: 5`, `kktp: 75`, populated `pgKeys` & `essayKeys`), empty `sheets`, `currentReportType: 'daftar-nilai'`.
- `validateAndNormalizeState(raw)` rejects malformed objects (returns `null`), normalizes valid backup objects, clamps out-of-range fields, aligns sheet arrays to `answerKey`, and recalculates all `sheet.stats`.
- `createSampleState()` creates the 5 sample Biology students (`Ahmad Fauzi`, `Bella Permata Sari`, `Candra Wijaya`, `Dina Maharani`, `Eko Prasetyo`) with accurate recalculated scores (`100.0`, `80.0`, `45.0`, `85.0`, `35.0`).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/store.test.mjs`  
Expected: FAIL with module-not-found for `../js/store.js`.

- [ ] **Step 3: Implement `js/store.js`, `js/icons.js`, and `js/chart.js`**

- `js/store.js`: IndexedDB `SIKOREKSI_DB` (v1, store `appData`, key `currentState`) with automatic fallback to `localStorage` (`SIKOREKSI_STATE_FALLBACK`), plus `getStorageMeta()` returning `{ engine, estimatedBytes, quotaBytes }`.
- `js/icons.js`: Clean, consistent 2px-stroke inline SVG icon map (`dashboard`, `school`, `key`, `camera`, `sparkles`, `table`, `chart`, `print`, `settings`, `menu`, `close`, `check`, `x`, `alert`, `info`, `upload`, `pdf`, `keyboard`, `database`, `trash`, `download`, `restore`, `zoomIn`, `zoomOut`, `rotate`, `grid`, `excel`, `smile`, `remedial`, `rocket`, `wifiOff`, `wifi`, `chevronLeft`, `chevronRight`, `swapCamera`, `sheet`, `save`). All decorative icons carry `aria-hidden="true"`.
- `js/chart.js`: Pure Canvas 2D HiDPI bar chart rendering 5 buckets (`['< 60', '60 - 69', '70 - 79', '80 - 89', '90 - 100']`) with colors `['#f43f5e', '#f59e0b', '#3b82f6', '#10b981', '#059669']`, integer Y ticks, horizontal gridlines, rounded bar tops, value labels above each bar, interactive pointer/touch highlight tooltip, and `ResizeObserver` responsiveness.

- [ ] **Step 4: Run test & syntax checks**

Run: `node --test tests/store.test.mjs && node --check js/icons.js && node --check js/chart.js`  
Expected: PASS (all tests green, zero syntax errors).

---

### Task 6: Mobile-First UI Shell, Stylesheet & PWA Offline Assets

**Files:**
- Create: `assets/icon.svg`
- Create: `manifest.webmanifest`
- Create: `sw.js`
- Create: `css/styles.css`
- Create: `index.html`

**Interfaces:**
- Consumes: All `js/*.js` modules loaded via `<script defer>` in exact dependency order: `icons.js` → `scoring.js` → `omr.js` → `pdf-extract.js` → `reports.js` → `store.js` → `chart.js` → `app.js`.
- Produces: Complete 9-tab responsive mobile-first DOM structure, bottom navigation bar (`< 768px`), mobile slide-out drawer, desktop sticky sidebar (`≥ 768px`), 3 accessible modals (`custom-modal`, `manual-entry-modal`, `omr-calibration-modal`), toast container, `#print-area`, and PWA offline caching.

- [ ] **Step 1: Create `assets/icon.svg`, `manifest.webmanifest`, and `sw.js`**

- `assets/icon.svg`: Crisp vector badge with Navy `#0a192f` rounded square and Emerald `#10b981` double-check mark.
- `manifest.webmanifest`: `name: "SIKOREKSI - Pemeriksaan Hasil Ulangan"`, `short_name: "SIKOREKSI"`, `start_url: "./index.html"`, `display: "standalone"`, `theme_color: "#0a192f"`, `background_color: "#f8fafc"`, referencing `./assets/icon.svg`.
- `sw.js`: Cache-first Service Worker (`CACHE_NAME = 'sikoreksi-v1'`) precaching `./`, `./index.html`, `./manifest.webmanifest`, `./assets/icon.svg`, `./css/styles.css`, and all 8 `./js/*.js` files; cleans old caches on `activate`.

- [ ] **Step 2: Create `css/styles.css`**

Write mobile-first CSS with semantic tokens matching Spec §6 (Navy, Emerald, Slate, Rose, Amber, Blue), system font stack, `font-variant-numeric: tabular-nums`, ≥ `44×44px` interactive controls with ≥ `8px` gaps, safe-area padding for fixed bottom navigation, collapsible mobile review image viewer, card layout `< 768px` switching to full table `≥ 768px` for grades, visible `:focus-visible`, `@media (prefers-reduced-motion: reduce)`, and complete `@media print` rules (including A4 page breaks for individual student sheets and exact vector scaling for Template LJK).

- [ ] **Step 3: Create `index.html`**

Write semantic HTML5 document with zero external URLs, containing:
- Mobile sticky header (brand **SIKOREKSI**, offline/online pill, menu button).
- Desktop sidebar & mobile drawer (9 nav buttons + badge `badge-unverified` + storage/offline status footer).
- Mobile bottom nav (`Dashboard`, `Kunci`, `Scan`, `Periksa` + badge, `Menu`).
- All 9 tab sections (`tab-dashboard`, `tab-data-ujian`, `tab-kunci-jawaban`, `tab-scan-jawaban`, `tab-pemeriksaan`, `tab-hasil-nilai`, `tab-analisis-soal`, `tab-laporan`, `tab-pengaturan`) implementing every field, card, button, and table from Spec §4.
- Modals: Confirmation modal (`custom-modal`), Manual Entry modal (`manual-entry-modal`), Interactive 4-Corner OMR Calibration modal (`omr-calibration-modal`).
- Classic `<script defer>` tags in dependency order.

- [ ] **Step 4: Validate SW syntax & manifest JSON**

Run: `node --check sw.js && node -e "JSON.parse(require('fs').readFileSync('manifest.webmanifest','utf8')); console.log('manifest OK')"`  
Expected: `manifest OK` with exit code 0.

---

### Task 7: Application Controller (`js/app.js`) & Full Offline/Unit Verification

**Files:**
- Create: `js/app.js`
- Test: `tests/offline-audit.test.mjs`

**Interfaces:**
- Consumes: `window.SIKOREKSI.{icons, store, scoring, omr, pdfExtract, chart, reports}`
- Produces: Complete live interactive application wiring every tab, modal, camera/upload/PDF/OMR pipeline, verification workflow, reporting/export, backup/restore, and Service Worker registration.

- [ ] **Step 1: Write `tests/offline-audit.test.mjs` first (RED)**

Automated audit assertions verifying:
- Zero external URLs (`https://`, `http://`, `//cdn.`, `googleapis`, `cloudflare`, `jsdelivr`, `fontawesome`) anywhere in `index.html`, `css/styles.css`, `manifest.webmanifest`, `sw.js`, and every file in `js/`.
- Every `<script src="...">` in `index.html` and every precached URL in `sw.js` exists on disk and contains no `type="module"` (guaranteeing `file://` compatibility).
- Zero references to old brand `SIPERIKSA` in user-facing production files (`index.html`, `manifest.webmanifest`, `sw.js`, `js/*.js`).
- Every JS file passes `node --check` cleanly.

- [ ] **Step 2: Run audit test to verify it fails before `js/app.js` exists**

Run: `node --test tests/offline-audit.test.mjs`  
Expected: FAIL because `js/app.js` does not exist yet.

- [ ] **Step 3: Implement `js/app.js`**

Wire all modules and UI interactions:
- Startup: hydrate inline SVG placeholders (`data-icon`), initialize IndexedDB/fallback storage, load saved state, register `sw.js` only when `location.protocol !== 'file:'`, monitor `online`/`offline` events.
- Navigation: 9-tab switching synced across desktop sidebar, mobile drawer, and bottom nav; `Escape` key closes open modals/drawer; stop camera automatically when leaving `scan-jawaban`.
- Data Ujian: form validation, save, update header/sidebar/dashboard.
- Kunci Jawaban: dynamic PG (`0–100`) & Essay (`0–20`) builders, 4/5 options, individual & bulk weight, max score display, save + resize/recalculate all existing sheets.
- Scan Jawaban Siswa: batch image upload with Canvas compression (max `1600px`, JPEG `0.82`), native mobile camera fallback (`capture="environment"`), live WebRTC camera with front/rear camera toggle & guide frame, pure-JS PDF scan extraction via `pdfExtract.extractImagesFromPdfBuffer` (compressing each extracted JPEG page, or storing `pdfDataUrl` fallback if text-only PDF), manual student modal, quick shortcut to print LJK template, scan queue rendering, and batch OMR processing (`processAllQueuedSheets`) with progress bar.
- Pemeriksaan & Verifikasi Guru: student selector + Prev/Next navigation, collapsible photo preview with Zoom (`1x`–`2.5x`) & Rotate 90°, interactive 4-corner **Kalibrasi Grid OMR** modal (pointer/touch draggable corners + live preview overlay + re-read OMR), editable student identity, fast-tap PG grid (`A..E` + `-`) with real-time score updates without scroll reset, Essay section with rubric + transcript + **Hitung Rekomendasi Skor** button (`scoring.evaluateEssayByRubric`) + teacher score input, live score bar, and **Verifikasi & Simpan Nilai Resmi** advancing to next unverified sheet.
- Hasil Nilai: search + 4 sort options + responsive mobile cards & desktop table + Detail button.
- Analisis Soal: easiest/hardest highlight cards, PG item analysis table, Remedial & Pengayaan badges.
- Laporan & Ekspor: 4 report preview modes (`daftar-nilai`, `analisis-soal`, `lembar-siswa`, `template-ljk`), student selector, `window.print()`, and UTF-8 BOM CSV download.
- Pengaturan: storage/offline diagnostics, Backup (`Backup_SIKOREKSI_YYYY-MM-DD.json`), Restore with schema validation, Reset with confirm modal, and Sample Data loader (`Muat Data Simulasi`).

- [ ] **Step 4: Run entire test suite**

Run: `node --test tests/*.test.mjs`  
Expected: PASS — all unit tests (`scoring`, `omr`, `pdf-extract`, `reports`, `store`) and `offline-audit` pass with 0 failures.

- [ ] **Step 5: Verify end-to-end runtime & offline behavior**

Serve the directory briefly via local static HTTP server (`python -m http.server`) and/or headless check to confirm `index.html`, `css/styles.css`, `manifest.webmanifest`, `sw.js`, `assets/icon.svg`, and all `js/*.js` serve with HTTP `200`, and verify mobile (`375px`) & desktop layout cleanliness and zero console errors.
