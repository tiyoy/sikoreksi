(function (global) {
  'use strict';

  const DEFAULT_LABELS = ['< 60', '60 - 69', '70 - 79', '80 - 89', '90 - 100'];
  const DEFAULT_COLORS = ['#f43f5e', '#f59e0b', '#3b82f6', '#10b981', '#059669'];

  const chartStates = new WeakMap();

  function drawRoundedTopRect(ctx, x, y, w, h, r) {
    if (h <= 0 || w <= 0) return;
    const radius = Math.min(r, w / 2, h);
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
  }

  function drawChart(canvas) {
    const st = chartStates.get(canvas);
    if (!st) return;

    const parent = canvas.parentElement;
    const cssW = Math.max(240, (parent && parent.clientWidth) || canvas.clientWidth || 320);
    const cssH = Math.max(200, (parent && parent.clientHeight) || canvas.clientHeight || 256);
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const { buckets, labels, colors, hoveredIndex } = st;
    const padTop = 28;
    const padRight = 16;
    const padBottom = 38;
    const padLeft = 36;
    const plotW = cssW - padLeft - padRight;
    const plotH = cssH - padTop - padBottom;

    const maxData = Math.max(0, ...buckets);
    const yMax = maxData <= 4 ? 4 : Math.ceil(maxData / 4) * 4;
    const steps = 4;

    const isDark = typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset.theme === 'dark';
    const gridBaseColor = isDark ? '#334155' : '#cbd5e1';
    const gridLineColor = isDark ? '#1e293b' : '#e2e8f0';
    const yLabelColor = isDark ? '#94a3b8' : '#64748b';
    const hoverBgColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(15, 23, 42, 0.05)';
    const valActiveColor = isDark ? '#f8fafc' : '#0f172a';
    const valZeroColor = isDark ? '#64748b' : '#94a3b8';
    const xLabelHoverColor = isDark ? '#f8fafc' : '#0a192f';
    const xLabelColor = isDark ? '#cbd5e1' : '#475569';
    const tooltipBg = isDark ? '#f8fafc' : '#0a192f';
    const tooltipFg = isDark ? '#0f172a' : '#ffffff';

    ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = 'middle';

    // Horizontal grid & Y axis labels
    for (let i = 0; i <= steps; i++) {
      const val = Math.round((yMax / steps) * i);
      const y = padTop + plotH - (plotH * i) / steps;
      ctx.strokeStyle = i === 0 ? gridBaseColor : gridLineColor;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padLeft, Math.round(y) + 0.5);
      ctx.lineTo(padLeft + plotW, Math.round(y) + 0.5);
      ctx.stroke();

      ctx.fillStyle = yLabelColor;
      ctx.textAlign = 'right';
      ctx.fillText(String(val), padLeft - 8, y);
    }

    const n = buckets.length;
    const slotW = plotW / n;
    const barW = Math.min(56, Math.max(20, slotW * 0.56));
    st.barRects = [];

    for (let i = 0; i < n; i++) {
      const val = buckets[i] || 0;
      const barH = yMax > 0 ? (val / yMax) * plotH : 0;
      const x = padLeft + i * slotW + (slotW - barW) / 2;
      const y = padTop + plotH - barH;
      const isHovered = hoveredIndex === i;

      st.barRects.push({ x: padLeft + i * slotW, y: padTop, w: slotW, h: plotH, val, label: labels[i] });

      if (isHovered) {
        ctx.fillStyle = hoverBgColor;
        ctx.fillRect(padLeft + i * slotW + 2, padTop, slotW - 4, plotH);
      }

      ctx.fillStyle = colors[i % colors.length];
      ctx.globalAlpha = hoveredIndex !== -1 && !isHovered ? 0.65 : 1;
      drawRoundedTopRect(ctx, x, y, barW, barH, 8);
      ctx.globalAlpha = 1;

      // Value above bar
      ctx.fillStyle = val > 0 ? valActiveColor : valZeroColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.font = '700 12px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(String(val), x + barW / 2, Math.max(14, y - 5));

      // X axis label
      ctx.fillStyle = isHovered ? xLabelHoverColor : xLabelColor;
      ctx.textBaseline = 'top';
      ctx.font = (isHovered ? '700 ' : '600 ') + '11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      ctx.fillText(labels[i], x + barW / 2, padTop + plotH + 10);
    }

    // Tooltip on hover / tap
    if (hoveredIndex >= 0 && hoveredIndex < n) {
      const item = st.barRects[hoveredIndex];
      const text = `Rentang ${item.label}: ${item.val} siswa`;
      ctx.font = '600 11px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
      const tw = ctx.measureText(text).width + 18;
      const th = 26;
      const cx = item.x + item.w / 2;
      const tx = Math.max(8, Math.min(cssW - tw - 8, cx - tw / 2));
      const ty = 4;

      ctx.fillStyle = tooltipBg;
      drawRoundedTopRect(ctx, tx, ty, tw, th, 6);
      ctx.fillRect(tx, ty + th - 6, tw, 6);
      ctx.fillStyle = tooltipFg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, tx + tw / 2, ty + th / 2);
    }
  }

  function bindChartEvents(canvas) {
    const handlePointer = (ev) => {
      const st = chartStates.get(canvas);
      if (!st || !st.barRects) return;
      const rect = canvas.getBoundingClientRect();
      const px = ev.clientX - rect.left;
      const py = ev.clientY - rect.top;
      let hit = -1;
      for (let i = 0; i < st.barRects.length; i++) {
        const b = st.barRects[i];
        if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
          hit = i;
          break;
        }
      }
      if (hit !== st.hoveredIndex) {
        st.hoveredIndex = hit;
        drawChart(canvas);
      }
    };

    const clearHover = () => {
      const st = chartStates.get(canvas);
      if (st && st.hoveredIndex !== -1) {
        st.hoveredIndex = -1;
        drawChart(canvas);
      }
    };

    canvas.addEventListener('pointermove', handlePointer);
    canvas.addEventListener('pointerdown', handlePointer);
    canvas.addEventListener('pointerleave', clearHover);

    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      const ro = new ResizeObserver(() => drawChart(canvas));
      ro.observe(canvas.parentElement);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('resize', () => drawChart(canvas));
    }
  }

  function renderDistributionChart(canvas, buckets, options) {
    if (!canvas) return;
    const opts = options || {};
    const existing = chartStates.get(canvas);
    const nextBuckets = Array.isArray(buckets) && buckets.length === 5 ? buckets : [0, 0, 0, 0, 0];

    if (existing) {
      existing.buckets = nextBuckets;
      existing.labels = opts.labels || DEFAULT_LABELS;
      existing.colors = opts.colors || DEFAULT_COLORS;
      drawChart(canvas);
      return;
    }

    chartStates.set(canvas, {
      buckets: nextBuckets,
      labels: opts.labels || DEFAULT_LABELS,
      colors: opts.colors || DEFAULT_COLORS,
      hoveredIndex: -1,
      barRects: []
    });
    bindChartEvents(canvas);
    drawChart(canvas);
  }

  const api = { renderDistributionChart };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.SIKOREKSI = global.SIKOREKSI || {};
    global.SIKOREKSI.chart = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
