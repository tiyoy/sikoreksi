# SIKOREKSI — Aplikasi Pemeriksaan Hasil Ulangan Siswa (Offline)

**SIKOREKSI** adalah aplikasi web **mobile-first** untuk merancang Lembar Jawaban Komputer (LJK), memindai & mengoreksi jawaban siswa berbasis kertas secara otomatis (OMR lokal), mengelola Roster kelas, melakukan analisis psikometri & ketuntasan TP/KD, mengekspor buku kerja Excel asli (`.xlsx`), hingga mencetak laporan evaluasi A4 & LJK personalisasi massal — **100% offline, tanpa framework, tanpa dependensi eksternal, tanpa akun, dan tanpa API key**.

![Dashboard SIKOREKSI](docs/screenshots/01-dashboard.png)

---

## Ringkasan Keunggulan

- **100% Vanilla JavaScript & Zero Dependency**: Tidak memakai CDN, framework, library pihak ketiga, maupun server backend. Dapat dibuka langsung lewat `file://` maupun diinstal sebagai **PWA offline** (`sw.js`, cache `sikoreksi-v3.4`).
- **Mesin OMR Pro (Homography 3×3, Auto-Rotasi & Multi-Tanda)**:
  - Membaca **bulatan terhitamkan (`●`)**, **tanda silang (`×`)**, dan **tanda checklist (`✓`)** pada pilihan **Lingkaran (`○`)** maupun **Kotak (`[ ]`)**, dengan kompensasi pencahayaan/bayangan lokal.
  - **Transformasi Homography Perspektif 3×3** & penanda pojok kiri-atas (*TL fiducial*) asimetris (`24×24` vs `18×18`) untuk menangani foto miring/trapezoid dan **Auto-Rotasi otomatis (`0° / 90° / 180° / 270°`)**.
  - **Kamera Auto-Capture**: deteksi 4 sudut LJK *real-time* di viewfinder kamera, penjaga ketajaman (anti-blur), dan jepret otomatis dengan bunyi bip Web Audio lokal.
- **Roster Siswa per Kelas & Identifikasi Otomatis di LJK**:
  - Simpan daftar siswa per rombel dengan **impor tempel (*copy-paste*) langsung dari Excel / Google Sheets / CSV**.
  - Mendukung **2 mode ID otomatis di LJK**: **Strip Biner 12-bit** (untuk cetak batch LJK personalisasi per siswa) dan **Grid Gelembung Absen 2-Digit** (untuk LJK umum yang difotokopi), otomatis mencocokkan nama & NISN siswa dari Roster.
  - Memantau **Siswa Belum Mengumpulkan / Belum Dipindai** di Dashboard, Hasil Nilai, dan laporan cetak Daftar Nilai.
- **Multi-Paket Soal (`Paket A` & `Paket B`)**:
  - Editor kunci & rubrik paralel Paket A/B dengan sinkronisasi struktur otomatis, deteksi paket otomatis dari gelembung LJK, penilaian & analisis butir gabungan maupun terpisah per paket, serta cetak batch LJK **Semua A / Semua B / Selang-Seling (A/B)**.
- **6 Tipe Soal Lengkap + Penandaan TP/KD**:
  1. **Pilihan Ganda (PG Tunggal)** — 3–5 opsi (`A`–`E`), bobot per soal.
  2. **PG Kompleks (Multi-Jawaban)** — 3–6 opsi (`A`–`F`), mode skor **Proporsional AKM (Parsial ≥ 0)** atau **Harus Tepat Semua (All-or-Nothing)**.
  3. **Benar / Salah** — opsi `B` / `S`, bobot per soal.
  4. **Menjodohkan** — 2–8 pilihan pasangan (`A`–`H`), bobot per soal.
  5. **Isian Singkat** — variasi kunci dipisahkan tanda `|` (mis. `Klorofil | Zat hijau daun`), opsi *case-sensitive*, dan tombol **Cek Kunci**.
  6. **Essay / Uraian** — skor maksimal per nomor, **tinggi kotak essay (2–15 baris)** per nomor & global, serta evaluasi kata kunci rubrik lokal.
  - Setiap butir di seluruh 6 tipe soal dapat diberi **Tag TP/KD** (ketik bebas + saran otomatis + penetapan cepat per rentang nomor, mis. `No 1 s.d. 5 → TP 1 - Struktur Pembuluh`).
