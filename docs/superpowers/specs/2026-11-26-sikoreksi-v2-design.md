# Spesifikasi Desain: SIKOREKSI v2 (Multi-Tipe Soal, OMR Silang/Checklist, Pratinjau LJK Live & Draf Multi-Ujian)

**Tanggal:** 2026-11-26  
**Status:** Menunggu review pengguna  
**Dasar:** Pengembangan di atas [2026-11-26-sikoreksi-design.md](./2026-11-26-sikoreksi-design.md) dengan tetap mematuhi seluruh batasan inti (Vanilla JS murni, zero framework, zero dependency/CDN, tanpa akun, tanpa API key, mobile-first, 100% offline `file://` & PWA).

---

## 1. Ringkasan Fitur Baru

1. **Deteksi OMR Multi-Tanda**: Mengenali jawaban berupa **bulatan terhitamkan (`fill`)**, **tanda silang (`cross` / `×`)**, dan **tanda centang/checklist (`check` / `✓`)** secara lokal via Canvas 2D — baik untuk opsi berbentuk lingkaran maupun kotak cetak `[ ]`.
2. **6 Tipe Soal Lengkap**:
   - **PG (Pilihan Ganda Tunggal)**: `0–100` soal, `3–5` opsi (`A–E`), kunci tunggal, bobot.
   - **PG Kompleks (Multi-Jawaban)**: `0–50` soal, `3–6` opsi (`A–F`), kunci ≥ 1 huruf, pilihan mode skor (`partial` proporsional AKM atau `exact` tepat semua), bobot.
   - **Benar / Salah**: `0–50` soal, opsi `B` / `S`, kunci `B` atau `S`, bobot.
   - **Menjodohkan**: `0–30` pasangan soal kiri → pilihan kanan `2–8` huruf (`A–H`), kunci tunggal per baris, bobot.
   - **Isian Singkat**: `0–30` soal, kunci teks (variasi benar dipisah `|`), opsi *case-sensitive* opsional, rubrik/catatan opsional, bobot, pencocokan lokal otomatis + konfirmasi guru.
   - **Essay / Uraian**: `0–20` soal, rubrik/kata kunci, skor maksimal, **tinggi kotak essay** (`2–15` baris, global *default* + dapat diatur per soal), rekomendasi skor berbasis kata kunci rubrik + konfirmasi guru.
3. **Pratinjau LJK Live**: Pratinjau LJK real-time pada halaman editor/kunci jawaban yang menampilkan semua bagian aktif (frame 4-fiducial OMR + Isian Singkat + kotak Essay sesuai tinggi baris yang diatur) dan sinkron 100% dengan koordinat mesin OMR.
4. **Validasi Sebelum Simpan**: Validasi terstruktur sebelum menyimpan draf/kunci jawaban (mencegah simpan bila belum valid, menampilkan daftar error yang dapat diklik untuk fokus ke bagian/field bermasalah).
5. **Daftar Multi-Ujian / Draf & Halaman Detail (Tombol `Edit`)**:
   - Guru dapat menyimpan banyak draf/ujian (`exams[]` + `activeExamId`).
   - Setiap ujian memiliki **Halaman Detail** berisi ringkasan identitas, komposisi 6 tipe soal, bobot/skor maks, status pemindaian, dan pratinjau LJK.
   - **Draf yang belum dipindai (`sheets.length === 0`)** memiliki tombol **`Edit`** aktif yang membuka kembali editor draf (identitas + seluruh pengaturan soal/LJK) untuk diedit ulang, divalidasi, dan disimpan.
   - **Ujian yang sudah memiliki lembar terpindai (`sheets.length > 0`)** mengunci tombol **`Edit`** struktur soal (dengan penjelasan jelas) agar hasil pindaian tidak rusak, serta menyediakan tombol **Duplikat jadi Draf Baru** dan **Lanjut Scan / Periksa**.

---

