# SIKOREKSI v3 — Fase 1 (Lapangan & OMR Pro) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menambahkan Roster Siswa per Kelas + Identifikasi Siswa Otomatis di LJK (strip biner 12-bit untuk LJK Personalisasi & bubble No. Absen 2-digit untuk LJK Fotokopi), Homography Perspektif 3×3 + Auto-Rotasi 0°/90°/180°/270° + Kamera Auto-Capture, serta Multi-Paket Soal (Paket A/B) ke dalam SIKOREKSI secara 100% offline.

**Architecture:** Geometri OMR tunggal di `js/omr.js` (`buildUnifiedOmrLayout`) mengatur koordinat zona header ID/Paket dan 4 seksi soal untuk OMR sampler, generator SVG cetak (`js/reports.js`), dan overlay kalibrasi (`js/app.js`). Pemetaan piksel menggunakan Homography 3×3 closed-form dengan sampling berbasis vektor tangen lokal sehingga bulatan, silang (`×`), dan centang (`✓`) tetap terbaca akurat pada foto miring maupun terputar 90°/180°/270°. Penyimpanan dinaikkan ke `SCHEMA_VERSION = 3` (`js/store.js`) dengan auto-migrasi mulus dari v1/v2.

**Tech Stack:** Pure Vanilla JavaScript (classic `<script defer>` + CommonJS export untuk `node --test`), HTML5, CSS3, Canvas 2D, SVG, IndexedDB + `localStorage` fallback, Web Audio API (bip kamera tanpa aset audio), Service Worker cache-first (`sikoreksi-v3`), Node.js v24 built-in test runner.

**Spec:** `docs/superpowers/specs/2026-11-27-sikoreksi-v3-phase1-design.md`

## Global Constraints

- 100% Vanilla JavaScript, zero external dependencies, zero CDN URLs, zero API keys, zero accounts.
- 100% offline: wajib berjalan langsung lewat `file://` (`<script defer>` klasik, tanpa `type="module"`) dan PWA Service Worker (`CACHE_NAME = 'sikoreksi-v3'`).
- 100% kompatibel mundur: state & cadangan `.json` v1/v2 otomatis bermigrasi ke v3; LJK cetak v1/v2 (`ljkIdMode: 'none'`, `packetMode: 'single'`, 4 fiducial sama besar) terbaca dengan geometri identik; CSV single-packet tetap 16 kolom.
- Touch targets minimal `44px` pada mobile, semua konten pengguna di-escape (`escapeHtml`, `escapeCsvCell`), bahasa UI 100% Bahasa Indonesia, branding konsisten `SIKOREKSI`.
- Workspace bukan repository git; langkah verifikasi memakai `node --test` + `node --check` + smoke test HTTP lokal.

## Review Focus

1. **Kombinasi foto perspektif miring + fiducial TL asimetris (`24×24` vs `18×18`)**: `detectFiducialCorners` tidak boleh menolak trapesium perspektif atau selisih luas sudut `TL` sambil tetap menolak gambar bubble-sheet tanpa fiducial. *(Diujikan di Task 3)*
2. **Centang (`✓`) pada lembar terputar 90°/180°/270° dan miring**: `classifyOptionCell` harus melakukan sampling relatif terhadap vektor tangen lokal Homography agar fitur arah centang (`outerTR`, `bottomMidDark`, `diagAnti`) tetap terdeteksi benar pada segala orientasi. *(Diujikan di Task 3)*
3. **Strip biner 12-bit tercoret/berbayang (bit flip)**: kegagalan sync atau *even parity* wajib menghasilkan `{ valid: false, absen: null, confidence: 'unclear' }` dan tidak pernah mengaitkan nama siswa yang salah. *(Diujikan di Task 3)*
4. **Perubahan struktur Paket A saat `packetMode === 'ab'`**: penambahan/pengurangan soal atau perubahan jumlah opsi di Paket A wajib otomatis menyinkronkan `packetB` tanpa membuang kunci Paket B yang sudah ada dan tetap tervalidasi sebelum simpan. *(Diujikan di Task 2)*
5. **Input paste Excel/CSV Roster yang berantakan/berbahaya**: teks dengan `\r\n`, baris header, nomor absen duplikat/di luar `1..255`, baris kosong, atau payload XSS (`<script>`/`<img onerror>`) harus ter-sanitasi rapi dan aman di DOM maupun cetak batch LJK. *(Diujikan di Task 1 & Task 4)*

