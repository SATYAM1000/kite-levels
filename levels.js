// Pure calculation: candles in, levels out. bars = [time(sec), open, high, low, close]
(function (root) {
  const ALL = ['pd', 'pdlast', 'lw', '1h', '30m', '5m'];         // kinds of level that can be shown
  const IST = 19800, OPEN = 555, CLOSE = 945, EVENING = 960;   // 9:15, 15:45 (F&O close since 7 Dec 2026) and 16:00 in minutes
  const day = t => Math.floor((t + IST) / 86400), week = d => Math.floor((d + 3) / 7);
  const minute = t => Math.floor(((t + IST) % 86400) / 60);
  const hi = b => Math.max(...b.map(x => x[2])), lo = b => Math.min(...b.map(x => x[3]));
  const range = b => b.reduce((s, x) => s + x[2] - x[3], 0) / b.length;
  const byDay = b => { const m = new Map(); for (const x of b) { const d = day(x[0]); m.has(d) ? m.get(d).push(x) : m.set(d, [x]); } return m; };

  function group(bars, size) {                                  // build bigger candles, counted from 9:15
    const m = new Map();
    for (const b of bars) {
      const k = b[0] - (minute(b[0]) - OPEN) % size * 60 - (b[0] % 60), x = m.get(k);
      if (!x) m.set(k, [k, ...b.slice(1, 5)]); else { x[2] = Math.max(x[2], b[2]); x[3] = Math.min(x[3], b[3]); x[4] = b[4]; }
    }
    return [...m.values()];
  }

  function zones(bars, k, width, need) {                        // prices where swings turned `need` or more times
    const out = []; let turns = [];
    const turn = (i, c, sign) => {                              // beyond the k candles either side; equal neighbours count once
      for (let j = i - k; j <= i + k; j++) if (j !== i && ((bars[j][c] - bars[i][c]) * sign > 0 || (j < i && bars[j][c] === bars[i][c]))) return;
      turns.push([bars[i][c], bars[i][0]]);
    };
    for (let i = k; i < bars.length - k; i++) { turn(i, 2, 1); turn(i, 3, -1); }
    turns.sort((a, b) => a[0] - b[0]);
    for (;;) {                                                  // take the most crowded price band first, so no zone is split in two
      let best = [0, 0];
      for (let a = 0, b = 0; a < turns.length; a++) {
        while (b < turns.length && turns[b][0] - turns[a][0] <= width) b++;
        if (b - a > best[1] - best[0]) best = [a, b];
      }
      const cur = turns.slice(...best); if (!cur.length || cur.length < need) return out;
      out.push({ turns: cur.length, low: cur[0][0], high: cur[cur.length - 1][0], price: cur.reduce((s, x) => s + x[0], 0) / cur.length, from: Math.min(...cur.map(x => x[1])) });
      turns = turns.filter(x => !cur.includes(x));
    }
  }
  const nearest = (z, price, n) => [z.filter(l => l.price >= price), z.filter(l => l.price < price)]
    .flatMap(s => s.sort((a, b) => Math.abs(a.price - price) - Math.abs(b.price - price)).slice(0, n));

  function apart(z, gap) {                                      // keep the zones with most turns, at least `gap` apart
    const out = [];
    for (const l of [...z].sort((a, b) => b.turns - a.turns || b.from - a.from)) if (out.every(o => Math.abs(o.price - l.price) >= gap)) out.push(l);
    return out;
  }

  // MCX and currency trade before 9:15 or into the evening. More than half the days, so one Muhurat evening doesn't count.
  function otherMarket(bars) {
    const days = [...byDay(bars).values()], odd = x => minute(x[0]) < OPEN || minute(x[0]) >= EVENING;
    return days.filter(d => d.some(odd)).length > days.length / 2;
  }

  // The one-hour Muhurat session: an hour of unbroken candles in the afternoon, or candles that start off the usual 9:15 grid
  function muhurat(b, res) {
    const first = minute(b[0][0]), last = minute(b[b.length - 1][0]), span = b.length * res;
    return first >= 720 && ((first - OPEN) % res !== 0 || (res < 60 && span >= 55 && span <= 75 && last + res - first === span && last + res <= 930));
  }

  // Remembered candles are useless after a split or bonus: the chart's prices are adjusted, the remembered ones are not.
  function rescaled(stored, days) {
    if (!stored.length) return false;
    const old = byDay(stored), both = [...days.keys()].filter(d => old.has(d));
    if (both.length) return both.some(d => hi(days.get(d)) > hi(old.get(d)) * 1.005 || lo(days.get(d)) < lo(old.get(d)) * .995);
    return Math.abs([...days.values()][0][0][1] / stored[stored.length - 1][4] - 1) > .15;   // no shared day: only a big jump tells
  }

  // memory = what earlier views of this symbol left: hourly = complete days of hourly candles, week = last week known to have no gaps.
  // now = current time (sec); show = kinds of level wanted. Returns the updated memory, the levels, a note if something is missing,
  // and next = true once the session is over and the levels are for the next one.
  function compute(bars, res, { memory = {}, now = Date.now() / 1000, show = ALL } = {}) {
    const none = note => ({ memory, levels: [], note });
    if (!(res >= 1 && res <= 60)) return none('Levels need a chart of 1 hour or less');
    bars = bars.filter(b => b.slice(0, 5).every(Number.isFinite));
    if (otherMarket(bars)) return none('Not available for MCX or currency');
    bars = bars.filter(b => minute(b[0]) >= OPEN && minute(b[0]) < CLOSE);
    if (!bars.length) return none('');
    const days = byDay(bars), today = day(bars[bars.length - 1][0]);
    for (const [d, b] of days) if (d !== today && muhurat(b, res)) days.delete(d);
    const keys = [...days.keys()], price = bars[bars.length - 1][4];
    if (rescaled(memory.hourly || [], days)) memory = {};
    const stored = memory.hourly || [];
    // The first loaded day may be cut off. Later days are complete even without a 9:15 candle: thinly traded options often start late.
    const whole = keys.filter((d, i) => i ? d !== today || !muhurat(days.get(d), res) : minute(days.get(d)[0][0]) === OPEN);
    const fresh = 60 % res === 0 ? group(whole.flatMap(d => days.get(d)), 60) : [];
    const hourly = [...stored.filter(b => !whole.includes(day(b[0])) || !fresh.length), ...fresh].sort((a, b) => a[0] - b[0]).slice(-250);
    const L = [], add = (kind, tf, name, p, extra) => show.includes(kind) && L.push({ tf, name, price: p, ...extra });

    // After the close, look ahead: the day just finished becomes the previous day
    const end = bars[bars.length - 1], next = whole.includes(today) && now >= today * 86400 - IST + (CLOSE + 1) * 60 && minute(end[0]) + res >= 930;
    let session = next ? Math.max(today + 1, day(now)) : today;
    while (next && (session + 3) % 7 > 4) session++;             // skip the weekend
    // Broken = a finished candle (5 minutes, or the chart's own if longer) closed beyond the level during this session
    const size = 5 % res === 0 ? 5 : res, done = next ? [] : group(days.get(today), size).filter(b => b[0] + size * 60 <= now);
    const above = (p, from = OPEN) => done.some(b => minute(b[0]) >= from && b[4] > p), below = (p, from = OPEN) => done.some(b => minute(b[0]) >= from && b[4] < p);

    const y = next ? today : keys[keys.length - 2];
    if (whole.includes(y)) {
      const b = days.get(y); add('pd', 'day', 'PDH', hi(b), { broken: above(hi(b)) }); add('pd', 'day', 'PDL', lo(b), { broken: below(lo(b)) }); add('pdlast', 'day', 'PD last', b[b.length - 1][4]);
    }
    // Last week: from this chart if it goes back far enough (a missing day is then a holiday), else from memory if that has no gaps
    const monday = week(session) * 7 - 10, covered = keys[0] < monday || whole[0] === monday, src = covered ? days : byDay(hourly);
    const prior = week(session) - 1, last = [...src.keys()].filter(d => week(d) === prior);
    const noGaps = covered || memory.week === prior || last.filter(d => d - monday < 5).length === 5;
    if (noGaps && last.length) { const b = last.flatMap(d => src.get(d)); add('lw', 'day', 'LWH', hi(b), { broken: above(hi(b)) }); add('lw', 'day', 'LWL', lo(b), { broken: below(lo(b)) }); }

    if (hourly.length >= 14) {                                  // up to two on each side, near the price: within 3%, or 5 average hourly moves (options move far more than 3%)
      const r = range(hourly), z = apart(zones(hourly, 2, r * .3, 3).filter(l => Math.abs(l.price - price) <= Math.max(price * .03, r * 5)), r);
      for (const l of nearest(z, price, 2)) add('1h', '1h', `1H\u00d7${l.turns}`, l.price, { turns: l.turns, band: { low: l.low, high: l.high, from: l.from } });
    }

    const t = days.get(today);
    if (!next && 30 % res === 0 && whole.includes(today) && minute(bars[bars.length - 1][0]) >= OPEN + 30) {
      const b = t.filter(x => minute(x[0]) < OPEN + 30); if (b.length) { add('30m', '5m', '30m high', hi(b), { broken: above(hi(b), OPEN + 30) }); add('30m', '5m', '30m low', lo(b), { broken: below(lo(b), OPEN + 30) }); }
    }
    if (5 % res === 0) {
      const f = group([...(days.get(keys[keys.length - 2]) || []), ...t], 5);       // the last two days
      if (f.length >= 20) for (const z of nearest(zones(f, 5, range(f), 2), price, 1)) add('5m', '5m', `5m\u00d7${z.turns}`, z.price, z);
    }
    const near = hourly.length ? range(hourly) * .12 : 0, out = [];          // merge near-identical levels; Day wins, then 1h, then 5m
    for (const l of L) { const same = out.find(o => Math.abs(o.price - l.price) < near); if (same) { same.name += ' \u00b7 ' + l.name; same.broken ??= l.broken; same.band ??= l.band; } else out.push({ ...l }); }
    // Today is remembered only once it is over; a half-seen day would give wrong levels later
    const missing = show.includes('lw') && !noGaps ? "last week's levels" : show.includes('1h') && hourly.length < 14 ? '1-hour zones' : '';
    return { levels: out, next, memory: { hourly: next ? hourly : hourly.filter(b => day(b[0]) !== today), week: covered && fresh.length && !next ? prior : memory.week },
      note: !missing ? '' : res === 60 ? `Not enough history loaded for ${missing}` : `Open the 1-hour chart once for ${missing}` };
  }
  root.KiteLevels = { compute };
  if (typeof module !== 'undefined') module.exports = { compute };
})(typeof window !== 'undefined' ? window : globalThis);