## 2. Perubahan Skema Data & Kompatibilitas Mundur (`js/store.js`)

### Skema `appState` v2
```js
{
  schemaVersion: 2,
  activeExamId: 'exam_default',
  exams: [
    {
      id: 'exam_default',
      createdAt: '2026-11-26T03:00:00.000Z',
      updatedAt: '2026-11-26T03:00:00.000Z',
      examInfo: {
        school: '',
        teacher: '',
        subject: '',
        className: '',
        semester: 'Ganjil',
        year: '2026/2027',
        type: 'Penilaian Harian (PH)',
        studentsCount: 32,
        date: '2026-11-26'
      },
      answerKey: {
        kktp: 75,
        markStyle: 'auto',               // 'auto' (deteksi fill+cross+check) | 'fill' | 'cross' | 'check'
        ljkOptionShape: 'circle',        // 'circle' (bulatan) | 'box' (kotak untuk silang/centang)
        pgKompleksScoring: 'partial',    // 'partial' | 'exact'
        optionsCount: 5,                 // 3..5 untuk PG Tunggal
        pgKompleksOptionsCount: 5,       // 3..6 untuk PG Kompleks
        menjodohkanOptionsCount: 5,      // 2..8 untuk Menjodohkan (A..H)
        defaultEssayBoxHeight: 4,        // 2..15 baris

        pgCount: 10,
        pgKompleksCount: 0,
        benarSalahCount: 0,
        menjodohkanCount: 0,
        isianSingkatCount: 0,
        essayCount: 2,

        pgKeys: [],           // [{ num, key: 'A', weight: 1 }]
        pgKompleksKeys: [],   // [{ num, keys: ['A','C'], weight: 2 }]
        benarSalahKeys: [],   // [{ num, key: 'B', weight: 1 }]
        menjodohkanKeys: [],  // [{ num, key: 'A', weight: 1 }]
        isianSingkatKeys: [], // [{ num, key: 'Jakarta | DKI Jakarta', weight: 2, rubric: '', caseSensitive: false }]
        essayKeys: []         // [{ num, rubric: '', maxScore: 10, boxHeight: 4 }]
      },
      sheets: []
    }
  ],
  currentReportType: 'daftar-nilai'
}
```

### Skema Lembar Siswa (`sheet`) v2
Melengkapi field v1 dengan array jawaban/skor untuk tipe soal baru:
- `pgAnswers: string[]`, `pgFlags: string[]`, `pgMarks: string[]` (`'fill'|'cross'|'check'|'double'|'none'`)
- `pgKompleksAnswers: string[][]`, `pgKompleksFlags: string[]`, `pgKompleksMarks: string[][]`
- `benarSalahAnswers: string[]`, `benarSalahFlags: string[]`, `benarSalahMarks: string[]`
- `menjodohkanAnswers: string[]`, `menjodohkanFlags: string[]`, `menjodohkanMarks: string[]`
- `isianSingkatAnswers: string[]`, `isianSingkatScores: number[]`, `isianSingkatAutoNotes: string[]`
- `essayAnswers: string[]`, `essayScores: number[]`, `essayAiNotes: string[]`
- `stats`: `{ correct, wrong, empty, pgScore, pgKompleksScore, benarSalahScore, menjodohkanScore, isianSingkatScore, essayScore, objectiveScore, totalScore, maxScore, finalGrade }`

### Migrasi Otomatis v1 → v2
- `validateAndNormalizeState(raw)` menerima baik format v2 (`Array.isArray(raw.exams)`) maupun format v1 (`raw.examInfo && raw.answerKey && Array.isArray(raw.sheets)`).
- Format v1 otomatis dibungkus menjadi 1 ujian di `exams[]` dengan nilai default kosong untuk 4 tipe soal baru dan `boxHeight = 4` pada `essayKeys`, sehingga seluruh data lama di IndexedDB dan file backup `.json` v1 tetap terbuka sempurna.
- Fungsi helper `getActiveExam(state)` dan `isExamEditable(exam)` (`exam.sheets.length === 0`) menjadi sumber kebenaran tunggal status draf.

