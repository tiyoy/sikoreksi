import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const omr = require('../js/omr.js');

/**
 * Helper: renders a synthetic white sheet with optional 4 black fiducial squares
 * and filled circles at normalized coordinates from omr.getBubbleNormalizedPos.
 */
function buildSyntheticSheet({ width = 800, height = 1000, pgCount = 10, optionsCount = 5, drawFiducials = true, marks = {} }) {
  const data = new Uint8ClampedArray(width * height * 4);
  data.fill(255); // solid white background

  const setPixel = (x, y, gray) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
    const idx = (iy * width + ix) * 4;
    data[idx] = gray;
    data[idx + 1] = gray;
    data[idx + 2] = gray;
    data[idx + 3] = 255;
  };

  const fillRect = (cx, cy, halfW, halfH, gray) => {
    for (let y = Math.floor(cy - halfH); y <= Math.ceil(cy + halfH); y++) {
      for (let x = Math.floor(cx - halfW); x <= Math.ceil(cx + halfW); x++) {
        setPixel(x, y, gray);
      }
    }
  };

  const fillCircle = (cx, cy, r, gray) => {
    const r2 = r * r;
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) setPixel(x, y, gray);
      }
    }
  };

  const strokeCircle = (cx, cy, r, gray) => {
    for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
      for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (Math.abs(d - r) <= 1.0) setPixel(x, y, gray);
      }
    }
  };

  const corners = {
    tl: { x: 80, y: 120 },
    tr: { x: 720, y: 120 },
    br: { x: 720, y: 880 },
    bl: { x: 80, y: 880 }
  };

  if (drawFiducials) {
    Object.values(corners).forEach(pt => fillRect(pt.x, pt.y, 14, 14, 10));
  }

  const gridW = corners.tr.x - corners.tl.x;
  const gridH = corners.bl.y - corners.tl.y;
  const options = optionsCount === 4 ? ['A', 'B', 'C', 'D'] : ['A', 'B', 'C', 'D', 'E'];

  for (let q = 0; q < pgCount; q++) {
    const markSpec = marks[q] || [];
    for (let o = 0; o < optionsCount; o++) {
      const pos = omr.getBubbleNormalizedPos(q, o, pgCount, optionsCount);
      const cx = corners.tl.x + pos.u * gridW;
      const cy = corners.tl.y + pos.v * gridH;
      const r = Math.min(pos.rU * gridW, pos.rV * gridH);
      strokeCircle(cx, cy, r, 160);

      const entry = markSpec.find(m => m.opt === options[o]);
      if (entry) {
        if (entry.partial) {
          // Faint / partial mark inside the 0.72*r interior sampling disk (~26% dark area)
          fillCircle(cx, cy, r * 0.37, 20);
        } else {
          fillCircle(cx, cy, r * 0.85, 15);
        }
      }
    }
  }

  return { imageData: { width, height, data }, corners };
}

test('computeLjkLayout calculates columns and rows up to 20 per column', () => {
  assert.deepEqual(omr.computeLjkLayout(10, 5), {
    cols: 1,
    rowsPerCol: 10,
    options: ['A', 'B', 'C', 'D', 'E'],
    total: 10
  });
  assert.deepEqual(omr.computeLjkLayout(25, 4), {
    cols: 2,
    rowsPerCol: 20,
    options: ['A', 'B', 'C', 'D'],
    total: 25
  });
  assert.deepEqual(omr.computeLjkLayout(100, 5), {
    cols: 5,
    rowsPerCol: 20,
    options: ['A', 'B', 'C', 'D', 'E'],
    total: 100
  });
});

