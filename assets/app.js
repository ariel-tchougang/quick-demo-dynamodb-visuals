/* Rendering, animation, language and theme. Scenes live in scenes-*.js, the arithmetic in engine.js. */
(function () {
  'use strict';

  const { tr, esc, md, plain } = window.H;
  const { UI, SCENES, L, VIZ, OVERVIEW } = window;

  const store = {
    get(k, d) { try { const v = localStorage.getItem('ddb-visually.' + k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('ddb-visually.' + k, v); } catch (e) { /* private mode */ } },
  };

  // idx 0 is the overview; scenes are 1..n.
  const app = { idx: 0, states: {}, progress: {}, memo: {}, timers: [], all: false };
  const root = document.getElementById('app');

  // --- State ----------------------------------------------------------------

  const scene = () => (app.idx === 0 ? null : SCENES[app.idx - 1]);
  const optionsOf = (c, s) => (typeof c.options === 'function' ? c.options(s) : c.options);

  function defaults(sc) {
    const s = {};
    sc.controls.forEach(c => { s[c.id] = c.default; });
    return s;
  }

  function stateOf(sc) {
    if (!app.states[sc.id]) app.states[sc.id] = defaults(sc);
    return app.states[sc.id];
  }

  // A select whose current value disappeared from its options falls back to its default.
  function normalize(sc, s) {
    sc.controls.forEach(c => {
      if (c.type !== 'select') return;
      const o = optionsOf(c, s);
      if (!o.some(x => x.value === s[c.id])) s[c.id] = o.some(x => x.value === c.default) ? c.default : o[0].value;
    });
  }

  function resultOf(sc, s) {
    const key = JSON.stringify(s);
    const m = app.memo[sc.id];
    if (m && m.key === key) return m.r;
    const r = sc.compute(s);
    app.memo[sc.id] = { key, r };
    return r;
  }

  const progressOf = sc => (app.all ? 1 : app.progress[sc.id] || 0);

  // --- Small renderers ------------------------------------------------------

  function renderControl(c, s) {
    if (c.visible && !c.visible(s)) return '';
    if (c.type === 'toggle') {
      return `<label class="ctl toggle">
        <input type="checkbox" data-ctl="${c.id}" ${s[c.id] ? 'checked' : ''}>
        <span class="switch" aria-hidden="true"></span>
        <span class="ctl-label">${md(tr(c.label))}</span></label>`;
    }
    const opts = optionsOf(c, s).map(o =>
      `<option value="${esc(o.value)}" ${o.value === s[c.id] ? 'selected' : ''}>${esc(plain(tr(o.label)))}</option>`).join('');
    return `<label class="ctl select"><span class="ctl-label">${md(tr(c.label))}</span>
      <select data-ctl="${c.id}">${opts}</select></label>`;
  }

  function renderBanner(b) {
    if (!b) return '';
    const icon = { warn: '⚠️', ok: '✅', info: '💡' }[b.kind] || '💡';
    return `<div class="banner b-${b.kind}"><span class="b-icon">${icon}</span><span>${md(tr(b.text, b.params))}</span></div>`;
  }

  function renderError(e) {
    return `<div class="error-box">
      <div class="err-title">✖ <code>${esc(e.title)}</code></div>
      ${e.message ? `<div class="err-msg"><code>${esc(e.message)}</code></div>` : ''}
      <p>${md(tr(e.explain, e.params))}</p></div>`;
  }

  function renderFacts(sc, s) {
    const facts = typeof sc.facts === 'function' ? sc.facts(s) : sc.facts;
    if (!facts || !facts.length) return '';
    return `<section class="card facts"><h2>${tr(UI.facts)}</h2>
      <ul>${facts.map(x => `<li>${md(tr(x))}</li>`).join('')}</ul></section>`;
  }

  function renderCode(sc, s, r) {
    const code = sc.code && sc.code(s, r);
    if (!code) return '';
    const lines = code.split('\n').map(l => {
      const i = l.indexOf('#');
      return i === -1 ? esc(l) : `${esc(l.slice(0, i))}<span class="c">${esc(l.slice(i))}</span>`;
    }).join('\n');
    return `<section class="card"><h2>${tr(UI.request)}</h2><pre class="code">${lines}</pre></section>`;
  }

  // --- Page -----------------------------------------------------------------

  function header() {
    const dark = document.documentElement.dataset.theme === 'dark';
    const tabs = [`<button type="button" role="tab" class="tab home" data-page="0" aria-selected="${app.idx === 0}" title="${esc(tr(UI.overview))}">
      <span class="tab-num">⌂</span><span class="tab-label">${tr(UI.overview)}</span></button>`]
      .concat(SCENES.map((x, i) => `<button type="button" role="tab" class="tab" data-page="${i + 1}" aria-selected="${i + 1 === app.idx}" title="${esc(plain(tr(x.title)))}">
      <span class="tab-num">${i + 1}</span><span class="tab-label">${tr(x.short)}</span></button>`)).join('');
    return `<header class="top">
        <div class="brand"><span class="logo" aria-hidden="true">🗄️</span>
          <div><div class="brand-title">${tr(UI.title)}</div><div class="brand-sub">${tr(UI.subtitle)}</div></div></div>
        <nav class="tabs" role="tablist">${tabs}</nav>
        <div class="tools">
          <div class="seg" role="group" aria-label="${tr(UI.language)}">
            <button type="button" data-lang="en" aria-pressed="${L.lang === 'en'}">EN</button>
            <button type="button" data-lang="fr" aria-pressed="${L.lang === 'fr'}">FR</button>
          </div>
          <button type="button" class="icon-btn theme" data-theme-toggle title="${tr(dark ? UI.themeToLight : UI.themeToDark)}" aria-label="${tr(dark ? UI.themeToLight : UI.themeToDark)}">${dark ? '☀️' : '🌙'}</button>
        </div>
      </header>`;
  }

  const footer = () => `<footer class="foot"><span>${tr(UI.disclaimer)}</span><span class="keys">${tr(UI.keys)}</span></footer>`;

  function render() {
    stopAnimation();
    VIZ.clear();
    const sc = scene();
    if (!sc) {
      root.innerHTML = `${header()}<main class="overview">${OVERVIEW.render(SCENES)}</main>${footer()}`;
      afterRender();
      return;
    }
    const s = stateOf(sc);
    normalize(sc, s);
    const r = resultOf(sc, s);
    const f = progressOf(sc);

    root.innerHTML = `${header()}
      <main class="layout">
        <aside class="side">
          <div class="scene-num">${app.idx} / ${SCENES.length} · ${sc.minutes} ${tr(UI.min)}</div>
          <h1>${md(tr(sc.title))}</h1>
          <section><h2>${tr(UI.scenario)}</h2><p>${md(tr(sc.story))}</p></section>
          <section><h2>${tr(UI.tryIt)}</h2><div class="controls">${sc.controls.map(c => renderControl(c, s)).join('')}</div></section>
          <div class="actions">
            <button type="button" class="btn primary" data-run>▶ ${tr(UI.send)}</button>
            <button type="button" class="btn ghost" data-reset>${tr(UI.reset)}</button>
          </div>
          <section class="point"><h2>${tr(UI.point)}</h2><p>${md(tr(sc.point))}</p></section>
        </aside>
        <section class="main">
          <div class="stage">${sc.stage(s, r, f)}</div>
          <div class="banner-slot">${f >= 1
            ? (r.error ? renderError(sc.error(s, r)) : '') + renderBanner(sc.banner && sc.banner(s, r))
            : `<div class="hint">${md(tr(UI.pressSend))}</div>`}</div>
          ${renderCode(sc, s, r)}
          ${renderFacts(sc, s)}
        </section>
      </main>
      ${footer()}`;
    afterRender();
  }

  function afterRender() {
    VIZ.bind(root);
    const tab = root.querySelector('.tab[aria-selected="true"]');
    if (tab && tab.scrollIntoView) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // --- Animation: the stage is redrawn with progress f going 0 → 1 -----------

  function stopAnimation() {
    app.timers.forEach(clearTimeout);
    app.timers = [];
  }

  function run() {
    const sc = scene();
    if (!sc) return;
    app.progress[sc.id] = 0;
    render();
    const s = stateOf(sc);
    const r = resultOf(sc, s);
    const stage = root.querySelector('.stage');
    const total = sc.duration || 2400;
    const frame = 50;
    for (let t = frame; t < total; t += frame) {
      app.timers.push(setTimeout(() => {
        const f = t / total;
        app.progress[sc.id] = f;
        VIZ.clear();
        stage.innerHTML = sc.stage(s, r, f);
      }, t));
    }
    app.timers.push(setTimeout(() => {
      app.progress[sc.id] = 1;
      render();
    }, total));
  }

  // --- Navigation, language, theme ------------------------------------------

  function go(i) {
    const n = SCENES.length + 1;
    app.idx = (i + n) % n;
    const id = app.idx === 0 ? 'overview' : SCENES[app.idx - 1].id;
    store.set('page', id);
    if (history.replaceState) history.replaceState(null, '', '#' + id);
    render();
    window.scrollTo(0, 0);
  }

  function reset() {
    const sc = scene();
    if (!sc) return;
    app.states[sc.id] = defaults(sc);
    app.progress[sc.id] = 0;
    render();
  }

  function setLang(lang) {
    L.lang = lang === 'fr' ? 'fr' : 'en';
    document.documentElement.lang = L.lang;
    store.set('lang', L.lang);
    render();
  }

  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    store.set('theme', theme);
  }

  // Re-render, then put keyboard focus back on the control that triggered it.
  function renderKeepingFocus(selector) {
    render();
    const el = selector && root.querySelector(selector);
    if (el) el.focus();
  }

  root.addEventListener('change', e => {
    const id = e.target.dataset && e.target.dataset.ctl;
    if (!id) return;
    const sc = scene();
    const s = stateOf(sc);
    s[id] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    app.progress[sc.id] = 0;
    app.all = false;
    renderKeepingFocus(`[data-ctl="${id}"]`);
  });

  root.addEventListener('click', e => {
    const t = e.target.closest('button, [data-page]');
    if (!t) return;
    if (t.hasAttribute('data-run')) run();
    else if (t.hasAttribute('data-reset')) reset();
    else if (t.dataset.page !== undefined) go(Number(t.dataset.page));
    else if (t.dataset.lang) setLang(t.dataset.lang);
    else if (t.hasAttribute('data-theme-toggle')) {
      setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
      renderKeepingFocus('[data-theme-toggle]');
    }
  });

  // Digits by physical key too: on AZERTY keyboards the top row needs Shift for digits.
  function digitOf(e) {
    if (/^[0-9]$/.test(e.key)) return Number(e.key);
    const m = /^(?:Digit|Numpad)([0-9])$/.exec(e.code || '');
    return m ? Number(m[1]) : null;
  }

  document.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (['select', 'input', 'textarea'].indexOf(tag) !== -1) return;
    const d = digitOf(e);
    if (e.key === 'ArrowRight') { go(app.idx + 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { go(app.idx - 1); e.preventDefault(); }
    else if (e.key === 'Home') { go(0); e.preventDefault(); }
    else if (e.key === 'Enter' && tag !== 'button' && tag !== 'summary' && tag !== 'a') { run(); e.preventDefault(); }
    else if (e.key === 'r' || e.key === 'R') reset();
    else if (d !== null) go(d === 0 ? 10 : d);
  });

  // --- Boot -----------------------------------------------------------------

  let dark = false;
  try { dark = window.matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { /* old browser */ }
  document.documentElement.dataset.theme = store.get('theme', dark ? 'dark' : 'light');
  L.lang = store.get('lang', 'en') === 'fr' ? 'fr' : 'en';
  document.documentElement.lang = L.lang;

  const pageIndex = id => (id === 'overview' ? 0 : SCENES.findIndex(x => x.id === id) + 1);
  const fromHash = location.hash ? pageIndex(location.hash.slice(1)) : -1;
  const fromStore = pageIndex(store.get('page', 'overview'));
  app.idx = fromHash > 0 || location.hash === '#overview' ? fromHash : (fromStore > 0 ? fromStore : 0);

  // ?lang=fr&theme=dark&run=1 — for fallback screenshots; overrides without being remembered.
  const params = new URLSearchParams(location.search);
  if (params.get('lang')) { L.lang = params.get('lang') === 'fr' ? 'fr' : 'en'; document.documentElement.lang = L.lang; }
  if (params.get('theme')) document.documentElement.dataset.theme = params.get('theme') === 'dark' ? 'dark' : 'light';
  if (params.get('run')) app.all = true;

  window.addEventListener('hashchange', () => {
    const i = pageIndex(location.hash.slice(1));
    if (i >= 0 && i !== app.idx) go(i);
  });

  render();
})();