---

## 3. Rumus Penilaian, Analisis & Validasi (`js/scoring.js`)

### 3.1 Perhitungan Skor 6 Tipe Soal
- `getMaxPossibleScore(answerKey)`: jumlah `weight` seluruh soal `pgKeys`, `pgKompleksKeys`, `benarSalahKeys`, `menjodohkanKeys`, `isianSingkatKeys`, ditambah jumlah `maxScore` seluruh `essayKeys`.
- **PG Tunggal**: `ans === key` → `+weight`.
- **PG Kompleks** (`scorePgKompleksItem(selectedArr, keyArr, weight, mode)`):
  - `selectedArr` dinormalisasi menjadi array huruf unik terurut dalam rentang opsi valid.
  - Mode `'exact'`: jika `selectedArr` sama persis dengan `keyArr` → `weight`, selain itu `0`.
  - Mode `'partial'` (Proporsional AKM): bila `selectedArr.length === 0` → `0`; selain itu `hits = jumlah anggota selectedArr yang ada di keyArr`, `wrong = selectedArr.length - hits`, `ratio = Math.max(0, (hits - wrong) / keyArr.length)`, skor = `Number((ratio * weight).toFixed(2))`.
- **Benar / Salah**: `ans === key` (`'B'` atau `'S'`) → `+weight`.
- **Menjodohkan**: `ans === key` (`'A'..'H'`) → `+weight`.
- **Isian Singkat** (`evaluateShortAnswer(studentText, keyText, weight, caseSensitive)`):
  - Pecah `keyText` berdasarkan `|` (mendukung beberapa jawaban sah), normalisasi trim + kolaps spasi ganda (dan `.toLowerCase()` bila `!caseSensitive`).
  - Bila cocok dengan salah satu variasi kunci → `{ matched: true, recommendedScore: weight, note: 'Cocok dengan kunci jawaban.' }`; bila kosong → `0` + catatan kosong; bila tidak cocok → `0` + catatan kunci referensi agar guru dapat memverifikasi manual.
  - Di `recalculateSheetScore`, skor Isian Singkat diambil dari `sheet.isianSingkatScores[i]` yang diklamp `0..weight`.
- **Essay**: skor diambil dari `sheet.essayScores[i]` yang diklamp `0..maxScore`, dengan evaluator lokal `evaluateEssayByRubric`.
- **Ringkasan Objektif**: `correct` / `wrong` / `empty` dihitung menyeluruh pada butir OMR objektif (`PG` + `PG Kompleks` [benar bila skor = bobot penuh] + `Benar/Salah` + `Menjodohkan`), sedangkan `finalGrade = maxScore > 0 ? Number(((totalScore / maxScore) * 100).toFixed(1)) : 0`.

### 3.2 Analisis Butir Soal (`computeItemAnalysis`)
- Mencakup seluruh butir objektif (`PG`, `PG Kompleks`, `Benar/Salah`, `Menjodohkan`) dengan label tipe soal (`PG #1`, `PGK #1`, `B/S #1`, `Jodoh #1`), kunci ringkas (`A`, `A,C`, `B`, `D`), jumlah benar penuh, jumlah salah/parsial, `% Benar`, `% Salah`, dan kategori kesukaran (`Mudah ≥ 75%`, `Sedang 36–74%`, `Sulit ≤ 35%`), serta `easiest`, `hardest`, `remedialStudents`, dan `enrichmentStudents`.

