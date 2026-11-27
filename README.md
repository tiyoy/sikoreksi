# SIKOREKSI — Aplikasi Pemeriksaan Hasil Ulangan Siswa (Offline)

**SIKOREKSI** adalah aplikasi web **mobile-first** untuk merancang Lembar Jawaban Komputer (LJK), memindai & mengoreksi jawaban siswa berbasis kertas secara otomatis (OMR lokal), menganalisis butir soal, hingga mencetak laporan evaluasi A4 dan ekspor Excel (CSV) — **100% offline, tanpa framework, tanpa dependensi eksternal, tanpa akun, dan tanpa API key**.

![Dashboard SIKOREKSI](docs/screenshots/01-dashboard.png)

---

## Ringkasan Keunggulan

- **100% Vanilla JavaScript & Zero Dependency**: Tidak memakai CDN, framework, library pihak ketiga, maupun server backend. Dapat dibuka langsung lewat `file://` maupun diinstal sebagai **PWA offline** (`sw.js` cache-first).
- **Deteksi OMR Multi-Tanda Lokal**: Membaca **bulatan terhitamkan (`●`)**, **tanda silang (`×`)**, dan **tanda checklist (`✓`)** pada pilihan berbentuk **Lingkaran (`○`)** maupun **Kotak (`[ ]`)**, lengkap dengan kompensasi pencahayaan/bayangan lokal.
- **6 Tipe Soal Lengkap**:
  1. **Pilihan Ganda (PG Tunggal)** — 3–5 opsi (`A`–`E`), bobot per soal.
  2. **PG Kompleks (Multi-Jawaban)** — 3–6 opsi (`A`–`F`), mode skor **Proporsional AKM (Parsial ≥ 0)** atau **Harus Tepat Semua (All-or-Nothing)**.
  3. **Benar / Salah** — opsi `B` / `S`, bobot per soal.
  4. **Menjodohkan** — 2–8 pilihan pasangan (`A`–`H`), bobot per soal.
  5. **Isian Singkat** — variasi kunci dipisahkan tanda `|` (mis. `Klorofil | Zat hijau daun`), opsi *case-sensitive*, dan tombol **Cek Kunci**.
  6. **Essay / Uraian** — skor maksimal per nomor, **tinggi kotak essay (2–15 baris)** per nomor & global, serta evaluasi kata kunci rubrik lokal.
- **Multi-Ujian & Alur Draf Aman**: Kelola beberapa ujian/draf sekaligus. Draf yang belum memiliki lembar pindaian bisa diedit ulang kapan saja lewat tombol **Edit** di halaman detail; ujian yang sudah dipindai otomatis mengunci struktur soal dan menyediakan **Duplikat Draf**.
- **Pratinjau LJK Live & Validasi Sebelum Simpan**: Perubahan jumlah soal, opsi, bentuk kotak/lingkaran, dan tinggi kotak essay langsung terlihat di panel pratinjau LJK. Validasi otomatis memblokir konfigurasi tidak lengkap dengan tautan klik-langsung ke kolom bermasalah.
- **Privasi Penuh di Perangkat**: Seluruh data disimpan di **IndexedDB** (dengan *fallback* `localStorage`), mendukung **Backup & Restore `.json`** (termasuk migrasi otomatis cadangan v1 → v2).

---

## Galeri Screenshot Semua Fitur

### 1. Dashboard Evaluasi & Distribusi Nilai
Menampilkan ringkasan identitas ujian aktif, 4 kartu KPI (*Siswa Diperiksa*, *Ketuntasan KKTP*, *Rata-Rata Kelas*, *Rentang Nilai*), grafik batang distribusi nilai (Canvas 2D murni), checklist alur kerja, serta tombol cepat **Muat Data Simulasi**.

![Dashboard SIKOREKSI](docs/screenshots/01-dashboard.png)

---

### 2. Daftar Multi-Ujian & Draf
Mendukung banyak ujian dalam satu perangkat dengan penanda status jelas (**Ujian Aktif**, **Dipindai**, dan **Draf — Belum Dipindai**), lengkap dengan tombol *Detail*, *Aktifkan*, *Duplikat*, dan *Hapus*.

![Daftar Ujian dan Draf](docs/screenshots/02-ujian-draf-list.png)

---

### 3. Halaman Detail Ujian & Tombol Edit Draf
Menampilkan ringkasan identitas sekolah/guru, pengaturan bentuk LJK & mode OMR, tabel komposisi 6 tipe soal beserta subtotal skor, serta pratinjau LJK. Untuk draf yang belum dipindai, tombol **Edit** aktif agar guru bisa mengubah ulang identitas, struktur soal, kunci, rubrik, dan layout LJK kapan saja.

![Halaman Detail Draf Ujian](docs/screenshots/03-detail-draf.png)

---

### 4. Editor Kunci 6 Tipe Soal & Pratinjau LJK Live
Pengaturan KKTP, bentuk opsi LJK (*Bulatan* vs *Kotak*), mode deteksi tanda OMR (*Otomatis / Bulatan / Silang × / Centang ✓*), mode skor PG Kompleks, jumlah soal & opsi untuk 6 tipe soal, dan editor interaktif berdampingan dengan **Pratinjau LJK Live** secara *real-time*.

