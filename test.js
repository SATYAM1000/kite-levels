const assert = require('assert'), { compute } = require('./levels.js');
const T = (d, m) => Date.UTC(2026, 11, d, 3, 45) / 1000 + m * 60;    // December d, 9:15 IST + m minutes
const mk = (d, f, n = 75, step = 5) => Array.from({ length: n }, (_, i) => { const p = f(i * step / 5); return [T(d, i * step), p, p + 2, p - 2, p]; });
const wave = i => 25400 + 100 * Math.sin(i / 12), hump = i => 25500 + (i < 40 ? 2 * i : 80 - i);
// by default, seen live while the last candle has just finished; hourly = what is remembered once that day is over
const run = (b, r = 5, s, now, show) => {
  const memory = Array.isArray(s) ? { hourly: s } : s, live = b.length ? b[b.length - 1][0] + r * 60 : 0;
  return { ...compute(b, r, { memory, now: now || live, show }), hourly: compute(b, r, { memory, now: now || T(31, 0), show }).memory.hourly || [] };
}, find = (o, n) => o.levels.find(l => l.name.includes(n));
let o = run([...mk(21, wave).slice(30), ...mk(22, hump), ...mk(23, i => 25300 + i)]);
assert.equal(find(o, 'PDH').price, 25580); assert.equal(find(o, 'PDL').price, 25498); assert.equal(find(o, 'PDH').tf, 'day');
assert.equal(find(o, '30m low').price, 25298); assert.equal(find(o, '30m low').tf, '5m');
assert(!o.hourly.some(b => b[0] < T(22, 0)), 'cut-off first day is not remembered');
assert.equal(o.hourly.length, 14); assert.deepEqual(o.hourly[0].slice(1), [25500, 25524, 25498, 25522], 'hourly candle built correctly');
assert(!find(run([...mk(22, hump), ...mk(23, wave, 6)]), '30m'), 'not before 9:45');
assert(!find(run([...mk(22, hump).slice(5), ...mk(23, wave)]), 'PDH'), 'cut-off previous day ignored');
// history remembered from earlier views gives weekly levels and 1-hour zones on a short 5-minute chart
const same = run([...mk(18, wave), ...mk(21, wave), ...mk(22, wave)]);
assert(same.levels.some(l => l.tf === 'day' && /1H×/.test(l.name)), 'a zone at the same price joins the Day line');
const amp = a => i => 25400 + a * Math.sin(i / 12);
const past = run([14, 15, 16, 17, 18].flatMap(d => mk(d, amp(d === 16 ? 200 : 100)))).hourly, short = [...mk(21, amp(50)), ...mk(22, amp(50))];
o = run(short, 5, past);
assert(find(o, 'LWH') && !find(run(short), 'LW'), 'weekly levels only with a full week');
assert(o.levels.some(l => l.tf === '1h') && o.levels.filter(l => l.tf === '1h').length <= 4, '1-hour zones: at most two each side');
assert(o.levels.filter(l => l.tf === '1h').every(l => l.turns >= 3), 'at least 3 turns');
assert.equal(o.hourly.length, 49); assert.equal(run(short, 5, o.hourly).hourly.length, 49, 'no duplicate candles');
o = run([...mk(21, wave, 7, 60), ...mk(22, wave, 7, 60)], 60); assert(find(o, 'PDH') && !o.levels.some(l => l.tf === '5m'), '1-hour chart');
assert.deepEqual(run(short, 0).levels, []); assert.deepEqual(run([]).levels, []);

