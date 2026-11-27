# SIKOREKSI v3 — Fase 1 Design Spec (Lapangan & OMR Pro)

**Tanggal:** 2026-11-27  
**Status:** Menunggu persetujuan pengguna  
**Cakupan:** Fase 1 dari roadmap SIKOREKSI v3 — (1) Roster Siswa per Kelas + Identifikasi Siswa Otomatis di LJK (Strip Biner 12-Bit & Bubble No. Absen 2-Digit), (2) Homography Perspektif 3×3 + Auto-Rotasi 0°/90°/180°/270° + Kamera Auto-Capture, dan (3) Multi-Paket Soal (Paket A / Paket B).

---

## 1. Tujuan & Batasan

### Tujuan Utama
1. **Menghilangkan pengetikan manual nama & paket siswa** saat memeriksa puluhan LJK melalui pencocokan otomatis terhadap **Roster Kelas** — mendukung baik **LJK Personalisasi Batch** (cetak per siswa dari laptop) maupun **LJK Umum Fotokopi** (siswa menandai nomor absen 2 digit sendiri).
2. **Meningkatkan ketahanan OMR di kondisi kelas nyata** (foto miring dari meja, kertas terbalik 90°/180°/270°, dan pemindaian cepat lewat kamera HP dengan auto-lock 4 sudut & auto-capture).
3. **Mendukung 2 Paket Soal (Paket A & Paket B)** dalam satu ujian untuk mencegah mencontek, sambil tetap menggabungkan seluruh siswa dalam satu Daftar Nilai dan Analisis Soal kelas.

### Batasan Mutlak (Invariants)
- **100% Vanilla JavaScript, Zero Dependency, Zero CDN, Zero API Key, Zero Akun.**
- **100% Offline** — berjalan langsung lewat `file://` (`<script defer>` klasik, tanpa ES module bundler) maupun sebagai **PWA** (`sw.js`, cache dinaikkan ke `sikoreksi-v3`).
- **100% Kompatibel Mundur**:
  - Data tersimpan & file cadangan `.json` dari v1 dan v2 otomatis bermigrasi ke skema v3 tanpa kehilangan data.
  - LJK cetak dari v1 dan v2 (`ljkIdMode: 'none'`, `packetMode: 'single'`, 4 fiducial sama besar) tetap terbaca akurat dengan geometri identik.

---

## 2. Skema Data (`SCHEMA_VERSION = 3`) & Roster Engine (`js/store.js`)

### 2.1 Struktur Root State v3
```js
{
  schemaVersion: 3,
  activeExamId: 'exam_...',
  currentReportType: 'daftar-nilai',
  rosters: [
    {
      id: 'roster_...',
      className: 'XI MIPA 2',
      createdAt: '2026-11-27T...',
      updatedAt: '2026-11-27T...',
      students: [
        { id: 'stu_...', absen: 1, name: 'Ahmad Fauzi', nisn: '001' }
      ]
    }
  ],
  exams: [
    {
      id: 'exam_...',
      rosterId: 'roster_...' | null,
      createdAt: '...',
      updatedAt: '...',
      examInfo: { /* sama seperti v2 */ },
      answerKey: {
        /* semua field v2 tetap sama, ditambah: */
        ljkIdMode: 'none' | 'binary' | 'bubble2',
        packetMode: 'single' | 'ab',
        packetB: null | {
          pgKeys: [/* panjang, bobot & jumlah opsi identik Paket A */],
          pgKompleksKeys: [/* ... */],
          benarSalahKeys: [/* ... */],
          menjodohkanKeys: [/* ... */],
          isianSingkatKeys: [/* ... */],
          essayKeys: [/* ... */]
        }
      },
      sheets: [
        {
          /* semua field v2 tetap sama, ditambah: */
          detectedRotation: 0 | 90 | 180 | 270,
          detectedAbsen: null | 1..255,
          idConfidence: 'ok' | 'unclear' | 'none',
          packet: 'A' | 'B',
          packetConfidence: 'ok' | 'unclear' | 'none',
          rosterStudentId: null | 'stu_...'
        }
      ]
    }
  ]
}
```

