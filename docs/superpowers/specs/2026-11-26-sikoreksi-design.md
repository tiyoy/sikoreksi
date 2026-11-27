# Spesifikasi Desain: SIKOREKSI

**Tanggal:** 2026-11-26  
**Status:** Menunggu review pengguna  
**Referensi Fungsional:** Klon lengkap fitur `SIPERIKSA` (`https://muhwattimena84-art.github.io/Pemeriksaan-Hasil-Ulangan-WEB/`) dengan penamaan baru **SIKOREKSI**

---

## 1. Tujuan, Pengguna, dan Batasan

**SIKOREKSI** (*Aplikasi Pemeriksaan Hasil Ulangan Siswa Berbasis Kertas*) adalah aplikasi web lokal bagi guru untuk mengelola identitas ujian, menyusun kunci jawaban pilihan ganda dan esai, memindai/mengunggah lembar jawaban siswa, melakukan koreksi dan verifikasi guru, melihat statistik nilai dan analisis butir soal, serta mencetak/mengekspor laporan evaluasi.

### Batasan Wajib
1. **Vanilla JavaScript Murni**: Tanpa framework JS/CSS (tanpa Tailwind, React, Vue, jQuery, dll.).
2. **Zero Dependency**: Tidak memuat library atau aset dari CDN/internet (menghapus Tailwind CDN, FontAwesome CDN, Google Fonts, Chart.js, PDF.js, dan Gemini API). Pengujian otomatis hanya memakai runner bawaan Node.js (`node:test`).
3. **Tanpa Akun & Tanpa API Key**: Seluruh proses berjalan 100% di sisi klien (*on-device*), tanpa login dan tanpa layanan eksternal.
4. **Mobile-First**: Dirancang mulai dari layar ponsel (`360px+`) dengan target sentuh ≥ `44×44px`, jarak antar kontrol ≥ `8px`, `safe-area-inset`, dan bebas gulir horizontal, lalu beradaptasi rapi ke tablet dan desktop (`768px+`, `1024px+`).
5. **Bekerja Offline Penuh**:
   - Berjalan langsung saat dibuka dari berkas lokal (`file://`) tanpa error CORS ES Module.
   - Berjalan sebagai PWA *offline-first* (Service Worker *cache-first* + `manifest.webmanifest`) saat diakses melalui HTTP/HTTPS agar dapat dipasang di layar utama HP.

---

## 2. Arsitektur Berkas dan Modul

```text
sikoreksi/
├── index.html                    # Dokumen HTML5 semantik (9 tab, modal, print area)
├── manifest.webmanifest          # Konfigurasi PWA offline
├── sw.js                         # Service Worker cache-first (aktif hanya non-file://)
├── assets/
│   └── icon.svg                  # Ikon vektor aplikasi SIKOREKSI
├── css/
│   └── styles.css                # CSS mobile-first murni, design tokens, @media print
├── js/
│   ├── icons.js                  # Peta ikon SVG inline konsisten (stroke 2px)
│   ├── store.js                  # State utama, IndexedDB ('SIKOREKSI_DB') + fallback localStorage
│   ├── scoring.js                # Perhitungan nilai, KKTP, statistik kelas, analisis soal, & skor rekomendasi esai lokal
│   ├── omr.js                    # Mesin OMR Canvas 2D lokal (fiducial otomatis + kalibrasi 4 sudut)
│   ├── pdf-extract.js            # Ekstraktor gambar halaman scan (JPEG) dari PDF murni berbasis Uint8Array
│   ├── chart.js                  # Grafik batang distribusi nilai HiDPI Canvas 2D murni
│   ├── reports.js                # Generator HTML laporan cetak (4 jenis) & ekspor CSV (UTF-8 BOM)
│   └── app.js                    # Pengendali UI, navigasi mobile-first, kamera, antrean, verifikasi, backup/restore
└── tests/
    ├── scoring.test.mjs          # Unit test rumus nilai, statistik, analisis soal, & rubrik esai
    ├── omr.test.mjs              # Unit test deteksi fiducial & pembacaan bulatan OMR
    ├── pdf-extract.test.mjs      # Unit test ekstraktor JPEG PDF scan & fallback
    └── reports.test.mjs          # Unit test escaping HTML/CSV, CSV BOM, & 4 tipe laporan
```

