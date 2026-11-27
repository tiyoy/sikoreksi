# SIKOREKSI v3 — Fase 3 Design Specification
**Ekspor Excel `.xlsx` Multi-Sheet / CSV Indonesia / Salin e-Rapor, Penghemat Penyimpanan, Kolaborasi MGMP per 1 Ujian, Dark Mode & Penyelesaian Catatan Minor**

- **Tanggal:** 2026-11-27
- **Status:** Draft untuk tinjauan pengguna
- **Cakupan:** Fase 3 (penutup roadmap SIKOREKSI v3) + pembaruan akhir galeri screenshot & `README.md`
- **Prinsip Non-Negosiabel:** 100% Vanilla JavaScript, 0 dependensi eksternal, 0 CDN, 0 API key, 0 akun, kompatibel `file://` (`<script defer>`), mobile-first (`>= 44px`), PWA offline (`sw.js`), dan kompatibel mundur penuh dengan cadangan JSON `v1`, `v2`, dan `v3`.

---

## 1. Tujuan & Kriteria Keberhasilan

1. **Ekspor Siap Pakai Ekosistem Guru Indonesia (100% Offline):**
   - **Unduh Excel Asli `.xlsx` Multi-Sheet (`js/xlsx.js`):** Workbook OpenXML valid (ZIP Store + CRC32 murni JS) berisi 3 sheet (*Daftar Nilai*, *Analisis Butir*, *Ketuntasan TP-KD*) dengan tipe angka numerik asli, header tebal, lebar kolom otomatis, XML escaping, dan proteksi *formula injection*.
   - **Pemisah CSV Indonesia (`;` vs `,`):** Mendukung pemilih `;` (Excel locale Indonesia) dan `,` (standar internasional) dengan UTF-8 BOM dan *formula guard*.
   - **Salin Nilai Cepat (Opsi A):** Dua tombol sekali klik di tab **Hasil Nilai** & **Laporan** — **Salin Kolom Nilai (e-Rapor)** (1 kolom angka nilai berurutan sesuai tampilan aktif) dan **Salin Tabel (Excel/Sheets)** (`No/NISN`, `Nama Siswa`, [`Paket`], `Nilai Akhir` bertab).
2. **Penghemat Penyimpanan Foto Terverifikasi (*Storage Saver*):**
   - Menampilkan ukuran dan jumlah lampiran foto/PDF milik lembar yang sudah diverifikasi vs belum diverifikasi, serta tombol **Bersihkan Foto Lembar Terverifikasi** yang hanya menghapus `imageData`/`pdfDataUrl` lembar `verified === true` tanpa mengubah jawaban, skor, atau nilai.
3. **Ekspor & Impor per 1 Ujian (Berbagi MGMP):**
   - Mengekspor 1 ujian ke berkas `.json` paket (default *Template & Kunci MGMP saja* tanpa jawaban siswa, atau opsi *Lengkap Beserta Nilai Siswa*), serta mengimpor paket tersebut sebagai ujian baru tanpa menimpa ujian lain.
4. **Dark Mode (Mode Gelap) Persisten:**
   - Toggle tema **Terang / Gelap** (`SIKOREKSI_THEME` di `localStorage`, menghormati `prefers-color-scheme: dark`), memperbarui seluruh komponen CSS & grafik Canvas `js/chart.js`, menjaga pratinjau dokumen cetak tetap berlatar kertas putih, dan memaksa tema terang pada `@media print`.
5. **Pemberesan 100% Catatan Minor Fase 1 & Fase 2** (seluruh 10 poin tercatat di ledger Fase 1 & Fase 2).
6. **Pembaruan Dokumentasi:** Memperbarui screenshot fitur terbaru (termasuk Analisis Psikometri, Mode Pemeriksaan Cepat, & Dark Mode) serta `README.md` setelah semua pengujian & review lulus.

---

## 2. Modul Baru: Generator Excel `.xlsx` Murni Offline (`js/xlsx.js`)

Didaftarkan di `index.html` (`<script defer src="./js/xlsx.js"></script>` setelah `reports.js` agar `SIKOREKSI.scoring` & `SIKOREKSI.reports` sudah tersedia) dan di `sw.js` (`PRECACHE_ASSETS`). Diekspor ke `window.SIKOREKSI.xlsx` dan `module.exports`.

