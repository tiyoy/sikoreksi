# SIKOREKSI v3 — Fase 2 Design Specification
**Analisis Psikometri (Pengecoh, Daya Pembeda 27%, Tag TP/KD) & Mode Pemeriksaan Cepat**

- **Tanggal:** 2026-11-27
- **Status:** Draft untuk tinjauan pengguna
- **Cakupan:** Fase 2 dari roadmap SIKOREKSI v3 (lanjutan setelah Fase 1 selesai & terverifikasi 59/59 tes)
- **Prinsip Non-Negosiabel:** 100% Vanilla JavaScript, 0 dependensi eksternal, 0 CDN, 0 API key, 0 akun, kompatibel `file://` (`<script defer>`), mobile-first, PWA offline (`sw.js`), dan kompatibel mundur penuh dengan cadangan JSON `v1`, `v2`, dan `v3`.

---

## 1. Tujuan & Kriteria Keberhasilan

Fase 2 meningkatkan dua area berimpak tertinggi bagi guru setelah lembar jawaban selesai dipindai:

1. **Kualitas Evaluasi Pedagogis (Tab Analisis Soal & Laporan A4):**
   - **Analisis Pengecoh (*Distractor Analysis*):** Menampilkan distribusi jawaban tiap opsi (`A`–`E`/`H`, `B`/`S`, & kosong) beserta status efektivitas pengecoh (*Kunci*, *Efektif*, *Tidak Berfungsi*, *Menyesatkan*) secara aman pada ujian 1 paket maupun 2 paket (`Paket A` / `Paket B`).
   - **Daya Pembeda (*Discrimination Index* — 27% Kelompok Atas vs 27% Bawah):** Menghitung indeks `D = P_atas − P_bawah` dan klasifikasi standar (*Baik Sekali*, *Baik*, *Cukup*, *Jelek / Revisi*) dengan pelindung sampel kecil (`N < 4`).
   - **Tag TP / KD per Soal (Opsi C — Input Bebas + Terapkan Rentang + Normalisasi Otomatis):** Guru dapat menandai TP/KD pada seluruh **6 tipe soal** tanpa membuat tabel master terlebih dahulu, menghasilkan rekap ketuntasan kelas per TP/KD dan rekomendasi **remedial spesifik TP/KD** per siswa.
2. **Kecepatan Koreksi Massal (Tab Pemeriksaan Otomatis):**
   - **Mode Pemeriksaan Cepat:** Filter **Hanya Siswa Belum Diverifikasi**, filter **Perlu Perhatian** (*Ragu / Kosong / Ganda*), tombol **Verifikasi & Lanjut** (`Ctrl+Enter`), tombol **Lompat ke Soal Ragu Berikutnya** (`N`), dan **pintasan keyboard** aman-input beserta panduan pintasan (`?`).

---

## 2. Arsitektur & Pilihan Desain

Dipilih **Pendekatan 1 (Perluasan Modular di `js/scoring.js` + Skema v3 Aditif)**:
- Tidak menambah berkas `<script>` baru agar daftar precache `sw.js` dan kompatibilitas `file://` tetap ringkas.
- Field `tpTag` bersifat opsional (default `''`) sehingga `SCHEMA_VERSION` tetap `3` tanpa migrasi paksa bagi data lama.
- Semua fungsi analitik ditulis sebagai fungsi murni di `js/scoring.js`, dipakai bersama oleh UI tab Analisis (`js/app.js`) dan generator laporan cetak A4 (`js/reports.js`), serta diuji langsung di Node tanpa DOM.

---

## 3. Spesifikasi Data & Skema (`js/store.js`, `js/scoring.js`)

### 3.1 Helper Normalisasi TP/KD
Disediakan di `js/scoring.js` (diekspor pada `window.SIKOREKSI.scoring`):
- `cleanTpTag(raw)`: mengembalikan `String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 80)`.
- `normalizeTpTagKey(raw)`: mengembalikan `cleanTpTag(raw).toLowerCase()`.

### 3.2 Properti `tpTag` pada 6 Tipe Soal
Setiap objek butir soal pada `answerKey` memiliki field opsional `tpTag: ''`:
- `pgKeys[i]`: `{ num, key, weight, tpTag }`
- `pgKompleksKeys[i]`: `{ num, keys, weight, tpTag }`
- `benarSalahKeys[i]`: `{ num, key, weight, tpTag }`
- `menjodohkanKeys[i]`: `{ num, key, weight, tpTag }`
- `isianSingkatKeys[i]`: `{ num, key, weight, rubric, caseSensitive, tpTag }`
- `essayKeys[i]`: `{ num, rubric, maxScore, boxHeight, tpTag }`