// a half-seen day is not remembered, and a week with an unseen day gives no weekly levels
const flat = () => 100, fri = i => i < 20 ? 100 : 110, week1 = [14, 15, 16, 17].flatMap(d => mk(d, flat)), next = [...mk(21, flat), ...mk(22, flat)];
o = run([...week1, ...mk(18, fri, 12)], 5, [], T(18, 60)); assert(o.hourly.length === 28 && o.hourly.every(b => b[0] < T(18, 0)), 'half-seen Friday not remembered');
assert(!find(run(next, 5, o.hourly), 'LW'), 'Friday missing: no weekly levels');
const full = [...week1, ...mk(18, fri)];
assert.equal(run(full, 5, [], T(18, 389)).hourly.length, 28, 'not before 15:46'); o = run(full, 5, [], T(18, 391)); assert.equal(o.hourly.length, 35, 'remembered after the close');
assert.equal(find(run(next, 5, o.hourly), 'LWH').price, 112);
assert.equal(find(run([...mk(11, flat), ...mk(14, flat), ...mk(16, fri), ...mk(18, flat), ...next]), 'LWH').price, 112, 'holiday week works when the chart covers it');
// market hours
const eve = (d, from, n) => mk(d, flat, n).map(b => [b[0] + from * 60, ...b.slice(1)]);
assert.deepEqual(run([...eve(21, -15, 174), ...eve(22, -15, 174)]).levels, [], 'MCX hidden'); assert.deepEqual(run([...eve(21, -15, 96), ...eve(22, -15, 96)]).levels, [], 'currency hidden');
assert.equal(find(run([...mk(21, i => i > 75 ? 300 : 100, 78), ...mk(22, flat)]), 'PDH').price, 302, 'F&O candles up to 15:45 count');
assert(find(run([...mk(18, flat), ...mk(21, flat), ...eve(21, 525, 12), ...mk(22, flat)]), 'PDH'), 'one Muhurat evening does not hide levels');

// notes, hidden timeframes and holiday weeks
assert(/1 hour or less/.test(run(short, 0).note)); assert(/MCX/.test(run([...eve(21, -15, 174), ...eve(22, -15, 174)]).note));
assert(/1-hour chart once for last week/.test(run(next).note)); assert.equal(run(next, 5, o.hourly).note, '');
assert(/1-hour zones/.test(run(mk(22, flat), 5, [], T(31, 0), ['1h']).note)); assert(!/last week/.test(run(next, 5, [], T(31, 0), ['1h', '5m']).note));
assert(same.levels.some(l => l.name.includes(' · 1H×'))); o = run([...mk(18, wave), ...mk(21, wave), ...mk(22, wave)], 5, [], T(31, 0), ['1h']);
assert(o.levels.length && o.levels.every(l => l.tf === '1h'), 'a 1-hour zone shared with a hidden Day line still shows');
o = run([11, 14, 15, 17, 18, 21, 22].flatMap(d => mk(d, flat)), 5);                          // 16th is a holiday
let later = run(next, 5, o.memory); assert(find(later, 'LWH') && later.note === '', 'holiday week remembered as complete');

// after the close the finished day becomes the previous day; the week rolls over at the weekend
const two = [...mk(17, () => 200), ...mk(18, flat)];                                          // Thursday, Friday
o = run(two, 5, [], T(18, 380)); assert(find(o, 'PDH').price === 202 && !o.next, 'still today before 15:46');
o = run(two, 5, [], T(18, 400)); assert(find(o, 'PDH').price === 102 && o.next && !find(o, '30m'), 'next session after the close');
const wk = [...mk(11, () => 300), ...[14, 15, 16, 17].flatMap(d => mk(d, () => 200))];
assert.equal(find(run(wk, 5, [], T(17, 400)), 'LWH'), undefined); assert.equal(find(run(wk, 5, [], T(19, 0)), 'LWH').price, 202, 'Saturday: this week is now last week');
assert.equal(run(wk, 5, [], T(19, 0)).memory.week, undefined, 'a week is only marked complete once the next one has started');
assert(find(run([...mk(17, () => 200), ...mk(18, flat, 40)], 5, [], T(21, -60)), 'PDH').price === 202, 'half-loaded day is never treated as finished');

// broken levels: only a finished candle that closes beyond counts, and it stays broken
const brk = f => [...mk(21, flat), ...mk(22, f, 30)], pdh = (f, now) => run(brk(f), 5, [], now).levels.find(l => l.name.startsWith('PDH')).broken;
assert.equal(pdh(i => i === 20 ? 101.9 : 100), false, 'a wick is not a break'); assert.equal(pdh(i => i === 20 ? 110 : 100), true, 'a close is, even after price returns');
assert.equal(pdh(i => i === 29 ? 110 : 100, T(22, 147)), false, 'unfinished candle'); assert.equal(pdh(i => i === 29 ? 110 : 100, T(22, 150)), true);
assert.equal(run(brk(i => i > 10 ? 90 : 100)).levels.find(l => l.name.startsWith('PDL')).broken, true);

