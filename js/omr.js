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
      markStyle: cfg.markStyle || 'auto'
    };
  }

  /**
   * Builds deterministic normalized coordinates inside the [0,1]x[0,1] 4-fiducial frame
   * covering all active OMR sections (PG, PG Kompleks, Benar/Salah, Menjodohkan).
   * When only PG is active, coordinates match v1 getBubbleNormalizedPos() 100%.
   */
  function buildUnifiedOmrLayout(configOrKey) {
    const c = extractOmrCounts(configOrKey);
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

    // Legacy 100% identical path when only PG exists
    if (activeSections.length === 1 && activeSections[0].key === 'pg') {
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
        sections: activeSections,
        headers: [],
        rows
      };
    }

    // Unified multi-section packing into slots (header slot + question slots)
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
      return { cols: 1, rowsPerCol: 0, sections: [], headers: [], rows: [] };
    }

    const maxPerCol = 22;
    const cols = Math.min(5, Math.max(1, Math.ceil(slots.length / maxPerCol)));
    const rowsPerCol = Math.ceil(slots.length / cols);

    const padX = 0.055;
    const padY = 0.06;
    const usableW = 1 - 2 * padX;
    const usableH = 1 - 2 * padY;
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
      const v = padY + (slotRow + 0.5) * rowStep;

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

    return { cols, rowsPerCol, sections: activeSections, headers, rows };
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

    let exMinX = rx1;
    let exMaxX = rx0;
    let exMinY = ry1;
    let exMaxY = ry0;
    let darkTotal = 0;

    for (let y = ry0; y <= ry1; y++) {
      const rowOff = y * width;
      for (let x = rx0; x <= rx1; x++) {
        if (gray[rowOff + x] < darkThreshold) {
          darkTotal++;
          if (x < exMinX) exMinX = x;
          if (x > exMaxX) exMaxX = x;
          if (y < exMinY) exMinY = y;
          if (y > exMaxY) exMaxY = y;
        }
      }
    }

    if (darkTotal === 0 || exMaxX <= exMinX || exMaxY <= exMinY) {
      return { exactFill: 0, cornerDark: 0 };
    }

    const bw = exMaxX - exMinX + 1;
    const bh = exMaxY - exMinY + 1;
    const exactFill = darkTotal / (bw * bh);

    const probes = [
      [exMinX + 1, exMinY + 1],
      [exMaxX - 1, exMinY + 1],
      [exMaxX - 1, exMaxY - 1],
      [exMinX + 1, exMaxY - 1]
    ];
    let darkCorners = 0;
    for (let i = 0; i < probes.length; i++) {
      const px = Math.max(0, Math.min(width - 1, probes[i][0]));
      const py = Math.max(0, Math.min(height - 1, probes[i][1]));
      if (gray[py * width + px] < darkThreshold) darkCorners++;
    }
    return { exactFill, cornerDark: darkCorners / 4 };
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
          fillRatio >= 0.72
        ) {
          const sq = evaluateSquareCandidate(
            gray, width, height, darkThreshold, minPxX, maxPxX, minPxY, maxPxY
          );
          if (sq.exactFill >= 0.82 && sq.cornerDark >= 0.75) {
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

  function detectFiducialCorners(imageData) {
    if (!imageData || !imageData.width || !imageData.height || !imageData.data) return null;
    const { width, height } = imageData;
    const { gray, minVal, maxVal } = toGrayscale(imageData);

    if (maxVal - minVal < 45) return null;

    const otsu = computeOtsuThreshold(gray);
    const adaptiveDark = Math.round(minVal + (maxVal - minVal) * 0.45);
    const darkThreshold = Math.min(otsu, Math.max(85, adaptiveDark));

    const leftBlobs = findSquareBlobsInRegion(gray, width, height, darkThreshold, {
      x0: 0,
      y0: 0,
      x1: width * 0.30,
      y1: height - 1
    });
    const rightBlobs = findSquareBlobsInRegion(gray, width, height, darkThreshold, {
      x0: width * 0.70,
      y0: 0,
      x1: width - 1,
      y1: height - 1
    });

    if (leftBlobs.length < 2 || rightBlobs.length < 2) return null;

    const rankBlob = (b) => b.cornerDark * 2 + b.fillRatio;
    leftBlobs.sort((a, b) => rankBlob(b) - rankBlob(a));
    rightBlobs.sort((a, b) => rankBlob(b) - rankBlob(a));
    const L = leftBlobs.slice(0, 10);
    const R = rightBlobs.slice(0, 10);

    let bestQuad = null;
    let bestScore = -Infinity;

    for (let i = 0; i < L.length; i++) {
      for (let j = i + 1; j < L.length; j++) {
        const tl = L[i].y < L[j].y ? L[i] : L[j];
        const bl = L[i].y < L[j].y ? L[j] : L[i];
        const leftH = bl.y - tl.y;
        if (leftH < height * 0.18) continue;

        for (let k = 0; k < R.length; k++) {
          for (let m = k + 1; m < R.length; m++) {
            const tr = R[k].y < R[m].y ? R[k] : R[m];
            const br = R[k].y < R[m].y ? R[m] : R[k];
            const rightH = br.y - tr.y;
            if (rightH < height * 0.18) continue;

            const areas = [tl.area, tr.area, br.area, bl.area];
            const areaConsistency = Math.min(...areas) / Math.max(1, Math.max(...areas));
            if (areaConsistency < 0.42) continue;

            const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
            const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
            if (topW < width * 0.45 || botW < width * 0.45) continue;

            const wRatio = Math.min(topW, botW) / Math.max(topW, botW);
            const hRatio = Math.min(leftH, rightH) / Math.max(leftH, rightH);
            if (wRatio < 0.72 || hRatio < 0.72) continue;

            const topSlope = Math.abs(tr.y - tl.y) / topW;
            const botSlope = Math.abs(br.y - bl.y) / botW;
            if (topSlope > 0.25 || botSlope > 0.25) continue;

            const area = quadArea(tl, tr, br, bl);
            if (area < width * height * 0.12) continue;

            const squareQuality = (tl.cornerDark + tr.cornerDark + br.cornerDark + bl.cornerDark) / 4;
            const fillQuality = (tl.fillRatio + tr.fillRatio + br.fillRatio + bl.fillRatio) / 4;
            const rectQuality = wRatio + hRatio + areaConsistency - (topSlope + botSlope) * 2;
            const areaBonus = (area / (width * height)) * 1.2;
            const totalScore = squareQuality * 3 + fillQuality * 2 + rectQuality * 2 + areaBonus;

            if (totalScore > bestScore) {
              bestScore = totalScore;
              bestQuad = {
                tl: { x: tl.x, y: tl.y },
                tr: { x: tr.x, y: tr.y },
                br: { x: br.x, y: br.y },
                bl: { x: bl.x, y: bl.y }
              };
            }
          }
        }
      }
    }

    return bestQuad;
  }

  function bilinearMap(corners, u, v) {
    const wTL = (1 - u) * (1 - v);
    const wTR = u * (1 - v);
    const wBR = u * v;
    const wBL = (1 - u) * v;
    return {
      x: wTL * corners.tl.x + wTR * corners.tr.x + wBR * corners.br.x + wBL * corners.bl.x,
      y: wTL * corners.tl.y + wTR * corners.tr.y + wBR * corners.br.y + wBL * corners.bl.y
    };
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
   * so neither circular nor rectangular printed outlines leak into the corner zones.
   */
  function classifyOptionCell(gray, width, height, cx, cy, bubbleR, localThreshold) {
    const half = Math.max(3, bubbleR * 0.76);
    const halfSq = half * half;
    const band = Math.max(1.8, half * 0.30);
    const centerBound = half * 0.38;
    const outerBound = half * 0.44;
    const outerDiagMin = half * 0.56;

    const yStart = Math.max(0, Math.floor(cy - half));
    const yEnd = Math.min(height - 1, Math.ceil(cy + half));
    const xStart = Math.max(0, Math.floor(cx - half));
    const xEnd = Math.min(width - 1, Math.ceil(cx + half));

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

    for (let py = yStart; py <= yEnd; py++) {
      const dy = py - cy;
      const dySq = dy * dy;
      const rowOff = py * width;
      for (let px = xStart; px <= xEnd; px++) {
        const dx = px - cx;
        const dSq = dx * dx + dySq;
        if (dSq > halfSq) continue;

        total++;
        const isDark = gray[rowOff + px] < localThreshold;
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

  function sampleUnifiedGridOMR(imageData, configOrKey, corners) {
    const c = extractOmrCounts(configOrKey);
    const layout = buildUnifiedOmrLayout(configOrKey);
    const { width, height } = imageData;
    const { gray } = toGrayscale(imageData);
    const otsu = computeOtsuThreshold(gray);

    const gridW = (Math.hypot(corners.tr.x - corners.tl.x, corners.tr.y - corners.tl.y) +
      Math.hypot(corners.br.x - corners.bl.x, corners.br.y - corners.bl.y)) / 2;
    const gridH = (Math.hypot(corners.bl.x - corners.tl.x, corners.bl.y - corners.tl.y) +
      Math.hypot(corners.br.x - corners.tr.x, corners.br.y - corners.tr.y)) / 2;

    const result = {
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

    layout.rows.forEach(row => {
      const cellFeatures = row.cells.map(cell => {
        const pt = bilinearMap(corners, cell.u, cell.v);
        const bubbleR = Math.max(4, Math.min(cell.rU * gridW, cell.rV * gridH));
        const localPaper = sampleLocalPaperReference(gray, width, height, pt.x, pt.y, bubbleR * 1.25, bubbleR * 1.9);
        const localThreshold = localPaper !== null
          ? Math.max(28, Math.min(175, localPaper - Math.max(36, localPaper * 0.42)))
          : Math.min(otsu, 148);

        const feat = classifyOptionCell(gray, width, height, pt.x, pt.y, bubbleR, localThreshold);
        return { opt: cell.opt, feat };
      });

      const minRatio = cellFeatures.reduce((m, x) => Math.min(m, x.feat.darkRatio), 1);
      // Cap baseline at empty-cell noise ceiling so all-marked PGK / double-marked 2-option rows never zero out excess
      const rowBaseline = minRatio < 0.065 ? minRatio : 0;
      const classified = cellFeatures.map(x => ({
        opt: x.opt,
        ratio: x.feat.darkRatio,
        ...decideCellMark(x.feat, rowBaseline, c.markStyle)
      }));

      const marked = classified.filter(x => x.state === 'marked').sort((a, b) => b.strength - a.strength);
      const unclear = classified.filter(x => x.state === 'unclear').sort((a, b) => b.ratio - a.ratio);

      if (row.multiSelect) {
        // PG Kompleks: multiple marked options are valid!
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

      // Single-select resolution (PG, Benar/Salah, Menjodohkan)
      let answer = '';
      let flag = 'empty';
      let mark = 'none';

      if (marked.length === 1 && unclear.length === 0) {
        answer = marked[0].opt;
        flag = 'ok';
        mark = marked[0].mark;
      } else if (marked.length >= 2) {
        // If top fill clearly dominates a secondary borderline artifact, allow gap check only for fill-vs-fill;
        // two genuine marked options (fill/cross/check) -> double!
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
        // Strong single mark dominates only light smudges; heavy smudges (>= 0.24) always flag unclear for review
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

      if (row.section === 'pg') {
        result.pgAnswers[row.index] = answer;
        result.pgFlags[row.index] = flag;
        result.pgMarks[row.index] = mark;
      } else if (row.section === 'benarSalah') {
        result.benarSalahAnswers[row.index] = answer;
        result.benarSalahFlags[row.index] = flag;
        result.benarSalahMarks[row.index] = mark;
      } else if (row.section === 'menjodohkan') {
        result.menjodohkanAnswers[row.index] = answer;
        result.menjodohkanFlags[row.index] = flag;
        result.menjodohkanMarks[row.index] = mark;
      }
      result.details.push({ section: row.section, num: row.num, answer, flag, mark });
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
        ...sampled
      };
    }

    const detected = detectFiducialCorners(imageData);
    if (detected) {
      const sampled = sampleUnifiedGridOMR(imageData, configOrKey, detected);
      return {
        omrMode: 'auto',
        corners: detected,
        ...sampled
      };
    }

    return {
      omrMode: 'manual',
      corners: null,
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
