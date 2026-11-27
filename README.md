# SIKOREKSI — Aplikasi Pemeriksaan Hasil Ulangan Siswa (Offline)

**SIKOREKSI** adalah aplikasi web **mobile-first** untuk merancang Lembar Jawaban Komputer (LJK), memindai & mengoreksi jawaban siswa berbasis kertas secara otomatis (OMR lokal), mengelola Roster kelas, menganalisis butir soal, hingga mencetak laporan evaluasi A4 & LJK personalisasi massal — **100% offline, tanpa framework, tanpa dependensi eksternal, tanpa akun, dan tanpa API key**.

![Dashboard SIKOREKSI](docs/screenshots/01-dashboard.png)

---

## Ringkasan Keunggulan

- **100% Vanilla JavaScript & Zero Dependency**: Tidak memakai CDN, framework, library pihak ketiga, maupun server backend. Dapat dibuka langsung lewat `file://` maupun diinstal sebagai **PWA offline** (`sw.js`, cache `sikoreksi-v3`).
- **Mesin OMR Pro (Homography 3×3, Auto-Rotasi & Multi-Tanda)**:
  - Membaca **bulatan terhitamkan (`●`)**, **tanda silang (`×`)**, dan **tanda checklist (`✓`)** pada pilihan **Lingkaran (`○`)** maupun **Kotak (`[ ]`)**, dengan kompensasi pencahayaan/bayangan lokal.
  - **Transformasi Homography Perspektif 3×3** & penanda pojok kiri-atas (*TL fiducial*) asimetris (`24×24` vs `18×18`) untuk menangani foto miring/trapezoid dan **Auto-Rotasi otomatis (`0° / 90° / 180° / 270°`)**.
  - **Kamera Auto-Capture**: deteksi 4 sudut LJK *real-time* di viewfinder kamera, penjaga ketajaman (anti-blur), dan jepret otomatis dengan bunyi bip Web Audio lokal.
- **Roster Siswa per Kelas & Identifikasi Otomatis di LJK**:
  - Simpan daftar siswa per rombel dengan **impor tempel (*copy-paste*) langsung dari Excel / Google Sheets / CSV**.
  - Mendukung **2 mode ID otomatis di LJK**: **Strip Biner 12-bit** (untuk cetak batch LJK personalisasi per siswa) dan **Grid Gelembung Absen 2-Digit** (untuk LJK umum yang difotokopi), otomatis mencocokkan nama & NISN siswa dari Roster.
  - Memantau **Siswa Belum Mengumpulkan / Belum Dipindai** di Dashboard, Hasil Nilai, dan laporan cetak Daftar Nilai.
- **Multi-Paket Soal (`Paket A` & `Paket B`)**:
  - Editor kunci & rubrik paralel Paket A/B dengan sinkronisasi struktur otomatis, deteksi paket otomatis dari gelembung LJK, penilaian & analisis butir gabungan, serta cetak batch LJK **Semua A / Semua B / Selang-Seling (A/B)**.
- **6 Tipe Soal Lengkap**:
  1. **Pilihan Ganda (PG Tunggal)** — 3–5 opsi (`A`–`E`), bobot per soal.
  2. **PG Kompleks (Multi-Jawaban)** — 3–6 opsi (`A`–`F`), mode skor **Proporsional AKM (Parsial ≥ 0)** atau **Harus Tepat Semua (All-or-Nothing)**.
  3. **Benar / Salah** — opsi `B` / `S`, bobot per soal.
  4. **Menjodohkan** — 2–8 pilihan pasangan (`A`–`H`), bobot per soal.
  5. **Isian Singkat** — variasi kunci dipisahkan tanda `|` (mis. `Klorofil | Zat hijau daun`), opsi *case-sensitive*, dan tombol **Cek Kunci**.
  6. **Essay / Uraian** — skor maksimal per nomor, **tinggi kotak essay (2–15 baris)** per nomor & global, serta evaluasi kata kunci rubrik lokal.
