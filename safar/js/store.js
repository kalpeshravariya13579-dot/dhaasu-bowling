/* Safar — state, records, money maths, network data */
const D = window.SD;
const KEY = 'safar.v1';
let S;
const listeners = new Set();
// synced collections: kind → trip key
const COLL = { m: 'members', p: 'places', e: 'expenses', b: 'bks', n: 'notes', k: 'tasks', q: 'polls', v: 'votes', h: 'heads', r: 'hresp' };
function ensureTrip(t) {
  for (const c of Object.values(COLL)) t[c] ||= {};
  t.packing ||= []; t.docs ||= []; t.contacts ||= []; t.locs ||= {}; t.phr ||= []; t.outbox ||= {}; t.syncs ||= {};
  t.pexp ||= {}; t.wallet ||= { list: [], tx: [] }; t.imgIdx ||= {}; t.diary ||= {}; t.photoIdx ||= {};
  return t;
}

function defaultState() {
  return { v: 1, profile: { name: '', color: D.COLORS[0] }, active: null, trips: {}, rates: {}, custom: {},
    settings: { theme: 'dark', mapStyle: 'street', brokers: '' }, seenIntro: false };
}
function load() {
  try { S = JSON.parse(localStorage.getItem(KEY)) || defaultState(); } catch (e) { S = defaultState(); }
  const d = defaultState();
  for (const k in d) if (S[k] === undefined) S[k] = d[k];
  S.settings = { ...d.settings, ...S.settings };
  for (const t of Object.values(S.trips)) {
    ensureTrip(t);
  }
  if (S.active && !S.trips[S.active]) S.active = Object.keys(S.trips)[0] || null;
}
let saveT;
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 120); }
function saveNow() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { console.error(e); toast('⚠️ Storage full — export a backup'); } }
function emit(what) { listeners.forEach((f) => f(what)); }
const T = () => (S.active ? S.trips[S.active] : null);

/* ---------- trips ---------- */
function makeTrip(meta, { code = null } = {}) {
  const id = uid(8), meId = uid(8);
  const t = ensureTrip({ id, meId, code, meta: { home: 'INR', budget: 0, ...meta, u: meta.u ?? now() }, meet: null, created: now() });
  t.members[meId] = { id: meId, name: S.profile.name || 'Me', color: S.profile.color, u: now() };
  t.packing = D.PACKING.flatMap(([cat, items]) => items.map((text) => ({ id: uid(6), cat, text, done: false })));
  S.trips[id] = t; S.active = id; save();
  return t;
}
function tripDays(meta = T()?.meta) {
  const out = []; if (!meta || !meta.start) return out;
  let d = meta.start; const end = meta.end && meta.end >= meta.start ? meta.end : meta.start;
  while (d <= end && out.length < 60) { out.push(d); d = addDays(d, 1); }
  return out;
}
function tripStatus(t = T()) {
  const m = t.meta, days = tripDays(m); if (!days.length) return { k: 'none', txt: 'Set trip dates' };
  const today = todayIn(m.tz);
  if (today < days[0]) { const n = dayDiff(today, days[0]); return { k: 'before', n, txt: n === 1 ? 'Starts tomorrow!' : `${n} days to go` }; }
  if (today > days[days.length - 1]) return { k: 'after', txt: 'Trip completed 🎉' };
  const i = days.indexOf(today); return { k: 'during', i, txt: `Day ${i + 1} of ${days.length}` };
}
function loadSample(t, which = 'hanoi') {
  const days = tripDays(t.meta); const counts = {};
  D.SAMPLE_HANOI.forEach(([d, time, cat, name, lat, lng, notes], i) => {
    const day = d >= 0 && days[d] ? days[d] : (d >= 0 && days.length ? days[days.length - 1] : '');
    const key = day || 'w'; counts[key] = (counts[key] || 0) + 1;
    put('p', { id: uid(8), name, cat, day, time, lat, lng, notes, status: 'pending', order: counts[key] * 10 }, { batch: true });
  });
  save(); emit('data');
}