// each kind can be chosen on its own
const names = show => run([...week1, ...mk(18, fri), ...mk(21, i => 100 + i / 10), ...mk(22, i => 104 + i / 25, 30)], 5, [], undefined, show).levels.flatMap(l => l.name.split(' \u00b7 ')).sort().join();
assert.equal(names(['pd']), 'PDH,PDL'); assert.equal(names(['pdlast']), 'PD last'); assert.equal(names(['lw']), 'LWH,LWL'); assert.equal(names(['30m']), '30m high,30m low'); assert.equal(names([]), '');
assert.equal(run(next, 5, [], undefined, ['pd']).note, '', 'no note about levels that are not wanted');

// 1-hour zones: a cluster is never split, equal neighbours count once, far ones are left out, and a shared line keeps its band
// hourly candles 10 high: resting at `rest`, with single-candle peaks at the given prices
const peaks = (list, rest = 1000) => { const h = []; list.forEach(p => h.push(rest, rest, p, rest, rest)); while (h.length % 7) h.push(rest);
  return h.map((p, i) => [T(14 + Math.floor(i / 7), (i % 7) * 60), p - 5, p, p - 10, p - 5]); };
const zoneAt = (b, p) => run(b, 60, [], undefined, ['1h']).levels.find(l => l.band.low <= p && l.band.high >= p);
let z = zoneAt(peaks([1009, 1011, 1013, 1013.5]), 1012); assert.equal(z.turns, 3); assert.deepEqual([z.band.low, z.band.high], [1011, 1013.5], 'not split by the stray turn at 1009');
assert(!zoneAt(peaks([1012, 1012]), 1012), 'two turns are not enough'); assert(!zoneAt(peaks([1060, 1060, 1060]), 1060), 'more than 3% away'); assert(zoneAt(peaks([1020, 1020, 1020]), 1020));
const flatTop = peaks([1012, 1000, 1000]); flatTop[3] = [flatTop[3][0], ...flatTop[2].slice(1)]; flatTop[4] = [flatTop[4][0], ...flatTop[2].slice(1)];
assert(!zoneAt(flatTop, 1012), 'three equal candles in a row are one turn');
z = same.levels.find(l => l.tf === 'day' && /1H/.test(l.name)); assert(z.band && z.band.high >= z.band.low, 'the band survives sharing a Day line');

// options: 3% of a small price is nothing, so the reach grows with how much the chart moves
const option = peaks([112, 112, 112], 100); assert.equal(zoneAt(option, 112).turns, 3, '18% away on a fast-moving option');
assert(!zoneAt(peaks([170, 170, 170], 100), 170), 'still not one that is far beyond its usual moves');
// a bigger zone just out of reach must not push out a good one within reach
assert(zoneAt(peaks([1042, 1042, 1042, 1048, 1048, 1048, 1048]), 1042));

// a day that starts late still counts (thin options), unless it is the first loaded day; the Muhurat hour never counts
const base = mk(17, flat);
assert.equal(find(run([...base, ...mk(18, () => 110).slice(9), ...mk(21, () => 105)]), 'PDH').price, 112, 'no 9:15 candle');
o = run([...base, ...mk(18, flat), ...mk(21, () => 105).slice(8)]); assert(find(o, 'PDH') && !find(o, '30m'), 'nothing traded in the first 30 minutes');
for (const [from, n] of [[270, 12], [305, 14], [305, 11]]) assert.equal(find(run([...base, ...mk(18, () => 110), ...eve(20, from, n), ...mk(21, () => 105)]), 'PDH').price, 112, 'day after Muhurat');
const hour = (d, m, p) => [T(d, m), p, p + 2, p - 2, p], hours = (d, p) => [0, 1, 2, 3, 4, 5, 6].map(i => hour(d, i * 60, p));
assert.equal(find(run([...hours(17, 100), ...hours(18, 110), hour(20, 305, 100), hour(20, 365, 100), ...hours(21, 105).slice(0, 3)], 60), 'PDH').price, 112, 'Muhurat on the 1-hour chart');
assert.equal(find(run([...hours(17, 100), hour(18, 300, 110), ...hours(21, 105).slice(0, 3)], 60), 'PDH').price, 112, 'one late trade on an option is a normal day');

