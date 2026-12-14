/* Small SVG building blocks shared by the scenes: time-series chart, stat tiles, meters.
   Every chart registers its data so the hover layer can show exact values. */
(function (global) {
  'use strict';

  const { esc, md, tr, num } = global.H;
  const registry = {};
  let seq = 0;

  // A time series: one value per step. kind: 'line' | 'step' | 'area' | 'gap' (fill between
  // `data` and `base`, used for throttling).
  function chart(o) {
    const id = `c${++seq}`;
    const W = o.w || 760;
    const Hh = o.h || 220;
    const pad = { l: 56, r: 14, t: 12, b: 26 };
    const iw = W - pad.l - pad.r;
    const ih = Hh - pad.t - pad.b;
    const n = o.n;
    const yMax = o.yMax || 1;
    const X = i => pad.l + (i / Math.max(1, n - 1)) * iw;
    const Y = v => pad.t + ih - Math.min(1, Math.max(0, v / yMax)) * ih;
    const f = o.progress === undefined ? 1 : o.progress;
    const upto = Math.max(1, Math.round(f * (n - 1)) + 1);
    const every = Math.max(1, Math.floor(n / 480)); // keep paths light

    const pts = (data, end) => {
      const out = [];
      for (let i = 0; i < end; i += every) out.push([X(i), Y(data[i])]);
      if ((end - 1) % every) out.push([X(end - 1), Y(data[end - 1])]);
      return out;
    };
    const line = p => p.map((q, i) => (i ? 'L' : 'M') + q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('');
    const stepLine = (data, end) => {
      let d = `M${X(0).toFixed(1)},${Y(data[0]).toFixed(1)}`;
      for (let i = 1; i < end; i++) {
        if (data[i] !== data[i - 1]) d += `L${X(i).toFixed(1)},${Y(data[i - 1]).toFixed(1)}L${X(i).toFixed(1)},${Y(data[i]).toFixed(1)}`;
      }
      return d + `L${X(end - 1).toFixed(1)},${Y(data[end - 1]).toFixed(1)}`;
    };

    const grid = (o.yTicks || []).map(v => `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(v)}" y2="${Y(v)}"/>
      <text class="ax" x="${pad.l - 6}" y="${Y(v) + 4}" text-anchor="end">${esc(o.yFmt ? o.yFmt(v) : num(v))}</text>`).join('');
    const anchor = i => (i <= 0 ? 'start' : i >= n - 1 ? 'end' : 'middle');
    const xt = (o.xTicks || []).map(i => `<text class="ax" x="${X(i)}" y="${Hh - 8}" text-anchor="${anchor(i)}">${esc(o.xFmt ? o.xFmt(i) : i)}</text>`).join('');
    const bands = (o.bands || []).map(b => `<rect class="band" x="${X(b.from)}" y="${pad.t}" width="${Math.max(2, X(b.to) - X(b.from))}" height="${ih}"/>
      ${b.label ? `<text class="band-label" x="${X(b.from) + 4}" y="${pad.t + 12}">${esc(b.label)}</text>` : ''}`).join('');

    const body = o.series.map(s => {
      const end = s.full ? n : upto;
      if (s.kind === 'area') {
        const p = pts(s.data, end);
        return `<path class="${s.cls}" d="${line(p)}L${X(end - 1)},${Y(0)}L${X(0)},${Y(0)}Z"/>`;
      }
      if (s.kind === 'gap') {
        const top = pts(s.data, end);
        const bot = pts(s.base, end).reverse();
        return `<path class="${s.cls}" d="${line(top)}L${bot.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join('L')}Z"/>`;
      }
      if (s.kind === 'step') return `<path class="${s.cls}" d="${stepLine(s.data, end)}"/>`;
      return `<path class="${s.cls}" d="${line(pts(s.data, end))}"/>`;
    }).join('');

    const refs = (o.refs || []).map(r => `<line class="${r.cls || 'ref'}" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(r.v)}" y2="${Y(r.v)}"/>
      <text class="ref-label" x="${W - pad.r - 4}" y="${Y(r.v) - 5}" text-anchor="end">${esc(r.label)}</text>`).join('');

    const cursor = f < 1 ? `<line class="cursor" x1="${X(upto - 1)}" x2="${X(upto - 1)}" y1="${pad.t}" y2="${pad.t + ih}"/>` : '';

    registry[id] = { o, X, pad, iw, n, W };
    const legend = o.series.filter(s => s.label).map(s =>
      `<span class="lg"><span class="lg-sw ${s.cls}"></span>${md(s.label)}</span>`).join('');

    return `<figure class="viz">
      ${o.title ? `<figcaption>${md(o.title)}</figcaption>` : ''}
      <div class="viz-legend">${legend}</div>
      <div class="viz-wrap" data-chart="${id}">
        <svg class="viz-chart" viewBox="0 0 ${W} ${Hh}" preserveAspectRatio="none" role="img" aria-label="${esc(o.aria || '')}">
          ${bands}${grid}
          <line class="axis" x1="${pad.l}" x2="${W - pad.r}" y1="${Y(0)}" y2="${Y(0)}"/>
          ${body}${refs}${cursor}
          <line class="hover-x" x1="0" x2="0" y1="${pad.t}" y2="${pad.t + ih}" style="display:none"/>
          ${xt}
        </svg>
        <div class="viz-tip" style="display:none"></div>
      </div>
    </figure>`;
  }

  // Crosshair + tooltip on every chart inside `root`.
  function bind(root) {
    root.querySelectorAll('.viz-wrap[data-chart]').forEach(wrap => {
      const c = registry[wrap.dataset.chart];
      if (!c) return;
      const svg = wrap.querySelector('svg');
      const tip = wrap.querySelector('.viz-tip');
      const hx = wrap.querySelector('.hover-x');
      const hide = () => { tip.style.display = 'none'; hx.style.display = 'none'; };
      wrap.addEventListener('mouseleave', hide);
      wrap.addEventListener('mousemove', e => {
        const box = svg.getBoundingClientRect();
        const vx = (e.clientX - box.left) / box.width * c.W;
        const i = Math.round((vx - c.pad.l) / c.iw * (c.n - 1));
        if (i < 0 || i >= c.n) return hide();
        const rows = c.o.series.filter(s => s.label).map(s => {
          const v = s.tip ? s.tip(i) : s.data[i];
          return `<div><span class="lg-sw ${s.cls}"></span>${md(s.label)} <strong>${esc(c.o.yFmt ? c.o.yFmt(v) : num(v))}</strong></div>`;
        }).join('');
        tip.innerHTML = `<div class="tip-x">${esc(c.o.xFmt ? c.o.xFmt(i, true) : i)}</div>${rows}`;
        tip.style.display = 'block';
        const px = (c.X(i) / c.W) * box.width;
        tip.style.left = Math.min(box.width - tip.offsetWidth - 4, Math.max(4, px + 12)) + 'px';
        hx.setAttribute('x1', c.X(i)); hx.setAttribute('x2', c.X(i));
        hx.style.display = '';
      });
    });
  }

  // Round, readable tick values up to `max`.
  function ticks(max, count) {
    const raw = max / (count || 4);
    const mag = Math.pow(10, Math.floor(Math.log10(raw || 1)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw) || raw;
    const out = [];
    for (let v = 0; v <= max + 1e-9; v += step) out.push(v);
    return out;
  }
  const niceMax = (v, count) => { const t = ticks(v * 1.08, count); return t[t.length - 1] < v * 1.02 ? t[t.length - 1] + (t[1] - t[0]) : t[t.length - 1]; };

  // Stat tiles: [{ label, value, sub, cls }]. cls: good | bad | warn.
  function tiles(items) {
    return `<div class="tiles">${items.filter(Boolean).map(t => `<div class="tile ${t.cls || ''}">
      <div class="tile-label">${md(t.label)}</div>
      <div class="tile-value">${t.icon ? `<span class="tile-icon">${t.icon}</span>` : ''}${esc(t.value)}</div>
      ${t.sub ? `<div class="tile-sub">${md(t.sub)}</div>` : ''}</div>`).join('')}</div>`;
  }

  // Horizontal meter: value against max, optional limit marker.
  function meter(value, max, o) {
    const p = Math.max(0, Math.min(1, value / (max || 1)));
    const lim = o && o.limit !== undefined ? `<span class="meter-limit" style="left:${Math.min(100, o.limit / max * 100)}%"></span>` : '';
    return `<span class="meter ${(o && o.cls) || ''}"><span class="meter-fill" style="width:${(p * 100).toFixed(1)}%"></span>${lim}</span>`;
  }

  const ease = f => (f <= 0 ? 0 : f >= 1 ? 1 : 1 - Math.pow(1 - f, 2));

  // Called before each render: the previous charts are gone from the DOM.
  const clear = () => Object.keys(registry).forEach(k => { delete registry[k]; });

  global.VIZ = { chart, bind, clear, ticks, niceMax, tiles, meter, ease, tr };
})(window);