---

### Task 1: Skema v3 & Roster Engine (`js/store.js`)

**Files:**
- Modify: `js/store.js:1-560`
- Test: `tests/store.test.mjs`

**Interfaces:**
- Consumes: `SIKOREKSI.scoring` (`normalizeSheetArrays`, `recalculateSheetScore`, `syncPacketBStructure` optional fallback)
- Produces:
  - `SCHEMA_VERSION = 3`
  - `parseRosterText(rawText) -> Array<{ id, absen, name, nisn }>`
  - `createRoster(className, students) -> Roster`
  - `matchStudentByAbsen(roster, absenInt) -> Student | null`
  - `computeMissingRosterStudents(roster, sheets) -> Array<Student>`
  - `validateAndNormalizeState(raw)` mendukung v1/v2 → v3 (`rosters[]`, `exam.rosterId`, `answerKey.ljkIdMode`, `answerKey.packetMode`, `answerKey.packetB`, `sheet.detectedRotation`, `sheet.detectedAbsen`, `sheet.idConfidence`, `sheet.packet`, `sheet.packetConfidence`, `sheet.rosterStudentId`)

- [ ] **Step 1: Write failing tests in `tests/store.test.mjs`**

Tambahkan 3 tes baru:
1. `parseRosterText` mengurai input campur (header `No\tNama\tNISN`, baris `\r\n`, pemisah tab/titik koma/koma, absen duplikat/kosong, nama dengan `<script>`) menghasilkan `absen` unik terurut `1..255` dan nama tersanitasi (tetap teks polos tanpa dibuang, di-escape saat render).
2. `matchStudentByAbsen` & `computeMissingRosterStudents` mencocokkan absen `1..255` dan mengembalikan siswa roster yang belum ada di `sheets` (termasuk pencocokan via `rosterStudentId`, `detectedAbsen`, dan nama *case-insensitive*).
3. `validateAndNormalizeState` memigrasi backup v1 dan v2 ke `schemaVersion === 3` dengan `rosters: []`, `ljkIdMode: 'none'`, `packetMode: 'single'`, `packetB: null`, `detectedRotation: 0`, `packet: 'A'`, serta `createSampleState()` memuat 2 roster (`XI MIPA 2` 6 siswa dengan 1 belum mengumpulkan, `X Fase E` 5 siswa tertaut ke `exam_sample_akm_draft` dengan `ljkIdMode: 'binary'` dan `packetMode: 'ab'`).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/store.test.mjs`
Expected: FAIL (`parseRosterText is not a function` / `schemaVersion` masih `2`).

- [ ] **Step 3: Implement v3 schema & Roster functions in `js/store.js`**

- Naikkan `SCHEMA_VERSION = 3`.
- Tambah `parseRosterText(rawText)`, `createRoster(className, students)`, `normalizeRoster(raw, idx)`, `matchStudentByAbsen(roster, absenInt)`, `computeMissingRosterStudents(roster, sheets)`.
- Perluas `normalizeSingleExam` & `createExamDraft` untuk field v3 (`rosterId`, `ljkIdMode`, `packetMode`, `packetB`, dan 6 field v3 di tiap `sheet`). Pastikan `duplicateExamAsDraft` menyalin `rosterId`, `ljkIdMode`, `packetMode`, dan `packetB` dengan `sheets: []`.
- Perbarui `createSampleState()` agar menyertakan 2 roster contoh (`roster_sample_xi_mipa_2` dan `roster_sample_x_fase_e`) serta `packetB` valid untuk `exam_sample_akm_draft`.
- Ekspor fungsi baru pada `api` di akhir `js/store.js`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/store.test.mjs`
Expected: PASS (seluruh tes lama & baru lulus).

---

### Task 2: Penilaian Multi-Paket A/B & Validasi (`js/scoring.js`)

