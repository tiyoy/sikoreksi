(function (global) {
  'use strict';

  const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

  function optionLetters(count, min, max, fallback) {
    const n = parseInt(count, 10);
    const clamped = Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    return LETTERS.slice(0, clamped);
  }

  function computeLjkLayout(pgCount, optionsCount) {
    const total = Math.max(0, Math.min(100, parseInt(pgCount, 10) || 0));
    const options = optionLetters(optionsCount, 3, 5, 5);
    const cols = total === 0 ? 1 : Math.ceil(total / 20);
    const rowsPerCol = total === 0 ? 0 : Math.min(20, total);
    return { cols, rowsPerCol, options, total };
  }

  function getBubbleNormalizedPos(questionIdx, optIdx, pgCount, optionsCount) {
    const layout = computeLjkLayout(pgCount, optionsCount);
    const padX = 0.055;
    const padY = 0.06;
    const usableW = 1 - 2 * padX;
    const usableH = 1 - 2 * padY;
    const colGap = layout.cols > 1 ? 0.025 : 0;
    const colW = (usableW - colGap * (layout.cols - 1)) / layout.cols;

    const col = Math.floor(questionIdx / 20);
    const row = questionIdx % 20;
    const colLeft = padX + col * (colW + colGap);
    const labelW = colW * 0.22;
    const optSpan = colW - labelW;
    const optStep = optSpan / layout.options.length;

    const headerH = usableH * 0.05;
    const rowStep = (usableH - headerH) / Math.max(1, layout.rowsPerCol);

    const u = colLeft + labelW + (optIdx + 0.5) * optStep;
    const v = padY + headerH + (row + 0.5) * rowStep;
    const rU = Math.min(optStep * 0.34, 0.028);
    const rV = Math.min(rowStep * 0.34, 0.022);

    return { u, v, rU, rV };
  }

  function extractOmrCounts(configOrKey) {
    const cfg = configOrKey || {};
    const pgCount = Array.isArray(cfg.pgKeys)
      ? cfg.pgKeys.length
      : Math.max(0, Math.min(100, parseInt(cfg.pgCount, 10) || 0));
    const pgKompleksCount = Array.isArray(cfg.pgKompleksKeys)
      ? cfg.pgKompleksKeys.length
      : Math.max(0, Math.min(50, parseInt(cfg.pgKompleksCount, 10) || 0));
    const benarSalahCount = Array.isArray(cfg.benarSalahKeys)
      ? cfg.benarSalahKeys.length
      : Math.max(0, Math.min(50, parseInt(cfg.benarSalahCount, 10) || 0));
    const menjodohkanCount = Array.isArray(cfg.menjodohkanKeys)
      ? cfg.menjodohkanKeys.length
      : Math.max(0, Math.min(30, parseInt(cfg.menjodohkanCount, 10) || 0));

    return {
      pgCount,
      pgKompleksCount,
      benarSalahCount,
      menjodohkanCount,
      pgOptions: optionLetters(cfg.optionsCount, 3, 5, 5),
      pgkOptions: optionLetters(cfg.pgKompleksOptionsCount, 3, 6, 5),
      bsOptions: ['B', 'S'],
      jodohOptions: optionLetters(cfg.menjodohkanOptionsCount, 2, 8, 5),
      markStyle: cfg.markStyle || 'auto',
      ljkIdMode: ['none', 'binary', 'bubble2'].includes(cfg.ljkIdMode) ? cfg.ljkIdMode : 'none',
      packetMode: cfg.packetMode === 'ab' ? 'ab' : 'single'
    };
  }

  function encodeBinaryStrip(absenInt, packet) {
    const n = Math.max(1, Math.min(255, parseInt(absenInt, 10) || 1));
    const pktBit = packet === 'B' ? 1 : 0;
    const bits = [1];
    let parity = 0;
    for (let shift = 7; shift >= 0; shift--) {
      const b = (n >> shift) & 1;
      bits.push(b);
      parity ^= b;
    }
    bits.push(pktBit);
    parity ^= pktBit;
    bits.push(parity);
    bits.push(1);
    return bits;
  }

  function decodeBinaryStrip(bitDarkRatios) {
    if (!Array.isArray(bitDarkRatios) || bitDarkRatios.length !== 12) {
      return { absen: null, packet: 'A', valid: false, confidence: 'unclear' };
    }
    const sync0 = Number(bitDarkRatios[0]) || 0;
    const sync11 = Number(bitDarkRatios[11]) || 0;
    if (sync0 < 0.35 || sync11 < 0.35) {
      return { absen: null, packet: 'A', valid: false, confidence: 'unclear' };
    }
    const mid = ((sync0 + sync11) / 2) * 0.45;
    const bits = [];
    let xor = 0;
    for (let i = 1; i <= 10; i++) {
      const b = (Number(bitDarkRatios[i]) || 0) >= mid ? 1 : 0;
      bits.push(b);
      xor ^= b;
    }
    if (xor !== 0) {
      return { absen: null, packet: 'A', valid: false, confidence: 'unclear' };
    }
    let absen = 0;
    for (let i = 0; i < 8; i++) {
      absen = (absen << 1) | bits[i];
    }
    const packet = bits[8] === 1 ? 'B' : 'A';
    if (absen < 1 || absen > 255) {
      return { absen: null, packet: 'A', valid: false, confidence: 'unclear' };
    }
    return { absen, packet, valid: true, confidence: 'ok' };
  }

  function buildOmrHeaderZones(ljkIdMode, packetMode) {
    let binaryStrip = null;
    const idBubbleRows = [];
    const packetCells = [];
    let padYTop = 0.06;

    if (ljkIdMode === 'binary') {
      const uStart = 0.16;
      const uEnd = 0.84;
      const step = (uEnd - uStart) / 11;
      const cells = Array.from({ length: 12 }, (_, idx) => ({
        bitIndex: idx,
        u: uStart + idx * step,
        v: 0.055,
        rU: 0.017,
        rV: 0.015
      }));
      binaryStrip = { v: 0.055, xLeft: 0.055, cells };
      padYTop = 0.125;
    } else if (ljkIdMode === 'bubble2') {
      const hasPacket = packetMode === 'ab';
      const uStart = hasPacket ? 0.23 : 0.24;
      const uEnd = hasPacket ? 0.74 : 0.89;
      const step = (uEnd - uStart) / 9;
      const rU = Math.min(step * 0.34, 0.020);
      const rV = 0.016;
      const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
      idBubbleRows.push({
        role: 'tens',
        label: 'ABSEN PULUHAN',
        v: 0.065,
        xLeft: 0.055,
        cells: digits.map((d, idx) => ({ opt: d, u: uStart + idx * step, v: 0.065, rU, rV }))
      });
      idBubbleRows.push({
        role: 'ones',
        label: 'ABSEN SATUAN',
        v: 0.125,
        xLeft: 0.055,
        cells: digits.map((d, idx) => ({ opt: d, u: uStart + idx * step, v: 0.125, rU, rV }))
      });
      if (hasPacket) {
        packetCells.push(
          { opt: 'A', u: 0.845, v: 0.095, rU: 0.019, rV: 0.018 },
          { opt: 'B', u: 0.915, v: 0.095, rU: 0.019, rV: 0.018 }
        );
      }
      padYTop = 0.185;
    } else if (packetMode === 'ab') {
      packetCells.push(
        { opt: 'A', u: 0.34, v: 0.062, rU: 0.020, rV: 0.018 },
        { opt: 'B', u: 0.45, v: 0.062, rU: 0.020, rV: 0.018 }
      );
      padYTop = 0.12;
    }

    return { binaryStrip, idBubbleRows, packetCells, padYTop };
  }

  /**
   * Builds deterministic normalized coordinates inside the [0,1]x[0,1] 4-fiducial frame
   * covering optional ID/Packet header zones and all active OMR sections.
   * When only PG is active with ljkIdMode='none' & packetMode='single', coordinates match v1/v2 100%.
   */
  function buildUnifiedOmrLayout(configOrKey) {
    const c = extractOmrCounts(configOrKey);
    const zone = buildOmrHeaderZones(c.ljkIdMode, c.packetMode);
    const hasHeaderZone = Boolean(zone.binaryStrip || zone.idBubbleRows.length || zone.packetCells.length);

    const activeSections = [];
    if (c.pgCount > 0) {
      activeSections.push({ key: 'pg', title: 'PILIHAN GANDA', count: c.pgCount, options: c.pgOptions, multiSelect: false });
    }
    if (c.pgKompleksCount > 0) {
      activeSections.push({ key: 'pgKompleks', title: 'PG KOMPLEKS', count: c.pgKompleksCount, options: c.pgkOptions, multiSelect: true });
    }
    if (c.benarSalahCount > 0) {
      activeSections.push({ key: 'benarSalah', title: 'BENAR / SALAH', count: c.benarSalahCount, options: c.bsOptions, multiSelect: false });
    }
    if (c.menjodohkanCount > 0) {
      activeSections.push({ key: 'menjodohkan', title: 'MENJODOHKAN', count: c.menjodohkanCount, options: c.jodohOptions, multiSelect: false });
    }

    // Legacy 100% identical path when only PG exists AND no v3 header zone is enabled
    if (activeSections.length === 1 && activeSections[0].key === 'pg' && !hasHeaderZone) {
      const legacy = computeLjkLayout(c.pgCount, c.pgOptions.length);
      const rows = [];
      for (let q = 0; q < c.pgCount; q++) {
        const cells = legacy.options.map((opt, oIdx) => {
          const pos = getBubbleNormalizedPos(q, oIdx, c.pgCount, legacy.options.length);
          return { opt, ...pos };
        });
        rows.push({
          section: 'pg',
          index: q,
          num: q + 1,
          label: String(q + 1),
          options: legacy.options,
          multiSelect: false,
          col: Math.floor(q / 20),
          slotRow: q % 20,
          cells
        });
      }
      return {
        cols: legacy.cols,
        rowsPerCol: legacy.rowsPerCol,
        padYTop: zone.padYTop,
        binaryStrip: null,
        idBubbleRows: [],
        packetCells: [],
        sections: activeSections,
        headers: [],
        rows
      };
    }

    // Unified packing into slots (header slot + question slots) below padYTop
    const slots = [];
    activeSections.forEach(sec => {
      slots.push({ kind: 'header', section: sec.key, title: sec.title, options: sec.options });
      for (let i = 0; i < sec.count; i++) {
        slots.push({
          kind: 'item',
          section: sec.key,
          index: i,
          num: i + 1,
          label: String(i + 1),
          options: sec.options,
          multiSelect: sec.multiSelect
        });
      }
    });

    if (slots.length === 0) {
      return {
        cols: 1,
        rowsPerCol: 0,
        padYTop: zone.padYTop,
        binaryStrip: zone.binaryStrip,
        idBubbleRows: zone.idBubbleRows,
        packetCells: zone.packetCells,
        sections: [],
        headers: [],
        rows: []
      };
    }

    const maxPerCol = 22;
    const cols = Math.min(5, Math.max(1, Math.ceil(slots.length / maxPerCol)));
    const rowsPerCol = Math.ceil(slots.length / cols);

    const padX = 0.055;
    const padYTop = zone.padYTop;
    const padYBot = 0.055;
    const usableW = 1 - 2 * padX;
    const usableH = Math.max(0.25, 1 - padYTop - padYBot);
    const colGap = cols > 1 ? 0.028 : 0;
    const colW = (usableW - colGap * (cols - 1)) / cols;
    const rowStep = usableH / Math.max(1, rowsPerCol);

    const rows = [];
    const headers = [];

    slots.forEach((slot, sIdx) => {
      const col = Math.floor(sIdx / rowsPerCol);
      const slotRow = sIdx % rowsPerCol;
      const colLeft = padX + col * (colW + colGap);
      const labelW = colW * 0.22;
      const optSpan = colW - labelW;
      const optStep = optSpan / slot.options.length;
      const v = padYTop + (slotRow + 0.5) * rowStep;

      if (slot.kind === 'header') {
        headers.push({
          section: slot.section,
          title: slot.title,
          col,
          slotRow,
          xLeft: colLeft,
          v,
          options: slot.options.map((opt, oIdx) => ({
            opt,
            u: colLeft + labelW + (oIdx + 0.5) * optStep
          }))
        });
        return;
      }

      const rU = Math.min(optStep * 0.34, 0.026);
      const rV = Math.min(rowStep * 0.34, 0.022);
      const cells = slot.options.map((opt, oIdx) => ({
        opt,
        u: colLeft + labelW + (oIdx + 0.5) * optStep,
        v,
        rU,
        rV
      }));

      rows.push({
        section: slot.section,
        index: slot.index,
        num: slot.num,
        label: slot.label,
        options: slot.options,
        multiSelect: slot.multiSelect,
        col,
        slotRow,
        cells
      });
    });

    return {
      cols,
      rowsPerCol,
      padYTop,
      binaryStrip: zone.binaryStrip,
      idBubbleRows: zone.idBubbleRows,
      packetCells: zone.packetCells,
      sections: activeSections,
      headers,
      rows
    };
  }

  function toGrayscale(imageData) {
    const { width, height, data } = imageData;
    const gray = new Uint8Array(width * height);
    let minVal = 255;
    let maxVal = 0;
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      const g = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
      gray[i] = g;
      if (g < minVal) minVal = g;
      if (g > maxVal) maxVal = g;
    }
    return { gray, minVal, maxVal };
  }

  function computeOtsuThreshold(gray) {
    const hist = new Uint32Array(256);
    const total = gray.length;
    if (total === 0) return 128;

    let sum = 0;
    for (let i = 0; i < total; i++) {
      const v = gray[i];
      hist[v]++;
      sum += v;
    }

    let sumB = 0;
    let wB = 0;
    let maxVar = -1;
    let threshold = 128;

    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (wB === 0) continue;
      const wF = total - wB;
      if (wF === 0) break;

      sumB += t * hist[t];
      const mB = sumB / wB;
      const mF = (sum - sumB) / wF;
      const diff = mB - mF;
      const betweenVar = wB * wF * diff * diff;
      if (betweenVar > maxVar) {
        maxVar = betweenVar;
        threshold = t;
      }
    }

    return Math.max(55, Math.min(215, threshold));
  }

  function evaluateSquareCandidate(gray, width, height, darkThreshold, minX, maxX, minY, maxY) {
    const rx0 = Math.max(0, minX - 2);
    const ry0 = Math.max(0, minY - 2);
    const rx1 = Math.min(width - 1, maxX + 2);
    const ry1 = Math.min(height - 1, maxY + 2);

    let darkTotal = 0;
    let sumX = 0;
    let sumY = 0;
    const darkPts = [];

    for (let y = ry0; y <= ry1; y++) {
      const rowOff = y * width;
      for (let x = rx0; x <= rx1; x++) {
        if (gray[rowOff + x] < darkThreshold) {
          darkTotal++;
          sumX += x;
          sumY += y;
          darkPts.push(x, y);
        }
      }
    }

    if (darkTotal < 16) {
      return { exactFill: 0, cornerDark: 0, isSquare: false };
    }

    const cx = sumX / darkTotal;
    const cy = sumY / darkTotal;

    // 2nd-order central moments (rotation + perspective aspect-ratio invariant)
    let mu20 = 0;
    let mu02 = 0;
    let mu11 = 0;
    for (let i = 0; i < darkPts.length; i += 2) {
      const dx = darkPts[i] - cx;
      const dy = darkPts[i + 1] - cy;
      mu20 += dx * dx;
      mu02 += dy * dy;
      mu11 += dx * dy;
    }
    mu20 /= darkTotal;
    mu02 /= darkTotal;
    mu11 /= darkTotal;

    const trace = mu20 + mu02;
    const disc = Math.sqrt(Math.max(0, (mu20 - mu02) * (mu20 - mu02) + 4 * mu11 * mu11));
    const lam1 = (trace + disc) / 2;
    const lam2 = (trace - disc) / 2;
    if (lam1 < 1 || lam2 < 1) {
      return { exactFill: 0, cornerDark: 0, isSquare: false };
    }

    // Principal eigenvector angle & eigenvalues (full affine-invariant whitening C^(-1/2))
    const theta = 0.5 * Math.atan2(2 * mu11, mu20 - mu02);
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);
    const s1 = Math.sqrt(lam1);
    const s2 = Math.sqrt(lam2);

    // Check moment-area consistency: solid parallelogram/square has darkTotal / (12 * sqrt(lam1*lam2)) = 1.0
    const rectAreaRatio = darkTotal / Math.max(1, 12 * s1 * s2);
    if (rectAreaRatio < 0.75 || rectAreaRatio > 1.22) {
      return { exactFill: 0, cornerDark: 0, isSquare: false };
    }

    // Affine-invariant Mahalanobis distance q = u^2 + v^2:
    // - ANY solid circle / ellipse (any rotation, stretch, shear) has max(q) = 4.0 -> cornerTail(q > 4.25) ~= 0.00!
    // - ANY solid square / rotated square / sheared parallelogram has max(q) = 6.0 -> cornerTail(q > 4.25) ~= 0.12..0.18!
    let cornerTailCount = 0;
    const qVals = new Float32Array(darkTotal);
    for (let i = 0, p = 0; i < darkPts.length; i += 2, p++) {
      const dx = darkPts[i] - cx;
      const dy = darkPts[i + 1] - cy;
      const u = (dx * cosT + dy * sinT) / s1;
      const v = (-dx * sinT + dy * cosT) / s2;
      const q = u * u + v * v;
      qVals[p] = q;
      if (q > 4.25) cornerTailCount++;
    }
    qVals.sort();
    const q98 = qVals[Math.min(qVals.length - 1, Math.floor(qVals.length * 0.98))];
    const cornerTail = cornerTailCount / darkTotal;

    // Verify solid interior core (whitened ellipse q <= 1.6 is strictly inside any solid square)
    let innerTotal = 0;
    let innerDark = 0;
    const steps = 4;
    for (let iy = -steps; iy <= steps; iy++) {
      const v = (iy / steps) * 1.2;
      for (let ix = -steps; ix <= steps; ix++) {
        const u = (ix / steps) * 1.2;
        if (u * u + v * v > 1.6) continue;
        const px = Math.round(cx + (u * s1) * cosT - (v * s2) * sinT);
        const py = Math.round(cy + (u * s1) * sinT + (v * s2) * cosT);
        if (px < 0 || px >= width || py < 0 || py >= height) continue;
        innerTotal++;
        if (gray[py * width + px] < darkThreshold) innerDark++;
      }
    }
    const solidInnerFill = innerTotal > 0 ? innerDark / innerTotal : 0;

    // Reject circles (q98 <= 4.05, cornerTail < 0.02) and hollow/noisy shapes (solidInnerFill < 0.85, q98 > 7.5)
    const isSquare = solidInnerFill >= 0.85 && cornerTail >= 0.045 && q98 >= 4.45 && q98 <= 7.5;
    const cornerQuality = Math.min(1, cornerTail / 0.14);
    return {
      exactFill: solidInnerFill,
      cornerDark: cornerQuality,
      isSquare
    };
  }

  function findSquareBlobsInRegion(gray, width, height, darkThreshold, region) {
    const step = width > 600 ? 2 : 1;
    const x0 = Math.max(0, Math.floor(region.x0));
    const y0 = Math.max(0, Math.floor(region.y0));
    const x1 = Math.min(width - 1, Math.floor(region.x1));
    const y1 = Math.min(height - 1, Math.floor(region.y1));

    const gw = Math.ceil((x1 - x0 + 1) / step);
    const gh = Math.ceil((y1 - y0 + 1) / step);
    if (gw <= 0 || gh <= 0) return [];

    const visited = new Uint8Array(gw * gh);
    const minSidePx = Math.max(6, Math.round(Math.min(width, height) * 0.014));
    const maxSidePx = Math.max(24, Math.round(Math.min(width, height) * 0.095));

    const candidates = [];
    const queue = [];

    for (let gy = 0; gy < gh; gy++) {
      for (let gx = 0; gx < gw; gx++) {
        const gIdx = gy * gw + gx;
        if (visited[gIdx]) continue;
        const px = x0 + gx * step;
        const py = y0 + gy * step;
        if (gray[py * width + px] >= darkThreshold) continue;

        visited[gIdx] = 1;
        queue.length = 0;
        queue.push(gx, gy);
        let qHead = 0;

        let count = 0;
        let sumX = 0;
        let sumY = 0;
        let minGX = gx;
        let maxGX = gx;
        let minGY = gy;
        let maxGY = gy;

        while (qHead < queue.length) {
          const cx = queue[qHead++];
          const cy = queue[qHead++];
          count++;
          sumX += x0 + cx * step;
          sumY += y0 + cy * step;
          if (cx < minGX) minGX = cx;
          if (cx > maxGX) maxGX = cx;
          if (cy < minGY) minGY = cy;
          if (cy > maxGY) maxGY = cy;

          const neighbors = [
            [cx + 1, cy],
            [cx - 1, cy],
            [cx, cy + 1],
            [cx, cy - 1]
          ];
          for (let n = 0; n < 4; n++) {
            const nx = neighbors[n][0];
            const ny = neighbors[n][1];
            if (nx < 0 || nx >= gw || ny < 0 || ny >= gh) continue;
            const nIdx = ny * gw + nx;
            if (visited[nIdx]) continue;
            const npx = x0 + nx * step;
            const npy = y0 + ny * step;
            if (gray[npy * width + npx] < darkThreshold) {
              visited[nIdx] = 1;
              queue.push(nx, ny);
            }
          }
        }

        const minPxX = x0 + minGX * step;
        const maxPxX = x0 + maxGX * step;
        const minPxY = y0 + minGY * step;
        const maxPxY = y0 + maxGY * step;
        const bw = (maxGX - minGX + 1) * step;
        const bh = (maxGY - minGY + 1) * step;
        const bboxCells = (maxGX - minGX + 1) * (maxGY - minGY + 1);
        const fillRatio = count / Math.max(1, bboxCells);
        const aspect = bw / Math.max(1, bh);

        if (
          bw >= minSidePx && bh >= minSidePx &&
          bw <= maxSidePx && bh <= maxSidePx &&
          aspect >= 0.65 && aspect <= 1.55 &&
          fillRatio >= 0.48
        ) {
          const sq = evaluateSquareCandidate(
            gray, width, height, darkThreshold, minPxX, maxPxX, minPxY, maxPxY
          );
          if (sq.isSquare) {
            candidates.push({
              x: Number((sumX / count).toFixed(2)),
              y: Number((sumY / count).toFixed(2)),
              area: count * step * step,
              fillRatio: sq.exactFill,
              cornerDark: sq.cornerDark
            });
          }
        }
      }
    }

    return candidates;
  }

  function quadArea(tl, tr, br, bl) {
    const pts = [tl, tr, br, bl];
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % 4];
      s += a.x * b.y - b.x * a.y;
    }
    return Math.abs(s) / 2;
  }

  function searchQuadFromBlobs(L, R, width, height) {
    let bestQuad = null;
    let bestScore = -Infinity;

    for (let i = 0; i < L.length; i++) {
      for (let j = i + 1; j < L.length; j++) {
        const tl = L[i].y < L[j].y ? L[i] : L[j];
        const bl = L[i].y < L[j].y ? L[j] : L[i];
        const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
        if (leftH < height * 0.18) continue;

        for (let k = 0; k < R.length; k++) {
          for (let m = k + 1; m < R.length; m++) {
            const tr = R[k].y < R[m].y ? R[k] : R[m];
            const br = R[k].y < R[m].y ? R[m] : R[k];
            if (tr.x <= tl.x || br.x <= bl.x) continue;
            const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);
            if (rightH < height * 0.18) continue;

            // De-foreshorten observed corner areas via exact projective Jacobian (w^3)
            const qH = computeHomography({ tl, tr, br, bl });
            const normCornerAreas = [
              tl.area * Math.pow(Math.max(0.25, qH[8]), 3),
              tr.area * Math.pow(Math.max(0.25, qH[6] + qH[8]), 3),
              br.area * Math.pow(Math.max(0.25, qH[6] + qH[7] + qH[8]), 3),
              bl.area * Math.pow(Math.max(0.25, qH[7] + qH[8]), 3)
            ];
            const areasSorted = normCornerAreas.slice().sort((a, b) => a - b);
            const smallThreeRatio = areasSorted[0] / Math.max(1, areasSorted[2]);
            const maxToMedian = areasSorted[3] / Math.max(1, areasSorted[1]);
            if (smallThreeRatio < 0.35 || maxToMedian > 3.2) continue;

            const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
            const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
            if (topW < width * 0.35 || botW < width * 0.35) continue;

            const wRatio = Math.min(topW, botW) / Math.max(topW, botW);
            const hRatio = Math.min(leftH, rightH) / Math.max(leftH, rightH);
            if (wRatio < 0.55 || hRatio < 0.55) continue;

            const topSlope = Math.abs(tr.y - tl.y) / topW;
            const botSlope = Math.abs(br.y - bl.y) / botW;
            if (topSlope > 0.30 || botSlope > 0.30) continue;

            const area = quadArea(tl, tr, br, bl);
            if (area < width * height * 0.12) continue;

            const squareQuality = (tl.cornerDark + tr.cornerDark + br.cornerDark + bl.cornerDark) / 4;
            const fillQuality = (tl.fillRatio + tr.fillRatio + br.fillRatio + bl.fillRatio) / 4;
            const rectQuality = wRatio + hRatio + smallThreeRatio - (topSlope + botSlope) * 2;
            const areaBonus = (area / (width * height)) * 1.2;
            const totalScore = squareQuality * 3 + fillQuality * 2 + rectQuality * 2 + areaBonus;

            if (totalScore > bestScore) {
              bestScore = totalScore;
              bestQuad = {
                tl: { x: tl.x, y: tl.y, area: tl.area },
                tr: { x: tr.x, y: tr.y, area: tr.area },
                br: { x: br.x, y: br.y, area: br.area },
                bl: { x: bl.x, y: bl.y, area: bl.area }
              };
            }
          }
        }
      }
    }

    return bestQuad;
  }

  function detectFiducialCorners(imageData) {
    if (!imageData || !imageData.width || !imageData.height || !imageData.data) return null;
    const { width, height } = imageData;
    const { gray, minVal, maxVal } = toGrayscale(imageData);

    if (maxVal - minVal < 45) return null;

    const otsu = computeOtsuThreshold(gray);
    const adaptiveDark = Math.round(minVal + (maxVal - minVal) * 0.45);
    const darkThreshold = Math.min(otsu, Math.max(85, adaptiveDark));
    const rankBlob = (b) => b.cornerDark * 2 + b.fillRatio;

    // Fast primary pass: edges 0..32% and 68..100%
    const leftBlobs = findSquareBlobsInRegion(gray, width, height, darkThreshold, {
      x0: 0,
      y0: 0,
      x1: width * 0.32,
      y1: height - 1
    });
    const rightBlobs = findSquareBlobsInRegion(gray, width, height, darkThreshold, {
      x0: width * 0.68,
      y0: 0,
      x1: width - 1,
      y1: height - 1
    });

    if (leftBlobs.length >= 2 && rightBlobs.length >= 2) {
      leftBlobs.sort((a, b) => rankBlob(b) - rankBlob(a));
      rightBlobs.sort((a, b) => rankBlob(b) - rankBlob(a));
      const primary = searchQuadFromBlobs(leftBlobs.slice(0, 10), rightBlobs.slice(0, 10), width, height);
      if (primary) return primary;
    }

    // Fallback pass for 90/270-degree rotated sheets with essay block on left or right
    const wideLeft = findSquareBlobsInRegion(gray, width, height, darkThreshold, {
      x0: 0,
      y0: 0,
      x1: width * 0.52,
      y1: height - 1
    });
    const wideRight = findSquareBlobsInRegion(gray, width, height, darkThreshold, {
      x0: width * 0.48,
      y0: 0,
      x1: width - 1,
      y1: height - 1
    });
    if (wideLeft.length < 2 || wideRight.length < 2) return null;
    wideLeft.sort((a, b) => rankBlob(b) - rankBlob(a));
    wideRight.sort((a, b) => rankBlob(b) - rankBlob(a));
    return searchQuadFromBlobs(wideLeft.slice(0, 12), wideRight.slice(0, 12), width, height);
  }

  /**
   * Detects asymmetric enlarged Top-Left fiducial (24x24 vs 18x18) and cyclically
   * rotates corner order so TL is always the true document top-left before Homography.
   * Returns CSS clockwise rotation degrees (0 | 90 | 180 | 270) to render image upright.
   */
  function orientFiducialCorners(corners) {
    if (!corners || !corners.tl || !corners.tr || !corners.br || !corners.bl) {
      return { corners, detectedRotation: 0 };
    }
    const pts = [corners.tl, corners.tr, corners.br, corners.bl];
    const hasAreas = pts.every(p => Number.isFinite(p.area) && p.area > 0);
    if (!hasAreas) {
      return { corners, detectedRotation: 0 };
    }

    // Factor out projective perspective foreshortening using exact Homography w^3 Jacobian scale
    const H = computeHomography(corners);
    const uvCorners = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const normAreas = pts.map((p, idx) => {
      const wVal = Math.max(0.25, H[6] * uvCorners[idx][0] + H[7] * uvCorners[idx][1] + H[8]);
      return p.area * wVal * wVal * wVal;
    });

    let maxIdx = 0;
    for (let i = 1; i < 4; i++) {
      if (normAreas[i] > normAreas[maxIdx]) maxIdx = i;
    }
    const others = normAreas.filter((_, i) => i !== maxIdx).sort((a, b) => a - b);
    const medianOther = others[1];
    if (normAreas[maxIdx] < 1.38 * medianOther) {
      return { corners, detectedRotation: 0 };
    }

    const rotMap = [0, 270, 180, 90];
    return {
      corners: {
        tl: pts[maxIdx],
        tr: pts[(maxIdx + 1) % 4],
        br: pts[(maxIdx + 2) % 4],
        bl: pts[(maxIdx + 3) % 4]
      },
      detectedRotation: rotMap[maxIdx]
    };
  }

  /**
   * Closed-form 3x3 projective homography mapping unit square [0,1]x[0,1]
   * onto arbitrary convex quadrilateral { tl, tr, br, bl }.
   */
  function computeHomography(corners) {
    const x0 = corners.tl.x, y0 = corners.tl.y;
    const x1 = corners.tr.x, y1 = corners.tr.y;
    const x2 = corners.br.x, y2 = corners.br.y;
    const x3 = corners.bl.x, y3 = corners.bl.y;

    const dx1 = x1 - x2;
    const dx2 = x3 - x2;
    const sx = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2;
    const dy2 = y3 - y2;
    const sy = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1;

    const H = new Float64Array(9);
    if ((Math.abs(sx) < 1e-6 && Math.abs(sy) < 1e-6) || Math.abs(det) < 1e-9) {
      H[0] = x1 - x0;
      H[1] = x3 - x0;
      H[2] = x0;
      H[3] = y1 - y0;
      H[4] = y3 - y0;
      H[5] = y0;
      H[6] = 0;
      H[7] = 0;
      H[8] = 1;
      return H;
    }

    const h6 = (sx * dy2 - dx2 * sy) / det;
    const h7 = (dx1 * sy - sx * dy1) / det;
    H[0] = x1 - x0 + h6 * x1;
    H[1] = x3 - x0 + h7 * x3;
    H[2] = x0;
    H[3] = y1 - y0 + h6 * y1;
    H[4] = y3 - y0 + h7 * y3;
    H[5] = y0;
    H[6] = h6;
    H[7] = h7;
    H[8] = 1;
    return H;
  }

  function projectHomography(H, u, v) {
    const w = H[6] * u + H[7] * v + H[8];
    const invW = Math.abs(w) > 1e-9 ? 1 / w : 1;
    return {
      x: (H[0] * u + H[1] * v + H[2]) * invW,
      y: (H[3] * u + H[4] * v + H[5]) * invW
    };
  }

  function computeLocalCellGeometry(H, u, v, rU, rV) {
    const p0 = projectHomography(H, u, v);
    const pR = projectHomography(H, u + rU, v);
    const pD = projectHomography(H, u, v + rV);
    const dxU = pR.x - p0.x;
    const dyU = pR.y - p0.y;
    const dxV = pD.x - p0.x;
    const dyV = pD.y - p0.y;
    const lenU = Math.hypot(dxU, dyU);
    const lenV = Math.hypot(dxV, dyV);
    const bubbleR = Math.max(4, Math.min(lenU, lenV));
    const basis = (lenU > 1e-4 && lenV > 1e-4)
      ? { ux: dxU / lenU, uy: dyU / lenU, vx: dxV / lenV, vy: dyV / lenV }
      : { ux: 1, uy: 0, vx: 0, vy: 1 };
    return { x: p0.x, y: p0.y, bubbleR, lenU, lenV, basis };
  }

  function computeFrameSharpness(imageDataOrGray, optWidth, optHeight) {
    let gray;
    let width;
    let height;
    if (imageDataOrGray && imageDataOrGray.data && imageDataOrGray.width && imageDataOrGray.height) {
      width = imageDataOrGray.width;
      height = imageDataOrGray.height;
      gray = toGrayscale(imageDataOrGray).gray;
    } else if (imageDataOrGray && optWidth && optHeight) {
      gray = imageDataOrGray;
      width = optWidth;
      height = optHeight;
    } else {
      return 0;
    }

    const x0 = Math.max(2, Math.floor(width * 0.12));
    const x1 = Math.min(width - 3, Math.ceil(width * 0.88));
    const y0 = Math.max(2, Math.floor(height * 0.12));
    const y1 = Math.min(height - 3, Math.ceil(height * 0.88));

    let count = 0;
    let sum = 0;
    let sumSq = 0;
    for (let y = y0; y <= y1; y += 2) {
      const row = y * width;
      for (let x = x0; x <= x1; x += 2) {
        const idx = row + x;
        const lap = 4 * gray[idx] - gray[idx - 1] - gray[idx + 1] - gray[idx - width] - gray[idx + width];
        sum += lap;
        sumSq += lap * lap;
        count++;
      }
    }
    if (count < 4) return 0;
    const mean = sum / count;
    const variance = Math.max(0, sumSq / count - mean * mean);
    return Number(Math.sqrt(variance).toFixed(2));
  }

  function sampleLocalPaperReference(gray, width, height, cx, cy, outerR1, outerR2) {
    const r1Sq = outerR1 * outerR1;
    const r2Sq = outerR2 * outerR2;
    const samples = [];
    const yStart = Math.max(0, Math.floor(cy - outerR2));
    const yEnd = Math.min(height - 1, Math.ceil(cy + outerR2));
    const xStart = Math.max(0, Math.floor(cx - outerR2));
    const xEnd = Math.min(width - 1, Math.ceil(cx + outerR2));

    for (let py = yStart; py <= yEnd; py += 2) {
      const dy = py - cy;
      for (let px = xStart; px <= xEnd; px += 2) {
        const dx = px - cx;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r1Sq && d2 <= r2Sq) {
          samples.push(gray[py * width + px]);
        }
      }
    }
    if (samples.length < 4) return null;
    samples.sort((a, b) => a - b);
    return samples[Math.floor(samples.length * 0.25)];
  }

  /**
   * Extracts multi-mark ink features strictly inside the inscribed disk (0.76 * bubbleR)
   * using local tangent basis vectors so checkmarks (✓), crosses (X), and fills (●)
   * remain accurate across 0/90/180/270 rotations and perspective tilts.
   */
  function classifyOptionCell(gray, width, height, cx, cy, bubbleR, localThreshold, basis) {
    const half = Math.max(3, bubbleR * 0.76);
    const halfSq = half * half;
    const band = Math.max(1.8, half * 0.30);
    const centerBound = half * 0.38;
    const outerBound = half * 0.44;
    const outerDiagMin = half * 0.56;

    const ux = basis ? basis.ux : 1;
    const uy = basis ? basis.uy : 0;
    const vx = basis ? basis.vx : 0;
    const vy = basis ? basis.vy : 1;

    const iHalf = Math.ceil(half);

    let total = 0;
    let dark = 0;
    let minDX = half;
    let maxDX = -half;
    let minDY = half;
    let maxDY = -half;

    let diagMainDark = 0;
    let diagMainTotal = 0;
    let diagAntiDark = 0;
    let diagAntiTotal = 0;
    let centerDark = 0;
    let centerTotal = 0;

    let tlDark = 0, tlTotal = 0;
    let trDark = 0, trTotal = 0;
    let blDark = 0, blTotal = 0;
    let brDark = 0, brTotal = 0;
    let bottomMidDark = 0, bottomMidTotal = 0;

    let outerTL = 0, outerTR = 0, outerBL = 0, outerBR = 0;

    for (let dy = -iHalf; dy <= iHalf; dy++) {
      const dySq = dy * dy;
      for (let dx = -iHalf; dx <= iHalf; dx++) {
        const dSq = dx * dx + dySq;
        if (dSq > halfSq) continue;

        const px = Math.round(cx + dx * ux + dy * vx);
        const py = Math.round(cy + dx * uy + dy * vy);
        if (px < 0 || px >= width || py < 0 || py >= height) continue;

        total++;
        const isDark = gray[py * width + px] < localThreshold;
        if (isDark) {
          dark++;
          if (dx < minDX) minDX = dx;
          if (dx > maxDX) maxDX = dx;
          if (dy < minDY) minDY = dy;
          if (dy > maxDY) maxDY = dy;
        }

        if (Math.abs(dx - dy) <= band) {
          diagMainTotal++;
          if (isDark) diagMainDark++;
        }
        if (Math.abs(dx + dy) <= band) {
          diagAntiTotal++;
          if (isDark) diagAntiDark++;
        }
        if (Math.abs(dx) <= centerBound && Math.abs(dy) <= centerBound) {
          centerTotal++;
          if (isDark) centerDark++;
        }
        if (dy > half * 0.15 && Math.abs(dx) <= half * 0.55) {
          bottomMidTotal++;
          if (isDark) bottomMidDark++;
        }

        const isOuter = dSq >= outerDiagMin * outerDiagMin;
        if (dx <= 0 && dy <= 0) {
          tlTotal++;
          if (isDark) {
            tlDark++;
            if (isOuter && dx <= -outerBound * 0.6 && dy <= -outerBound * 0.6) outerTL++;
          }
        } else if (dx > 0 && dy <= 0) {
          trTotal++;
          if (isDark) {
            trDark++;
            if (isOuter && dx >= outerBound * 0.6 && dy <= -outerBound * 0.6) outerTR++;
          }
        } else if (dx <= 0 && dy > 0) {
          blTotal++;
          if (isDark) {
            blDark++;
            if (isOuter && dx <= -outerBound * 0.6 && dy >= outerBound * 0.6) outerBL++;
          }
        } else {
          brTotal++;
          if (isDark) {
            brDark++;
            if (isOuter && dx >= outerBound * 0.6 && dy >= outerBound * 0.6) outerBR++;
          }
        }
      }
    }

    const darkRatio = total > 0 ? dark / total : 0;
    const spanX = dark > 0 ? Math.min(1, (maxDX - minDX) / (2 * half)) : 0;
    const spanY = dark > 0 ? Math.min(1, (maxDY - minDY) / (2 * half)) : 0;
    const diagMain = diagMainTotal > 0 ? diagMainDark / diagMainTotal : 0;
    const diagAnti = diagAntiTotal > 0 ? diagAntiDark / diagAntiTotal : 0;
    const cDark = centerTotal > 0 ? centerDark / centerTotal : 0;
    const qTL = tlTotal > 0 ? tlDark / tlTotal : 0;
    const qTR = trTotal > 0 ? trDark / trTotal : 0;
    const qBL = blTotal > 0 ? blDark / blTotal : 0;
    const qBR = brTotal > 0 ? brDark / brTotal : 0;
    const bMid = bottomMidTotal > 0 ? bottomMidDark / bottomMidTotal : 0;
    const outerArms = (outerTL > 0 ? 1 : 0) + (outerTR > 0 ? 1 : 0) + (outerBL > 0 ? 1 : 0) + (outerBR > 0 ? 1 : 0);

    return {
      darkRatio: Number(darkRatio.toFixed(3)),
      spanX: Number(spanX.toFixed(3)),
      spanY: Number(spanY.toFixed(3)),
      diagMain: Number(diagMain.toFixed(3)),
      diagAnti: Number(diagAnti.toFixed(3)),
      centerDark: Number(cDark.toFixed(3)),
      tlDark: Number(qTL.toFixed(3)),
      trDark: Number(qTR.toFixed(3)),
      blDark: Number(qBL.toFixed(3)),
      brDark: Number(qBR.toFixed(3)),
      bottomMidDark: Number(bMid.toFixed(3)),
      outerArms,
      outerTR
    };
  }

  function decideCellMark(feat, rowBaseline, markStyle) {
    const style = markStyle || 'auto';
    const excess = feat.darkRatio - rowBaseline;

    const allowFill = style === 'auto' || style === 'fill';
    const allowCross = style === 'auto' || style === 'cross';
    const allowCheck = style === 'auto' || style === 'check';

    // 1. Solid filled bubble / box (high uniform density >= 0.52, or >= 0.34 when not an X stroke)
    const isCrossShape =
      feat.darkRatio >= 0.08 &&
      feat.darkRatio < 0.52 &&
      excess >= 0.055 &&
      feat.spanX >= 0.45 &&
      feat.spanY >= 0.45 &&
      feat.diagMain >= 0.22 &&
      feat.diagAnti >= 0.22 &&
      feat.centerDark >= 0.10 &&
      feat.outerArms >= 3;

    if (allowFill && feat.darkRatio >= 0.34 && excess >= 0.14 && feat.centerDark >= 0.40 && !isCrossShape) {
      return { state: 'marked', mark: 'fill', strength: 1 + feat.darkRatio };
    }

    // 2. Cross (X): spans outward across both diagonals with dark center & >=3 outer corner arms
    if (allowCross && isCrossShape) {
      return { state: 'marked', mark: 'cross', strength: 0.7 + feat.darkRatio };
    }

    // 3. Checkmark (✓): asymmetric stroke from lower-left/bottom-mid rising to outer upper-right
    const isCheck = allowCheck &&
      feat.darkRatio >= 0.065 &&
      excess >= 0.05 &&
      feat.spanX >= 0.42 &&
      feat.spanY >= 0.42 &&
      feat.outerTR > 0 &&
      feat.trDark >= 0.07 &&
      (feat.bottomMidDark >= 0.07 || feat.blDark >= 0.07) &&
      (feat.diagAnti >= 0.16 || feat.trDark > feat.tlDark * 1.4);

    if (isCheck) {
      return { state: 'marked', mark: 'check', strength: 0.65 + feat.darkRatio };
    }

    // 4. Borderline / partial / smudge
    if (feat.darkRatio >= 0.20 || excess >= 0.09) {
      return { state: 'unclear', mark: 'fill', strength: feat.darkRatio };
    }

    return { state: 'empty', mark: 'none', strength: feat.darkRatio };
  }

  function resolveSingleSelectCells(cells, H, gray, width, height, otsu, markStyle) {
    const cellFeatures = cells.map(cell => {
      const geom = computeLocalCellGeometry(H, cell.u, cell.v, cell.rU, cell.rV);
      const localPaper = sampleLocalPaperReference(gray, width, height, geom.x, geom.y, geom.bubbleR * 1.25, geom.bubbleR * 1.9);
      const localThreshold = localPaper !== null
        ? Math.max(28, Math.min(175, localPaper - Math.max(36, localPaper * 0.42)))
        : Math.min(otsu, 148);
      const feat = classifyOptionCell(gray, width, height, geom.x, geom.y, geom.bubbleR, localThreshold, geom.basis);
      return { opt: cell.opt, feat };
    });

    const minRatio = cellFeatures.reduce((m, x) => Math.min(m, x.feat.darkRatio), 1);
    const rowBaseline = minRatio < 0.065 ? minRatio : 0;
    const classified = cellFeatures.map(x => ({
      opt: x.opt,
      ratio: x.feat.darkRatio,
      ...decideCellMark(x.feat, rowBaseline, markStyle)
    }));

    const marked = classified.filter(x => x.state === 'marked').sort((a, b) => b.strength - a.strength);
    const unclear = classified.filter(x => x.state === 'unclear').sort((a, b) => b.ratio - a.ratio);

    let answer = '';
    let flag = 'empty';
    let mark = 'none';

    if (marked.length === 1 && unclear.length === 0) {
      answer = marked[0].opt;
      flag = 'ok';
      mark = marked[0].mark;
    } else if (marked.length >= 2) {
      const gap = marked[0].ratio - marked[1].ratio;
      if (marked[0].mark === 'fill' && marked[1].mark === 'fill' && gap >= 0.25 && marked[1].ratio < 0.36) {
        answer = marked[0].opt;
        flag = 'ok';
        mark = 'fill';
      } else {
        answer = '';
        flag = 'double';
        mark = 'double';
      }
    } else if (marked.length === 1 && unclear.length > 0) {
      const heavySmudge = unclear[0].ratio >= 0.24;
      if (!heavySmudge && (marked[0].ratio - unclear[0].ratio >= 0.12 || marked[0].mark !== 'fill')) {
        answer = marked[0].opt;
        flag = 'ok';
        mark = marked[0].mark;
      } else {
        answer = marked[0].opt;
        flag = 'unclear';
        mark = marked[0].mark;
      }
    } else if (unclear.length > 0) {
      answer = unclear[0].opt;
      flag = 'unclear';
      mark = unclear[0].mark;
    }

    return { answer, flag, mark, marked, unclear };
  }

  function sampleUnifiedGridOMR(imageData, configOrKey, corners) {
    const c = extractOmrCounts(configOrKey);
    const layout = buildUnifiedOmrLayout(configOrKey);
    const { width, height } = imageData;
    const { gray } = toGrayscale(imageData);
    const otsu = computeOtsuThreshold(gray);
    const H = computeHomography(corners);

    const result = {
      detectedAbsen: null,
      idConfidence: 'none',
      packet: 'A',
      packetConfidence: 'none',
      pgAnswers: Array(c.pgCount).fill(''),
      pgFlags: Array(c.pgCount).fill('empty'),
      pgMarks: Array(c.pgCount).fill('none'),
      pgKompleksAnswers: Array.from({ length: c.pgKompleksCount }, () => []),
      pgKompleksFlags: Array(c.pgKompleksCount).fill('empty'),
      pgKompleksMarks: Array.from({ length: c.pgKompleksCount }, () => []),
      benarSalahAnswers: Array(c.benarSalahCount).fill(''),
      benarSalahFlags: Array(c.benarSalahCount).fill('empty'),
      benarSalahMarks: Array(c.benarSalahCount).fill('none'),
      menjodohkanAnswers: Array(c.menjodohkanCount).fill(''),
      menjodohkanFlags: Array(c.menjodohkanCount).fill('empty'),
      menjodohkanMarks: Array(c.menjodohkanCount).fill('none'),
      details: []
    };

    // 1. Decode 12-bit binary ID strip (LJK Personalisasi)
    // Sample paper brightness strictly above/below the rectangular bit cell and
    // measure dark ratio inside the rectangular bit footprint to avoid self-poisoning on wide aspect ratios.
    if (layout.binaryStrip && Array.isArray(layout.binaryStrip.cells)) {
      const bitRatios = layout.binaryStrip.cells.map(cell => {
        const geom = computeLocalCellGeometry(H, cell.u, cell.v, cell.rU, cell.rV);
        const { ux, uy, vx, vy } = geom.basis;
        const hw = Math.max(2, geom.lenU);
        const hh = Math.max(2, geom.lenV);

        const paperSamples = [];
        const pStepX = Math.max(1, Math.round(hw * 0.4));
        const pStepY = Math.max(1, Math.round(hh * 0.4));
        for (const sign of [-1, 1]) {
          for (let dy = Math.round(hh * 1.65); dy <= Math.round(hh * 2.85); dy += pStepY) {
            const sdy = sign * dy;
            for (let dx = -Math.round(hw * 0.8); dx <= Math.round(hw * 0.8); dx += pStepX) {
              const px = Math.round(geom.x + dx * ux + sdy * vx);
              const py = Math.round(geom.y + dx * uy + sdy * vy);
              if (px >= 0 && px < width && py >= 0 && py < height) {
                paperSamples.push(gray[py * width + px]);
              }
            }
          }
        }
        let localPaper = null;
        if (paperSamples.length >= 4) {
          paperSamples.sort((a, b) => a - b);
          localPaper = paperSamples[Math.floor(paperSamples.length * 0.75)];
        }
        const localThreshold = localPaper !== null
          ? Math.max(28, Math.min(185, localPaper - Math.max(36, localPaper * 0.36)))
          : Math.min(otsu, 150);

        const inW = Math.max(2, Math.floor(hw * 0.65));
        const inH = Math.max(2, Math.floor(hh * 0.65));
        let total = 0;
        let dark = 0;
        for (let dy = -inH; dy <= inH; dy++) {
          for (let dx = -inW; dx <= inW; dx++) {
            const px = Math.round(geom.x + dx * ux + dy * vx);
            const py = Math.round(geom.y + dx * uy + dy * vy);
            if (px < 0 || px >= width || py < 0 || py >= height) continue;
            total++;
            if (gray[py * width + px] < localThreshold) dark++;
          }
        }
        return total > 0 ? dark / total : 0;
      });
      const decoded = decodeBinaryStrip(bitRatios);
      result.detectedAbsen = decoded.absen;
      result.idConfidence = decoded.confidence;
      result.packet = decoded.packet;
      result.packetConfidence = decoded.valid ? 'ok' : 'unclear';
    }

    // 2. Decode 2-digit Absen bubble grid (LJK Umum Fotokopi)
    if (layout.idBubbleRows && layout.idBubbleRows.length === 2) {
      const tensRes = resolveSingleSelectCells(layout.idBubbleRows[0].cells, H, gray, width, height, otsu, c.markStyle);
      const onesRes = resolveSingleSelectCells(layout.idBubbleRows[1].cells, H, gray, width, height, otsu, c.markStyle);
      if (tensRes.flag === 'ok' && onesRes.flag === 'ok') {
        const num = parseInt(tensRes.answer, 10) * 10 + parseInt(onesRes.answer, 10);
        if (num >= 1 && num <= 99) {
          result.detectedAbsen = num;
          result.idConfidence = 'ok';
        } else {
          result.detectedAbsen = null;
          result.idConfidence = 'unclear';
        }
      } else if (tensRes.flag === 'empty' && onesRes.flag === 'empty') {
        result.detectedAbsen = null;
        result.idConfidence = 'none';
      } else {
        result.detectedAbsen = null;
        result.idConfidence = 'unclear';
      }
    }

    // 3. Decode Packet A/B bubble cells (for bubble2 or none+ab)
    if (layout.packetCells && layout.packetCells.length >= 2) {
      const pktRes = resolveSingleSelectCells(layout.packetCells, H, gray, width, height, otsu, c.markStyle);
      if (pktRes.flag === 'ok' && (pktRes.answer === 'A' || pktRes.answer === 'B')) {
        result.packet = pktRes.answer;
        result.packetConfidence = 'ok';
      } else if (pktRes.flag === 'empty') {
        result.packet = 'A';
        result.packetConfidence = 'none';
      } else {
        result.packet = pktRes.answer === 'B' ? 'B' : 'A';
        result.packetConfidence = 'unclear';
      }
    }

    // 4. Decode all question rows using Homography + tangent-aligned cell sampling
    layout.rows.forEach(row => {
      if (row.multiSelect) {
        const cellFeatures = row.cells.map(cell => {
          const geom = computeLocalCellGeometry(H, cell.u, cell.v, cell.rU, cell.rV);
          const localPaper = sampleLocalPaperReference(gray, width, height, geom.x, geom.y, geom.bubbleR * 1.25, geom.bubbleR * 1.9);
          const localThreshold = localPaper !== null
            ? Math.max(28, Math.min(175, localPaper - Math.max(36, localPaper * 0.42)))
            : Math.min(otsu, 148);
          const feat = classifyOptionCell(gray, width, height, geom.x, geom.y, geom.bubbleR, localThreshold, geom.basis);
          return { opt: cell.opt, feat };
        });

        const minRatio = cellFeatures.reduce((m, x) => Math.min(m, x.feat.darkRatio), 1);
        const rowBaseline = minRatio < 0.065 ? minRatio : 0;
        const classified = cellFeatures.map(x => ({
          opt: x.opt,
          ratio: x.feat.darkRatio,
          ...decideCellMark(x.feat, rowBaseline, c.markStyle)
        }));
        const marked = classified.filter(x => x.state === 'marked').sort((a, b) => b.strength - a.strength);
        const unclear = classified.filter(x => x.state === 'unclear').sort((a, b) => b.ratio - a.ratio);

        const chosen = marked.map(x => x.opt).sort();
        const chosenMarks = chosen.map(opt => {
          const found = marked.find(m => m.opt === opt);
          return found ? found.mark : 'none';
        });
        let flag = 'empty';
        if (unclear.length > 0) flag = 'unclear';
        else if (chosen.length > 0) flag = 'ok';

        result.pgKompleksAnswers[row.index] = chosen;
        result.pgKompleksFlags[row.index] = flag;
        result.pgKompleksMarks[row.index] = chosenMarks;
        result.details.push({ section: row.section, num: row.num, answers: chosen, flag, marks: chosenMarks });
        return;
      }

      const resolved = resolveSingleSelectCells(row.cells, H, gray, width, height, otsu, c.markStyle);
      if (row.section === 'pg') {
        result.pgAnswers[row.index] = resolved.answer;
        result.pgFlags[row.index] = resolved.flag;
        result.pgMarks[row.index] = resolved.mark;
      } else if (row.section === 'benarSalah') {
        result.benarSalahAnswers[row.index] = resolved.answer;
        result.benarSalahFlags[row.index] = resolved.flag;
        result.benarSalahMarks[row.index] = resolved.mark;
      } else if (row.section === 'menjodohkan') {
        result.menjodohkanAnswers[row.index] = resolved.answer;
        result.menjodohkanFlags[row.index] = resolved.flag;
        result.menjodohkanMarks[row.index] = resolved.mark;
      }
      result.details.push({ section: row.section, num: row.num, answer: resolved.answer, flag: resolved.flag, mark: resolved.mark });
    });

    return result;
  }

  function sampleGridOMR(imageData, config, corners) {
    return sampleUnifiedGridOMR(imageData, config, corners);
  }

  function analyzeOmrImageData(imageData, configOrKey, manualCorners) {
    const c = extractOmrCounts(configOrKey);
    const hasManual = Boolean(
      manualCorners && manualCorners.tl && manualCorners.tr && manualCorners.br && manualCorners.bl
    );

    if (hasManual) {
      const sampled = sampleUnifiedGridOMR(imageData, configOrKey, manualCorners);
      return {
        omrMode: 'calibrated',
        corners: manualCorners,
        detectedRotation: 0,
        ...sampled
      };
    }

    const detected = detectFiducialCorners(imageData);
    if (detected) {
      const oriented = orientFiducialCorners(detected);
      const sampled = sampleUnifiedGridOMR(imageData, configOrKey, oriented.corners);
      return {
        omrMode: 'auto',
        corners: oriented.corners,
        detectedRotation: oriented.detectedRotation,
        ...sampled
      };
    }

    return {
      omrMode: 'manual',
      corners: null,
      detectedRotation: 0,
      detectedAbsen: null,
      idConfidence: 'none',
      packet: 'A',
      packetConfidence: 'none',
      pgAnswers: Array(c.pgCount).fill(''),
      pgFlags: Array(c.pgCount).fill('unclear'),
      pgMarks: Array(c.pgCount).fill('none'),
      pgKompleksAnswers: Array.from({ length: c.pgKompleksCount }, () => []),
      pgKompleksFlags: Array(c.pgKompleksCount).fill('unclear'),
      pgKompleksMarks: Array.from({ length: c.pgKompleksCount }, () => []),
      benarSalahAnswers: Array(c.benarSalahCount).fill(''),
      benarSalahFlags: Array(c.benarSalahCount).fill('unclear'),
      benarSalahMarks: Array(c.benarSalahCount).fill('none'),
      menjodohkanAnswers: Array(c.menjodohkanCount).fill(''),
      menjodohkanFlags: Array(c.menjodohkanCount).fill('unclear'),
      menjodohkanMarks: Array(c.menjodohkanCount).fill('none'),
      details: []
    };
  }

  const api = {
    computeLjkLayout,
    getBubbleNormalizedPos,
    buildUnifiedOmrLayout,
    encodeBinaryStrip,
    decodeBinaryStrip,
    computeHomography,
    projectHomography,
    orientFiducialCorners,
    computeFrameSharpness,
    classifyOptionCell,
    computeOtsuThreshold,
    detectFiducialCorners,
    sampleGridOMR,
    sampleUnifiedGridOMR,
    analyzeOmrImageData
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.SIKOREKSI = global.SIKOREKSI || {};
    global.SIKOREKSI.omr = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