### Pola Muat Skrip (Kompatibel `file://` dan `node:test`)
- Di browser, seluruh skrip dimuat sebagai classic `<script defer>` berurutan dan menempelkan API publiknya ke satu namespace global `window.SIKOREKSI`.
- Modul logika murni (`scoring.js`, `omr.js`, `pdf-extract.js`, `reports.js`) juga mengekspor via `if (typeof module !== 'undefined' && module.exports)` sehingga dapat diuji langsung oleh `node --test` tanpa bundler atau transpiler.

---

## 3. Model Data dan Penyimpanan Lokal (`js/store.js`)

### Struktur `appState`
```js
{
  examInfo: {
    school: '',
    teacher: '',
    subject: '',
    className: '',
    semester: 'Ganjil',             // 'Ganjil' | 'Genap'
    year: '2026/2027',
    type: 'Penilaian Harian (PH)',  // 5 opsi persis web asli
    studentsCount: 32,
    date: 'YYYY-MM-DD'
  },
  answerKey: {
    pgCount: 10,                    // 0..100
    essayCount: 2,                  // 0..20
    optionsCount: 5,                // 4 (A-D) | 5 (A-E)
    kktp: 75,                       // 0..100
    pgKeys: [],                     // [{ num: 1, key: 'A', weight: 1 }]
    essayKeys: []                   // [{ num: 1, rubric: '', maxScore: 10 }]
  },
  sheets: [
    // {
    //   id: string,
    //   fileName: string,
    //   imageData: string | null,       // JPEG DataURL terkompresi
    //   pdfDataUrl: string | null,      // Opsional jika PDF non-raster
    //   processed: boolean,
    //   verified: boolean,
    //   omrMode: 'auto' | 'calibrated' | 'manual',
    //   omrCorners: { tl, tr, br, bl } | null,
    //   studentName: string,
    //   studentNumber: string,
    //   studentClass: string,
    //   pgAnswers: string[],            // '' | 'A'..'E'
    //   pgFlags: string[],              // 'ok' | 'unclear' | 'double' | 'empty'
    //   essayAnswers: string[],
    //   essayScores: number[],
    //   essayAiNotes: string[],
    //   stats: { correct, wrong, empty, pgScore, essayScore, totalScore, maxScore, finalGrade }
    // }
  ],
  currentReportType: 'daftar-nilai' // 'daftar-nilai' | 'analisis-soal' | 'lembar-siswa' | 'template-ljk'
}
```

### Strategi Persistensi
- **Utama**: IndexedDB (`SIKOREKSI_DB`, versi `1`, object store `appData`, key `'currentState'`).
- **Fallback**: Bila IndexedDB gagal dibuka (misalnya mode penyamaran/pembatasan browser), otomatis jatuh ke `localStorage` (`SIKOREKSI_STATE_FALLBACK`) dengan penyimpanan metadata/data teks dan peringatan jelas bila kuota penuh.
- **Kompresi Gambar**: Foto yang diunggah atau dijepret kamera dikecilkan proporsional (sisi terpanjang maks `1600px`, JPEG kualitas `0.82`) sebelum disimpan agar puluhan lembar tetap muat nyaman di penyimpanan lokal HP.
- **Sinkronisasi Kunci Jawaban**: Ketika guru menyimpan perubahan jumlah soal PG/Essay, seluruh `sheets` otomatis disinkronkan panjang array jawaban/skornya dan dihitung ulang lewat `recalculateSheetScore`.

---

## 4. Rincian Fungsional 9 Menu Utama

### 4.1 Dashboard (`tab-dashboard`)
- Header ringkasan ujian (`subject - type`, `school • Kelas • Guru`) + aksi cepat **Mulai Scan LJK** dan **Muat Data Simulasi**.
- **4 Kartu KPI**:
  1. Siswa Diperiksa (`verifiedCount / studentsCount peserta`).
  2. Ketuntasan (`passPct%`, `passCount Tuntas, failCount Belum`, label KKTP aktif).
  3. Rata-Rata Kelas (skala 100, 1 desimal).
  4. Rentang Nilai (Tertinggi & Terendah).