### 3.3 Validasi Sebelum Simpan (`validateExamDraft(examInfo, answerKey, opts)`)
Mengembalikan `{ valid, errors: [{ section, fieldId, message }] }`:
1. Identitas ujian (ketika `opts.requireExamInfo === true`, dipakai pada form simpan draf lengkap & form identitas): `school`, `teacher`, `subject`, `className` wajib diisi; `studentsCount` harus `1..500`. Saat menyimpan langsung dari tab Kunci Jawaban tanpa mengubah identitas, `requireExamInfo` bernilai `false` sehingga guru bebas menyusun kunci terlebih dahulu, namun seluruh validasi kunci/bobot/rubrik/tinggi kotak/KKTP di bawah tetap wajib lolos.
2. Total seluruh soal dari 6 tipe harus `>= 1`.
3. `getMaxPossibleScore(answerKey) > 0`.
4. `kktp` harus angka valid `0..100`.
5. Jumlah opsi valid: `optionsCount ∈ [3..5]`, `pgKompleksOptionsCount ∈ [3..6]`, `menjodohkanOptionsCount ∈ [2..8]`, `defaultEssayBoxHeight ∈ [2..15]`.
6. **PG**: setiap item memiliki `key` valid dalam opsi aktif & `weight > 0`.
7. **PG Kompleks**: setiap item memiliki `keys.length >= 1` (semua dalam opsi aktif) & `weight > 0`.
8. **Benar/Salah**: setiap item memiliki `key ∈ {'B', 'S'}` & `weight > 0`.
9. **Menjodohkan**: setiap item memiliki `key` valid dalam opsi kanan aktif & `weight > 0`.
10. **Isian Singkat**: setiap item memiliki `key.trim().length > 0` & `weight > 0`.
11. **Essay**: setiap item memiliki `maxScore > 0`, `rubric.trim().length > 0`, dan `boxHeight ∈ [2..15]`.

---

## 4. Mesin OMR Multi-Tanda & Geometri Terpadu (`js/omr.js`)

### 4.1 Geometri LJK Terpadu (`buildUnifiedOmrLayout(answerKey)`)
- Mengumpulkan seluruh baris OMR dari 4 bagian aktif secara berurutan:
  1. `pg` (`optionsCount` 3–5, `multiSelect: false`)
  2. `pgKompleks` (`pgKompleksOptionsCount` 3–6, `multiSelect: true`)
  3. `benarSalah` (`['B', 'S']`, `multiSelect: false`)
  4. `menjodohkan` (`menjodohkanOptionsCount` 2–8, `multiSelect: false`)
- Jika hanya `pg` yang aktif (`pgKompleksCount = benarSalahCount = menjodohkanCount = 0`), fungsi mempertahankan koordinat `(u, v, rU, rV)` **100% identik dengan v1** (`getBubbleNormalizedPos`).
- Bila ada beberapa bagian OMR aktif, tiap baris OMR diberi slot kolom/baris deterministik di dalam bingkai 4 fiducial `[0, 1] × [0, 1]` (maks 20 slot baris/kolom, maks 5 kolom; menyisipkan 1 slot judul bagian di awal tiap bagian baru bila > 1 bagian OMR aktif) sehingga `omr.js` dan `reports.js` (`buildLjkSvg`) berbagi koordinat eksak tanpa drift!