test('detectFiducialCorners recovers 4 fiducial centers and returns null on blank image', () => {
  const { imageData, corners } = buildSyntheticSheet({ pgCount: 10, optionsCount: 5, drawFiducials: true });
  const detected = omr.detectFiducialCorners(imageData);
  assert.ok(detected, 'Expected fiducials to be detected');
  for (const key of ['tl', 'tr', 'br', 'bl']) {
    assert.ok(Math.abs(detected[key].x - corners[key].x) <= 6, `${key}.x off: ${detected[key].x} vs ${corners[key].x}`);
    assert.ok(Math.abs(detected[key].y - corners[key].y) <= 6, `${key}.y off: ${detected[key].y} vs ${corners[key].y}`);
  }

  const blank = { width: 400, height: 500, data: new Uint8ClampedArray(400 * 500 * 4).fill(255) };
  assert.equal(omr.detectFiducialCorners(blank), null);
});

test('analyzeOmrImageData classifies ok, empty, double, and unclear bubbles accurately', () => {
  const { imageData } = buildSyntheticSheet({
    pgCount: 10,
    optionsCount: 5,
    drawFiducials: true,
    marks: {
      0: [{ opt: 'A' }],
      1: [{ opt: 'C' }],
      2: [],
      3: [{ opt: 'B' }, { opt: 'D' }],
      4: [{ opt: 'E', partial: true }]
    }
  });

  const result = omr.analyzeOmrImageData(imageData, { pgCount: 10, optionsCount: 5 });
  assert.equal(result.omrMode, 'auto');
  assert.equal(result.pgAnswers[0], 'A');
  assert.equal(result.pgFlags[0], 'ok');
  assert.equal(result.pgAnswers[1], 'C');
  assert.equal(result.pgFlags[1], 'ok');
  assert.equal(result.pgAnswers[2], '');
  assert.equal(result.pgFlags[2], 'empty');
  assert.equal(result.pgAnswers[3], '');
  assert.equal(result.pgFlags[3], 'double');
  assert.equal(result.pgFlags[4], 'unclear');
});

test('analyzeOmrImageData supports calibrated manualCorners and falls back to manual mode without fiducials', () => {
  const { imageData, corners } = buildSyntheticSheet({
    pgCount: 5,
    optionsCount: 4,
    drawFiducials: false,
    marks: {
      0: [{ opt: 'D' }],
      1: [{ opt: 'B' }]
    }
  });

  // Without fiducials or manual corners -> safe manual fallback
  const fallback = omr.analyzeOmrImageData(imageData, { pgCount: 5, optionsCount: 4 });
  assert.equal(fallback.omrMode, 'manual');
  assert.deepEqual(fallback.pgAnswers, ['', '', '', '', '']);
  assert.deepEqual(fallback.pgFlags, ['unclear', 'unclear', 'unclear', 'unclear', 'unclear']);

  // With manualCorners -> calibrated mode reads bubbles accurately
  const calibrated = omr.analyzeOmrImageData(imageData, { pgCount: 5, optionsCount: 4 }, corners);
  assert.equal(calibrated.omrMode, 'calibrated');
  assert.equal(calibrated.pgAnswers[0], 'D');
  assert.equal(calibrated.pgFlags[0], 'ok');
  assert.equal(calibrated.pgAnswers[1], 'B');
  assert.equal(calibrated.pgFlags[1], 'ok');
  assert.equal(calibrated.pgAnswers[2], '');
  assert.equal(calibrated.pgFlags[2], 'empty');
});

