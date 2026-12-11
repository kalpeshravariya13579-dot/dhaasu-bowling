/* Safar — helpers */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const now = () => Date.now();
const IS_NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

function uid(n = 10, alpha = 'abcdefghijkmnpqrstuvwxyz23456789') {
  const r = crypto.getRandomValues(new Uint8Array(n)); let s = '';
  for (const x of r) s += alpha[x % alpha.length];
  return s;
}
function tripCode() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return [uid(4, a), uid(4, a), uid(4, a)].join('-');
}
const ZERO_DEC = ['VND', 'IDR', 'KRW', 'JPY', 'KHR', 'LAK', 'HUF', 'ISK', 'CLP', 'PYG', 'UGX'];
function fmtMoney(v, cur = 'INR', dec) {
  v = +v || 0;
  const d = dec ?? (ZERO_DEC.includes(cur) ? 0 : (Math.abs(v) >= 100 ? 0 : 2));
  try {
    return new Intl.NumberFormat(cur === 'INR' ? 'en-IN' : 'en-US', { style: 'currency', currency: cur, minimumFractionDigits: 0, maximumFractionDigits: d }).format(v);
  } catch (e) { return cur + ' ' + v.toFixed(d); }
}
function curSym(cur) {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency').value; }
  catch (e) { return cur; }
}
function fmtShort(v, cur) {
  v = +v || 0; const a = Math.abs(v); const s = cur ? curSym(cur) : '';
  let t;
  if (a >= 1e7 && cur === 'INR') t = (v / 1e7).toFixed(a >= 1e8 ? 0 : 1) + 'Cr';
  else if (a >= 1e5 && cur === 'INR') t = (v / 1e5).toFixed(a >= 1e6 ? 0 : 1) + 'L';
  else if (a >= 1e9) t = (v / 1e9).toFixed(1) + 'B';
  else if (a >= 1e6) t = (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
  else if (a >= 1e3) t = (v / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
  else t = (Math.round(v * 100) / 100).toString();
  return s + t.replace('.0', '');
}
function fmtNum(v, d = 2) { return new Intl.NumberFormat('en-IN', { maximumFractionDigits: d }).format(+v || 0); }

/* dates (YYYY-MM-DD strings, timezone-safe) */
function addDays(s, n) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); }
function dayDiff(a, b) { return Math.round((Date.parse(b) - Date.parse(a)) / 864e5); }
function fmtDay(s, o = { weekday: 'short', day: 'numeric', month: 'short' }) {
  if (!s) return ''; const [y, m, d] = s.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', { ...o, timeZone: 'UTC' });
}
function todayIn(tz) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || undefined, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  catch (e) { return new Intl.DateTimeFormat('en-CA').format(new Date()); }
}
function timeIn(tz) {
  try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()); }
  catch (e) { return '--:--'; }
}
function tzOffsetMin(tz, d = new Date()) {
  try {
    const p = (z) => new Date(d.toLocaleString('en-US', { timeZone: z }));
    return Math.round((p(tz) - p('UTC')) / 60000);
  } catch (e) { return 0; }
}
function tzDiffText(tz) {
  const diff = tzOffsetMin(tz) - tzOffsetMin('Asia/Kolkata');
  if (!diff) return 'same as IST';
  const a = Math.abs(diff), h = Math.floor(a / 60), m = a % 60;
  return `${h ? h + 'h' : ''}${m ? ' ' + m + 'm' : ''} ${diff > 0 ? 'ahead of' : 'behind'} IST`.trim();
}
function deviceTz() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { return 'Asia/Kolkata'; } }
function ago(ts) {
  if (!ts) return 'never'; const s = Math.max(0, (now() - ts) / 1000);
  if (s < 45) return 'just now'; if (s < 3600) return Math.round(s / 60) + 'm ago';
  if (s < 86400) return Math.round(s / 3600) + 'h ago'; return Math.round(s / 86400) + 'd ago';
}

