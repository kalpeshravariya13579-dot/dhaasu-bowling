/* Safar — place & expense forms */
function parseOne(s) {
  let mult = 1;
  if (/(k)$/.test(s)) { mult = 1e3; s = s.slice(0, -1); } else if (/(m)$/.test(s)) { mult = 1e6; s = s.slice(0, -1); } else if (/(l|lakh)$/.test(s)) { mult = 1e5; s = s.replace(/(l|lakh)$/, ''); }
  const v = parseFloat(s); return isNaN(v) ? 0 : v * mult;
}
function parseAmt(s) { // also does quick maths: "14500x4", "1200+850+300", "2k*3"
  s = String(s ?? '').toLowerCase().replace(/[,\s₹$₫€£]/g, '').replace(/[×✕]/g, 'x'); if (!s) return 0;
  if (!/[+x*]/.test(s)) return parseOne(s);
  return round2(s.split('+').filter(Boolean).reduce((sum, term) => sum + term.split(/[x*]/).filter(Boolean).reduce((p, f) => p * parseOne(f), 1), 0));
}
function curOptions(sel, extra = []) {
  const t = T(); const m = t?.meta || {};
  const top = [...new Set([m.local, m.home, ...extra, 'USD', 'EUR'].filter(Boolean))];
  const rest = Object.keys(D.CUR).filter((c) => !top.includes(c));
  return [...top, ...rest].map((c) => `<option value="${c}" ${c === sel ? 'selected' : ''}>${D.CUR[c]?.[1] || ''} ${c}</option>`).join('');
}
function closeBtn() { return `<button class="ib sm" data-close>${ic('x', 18)}</button>`; }
function wireClose(b) { b.querySelectorAll('[data-close]').forEach((x) => (x.onclick = () => Sheet.close())); }