### 3.3 Aturan Sinkronisasi & Kompatibilitas
- **Normalisasi (`js/store.js:normalizeSingleExam`):** Semua 6 array mempertahankan `tpTag: cleanTpTag(item && item.tpTag)`. Data cadangan `v1`, `v2`, dan `v3` tanpa `tpTag` otomatis mendapat `''`.
- **Multi-Paket A/B (`js/scoring.js:syncPacketBStructure` & `js/store.js`):** `tpTag` pada tiap item Paket B disinkronkan dari item dasar Paket A (`tpTag: cleanTpTag(base.tpTag)`), sehingga guru cukup mengisi TP/KD satu kali per nomor soal.
- **Validasi (`validateExamDraft`):** `tpTag` bersifat opsional dan **tidak** memblokir penyimpanan draf.
- **Data Simulasi (`createSampleState`):**
  - `bioExam` (5 siswa terverifikasi + 1 belum mengumpulkan) diberi `tpTag` realistis pada 5 PG & 1 Essay (mis. `TP 1 - Struktur Pembuluh`, `TP 2 - Mekanisme Sirkulasi`, `TP 3 - Analisis Arteri & Vena`) sehingga Analisis Pengecoh, Daya Pembeda (`N = 5`, `groupSize = 1`), Ketuntasan TP, dan Remedial per TP langsung terlihat saat memuat data simulasi.
  - `akmDraft` diberi `tpTag` contoh pada 6 tipe soal (`TP 1 - Fotosintesis`, `TP 2 - Ekosistem Air`) sebagai contoh editor draf.

---

## 4. Mesin Psikometri (`js/scoring.js`)

### 4.1 Daya Pembeda (*Discrimination Index* — 27% Atas vs 27% Bawah)
- **Pengurutan Siswa Terverifikasi:** Diurutkan menurun berdasarkan:
  1. `Number(s.stats.finalGrade || 0)` (desc)
  2. `Number(s.stats.totalScore || 0)` (desc)
  3. `String(s.studentName || '')` (asc, deterministik untuk nilai seri)
- **Ukuran Kelompok:**
  - Bila `N < 4`: `discrimination = null`, `discriminationLabel = 'Sampel < 4'`, `upperPct = null`, `lowerPct = null`, `groupSize = 0`, `discriminationInverted = false`.
  - Bila `N >= 4`: `groupSize = Math.max(1, Math.round(N * 0.27))`. Karena `2 * Math.round(0.27 * N) <= N` untuk semua `N >= 4`, kelompok atas (`sorted.slice(0, groupSize)`) dan kelompok bawah (`sorted.slice(N - groupSize)`) selalu saling lepas.
- **Rumus Indeks `D`:**
  - Untuk PG, Benar/Salah, Menjodohkan: rasio item siswa adalah `1` jika benar dan `0` jika salah/kosong.
  - Untuk PG Kompleks: rasio item siswa adalah `weight > 0 ? Math.min(1, Math.max(0, earned / weight)) : 0` (mendukung mode parsial AKM maupun exact).
  - `upperMean = sum(ratio in upper) / groupSize`, `lowerMean = sum(ratio in lower) / groupSize`.
  - `D = Number((upperMean - lowerMean).toFixed(2))`.
  - `upperPct = Math.round(upperMean * 100)`, `lowerPct = Math.round(lowerMean * 100)`.
- **Klasifikasi (`classifyDiscrimination(d)`):**
  - `d === null` → `'Sampel < 4'`
  - `d >= 0.40` → `'Baik Sekali'`
  - `d >= 0.30` → `'Baik'`
  - `d >= 0.20` → `'Cukup'`
  - `d < 0.20` → `'Jelek / Revisi'` (dengan `discriminationInverted: d < 0`).