- **Mode Pemeriksaan Cepat (*Fast Review*)**:
  - Filter **Belum Diverifikasi**, filter **Hanya Perlu Perhatian (Ragu/Ganda/Kosong)**, tombol **Lompat ke Soal Ragu/Kosong**, tombol **Verifikasi & Lanjut**, serta **pintasan keyboard** penuh (`A`–`H`, `B`/`S`, `0`/`-`, `←`/`→`, `N`, `F`, `Ctrl+Enter`) untuk koreksi massal super cepat.
- **Analisis Psikometri & Ketuntasan TP/KD**:
  - **Indeks Daya Pembeda (D)** metode klasik kelompok atas–bawah 27% (*Sangat Baik*, *Baik*, *Cukup*, *Revisi*, *Buang/Terbalik*) dengan penjaga sampel `N ≥ 4`.
  - **Analisis Pengecoh (*Distractor Analysis*)** otomatis per opsi jawaban (*Kunci*, *Efektif ≥ 5%*, *Kurang Efektif < 5%*, *Mengecoh* bila lebih banyak dipilih kelompok atas).
  - **Rekap Ketuntasan per TP/KD** lintas seluruh 6 tipe soal + **Rekomendasi Remedial spesifik TP lemah per siswa** & filter analisis **Semua Paket / Paket A / Paket B**.
- **Ekspor Excel `.xlsx` Murni, CSV Indonesia & Salin Cepat e-Rapor**:
  - Generator **`.xlsx` multi-sheet murni JavaScript** (`js/xlsx.js` — ZIP Store + CRC32 + OOXML tanpa library eksternal) berisi 3 sheet siap pakai: **Daftar Nilai**, **Analisis Butir**, dan **Ketuntasan TP-KD**.
  - **Ekspor CSV** dengan pilihan pemisah **Titik Koma `;` (Excel Indonesia)** atau **Koma `,` (Internasional)** ber-UTF-8 BOM + proteksi *formula injection*.
  - **Salin Cepat ke Clipboard** untuk e-Rapor / Excel / Google Sheets (**Salin Kolom Nilai** maupun **Salin Tabel TSV**, opsi **Desimal Koma Indonesia `85,0`**) lengkap dengan *fallback* `file://`.
- **Berbagi Paket Ujian Antar Guru (MGMP), Penghemat Memori Foto & Mode Gelap**:
  - Ekspor/impor **1 paket ujian `.json`** (mode **Template Kunci/LJK tanpa data siswa** maupun **Lengkap dengan lembar siswa**) secara aditif tanpa menimpa ujian lain.
  - **Penghemat Memori Foto (*Storage Saver*)** untuk menghapus lampiran foto/PDF hanya pada lembar yang **sudah terverifikasi** — membebaskan penyimpanan IndexedDB tanpa kehilangan nilai, jawaban, maupun analisis.
  - **Mode Gelap (*Dark Mode*)** persisten (termasuk grafik Canvas 2D adaptif) dengan penjaga pratinjau & cetak `@media print` tetap kertas putih bersih.
- **Asisten Lokal AI/FAQ Guru (100% Offline Tanpa API Key)**:
  - Tombol **Tanya Asisten** di sudut kanan bawah (desktop) / ikon asisten di header atas & Sidebar (mobile) membuka ruang obrolan lokal tanpa internet dan tanpa API key (`js/assistant.js`).
  - Memahami pertanyaan bahasa Indonesia sehari-hari dengan normalisasi sinonim, toleransi salah ketik (*fuzzy typo*), **30 topik panduan & troubleshooting SIKOREKSI**, saran pertanyaan otomatis sesuai tab aktif, tombol aksi buka tab langsung, serta **8 kueri sadar konteks ujian aktif** (status progres, jumlah belum diverifikasi, daftar remedial spesifik TP, siswa belum mengumpulkan, rata-rata kelas, butir sulit/revisi, ketuntasan TP/KD, dan pemakaian memori foto).