/* geo */
function dist(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 6371000, t = Math.PI / 180, dLa = (b.lat - a.lat) * t, dLo = (b.lng - a.lng) * t;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function fmtDist(m) { if (m == null) return ''; return m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km'; }
function navUrl(lat, lng, mode = 'walking') { return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${mode}`; }
function mapsLink(lat, lng) { return `https://maps.google.com/?q=${lat},${lng}`; }

function openExternal(url) {
  if (IS_NATIVE) { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); }
  else window.open(url, '_blank', 'noopener');
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch (e) {
    const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} ta.remove(); return ok;
  }
}
async function shareText(text, title = 'Safar') {
  if (navigator.share && !IS_NATIVE) { try { await navigator.share({ title, text }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  openExternal('https://wa.me/?text=' + encodeURIComponent(text));
}
function vibrate(p = 12) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function initials(n) { return (n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase(); }
function round2(v) { return Math.round(v * 100) / 100; }

/* toast */
function toast(msg, opts = {}) {
  let host = $('#toasts'); if (!host) { host = document.createElement('div'); host.id = 'toasts'; document.body.appendChild(host); }
  const el = document.createElement('div'); el.className = 'toast ' + (opts.type || '');
  el.innerHTML = `<span>${msg}</span>${opts.action ? `<button>${esc(opts.action)}</button>` : ''}`;
  if (opts.action) el.querySelector('button').onclick = () => { opts.onAction && opts.onAction(); el.remove(); };
  host.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); }, opts.ms || 2600);
}

/* confetti burst */
function burst(x, y, n = 16) {
  const em = ['🎉', '✨', '⭐', '💚', '🎊'];
  for (let i = 0; i < n; i++) {
    const s = document.createElement('span'); s.className = 'burst';
    s.textContent = i % 3 === 0 ? em[i % em.length] : '';
    if (!s.textContent) s.style.background = D.COLORS[i % D.COLORS.length];
    const a = Math.random() * Math.PI * 2, r = 50 + Math.random() * 70;
    s.style.left = x + 'px'; s.style.top = y + 'px';
    s.style.setProperty('--dx', Math.cos(a) * r + 'px'); s.style.setProperty('--dy', Math.sin(a) * r - 30 + 'px');
    document.body.appendChild(s); setTimeout(() => s.remove(), 900);
  }
}

/* bottom sheets with Android back-button support */
function hpush(state) { // push a history entry, or reuse one a just-closed sheet is about to give back
  if (Sheet.pending > 0) { Sheet.pending--; history.replaceState(state, ''); } else history.pushState(state, '');
}
const Sheet = {
  stack: [], ignore: 0, pending: 0,
  open(html, { onMount, onClose, full, cls } = {}) {
    const wrap = document.createElement('div'); wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet-bg"></div><div class="sheet ${full ? 'full' : ''} ${cls || ''}"><div class="sheet-grab"></div><div class="sheet-body">${html}</div></div>`;
    document.body.appendChild(wrap);
    requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
    const entry = { wrap, onClose, body: wrap.querySelector('.sheet-body') };
    this.stack.push(entry);
    hpush({ sheet: this.stack.length });
    wrap.querySelector('.sheet-bg').onclick = () => this.close();
    this._drag(wrap.querySelector('.sheet'), entry);
    if (onMount) onMount(entry.body, entry);
    return entry;
  },
  _drag(sheet, entry) {
    const grab = sheet.querySelector('.sheet-grab'); let y0 = null, dy = 0;
    grab.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; sheet.style.transition = 'none'; }, { passive: true });
    grab.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sheet.style.transform = `translateY(${dy}px)`; }, { passive: true });
    grab.addEventListener('touchend', () => { sheet.style.transition = ''; sheet.style.transform = ''; if (dy > 90 && this.stack[this.stack.length - 1] === entry) this.close(); y0 = null; dy = 0; });
  },
  _remove(e) { e.wrap.classList.remove('open'); setTimeout(() => e.wrap.remove(), 300); try { e.onClose && e.onClose(); } catch (x) { console.error(x); } },
  _flush() { clearTimeout(this._ft); this._ft = setTimeout(() => { const n = this.pending; this.pending = 0; if (n > 0) { this.ignore++; history.go(-n); } }, 0); },
  close(fromPop) { const e = this.stack.pop(); if (!e) return; this._remove(e); if (!fromPop) { this.pending++; this._flush(); } },
  closeAll() { if (!this.stack.length) return; while (this.stack.length) { this._remove(this.stack.pop()); this.pending++; } this._flush(); },
  top() { return this.stack[this.stack.length - 1]; }
};
function ask(title, msg, { ok = 'OK', cancel = 'Cancel', danger } = {}) {
  return new Promise((res) => {
    let done = false;
    Sheet.open(`<div class="ask"><h3>${title}</h3>${msg ? `<p class="mut">${msg}</p>` : ''}<div class="row gap"><button class="btn ghost grow" data-x="0">${cancel}</button><button class="btn grow ${danger ? 'danger' : 'pri'}" data-x="1">${ok}</button></div></div>`, {
      onMount: (b) => b.querySelectorAll('[data-x]').forEach((x) => x.onclick = () => { done = true; res(x.dataset.x === '1'); Sheet.close(); }),
      onClose: () => { if (!done) res(false); }
    });
  });
}

const ICON = {
  home: '<path d="m3 10 9-7 9 7v10a2 2 0 0 1-2 2h-4v-7H9v7H5a2 2 0 0 1-2-2z"/>',
  plan: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
  map: '<path d="M9 3 3 6v15l6-3 6 3 6-3V3l-6 3z"/><path d="M9 3v15M15 6v15"/>',
  money: '<path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4z"/>',
  more: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', check: '<path d="M20 6 9 17l-5-5"/>',
  nav: '<path d="m3 11 19-9-9 19-2-8z"/>', locate: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/><circle cx="12" cy="12" r="7"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>', edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  swap: '<path d="m16 3 4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16"/>', refresh: '<path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/>',
  layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>', fit: '<path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>', up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', sort: '<path d="M3 6h18M6 12h12M10 18h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>', pin: '<path d="M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>', flag: '<path d="M4 22V4s1-1 4-1 5 2 8 2 4-1 4-1v11s-1 1-4 1-5-2-8-2-4 1-4 1"/>',
  speaker: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/>'
};
const ic = (n, s = 22) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[n] || ''}</svg>`;
