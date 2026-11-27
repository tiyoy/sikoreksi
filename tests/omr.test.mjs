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

function rotateRgbaCW(imageData, times90) {
  let cur = imageData;
  for (let t = 0; t < times90; t++) {
    const { width, height, data } = cur;
    const outW = height;
    const outH = width;
    const out = new Uint8ClampedArray(outW * outH * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const nx = height - 1 - y;
        const ny = x;
        const src = (y * width + x) * 4;
        const dst = (ny * outW + nx) * 4;
        out[dst] = data[src];
        out[dst + 1] = data[src + 1];
        out[dst + 2] = data[src + 2];
        out[dst + 3] = data[src + 3];
      }
    }
    cur = { width: outW, height: outH, data: out };
  }
  return cur;
}

function buildV3SyntheticSheet({
  width = 800,
  height = 1040,
  answerKey,
  corners,
  asymmetricTL = true,
  binaryMeta = null,
  corruptBitIndex = -1,
  bubble2Marks = null,
  packetMark = null,
  marksBySection = {}
}) {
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
  const fillSq = (cx, cy, half, gray) => {
    for (let y = Math.floor(cy - half); y <= Math.ceil(cy + half); y++) {
      for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) setPx(x, y, gray);
    }
  };
  const fillCircle = (cx, cy, r, gray) => {
    for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
      for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) setPx(x, y, gray);
      }
    }
  };

  const quad = corners || {
    tl: { x: 70, y: 90 },
    tr: { x: width - 70, y: 90 },
    br: { x: width - 70, y: height - 90 },
    bl: { x: 70, y: height - 90 }
  };

  const H = omr.computeHomography(quad);
  const mapPt = (u, v) => omr.projectHomography(H, u, v);

  // Project fiducial squares through the same Homography H so perspective foreshortening is physically realistic
  const fillProjectedSquare = (u0, v0, halfU, halfV, gray) => {
    const pTL = mapPt(u0 - halfU, v0 - halfV);
    const pTR = mapPt(u0 + halfU, v0 - halfV);
    const pBR = mapPt(u0 + halfU, v0 + halfV);
    const pBL = mapPt(u0 - halfU, v0 + halfV);
    const minX = Math.max(0, Math.floor(Math.min(pTL.x, pTR.x, pBR.x, pBL.x)));
    const maxX = Math.min(width - 1, Math.ceil(Math.max(pTL.x, pTR.x, pBR.x, pBL.x)));
    const minY = Math.max(0, Math.floor(Math.min(pTL.y, pTR.y, pBR.y, pBL.y)));
    const maxY = Math.min(height - 1, Math.ceil(Math.max(pTL.y, pTR.y, pBR.y, pBL.y)));
    const poly = [pTL, pTR, pBR, pBL];
    const cross = (a, b, px, py) => (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        let pos = 0, neg = 0;
        for (let k = 0; k < 4; k++) {
          const c = cross(poly[k], poly[(k + 1) % 4], x, y);
          if (c >= 0) pos++;
          if (c <= 0) neg++;
        }
        if (pos === 4 || neg === 4) setPx(x, y, gray);
      }
    }
  };
  const baseHalfU = 12 / (width - 140);
  const baseHalfV = 12 / (height - 180);
  const tlMult = asymmetricTL ? 1.38 : 1.0;
  fillProjectedSquare(0, 0, baseHalfU * tlMult, baseHalfV * tlMult, 10);
  fillProjectedSquare(1, 0, baseHalfU, baseHalfV, 10);
  fillProjectedSquare(1, 1, baseHalfU, baseHalfV, 10);
  fillProjectedSquare(0, 1, baseHalfU, baseHalfV, 10);
  const drawMark = (u, v, rU, rV, kind) => {
    const p0 = mapPt(u, v);
    const pR = mapPt(u + rU, v);
    const pD = mapPt(u, v + rV);
    const rx = Math.hypot(pR.x - p0.x, pR.y - p0.y);
    const ry = Math.hypot(pD.x - p0.x, pD.y - p0.y);
    const r = Math.max(6, Math.min(rx, ry));
    // Stroke outline box
    const cTL = mapPt(u - rU, v - rV);
    const cTR = mapPt(u + rU, v - rV);
    const cBR = mapPt(u + rU, v + rV);
    const cBL = mapPt(u - rU, v + rV);
    drawLine(cTL.x, cTL.y, cTR.x, cTR.y, 1.3, 155);
    drawLine(cTR.x, cTR.y, cBR.x, cBR.y, 1.3, 155);
    drawLine(cBR.x, cBR.y, cBL.x, cBL.y, 1.3, 155);
    drawLine(cBL.x, cBL.y, cTL.x, cTL.y, 1.3, 155);

    if (!kind) return;
    if (kind === 'fill') {
      fillCircle(p0.x, p0.y, r * 0.78, 18);
    } else if (kind === 'cross') {
      const a = mapPt(u - rU * 0.62, v - rV * 0.62);
      const b = mapPt(u + rU * 0.62, v + rV * 0.62);
      const c = mapPt(u + rU * 0.62, v - rV * 0.62);
      const d = mapPt(u - rU * 0.62, v + rV * 0.62);
      const t = Math.max(2.2, r * 0.22);
      drawLine(a.x, a.y, b.x, b.y, t, 18);
      drawLine(c.x, c.y, d.x, d.y, t, 18);
    } else if (kind === 'check') {
      const p1 = mapPt(u - rU * 0.52, v + rV * 0.05);
      const p2 = mapPt(u - rU * 0.12, v + rV * 0.52);
      const p3 = mapPt(u + rU * 0.62, v - rV * 0.52);
      const t = Math.max(2.2, r * 0.22);
      drawLine(p1.x, p1.y, p2.x, p2.y, t, 18);
      drawLine(p2.x, p2.y, p3.x, p3.y, t, 18);
    }
  };

  const layout = omr.buildUnifiedOmrLayout(answerKey);

  // Binary strip
  if (layout.binaryStrip && binaryMeta) {
    const bits = omr.encodeBinaryStrip(binaryMeta.absen, binaryMeta.packet).slice();
    if (corruptBitIndex >= 0 && corruptBitIndex < bits.length) {
      bits[corruptBitIndex] = bits[corruptBitIndex] ? 0 : 1;
    }
    layout.binaryStrip.cells.forEach((cell, idx) => {
      const p0 = mapPt(cell.u, cell.v);
      const pR = mapPt(cell.u + cell.rU, cell.v);
      const pD = mapPt(cell.u, cell.v + cell.rV);
      const hw = Math.hypot(pR.x - p0.x, pR.y - p0.y);
      const hh = Math.hypot(pD.x - p0.x, pD.y - p0.y);
      if (bits[idx]) {
        for (let y = Math.floor(p0.y - hh); y <= Math.ceil(p0.y + hh); y++) {
          for (let x = Math.floor(p0.x - hw); x <= Math.ceil(p0.x + hw); x++) setPx(x, y, 12);
        }
      } else {
        drawLine(p0.x - hw, p0.y - hh, p0.x + hw, p0.y - hh, 1.2, 165);
        drawLine(p0.x + hw, p0.y - hh, p0.x + hw, p0.y + hh, 1.2, 165);
        drawLine(p0.x + hw, p0.y + hh, p0.x - hw, p0.y + hh, 1.2, 165);
        drawLine(p0.x - hw, p0.y + hh, p0.x - hw, p0.y - hh, 1.2, 165);
      }
    });
  }

  // 2-digit Absen bubble rows
  if (layout.idBubbleRows && layout.idBubbleRows.length) {
    layout.idBubbleRows.forEach(row => {
      const m = bubble2Marks && bubble2Marks[row.role];
      row.cells.forEach(cell => {
        const kind = m && String(m.digit) === String(cell.opt) ? m.kind : null;
        drawMark(cell.u, cell.v, cell.rU, cell.rV, kind);
      });
    });
  }

  // Packet A/B bubbles
  if (layout.packetCells && layout.packetCells.length) {
    layout.packetCells.forEach(cell => {
      const kind = packetMark && packetMark.packet === cell.opt ? packetMark.kind : null;
      drawMark(cell.u, cell.v, cell.rU, cell.rV, kind);
    });
  }

  // Question rows
  layout.rows.forEach(row => {
    const secMarks = (marksBySection[row.section] && marksBySection[row.section][row.index]) || [];
    row.cells.forEach(cell => {
      const mark = secMarks.find(m => m.opt === cell.opt);
      drawMark(cell.u, cell.v, cell.rU, cell.rV, mark ? mark.kind : null);
    });
  });

  return { imageData: { width, height, data }, corners: quad };
}