- **Privasi Penuh di Perangkat**: Seluruh data disimpan di **IndexedDB** (dengan *fallback* `localStorage`), mendukung **Backup & Restore `.json`** penuh dengan migrasi otomatis cadangan **v1 / v2 → v3**.

---

## Galeri Screenshot Semua Fitur

### 1. Dashboard Evaluasi, Distribusi Nilai & Pantauan Siswa Belum Dipindai
Menampilkan ringkasan identitas ujian aktif, 4 kartu KPI (*Siswa Diperiksa*, *Ketuntasan KKTP*, *Rata-Rata Kelas*, *Rentang Nilai*), grafik batang distribusi nilai (Canvas 2D murni), checklist alur kerja, tombol cepat **Muat Data Simulasi**, tombol **Mode Gelap**, serta panel peringatan **Siswa Belum Mengumpulkan / Belum Dipindai** dari Roster kelas tertaut.

![Dashboard SIKOREKSI](docs/screenshots/01-dashboard.png)

---

### 2. Daftar Multi-Ujian, Draf & Impor Paket Ujian (MGMP)
Mendukung banyak ujian dalam satu perangkat dengan penanda status jelas (**Ujian Aktif**, **Dipindai**, dan **Draf — Belum Dipindai**), sub-tab cepat ke **Daftar Siswa (Roster Kelas)**, tombol **Impor Paket Ujian (MGMP)** secara aditif, serta aksi *Detail*, *Aktifkan*, *Duplikat*, dan *Hapus*.

![Daftar Ujian dan Draf](docs/screenshots/02-ujian-draf-list.png)

---

### 3. Manajemen Daftar Siswa (Roster Kelas) & Impor Tempel Excel/CSV
Kelola daftar siswa per kelas/rombel dengan nomor absen `1–255` sebagai kode otomatis LJK. Guru cukup menyalin kolom dari Excel, Google Sheets, atau CSV lalu menempelkannya ke kotak **Impor Cepat** untuk mengisi tabel siswa secara instan.

![Manajemen Roster Kelas dan Impor Excel CSV](docs/screenshots/16-roster-kelas.png)

---

### 4. Halaman Detail Ujian, Edit Draf & Berbagi Paket MGMP
Menampilkan ringkasan identitas sekolah/guru, tautan Roster kelas, mode ID LJK, mode Paket A/B, pengaturan bentuk LJK & mode OMR, tombol **Bagikan Template (MGMP)** & **Bagikan Lengkap (.json)**, tabel komposisi 6 tipe soal beserta subtotal skor, serta pratinjau LJK. Untuk draf yang belum dipindai, tombol **Edit** aktif agar guru bisa mengubah ulang seluruh pengaturan kapan saja.

![Halaman Detail Draf Ujian](docs/screenshots/03-detail-draf.png)

---

### 5. Editor Kunci 6 Tipe Soal, Tag TP/KD Cepat, Multi-Paket A/B & Pratinjau LJK Live
Pengaturan KKTP, bentuk opsi LJK (*Bulatan* vs *Kotak*), mode deteksi tanda OMR (*Otomatis / Bulatan / Silang × / Centang ✓*), **Identifikasi Siswa di LJK** (*Standar / Kode Biner / Bubble Absen 2-Digit*), **Mode 2 Paket Soal (A & B)** lengkap dengan tombol *Salin dari A ke B*, **Bilah Tetapkan Tag TP/KD Cepat per Rentang Nomor**, serta **Pratinjau LJK Live** secara *real-time*.