- **Grafik Distribusi Nilai** (`js/chart.js`): Grafik batang 5 rentang (`< 60`, `60 - 69`, `70 - 79`, `80 - 89`, `90 - 100`) dengan warna semantik (`#f43f5e`, `#f59e0b`, `#3b82f6`, `#10b981`, `#059669`), dirender HiDPI pada `<canvas>` responsif tanpa Chart.js, menampilkan label nilai di atas batang dan tooltip saat disentuh/diarahkan.
- **Status Alur Kerja (3 langkah)**: 1. Identitas Ujian, 2. Kunci Jawaban (`N Soal`), 3. Lembar Terverifikasi (`V / Total Lembar`), serta kotak pengingat prinsip akurasi verifikasi guru.

### 4.2 Data Ujian (`tab-data-ujian`)
- Form 9 field identik web asli: Nama Sekolah (`*`), Nama Guru (`*`), Mata Pelajaran (`*`), Kelas / Fase (`*`), Semester (`Ganjil`/`Genap`), Tahun Pelajaran, Jenis Penilaian (5 pilihan), Jumlah Peserta Didik (`1–500`), Tanggal Pemeriksaan.
- Validasi wajib diisi dengan pesan jelas di dekat field, simpan langsung ke IndexedDB dan memperbarui header/sidebar/dashboard.

### 4.3 Kunci Jawaban (`tab-kunci-jawaban`)
- Konfigurasi umum: Jumlah Soal PG (`0–100`), Jumlah Soal Essay (`0–20`), Batas Ketuntasan KKTP (`0–100`), Opsi PG (`5 Opsi A–E` / `4 Opsi A–D`), dan tampilan **Total Skor Maksimal** *real-time*.
- Grid Kunci PG: Tombol pilihan `A..E` berukuran nyaman sentuh + input bobot individu per soal + alat **Set Semua Bobot** massal.
- Daftar Rubrik Essay: Input **Skor Maksimal** dan **Kunci Jawaban / Rubrik Penilaian** per nomor esai.
- Tombol **Simpan Kunci Jawaban & Hitung Ulang Nilai** menyimpan konfigurasi dan menghitung ulang semua lembar siswa yang sudah ada.

### 4.4 Scan Jawaban Siswa (`tab-scan-jawaban`)
- 4 aksi utama:
  1. **Upload Foto LJK (Massal)**: `input[type="file" accept="image/*" multiple]`, mengompresi dan menambahkan tiap foto ke antrean.
  2. **Upload Hasil Scan PDF**: Memakai `js/pdf-extract.js` untuk mengekstrak setiap halaman scan (JPEG tertanam) menjadi lembar antrean individual secara lokal; jika PDF tidak memiliki halaman raster JPEG, menyimpan pratinjau PDF fallback dengan notifikasi jelas.
  3. **Ambil Foto Kamera HP/Laptop**: `navigator.mediaDevices.getUserMedia` dengan preferensi kamera belakang (`facingMode: 'environment'`), tombol **Tukar Kamera** (belakang/depan), bingkai panduan LJK, dan tombol **Jepret & Masukkan Antrean**.
  4. **Input Manual Tanpa Foto**: Modal tambah lembar siswa (Nama `*`, No. Peserta, Kelas) yang langsung membuka layar Pemeriksaan.
- Tombol pintas **Cetak Template LJK Siap Scan** untuk menghasilkan lembar LJK A4 ber-fiducial sesuai jumlah soal & opsi aktif agar pembacaan OMR offline mencapai akurasi maksimal.
- **Antrean Lembar Jawaban**: Menampilkan jumlah lembar, pratinjau gambar, badge status (`Menunggu Scan` / `Siap Koreksi` / `Terverifikasi`), tombol **Periksa** dan **Hapus**, progress bar pemrosesan, serta tombol **Proses OMR Semua**.

