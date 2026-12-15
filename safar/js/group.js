/* Safar — group & plan extras: bookings (shared part), driver card, board (notices, polls, tasks), headcount,
   Google Maps share → place, food guide, activity alerts */

/* ---------- bookings: the full booking stays on this phone (t.docs); a public copy (no PNR / files) syncs as kind 'b' ---------- */
const Bookings = {
  pub(t, d) { const p = { id: d.id, type: d.type || 'other', title: d.title || '', d: d.d || '', tm: d.tm || '', d2: d.d2 || '', tm2: d.tm2 || '', addr: d.addr || '', vi: d.vi || '', eid: d.eid || null, by: d.by || t.meId, tz: d.tz || '' }; if (d.sh) { p.val = d.val || ''; p.sh = 1; } return p; },
  publish(t, d) { if (!d) return; const p = this.pub(t, d), cur = t.bks[d.id]; if (!(cur && !cur.del && JSON.stringify(this.pub(t, cur)) === JSON.stringify(p))) put('b', p); else emit('data'); },
  publishAll(t) { t.docs.forEach((d) => { const cur = t.bks[d.id]; if (!cur || cur.del) this.publish(t, d); }); },
  remove(t, id) { t.docs = t.docs.filter((x) => x.id !== id); save(); if (t.bks[id] && !t.bks[id].del) del('b', id); else emit('data'); },
  all(t = T()) { // mine (full) + the group's (public) — sorted by date
    const mine = t.docs.map((d) => ({ ...d, mine: 1 }));
    const others = liveOf(t, 'b').filter((b) => !t.docs.some((d) => d.id === b.id));
    const legacy = expenses(t).filter((e) => e.bk && !mine.concat(others).some((x) => x.eid === e.id)).map((e) => ({ id: 'e_' + e.id, type: e.bk, title: e.t, d: e.d, eid: e.id, by: e.by }));
    return mine.concat(others, legacy).sort((a, b) => ((a.d || '9') + (a.tm || '')).localeCompare((b.d || '9') + (b.tm || '')));
  },
  events(t, day) { // itinerary rows for a day
    const out = [];
    for (const b of this.all(t)) {
      const T_ = D.BOOK_TYPES[b.type] || D.BOOK_TYPES.other; if (['visa', 'ins', 'id', 'sim', 'wifi'].includes(b.type)) continue;
      if (b.d === day) out.push({ tm: b.tm, e: T_[0], txt: (b.type === 'hotel' ? 'Check-in · ' : '') + b.title, b });
      if (b.d2 === day && b.type === 'hotel') out.push({ tm: b.tm2, e: '🧳', txt: 'Check-out · ' + b.title, b });
    }
    return out.sort((a, b) => (a.tm || '99').localeCompare(b.tm || '99'));
  },
  tonight(t = T()) { const d = todayIn(t.meta.tz); return this.all(t).find((b) => b.type === 'hotel' && b.d && b.d <= d && (b.d2 ? d < b.d2 : b.d === d)); },
  detail(id) { // read-only view of a group booking
    const t = T(), b = this.all(t).find((x) => x.id === id); if (!b) return; const T_ = D.BOOK_TYPES[b.type] || D.BOOK_TYPES.other; const e = b.eid && t.expenses[b.eid] && !t.expenses[b.eid].del ? t.expenses[b.eid] : null;
    Sheet.open(`<div class="sh-h"><h3>${T_[0]} ${esc(b.title)}</h3>${closeBtn()}</div>
      <p class="mut small">Added by ${esc(member(b.by).name)}</p>
      ${b.d ? `<div class="leg">📅 <span class="grow">${esc(T_[6])}</span><b>${fmtDay(b.d)}${b.tm ? ' · ' + b.tm : ''}</b></div>` : ''}
      ${b.d2 ? `<div class="leg">📅 <span class="grow">${esc(T_[7])}</span><b>${fmtDay(b.d2)}${b.tm2 ? ' · ' + b.tm2 : ''}</b></div>` : ''}
      ${b.val ? `<div class="card doc"><div class="grow"><small class="mut">${esc(T_[5])}</small><b>${esc(b.val)}</b></div><button class="ib sm" data-act="copy" data-v="${esc(b.val)}">${ic('copy', 16)}</button></div>` : ''}
      ${b.addr ? `<p class="small">📍 ${esc(b.addr)}</p><button class="btn ghost full" id="bd-drv">🚕 Show to driver</button>` : ''}
      ${e ? `<button class="btn ghost full" id="bd-exp">💰 ${fmtMoney(e.a, e.c)} · ${esc(member(e.by).name)} paid — open</button>` : ''}`,
    { onMount: (x) => { wireClose(x); const dv = $('#bd-drv', x); if (dv) dv.onclick = () => Driver.forBooking(b); const ex = $('#bd-exp', x); if (ex) ex.onclick = () => { Sheet.close(); Forms.expense(e.id); }; } });
  }
};