- **Multi-Ujian & Alur Draf Aman**: Kelola banyak ujian/draf sekaligus. Draf yang belum memiliki lembar pindaian bisa diedit ulang kapan saja lewat tombol **Edit** di halaman detail; ujian yang sudah dipindai otomatis mengunci struktur soal dan menyediakan **Duplikat Draf**.
- **Pratinjau LJK Live & Validasi Sebelum Simpan**: Perubahan jumlah soal, opsi, mode ID, Paket A/B, bentuk kotak/lingkaran, dan tinggi kotak essay langsung terlihat di panel pratinjau LJK. Validasi otomatis memblokir konfigurasi tidak lengkap (termasuk Paket B) dengan tautan klik-langsung ke kolom bermasalah.
- **Privasi Penuh di Perangkat**: Seluruh data disimpan di **IndexedDB** (dengan *fallback* `localStorage`), mendukung **Backup & Restore `.json`** dengan migrasi otomatis cadangan **v1 / v2 → v3**.

---

## Galeri Screenshot Semua Fitur

### 1. Dashboard Evaluasi, Distribusi Nilai & Pantauan Siswa Belum Dipindai
Menampilkan ringkasan identitas ujian aktif, 4 kartu KPI (*Siswa Diperiksa*, *Ketuntasan KKTP*, *Rata-Rata Kelas*, *Rentang Nilai*), grafik batang distribusi nilai (Canvas 2D murni), checklist alur kerja, tombol cepat **Muat Data Simulasi**, serta panel peringatan **Siswa Belum Mengumpulkan / Belum Dipindai** dari Roster kelas tertaut.

![Dashboard SIKOREKSI](docs/screenshots/01-dashboard.png)

---

### 2. Daftar Multi-Ujian & Draf
Mendukung banyak ujian dalam satu perangkat dengan penanda status jelas (**Ujian Aktif**, **Dipindai**, dan **Draf — Belum Dipindai**), sub-tab cepat ke **Daftar Siswa (Roster Kelas)**, serta tombol *Detail*, *Aktifkan*, *Duplikat*, dan *Hapus*.

![Daftar Ujian dan Draf](docs/screenshots/02-ujian-draf-list.png)

---

### 3. Manajemen Daftar Siswa (Roster Kelas) & Impor Tempel Excel/CSV
Kelola daftar siswa per kelas/rombel dengan nomor absen `1–255` sebagai kode otomatis LJK. Guru cukup menyalin kolom dari Excel, Google Sheets, atau CSV lalu menempelkannya ke kotak **Impor Cepat** untuk mengisi tabel siswa secara instan.

![Manajemen Roster Kelas dan Impor Excel CSV](docs/screenshots/16-roster-kelas.png)

---

### 4. Halaman Detail Ujian & Tombol Edit Draf
Menampilkan ringkasan identitas sekolah/guru, tautan Roster kelas, mode ID LJK, mode Paket A/B, pengaturan bentuk LJK & mode OMR, tabel komposisi 6 tipe soal beserta subtotal skor, serta pratinjau LJK. Untuk draf yang belum dipindai, tombol **Edit** aktif agar guru bisa mengubah ulang seluruh pengaturan kapan saja.

![Halaman Detail Draf Ujian](docs/screenshots/03-detail-draf.png)

---

### 5. Editor Kunci 6 Tipe Soal, Multi-Paket A/B & Pratinjau LJK Live
Pengaturan KKTP, bentuk opsi LJK (*Bulatan* vs *Kotak*), mode deteksi tanda OMR (*Otomatis / Bulatan / Silang × / Centang ✓*), **Identifikasi Siswa di LJK** (*Standar / Kode Biner / Bubble Absen 2-Digit*), **Mode 2 Paket Soal (A & B)** lengkap dengan tombol *Salin dari A ke B*, serta **Pratinjau LJK Live** secara *real-time*.

![Editor Kunci 6 Tipe Soal, Multi-Paket A/B dan Pratinjau LJK Live](docs/screenshots/04-kunci-ljk-live.png)

---

### 6. Rubrik & Tinggi Kotak Essay + Validasi Sebelum Simpan
Setiap soal Essay memiliki pengaturan skor maksimal, tinggi kotak jawaban cetak (`2–15` baris), dan rubrik penilaian. Sebelum menyimpan, SIKOREKSI memvalidasi seluruh konfigurasi (termasuk Kunci Paket B bila mode 2 paket aktif) dan menampilkan daftar kesalahan yang dapat diklik untuk langsung melompat ke kolom bermasalah.

![Editor Essay dan Validasi Sebelum Simpan](docs/screenshots/05-essay-validasi.png)

---