### 4.5 Pemeriksaan Otomatis & Verifikasi Guru (`tab-pemeriksaan`)
- Pemilih lembar siswa (`<select>`) menampilkan status terverifikasi/menunggu dan tombol navigasi cepat **Sebelumnya / Berikutnya**.
- **Panel Pratinjau Lembar**:
  - Menampilkan foto lembar jawaban dengan kontrol **Perbesar/Perkecil (Zoom)**, **Putar 90°**, **Buka Kalibrasi Grid OMR**, dan di layar mobile dapat dilipat (*collapsible*) agar area koreksi tetap luas.
  - Jika lembar berupa PDF non-raster fallback, menampilkan `<object type="application/pdf">` + tautan buka di tab baru.
  - Menampilkan badge status (`Wajib Verifikasi Guru` / `Sudah Diverifikasi Guru`) dan info metode pembacaan (`OMR Otomatis`, `OMR Terkalibrasi`, atau `Mode Manual`).
- **Identitas Siswa**: Input Nama Siswa, No. Peserta/Absen, Kelas (dapat dikoreksi langsung).
- **Koreksi Pilihan Ganda (Mobile-First)**:
  - Setiap nomor menampilkan `#No`, `Kunci`, tombol tap cepat `A B C D (E)` + tombol kosong (`-`), serta label status berwarna & berikon (`Benar`, `Salah`, `Kosong`, `Ganda`, `Ragu`).
  - Memperbarui skor secara *real-time* tanpa mereset posisi gulir layar.
- **Pemeriksaan Jawaban Essay**:
  - Menampilkan pedoman/rubrik, textarea transkrip jawaban siswa, tombol **Hitung Rekomendasi Skor** (menjalankan `evaluateEssayByRubric` offline berbasis kata kunci rubrik dan mengisi `Catatan Sistem` berisi kata kunci cocok/kurang), serta input **Skor Akhir Guru** (`0..maxScore`, step `0.5`).
- **Bar Ringkasan & Verifikasi**: Menampilkan Skor Perolehan (`total / max`) dan Nilai Akhir (`skala 100`) secara live + tombol **Verifikasi & Simpan Nilai Resmi** yang menandai `verified = true`, menyimpan state, dan otomatis berpindah ke siswa berikutnya yang belum terverifikasi.

### 4.6 Hasil Nilai (`tab-hasil-nilai`)
- Hanya menampilkan lembar siswa dengan `verified === true`.
- Filter pencarian (Nama / Kelas / No. Peserta) dan 4 mode urut (`Nama A-Z`, `Nilai Tertinggi`, `Nilai Terendah`, `Status Ketuntasan`).
- Responsif mobile-first: tampil sebagai **daftar kartu ringkas** di layar sempit (`< 768px`) dan **tabel penuh 10 kolom** di layar tablet/desktop (`≥ 768px`), dengan tombol **Detail** yang membuka lembar siswa di tab Pemeriksaan.

### 4.7 Analisis Soal (`tab-analisis-soal`)
- 2 kartu sorotan: **Soal Paling Mudah** dan **Soal Paling Sulit** (nomor soal, persentase benar, jumlah siswa benar/salah).
- Tabel rincian analisis tiap butir soal PG: No. Soal, Kunci, Jml Benar, Jml Salah, `% Benar`, `% Salah`, dan Kategori Kesukaran (`Mudah` jika ≥ 75%, `Sedang` jika 36%–74%, `Sulit` jika ≤ 35%).
- 2 panel rekomendasi pembelajaran: **Program Remedial** (`finalGrade < kktp`) dan **Program Pengayaan** (`finalGrade >= kktp`).

### 4.8 Laporan & Ekspor (`tab-laporan`)
- 5 tombol aksi:
  1. **Cetak Daftar Nilai Kelas**
  2. **Cetak Analisis Hasil Ulangan**
  3. **Cetak Lembar Hasil Siswa** (dengan dropdown `Semua Siswa` atau siswa tertentu)
  4. **Cetak Template LJK Siap Scan** (format A4 ber-fiducial sinkron dengan kunci jawaban aktif)
  5. **Ekspor Nilai ke Excel (CSV)** (mengunduh `.csv` ber-UTF-8 BOM dengan kolom identik web asli: `No,Nama Siswa,No Peserta,Kelas,Benar PG,Salah PG,Kosong PG,Skor PG,Skor Essay,Total Skor,Nilai Akhir,Status`)