/* ---------- records (last-writer-wins, tombstones for deletes) ---------- */
function coll(t, k) { return t[COLL[k]]; }
function put(kind, rec, { batch } = {}) {
  const t = T(); if (!t) return; rec.u = now();
  coll(t, kind)[rec.id] = rec;
  if (!batch) { save(); emit('data'); }
  Sync.push(kind, rec);
  return rec;
}
function del(kind, id) {
  const t = T(); const c = coll(t, kind); if (!c[id]) return;
  const tomb = { id, del: 1, u: now() }; c[id] = tomb; save(); emit('data'); Sync.push(kind, tomb);
}
function putMeta(patch) {
  const t = T(); t.meta = { ...t.meta, ...patch, u: now() }; save(); emit('data'); Sync.push('meta', { id: 'trip', ...t.meta });
}
function applyRemote(t, kind, rec) {
  if (!t || !rec || !rec.u) return false;
  if (kind === 'meta') { if (!t.meta.u || rec.u > t.meta.u) { const { id, ...m } = rec; t.meta = m; return true; } return false; }
  if (kind === 'l') { const c = t.locs[rec.id]; if (!c || rec.u > c.u) { t.locs[rec.id] = rec; return true; } return false; }
  if (kind === 'mp') { if (!t.meet || rec.u > t.meet.u) { t.meet = rec; return true; } return false; }
  if (!COLL[kind]) return false;
  const c = coll(t, kind), cur = c[rec.id];
  if (!cur || rec.u > cur.u) { c[rec.id] = rec; return true; }
  return false;
}
const live = (o) => Object.values(o || {}).filter((r) => r && !r.del);
const members = (t = T()) => live(t.members).sort((a, b) => (a.id === t.meId ? -1 : b.id === t.meId ? 1 : a.name.localeCompare(b.name)));
const member = (id, t = T()) => (t.members[id] && !t.members[id].del ? t.members[id] : { id, name: 'Unknown', color: '#94a3b8' });
const places = (t = T()) => live(t.places).sort((a, b) => (a.day || '9999').localeCompare(b.day || '9999') || (a.order || 0) - (b.order || 0));
const expenses = (t = T()) => live(t.expenses).sort((a, b) => (b.d || '').localeCompare(a.d || '') || b.c0 - a.c0 || 0);
const me = (t = T()) => member(t.meId, t);
const people = (t = T()) => members(t).filter((m) => !m.kitty); // real people (no kitty)
const kittyOf = (t = T()) => (t.members.kitty && !t.members.kitty.del ? t.members.kitty : null);
const liveOf = (t, k) => live(t[COLL[k]]);
/* couples / families: members with the same .unit split & settle as one */
const unitKey = (m) => (m && m.unit) || (m && m.id);
function unitName(key, t = T()) { const l = people(t).filter((m) => unitKey(m) === key); return l.length ? l.map((m) => (m.id === t.meId ? 'Me' : m.name.split(' ')[0])).join(' & ') : member(key, t).name; }
function units(t = T()) { const u = {}; people(t).forEach((m) => (u[unitKey(m)] ||= []).push(m.id)); return u; }

function nextOrder(day, time) {
  const list = places().filter((p) => (p.day || '') === (day || ''));
  if (!list.length) return 10;
  if (time) {
    const after = list.filter((p) => p.time && p.time <= time); const before = list.filter((p) => !after.includes(p));
    const lo = after.length ? Math.max(...after.map((p) => p.order || 0)) : 0;
    const hi = before.length ? Math.min(...before.filter((p) => (p.order || 0) > lo).map((p) => p.order || 0).concat([lo + 20])) : lo + 20;
    return (lo + hi) / 2;
  }
  return Math.max(...list.map((p) => p.order || 0)) + 10;
}
function sortDayByTime(day) {
  const list = places().filter((p) => (p.day || '') === (day || ''));
  list.sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99') || (a.order || 0) - (b.order || 0));
  list.forEach((p, i) => { if (p.order !== (i + 1) * 10) put('p', { ...p, order: (i + 1) * 10 }, { batch: true }); });
  save(); emit('data');
}