/* ---------- "show to driver" card: Vietnamese address, big text, speak ---------- */
const Driver = {
  async viReverse(lat, lng) {
    try { const j = await fetchJ(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=vi&zoom=18&addressdetails=1`, 8000); return this.short(j); } catch (e) { return null; }
  },
  async viSearch(q) {
    try { const j = await fetchJ(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=vi&q=${encodeURIComponent(q)}`, 8000); return j[0] ? { vi: this.short(j[0]), lat: +j[0].lat, lng: +j[0].lon } : null; } catch (e) { return null; }
  },
  short(j) { if (!j) return null; const a = j.address || {}; const p = [[a.house_number, a.road].filter(Boolean).join(' '), a.quarter || a.suburb || a.neighbourhood, a.city_district || a.district || a.county, a.city || a.town || a.state].filter(Boolean); return [...new Set(p)].join(', ') || j.display_name; },
  async forPlace(id) {
    const t = T(), p = t.places[id]; if (!p) return;
    const save_ = (vi) => put('p', { ...t.places[id], vi, viFix: 1 });
    this.show({ name: p.name, vi: p.vi, sub: p.addr, lat: p.lat, lng: p.lng, onFix: save_ });
    if (!p.vi && p.lat != null && navigator.onLine !== false) { const vi = await this.viReverse(p.lat, p.lng); if (vi) { put('p', { ...t.places[id], vi }); this.refresh(vi); } }
  },
  forBooking(b) { // the address typed from the booking (usually exact) stays the main line; the map's guess is only a hint
    const t = T(), d = t.docs.find((x) => x.id === b.id);
    this.show({ name: b.title, vi: b.addr || b.vi, sub: b.addr && b.vi && b.vi !== b.addr ? '🗺️ Map says: ' + b.vi : '', lat: b.lat, lng: b.lng,
      onFix: d ? (v) => { d.addr = v; d.vi = ''; save(); Bookings.publish(t, d); } : null });
  },
  refresh(vi) { const el = $('#drv-vi'); if (el) { el.textContent = vi; el.classList.remove('mut'); } },
  show({ name, vi, sub, lat, lng, onFix }) {
    const ask = 'Làm ơn đưa tôi đến địa chỉ này';
    Sheet.open(`<div class="sh-h"><h3>🚕 Show to driver</h3>${closeBtn()}</div>
      <div class="drv"><div class="drv-ask">${ask}</div><small class="mut">Please take me to this address</small>
        <div class="drv-name">${esc(name)}</div><div class="drv-vi ${vi ? '' : 'mut'}" id="drv-vi">${esc(vi || (navigator.onLine === false ? 'Add the address (needs internet to look it up)' : 'Getting Vietnamese address…'))}</div>
        ${sub ? `<small class="mut">${esc(sub)}</small>` : ''}</div>
      <div class="grid4"><button class="act" id="drv-sp"><span>🔊</span>Speak</button><button class="act" id="drv-cp"><span>📋</span>Copy</button>${lat != null ? `<button class="act" data-act="navTo" data-lat="${lat}" data-lng="${lng}"><span>🗺️</span>Maps</button>` : `<button class="act" data-act="ext" data-url="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(vi || name)}"><span>🗺️</span>Maps</button>`}${onFix ? '<button class="act" id="drv-fx"><span>✏️</span>Fix</button>' : ''}</div>
      <p class="mut small">Check the address once with your hotel booking / hotel staff. Tap ✏️ Fix to paste the exact address.</p>`,
    { full: true, onMount: (b) => { wireClose(b);
      $('#drv-sp', b).onclick = () => Act.speak({ txt: ask + '. ' + ($('#drv-vi', b).textContent || name), lang: 'vi-VN' });
      $('#drv-cp', b).onclick = async () => { await copyText(`${name}\n${$('#drv-vi', b).textContent}`); toast('Copied ✓'); };
      const fx = $('#drv-fx', b); if (fx) fx.onclick = () => Sheet.open(`<div class="sh-h"><h3>✏️ Address for the driver</h3>${closeBtn()}</div><textarea id="fx-t" rows="3" placeholder="e.g. 12 Hàng Bạc, Hoàn Kiếm, Hà Nội">${esc($('#drv-vi', b).textContent)}</textarea><button class="btn pri full mt" id="fx-s">Save</button>`,
        { onMount: (c) => { wireClose(c); $('#fx-s', c).onclick = () => { const v = $('#fx-t', c).value.trim(); if (!v) return; onFix(v); Sheet.close(); this.refresh(v); toast('Saved'); }; } }); } });
  }
};

