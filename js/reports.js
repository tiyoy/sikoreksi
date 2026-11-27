(function (global) {
  'use strict';

  function getDeps() {
    if (typeof module !== 'undefined' && module.exports && typeof require === 'function') {
      return {
        scoring: require('./scoring.js'),
        omr: require('./omr.js')
      };
    }
    const ns = (global && global.SIKOREKSI) || {};
    return {
      scoring: ns.scoring,
      omr: ns.omr
    };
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

  function escapeCsvCell(value) {
    let str = String(value == null ? '' : value);
    // Guard spreadsheet formula execution (=, +, @, leading tab/CR, or - followed by payload; preserves standalone '-')
    if (/^[\t\r ]*[=+@]|^[\t\r ]*-(?!$)|^[\t\r]/.test(str)) {
      str = "'" + str;
    }
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function buildGradesCsv(stateOrExam) {
    const exam = resolveExam(stateOrExam);
    const sheets = Array.isArray(exam.sheets) ? exam.sheets : [];
    const verified = sheets.filter(s => s && s.verified);
    const rawKktp = exam.answerKey ? parseFloat(exam.answerKey.kktp) : NaN;
    const kktp = Number.isFinite(rawKktp) ? rawKktp : 75;

    const header = 'No,Nama Siswa,No Peserta,Kelas,Benar Obj,Salah Obj,Kosong Obj,Skor PG,Skor PGK,Skor B/S,Skor Jodoh,Skor Isian,Skor Essay,Total Skor,Nilai Akhir,Status';
    const rows = verified.map((s, i) => {
      const st = s.stats || {};
      const finalGrade = Number(st.finalGrade || 0);
      const status = finalGrade >= kktp ? 'Tuntas' : 'Belum Tuntas';
      return [
        i + 1,
        escapeCsvCell(s.studentName || ''),
        escapeCsvCell(s.studentNumber || '-'),
        escapeCsvCell(s.studentClass || '-'),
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
      ].join(',');
    });

    return '\uFEFF' + [header, ...rows].join('\n') + '\n';
  }

  function buildLjkSvg(answerKey) {
    const { omr } = getDeps();
    const key = answerKey || {};
    const layout = omr.buildUnifiedOmrLayout(key);
    const shape = key.ljkOptionShape === 'box' ? 'box' : 'circle';

    const svgW = 720;
    const rowCount = Math.max(4, layout.rowsPerCol || 0);
    const svgH = Math.max(320, Math.min(820, 120 + rowCount * 30));
    const margin = 30;
    const fidSize = 18;
    const halfFid = fidSize / 2;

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
    [
      { id: 'tl', pt: tl },
      { id: 'tr', pt: tr },
      { id: 'br', pt: br },
      { id: 'bl', pt: bl }
    ].forEach(f => {
      parts.push(`<rect data-fiducial="${f.id}" x="${(f.pt.x - halfFid).toFixed(1)}" y="${(f.pt.y - halfFid).toFixed(1)}" width="${fidSize}" height="${fidSize}" fill="#000000" />`);
    });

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

  function buildReportHtml(type, stateOrExam, selectedStudentId) {
    const { scoring } = getDeps();
    const exam = resolveExam(stateOrExam);
    const info = exam.examInfo || {};
    const answerKey = exam.answerKey || { pgKeys: [], essayKeys: [], kktp: 75, optionsCount: 5 };
    const rawKktp = parseFloat(answerKey.kktp);
    const kktp = Number.isFinite(rawKktp) ? rawKktp : 75;
    const sheets = Array.isArray(exam.sheets) ? exam.sheets : [];
    const verified = sheets.filter(s => s && s.verified);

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
        (answerKey.menjodohkanKeys && answerKey.menjodohkanKeys.length);

      return `
        <div class="report-doc report-ljk">
          ${buildHeaderHtml(info, kktp, `LEMBAR JAWABAN SISWA — SIKOREKSI (${escapeHtml((info.type || 'ULANGAN').toUpperCase())})`)}
          <div class="ljk-identity-grid">
            <div>Nama Siswa : ____________________________________</div>
            <div>No. Peserta / Absen : _________________</div>
            <div>Kelas : _____________________</div>
            <div>Tanggal : ___________________</div>
          </div>
          <p class="ljk-instruction"><strong>Petunjuk Pengisian:</strong> ${shapeText} Jangan mencoret atau menutupi 4 kotak hitam di sudut lembar.</p>
          ${hasOmr ? `<div class="ljk-svg-wrap">${buildLjkSvg(answerKey)}</div>` : ''}
          ${isianSection}
          ${essaySection}
        </div>
      `;
    }

    const headerHTML = buildHeaderHtml(info, kktp);
    const footerHTML = buildFooterHtml(info);

    if (type === 'daftar-nilai') {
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
                <td class="text-center">${st.correct || 0}</td>
                <td class="text-center">${st.wrong || 0}</td>
                <td class="text-center">${st.empty || 0}</td>
                <td class="text-center">${subjScore}</td>
                <td class="text-center"><strong>${Number(st.finalGrade || 0).toFixed(1)}</strong></td>
                <td class="text-center ${pass ? 'text-pass' : 'text-fail'}"><strong>${pass ? 'Tuntas' : 'Belum Tuntas'}</strong></td>
              </tr>
            `;
          }).join('')
        : `<tr><td colspan="9" class="text-center text-muted">Belum ada data nilai terverifikasi.</td></tr>`;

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
          ${footerHTML}
        </div>
      `;
    }

    if (type === 'analisis-soal') {
      const analysis = scoring.computeItemAnalysis(sheets, answerKey);
      const itemRows = analysis.items.length
        ? analysis.items.map(it => `
            <tr>
              <td class="text-center"><strong>${escapeHtml(it.typeLabel || `Soal #${it.num}`)}</strong></td>
              <td class="text-center"><strong>${escapeHtml(it.key)}</strong></td>
              <td class="text-center">${it.correctCount}</td>
              <td class="text-center">${it.wrongCount}</td>
              <td class="text-center"><strong>${it.pctCorrect}%</strong></td>
              <td class="text-center">${escapeHtml(it.difficulty)}</td>
            </tr>
          `).join('')
        : `<tr><td colspan="6" class="text-center text-muted">Belum ada data analisis butir soal.</td></tr>`;

      const remedialNames = analysis.remedialStudents.length
        ? analysis.remedialStudents.map(s => `${escapeHtml(s.studentName)} (${Number(s.stats.finalGrade).toFixed(1)})`).join(', ')
        : 'Tidak ada siswa remedial.';
      const enrichmentNames = analysis.enrichmentStudents.length
        ? analysis.enrichmentStudents.map(s => `${escapeHtml(s.studentName)} (${Number(s.stats.finalGrade).toFixed(1)})`).join(', ')
        : 'Belum ada siswa tuntas.';

      return `
        <div class="report-doc">
          ${headerHTML}
          <h3 class="report-section-title">Laporan Analisis Butir Soal</h3>
          <table class="report-table">
            <thead>
              <tr>
                <th>Butir Soal</th>
                <th>Kunci</th>
                <th>Jml Benar</th>
                <th>Jml Salah</th>
                <th>% Benar</th>
                <th>Tingkat Kesukaran</th>
              </tr>
            </thead>
            <tbody>${itemRows}</tbody>
          </table>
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

    const pgKeys = Array.isArray(answerKey.pgKeys) ? answerKey.pgKeys : [];
    const pgkKeys = Array.isArray(answerKey.pgKompleksKeys) ? answerKey.pgKompleksKeys : [];
    const bsKeys = Array.isArray(answerKey.benarSalahKeys) ? answerKey.benarSalahKeys : [];
    const jodohKeys = Array.isArray(answerKey.menjodohkanKeys) ? answerKey.menjodohkanKeys : [];
    const isianKeys = Array.isArray(answerKey.isianSingkatKeys) ? answerKey.isianSingkatKeys : [];
    const essayKeys = Array.isArray(answerKey.essayKeys) ? answerKey.essayKeys : [];

    return targetStudents.map((s, idx) => {
      const st = s.stats || { finalGrade: 0 };
      const pass = Number(st.finalGrade || 0) >= kktp;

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
              <p>Nama Siswa: <strong>${escapeHtml(s.studentName)}</strong></p>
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