### 7. Scan Jawaban Siswa, Kamera Auto-Capture & Antrean OMR Lokal
Mendukung 4 cara input lembar jawaban tanpa koneksi internet: **Upload Foto LJK (Massal)**, **Upload Hasil Scan PDF multi-halaman** (ekstraktor gambar PDF murni offline), **Kamera HP Langsung dengan Auto-Capture & overlay perspektif 4 sudut**, dan **Input Manual**, diikuti antrean pemrosesan OMR batch.

![Scan Jawaban Siswa dan Antrean Lembar Terunggah](docs/screenshots/06-scan-antrean.png)

---

### 8. Pemeriksaan Otomatis (Auto-ID Roster, Paket A/B, Silang × / Centang ✓ / Bulatan)
Menampilkan pratinjau lembar kertas di sisi kiri (zoom, putar 90°, badge status **Auto-ID Biner**, **Paket A/B**, dan **Auto-Rotasi**) berdampingan dengan hasil pembacaan OMR untuk seluruh 6 tipe soal di sisi kanan — lengkap dengan lencana jenis tanda terdeteksi (**Silang ×**, **Centang ✓**, **Bulatan**), pencocokan kunci Isian Singkat, rekomendasi rubrik Essay, dan tombol **Verifikasi & Simpan Nilai Resmi**.

![Pemeriksaan Otomatis 6 Tipe Soal dengan Auto-ID, Paket A/B, Silang, Centang, dan Bulatan](docs/screenshots/07-pemeriksaan-6-tipe.png)

---

### 9. Kalibrasi Grid OMR Perspektif 4 Sudut (Homography 3×3)
Bila foto LJK miring ekstrem, terpotong, atau tidak menggunakan template bawaan, guru dapat menggeser 4 titik sudut hijau (**KA**, **KN**, **BN**, **BA**) langsung di atas foto untuk menyelaraskan proyeksi Homography 3×3 ke strip ID, gelembung Paket A/B, dan seluruh seksi soal sebelum memindai ulang.

![Modal Kalibrasi Grid OMR 4 Sudut](docs/screenshots/08-kalibrasi-omr.png)

---

### 10. Daftar Hasil Nilai Siswa & Pantauan Belum Mengumpulkan
Menampilkan rekap seluruh lembar yang telah diverifikasi guru, panel **Belum Mengumpulkan / Belum Dipindai** dari Roster tertaut, pencarian cepat (nama/kelas/no peserta), pengurutan (nama, nilai tertinggi/terendah, status ketuntasan), dan akses cepat ke detail koreksi siswa.

![Daftar Hasil Nilai Siswa](docs/screenshots/09-hasil-nilai.png)

---

### 11. Analisis Butir Soal & Rekomendasi Remedial / Pengayaan
Menghitung daya serap & kategori kesukaran (*Mudah*, *Sedang*, *Sulit*) seluruh butir objektif (PG, PG Kompleks, Benar/Salah, Menjodohkan — termasuk dukungan kunci gabungan Paket A | B), menyoroti soal paling mudah & paling sulit, serta mengelompokkan otomatis daftar siswa **Program Remedial** (< KKTP) dan **Program Pengayaan** (≥ KKTP).

![Analisis Butir Soal dan Rekomendasi Remedial Pengayaan](docs/screenshots/10-analisis-soal.png)

---

### 12. Laporan & Ekspor — Daftar Nilai Kelas Siap Cetak A4 & Ekspor Excel (CSV)
Menyediakan 5 pilihan dokumen dalam satu tempat: **Daftar Nilai Kelas** (lengkap dengan catatan siswa belum mengumpulkan), **Analisis Hasil Ulangan**, **Lembar Hasil Siswa** (rincian 6 tipe soal & Paket per siswa), **Template LJK Siap Scan**, dan **Ekspor Excel (CSV)** 16/17 kolom (otomatis menambah kolom `Paket` saat mode 2 paket aktif) ber-UTF-8 BOM dengan proteksi *formula injection*.

![Laporan Daftar Nilai Kelas Siap Cetak](docs/screenshots/11-laporan-daftar-nilai.png)

---

### 13. Laporan & Ekspor — Template LJK Satuan Siap Scan (6 Tipe Soal)
Menghasilkan LJK A4 siap cetak dengan 4 kotak fiducial hitam (pojok kiri-atas `24×24` lebih besar untuk auto-rotasi), header **Strip Biner 12-bit** / **Bubble Absen 2-Digit** dan gelembung **Paket A/B**, huruf panduan terang (`#cbd5e1`) agar tidak mengganggu OMR, 4 seksi objektif, kotak Isian Singkat, dan kotak Essay dengan tinggi garis sesuai pengaturan per soal.