**Files:**
- Modify: `js/scoring.js:20-777`
- Test: `tests/scoring.test.mjs`

**Interfaces:**
- Consumes: `answerKey` (`packetMode`, `packetB`) dan `sheet` (`packet`)
- Produces:
  - `resolveEffectiveAnswerKey(answerKey, packet) -> AnswerKey`
  - `syncPacketBStructure(answerKey) -> PacketBObject`
  - `recalculateSheetScore(sheet, answerKey)` (otomatis memakai `resolveEffectiveAnswerKey(answerKey, sheet.packet)`)
  - `computeItemAnalysis(sheets, answerKey)` (mengevaluasi tiap lembar sesuai paketnya & menampilkan label kunci gabungan `A | B` saat `packetMode === 'ab'`)
  - `validateExamDraft(examInfo, answerKey, opts)` (memvalidasi Paket A & Paket B saat `packetMode === 'ab'`, menambahkan `packet: 'B'` & prefix `[Paket B]` pada error Paket B)

- [ ] **Step 1: Write failing tests in `tests/scoring.test.mjs`**

Tambahkan 3 tes baru:
1. `resolveEffectiveAnswerKey` & `syncPacketBStructure` menyinkronkan penambahan/pengurangan soal dan perubahan jumlah opsi dari Paket A ke `packetB` sambil mempertahankan kunci Paket B yang masih valid (menghapus opsi yang di luar rentang baru).
2. `recalculateSheetScore` & `computeItemAnalysis` menghitung skor siswa Paket A dan Paket B secara akurat terhadap kunci masing-masing dalam satu ujian (termasuk PG, PG Kompleks, B/S, Menjodohkan, Isian Singkat, Essay) dan melaporkan `keyLabel` gabungan pada mode `ab`.
3. `validateExamDraft` memblokir penyimpanan saat `packetMode === 'ab'` dan Paket B memiliki kunci kosong (PG/PGK/B-S/Menjodohkan/Isian/Essay) dengan `err.packet === 'B'` dan pesan berawalan `[Paket B]`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/scoring.test.mjs`
Expected: FAIL (`resolveEffectiveAnswerKey is not a function`).

- [ ] **Step 3: Implement multi-packet scoring & validation in `js/scoring.js`**

- Implementasi `syncPacketBStructure(answerKey)`: menyalin struktur (panjang, `num`, `weight`, `maxScore`, `boxHeight`, `caseSensitive`) dari Paket A ke `packetB` sambil mempertahankan jawaban/rubrik Paket B yang sudah ada (memvalidasi huruf opsi terhadap `optionsCount` / `pgKompleksOptionsCount` / `menjodohkanOptionsCount`).
- Implementasi `resolveEffectiveAnswerKey(answerKey, packet)`: mengembalikan `answerKey` untuk `'A'` atau `packetMode !== 'ab'`, dan objek gabungan untuk `'B'`.
- Perbarui `recalculateSheetScore`, `computeItemAnalysis`, dan `validateExamDraft` (ekstrak helper `validateKeySet(keySet, baseKey, packetLabel)` agar validasi Paket A & B DRY tanpa duplikasi kode).
- Ekspor `resolveEffectiveAnswerKey` dan `syncPacketBStructure` pada `api`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/scoring.test.mjs`
Expected: PASS (semua tes lama & baru lulus).

---

### Task 3: Homography 3×3, Auto-Rotasi, Strip Biner 12-Bit, Bubble Absen 2-Digit & Ketajaman (`js/omr.js`)

**Files:**
- Modify: `js/omr.js:40-938`
- Test: `tests/omr.test.mjs`