![Editor Kunci 6 Tipe Soal dan Pratinjau LJK Live](docs/screenshots/04-kunci-ljk-live.png)

---

### 5. Rubrik & Tinggi Kotak Essay + Validasi Sebelum Simpan
Setiap soal Essay memiliki pengaturan skor maksimal, tinggi kotak jawaban cetak (`2–15` baris), dan rubrik penilaian. Sebelum menyimpan, SIKOREKSI memvalidasi seluruh konfigurasi dan menampilkan daftar kesalahan yang dapat diklik untuk langsung melompat ke kolom yang perlu diperbaiki.

![Editor Essay dan Validasi Sebelum Simpan](docs/screenshots/05-essay-validasi.png)

---

### 6. Scan Jawaban Siswa & Antrean OMR Lokal
Mendukung 4 cara input lembar jawaban tanpa koneksi internet: **Upload Foto LJK (Massal)**, **Upload Hasil Scan PDF multi-halaman** (ekstraktor JPEG/gambar PDF murni offline), **Kamera HP Langsung**, dan **Input Manual**, diikuti antrean pemrosesan OMR batch.

![Scan Jawaban Siswa dan Antrean Lembar Terunggah](docs/screenshots/06-scan-antrean.png)

---

### 7. Pemeriksaan Otomatis (Deteksi Silang ×, Centang ✓, Bulatan) & Verifikasi Guru
Menampilkan pratinjau lembar kertas di sisi kiri (zoom & putar 90°) berdampingan dengan hasil pembacaan OMR untuk seluruh 6 tipe soal di sisi kanan — lengkap dengan badge jenis tanda terdeteksi (**Silang ×**, **Centang ✓**, **Bulatan**), status benar/salah/ragu, pencocokan kunci Isian Singkat, rekomendasi rubrik Essay, dan tombol **Verifikasi & Simpan Nilai Resmi**.

![Pemeriksaan Otomatis 6 Tipe Soal dengan Deteksi Silang, Centang, dan Bulatan](docs/screenshots/07-pemeriksaan-6-tipe.png)

---

### 8. Kalibrasi Grid OMR 4 Sudut Interaktif
Bila foto LJK miring, terpotong, atau tidak menggunakan template bawaan, guru dapat menggeser 4 titik sudut hijau (**KA**, **KN**, **BN**, **BA**) langsung di atas foto untuk menyelaraskan titik sampling OMR ke semua seksi soal sebelum memindai ulang.

![Modal Kalibrasi Grid OMR 4 Sudut](docs/screenshots/08-kalibrasi-omr.png)

---

### 9. Daftar Hasil Nilai Siswa
Menampilkan rekap seluruh lembar yang telah diverifikasi guru beserta fitur pencarian cepat (nama/kelas/no peserta), pengurutan (nama, nilai tertinggi/terendah, status ketuntasan), dan akses cepat ke detail koreksi siswa.

![Daftar Hasil Nilai Siswa](docs/screenshots/09-hasil-nilai.png)

---

### 10. Analisis Butir Soal & Rekomendasi Remedial / Pengayaan
Menghitung daya serap & kategori kesukaran (*Mudah*, *Sedang*, *Sulit*) seluruh butir objektif (PG, PG Kompleks, Benar/Salah, Menjodohkan), menyoroti soal paling mudah & paling sulit, serta mengelompokkan otomatis daftar siswa **Program Remedial** (< KKTP) dan **Program Pengayaan** (≥ KKTP).

![Analisis Butir Soal dan Rekomendasi Remedial Pengayaan](docs/screenshots/10-analisis-soal.png)

---

### 11. Laporan & Ekspor — Daftar Nilai Kelas Siap Cetak A4 & Ekspor Excel (CSV)
Menyediakan 5 pilihan dokumen dalam satu tempat: **Daftar Nilai Kelas**, **Analisis Hasil Ulangan**, **Lembar Hasil Siswa** (rincian 6 tipe soal per siswa), **Template LJK Siap Scan**, dan **Ekspor Excel (CSV)** 16 kolom ber-UTF-8 BOM dengan proteksi *formula injection*.

![Laporan Daftar Nilai Kelas Siap Cetak](docs/screenshots/11-laporan-daftar-nilai.png)

---

### 12. Laporan & Ekspor — Template LJK Siap Scan (6 Tipe Soal)
Menghasilkan LJK A4 siap cetak dengan 4 kotak fiducial hitam di sudut, huruf panduan terang (`#cbd5e1`) agar tidak mengganggu OMR, pilihan berbentuk kotak atau bulatan untuk 4 seksi objektif, kotak Isian Singkat, dan kotak Essay dengan jumlah garis sesuai pengaturan per soal.

![Template LJK Siap Scan 6 Tipe Soal](docs/screenshots/12-laporan-template-ljk.png)

---