/* ---------- board: notices, polls, tasks (all synced) ---------- */
const Board = {
  tab: 'n',
  open(tab) {
    if (tab) this.tab = tab; const t = T();
    Sheet.open(`<div class="sh-h"><h3>📌 Group board</h3>${closeBtn()}</div><div class="seg" id="bd-tab">${[['n', '📢 Notices'], ['q', '🗳️ Polls'], ['k', '✅ Tasks']].map(([k, l]) => `<button data-k="${k}" class="${this.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="bd-body"></div>`,
    { full: true, onMount: (b, entry) => { wireClose(b); const draw = () => this.draw(b); draw(); listeners.add(draw); entry.onClose = () => listeners.delete(draw);
      $('#bd-tab', b).onclick = (e) => { const x = e.target.closest('[data-k]'); if (!x) return; this.tab = x.dataset.k; $$('#bd-tab button', b).forEach((y) => y.classList.toggle('on', y === x)); draw(); };
      $('#bd-body', b).onclick = (e) => this.click(e, b); } });
  },
  votes(t, pid) { const v = {}; liveOf(t, 'v').filter((x) => x.poll === pid).forEach((x) => (v[x.by] = x.opt)); return v; },
  draw(b) {
    const t = T(), el = $('#bd-body', b), av = (id) => { const m = member(id); return `<span class="av sm" style="--c:${m.color}">${esc(initials(m.name))}</span>`; };
    if (this.tab === 'n') {
      const l = liveOf(t, 'n').sort((a, c) => (c.pin || 0) - (a.pin || 0) || c.ts - a.ts);
      el.innerHTML = `<div class="card"><textarea id="bn-t" rows="2" placeholder="e.g. Kal subah 8 baje lobby me milna 🧳"></textarea><div class="row gap mt"><button class="btn ghost grow" id="bn-pin" data-on="0">📌 Pin</button><button class="btn pri grow" id="bn-add">Post</button></div></div>` +
        (l.length ? l.map((n) => `<div class="card note ${n.pin ? 'pin' : ''}"><div class="row gap">${av(n.by)}<div class="grow"><small class="mut">${esc(member(n.by).name)} · ${ago(n.ts)}${n.pin ? ' · 📌' : ''}</small><p>${esc(n.text).replace(/\n/g, '<br>')}</p></div>
          <button class="ib sm" data-npin="${n.id}">📌</button>${n.by === t.meId ? `<button class="ib sm" data-ndel="${n.id}">${ic('trash', 14)}</button>` : ''}</div></div>`).join('') : '<p class="mut center small">No notices yet</p>');
    } else if (this.tab === 'q') {
      const l = liveOf(t, 'q').sort((a, c) => (a.closed ? 1 : 0) - (c.closed ? 1 : 0) || c.ts - a.ts), n = people(t).length;
      el.innerHTML = `<button class="btn pri full" id="bq-new">${ic('plus', 16)} New poll</button>` + (l.length ? l.map((q) => { const v = this.votes(t, q.id), cnt = q.opts.map((_, i) => Object.values(v).filter((x) => x === i).length), mx = Math.max(...cnt, 1), mine = v[t.meId];
        return `<div class="card poll ${q.closed ? 'closed' : ''}"><small class="mut">${esc(member(q.by).name)} · ${Object.keys(v).length}/${n} voted${q.closed ? ' · closed' : ''}</small><b class="pq">${esc(q.q)}</b>
          ${q.opts.map((o, i) => `<button class="popt ${mine === i ? 'on' : ''}" data-vote="${q.id}" data-i="${i}" ${q.closed ? 'disabled' : ''}><i style="width:${(cnt[i] / mx) * 100}%"></i><span class="grow">${esc(o)}</span><span class="pv">${Object.entries(v).filter(([, x]) => x === i).map(([id]) => av(id)).join('')}</span><b>${cnt[i]}</b></button>`).join('')}
          ${q.by === t.meId ? `<div class="row gap mini"><button class="link" data-qclose="${q.id}">${q.closed ? 'Reopen' : 'Close poll'}</button><span class="grow"></span><button class="link danger-t" data-qdel="${q.id}">Delete</button></div>` : ''}</div>`; }).join('') : '<p class="mut center small">Ask the group — "Ha Long cruise or Ninh Binh?"</p>');
    } else {
      const l = liveOf(t, 'k').sort((a, c) => (a.done ? 1 : 0) - (c.done ? 1 : 0) || (a.who === t.meId ? -1 : 0) - (c.who === t.meId ? -1 : 0) || a.ts - c.ts);
      el.innerHTML = `<div class="card"><input id="bk-n" placeholder="e.g. Book airport cab, carry adapter"><div class="chips hscroll mt" id="bk-who">${people(t).map((p) => `<button class="pchip ${p.id === t.meId ? 'on' : ''}" data-p="${p.id}"><span class="av sm" style="--c:${p.color}">${esc(initials(p.name))}</span>${esc(p.id === t.meId ? 'Me' : p.name.split(' ')[0])}</button>`).join('')}</div><button class="btn pri full mt" id="bk-add">Add task</button></div>` +
        (l.length ? `<div class="card">${l.map((k) => `<div class="pk ${k.done ? 'on' : ''}" data-ktog="${k.id}"><span class="tog">${k.done ? ic('check', 15) : ''}</span>${av(k.who)}<span class="grow">${esc(k.text)}<small class="mut"> · ${esc(k.who === t.meId ? 'me' : member(k.who).name.split(' ')[0])}</small></span><button class="x" data-kdel="${k.id}">${ic('x', 14)}</button></div>`).join('')}</div>` : '<p class="mut center small">Divide the work — who books, who carries what</p>');
    }
  },
  async click(e, b) {
    const t = T(), g = (s) => e.target.closest(s);
    if (g('#bn-pin')) { const x = g('#bn-pin'); x.dataset.on = x.dataset.on === '1' ? '0' : '1'; x.classList.toggle('on', x.dataset.on === '1'); return; }
    if (g('#bn-add')) { const v = $('#bn-t', b).value.trim(); if (!v) return; put('n', { id: uid(8), text: v, by: t.meId, pin: $('#bn-pin', b).dataset.on === '1' ? 1 : 0, ts: now() }); toast('📢 Posted'); return; }
    const np = g('[data-npin]'); if (np) { const n = t.notes[np.dataset.npin]; put('n', { ...n, pin: n.pin ? 0 : 1 }); return; }
    const nd = g('[data-ndel]'); if (nd) { if (await ask('Delete notice?', '', { ok: 'Delete', danger: true })) del('n', nd.dataset.ndel); return; }
    if (g('#bq-new')) return this.newPoll();
    const vo = g('[data-vote]'); if (vo) { const pid = vo.dataset.vote, i = +vo.dataset.i, id = pid + '.' + t.meId, cur = t.votes[id]; if (cur && !cur.del && cur.opt === i) del('v', id); else put('v', { id, poll: pid, by: t.meId, opt: i }); vibrate(8); return; }
    const qc = g('[data-qclose]'); if (qc) { const q = t.polls[qc.dataset.qclose]; put('q', { ...q, closed: q.closed ? 0 : 1 }); return; }
    const qd = g('[data-qdel]'); if (qd) { if (await ask('Delete poll?', '', { ok: 'Delete', danger: true })) del('q', qd.dataset.qdel); return; }
    const wh = g('#bk-who [data-p]'); if (wh) { $$('#bk-who .pchip', b).forEach((y) => y.classList.toggle('on', y === wh)); return; }
    if (g('#bk-add')) { const v = $('#bk-n', b).value.trim(); if (!v) return; const w = $('#bk-who .pchip.on', b)?.dataset.p || t.meId; put('k', { id: uid(8), text: v, who: w, by: t.meId, done: 0, ts: now() }); toast('✅ Task added'); return; }
    const kd = g('[data-kdel]'); if (kd) { e.stopPropagation(); del('k', kd.dataset.kdel); return; }
    const kt = g('[data-ktog]'); if (kt) { const k = t.tasks[kt.dataset.ktog]; put('k', { ...k, done: k.done ? 0 : 1, doneBy: t.meId }); vibrate(8); }
  },
  newPoll() {
    Sheet.open(`<div class="sh-h"><h3>🗳️ New poll</h3>${closeBtn()}</div><input id="np-q" placeholder="Question — e.g. Day 2: where to go?"><div id="np-o" class="mt">${[1, 2, 3].map((i) => `<input class="np-o mt" placeholder="Option ${i}">`).join('')}</div>
      <button class="link mt" id="np-more">${ic('plus', 15)} Option</button><button class="btn pri full big mt" id="np-s">Ask group</button>`,
    { onMount: (b) => { wireClose(b); setTimeout(() => $('#np-q', b).focus(), 300);
      $('#np-more', b).onclick = () => { const i = document.createElement('input'); i.className = 'np-o mt'; i.placeholder = 'Option'; $('#np-o', b).appendChild(i); i.focus(); };
      $('#np-s', b).onclick = () => { const q = $('#np-q', b).value.trim(), opts = $$('.np-o', b).map((x) => x.value.trim()).filter(Boolean); if (!q || opts.length < 2) return toast('Question + at least 2 options'); put('q', { id: uid(8), q, opts, by: T().meId, ts: now(), closed: 0 }); Sheet.close(); toast('🗳️ Poll posted'); }; } });
  },
  homeCard(t) {
    const notes = liveOf(t, 'n').sort((a, c) => (c.pin || 0) - (a.pin || 0) || c.ts - a.ts); const top = notes[0];
    const open = liveOf(t, 'q').filter((q) => !q.closed && this.votes(t, q.id)[t.meId] == null).length;
    const my = liveOf(t, 'k').filter((k) => !k.done && k.who === t.meId).length;
    if (!top && !open && !my && !t.code) return '';
    return `<div class="card board-card" data-act="board"><div class="row"><b class="grow">📌 Group board</b>${open ? `<span class="tag">🗳️ ${open} vote</span>` : ''}${my ? `<span class="tag">✅ ${my} task${my > 1 ? 's' : ''}</span>` : ''}</div>
      ${top ? `<p class="small"><span class="mut">${esc(member(top.by).name.split(' ')[0])}:</span> ${esc(top.text.slice(0, 120))}</p>` : '<small class="mut">Notices, polls & tasks for the group</small>'}</div>`;
  }
};