test('detectFiducialCorners detects A4 LJK with essays below (bl/br above 56%) and rejects non-fiducial bubble sheets', () => {
  // 1. A4 sheet with header at top and essays at bottom: fiducials span y = 26%..54%
  const width = 800;
  const height = 1120;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const setPx = (x, y, g) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
    const i = (iy * width + ix) * 4;
    data[i] = data[i + 1] = data[i + 2] = g;
  };
  const fillSq = (cx, cy, half, g) => {
    for (let y = cy - half; y <= cy + half; y++) {
      for (let x = cx - half; x <= cx + half; x++) setPx(x, y, g);
    }
  };
  const a4Corners = {
    tl: { x: 70, y: 290 },
    tr: { x: 730, y: 290 },
    br: { x: 730, y: 590 }, // y = 52.7% < 56%
    bl: { x: 70, y: 590 }
  };
  Object.values(a4Corners).forEach(pt => fillSq(pt.x, pt.y, 12, 10));
  const detectedA4 = omr.detectFiducialCorners({ width, height, data });
  assert.ok(detectedA4, 'Expected fiducials on A4 LJK with essays below to be detected');
  assert.ok(Math.abs(detectedA4.bl.y - a4Corners.bl.y) <= 6);
  assert.ok(Math.abs(detectedA4.br.y - a4Corners.br.y) <= 6);

  // 2. Non-fiducial 40-question sheet with corner bubbles filled -> must NOT false-lock as auto!
  const noFid = buildSyntheticSheet({
    width: 800,
    height: 1000,
    pgCount: 40,
    optionsCount: 5,
    drawFiducials: false,
    marks: {
      0: [{ opt: 'A' }],
      19: [{ opt: 'A' }],
      20: [{ opt: 'E' }],
      39: [{ opt: 'E' }]
    }
  });
  const resNoFid = omr.analyzeOmrImageData(noFid.imageData, { pgCount: 40, optionsCount: 5 });
  assert.equal(resNoFid.omrMode, 'manual', 'Circular bubbles without square fiducials must fall back to manual');
});

test('sampleGridOMR handles uneven shadow across half of the sheet', () => {
  const { imageData, corners } = buildSyntheticSheet({
    width: 800,
    height: 1000,
    pgCount: 6,
    optionsCount: 5,
    drawFiducials: true,
    marks: {
      0: [{ opt: 'B' }],
      1: [{ opt: 'D' }],
      2: [{ opt: 'A' }]
    }
  });
  // Darken right half of the paper (heavy shadow: 255 -> 120) while keeping marks darker (~15)
  for (let y = 0; y < imageData.height; y++) {
    for (let x = Math.floor(imageData.width * 0.45); x < imageData.width; x++) {
      const idx = (y * imageData.width + x) * 4;
      imageData.data[idx] = Math.max(0, imageData.data[idx] - 135);
      imageData.data[idx + 1] = Math.max(0, imageData.data[idx + 1] - 135);
      imageData.data[idx + 2] = Math.max(0, imageData.data[idx + 2] - 135);
    }
  }
  const sampled = omr.sampleGridOMR(imageData, { pgCount: 6, optionsCount: 5 }, corners);
  assert.equal(sampled.pgAnswers[0], 'B');
  assert.equal(sampled.pgAnswers[1], 'D');
  assert.equal(sampled.pgAnswers[2], 'A');
  assert.equal(sampled.pgFlags[3], 'empty');
});

/**
 * Helper: renders a multi-section synthetic LJK (PG, PG Kompleks, Benar/Salah, Menjodohkan)
 * with circle or square-box outlines, optional faint printed center guide dots/glyphs,
 * and supports fill, cross (X), and checkmark (✓) pen strokes.
 */