**Interfaces:**
- Consumes: `answerKey` (`ljkIdMode`, `packetMode`, semua field v2)
- Produces:
  - `computeHomography(corners) -> Float64Array(9)` (unit square `[0,1]×[0,1]` → quad `{tl,tr,br,bl}`, closed-form + affine fast-path)
  - `projectHomography(H, u, v) -> { x, y }`
  - `orientFiducialCorners(corners) -> { corners: { tl, tr, br, bl }, detectedRotation: 0|90|180|270 }`
  - `encodeBinaryStrip(absenInt, packet) -> number[12]`
  - `decodeBinaryStrip(bitDarkRatios) -> { absen: number|null, packet: 'A'|'B', valid: boolean, confidence: 'ok'|'unclear' }`
  - `computeFrameSharpness(imageDataOrGray, width, height) -> number`
  - `buildUnifiedOmrLayout(configOrKey)` menyertakan `binaryStrip`, `idBubbleRows`, `packetCells`, `padYTop` (tetap identik v2 saat `ljkIdMode === 'none'` & `packetMode === 'single'`)
  - `analyzeOmrImageData` / `sampleUnifiedGridOMR` mengembalikan tambahan `detectedRotation`, `detectedAbsen`, `idConfidence`, `packet`, `packetConfidence`

- [ ] **Step 1: Write failing tests in `tests/omr.test.mjs`**

Tambahkan 5 tes komprehensif:
1. **Homography perspektif miring tajam**: render LJK sintetis dengan proyeksi trapesium perspektif (sisi atas `66%` lebar sisi bawah, fiducial TL `24×24`, lainnya `18×18`) berisi campuran `fill`, `cross`, `check` → `detectFiducialCorners` + `analyzeOmrImageData` mendeteksi 100% jawaban benar.
2. **Auto-Rotasi 90° / 180° / 270° (termasuk centang `✓`)**: putar buffer RGBA LJK sintetis (yang memuat tanda `fill`, `cross`, dan `check` `✓`) sebesar 90°, 180°, dan 270° → `analyzeOmrImageData` mengembalikan `detectedRotation` yang tepat (`270`, `180`, `90`) dan membaca seluruh jawaban termasuk centang `✓` dengan benar.
3. **Strip Biner 12-Bit + Parity Guard**: `encodeBinaryStrip(27, 'B')` & `decodeBinaryStrip` bolak-balik akurat; memindai LJK sintetis `ljkIdMode: 'binary'` (absen `27`, paket `'B'`) mengembalikan `detectedAbsen === 27`, `packet === 'B'`, `idConfidence === 'ok'`; merusak 1 bit pada gambar mengembalikan `detectedAbsen === null`, `idConfidence === 'unclear'`.
4. **Bubble No. Absen 2-Digit (`ljkIdMode: 'bubble2'`) + Paket A/B**: memindai LJK sintetis dengan puluhan=`2` (silang `×`), satuan=`9` (centang `✓`), paket=`B` (bulatan) mengembalikan `detectedAbsen === 29`, `idConfidence === 'ok'`, `packet === 'B'`, `packetConfidence === 'ok'`, serta semua jawaban soal terbaca akurat.
5. **Ketajaman Frame (`computeFrameSharpness`)**: gambar bertepi tajam menghasilkan skor jauh lebih tinggi daripada gambar polos/buram (`sharp > 25 && blurry < 8`).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/omr.test.mjs`
Expected: FAIL (`computeHomography is not a function`).

- [ ] **Step 3: Implement Homography, tangent-aligned cell sampling, auto-rotation, ID/packet decoders, and sharpness in `js/omr.js`**

- Implementasi `computeHomography(corners)` dan `projectHomography(H, u, v)` (closed-form unit square → quad + fallback affine).
- Perbarui `detectFiducialCorners(imageData)`:
  - Relaksasi cek konsistensi luas menjadi konsistensi 3 sudut terkecil (`min3 / max3 >= 0.42` dan `maxArea <= 3.2 * median3`) agar fiducial `TL` asimetris + perspektif tidak ditolak.
  - Relaksasi `wRatio` / `hRatio >= 0.55` dan slope `<= 0.30` untuk foto perspektif miring.
  - Tambah fallback pencarian blob seluruh lebar (`left <= 0.52`, `right >= 0.48`) bila pass cepat `30%/70%` tidak menemukan quad (untuk lembar terputar 90°/270° yang membawa area essay di samping).
  - Simpan `area` pada setiap sudut `{ x, y, area }` yang dikembalikan `detectFiducialCorners`.
- Implementasi `orientFiducialCorners(corners)` sesuai konvensi rotasi CSS `0 | 90 | 180 | 270`.
- Perbarui `classifyOptionCell` menerima basis tangen lokal opsional `(ux, uy, vx, vy)` (dihitung dari diferensial Homography di `(cell.u, cell.v)`): ketika dipasok, proyeksi piksel sampling menjadi `px = cx + dx * ux + dy * vx`, `py = cy + dx * uy + dy * vy` sehingga fitur arah centang (`✓`) akurat di 0°/90°/180°/270° dan pada foto miring! Tetap kompatibel mundur bila dipanggil tanpa basis tangen (`ux=1, uy=0, vx=0, vy=1`).
- Implementasi `encodeBinaryStrip(absenInt, packet)` dan `decodeBinaryStrip(bitRatios)`.
- Perluas `buildUnifiedOmrLayout(configOrKey)`:
  - Jika `ljkIdMode === 'none'` dan `packetMode === 'single'` → jalur identik v2 (`binaryStrip: null`, `idBubbleRows: []`, `packetCells: []`).
  - Jika `ljkIdMode === 'binary'` → bangun `binaryStrip` (12 sel di `v = 0.055`, `u = 0.14..0.86`, `padYTop = 0.13`).
  - Jika `ljkIdMode === 'bubble2'` → bangun `idBubbleRows` (Puluhan `0..9` di `v = 0.068`, Satuan `0..9` di `v = 0.128`) + `packetCells` (`A`, `B`) bila `packetMode === 'ab'`, dengan `padYTop = 0.185`.
  - Jika `ljkIdMode === 'none'` dan `packetMode === 'ab'` → bangun `packetCells` (`A`, `B` di `v = 0.062`), `padYTop = 0.12`.
  - Pastikan semua baris soal (baik tunggal PG maupun multi-seksi) memakai `padYTop` yang terhitung dari zona header aktif!
- Perbarui `sampleUnifiedGridOMR` memakai `computeHomography(corners)`, membaca `binaryStrip` / `idBubbleRows` / `packetCells`, lalu seluruh `layout.rows` dengan basis tangen lokal.
- Perbarui `analyzeOmrImageData` memanggil `orientFiducialCorners(detected)` sebelum sampling dan mengembalikan `detectedRotation`, `detectedAbsen`, `idConfidence`, `packet`, `packetConfidence`.
- Implementasi `computeFrameSharpness` dan ekspor semua fungsi baru pada `api`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/omr.test.mjs`
Expected: PASS (seluruh tes lama & baru lulus).