/* ---------- headcount: "sab aa gaye?" ---------- */
const Head = {
  active(t = T()) { return liveOf(t, 'h').filter((h) => !h.closed && now() - h.ts < 3 * 3600e3).sort((a, b) => b.ts - a.ts)[0] || null; },
  here(t, hid) { const s = {}; liveOf(t, 'r').filter((r) => r.head === hid).forEach((r) => (s[r.who] = r)); return s; },
  start() {
    Sheet.open(`<div class="sh-h"><h3>🙋 Headcount</h3>${closeBtn()}</div><p class="mut small">Everyone gets "Are you here?" — they tap one button. Works when phones have internet; you can also tick people yourself.</p>
      <input id="hc-l" placeholder="e.g. Bus leaving from hotel"><button class="btn pri full big mt" id="hc-go">Start headcount</button>`,
    { onMount: (b) => { wireClose(b); $('#hc-go', b).onclick = () => { const t = T(); const id = uid(8); put('h', { id, by: t.meId, label: $('#hc-l', b).value.trim() || 'Headcount', ts: now(), closed: 0 }, { batch: true }); put('r', { id: id + '.' + t.meId, head: id, who: t.meId, by: t.meId, ts: now() }); Sheet.close(); toast('🙋 Headcount started'); }; } });
  },
  card(t) {
    const h = this.active(t); if (!h) return ''; const s = this.here(t, h.id), ppl = people(t), n = ppl.filter((p) => s[p.id]).length;
    return `<div class="card head-card"><div class="row"><b class="grow">🙋 ${esc(h.label)}</b><small class="mut">${esc(member(h.by).name.split(' ')[0])} · ${ago(h.ts)}</small></div>
      <div class="hc-ppl">${ppl.map((p) => `<button class="hc ${s[p.id] ? 'on' : ''}" data-act="headTick" data-h="${h.id}" data-w="${p.id}"><span class="av sm" style="--c:${p.color}">${esc(initials(p.name))}</span>${esc(p.id === t.meId ? 'Me' : p.name.split(' ')[0])}${s[p.id] ? ' ✓' : ''}</button>`).join('')}</div>
      <div class="row gap mt">${!s[t.meId] ? `<button class="btn ok grow" data-act="headTick" data-h="${h.id}" data-w="${t.meId}">✋ I'm here</button>` : `<b class="grow gtxt">${n}/${ppl.length} here${n === ppl.length ? ' — all set! 🎉' : ''}</b>`}${h.by === t.meId ? `<button class="btn ghost sm" data-act="headClose" data-h="${h.id}">End</button>` : ''}</div></div>`;
  },
  tick(hid, who) { const t = T(), id = hid + '.' + who, cur = t.hresp[id]; if (cur && !cur.del) { if (who === t.meId || t.heads[hid]?.by === t.meId) del('r', id); return; } put('r', { id, head: hid, who, by: t.meId, ts: now() }); vibrate(10); }
};