function buildUnifiedSyntheticSheet({ width = 800, height = 1040, answerKey, shape = 'box', faintGuide = true, marksBySection = {} }) {
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  const setPx = (x, y, gray) => {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
    const i = (iy * width + ix) * 4;
    data[i] = data[i + 1] = data[i + 2] = gray;
  };
  const drawLine = (x0, y0, x1, y1, thickness, gray) => {
    const steps = Math.max(12, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    const half = thickness / 2;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      for (let dy = -Math.ceil(half); dy <= Math.ceil(half); dy++) {
        for (let dx = -Math.ceil(half); dx <= Math.ceil(half); dx++) {
          if (dx * dx + dy * dy <= half * half + 0.5) setPx(cx + dx, cy + dy, gray);
        }
      }
    }
  };
  const fillRect = (cx, cy, half, gray) => {
    for (let y = Math.floor(cy - half); y <= Math.ceil(cy + half); y++) {
      for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) setPx(x, y, gray);
    }
  };
  const strokeBox = (cx, cy, r, gray) => {
    drawLine(cx - r, cy - r, cx + r, cy - r, 1.4, gray);
    drawLine(cx + r, cy - r, cx + r, cy + r, 1.4, gray);
    drawLine(cx + r, cy + r, cx - r, cy + r, 1.4, gray);
    drawLine(cx - r, cy + r, cx - r, cy - r, 1.4, gray);
  };
  const fillCircle = (cx, cy, r, gray) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) setPx(x, y, gray);
      }
    }
  };

  const corners = {
    tl: { x: 70, y: 90 },
    tr: { x: 730, y: 90 },
    br: { x: 730, y: 950 },
    bl: { x: 70, y: 950 }
  };
  Object.values(corners).forEach(pt => fillRect(pt.x, pt.y, 13, 10));

  const layout = omr.buildUnifiedOmrLayout(answerKey);
  const gridW = corners.tr.x - corners.tl.x;
  const gridH = corners.bl.y - corners.tl.y;

  layout.rows.forEach(row => {
    const secMarks = (marksBySection[row.section] && marksBySection[row.section][row.index]) || [];
    row.cells.forEach(cell => {
      const cx = corners.tl.x + cell.u * gridW;
      const cy = corners.tl.y + cell.v * gridH;
      const r = Math.max(8, Math.min(cell.rU * gridW, cell.rV * gridH));

      if (shape === 'box') {
        strokeBox(cx, cy, r, 155);
      } else {
        for (let a = 0; a < 72; a++) {
          const ang = (a / 72) * Math.PI * 2;
          setPx(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, 155);
        }
      }

      if (faintGuide) {
        // Light gray printed letter glyph inside empty option (must not false-trigger cross/check)
        drawLine(cx - r * 0.18, cy + r * 0.22, cx, cy - r * 0.22, 1.0, 185);
        drawLine(cx, cy - r * 0.22, cx + r * 0.18, cy + r * 0.22, 1.0, 185);
      }

      const mark = secMarks.find(m => m.opt === cell.opt);
      if (!mark) return;
      if (mark.kind === 'fill') {
        fillCircle(cx, cy, r * 0.78, 18);
      } else if (mark.kind === 'cross') {
        const d = r * 0.62;
        drawLine(cx - d, cy - d, cx + d, cy + d, Math.max(2.2, r * 0.22), 18);
        drawLine(cx + d, cy - d, cx - d, cy + d, Math.max(2.2, r * 0.22), 18);
      } else if (mark.kind === 'check') {
        // Classic checkmark ✓: short downward-right stroke from left-mid to bottom-center, long stroke to top-right
        drawLine(cx - r * 0.52, cy + r * 0.05, cx - r * 0.12, cy + r * 0.52, Math.max(2.2, r * 0.22), 18);
        drawLine(cx - r * 0.12, cy + r * 0.52, cx + r * 0.62, cy - r * 0.52, Math.max(2.2, r * 0.22), 18);
      }
    });
  });

  return { imageData: { width, height, data }, corners };
}

test('analyzeOmrImageData detects filled bubbles, crosses (X), and checkmarks (✓) over faint guide letters', () => {
  const answerKey = {
    optionsCount: 5,
    pgKeys: Array.from({ length: 5 }, (_, i) => ({ num: i + 1, key: 'A', weight: 1 })),
    pgKompleksKeys: [],
    benarSalahKeys: [],
    menjodohkanKeys: []
  };

  const { imageData } = buildUnifiedSyntheticSheet({
    answerKey,
    shape: 'box',
    faintGuide: true,
    marksBySection: {
      pg: {
        0: [{ opt: 'A', kind: 'fill' }],
        1: [{ opt: 'C', kind: 'cross' }],
        2: [{ opt: 'E', kind: 'check' }],
        3: [],
        4: [{ opt: 'B', kind: 'cross' }, { opt: 'D', kind: 'check' }]
      }
    }
  });

  const res = omr.analyzeOmrImageData(imageData, answerKey);
  assert.equal(res.omrMode, 'auto');
  assert.deepEqual(res.pgAnswers, ['A', 'C', 'E', '', '']);
  assert.deepEqual(res.pgFlags, ['ok', 'ok', 'ok', 'empty', 'double']);
  assert.equal(res.pgMarks[0], 'fill');
  assert.equal(res.pgMarks[1], 'cross');
  assert.equal(res.pgMarks[2], 'check');
  assert.equal(res.pgMarks[3], 'none');
  assert.equal(res.pgMarks[4], 'double');
});