### 4.2 Analisis Pengecoh (*Distractor Analysis*)
Fungsi `computeDistractorStats(verifiedSheets, spec)` menghitung distribusi pemilihan opsi:
- **Multi-Paket Guard:**
  - `computeItemAnalysis(sheets, answerKey, options)` menerima parameter opsional ke-3 `{ packetFilter: 'ALL' | 'A' | 'B' }` (default `'ALL'`, 100% kompatibel mundur).
  - Saat `isMultiPacket && (packetFilter === 'A' || packetFilter === 'B')`, `verifiedSheets` disaring hanya ke siswa paket terpilih dan kunci yang dipakai adalah kunci paket tersebut.
  - Saat `isMultiPacket && packetFilter === 'ALL'`, jika kunci Paket A berbeda dari Paket B pada nomor tertentu, `distractors` mengembalikan `{ options: [], emptyCount, emptyPct, effectiveCount: 0, nonFunctionalOpts: [], misleadingOpts: [], mixedPacketKeys: true }` agar huruf opsi Paket A dan Paket B yang tidak sejajar tidak tercampur menyesatkan. Jika kunci Paket A sama dengan Paket B, atau ujian 1 paket, analisis pengecoh dihitung penuh.
- **Status Tiap Opsi:**
  - Untuk **PG**, **Benar/Salah**, **Menjodohkan**:
    - Menghitung `count` dan `pct = Math.round((count / N) * 100)` untuk setiap huruf opsi valid + `emptyCount` / `emptyPct`.
    - Status setiap opsi:
      - `opt === expectedKey` → `'key'`
      - `count > keyCount` → `'misleading'` (pengecoh dipilih lebih banyak daripada kunci)
      - `pct >= 5` → `'effective'`
      - `pct < 5` → `'non-functional'`
  - Untuk **PG Kompleks** (multi-pilihan):
    - Menghitung frekuensi keterpilihan setiap huruf opsi `A..F` di antara `N` siswa + `emptyCount` (siswa yang tidak memilih opsi apa pun).
    - Status: `'key'` bila termasuk kunci; selain kunci: `'misleading'` bila `pct >= 50`, `'effective'` bila `pct >= 5`, `'non-functional'` bila `pct < 5`.
- **Ringkasan Pengecoh per Item:** `{ options, emptyCount, emptyPct, effectiveCount, nonFunctionalOpts, misleadingOpts, mixedPacketKeys }`.

### 4.3 Ketuntasan & Remedial Spesifik TP/KD (`computeTpMastery`)
- Memindai seluruh **6 tipe soal** (`pg`, `pgKompleks`, `benarSalah`, `menjodohkan`, `isianSingkat`, `essay`).
- Hanya butir dengan `cleanTpTag(item.tpTag) !== ''` yang dikelompokkan berdasarkan `normalizeTpTagKey(item.tpTag)`.
- Untuk setiap grup TP/KD:
  - `tagKey`: kunci normalisasi huruf kecil.
  - `label`: tampilan label asli pertama yang ditemui.
  - `itemLabels`: array kode soal (mis. `['PG #1', 'PG #2', 'Essay #1']`).
  - `itemCount`: jumlah butir dalam TP ini.
  - `maxScore`: total bobot/skor maksimal butir dalam TP ini.
  - Untuk setiap siswa terverifikasi `s` (memakai `resolveEffectiveAnswerKey(answerKey, s.packet)`):
    - `earned`: jumlah skor perolehan siswa pada butir-butir TP tersebut.
    - `pct`: `maxScore > 0 ? Number(((earned / maxScore) * 100).toFixed(1)) : 0`.
    - `passed`: `pct >= kktp`.
  - Ringkasan kelas: `avgPct` (rata-rata `pct` seluruh siswa, 1 desimal), `passCount`, `failCount`, `passPct = Math.round((passCount / N) * 100)`, `status = passPct >= 75 ? 'Tuntas Klasikal' : 'Perlu Penguatan'`.
- **`weakestTp`:** Grup TP dengan `avgPct` terendah (atau `null` jika tidak ada butir bertag / tidak ada siswa terverifikasi).
- **`studentWeakTps`:** Peta `{ [sheet.id]: [{ tagKey, label, pct }] }` berisi daftar TP di mana siswa memiliki `pct < kktp`, diurutkan dari `pct` terendah.
- **Kasus Batas (*Edge Cases*):**
  - Jika ujian hanya memiliki soal **Isian Singkat / Essay** (`totalObjectiveItems === 0`) tetapi memiliki `verified.length > 0`, `computeTpMastery` dan `remedialDetails` tetap dihitung penuh meskipun `items` objektif kosong (`[]`).
  - Jika hasil penyaringan `packetFilter` menghasilkan `0` siswa terverifikasi (`sampleSize === 0`), seluruh metrik mengembalikan nilai kosong aman (`items: []`, `revisionItems: []`, `tpMastery: { groups: [], weakestTp: null, studentWeakTps: {} }`, `remedialDetails: []`) tanpa pembagian nol (`NaN`).