![Editor Kunci 6 Tipe Soal, Tag TP/KD, Multi-Paket A/B dan Pratinjau LJK Live](docs/screenshots/04-kunci-ljk-live.png)

---

### 6. Rubrik & Tinggi Kotak Essay + Validasi Sebelum Simpan
Setiap soal Essay memiliki pengaturan skor maksimal, tinggi kotak jawaban cetak (`2–15` baris), tag TP/KD, dan rubrik penilaian. Sebelum menyimpan, SIKOREKSI memvalidasi seluruh konfigurasi (termasuk Kunci Paket B bila mode 2 paket aktif) dan menampilkan daftar kesalahan yang dapat diklik untuk langsung melompat ke kolom bermasalah.

![Editor Essay dan Validasi Sebelum Simpan](docs/screenshots/05-essay-validasi.png)

---

### 7. Scan Jawaban Siswa, Kamera Auto-Capture & Antrean OMR Lokal
Mendukung 4 cara input lembar jawaban tanpa koneksi internet: **Upload Foto LJK (Massal)**, **Upload Hasil Scan PDF multi-halaman** (ekstraktor gambar PDF murni offline), **Kamera HP Langsung dengan Auto-Capture & overlay perspektif 4 sudut**, dan **Input Manual**, diikuti antrean pemrosesan OMR batch.

![Scan Jawaban Siswa dan Antrean Lembar Terunggah](docs/screenshots/06-scan-antrean.png)

---

### 8. Pemeriksaan Otomatis & Mode Pemeriksaan Cepat (*Fast Review*)
Menampilkan pratinjau lembar kertas di sisi kiri (zoom, putar 90°, badge status **Auto-ID Biner**, **Paket A/B**, dan **Auto-Rotasi**) berdampingan dengan **Bilah Pemeriksaan Cepat** (*Filter Hanya Perlu Perhatian*, *Lompat ke Soal Ragu/Kosong*, *Pintasan Keyboard*, *Hanya Belum Diverifikasi*, dan *Verifikasi & Lanjut*) serta hasil pembacaan OMR untuk seluruh 6 tipe soal lengkap dengan lencana jenis tanda (**Silang ×**, **Centang ✓**, **Bulatan**), pencocokan kunci Isian Singkat, dan rekomendasi rubrik Essay.

![Pemeriksaan Otomatis 6 Tipe Soal dan Mode Pemeriksaan Cepat](docs/screenshots/07-pemeriksaan-6-tipe.png)

---

### 9. Kalibrasi Grid OMR Perspektif 4 Sudut (Homography 3×3)
Bila foto LJK miring ekstrem, terpotong, atau tidak menggunakan template bawaan, guru dapat menggeser 4 titik sudut hijau (**KA**, **KN**, **BN**, **BA**) langsung di atas foto untuk menyelaraskan proyeksi Homography 3×3 ke strip ID, gelembung Paket A/B, dan seluruh seksi soal sebelum memindai ulang.

![Modal Kalibrasi Grid OMR 4 Sudut](docs/screenshots/08-kalibrasi-omr.png)

---

### 10. Daftar Hasil Nilai Siswa, Salin Cepat e-Rapor & Pantauan Belum Mengumpulkan
Menampilkan rekap seluruh lembar yang telah diverifikasi guru (termasuk lencana Paket A/B), bilah **Salin Kolom Nilai (e-Rapor)** & **Salin Tabel (Excel/Sheets)** dengan pilihan **Desimal Koma Indonesia (`85,0`)**, panel **Belum Mengumpulkan / Belum Dipindai** dari Roster tertaut, pencarian cepat, pengurutan, dan akses langsung ke detail koreksi siswa.

![Daftar Hasil Nilai Siswa dan Salin Cepat e-Rapor](docs/screenshots/09-hasil-nilai.png)

---