- Area pratinjau cetak (`#print-area`) dan tombol **Cetak / Simpan PDF Sekarang** (`window.print()`).

### 4.9 Pengaturan (`tab-pengaturan`)
- Kartu status perangkat: indikator **Mode Offline/Online**, status **Penyimpanan Lokal** (IndexedDB/localStorage + estimasi pemakaian penyimpanan), dan status kesiapan offline PWA.
- **Cadangkan Data (Backup)**: Mengunduh `Backup_SIKOREKSI_YYYY-MM-DD.json`.
- **Pulihkan Data (Restore)**: Mengunggah file `.json`, memvalidasi skema (`examInfo`, `answerKey`, `sheets`), menormalisasi struktur, dan memuat ulang UI.
- **Reset & Mulai Ujian Baru**: Menghapus seluruh data lokal setelah persetujuan melalui modal konfirmasi.

---

## 5. Spesifikasi Mesin Offline Pengganti API & Library Eksternal

### 5.1 Rumus Penilaian & Skor Rekomendasi Essay (`js/scoring.js`)
- **Rumus Resmi**:
  - `pgScore = sum(weight_i untuk setiap soal PG yang dijawab sama persis dengan kunci_i)`
  - `essayScore = sum(clamp(score_j, 0, maxScore_j) untuk setiap soal essay)`
  - `totalScore = pgScore + essayScore`
  - `maxScore = sum(pgWeight) + sum(essayMaxScore)`
  - `finalGrade = maxScore > 0 ? Number(((totalScore / maxScore) * 100).toFixed(1)) : 0`
- **Rekomendasi Skor Essay Lokal (`evaluateEssayByRubric`)**:
  - Memecah teks rubrik dan jawaban siswa menjadi token huruf/angka (panjang ≥ 3), membuang stopword umum Bahasa Indonesia (mis. `yang, dan, atau, dengan, pada, dari, untuk, adalah, dalam, sebagai, oleh, bahwa, karena, juga, tidak, dapat, akan, ini, itu`).
  - Menganggap kata kunci rubrik cocok bila sama persis atau berbagi awalan ≥ 5 huruf (menangani imbuhan sederhana Bahasa Indonesia seperti *mengalirkan* ↔ *mengalir*).
  - `matchRatio = matchedCount / totalUniqueRubricKeywords`
  - `recommendedScore = Math.round(matchRatio * maxScore * 2) / 2` (kelipatan `0.5`, dibatasi `0..maxScore`).
  - Menghasilkan catatan eksplisit: persentase kecocokan, daftar kata kunci terpenuhi, dan kata kunci yang belum tampak. Jika rubrik kosong, tidak memaksa skor (`0`) dan memberi catatan agar guru menilai manual.

### 5.2 Mesin OMR Lokal (`js/omr.js`)
- **Geometri Template LJK SIKOREKSI**:
  - **4 kotak hitam fiducial (`TL`, `TR`, `BR`, `BL`) membingkai tepat area grid jawaban Pilihan Ganda** (sedangkan kop ujian dan kolom identitas siswa berada di luar/di atas area fiducial). Dengan desain ini, deteksi fiducial otomatis dan kalibrasi manual 4 sudut grid berbagi sistem koordinat ternormalisasi `(u, v) ∈ [0, 1]²` yang 100% identik.
  - Jumlah baris maksimal per kolom = `20`, jumlah kolom = `Math.ceil(pgCount / 20)` (1 sampai 5 kolom untuk hingga 100 soal).
  - Untuk setiap soal `i` (0-indexed), posisi kolom `col = Math.floor(i / 20)`, baris `row = i % 20`, dan koordinat ternormalisasi `(u, v)` untuk setiap bulatan opsi `optIdx ∈ [0..optionsCount-1]` dihitung dari fungsi geometri bersama di `omr.js` yang juga dipakai oleh `reports.js` saat merender SVG/HTML Template LJK cetak.