// split: remembered prices no longer match the chart
const memo = run(full, 5, [], T(18, 391)).memory, half = b => b.map(x => [x[0], ...x.slice(1).map(p => p / 2)]);
assert(find(run(next, 5, memo), 'LWH')); assert(!find(run(half(next), 5, memo), 'LW'), 'no shared day, half the price');
assert(!find(run(half([...mk(18, fri), ...next]), 5, memo), 'LW'), 'shared day does not match'); assert(find(run([...mk(18, fri).slice(30), ...next], 5, memo), 'LWH'), 'cut-off shared day matches');

// drawing: a failed line is cleaned up and retried; switching off or stopping mid-draw leaves nothing behind
(async () => {
  const fs = require('fs'), code = fs.readFileSync(__dirname + '/content.js', 'utf8'), bars = [...mk(21, i => 100 + i), ...mk(22, i => 100 + i)];
  const want = compute(bars, 5, { show: ['pd', 'lw', '1h', '30m', '5m'] }).levels.length, wait = () => new Promise(r => setTimeout(r, 10));
  async function page(onCall) {
    const shapes = new Set(), els = []; let calls = 0, exportsSeen = 0, tick;
    const make = async () => { calls++; await onCall(calls, els, window); shapes.add(calls); return calls; };
    const c = { symbol: () => 'X', resolution: () => '5', removeEntity: id => shapes.delete(id), createShape: make, createMultipointShape: make,
      exportData: async () => (exportsSeen++, { schema: [{ type: 'time' }, ...['open', 'high', 'low', 'close'].map(plotTitle => ({ plotTitle }))], data: bars }) };
    const createElement = () => { const e = { style: {}, dataset: {}, classList: { toggle() {} }, append() {}, remove() {}, replaceChildren() {}, setAttribute() {}, attachShadow: () => ({ append() {} }) }; els.push(e); return e; };
    const frame = { contentWindow: { tradingViewApi: { activeChart() {}, chartsCount: () => 1, chart: () => c } } };
    const document = { createElement, body: createElement(), querySelectorAll: () => [frame], hidden: false, addEventListener() {}, removeEventListener() {} };
    const window = { document, innerWidth: 1200, innerHeight: 800, addEventListener() {}, removeEventListener() {} };
    new Function('window', 'document', 'localStorage', 'setInterval', 'clearInterval', 'KiteLevels', 'CSSStyleSheet', 'getComputedStyle', code)(window, document,
      { getItem: () => null, setItem() {}, removeItem() {} }, f => { tick = f; }, () => {}, { compute }, class { replaceSync() {} }, () => ({ backgroundColor: 'rgb(255, 255, 255)' }));
    await wait(); const first = shapes.size; await tick(); await wait(); const res = { first, shapes: shapes.size, calls };
    document.hidden = true; exportsSeen = 0; await tick(); res.whileHidden = exportsSeen; return res;
  }
  let r = await page(n => { if (n === 2) throw Error('not ready'); });
  assert.equal(r.first, 0, 'partial drawing removed'); assert.equal(r.shapes, want, 'all lines drawn on retry');
  r = await page(() => {}); assert.equal(r.shapes, want); assert.equal(r.calls, want, 'not redrawn when nothing changed'); assert.equal(r.whileHidden, 0, 'background tab does no work');
  r = await page((n, els) => { if (n === 2) els.find(e => e.className === 'switch').onclick(); }); assert.equal(r.shapes, 0, 'switched off mid-draw');
  r = await page((n, els, w) => { if (n === 2) w.__kiteLevels.stop(); }); assert.equal(r.first, 0, 'stopped mid-draw');
  console.log('all tests passed');
})().catch(e => { console.error(e); process.exit(1); });