---

### Task 4: Template LJK Personalisasi Batch, Fiducial Asimetris & Laporan Multi-Paket (`js/reports.js`)

**Files:**
- Modify: `js/reports.js:1-577`
- Test: `tests/reports.test.mjs`

**Interfaces:**
- Consumes: `SIKOREKSI.omr` (`buildUnifiedOmrLayout`, `encodeBinaryStrip`), `SIKOREKSI.scoring` (`resolveEffectiveAnswerKey`, `computeItemAnalysis`), `SIKOREKSI.store` (`computeMissingRosterStudents` optional)
- Produces:
  - `buildLjkSvg(answerKey, meta)` merender fiducial TL `24×24`, strip biner `data-id-bit="0..11"`, bubble absen 2-digit `data-absen-row="tens|ones"`, dan sel Paket `data-packet-bubble="A|B"`
  - `buildReportHtml('template-ljk', stateOrExam, options)` mendukung `{ batchMode: 'single' | 'roster', packetAssign: 'A' | 'B' | 'alternate', roster }`
  - `buildGradesCsv(stateOrExam)` menyisipkan kolom `Paket` (17 kolom) hanya ketika `answerKey.packetMode === 'ab'`, mempertahankan 16 kolom untuk `packetMode === 'single'`
  - `buildReportHtml('daftar-nilai' | 'lembar-siswa', ...)` menampilkan badge Paket A/B saat `packetMode === 'ab'` dan catatan kaki siswa belum mengumpulkan bila roster tertaut

- [ ] **Step 1: Write failing tests in `tests/reports.test.mjs`**