/* ---------- currency ---------- */
function rateOf(cur, home = T()?.meta.home || 'INR') { // units of `cur` per 1 `home`
  if (cur === home) return 1;
  const ck = home + '>' + cur; if (S.custom[ck]) return +S.custom[ck];
  const r = S.rates[home]?.r; if (r && r[cur]) return r[cur];
  if (home === 'INR' && D.SEED[cur]) return D.SEED[cur];
  if (D.SEED[cur] && D.SEED[home]) return D.SEED[cur] / D.SEED[home];
  return null;
}
function rateSrc(cur, home = T()?.meta.home || 'INR') {
  if (cur === home) return 'same';
  if (S.custom[home + '>' + cur]) return 'custom';
  if (S.rates[home]?.r?.[cur]) return 'live';
  return 'approx';
}
function convert(v, from, to, home) { const a = rateOf(from, home), b = rateOf(to, home); if (!a || !b) return null; return (v / a) * b; }
async function fetchRates(home = T()?.meta.home || 'INR') {
  try {
    const j = await fetchJ(`https://open.er-api.com/v6/latest/${home}`);
    if (j.result === 'success' && j.rates) { S.rates[home] = { ts: now(), r: j.rates, src: 'open.er-api.com' }; save(); emit('rates'); return true; }
  } catch (e) {}
  try {
    const h = home.toLowerCase();
    const j = await fetchJ(`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${h}.json`);
    if (j[h]) { const r = {}; for (const k in j[h]) r[k.toUpperCase()] = j[h][k]; S.rates[home] = { ts: now(), r, src: 'fawazahmed0 currency-api' }; save(); emit('rates'); return true; }
  } catch (e) {}
  return false;
}

/* ---------- money maths (all in trip home currency) ---------- */
function expHome(e) { return (+e.a || 0) * (+e.r || 0); }
function shares(e) {
  const w = e.sp?.w || {}; const ids = Object.keys(w).filter((k) => e.sp.m !== 'eq' || w[k]); const H = expHome(e); const out = {};
  if (!ids.length) { out[e.by] = H; return out; }
  if (e.sp.m === 'ex') ids.forEach((id) => (out[id] = (+w[id] || 0) * (+e.r || 0)));
  else if (e.sp.m === 'sh') { const sum = ids.reduce((s, id) => s + (+w[id] || 0), 0) || 1; ids.forEach((id) => (out[id] = (H * (+w[id] || 0)) / sum)); }
  else ids.forEach((id) => (out[id] = H / ids.length));
  return out;
}
function balances(t = T(), { kitty = false } = {}) {
  const b = {}; members(t).forEach((m) => (b[m.id] = { paid: 0, share: 0, spent: 0 }));
  const en = (id) => (b[id] ||= { paid: 0, share: 0, spent: 0 });
  for (const e of expenses(t)) {
    en(e.by).paid += expHome(e);
    for (const [id, v] of Object.entries(shares(e))) { en(id).share += v; if (e.k !== 'settle') en(id).spent += v; }
  }
  for (const id in b) b[id].net = round2(b[id].paid - b[id].share);
  // kitty cash still in the pot belongs to the people who put money in (pro-rata) — unless we are closing the kitty
  if (!kitty && b.kitty) {
    const k = kittyInfo(t), cash = k.cash; delete b.kitty;
    if (Math.abs(cash) > 0.005) {
      const ids = Object.keys(k.byMember).filter((id) => k.byMember[id] > 0); const tot = ids.reduce((s, id) => s + k.byMember[id], 0);
      const ppl = people(t).map((m) => m.id);
      (tot > 0 ? ids : ppl).forEach((id) => { const part = tot > 0 ? (cash * k.byMember[id]) / tot : cash / ppl.length; en(id).net = round2((b[id].net || 0) - part); en(id).kitty = round2(part); });
    }
  }
  return b;
}
function kittyInfo(t = T()) { // money put in, spent from it, cash left (home currency)
  const out = { inn: 0, spent: 0, back: 0, cash: 0, byMember: {} };
  for (const e of expenses(t)) {
    if (e.k === 'settle' && e.sp?.w?.kitty) { const v = expHome(e); out.inn += v; out.byMember[e.by] = (out.byMember[e.by] || 0) + v; }
    else if (e.by === 'kitty' && e.k === 'settle') { const v = expHome(e); out.back += v; const to = Object.keys(e.sp?.w || {})[0]; out.byMember[to] = (out.byMember[to] || 0) - v; }
    else if (e.by === 'kitty') out.spent += expHome(e);
  }
  out.cash = round2(out.inn - out.spent - out.back);
  return out;
}
function balancesByUnit(b, t = T()) { // merge member balances into couple / family units
  const u = {};
  for (const [id, x] of Object.entries(b)) { const key = id === 'kitty' ? 'kitty' : unitKey(t.members[id] || { id }); const y = (u[key] ||= { paid: 0, share: 0, spent: 0, net: 0 }); y.paid += x.paid; y.share += x.share; y.spent += x.spent; y.net = round2(y.net + x.net); }
  return u;
}
function settlePlan(b) {
  const cr = [], db = [];
  for (const [id, x] of Object.entries(b)) { if (x.net > 0.5) cr.push([id, x.net]); else if (x.net < -0.5) db.push([id, -x.net]); }
  cr.sort((a, c) => c[1] - a[1]); db.sort((a, c) => c[1] - a[1]);
  const out = []; let i = 0, j = 0;
  while (i < db.length && j < cr.length) {
    const amt = Math.min(db[i][1], cr[j][1]); out.push({ from: db[i][0], to: cr[j][0], amt: round2(amt) });
    db[i][1] -= amt; cr[j][1] -= amt; if (db[i][1] < 0.5) i++; if (cr[j][1] < 0.5) j++;
  }
  return out;
}
function spendStats(t = T()) {
  const list = expenses(t).filter((e) => e.k !== 'settle');
  const byCat = {}, byDay = {}; let total = 0;
  for (const e of list) { const h = expHome(e); total += h; byCat[e.cat || 'other'] = (byCat[e.cat || 'other'] || 0) + h; byDay[e.d || '—'] = (byDay[e.d || '—'] || 0) + h; }
  return { total, byCat, byDay, count: list.length };
}