### 2.2 Fungsi Baru di `js/store.js`
- `parseRosterText(rawText)`: Mengurai teks *paste* langsung dari Excel, Google Sheets, atau CSV (pemisah `tab`, `;`, atau `,`). Mendukung format 1 kolom (`Nama Siswa`, absen otomatis `1..N`), 2 kolom (`No Absen, Nama`), dan 3 kolom (`No Absen, Nama, NISN`). Abaikan baris header seperti `No / Nama / NISN`, potong batas `absen` `1..255`, dan pastikan absen unik.
- `createRoster(className, students)` & `normalizeRoster(raw, idx)`: Sanitasi nama kelas dan daftar siswa.
- `matchStudentByAbsen(roster, absenInt)`: Mencari siswa di roster berdasarkan `absen === absenInt` (atau fallback pencocokan angka `parseInt(student.nisn, 10)` jika nomor peserta berupa 2 digit).
- `computeMissingRosterStudents(roster, sheets)`: Mengembalikan daftar siswa dari `roster.students` yang belum memiliki lembar di `sheets` (dicocokkan lewat `rosterStudentId`, lalu `detectedAbsen`, lalu normalisasi nama *case-insensitive*).
- **Auto-Migrasi v1/v2 → v3**: `validateAndNormalizeState(raw)` memigrasi otomatis state v1/v2 dengan `rosters: []`, `rosterId: null`, `ljkIdMode: 'none'`, `packetMode: 'single'`, `packetB: null`, `detectedRotation: 0`, `packet: 'A'`.
- **Data Simulasi (`createSampleState`)**: Menyertakan 2 roster contoh (`XI MIPA 2` berisi 6 siswa — 5 sudah diperiksa + 1 belum mengumpulkan *"Fajar Nugroho"* agar indikator siswa belum mengumpulkan langsung terlihat; dan `X Fase E` berisi 5 siswa yang tertaut ke *Draf AKM 6 Tipe Soal* dengan `ljkIdMode: 'binary'` dan `packetMode: 'ab'`).

---

## 3. Geometri LJK, Homography 3×3, Auto-Rotasi & Decoder ID (`js/omr.js`)

### 3.1 Homography Perspektif 3×3 (Closed-Form Unit Square → Quad)
Menambahkan `computeHomography(corners)` dan `projectHomography(H, u, v)` untuk memetakan titik ternormalisasi `(u, v) ∈ [0,1] × [0,1]` ke koordinat piksel `(x, y)` dari 4 sudut `{ tl, tr, br, bl }`:
- Menghitung proyeksi eksak secara closed-form tanpa matriks iteratif:
  - `dx1 = tr.x - br.x`, `dx2 = bl.x - br.x`, `sx = tl.x - tr.x + br.x - bl.x`
  - `dy1 = tr.y - br.y`, `dy2 = bl.y - br.y`, `sy = tl.y - tr.y + br.y - bl.y`
  - `det = dx1 * dy2 - dx2 * dy1`
  - Bila `|sx| < 1e-6 && |sy| < 1e-6` atau `|det| < 1e-9` → gunakan fast-path affine (`h6 = 0, h7 = 0`); sebaliknya hitung `h6 = (sx * dy2 - dx2 * sy) / det`, `h7 = (dx1 * sy - sx * dy1) / det`, lalu `h0..h5`.
- Menggantikan interpolasi bilinear di `sampleGridOMR`, `sampleUnifiedGridOMR`, dan overlay modal kalibrasi 4 sudut.