Tambahkan 3 tes baru:
1. `buildLjkSvg` merender fiducial `tl` berukuran `24×24` vs `18×18`, strip biner 12-bit (`data-id-bit="0..11"`) sesuai `encodeBinaryStrip(12, 'B')`, serta mode `bubble2` + `packetMode: 'ab'` merender `data-absen-row="tens"` (10 sel), `data-absen-row="ones"` (10 sel), dan `data-packet-bubble="A|B"`.
2. `buildReportHtml('template-ljk', examWithRoster, { batchMode: 'roster', packetAssign: 'alternate', roster })` merender halaman per siswa lengkap dengan `.print-page-break`, nama tersanitasi (XSS di-escape), absen, dan penugasan paket selang-seling (`A`, `B`, `A`, ...).
3. `buildGradesCsv` pada ujian `packetMode: 'ab'` menghasilkan header 17 kolom berisi `Paket` setelah `Kelas`, sementara ujian `packetMode: 'single'` tetap 16 kolom identik v2; `lembar-siswa` menampilkan kunci sesuai `sheet.packet` (`A` vs `B`) dan `daftar-nilai` menampilkan catatan siswa belum mengumpulkan bila `roster` tersedia.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/reports.test.mjs`
Expected: FAIL (belum merender `data-id-bit` / batch roster / kolom Paket).

- [ ] **Step 3: Implement v3 LJK SVG, batch personalized printing & multi-packet reports in `js/reports.js`**

- Perbarui `buildLjkSvg(answerKey, meta)`:
  - Cetak fiducial `tl` sebesar `24×24` dan `tr/br/bl` sebesar `18×18`.
  - Render `layout.binaryStrip` (12 kotak `data-id-bit="0..11"`, bit `1` diisi `#000000`, bit `0` diisi `#ffffff` dengan stroke `#94a3b8`) + label ringkas `ID OMR`.
  - Render `layout.idBubbleRows` (`ABSEN PULUHAN`, `ABSEN SATUAN`, `0–9` memakai bentuk `circle`/`box` & huruf panduan `#cbd5e1`) serta `layout.packetCells` (`PAKET: A B`).
- Perbarui `buildReportHtml('template-ljk', stateOrExam, options)` mendukung cetak satuan maupun batch per siswa Roster (`batchMode: 'roster'`, `packetAssign: 'A' | 'B' | 'alternate'`), menampilkan nama/kelas/no. absen/paket pra-isi di header LJK tiap halaman.
- Perbarui `buildGradesCsv`, `daftar-nilai`, dan `lembar-siswa` untuk `packetMode === 'ab'` (`resolveEffectiveAnswerKey`) dan catatan kaki siswa belum mengumpulkan dari roster tertaut.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/reports.test.mjs`
Expected: PASS (semua tes lama & baru lulus).

---

### Task 5: Service Worker v3, Styles & HTML Scaffolding (`sw.js`, `css/styles.css`, `index.html`)

**Files:**
- Modify: `sw.js:1-15`
- Modify: `css/styles.css` (append v3 styles for Roster, Paket A/B switcher, Camera Auto-Capture overlay, Missing Roster banner, Batch LJK controls)
- Modify: `index.html` (add v3 DOM controls with accessible labels & touch targets ≥ 44px)
- Test: `tests/offline-audit.test.mjs`

**Interfaces:**
- Consumes: CSS tokens & komponen existing di `css/styles.css`
- Produces:
  - `sw.js`: `CACHE_NAME = 'sikoreksi-v3'`
  - DOM IDs baru untuk Task 6:
    - Roster: `subtab-exams`, `subtab-rosters`, `roster-manager-view`, `roster-list-grid`, `roster-editor-card`, `roster-class-name`, `roster-paste-input`, `btn-parse-roster-paste`, `roster-students-tbody`, `btn-save-roster`, `exam-roster-select`
    - Multi-Paket & ID LJK: `cfg-ljk-id-mode`, `cfg-packet-mode`, `packet-editor-bar`, `btn-edit-packet-a`, `btn-edit-packet-b`, `btn-copy-packet-a-to-b`
    - Kamera Auto-Capture: `camera-overlay`, `cfg-camera-autocapture`, `camera-lock-status`
    - Pemeriksaan: `rev-student-packet`, `rev-id-status-badge`, `rev-rotation-badge`
    - Missing Roster & Batch LJK: `dash-missing-box`, `dash-missing-list`, `grades-missing-box`, `grades-missing-list`, `report-ljk-controls`, `report-ljk-batch-mode`, `report-ljk-packet-assign`

- [ ] **Step 1: Write failing offline/wiring test in `tests/offline-audit.test.mjs`**

Perbarui ekspektasi cache SW dari `'sikoreksi-v2'` menjadi `'sikoreksi-v3'` dan tambahkan tes `SIKOREKSI v3 Phase 1 features (Roster, Auto-ID LJK, Homography/Auto-Capture, Paket A/B, SW v3) are wired` yang memeriksa `CACHE_NAME = 'sikoreksi-v3'`, keberadaan seluruh DOM ID Fase 1 di `index.html`, referensi fungsi baru di `js/app.js` (`parseRosterText`, `computeHomography`, `computeFrameSharpness`, `resolveEffectiveAnswerKey`), serta zero external URLs.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/offline-audit.test.mjs`
Expected: FAIL (`CACHE_NAME` masih `sikoreksi-v2` & DOM ID baru belum ada).