/* ---------- Google Maps share / pasted link → place ---------- */
const MapsLink = {
  coords(s) {
    if (!s) return null; let m;
    if ((m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/))) return { lat: +m[1], lng: +m[2] };
    if ((m = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/))) return { lat: +m[1], lng: +m[2] };
    if ((m = s.match(/[?&](?:q|query|ll|destination|center)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)/i))) return { lat: +m[1], lng: +m[2] };
    if ((m = s.match(/^\s*(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})\s*$/m))) return { lat: +m[1], lng: +m[2] };
    return null;
  },
  nameFromUrl(u) { const m = u && u.match(/\/place\/([^/@?]+)/); return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : ''; },
  async resolve(url) { // short links need a native request (no CORS in the app)
    const H = window.Capacitor?.Plugins?.CapacitorHttp; if (!IS_NATIVE || !H) return null;
    try { const r = await H.request({ url, method: 'GET', headers: { 'User-Agent': 'Mozilla/5.0' } }); return (r.url || '') + ' ' + (typeof r.data === 'string' ? r.data.slice(0, 20000) : ''); } catch (e) { return null; }
  },
  async parse(text) {
    text = String(text || '').trim(); const url = (text.match(/https?:\/\/\S+/) || [])[0] || '';
    let name = text.replace(url, '').split('\n').map((x) => x.trim()).filter((x) => x && !/^https?:/.test(x))[0] || this.nameFromUrl(url);
    let ll = this.coords(url) || this.coords(text);
    if (!ll && /goo\.gl|maps\.app|g\.co/.test(url)) { const r = await this.resolve(url); if (r) { ll = this.coords(r); name ||= this.nameFromUrl(r); } }
    if (!ll && name) { const t = T(); const res = await searchPlaces(name, t.meta.lat != null ? { lat: t.meta.lat, lng: t.meta.lng } : null); if (res && res[0]) { ll = { lat: res[0].lat, lng: res[0].lng }; } }
    return { name: name.replace(/\s*[-·|]\s*Google Maps$/i, '').trim(), ...(ll || {}), ok: !!ll || !!name };
  },
  async intake(text) { // from share sheet / pasted text
    if (!T()) return; toast('📍 Reading place…', { ms: 1500 }); const r = await this.parse(text); if (!r.ok) return toast('Could not read that place');
    Sheet.closeAll(); Forms.place(null, { lat: r.lat ?? null, lng: r.lng ?? null, day: defaultDay(), name: r.name }, false);
  }
};