### 4.4 Struktur Kembalian `computeItemAnalysis(sheets, answerKey, options)`
Mempertahankan **seluruh** properti lama dan menambahkan properti baru:
```js
{
  packetFilter: 'ALL' | 'A' | 'B',
  sampleSize: Number,
  items: [
    {
      type, typeLabel, num, key,
      correctCount, wrongCount, pctCorrect, pctWrong, difficulty,
      // Tambahan Fase 2:
      tpTag,
      discrimination,          // Number (-1..1) atau null jika N < 4
      discriminationLabel,     // 'Baik Sekali' | 'Baik' | 'Cukup' | 'Jelek / Revisi' | 'Sampel < 4'
      discriminationInverted,  // Boolean (D < 0)
      upperPct, lowerPct, groupSize,
      distractors: {
        options: [{ opt, count, pct, isKey, status }],
        emptyCount, emptyPct,
        effectiveCount, nonFunctionalOpts, misleadingOpts,
        mixedPacketKeys
      }
    }
  ],
  easiest,
  hardest,
  revisionItems,       // items dengan discrimination !== null && discrimination < 0.20
  tpMastery: {
    groups,
    weakestTp,
    studentWeakTps
  },
  remedialStudents,
  enrichmentStudents,
  remedialDetails      // [{ sheet, weakTps: [{ tagKey, label, pct }] }]
}
```

---

## 5. Pembaruan Laporan Cetak A4 (`js/reports.js`)

Pada `buildReportHtml('analisis-soal', stateOrExam, options)`:
- Mendukung `options.packetFilter` (`'ALL' | 'A' | 'B'`, default `'ALL'`).
- Tabel **Analisis Butir Soal** menampilkan 9 kolom (seluruh data di-escape via `escapeHtml`):
  `Butir Soal | TP / KD | Kunci | Benar | Salah | % Benar | Kesukaran | Daya Pembeda (D) | Distribusi Pengecoh`
- Jika `analysis.tpMastery.groups.length > 0`, menyisipkan bagian **Rekap Ketuntasan per TP / KD** tepat di bawah tabel butir soal (`TP / KD | Butir Soal | Rata-Rata Capaian | Tuntas KKTP | Status`).
- Pada kotak **Program Remedial**, jika siswa memiliki `weakTps.length > 0`, menampilkan daftar TP yang perlu diulang di samping nilai siswa (mis. `Candra Wijaya (50.0) — Perlu ulang: TP 2 - Mekanisme Sirkulasi (0%), TP 3 - Analisis Arteri & Vena (50%)`).

---

## 6. Spesifikasi Antarmuka & Mode Pemeriksaan Cepat (`index.html`, `css/styles.css`, `js/app.js`)

### 6.1 Editor Kunci — Tag TP/KD (Opsi C)
- `<datalist id="tp-tag-datalist"></datalist>` diisi otomatis dari seluruh `cleanTpTag` unik yang sudah digunakan di 6 tipe soal pada `draftAnswerKey`.
- Bilah **Tetapkan TP/KD ke Rentang Soal** (`#tp-range-bar`) ditempatkan tepat di bawah `.qtype-tabs`, dinamis mengikuti sub-tab tipe soal yang sedang aktif (`#tp-range-active-type`):
  - `#tp-range-from` (input number mulai nomor, default `1`)
  - `#tp-range-to` (input number sampai nomor)
  - `#tp-range-label` (input teks dengan `list="tp-tag-datalist"`, placeholder `Contoh: TP 1 - Fotosintesis`)
  - `#btn-apply-tp-range` (menerapkan `cleanTpTag` ke nomor `from..to` pada tipe soal aktif + menyinkronkan Paket B + memperbarui datalist)
  - `#btn-clear-tp-range` (mengosongkan `tpTag` pada rentang nomor tersebut)
- Setiap kartu soal di 6 tipe soal menampilkan input opsional ringkas `.tp-tag-input` (`list="tp-tag-datalist"`, `maxlength="80"`, `aria-label="Tag TP/KD soal ..."`). Bila `isExamLocked`, bilah & input otomatis ikut nonaktif.