test('computeHomography and detectFiducialCorners handle tilted perspective trapezoid with asymmetric TL fiducial', () => {
  const answerKey = {
    optionsCount: 4,
    pgKeys: Array.from({ length: 4 }, (_, i) => ({ num: i + 1, key: 'A', weight: 1 })),
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: []
  };
  // Strong perspective trapezoid: top edge width = 440, bottom edge width = 660 (ratio = 0.667 < old 0.72 limit!)
  const perspCorners = {
    tl: { x: 180, y: 110 },
    tr: { x: 620, y: 130 },
    br: { x: 730, y: 930 },
    bl: { x: 70, y: 910 }
  };

  const { imageData } = buildV3SyntheticSheet({
    answerKey,
    corners: perspCorners,
    asymmetricTL: true,
    marksBySection: {
      pg: {
        0: [{ opt: 'A', kind: 'fill' }],
        1: [{ opt: 'C', kind: 'cross' }],
        2: [{ opt: 'D', kind: 'check' }],
        3: [{ opt: 'B', kind: 'cross' }]
      }
    }
  });

  const res = omr.analyzeOmrImageData(imageData, answerKey);
  assert.equal(res.omrMode, 'auto');
  assert.equal(res.detectedRotation, 0);
  assert.deepEqual(res.pgAnswers, ['A', 'C', 'D', 'B']);
  assert.deepEqual(res.pgFlags, ['ok', 'ok', 'ok', 'ok']);
  assert.deepEqual(res.pgMarks, ['fill', 'cross', 'check', 'cross']);
});

