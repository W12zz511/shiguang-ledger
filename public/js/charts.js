/* 手写 Canvas 图表：环形图 / 折线图 / 柱状图 / 预算圆环
   支持 DPR、入场动画、悬停提示、容器尺寸变化重绘 */

const css = (name, fallback) => {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
};

function prepare(canvas) {
  const parent = canvas.parentElement;
  if (!parent) return null;
  const w = canvas.clientWidth || parent.clientWidth;
  const h = canvas.clientHeight || parent.clientHeight;
  if (!w || !h) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h, parent };
}

const easeOut = (t) => 1 - Math.pow(1 - t, 3);

function ensureTooltip(parent) {
  let tip = parent.querySelector(':scope > .chart-tip');
  if (!tip) {
    tip = document.createElement('div');
    tip.className = 'chart-tip';
    parent.append(tip);
  }
  return tip;
}

function niceMax(value) {
  if (value <= 0) return 100;
  const exp = Math.floor(Math.log10(value));
  const base = Math.pow(10, exp);
  const n = value / base;
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return step * base;
}

function roundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/* ------------------------------- 环形图 ------------------------------- */
export function donutChart(canvas, data, options = {}) {
  const format = options.format || ((v) => v);
  let progress = 0;
  let raf = 0;
  let hover = -1;
  let geo = null;
  const items = () => data.filter((d) => Number(d.value) > 0);
  let tip;

  function draw() {
    const p = prepare(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    tip = ensureTooltip(p.parent);
    const cx = w / 2;
    const cy = h / 2;
    const outer = Math.min(w, h) / 2 - 4;
    const thickness = Math.max(12, outer * 0.34);
    const radius = outer - thickness / 2;
    const list = items();
    const total = list.reduce((s, d) => s + Number(d.value), 0);
    geo = { cx, cy, radius, thickness, list, total };

    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = css('--surface-3', '#ebe6da');
    ctx.lineWidth = thickness;
    ctx.stroke();

    if (!total) {
      tip.style.opacity = 0;
      return;
    }

    let start = -Math.PI / 2;
    const gap = list.length > 1 ? 0.025 : 0;
    list.forEach((d, i) => {
      const angle = (Number(d.value) / total) * Math.PI * 2 * easeOut(progress);
      if (angle <= gap) { start += angle; return; }
      const active = hover === i;
      ctx.beginPath();
      ctx.arc(cx, cy, active ? radius + 2 : radius, start + gap / 2, start + angle - gap / 2);
      ctx.strokeStyle = d.color || css('--brand', '#0d6b5f');
      ctx.lineWidth = active ? thickness + 5 : thickness;
      ctx.lineCap = list.length > 1 ? 'butt' : 'round';
      ctx.stroke();
      start += angle;
    });

    // 中心文字
    const focus = hover >= 0 ? list[hover] : null;
    const title = focus ? focus.label : (options.centerTitle || '总支出');
    const value = focus ? `${Math.round((focus.value / total) * 100)}%` : (options.centerFormat || format)(total);
    ctx.textAlign = 'center';
    ctx.fillStyle = css('--ink', '#10201c');
    ctx.font = `700 ${Math.max(15, Math.min(20, radius / 4.2))}px ${css('--font', 'sans-serif')}`;
    ctx.fillText(value, cx, cy + 2);
    ctx.fillStyle = css('--muted', '#6d7a74');
    ctx.font = `500 11px ${css('--font', 'sans-serif')}`;
    ctx.fillText(title, cx, cy + 20);
  }

  function move(event) {
    if (!geo) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left - geo.cx;
    const y = event.clientY - rect.top - geo.cy;
    const dist = Math.hypot(x, y);
    let index = -1;
    if (dist >= geo.radius - geo.thickness / 2 - 6 && dist <= geo.radius + geo.thickness / 2 + 8 && geo.total) {
      let angle = Math.atan2(y, x) + Math.PI / 2;
      if (angle < 0) angle += Math.PI * 2;
      let acc = 0;
      for (let i = 0; i < geo.list.length; i++) {
        const span = (geo.list[i].value / geo.total) * Math.PI * 2;
        if (angle >= acc && angle < acc + span) { index = i; break; }
        acc += span;
      }
    }
    if (index !== hover) {
      hover = index;
      draw();
    }
    if (index >= 0) {
      tip.textContent = `${geo.list[index].label} · ${format(geo.list[index].value)}`;
      tip.style.left = `${geo.cx + Math.cos(Math.atan2(y, x)) * (geo.radius + 18)}px`;
      tip.style.top = `${geo.cy + Math.sin(Math.atan2(y, x)) * (geo.radius + 18)}px`;
      tip.style.opacity = 1;
    } else {
      tip.style.opacity = 0;
    }
  }

  function animate() {
    cancelAnimationFrame(raf);
    const start = performance.now();
    const run = (now) => {
      progress = Math.min(1, (now - start) / 800);
      draw();
      if (progress < 1) raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
  }

  const ro = new ResizeObserver(() => draw());
  ro.observe(canvas.parentElement);
  canvas.addEventListener('mousemove', move);
  canvas.addEventListener('mouseleave', () => { hover = -1; tip && (tip.style.opacity = 0); draw(); });
  animate();

  return {
    update(next) {
      data = next;
      progress = 1;
      draw();
    },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      tip?.remove();
    }
  };
}

/* ------------------------------- 折线 / 面积图 ------------------------------- */
export function lineChart(canvas, series, labels, options = {}) {
  const format = options.format || ((v) => v);
  const axisFormat = options.axisFormat || ((v) => (v >= 10000 ? `${(v / 10000).toFixed(1)}w` : Math.round(v)));
  let progress = 0;
  let raf = 0;
  let hoverIndex = -1;
  let geo = null;
  let tip;

  function draw() {
    const p = prepare(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    tip = ensureTooltip(p.parent);
    const pad = { top: 18, right: 12, bottom: 26, left: 44 };
    const iw = w - pad.left - pad.right;
    const ih = h - pad.top - pad.bottom;
    const maxValue = niceMax(Math.max(...series.flatMap((s) => s.values), 1));
    const count = labels.length;
    const xAt = (i) => pad.left + (count <= 1 ? iw / 2 : (i / (count - 1)) * iw);
    const yAt = (v) => pad.top + ih - (v / maxValue) * ih;

    ctx.clearRect(0, 0, w, h);
    geo = { pad, iw, ih, xAt, yAt, count };

    // 网格
    ctx.strokeStyle = css('--line', '#e6e1d5');
    ctx.fillStyle = css('--faint', '#98a49e');
    ctx.lineWidth = 1;
    ctx.font = `500 10px ${css('--font', 'sans-serif')}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const v = (maxValue / 4) * i;
      const y = yAt(v);
      ctx.beginPath();
      ctx.moveTo(pad.left, y + 0.5);
      ctx.lineTo(w - pad.right, y + 0.5);
      ctx.stroke();
      ctx.fillText(axisFormat(v), pad.left - 8, y);
    }

    // x 轴标签
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const step = Math.max(1, Math.ceil(count / (w < 480 ? 5 : 8)));
    labels.forEach((label, i) => {
      if (i % step !== 0 && i !== count - 1) return;
      ctx.fillText(label, xAt(i), h - pad.bottom + 8);
    });

    series.forEach((s) => {
      const pts = s.values.map((v, i) => ({ x: xAt(i), y: yAt(v * easeOut(progress)) }));
      if (!pts.length) return;

      if (s.fill !== false) {
        const gradient = ctx.createLinearGradient(0, pad.top, 0, pad.top + ih);
        gradient.addColorStop(0, `${s.color}38`);
        gradient.addColorStop(1, `${s.color}00`);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pad.top + ih);
        pts.forEach((pt) => ctx.lineTo(pt.x, pt.y));
        ctx.lineTo(pts[pts.length - 1].x, pad.top + ih);
        ctx.closePath();
        ctx.fillStyle = gradient;
        ctx.fill();
      }

      ctx.beginPath();
      pts.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else {
          const prev = pts[i - 1];
          const cx = (prev.x + pt.x) / 2;
          ctx.bezierCurveTo(cx, prev.y, cx, pt.y, pt.x, pt.y);
        }
      });
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    });

    if (hoverIndex >= 0 && progress === 1) {
      const x = xAt(hoverIndex);
      ctx.beginPath();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = css('--line-strong', '#d8d2c4');
      ctx.lineWidth = 1;
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, pad.top + ih);
      ctx.stroke();
      ctx.setLineDash([]);
      series.forEach((s) => {
        const y = yAt(s.values[hoverIndex] || 0);
        ctx.beginPath();
        ctx.arc(x, y, 4, 0, Math.PI * 2);
        ctx.fillStyle = css('--surface', '#fffdf9');
        ctx.fill();
        ctx.strokeStyle = s.color;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      });
    }
  }

  function move(event) {
    if (!geo) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    if (x < geo.pad.left - 10 || x > rect.width - geo.pad.right + 10) {
      hoverIndex = -1;
      tip.style.opacity = 0;
      draw();
      return;
    }
    const ratio = Math.min(1, Math.max(0, (x - geo.pad.left) / geo.iw));
    const index = Math.round(ratio * (geo.count - 1));
    if (index !== hoverIndex) {
      hoverIndex = index;
      draw();
    }
    const rows = series.map((s) => `${s.name} ${format(s.values[index] || 0)}`).join('<br>');
    tip.innerHTML = `<b>${labels[index]}</b><br>${rows}`;
    tip.style.left = `${geo.xAt(index)}px`;
    tip.style.top = `${geo.yAt(Math.max(...series.map((s) => s.values[index] || 0))) - 6}px`;
    tip.style.opacity = 1;
  }

  function animate() {
    cancelAnimationFrame(raf);
    const start = performance.now();
    const run = (now) => {
      progress = Math.min(1, (now - start) / 900);
      draw();
      if (progress < 1) raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
  }

  const ro = new ResizeObserver(() => draw());
  ro.observe(canvas.parentElement);
  canvas.addEventListener('mousemove', move);
  canvas.addEventListener('mouseleave', () => { hoverIndex = -1; tip && (tip.style.opacity = 0); draw(); });
  animate();

  return {
    update(nextSeries, nextLabels) {
      series = nextSeries;
      labels = nextLabels;
      draw();
    },
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      tip?.remove();
    }
  };
}

/* ------------------------------- 柱状图 ------------------------------- */
export function barChart(canvas, series, labels, options = {}) {
  const format = options.format || ((v) => v);
  const axisFormat = options.axisFormat || ((v) => (v >= 10000 ? `${(v / 10000).toFixed(1)}w` : Math.round(v)));
  let progress = 0;
  let raf = 0;
  let hoverIndex = -1;
  let geo = null;
  let tip;

  function draw() {
    const p = prepare(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    tip = ensureTooltip(p.parent);
    const pad = { top: 16, right: 10, bottom: 26, left: 42 };
    const iw = w - pad.left - pad.right;
    const ih = h - pad.top - pad.bottom;
    const maxValue = niceMax(Math.max(...series.flatMap((s) => s.values), 1));
    const groupWidth = iw / labels.length;
    const barWidth = Math.min(16, (groupWidth * 0.55) / series.length);
    const gap = 3;
    const totalWidth = barWidth * series.length + gap * (series.length - 1);
    geo = { pad, ih, groupWidth, barWidth, gap, totalWidth };

    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = css('--line', '#e6e1d5');
    ctx.fillStyle = css('--faint', '#98a49e');
    ctx.lineWidth = 1;
    ctx.font = `500 10px ${css('--font', 'sans-serif')}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const v = (maxValue / 4) * i;
      const y = pad.top + ih - (v / maxValue) * ih;
      ctx.beginPath();
      ctx.moveTo(pad.left, y + 0.5);
      ctx.lineTo(w - pad.right, y + 0.5);
      ctx.stroke();
      ctx.fillText(axisFormat(v), pad.left - 8, y);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    labels.forEach((label, i) => {
      const center = pad.left + groupWidth * i + groupWidth / 2;
      if (hoverIndex === i) {
        ctx.fillStyle = css('--surface-2', '#f4f1e9');
        ctx.fillRect(pad.left + groupWidth * i + 1, pad.top, groupWidth - 2, ih);
      }
      ctx.fillStyle = css('--faint', '#98a49e');
      const skip = labels.length > 8 && i % 2 !== 0;
      if (!skip) ctx.fillText(label, center, h - pad.bottom + 8);

      series.forEach((s, si) => {
        const value = (s.values[i] || 0) * easeOut(progress);
        const barH = (value / maxValue) * ih;
        if (barH <= 0) return;
        const x = center - totalWidth / 2 + si * (barWidth + gap);
        const y = pad.top + ih - barH;
        ctx.fillStyle = s.color;
        roundedRect(ctx, x, y, barWidth, barH, Math.min(4, barH));
        ctx.fill();
      });
    });
  }

  function move(event) {
    if (!geo) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const index = Math.floor((x - geo.pad.left) / geo.groupWidth);
    if (index < 0 || index >= labels.length) {
      if (hoverIndex !== -1) { hoverIndex = -1; tip.style.opacity = 0; draw(); }
      return;
    }
    if (index !== hoverIndex) { hoverIndex = index; draw(); }
    const rows = series.map((s) => `${s.name} ${format(s.values[index] || 0)}`).join('<br>');
    tip.innerHTML = `<b>${labels[index]}</b><br>${rows}`;
    tip.style.left = `${geo.pad.left + geo.groupWidth * index + geo.groupWidth / 2}px`;
    tip.style.top = `${geo.pad.top + 30}px`;
    tip.style.opacity = 1;
  }

  function animate() {
    cancelAnimationFrame(raf);
    const start = performance.now();
    const run = (now) => {
      progress = Math.min(1, (now - start) / 850);
      draw();
      if (progress < 1) raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
  }

  const ro = new ResizeObserver(() => draw());
  ro.observe(canvas.parentElement);
  canvas.addEventListener('mousemove', move);
  canvas.addEventListener('mouseleave', () => { hoverIndex = -1; tip && (tip.style.opacity = 0); draw(); });
  animate();

  return {
    update(nextSeries, nextLabels) { series = nextSeries; labels = nextLabels; hoverIndex = -1; draw(); },
    destroy() { cancelAnimationFrame(raf); ro.disconnect(); tip?.remove(); }
  };
}

/* ------------------------------- 预算圆环 ------------------------------- */
export function ringChart(canvas, ratio, color) {
  let progress = 0;
  let raf = 0;
  const target = Math.min(ratio, 1);

  function draw() {
    const p = prepare(canvas);
    if (!p) return;
    const { ctx, w, h } = p;
    const cx = w / 2;
    const cy = h / 2;
    const radius = Math.min(w, h) / 2 - 10;
    const lineWidth = 10;
    ctx.clearRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = css('--surface-3', '#ebe6da');
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * target * easeOut(progress));
    ctx.strokeStyle = color || css('--brand', '#0d6b5f');
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  function animate() {
    const start = performance.now();
    const run = (now) => {
      progress = Math.min(1, (now - start) / 900);
      draw();
      if (progress < 1) raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
  }

  const ro = new ResizeObserver(() => draw());
  ro.observe(canvas.parentElement);
  animate();

  return { destroy() { cancelAnimationFrame(raf); ro.disconnect(); } };
}