- **Tahap Pemrosesan**:
  1. Render gambar lembar ke `<canvas>` offscreen (maks lebar `1000px`).
  2. Konversi piksel ke grayscale (`0.299R + 0.587G + 0.114B`) dan hitung ambang binerisasi Otsu (`threshold`).
  3. **Deteksi Fiducial Otomatis**: Cari komponen kotak gelap padat di 4 area sudut gambar (`22%` dari masing-masing tepi). Validasi bahwa keempat titik membentuk segiempat wajar (luas ≥ 25% area gambar, tidak kolinear).
  4. **Sampling Bulatan via Interpolasi Bilinear**: Dari 4 sudut `(tl, tr, br, bl)`, petakan setiap pusat bulatan `(u, v)` ke piksel gambar, lalu ukur `darkRatio` (rasio piksel lebih gelap dari ambang adaptif lokal di dalam radius sampel bulatan).
  5. **Klasifikasi Opsi per Nomor**:
     - Urutkan opsi dari `darkRatio` terbesar: `top1`, `top2`.
     - Jika `top1.ratio < 0.22`: `answer = ''`, `flag = 'empty'`.
     - Jika `top1.ratio >= 0.32` dan `top2.ratio >= 0.32` dan `(top1.ratio - top2.ratio) < 0.12`: `answer = ''`, `flag = 'double'`.
     - Jika `top1.ratio >= 0.32` dan `(top1.ratio - top2.ratio) >= 0.12`: `answer = top1.option`, `flag = 'ok'`.
     - Selain itu (zona samar `0.22..0.32` atau selisih < `0.12`): `answer = top1.option`, `flag = 'unclear'`.
  6. **Kalibrasi Grid 4-Sudut Interaktif**: Bila foto bukan Template LJK SIKOREKSI atau sudut terpotong, guru dapat membuka modal Kalibrasi OMR, menyeret 4 titik sudut ke sudut grid pilihan ganda pada foto (dengan pratinjau titik sampel secara live), lalu menekan **Terapkan & Baca OMR**.

### 5.3 Ekstraktor Halaman PDF Scan Murni (`js/pdf-extract.js`)
- Membaca file `.pdf` sebagai `ArrayBuffer` → `Uint8Array`.
- Memindai stream gambar JPEG yang valid di dalam berkas PDF:
  - Mencari penanda `SOI` (`0xFF 0xD8 0xFF`).
  - Menelusuri segmen marker JPEG (`0xFF <marker>`, panjang 2-byte big-endian) hingga `SOS` (`0xFF 0xDA`), lalu memindai data terkompresi (menghormati byte stuffing `0xFF 0x00` dan restart markers `0xFF 0xD0..0xD7`) hingga `EOI` (`0xFF 0xD9`).
  - Mengabaikan segmen < `4096` byte agar ikon/thumbnail kecil tidak ikut menjadi lembar jawaban.
  - Mengonversi setiap potongan JPEG menjadi `Blob('image/jpeg')`, menormalisasi ukuran via Canvas, lalu menambahkannya ke antrean sebagai `NamaFile.pdf - Hal N`.
- Bila 0 gambar JPEG ditemukan (misalnya PDF teks/vektor), membuat 1 entri lembar dengan `pdfDataUrl` sehingga guru tetap bisa melihat dokumen PDF-nya berdampingan saat mengoreksi, disertai toast panduan yang jelas.

---

## 6. Desain Visual, Aksesibilitas, dan Mobile-First (`css/styles.css`)

- **Identitas Warna (Setia pada Web Asli, Tokenized)**:
  - Navy: `#0a192f` (900), `#102a43` (800), `#334e68` (700), `#486581` (600), `#d9e2ec` (100), `#f0f4f8` (50)
  - Emerald: `#047857` (700), `#059669` (600), `#10b981` (500), `#ecfdf5` (50)
  - Semantik: Rose (`#be123c` / `#f43f5e` / `#fff1f2`), Amber (`#b45309` / `#f59e0b` / `#fffbeb`), Blue (`#1d4ed8` / `#3b82f6` / `#eff6ff`), Slate (`#0f172a`, `#475569`, `#e2e8f0`, `#f8fafc`).