test('orientFiducialCorners auto-rotates 90, 180, and 270 degree sheets and preserves checkmark detection', () => {
  const answerKey = {
    optionsCount: 4,
    pgKeys: Array.from({ length: 3 }, (_, i) => ({ num: i + 1, key: 'A', weight: 1 })),
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: []
  };

  const { imageData: upright } = buildV3SyntheticSheet({
    width: 800,
    height: 920,
    answerKey,
    asymmetricTL: true,
    marksBySection: {
      pg: {
        0: [{ opt: 'B', kind: 'fill' }],
        1: [{ opt: 'D', kind: 'cross' }],
        2: [{ opt: 'C', kind: 'check' }]
      }
    }
  });

  const cases = [
    { cwTurns: 1, expectedRot: 270 },
    { cwTurns: 2, expectedRot: 180 },
    { cwTurns: 3, expectedRot: 90 }
  ];

  for (const tc of cases) {
    const rotated = rotateRgbaCW(upright, tc.cwTurns);
    const res = omr.analyzeOmrImageData(rotated, answerKey);
    assert.equal(res.omrMode, 'auto', `Failed auto-detect at ${tc.cwTurns * 90} deg CW`);
    assert.equal(res.detectedRotation, tc.expectedRot, `Wrong detectedRotation at ${tc.cwTurns * 90} deg CW`);
    assert.deepEqual(res.pgAnswers, ['B', 'D', 'C'], `Wrong answers at ${tc.cwTurns * 90} deg CW`);
    assert.deepEqual(res.pgMarks, ['fill', 'cross', 'check'], `Checkmark/cross mark failed at ${tc.cwTurns * 90} deg CW`);
  }
});

test('12-bit binary ID strip encodes/decodes absen + packet accurately and rejects parity errors', () => {
  const bits = omr.encodeBinaryStrip(27, 'B');
  assert.equal(bits.length, 12);
  assert.equal(bits[0], 1);
  assert.equal(bits[11], 1);

  const decoded = omr.decodeBinaryStrip(bits.map(b => (b ? 0.85 : 0.04)));
  assert.equal(decoded.valid, true);
  assert.equal(decoded.absen, 27);
  assert.equal(decoded.packet, 'B');
  assert.equal(decoded.confidence, 'ok');

  // Flip 1 data bit -> parity must fail cleanly
  const corrupted = bits.map(b => (b ? 0.85 : 0.04));
  corrupted[4] = corrupted[4] > 0.5 ? 0.04 : 0.85;
  const bad = omr.decodeBinaryStrip(corrupted);
  assert.equal(bad.valid, false);
  assert.equal(bad.absen, null);
  assert.equal(bad.confidence, 'unclear');

  // Full end-to-end synthetic image test
  const answerKey = {
    ljkIdMode: 'binary',
    packetMode: 'ab',
    optionsCount: 4,
    pgKeys: [{ num: 1, key: 'A', weight: 1 }, { num: 2, key: 'C', weight: 1 }],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: []
  };

  const { imageData: okImg } = buildV3SyntheticSheet({
    answerKey,
    binaryMeta: { absen: 27, packet: 'B' },
    marksBySection: { pg: { 0: [{ opt: 'D', kind: 'cross' }], 1: [{ opt: 'B', kind: 'check' }] } }
  });
  const okRes = omr.analyzeOmrImageData(okImg, answerKey);
  assert.equal(okRes.detectedAbsen, 27);
  assert.equal(okRes.idConfidence, 'ok');
  assert.equal(okRes.packet, 'B');
  assert.equal(okRes.packetConfidence, 'ok');
  assert.deepEqual(okRes.pgAnswers, ['D', 'B']);

  const { imageData: badImg } = buildV3SyntheticSheet({
    answerKey,
    binaryMeta: { absen: 27, packet: 'B' },
    corruptBitIndex: 5,
    marksBySection: { pg: { 0: [{ opt: 'D', kind: 'cross' }], 1: [{ opt: 'B', kind: 'check' }] } }
  });
  const badRes = omr.analyzeOmrImageData(badImg, answerKey);
  assert.equal(badRes.detectedAbsen, null);
  assert.equal(badRes.idConfidence, 'unclear');
});