### 2.1 Primitif Biner & XML
- `crc32(bytes: Uint8Array) -> number`: CRC32 IEEE-802.3 standar (`0xEDB88320`, unsigned `>>> 0`).
- `utf8Bytes(str: string) -> Uint8Array`: menggunakan `TextEncoder` bila tersedia dengan fallback encoder UTF-8 murni.
- `buildZipArchive(entries: Array<{ name: string, data: Uint8Array }>) -> Uint8Array`:
  - Format ZIP standar (compression method `0` / Store, version needed `20`, flag UTF-8 `0x0800`, signature lokal `0x04034b50`, central directory `0x02014b50`, EOCD `0x06054b50`).
- `escapeXml(value: unknown) -> string`: menghapus karakter kontrol ilegal XML 1.0 (`[\u0000-\u0008\u000B\u000C\u000E-\u001F]`) dan meng-escape `& < > " '`.
- `guardSpreadsheetFormula(str: string) -> string`: sama dengan CSV (`/^[\t\r ]*[=+@]|^[\t\r ]*-(?!$)|^[\t\r]/` diawali `'`).
- `sanitizeSheetName(name: string, usedLowerSet: Set<string>) -> string`: menghapus karakter terlarang Excel `[:\\/?*\[\]]`, memotong maks 31 karakter, memberi fallback `'Sheet'`, dan mendeduplikasi jika nama kembar.
- `colIndexToLetter(idx: number) -> string`: `0 -> 'A'`, `25 -> 'Z'`, `26 -> 'AA'`.

### 2.2 Pembangun Workbook & 3 Sheet Ujian
- `buildWorkbookBytes(sheets: Array<{ name: string, rows: Array<Array<string | number | boolean | null>> }>) -> Uint8Array`:
  - Membentuk struktur lengkap OOXML valid:
    - `[Content_Types].xml`
    - `_rels/.rels`
    - `xl/workbook.xml`
    - `xl/_rels/workbook.xml.rels`
    - `xl/styles.xml` (style `0` standar; style `1` font tebal + fill abu-biru `#E2E8F0` untuk baris header `row 1`)
    - `xl/worksheets/sheet1.xml` s.d. `sheetN.xml`
  - Nilai `typeof v === 'number' && Number.isFinite(v)` ditulis sebagai sel numerik `<c r="..."><v>...</v></c>`.
  - Nilai string ditulis sebagai `<c r="..." t="inlineStr"><is><t xml:space="preserve">...</t></is></c>` setelah melalui `guardSpreadsheetFormula` dan `escapeXml`.
  - Lebar kolom `<cols>` dihitung otomatis dari panjang konten maksimum tiap kolom, dijepit pada rentang `[10, 44]`.
- `buildExamWorkbookBytes(stateOrExam, options?: { packetFilter?: 'ALL' | 'A' | 'B' }) -> Uint8Array`:
  - Mengambil ujian aktif, skor terverifikasi, dan hasil `scoring.computeItemAnalysis(sheets, answerKey, { packetFilter })`.
  - Menghasilkan 3 worksheet:
    1. **`Daftar Nilai`**: kolom lengkap 16/17 kolom (dengan `Paket` bila `packetMode === 'ab'`), nilai numerik asli untuk seluruh skor & nilai akhir, plus baris ringkasan `Rata-Rata Kelas` di akhir bila ada siswa terverifikasi.
    2. **`Analisis Butir`**: `Butir Soal | TP / KD | Kunci | Benar | Salah | % Benar | Kesukaran | Daya Pembeda (D) | Kategori D | Distribusi Pengecoh`.
    3. **`Ketuntasan TP-KD`**: `TP / KD | Butir Soal | Jml Soal | Rata-Rata (%) | Tuntas KKTP | % Tuntas | Status` (atau 1 baris informasi `"Belum ada soal bertag TP/KD."` bila kosong).

---

## 3. Perluasan Ekspor CSV Indonesia & Salin e-Rapor (`js/reports.js`)

- `escapeCsvCell(value, delimiter)`: menambahkan parameter opsional `delimiter` (default `','`); mengutip sel bila mengandung `"`, `\r`, `\n`, atau `delimiter` aktif.
- `buildGradesCsv(stateOrExam, options?: { delimiter?: ',' | ';' })`:
  - `delimiter = (options && options.delimiter === ';') ? ';' : ','` (kompatibel mundur 100%).
  - Memastikan seluruh baris di-join dengan `delimiter` dan tetap diawali `\uFEFF` (UTF-8 BOM).