test('analyzeOmrImageData reads multi-section LJK (PG + PG Kompleks multi-mark + Benar/Salah + Menjodohkan)', () => {
  const answerKey = {
    optionsCount: 4,
    pgKompleksOptionsCount: 4,
    menjodohkanOptionsCount: 4,
    pgKeys: [{ num: 1, key: 'B', weight: 1 }, { num: 2, key: 'D', weight: 1 }],
    pgKompleksKeys: [{ num: 1, keys: ['A', 'C'], weight: 2 }, { num: 2, keys: ['B', 'D'], weight: 2 }],
    benarSalahKeys: [{ num: 1, key: 'B', weight: 1 }, { num: 2, key: 'S', weight: 1 }],
    menjodohkanKeys: [{ num: 1, key: 'D', weight: 1 }, { num: 2, key: 'B', weight: 1 }]
  };

  const { imageData } = buildUnifiedSyntheticSheet({
    answerKey,
    shape: 'box',
    faintGuide: true,
    marksBySection: {
      pg: {
        0: [{ opt: 'B', kind: 'cross' }],
        1: [{ opt: 'D', kind: 'check' }]
      },
      pgKompleks: {
        0: [{ opt: 'A', kind: 'cross' }, { opt: 'C', kind: 'check' }],
        1: []
      },
      benarSalah: {
        0: [{ opt: 'B', kind: 'check' }],
        1: [{ opt: 'S', kind: 'cross' }]
      },
      menjodohkan: {
        0: [{ opt: 'D', kind: 'fill' }],
        1: [{ opt: 'B', kind: 'cross' }]
      }
    }
  });

  const res = omr.analyzeOmrImageData(imageData, answerKey);
  assert.equal(res.omrMode, 'auto');
  assert.deepEqual(res.pgAnswers, ['B', 'D']);
  assert.deepEqual(res.pgKompleksAnswers, [['A', 'C'], []]);
  assert.deepEqual(res.pgKompleksFlags, ['ok', 'empty']);
  assert.deepEqual(res.benarSalahAnswers, ['B', 'S']);
  assert.deepEqual(res.benarSalahFlags, ['ok', 'ok']);
  assert.deepEqual(res.menjodohkanAnswers, ['D', 'B']);
  assert.deepEqual(res.menjodohkanFlags, ['ok', 'ok']);
});