test('2-digit Absen bubble grid (ljkIdMode=bubble2) and Packet A/B decode cross/check/fill marks', () => {
  const answerKey = {
    ljkIdMode: 'bubble2',
    packetMode: 'ab',
    optionsCount: 4,
    pgKeys: [{ num: 1, key: 'A', weight: 1 }, { num: 2, key: 'D', weight: 1 }],
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: []
  };

  const { imageData } = buildV3SyntheticSheet({
    answerKey,
    bubble2Marks: {
      tens: { digit: 2, kind: 'cross' },
      ones: { digit: 9, kind: 'check' }
    },
    packetMark: { packet: 'B', kind: 'fill' },
    marksBySection: {
      pg: {
        0: [{ opt: 'C', kind: 'check' }],
        1: [{ opt: 'A', kind: 'cross' }]
      }
    }
  });

  const res = omr.analyzeOmrImageData(imageData, answerKey);
  assert.equal(res.omrMode, 'auto');
  assert.equal(res.detectedAbsen, 29);
  assert.equal(res.idConfidence, 'ok');
  assert.equal(res.packet, 'B');
  assert.equal(res.packetConfidence, 'ok');
  assert.deepEqual(res.pgAnswers, ['C', 'A']);
});

test('computeFrameSharpness distinguishes crisp document edges from flat/blurry frames', () => {
  const w = 160, h = 160;
  const flat = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4).fill(210) };
  const sharpData = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 20; y < 140; y += 12) {
    for (let x = 20; x < 140; x++) {
      const i = (y * w + x) * 4;
      sharpData[i] = sharpData[i + 1] = sharpData[i + 2] = 20;
    }
  }
  const sharp = { width: w, height: h, data: sharpData };
  const sFlat = omr.computeFrameSharpness(flat);
  const sSharp = omr.computeFrameSharpness(sharp);
  assert.ok(sFlat < 5, `Expected flat sharpness < 5, got ${sFlat}`);
  assert.ok(sSharp > 25, `Expected sharp document > 25, got ${sSharp}`);
});

test('v3 review regression: binary ID strip works on real 720x498 SVG proportions with gray-45 ink', () => {
  const key = {
    ljkIdMode: 'binary',
    packetMode: 'ab',
    optionsCount: 5,
    pgKeys: Array.from({ length: 10 }, (_, i) => ({ num: i + 1, key: 'A', weight: 1 })),
    pgKompleksKeys: [], benarSalahKeys: [], menjodohkanKeys: []
  };
  const width = 720, height = 498;
  const data = new Uint8ClampedArray(width * height * 4).fill(235);
  const setPx = (x, y, g) => {
    const ix = Math.round(x), iy = Math.round(y);
    if (ix < 0 || ix >= width || iy < 0 || iy >= height) return;
    const i = (iy * width + ix) * 4;
    data[i] = data[i + 1] = data[i + 2] = g;
  };
  const fillSq = (cx, cy, half, g) => {
    for (let y = Math.floor(cy - half); y <= Math.ceil(cy + half); y++) {
      for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) setPx(x, y, g);
    }
  };
  const quad = { tl: { x: 30, y: 30 }, tr: { x: 690, y: 30 }, br: { x: 690, y: 468 }, bl: { x: 30, y: 468 } };
  fillSq(quad.tl.x, quad.tl.y, 12, 35);
  fillSq(quad.tr.x, quad.tr.y, 9, 35);
  fillSq(quad.br.x, quad.br.y, 9, 35);
  fillSq(quad.bl.x, quad.bl.y, 9, 35);

  const layout = omr.buildUnifiedOmrLayout(key);
  const bits = omr.encodeBinaryStrip(19, 'B');
  const gridW = 660, gridH = 438;
  layout.binaryStrip.cells.forEach((cell, idx) => {
    const cx = 30 + cell.u * gridW;
    const cy = 30 + cell.v * gridH;
    const hw = cell.rU * gridW;
    const hh = cell.rV * gridH;
    if (bits[idx]) {
      for (let y = Math.floor(cy - hh); y <= Math.ceil(cy + hh); y++) {
        for (let x = Math.floor(cx - hw); x <= Math.ceil(cx + hw); x++) setPx(x, y, 45);
      }
    }
  });

  const res = omr.analyzeOmrImageData({ width, height, data }, key);
  assert.equal(res.omrMode, 'auto');
  assert.equal(res.detectedAbsen, 19, 'Binary strip must decode accurately on wide-aspect 720x498 printed LJK with gray-45 ink');
  assert.equal(res.idConfidence, 'ok');
  assert.equal(res.packet, 'B');
  assert.equal(res.packetConfidence, 'ok');
});