### 3.2 Penanda Orientasi Asimetris & Auto-Rotasi (`0° / 90° / 180° / 270°`)
- Pada semua LJK v3 yang digenerasi oleh `buildLjkSvg`, fiducial **Kiri-Atas (`tl`)** dicetak sedikit lebih besar (`24×24` unit SVG) dibanding `tr`, `br`, `bl` (`18×18` unit SVG) — rasio luas **`1,78×`**.
- `detectFiducialCorners(gray, w, h)` mempertahankan properti `area` untuk setiap sudut yang terdeteksi.
- Menambahkan `orientFiducialCorners(corners)`:
  - Mengambil urutan searah jarum jam `[tl, tr, br, bl]` beserta `area` masing-masing.
  - Jika sudut dengan `area` terbesar memenuhi `maxArea >= 1.38 * median(3 sudut lain)`:
  - `detectedRotation` menyatakan sudut putar CSS searah jarum jam (`0 | 90 | 180 | 270`) agar foto tampil tegak lurus (`transform: rotate(${detectedRotation}deg)`):
    - Index `0` (sudut terbesar di kiri-atas gambar) → `detectedRotation = 0` (tegak)
    - Index `1` (sudut terbesar di kanan-atas gambar) → `detectedRotation = 270` (lembar terputar 90° searah jarum jam, perlu dikembalikan 270° / -90°)
    - Index `2` (sudut terbesar di kanan-bawah gambar) → `detectedRotation = 180` (lembar terbalik 180°)
    - Index `3` (sudut terbesar di kiri-bawah gambar) → `detectedRotation = 90` (lembar terputar 90° berlawanan jarum jam, perlu diputar +90°)
  - Memutar urutan sudut secara siklik sehingga `corners.tl` selalu menunjuk ke sudut kiri-atas dokumen sebenarnya **sebelum** Homography dihitung (0ms overhead, tidak perlu rotasi piksel untuk OMR!).
  - Jika keempat sudut berukuran sama (LJK v1/v2 lama, rasio `< 1.38`), `detectedRotation` tetap `0` tanpa perubahan perilaku.

### 3.3 Strip Kode Biner 12-Bit (`ljkIdMode === 'binary'`)
Untuk **LJK Personalisasi Batch** (dicetak per siswa dari Roster):
- Ditempatkan di baris paling atas dalam bingkai fiducial (`v = 0.055`, 12 sel sejajar horizontal `u = 0.14 .. 0.86`, ukuran sel proporsional dengan spasi aman):
  - **Bit 0**: `1` *(sync referensi hitam)*
  - **Bit 1–8**: `absen` biner 8-bit MSB-first (`1..255`)
  - **Bit 9**: `paket` (`0` = Paket A, `1` = Paket B)
  - **Bit 10**: **Even Parity Bit** (`XOR(bit1..bit9)`)
  - **Bit 11**: `1` *(sync referensi hitam)*
- `encodeBinaryStrip(absenInt, packet)` mengembalikan array 12 boolean/bit (`0|1`).
- `decodeBinaryStrip(samples)` memakai rata-rata kegelapan `bit 0` dan `bit 11` sebagai referensi hitam lokal (harus ≥ `0.38`) dan membandingkan bit 1..10 terhadap ambang tengah (`0.42 × syncDark`), lalu memverifikasi `evenParity`:
  - Jika kedua sync valid, `parity` cocok, dan `absen >= 1` → `{ absen, packet, valid: true, confidence: 'ok' }`.
  - Jika sync/parity gagal → `{ absen: null, packet: 'A', valid: false, confidence: 'unclear' }` (aman, tidak pernah salah kaitkan nama!).

### 3.4 Blok Bubble No. Absen 2-Digit (`ljkIdMode === 'bubble2'`) & Paket A/B (`packetMode === 'ab'`)
- Untuk **LJK Umum Fotokopi** (`ljkIdMode === 'bubble2'`):
  - Di zona header dalam bingkai fiducial (`v = 0.068` dan `v = 0.128`), dicetak 2 baris berlabel `ABSEN PULUHAN` (`0..9`) dan `ABSEN SATUAN` (`0..9`).
  - Bila `packetMode === 'ab'`, di sisi kanan zona header (`u = 0.83, 0.90`) dicetak 2 sel berlabel `PAKET`: `[A]` dan `[B]`.
  - Setiap sel dibaca oleh `classifyOptionCell` yang sama sehingga mendukung **bulatan, silang (`×`), dan checklist (`✓`)**.
  - `detectedAbsen = tens * 10 + ones` (valid bila `1..99` dan kedua baris berstatus `'ok'`; bila salah satu baris kosong/ganda/ragu → `idConfidence = 'unclear'`).