- **Tipografi Offline**: `system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`; ukuran dasar `16px`, `line-height: 1.5`, angka tabular (`font-variant-numeric: tabular-nums`) untuk skor dan tabel nilai.
- **Tata Letak Mobile-First**:
  - `< 768px`: Top header sticky (`56px`) + konten dengan padding bawah ekstra untuk **Bottom Navigation Bar** (`Dashboard`, `Kunci`, `Scan`, `Periksa` + badge, `Menu` untuk drawer lengkap ke seluruh 9 menu).
  - `≥ 768px`: Bottom nav tersembunyi, diganti Sidebar kiri tetap (`264px`) berisi seluruh 9 menu & indikator status penyimpanan/offline.
- **Aksesibilitas**:
  - Kontras teks ≥ `4.5:1`, tombol sentuh ≥ `44×44px`, `:focus-visible` tegas, atribut `aria-label`, `aria-current="page"`, `aria-hidden="true"` pada ikon dekoratif, `role="dialog"` + `aria-modal="true"` + tombol `Escape` menutup modal, dan dukungan `@media (prefers-reduced-motion: reduce)`.
- **Cetak (`@media print`)**: Menyembunyikan seluruh navigasi/toolbar (`.no-print`), mencetak hanya `#print-area` dengan tata letak bersih, margin halaman A4, warna border tegas, dan pemisah halaman per lembar siswa.

---

## 7. Penanganan Error dan Keamanan Data

- **Anti-XSS**: Seluruh data teks dari pengguna (nama sekolah, nama siswa, kelas, rubrik, transkrip esai, nama file) wajib melewati fungsi `escapeHtml()` sebelum disisipkan ke `innerHTML` maupun laporan cetak.
- **Validasi Input & Restore**: Membatasi jumlah PG (`0..100`), Essay (`0..20`), KKTP (`0..100`), skor essay (`0..maxScore`), dan memvalidasi tipe objek saat Restore `.json` agar file korup tidak merusak aplikasi.
- **Kamera & Izin**: Menangkap `NotAllowedError`, `NotFoundError`, dan ketiadaan `navigator.mediaDevices` (misalnya konteks non-HTTPS di HP tertentu) dengan pesan informatif dan alternatif langsung `input[type="file" capture="environment"]` sebagai *fallback* jepret kamera native HP!
- **Mode Offline**: Indikator real-time (`online` / `offline` event) di header/sidebar & Pengaturan; aplikasi tidak melakukan panggilan jaringan apa pun selain pendaftaran Service Worker lokal saat diakses melalui HTTP/HTTPS.

---

## 8. Strategi Pengujian & Kriteria Keberhasilan

1. **Unit Tests (`node --test tests/*.test.mjs`)**:
   - `scoring.test.mjs`: Perhitungan nilai PG dengan bobot berbeda + Essay + KKTP, statistik kelas (rata-rata, tertinggi, terendah, distribusi 5 rentang), analisis butir soal (Mudah/Sedang/Sulit, termudah/tersulit, remedial/pengayaan), serta evaluasi kata kunci rubrik esai.
   - `omr.test.mjs`: Pembacaan gambar LJK sintetis (deteksi 4 sudut fiducial + pengenalan jawaban tunggal benar/salah, kosong, ganda, dan ragu).
   - `pdf-extract.test.mjs`: Ekstraksi multi-halaman JPEG dari buffer PDF sintetis (melewati gambar kecil) dan fallback PDF tanpa JPEG.
   - `reports.test.mjs`: Escaping HTML/CSV, format CSV ber-UTF-8 BOM, dan kelengkapan 4 jenis template HTML laporan termasuk Template LJK.
2. **Audit Nol Dependency & Offline**:
   - Memastikan tidak ada referensi `http://` atau `https://` ke CDN/API eksternal pada seluruh berkas produksi (`index.html`, `css/`, `js/`, `sw.js`, `manifest.webmanifest`).
   - Memastikan seluruh file JS bebas error sintaks (`node --check`).
3. **Verifikasi Alur Pengguna End-to-End**:
   - Simulasi data, input manual, upload gambar/PDF, pemrosesan OMR, verifikasi guru, pencarian/sortir hasil nilai, analisis soal, cetak 4 jenis laporan, ekspor CSV, backup/restore JSON, dan reset data.
   - Uji responsif layar mobile (`375px`) & desktop (`1280px`).