### 13. Pengaturan Sistem, Status Offline PWA & Backup / Restore JSON
Memantau status mode offline, mesin penyimpanan (`IndexedDB`), ukuran data lokal, dan status cache Service Worker (`sikoreksi-v2`), serta menyediakan fitur **Backup `.json`**, **Restore `.json`** (mendukung file cadangan v1 & v2), dan **Reset Data**.

![Pengaturan Offline dan Pencadangan Data](docs/screenshots/13-pengaturan-offline.png)

---

### 14. Antarmuka Responsif Mobile-First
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

Lalu buka `http://localhost:8080` di browser. Service Worker (`sw.js`, cache `sikoreksi-v2`) akan otomatis menyimpan seluruh aset lokal agar aplikasi tetap terbuka meski perangkat tanpa internet.

> **Tips Mencoba Cepat:** Klik tombol **Muat Data Simulasi** di halaman Dashboard untuk langsung memuat 2 ujian contoh — **Biologi (5 siswa terverifikasi)** dan **IPA Terpadu — Draf AKM 6 Tipe Soal (belum dipindai, dapat diedit ulang)**.

---

## Ringkasan Dukungan 6 Tipe Soal

| Tipe Soal | Opsi / Format | Deteksi / Penilaian | Pengaturan Khusus |
| :--- | :--- | :--- | :--- |
| **Pilihan Ganda (PG)** | 3–5 opsi (`A`–`E`) | OMR otomatis (`●` / `×` / `✓`) | Bobot per nomor & massal |
| **PG Kompleks** | 3–6 opsi (`A`–`F`), multi-jawab | OMR multi-mark otomatis | Mode **Proporsional AKM** (≥ 0) atau **Tepat Semua** |
| **Benar / Salah** | 2 opsi (`B` / `S`) | OMR otomatis (`●` / `×` / `✓`) | Bobot per nomor & massal |
| **Menjodohkan** | 2–8 pasangan (`A`–`H`) | OMR otomatis (`●` / `×` / `✓`) | Jumlah pilihan kanan & bobot |
| **Isian Singkat** | Teks singkat (variasi `\|`) | Pencocokan kunci otomatis + verifikasi guru | Opsi *case-sensitive*, rubrik catatan, bobot |
| **Essay / Uraian** | Uraian bebas | Rekomendasi skor rubrik kata kunci + konfirmasi guru | Skor maks (0–100) & **tinggi kotak 2–15 baris** |

---

## Struktur Proyek

```text
sikoreksi/
├── index.html                  # Halaman utama SPA 9 tab + modal kalibrasi & input manual
├── manifest.webmanifest        # Manifest PWA (installable mobile & desktop)
├── sw.js                       # Service Worker offline cache-first (sikoreksi-v2)
├── README.md                   # Dokumentasi & galeri screenshot fitur
├── assets/
│   └── icon.svg                # Ikon vektor aplikasi SIKOREKSI
├── css/
│   └── styles.css              # Design system mobile-first + print stylesheet A4
├── js/
│   ├── icons.js                # Pustaka ikon SVG inline tanpa CDN
│   ├── scoring.js              # Mesin skor 6 tipe soal, analisis butir & validasi draf
│   ├── omr.js                  # Mesin OMR lokal (fiducial, bulatan/silang/centang, 4 seksi)
│   ├── pdf-extract.js          # Ekstraktor gambar scan PDF multi-halaman offline
│   ├── reports.js              # Generator Template LJK SVG, laporan cetak A4 & CSV 16 kolom
│   ├── store.js                # Penyimpanan IndexedDB/localStorage, skema v2 & migrasi v1→v2
│   ├── chart.js                # Grafik batang distribusi nilai Canvas 2D murni
│   └── app.js                  # Orkestrator UI, alur multi-draf Detail→Edit & kamera/OMR
├── tests/
│   ├── scoring.test.mjs        # Uji unit penilaian 6 tipe soal, analisis & validasi
│   ├── omr.test.mjs            # Uji unit fiducial, bayangan, silang/centang/bulatan & 4 seksi
│   ├── pdf-extract.test.mjs    # Uji unit ekstraksi halaman JPEG dari PDF biner
│   ├── reports.test.mjs        # Uji unit SVG LJK, escape XSS, laporan & CSV formula guard
│   ├── store.test.mjs          # Uji unit skema v2, migrasi v1→v2 & duplikasi draf
│   └── offline-audit.test.mjs  # Audit zero-CDN, kompatibilitas file://, SW v2 & aksesibilitas
└── docs/
    ├── screenshots/            # 15 screenshot fitur (desktop & mobile)
    └── superpowers/            # Spesifikasi desain & rencana implementasi v1 & v2
```

---

## Pengujian Otomatis

Seluruh logika inti (OMR, penilaian 6 tipe soal, ekstraksi PDF, laporan/CSV, migrasi penyimpanan, dan audit 100% offline) diuji dengan runner bawaan Node.js tanpa library pengujian eksternal:

```bash
node --test tests/*.test.mjs
```

Cakupan pengujian saat ini: **42 tes otomatis** di 6 berkas suite (`scoring`, `omr`, `pdf-extract`, `reports`, `store`, dan `offline-audit`).