- Bila `ljkIdMode === 'none'` dan `packetMode === 'ab'`:
  - Hanya 1 baris ringkas `PAKET SOAL: [A] [B]` pada `v = 0.062`, menggeser `padYTop` soal ke `0.12`.
- **Single Source of Truth**: `buildUnifiedOmrLayout(answerKey)` mengembalikan `binaryStrip`, `idBubbleRows`, `packetCells`, `headers`, dan `rows` dengan `padYTop` otomatis sehingga **SVG cetak, OMR sampler, dan overlay kalibrasi** selalu 100% sinkron.

### 3.5 Utilitas Ketajaman Frame Kamera
- `computeFrameSharpness(gray, w, h)`: Menghitung varians Laplacian 4-tetangga pada wilayah tengah gambar (stride 2 piksel agar `< 3ms` di HP) untuk mendeteksi frame buram sebelum auto-capture.

---

## 4. Penilaian Multi-Paket & Validasi (`js/scoring.js`)

- `resolveEffectiveAnswerKey(answerKey, packet)`:
  - Jika `answerKey.packetMode === 'ab'`, `packet === 'B'`, dan `answerKey.packetB` tersedia → mengembalikan salinan objek kunci gabungan yang mengambil `pgKeys`, `pgKompleksKeys`, `benarSalahKeys`, `menjodohkanKeys`, `isianSingkatKeys`, dan `essayKeys` dari `packetB`, sambil mempertahankan aturan global (`kktp`, `optionsCount`, `pgKompleksScoring`, dll.).
  - Sebaliknya → mengembalikan `answerKey` (Paket A).
- `syncPacketBStructure(answerKey)`: Menjaga `packetB` selalu memiliki panjang array, `weight`, `maxScore`, `boxHeight`, dan `num` identik dengan Paket A ketika struktur soal berubah, tanpa menimpa kunci/rubrik Paket B yang sudah diisi.
- `recalculateSheetScore(sheet, answerKey)`: Menggunakan `resolveEffectiveAnswerKey(answerKey, sheet.packet)` sehingga skor siswa Paket A dan Paket B sama-sama dihitung dengan benar.
- `computeItemAnalysis(sheets, answerKey)`: Mengevaluasi tiap siswa terhadap kunci paketnya masing-masing lalu mengagregasi per nomor soal. Pada mode `ab`, label kunci ditampilkan sebagai `A / B` (mis. `A | C`) agar guru tahu kunci kedua paket.
- `validateExamDraft(examInfo, answerKey, opts)`: Saat `packetMode === 'ab'`, memvalidasi Paket A **dan** Paket B. Error pada Paket B ditandai properti `packet: 'B'` dan prefix `[Paket B]` pada pesan agar klik tautan validasi otomatis memindahkan editor ke Paket B dan memfokuskan kolom terkait.

---

## 5. Generator Template LJK Personalisasi Batch & Laporan (`js/reports.js`)

- `buildLjkSvg(answerKey, meta)`:
  - Parameter `meta` opsional: `{ absen, packet, studentName, studentClass }`.
  - Mencetak fiducial `tl` sebesar `24×24` (`data-fiducial="tl"`) dan `tr/br/bl` sebesar `18×18` untuk dukungan auto-rotasi pada semua LJK baru.
  - Merender strip biner 12-bit (`data-id-bit="0..11"`) saat `ljkIdMode === 'binary'`, blok bubble 2-digit (`data-absen-row="tens|ones"`) saat `ljkIdMode === 'bubble2'`, dan sel Paket A/B (`data-packet-bubble="A|B"`) saat `packetMode === 'ab'`.
  - Seluruh seksi jawaban (PG, PG Kompleks, Benar/Salah, Menjodohkan) dibaca langsung dari `layout.rows`.