- `buildClipboardGradesText(sheets, mode, options)`:
  - `mode`: `'grades-only'` atau `'full-tsv'`.
  - `options`: `{ decimalComma?: boolean, isMultiPacket?: boolean }` (default `decimalComma: false`, `isMultiPacket: false`).
  - Memfilter hanya `sheets` valid (tanpa mengubah urutan array yang diteruskan dari tampilan Hasil Nilai yang sedang terurut/tersaring!).
  - **`grades-only`**: 1 angka `finalGrade.toFixed(1)` per baris (mengubah `.` → `,` bila `decimalComma: true`).
  - **`full-tsv`**: per baris `No/NISN\tNama Siswa[\tPaket]\tNilaiAkhir`, setiap field teks dibersihkan dari `\t\r\n` menjadi spasi dan dijaga oleh `guardSpreadsheetFormula`.
- **Null-guard `s.stats` (Perbaikan Minor Fase 2 #2):** `buildReportHtml('analisis-soal', ...)` menggunakan `Number((s.stats && s.stats.finalGrade) || 0).toFixed(1)` pada daftar remedial & pengayaan.

---

## 4. Penghemat Penyimpanan & Ekspor/Impor per 1 Ujian MGMP (`js/store.js`)

### 4.1 Storage Saver
- `computeAttachmentStats(state)`:
  - Iterasi semua ujian & lembar; menghitung `verifiedCount`, `verifiedBytes`, `unverifiedCount`, `unverifiedBytes`, `totalCount`, `totalBytes` berdasarkan jumlah karakter string `imageData` + `pdfDataUrl` yang non-null.
- `pruneVerifiedAttachments(state, targetExamId?)`:
  - Menghapus (`null`) `imageData` dan `pdfDataUrl` hanya pada lembar yang `s.verified === true` (dan cocok `targetExamId` jika diberikan).
  - Mengembalikan `{ prunedCount, freedBytes }` tanpa mengubah jawaban, `stats`, atau status `verified`.

### 4.2 Ekspor & Impor Paket 1 Ujian (MGMP)
- `exportSingleExamPackage(exam, options?: { includeSheets?: boolean })`:
  - Memvalidasi & menormalisasi salinan dalam (*deep clone*) ujian lewat `normalizeSingleExam`.
  - Jika `!(options && options.includeSheets)` (default `false`): mengosongkan `sheets = []` dan `rosterId = null` (Template & Kunci MGMP bersih tanpa data pribadi siswa).
  - Mengembalikan `{ format: 'sikoreksi-exam-package', schemaVersion: SCHEMA_VERSION, exportedAt: ISOString, includeSheets: Boolean, exam: cloned }`.
- `importSingleExamPackage(raw, existingRosters?)`:
  - Menerima:
    1. Paket resmi `{ format: 'sikoreksi-exam-package', exam: {...} }`,
    2. Objek ujian tunggal `{ examInfo, answerKey, sheets }`, atau
    3. File backup v2/v3 `{ exams: [...] }` (mengambil ujian aktif / pertama).
  - Menormalisasi lewat `normalizeSingleExam`, menetapkan `id` baru yang unik (`newExamId('exam_imp')`), hanya mempertahankan `rosterId` jika ada di `existingRosters` (selain itu `null`), dan mengembalikan `{ exam, sheetsCount: exam.sheets.length }` (atau `null` bila format tidak valid).

---

## 5. Dark Mode, Grafik Canvas & Print Guard (`css/styles.css`, `js/icons.js`, `js/chart.js`, `index.html`, `js/app.js`)

- **Ikon baru (`js/icons.js`):** Menambahkan `sun`, `moon`, `spreadsheet`, dan `share`.
- **Persistensi Tema (`js/app.js`):**
  - Konstanta `THEME_STORAGE_KEY = 'SIKOREKSI_THEME'`.
  - `resolveInitialTheme()`: cek `localStorage.getItem('SIKOREKSI_THEME')`; jika `'dark'` atau `'light'` gunakan itu; jika tidak, cek `window.matchMedia('(prefers-color-scheme: dark)').matches`.
  - `applyTheme(theme, persist)`: menyetel `document.documentElement.dataset.theme = theme`, memperbarui teks/ikon tombol toggle (`#btn-theme-toggle-sidebar`, `#btn-theme-toggle-mobile`, `#btn-theme-toggle-settings`), dan memanggil ulang `updateDashboard()` agar grafik Canvas tergambar ulang dengan palet tema aktif.
- **CSS (`css/styles.css`):**
  - Blok `[data-theme="dark"]` menyetel permukaan gelap yang nyaman dibaca (`--bg-page: #0b1220`, `--bg-surface: #111b2e`, `--text-main: #f1f5f9`, `--text-muted: #94a3b8`, `--border-color: #263449`) serta penyesuaian kartu, input, tabel, modal, chip, badge, dan bar pemeriksaan cepat.
  - Kontainer dokumen cetak (`.report-doc`, `.report-ljk`, `.live-ljk-viewport .report-doc`) tetap menggunakan latar putih `#ffffff` dan teks gelap `#0f172a` agar pratinjau kertas & LJK akurat.
  - `@media print` secara eksplisit memaksa warna terang (`background: #ffffff !important; color: #0f172a !important`) walau aplikasi sedang di Dark Mode.
- **Canvas Chart (`js/chart.js`):**
  - `drawChart` mendeteksi tema gelap (`document.documentElement && document.documentElement.dataset.theme === 'dark'`) dan mengganti warna garis grid (`#334155`/`#1e293b`), label sumbu (`#cbd5e1`), angka batang (`#f8fafc`), hover highlight (`rgba(255,255,255,0.06)`), serta tooltip (`#f8fafc` bg / `#0f172a` teks).

---

## 6. Pemberesan Seluruh Catatan Minor Fase 1 & Fase 2

### 6.1 Catatan Minor Fase 1
1. **Badge `Paket A/B` di Hasil Nilai (`index.html`, `js/app.js`):** Menampilkan lencana `Paket A` / `Paket B` di samping nama siswa pada tabel desktop `#grades-table-body` dan kartu mobile `#grades-mobile-list` ketika `exam.answerKey.packetMode === 'ab'`.
2. **Kalibrasi OMR untuk Ujian ID/Paket-Only (`js/app.js`):** `openCalibrationModal` membolehkan modal terbuka selama `layout.rows.length > 0 || layout.binaryStrip || (layout.idBubbleRows && layout.idBubbleRows.length > 0) || (layout.packetCells && layout.packetCells.length > 0)`.
3. **Tombol Manual `Putar 90°` (`js/app.js`):** Menambahkan guard `isRotatingReviewImage` agar klik ganda cepat tidak saling menimpa, dan mereset `sheet.detectedRotation = 0` serta menyembunyikan `#rev-rotation-badge` setelah rotasi manual selesai.
4. **Proteksi Data Paket B & Konfirmasi Tempel Roster (`js/app.js`):**
   - Menyimpan `stashedPacketB` dalam memori selama sesi editor kunci bila guru beralih `ab` → `single` → `ab` sebelum menyimpan.
   - Saat menekan **Urai & Masukkan ke Tabel** pada editor Roster sementara `draftRosterStudents.length > 0`, meminta konfirmasi lewat `showConfirmModal` sebelum menimpa daftar siswa yang sudah ada di tabel.
5. **Target Sentuh & Teks Restore (`css/styles.css`, `index.html`):**
   - `.roster-row-input` dan `.tp-tag-input` menggunakan `min-height: 44px`.
   - Teks Restore JSON di `index.html` diperbarui menjadi `(mendukung format v1, v2, maupun v3)`.

### 6.2 Catatan Minor Fase 2
6. **Sinkronisasi Dropdown & Empty State di `rev-filter-unverified` (`js/app.js`, `index.html`):**
   - `stepReviewStudent` dan `select-student-review` `change` memanggil `populateReviewSelector()` bila `reviewOnlyUnverified` aktif sehingga lembar yang baru diverifikasi tidak tertinggal di dropdown saat berpindah ke siswa berikutnya.
   - Saat `reviewOnlyUnverified` aktif dan seluruh lembar sudah terverifikasi, `#review-empty-state` menampilkan judul & pesan kontekstual (*"Semua Lembar Sudah Diverifikasi"* + tombol nonaktifkan filter) alih-alih menyuruh unggah ulang di tab Scan.
7. **Null-Guard `s.stats` (`js/reports.js`, `js/app.js`):** `renderItemAnalysis()` dan `buildReportHtml('analisis-soal', ...)` memakai `Number((s.stats && s.stats.finalGrade) || 0)` agar tidak melempar `TypeError` pada objek lembar tanpa `stats`.
8. **Normalisasi `-0` (`js/scoring.js`):** Di `computeDiscrimination`, `const rawIdx = Number((upperMean - lowerMean).toFixed(2)); const index = Object.is(rawIdx, -0) ? 0 : rawIdx;` sehingga tidak pernah muncul `"-0.00"`.
9. **Reset `analysisPacketFilter` (`js/app.js`):** `setActiveExamById`, `applySampleData`, `restoreDataJSON`, dan `confirmResetAllData` mereset `analysisPacketFilter = 'ALL'`.
10. **Copy Essay-Only & Trim `cleanTpTag` (`js/app.js`, `js/scoring.js`):**
    - `#analysis-revision-desc` membedakan `analysis.items.length === 0` (`"Tidak ada butir soal objektif untuk dianalisis"`) vs `analysis.sampleSize < 4` (`"Butuh minimal 4 siswa terverifikasi"`).
    - `cleanTpTag` memanggil `.trim().replace(/\s+/g, ' ').slice(0, 80).trim()` sehingga tidak menyisakan spasi di ujung batas 80 karakter.

---

## 7. Pembaruan UI, Service Worker & Dokumentasi

- **ID DOM Baru di `index.html`:**
  - Tema: `btn-theme-toggle-sidebar`, `btn-theme-toggle-mobile`, `btn-theme-toggle-settings`.
  - Hasil Nilai (Salin e-Rapor Opsi A): `btn-copy-grades-only`, `btn-copy-grades-tsv`, `cfg-clipboard-decimal-comma`.
  - Laporan (Excel `.xlsx` + CSV `;`/`,` + Salin): `btn-export-xlsx`, `cfg-csv-delimiter`, `btn-report-copy-grades`, `btn-report-copy-tsv`.
  - Daftar Ujian & Detail (Kolaborasi MGMP): `btn-import-exam-pkg`, `import-exam-pkg-input`, `btn-detail-export-template`, `btn-detail-export-full`.
  - Pengaturan (Storage Saver): `set-attachment-usage`, `btn-prune-verified-attachments`.
  - Pemeriksaan Empty State: `review-empty-title`, `review-empty-desc`, `btn-disable-unverified-filter`.
- **Service Worker (`sw.js`):** `CACHE_NAME = 'sikoreksi-v3.3'`, menambahkan `'./js/xlsx.js'` ke `PRECACHE_ASSETS`.
- **Dokumentasi & Screenshot:** Setelah seluruh kode Fase 3 lulus unit test, audit offline, HTTP smoke test, dan tinjauan independen, perbarui skrip screenshot untuk menangkap fitur baru (Analisis Psikometri, Mode Pemeriksaan Cepat, Dark Mode, Laporan `.xlsx`/CSV/MGMP) dan perbarui `README.md`.

---

## 8. Strategi Pengujian (TDD)

1. **`tests/xlsx.test.mjs` (Baru):**
   - Memverifikasi `crc32`, `buildZipArchive`, `buildWorkbookBytes`, dan `buildExamWorkbookBytes` menghasilkan arsip ZIP valid (bisa diekstrak oleh Python `zipfile` + diparsing oleh `xml.etree.ElementTree`), memiliki 3 worksheet (`Daftar Nilai`, `Analisis Butir`, `Ketuntasan TP-KD`), menulis nilai sebagai tipe numerik, meng-escape XML & karakter kontrol ilegal, melindungi *formula injection*, dan menangani ujian tanpa tag TP / multi-paket A/B.
2. **`tests/reports.test.mjs`:**
   - CSV dengan `delimiter: ';'` (termasuk escaping sel yang mengandung `;`), backward compatibility default `','`, `buildClipboardGradesText` untuk mode `'grades-only'` (titik & koma desimal) dan `'full-tsv'` (dengan formula guard & sanitasi tab/newline), serta null-guard `s.stats` di `analisis-soal`.
3. **`tests/store.test.mjs`:**
   - `computeAttachmentStats`, `pruneVerifiedAttachments` (menghapus foto lembar terverifikasi saja, mempertahankan skor & foto lembar belum terverifikasi), `exportSingleExamPackage` (template MGMP vs full), dan `importSingleExamPackage` (ID unik, `rosterId` asing dibersihkan, dukungan paket/ujian tunggal/backup lama, tolak input tidak valid).
4. **`tests/scoring.test.mjs`:**
   - `cleanTpTag` tidak menyisakan spasi akhir pada batas 80 karakter, dan `computeDiscrimination` tidak pernah menghasilkan `-0` (`Object.is(index, -0) === false`).
5. **`tests/offline-audit.test.mjs`:**
   - Memverifikasi `js/xlsx.js` masuk `PROD_FILES`, dimuat via `<script defer src="./js/xlsx.js">`, masuk precache `sw.js` (`sikoreksi-v3.3`), 0 CDN/API eksternal, seluruh ID DOM Fase 3 & aturan Dark Mode / `@media print` terpasang, dan seluruh perbaikan minor Fase 1 & 2 terverifikasi.