test('OMR handles all-marked PG Kompleks, double-marked Benar/Salah, real printed guide gray (160), and smudge+check unclear', () => {
  // 1. All-marked 3-option PG Kompleks + double-marked Benar/Salah
  const key = {
    optionsCount: 4,
    pgKompleksOptionsCount: 3,
    menjodohkanOptionsCount: 2,
    pgKeys: [{ num: 1, key: 'A', weight: 1 }],
    pgKompleksKeys: [{ num: 1, keys: ['A', 'B', 'C'], weight: 3 }],
    benarSalahKeys: [{ num: 1, key: 'B', weight: 1 }],
    menjodohkanKeys: []
  };

  const { imageData } = buildUnifiedSyntheticSheet({
    answerKey: key,
    shape: 'box',
    faintGuide: true,
    marksBySection: {
      pg: { 0: [] },
      pgKompleks: {
        0: [
          { opt: 'A', kind: 'check' },
          { opt: 'B', kind: 'check' },
          { opt: 'C', kind: 'check' }
        ]
      },
      benarSalah: {
        0: [
          { opt: 'B', kind: 'cross' },
          { opt: 'S', kind: 'cross' }
        ]
      }
    }
  });

  const res = omr.analyzeOmrImageData(imageData, key);
  assert.deepEqual(res.pgKompleksAnswers[0], ['A', 'B', 'C'], 'All 3 checked PGK options must be detected');
  assert.equal(res.pgKompleksFlags[0], 'ok');
  assert.equal(res.benarSalahAnswers[0], '', 'Double-crossed Benar/Salah must be rejected as double');
  assert.equal(res.benarSalahFlags[0], 'double');
  assert.equal(res.benarSalahMarks[0], 'double');

  // 2. Empty cells with medium-gray (#94a3b8 -> gray 160) printed letters must remain empty (no false triggers)
  const emptyKey = {
    optionsCount: 5,
    pgKeys: [{ num: 1, key: 'A', weight: 1 }],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: []
  };
  const { imageData: midGrayImg, corners } = buildUnifiedSyntheticSheet({
    answerKey: emptyKey,
    shape: 'circle',
    faintGuide: false,
    marksBySection: {}
  });
  // Draw dense gray-160 guide strokes inside option B center
  const layout = omr.buildUnifiedOmrLayout(emptyKey);
  const cellB = layout.rows[0].cells[1];
  const gridW = corners.tr.x - corners.tl.x;
  const gridH = corners.bl.y - corners.tl.y;
  const cx = corners.tl.x + cellB.u * gridW;
  const cy = corners.tl.y + cellB.v * gridH;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const idx = (Math.round(cy + dy) * midGrayImg.width + Math.round(cx + dx)) * 4;
      midGrayImg.data[idx] = midGrayImg.data[idx + 1] = midGrayImg.data[idx + 2] = 160;
    }
  }
  const emptyRes = omr.analyzeOmrImageData(midGrayImg, emptyKey);
  assert.equal(emptyRes.pgAnswers[0], '', 'Mid-gray 160 printed guide letter must not false-trigger');
  assert.equal(emptyRes.pgFlags[0], 'empty');

  // 3. Heavy smudge on A + checkmark on C in single-select PG must flag unclear (not silently ok)
  const smudgeKey = {
    optionsCount: 4,
    pgKeys: [{ num: 1, key: 'C', weight: 1 }],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: []
  };
  const { imageData: smudgeImg, corners: smCorners } = buildUnifiedSyntheticSheet({
    answerKey: smudgeKey,
    shape: 'box',
    faintGuide: false,
    marksBySection: { pg: { 0: [{ opt: 'C', kind: 'check' }] } }
  });
  const smLayout = omr.buildUnifiedOmrLayout(smudgeKey);
  const cellA = smLayout.rows[0].cells[0];
  const smW = smCorners.tr.x - smCorners.tl.x;
  const smH = smCorners.bl.y - smCorners.tl.y;
  const ax = smCorners.tl.x + cellA.u * smW;
  const ay = smCorners.tl.y + cellA.v * smH;
  const ar = Math.min(cellA.rU * smW, cellA.rV * smH);
  // Draw partial smudge (~28% of disk) inside A
  const smudgeR = ar * 0.40;
  for (let dy = -Math.ceil(smudgeR); dy <= Math.ceil(smudgeR); dy++) {
    for (let dx = -Math.ceil(smudgeR); dx <= Math.ceil(smudgeR); dx++) {
      if (dx * dx + dy * dy <= smudgeR * smudgeR) {
        const idx = (Math.round(ay + dy) * smudgeImg.width + Math.round(ax + dx)) * 4;
        smudgeImg.data[idx] = smudgeImg.data[idx + 1] = smudgeImg.data[idx + 2] = 20;
      }
    }
  }
  const smRes = omr.analyzeOmrImageData(smudgeImg, smudgeKey);
  assert.equal(smRes.pgFlags[0], 'unclear', 'Heavy smudge + checkmark on single-select must flag unclear for review');
});