### 4.2 Klasifikasi Multi-Tanda per Sel Opsi (`classifyOptionCell`)
Untuk setiap opsi di sebuah baris:
1. Hitung ambang adaptif lokal dari cincin kertas di luar sel (persentil ke-25 agar kebal bayangan tajam).
2. Ekstrak peta biner piksel gelap pada kotak/lingkaran dalam (`0.76 * r`) sehingga garis tepi cetakan kotak/bulatan tidak ikut terhitung:
   - `darkRatio`: rasio piksel gelap dalam sel.
   - `spanX`, `spanY`: rentang horizontal dan vertikal piksel gelap ternormalisasi (`0..1`).
   - `diagMain`: rasio piksel gelap di sepanjang pita diagonal utama `\` (`|dx - dy| <= band`).
   - `diagAnti`: rasio piksel gelap di sepanjang pita diagonal lawan `/` (`|dx + dy| <= band`).
   - `centerDark`: kepadatan piksel gelap di zona pusat (`|dx| <= 0.35r && |dy| <= 0.35r`).
   - `tlDark`, `trDark`, `blDark`, `brDark`, `bottomMidDark`: kepadatan 4 kuadran + zona bawah-tengah.
3. Hitung `rowBaseline = min(darkRatio)` pada baris tersebut dan `excess = darkRatio - rowBaseline` (menghapus efek huruf panduan cetak tipis di tengah kotak/bulatan).
4. Aturan klasifikasi jenis tanda (`markStyle = 'auto'` default):
   - **`'fill'` (Bulatan/Kotak Terhitamkan)**: `darkRatio >= 0.32 && excess >= 0.14` → tanda kuat.
   - **`'cross'` (Silang `×`)**: `darkRatio >= 0.08 && excess >= 0.055 && diagMain >= 0.22 && diagAnti >= 0.22 && centerDark >= 0.10 && spanX >= 0.45 && spanY >= 0.45` → tanda kuat.
   - **`'check'` (Checklist `✓`)**: `darkRatio >= 0.065 && excess >= 0.05 && spanX >= 0.40 && spanY >= 0.40 && trDark >= 0.08 && (bottomMidDark >= 0.08 || blDark >= 0.08) && (diagAnti >= 0.18 || (trDark > tlDark * 1.35))` → tanda kuat.
   - **`'unclear'`**: tidak memenuhi ketiga pola kuat di atas, namun `darkRatio >= 0.22` atau `excess >= 0.075` → ragu-ragu.
   - **`'none'`**: kosong.
5. Resolusi tingkat baris:
   - **Single-select (`pg`, `benarSalah`, `menjodohkan`)**:
     - `0` kuat & `0` ragu → `answer: ''`, `flag: 'empty'`, `mark: 'none'`.
     - `1` kuat (atau skor teratas unggul signifikan `>= 0.12` dari opsi lain saat mode `fill`) → `answer: opt`, `flag: 'ok'`, `mark: markType`.
     - `≥ 2` kuat → `answer: ''`, `flag: 'double'`, `mark: 'double'`.
     - Selain itu → `answer: topOpt`, `flag: 'unclear'`, `mark: topMark`.
   - **Multi-select (`pgKompleks`)**:
     - Kumpulkan seluruh opsi bertanda kuat ke `answers: string[]` dan `marks: string[]`.
     - Bila ada opsi ragu → `flag: 'unclear'`; bila `answers.length === 0` → `flag: 'empty'`; bila `≥ 1` kuat dan `0` ragu → `flag: 'ok'`.

---

## 5. Pratinjau LJK Live, Halaman Detail Draf & Alur UI (`index.html`, `css/styles.css`, `js/reports.js`, `js/app.js`)

### 5.1 Tab `Ujian & Draf` (Menggantikan Tab `Data Ujian`)
Menyediakan 3 sub-tampilan bersih:
1. **Daftar Ujian & Draf**:
   - Daftar kartu ujian/draf yang tersimpan (menampilkan judul mapel, kelas, sekolah, tanggal, ringkasan jumlah soal, badge status `Draf — Belum Dipindai` vs `Sudah Dipindai (N lembar)`, indikator `Ujian Aktif`).
   - Tombol **+ Buat Draf Ujian Baru**, **Detail**, **Aktifkan**, dan **Hapus** (dengan modal konfirmasi).
2. **Halaman Detail Ujian**:
   - Menampilkan identitas lengkap ujian, ringkasan tabel komposisi 6 tipe soal (jumlah soal, opsi, subtotal skor, total skor maks, KKTP, bentuk LJK, tinggi kotak essay), status pemindaian, dan pratinjau LJK.
   - **Tombol `Edit`**:
     - Aktif bila `exam.sheets.length === 0` (draf belum dipindai) → membuka editor draf lengkap (Identitas + 6 Tipe Soal + Pratinjau LJK Live) untuk mengedit ulang draf tersebut.
     - Dinonaktifkan (dengan pesan status jelas) bila `exam.sheets.length > 0` agar struktur soal tidak merusak lembar terpindai.
   - Tombol pendamping: **Duplikat jadi Draf Baru**, **Mulai Scan LJK**, **Cetak Template LJK**, dan **Kembali ke Daftar**.
3. **Form Identitas Draf** (terintegrasi saat buat/edit draf, dapat langsung lanjut ke tab Kunci Jawaban & Pratinjau LJK Live).

### 5.2 Tab `Kunci Jawaban` (Editor 6 Tipe Soal + Pratinjau LJK Live + Validasi Sebelum Simpan)
- Jika ujian aktif **sudah memiliki lembar terpindai (`sheets.length > 0`)**, tampilkan banner informasi bahwa struktur jumlah soal terkunci (karena sudah dipindai) sementara guru tetap dapat melihat ringkasan kunci atau membuat draf baru/duplikat untuk mengubah struktur; jika **draf belum dipindai (`sheets.length === 0`)**, seluruh editor terbuka penuh.
- **Tata Letak Responsif Mobile-First**:
  - Konfigurasi Global: KKTP, Bentuk Opsi LJK (`Bulatan` / `Kotak Silang-Centang`), Mode Skor PG Kompleks (`Proporsional AKM` / `Tepat Semua`), Tinggi Kotak Essay Default (`2–15` baris), serta jumlah soal tiap tipe (6 input jumlah soal + opsi per tipe).
  - Sub-tab / Accordion 6 Tipe Soal (agar rapi & cepat di layar HP 360px):
    1. **PG Tunggal** (`3–5` opsi, bobot individu & massal)
    2. **PG Kompleks** (`3–6` opsi, tombol *multi-toggle*, bobot individu & massal)
    3. **Benar/Salah** (tombol `B` / `S`, bobot individu & massal)
    4. **Menjodohkan** (`2–8` opsi `A–H`, bobot individu & massal)
    5. **Isian Singkat** (kunci variasi `|`, toggle peka huruf besar/kecil, rubrik opsional, bobot)
    6. **Essay** (skor maksimal, **tinggi kotak essay `2–15` baris** per soal + tombol terapkan tinggi default ke semua, rubrik wajib)
  - **Panel Pratinjau LJK Live**:
    - Di mobile (`< 1024px`): tombol toggle **Pratinjau LJK Live** + tampilan penuh tepat di bawah konfigurasi.
    - Di desktop (`≥ 1024px`): panel *sticky* di kolom kanan yang otomatis memperbarui SVG LJK (termasuk bentuk bulatan/kotak, 4 bagian OMR, bagian Isian Singkat, dan kotak garis Essay sesuai tinggi baris) secara *real-time* setiap kali input diubah.
  - **Panel Validasi Sebelum Simpan**:
    - Saat guru menekan **Simpan Draf & Kunci Jawaban**, jalankan `validateExamDraft()`.
    - Jika ada error, tampilkan kotak ringkasan merah (`role="alert"`) berisi daftar error yang dapat diklik untuk langsung melompat ke tipe soal/field yang salah, dan batalkan penyimpanan sampai valid.
    - Jika valid, simpan draf, perbarui `updatedAt`, dan arahkan atau tawarkan kembali ke **Halaman Detail** / **Scan LJK**.

### 5.3 Pembaruan Tab `Pemeriksaan`, `Hasil Nilai`, `Analisis Soal` & `Laporan`
- **Pemeriksaan**:
  - Menampilkan semua bagian aktif dari 6 tipe soal:
    - PG Tunggal (tap cepat + badge jenis tanda terdeteksi: `Bulatan` / `Silang` / `Centang` / `Ganda` / `Ragu`)
    - PG Kompleks (multi-toggle `A..F` + skor parsial/exact live + badge jenis tanda)
    - Benar/Salah (toggle cepat `B` / `S` + badge jenis tanda)
    - Menjodohkan (pilihan cepat `A..H` + badge jenis tanda)
    - Isian Singkat (kunci referensi, input transkrip siswa, tombol **Cek Otomatis**, dan input skor guru)
    - Essay (rubrik, transkrip, tombol **Hitung Rekomendasi Skor**, dan input skor guru)
  - Modal **Kalibrasi Grid OMR 4 Sudut** mempreview seluruh titik sel dari `buildUnifiedOmrLayout()` (bukan hanya PG tunggal) dan membaca ulang keempat bagian OMR sekaligus.
- **Hasil Nilai & Ekspor CSV**: Menampilkan kolom perolehan skor objektif & subjektif (di CSV dirinci per tipe soal: `Skor PG, Skor PGK, Skor B/S, Skor Jodoh, Skor Isian, Skor Essay, Total Skor, Nilai Akhir, Status`).
- **Laporan Cetak (`reports.js`)**:
  - `template-ljk` merender bentuk opsi (`circle` atau `rect` kotak sesuai `ljkOptionShape`), semua bagian OMR dalam frame 4-fiducial, bagian **Isian Singkat** (kotak isian pendek), dan bagian **Essay** dengan jumlah baris garis sesuai `e.boxHeight` (masing-masing soal bisa berbeda tingginya!).
  - `lembar-siswa` menampilkan rincian semua tipe soal aktif (PG, PG Kompleks, B/S, Menjodohkan, Isian Singkat, Essay).

---

## 6. Strategi Pengujian TDD (`node --test`)

1. **`tests/omr.test.mjs`**:
   - Deteksi **tanda silang (`×`)** dan **tanda centang (`✓`)** pada sel lingkaran maupun sel kotak `[ ]` (termasuk saat ada huruf cetak tipis di dalam sel!).
   - Deteksi **PG Kompleks** multi-jawaban (misal `A` disilang + `C` dicentang → `['A', 'C']`, `flag: 'ok'`, bukan `'double'`).
   - Deteksi **Benar/Salah** (`B`/`S`) dan **Menjodohkan** (`A–H`) dalam satu LJK multi-bagian ber-fiducial.
   - Pastikan seluruh tes v1 (bulatan, kosong, ganda, ragu, bayangan berat, A4, non-fiducial) tetap lulus 100%.
2. **`tests/scoring.test.mjs`**:
   - Penskoran 6 tipe soal (`PG`, `PG Kompleks` mode `partial` & `exact`, `Benar/Salah`, `Menjodohkan`, `Isian Singkat` variasi `|` & case-sensitivity, `Essay`).
   - `validateExamDraft` menolak draf tidak valid (0 soal, PGK tanpa kunci, Isian kosong, Essay tanpa rubrik / `boxHeight` di luar `2..15`, bobot `<= 0`, identitas kosong) dan meloloskan draf valid.
   - `computeItemAnalysis` mencakup seluruh tipe objektif.
3. **`tests/store.test.mjs`**:
   - Migrasi otomatis backup/state v1 → v2 (`exams[]` + `activeExamId`).
   - CRUD multi-ujian/draf, status `isExamEditable(exam)` (`true` bila `sheets.length === 0`, `false` bila `sheets.length > 0`), duplikasi draf.
4. **`tests/reports.test.mjs`**:
   - `buildLjkSvg` & `template-ljk` merender bentuk `box` vs `circle`, 4 bagian OMR, kotak Isian Singkat, dan jumlah garis Essay sesuai `boxHeight` per soal.
   - `buildGradesCsv` dan `lembar-siswa` memuat seluruh 6 tipe soal dan tetap aman XSS / formula injection.
5. **`tests/offline-audit.test.mjs`**:
   - Memastikan nol URL eksternal, kompatibilitas `file://`, cache `sw.js`, dan seluruh sintaks JS tetap bersih.
