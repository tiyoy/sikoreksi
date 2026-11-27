# SIKOREKSI — Desain Asisten Lokal AI/FAQ Guru (Offline Tanpa API Key)

**Tanggal:** 2026-11-27  
**Status:** Menunggu tinjauan pengguna  
**Target Versi:** SIKOREKSI v3.4 (`sw.js` cache `sikoreksi-v3.4`)

---

## 1. Tujuan, Konteks & Batasan Global

### 1.1 Tujuan
Menyediakan **Asisten Lokal SIKOREKSI** di dalam aplikasi sehingga guru dapat bertanya langsung dengan bahasa Indonesia sehari-hari — seolah bertanya kepada AI — untuk mendapatkan panduan langkah demi langkah penggunaan aplikasi, pemecahan masalah (*troubleshooting*), serta ringkasan kondisi ujian aktif saat ini, **100% offline di perangkat guru tanpa API key dan tanpa koneksi internet**.

### 1.2 Batasan Wajib (Invarian Proyek)
- **Zero Dependency & Zero Network:** 100% Vanilla JavaScript murni, tanpa library eksternal, tanpa CDN, tanpa model WASM/ONNX eksternal, tanpa API key, tanpa akun.
- **Kompatibel `file://` & PWA Offline:** Modul baru `js/assistant.js` menggunakan pola classic UMD/IIFE (`window.SIKOREKSI.assistant` + `module.exports`), dimuat lewat `<script defer src="./js/assistant.js"></script>` di `index.html`, dan di-*precache* pada `sw.js` (`CACHE_NAME = 'sikoreksi-v3.4'`).
- **Keamanan XSS Penuh:** Seluruh keluaran mesin `js/assistant.js` berupa **objek data terstruktur murni** (bukan string HTML). Lapisan tampilan di `js/app.js` wajib meng-*escape* seluruh teks pengguna, teks jawaban, nama ujian/siswa, dan chip menggunakan `reports.escapeHtml()`.
- **Aksesibilitas, Mobile-First & Dark Mode:**
  - Desktop (`>= 768px`): Tombol mengambang (**"Tanya Asisten"**) di pojok kanan bawah + tombol di footer Sidebar membuka panel chat mengambang (`400px × min(580px, 78vh)`) tanpa meninggalkan tab kerja aktif.
  - Mobile (`< 768px`): Tombol mengambang disembunyikan agar tidak menutupi `bottom-nav`; dibuka melalui tombol ikon di header mobile (di sebelah tombol Mode Gelap) atau tombol di drawer Sidebar → membuka panel chat layar penuh dengan target sentuh `>= 44px`.
  - Mendukung penuh `[data-theme="dark"]`, `@media (prefers-reduced-motion: reduce)`, dan disembunyikan total pada `@media print` (`.no-print`).
  - Tidak mengubah skema penyimpanan ujian (`SCHEMA_VERSION = 3` tetap utuh; riwayat obrolan bersifat sementara per sesi di memori agar tidak membebani kuota IndexedDB dan tetap bersih untuk privasi).

---

## 2. Arsitektur Modul `js/assistant.js`

Modul `js/assistant.js` ditempatkan setelah `store.js` dan sebelum `app.js` pada `index.html` sehingga dapat membaca (secara opsional & aman) `window.SIKOREKSI.scoring` dan `window.SIKOREKSI.store` — sekaligus tetap dapat menerima objek `context` mentah saat diuji unit di Node.js.

### 2.1 Antarmuka Publik (`window.SIKOREKSI.assistant` & `module.exports`)

| Fungsi / Konstanta | Tanda Tangan | Deskripsi |
| :--- | :--- | :--- |
| `KNOWLEDGE_BASE` | `ReadonlyArray<FaqEntry>` | Basis pengetahuan terstruktur (30 topik panduan & *troubleshooting* SIKOREKSI v1–v3). |
| `normalizeText(text)` | `(string) -> string` | Huruf kecil, bersihkan tanda baca, normalisasi singkatan & sinonim guru Indonesia, tokenisasi. |
| `tokenize(text)` | `(string) -> string[]` | Memecah teks ternormalisasi menjadi token bermakna (buang *stopword* ringan + *stemming* imbuhan Indonesia sederhana). |
| `editDistanceBounded(a, b, maxDist)` | `(string, string, number) -> number` | Damerau-Levenshtein terbatas (`maxDist = 2`) untuk toleransi salah ketik ringan (mis. `kalbirasi`→`kalibrasi`, `exel`→`excel`, `erapor`→`erapor`). |
| `getWelcomeMessage(activeTab, context)` | `(string, AssistantContext?) -> AssistantReply` | Menghasilkan sapaan awal personal sesuai status ujian aktif + saran pertanyaan relevan untuk tab saat ini. |
| `getSuggestedQuestions(activeTab, context)` | `(string, AssistantContext?) -> string[]` | Mengembalikan 4–5 pertanyaan cepat yang relevan dengan `activeTab` (plus 1 kueri konteks ujian bila ujian aktif memiliki data). |
| `answerQuestion(query, context)` | `(string, AssistantContext?) -> AssistantReply` | Mesin utama penjawab pertanyaan guru (sapaan/terima kasih → intent konteks ujian aktif → skor hybrid FAQ → *fallback* cerdas dengan 3 topik terdekat). |