### 11. Analisis Butir Soal, Psikometri (Daya Pembeda & Pengecoh) & Ketuntasan TP/KD
Menghitung tingkat kesukaran (*Mudah*, *Sedang*, *Sulit*), **Indeks Daya Pembeda (D)** kelompok 27% atas–bawah, **Distribusi & Efektivitas Pengecoh** setiap opsi jawaban, **Ketuntasan Kelas per TP/KD** lintas 6 tipe soal dengan progress bar visual, filter **Semua Paket / Paket A / Paket B**, serta daftar **Program Remedial spesifik TP lemah** dan **Program Pengayaan**.

![Analisis Butir Soal, Psikometri, Ketuntasan TP/KD dan Remedial](docs/screenshots/10-analisis-soal.png)

---

### 12. Laporan & Ekspor — Excel `.XLSX` 3-Sheet, CSV Indonesia & Cetak A4
Menyediakan 6 aksi utama dalam satu tempat: **Daftar Nilai Kelas**, **Analisis Hasil Ulangan** (lengkap dengan psikometri & ketuntasan TP/KD), **Lembar Hasil Siswa**, **Template LJK Siap Scan**, **Unduh Excel (`.XLSX`) 3-Sheet Asli** (*Daftar Nilai*, *Analisis Butir*, *Ketuntasan TP-KD*), dan **Ekspor CSV** dengan pilihan pemisah `;` (Excel Indonesia) atau `,` serta tombol **Salin Cepat e-Rapor / TSV**.

![Laporan Daftar Nilai Kelas, Excel XLSX dan CSV Indonesia](docs/screenshots/11-laporan-daftar-nilai.png)

---

### 13. Laporan & Ekspor — Template LJK Satuan Siap Scan (6 Tipe Soal)
Menghasilkan LJK A4 siap cetak dengan 4 kotak fiducial hitam (pojok kiri-atas `24×24` lebih besar untuk auto-rotasi), header **Strip Biner 12-bit** / **Bubble Absen 2-Digit** dan gelembung **Paket A/B**, huruf panduan terang (`#cbd5e1`) agar tidak mengganggu OMR, 4 seksi objektif, kotak Isian Singkat, dan kotak Essay dengan tinggi garis sesuai pengaturan per soal.

![Template LJK Siap Scan 6 Tipe Soal](docs/screenshots/12-laporan-template-ljk.png)

---

### 14. Laporan & Ekspor — Cetak Batch LJK Personalisasi Roster & Selang-Seling Paket A/B
Dengan satu klik pada mode **Batch 1 Kelas (Personalisasi Roster)**, SIKOREKSI menghasilkan halaman LJK A4 siap cetak untuk seluruh siswa di Roster — tercetak nama, NISN, kode strip biner absen otomatis masing-masing siswa, serta distribusi paket **Semua A**, **Semua B**, atau **Selang-Seling (A / B)** untuk mencegah menyontek.

![Cetak Batch LJK Personalisasi Roster dan Selang-Seling Paket A/B](docs/screenshots/17-laporan-batch-ljk.png)

---

### 15. Pengaturan Sistem, Penghemat Memori Foto, Mode Gelap & Backup / Restore JSON
Memantau status mode offline, mesin penyimpanan (`IndexedDB`), ukuran foto tersimpan, dan status cache Service Worker (`sikoreksi-v3.3`), serta menyediakan **Penghemat Memori Foto** (hapus foto lembar terverifikasi tanpa kehilangan nilai), tombol **Mode Gelap**, **Backup `.json`**, **Restore `.json`** (mendukung migrasi otomatis cadangan **v1, v2, maupun v3**), dan **Reset Data**.

![Pengaturan Offline, Storage Saver dan Pencadangan Data](docs/screenshots/13-pengaturan-offline.png)

---

### 16. Mode Gelap (*Dark Mode*) Persisten & Ramah Mata
Dirancang nyaman untuk sesi koreksi malam hari dengan kontras tinggi di seluruh panel, tabel, checklist, dan grafik batang Canvas 2D — sementara pratinjau LJK & hasil cetak `@media print` tetap dipertahankan sebagai kertas putih bersih.

