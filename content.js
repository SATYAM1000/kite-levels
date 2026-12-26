// Finds the chart(s) on the page and draws the levels as temporary, unsaved lines. Never touches order controls.
(() => {
  if (window.__kiteLevels) return;
  const KEY = 'kite-levels-off', HIDDEN = 'kite-levels-hidden-kinds', POS = 'kite-levels-pos', STORE = 'kite-levels-1h-2', state = new Map();
  localStorage.removeItem('kite-levels-1h');                    // older versions could save half-finished days
  const GROUPS = {                                              // colour on dark and light charts, and line, for each timeframe
    day: { label: 'Day', var: '--day', dark: '#ffb74d', light: '#d97706', width: 2, style: 0 },
    '1h': { label: '1 hour', var: '--h1', dark: '#64b5f6', light: '#2563eb', width: 1, style: 1, box: true },
    '5m': { label: '5 minute', var: '--m5', dark: '#ce93d8', light: '#9333ea', width: 1, style: 2 },
  };
  const KINDS = [                                               // the choices in the dropdown
    { id: 'pd', tf: 'day', label: 'Previous day high / low', short: 'PDH, PDL' },
    { id: 'pdlast', tf: 'day', label: 'Previous day last candle', short: 'PD last', help: 'Can differ from the official close, which is set in the closing auction' },
    { id: 'lw', tf: 'day', label: 'Last week high / low', short: 'LWH, LWL' },
    { id: '1h', tf: '1h', label: '1-hour zones', short: '1H\u00d74', help: '1H\u00d74 = price where the 1-hour chart turned 4 times' },
    { id: '30m', tf: '5m', label: 'First 30 minutes high / low', short: '30m' },
    { id: '5m', tf: '5m', label: '5-minute zones', short: '5m\u00d73', help: '5m\u00d73 = price where the 5-minute chart turned 3 times' },
  ];
  const fade = hex => `rgba(${[1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(',')},0.4)`;
  function pageTheme() {                                        // follows Kite's own light or dark theme
    for (const e of [document.body, document.documentElement]) {
      const c = (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) || []).map(Number);
      if (c.length >= 3 && c[3] !== 0) return c[0] * .3 + c[1] * .59 + c[2] * .11 < 128 ? 'dark' : 'light';
    }
    return 'light';
  }
  let theme = 'light';
  // Hourly candles seen on any chart, kept in this browser so 1-hour zones also work on a 5-minute chart
  const read = (key, empty) => { try { return JSON.parse(localStorage.getItem(key)) || empty; } catch { return empty; } };
  const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ } };
  const load = () => read(STORE, {});
  const recall = symbol => { const m = load()[symbol]; return Array.isArray(m) ? { hourly: m } : m || {}; };  // 1.4 and 1.5 saved a plain list
  function remember(symbol, memory) {
    const all = load(), old = JSON.stringify(all[symbol]); if (old === JSON.stringify(memory)) return;
    delete all[symbol]; all[symbol] = memory;
    for (const k of Object.keys(all).slice(0, -15)) delete all[k];
    save(STORE, all);
  }
  let on = localStorage.getItem(KEY) !== '1', busy = false, again = false, stopped = false;
  const before = read('kite-levels-hidden', []);                // 1.6 and 1.7 hid whole timeframes
  const hidden = new Set(read(HIDDEN, ['pdlast', ...KINDS.filter(k => before.includes(k.tf)).map(k => k.id)])), shown = () => KINDS.map(k => k.id).filter(id => !hidden.has(id));

  function apis(w = window, out = [], depth = 0) {
    for (const f of w.document.querySelectorAll('iframe')) {
      try {
        const c = f.contentWindow, a = c.tradingViewApi || c.TradingViewApi;
        if (a && typeof a.activeChart === 'function') out.push(a);
        else if (depth < 3) apis(c, out, depth + 1);
      } catch { /* another site's frame */ }
    }
    return out;
  }
  const charts = () => apis().flatMap(a => { try { return Array.from({ length: a.chartsCount() }, (_, i) => ({ key: a, i, c: a.chart(i) })); } catch { return []; } });
  const minutes = r => /^\d+$/.test(r) ? +r : 0;                // "5" -> 5; "1D" -> 0 (levels are for intraday charts)

  function clear(s) { for (const id of s.ids) { try { s.c.removeEntity(id, { disableUndo: true }); } catch {} } s.ids = []; s.sig = ''; }

  async function draw(s) {
    const c = s.c, symbol = c.symbol(), res = c.resolution();
    if (s.where !== symbol + res) { clear(s); s.where = symbol + res; }
    const e = await c.exportData({ includeTime: true, includeSeries: true, includedStudies: [] });
    const col = n => e.schema.findIndex(x => x.type === 'time' ? n === 'time' : x.plotTitle === n);
    const ix = ['time', 'open', 'high', 'low', 'close'].map(col);
    if (ix.includes(-1)) return;
    const bars = e.data.map(r => ix.map(i => r[i])), { memory, levels: L, note } = KiteLevels.compute(bars, minutes(res), { memory: recall(symbol), show: shown() });
    if (c.symbol() !== symbol || c.resolution() !== res) return;
    s.note = note;
    if (memory.hourly?.length) remember(symbol, memory);
    const sig = JSON.stringify([theme, L.map(l => [l.name, l.price.toFixed(2), !!l.broken, l.band])]);
    if (sig === s.sig || !on) return;
    clear(s);
    const t = bars[bars.length - 1][0], opt = { lock: true, disableSave: true, disableUndo: true, disableSelection: true };
    try { for (const l of L) {
      const g = GROUPS[l.tf], { width } = g, style = l.broken ? 1 : g.style, color = l.broken ? fade(g[theme]) : g[theme];
      const line = await c.createShape({ time: t, price: l.price }, { ...opt, shape: 'horizontal_line', text: l.broken ? l.name + ' (broken)' : l.name,
        overrides: { linecolor: color, linewidth: width, linestyle: style, showLabel: true, textcolor: color, fontsize: 11, horzLabelsAlign: 'right', vertLabelsAlign: 'top' } });
      s.ids.push(line);                                         // after the wait: clear() may have replaced s.ids
      if (l.band) { const blue = GROUPS['1h'][theme], box = await c.createMultipointShape([{ time: Math.max(l.band.from, bars[0][0]), price: l.band.high }, { time: t, price: l.band.low }], { ...opt, shape: 'rectangle', zOrder: 'bottom',
        overrides: { color: blue, backgroundColor: blue, fillBackground: true, transparency: 70, linewidth: 1, extendRight: true } }); s.ids.push(box); }
    } } catch (err) { clear(s); throw err; }                    // remove partial drawings; the next tick retries
    if (on) s.sig = sig; else clear(s);                         // switched off while drawing
  }

  async function tick() {
    if (stopped || document.hidden) return;                     // nothing to do while the tab is in the background
    if (busy) { again = true; return; }
    busy = true;
    try {
      theme = pageTheme(); bar.dataset.theme = theme;
      const live = charts(), notes = new Set();
      for (const { key, i, c } of live) {
        if (!state.has(key)) state.set(key, []);
        const s = (state.get(key)[i] ||= { ids: [], sig: '', note: '' }); s.c = c;
        try { if (on) await draw(s); else if (s.ids.length) clear(s); } catch { if (!s.ids.length) s.note = 'Waiting for the chart\u2026'; }
        if (on && s.note) notes.add(s.note);
      }
      open.title = ['Choose which levels to show, or drag to move', ...notes].join('\n');   // why something is missing: only on hover
      bar.style.display = live.length ? 'block' : 'none'; place();
    } finally { busy = false; }
    if (again) { again = false; tick(); }                       // a button was pressed while drawing
  }

  // The bar lives in its own shadow root, so Kite's styles and ours never mix
  const CSS = `
    :host { color-scheme: light; --bg: #ffffff; --line: #e3e5e8; --text: #30343b; --soft: #696e78; --hover: #f1f2f4; --accent: #2563eb; --track: #a9aeb7; --day: #d97706; --h1: #2563eb; --m5: #9333ea; --shadow: 0 1px 2px #0000000f, 0 4px 14px #0000001a; }
    :host([data-theme=dark]) { color-scheme: dark; --bg: #20232a; --line: #363a44; --text: #e4e6eb; --soft: #a0a5b0; --hover: #2d313a; --accent: #4a8df0; --track: #555b68; --day: #ffb74d; --h1: #64b5f6; --m5: #ce93d8; --shadow: 0 1px 2px #0000004d, 0 4px 14px #00000059; }
    * { box-sizing: border-box; } [hidden] { display: none !important; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    button { margin: 0; cursor: pointer; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    .open { display: flex; align-items: center; gap: 7px; height: 28px; padding: 0 10px; border: 1px solid var(--line); border-radius: 7px; background: var(--bg); color: var(--text);
      box-shadow: var(--shadow); font: 500 12px/1 Inter, system-ui, sans-serif; white-space: nowrap; user-select: none; touch-action: none; }
    .open:hover, .open[aria-expanded=true] { background: var(--hover); } .open.off { color: var(--soft); }
    .open::after { content: ''; width: 5px; height: 5px; margin-top: -3px; border: solid var(--soft); border-width: 0 1.5px 1.5px 0; transform: rotate(45deg); }
    .open[aria-expanded=true]::after { margin-top: 3px; transform: rotate(225deg); }
    .menu { position: absolute; left: 0; top: calc(100% + 4px); width: 296px; padding: 6px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--text);
      box-shadow: var(--shadow); font: 400 12px/1 Inter, system-ui, sans-serif; user-select: none; }
    .menu.end { left: auto; right: 0; } .menu.up { top: auto; bottom: calc(100% + 4px); }
    .group { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--line); }
    .menu label { display: flex; align-items: center; gap: 8px; height: 28px; padding: 0 8px; border-radius: 5px; cursor: pointer; }
    .menu label:hover { background: var(--hover); } .menu .head { font-weight: 600; } .menu .child { padding-left: 30px; }
    .menu input { width: 14px; height: 14px; margin: 0; accent-color: var(--accent); cursor: pointer; } .menu input:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
    .menu i { width: 14px; border-top: 2px solid var(--c); } .menu .dash { border-top-style: dashed; }
    .menu .box { height: 8px; border: 1px solid var(--c); background: color-mix(in srgb, var(--c) 30%, transparent); }
    .menu.off .group { opacity: .45; pointer-events: none; }
    .menu small { margin-left: auto; font-size: 11px; color: var(--soft); }
    .top { display: flex; align-items: center; justify-content: space-between; height: 32px; padding: 0 8px; font-weight: 600; }
    .switch { position: relative; width: 28px; height: 16px; padding: 0; border: 0; border-radius: 8px; background: var(--track); transition: background .15s; }
    .switch::after { content: ''; position: absolute; left: 2px; top: 2px; width: 12px; height: 12px; border-radius: 50%; background: #fff; transition: transform .15s; }
    .switch[aria-checked=true] { background: var(--accent); } .switch[aria-checked=true]::after { transform: translateX(12px); }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }`;
  const el = (tag, cls = '', text = '') => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
  const bar = el('div'), root = bar.attachShadow({ mode: 'open' }), sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS); root.adoptedStyleSheets = [sheet];
  bar.style.cssText = 'position:fixed;z-index:9999;display:none';
  const button = el('button', 'switch'); button.setAttribute('role', 'switch'); button.setAttribute('aria-label', 'Show levels');

  // Dropdown: one checkbox per kind of level, and one per timeframe that switches all of its kinds
  const open = el('button', 'open', 'Levels'), menu = el('div', 'menu'), boxes = [];
  const top = el('div', 'top', 'Show levels'); top.append(button); menu.append(top);
  open.setAttribute('aria-expanded', 'false'); menu.hidden = true;
  menu.setAttribute('role', 'group'); menu.setAttribute('aria-label', 'Levels to show');
  function choice(cls, text, kinds, g, extra) {                 // one line of the dropdown
    const line = el('label', cls), box = el('input'); box.type = 'checkbox'; line.append(box);
    if (g) { const mark = el('i', g.box ? 'box' : g.style ? 'dash' : ''); mark.style.cssText = `--c:var(${g.var})`; line.append(mark); }
    line.append(el('span', '', text)); if (extra) { line.append(el('small', '', extra.short)); if (extra.help) line.title = extra.help; }
    box.onchange = () => { for (const k of kinds) box.checked ? hidden.delete(k.id) : hidden.add(k.id); save(HIDDEN, [...hidden]); label(); tick(); };
    boxes.push([box, kinds]); return line;
  }
  for (const [tf, g] of Object.entries(GROUPS)) {
    const kinds = KINDS.filter(k => k.tf === tf), group = el('div', 'group');
    if (kinds.length === 1) group.append(choice('head', kinds[0].label, kinds, g, kinds[0]));
    else group.append(choice('head', g.label, kinds, g), ...kinds.map(k => choice('child', k.label, [k], null, k)));
    menu.append(group);
  }
  function toggleMenu(show) {
    if (menu.hidden === !show) return;
    menu.hidden = !show; open.setAttribute('aria-expanded', String(show)); place();
  }
  const outside = e => { if (!e.composedPath().includes(bar)) toggleMenu(false); }, away = () => toggleMenu(false);  // away: a click in the chart's frame only blurs this window
  menu.onkeydown = open.onkeydown = e => { if (e.key === 'Escape' && !menu.hidden) { e.stopPropagation(); toggleMenu(false); open.focus(); } };

  const label = () => {
    button.setAttribute('aria-checked', String(on)); open.className = on ? 'open' : 'open off'; menu.classList.toggle('off', !on);
    for (const [box, kinds] of boxes) { box.disabled = !on; const n = kinds.filter(k => !hidden.has(k.id)).length; box.checked = n === kinds.length; box.indeterminate = n > 0 && n < kinds.length; }
  };
  button.onclick = () => { on = !on; try { localStorage.setItem(KEY, on ? '0' : '1'); } catch {} label(); tick(); };

  // Position: where it was dragged to, always kept inside the window
  let pos = read(POS, null), grab = null;
  function place() {
    const maxX = Math.max(0, window.innerWidth - bar.offsetWidth), maxY = Math.max(0, window.innerHeight - bar.offsetHeight);
    const x = pos ? Math.min(Math.max(0, pos.x), maxX) : Math.max(0, maxX - 350), y = pos ? Math.min(Math.max(0, pos.y), maxY) : 7;
    Object.assign(bar.style, { left: x + 'px', top: y + 'px' });
    const tall = menu.offsetHeight + 8; menu.className = 'menu' + (on ? '' : ' off') + (x + 296 > window.innerWidth ? ' end' : '') + (y > maxY - tall && y >= tall ? ' up' : '');
    return { x, y };
  }
  // One button does both: a click opens the menu, a drag moves it
  let dragged = false;
  open.onpointerdown = e => { const p = place(); dragged = false; grab = { x: e.clientX - p.x, y: e.clientY - p.y, fromX: e.clientX, fromY: e.clientY }; try { open.setPointerCapture(e.pointerId); } catch {} };
  open.onpointermove = e => {
    if (!grab || (!dragged && Math.hypot(e.clientX - grab.fromX, e.clientY - grab.fromY) < 5)) return;
    dragged = true; pos = { x: e.clientX - grab.x, y: e.clientY - grab.y }; pos = place();
  };
  open.onpointerup = open.onpointercancel = () => { if (dragged) save(POS, pos); grab = null; };
  open.onclick = () => { if (dragged) dragged = false; else toggleMenu(menu.hidden); };

  root.append(open, menu); label(); document.body.append(bar);
  const timer = setInterval(tick, 3000);
  document.addEventListener('visibilitychange', tick); window.addEventListener('resize', place);
  document.addEventListener('pointerdown', outside, true); window.addEventListener('blur', away); tick();
  window.__kiteLevels = { stop() {
    stopped = true; on = false; clearInterval(timer); document.removeEventListener('visibilitychange', tick); window.removeEventListener('resize', place);
    document.removeEventListener('pointerdown', outside, true); window.removeEventListener('blur', away);
    for (const a of state.values()) a.filter(Boolean).forEach(clear); bar.remove(); delete window.__kiteLevels;
  } };
})();