### 6.2 Tab Analisis Soal
- `#analysis-packet-filter-bar` (tampil hanya saat `packetMode === 'ab'`): tombol pil `Semua`, `Paket A`, `Paket B` (`data-analysis-packet="ALL|A|B"`). Nilai filter tersimpan di state UI runtime (`analysisPacketFilter`) dan juga ikut diteruskan saat pengguna mencetak laporan `analisis-soal`.
- Grid highlight diperluas menjadi 4 kartu responsif:
  1. `Soal Paling Mudah` (`#analysis-easiest-num`, `#analysis-easiest-desc`)
  2. `Soal Paling Sulit` (`#analysis-hardest-num`, `#analysis-hardest-desc`)
  3. `Perlu Revisi (D < 0,20)` (`#analysis-revision-count`, `#analysis-revision-desc`)
  4. `TP / KD Terlemah` (`#analysis-weakest-tp`, `#analysis-weakest-tp-desc`)
- Bagian baru `#tp-mastery-section` (`hidden` bila tidak ada soal bertag TP/KD) dengan `#tp-mastery-list` berisi kartu/baris progres capaian kelas & persentase siswa tuntas per TP/KD.
- Tabel `#item-analysis-body` menambahkan kolom `TP / KD`, `Daya Pembeda`, dan `Distribusi Pengecoh` (pil mini dengan kelas `.dist-pill-key`, `.dist-pill-ok`, `.dist-pill-warn`, `.dist-pill-bad`, `.dist-pill-empty`).
- Daftar `#remedial-list` menampilkan chip siswa remedial sekaligus tag kecil TP/KD yang belum tuntas di bawah nama siswa.

### 6.3 Tab Pemeriksaan Otomatis — Mode Pemeriksaan Cepat & Pintasan Keyboard
- **Filter Antrean Siswa (Toolbar Atas):**
  - Toggle `#rev-filter-unverified` (`<input type="checkbox">`, "Hanya Belum Diverifikasi") yang menyaring opsi di `#select-student-review` dan tombol Prev/Next ke lembar dengan `!s.verified` (selalu menyertakan lembar yang sedang dibuka bila baru saja diverifikasi agar tidak melompat tiba-tiba sebelum diminta).
  - Penghitung `#rev-unverified-counter` (badge status, mis. `3 belum diverifikasi` atau `Semua terverifikasi`).
- **Bilah Pemeriksaan Cepat (`#rev-fast-bar`) di atas panel koreksi kanan:**
  - Tombol toggle `#btn-rev-filter-flagged`: **"Perlu Perhatian (<span id="rev-flagged-count">0</span>)"** — saat aktif (`aria-pressed="true"`), menyembunyikan kartu soal objektif yang berstatus `flag === 'ok'` sehingga guru hanya melihat soal `unclear`, `empty`, dan `double`. Jika 0 soal objektif bermasalah, tampilkan banner hijau `#rev-flagged-empty-note` ("Semua soal objektif terbaca jelas — siap diverifikasi!").
  - Tombol `#btn-rev-jump-flagged`: **"Soal Ragu Berikutnya (N)"** — menggulir dan menandai kartu soal bermasalah berikutnya dengan kelas `.is-kbd-active`.
  - Tombol `#btn-rev-shortcuts-help`: **"Pintasan (?)"** — membuka/menutup panel panduan `#rev-shortcuts-panel`.
- **Sticky Action Bar Bawah:**
  - `#btn-verify-next-student` (`btn-primary`): **Verifikasi & Lanjut (`Ctrl+Enter`)** — memverifikasi lembar aktif lalu otomatis memuat lembar belum terverifikasi berikutnya (melakukan *wrap-around* bila ada lembar belum terverifikasi sebelumnya; menampilkan toast konfirmasi bila seluruh lembar sudah terverifikasi).
  - `#btn-verify-student` (`btn-secondary`): **Verifikasi Saja** — tetap berada di lembar aktif (mempertahankan ID DOM yang ada agar kompatibel dengan audit & kebiasaan lama).