![Mode Gelap Dashboard SIKOREKSI](docs/screenshots/18-dark-mode.png)

---

### 17. Asisten Lokal AI/FAQ Guru (100% Offline Tanpa API Key)
Guru dapat bertanya langsung seperti berbicara dengan AI untuk mencari panduan penggunaan seluruh fitur SIKOREKSI maupun mengecek kondisi ujian aktif (*status progres, siswa remedial & TP lemah, siswa belum mengumpulkan, rata-rata kelas, soal perlu revisi, hingga memori foto*) lengkap dengan saran cepat per tab dan tombol navigasi langsung — seluruhnya diproses lokal di browser tanpa API key.

![Asisten Lokal AI FAQ SIKOREKSI Tanpa API Key](docs/screenshots/19-asisten-lokal.png)

---

### 18. Antarmuka Responsif Mobile-First
Dirancang nyaman dipakai langsung di ponsel guru dengan header ringkas (`Lokal Siap`), tombol ganti tema cepat, tombol sentuh minimal `44px`, kartu nilai khusus layar kecil, dan bilah navigasi bawah 5 menu cepat (*Beranda*, *Kunci*, *Scan*, *Periksa*, *Menu*).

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

Lalu buka `http://localhost:8080` di browser. Service Worker (`sw.js`, cache `sikoreksi-v3.4`) akan otomatis menyimpan seluruh aset lokal agar aplikasi tetap terbuka meski perangkat tanpa internet.

> **Tips Mencoba Cepat:** Klik tombol **Muat Data Simulasi** di halaman Dashboard untuk langsung memuat 2 Roster kelas (`XI MIPA 2` & `X Fase E`) dan 2 ujian contoh — **Biologi (5 siswa terverifikasi lengkap dengan tag TP/KD + 1 siswa belum mengumpulkan)** dan **IPA Terpadu — Draf AKM 6 Tipe Soal (ID Biner + Multi-Paket A/B + TP/KD, belum dipindai, dapat diedit ulang & dicetak batch)**.

---

## Ringkasan Dukungan 6 Tipe Soal

| Tipe Soal | Opsi / Format | Deteksi / Penilaian | Pengaturan Khusus |
| :--- | :--- | :--- | :--- |
| **Pilihan Ganda (PG)** | 3–5 opsi (`A`–`E`) | OMR otomatis (`●` / `×` / `✓`) | Bobot per nomor & massal, Tag TP/KD, Paket A/B |
| **PG Kompleks** | 3–6 opsi (`A`–`F`), multi-jawab | OMR multi-mark otomatis | Mode **Proporsional AKM** (≥ 0) atau **Tepat Semua**, Tag TP/KD, Paket A/B |
| **Benar / Salah** | 2 opsi (`B` / `S`) | OMR otomatis (`●` / `×` / `✓`) | Bobot per nomor & massal, Tag TP/KD, Paket A/B |
| **Menjodohkan** | 2–8 pasangan (`A`–`H`) | OMR otomatis (`●` / `×` / `✓`) | Jumlah pilihan kanan & bobot, Tag TP/KD, Paket A/B |
| **Isian Singkat** | Teks singkat (variasi `\|`) | Pencocokan kunci otomatis + verifikasi guru | Opsi *case-sensitive*, rubrik catatan, bobot, Tag TP/KD, Paket A/B |
| **Essay / Uraian** | Uraian bebas | Rekomendasi skor rubrik kata kunci + konfirmasi guru | Skor maks (0–100), **tinggi kotak 2–15 baris**, Tag TP/KD, Paket A/B |

---

## Struktur Proyek