### 2.2 Bentuk Objek `AssistantContext` & `AssistantReply`

```js
// Input konteks (opsional, read-only snapshot dari app.js)
AssistantContext = {
  activeTab: 'dashboard' | 'data-ujian' | 'kunci-jawaban' | 'scan-jawaban' | 'pemeriksaan' | 'hasil-nilai' | 'analisis-soal' | 'laporan' | 'pengaturan',
  state: appState,        // state v3 aktif (exams, activeExamId, rosters)
  exam: activeExam,       // hasil store.getActiveExam(state)
  roster: activeRoster,   // roster tertaut (atau null)
  attachmentStats: { verifiedCount, verifiedBytes, unverifiedCount, unverifiedBytes, totalCount, totalBytes } | null
}

// Output murni data (ZERO raw HTML)
AssistantReply = {
  kind: 'greeting' | 'live-context' | 'faq' | 'fallback',
  topicId: string | null,
  category: string,          // mis. 'Panduan Scan & OMR', 'Status Ujian Aktif', 'Ekspor & e-Rapor'
  title: string,
  summary: string,           // ringkasan jawaban 1–3 kalimat
  steps: string[],           // daftar langkah bernomor / poin data (0..N)
  tip: string | null,        // kotak tips praktis (opsional)
  actions: Array<{
    label: string,           // mis. 'Buka Tab Scan Jawaban'
    actionType: 'switch-tab' | 'open-sample' | 'toggle-theme',
    target: string           // mis. 'scan-jawaban', 'laporan', 'pengaturan'
  }>,
  followUps: string[],       // 2–3 pertanyaan lanjutan yang bisa langsung diklik
  confidence: number         // 0.0 .. 1.0
}
```

---

## 3. Mesin NLP Lokal Indonesia (Hybrid Intent + TF-IDF + Fuzzy Typo)

### 3.1 Pipeline Normalisasi Bahasa Guru Indonesia
1. **Casefold & pembersihan karakter:** Ubah ke huruf kecil, ganti pemisah (`-`, `/`, `_`, `,`, `.`, `?`, `!`, `(`, `)`) menjadi spasi, hapus karakter kontrol.
2. **Peta Sinonim & Bahasa Sehari-hari (`SYNONYM_MAP`):** Memetakan frasa & kata tidak baku sebelum tokenisasi:
   - `e rapor`, `erapor`, `e-rapor`, `raport`, `rapor` → `erapor`
   - `exel`, `excell`, `xls`, `xlsx`, `spreadsheet`, `sheets` → `excel`
   - `donlot`, `download`, `unduh`, `export`, `ekspor`, `simpan excel` → `ekspor`
   - `ngoreksi`, `koreksi`, `periksa`, `nilai otomatis`, `grading` → `periksa`
   - `pindai`, `foto`, `kamera`, `potret`, `scan`, `jepret` → `scan`
   - `miring`, `terbalik`, `rotasi`, `putar`, `ga kebaca`, `tidak terbaca`, `gagal baca`, `blur`, `buram`, `gelap` → token terkait `kalibrasi` / `omr` / `rotasi`
   - `silang`, `centang`, `ceklis`, `checklist`, `bulatan`, `kotak`, `arsir`, `hitamkan` → `tanda` / `ljk`
   - `paket a`, `paket b`, `dua paket`, `2 paket`, `multipaket`, `selang seling`, `nyontek`, `menyontek` → `paket`
   - `remed`, `remedial`, `remidi`, `tidak tuntas`, `belum tuntas`, `di bawah kkm`, `dibawah kktp`, `kkm` → `remedial` / `kktp`
   - `tp`, `kd`, `cp`, `tujuan pembelajaran`, `kompetensi dasar`, `indikator` → `tpkd`
   - `daya beda`, `daya pembeda`, `diskriminasi`, `pengecoh`, `distraktor`, `psikometri`, `revisi soal` → `psikometri`
   - `daftar siswa`, `absen`, `rombel`, `peserta`, `roster`, `belum kumpul`, `belum mengumpulkan` → `roster`
   - `memori`, `penuh`, `storage`, `penyimpanan`, `hapus foto`, `bersihkan foto`, `hemat memori`, `berat`, `lemot` → `memori`
   - `gelap`, `dark mode`, `dark`, `malam`, `tema`, `terang`, `silau` → `tema`
   - `mgmp`, `bagikan`, `share`, `kirim guru`, `template ujian`, `impor ujian` → `mgmp`
   - `backup`, `cadangan`, `restore`, `pulihkan`, `pindah hp`, `pindah laptop`, `hilang` → `backup`
   - `shortcut`, `pintasan`, `keyboard`, `cepat`, `fast review`, `ragu`, `ganda`, `kosong` → `cepat`
   - `offline`, `tanpa internet`, `kuota`, `api key`, `apikey`, `akun`, `login`, `privasi`, `aman` → `offline`