test('v3 review regression: detectFiducialCorners handles 10-degree handheld tilt and projective foreshortening without false 180 flip', () => {
  // 1. Handheld 10-degree rotated fiducials (drawn as true rotated squares!)
  const w = 800, h = 960;
  const rotData = new Uint8ClampedArray(w * h * 4).fill(245);
  const drawRotSquare = (cx, cy, half, angleRad, gray) => {
    const cos = Math.cos(angleRad), sin = Math.sin(angleRad);
    const bound = Math.ceil(half * 1.5) + 2;
    for (let dy = -bound; dy <= bound; dy++) {
      for (let dx = -bound; dx <= bound; dx++) {
        const lx = dx * cos + dy * sin;
        const ly = -dx * sin + dy * cos;
        if (Math.abs(lx) <= half && Math.abs(ly) <= half) {
          const px = Math.round(cx + dx), py = Math.round(cy + dy);
          if (px >= 0 && px < w && py >= 0 && py < h) {
            const idx = (py * w + px) * 4;
            rotData[idx] = rotData[idx + 1] = rotData[idx + 2] = gray;
          }
        }
      }
    }
  };
  const ang = (10 * Math.PI) / 180;
  const cx0 = 400, cy0 = 480;
  const rotPt = (x, y) => ({
    x: cx0 + (x - cx0) * Math.cos(ang) - (y - cy0) * Math.sin(ang),
    y: cy0 + (x - cx0) * Math.sin(ang) + (y - cy0) * Math.cos(ang)
  });
  const rTL = rotPt(110, 120), rTR = rotPt(690, 120), rBR = rotPt(690, 840), rBL = rotPt(110, 840);
  drawRotSquare(rTL.x, rTL.y, 14, ang, 20);
  drawRotSquare(rTR.x, rTR.y, 10.5, ang, 20);
  drawRotSquare(rBR.x, rBR.y, 10.5, ang, 20);
  drawRotSquare(rBL.x, rBL.y, 10.5, ang, 20);

  const detTilted = omr.detectFiducialCorners({ width: w, height: h, data: rotData });
  assert.ok(detTilted, '10-degree handheld tilted LJK fiducials must be detected');
  const oriTilted = omr.orientFiducialCorners(detTilted);
  assert.equal(oriTilted.detectedRotation, 0);

  // 2. Strong projective foreshortening: BR closest (larger scale), TL farthest (smaller scale),
  //    yet TL is intrinsically 24x24 (1.78x area) vs 18x18 -> orientFiducialCorners must NOT flip 180!
  const perspQuad = {
    tl: { x: 185, y: 120 },
    tr: { x: 615, y: 120 },
    br: { x: 740, y: 900 },
    bl: { x: 60, y: 900 }
  };
  const H = omr.computeHomography(perspQuad);
  const wScale = (u, v) => Math.pow(H[6] * u + H[7] * v + H[8], 3);
  // True physical areas: TL = 576 (24x24), TR=BR=BL = 324 (18x18); observed pixel area scales by 1/w^3
  const simulatedCorners = {
    tl: { ...perspQuad.tl, area: 576 / wScale(0, 0) },
    tr: { ...perspQuad.tr, area: 324 / wScale(1, 0) },
    br: { ...perspQuad.br, area: 324 / wScale(1, 1) },
    bl: { ...perspQuad.bl, area: 324 / wScale(0, 1) }
  };
  const orientedPersp = omr.orientFiducialCorners(simulatedCorners);
  assert.equal(orientedPersp.detectedRotation, 0, 'Perspective foreshortening on upright sheet must not falsely flip 180 degrees');
  assert.equal(orientedPersp.corners.tl.x, perspQuad.tl.x);
});