![Template LJK Siap Scan 6 Tipe Soal](docs/screenshots/12-laporan-template-ljk.png)

---

### 14. Laporan & Ekspor — Cetak Batch LJK Personalisasi Roster & Selang-Seling Paket A/B
Dengan satu klik pada mode **Batch 1 Kelas (Personalisasi Roster)**, SIKOREKSI menghasilkan halaman LJK A4 siap cetak untuk seluruh siswa di Roster — tercetak nama, NISN, kode strip biner absen otomatis masing-masing siswa, serta distribusi paket **Semua A**, **Semua B**, atau **Selang-Seling (A / B)** untuk mencegah menyontek.

![Cetak Batch LJK Personalisasi Roster dan Selang-Seling Paket A/B](docs/screenshots/17-laporan-batch-ljk.png)

---

### 15. Pengaturan Sistem, Status Offline PWA & Backup / Restore JSON
Memantau status mode offline, mesin penyimpanan (`IndexedDB`), ukuran data lokal, dan status cache Service Worker (`sikoreksi-v3`), serta menyediakan fitur **Backup `.json`**, **Restore `.json`** (mendukung migrasi otomatis cadangan v1, v2, & v3), dan **Reset Data**.

![Pengaturan Offline dan Pencadangan Data](docs/screenshots/13-pengaturan-offline.png)

---

### 16. Antarmuka Responsif Mobile-First
Dirancang nyaman dipakai langsung di ponsel guru dengan header ringkas (`Lokal Siap`), tombol sentuh minimal `44px`, kartu nilai khusus layar kecil, dan bilah navigasi bawah 5 menu cepat (*Beranda*, *Kunci*, *Scan*, *Periksa*, *Menu*).

<table>
  <tr>
    <td align="center" width="50%">
      <img src="docs/screenshots/14-mobile-dashboard.png" alt="Tampilan Mobile Dashboard SIKOREKSI" width="320" /><br />
      <sub><strong>Dashboard Mobile</strong> (Header Lokal Siap &amp; Bottom Nav)</sub>
    </td>
    <td align="center" width="50%">
      <img src="docs/screenshots/15-mobile-hasil-nilai.png" alt="Tampilan Mobile Hasil Nilai SIKOREKSI" width="320" /><br />
      <sub><strong>Hasil Nilai Mobile</strong> (Kartu Sentuh Responsif)</sub>
    </td>
  </tr>
</table>

---

## Cara Menjalankan

### Opsi 1 — Langsung Buka File (Tanpa Server / 100% Offline)
Cukup buka file `index.html` langsung di browser modern (Chrome, Edge, Firefox, atau Safari):
```text
index.html
```
Semua skrip dimuat dengan `<script defer>` lokal tanpa ES module bundler sehingga berjalan langsung via protokol `file://`.

### Opsi 2 — Server Statis Lokal (Mengaktifkan PWA & Install Offline)
Jalankan server statis sederhana di folder proyek:

```bash
# Menggunakan Python 3
python -m http.server 8080

# Atau menggunakan Node.js (jika tersedia serve)
npx serve -l 8080 .
```

Lalu buka `http://localhost:8080` di browser. Service Worker (`sw.js`, cache `sikoreksi-v3`) akan otomatis menyimpan seluruh aset lokal agar aplikasi tetap terbuka meski perangkat tanpa internet.

> **Tips Mencoba Cepat:** Klik tombol **Muat Data Simulasi** di halaman Dashboard untuk langsung memuat 2 Roster kelas (`XI MIPA 2` & `X Fase E`) dan 2 ujian contoh — **Biologi (5 siswa terverifikasi + 1 siswa belum mengumpulkan)** dan **IPA Terpadu — Draf AKM 6 Tipe Soal (ID Biner + Multi-Paket A/B, belum dipindai, dapat diedit ulang & dicetak batch)**.

---

## Ringkasan Dukungan 6 Tipe Soal