/* ---------- network helpers ---------- */
async function fetchJ(url, ms = 9000) {
  const ac = new AbortController(); const t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
async function searchPlaces(q, near) {
  q = q.trim(); if (q.length < 2) return [];
  try {
    const u = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8&lang=en${near && near.lat ? `&lat=${near.lat}&lon=${near.lng}` : ''}`;
    const j = await fetchJ(u, 7000);
    return j.features.map((f) => {
      const p = f.properties; const parts = [p.street && p.housenumber ? p.housenumber + ' ' + p.street : p.street, p.district, p.city, p.state, p.country];
      return { name: p.name || p.street || p.city || q, sub: [...new Set(parts.filter(Boolean))].filter((x) => x !== p.name).join(', '),
        lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], cc: (p.countrycode || '').toUpperCase(), kind: p.osm_value, city: p.city || p.name };
    });
  } catch (e) {
    try {
      const j = await fetchJ(`https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=8&accept-language=en&q=${encodeURIComponent(q)}`);
      return j.map((r) => ({ name: r.name || r.display_name.split(',')[0], sub: r.display_name, lat: +r.lat, lng: +r.lon, cc: (r.address?.country_code || '').toUpperCase(), city: r.address?.city || r.name }));
    } catch (e2) { return null; }
  }
}
async function reverseGeo(lat, lng) {
  try {
    const j = await fetchJ(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&lang=en`, 7000);
    const p = j.features?.[0]?.properties; if (!p) return null;
    return { name: p.name || p.street || p.district || p.city || 'Dropped pin', sub: [p.street, p.district, p.city].filter(Boolean).join(', ') };
  } catch (e) { return null; }
}
const wxCache = {};
async function weather(lat, lng) {
  const k = lat.toFixed(2) + ',' + lng.toFixed(2);
  if (wxCache[k] && now() - wxCache[k].ts < 30 * 60e3) return wxCache[k].d;
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,apparent_temperature,weather_code,relative_humidity_2m,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=7`;
    const d = await fetchJ(u); wxCache[k] = { ts: now(), d }; return d;
  } catch (e) { return null; }
}