3. **Stopword Ringan & Stemming Indonesia Sederhana:**
   - Hapus kata sambung umum (*yang, dan, di, ke, dari, untuk, dengan, pada, ini, itu, saya, aku, kita, bisa, boleh, dong, sih, ya, kah, nya, tolong, mau, tanya, gimana, bagaimana, cara, apakah, apa, kenapa, mengapa, kok*) untuk indeks TF-IDF — namun **pertahankan kata tanya konteks** (*berapa, siapa, mana, sekarang, saat ini, status*) khusus untuk deteksi *Live Context Intent*!
   - *Stemming* sufiks ringan (`-nya`, `-kah`, `-lah`, `-kan`, `-an`) dan prefiks ringan (`meng-`/`men-`/`mem-`/`me-`, `di-`, `ter-`, `ber-`) hanya bila sisa akar kata `>= 4` huruf agar tidak merusak kata pendek (`pg`, `ljk`, `omr`, `csv`, `pdf`, `kktp`, `tpkd`).

### 3.2 Penilaian Skor & Pengambilan Keputusan (`answerQuestion`)
1. **Input kosong / terlalu pendek (`< 2` karakter bermakna):** Kembalikan panduan ramah dengan saran topik sesuai tab aktif (`kind: 'greeting'`).
2. **Sapaan & Terima Kasih (`halo`, `hai`, `pagi`, `siang`, `sore`, `malam`, `terima kasih`, `makasih`, `oke`, `sip`, `siapa kamu`):** Balas singkat hangat sebagai Asisten Lokal SIKOREKSI (tanpa API key) + saran pertanyaan tab aktif (`kind: 'greeting'`).
3. **8 Intent Sadar Konteks Ujian Aktif (*Live Context Queries*, prioritas tertinggi saat sinyal konteks terpenuhi):**
   Dipicu hanya bila pertanyaan mengandung sinyal kueri data/status (mis. *berapa, siapa, mana, daftar, cek, status, ringkasan, saat ini, sekarang, ujian saya, kelas saya, memori saya*) DAN topik target cocok — sedangkan pertanyaan prosedur (*"bagaimana cara..."*, *"apa itu..."*, *"kenapa..."*) tetap diarahkan ke panduan FAQ!
   - `live-status`: Ringkasan ujian aktif (judul, kelas, total soal per 6 tipe, jumlah lembar terverifikasi vs menunggu, status terkunci/draf, saran langkah berikutnya).
   - `live-unverified`: Jumlah lembar menunggu verifikasi + daftar hingga 5 nama siswa pertama + tombol langsung ke `pemeriksaan`.
   - `live-remedial`: Jumlah & daftar siswa dengan nilai `< KKTP` beserta TP/KD terlemah masing-masing (memanfaatkan `scoring.computeItemAnalysis`) + tombol ke `analisis-soal`.
   - `live-missing`: Daftar siswa di Roster tertaut yang belum mengumpulkan / belum dipindai (memanfaatkan `store.computeMissingRosterStudents`), atau info bahwa Roster belum ditautkan + tombol ke `data-ujian` / `hasil-nilai`.
   - `live-grades`: Rata-rata kelas, nilai tertinggi, nilai terendah, KKTP, dan persentase ketuntasan (memanfaatkan `scoring.computeClassStats`) + tombol ke `hasil-nilai`.
   - `live-hard-revision`: Soal paling sulit, soal paling mudah, dan daftar butir dengan `D < 0,20` yang perlu revisi (atau info butuh `N >= 4`) + tombol ke `analisis-soal`.
   - `live-tp-mastery`: Ringkasan ketuntasan per TP/KD + TP terlemah saat ini (atau panduan menandai TP/KD jika belum ada tag) + tombol ke `analisis-soal` / `kunci-jawaban`.
   - `live-storage`: Jumlah foto lembar terverifikasi & ukuran penyimpanan yang bisa dibebaskan via Penghemat Memori Foto (memanfaatkan `store.computeAttachmentStats`) + tombol ke `pengaturan`.