- `buildReportHtml('template-ljk', stateOrExam, options)`:
  - Mendukung opsi cetak:
    - **LJK Umum / Satuan** (pilih Paket A atau Paket B).
    - **Batch LJK Personalisasi (1 Kelas)** saat `ljkIdMode === 'binary'` dan ujian tertaut ke Roster: merender 1 halaman `.print-page-break` per siswa di roster dengan **Nama Siswa, Kelas, No. Absen, Paket, dan strip biner 12-bit** terisi otomatis! Mendukung pilihan distribusi paket: *Semua Paket A*, *Semua Paket B*, atau **Selang-Seling (A / B)** (absen ganjil = A, genap = B).
- `buildGradesCsv(stateOrExam)` & `daftar-nilai`:
  - Saat `packetMode === 'single'` (default), header CSV tetap **16 kolom** identik v2 untuk kompatibilitas mundur. Saat `packetMode === 'ab'`, menyisipkan kolom `Paket` tepat setelah `Kelas` (total **17 kolom**) dan menampilkan badge Paket `A`/`B` pada laporan `daftar-nilai` & `lembar-siswa`.
  - Pada laporan `daftar-nilai`, bila ujian tertaut ke Roster dan masih ada siswa belum mengumpulkan, tambahkan ringkasan catatan kaki *Belum Mengumpulkan*.

---

## 6. Antarmuka Pengguna & Alur Kerja (`index.html`, `css/styles.css`, `js/app.js`, `sw.js`)

1. **Sub-Tab Roster Kelas di Tab `Ujian & Draf`**:
   - Dua sub-tab bersih di bagian atas `Ujian & Draf`: **Daftar Ujian & Draf** | **Daftar Siswa (Roster Kelas)**.
   - Fitur Roster: buat/edit/hapus kelas, area **Tempel Cepat dari Excel/CSV** (`textarea` + tombol *Pratinjau & Tambah*), tabel siswa (`Absen`, `Nama`, `NISN`), serta dropdown pilih `Roster Kelas` di form **Identitas Ujian**.
2. **Tab `Kunci & LJK Live`**:
   - Menambah 2 dropdown di Pengaturan Global:
     - **Identifikasi Siswa di LJK**: `Tanpa ID Otomatis (Standar)` | `Kode Biner Otomatis (LJK Personalisasi)` | `Bubble No. Absen 2 Digit (Fotokopi)`.
     - **Paket Soal**: `1 Paket (Standar)` | `2 Paket (Paket A & B)`.
   - Ketika **2 Paket (A & B)** aktif, tampil switcher **Sedang Mengedit: [Paket A] [Paket B]** + tombol **Salin Kunci dari Paket A** di atas sub-tab 6 tipe soal.
   - Panel **Pratinjau LJK Live** langsung menampilkan strip biner, bubble absen 2-digit, dan opsi Paket A/B secara real-time.
3. **Tab `Scan Jawaban Siswa` — Kamera Auto-Capture**:
   - Menambah `<canvas id="camera-overlay">` di atas `<video id="camera-video">` + toggle **Auto-Jepret Otomatis** (aktif default) + pil status deteksi (`Mencari 4 sudut LJK...` / `Tahan stabil...` / `Terlalu buram` / `Terkunci! Menjepret...`).
   - Loop deteksi setiap `250ms` (downsample max lebar `480px`): menggambar poligon 4 sudut hijau/kuning real-time, memeriksa ketajaman `computeFrameSharpness >= 18`, dan bila 4 sudut bergeser `< 14px` selama 3 frame beruntun → bunyi bip Web Audio API halus + otomatis menjepret frame resolusi penuh ke antrean + jeda cooldown `2.5` detik.