- **Aturan Pintasan Keyboard (`handleReviewKeydown`):**
  - Hanya aktif bila `currentTab === 'pemeriksaan'`, `#review-workspace` tidak tersembunyi, dan tidak ada modal terbuka (`#custom-modal`, `#calibration-modal`, `#manual-modal`).
  - `Ctrl+Enter` / `Meta+Enter`: selalu menjalankan `verifyCurrentSheet(true)` (berfungsi bahkan saat fokus berada di `<input>`/`<textarea>` skor).
  - Pintasan berikut diabaikan jika fokus berada di `INPUT`, `TEXTAREA`, `SELECT`, atau `isContentEditable`:
    - `Alt+ArrowLeft` atau `[` → lembar siswa sebelumnya.
    - `Alt+ArrowRight` atau `]` → lembar siswa berikutnya.
    - `f` / `F` → toggle filter **Perlu Perhatian**.
    - `n` / `N` → lompat & fokus ke kartu soal bermasalah berikutnya (atau kartu soal objektif tampak pertama bila tidak ada yang bermasalah).
    - `?` → toggle panel panduan pintasan `#rev-shortcuts-panel`.
    - Saat sebuah kartu objektif (`.review-pg-item[data-rev-section][data-rev-idx]`) aktif/terpilih (`activeReviewCard`):
      - `pg`: `A`–`E` (sesuai `optionsCount`) atau `1`–`5` mengisi jawaban & pindah fokus ke kartu tampak berikutnya; `0` / `Backspace` mengosongkan (`''`).
      - `benarSalah`: `B` atau `S` mengisi & maju; `0` / `Backspace` mengosongkan.
      - `menjodohkan`: `A`–`H` (sesuai `menjodohkanOptionsCount`) mengisi & maju; `0` / `Backspace` mengosongkan.
      - `pgKompleks`: `A`–`F` (sesuai `pgKompleksOptionsCount`) men-toggle huruf pada multi-jawaban tanpa langsung keluar kartu; `Enter` atau `ArrowDown` pindah ke kartu berikutnya.
  - Mengklik kartu objektif mana pun otomatis menyetel kartu tersebut sebagai `activeReviewCard` (dengan garis sorot `.is-kbd-active`).

### 6.4 Service Worker
- `CACHE_NAME` di [sw.js](file:///c:/Users/Public/Nitip/Codingan/Javascript/sikoreksi/sw.js) dinaikkan dari `'sikoreksi-v3'` ke `'sikoreksi-v3.2'`.

---

## 7. Strategi Pengujian (TDD)

1. **`tests/scoring.test.mjs`:**
   - Normalisasi `cleanTpTag` & `normalizeTpTagKey` + sinkronisasi `tpTag` di `syncPacketBStructure`.
   - Daya Pembeda 27%: `N < 4` mengembalikan `null` (`Sampel < 4`); `N = 5` & `N = 10` menghitung `D` eksak (`Baik Sekali`, `Baik`, `Cukup`, `Jelek / Revisi`, termasuk `D < 0` `inverted: true`); PG Kompleks parsial memakai rasio skor.
   - Analisis Pengecoh: deteksi `key`, `effective` (`>= 5%`), `non-functional` (`< 5%`), `misleading` (`count > keyCount`), `emptyCount`; guard `mixedPacketKeys: true` saat `packetMode === 'ab'` dan `packetFilter === 'ALL'` dengan kunci berbeda; perhitungan penuh saat `packetFilter === 'A'` atau `'B'`.
   - Ketuntasan TP/KD: pengelompokan case-insensitive lintas 6 tipe soal (PG + PGK + BS + Jodoh + Isian + Essay), `avgPct`, `passPct`, `weakestTp`, dan `remedialDetails` (`weakTps` per siswa remedial).
2. **`tests/store.test.mjs`:**
   - Persistensi & normalisasi `tpTag` di semua 6 tipe soal, fallback `''` pada cadangan v1/v2 lama, dan keberadaan contoh `tpTag` pada `createSampleState()`.
3. **`tests/reports.test.mjs`:**
   - Laporan `analisis-soal` menampilkan kolom `TP / KD`, `Daya Pembeda`, `Distribusi Pengecoh`, tabel `Rekap Ketuntasan per TP / KD`, detail TP belum tuntas di blok Remedial, dukungan `packetFilter`, serta escape XSS pada `tpTag` berbahaya (`<script>`).
4. **`tests/offline-audit.test.mjs`:**
   - Memverifikasi `sw.js` menggunakan `sikoreksi-v3.2`, seluruh ID DOM Fase 2 ada di `index.html`, handler keyboard & `computeTpMastery` terpasang di `js/app.js`, serta tetap 0 CDN/API eksternal.