4. **Skoring Hybrid Basis Pengetahuan FAQ (30 Topik):**
   Untuk setiap entri FAQ, hitung:
   - **Phrase Match Bonus:** Kecocokan frasa persis di `phrases` / `title` (+4.0 per frasa, di-cap agar tidak mendominasi palsu).
   - **Weighted TF-IDF Exact Token Match:** Bobot lebih tinggi untuk token di `keywords` (2.2×) dan `title` (1.8×) dibanding `tags`/`summary` (1.0×), dikalikan IDF pra-hitung atas 30 dokumen.
   - **Fuzzy Typo Match (Damerau-Levenshtein ≤ 1 untuk kata 4–6 huruf, ≤ 2 untuk kata ≥ 7 huruf):** Memberi 0.72× bobot kecocokan eksak bila kata guru salah ketik ringan (mis. `"kalbirasi omr"`, `"ekpsor exel"`, `"remedila"`).
   - **Contextual Tab Tie-Breaker:** Tambahan halus `+0.25` jika entri terkait dengan `activeTab` agar pertanyaan ambigu (mis. *"cara simpan"*) memprioritaskan konteks layar yang sedang dibuka guru.
   - **Coverage Penalty & Ambang Keyakinan (`THRESHOLD = 2.0`):**
     - Jika skor tertinggi `>= THRESHOLD`: kembalikan `kind: 'faq'` dengan topik terbaik + 2–3 `followUps` dari topik terkait.
     - Jika skor tertinggi `< THRESHOLD`: kembalikan `kind: 'fallback'` yang jujur menyatakan pertanyaan belum ada di panduan lokal, namun menampilkan **3 topik terdekat** sebagai chip `followUps` yang bisa langsung diklik guru!