- [ ] **Step 3: Update `sw.js`, `css/styles.css`, and `index.html`**

- Naikkan `CACHE_NAME = 'sikoreksi-v3'` di `sw.js`.
- Tambahkan markup terstruktur & aksesibel di `index.html` untuk semua kontrol Fase 1 (Roster sub-tab di `tab-data-ujian`, `exam-roster-select` di form identitas, `cfg-ljk-id-mode`, `cfg-packet-mode` & switcher Paket A/B di `tab-kunci-jawaban`, `<canvas id="camera-overlay">` + toggle Auto-Jepret di `tab-scan-jawaban`, selector Paket & badge ID/Rotasi di `tab-pemeriksaan`, banner siswa belum mengumpulkan di `tab-dashboard` & `tab-hasil-nilai`, dan kontrol cetak Batch LJK di `tab-laporan`).
- Tambahkan gaya responsif mobile-first di `css/styles.css` (overlay canvas kamera, pill status kunci sudut, switcher Paket A/B, tabel roster, kartu siswa belum mengumpulkan).

- [ ] **Step 4: Run syntax/audit check**

Run: `node --check sw.js`
Expected: exit code `0` (tes `offline-audit.test.mjs` akan hijau penuh setelah `js/app.js` dihubungkan di Task 6).

---

### Task 6: Orkestrasi UI Lengkap, Roster, Paket A/B & Kamera Auto-Capture (`js/app.js`)

**Files:**
- Modify: `js/app.js`
- Test: `tests/offline-audit.test.mjs`, full `node --test tests/*.test.mjs`, HTTP smoke test 14/14

**Interfaces:**
- Consumes: semua API baru dari `store.js`, `scoring.js`, `omr.js`, `reports.js`, dan DOM IDs dari Task 5
- Produces: alur end-to-end lengkap di browser (Roster CRUD & Excel paste, auto-match absen → Roster saat scan, auto-rotasi preview, Kamera Auto-Capture real-time + Web Audio beep, editor Paket A/B + salin Paket A + lompat validasi Paket B, kalibrasi Homography 4 sudut, cetak Batch LJK personalisasi, serta indikator siswa belum mengumpulkan)

- [ ] **Step 1: Wire Roster Manager, Exam-Roster linking & Missing Students UI in `js/app.js`**

- Sub-tab switching `Ujian & Draf` ↔ `Daftar Siswa (Roster Kelas)`.
- CRUD Roster: tambah/edit/hapus roster, `parseRosterText` dari `#roster-paste-input`, tambah/hapus baris siswa individual, simpan otomatis ke `appState.rosters`.
- Dropdown `#exam-roster-select` di form Identitas Ujian (dan tampilkan info roster di Halaman Detail Ujian).
- Render panel `#dash-missing-box` dan `#grades-missing-box` memakai `store.computeMissingRosterStudents(roster, exam.sheets)`.

