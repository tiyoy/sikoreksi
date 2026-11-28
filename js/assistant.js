(function (global) {
  'use strict';

  function getScoring() {
    if (global && global.SIKOREKSI && global.SIKOREKSI.scoring) return global.SIKOREKSI.scoring;
    if (typeof require === 'function') {
      try { return require('./scoring.js'); } catch (_) { return null; }
    }
    return null;
  }

  function getStore() {
    if (global && global.SIKOREKSI && global.SIKOREKSI.store) return global.SIKOREKSI.store;
    if (typeof require === 'function') {
      try { return require('./store.js'); } catch (_) { return null; }
    }
    return null;
  }

  // =========================================================
  // 1. INDONESIAN TEXT NORMALIZATION, SYNONYMS & FUZZY MATCH
  // =========================================================

  const PHRASE_SYNONYMS = [
    [/\be[\s-]*raport?\b/g, ' erapor '],
    [/\bgoogle\s+sheets?\b/g, ' excel '],
    [/\btujuan\s+pembelajaran\b/g, ' tpkd '],
    [/\bkompetensi\s+dasar\b/g, ' tpkd '],
    [/\btp\s*\/?\s*kd\b/g, ' tpkd '],
    [/\bdaya\s+pembeda\b/g, ' psikometri dayabeda '],
    [/\bdaya\s+beda\b/g, ' psikometri dayabeda '],
    [/\bdark\s*mode\b/g, ' tema gelap '],
    [/\bmode\s+gelap\b/g, ' tema gelap '],
    [/\bmode\s+terang\b/g, ' tema terang '],
    [/\bapi\s*key\b/g, ' apikey offline '],
    [/\btanpa\s+internet\b/g, ' offline '],
    [/\b2\s+paket\b/g, ' paket multipaket '],
    [/\bdua\s+paket\b/g, ' paket multipaket '],
    [/\bpaket\s+a\s*(?:dan|&|\/|\s)\s*(?:paket\s+)?b\b/g, ' paket multipaket '],
    [/\bselang\s*seling\b/g, ' paket batch '],
    [/\bpg\s+kompleks\b/g, ' pgk pgkompleks '],
    [/\bbenar\s*\/?\s*salah\b/g, ' benarsalah '],
    [/\bisian\s+singkat\b/g, ' isian '],
    [/\bdaftar\s+siswa\b/g, ' roster '],
    [/\bstorage\s+saver\b/g, ' memori hapusfoto '],
    [/\bhemat\s+memori\b/g, ' memori hapusfoto '],
    [/\bhapus\s+foto\b/g, ' memori hapusfoto '],
    [/\bbersihkan\s+foto\b/g, ' memori hapusfoto '],
    [/\bfast\s+review\b/g, ' cepat pintasan '],
    [/\bauto[\s-]*capture\b/g, ' autocapture kamera '],
    [/\btitik\s+koma\b/g, ' csv semikolon '],
    [/\bbelum\s+kumpul\b/g, ' belumkumpul roster '],
    [/\bbelum\s+mengumpulkan\b/g, ' belumkumpul roster '],
    [/\bbelum\s+dipindai\b/g, ' belumkumpul roster '],
    [/\btidak\s+terbaca\b/g, ' gagalbaca omr '],
    [/\bga\s*kebaca\b/g, ' gagalbaca omr '],
    [/\bgak\s*kebaca\b/g, ' gagalbaca omr '],
    [/\bgagal\s+baca\b/g, ' gagalbaca omr '],
    [/\bdi\s*bawah\s+(?:kkm|kktp)\b/g, ' remedial kktp '],
    [/\btidak\s+tuntas\b/g, ' remedial kktp '],
    [/\bbelum\s+tuntas\b/g, ' remedial kktp '],
    [/\bcopy\s*paste\b/g, ' salin tempel '],
    [/\bkurang\s+memori\b/g, ' memori ']
  ];

  const WORD_SYNONYMS = {
    raport: 'erapor',
    rapor: 'erapor',
    erpor: 'erapor',
    exel: 'excel',
    excell: 'excel',
    xls: 'excel',
    xlsx: 'xlsx',
    spreadsheet: 'excel',
    sheets: 'excel',
    donlot: 'ekspor',
    download: 'ekspor',
    unduh: 'ekspor',
    export: 'ekspor',
    import: 'impor',
    ngoreksi: 'periksa',
    koreksi: 'periksa',
    grading: 'periksa',
    pindai: 'scan',
    potret: 'scan',
    jepret: 'scan',
    kamera: 'kamera',
    camera: 'kamera',
    buram: 'blur',
    miring: 'miring',
    terbalik: 'rotasi',
    putar: 'rotasi',
    ceklis: 'centang',
    checklist: 'centang',
    arsir: 'bulatan',
    hitamkan: 'bulatan',
    multipaket: 'multipaket',
    nyontek: 'paket',
    menyontek: 'paket',
    remed: 'remedial',
    remidi: 'remedial',
    remedila: 'remedial',
    kkm: 'kktp',
    tp: 'tpkd',
    kd: 'tpkd',
    cp: 'tpkd',
    indikator: 'tpkd',
    diskriminasi: 'dayabeda',
    distraktor: 'pengecoh',
    rombel: 'roster',
    absen: 'roster',
    peserta: 'roster',
    storage: 'memori',
    penyimpanan: 'memori',
    kuota: 'memori',
    penuh: 'memori',
    lemot: 'memori',
    ngelag: 'memori',
    dark: 'gelap',
    malam: 'gelap',
    silau: 'gelap',
    share: 'mgmp',
    bagikan: 'mgmp',
    cadangan: 'backup',
    cadangkan: 'backup',
    pulihkan: 'restore',
    shortcut: 'pintasan',
    shortcuts: 'pintasan',
    hotkey: 'pintasan',
    keyboard: 'keyboard',
    login: 'offline',
    akun: 'offline',
    internet: 'offline',
    privasi: 'offline',
    aman: 'offline',
    salin: 'salin',
    copy: 'salin',
    paste: 'tempel',
    cetak: 'cetak',
    print: 'cetak',
    uraian: 'essay',
    esai: 'essay',
    kalbirasi: 'kalibrasi',
    ekpsor: 'ekspor',
    nilai: 'nilai',
    skor: 'nilai'
  };

  const KEEP_SHORT_TOKENS = new Set([
    'pg', 'bs', 'id', 'tp', 'kd', 'cp', 'ljk', 'omr', 'csv', 'pdf', 'tsv', 'akm', 'pwa', 'kkm'
  ]);

  const STOPWORDS = new Set([
    'yang', 'dan', 'atau', 'di', 'ke', 'dari', 'untuk', 'buat', 'dengan', 'pada', 'ini', 'itu',
    'saya', 'aku', 'kami', 'kita', 'anda', 'guru', 'bisa', 'dapat', 'boleh', 'dong', 'sih',
    'ya', 'kah', 'lah', 'nya', 'tolong', 'mau', 'ingin', 'tanya', 'bertanya', 'gimana',
    'bagaimana', 'cara', 'apakah', 'apa', 'kenapa', 'mengapa', 'kok', 'kalau', 'jika', 'bila',
    'sudah', 'akan', 'sedang', 'telah', 'jadi', 'agar', 'biar', 'supaya', 'tentang', 'soal',
    'aplikasi', 'sikoreksi', 'fitur', 'menu', 'tab', 'tombol', 'ada', 'nya', 'tidak', 'ga', 'gak',
    'secara', 'lewat', 'pakai', 'menggunakan', 'gunakan', 'lihat', 'melihat', 'tampil', 'muncul'
  ]);

  function normalizeText(text) {
    let s = String(text == null ? '' : text)
      .replace(/[\u0000-\u001F\u007F]/g, ' ')
      .toLowerCase();
    for (let i = 0; i < PHRASE_SYNONYMS.length; i++) {
      s = s.replace(PHRASE_SYNONYMS[i][0], PHRASE_SYNONYMS[i][1]);
    }
    s = s.replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    const words = s.split(' ').map(w => WORD_SYNONYMS[w] || w);
    return words.join(' ').replace(/\s+/g, ' ').trim();
  }

  function stemIndonesianToken(word) {
    if (!word || word.length <= 4 || KEEP_SHORT_TOKENS.has(word)) return word;
    let w = word;
    const suffixes = ['nya', 'kah', 'lah', 'kan'];
    for (let i = 0; i < suffixes.length; i++) {
      const suf = suffixes[i];
      if (w.endsWith(suf) && w.length - suf.length >= 4) {
        w = w.slice(0, -suf.length);
        break;
      }
    }
    const prefixes = ['meng', 'meny', 'men', 'mem', 'ber', 'ter', 'di'];
    for (let i = 0; i < prefixes.length; i++) {
      const pre = prefixes[i];
      if (w.startsWith(pre) && w.length - pre.length >= 4) {
        w = w.slice(pre.length);
        break;
      }
    }
    return w;
  }

  function tokenizeGroups(text) {
    const norm = normalizeText(text);
    if (!norm) return [];
    const raw = norm.split(' ');
    const seen = new Set();
    const groups = [];
    for (let i = 0; i < raw.length; i++) {
      const tok = raw[i];
      if (!tok || tok.length < 2) continue;
      if (tok.length === 2 && !KEEP_SHORT_TOKENS.has(tok)) continue;
      if (STOPWORDS.has(tok)) continue;
      const stemmed = stemIndonesianToken(tok);
      const forms = [];
      if (stemmed && !STOPWORDS.has(stemmed)) forms.push(stemmed);
      if (tok !== stemmed && !STOPWORDS.has(tok)) forms.push(tok);
      if (forms.length === 0) continue;
      const key = forms[0];
      if (seen.has(key)) continue;
      seen.add(key);
      groups.push(forms);
    }
    return groups;
  }

  function tokenize(text) {
    const groups = tokenizeGroups(text);
    const out = [];
    for (let i = 0; i < groups.length; i++) {
      for (let j = 0; j < groups[i].length; j++) out.push(groups[i][j]);
    }
    return Array.from(new Set(out));
  }

  // Bounded Damerau-Levenshtein distance (adjacent transposition = 1)
  function editDistanceBounded(a, b, maxDist) {
    const limit = typeof maxDist === 'number' ? maxDist : 2;
    const s1 = String(a || '');
    const s2 = String(b || '');
    const m = s1.length;
    const n = s2.length;
    if (s1 === s2) return 0;
    if (Math.abs(m - n) > limit) return limit + 1;
    if (m === 0) return n;
    if (n === 0) return m;

    const dp = [];
    for (let i = 0; i <= m; i++) {
      dp[i] = new Array(n + 1);
      dp[i][0] = i;
    }
    for (let j = 0; j <= n; j++) dp[0][j] = j;

    for (let i = 1; i <= m; i++) {
      let rowMin = limit + 1;
      for (let j = 1; j <= n; j++) {
        const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
        let val = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + cost
        );
        if (i > 1 && j > 1 && s1[i - 1] === s2[j - 2] && s1[i - 2] === s2[j - 1]) {
          val = Math.min(val, dp[i - 2][j - 2] + 1);
        }
        dp[i][j] = val;
        if (val < rowMin) rowMin = val;
      }
      if (rowMin > limit) return limit + 1;
    }
    return dp[m][n];
  }

  // =========================================================
  // 2. 30-TOPIC STRUCTURED SIKOREKSI KNOWLEDGE BASE (PURE TEXT)
  // =========================================================

  const KNOWLEDGE_BASE = Object.freeze([
    {
      id: 'quick-start',
      category: 'Mulai Cepat',
      tab: 'dashboard',
      title: 'Alur Cepat Memulai Pemeriksaan di SIKOREKSI',
      summary: 'Anda dapat langsung mencoba SIKOREKSI memakai data simulasi bawaan, atau membuat ujian baru lalu mencetak LJK, memindai jawaban, memverifikasi, dan mengekspor nilai dalam 5 langkah singkat.',
      keywords: ['mulai', 'awal', 'simulasi', 'alur', 'langkah', 'pemula', 'tutorial', 'panduan', 'pertama'],
      phrases: ['cara mulai', 'mulai cepat', 'data simulasi', 'alur kerja', 'baru pertama'],
      steps: [
        'Untuk uji coba instan, klik tombol Muat Data Simulasi di Dashboard agar contoh kelas Biologi dan draf AKM 6 tipe soal langsung terisi.',
        'Untuk ujian nyata, buka tab Ujian & Draf lalu buat ujian baru dan lengkapi identitas sekolah, mapel, kelas, serta Roster kelas (opsional).',
        'Atur kunci jawaban 6 tipe soal, bobot, KKTP, dan tag TP/KD di tab Kunci & LJK Live, lalu cetak LJK di tab Laporan & Ekspor.',
        'Foto atau unggah lembar jawaban di tab Scan Jawaban Siswa, lalu tekan Proses OMR.',
        'Tinjau dan klik Verifikasi & Simpan Nilai Resmi di tab Pemeriksaan Otomatis agar nilai masuk ke Hasil Nilai, Analisis Soal, dan Ekspor Excel.'
      ],
      tip: 'Semua data tersimpan lokal di browser perangkat Anda; tidak perlu login atau koneksi internet.',
      actions: [
        { label: 'Muat Data Simulasi', actionType: 'open-sample', target: 'sample' },
        { label: 'Buka Ujian & Draf', actionType: 'switch-tab', target: 'data-ujian' }
      ],
      followUps: ['Bagaimana cara membuat ujian baru?', 'Bagaimana cara cetak LJK 1 kelas?', 'Status ujian saya sekarang?']
    },
    {
      id: 'create-edit-draft',
      category: 'Ujian & Draf',
      tab: 'data-ujian',
      title: 'Membuat Ujian Baru, Mengedit Draf, dan Kunci Struktur',
      summary: 'Setiap ujian baru berstatus Draf sehingga identitas, jumlah soal, opsi, dan kunci jawaban bebas diubah kapan saja sebelum ada lembar pindaian masuk.',
      keywords: ['buat', 'ujian', 'draf', 'edit', 'ubah', 'terkunci', 'kunci', 'struktur', 'identitas', 'mapel'],
      phrases: ['buat ujian baru', 'edit draf', 'ubah ujian', 'kenapa terkunci', 'ujian terkunci'],
      steps: [
        'Buka tab Ujian & Draf lalu klik Buat Ujian / Draf Baru.',
        'Isi nama sekolah, guru, mata pelajaran, kelas, semester, tahun ajaran, dan pilih Roster kelas bila sudah dibuat.',
        'Klik Simpan & Lanjut ke Kunci untuk mengatur jumlah soal dan kunci jawaban.',
        'Untuk mengedit ulang draf yang belum dipindai, klik Detail pada kartu ujian lalu tekan tombol Edit.',
        'Jika ujian sudah memiliki lembar pindaian siswa, struktur soal otomatis terkunci demi menjaga integritas nilai.'
      ],
      tip: 'Butuh mengubah struktur pada ujian yang sudah dipindai? Klik tombol Duplikat Draf pada kartu ujian untuk membuat salinan baru yang bebas diedit.',
      actions: [{ label: 'Buka Ujian & Draf', actionType: 'switch-tab', target: 'data-ujian' }],
      followUps: ['Bagaimana cara duplikat draf untuk kelas lain?', 'Bagaimana cara mengatur 6 tipe soal?', 'Bagaimana cara menautkan Roster kelas?']
    },
    {
      id: 'duplicate-exam',
      category: 'Ujian & Draf',
      tab: 'data-ujian',
      title: 'Duplikat Draf untuk Kelas Paralel atau Susulan',
      summary: 'Fitur Duplikat Draf menyalin identitas, kunci jawaban 6 tipe soal, Paket A/B, dan tag TP/KD ke ujian baru tanpa membawa lembar pindaian siswa lama.',
      keywords: ['duplikat', 'salin', 'paralel', 'susulan', 'kloning', 'ujian', 'draf', 'kelas'],
      phrases: ['duplikat draf', 'kelas paralel', 'ulangan susulan', 'salin ujian'],
      steps: [
        'Buka tab Ujian & Draf.',
        'Temukan ujian sumber lalu klik tombol Duplikat pada kartu ujian atau di halaman Detail.',
        'Ujian salinan otomatis aktif dengan status Draf (0 lembar siswa) dan bebas diedit.',
        'Buka Detail -> Edit untuk mengganti nama kelas dan tautan Roster kelas paralel yang baru.'
      ],
      tip: 'Semua tag TP/KD dan kunci Paket A/B ikut tersalin utuh saat diduplikat.',
      actions: [{ label: 'Buka Ujian & Draf', actionType: 'switch-tab', target: 'data-ujian' }],
      followUps: ['Cara berbagi ujian ke guru MGMP?', 'Bagaimana cara membuat Roster kelas?', 'Bagaimana cara cetak LJK batch?']
    },
    {
      id: 'six-question-types',
      category: 'Kunci & LJK',
      tab: 'kunci-jawaban',
      title: 'Ringkasan 6 Tipe Soal & Perhitungan Nilai Akhir',
      summary: 'SIKOREKSI mendukung 6 tipe soal sekaligus dalam satu LJK: PG Tunggal, PG Kompleks, Benar/Salah, Menjodohkan, Isian Singkat, dan Essay/Uraian.',
      keywords: ['tipe', 'enam', '6', 'pg', 'pgk', 'benarsalah', 'menjodohkan', 'isian', 'essay', 'bobot', 'nilai'],
      phrases: ['6 tipe soal', 'enam tipe soal', 'jenis soal', 'rumus nilai', 'bobot soal'],
      steps: [
        'Buka tab Kunci & LJK Live lalu tentukan jumlah masing-masing tipe soal pada panel Komposisi Tipe Soal (isi 0 jika tipe tersebut tidak dipakai).',
        'Empat tipe objektif (PG, PG Kompleks, Benar/Salah, Menjodohkan) dibaca otomatis oleh mesin OMR lokal.',
        'Isian Singkat mendukung pencocokan variasi kunci otomatis, sedangkan Essay menyediakan rekomendasi skor berbasis kata kunci rubrik.',
        'Nilai akhir siswa berskala 0-100 dihitung dari total skor diperoleh dibagi skor maksimal seluruh 6 tipe soal dikali 100.'
      ],
      tip: 'Panel Pratinjau LJK Live di sisi kanan langsung menyesuaikan tata letak kertas setiap kali Anda mengubah jumlah soal.',
      actions: [{ label: 'Buka Kunci & LJK Live', actionType: 'switch-tab', target: 'kunci-jawaban' }],
      followUps: ['Bagaimana penilaian PG Kompleks AKM?', 'Cara mengatur rubrik Essay dan Isian Singkat?', 'Cara memberi tag TP/KD cepat?']
    },
    {
      id: 'pg-kompleks-scoring',
      category: 'Kunci & LJK',
      tab: 'kunci-jawaban',
      title: 'Mode Penilaian PG Kompleks (Proporsional AKM vs Tepat Semua)',
      summary: 'PG Kompleks (3-6 opsi A-F multi-jawaban) memiliki dua mode penilaian: Proporsional AKM yang memberi skor parsial adil, atau Harus Tepat Semua (All-or-Nothing).',
      keywords: ['pgk', 'pgkompleks', 'akm', 'parsial', 'proporsional', 'tepat', 'multi', 'jawaban', 'kompleks'],
      phrases: ['pg kompleks', 'proporsional akm', 'skor parsial', 'multi jawaban'],
      steps: [
        'Buka tab Kunci & LJK Live, lalu cari pilihan Mode Skor PG Kompleks di panel pengaturan atas.',
        'Pilih Proporsional AKM (Parsial >= 0) bila pilihan benar diberi poin proporsional dan pilihan salah dikurangi penalti tanpa nilai negatif.',
        'Pilih Harus Tepat Semua bila siswa harus memilih kombinasi kunci yang 100% persis untuk memperoleh bobot penuh.',
        'Klik tab PG Kompleks lalu centang lebih dari satu huruf kunci (mis. A dan C) untuk tiap nomor, kemudian Simpan Kunci.'
      ],
      tip: 'Untuk LJK PG Kompleks beropsi 6 (A-F), pintasan keyboard F saat pemeriksaan otomatis memilih opsi F pada kartu aktif.',
      actions: [{ label: 'Buka Kunci & LJK Live', actionType: 'switch-tab', target: 'kunci-jawaban' }],
      followUps: ['Bagaimana ringkasan 6 tipe soal?', 'Cara mengatur Essay dan Isian Singkat?', 'Cara memakai pintasan keyboard pemeriksaan?']
    },
    {
      id: 'isian-essay-rubric',
      category: 'Kunci & LJK',
      tab: 'kunci-jawaban',
      title: 'Mengatur Kunci Isian Singkat, Tinggi Kotak & Rubrik Essay',
      summary: 'Isian Singkat mendukung banyak variasi jawaban benar yang dipisahkan tanda garis vertikal (|), sedangkan Essay mendukung rubrik kata kunci lokal dan tinggi kotak cetak 2-15 baris.',
      keywords: ['isian', 'essay', 'rubrik', 'garis', 'tinggi', 'kotak', 'variasi', 'case', 'sensitive', 'uraian'],
      phrases: ['isian singkat', 'rubrik essay', 'tinggi kotak essay', 'variasi kunci'],
      steps: [
        'Di tab Kunci & LJK Live, buka sub-tab Isian Singkat lalu tulis variasi kunci dipisahkan tanda | (contoh: Klorofil | Zat hijau daun).',
        'Centang Peka Huruf Besar/Kecil hanya jika kapitalisasi jawaban wajib persis sama (mis. rumus kimia NaCl).',
        'Buka sub-tab Essay, isi Skor Maksimal, Tinggi Kotak Cetak (2-15 baris) agar ruang tulis kertas pas, dan tuliskan kata kunci rubrik.',
        'Saat pemeriksaan, klik tombol Cek Kunci pada Isian Singkat atau Skor Rekomendasi pada Essay untuk memperoleh saran skor lokal, lalu sesuaikan bila perlu.'
      ],
      tip: 'Jika Anda lupa mengisi rubrik atau memasukkan tinggi kotak di luar 2-15 baris, Validasi Sebelum Simpan akan menyoroti kolom yang perlu diperbaiki.',
      actions: [{ label: 'Buka Kunci & LJK Live', actionType: 'switch-tab', target: 'kunci-jawaban' }],
      followUps: ['Cara memberi tag TP/KD pada Essay dan PG?', 'Bagaimana cara mencetak Template LJK?', 'Ringkasan 6 tipe soal?']
    },
    {
      id: 'tp-kd-tagging',
      category: 'Kunci & LJK',
      tab: 'kunci-jawaban',
      title: 'Menandai Tag TP/KD Cepat per Rentang Nomor',
      summary: 'Anda dapat melabeli butir soal di semua 6 tipe dengan Tag TP/KD agar SIKOREKSI otomatis menghitung rekap ketuntasan per tujuan pembelajaran dan remedial spesifik TP.',
      keywords: ['tpkd', 'tag', 'rentang', 'label', 'tujuan', 'pembelajaran', 'kompetensi', 'menandai'],
      phrases: ['tag tp kd', 'tetapkan tag', 'rentang nomor', 'tujuan pembelajaran', 'label tp'],
      steps: [
        'Buka tab Kunci & LJK Live lalu pilih sub-tab tipe soal yang ingin ditandai (mis. PG atau Essay).',
        'Pada bilah Tetapkan Tag TP/KD Cepat, masukkan rentang nomor soal (mis. No 1 s.d. 5).',
        'Ketik nama TP/KD (contoh: TP 1 - Fotosintesis) atau pilih dari daftar saran otomatis, lalu klik Terapkan.',
        'Anda juga bisa mengedit tag tiap nomor secara individual pada kolom TP/KD di baris soal, lalu klik Simpan Kunci.'
      ],
      tip: 'Label dengan kapitalisasi atau spasi berbeda (mis. "tp 1" dan "TP 1") otomatis digabungkan agar analisis ketuntasan tetap rapi.',
      actions: [{ label: 'Buka Kunci & LJK Live', actionType: 'switch-tab', target: 'kunci-jawaban' }],
      followUps: ['Bagaimana cara membaca ketuntasan TP/KD?', 'Bagaimana ketuntasan TP/KD kelas sekarang?', 'Cara ekspor Excel 3 sheet?']
    },
    {
      id: 'roster-import',
      category: 'Roster Kelas',
      tab: 'data-ujian',
      title: 'Membuat Daftar Siswa (Roster) & Impor Tempel dari Excel/CSV',
      summary: 'Simpan daftar siswa satu kelas sekali saja dengan copy-paste langsung dari Excel, Google Sheets, atau CSV agar identifikasi LJK dan pantauan belum mengumpulkan berjalan otomatis.',
      keywords: ['roster', 'impor', 'tempel', 'excel', 'csv', 'absen', 'nisn', 'kelas', 'siswa'],
      phrases: ['impor roster', 'daftar siswa', 'tempel excel', 'copy paste siswa', 'buat roster'],
      steps: [
        'Buka tab Ujian & Draf, lalu klik sub-tab Daftar Siswa (Roster Kelas).',
        'Klik Tambah Roster Baru dan ketik nama kelas/rombel (mis. XI MIPA 2).',
        'Salin kolom Absen, Nama, dan NISN dari Excel/Sheets (format Tab, koma, atau titik koma) lalu tempel ke kotak Impor Cepat dan klik Proses Tempel.',
        'Periksa tabel siswa (nomor absen 1-255 dipakai sebagai kode otomatis LJK), lalu klik Simpan Roster.',
        'Tautkan Roster tersebut pada identitas ujian di tab Ujian & Draf.'
      ],
      tip: 'Bila daftar siswa sudah terisi di editor Roster, SIKOREKSI akan meminta konfirmasi sebelum menimpa baris lama saat Anda menempel data baru.',
      actions: [{ label: 'Buka Ujian & Roster', actionType: 'switch-tab', target: 'data-ujian' }],
      followUps: ['Cara memantau siswa yang belum mengumpulkan?', 'Perbedaan Strip Biner dan Bubble Absen 2-Digit?', 'Cara cetak LJK personalisasi 1 kelas?']
    },
    {
      id: 'missing-students',
      category: 'Roster Kelas',
      tab: 'hasil-nilai',
      title: 'Memantau Siswa Belum Mengumpulkan / Belum Dipindai',
      summary: 'Saat ujian ditautkan ke Roster kelas, SIKOREKSI otomatis membandingkan lembar masuk dengan daftar kelas dan menampilkan nama siswa yang belum mengumpulkan.',
      keywords: ['belumkumpul', 'roster', 'susulan', 'absen', 'hilang', 'kurang', 'pantau', 'cek'],
      phrases: ['belum mengumpulkan', 'belum dipindai', 'siswa kurang', 'cek siswa belum'],
      steps: [
        'Pastikan ujian aktif sudah ditautkan ke Roster kelas di menu Ujian & Draf -> Detail -> Edit.',
        'Lihat panel kuning Siswa Belum Mengumpulkan / Belum Dipindai di bagian bawah Dashboard atau di atas tabel Hasil Nilai.',
        'Daftar siswa yang belum mengumpulkan juga otomatis tercetak sebagai catatan kaki di laporan Daftar Nilai Kelas.'
      ],
      tip: 'Pencocokan siswa memakai ID Roster, nomor absen, atau nama siswa agar tidak terjadi salah cocok pada nama yang mirip.',
      actions: [
        { label: 'Buka Hasil Nilai', actionType: 'switch-tab', target: 'hasil-nilai' },
        { label: 'Buka Dashboard', actionType: 'switch-tab', target: 'dashboard' }
      ],
      followUps: ['Siapa yang belum mengumpulkan sekarang?', 'Cara membuat Roster kelas?', 'Cara cetak LJK personalisasi Roster?']
    },
    {
      id: 'ljk-id-modes',
      category: 'Kunci & LJK',
      tab: 'kunci-jawaban',
      title: 'Memilih Mode Identifikasi Siswa di LJK (Standar, Biner, Bubble 2-Digit)',
      summary: 'SIKOREKSI menyediakan 3 mode ID LJK: Standar (tulis tangan), Strip Biner 12-bit (cetak batch personalisasi per siswa), dan Bubble Absen 2-Digit (LJK umum yang difotokopi).',
      keywords: ['id', 'biner', 'strip', 'bubble', 'digit', 'absen', 'otomatis', 'ljk', 'roster'],
      phrases: ['strip biner', 'bubble absen', 'mode id', 'identitas otomatis', 'kode absen'],
      steps: [
        'Buka tab Kunci & LJK Live lalu pilih menu Identifikasi Siswa di LJK.',
        'Pilih Kode Biner 12-bit jika Anda akan mencetak LJK Batch per siswa dari Roster (nama, NISN, dan kode biner langsung tercetak di tiap lembar).',
        'Pilih Bubble Absen 2-Digit (01-99) jika Anda hanya mencetak 1 master LJK lalu memfotokopinya; siswa cukup menandai 2 digit nomor absen.',
        'Pilih Standar (Tulis Nama Manual) jika tidak memerlukan pembacaan nomor absen otomatis.'
      ],
      tip: 'Strip Biner 12-bit dilengkapi bit paritas sehingga tahan salah baca dan langsung mencocokkan nama & NISN dari Roster.',
      actions: [{ label: 'Buka Kunci & LJK Live', actionType: 'switch-tab', target: 'kunci-jawaban' }],
      followUps: ['Cara cetak batch LJK personalisasi Roster?', 'Cara membuat 2 Paket A & B?', 'Cara impor Roster kelas?']
    },
    {
      id: 'multi-packet-ab',
      category: 'Multi-Paket',
      tab: 'kunci-jawaban',
      title: 'Membuat & Mengoreksi Ujian 2 Paket (Paket A & Paket B)',
      summary: 'Mode 2 Paket memungkinkan guru menyiapkan dua variasi kunci/rubrik (Paket A & B) dengan struktur soal sinkron, deteksi paket otomatis di LJK, dan analisis gabungan maupun per paket.',
      keywords: ['paket', 'multipaket', 'selang', 'seling', 'variasi', 'kunci', 'filter', 'nyontek'],
      phrases: ['2 paket', 'paket a dan b', 'multi paket', 'salin dari a ke b', 'filter paket'],
      steps: [
        'Di tab Kunci & LJK Live, ubah Mode Paket Soal menjadi 2 Paket (Paket A & Paket B).',
        'Lengkapi kunci Paket A terlebih dahulu, lalu klik Salin dari A ke B agar Anda cukup mengedit nomor yang jawabannya diacak.',
        'Di tab Laporan & Ekspor -> Template LJK, pilih distribusi Paket Semua A, Semua B, atau Selang-Seling (A / B) saat cetak batch.',
        'Saat scan, OMR otomatis mendeteksi gelembung Paket A/B dan menilai siswa dengan kunci paket yang tepat; di Analisis Soal Anda bisa memfilter Semua Paket, Paket A, atau Paket B.'
      ],
      tip: 'Jika Anda sempat mengganti ke 1 Paket lalu kembali ke 2 Paket dalam sesi edit yang sama, kunci Paket B tetap aman tersimpan di memori sementara.',
      actions: [{ label: 'Buka Kunci & LJK Live', actionType: 'switch-tab', target: 'kunci-jawaban' }],
      followUps: ['Cara cetak batch LJK selang-seling A/B?', 'Cara membaca Analisis Pengecoh?', 'Status ujian saya sekarang?']
    },
    {
      id: 'print-ljk-batch',
      category: 'Laporan & LJK',
      tab: 'laporan',
      title: 'Cetak Template LJK Satuan & Batch 1 Kelas Personalisasi Roster',
      summary: 'Anda dapat mencetak 1 master LJK siap fotokopi atau langsung menghasilkan puluhan halaman LJK A4 personalisasi berisi nama, NISN, kode biner absen, dan Paket A/B untuk seluruh kelas.',
      keywords: ['cetak', 'ljk', 'batch', 'template', 'personalisasi', 'roster', 'a4', 'fiducial', 'paket'],
      phrases: ['cetak ljk', 'batch ljk', 'template ljk', 'ljk 1 kelas', 'ljk personalisasi'],
      steps: [
        'Buka tab Laporan & Ekspor lalu klik kartu Template LJK Siap Scan.',
        'Pada bilah Pengaturan Cetak LJK, pilih Mode Cetak: Satuan (1 Lembar Master) atau Batch 1 Kelas (Personalisasi Roster).',
        'Jika Mode 2 Paket aktif, tentukan distribusi paket: Selang-Seling (A/B), Semua A, atau Semua B.',
        'Klik Cetak / Simpan PDF Sekarang lalu pastikan ukuran kertas A4 dan skala 100% (jangan shrink-to-fit berlebihan).'
      ],
      tip: 'Pastikan 4 kotak hitam fiducial di sudut grid LJK tercetak jelas dan tidak terpotong margin printer.',
      actions: [{ label: 'Buka Laporan & Ekspor', actionType: 'switch-tab', target: 'laporan' }],
      followUps: ['Perbedaan Strip Biner dan Bubble Absen 2-Digit?', 'Cara membuat ujian 2 Paket A & B?', 'Tips memfoto LJK agar akurat?']
    },
    {
      id: 'scan-methods',
      category: 'Scan & OMR',
      tab: 'scan-jawaban',
      title: '4 Cara Memasukkan Lembar Jawaban Siswa (Offline)',
      summary: 'SIKOREKSI menerima lembar jawaban lewat 4 jalur 100% offline: Upload Foto Massal, Upload PDF Hasil Scan multi-halaman, Kamera HP Langsung (Auto-Capture), dan Input Manual.',
      keywords: ['scan', 'upload', 'unggah', 'foto', 'pdf', 'kamera', 'manual', 'massal', 'antrean'],
      phrases: ['cara scan', 'upload foto', 'upload pdf', 'input manual', 'antrean omr'],
      steps: [
        'Buka tab Scan Jawaban Siswa.',
        'Pilih Upload Foto LJK untuk mengunggah banyak foto JPG/PNG/WebP sekaligus, atau Upload Hasil Scan PDF untuk mengekstrak otomatis tiap halaman scan PDF.',
        'Pilih Kamera HP Langsung jika ingin memotret tumpukan LJK secara beruntun dengan Auto-Capture.',
        'Gunakan Tambah Siswa Manual bila ada lembar rusak/tertinggal yang ingin langsung diinput skornya.',
        'Setelah lembar masuk Antrean, klik Proses OMR Semua Lembar.'
      ],
      tip: 'Ekstraktor PDF bekerja murni di browser untuk PDF berisi halaman gambar hasil mesin scanner/aplikasi scan HP.',
      actions: [{ label: 'Buka Scan Jawaban', actionType: 'switch-tab', target: 'scan-jawaban' }],
      followUps: ['Tips Kamera Auto-Capture agar cepat mengunci?', 'Solusi bila foto LJK tidak terbaca?', 'Cara kalibrasi 4 sudut OMR?']
    },
    {
      id: 'camera-autocapture',
      category: 'Scan & OMR',
      tab: 'scan-jawaban',
      title: 'Tips Kamera Auto-Capture & Penjaga Ketajaman (Anti-Blur)',
      summary: 'Kamera Auto-Capture mendeteksi 4 kotak fiducial LJK secara real-time, memverifikasi ketajaman gambar, lalu memotret otomatis disertai bunyi bip lokal.',
      keywords: ['kamera', 'autocapture', 'blur', 'fokus', 'cahaya', 'bip', 'viewfinder', 'jepret', 'hp'],
      phrases: ['kamera auto capture', 'foto buram', 'tidak jepret otomatis', 'tips kamera'],
      steps: [
        'Buka tab Scan Jawaban Siswa -> Kamera HP Langsung dan izinkan akses kamera belakang.',
        'Pastikan opsi Auto-Capture Aktif tercentang (Anda tetap bisa mematikan centang untuk memotret manual kapan saja).',
        'Arahkan kamera tegak lurus dari atas LJK hingga seluruh 4 kotak hitam sudut masuk bingkai dan garis hijau mengunci stabil.',
        'Tahan ponsel setengah detik hingga indikator ketajaman penuh dan kamera otomatis menjepret dengan bunyi bip.'
      ],
      tip: 'Gunakan meja berwarna kontras dengan kertas putih dan hindari bayangan tangan langsung di atas kolom jawaban.',
      actions: [{ label: 'Buka Scan Jawaban', actionType: 'switch-tab', target: 'scan-jawaban' }],
      followUps: ['Kenapa OMR gagal baca atau miring?', 'Cara kalibrasi 4 sudut OMR?', 'Apakah bisa membaca tanda silang dan centang?']
    },
    {
      id: 'omr-marks-shapes',
      category: 'Scan & OMR',
      tab: 'kunci-jawaban',
      title: 'Dukungan Bentuk LJK (Lingkaran/Kotak) & Tanda Bulatan, Silang, Centang',
      summary: 'Mesin OMR lokal mengenali tiga gaya tanda siswa — bulatan terhitamkan, tanda silang (X), dan tanda centang — pada pilihan berbentuk Lingkaran maupun Kotak.',
      keywords: ['tanda', 'bulatan', 'silang', 'centang', 'kotak', 'lingkaran', 'pensil', 'pulpen', 'omr'],
      phrases: ['tanda silang', 'tanda centang', 'bulatan atau kotak', 'mode deteksi tanda'],
      steps: [
        'Di tab Kunci & LJK Live, pilih Bentuk Opsi LJK: Lingkaran (standar LJK) atau Kotak (sangat nyaman untuk tanda silang/centang).',
        'Biarkan Mode Deteksi Tanda OMR pada Otomatis (Bulatan + Silang + Centang) agar semua gaya tanda terbaca sekaligus.',
        'Jika semua siswa memakai satu gaya tanda khusus (mis. hanya silang X), Anda dapat mengunci mode tanda untuk sensitivitas lebih tinggi.',
        'Pada tab Pemeriksaan Otomatis, lencana kecil pada setiap kartu soal menampilkan jenis tanda yang terdeteksi.'
      ],
      tip: 'Huruf panduan di dalam kotak/lingkaran LJK dicetak abu-abu terang (#cbd5e1) agar tidak pernah salah dianggap sebagai coretan siswa.',
      actions: [{ label: 'Buka Kunci & LJK Live', actionType: 'switch-tab', target: 'kunci-jawaban' }],
      followUps: ['Solusi bila foto LJK tidak terbaca?', 'Cara kalibrasi 4 sudut OMR?', 'Bagaimana Mode Pemeriksaan Cepat bekerja?']
    },
    {
      id: 'omr-troubleshooting',
      category: 'Scan & OMR',
      tab: 'pemeriksaan',
      title: 'Mengatasi Foto LJK Tidak Terbaca, Miring, Terbalik, atau Berbayang',
      summary: 'SIKOREKSI sudah dilengkapi koreksi perspektif Homography 3x3, auto-rotasi 0/90/180/270 derajat, dan kompensasi bayangan lokal; bila tetap gagal baca, gunakan Putar 90° atau Kalibrasi 4 Sudut.',
      keywords: ['gagalbaca', 'omr', 'miring', 'rotasi', 'bayangan', 'gelap', 'error', 'salah', 'baca', 'ragu'],
      phrases: ['tidak terbaca', 'gagal baca', 'foto miring', 'foto terbalik', 'omr salah baca'],
      steps: [
        'Periksa pratinjau kertas di sisi kiri tab Pemeriksaan Otomatis: pastikan keempat kotak hitam sudut fiducial terlihat utuh dan tidak terpotong.',
        'Jika lembar terpotret miring 90 derajat tanpa terdeteksi otomatis, klik tombol Putar 90° di atas pratinjau foto.',
        'Jika kertas sangat miring, terlipat, atau bukan template bawaan, klik Kalibrasi OMR lalu geser 4 titik hijau tepat ke 4 sudut kotak jawaban.',
        'Soal dengan coretan tipis atau ganda otomatis ditandai Ragu/Ganda berwarna kuning agar Anda cukup mengecek butir tersebut saja.'
      ],
      tip: 'Pastikan siswa memakai pulpen tinta hitam/biru gelap atau pensil 2B yang cukup tegas agar kontras terhadap kertas tinggi.',
      actions: [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }],
      followUps: ['Cara memakai Kalibrasi 4 Sudut OMR?', 'Cara pakai filter Hanya Perlu Perhatian?', 'Tips Kamera Auto-Capture?']
    },
    {
      id: 'omr-calibration',
      category: 'Scan & OMR',
      tab: 'pemeriksaan',
      title: 'Menggunakan Kalibrasi Grid OMR 4 Sudut (Homography 3x3)',
      summary: 'Modal Kalibrasi 4 Sudut memungkinkan guru menggeser 4 titik sudut hijau (KA, KN, BN, BA) langsung di atas foto untuk memetakan ulang grid OMR secara presisi.',
      keywords: ['kalibrasi', 'sudut', 'homography', 'grid', 'geser', 'titik', 'manual', 'omr'],
      phrases: ['kalibrasi omr', 'kalibrasi 4 sudut', 'geser titik hijau', 'grid omr'],
      steps: [
        'Buka tab Pemeriksaan Otomatis pada lembar siswa yang ingin dikalibrasi.',
        'Klik tombol Kalibrasi OMR di atas pratinjau foto lembar kertas.',
        'Geser 4 titik hijau (KA = Kiri Atas, KN = Kanan Atas, BN = Bawah Kanan, BA = Bawah Kiri) tepat ke pusat 4 kotak hitam sudut LJK.',
        'Klik Terapkan & Baca OMR agar mesin menghitung ulang Homography 3x3 dan membaca ulang seluruh jawaban serta kode ID/Paket.'
      ],
      tip: 'Jika Anda sebelumnya sudah memilih Paket A/B secara manual, kalibrasi ulang tidak akan menimpa pilihan paket manual Anda.',
      actions: [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }],
      followUps: ['Solusi bila LJK tidak terbaca?', 'Cara memakai Mode Pemeriksaan Cepat?', 'Daftar pintasan keyboard pemeriksaan?']
    },
    {
      id: 'fast-review-mode',
      category: 'Pemeriksaan Cepat',
      tab: 'pemeriksaan',
      title: 'Mode Pemeriksaan Cepat (Filter Ragu, Lompat Soal & Verifikasi Lanjut)',
      summary: 'Mode Pemeriksaan Cepat memangkas waktu koreksi tumpukan LJK dengan memfilter hanya siswa belum diverifikasi dan hanya butir Ragu/Ganda/Kosong.',
      keywords: ['cepat', 'filter', 'ragu', 'ganda', 'kosong', 'perhatian', 'lompat', 'verifikasi', 'lanjut'],
      phrases: ['pemeriksaan cepat', 'perlu perhatian', 'lompat soal', 'verifikasi lanjut', 'belum diverifikasi'],
      steps: [
        'Buka tab Pemeriksaan Otomatis lalu centang Hanya tampilkan siswa belum diverifikasi agar fokus pada antrean tersisa.',
        'Klik tombol Perlu Perhatian pada bilah cepat untuk menyembunyikan soal yang sudah yakin terbaca dan hanya menampilkan soal Ragu/Ganda/Kosong.',
        'Gunakan tombol Soal Ragu Berikutnya (atau tekan N) untuk langsung melompat ke kartu bermasalah berikutnya.',
        'Setelah selesai mengecek, klik Verifikasi & Lanjut (atau tekan Ctrl+Enter) untuk menyimpan nilai resmi sekaligus berpindah ke siswa berikutnya.'
      ],
      tip: 'Jika seluruh butir sudah yakin terbaca (0 Perlu Perhatian), Anda cukup mengecek sepintas lalu tekan Ctrl+Enter untuk langsung ke siswa berikutnya.',
      actions: [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }],
      followUps: ['Daftar lengkap pintasan keyboard?', 'Berapa lembar yang belum diverifikasi?', 'Kenapa nilai belum masuk Hasil Nilai?']
    },
    {
      id: 'keyboard-shortcuts',
      category: 'Pemeriksaan Cepat',
      tab: 'pemeriksaan',
      title: 'Daftar Lengkap Pintasan Keyboard Pemeriksaan Cepat',
      summary: 'Di komputer/laptop, Anda dapat mengoreksi puluhan lembar jawaban nyaris tanpa menyentuh mouse menggunakan pintasan keyboard pada tab Pemeriksaan Otomatis.',
      keywords: ['keyboard', 'pintasan', 'tombol', 'ctrl', 'enter', 'panah', 'huruf', 'cepat'],
      phrases: ['pintasan keyboard', 'shortcut keyboard', 'tombol cepat', 'ctrl enter'],
      steps: [
        'A-E (atau A-H pada PGK/Menjodohkan) serta B/S pada Benar/Salah: memilih jawaban pada kartu soal aktif (di PG Kompleks bersifat toggle multi-pilihan).',
        '0 atau - (minus): mengosongkan jawaban kartu soal aktif.',
        'Panah Kiri/Kanan atau J/K: berpindah kartu soal sebelumnya/berikutnya; Enter pada PG Kompleks maju ke soal berikutnya.',
        'N: lompat ke soal Ragu/Ganda/Kosong berikutnya; F: hidup/matikan filter Hanya Perlu Perhatian (kecuali saat kartu memiliki opsi F).',
        'Ctrl+Enter (atau Cmd+Enter di Mac): Verifikasi & Lanjut ke siswa berikutnya; ? untuk menampilkan/menyembunyikan panduan pintasan.'
      ],
      tip: 'Pintasan keyboard otomatis nonaktif saat Anda sedang mengetik di kolom nama, essay, atau kotak obrolan Asisten ini.',
      actions: [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }],
      followUps: ['Bagaimana alur Mode Pemeriksaan Cepat?', 'Berapa lembar yang belum diverifikasi?', 'Cara salin nilai ke e-Rapor?']
    },
    {
      id: 'verify-official-grades',
      category: 'Hasil Nilai',
      tab: 'pemeriksaan',
      title: 'Kenapa Nilai Belum Muncul di Hasil Nilai atau Analisis Soal?',
      summary: 'Demi mencegah nilai mentah OMR langsung tercampur ke rapor, setiap lembar hasil scan wajib dikonfirmasi guru lewat tombol Verifikasi & Simpan Nilai Resmi.',
      keywords: ['verifikasi', 'belum', 'kosong', 'resmi', 'hasil', 'nilai', 'analisis', 'simpan'],
      phrases: ['nilai belum muncul', 'belum masuk hasil', 'wajib verifikasi', 'simpan nilai resmi'],
      steps: [
        'Buka tab Pemeriksaan Otomatis (angka lencana kuning di menu menunjukkan jumlah lembar menunggu verifikasi).',
        'Periksa nama siswa, paket soal, hasil OMR, serta skor Isian Singkat/Essay.',
        'Klik tombol hijau Verifikasi & Simpan Nilai Resmi atau Verifikasi & Lanjut (Ctrl+Enter).',
        'Seketika setelah diverifikasi, nilai siswa langsung masuk ke Dashboard, Hasil Nilai, Analisis Soal, dan semua ekspor Excel/PDF.'
      ],
      tip: 'Lembar yang sudah diverifikasi tetap bisa dibuka kembali dan dikoreksi ulang kapan saja lewat tombol Periksa di tabel Hasil Nilai.',
      actions: [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }],
      followUps: ['Berapa lembar yang belum diverifikasi?', 'Cara memakai Mode Pemeriksaan Cepat?', 'Berapa rata-rata nilai kelas sekarang?']
    },
    {
      id: 'copy-erapor',
      category: 'Ekspor & e-Rapor',
      tab: 'hasil-nilai',
      title: 'Salin Cepat Nilai ke e-Rapor, Excel, atau Google Sheets',
      summary: 'Tersedia dua tombol salin satu klik — Salin Kolom Nilai (khusus tempel langsung ke kolom e-Rapor) dan Salin Tabel TSV (lengkap untuk Excel/Google Sheets) — dengan opsi desimal koma Indonesia (85,0).',
      keywords: ['erapor', 'salin', 'tempel', 'clipboard', 'desimal', 'koma', 'tsv', 'excel', 'nilai'],
      phrases: ['salin ke erapor', 'salin kolom nilai', 'desimal koma', 'tempel ke excel', 'copy nilai'],
      steps: [
        'Buka tab Hasil Nilai (atau bilah alat di tab Laporan & Ekspor).',
        'Atur pencarian atau pengurutan tabel (mis. urut Nama A-Z) agar urutan siswa cocok dengan daftar di e-Rapor Anda.',
        'Centang Desimal koma Indonesia (85,0) jika aplikasi e-Rapor/Excel memakai format koma lokal, atau hilangkan centang untuk format titik (85.0).',
        'Klik Salin Kolom Nilai (e-Rapor) untuk menyalin angka nilai saja per baris, atau Salin Tabel (Excel/Sheets) untuk menyalin tabel lengkap, lalu tekan Ctrl+V di e-Rapor/Excel.'
      ],
      tip: 'Salin clipboard sudah dilengkapi mekanisme fallback lokal sehingga tetap bekerja mulus meski aplikasi dibuka langsung lewat file://.',
      actions: [{ label: 'Buka Hasil Nilai', actionType: 'switch-tab', target: 'hasil-nilai' }],
      followUps: ['Cara unduh Excel .xlsx 3 sheet?', 'Perbedaan pemisah CSV titik koma dan koma?', 'Berapa rata-rata nilai kelas sekarang?']
    },
    {
      id: 'export-xlsx',
      category: 'Ekspor & e-Rapor',
      tab: 'laporan',
      title: 'Mengunduh File Excel Asli (.XLSX) 3 Sheet Tanpa Internet',
      summary: 'SIKOREKSI membuat berkas Excel .xlsx asli murni di browser (tanpa library eksternal) berisi 3 worksheet terpisah: Daftar Nilai, Analisis Butir, dan Ketuntasan TP-KD.',
      keywords: ['xlsx', 'excel', 'ekspor', 'sheet', 'workbook', 'laporan', 'unduh', 'rekap'],
      phrases: ['unduh excel', 'ekspor xlsx', 'excel 3 sheet', 'file xlsx'],
      steps: [
        'Pastikan minimal 1 lembar siswa sudah diverifikasi pada ujian aktif.',
        'Buka tab Laporan & Ekspor.',
        'Klik kartu hijau Unduh Excel (.XLSX) — file .xlsx langsung terunduh ke perangkat Anda.',
        'Buka di Microsoft Excel, LibreOffice Calc, atau Google Sheets: Sheet 1 memuat Daftar Nilai & Rata-Rata Kelas, Sheet 2 memuat Analisis Butir + Daya Pembeda + Pengecoh, dan Sheet 3 memuat Ketuntasan TP-KD.'
      ],
      tip: 'Seluruh angka tersimpan sebagai angka numerik asli (bukan teks) sehingga bisa langsung dihitung rumus di Excel, sementara teks nama dilindungi dari formula injection.',
      actions: [{ label: 'Buka Laporan & Ekspor', actionType: 'switch-tab', target: 'laporan' }],
      followUps: ['Perbedaan CSV titik koma dan koma?', 'Cara salin cepat nilai ke e-Rapor?', 'Cara cetak laporan PDF A4?']
    },
    {
      id: 'export-csv-indonesia',
      category: 'Ekspor & e-Rapor',
      tab: 'laporan',
      title: 'Ekspor CSV & Memilih Pemisah Titik Koma (;) Excel Indonesia',
      summary: 'Excel versi regional Indonesia memakai pemisah titik koma (;) agar kolom langsung terpisah rapi saat file CSV diklik dua kali, sedangkan standar internasional memakai koma (,).',
      keywords: ['csv', 'semikolon', 'koma', 'pemisah', 'delimiter', 'berantakan', 'kolom', 'ekspor'],
      phrases: ['pemisah csv', 'titik koma', 'csv berantakan', 'ekspor csv'],
      steps: [
        'Buka tab Laporan & Ekspor.',
        'Pada dropdown Pemisah CSV, pilih Titik Koma (;) — Excel Indonesia (pilihan bawaan) jika kolom CSV sebelumnya sering menyatu dalam satu kolom di Excel Anda.',
        'Atau pilih Koma (,) — Standar Internasional bila file akan diimpor ke Google Sheets atau sistem lain.',
        'Klik kartu Ekspor CSV untuk mengunduh berkas CSV ber-UTF-8 BOM yang aman dari karakter rusak.'
      ],
      tip: 'Untuk hasil paling rapi tanpa urusan pemisah regional, gunakan tombol Unduh Excel (.XLSX) di sebelahnya.',
      actions: [{ label: 'Buka Laporan & Ekspor', actionType: 'switch-tab', target: 'laporan' }],
      followUps: ['Cara unduh Excel .xlsx 3 sheet?', 'Cara salin cepat ke e-Rapor?', 'Cara cetak Daftar Nilai A4?']
    },
    {
      id: 'psychometrics-d-distractor',
      category: 'Analisis Psikometri',
      tab: 'analisis-soal',
      title: 'Membaca Indeks Daya Pembeda (D) & Analisis Pengecoh',
      summary: 'Tab Analisis Soal menghitung Indeks Daya Pembeda (D) dengan metode kelompok atas-bawah 27% serta mengevaluasi efektivitas setiap opsi pengecoh untuk menilai kualitas butir soal.',
      keywords: ['psikometri', 'dayabeda', 'pengecoh', 'kesukaran', 'revisi', 'butir', 'kualitas', 'analisis'],
      phrases: ['daya pembeda', 'analisis pengecoh', 'perlu revisi', 'kelompok 27', 'kualitas soal'],
      steps: [
        'Buka tab Analisis Soal (butuh minimal 4 siswa terverifikasi untuk menghitung Daya Pembeda D).',
        'Nilai D >= 0,40 berarti Baik Sekali, 0,30-0,39 Baik, 0,20-0,29 Cukup, 0,00-0,19 Jelek/Perlu Revisi, dan D < 0 berarti Terbalik (siswa kelompok bawah lebih banyak menjawab benar).',
        'Pada kolom Distribusi Pengecoh: hijau adalah Kunci, biru adalah Pengecoh Efektif (dipilih >= 5%), abu-abu Kurang Efektif (< 5%), dan merah Mengecoh (lebih banyak dipilih kelompok atas dibanding bawah).',
        'Untuk ujian 2 Paket, gunakan tombol filter Paket A / Paket B di kanan atas agar analisis pengecoh tampil spesifik per kunci paket.'
      ],
      tip: 'Kartu ringkasan Perlu Revisi (D < 0,20) langsung mendaftar nomor butir yang sebaiknya diperbaiki sebelum dipakai lagi semester depan.',
      actions: [{ label: 'Buka Analisis Soal', actionType: 'switch-tab', target: 'analisis-soal' }],
      followUps: ['Soal mana yang paling sulit dan perlu revisi sekarang?', 'Cara membaca Ketuntasan TP/KD & Remedial?', 'Cara memberi tag TP/KD pada soal?']
    },
    {
      id: 'tp-mastery-remedial',
      category: 'Analisis Psikometri',
      tab: 'analisis-soal',
      title: 'Ketuntasan Kelas per TP/KD & Program Remedial Spesifik TP',
      summary: 'SIKOREKSI mengelompokkan otomatis semua soal bertag TP/KD lintas 6 tipe soal, menampilkan persentase tuntas klasikal, dan memetakan TP terlemah bagi setiap siswa remedial.',
      keywords: ['tpkd', 'remedial', 'pengayaan', 'ketuntasan', 'kktp', 'lemah', 'rekomendasi', 'klasikal', 'membaca'],
      phrases: ['ketuntasan tp kd', 'membaca ketuntasan', 'rekap ketuntasan', 'program remedial', 'siswa remedial', 'program pengayaan', 'tp terlemah'],
      steps: [
        'Pastikan butir soal sudah diberi Tag TP/KD di tab Kunci & LJK Live (bisa diterapkan per rentang nomor dalam hitungan detik).',
        'Buka tab Analisis Soal untuk melihat kartu TP/KD Terlemah serta bilah kemajuan Ketuntasan Kelas per TP/KD.',
        'Gulir ke bawah ke kotak Rekomendasi Program Remedial: di bawah tiap nama siswa yang nilainya di bawah KKTP otomatis tercantum lencana TP/KD mana saja yang paling lemah.',
        'Daftar siswa tuntas (>= KKTP) tampil di kotak Rekomendasi Program Pengayaan, dan seluruh ringkasan ini juga tercetak di Laporan Analisis Hasil Ulangan serta Sheet 3 Excel (.xlsx).'
      ],
      tip: 'Guru tidak perlu lagi memberi remedial seluruh bab — cukup fokus pada TP yang tercantum di bawah nama tiap siswa.',
      actions: [{ label: 'Buka Analisis Soal', actionType: 'switch-tab', target: 'analisis-soal' }],
      followUps: ['Siapa saja siswa remedial sekarang?', 'Bagaimana ketuntasan TP/KD kelas sekarang?', 'Cara memberi tag TP/KD cepat?']
    },
    {
      id: 'print-pdf-reports',
      category: 'Laporan & LJK',
      tab: 'laporan',
      title: 'Mencetak Laporan A4 atau Menyimpan ke PDF',
      summary: 'Empat dokumen siap cetak A4 tersedia di tab Laporan & Ekspor: Daftar Nilai Kelas, Analisis Hasil Ulangan, Lembar Hasil Siswa (per individu atau semua), dan Template LJK.',
      keywords: ['cetak', 'pdf', 'laporan', 'a4', 'lembar', 'individu', 'kop', 'tandatangan'],
      phrases: ['cetak laporan', 'simpan pdf', 'lembar hasil siswa', 'daftar nilai kelas'],
      steps: [
        'Buka tab Laporan & Ekspor lalu pilih salah satu dari 4 kartu dokumen pratinjau.',
        'Untuk Lembar Hasil Siswa, Anda bisa memilih Semua Siswa atau satu nama siswa tertentu melalui dropdown Pilih Siswa.',
        'Klik tombol Cetak / Simpan PDF Sekarang.',
        'Di dialog cetak browser, pilih printer fisik atau pilih Save as PDF / Simpan sebagai PDF dengan ukuran kertas A4.'
      ],
      tip: 'Meski Anda sedang mengaktifkan Mode Gelap, aturan @media print otomatis mencetak dokumen di atas kertas putih bersih tanpa memboroskan tinta.',
      actions: [{ label: 'Buka Laporan & Ekspor', actionType: 'switch-tab', target: 'laporan' }],
      followUps: ['Cara unduh Excel .xlsx 3 sheet?', 'Cara cetak batch LJK 1 kelas?', 'Bagaimana Mode Gelap saat mencetak?']
    },
    {
      id: 'mgmp-sharing',
      category: 'Kolaborasi MGMP',
      tab: 'data-ujian',
      title: 'Berbagi Paket Ujian Antar Guru (MGMP) Secara Aditif',
      summary: 'Bagikan satu file ujian (.json) ke rekan guru MGMP dalam mode Template (tanpa data siswa) atau Lengkap (dengan lembar siswa), lalu impor tanpa menimpa ujian lain.',
      keywords: ['mgmp', 'paket', 'impor', 'ekspor', 'template', 'rekan', 'file', 'json', 'ujian'],
      phrases: ['berbagi mgmp', 'bagikan template', 'impor paket ujian', 'kirim ke guru lain'],
      steps: [
        'Untuk mengirim: buka tab Ujian & Draf -> klik Detail pada ujian yang ingin dibagikan.',
        'Klik Bagikan Template (MGMP) untuk mengirim identitas, kunci 6 tipe soal, Paket A/B, dan tag TP/KD bersih tanpa nilai siswa; atau klik Bagikan Lengkap untuk menyertakan lembar siswa.',
        'Kirim file .json tersebut lewat WhatsApp/flashdisk ke rekan guru.',
        'Untuk menerima: di tab Ujian & Draf klik Impor Paket Ujian (MGMP) dan pilih file .json — ujian langsung ditambahkan sebagai entri baru tanpa menghapus ujian yang sudah ada.'
      ],
      tip: 'Berbeda dengan Restore Penuh di Pengaturan yang mengganti seluruh database, Impor Paket MGMP selalu aman bersifat menambahkan (aditif).',
      actions: [{ label: 'Buka Ujian & Draf', actionType: 'switch-tab', target: 'data-ujian' }],
      followUps: ['Perbedaan Impor MGMP dan Backup/Restore JSON?', 'Cara duplikat draf untuk kelas lain?', 'Status ujian saya sekarang?']
    },
    {
      id: 'storage-saver',
      category: 'Pengaturan & Memori',
      tab: 'pengaturan',
      title: 'Penghemat Memori Foto (Storage Saver) Tanpa Kehilangan Nilai',
      summary: 'Saat ruang penyimpanan browser mulai besar karena ratusan foto LJK, Penghemat Memori Foto menghapus lampiran foto/PDF hanya pada lembar yang sudah terverifikasi tanpa menghapus nilai maupun analisis.',
      keywords: ['memori', 'hapusfoto', 'foto', 'penuh', 'hemat', 'ruang', 'indexeddb', 'bersihkan'],
      phrases: ['hemat memori', 'bersihkan foto', 'memori penuh', 'storage saver', 'hapus foto'],
      steps: [
        'Buka tab Pengaturan dan lihat baris Lampiran Foto Terverifikasi untuk mengetahui jumlah foto dan ukuran MB yang dapat dibebaskan.',
        'Klik tombol Bersihkan Foto Lembar Terverifikasi lalu konfirmasi.',
        'Hanya gambar/PDF pada lembar berstatus Terverifikasi yang dihapus; lembar yang belum diverifikasi tetap menyimpan fotonya utuh.',
        'Seluruh jawaban PG/PGK/BS/Menjodohkan/Isian/Essay, skor resmi, analisis psikometri, dan rekap TP/KD tetap tersimpan 100%.'
      ],
      tip: 'Disarankan tetap mengunduh Backup .JSON atau Excel .XLSX terlebih dahulu jika Anda ingin mengarsipkan foto lembar jawaban asli.',
      actions: [{ label: 'Buka Pengaturan', actionType: 'switch-tab', target: 'pengaturan' }],
      followUps: ['Berapa ukuran foto memori tersimpan sekarang?', 'Cara Backup dan Restore data JSON?', 'Apakah data tersimpan lokal?']
    },
    {
      id: 'dark-mode',
      category: 'Pengaturan & Tampilan',
      tab: 'pengaturan',
      title: 'Mengaktifkan Mode Gelap (Dark Mode) & Jaminan Cetak Putih',
      summary: 'Mode Gelap nyaman untuk koreksi malam hari, tersimpan otomatis di perangkat, menyesuaikan warna grafik distribusi nilai, dan tetap menjaga pratinjau LJK serta hasil cetak berwarna putih bersih.',
      keywords: ['tema', 'gelap', 'terang', 'tampilan', 'mata', 'malam', 'warna', 'cetak'],
      phrases: ['mode gelap', 'mode terang', 'dark mode', 'ganti tema'],
      steps: [
        'Di komputer/laptop: klik tombol Mode Gelap / Mode Terang di bagian bawah Sidebar kiri.',
        'Di ponsel: ketuk ikon bulan/matahari di bilah header atas, atau buka tab Pengaturan lalu klik tombol ganti tema.',
        'Pilihan tema otomatis tersimpan di browser dan aktif kembali saat aplikasi dibuka berikutnya.',
        'Pratinjau LJK dan semua laporan cetak A4 tetap otomatis dirender dengan kertas putih agar siap cetak kapan saja.'
      ],
      tip: 'Anda juga bisa langsung mencoba pergantian tema lewat tombol aksi cepat di bawah ini.',
      actions: [{ label: 'Ganti Mode Gelap / Terang', actionType: 'toggle-theme', target: 'toggle' }],
      followUps: ['Cara cetak laporan ke PDF A4?', 'Cara menghemat memori penyimpanan?', 'Apakah aplikasi bisa dipakai tanpa internet?']
    },
    {
      id: 'offline-backup-privacy',
      category: 'Offline & Privasi',
      tab: 'pengaturan',
      title: 'Kerja 100% Offline Tanpa API Key, Privasi & Backup/Restore JSON',
      summary: 'SIKOREKSI berjalan sepenuhnya di perangkat Anda tanpa server, tanpa akun, dan tanpa API key — termasuk mesin OMR, Excel .xlsx, dan Asisten AI ini — dilengkapi Backup/Restore .json lintas versi v1, v2, dan v3.',
      keywords: ['offline', 'apikey', 'backup', 'restore', 'json', 'pwa', 'pindah', 'aman', 'lokal', 'file'],
      phrases: ['tanpa api key', 'tanpa internet', 'backup restore', 'pindah perangkat', 'privasi data'],
      steps: [
        'Buka index.html langsung lewat file:// atau akses via server lokal agar Service Worker (sikoreksi-v3.4) menyimpan seluruh aplikasi untuk mode PWA offline.',
        'Tidak ada data siswa, foto LJK, maupun nilai yang pernah dikirim ke internet atau pihak ketiga.',
        'Untuk arsip atau pindah laptop/HP, buka tab Pengaturan lalu klik Unduh File Cadangan (.JSON).',
        'Di perangkat tujuan, buka tab Pengaturan -> Pilih File Cadangan (.JSON); berkas cadangan versi v1, v2, maupun v3 otomatis dimigrasikan ke format terbaru.'
      ],
      tip: 'Biasakan membuat Backup .JSON setiap selesai satu kali ujian akhir agar data aman meski cache browser dibersihkan.',
      actions: [{ label: 'Buka Pengaturan', actionType: 'switch-tab', target: 'pengaturan' }],
      followUps: ['Cara berbagi 1 ujian ke guru MGMP?', 'Cara menghemat memori foto?', 'Status ujian saya sekarang?']
    }
  ]);

  // =========================================================
  // 3. PRECOMPUTED TF-IDF INDEX OVER KNOWLEDGE_BASE
  // =========================================================

  const DOC_INDEX = KNOWLEDGE_BASE.map(entry => {
    const titleTokens = new Set(tokenize(entry.title));
    const kwTokens = new Set();
    entry.keywords.forEach(k => tokenize(k).forEach(t => kwTokens.add(t)));
    const phraseNorms = entry.phrases.map(p => normalizeText(p)).filter(Boolean);
    const bodyTokens = new Set();
    tokenize(entry.category + ' ' + entry.summary).forEach(t => bodyTokens.add(t));
    phraseNorms.forEach(p => tokenize(p).forEach(t => kwTokens.add(t)));

    const allTokens = new Set([...titleTokens, ...kwTokens, ...bodyTokens]);
    return { entry, titleTokens, kwTokens, bodyTokens, phraseNorms, allTokens };
  });

  const IDF = Object.create(null);
  (function buildIdf() {
    const N = DOC_INDEX.length;
    const df = Object.create(null);
    DOC_INDEX.forEach(doc => {
      doc.allTokens.forEach(t => {
        df[t] = (df[t] || 0) + 1;
      });
    });
    Object.keys(df).forEach(t => {
      IDF[t] = Math.log((N + 1) / (df[t] + 1)) + 1;
    });
  })();

  // =========================================================
  // 4. TAB-AWARE SUGGESTIONS & WELCOME MESSAGE
  // =========================================================

  const TAB_SUGGESTIONS = {
    dashboard: [
      'Status ujian saya sekarang?',
      'Bagaimana cara mulai koreksi dari nol?',
      'Siapa yang belum mengumpulkan sekarang?',
      'Cara unduh Excel .xlsx 3 sheet?'
    ],
    'data-ujian': [
      'Cara buat & edit draf ujian?',
      'Cara impor daftar siswa (Roster) dari Excel?',
      'Cara berbagi paket ujian ke guru MGMP?',
      'Cara duplikat draf untuk kelas paralel?'
    ],
    'kunci-jawaban': [
      'Cara memberi tag TP/KD cepat per rentang?',
      'Cara membuat ujian 2 Paket (A & B)?',
      'Perbedaan PG Kompleks AKM vs Tepat Semua?',
      'Perbedaan Strip Biner dan Bubble Absen 2-Digit?'
    ],
    'scan-jawaban': [
      'Tips Kamera Auto-Capture agar tidak buram?',
      '4 cara input lembar jawaban offline?',
      'Apakah OMR bisa baca silang dan centang?',
      'Solusi bila foto LJK tidak terbaca?'
    ],
    pemeriksaan: [
      'Berapa lembar yang belum diverifikasi?',
      'Cara memakai Mode Pemeriksaan Cepat?',
      'Daftar pintasan keyboard pemeriksaan?',
      'Cara kalibrasi 4 sudut OMR?'
    ],
    'hasil-nilai': [
      'Berapa rata-rata nilai kelas sekarang?',
      'Cara salin cepat kolom nilai ke e-Rapor?',
      'Siapa yang belum mengumpulkan sekarang?',
      'Kenapa nilai belum muncul di Hasil Nilai?'
    ],
    'analisis-soal': [
      'Siapa saja siswa remedial sekarang?',
      'Soal mana yang paling sulit dan perlu revisi sekarang?',
      'Bagaimana ketuntasan TP/KD kelas sekarang?',
      'Cara membaca Daya Pembeda (D) & Pengecoh?'
    ],
    laporan: [
      'Cara unduh Excel .xlsx 3 sheet?',
      'Cara cetak batch LJK 1 kelas personalisasi Roster?',
      'Perbedaan pemisah CSV titik koma dan koma?',
      'Cara mencetak laporan atau simpan PDF A4?'
    ],
    pengaturan: [
      'Berapa ukuran foto memori tersimpan sekarang?',
      'Cara memakai Penghemat Memori Foto?',
      'Cara Backup & Restore data JSON?',
      'Apakah SIKOREKSI butuh API key atau internet?'
    ]
  };

  function getSuggestedQuestions(activeTab, context) {
    const key = activeTab && TAB_SUGGESTIONS[activeTab] ? activeTab : 'dashboard';
    const list = TAB_SUGGESTIONS[key].slice();
    const exam = context && context.exam;
    if (exam && Array.isArray(exam.sheets)) {
      const unverified = exam.sheets.filter(s => s && !s.verified).length;
      if (unverified > 0 && key !== 'pemeriksaan' && !list.includes('Berapa lembar yang belum diverifikasi?')) {
        list[list.length - 1] = 'Berapa lembar yang belum diverifikasi?';
      }
    }
    return list;
  }

  function getWelcomeMessage(activeTab, context) {
    const exam = context && context.exam;
    const examName = exam && exam.examInfo && exam.examInfo.subject
      ? `${exam.examInfo.subject}${exam.examInfo.className ? ` (${exam.examInfo.className})` : ''}`
      : null;

    const summary = examName
      ? `Halo Bapak/Ibu Guru! Saya Asisten AI SIKOREKSI. Ujian aktif saat ini: ${examName}. Silakan tanyakan panduan penggunaan fitur atau cek status ujian Anda.`
      : 'Halo Bapak/Ibu Guru! Saya Asisten AI SIKOREKSI. Tanyakan apa saja tentang cara pakai LJK, OMR, 6 tipe soal, Analisis Psikometri, Excel/e-Rapor, atau status ujian Anda.';

    return {
      kind: 'greeting',
      topicId: null,
      category: 'Asisten AI',
      title: 'Siap Membantu Pemeriksaan Anda',
      summary,
      steps: [],
      tip: 'Tips: Anda dapat mengetik bebas (contoh: "cara cetak LJK 2 paket", "siapa siswa remedial sekarang?", atau "salin nilai ke e-Rapor").',
      actions: [],
      followUps: getSuggestedQuestions(activeTab, context).slice(0, 3),
      confidence: 1
    };
  }

  // =========================================================
  // 5. 8 LIVE ACTIVE-EXAM CONTEXT RESOLVERS (READ-ONLY)
  // =========================================================

  function formatBytesCompact(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
    if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${b} B`;
  }

  function resolveExamFromContext(context) {
    if (!context) return { exam: null, roster: null, state: null, attachmentStats: null };
    const state = context.state || null;
    const storeMod = getStore();
    let exam = context.exam || null;
    if (!exam && state && storeMod && typeof storeMod.getActiveExam === 'function') {
      exam = storeMod.getActiveExam(state);
    }
    let roster = context.roster || null;
    if (!roster && exam && exam.rosterId && state && Array.isArray(state.rosters)) {
      roster = state.rosters.find(r => r.id === exam.rosterId) || null;
    }
    let attachmentStats = context.attachmentStats || null;
    if (!attachmentStats && state && storeMod && typeof storeMod.computeAttachmentStats === 'function') {
      attachmentStats = storeMod.computeAttachmentStats(state);
    }
    return { exam, roster, state, attachmentStats };
  }

  function isProceduralQuestion(rawLower) {
    return /\b(bagaimana\s+cara|gimana\s+cara|cara\s+|apa\s+itu|apa\s+arti|apa\s+perbedaan|perbedaan\s+|kenapa\s+harus|mengapa\s+|tips\s+|panduan\s+|langkah\s+|tutorial\s+|apakah\s+bisa|apakah\s+butuh)\b/.test(rawLower);
  }

  function hasLiveDataCue(rawLower) {
    return /\b(sekarang|saat\s+ini|ujian\s+saya|ujian\s+aktif|kelas\s+saya|status\s+ujian|ringkasan\s+ujian|progres|berapa|siapa|mana\s+yang|cek\s+status|cek\s+memori|daftar\s+remedial|siswa\s+remedial|belum\s+diverifikasi|belum\s+mengumpulkan|belum\s+kumpul|belum\s+dipindai|rata[\s-]*rata\s+nilai|rata[\s-]*rata\s+kelas|ukuran\s+foto|ukuran\s+memori)\b/.test(rawLower);
  }

  function resolveLiveContext(rawLower, normText, context) {
    if (isProceduralQuestion(rawLower)) return null;
    if (!hasLiveDataCue(rawLower)) return null;

    const { exam, roster, attachmentStats } = resolveExamFromContext(context);
    const scoringMod = getScoring();
    const storeMod = getStore();

    // 1. Live Storage / Photo Attachments
    if (/\b(memori|foto|lampiran|ukuran|penyimpanan|storage|mb|kb)\b/.test(rawLower) && /\b(berapa|ukuran|cek|sekarang|saat\s+ini|status|memori)\b/.test(rawLower)) {
      const stats = attachmentStats || { verifiedCount: 0, verifiedBytes: 0, unverifiedCount: 0, unverifiedBytes: 0, totalCount: 0, totalBytes: 0 };
      const steps = [
        `Foto lembar terverifikasi (siap dibersihkan aman): ${stats.verifiedCount} foto (${formatBytesCompact(stats.verifiedBytes)}).`,
        `Foto lembar belum diverifikasi (tetap dipertahankan): ${stats.unverifiedCount} foto (${formatBytesCompact(stats.unverifiedBytes)}).`,
        `Total lampiran gambar/PDF seluruh ujian: ${stats.totalCount} file (${formatBytesCompact(stats.totalBytes)}).`
      ];
      return {
        kind: 'live-context',
        topicId: 'live-storage',
        category: 'Status Memori Lokal',
        title: 'Ringkasan Lampiran Foto & Memori Tersimpan',
        summary: stats.verifiedCount > 0
          ? `Saat ini ada ${stats.verifiedCount} foto lembar terverifikasi (${formatBytesCompact(stats.verifiedBytes)}) yang dapat Anda bersihkan untuk menghemat ruang penyimpanan.`
          : 'Saat ini belum ada lampiran foto terverifikasi yang menumpuk (0 foto dapat dibersihkan).',
        steps,
        tip: 'Membersihkan foto lewat Penghemat Memori Foto tidak akan menghapus nilai, jawaban, maupun analisis soal.',
        actions: [{ label: 'Buka Pengaturan', actionType: 'switch-tab', target: 'pengaturan' }],
        followUps: ['Cara memakai Penghemat Memori Foto?', 'Status ujian saya sekarang?', 'Cara Backup & Restore data JSON?'],
        confidence: 0.96
      };
    }

    if (!exam) {
      return {
        kind: 'live-context',
        topicId: 'live-status',
        category: 'Status Ujian Aktif',
        title: 'Belum Ada Ujian Aktif',
        summary: 'Saat ini belum ada data ujian aktif yang dimuat. Anda dapat membuat ujian baru di tab Ujian & Draf atau menekan Muat Data Simulasi untuk mencoba langsung.',
        steps: [],
        tip: null,
        actions: [
          { label: 'Muat Data Simulasi', actionType: 'open-sample', target: 'sample' },
          { label: 'Buka Ujian & Draf', actionType: 'switch-tab', target: 'data-ujian' }
        ],
        followUps: ['Bagaimana cara mulai koreksi dari nol?', 'Cara buat & edit draf ujian?'],
        confidence: 0.9
      };
    }

    const sheets = Array.isArray(exam.sheets) ? exam.sheets : [];
    const verified = sheets.filter(s => s && s.verified);
    const unverified = sheets.filter(s => s && !s.verified);
    const info = exam.examInfo || {};
    const examLabel = `${info.subject || 'Ujian Tanpa Judul'}${info.className ? ` (${info.className})` : ''}`;
    const rawKktp = exam.answerKey ? parseFloat(exam.answerKey.kktp) : NaN;
    const kktp = Number.isFinite(rawKktp) ? rawKktp : 75;

    // 2. Live Unverified Sheets
    if (/\b(belum\s+diverifikasi|menunggu\s+verifikasi|antrean\s+periksa|belum\s+diperiksa)\b/.test(rawLower)) {
      const sampleNames = unverified.slice(0, 5).map((s, i) => `${i + 1}. ${s.studentName || 'Tanpa Nama'}${s.studentNumber ? ` (${s.studentNumber})` : ''}`);
      return {
        kind: 'live-context',
        topicId: 'live-unverified',
        category: 'Status Verifikasi',
        title: `Lembar Belum Diverifikasi — ${examLabel}`,
        summary: unverified.length > 0
          ? `Ada ${unverified.length} lembar jawaban yang masih menunggu verifikasi guru (dari total ${sheets.length} lembar masuk).`
          : (sheets.length > 0
            ? `Semua ${verified.length} lembar jawaban pada ${examLabel} sudah terverifikasi resmi (0 menunggu).`
            : `Belum ada lembar jawaban siswa yang dipindai pada ${examLabel} (0 menunggu verifikasi).`),
        steps: sampleNames.length > 0
          ? sampleNames.concat(unverified.length > 5 ? [`...dan ${unverified.length - 5} lembar lainnya.`] : [])
          : [],
        tip: unverified.length > 0 ? 'Gunakan Mode Pemeriksaan Cepat (filter Perlu Perhatian + Ctrl+Enter) untuk mempercepat verifikasi.' : null,
        actions: unverified.length > 0
          ? [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }]
          : [{ label: 'Buka Scan Jawaban', actionType: 'switch-tab', target: 'scan-jawaban' }],
        followUps: ['Cara memakai Mode Pemeriksaan Cepat?', 'Siapa yang belum mengumpulkan sekarang?', 'Berapa rata-rata nilai kelas sekarang?'],
        confidence: 0.97
      };
    }

    // 3. Live Missing Roster Students
    if (/\b(belum\s+mengumpulkan|belum\s+kumpul|belum\s+dipindai|belum\s+ikut|susulan)\b/.test(rawLower) || /\bbelumkumpul\b/.test(normText)) {
      if (!roster) {
        return {
          kind: 'live-context',
          topicId: 'live-missing',
          category: 'Pantauan Roster Kelas',
          title: `Siswa Belum Mengumpulkan — ${examLabel}`,
          summary: `Ujian ${examLabel} belum ditautkan ke Daftar Siswa (Roster Kelas), sehingga daftar siswa belum mengumpulkan belum bisa dihitung otomatis.`,
          steps: [
            'Buat atau impor Daftar Siswa di tab Ujian & Draf -> sub-tab Daftar Siswa (Roster Kelas).',
            'Tautkan Roster tersebut ke ujian melalui halaman Detail -> Edit.'
          ],
          tip: 'Roster cukup dibuat satu kali per kelas dan bisa dipakai ulang untuk semua ujian berikutnya.',
          actions: [{ label: 'Buka Ujian & Roster', actionType: 'switch-tab', target: 'data-ujian' }],
          followUps: ['Cara impor daftar siswa (Roster) dari Excel?', 'Status ujian saya sekarang?'],
          confidence: 0.95
        };
      }
      const missing = (storeMod && typeof storeMod.computeMissingRosterStudents === 'function')
        ? storeMod.computeMissingRosterStudents(roster, sheets)
        : [];
      const steps = missing.slice(0, 8).map(st => `#${String(st.absen).padStart(2, '0')} ${st.name}${st.nisn ? ` (NISN: ${st.nisn})` : ''}`);
      if (missing.length > 8) steps.push(`...dan ${missing.length - 8} siswa lainnya.`);
      const rosterName = roster.className || 'Kelas';
      return {
        kind: 'live-context',
        topicId: 'live-missing',
        category: 'Pantauan Roster Kelas',
        title: `Siswa Belum Mengumpulkan (${rosterName})`,
        summary: missing.length > 0
          ? `Terdapat ${missing.length} dari ${(roster.students || []).length} siswa di Roster ${rosterName} yang belum dipindai / belum mengumpulkan.`
          : `Seluruh ${(roster.students || []).length} siswa di Roster ${rosterName} sudah mengumpulkan dan tercatat!`,
        steps,
        tip: missing.length > 0 ? 'Anda dapat mencetak LJK susulan atau menambah nilai manual bila siswa mengumpulkan terpisah.' : null,
        actions: [{ label: 'Buka Hasil Nilai', actionType: 'switch-tab', target: 'hasil-nilai' }],
        followUps: ['Siapa saja siswa remedial sekarang?', 'Berapa rata-rata nilai kelas sekarang?', 'Status ujian saya sekarang?'],
        confidence: 0.97
      };
    }

    // 4a. Live Enrichment Students (asked specifically about pengayaan)
    if (/\bpengayaan\b/.test(rawLower) && !/\b(remedial|remidi|remed|belum\s+tuntas|tidak\s+tuntas)\b/.test(rawLower)) {
      if (verified.length === 0) {
        return {
          kind: 'live-context',
          topicId: 'live-enrichment',
          category: 'Rekomendasi Pengayaan',
          title: `Daftar Pengayaan — ${examLabel}`,
          summary: `Belum ada lembar terverifikasi pada ${examLabel}, sehingga daftar siswa pengayaan (>= KKTP ${kktp}) belum tersedia.`,
          steps: [],
          tip: 'Verifikasi lembar siswa di tab Pemeriksaan Otomatis agar rekomendasi pengayaan otomatis terbentuk.',
          actions: [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }],
          followUps: ['Berapa lembar yang belum diverifikasi?', 'Status ujian saya sekarang?'],
          confidence: 0.95
        };
      }
      const analysis = scoringMod && typeof scoringMod.computeItemAnalysis === 'function'
        ? scoringMod.computeItemAnalysis(sheets, exam.answerKey)
        : null;
      const enrList = analysis && Array.isArray(analysis.enrichmentStudents)
        ? analysis.enrichmentStudents
        : verified.filter(s => Number((s.stats && s.stats.finalGrade) || 0) >= kktp);
      const steps = enrList.slice(0, 8).map(s => {
        const g = Number((s && s.stats && s.stats.finalGrade) || 0).toFixed(1);
        return `${s.studentName || 'Siswa'} (Nilai ${g})`;
      });
      if (enrList.length > 8) steps.push(`...dan ${enrList.length - 8} siswa pengayaan lainnya.`);
      return {
        kind: 'live-context',
        topicId: 'live-enrichment',
        category: 'Rekomendasi Pengayaan',
        title: `Siswa Pengayaan (>= KKTP ${kktp}) — ${examLabel}`,
        summary: enrList.length > 0
          ? `Ada ${enrList.length} dari ${verified.length} siswa terverifikasi yang tuntas KKTP (>= ${kktp}) dan siap mengikuti program pengayaan.`
          : `Belum ada siswa yang mencapai KKTP ${kktp} pada ${examLabel}.`,
        steps,
        tip: 'Siswa pengayaan dapat diberikan soal HOTS atau proyek pendalaman materi.',
        actions: [{ label: 'Buka Analisis Soal', actionType: 'switch-tab', target: 'analisis-soal' }],
        followUps: ['Siapa saja siswa remedial sekarang?', 'Berapa rata-rata nilai kelas sekarang?', 'Cara unduh Excel .xlsx 3 sheet?'],
        confidence: 0.97
      };
    }

    // 4b. Live Remedial Students
    if (/\b(remedial|remidi|remed|dibawah\s+kktp|di\s+bawah\s+kktp|tidak\s+tuntas|belum\s+tuntas)\b/.test(rawLower)) {
      if (verified.length === 0) {
        return {
          kind: 'live-context',
          topicId: 'live-remedial',
          category: 'Rekomendasi Remedial',
          title: `Daftar Remedial — ${examLabel}`,
          summary: `Belum ada lembar terverifikasi pada ${examLabel}, sehingga daftar siswa remedial (di bawah KKTP ${kktp}) belum tersedia.`,
          steps: [],
          tip: 'Verifikasi lembar siswa di tab Pemeriksaan Otomatis agar rekomendasi remedial otomatis terbentuk.',
          actions: [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }],
          followUps: ['Berapa lembar yang belum diverifikasi?', 'Cara membaca Ketuntasan TP/KD & Remedial?'],
          confidence: 0.95
        };
      }
      const analysis = scoringMod && typeof scoringMod.computeItemAnalysis === 'function'
        ? scoringMod.computeItemAnalysis(sheets, exam.answerKey)
        : null;
      const details = analysis && Array.isArray(analysis.remedialDetails)
        ? analysis.remedialDetails
        : verified
            .filter(s => Number((s.stats && s.stats.finalGrade) || 0) < kktp)
            .map(s => ({ sheet: s, weakTps: [] }));
      const steps = details.slice(0, 8).map(d => {
        const g = Number((d.sheet && d.sheet.stats && d.sheet.stats.finalGrade) || 0).toFixed(1);
        const tpStr = d.weakTps && d.weakTps.length > 0
          ? ` — TP lemah: ${d.weakTps.map(t => `${t.label} (${Math.round(t.pct)}%)`).join(', ')}`
          : '';
        return `${d.sheet.studentName || 'Siswa'} (Nilai ${g})${tpStr}`;
      });
      if (details.length > 8) steps.push(`...dan ${details.length - 8} siswa remedial lainnya.`);
      return {
        kind: 'live-context',
        topicId: 'live-remedial',
        category: 'Rekomendasi Remedial',
        title: `Siswa Remedial (< KKTP ${kktp}) — ${examLabel}`,
        summary: details.length > 0
          ? `Ada ${details.length} dari ${verified.length} siswa terverifikasi yang memerlukan program remedial (nilai di bawah KKTP ${kktp}).`
          : `Hebat! Seluruh ${verified.length} siswa terverifikasi sudah mencapai/melampaui KKTP ${kktp} (0 siswa remedial).`,
        steps,
        tip: 'Rincian remedial lengkap per TP juga otomatis muncul di laporan cetak Analisis Hasil Ulangan.',
        actions: [{ label: 'Buka Analisis Soal', actionType: 'switch-tab', target: 'analisis-soal' }],
        followUps: ['Bagaimana ketuntasan TP/KD kelas sekarang?', 'Soal mana yang paling sulit dan perlu revisi sekarang?', 'Cara unduh Excel .xlsx 3 sheet?'],
        confidence: 0.97
      };
    }

    // 5. Live Hardest / Revision Items (Psychometrics)
    if (/\b(sulit|mudah|revisi|daya\s+pembeda|daya\s+beda|pengecoh|diskriminasi|terbalik)\b/.test(rawLower)) {
      if (verified.length === 0 || !scoringMod) {
        return {
          kind: 'live-context',
          topicId: 'live-hard-revision',
          category: 'Analisis Butir Aktif',
          title: `Butir Sulit & Revisi — ${examLabel}`,
          summary: `Belum ada lembar terverifikasi pada ${examLabel} untuk menghitung soal tersulit atau indeks daya pembeda.`,
          steps: [],
          tip: 'Verifikasi minimal 4 lembar siswa agar Indeks Daya Pembeda (D) dapat dihitung.',
          actions: [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }],
          followUps: ['Cara membaca Daya Pembeda (D) & Pengecoh?', 'Status ujian saya sekarang?'],
          confidence: 0.95
        };
      }
      const analysis = scoringMod.computeItemAnalysis(sheets, exam.answerKey);
      const steps = [];
      if (analysis.hardest) {
        const hLabel = analysis.hardest.typeLabel || `Soal #${analysis.hardest.num}`;
        steps.push(`Soal paling sulit: ${hLabel} (${analysis.hardest.pctCorrect}% benar, kategori ${analysis.hardest.difficulty}).`);
      }
      if (analysis.easiest) {
        const eLabel = analysis.easiest.typeLabel || `Soal #${analysis.easiest.num}`;
        steps.push(`Soal paling mudah: ${eLabel} (${analysis.easiest.pctCorrect}% benar, kategori ${analysis.easiest.difficulty}).`);
      }
      if (analysis.sampleSize >= 4) {
        const rev = Array.isArray(analysis.revisionItems) ? analysis.revisionItems : [];
        steps.push(rev.length > 0
          ? `Butir perlu revisi (D < 0,20): ${rev.length} butir (${rev.map(it => `${it.typeLabel || `#${it.num}`} [D=${Number(it.discrimination).toFixed(2)}]`).join(', ')}).`
          : 'Tidak ada butir objektif dengan Daya Pembeda rendah (D < 0,20).');
      } else {
        steps.push(`Daya Pembeda (D) membutuhkan minimal 4 siswa terverifikasi (saat ini baru ${analysis.sampleSize}).`);
      }
      return {
        kind: 'live-context',
        topicId: 'live-hard-revision',
        category: 'Analisis Butir Aktif',
        title: `Butir Tersulit & Perlu Revisi — ${examLabel}`,
        summary: analysis.items.length > 0
          ? `Analisis dari ${analysis.sampleSize} siswa terverifikasi pada ${analysis.items.length} butir objektif telah dihitung.`
          : `Ujian ${examLabel} tidak memiliki butir objektif (hanya isian/essay) sehingga analisis daya pembeda objektif tidak berlaku.`,
        steps,
        tip: 'Buka tab Analisis Soal untuk memeriksa efektivitas tiap opsi pengecoh (A-E) secara rinci.',
        actions: [{ label: 'Buka Analisis Soal', actionType: 'switch-tab', target: 'analisis-soal' }],
        followUps: ['Cara membaca Daya Pembeda (D) & Pengecoh?', 'Bagaimana ketuntasan TP/KD kelas sekarang?', 'Siapa saja siswa remedial sekarang?'],
        confidence: 0.96
      };
    }

    // 6. Live TP/KD Mastery
    if (/\b(tp\s*\/?\s*kd|tujuan\s+pembelajaran|kompetensi\s+dasar|ketuntasan\s+tp|tp\s+terlemah)\b/.test(rawLower) || /\btpkd\b/.test(normText)) {
      if (verified.length === 0 || !scoringMod) {
        return {
          kind: 'live-context',
          topicId: 'live-tp-mastery',
          category: 'Ketuntasan TP/KD',
          title: `Ketuntasan TP/KD — ${examLabel}`,
          summary: `Belum ada lembar terverifikasi pada ${examLabel} sehingga ketuntasan per TP/KD belum bisa dihitung.`,
          steps: [],
          tip: 'Pastikan tag TP/KD sudah diisi di tab Kunci & LJK Live dan lembar siswa sudah diverifikasi.',
          actions: [{ label: 'Buka Kunci & LJK Live', actionType: 'switch-tab', target: 'kunci-jawaban' }],
          followUps: ['Cara memberi tag TP/KD cepat per rentang?', 'Status ujian saya sekarang?'],
          confidence: 0.95
        };
      }
      const analysis = scoringMod.computeItemAnalysis(sheets, exam.answerKey);
      const groups = (analysis.tpMastery && analysis.tpMastery.groups) ? analysis.tpMastery.groups : [];
      if (groups.length === 0) {
        return {
          kind: 'live-context',
          topicId: 'live-tp-mastery',
          category: 'Ketuntasan TP/KD',
          title: `Belum Ada Tag TP/KD — ${examLabel}`,
          summary: `Ujian ${examLabel} belum memiliki tag TP/KD pada butir soalnya, sehingga rekap ketuntasan per TP belum terbentuk.`,
          steps: ['Buka tab Kunci & LJK Live dan gunakan bilah Tetapkan Tag TP/KD Cepat per rentang nomor soal.'],
          tip: 'Tag TP/KD bersifat opsional tetapi sangat membantu memetakan materi remedial secara spesifik.',
          actions: [{ label: 'Buka Kunci & LJK Live', actionType: 'switch-tab', target: 'kunci-jawaban' }],
          followUps: ['Cara memberi tag TP/KD cepat per rentang?', 'Berapa rata-rata nilai kelas sekarang?'],
          confidence: 0.95
        };
      }
      const weakest = analysis.tpMastery.weakestTp;
      const steps = groups.map(g => `${g.label}: rata-rata ${Number(g.avgPct).toFixed(1)}%, tuntas KKTP ${g.passCount}/${analysis.sampleSize} siswa (${g.passPct}%) — ${g.status}.`);
      return {
        kind: 'live-context',
        topicId: 'live-tp-mastery',
        category: 'Ketuntasan TP/KD',
        title: `Rekap Ketuntasan TP/KD — ${examLabel}`,
        summary: weakest
          ? `Terdapat ${groups.length} kelompok TP/KD terukur. TP terlemah saat ini adalah ${weakest.label} dengan rata-rata capaian ${Number(weakest.avgPct).toFixed(1)}%.`
          : `Terdapat ${groups.length} kelompok TP/KD terukur dari ${analysis.sampleSize} siswa terverifikasi.`,
        steps,
        tip: 'Rekap TP/KD juga otomatis diekspor ke Sheet 3 (Ketuntasan TP-KD) pada unduhan Excel .XLSX.',
        actions: [{ label: 'Buka Analisis Soal', actionType: 'switch-tab', target: 'analisis-soal' }],
        followUps: ['Siapa saja siswa remedial sekarang?', 'Cara unduh Excel .xlsx 3 sheet?', 'Soal mana yang paling sulit dan perlu revisi sekarang?'],
        confidence: 0.97
      };
    }

    // 7. Live Class Grades / Average & Pass Rate
    if (/\b(rata[\s-]*rata|tertinggi|terendah|persen\s+tuntas|persentase\s+(?:tuntas|ketuntasan)|ketuntasan\s+kelas|berapa\s+nilai|rekap\s+nilai)\b/.test(rawLower)) {
      if (verified.length === 0 || !scoringMod) {
        return {
          kind: 'live-context',
          topicId: 'live-grades',
          category: 'Rekap Nilai Aktif',
          title: `Statistik Nilai — ${examLabel}`,
          summary: `Belum ada lembar terverifikasi pada ${examLabel} (0 dari ${sheets.length} lembar), sehingga rata-rata kelas belum tersedia.`,
          steps: [],
          tip: 'Verifikasi lembar siswa di tab Pemeriksaan Otomatis untuk melihat rata-rata dan ketuntasan kelas.',
          actions: [{ label: 'Buka Pemeriksaan Otomatis', actionType: 'switch-tab', target: 'pemeriksaan' }],
          followUps: ['Berapa lembar yang belum diverifikasi?', 'Status ujian saya sekarang?'],
          confidence: 0.95
        };
      }
      const st = scoringMod.computeClassStats(sheets, kktp);
      const avgVal = Number.isFinite(Number(st.avg)) ? Number(st.avg) : 0;
      const maxVal = Number.isFinite(Number(st.max)) ? Number(st.max) : 0;
      const minVal = Number.isFinite(Number(st.min)) ? Number(st.min) : 0;
      const countVal = Number(st.totalVerified) || verified.length;
      const pctVal = Number.isFinite(Number(st.passPct)) ? Number(st.passPct) : 0;
      return {
        kind: 'live-context',
        topicId: 'live-grades',
        category: 'Rekap Nilai Aktif',
        title: `Statistik Nilai Kelas — ${examLabel}`,
        summary: `Dari ${countVal} siswa terverifikasi, rata-rata kelas adalah ${avgVal.toFixed(1)} dengan tingkat ketuntasan ${pctVal}% (KKTP ${kktp}).`,
        steps: [
          `Rata-rata kelas: ${avgVal.toFixed(1)} (skala 100).`,
          `Nilai tertinggi: ${maxVal.toFixed(1)} | Nilai terendah: ${minVal.toFixed(1)}.`,
          `Tuntas KKTP (>= ${kktp}): ${st.passCount} siswa (${pctVal}%) | Belum tuntas: ${st.failCount} siswa.`
        ],
        tip: 'Anda bisa langsung menyalin kolom nilai ini ke e-Rapor dari tab Hasil Nilai.',
        actions: [
          { label: 'Buka Hasil Nilai', actionType: 'switch-tab', target: 'hasil-nilai' },
          { label: 'Buka Laporan & Ekspor', actionType: 'switch-tab', target: 'laporan' }
        ],
        followUps: ['Siapa saja siswa remedial sekarang?', 'Cara salin cepat kolom nilai ke e-Rapor?', 'Cara unduh Excel .xlsx 3 sheet?'],
        confidence: 0.97
      };
    }

    // 8. Live Overall Exam Status
    if (/\b(status|ringkasan|progres|ujian\s+saya|ujian\s+aktif|kelas\s+saya|kondisi\s+ujian)\b/.test(rawLower)) {
      const k = exam.answerKey || {};
      const counts = [
        (k.pgKeys || []).length ? `${k.pgKeys.length} PG` : null,
        (k.pgKompleksKeys || []).length ? `${k.pgKompleksKeys.length} PGK` : null,
        (k.benarSalahKeys || []).length ? `${k.benarSalahKeys.length} B/S` : null,
        (k.menjodohkanKeys || []).length ? `${k.menjodohkanKeys.length} Jodoh` : null,
        (k.isianSingkatKeys || []).length ? `${k.isianSingkatKeys.length} Isian` : null,
        (k.essayKeys || []).length ? `${k.essayKeys.length} Essay` : null
      ].filter(Boolean);
      const editable = sheets.length === 0;
      const steps = [
        `Komposisi soal: ${counts.length ? counts.join(', ') : 'Belum diatur'} (KKTP ${kktp}, Mode ${k.packetMode === 'ab' ? '2 Paket A & B' : '1 Paket'}).`,
        `Progres lembar: ${verified.length} terverifikasi, ${unverified.length} menunggu verifikasi (Status: ${editable ? 'Draf — bisa diedit' : 'Terkunci — sudah dipindai'}).`,
        roster ? `Roster tertaut: ${roster.className} (${(roster.students || []).length} siswa).` : 'Roster kelas: belum ditautkan.'
      ];
      let nextAction = { label: 'Buka Dashboard', actionType: 'switch-tab', target: 'dashboard' };
      if (unverified.length > 0) nextAction = { label: 'Lanjut Verifikasi', actionType: 'switch-tab', target: 'pemeriksaan' };
      else if (sheets.length === 0) nextAction = { label: 'Mulai Scan LJK', actionType: 'switch-tab', target: 'scan-jawaban' };
      else nextAction = { label: 'Buka Analisis Soal', actionType: 'switch-tab', target: 'analisis-soal' };

      return {
        kind: 'live-context',
        topicId: 'live-status',
        category: 'Status Ujian Aktif',
        title: `Ringkasan — ${examLabel}`,
        summary: `Ujian aktif saat ini adalah ${examLabel} dengan ${verified.length} lembar terverifikasi dan ${unverified.length} lembar menunggu verifikasi.`,
        steps,
        tip: unverified.length > 0
          ? `Masih ada ${unverified.length} lembar belum diverifikasi — tekan Lanjut Verifikasi untuk menyelesaikannya.`
          : (verified.length > 0 ? 'Nilai sudah siap dianalisis, disalin ke e-Rapor, atau diunduh ke Excel (.xlsx).' : 'Draf masih bebas diedit sebelum ada lembar yang dipindai.'),
        actions: [nextAction],
        followUps: ['Berapa rata-rata nilai kelas sekarang?', 'Siapa saja siswa remedial sekarang?', 'Siapa yang belum mengumpulkan sekarang?'],
        confidence: 0.96
      };
    }

    return null;
  }

  // =========================================================
  // 6. MAIN HYBRID FAQ SCORER & GREETING / FALLBACK HANDLER
  // =========================================================

  function isGreetingOrThanks(rawLower, tokens) {
    const trimmed = rawLower.replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!trimmed) return 'empty';
    const honorific = '(?:pak|bu|ibu|bapak|kak|mas|mbak|min|bot|asisten|sikoreksi|semuanya|wr\\s+wb)';
    const greetRe = new RegExp(`^(?:(?:halo+|hai+|hi+|hello+)\\s+)?(?:selamat\\s+(?:pagi|siang|sore|malam)|pagi|siang|sore|malam|assalamualaikum|salam|halo+|hai+|hi+|hello+|p+|tes+|test+)(?:\\s+${honorific})*$`);
    if (greetRe.test(trimmed)) {
      return 'greeting';
    }
    const thanksRe = new RegExp(`^(?:terima\\s*kasih|makasih|thanks|thank\\s+you|oke+|ok+|sip+|mantap|siap|baik)(?:\\s+(?:banyak|banget|ya|yah|dong|${honorific}))*$`);
    if (thanksRe.test(trimmed)) {
      return 'thanks';
    }
    if (/^(siapa\s+kamu|kamu\s+siapa|apa\s+kamu|kamu\s+ai|apakah\s+kamu\s+ai|bot\s+apa\s+ini)$/.test(trimmed)) {
      return 'identity';
    }
    if (tokens.length === 0) return 'empty';
    return null;
  }

  function scoreFaqEntry(doc, qGroups, normQuery, activeTab) {
    let score = 0;
    let strongHits = 0;
    let matchedGroups = 0;

    // 1. Exact phrase matches
    let phraseBonus = 0;
    for (let i = 0; i < doc.phraseNorms.length; i++) {
      const p = doc.phraseNorms[i];
      if (p.length >= 4 && normQuery.includes(p)) {
        phraseBonus += 4.2;
        strongHits++;
      }
    }
    score += Math.min(8.4, phraseBonus);

    // 2. Per-query-word deduplicated TF-IDF exact + bounded fuzzy matching (no stem/raw double-counting)
    for (let i = 0; i < qGroups.length; i++) {
      const forms = qGroups[i];
      let bestWordScore = 0;
      let isStrong = false;

      for (let f = 0; f < forms.length; f++) {
        const qt = forms[f];
        const idf = IDF[qt] || 2.1;
        if (doc.kwTokens.has(qt)) {
          const s = 2.2 * idf;
          if (s > bestWordScore) { bestWordScore = s; isStrong = true; }
        } else if (doc.titleTokens.has(qt)) {
          const s = 1.8 * idf;
          if (s > bestWordScore) { bestWordScore = s; isStrong = true; }
        } else if (doc.bodyTokens.has(qt)) {
          const s = 1.0 * idf;
          if (s > bestWordScore) { bestWordScore = s; }
        }
      }

      // Bounded fuzzy typo fallback if no exact hit on this word group
      if (bestWordScore === 0) {
        for (let f = 0; f < forms.length; f++) {
          const qt = forms[f];
          if (qt.length < 5) continue;
          const maxDist = qt.length >= 8 ? 2 : 1;
          doc.kwTokens.forEach(kt => {
            if (kt.length < 5 || kt[0] !== qt[0] || Math.abs(kt.length - qt.length) > maxDist) return;
            const d = editDistanceBounded(qt, kt, maxDist);
            if (d <= maxDist) {
              const fScore = (IDF[kt] || 2.0) * (d === 1 ? 1.55 : 1.15);
              if (fScore > bestWordScore) { bestWordScore = fScore; isStrong = true; }
            }
          });
          if (bestWordScore === 0) {
            doc.titleTokens.forEach(tt => {
              if (tt.length < 5 || tt[0] !== qt[0] || Math.abs(tt.length - qt.length) > maxDist) return;
              const d = editDistanceBounded(qt, tt, maxDist);
              if (d <= maxDist) {
                const fScore = (IDF[tt] || 2.0) * (d === 1 ? 1.25 : 0.9);
                if (fScore > bestWordScore) { bestWordScore = fScore; isStrong = true; }
              }
            });
          }
        }
      }

      if (bestWordScore > 0) {
        score += bestWordScore;
        matchedGroups++;
        if (isStrong) strongHits++;
      }
    }

    // Never allow body-only matches (e.g. incidental words like "hari", "sekolah") or 1-of-N low-coverage noise
    const coverage = qGroups.length > 0 ? matchedGroups / qGroups.length : 0;
    if (strongHits === 0) {
      score = 0;
    } else if (phraseBonus === 0 && qGroups.length >= 3 && matchedGroups <= 1 && coverage < 0.34) {
      score = 0;
      strongHits = 0;
    }

    // 3. Subtle contextual tab tie-breaker (only when query already matched strongly)
    if (score > 0 && activeTab && doc.entry.tab === activeTab) {
      score += 0.25;
    }

    return { entry: doc.entry, score, strongHits };
  }

  function answerQuestion(query, context) {
    const activeTab = (context && context.activeTab) || 'dashboard';
    const raw = String(query == null ? '' : query).slice(0, 300).trim();
    const rawLower = raw.toLowerCase();
    const normQuery = normalizeText(raw);
    const qGroups = tokenizeGroups(raw);
    const qTokens = tokenize(raw);

    // 1. Empty, Greeting, Thanks, Identity
    const special = isGreetingOrThanks(rawLower, qTokens);
    if (special === 'empty') {
      return getWelcomeMessage(activeTab, context);
    }
    if (special === 'greeting') {
      return getWelcomeMessage(activeTab, context);
    }
    if (special === 'thanks') {
      return {
        kind: 'greeting',
        topicId: null,
        category: 'Asisten AI',
        title: 'Sama-sama, Bapak/Ibu Guru!',
        summary: 'Senang dapat membantu. Jika masih ada kendala seputar LJK, OMR, analisis butir, atau ekspor e-Rapor, silakan tanyakan kapan saja.',
        steps: [],
        tip: null,
        actions: [],
        followUps: getSuggestedQuestions(activeTab, context).slice(0, 3),
        confidence: 1
      };
    }
    if (special === 'identity') {
      return {
        kind: 'greeting',
        topicId: null,
        category: 'Tentang Asisten AI',
        title: 'Saya Asisten AI SIKOREKSI',
        summary: 'Saya adalah asisten AI bawaan di dalam SIKOREKSI yang siap membantu panduan seluruh fitur aplikasi sekaligus mengecek ringkasan, ketuntasan, dan remedial ujian aktif Anda secara instan.',
        steps: [
          'Tanya panduan fitur (contoh: "cara cetak LJK batch 2 paket" atau "cara kalibrasi OMR").',
          'Tanya status data ujian aktif (contoh: "siapa siswa remedial sekarang?" atau "berapa lembar belum diverifikasi?").'
        ],
        tip: 'Privasi kelas terjaga — seluruh data siswa dan percakapan Anda tetap aman di dalam aplikasi.',
        actions: [],
        followUps: getSuggestedQuestions(activeTab, context).slice(0, 3),
        confidence: 1
      };
    }

    // 2. Live Active-Exam Context Intents
    const liveReply = resolveLiveContext(rawLower, normQuery, context);
    if (liveReply) return liveReply;

    // 3. Hybrid FAQ Knowledge Base Scoring
    const ranked = DOC_INDEX
      .map(doc => scoreFaqEntry(doc, qGroups, normQuery, activeTab))
      .sort((a, b) => b.score - a.score);

    const best = ranked[0];
    const THRESHOLD = 2.0;

    if (best && best.score >= THRESHOLD && best.strongHits >= 1) {
      const e = best.entry;
      const conf = Math.min(0.99, Math.max(0.45, Number((best.score / (best.score + 4.0)).toFixed(2))));
      return {
        kind: 'faq',
        topicId: e.id,
        category: e.category,
        title: e.title,
        summary: e.summary,
        steps: e.steps.slice(),
        tip: e.tip || null,
        actions: (e.actions || []).map(a => ({ ...a })),
        followUps: (e.followUps || []).slice(0, 3),
        confidence: conf
      };
    }

    // 4. Smart Fallback (never fabricates answers; offers 3 closest clickable topics)
    const nearCandidates = ranked.filter(r => r.score > 0.4).slice(0, 3).map(r => r.entry.title);
    const fallbackSuggestions = nearCandidates.length >= 3
      ? nearCandidates
      : Array.from(new Set(nearCandidates.concat(getSuggestedQuestions(activeTab, context)))).slice(0, 3);

    return {
      kind: 'fallback',
      topicId: null,
      category: 'Topik Belum Ditemukan',
      title: 'Maaf, saya khusus membantu seputar aplikasi SIKOREKSI',
      summary: 'Saat ini saya fokus membantu panduan fitur SIKOREKSI (LJK, OMR, 6 tipe soal, Roster, Paket A/B, Analisis Psikometri/TP-KD, Excel/e-Rapor, MGMP, dan Pengaturan). Coba ketik kata kunci fitur atau pilih salah satu topik berikut:',
      steps: [
        'Contoh pertanyaan panduan: "cara cetak LJK 2 paket", "cara kalibrasi OMR", "cara salin nilai ke e-Rapor".',
        'Contoh cek data ujian aktif: "status ujian saya sekarang", "siapa siswa remedial sekarang?", "berapa lembar belum diverifikasi?".'
      ],
      tip: null,
      actions: [],
      followUps: fallbackSuggestions,
      confidence: 0
    };
  }

  const api = {
    KNOWLEDGE_BASE,
    normalizeText,
    tokenize,
    editDistanceBounded,
    getWelcomeMessage,
    getSuggestedQuestions,
    answerQuestion
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.SIKOREKSI = global.SIKOREKSI || {};
    global.SIKOREKSI.assistant = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