4. **Tab `Pemeriksaan Otomatis`**:
   - Pratinjau foto otomatis memakai `detectedRotation` sehingga lembar terbalik langsung tampil tegak.
   - Menampilkan dropdown **Paket (`A` / `B`)** dan badge status identifikasi (`Terdeteksi: Absen #07 (Otomatis)` atau peringatan `ID Ragu — Periksa Nama`).
   - Modal Kalibrasi 4 Sudut menggunakan `computeHomography` dan menggambar overlay titik sampling untuk header ID/Paket + semua seksi soal.
5. **Tab `Dashboard` & `Hasil Nilai`**:
   - Bila ujian tertaut ke Roster, tampil panel ringkas **Belum Mengumpulkan (`N` siswa)** lengkap dengan chip nama + nomor absen siswa yang belum dipindai.
6. **Tab `Laporan & Ekspor`**:
   - Saat memilih **Template LJK Siap Scan**, tampil kontrol cetak khusus: *LJK Satuan* vs *Batch 1 Kelas (Roster)* dan distribusi paket (*Paket A* / *Paket B* / *Selang-Seling A/B*).
7. **Service Worker (`sw.js`)**:
   - Naikkan `CACHE_NAME` menjadi `'sikoreksi-v3'`.

---

## 7. Rencana Pengujian Otomatis (TDD)

Setiap modul diuji dengan skenario merah → hijau menggunakan `node --test tests/*.test.mjs`:
1. **`tests/omr.test.mjs`**:
   - Uji `computeHomography` pada LJK dengan **distorsi perspektif miring tajam** (trapesium tak sejajar) — semua jawaban terbaca 100%.
   - Uji `orientFiducialCorners` + `analyzeOmrImageData` pada LJK terputar **90°, 180°, dan 270°** — `detectedRotation` tepat dan semua jawaban terbaca benar.
   - Uji `encodeBinaryStrip` / `decodeBinaryStrip` + pembacaan penuh `ljkIdMode: 'binary'` (absen 1..255 + Paket A/B) serta penolakan otomatis (`idConfidence: 'unclear'`) bila 1 bit dirusak/tercoret (parity error).
   - Uji pembacaan penuh `ljkIdMode: 'bubble2'` + `packetMode: 'ab'` dengan campuran tanda bulatan, silang (`×`), dan centang (`✓`).
   - Uji `computeFrameSharpness` membedakan gambar tajam vs buram/polos.
2. **`tests/scoring.test.mjs`**:
   - Uji `resolveEffectiveAnswerKey`, `syncPacketBStructure`, `recalculateSheetScore` pada siswa Paket A & Paket B dalam ujian yang sama.
   - Uji `computeItemAnalysis` mengagregasi siswa Paket A & Paket B dengan akurat.
   - Uji `validateExamDraft` mendeteksi error pada Paket B (`packet: 'B'`).
3. **`tests/store.test.mjs`**:
   - Uji `parseRosterText` (tab Excel, CSV, koma, nomor absen, header, deduplikasi), `matchStudentByAbsen`, dan `computeMissingRosterStudents`.
   - Uji auto-migrasi state v1 & v2 → `schemaVersion: 3`.
4. **`tests/reports.test.mjs`**:
   - Uji `buildLjkSvg` merender fiducial TL `24×24`, strip biner `data-id-bit="0..11"`, bubble absen 2-digit, dan sel Paket A/B.
   - Uji `buildReportHtml('template-ljk', ..., { batchMode: 'roster', packetAssign: 'alternate' })` menghasilkan 1 halaman per siswa dengan nama, absen, dan paket selang-seling A/B.
   - Uji `buildGradesCsv` menyertakan kolom Paket dengan formula guard aman.
5. **`tests/offline-audit.test.mjs`**:
   - Audit `CACHE_NAME = 'sikoreksi-v3'`, keberadaan DOM ID baru Fase 1, zero external URLs, dan kompatibilitas `file://`.
