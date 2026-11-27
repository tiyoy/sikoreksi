(function (global) {
  'use strict';

  function getDeps() {
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      return {
        scoring: require('./scoring.js'),
        omr: require('./omr.js'),
        store: require('./store.js')
      };
    }
    const ns = (global && global.SIKOREKSI) || {};
    return {
      scoring: ns.scoring,
      omr: ns.omr,
      store: ns.store
    };
  }

  function resolveRoster(stateOrExam, exam, explicitRoster) {
    if (explicitRoster && Array.isArray(explicitRoster.students)) return explicitRoster;
    if (stateOrExam && Array.isArray(stateOrExam.rosters) && exam && exam.rosterId) {
      return stateOrExam.rosters.find(r => r && r.id === exam.rosterId) || null;
    }
    return null;
  }

  function resolveExam(stateOrExam) {
    if (!stateOrExam || typeof stateOrExam !== 'object') {
      return { examInfo: {}, answerKey: {}, sheets: [] };
    }
    if (Array.isArray(stateOrExam.exams) && stateOrExam.exams.length > 0) {
      const found = stateOrExam.exams.find(ex => ex && ex.id === stateOrExam.activeExamId);
      return found || stateOrExam.exams[0];
    }
    return stateOrExam;
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function guardFormulaText(str) {
    // Guard spreadsheet formula execution (=, +, @, leading tab/CR, or - followed by payload; preserves standalone '-')
    if (/^[\t\r ]*[=+@]|^[\t\r ]*-(?!$)|^[\t\r]/.test(str)) {
      return "'" + str;
    }
    return str;
  }

  function escapeCsvCell(value, delimiter) {
    const delim = delimiter === ';' ? ';' : ',';
    const str = guardFormulaText(String(value == null ? '' : value));
    if (str.includes('"') || str.includes('\r') || str.includes('\n') || str.includes(delim)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function buildGradesCsv(stateOrExam, options) {
    const opts = (options && typeof options === 'object') ? options : {};
    const delim = opts.delimiter === ';' ? ';' : ',';
    const exam = resolveExam(stateOrExam);
    const sheets = Array.isArray(exam.sheets) ? exam.sheets : [];
    const verified = sheets.filter(s => s && s.verified);
    const rawKktp = exam.answerKey ? parseFloat(exam.answerKey.kktp) : NaN;
    const kktp = Number.isFinite(rawKktp) ? rawKktp : 75;
    const isMultiPacket = Boolean(exam.answerKey && exam.answerKey.packetMode === 'ab');

    const headerCols = isMultiPacket
      ? ['No', 'Nama Siswa', 'No Peserta', 'Kelas', 'Paket', 'Benar Obj', 'Salah Obj', 'Kosong Obj', 'Skor PG', 'Skor PGK', 'Skor B/S', 'Skor Jodoh', 'Skor Isian', 'Skor Essay', 'Total Skor', 'Nilai Akhir', 'Status']
      : ['No', 'Nama Siswa', 'No Peserta', 'Kelas', 'Benar Obj', 'Salah Obj', 'Kosong Obj', 'Skor PG', 'Skor PGK', 'Skor B/S', 'Skor Jodoh', 'Skor Isian', 'Skor Essay', 'Total Skor', 'Nilai Akhir', 'Status'];
    const header = headerCols.join(delim);
    const rows = verified.map((s, i) => {
      const st = s.stats || {};
      const finalGrade = Number(st.finalGrade || 0);
      const status = finalGrade >= kktp ? 'Tuntas' : 'Belum Tuntas';
      const baseCols = [
        i + 1,
        escapeCsvCell(s.studentName || '', delim),
        escapeCsvCell(s.studentNumber || '-', delim),
        escapeCsvCell(s.studentClass || '-', delim)
      ];
      if (isMultiPacket) baseCols.push(escapeCsvCell(s.packet === 'B' ? 'B' : 'A', delim));
      return [
        ...baseCols,
        st.correct || 0,
        st.wrong || 0,
        st.empty || 0,
        st.pgScore || 0,
        st.pgKompleksScore || 0,
        st.benarSalahScore || 0,
        st.menjodohkanScore || 0,
        st.isianSingkatScore || 0,
        st.essayScore || 0,
        st.totalScore || 0,
        finalGrade.toFixed(1),
        status
      ].join(delim);
    });

    return '\uFEFF' + [header, ...rows].join('\n') + '\n';
  }

  function buildClipboardGradesText(sheets, mode, options) {
    const opts = (options && typeof options === 'object') ? options : {};
    const decimalComma = Boolean(opts.decimalComma);
    const isMultiPacket = Boolean(opts.isMultiPacket);
    const list = (Array.isArray(sheets) ? sheets : []).filter(s => s && typeof s === 'object');

    const formatGrade = (val) => {
      const numStr = Number(val || 0).toFixed(1);
      return decimalComma ? numStr.replace('.', ',') : numStr;
    };
    const sanitizeTsvField = (val) => {
      const flat = String(val == null ? '' : val).replace(/[\t\r\n]+/g, ' ').trim();
      return guardFormulaText(flat);
    };

    if (mode === 'grades-only') {
      return list.map(s => formatGrade(s.stats && s.stats.finalGrade)).join('\n');
    }

    return list.map(s => {
      const cols = [
        sanitizeTsvField(s.studentNumber || '-'),
        sanitizeTsvField(s.studentName || '')
      ];
      if (isMultiPacket) cols.push(s.packet === 'B' ? 'B' : 'A');
      cols.push(formatGrade(s.stats && s.stats.finalGrade));
      return cols.join('\t');
    }).join('\n');
  }

  function buildLjkSvg(answerKey, meta) {
    const { omr } = getDeps();
    const key = answerKey || {};
    const m = meta || {};
    const layout = omr.buildUnifiedOmrLayout(key);
    const shape = key.ljkOptionShape === 'box' ? 'box' : 'circle';

    const svgW = 720;
    const extraH = (layout.idBubbleRows && layout.idBubbleRows.length) ? 90 : (layout.binaryStrip || (layout.packetCells && layout.packetCells.length) ? 48 : 0);
    const rowCount = Math.max(4, layout.rowsPerCol || 0);
    const svgH = Math.max(360, Math.min(860, 120 + extraH + rowCount * 30));
    const margin = 30;

    const tl = { x: margin, y: margin };
    const tr = { x: svgW - margin, y: margin };
    const br = { x: svgW - margin, y: svgH - margin };
    const bl = { x: margin, y: svgH - margin };
    const gridW = tr.x - tl.x;
    const gridH = bl.y - tl.y;

    const parts = [];
    parts.push(`<svg viewBox="0 0 ${svgW} ${svgH}" width="100%" class="ljk-svg" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Template Lembar Jawaban OMR SIKOREKSI">`);
    parts.push(`<rect x="0" y="0" width="${svgW}" height="${svgH}" fill="#ffffff" />`);
    parts.push(`<rect x="${tl.x}" y="${tl.y}" width="${gridW}" height="${gridH}" fill="none" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="4 4" />`);

    // 4 Solid Black Fiducial Markers centered at tl, tr, br, bl
    // Asymmetric TL (24x24 vs 18x18) enables automatic 0/90/180/270 orientation detection
    [
      { id: 'tl', pt: tl, size: 24 },
      { id: 'tr', pt: tr, size: 18 },
      { id: 'br', pt: br, size: 18 },
      { id: 'bl', pt: bl, size: 18 }
    ].forEach(f => {
      const half = f.size / 2;
      parts.push(`<rect data-fiducial="${f.id}" x="${(f.pt.x - half).toFixed(1)}" y="${(f.pt.y - half).toFixed(1)}" width="${f.size}" height="${f.size}" fill="#000000" />`);
    });

    const renderOptionCell = (cx, cy, r, optText, dataAttrs) => {
      const optEsc = escapeHtml(optText);
      const strokeW = r < 4.5 ? '0.9' : '1.3';
      const shapeTag = shape === 'box'
        ? `<rect data-shape="box" x="${(cx - r).toFixed(1)}" y="${(cy - r).toFixed(1)}" width="${(r * 2).toFixed(1)}" height="${(r * 2).toFixed(1)}" rx="${Math.min(2, r * 0.25).toFixed(1)}" fill="#ffffff" stroke="#334155" stroke-width="${strokeW}" />`
        : `<circle data-shape="circle" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="#ffffff" stroke="#334155" stroke-width="${strokeW}" />`;
      const guideFont = r < 5 ? 5.2 : (r < 8 ? 6.8 : 8.2);
      return `<g ${dataAttrs}>${shapeTag}<text x="${cx.toFixed(1)}" y="${(cy + guideFont * 0.35).toFixed(1)}" text-anchor="middle" font-size="${guideFont}" fill="#cbd5e1">${optEsc}</text></g>`;
    };

    // Optional Header Zone A: 12-Bit Binary ID Strip (Personalized LJK)
    if (layout.binaryStrip && Array.isArray(layout.binaryStrip.cells)) {
      const absenVal = Math.max(1, Math.min(255, parseInt(m.absen, 10) || 1));
      const pktVal = m.packet === 'B' ? 'B' : 'A';
      const bits = omr.encodeBinaryStrip(absenVal, pktVal);
      const labelX = tl.x + layout.binaryStrip.xLeft * gridW;
      const stripY = tl.y + layout.binaryStrip.v * gridH;
      parts.push(`<text x="${labelX.toFixed(1)}" y="${(stripY + 3).toFixed(1)}" text-anchor="start" font-size="8.5" font-weight="800" fill="#0a192f">ID #${escapeHtml(String(absenVal).padStart(2, '0'))}-${escapeHtml(pktVal)}</text>`);
      layout.binaryStrip.cells.forEach((cell, idx) => {
        const cx = tl.x + cell.u * gridW;
        const cy = tl.y + cell.v * gridH;
        const hw = Math.max(4, cell.rU * gridW);
        const hh = Math.max(4, cell.rV * gridH);
        const bit = bits[idx] ? 1 : 0;
        const fill = bit ? '#000000' : '#ffffff';
        const stroke = bit ? '#000000' : '#94a3b8';
        parts.push(`<rect data-id-bit="${idx}" data-bit-val="${bit}" x="${(cx - hw).toFixed(1)}" y="${(cy - hh).toFixed(1)}" width="${(hw * 2).toFixed(1)}" height="${(hh * 2).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="1" />`);
      });
      const divY = tl.y + (layout.padYTop - 0.02) * gridH;
      parts.push(`<line x1="${(tl.x + 18).toFixed(1)}" y1="${divY.toFixed(1)}" x2="${(tr.x - 18).toFixed(1)}" y2="${divY.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" />`);
    }

    // Optional Header Zone B: 2-Digit Absen Bubble Grid (Photocopy General LJK)
    if (layout.idBubbleRows && layout.idBubbleRows.length) {
      layout.idBubbleRows.forEach(row => {
        const lx = tl.x + row.xLeft * gridW;
        const cy = tl.y + row.v * gridH;
        parts.push(`<text x="${lx.toFixed(1)}" y="${(cy + 3).toFixed(1)}" text-anchor="start" font-size="8" font-weight="800" fill="#0a192f">${escapeHtml(row.label)}</text>`);
        row.cells.forEach(cell => {
          const cx = tl.x + cell.u * gridW;
          const r = Math.max(4.5, Math.min(9.5, Math.min(cell.rU * gridW, cell.rV * gridH)));
          parts.push(renderOptionCell(cx, cy, r, cell.opt, `data-absen-row="${escapeHtml(row.role)}" data-absen-digit="${escapeHtml(cell.opt)}"`));
        });
      });
    }

    // Optional Header Zone C: Packet A/B Bubbles
    if (layout.packetCells && layout.packetCells.length) {
      const firstP = layout.packetCells[0];
      const py = tl.y + firstP.v * gridH;
      const isSideBySide = layout.idBubbleRows && layout.idBubbleRows.length > 0;
      if (isSideBySide) {
        const midX = tl.x + ((firstP.u + layout.packetCells[layout.packetCells.length - 1].u) / 2) * gridW;
        parts.push(`<text x="${midX.toFixed(1)}" y="${(py - 16).toFixed(1)}" text-anchor="middle" font-size="8.5" font-weight="800" fill="#0a192f">PAKET SOAL</text>`);
      } else {
        const lx = tl.x + 0.055 * gridW;
        parts.push(`<text x="${lx.toFixed(1)}" y="${(py + 3).toFixed(1)}" text-anchor="start" font-size="9" font-weight="800" fill="#0a192f">PAKET SOAL</text>`);
      }
      layout.packetCells.forEach(cell => {
        const cx = tl.x + cell.u * gridW;
        const cy = tl.y + cell.v * gridH;
        const r = Math.max(5.5, Math.min(10.5, Math.min(cell.rU * gridW, cell.rV * gridH)));
        parts.push(renderOptionCell(cx, cy, r, cell.opt, `data-packet-bubble="${escapeHtml(cell.opt)}"`));
      });
    }

    if ((layout.idBubbleRows && layout.idBubbleRows.length) || (layout.packetCells && layout.packetCells.length)) {
      const divY = tl.y + (layout.padYTop - 0.02) * gridH;
      parts.push(`<line x1="${(tl.x + 18).toFixed(1)}" y1="${divY.toFixed(1)}" x2="${(tr.x - 18).toFixed(1)}" y2="${divY.toFixed(1)}" stroke="#e2e8f0" stroke-width="1" />`);
    }

    if (layout.rows.length === 0) {
      parts.push(`<text x="${svgW / 2}" y="${svgH / 2}" text-anchor="middle" font-size="13" fill="#64748b">Tidak ada soal OMR objektif (hanya Isian Singkat / Essay).</text>`);
      parts.push('</svg>');
      return parts.join('');
    }

    // Legacy single-PG column option headers when headers[] is empty
    if (layout.headers.length === 0) {
      const seenCols = new Set();
      layout.rows.forEach(row => {
        if (seenCols.has(row.col)) return;
        seenCols.add(row.col);
        const firstCell = row.cells[0];
        const headerY = tl.y + (0.06 + 0.024) * gridH;
        const numX = tl.x + (firstCell.u - firstCell.rU * 2.3) * gridW;
        parts.push(`<text x="${numX.toFixed(1)}" y="${headerY.toFixed(1)}" text-anchor="end" font-size="10" font-weight="700" fill="#334e68">No</text>`);
        row.cells.forEach(c => {
          const cx = tl.x + c.u * gridW;
          parts.push(`<text x="${cx.toFixed(1)}" y="${headerY.toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="#334e68">${escapeHtml(c.opt)}</text>`);
        });
      });
    } else {
      // Multi-section inline headers (stacked title above option letters to avoid multi-column overlap)
      layout.headers.forEach(h => {
        const y = tl.y + h.v * gridH;
        const x = tl.x + h.xLeft * gridW;
        const titleSize = layout.cols >= 4 ? 7.2 : (layout.cols >= 3 ? 8 : 9);
        const optSize = layout.cols >= 4 ? 7.2 : 8.5;
        parts.push(`<text x="${x.toFixed(1)}" y="${(y - 4.5).toFixed(1)}" text-anchor="start" font-size="${titleSize}" font-weight="800" fill="#0a192f">${escapeHtml(h.title)}</text>`);
        h.options.forEach(o => {
          const ox = tl.x + o.u * gridW;
          parts.push(`<text x="${ox.toFixed(1)}" y="${(y + 6.5).toFixed(1)}" text-anchor="middle" font-size="${optSize}" font-weight="700" fill="#486581">${escapeHtml(o.opt)}</text>`);
        });
      });
    }

    // Render all OMR rows & option shapes (circle or box) without horizontal overlap
    layout.rows.forEach(row => {
      const firstCell = row.cells[0];
      const cy = tl.y + firstCell.v * gridH;
      const r = Math.max(2.6, Math.min(11, Math.min(firstCell.rU * gridW, firstCell.rV * gridH)));
      const numX = tl.x + (firstCell.u - firstCell.rU * 1.95) * gridW;
      parts.push(`<text x="${numX.toFixed(1)}" y="${(cy + 3.0).toFixed(1)}" text-anchor="end" font-size="${layout.cols >= 4 ? 7.5 : 10}" font-weight="700" fill="#0f172a">${escapeHtml(row.label)}</text>`);

      row.cells.forEach(c => {
        const cx = tl.x + c.u * gridW;
        const optLetter = escapeHtml(c.opt);
        const strokeW = r < 4.5 ? '0.9' : '1.3';
        const shapeTag = shape === 'box'
          ? `<rect data-shape="box" x="${(cx - r).toFixed(1)}" y="${(cy - r).toFixed(1)}" width="${(r * 2).toFixed(1)}" height="${(r * 2).toFixed(1)}" rx="${Math.min(2, r * 0.25).toFixed(1)}" fill="#ffffff" stroke="#334155" stroke-width="${strokeW}" />`
          : `<circle data-shape="circle" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}" fill="#ffffff" stroke="#334155" stroke-width="${strokeW}" />`;

        // Ultra-light guide letter (#cbd5e1, luminance ~211) keeps printed cells invisible to OMR thresholding
        const guideFont = r < 5 ? 5.2 : (r < 8 ? 6.8 : 8.2);
        parts.push(
          `<g data-bubble="${escapeHtml(row.section)}-${row.num}-${optLetter}">` +
          shapeTag +
          `<text x="${cx.toFixed(1)}" y="${(cy + guideFont * 0.35).toFixed(1)}" text-anchor="middle" font-size="${guideFont}" fill="#cbd5e1">${optLetter}</text>` +
          `</g>`
        );
      });
    });

    parts.push('</svg>');
    return parts.join('');
  }

  function buildHeaderHtml(info, kktp, subtitleOverride) {
    const school = escapeHtml((info && info.school) || 'NAMA SEKOLAH BELUM DIISI');
    const typeLabel = escapeHtml(((info && info.type) || 'PENILAIAN').toUpperCase());
    const subtitle = subtitleOverride || `LAPORAN HASIL EVALUASI PEMBELAJARAN (${typeLabel})`;

    return `
      <div class="report-header">
        <h2 class="report-school">${school}</h2>
        <p class="report-subtitle">${subtitle}</p>
        <div class="report-meta-grid">
          <div><span>Mata Pelajaran:</span> <strong>${escapeHtml((info && info.subject) || '-')}</strong></div>
          <div><span>Kelas/Fase:</span> <strong>${escapeHtml((info && info.className) || '-')}</strong></div>
          <div><span>Semester/Thn:</span> <strong>${escapeHtml((info && info.semester) || '-')} / ${escapeHtml((info && info.year) || '-')}</strong></div>
          <div><span>KKTP:</span> <strong>${escapeHtml(kktp)}</strong></div>
        </div>
      </div>
    `;
  }

  function buildFooterHtml(info) {
    const dateStr = escapeHtml((info && info.date) || new Date().toISOString().split('T')[0]);
    const teacher = escapeHtml((info && info.teacher) || '______________________');
    return `
      <div class="report-footer">
        <div class="report-signature">
          <p>${dateStr}</p>
          <p class="report-sig-role">Guru Mata Pelajaran,</p>
          <div class="report-sig-space"></div>
          <p class="report-sig-name">${teacher}</p>
        </div>
      </div>
    `;
  }

  function buildReportHtml(type, stateOrExam, selectedOrOpts) {
    const { scoring, store } = getDeps();
    const exam = resolveExam(stateOrExam);
    const info = exam.examInfo || {};
    const answerKey = exam.answerKey || { pgKeys: [], essayKeys: [], kktp: 75, optionsCount: 5 };
    const rawKktp = parseFloat(answerKey.kktp);
    const kktp = Number.isFinite(rawKktp) ? rawKktp : 75;
    const sheets = Array.isArray(exam.sheets) ? exam.sheets : [];
    const verified = sheets.filter(s => s && s.verified);
    const opts = (selectedOrOpts && typeof selectedOrOpts === 'object') ? selectedOrOpts : {};
    const selectedStudentId = typeof selectedOrOpts === 'string' ? selectedOrOpts : (opts.selectedStudentId || 'ALL');
    const roster = resolveRoster(stateOrExam, exam, opts.roster);
    const isMultiPacket = answerKey.packetMode === 'ab';

    if (type === 'template-ljk') {
      const isianKeys = Array.isArray(answerKey.isianSingkatKeys) ? answerKey.isianSingkatKeys : [];
      const essayKeys = Array.isArray(answerKey.essayKeys) ? answerKey.essayKeys : [];
      const defH = Math.max(2, Math.min(15, parseInt(answerKey.defaultEssayBoxHeight, 10) || 4));
      const shapeText = answerKey.ljkOptionShape === 'box'
        ? 'Berikan tanda silang (×), centang (✓), atau hitamkan kotak pilihan yang benar.'
        : 'Hitamkan penuh bulatan, atau berikan tanda silang (×) / centang (✓) yang jelas di dalam bulatan.';

      const isianSection = isianKeys.length > 0 ? `
        <div class="ljk-isian-box">
          <h4 class="report-section-title">BAGIAN ISIAN SINGKAT</h4>
          <div class="ljk-isian-grid">
            ${isianKeys.map(item => `
              <div class="ljk-isian-item">
                <span class="ljk-isian-num">${escapeHtml(item.num)}.</span>
                <div class="ljk-isian-field"></div>
              </div>
            `).join('')}
          </div>
        </div>
      ` : '';

      const essaySection = essayKeys.length > 0 ? `
        <div class="ljk-essay-box">
          <h4 class="report-section-title">BAGIAN JAWABAN ESSAY / URAIAN</h4>
          ${essayKeys.map(e => {
            const lines = Math.max(2, Math.min(15, parseInt(e.boxHeight, 10) || defH));
            const spans = Array.from({ length: lines }, () => '<span></span>').join('');
            return `
              <div class="ljk-essay-item" data-essay-lines="${lines}">
                <div class="ljk-essay-num">Soal Essay #${escapeHtml(e.num)} (Skor Maks: ${escapeHtml(e.maxScore)})</div>
                <div class="ljk-essay-lines ljk-essay-box-framed">${spans}</div>
              </div>
            `;
          }).join('')}
        </div>
      ` : '';

      const hasOmr = (answerKey.pgKeys && answerKey.pgKeys.length) ||
        (answerKey.pgKompleksKeys && answerKey.pgKompleksKeys.length) ||
        (answerKey.benarSalahKeys && answerKey.benarSalahKeys.length) ||
        (answerKey.menjodohkanKeys && answerKey.menjodohkanKeys.length) ||
        answerKey.ljkIdMode === 'binary' ||
        answerKey.ljkIdMode === 'bubble2' ||
        isMultiPacket;

      const renderSingleLjkPage = (meta, pageBreak) => {
        const m = meta || {};
        const prefilled = Boolean(m.studentName);
        const pktLabel = isMultiPacket ? (m.packet === 'B' ? 'Paket B' : 'Paket A') : '';
        const nameField = prefilled
          ? `Nama Siswa : <strong>${escapeHtml(m.studentName)}</strong>`
          : 'Nama Siswa : ____________________________________';
        const numField = prefilled
          ? `No. Absen / Peserta : <strong>#${escapeHtml(String(m.absen).padStart(2, '0'))}${m.nisn ? ' (' + escapeHtml(m.nisn) + ')' : ''}</strong>`
          : 'No. Peserta / Absen : _________________';
        const clsField = prefilled
          ? `Kelas : <strong>${escapeHtml(m.studentClass || info.className || '-')}</strong>`
          : 'Kelas : _____________________';
        const dateOrPkt = pktLabel
          ? `Paket Soal : <strong>${escapeHtml(pktLabel)}</strong>`
          : 'Tanggal : ___________________';
        const idHint = answerKey.ljkIdMode === 'binary'
          ? ' Jangan mencoret kotak kode biner di bagian atas maupun 4 kotak sudut hitam.'
          : (answerKey.ljkIdMode === 'bubble2'
            ? ' Wajib isi kotak ABSEN PULUHAN & SATUAN (mis. Absen 07 = Puluhan 0, Satuan 7).'
            : ' Jangan mencoret atau menutupi 4 kotak hitam di sudut lembar.');

        return `
          <div class="report-doc report-ljk${pageBreak ? ' print-page-break' : ''}">
            ${buildHeaderHtml(info, kktp, `LEMBAR JAWABAN SISWA — SIKOREKSI (${escapeHtml((info.type || 'ULANGAN').toUpperCase())}${pktLabel ? ' • ' + pktLabel.toUpperCase() : ''})`)}
            <div class="ljk-identity-grid">
              <div>${nameField}</div>
              <div>${numField}</div>
              <div>${clsField}</div>
              <div>${dateOrPkt}</div>
            </div>
            <p class="ljk-instruction"><strong>Petunjuk Pengisian:</strong> ${shapeText}${idHint}</p>
            ${hasOmr ? `<div class="ljk-svg-wrap">${buildLjkSvg(answerKey, m)}</div>` : ''}
            ${isianSection}
            ${essaySection}
          </div>
        `;
      };

      const batchMode = opts.batchMode === 'roster' ? 'roster' : 'single';
      const packetAssign = ['A', 'B', 'alternate'].includes(opts.packetAssign) ? opts.packetAssign : 'A';

      if (batchMode === 'roster' && roster && Array.isArray(roster.students) && roster.students.length > 0) {
        return roster.students.map((stu, idx) => {
          const pkt = !isMultiPacket
            ? 'A'
            : (packetAssign === 'alternate' ? (stu.absen % 2 === 0 ? 'B' : 'A') : packetAssign);
          return renderSingleLjkPage({
            absen: stu.absen,
            packet: pkt,
            studentName: stu.name,
            studentClass: roster.className || info.className || '',
            nisn: stu.nisn || ''
          }, idx < roster.students.length - 1);
        }).join('');
      }

      return renderSingleLjkPage({
        absen: opts.absen || 1,
        packet: packetAssign === 'B' ? 'B' : 'A'
      }, false);
    }

    const headerHTML = buildHeaderHtml(info, kktp);
    const footerHTML = buildFooterHtml(info);

    if (type === 'daftar-nilai') {
      const colSpan = isMultiPacket ? 10 : 9;
      const bodyRows = verified.length
        ? verified.map((s, i) => {
            const st = s.stats || { correct: 0, wrong: 0, empty: 0, objectiveScore: 0, isianSingkatScore: 0, essayScore: 0, finalGrade: 0 };
            const pass = Number(st.finalGrade || 0) >= kktp;
            const subjScore = Number(((st.isianSingkatScore || 0) + (st.essayScore || 0)).toFixed(2));
            return `
              <tr>
                <td class="text-center">${i + 1}</td>
                <td><strong>${escapeHtml(s.studentName)}</strong></td>
                <td class="text-center">${escapeHtml(s.studentClass || '-')}</td>
                ${isMultiPacket ? `<td class="text-center"><strong>${escapeHtml(s.packet === 'B' ? 'B' : 'A')}</strong></td>` : ''}
                <td class="text-center">${st.correct || 0}</td>
                <td class="text-center">${st.wrong || 0}</td>
                <td class="text-center">${st.empty || 0}</td>
                <td class="text-center">${subjScore}</td>
                <td class="text-center"><strong>${Number(st.finalGrade || 0).toFixed(1)}</strong></td>
                <td class="text-center ${pass ? 'text-pass' : 'text-fail'}"><strong>${pass ? 'Tuntas' : 'Belum Tuntas'}</strong></td>
              </tr>
            `;
          }).join('')
        : `<tr><td colspan="${colSpan}" class="text-center text-muted">Belum ada data nilai terverifikasi.</td></tr>`;

      const missingStudents = (roster && store && typeof store.computeMissingRosterStudents === 'function')
        ? store.computeMissingRosterStudents(roster, sheets)
        : [];
      const missingNote = missingStudents.length > 0
        ? `<div class="report-rec-box" style="margin-top: 12px;"><strong>Catatan Roster (${escapeHtml(roster.className)}) — Belum Mengumpulkan / Belum Dipindai (${missingStudents.length}):</strong><p>${missingStudents.map(m => `#${escapeHtml(String(m.absen).padStart(2, '0'))} ${escapeHtml(m.name)}`).join(', ')}</p></div>`
        : '';

      return `
        <div class="report-doc">
          ${headerHTML}
          <h3 class="report-section-title">Daftar Rekapitulasi Nilai Peserta Didik</h3>
          <table class="report-table">
            <thead>
              <tr>
                <th>No</th>
                <th class="text-left">Nama Siswa</th>
                <th>Kelas</th>
                ${isMultiPacket ? '<th>Paket</th>' : ''}
                <th>Benar Obj</th>
                <th>Salah Obj</th>
                <th>Kosong</th>
                <th>Skor Isian/Essay</th>
                <th>Nilai Akhir</th>
                <th>Keterangan</th>
              </tr>
            </thead>
            <tbody>${bodyRows}</tbody>
          </table>
          ${missingNote}
          ${footerHTML}
        </div>
      `;
    }

    if (type === 'analisis-soal') {
      const packetFilter = (opts.packetFilter === 'A' || opts.packetFilter === 'B') ? opts.packetFilter : 'ALL';
      const analysis = scoring.computeItemAnalysis(sheets, answerKey, { packetFilter });
      const activePktNote = (isMultiPacket && analysis.packetFilter !== 'ALL')
        ? ` — Filter Paket ${escapeHtml(analysis.packetFilter)} (${analysis.sampleSize} siswa)`
        : '';

      const formatDistractorText = (dist) => {
        if (!dist) return '-';
        if (dist.mixedPacketKeys) return 'Filter Paket A/B';
        const parts = (dist.options || []).map(o => `${escapeHtml(o.opt)}:${o.pct}%${o.isKey ? '*' : (o.status === 'misleading' ? '!' : '')}`);
        if (dist.emptyCount > 0) parts.push(`Kos:${dist.emptyPct}%`);
        return parts.length ? parts.join(' ') : '-';
      };

      const itemRows = analysis.items.length
        ? analysis.items.map(it => {
            const discText = it.discrimination === null
              ? escapeHtml(it.discriminationLabel || 'Sampel < 4')
              : `${Number(it.discrimination).toFixed(2)} (${escapeHtml(it.discriminationLabel)}${it.discriminationInverted ? ' · Terbalik' : ''})`;
            return `
              <tr>
                <td class="text-center"><strong>${escapeHtml(it.typeLabel || `Soal #${it.num}`)}</strong></td>
                <td>${it.tpTag ? escapeHtml(it.tpTag) : '-'}</td>
                <td class="text-center"><strong>${escapeHtml(it.key)}</strong></td>
                <td class="text-center">${it.correctCount}</td>
                <td class="text-center">${it.wrongCount}</td>
                <td class="text-center"><strong>${it.pctCorrect}%</strong></td>
                <td class="text-center">${escapeHtml(it.difficulty)}</td>
                <td class="text-center">${discText}</td>
                <td style="font-size: 9.5px;">${formatDistractorText(it.distractors)}</td>
              </tr>
            `;
          }).join('')
        : `<tr><td colspan="9" class="text-center text-muted">Belum ada data analisis butir soal.</td></tr>`;

      const tpGroups = (analysis.tpMastery && Array.isArray(analysis.tpMastery.groups)) ? analysis.tpMastery.groups : [];
      const tpSectionHtml = tpGroups.length > 0 ? `
        <h3 class="report-section-title" style="margin-top: 14px;">Rekap Ketuntasan per TP / KD</h3>
        <table class="report-table">
          <thead>
            <tr>
              <th class="text-left">TP / KD</th>
              <th class="text-left">Butir Soal</th>
              <th>Rata-Rata Capaian</th>
              <th>Tuntas KKTP</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${tpGroups.map(g => `
              <tr>
                <td><strong>${escapeHtml(g.label)}</strong></td>
                <td>${escapeHtml(g.itemLabels.join(', '))}</td>
                <td class="text-center"><strong>${Number(g.avgPct).toFixed(1)}%</strong></td>
                <td class="text-center">${g.passCount}/${analysis.sampleSize} (${g.passPct}%)</td>
                <td class="text-center ${g.status === 'Tuntas Klasikal' ? 'text-pass' : 'text-fail'}"><strong>${escapeHtml(g.status)}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      ` : '';

      const remedialDetails = Array.isArray(analysis.remedialDetails) ? analysis.remedialDetails : [];
      const remedialNames = remedialDetails.length
        ? remedialDetails.map(entry => {
            const s = entry.sheet;
            const grade = Number((s && s.stats && s.stats.finalGrade) || 0).toFixed(1);
            const base = `${escapeHtml(s.studentName)} (${grade})`;
            if (entry.weakTps && entry.weakTps.length > 0) {
              const tpTxt = entry.weakTps.map(t => `${escapeHtml(t.label)} (${Number(t.pct).toFixed(0)}%)`).join(', ');
              return `${base} — Perlu ulang: ${tpTxt}`;
            }
            return base;
          }).join('; ')
        : 'Tidak ada siswa remedial.';
      const enrichmentNames = analysis.enrichmentStudents.length
        ? analysis.enrichmentStudents.map(s => `${escapeHtml(s.studentName)} (${Number((s && s.stats && s.stats.finalGrade) || 0).toFixed(1)})`).join(', ')
        : 'Belum ada siswa tuntas.';

      return `
        <div class="report-doc">
          ${headerHTML}
          <h3 class="report-section-title">Laporan Analisis Butir Soal${activePktNote}</h3>
          <table class="report-table">
            <thead>
              <tr>
                <th>Butir Soal</th>
                <th class="text-left">TP / KD</th>
                <th>Kunci</th>
                <th>Benar</th>
                <th>Salah</th>
                <th>% Benar</th>
                <th>Kesukaran</th>
                <th>Daya Pembeda (D)</th>
                <th class="text-left">Distribusi Pengecoh</th>
              </tr>
            </thead>
            <tbody>${itemRows}</tbody>
          </table>
          ${tpSectionHtml}
          <div class="report-rec-grid">
            <div class="report-rec-box">
              <strong>Program Remedial (&lt; KKTP ${escapeHtml(kktp)}):</strong>
              <p>${remedialNames}</p>
            </div>
            <div class="report-rec-box">
              <strong>Program Pengayaan (&ge; KKTP ${escapeHtml(kktp)}):</strong>
              <p>${enrichmentNames}</p>
            </div>
          </div>
          ${footerHTML}
        </div>
      `;
    }

    // lembar-siswa (individual)
    const targetId = selectedStudentId || 'ALL';
    const targetStudents = targetId === 'ALL' ? verified : verified.filter(s => s.id === targetId);
    if (targetStudents.length === 0) {
      return `<div class="report-doc"><p class="text-center text-muted">Belum ada lembar siswa terverifikasi untuk dicetak.</p></div>`;
    }

    return targetStudents.map((s, idx) => {
      const effKey = (scoring && typeof scoring.resolveEffectiveAnswerKey === 'function')
        ? scoring.resolveEffectiveAnswerKey(answerKey, s.packet)
        : answerKey;
      const pgKeys = Array.isArray(effKey.pgKeys) ? effKey.pgKeys : [];
      const pgkKeys = Array.isArray(effKey.pgKompleksKeys) ? effKey.pgKompleksKeys : [];
      const bsKeys = Array.isArray(effKey.benarSalahKeys) ? effKey.benarSalahKeys : [];
      const jodohKeys = Array.isArray(effKey.menjodohkanKeys) ? effKey.menjodohkanKeys : [];
      const isianKeys = Array.isArray(effKey.isianSingkatKeys) ? effKey.isianSingkatKeys : [];
      const essayKeys = Array.isArray(effKey.essayKeys) ? effKey.essayKeys : [];

      const st = s.stats || { finalGrade: 0 };
      const pass = Number(st.finalGrade || 0) >= kktp;
      const packetText = isMultiPacket ? ` • <strong>Paket ${escapeHtml(s.packet === 'B' ? 'B' : 'A')}</strong>` : '';

      const pgGridHtml = pgKeys.length
        ? `
          <p class="report-sub-label">Rincian Jawaban Pilihan Ganda:</p>
          <div class="report-pg-grid">
            ${pgKeys.map((kObj, qIdx) => {
              const ans = (s.pgAnswers && s.pgAnswers[qIdx]) || '-';
              const ok = ans.toUpperCase() === String(kObj.key || '').toUpperCase();
              return `
                <div class="report-pg-cell ${ok ? 'is-ok' : 'is-bad'}">
                  <strong>#${kObj.num}</strong>
                  <span>Jwb: <b>${escapeHtml(ans)}</b></span>
                  <small>(Knc: ${escapeHtml(kObj.key)})</small>
                </div>
              `;
            }).join('')}
          </div>
        `
        : '';

      const pgkHtml = pgkKeys.length
        ? `
          <p class="report-sub-label">Rincian PG Kompleks:</p>
          <div class="report-pg-grid">
            ${pgkKeys.map((kObj, qIdx) => {
              const ansArr = Array.isArray(s.pgKompleksAnswers && s.pgKompleksAnswers[qIdx]) ? s.pgKompleksAnswers[qIdx] : [];
              const keyStr = (kObj.keys || []).join(',');
              const ansStr = ansArr.length ? ansArr.join(',') : '-';
              const ok = ansStr === keyStr && keyStr.length > 0;
              return `
                <div class="report-pg-cell ${ok ? 'is-ok' : 'is-bad'}">
                  <strong>PGK #${kObj.num}</strong>
                  <span>Jwb: <b>${escapeHtml(ansStr)}</b></span>
                  <small>(Knc: ${escapeHtml(keyStr)})</small>
                </div>
              `;
            }).join('')}
          </div>
        `
        : '';

      const bsHtml = bsKeys.length
        ? `
          <p class="report-sub-label">Rincian Benar/Salah:</p>
          <div class="report-pg-grid">
            ${bsKeys.map((kObj, qIdx) => {
              const ans = (s.benarSalahAnswers && s.benarSalahAnswers[qIdx]) || '-';
              const ok = ans === kObj.key;
              return `
                <div class="report-pg-cell ${ok ? 'is-ok' : 'is-bad'}">
                  <strong>B/S #${kObj.num}</strong>
                  <span>Jwb: <b>${escapeHtml(ans)}</b></span>
                  <small>(Knc: ${escapeHtml(kObj.key)})</small>
                </div>
              `;
            }).join('')}
          </div>
        `
        : '';

      const jodohHtml = jodohKeys.length
        ? `
          <p class="report-sub-label">Rincian Menjodohkan:</p>
          <div class="report-pg-grid">
            ${jodohKeys.map((kObj, qIdx) => {
              const ans = (s.menjodohkanAnswers && s.menjodohkanAnswers[qIdx]) || '-';
              const ok = ans === kObj.key;
              return `
                <div class="report-pg-cell ${ok ? 'is-ok' : 'is-bad'}">
                  <strong>Jdh #${kObj.num}</strong>
                  <span>Jwb: <b>${escapeHtml(ans)}</b></span>
                  <small>(Knc: ${escapeHtml(kObj.key)})</small>
                </div>
              `;
            }).join('')}
          </div>
        `
        : '';

      const isianHtml = isianKeys.length
        ? `
          <p class="report-sub-label">Rincian Isian Singkat:</p>
          <table class="report-table report-table-compact">
            <thead>
              <tr><th>No</th><th class="text-left">Jawaban Siswa</th><th class="text-left">Kunci</th><th>Skor</th><th>Maks</th></tr>
            </thead>
            <tbody>
              ${isianKeys.map((kObj, iIdx) => `
                <tr>
                  <td class="text-center">${kObj.num}</td>
                  <td>${escapeHtml((s.isianSingkatAnswers && s.isianSingkatAnswers[iIdx]) || '-')}</td>
                  <td>${escapeHtml(kObj.key || '-')}</td>
                  <td class="text-center"><strong>${(s.isianSingkatScores && s.isianSingkatScores[iIdx]) || 0}</strong></td>
                  <td class="text-center">${kObj.weight}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `
        : '';

      const essayHtml = essayKeys.length
        ? `
          <p class="report-sub-label">Rincian Skor Essay:</p>
          <table class="report-table report-table-compact">
            <thead>
              <tr><th>No</th><th class="text-left">Ringkasan Jawaban</th><th>Skor</th><th>Maks</th></tr>
            </thead>
            <tbody>
              ${essayKeys.map((eObj, eIdx) => `
                <tr>
                  <td class="text-center">${eObj.num}</td>
                  <td>${escapeHtml((s.essayAnswers && s.essayAnswers[eIdx]) || '-')}</td>
                  <td class="text-center"><strong>${(s.essayScores && s.essayScores[eIdx]) || 0}</strong></td>
                  <td class="text-center">${eObj.maxScore}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        `
        : '';

      const pageBreakClass = idx < targetStudents.length - 1 ? ' print-page-break' : '';

      return `
        <div class="report-doc report-student-card${pageBreakClass}">
          ${headerHTML}
          <div class="report-student-banner">
            <div>
              <p>Nama Siswa: <strong>${escapeHtml(s.studentName)}</strong>${packetText}</p>
              <p>Kelas / No. Peserta: <strong>${escapeHtml(s.studentClass || '-')} / ${escapeHtml(s.studentNumber || '-')}</strong></p>
            </div>
            <div class="report-student-grade">
              <span>Nilai Akhir</span>
              <strong>${Number(st.finalGrade || 0).toFixed(1)}</strong>
              <em class="${pass ? 'text-pass' : 'text-fail'}">${pass ? 'TUNTAS' : 'BELUM TUNTAS'}</em>
            </div>
          </div>
          ${pgGridHtml}
          ${pgkHtml}
          ${bsHtml}
          ${jodohHtml}
          ${isianHtml}
          ${essayHtml}
          ${footerHTML}
        </div>
      `;
    }).join('');
  }

  const api = {
    escapeHtml,
    escapeCsvCell,
    buildGradesCsv,
    buildClipboardGradesText,
    buildLjkSvg,
    buildReportHtml
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.SIKOREKSI = global.SIKOREKSI || {};
    global.SIKOREKSI.reports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