```text
sikoreksi/
├── index.html                  # Halaman utama SPA 9 tab + sub-tab Roster + modal kalibrasi & input manual
├── manifest.webmanifest        # Manifest PWA (installable mobile & desktop)
├── sw.js                       # Service Worker offline cache-first (sikoreksi-v3.4)
├── README.md                   # Dokumentasi & galeri 19 screenshot fitur
├── assets/
│   └── icon.svg                # Ikon vektor aplikasi SIKOREKSI
├── css/
│   └── styles.css              # Design system mobile-first + Dark Mode + Chat Asisten + print A4
├── js/
│   ├── icons.js                # Pustaka ikon SVG inline tanpa CDN
│   ├── scoring.js              # Mesin skor 6 tipe soal, multi-paket A/B, psikometri (D, pengecoh, TP/KD) & validasi
│   ├── omr.js                  # Mesin OMR Homography 3×3, auto-rotasi, strip biner 12-bit, bubble2, & multi-tanda
│   ├── pdf-extract.js          # Ekstraktor gambar scan PDF multi-halaman offline
│   ├── reports.js              # Generator Template & Batch LJK SVG, laporan A4, CSV (;/,) & clipboard e-Rapor
│   ├── xlsx.js                 # Generator buku kerja Excel .xlsx 3-sheet murni JS (ZIP Store + CRC32 + OOXML)
│   ├── store.js                # IndexedDB/localStorage, skema v3, Roster, Storage Saver, paket MGMP & migrasi v1/v2→v3
│   ├── assistant.js            # Asisten lokal AI/FAQ 30 topik + NLP sinonim/typo Indonesia + 8 kueri konteks ujian aktif
│   ├── chart.js                # Grafik batang distribusi nilai Canvas 2D murni (adaptif Light/Dark Mode)
│   └── app.js                  # Orkestrator UI, Asisten Lokal, Fast Review, Roster, Paket A/B, Kamera & Dark Mode
├── tests/
│   ├── scoring.test.mjs        # Uji unit 6 tipe soal, multi-paket A/B, daya pembeda, pengecoh, TP/KD & validasi
│   ├── omr.test.mjs            # Uji unit Homography 3×3, auto-rotasi, strip biner/bubble2, silang/centang/bulatan
│   ├── pdf-extract.test.mjs    # Uji unit ekstraksi halaman JPEG dari PDF biner
│   ├── reports.test.mjs        # Uji unit SVG LJK, batch, laporan psikometri, CSV (; / ,), clipboard e-Rapor & XSS
│   ├── xlsx.test.mjs           # Uji unit ZIP/CRC32/OOXML .xlsx 3-sheet (diverifikasi Python zipfile + ElementTree)
│   ├── store.test.mjs          # Uji unit skema v3, Roster, Storage Saver, paket MGMP & migrasi v1/v2→v3
│   ├── assistant.test.mjs      # Uji unit mesin NLP/FAQ lokal, toleransi typo, 8 kueri konteks ujian & fallback aman
│   └── offline-audit.test.mjs  # Audit zero-CDN, file://, SW v3.4, Fast Review, Dark Mode, Asisten & aksesibilitas
└── docs/
    ├── screenshots/            # 19 screenshot fitur (desktop, Dark Mode, Asisten Lokal & mobile)
    └── superpowers/            # Spesifikasi desain & rencana implementasi v1, v2, v3 Fase 1–3 & Asisten Lokal
```

---

## Pengujian Otomatis

Seluruh logika inti (OMR Homography 3×3 & Auto-ID, penilaian 6 tipe soal & Multi-Paket A/B, psikometri & ketuntasan TP/KD, ekstraksi PDF, laporan/batch LJK/CSV/clipboard e-Rapor, workbook Excel `.xlsx`, Storage Saver, paket MGMP, Asisten Lokal AI/FAQ, migrasi penyimpanan, dan audit 100% offline/Dark Mode) diuji dengan runner bawaan Node.js tanpa library pengujian eksternal:

```bash
node --test tests/*.test.mjs
```

Cakupan pengujian saat ini: **85 tes otomatis** di 8 berkas suite (`scoring`, `omr`, `pdf-extract`, `reports`, `xlsx`, `store`, `assistant`, dan `offline-audit`).