const Forms = {
  /* ---------- place add/edit ---------- */
  place(id, preset = {}, fromMap) {
    const t = T(), m = t.meta, days = tripDays(m);
    const p = id ? { ...t.places[id] } : { id: uid(8), name: preset.name || '', cat: preset.cat || 'sight', day: preset.day ?? '', time: '', lat: preset.lat ?? null, lng: preset.lng ?? null, notes: '', status: 'pending', addr: '', by: t.meId };
    const dayOpts = days.map((d, i) => `<option value="${d}" ${p.day === d ? 'selected' : ''}>Day ${i + 1} · ${fmtDay(d)}</option>`).join('') + `<option value="" ${!p.day || !days.includes(p.day) ? 'selected' : ''}>☆ Wishlist (no day)</option>`;
    const cats = Object.entries(D.PLACE_CATS).map(([k, [e, n]]) => `<button type="button" class="chip ${p.cat === k ? 'on' : ''}" data-c="${k}">${e} ${n}</button>`).join('');
    let fmap, mk, autoName = !p.name;
    Sheet.open(`
      <div class="sh-h"><h3>${id ? 'Edit place' : 'Add place'}</h3>${closeBtn()}</div>
      <div class="field srch">${ic('search', 18)}<input id="pf-q" placeholder="Search — or paste a Google Maps link" autocomplete="off" enterkeyhint="search"></div>
      <div id="pf-res" class="results"></div>
      <div class="formmap" id="pf-map"></div>
      <div class="row gap mini"><button class="btn ghost sm" id="pf-me" type="button">${ic('locate', 16)} Use my location</button><small class="mut grow right" id="pf-ll">Tap map to drop pin</small></div>
      <label class="fl">Name<input id="pf-name" value="${esc(p.name)}" placeholder="Place name"></label>
      <div class="fl">Category<div class="chips wrap" id="pf-cat">${cats}</div></div>
      <div class="row gap"><label class="fl grow">Day<select id="pf-day">${dayOpts}</select></label><label class="fl w40">Time<input type="time" id="pf-time" value="${p.time || ''}"></label></div>
      <label class="fl">Notes<textarea id="pf-notes" rows="2" placeholder="Tickets, timings, tips…">${esc(p.notes || '')}</textarea></label>
      <label class="fl">Estimated cost (${m.local || m.home}) <input id="pf-cost" inputmode="decimal" value="${p.cost || ''}" placeholder="optional, e.g. 100k"></label>
      <div class="row gap sbar">${id ? `<button class="btn danger ghost" id="pf-del">${ic('trash', 18)}</button>` : ''}<button class="btn pri grow" id="pf-save">${ic('check', 18)} Save place</button></div>`,
    { full: true, onClose: () => { try { fmap && fmap.remove(); } catch (e) {} }, onMount: (b) => {
      wireClose(b);
      const ll = $('#pf-ll', b);
      const setPt = (lat, lng, zoom) => {
        p.lat = +(+lat).toFixed(6); p.lng = +(+lng).toFixed(6); ll.textContent = `📍 ${p.lat}, ${p.lng}`;
        if (!fmap) return;
        if (!mk) { mk = L.marker([p.lat, p.lng], { draggable: true, icon: L.divIcon({ className: '', iconSize: [34, 42], iconAnchor: [17, 40], html: '<div class="pin st-pending" style="--dc:#8b5cf6"><span>📍</span></div>' }) }).addTo(fmap);
          mk.on('dragend', () => { const q = mk.getLatLng(); setPt(q.lat, q.lng); }); }
        else mk.setLatLng([p.lat, p.lng]);
        if (zoom) fmap.setView([p.lat, p.lng], zoom);
      };
      const fillName = async () => { if (!autoName && $('#pf-name', b).value.trim()) return; const r = await reverseGeo(p.lat, p.lng); if (r && (autoName || !$('#pf-name', b).value.trim())) { $('#pf-name', b).value = r.name; p.addr = r.sub; autoName = true; } };
      if (window.L) {
        const c = p.lat != null ? [p.lat, p.lng] : Geo.pos ? [Geo.pos.lat, Geo.pos.lng] : Maps.center();
        fmap = L.map($('#pf-map', b), { zoomControl: false, attributionControl: false }).setView(c, p.lat != null ? 16 : 13);
        L.tileLayer((Maps.tileFail > 8 ? Maps.styles.esri : Maps.styles.street)[0], { maxZoom: 19 }).addTo(fmap);
        fmap.on('click', (e) => { setPt(e.latlng.lat, e.latlng.lng); fillName(); });
        setTimeout(() => fmap.invalidateSize(), 380);
      }
      if (p.lat != null) { setPt(p.lat, p.lng); if (fromMap) fillName(); }
      $('#pf-name', b).addEventListener('input', () => (autoName = false));
      $('#pf-cat', b).onclick = (e) => { const c = e.target.closest('[data-c]'); if (!c) return; p.cat = c.dataset.c; $$('#pf-cat .chip', b).forEach((x) => x.classList.toggle('on', x === c)); };
      $('#pf-me', b).onclick = async () => { const g = await Geo.once(); if (g) { setPt(g.lat, g.lng, 17); fillName(); } else toast('📍 Location not available'); };
      const res = $('#pf-res', b); let items = [];
      const run = debounce(async () => {
        const q = $('#pf-q', b).value; if (q.trim().length < 2) { res.innerHTML = ''; return; }
        if (/https?:\/\/|^\s*-?\d{1,2}\.\d{3,}\s*,/.test(q)) { // pasted Google Maps link / coordinates
          res.innerHTML = '<div class="res mut">Reading link…</div>'; const r = await MapsLink.parse(q);
          if (r.lat != null) { if (r.name && (autoName || !$('#pf-name', b).value.trim())) { $('#pf-name', b).value = r.name; autoName = true; } setPt(r.lat, r.lng, 16); if (!r.name) fillName(); res.innerHTML = '<div class="res gtxt">📍 Place found from link</div>'; $('#pf-q', b).value = ''; }
          else res.innerHTML = '<div class="res mut">Could not read that link — search by name</div>';
          return; }
        res.innerHTML = '<div class="res mut">Searching…</div>';
        items = await searchPlaces(q, m.lat != null ? { lat: m.lat, lng: m.lng } : Geo.pos);
        if (items === null) { res.innerHTML = '<div class="res mut">No internet — tap the map to drop a pin</div>'; return; }
        res.innerHTML = items.length ? items.map((r, i) => `<button class="res" data-i="${i}"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></button>`).join('') : '<div class="res mut">No results</div>';
      }, 380);
      $('#pf-q', b).addEventListener('input', run);
      res.onclick = (e) => { const x = e.target.closest('[data-i]'); if (!x) return; const r = items[+x.dataset.i];
        if (autoName || !$('#pf-name', b).value.trim()) { $('#pf-name', b).value = r.name; autoName = true; }
        p.addr = r.sub; setPt(r.lat, r.lng, 16); res.innerHTML = ''; $('#pf-q', b).value = ''; $('#pf-q', b).blur(); };
      $('#pf-save', b).onclick = () => {
        const name = $('#pf-name', b).value.trim(); if (!name) { toast('Add a name'); $('#pf-name', b).focus(); return; }
        const day = $('#pf-day', b).value, time = $('#pf-time', b).value;
        const rec = { ...p, name, day, time, notes: $('#pf-notes', b).value.trim(), cost: parseAmt($('#pf-cost', b).value) || null };
        const old = id ? t.places[id] : null;
        if (!old || old.day !== day || old.time !== time) rec.order = nextOrder(day, time);
        put('p', rec); Sheet.close(); toast(id ? 'Place updated' : `📍 Added to ${day ? 'Day ' + (days.indexOf(day) + 1) : 'wishlist'}`);
      };
      if (id) $('#pf-del', b).onclick = async () => { if (await ask('Delete place?', esc(p.name), { ok: 'Delete', danger: true })) { del('p', id); Sheet.close(); } };
    } });
  },

  /* ---------- place detail ---------- */
  placeDetail(id, refresh) {
    const t = T(), p = t.places[id]; if (!p || p.del) return;
    const days = tripDays(t.meta), di = days.indexOf(p.day), cat = D.PLACE_CATS[p.cat] || D.PLACE_CATS.sight;
    const dd = Geo.pos && p.lat != null ? dist(Geo.pos, p) : null; const st = p.status || 'pending';
    const pe = expenses(t).find((e) => e.pid === id);
    const html = `<div class="pd">
      <div class="sh-h"><div class="pd-cat">${cat[0]} ${cat[1]} · ${di >= 0 ? `Day ${di + 1} · ${fmtDay(p.day)}` : 'Wishlist'}${p.time ? ' · ' + p.time : ''}</div>${closeBtn()}</div>
      <h2>${esc(p.name)}</h2>
      <div class="seg st">${[['pending', '⏳ Pending'], ['done', '✅ Done'], ['skip', '⏭️ Skip']].map(([k, l]) => `<button class="${st === k ? 'on s-' + k : ''}" data-act="setStatus" data-id="${id}" data-st="${k}">${l}</button>`).join('')}</div>
      ${p.notes ? `<p class="pd-notes">${esc(p.notes)}</p>` : ''}
      ${p.addr ? `<p class="mut small">📍 ${esc(p.addr)}</p>` : ''}
      ${dd != null ? `<p class="mut small">🚶 ${fmtDist(dd)} from you</p>` : ''}
      ${p.cost ? `<p class="small">💰 Est. ${fmtMoney(p.cost, t.meta.local || t.meta.home)}${t.meta.local && t.meta.local !== t.meta.home ? ' ≈ ' + fmtMoney(convert(p.cost, t.meta.local, t.meta.home), t.meta.home) : ''}</p>` : ''}
      ${st === 'done' && p.doneBy ? `<p class="gtxt small">✓ Done by ${esc(member(p.doneBy).name)} · ${ago(p.doneAt)}</p>` : ''}
      ${pe ? `<button class="pd-exp on" id="pd-exp"><span>💸</span><span class="grow">In expenses · <b>${fmtMoney(pe.a, pe.c)}</b><small>${esc(member(pe.by).name.split(' ')[0])} paid · ${Object.keys(shares(pe)).length > 1 ? 'split ' + Object.keys(shares(pe)).length + ' ways' : 'personal'}</small></span>${ic('chevR', 18)}</button>`
        : `<button class="pd-exp" id="pd-exp"><span>💸</span><span class="grow">${p.cost ? `Paid here? Split <b>${fmtMoney(p.cost, t.meta.local || t.meta.home)}</b>` : 'Paid here? Add & split'}<small>Who paid + split in one tap</small></span>${ic('plus', 18)}</button>`}
      ${p.lat != null ? `<div class="grid4">
        <button class="act" data-act="nav" data-id="${id}" data-mode="walking"><span>🚶</span>Walk</button>
        <button class="act" data-act="nav" data-id="${id}" data-mode="driving"><span>🚗</span>Drive</button>
        <button class="act" id="pd-map"><span>🗺️</span>On map</button>
        <button class="act" data-act="driver" data-id="${id}"><span>🚕</span>Driver</button></div>` : `<p class="mut small">No location — edit to add one.</p>`}
      <div class="ph-strip" id="pd-ph"></div>
      <div class="row gap"><button class="btn ghost grow" id="pd-up">${ic('up', 18)} Earlier</button><button class="btn ghost grow" id="pd-down">${ic('down', 18)} Later</button></div>
      <div class="row gap"><button class="btn ghost" id="pd-del">${ic('trash', 18)}</button><button class="btn pri grow" id="pd-edit">${ic('edit', 18)} Edit</button></div></div>`;
    const wire = (b) => {
      wireClose(b);
      $('#pd-edit', b).onclick = () => { Sheet.close(); Forms.place(id); };
      Memories.strip($('#pd-ph', b), { place: id, day: p.day && days.includes(p.day) ? p.day : '' });
      $('#pd-exp', b).onclick = () => { const back = () => Forms.placeDetail(id, true);
        if (pe) return Forms.expense(pe.id, {}, { onDone: back });
        Forms.expense(null, { t: p.name, a: p.cost || '', c: t.meta.local || t.meta.home, cat: D.PLACE_EXP[p.cat] || 'other', d: di >= 0 ? p.day : todayIn(t.meta.tz), pid: id }, { onDone: back }); };
      $('#pd-del', b).onclick = async () => { if (await ask('Delete place?', esc(p.name), { ok: 'Delete', danger: true })) { del('p', id); Sheet.close(); } };
      const mv = (dir) => { const list = places().filter((x) => (x.day || '') === (p.day || '')); const i = list.findIndex((x) => x.id === id); const j = i + dir;
        if (j < 0 || j >= list.length) return toast(dir < 0 ? 'Already first' : 'Already last');
        const a = list[i], c = list[j]; const oa = a.order, oc = c.order === oa ? oa + dir : c.order;
        put('p', { ...a, order: oc }, { batch: true }); put('p', { ...c, order: oa }); toast(dir < 0 ? 'Moved earlier' : 'Moved later'); };
      $('#pd-up', b).onclick = () => mv(-1); $('#pd-down', b).onclick = () => mv(1);
      const pm = $('#pd-map', b); if (pm) pm.onclick = () => { Sheet.closeAll(); App.tab('map'); setTimeout(() => Maps.flyTo(p.lat, p.lng, 17), 200); };
    };
    const top = Sheet.top();
    if (refresh && top && top.body.querySelector('.pd')) { top.body.innerHTML = html; wire(top.body); return; }
    Sheet.open(html, { onMount: wire });
  },

  /* ---------- bookings (flight, hotel, visa…) = private ref + shared cost & split ---------- */
  booking(doc, onDone) {
    const t = T(); const e = doc && doc.eid && t.expenses[doc.eid] && !t.expenses[doc.eid].del ? doc.eid : null;
    return this.expense(e, {}, { bk: doc || { type: 'other' }, onDone });
  },

  /* ---------- expense add/edit — group, personal (opt.personal) or booking (opt.bk) ---------- */
  expense(id, preset = {}, opt = {}) {
    const t = T(), m = t.meta; let mem = people(t); const kit = kittyOf(t);
    const pex = id && t.pexp[id] && !t.pexp[id].del ? t.pexp[id] : null; const ex = pex || (id ? t.expenses[id] : null);
    if (ex && ex.k === 'settle') return this.settleDetail(ex);
    if (ex && !pex && !opt.bk && !opt.noBk) { const own = t.docs.find((x) => x.eid === id); // this phone's booking owns it
      if (own) { if (!Vault.unlocked()) return Vault.unlock().then((ok) => this.expense(id, preset, ok ? { ...opt, bk: own } : { ...opt, noBk: 1 })); opt = { ...opt, bk: own }; } }
    const isBk = !!opt.bk; const bk = isBk ? { type: 'other', title: '', val: '', ...opt.bk } : null;
    if (isBk && !D.BOOK_TYPES[bk.type]) bk.type = 'other';
    if (isBk && !bk.id) { bk.id = uid(6); if (['wifi', 'sim'].includes(bk.type) && bk.sh == null) bk.sh = true; }
    let isP = !!(pex || opt.personal); const canP = !id && !isBk; // personal = only me, never synced
    const bkNew = isBk && !t.docs.some((x) => x.id === bk.id);
    const BT = () => D.BOOK_TYPES[bk.type] || D.BOOK_TYPES.other;
    const linked = isBk && bk.eid && t.expenses[bk.eid] && !t.expenses[bk.eid].del ? t.expenses[bk.eid] : null;
    const base = ex || linked;
    const days = tripDays(m), today = todayIn(m.tz);
    const f = base ? JSON.parse(JSON.stringify(base)) : { id: uid(8), c0: now(), k: 'exp', t: '', a: '', c: isBk ? m.home : m.local || m.home, cat: 'food', by: t.meId,
      sp: { m: 'eq', w: Object.fromEntries(mem.map((x) => [x.id, 1])) }, d: isBk ? bk.d || days[0] || today : today, n: '', ...preset };
    f.pp = false; f.cp = false; f.items = null; f.tax = 0;
    if (f.sp.m === 'sh' && f.sp.u) { f.sp = { m: 'eq', w: Object.fromEntries(Object.entries(f.sp.w).map(([k, v]) => [k, +v > 0 ? 1 : 0])) }; f.cp = true; }
    else if (f.sp.m === 'ex' && f.sp.it) { f.items = f.sp.it.map((x) => ({ ...x, id: x.id || uid(4) })); f.tax = f.sp.tax || 0; f.sp = { m: 'it', w: f.sp.w }; }
    const hasUnits = () => mem.some((x) => x.unit);
    const cats = Object.entries(D.EXP_CATS).map(([k, [e, n, c]]) => `<button type="button" class="chip ${f.cat === k ? 'on' : ''}" data-c="${k}" style="--q:${c}">${e} ${n}</button>`).join('');
    const types = isBk ? Object.entries(D.BOOK_TYPES).map(([k, [e, n]]) => `<button type="button" class="chip ${bk.type === k ? 'on' : ''}" data-bt="${k}">${e} ${n}</button>`).join('') : '';
    let img; // undefined = unchanged, null = removed, string = new photo
    let saved = false; const added = []; // files added to a new booking that then gets cancelled are removed
    Sheet.open(`
      <div class="sh-h"><h3 id="ef-h">${isBk ? (bkNew ? 'Add booking' : 'Edit booking') : isP ? (id ? 'Edit personal expense' : 'Add expense') : id ? 'Edit expense' : 'Add expense'}</h3>${closeBtn()}</div>
      ${canP ? `<div class="seg who" id="ef-who"><button type="button" data-w="g" class="${isP ? '' : 'on'}">👥 Group split</button><button type="button" data-w="p" class="${isP ? 'on' : ''}">🔒 Only me</button></div>` : ''}
      ${isBk ? `<div class="chips wrap" id="bk-type">${types}</div>
      <label class="fl">Booking name<input id="bk-t" value="${esc(bk.title)}" placeholder="${esc(BT()[4])}"></label>
      <label class="fl">🔒 <span id="bk-vl">${esc(BT()[5])}</span> · <span id="bk-vs">${bk.sh ? 'shared with group' : 'only on this phone'}</span><input id="bk-v" value="${esc(bk.val || '')}" placeholder="optional" autocomplete="off"></label>
      <div class="fl">📎 Files <small class="mut">(ticket / passport / voucher — photo or PDF, only on this phone)</small><div class="files" id="bk-files"></div></div>
      <button type="button" class="toggle-row sm ${bk.sh ? 'on' : ''}" id="bk-sh"><span class="grow"><b>Share number with group</b><small class="mut">e.g. Wi-Fi password, SIM number, PNR for everyone</small></span><span class="sw"><i></i></span></button>
      <div class="row gap"><label class="fl grow"><span id="bk-dl">${BT()[6]}</span><input type="date" id="bk-d" value="${bk.d || ''}"></label><label class="fl w40">Time<input type="time" id="bk-tm" value="${bk.tm || ''}"></label></div>
      <div class="fl" id="bk-tzb">Time is in<div class="seg sm" id="bk-tz">${[['ist', '🇮🇳 India time'], ['', `${D.CUR[m.local]?.[1] || '🌍'} Trip time`]].map(([k, l]) => `<button type="button" data-z="${k}" class="${(bk.tz ?? (bk.type === 'flight' && !bk.d ? 'ist' : '')) === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="row gap" id="bk-2"><label class="fl grow"><span id="bk-d2l">${BT()[7] || ''}</span><input type="date" id="bk-d2" value="${bk.d2 || ''}"></label><label class="fl w40">Time<input type="time" id="bk-tm2" value="${bk.tm2 || ''}"></label></div>
      <label class="fl" id="bk-ab">Address <small class="mut">(for the "show driver" card)</small><input id="bk-ad" value="${esc(bk.addr || '')}" placeholder="Hotel address — English or Vietnamese"></label>
      <div class="bk-cost"><b>💰 Price, paid by & split</b><small class="mut">Optional · goes to Money tab for the whole group</small></div>` : ''}
      <div class="amt-box"><input id="ef-a" inputmode="decimal" placeholder="0" value="${f.a}" autocomplete="off"><select id="ef-c">${curOptions(f.c)}</select></div>
      <div class="seg pp" id="ef-pp"><button type="button" data-pp="0" class="on">Total amount</button><button type="button" data-pp="1">Per person</button></div>
      <div class="amt-prev" id="ef-prev"></div>
      <div class="ph-row"><button type="button" class="btn ghost sm" id="ef-ph">📷 Bill photo</button><button type="button" class="btn ghost sm" id="ef-scan">🔍 Scan bill</button><span class="grow"></span><img id="ef-thumb" class="thumb" alt="" hidden></div>
      ${isBk ? '' : `<label class="fl">What for?<input id="ef-t" value="${esc(f.t)}" placeholder="e.g. Dinner, Grab ride, Tickets"></label>
      <div class="chips wrap" id="ef-cat">${cats}</div>`}
      <div class="fl" id="ef-byb">Paid by<div class="chips wrap" id="ef-by"></div></div>
      ${PayMode.html()}
      <div id="ef-grp">
        <div class="fl">Split<div class="seg" id="ef-m">${[['eq', 'Equally'], ['ex', 'Exact'], ['sh', 'Shares'], ['it', 'Items']].map(([k, l]) => `<button type="button" data-m="${k}" class="${f.sp.m === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div id="ef-split" class="split"></div>
      </div>
      <div class="row gap"><label class="fl grow">${isBk ? 'Paid on / expense date' : 'Date'}<input type="date" id="ef-d" value="${f.d || ''}"></label></div>
      ${isBk ? '' : `<label class="fl">Note<input id="ef-n" value="${esc(f.n || '')}" placeholder="optional"></label>`}
      ${!isBk && f.bk ? `<p class="mut small">${(D.BOOK_TYPES[f.bk] || D.BOOK_TYPES.other)[0]} Added from a booking on someone's phone</p>` : ''}
      ${!isBk && f.pid && t.places[f.pid] && !t.places[f.pid].del ? `<p class="mut small">📍 From itinerary: ${esc(t.places[f.pid].name)}</p>` : ''}
      <div class="row gap sbar">${(isBk ? !bkNew : id) ? `<button class="btn danger ghost" id="ef-del">${ic('trash', 18)}</button>` : ''}<button class="btn pri grow" id="ef-save">${ic('check', 18)} ${isBk ? 'Save booking' : 'Save expense'}</button></div>`,
    { full: true, onClose: () => { if (!saved) added.forEach((k) => Vault.remove(k)); }, onMount: (b) => {
      wireClose(b);
      if (isBk) Vault.filesBox(t, bk.id, $('#bk-files', b), (k) => { if (k && bkNew) added.push(...k); });
      const nSel = () => mem.filter((x) => +f.sp.w[x.id] > 0).length;
      const per = () => f.pp && f.sp.m === 'eq';
      const itemsW = () => { // items → exact amount per person (tax/service spread)
        const w = {}; const k = 1 + (+f.tax || 0) / 100;
        (f.items || []).forEach((x) => { const who = (x.who || []).filter((id) => mem.some((p) => p.id === id)); if (!who.length || !(+x.a > 0)) return; who.forEach((id) => (w[id] = (w[id] || 0) + (+x.a * k) / who.length)); });
        for (const id in w) w[id] = round2(w[id]); return w;
      };
      const A = () => { if (f.sp.m === 'it' && !isP) return round2(Object.values(itemsW()).reduce((s, v) => s + v, 0)); const v = parseAmt($('#ef-a', b).value); return per() && !isP ? round2(v * nSel()) : v; };
      const effSp = () => { // what gets saved / used for the preview
        if (f.sp.m === 'eq' && f.cp) { const g = {}; mem.filter((x) => +f.sp.w[x.id] > 0).forEach((x) => (g[unitKey(x)] ||= []).push(x.id)); const w = {}; Object.values(g).forEach((ids) => ids.forEach((i) => (w[i] = 1 / ids.length))); return { m: 'sh', w, u: 1 }; }
        if (f.sp.m === 'it') return { m: 'ex', w: itemsW(), it: (f.items || []).map(({ n, a, who }) => ({ n, a: +a || 0, who })), tax: +f.tax || 0 };
        return f.sp;
      };
      const rate = () => (base && base.c === f.c && base.r ? base.r : (rateOf(f.c) ? 1 / rateOf(f.c) : null));
      const pst = { pm: base ? base.pm || null : PayMode.last(t, f.by), by: f.by, c: f.c, pw: f.pw || null }; // mode of payment
      const showWallet = () => { pst.by = isP ? t.meId : f.by; pst.c = f.c; PayMode.render(b, t, pst); };
      const modeUI = () => { $('#ef-grp', b).style.display = isP ? 'none' : ''; $('#ef-byb', b).style.display = isP ? 'none' : ''; $('#ef-h', b).textContent = isBk ? (bkNew ? 'Add booking' : 'Edit booking') : isP ? (id ? 'Edit personal expense' : 'Add expense') : id ? 'Edit expense' : 'Add expense';
        $('#ef-a', b).readOnly = f.sp.m === 'it' && !isP; showWallet(); renderSplit(); };
      const renderPayers = () => {
        $('#ef-by', b).innerHTML = mem.map((x) => `<button type="button" class="pchip ${f.by === x.id ? 'on' : ''}" data-p="${x.id}"><span class="av sm" style="--c:${x.color}">${esc(initials(x.name))}</span>${esc(x.id === t.meId ? 'Me' : x.name.split(' ')[0])}</button>`).join('') +
          (kit ? `<button type="button" class="pchip ${f.by === 'kitty' ? 'on' : ''}" data-p="kitty"><span class="av sm" style="--c:${kit.color}">🏦</span>Kitty</button>` : '') +
          `<button type="button" class="pchip add" data-p="+">${ic('plus', 15)} Person</button>`;
      };
      const renderSplit = () => {
        const sp = f.sp; const box = $('#ef-split', b);
        $('#ef-pp', b).style.display = sp.m === 'eq' && !isP ? '' : 'none';
        $$('#ef-pp button', b).forEach((x) => x.classList.toggle('on', (x.dataset.pp === '1') === f.pp));
        if (isP) { box.innerHTML = ''; upd(); return; }
        if (sp.m === 'it') {
          f.items ||= [{ id: uid(4), n: '', a: '', who: mem.map((x) => x.id) }];
          box.innerHTML = f.items.map((x, i) => `<div class="it" data-i="${i}"><div class="row gap"><input class="grow it-n" value="${esc(x.n || '')}" placeholder="Item ${i + 1}"><input class="it-a" inputmode="decimal" value="${x.a || ''}" placeholder="0"><button type="button" class="ib sm" data-rm="${i}">${ic('x', 14)}</button></div>
            <div class="it-who">${mem.map((p) => `<button type="button" class="av sm ${x.who?.includes(p.id) ? 'on' : 'off'}" style="--c:${p.color}" data-who="${p.id}" title="${esc(p.name)}">${esc(initials(p.name))}</button>`).join('')}</div></div>`).join('') +
            `<div class="row gap mini"><button type="button" class="link" id="it-add">${ic('plus', 15)} Add item</button><span class="grow"></span><label class="small mut nowrap">Tax / service % <input id="it-tax" class="it-a" inputmode="decimal" value="${f.tax || ''}" placeholder="0"></label></div>` +
            `<div class="it-sum">${mem.map((x) => `<div class="sp-row"><span class="av sm" style="--c:${x.color}">${esc(initials(x.name))}</span><span class="grow">${esc(x.name)}${x.id === t.meId ? ' (me)' : ''}</span><b data-sv="${x.id}"></b></div>`).join('')}</div><div class="sp-left" id="ef-left"></div>`;
          $$('.it', box).forEach((row) => { const x = f.items[+row.dataset.i];
            $('.it-n', row).addEventListener('input', (e) => (x.n = e.target.value));
            $('.it-a', row).addEventListener('input', (e) => { x.a = parseAmt(e.target.value); syncAmt(); });
            row.onclick = (e) => { const w = e.target.closest('[data-who]'); if (w) { const k = w.dataset.who; x.who = x.who.includes(k) ? x.who.filter((y) => y !== k) : [...x.who, k]; w.classList.toggle('on'); w.classList.toggle('off'); syncAmt(); }
              const r = e.target.closest('[data-rm]'); if (r) { f.items.splice(+r.dataset.rm, 1); if (!f.items.length) f.items = null; renderSplit(); } }; });
          $('#it-add', box).onclick = () => { f.items.push({ id: uid(4), n: '', a: '', who: mem.map((x) => x.id) }); renderSplit(); setTimeout(() => { const l = $$('.it-n', box); l[l.length - 1]?.focus(); }, 50); };
          $('#it-tax', box).addEventListener('input', (e) => { f.tax = parseAmt(e.target.value); syncAmt(); });
          syncAmt(); return;
        }
        box.innerHTML = mem.map((x) => {
          const v = sp.w[x.id];
          const inp = sp.m === 'eq' ? `<span class="tog ${v ? 'on' : ''}">${v ? ic('check', 16) : ''}</span>`
            : `<input data-w="${x.id}" inputmode="decimal" value="${v ?? (sp.m === 'sh' ? 1 : '')}" placeholder="${sp.m === 'sh' ? '1' : '0'}">`;
          return `<div class="sp-row ${sp.m === 'eq' ? 'clk' : ''}" data-id="${x.id}"><span class="av sm" style="--c:${x.color}">${esc(initials(x.name))}</span><span class="grow">${esc(x.name)}${x.id === t.meId ? ' (me)' : ''}${f.cp && x.unit ? ` <small class="mut">👫 ${esc(unitName(x.unit, t))}</small>` : ''}</span><small class="mut" data-sv="${x.id}"></small>${inp}</div>`;
        }).join('') + (sp.m === 'eq' ? `<div class="row gap mini"><button type="button" class="link" id="ef-all">Select all</button><button type="button" class="link" id="ef-me">Only me</button><span class="grow"></span>${hasUnits() ? `<button type="button" class="chip sm ${f.cp ? 'on' : ''}" id="ef-cp">👫 By couple</button>` : `<button type="button" class="link" id="ef-cpset">👫 Couples?</button>`}</div>` : '') + `<div class="sp-left" id="ef-left"></div>`;
        if (sp.m === 'eq') {
          $$('.sp-row', box).forEach((r) => (r.onclick = () => { const k = r.dataset.id; sp.w[k] = sp.w[k] ? 0 : 1; renderSplit(); }));
          $('#ef-all', box).onclick = () => { mem.forEach((x) => (sp.w[x.id] = 1)); renderSplit(); };
          $('#ef-me', box).onclick = () => { mem.forEach((x) => (sp.w[x.id] = x.id === t.meId ? 1 : 0)); renderSplit(); };
          const cpb = $('#ef-cp', box); if (cpb) cpb.onclick = () => { f.cp = !f.cp; renderSplit(); };
          const cps = $('#ef-cpset', box); if (cps) cps.onclick = () => Couples.edit();
        } else $$('input[data-w]', box).forEach((i) => i.addEventListener('input', () => { sp.w[i.dataset.w] = parseAmt(i.value); upd(); }));
        upd();
      };
      const syncAmt = () => { const a = A(); $('#ef-a', b).value = a ? String(a) : ''; upd(); };
      const upd = () => {
        const raw = $('#ef-a', b).value, v = parseAmt(raw), a = A(), r = rate(), H = m.home, n = nSel();
        let s = '';
        if (per() && v && !isP) s = `${fmtMoney(v, f.c)} × ${n} ${n === 1 ? 'person' : 'people'} = <b>${fmtMoney(a, f.c)}</b>`;
        else if (a && /[+x*×]/i.test(raw)) s = `= <b>${fmtMoney(a, f.c)}</b>`;
        else if (a) s = fmtMoney(a, f.c);
        if (f.c !== H) s += r ? `${a ? ` ≈ <b>${fmtMoney(a * r, H)}</b>` : ''}${s ? ' · ' : ''}<span class="mut">1 ${H} = ${fmtNum(1 / r, 4)} ${f.c} (${rateSrc(f.c)})</span>` : `${s ? ' · ' : ''}<span class="rtxt">No rate for ${f.c} — set it in Currency tool</span>`;
        $('#ef-prev', b).innerHTML = s || (isBk ? '<span class="mut">Type the price — or leave empty to save just the details</span>' : '&nbsp;');
        if (isP) return;
        const sh = shares({ ...f, a, r: r || 0, sp: effSp() });
        mem.forEach((x) => { const el = $(`[data-sv="${x.id}"]`, b); if (el) el.textContent = sh[x.id] ? fmtMoney(sh[x.id] / (r || 1), f.c) : ''; });
        const left = $('#ef-left', b); if (!left) return;
        if (f.sp.m === 'ex') { const sum = mem.reduce((s2, x) => s2 + (+f.sp.w[x.id] || 0), 0); const d = a - sum; left.innerHTML = Math.abs(d) < 0.01 ? '<span class="gtxt">✓ Adds up</span>' : `<span class="${d > 0 ? 'warn' : 'rtxt'}">${d > 0 ? 'Left to assign' : 'Over by'}: ${fmtMoney(Math.abs(d), f.c)}</span>`; }
        else if (f.sp.m === 'eq') { const nu = f.cp ? new Set(mem.filter((x) => +f.sp.w[x.id] > 0).map(unitKey)).size : n; left.innerHTML = n ? `<span class="mut">${f.cp ? `${fmtMoney(a / (nu || 1), f.c)} per couple · ${nu} ${nu > 1 ? 'groups' : 'group'}` : `${fmtMoney(a / n, f.c)} each · ${n} ${n > 1 ? 'people' : 'person'}`}</span>` : '<span class="rtxt">Select at least one person</span>'; }
        else if (f.sp.m === 'it') { const un = (f.items || []).filter((x) => +x.a > 0 && !(x.who || []).length).length; left.innerHTML = un ? `<span class="rtxt">${un} item(s) with nobody selected</span>` : a ? `<span class="gtxt">Total ${fmtMoney(a, f.c)}${f.tax ? ` incl. ${f.tax}% tax/service` : ''}</span>` : ''; }
        else left.innerHTML = '';
      };
      $('#ef-a', b).addEventListener('input', upd);
      $('#ef-c', b).onchange = (e) => { f.c = e.target.value; upd(); showWallet(); };
      $('#ef-pp', b).onclick = (e) => { const c = e.target.closest('[data-pp]'); if (!c) return; f.pp = c.dataset.pp === '1'; renderSplit(); };
      const who = $('#ef-who', b); if (who) who.onclick = (e) => { const c = e.target.closest('[data-w]'); if (!c) return; isP = c.dataset.w === 'p'; $$('#ef-who button', b).forEach((x) => x.classList.toggle('on', x === c)); if (isP && f.sp.m === 'it') { f.sp.m = 'eq'; $$('#ef-m button', b).forEach((x) => x.classList.toggle('on', x.dataset.m === 'eq')); } modeUI(); };
      const cb = $('#ef-cat', b); if (cb) cb.onclick = (e) => { const c = e.target.closest('[data-c]'); if (!c) return; f.cat = c.dataset.c; $$('#ef-cat .chip', b).forEach((x) => x.classList.toggle('on', x === c)); };
      const bkUI = () => { if (!isBk) return; $('#bk-t', b).placeholder = BT()[4]; $('#bk-vl', b).textContent = BT()[5]; $('#bk-dl', b).textContent = BT()[6]; $('#bk-d2l', b).textContent = BT()[7] || '';
        $('#bk-2', b).style.display = BT()[7] ? '' : 'none'; $('#bk-tzb', b).style.display = ['flight', 'train'].includes(bk.type) ? '' : 'none'; $('#bk-ab', b).style.display = ['hotel', 'tour', 'other'].includes(bk.type) ? '' : 'none'; };
      if (isBk) { bkUI();
        $('#bk-type', b).onclick = (e) => { const c = e.target.closest('[data-bt]'); if (!c) return; bk.type = c.dataset.bt; $$('#bk-type .chip', b).forEach((x) => x.classList.toggle('on', x === c)); if (['wifi', 'sim'].includes(bk.type) && !bk.shTouched) { bk.sh = true; $('#bk-sh', b).classList.add('on'); $('#bk-vs', b).textContent = 'shared with group'; } bkUI(); };
        $('#bk-tz', b).onclick = (e) => { const z = e.target.closest('[data-z]'); if (!z) return; bk.tz = z.dataset.z; $$('#bk-tz button', b).forEach((x) => x.classList.toggle('on', x === z)); };
        $('#bk-sh', b).onclick = () => { bk.sh = !bk.sh; bk.shTouched = true; $('#bk-sh', b).classList.toggle('on', bk.sh); $('#bk-vs', b).textContent = bk.sh ? 'shared with group' : 'only on this phone'; }; }
      $('#ef-by', b).onclick = (e) => { const c = e.target.closest('[data-p]'); if (!c) return;
        if (c.dataset.p === '+') return Tools.addPerson((rec) => { mem = people(t); f.sp.w[rec.id] = f.sp.m === 'ex' ? 0 : 1; if (f.items) f.items.forEach((x) => x.who.push(rec.id)); renderPayers(); renderSplit(); });
        f.by = c.dataset.p; $$('#ef-by .pchip', b).forEach((x) => x.classList.toggle('on', x === c)); if (!pst.touched && !base) pst.pm = PayMode.last(t, f.by); showWallet(); };
      $('#ef-m', b).onclick = (e) => { const c = e.target.closest('[data-m]'); if (!c || c.dataset.m === f.sp.m) return;
        const tot = A(); if (f.pp) { $('#ef-a', b).value = tot ? String(tot) : ''; f.pp = false; }
        const prev = f.sp.m; const sp0 = prev === 'it' ? { w: itemsW() } : f.sp; f.sp = { m: c.dataset.m, w: { ...sp0.w } };
        const inc = mem.filter((x) => (prev === 'eq' ? f.sp.w[x.id] : +f.sp.w[x.id] > 0 || prev === 'sh'));
        if (f.sp.m === 'eq') f.sp.w = Object.fromEntries(mem.map((x) => [x.id, inc.includes(x) ? 1 : 0]));
        else if (f.sp.m === 'sh') f.sp.w = Object.fromEntries(mem.map((x) => [x.id, inc.includes(x) ? 1 : 0]));
        else if (f.sp.m === 'ex') { const n = inc.length || 1; f.sp.w = Object.fromEntries(mem.map((x) => [x.id, inc.includes(x) ? round2(tot / n) : 0])); }
        else if (f.sp.m === 'it' && !f.items && tot) f.items = [{ id: uid(4), n: $('#ef-t', b)?.value || '', a: tot, who: inc.map((x) => x.id) }];
        if (f.sp.m !== 'eq') f.cp = false;
        $$('#ef-m button', b).forEach((x) => x.classList.toggle('on', x === c)); modeUI(); };
      /* bill photo + scan */
      const thumb = async () => { const el = $('#ef-thumb', b); const d = img !== undefined ? img : base ? await Photos.bill(t, base.id) : null; el.hidden = !d; if (d) el.src = d; $('#ef-ph', b).textContent = d ? '📷 Change' : '📷 Bill photo'; };
      thumb();
      $('#ef-thumb', b).onclick = async () => { const d = img !== undefined ? img : await Photos.bill(t, base.id); if (!d) return;
        Sheet.open(`<div class="sh-h"><h3>🧾 Bill</h3>${closeBtn()}</div><div class="iv" id="bp-iv"><img src="${d}" alt=""></div><p class="mut small center">Tap the photo to zoom</p><button class="btn danger ghost full" id="bp-del">${ic('trash', 16)} Remove photo</button>`, { full: true, onMount: (c) => { wireClose(c); $('#bp-iv', c).onclick = () => Viewer.open({ name: 'Bill', pages: [d] }); $('#bp-del', c).onclick = () => { img = null; Sheet.close(); thumb(); }; } }); };
      $('#ef-ph', b).onclick = async () => { const fl = await pickFile('image/*'); if (!fl) return; img = await readImage(fl, 1600, 0.8); thumb(); };
      $('#ef-scan', b).onclick = async () => {
        const fl = await pickFile('image/*', { capture: 'environment' }); if (!fl) return;
        img = await readImage(fl, 1600, 0.85); thumb();
        const btn = $('#ef-scan', b); btn.disabled = true; btn.textContent = navigator.onLine === false && !Scan.w ? '🔍 Needs internet once…' : '🔍 Reading bill…';
        try { const r = await Scan.run(img);
          if (r.amount) { if (f.sp.m === 'it') { f.sp.m = 'eq'; f.items = null; $$('#ef-m button', b).forEach((x) => x.classList.toggle('on', x.dataset.m === 'eq')); modeUI(); } f.pp = false; $('#ef-a', b).value = String(r.amount); upd(); toast(`🔍 Found ${fmtMoney(r.amount, f.c)} — please check`); }
          else toast('Could not find the total — type it'); const ti = $('#ef-t', b); if (ti && !ti.value && r.title) ti.value = r.title;
        } catch (e) { console.error(e); toast(navigator.onLine === false ? 'Scanner downloads once with internet (~6 MB)' : 'Scan failed — type the amount'); }
        btn.disabled = false; btn.textContent = '🔍 Scan bill'; };
      renderPayers(); modeUI();
      if (!id && !isBk && !preset.a) setTimeout(() => $('#ef-a', b).focus(), 350);
      const check = (a) => { // → { r, sp } or null (with a toast)
        const r = rate(); if (!r) { toast(`Set a rate for ${f.c} first`); return null; }
        if (isP) return { r, sp: { m: 'eq', w: { [t.meId]: 1 } } };
        const sp = effSp(); const w = {}; for (const [k, v] of Object.entries(sp.w)) if (+v > 0) w[k] = +v;
        if (!Object.keys(w).length) { toast('Choose who shares this'); return null; }
        if (sp.m === 'ex') { const sum = Object.values(w).reduce((s, v) => s + v, 0); if (Math.abs(sum - a) > Math.max(0.01, a * 0.001)) { toast('Exact amounts must add up to the total'); return null; } }
        return { r, sp: { ...sp, w } };
      };
      const saveDoc = (doc) => { const i = t.docs.findIndex((x) => x.id === doc.id); if (i >= 0) t.docs[i] = { ...t.docs[i], ...doc }; else t.docs.push(doc); save(); Bookings.publish(t, t.docs.find((x) => x.id === doc.id)); };
      const savePhoto = async (eid, local) => { if (img === undefined) return; try { await Photos.setBill(t, eid, img, { local }); } catch (e) { console.error(e); } };
      const done = () => { saved = true; Sheet.close(); try { opt.onDone && opt.onDone(); } catch (e) { console.error(e); } };
      $('#ef-save', b).onclick = async () => {
        const a = A(); pst.by = isP ? t.meId : f.by; const { pm, pw } = PayMode.value(pst); PayMode.remember(t, pst.by, pm);
        if (isBk) {
          const doc = { id: bk.id, type: bk.type, title: $('#bk-t', b).value.trim() || BT()[3], val: $('#bk-v', b).value.trim(), sh: !!bk.sh, d: $('#bk-d', b).value, tm: $('#bk-tm', b).value,
            d2: BT()[7] ? $('#bk-d2', b).value : '', tm2: BT()[7] ? $('#bk-tm2', b).value : '', addr: $('#bk-ad', b).value.trim(), eid: linked ? linked.id : null,
            tz: ['flight', 'train'].includes(bk.type) ? ($('#bk-tz .on', b)?.dataset.z || '') : '' };
          if (!(a > 0)) {
            if (linked) { if (!(await ask('Remove the price?', `${esc(linked.t)} · ${fmtMoney(linked.a, linked.c)} will be removed from Money for everyone.`, { ok: 'Remove', danger: true }))) return; del('e', linked.id); doc.eid = null; }
            saveDoc(doc); done(); toast(`${BT()[0]} Booking saved`); return;
          }
          const ok = check(a); if (!ok) return;
          const rec = { ...f, a, r: ok.r, sp: ok.sp, cat: BT()[2], t: doc.title, d: $('#ef-d', b).value || doc.d, bk: doc.type, pw, pm }; ['pp', 'cp', 'items', 'tax'].forEach((k) => delete rec[k]); if (!pm) delete rec.pm;
          put('e', rec); doc.eid = rec.id; saveDoc(doc); await savePhoto(rec.id); done();
          toast(`${BT()[0]} ${fmtMoney(a, f.c)} saved · ${Object.keys(ok.sp.w).length > 1 ? 'split ' + Object.keys(ok.sp.w).length + ' ways' : 'personal'}`); return;
        }
        if (!(a > 0)) { toast('Enter an amount'); $('#ef-a', b).focus(); return; }
        const ok = check(a); if (!ok) return;
        const cat = D.EXP_CATS[f.cat] || D.EXP_CATS.other;
        const rec = { ...f, a, r: ok.r, sp: ok.sp, t: $('#ef-t', b).value.trim() || cat[1], d: $('#ef-d', b).value, n: $('#ef-n', b).value.trim(), pw, pm }; ['pp', 'cp', 'items', 'tax'].forEach((k) => delete rec[k]); if (!pm) delete rec.pm;
        if (isP) { rec.k = 'pers'; rec.by = t.meId; rec.u = now(); t.pexp[rec.id] = rec; save(); emit('data'); await savePhoto(rec.id, true); done(); toast(id ? 'Updated' : `🔒 ${fmtMoney(a, f.c)} added (only you)`); return; }
        put('e', rec); await savePhoto(rec.id); done(); toast(id ? 'Expense updated' : `💸 ${fmtMoney(a, f.c)} added`);
      };
      const dl = $('#ef-del', b);
      if (dl && isBk) dl.onclick = async () => {
        if (!(await ask('Delete booking?', linked ? `${esc(bk.title || BT()[3])} and its ${fmtMoney(linked.a, linked.c)} expense (removed from Money for everyone).` : esc(bk.title || BT()[3]), { ok: 'Delete', danger: true }))) return;
        Bookings.remove(t, bk.id); if (linked) del('e', linked.id); (await IDB.keys('files', Vault.pre(t, bk.id))).forEach((k) => Vault.remove(k)); done(); };
      else if (dl && pex) dl.onclick = async () => { if (await ask('Delete expense?', esc(f.t), { ok: 'Delete', danger: true })) { delete t.pexp[id]; save(); emit('data'); IDB.del('imgs', Photos.key(t, id)); done(); } };
      else if (dl) dl.onclick = async () => { if (await ask('Delete expense?', esc(f.t), { ok: 'Delete', danger: true })) { del('e', id); if (Photos.has(t, id)) Photos.setBill(t, id, null); done(); } };
    } });
  },
  settleDetail(e) {
    const to = Object.keys(e.sp?.w || {})[0];
    Sheet.open(`<div class="sh-h"><h3>🤝 Settlement</h3>${closeBtn()}</div><p><b>${esc(member(e.by).name)}</b> paid <b>${esc(member(to).name)}</b></p><div class="tv">${fmtMoney(e.a, e.c)}</div>
      <p class="mut small">${fmtDay(e.d)} · ${e.pm ? esc(PayMode.short(e.pm)) + (e.pm.ref ? ' · ref ' + esc(e.pm.ref) : '') : 'Mode not set'}</p>
      ${e.by !== 'kitty' ? `<button class="btn ghost full" id="sd-pm">🧾 ${e.pm ? 'Change' : 'Add'} mode of payment</button>` : ''}
      <button class="btn danger ghost full" id="sd-del">${ic('trash', 18)} Undo settlement</button>`, { onMount: (b) => { wireClose(b);
      $('#sd-del', b).onclick = async () => { if (await ask('Undo this settlement?', '', { ok: 'Undo', danger: true })) { del('e', e.id); Sheet.close(); } };
      const pb = $('#sd-pm', b); if (pb) pb.onclick = async () => { Sheet.close(); const r = await PayMode.ask('🧾 How was it paid?', `${esc(member(e.by).name)} → ${esc(member(to).name)} · ${fmtMoney(e.a, e.c)}`, { by: e.by, c: e.c, preset: e.pm }); if (r) { const rec = { ...T().expenses[e.id], pm: r.pm, pw: r.pw }; if (!r.pm) delete rec.pm; put('e', rec); toast('Saved'); } }; } });
  }
};