- [ ] **Step 2: Wire `ljkIdMode`, `packetMode` & Paket A/B Editor + Live LJK Preview in `js/app.js`**

- Hubungkan `#cfg-ljk-id-mode` dan `#cfg-packet-mode` ke `draftAnswerKey`, panggil `scoring.syncPacketBStructure(draftAnswerKey)` saat mode `'ab'` diaktifkan atau struktur soal berubah.
- Tambah state `activeKeyPacket = 'A' | 'B'`, switcher `#btn-edit-packet-a` / `#btn-edit-packet-b`, dan tombol `#btn-copy-packet-a-to-b` (salin kunci/rubrik Paket A ke B).
- Pastikan semua editor 6 tipe soal membaca & menulis ke paket aktif (`activeKeyPacket === 'B' ? draftAnswerKey.packetB : draftAnswerKey`), sementara jumlah soal, bobot, maxScore, dan boxHeight tetap tersinkronisasi antara Paket A & B.
- Pada klik tautan validasi error yang punya `err.packet === 'B'`, otomatis pindah ke Paket B sebelum berpindah sub-tab & memfokuskan kolom.
- Perbarui Pratinjau LJK Live agar menampilkan contoh strip biner (mis. `absen: 1, packet: activeKeyPacket`), bubble absen 2-digit, dan sel Paket A/B secara real-time.

- [ ] **Step 3: Wire Auto-Rotation, Auto-ID Roster Match, Homography Calibration & Camera Auto-Capture in `js/app.js`**

- Pada `runOmrOnSheet` & `applyCalibrationAndRescan`: simpan `detectedRotation`, `detectedAbsen`, `idConfidence`, `packet`, `packetConfidence`; bila `idConfidence === 'ok'` dan `detectedAbsen` cocok dengan siswa di roster tertaut (`store.matchStudentByAbsen`), isi otomatis `studentName`, `studentNumber`, `studentClass`, `rosterStudentId`!
- Di tab **Pemeriksaan**: terapkan `detectedRotation` sebagai rotasi awal gambar pratinjau (`reviewRotation = sheet.detectedRotation || 0`), tampilkan badge rotasi & badge status ID, hubungkan dropdown `#rev-student-packet` (`A`/`B`) ke `sheet.packet` + `recalculateSheetScore` + re-render kunci aktif sesuai paket siswa!
- Di **Modal Kalibrasi 4 Sudut**: ganti `bilinear` dengan `omr.computeHomography` / `omr.projectHomography` dan gambar overlay titik sampling untuk `binaryStrip`, `idBubbleRows`, `packetCells`, serta seluruh `layout.rows`.
- Di **Kamera HP (`startCamera` / `stopCamera`)**:
  - Jalankan loop analisis non-blocking tiap `250ms` (downsample ke canvas kerja max lebar `480px`), panggil `omr.detectFiducialCorners` dan `omr.computeFrameSharpness`.
  - Gambar poligon 4 sudut + status pada `#camera-overlay`.
  - Ketika `#cfg-camera-autocapture` aktif, 4 sudut stabil (`maxDelta < 14px` selama 3 frame berturut-turut), ketajaman `>= 18`, dan melewati cooldown `2500ms` → bunyikan bip halus via Web Audio API (`AudioContext` oscillator 880Hz 90ms, graceful no-op bila diblokir) dan panggil `capturePhotoFromCamera()` otomatis!
  - Pastikan interval/RAF loop selalu dibersihkan tuntas di `stopCamera()`.
- Di tab **Laporan & Ekspor**: tampilkan `#report-ljk-controls` saat `currentReportType === 'template-ljk'`, meneruskan `{ batchMode, packetAssign, roster }` ke `reports.buildReportHtml('template-ljk', ...)`.

- [ ] **Step 4: Run full verification suite**

Run:
1. `node --check` pada seluruh 9 berkas JS (`sw.js` + `js/*.js`)
2. `node --test tests/*.test.mjs`
3. Python HTTP smoke test untuk seluruh 14 aset (`200 OK`)

Expected: 9/9 JS valid, semua unit & offline-audit tests PASS (0 fail), 14/14 aset HTTP `200 OK`.