| Tipe Soal | Opsi / Format | Deteksi / Penilaian | Pengaturan Khusus |
| :--- | :--- | :--- | :--- |
| **Pilihan Ganda (PG)** | 3–5 opsi (`A`–`E`) | OMR otomatis (`●` / `×` / `✓`) | Bobot per nomor & massal, dukungan Paket A/B |
| **PG Kompleks** | 3–6 opsi (`A`–`F`), multi-jawab | OMR multi-mark otomatis | Mode **Proporsional AKM** (≥ 0) atau **Tepat Semua**, Paket A/B |
| **Benar / Salah** | 2 opsi (`B` / `S`) | OMR otomatis (`●` / `×` / `✓`) | Bobot per nomor & massal, dukungan Paket A/B |
| **Menjodohkan** | 2–8 pasangan (`A`–`H`) | OMR otomatis (`●` / `×` / `✓`) | Jumlah pilihan kanan & bobot, dukungan Paket A/B |
| **Isian Singkat** | Teks singkat (variasi `\|`) | Pencocokan kunci otomatis + verifikasi guru | Opsi *case-sensitive*, rubrik catatan, bobot, Paket A/B |
| **Essay / Uraian** | Uraian bebas | Rekomendasi skor rubrik kata kunci + konfirmasi guru | Skor maks (0–100), **tinggi kotak 2–15 baris**, Paket A/B |

---

## Struktur Proyek

```text
sikoreksi/
├── index.html                  # Halaman utama SPA 9 tab + sub-tab Roster + modal kalibrasi & input manual
├── manifest.webmanifest        # Manifest PWA (installable mobile & desktop)
├── sw.js                       # Service Worker offline cache-first (sikoreksi-v3)
├── README.md                   # Dokumentasi & galeri 17 screenshot fitur
├── assets/
│   └── icon.svg                # Ikon vektor aplikasi SIKOREKSI
├── css/
│   └── styles.css              # Design system mobile-first + print stylesheet A4
├── js/
│   ├── icons.js                # Pustaka ikon SVG inline tanpa CDN
│   ├── scoring.js              # Mesin skor 6 tipe soal, multi-paket A/B, analisis butir & validasi draf
│   ├── omr.js                  # Mesin OMR Homography 3×3, auto-rotasi, strip biner 12-bit, bubble2, & multi-tanda
│   ├── pdf-extract.js          # Ekstraktor gambar scan PDF multi-halaman offline
│   ├── reports.js              # Generator Template & Batch LJK SVG, laporan cetak A4 & CSV 16/17 kolom
│   ├── store.js                # Penyimpanan IndexedDB/localStorage, skema v3, Roster & migrasi v1/v2→v3
│   ├── chart.js                # Grafik batang distribusi nilai Canvas 2D murni
│   └── app.js                  # Orkestrator UI, Roster, Multi-Paket A/B, Kamera Auto-Capture & OMR
├── tests/
│   ├── scoring.test.mjs        # Uji unit penilaian 6 tipe soal, multi-paket A/B, analisis & validasi
│   ├── omr.test.mjs            # Uji unit Homography 3×3, auto-rotasi, strip biner/bubble2, silang/centang/bulatan
│   ├── pdf-extract.test.mjs    # Uji unit ekstraksi halaman JPEG dari PDF biner
│   ├── reports.test.mjs        # Uji unit SVG LJK, batch personalisasi, escape XSS, laporan & CSV formula guard
│   ├── store.test.mjs          # Uji unit skema v3, Roster/parser Excel, missing students & migrasi v1/v2→v3
│   └── offline-audit.test.mjs  # Audit zero-CDN, kompatibilitas file://, SW v3 & aksesibilitas
└── docs/
    ├── screenshots/            # 17 screenshot fitur (desktop & mobile)
    └── superpowers/            # Spesifikasi desain & rencana implementasi v1, v2, & v3 Fase 1
```

---

## Pengujian Otomatis

Seluruh logika inti (OMR Homography 3×3 & Auto-ID, penilaian 6 tipe soal & Multi-Paket A/B, Roster, ekstraksi PDF, laporan/batch LJK/CSV, migrasi penyimpanan, dan audit 100% offline) diuji dengan runner bawaan Node.js tanpa library pengujian eksternal:

```bash
node --test tests/*.test.mjs
```

Cakupan pengujian saat ini: **59 tes otomatis** di 6 berkas suite (`scoring`, `omr`, `pdf-extract`, `reports`, `store`, dan `offline-audit`).