### 3.3 Cakupan 30 Topik `KNOWLEDGE_BASE`
1. `quick-start`: Alur cepat mulai koreksi dari nol & tombol Muat Data Simulasi
2. `create-edit-draft`: Membuat ujian baru, mengedit draf, dan memahami kunci struktur setelah dipindai
3. `duplicate-exam`: Duplikat draf untuk kelas paralel / ulangan susulan
4. `six-question-types`: Ringkasan 6 tipe soal & bobot penilaian
5. `pg-kompleks-scoring`: Perbedaan mode skor PG Kompleks Proporsional AKM vs Tepat Semua
6. `isian-essay-rubric`: Cara menulis variasi kunci Isian Singkat (`|`), *case-sensitive*, tinggi kotak & rubrik Essay
7. `tp-kd-tagging`: Cara mengisi Tag TP/KD cepat per rentang nomor & saran otomatis
8. `roster-import`: Membuat Roster Kelas & impor tempel (*copy-paste*) dari Excel/Sheets/CSV
9. `missing-students`: Memantau siswa belum mengumpulkan / belum dipindai
10. `ljk-id-modes`: Memilih mode ID LJK (Standar vs Strip Biner 12-bit vs Bubble Absen 2-Digit)
11. `multi-packet-ab`: Membuat & mengoreksi ujian 2 Paket (Paket A & Paket B)
12. `print-ljk-batch`: Mencetak Template LJK satuan & Batch 1 Kelas personalisasi Roster (selang-seling A/B)
13. `scan-methods`: 4 cara input jawaban (Upload Foto Massal, PDF Multi-Halaman, Kamera Auto-Capture, Input Manual)
14. `camera-autocapture`: Tips menggunakan Kamera Auto-Capture agar cepat mengunci & tidak buram
15. `omr-marks-shapes`: Bentuk LJK Lingkaran vs Kotak dan tanda jawaban Bulatan (`●`), Silang (`×`), Centang (`✓`)
16. `omr-troubleshooting`: Solusi bila LJK tidak terbaca, foto miring/terbalik, atau bayangan gelap
17. `omr-calibration`: Cara menggunakan Kalibrasi Grid OMR 4 Sudut (KA, KN, BN, BA)
18. `fast-review-mode`: Mode Pemeriksaan Cepat (*Filter Perlu Perhatian*, *Lompat Soal Ragu*, *Verifikasi & Lanjut*)
19. `keyboard-shortcuts`: Daftar lengkap pintasan keyboard pemeriksaan cepat (`A`–`H`, `B`/`S`, `0`/`-`, `←`/`→`, `N`, `F`, `Ctrl+Enter`)
20. `verify-official-grades`: Kenapa nilai belum muncul di Hasil Nilai/Analisis (wajib Verifikasi Guru)
21. `copy-erapor`: Cara salin cepat kolom nilai ke e-Rapor atau tabel ke Excel/Sheets (desimal koma `85,0`)
22. `export-xlsx`: Cara unduh Excel `.xlsx` 3-sheet asli (Daftar Nilai, Analisis Butir, Ketuntasan TP-KD)
23. `export-csv-indonesia`: Perbedaan pemisah CSV Titik Koma (`;`) Excel Indonesia vs Koma (`,`)
24. `psychometrics-d-distractor`: Cara membaca Indeks Daya Pembeda (D) & Analisis Pengecoh opsi
25. `tp-mastery-remedial`: Cara membaca Ketuntasan per TP/KD & rekomendasi Remedial spesifik TP lemah
26. `print-pdf-reports`: Cara mencetak Daftar Nilai, Analisis, Lembar Hasil Siswa, atau simpan ke PDF A4
27. `mgmp-sharing`: Cara berbagi paket ujian antar guru MGMP (Template vs Lengkap) & impor aditif
28. `storage-saver`: Cara memakai Penghemat Memori Foto agar ruang penyimpanan lega tanpa kehilangan nilai
29. `dark-mode`: Cara mengganti Mode Gelap / Terang & jaminan hasil cetak tetap putih bersih
30. `offline-backup-privacy`: Cara kerja 100% offline/PWA tanpa API key, privasi data lokal, dan Backup/Restore `.json` (v1/v2/v3)

---

## 4. Desain Antarmuka & Integrasi UI

### 4.1 Titik Pemicu & Tata Letak
- **Desktop (`>= 768px`):**
  - Tombol mengambang `#btn-assistant-fab` (`.assistant-fab`, `position: fixed; right: 22px; bottom: 22px; z-index: 42;`, kelas `no-print`) dengan ikon *bot/sparkles* + teks `"Tanya Asisten"`.
  - Tombol tambahan di footer Sidebar `#btn-assistant-sidebar` (tepat di atas `#btn-theme-toggle-sidebar`) untuk akses konsisten dari navigasi kiri.
- **Mobile (`< 768px`):**
  - `.assistant-fab` disembunyikan (`display: none`) agar tidak pernah menutupi `.bottom-nav`.
  - Tombol ikon `#btn-assistant-mobile` ditambahkan di `.mobile-header-actions` (di sebelah `#btn-theme-toggle-mobile`, target sentuh `>= 44×44px`), dan `#btn-assistant-sidebar` tetap tersedia saat drawer Sidebar dibuka.

### 4.2 Panel Obrolan (`#assistant-panel`)
- Elemen `<section id="assistant-panel" class="assistant-panel hidden no-print" role="dialog" aria-modal="false" aria-label="Asisten Lokal SIKOREKSI">` ditempatkan di tingkat atas `<body>` (setara modal/drawer).
- **Struktur 4 bagian:**
  1. **Header (`.assistant-head`):** Ikon asisten, judul `"Asisten SIKOREKSI"`, lencana `"Offline · Tanpa API Key"`, tombol `#btn-assistant-reset` (*Reset Obrolan*), dan tombol `#btn-assistant-close` (*Tutup*).
  2. **Area Pesan (`#assistant-messages`, `role="log"`, `aria-live="polite"`):**
     - Gelembung pengguna (`.chat-msg-user`, rata kanan, aksen emerald/navy).
     - Gelembung asisten (`.chat-msg-bot`, rata kiri) berisi badge kategori, judul tebal, ringkasan, daftar `<ol>` langkah (bila ada), kotak tips (`.chat-tip`, bila ada), deretan tombol aksi cepat (`.chat-action-btn` yang memanggil `switchTab(...)`, memuat simulasi, atau toggle tema lalu menutup panel di mobile), serta chip pertanyaan lanjutan (`.chat-chip`).
     - Indikator mengetik 3 titik halus (`.chat-typing`, ~220 ms; instan tanpa jeda bila `prefers-reduced-motion: reduce`).
  3. **Bilah Saran Kontekstual (`#assistant-quick-chips`):** Chip horizontal gulir-mudah berisi saran pertanyaan sesuai tab yang sedang aktif; diperbarui otomatis setiap kali guru berpindah tab!
  4. **Form Input (`#assistant-form`):** `<input type="text" id="assistant-input" maxlength="240" placeholder="Tanya cara pakai SIKOREKSI atau status ujian...">` + tombol kirim `#btn-assistant-send` (`>= 44px`).