/* ---------- alerts when the group adds things (toasts now; phone notifications in the app) ---------- */
const Notify = {
  q: [], tm: null,
  remote(kind, rec, prev, t) {
    if (!rec || rec.del || prev) return; const born = rec.c0 || rec.ts || rec.u || 0; if (now() - born > 24 * 3600e3) return; const by = rec.by && rec.by !== t.meId ? member(rec.by, t).name.split(' ')[0] : null;
    let msg = null;
    if (kind === 'e' && by && rec.k !== 'settle') msg = `💸 ${by} added ${esc(rec.t)} · ${fmtMoney(rec.a, rec.c)}`;
    else if (kind === 'e' && rec.k === 'settle' && Object.keys(rec.sp?.w || {})[0] === t.meId) msg = `🤝 ${esc(member(rec.by, t).name.split(' ')[0])} paid you ${fmtMoney(rec.a, rec.c)}`;
    else if (kind === 'n' && by) msg = `📢 ${by}: ${esc(rec.text.slice(0, 80))}`;
    else if (kind === 'q' && by) msg = `🗳️ ${by} asks: ${esc(rec.q)}`;
    else if (kind === 'k' && rec.who === t.meId && by) msg = `✅ ${by} gave you a task: ${esc(rec.text)}`;
    else if (kind === 'h' && by) msg = `🙋 Headcount: ${esc(rec.label)} — tap "I'm here"`;
    else if (kind === 'b' && by) msg = `${(D.BOOK_TYPES[rec.type] || D.BOOK_TYPES.other)[0]} ${by} added ${esc(rec.title)}`;
    else if (kind === 'p' && rec.by && by) msg = `📍 ${by} added ${esc(rec.name)}`;
    if (!msg) return; this.q.push(msg); clearTimeout(this.tm); this.tm = setTimeout(() => this.flush(), 1200);
  },
  flush() { const l = this.q.splice(0); if (!l.length) return; const txt = l.length > 3 ? `${l.slice(0, 2).join('<br>')}<br>+ ${l.length - 2} more updates` : l.join('<br>'); toast(txt, { type: 'info', ms: 5000 }); try { window.Native && Native.notify(l); } catch (e) {} }
};