### 4.3 Integrasi & Pengamanan di `js/app.js`
- **Proteksi Pintasan Keyboard Fast Review:** `isAnyModalOpen()` tetap memblokir modal, dan `handleReviewKeydown()` otomatis mengabaikan tombol saat fokus berada di dalam `#assistant-panel` (atau `#assistant-input`) sehingga mengetik `A`–`F`, `N`, atau `Enter` di chat tidak pernah memodifikasi jawaban siswa yang sedang dibuka! Tombol `Escape` menutup `#assistant-panel` saat panel terbuka.
- **Sinkronisasi Tab:** Saat `switchTab(tabId)` dipanggil, panggil `refreshAssistantSuggestions()` agar chip cepat langsung menyesuaikan dengan tab baru.
- **Ikon Baru di `js/icons.js`:** Tambahkan ikon vektor lokal `bot` (atau `messageCircle`) dan `send` (zero CDN).
- **Service Worker (`sw.js`):** Naikkan `CACHE_NAME = 'sikoreksi-v3.4'` dan tambahkan `'./js/assistant.js'` ke `PRECACHE_ASSETS`.

---

## 5. Rencana Pengujian & Verifikasi

1. **Suite Unit Baru (`tests/assistant.test.mjs`):**
   - Uji `normalizeText`, `tokenize`, dan `editDistanceBounded`.
   - Uji kecocokan pertanyaan bahasa alami guru & sinonim di berbagai kategori (cetak batch LJK, PG Kompleks AKM, OMR miring/kalibrasi, salin e-Rapor, `.xlsx`, MGMP, Storage Saver, Dark Mode, offline tanpa API key).
   - Uji toleransi salah ketik ringan (`"kalbirasi omr"`, `"ekpsor exel"`, `"salin ke erapor"`, `"remedila"`).
   - Uji seluruh **8 intent sadar konteks ujian aktif** menggunakan `store.createSampleState()` (Biologi 5 siswa terverifikasi + 1 belum kumpul + tag TP/KD) dan saat ujian kosong (zero sheets / tanpa roster), memastikan tidak pernah throw/NaN.
   - Uji *fallback* pertanyaan di luar topik (`"resep nasi goreng spesial"`) mengembalikan `kind === 'fallback'` dengan 3 saran topik terdekat.
   - Uji `getSuggestedQuestions` menghasilkan saran berbeda & relevan untuk tiap tab utama.
   - Uji keamanan: input XSS (`<img src=x onerror=alert(1)>`) dan teks sangat panjang tidak memecah atau mengeksekusi apa pun.
2. **Pembaruan Audit Offline (`tests/offline-audit.test.mjs`):**
   - Tambahkan `'js/assistant.js'` ke `PROD_FILES`, validasi `sw.js` `CACHE_NAME = 'sikoreksi-v3.4'` + precache `'./js/assistant.js'`, validasi `<script defer src="./js/assistant.js">`, semua DOM ID asisten (`btn-assistant-fab`, `btn-assistant-sidebar`, `btn-assistant-mobile`, `assistant-panel`, `assistant-messages`, `assistant-quick-chips`, `assistant-form`, `assistant-input`, `btn-assistant-send`, `btn-assistant-reset`, `btn-assistant-close`), Dark Mode & `.no-print`, serta pastikan `js/app.js` menjaga `handleReviewKeydown` saat fokus di dalam `#assistant-panel`.
3. **Verifikasi End-to-End:**
   - `node --check` pada seluruh 11 berkas JS (`sw.js` + 10 berkas `js/*.js`).
   - `node --test tests/*.test.mjs` lulus 100% di seluruh 8 suite uji.
   - Smoke test HTTP lokal pada seluruh **16 aset produksi** (`200 OK`).
   - Tangkapan layar baru Asisten Lokal (terbuka di atas workspace) + pembaruan `README.md`.
