/* Safar — toolkit sheets, group, trips, settings, setup wizard */
const NOTES = { VND: [1e3, 2e3, 5e3, 1e4, 2e4, 5e4, 1e5, 2e5, 5e5], THB: [20, 50, 100, 500, 1000], USD: [1, 5, 10, 20, 50, 100], EUR: [5, 10, 20, 50, 100, 200],
  AED: [5, 10, 20, 50, 100, 200, 500], SGD: [2, 5, 10, 50, 100], MYR: [1, 5, 10, 20, 50, 100], IDR: [2e3, 5e3, 1e4, 2e4, 5e4, 1e5], JPY: [1000, 2000, 5000, 10000],
  GBP: [5, 10, 20, 50], KHR: [1e3, 5e3, 1e4, 2e4, 5e4], LAK: [1e3, 5e3, 1e4, 5e4, 1e5], NPR: [10, 20, 50, 100, 500, 1000], LKR: [20, 50, 100, 500, 1000, 5000],
  INR: [10, 20, 50, 100, 200, 500, 1000, 2000, 5000] };
function notesFor(c) {
  if (NOTES[c]) return NOTES[c];
  const r = rateOf(c, 'INR') || 1; const out = [];
  for (let k = -2; k < 10; k++) for (const b of [1, 2, 5]) { const v = b * 10 ** k; const inr = v / r; if (inr >= 10 && inr <= 20000) out.push(v); }
  return out.slice(0, 9);
}

const Tools = {
  /* ---------- currency converter ---------- */
  converter() {
    const t = T(), m = t.meta, H = m.home; let from = m.local && m.local !== H ? m.local : 'USD', to = H;
    let amt = from === 'VND' ? 100000 : 100;
    Sheet.open(`<div class="sh-h"><h3>💱 Currency</h3>${closeBtn()}</div>
      <div class="conv">
        <div class="cv-row"><input id="cv-a" inputmode="decimal" value="${amt}" autocomplete="off"><select id="cv-f">${curOptions(from)}</select></div>
        <button class="swap" id="cv-sw">${ic('swap', 20)}</button>
        <div class="cv-row out"><div id="cv-out">0</div><select id="cv-t">${curOptions(to)}</select></div>
        <div class="cv-rate" id="cv-rate"></div>
      </div>
      <div class="chips hscroll" id="cv-quick"></div>
      <div class="sec-h"><h3>Cheat sheet</h3><small class="mut" id="cv-csl"></small></div>
      <div class="card cheat" id="cv-cheat"></div>
      <div class="sec-h"><h3>My exchange rate</h3></div>
      <div class="card"><small class="mut">Got a different rate at the money changer / forex card? Set it — new expenses will use it.</small>
        <div class="row gap mt"><span class="nowrap">1 ${H} =</span><input id="cv-cr" inputmode="decimal" class="grow"><select id="cv-crc" class="w40">${curOptions(m.local && m.local !== H ? m.local : 'USD')}</select></div>
        <div class="row gap mt"><button class="btn ghost grow" id="cv-reset">Use live rate</button><button class="btn pri grow" id="cv-save">Save my rate</button></div></div>
      <button class="btn ghost full" id="cv-ref">${ic('refresh', 18)} Refresh live rates</button>
      <p class="mut small center" id="cv-upd"></p>`,
    { full: true, onMount: (b) => {
      wireClose(b);
      const calc = () => {
        amt = parseAmt($('#cv-a', b).value); const out = convert(amt, from, to, H);
        $('#cv-out', b).textContent = out == null ? '—' : fmtMoney(out, to, ZERO_DEC.includes(to) ? 0 : 2);
        const one = convert(1, from, to, H), back = convert(1, to, from, H);
        $('#cv-rate', b).innerHTML = one == null ? 'No rate' : `1 ${from} = ${fmtNum(one, one < 0.01 ? 6 : 4)} ${to} · 1 ${to} = ${fmtNum(back, back < 0.01 ? 6 : 2)} ${from} <span class="tag">${rateSrc(from === H ? to : from, H)}</span>`;
        const base = from === H ? to : from; const other = base === from ? to : from;
        $('#cv-quick', b).innerHTML = notesFor(from).map((v) => `<button class="chip" data-v="${v}">${fmtShort(v, from)}</button>`).join('');
        $('#cv-csl', b).textContent = `${base} → ${other}`;
        $('#cv-cheat', b).innerHTML = notesFor(base).map((v) => `<div><b>${fmtMoney(v, base)}</b><span>${fmtMoney(convert(v, base, other, H), other)}</span></div>`).join('');
        const crc = $('#cv-crc', b).value; $('#cv-cr', b).placeholder = fmtNum(rateOf(crc, H) || 0, 4); $('#cv-cr', b).value = S.custom[H + '>' + crc] || '';
        const rr = S.rates[H]; $('#cv-upd', b).textContent = rr ? `Live rates updated ${ago(rr.ts)} · ${rr.src}` : 'Approximate offline rates — refresh when online';
      };
      $('#cv-a', b).addEventListener('input', calc);
      $('#cv-f', b).onchange = (e) => { from = e.target.value; calc(); };
      $('#cv-t', b).onchange = (e) => { to = e.target.value; calc(); };
      $('#cv-crc', b).onchange = calc;
      $('#cv-sw', b).onclick = () => { [from, to] = [to, from]; $('#cv-f', b).value = from; $('#cv-t', b).value = to; const o = convert(amt, to, from, H); calc(); vibrate(); };
      $('#cv-quick', b).onclick = (e) => { const c = e.target.closest('[data-v]'); if (c) { $('#cv-a', b).value = c.dataset.v; calc(); } };
      $('#cv-save', b).onclick = () => { const v = parseAmt($('#cv-cr', b).value); const c = $('#cv-crc', b).value; if (!(v > 0)) return toast('Enter a rate'); S.custom[H + '>' + c] = v; save(); calc(); toast(`Saved: 1 ${H} = ${v} ${c}`); };
      $('#cv-reset', b).onclick = () => { delete S.custom[H + '>' + $('#cv-crc', b).value]; save(); calc(); toast('Using live rate'); };
      $('#cv-ref', b).onclick = async () => { toast('Refreshing…'); const ok = await fetchRates(H); calc(); toast(ok ? '✓ Rates updated' : 'Offline — using saved rates'); };
      calc(); if (!S.rates[H] || now() - S.rates[H].ts > 3600e3) fetchRates(H).then(calc);
    } });
  },

  /* ---------- packing ---------- */
  packing() {
    const t = T(); let addCat = t.packing[0]?.cat || '🎒 Misc';
    const draw = (b) => {
      const cats = [...new Set(t.packing.map((x) => x.cat))]; const dn = t.packing.filter((x) => x.done).length;
      $('#pk-body', b).innerHTML = `<div class="pk-top"><b>${dn}/${t.packing.length}</b> packed<div class="bar"><i style="width:${t.packing.length ? (dn / t.packing.length) * 100 : 0}%"></i></div></div>` +
        cats.map((c) => { const l = t.packing.filter((x) => x.cat === c); return `<div class="pk-cat"><div class="pk-h">${esc(c)} <small class="mut">${l.filter((x) => x.done).length}/${l.length}</small></div>${l.map((x) => `<div class="pk ${x.done ? 'on' : ''}" data-id="${x.id}"><span class="tog">${x.done ? ic('check', 15) : ''}</span><span class="grow">${esc(x.text)}</span><button class="x" data-x="${x.id}">${ic('x', 14)}</button></div>`).join('')}</div>`; }).join('');
      $('#pk-cat', b).innerHTML = cats.concat(cats.includes('🎒 Misc') ? [] : ['🎒 Misc']).map((c) => `<option ${c === addCat ? 'selected' : ''}>${esc(c)}</option>`).join('');
    };
    Sheet.open(`<div class="sh-h"><h3>🧳 Packing list</h3>${closeBtn()}</div><div id="pk-body"></div>
      <div class="card"><div class="row gap"><input id="pk-new" class="grow" placeholder="Add item…"><select id="pk-cat" class="w40"></select></div><div class="row gap mt"><button class="btn ghost grow" id="pk-reset">Uncheck all</button><button class="btn pri grow" id="pk-add">${ic('plus', 16)} Add</button></div></div>`,
    { full: true, onMount: (b) => {
      wireClose(b); draw(b);
      $('#pk-body', b).onclick = (e) => {
        const x = e.target.closest('[data-x]'); if (x) { t.packing = t.packing.filter((i) => i.id !== x.dataset.x); save(); draw(b); return; }
        const r = e.target.closest('.pk'); if (!r) return; const it = t.packing.find((i) => i.id === r.dataset.id); it.done = !it.done; save(); vibrate(8); draw(b); App.soon('home');
      };
      $('#pk-cat', b).onchange = (e) => (addCat = e.target.value);
      const add = () => { const v = $('#pk-new', b).value.trim(); if (!v) return; t.packing.push({ id: uid(6), cat: $('#pk-cat', b).value, text: v, done: false }); save(); $('#pk-new', b).value = ''; draw(b); };
      $('#pk-add', b).onclick = add; $('#pk-new', b).addEventListener('keydown', (e) => e.key === 'Enter' && add());
      $('#pk-reset', b).onclick = async () => { if (await ask('Uncheck all items?', 'Useful for packing on the way back.', { ok: 'Uncheck' })) { t.packing.forEach((i) => (i.done = false)); save(); draw(b); } };
    } });
  },

  /* ---------- SOS & emergency ---------- */
  sos() {
    const t = T(), cc = t.meta.cc; const em = D.EMERGENCY[cc] || [['🆘', 'Emergency', '112']]; const emb = D.EMBASSY[cc] || [];
    const draw = (b) => {
      $('#sos-ct', b).innerHTML = (t.contacts.length ? t.contacts.map((c) => `<div class="ct"><div class="grow"><b>${esc(c.name)}</b><small class="mut">${esc(c.phone)}</small></div><button class="ib sm ok" data-act="call" data-n="${esc(c.phone)}">📞</button><button class="ib sm" data-del="${c.id}">${ic('trash', 15)}</button></div>`).join('') : '<p class="mut small">Add your hotel, guide, driver, family…</p>');
    };
    Sheet.open(`<div class="sh-h"><h3>🆘 Emergency</h3>${closeBtn()}</div>
      <button class="btn danger full big" id="sos-share">📍 Share my location (WhatsApp)</button>
      ${t.code ? `<button class="btn ghost full" id="sos-grp">🚨 Alert my group with my location</button>` : ''}
      <div class="sec-h"><h3>Local emergency ${D.COUNTRY[cc] ? '— ' + D.COUNTRY[cc][0] : ''}</h3></div>
      <div class="em-grid">${em.map(([e, n, num]) => `<button class="em" data-act="call" data-n="${num}"><span>${e}</span><b>${num}</b><small>${n}</small></button>`).join('')}</div>
      ${emb.length ? `<div class="sec-h"><h3>🇮🇳 Indian Embassy</h3></div>` + emb.map((x) => `<div class="card emb"><b>${esc(x.name)}</b><small class="mut">${esc(x.addr)}</small>
        ${x.phones.map(([l, p]) => `<div class="ct"><div class="grow"><small>${esc(l)}</small><b>${p}</b></div><button class="ib sm ok" data-act="call" data-n="${p}">📞</button>${l.includes('WhatsApp') ? `<button class="ib sm" data-act="ext" data-url="https://wa.me/${p.replace(/\D/g, '')}">💬</button>` : ''}</div>`).join('')}
        <button class="btn ghost sm" data-act="ext" data-url="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.q)}">🗺️ Open in Maps</button></div>`).join('') : `<p class="mut small">Tip: save your country's embassy number below.</p>`}
      <div class="sec-h"><h3>My contacts</h3></div><div class="card" id="sos-ct"></div>
      <div class="card"><div class="row gap"><input id="sos-n" class="grow" placeholder="Name (e.g. Hotel)"><input id="sos-p" class="w40" inputmode="tel" placeholder="Phone"></div><button class="btn pri full mt" id="sos-add">${ic('plus', 16)} Save contact</button></div>`,
    { full: true, onMount: (b) => {
      wireClose(b); draw(b);
      $('#sos-share', b).onclick = async () => { toast('Getting location…'); const p = Geo.pos && now() - Geo.pos.ts < 60e3 ? Geo.pos : await Geo.once(); if (!p) return toast('📍 Location not available');
        shareText(`🆘 I need help. My live location: ${mapsLink(p.lat, p.lng)} (±${p.acc} m)\n— ${S.profile.name || ''} via Safar`); };
      const g = $('#sos-grp', b); if (g) g.onclick = async () => { const p = Geo.pos || await Geo.once(); Sync.ping('help', 'needs help', p ? { lat: p.lat, lng: p.lng } : {}); toast('🚨 Alert sent to group'); };
      $('#sos-ct', b).onclick = (e) => { const d = e.target.closest('[data-del]'); if (d) { t.contacts = t.contacts.filter((c) => c.id !== d.dataset.del); save(); draw(b); } };
      $('#sos-add', b).onclick = () => { const n = $('#sos-n', b).value.trim(), p = $('#sos-p', b).value.trim(); if (!n || !p) return toast('Name & phone needed'); t.contacts.push({ id: uid(6), name: n, phone: p }); save(); $('#sos-n', b).value = $('#sos-p', b).value = ''; draw(b); };
    } });
  },

  /* ---------- bookings & docs: refs stay on this phone, price + split go to Money (shared) ---------- */
  docs() {
    const t = T(), H = t.meta.home;
    const guess = (s) => (/flight|pnr|air|ticket/i.test(s) ? 'flight' : /hotel|stay|room/i.test(s) ? 'hotel' : /visa/i.test(s) ? 'visa' : /insur|policy/i.test(s) ? 'ins' : /train|bus/i.test(s) ? 'train' : /wi-?fi/i.test(s) ? 'wifi' : /passport/i.test(s) ? 'id' : 'other');
    t.docs.forEach((d) => { if (!d.type) d.type = guess(d.title || ''); }); Bookings.publishAll(t);
    const linkOf = (d) => (d.eid && t.expenses[d.eid] && !t.expenses[d.eid].del ? t.expenses[d.eid] : null);
    const BT = (k) => D.BOOK_TYPES[k] || D.BOOK_TYPES.other;
    const costLine = (e) => { const n = Object.keys(shares(e)).length;
      return `<small class="bk-m">💰 <b>${fmtMoney(e.a, e.c)}</b>${e.c !== H ? ` ≈ ${fmtMoney(expHome(e), H)}` : ''} · ${esc(e.by === t.meId ? 'You' : e.by === 'kitty' ? 'Kitty' : member(e.by).name.split(' ')[0])} paid · ${n > 1 ? `split ${n} ways` : 'personal'}</small>`; };
    const when = (d) => (d.d ? `<small class="mut">${fmtDay(d.d)}${d.tm ? ' · ' + d.tm : ''}${d.d2 ? ` → ${fmtDay(d.d2)}${d.tm2 ? ' · ' + d.tm2 : ''}` : ''}</small>` : '');
    const draw = async (b) => {
      const all = Bookings.all(t), mineList = all.filter((x) => x.mine), others = all.filter((x) => !x.mine);
      const ex = all.map(linkOf).filter(Boolean);
      const tot = ex.reduce((s, e) => s + expHome(e), 0), my = ex.reduce((s, e) => s + (shares(e)[t.meId] || 0), 0);
      $('#dc-sum', b).innerHTML = ex.length ? `<div><small>Bookings total</small><b>${fmtMoney(tot, H)}</b></div><div><small>My share</small><b>${fmtMoney(my, H)}</b></div><button class="link" id="dc-money">Money ${ic('chevR', 16)}</button>` : '';
      $('#dc-sum', b).style.display = ex.length ? '' : 'none';
      const unlocked = Vault.unlocked();
      const ref = (d) => (d.val ? (Vault.locked() && !unlocked && !d.sh ? `<small class="bk-ref">🔒 •••••• <span class="link">tap to unlock</span></small>` : `<small class="bk-ref">${d.sh ? '👥' : '🔒'} ${esc(d.val)}</small>`) : '');
      const nf = {}; for (const d of mineList) nf[d.id] = (await Vault.count(t, d.id)) || 0;
      $('#dc-list', b).innerHTML = (mineList.length ? mineList.map((d) => { const e = linkOf(d);
        return `<div class="bkr" data-bk="${d.id}"><span class="bk-ic">${BT(d.type)[0]}</span><div class="grow"><b>${esc(d.title)}</b>${when(d)}
          ${ref(d)}${nf[d.id] ? `<small class="bk-add">📎 ${nf[d.id]} file${nf[d.id] > 1 ? 's' : ''}</small>` : ''}${e ? costLine(e) : ['wifi', 'id', 'sim'].includes(d.type) ? '' : '<small class="bk-add">＋ Add price & split</small>'}</div>
          ${d.val && (!Vault.locked() || unlocked || d.sh) ? `<button class="ib sm" data-act="copy" data-v="${esc(d.val)}">${ic('copy', 16)}</button>` : ''}</div>`; }).join('')
        : '<p class="mut small center">No bookings yet — add flight tickets, hotel, visa, Wi-Fi…</p>') +
        (others.length ? `<div class="pk-h mt">From the group</div>` + others.map((x) => { const e = linkOf(x); return `<div class="bkr" data-ob="${x.id}"><span class="bk-ic">${BT(x.type)[0]}</span><div class="grow"><b>${esc(x.title)}</b>${when(x)}<small class="mut">by ${esc(member(x.by).name.split(' ')[0])}</small>${x.val ? `<small class="bk-ref">👥 ${esc(x.val)}</small>` : ''}${e ? costLine(e) : ''}</div>${x.val ? `<button class="ib sm" data-act="copy" data-v="${esc(x.val)}">${ic('copy', 16)}</button>` : ''}</div>`; }).join('') : '');
    };
    Sheet.open(`<div class="sh-h"><h3>📄 Bookings & docs</h3>${closeBtn()}</div>
      <p class="mut small">Ticket price + who paid → split automatically in Money. Dates show in your plan. 🔒 PNR, numbers & files stay only on this phone.</p>
      <div class="card bk-sum" id="dc-sum"></div>
      <div class="card" id="dc-list"></div>
      <div class="sec-h"><h3>Add</h3><button class="link" id="dc-lock">${Vault.locked() ? '🔒 Lock settings' : '🔒 Set PIN lock'}</button></div>
      <div class="chips wrap" id="dc-add">${Object.entries(D.BOOK_TYPES).map(([k, [e, n]]) => `<button class="chip" data-t="${k}">${e} ${n}</button>`).join('')}</div>`,
    { full: true, onMount: (b, entry) => {
      wireClose(b); draw(b);
      const off = () => draw(b); listeners.add(off); entry.onClose = () => listeners.delete(off);
      $('#dc-sum', b).onclick = (e) => { if (e.target.closest('#dc-money')) { Sheet.closeAll(); App.moneyTab = 'list'; App.tab('money'); } };
      $('#dc-lock', b).onclick = () => Vault.settings(() => draw(b));
      $('#dc-add', b).onclick = (e) => { const c = e.target.closest('[data-t]'); if (c) Forms.booking({ type: c.dataset.t }, () => draw(b)); };
      $('#dc-list', b).onclick = async (e) => { if (e.target.closest('[data-act]')) return;
        const r = e.target.closest('[data-bk]'); if (r) { const d = t.docs.find((x) => x.id === r.dataset.bk); if (!d) return; if (Vault.locked() && !Vault.unlocked() && !(await Vault.unlock())) return; Forms.booking(d, () => draw(b)); return; }
        const x = e.target.closest('[data-ob]'); if (x) Bookings.detail(x.dataset.ob); };
    } });
  },

  /* ---------- phrases ---------- */
  phrases() {
    const t = T(); const P = D.PHRASES[t.meta.cc]; const lang = P?.lang || 'en-US';
    const draw = (b) => {
      const all = (P ? P.list : []).map((x) => [...x, false]).concat(t.phr.map((x) => [x.en, x.loc, x.pr || '', x.id]));
      $('#ph-list', b).innerHTML = all.length ? all.map(([en, loc, pr, cid]) => `<div class="phr"><div class="grow"><small class="mut">${esc(en)}</small><b>${esc(loc)}</b>${pr ? `<i>${esc(pr)}</i>` : ''}</div>
        <button class="ib sm" data-act="speak" data-txt="${esc(loc)}" data-lang="${lang}">${ic('speaker', 17)}</button>${cid ? `<button class="ib sm" data-del="${cid}">${ic('trash', 14)}</button>` : ''}</div>`).join('') : '<p class="mut small center">No built-in phrases for this country — add your own below.</p>';
    };
    Sheet.open(`<div class="sh-h"><h3>🗣️ ${P ? P.name : 'Phrases'}</h3>${closeBtn()}</div><p class="mut small">Tap 🔊 to play it out loud for the shopkeeper / driver.</p><div class="card" id="ph-list"></div>
      <div class="card"><input id="ph-en" placeholder="English"><input id="ph-loc" class="mt" placeholder="Local language"><button class="btn pri full mt" id="ph-add">${ic('plus', 16)} Add phrase</button></div>`,
    { full: true, onMount: (b) => {
      wireClose(b); draw(b);
      $('#ph-list', b).onclick = (e) => { const d = e.target.closest('[data-del]'); if (d) { t.phr = t.phr.filter((x) => x.id !== d.dataset.del); save(); draw(b); } };
      $('#ph-add', b).onclick = () => { const en = $('#ph-en', b).value.trim(), loc = $('#ph-loc', b).value.trim(); if (!en || !loc) return toast('Fill both'); t.phr.push({ id: uid(6), en, loc }); save(); $('#ph-en', b).value = $('#ph-loc', b).value = ''; draw(b); };
    } });
  },

  /* ---------- food guide ---------- */
  food() {
    const t = T(), F = D.FOOD[t.meta.cc] || D.FOOD.VN; let veg = false; const H = t.meta.home, L = t.meta.local || 'VND';
    const rng = (r) => { const [a, b] = r.split('–').map(parseAmt); const c = (v) => convert(v, 'VND', H); return c(a) != null && L === 'VND' ? ` <small class="mut">≈ ${fmtMoney(c(a), H)}–${fmtMoney(c(b), H)}</small>` : ''; };
    const draw = (b) => { $('#fd-d', b).innerHTML = F.dishes.filter((x) => !veg || x[3] === 'veg').map(([e, n, d, k, p]) => `<div class="phr"><span class="big-e">${e}</span><div class="grow"><b>${esc(n)}</b>${k === 'veg' ? ' <span class="tag veg">veg</span>' : ''}<small class="mut">${esc(d)}</small><small>₫${p}${rng(p)}</small></div><button class="ib sm" data-act="speak" data-txt="${esc(n)}" data-lang="vi-VN">${ic('speaker', 16)}</button></div>`).join(''); };
    Sheet.open(`<div class="sh-h"><h3>🍜 Food guide</h3>${closeBtn()}</div>
      <div class="sec-h"><h3>Say it</h3><small class="mut">tap 🔊 to play</small></div>
      <div class="card">${F.say.map(([en, vi, pr]) => `<div class="phr"><div class="grow"><small class="mut">${esc(en)}</small><b>${esc(vi)}</b><i>${esc(pr)}</i></div><button class="ib sm" data-act="speak" data-txt="${esc(vi.replace(/\s*\(.*\)/, ''))}" data-lang="vi-VN">${ic('speaker', 17)}</button></div>`).join('')}</div>
      <div class="sec-h"><h3>What to eat</h3><button class="chip sm" id="fd-veg">🥬 Veg only</button></div>
      <div class="card" id="fd-d"></div>
      <div class="card">${F.tips.map((x) => `<p class="small">• ${esc(x)}</p>`).join('')}<small class="mut">Prices: rough 2026 street → restaurant range.</small></div>`,
    { full: true, onMount: (b) => { wireClose(b); draw(b); $('#fd-veg', b).onclick = (e) => { veg = !veg; e.target.classList.toggle('on', veg); draw(b); }; } });
  },

  /* ---------- weather & time ---------- */
  weather() {
    const t = T(), m = t.meta;
    Sheet.open(`<div class="sh-h"><h3>🌤️ Weather & time</h3>${closeBtn()}</div>
      <div class="clocks"><div class="card"><small>🇮🇳 India (IST)</small><b id="wc-a">${timeIn('Asia/Kolkata')}</b></div><div class="card"><small>${D.CUR[m.local]?.[1] || '🌍'} ${esc(m.dest || 'Destination')}</small><b id="wc-b">${m.tz ? timeIn(m.tz) : '--'}</b></div></div>
      ${m.tz ? `<p class="center mut small">${esc(m.dest || 'Destination')} is ${tzDiffText(m.tz)}</p>` : ''}
      <div id="wx-body"><p class="mut center">Loading forecast…</p></div>`,
    { full: true, onMount: async (b, entry) => {
      wireClose(b); const iv = setInterval(() => { const a = $('#wc-a', b), c = $('#wc-b', b); if (!a) return clearInterval(iv); a.textContent = timeIn('Asia/Kolkata'); if (m.tz) c.textContent = timeIn(m.tz); }, 15e3);
      if (m.lat == null) { $('#wx-body', b).innerHTML = '<p class="mut center">Set a destination in trip details to see weather.</p>'; return; }
      const w = await weather(m.lat, m.lng); if (!w || !w.daily) { $('#wx-body', b).innerHTML = '<p class="mut center">Weather unavailable offline.</p>'; return; }
      const c = w.current, x = D.WX[c.weather_code] || ['🌡️', ''];
      $('#wx-body', b).innerHTML = `<div class="wx-now card"><span class="wx-e">${x[0]}</span><div><b>${Math.round(c.temperature_2m)}°C</b><small>${x[1]} · feels ${Math.round(c.apparent_temperature)}° · 💧${c.relative_humidity_2m}% · 💨${Math.round(c.wind_speed_10m)} km/h</small></div></div>
        <div class="card">${w.daily.time.map((d, i) => { const y = D.WX[w.daily.weather_code[i]] || ['🌡️', '']; return `<div class="wx-d"><span class="w30">${i ? fmtDay(d, { weekday: 'short' }) : 'Today'}</span><span>${y[0]}</span><small class="mut grow">${y[1]}${w.daily.precipitation_probability_max?.[i] ? ' · ☔' + w.daily.precipitation_probability_max[i] + '%' : ''}</small><b>${Math.round(w.daily.temperature_2m_max[i])}°</b><small class="mut">${Math.round(w.daily.temperature_2m_min[i])}°</small></div>`; }).join('')}</div>
        <p class="mut small center">Forecast for ${esc(m.dest || 'destination')} · Open-Meteo</p>`;
    } });
  },

  /* ---------- quick split ---------- */
  quickSplit() {
    const t = T(), m = t.meta; let n = Math.max(2, people(t).length), tip = 0, c = m.local || m.home;
    Sheet.open(`<div class="sh-h"><h3>🧮 Quick split</h3>${closeBtn()}</div>
      <div class="amt-box"><input id="qs-a" inputmode="decimal" placeholder="Bill amount"><select id="qs-c">${curOptions(c)}</select></div>
      <div class="fl">People<div class="stepper"><button id="qs-m">−</button><b id="qs-n">${n}</b><button id="qs-p">+</button></div></div>
      <div class="fl">Tip<div class="seg" id="qs-t">${[0, 5, 10, 15].map((v) => `<button data-v="${v}" class="${v === tip ? 'on' : ''}">${v}%</button>`).join('')}</div></div>
      <div class="qs-out card" id="qs-o"></div>
      <button class="btn ghost full" id="qs-save">Save as trip expense →</button>`,
    { onMount: (b) => {
      wireClose(b);
      const calc = () => { const a = parseAmt($('#qs-a', b).value); const tot = a * (1 + tip / 100); const per = tot / n; const hp = convert(per, c, m.home);
        $('#qs-o', b).innerHTML = `<small class="mut">Each person pays</small><div class="tv">${fmtMoney(per, c)}</div>${c !== m.home && hp != null ? `<small>≈ ${fmtMoney(hp, m.home)}</small>` : ''}<small class="mut">Total with tip ${fmtMoney(tot, c)}</small>`; };
      $('#qs-a', b).addEventListener('input', calc); $('#qs-c', b).onchange = (e) => { c = e.target.value; calc(); };
      $('#qs-m', b).onclick = () => { n = Math.max(1, n - 1); $('#qs-n', b).textContent = n; calc(); }; $('#qs-p', b).onclick = () => { n++; $('#qs-n', b).textContent = n; calc(); };
      $('#qs-t', b).onclick = (e) => { const x = e.target.closest('[data-v]'); if (!x) return; tip = +x.dataset.v; $$('#qs-t button', b).forEach((y) => y.classList.toggle('on', y === x)); calc(); };
      $('#qs-save', b).onclick = () => { const a = parseAmt($('#qs-a', b).value) * (1 + tip / 100); Sheet.close(); Forms.expense(null, { a: a ? round2(a) : '', c }); };
      calc(); setTimeout(() => $('#qs-a', b).focus(), 300);
    } });
  },

  /* ---------- group & live location ---------- */
  group() {
    const t = T();
    if (!t.code) {
      Sheet.open(`<div class="sh-h"><h3>👥 Travel together</h3>${closeBtn()}</div>
        <div class="grp-hero"><div class="big-e">🛰️</div><b>Plan & split together</b><p class="mut small">Create a group for this trip and share the code. Everyone who joins sees the same itinerary, done/pending status and expenses${D.LIVE_SHARE ? " — and each other's live location" : ''}. Data is end-to-end encrypted with the trip code.</p></div>
        <button class="btn pri full big" id="g-new">✨ Create group code</button>
        <button class="btn ghost full" id="g-join">I have a friend's code</button>
        <div class="sec-h"><h3>People in this trip</h3></div>
        <div class="card">${people(t).map((m) => `<div class="bal"><span class="av" style="--c:${m.color}">${esc(initials(m.name))}</span><b class="grow">${esc(m.name)}${m.id === t.meId ? ' (you)' : ''}</b></div>`).join('')}<button class="btn ghost full" data-act="addPerson">${ic('plus', 16)} Add person (for expense split)</button></div>`,
      { onMount: (b) => {
        wireClose(b);
        $('#g-new', b).onclick = async () => { t.code = tripCode(); save(); await Sync.start(); Sheet.close(); this.group(); toast('✨ Group created — share the code'); };
        $('#g-join', b).onclick = () => { Sheet.close(); this.join(); };
      } });
      return;
    }
    const draw = (b) => {
      const mem = people(t);
      const pend = Sync.pending(t), st = Sync.status, on = Sync.online(), pl = (n) => `${n} change${n > 1 ? 's' : ''}`;
      const head = st === 'live' ? (pend ? `⏫ Sending ${pl(pend)}…` : '☁️ Everything synced') : pend ? `⏳ ${pl(pend)} saved on this phone` : st === 'connecting' ? '🔄 Connecting…' : '📴 No internet';
      const sub = st === 'live' ? `${on}/${Sync.clients.length} servers · last sync ${t.lastSync ? ago(t.lastSync) : 'now'}` : `Keep using the app — it syncs by itself when internet is back${t.lastSync ? ' · last sync ' + ago(t.lastSync) : ''}`;
      $('#g-sync', b).className = 'card sync-card s-' + st + (pend ? ' pend' : '');
      $('#g-sync', b).innerHTML = `<div class="grow"><b>${head}</b><small class="mut">${sub}</small></div><button class="btn sm ghost" id="g-now">${ic('refresh', 16)} Sync</button>`;
      const sm = t.sharing === true ? 'live' : t.sharing || ''; $$('#g-share button', b).forEach((x) => x.classList.toggle('on', x.dataset.m === sm));
      const shs = $('#g-shs', b); if (shs) shs.textContent = sm === 'saver' ? 'Updates every few minutes — easy on battery. Stops by itself after 12 h.' : sm === 'live' ? 'Updates every few seconds while the app is open — uses more battery. Stops after 12 h.' : 'Nobody sees where you are.';
      $('#g-mem', b).innerHTML = mem.map((m) => { const l = t.locs[m.id]; const me = m.id === t.meId; const fresh = l && !l.off && now() - l.ts < 5 * 60e3;
        const st = m.manual ? 'added manually (no app)' : !D.LIVE_SHARE ? (me ? (t.lastSync ? '☁️ synced ' + ago(t.lastSync) : 'not synced yet') : t.syncs?.[m.id] ? '☁️ synced ' + ago(t.syncs[m.id]) : 'in group') : !l || l.off ? 'not sharing location' : `${fresh ? '🟢 live' : '📡 ' + ago(l.ts)}${!me && Geo.pos && l.lat != null ? ' · ' + fmtDist(dist(Geo.pos, l)) + ' away' : ''}`;
        return `<div class="bal"><span class="av" style="--c:${m.color}">${esc(initials(m.name))}${fresh ? '<i></i>' : ''}</span><div class="grow"><b>${esc(m.name)}${me ? ' (you)' : ''}</b><small class="mut">${st}</small></div>
          ${D.LIVE_SHARE && !me && l && !l.off && l.lat != null ? `<button class="btn sm pri" data-find="${m.id}">Find</button>` : ''}${m.manual ? `<button class="ib sm" data-rm="${m.id}">${ic('trash', 15)}</button>` : ''}</div>`; }).join('');
    };
    const invite = () => `🧳 Join my trip "${t.meta.name}" on Safar!\n\n1️⃣ Open the Safar app → "Join friend's trip"\n2️⃣ Enter code: *${t.code}*\n\nWe'll see the same plan & expenses${D.LIVE_SHARE ? ' & each other live on the map 📍' : ' 📋'}${D.APP_URL ? '\n\nApp: ' + D.APP_URL + '#join=' + t.code : ''}`;
    Sheet.open(`<div class="sh-h"><h3>👥 Group</h3>${closeBtn()}</div>
      <div class="code-card"><small>TRIP CODE</small><div class="code">${t.code}</div><div id="g-qr" class="qr"></div>
        <div class="row gap"><button class="btn ghost grow" id="g-copy">${ic('copy', 16)} Copy</button><button class="btn pri grow" id="g-inv">${ic('share', 16)} Invite</button></div></div>
      <div class="card sync-card" id="g-sync"></div>
      <p class="mut small">📴 Works without internet: keep adding places, expenses, bookings. Each phone sends & gets the updates whenever it gets internet — nobody needs to be online together.</p>
      ${D.LIVE_SHARE ? `<div class="fl">📡 Share my location with the group<div class="seg" id="g-share">${[['', 'Off'], ['saver', '🔋 Saver'], ['live', '📍 Live']].map(([k, l]) => `<button data-m="${k}">${l}</button>`).join('')}</div><small class="mut" id="g-shs"></small></div>` : ''}
      <div class="grid3">
        <button class="act" id="g-ping"><span>👋</span>Ping group</button>
        <button class="act" id="g-meet"><span>🚩</span>Meet here</button>
        <button class="act" id="g-help"><span>🆘</span>Need help</button></div>
      <div class="grid3"><button class="act" data-act="headStart"><span>🙋</span>Headcount</button><button class="act" data-act="board"><span>📌</span>Board</button><button class="act" data-act="tool" data-k="docs"><span>📄</span>Bookings</button></div>
      <div class="sec-h"><h3>Members</h3></div><div class="card" id="g-mem"></div>
      <button class="btn ghost full" data-act="addPerson">${ic('plus', 16)} Add person without app</button>
      <button class="btn ghost full danger-t" id="g-leave">Leave group on this phone</button>`,
    { full: true, onMount: (b, entry) => {
      wireClose(b); draw(b);
      const off = () => draw(b); listeners.add(off); entry.onClose = () => listeners.delete(off);
      try { const q = qrcode(0, 'M'); q.addData(D.APP_URL ? D.APP_URL + '#join=' + t.code : 'SAFAR:' + t.code); q.make(); $('#g-qr', b).innerHTML = q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch (e) {}
      $('#g-copy', b).onclick = async () => { await copyText(t.code); toast('Code copied ✓'); };
      $('#g-sync', b).onclick = (e) => { if (!e.target.closest('#g-now')) return;
        if (navigator.onLine === false) return toast('📴 No internet — it will sync automatically when it is back');
        toast('🔄 Syncing…', { ms: 1500 }); Sync.start(); };
      $('#g-inv', b).onclick = () => shareText(invite());
      if ($('#g-share', b)) $('#g-share', b).onclick = (e) => { const x = e.target.closest('[data-m]'); if (x) { this.toggleShare(x.dataset.m); draw(b); } };
      $('#g-ping', b).onclick = () => this.ping();
      $('#g-meet', b).onclick = () => this.setMeet();
      $('#g-help', b).onclick = async () => { const p = Geo.pos || await Geo.once(); Sync.ping('help', 'needs help', p ? { lat: p.lat, lng: p.lng } : {}); toast('🚨 Alert sent'); };
      $('#g-mem', b).onclick = async (e) => {
        const f = e.target.closest('[data-find]'); if (f) { Sheet.closeAll(); Act.findMember({ id: f.dataset.find }); return; }
        const r = e.target.closest('[data-rm]'); if (r) { const used = expenses(t).some((x) => x.by === r.dataset.rm || x.sp?.w?.[r.dataset.rm]); if (used) return toast('Used in expenses — can’t remove'); if (await ask('Remove person?', esc(member(r.dataset.rm).name), { ok: 'Remove', danger: true })) { del('m', r.dataset.rm); draw(b); } }
      };
      $('#g-leave', b).onclick = async () => { if (await ask('Leave group?', 'Stops syncing on this phone. Your local copy of the trip stays.', { ok: 'Leave', danger: true })) { if (t.sharing) Geo.stopSharing(); t.code = null; t.sharing = false; save(); Sync.stop(); Sheet.close(); emit('sync'); } };
    } });
  },
  async toggleShare(mode) {
    const t = T(); if (!t.code) return this.group();
    if (!D.LIVE_SHARE) { toast('Live location sharing is off for now'); return; }
    if (mode === undefined) mode = t.sharing ? '' : 'saver';
    t.sharing = mode || false; t.shareUntil = mode ? now() + 12 * 3600e3 : 0; save();
    if (t.sharing) { Geo.restart(); toast(mode === 'saver' ? '🔋 Sharing location (battery saver)' : '📍 Sharing live location'); const p = Geo.pos || await Geo.once(); if (p) Geo.publishMe(); else toast('📍 Allow location permission'); }
    else { Geo.stopSharing(); toast('Location sharing off'); }
    emit('sync');
  },
  ping() {
    const msgs = [['ping', '👋', "I'm here"], ['ping', '⏳', 'Running 10 min late'], ['ping', '🍜', 'Food break?'], ['ping', '🏨', 'Heading back to hotel'], ['ping', '📸', 'Come here, great spot!']];
    Sheet.open(`<div class="sh-h"><h3>👋 Ping group</h3>${closeBtn()}</div><div class="list card">${msgs.map(([k, e, m], i) => `<button class="li" data-i="${i}">${e}<span class="grow">${m}</span>${ic('chevR', 16)}</button>`).join('')}</div>
      <div class="row gap"><input id="pg-c" class="grow" placeholder="Custom message"><button class="btn pri" id="pg-s">Send</button></div>${D.LIVE_SHARE ? '<p class="mut small">Your location is attached so they can find you.</p>' : ''}`,
    { onMount: (b) => {
      wireClose(b);
      const send = async (txt) => { if (!T().code) { toast('Create a group first'); return; } const p = D.LIVE_SHARE ? Geo.pos || await Geo.once() : null; Sync.ping('ping', txt, p ? { lat: p.lat, lng: p.lng } : {}); Sheet.close(); toast('👋 Sent to group'); };
      b.querySelectorAll('[data-i]').forEach((x) => (x.onclick = () => send(msgs[+x.dataset.i][1] + ' ' + msgs[+x.dataset.i][2])));
      $('#pg-s', b).onclick = () => { const v = $('#pg-c', b).value.trim(); if (v) send(v); };
    } });
  },
  async setMeet() {
    const t = T(); const p = Geo.pos || await Geo.once(); if (!p) return toast('📍 Location needed');
    t.meet = { id: 'mp', lat: p.lat, lng: p.lng, label: 'Near ' + (S.profile.name || 'me'), by: t.meId, u: now() }; save(); Sync.push('mp', t.meet);
    Sync.ping('meet', 'meet here', { lat: p.lat, lng: p.lng }); Maps.refresh(); toast('🚩 Meet point set & shared');
  },
  addPerson(onAdd) {
    Sheet.open(`<div class="sh-h"><h3>Add person</h3>${closeBtn()}</div><p class="mut small">For friends who don't use the app — so you can split expenses with them. If they join later, they can pick their name.</p>
      <input id="ap-n" placeholder="Name"><button class="btn pri full mt" id="ap-s">${ic('plus', 16)} Add</button>`,
    { onMount: (b) => { wireClose(b); setTimeout(() => $('#ap-n', b).focus(), 300);
      const add = () => { const n = $('#ap-n', b).value.trim(); if (!n) return; const used = members().map((m) => m.color); const rec = put('m', { id: uid(8), name: n, color: D.COLORS.find((c) => !used.includes(c)) || D.COLORS[members().length % D.COLORS.length], manual: true }); Sheet.close(); toast(`👤 ${esc(n)} added`); if (typeof onAdd === 'function') onAdd(rec); };
      $('#ap-s', b).onclick = add; $('#ap-n', b).addEventListener('keydown', (e) => e.key === 'Enter' && add()); } });
  },
  join(prefill = '') {
    Sheet.open(`<div class="sh-h"><h3>🤝 Join a trip</h3>${closeBtn()}</div><p class="mut small">Ask your friend for the 12-letter trip code (Group → Copy).</p>
      <label class="fl">Your name<input id="jn-n" value="${esc(S.profile.name)}" placeholder="Your name"></label>
      <label class="fl">Trip code<input id="jn-c" class="code-in" value="${esc(prefill)}" placeholder="XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off"></label>
      <button class="btn pri full big" id="jn-go">Join trip →</button>`,
    { onMount: (b) => { wireClose(b);
      $('#jn-c', b).addEventListener('input', (e) => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12); e.target.value = v.match(/.{1,4}/g)?.join('-') || ''; });
      $('#jn-go', b).onclick = () => { const n = $('#jn-n', b).value.trim(), c = $('#jn-c', b).value.trim(); if (!n) return toast('Enter your name'); if (c.replace(/-/g, '').length !== 12) return toast('Code should be 12 letters');
        Sheet.closeAll(); Tools.doJoin(n, c); }; } });
  },
  doJoin(name, code) {
    S.profile.name = name; const t = makeTrip({ name: 'Joining trip…', dest: '', start: '', end: '', home: 'INR', u: 0 }, { code });
    t.packing = []; save(); if (Wizard.open) Wizard.close(); App.tab('home', true); App.boot();
    toast('🔗 Connecting to your group…', { ms: 4000 });
    setTimeout(() => this.claimCheck(t.id), 6000);
  },
  claimCheck(tid) {
    const t = S.trips[tid]; if (!t || S.active !== tid) return;
    if (!t.meta.u) { toast('Still waiting for trip data — check the code & internet', { ms: 5000 }); setTimeout(() => this.claimCheck(tid), 8000); return; }
    if (!t.packing.length) { t.packing = D.PACKING.flatMap(([cat, items]) => items.map((text) => ({ id: uid(6), cat, text, done: false }))); save(); }
    const man = members(t).filter((m) => m.manual);
    if (!man.length) return;
    Sheet.open(`<div class="sh-h"><h3>Are you one of these?</h3>${closeBtn()}</div><p class="mut small">Your friend already added some names for splitting. Pick yours so expenses match.</p>
      <div class="card list">${man.map((m) => `<button class="li" data-id="${m.id}"><span class="av sm" style="--c:${m.color}">${esc(initials(m.name))}</span><span class="grow">${esc(m.name)}</span>${ic('chevR', 16)}</button>`).join('')}</div>
      <button class="btn ghost full" data-close>I'm new — not in this list</button>`,
    { onMount: (b) => { wireClose(b); b.querySelectorAll('[data-id]').forEach((x) => (x.onclick = () => {
      const target = t.members[x.dataset.id], old = t.meId; t.meId = target.id;
      put('m', { ...target, manual: false, name: S.profile.name || target.name }); del('m', old); delete t.locs[old]; save(); Sheet.close(); toast(`👋 Welcome, ${esc(target.name)}!`); })); } });
  },

  /* ---------- trips ---------- */
  trips() {
    const list = Object.values(S.trips).sort((a, b) => (b.meta.start || '').localeCompare(a.meta.start || ''));
    Sheet.open(`<div class="sh-h"><h3>🧭 My trips</h3>${closeBtn()}</div>
      <div class="card list">${list.map((t) => { const d = tripDays(t.meta); return `<div class="li trip ${t.id === S.active ? 'on' : ''}" data-id="${t.id}"><span class="big-e">${D.CUR[t.meta.local]?.[1] || '🧳'}</span><span class="grow"><b>${esc(t.meta.name)}</b><small class="mut">${d.length ? fmtDay(d[0]) + ' – ' + fmtDay(d[d.length - 1]) : 'No dates'}${t.code ? ' · 👥 group' : ''}</small></span>${t.id === S.active ? ic('check', 18) : `<button class="ib sm" data-del="${t.id}">${ic('trash', 15)}</button>`}</div>`; }).join('')}</div>
      <div class="row gap"><button class="btn ghost grow" id="tr-join">🤝 Join with code</button><button class="btn pri grow" id="tr-new">${ic('plus', 16)} New trip</button></div>`,
    { onMount: (b) => { wireClose(b);
      b.querySelector('.list').onclick = async (e) => {
        const d = e.target.closest('[data-del]'); if (d) { e.stopPropagation(); const t = S.trips[d.dataset.del]; if (await ask('Delete trip?', `“${esc(t.meta.name)}” and all its data on this phone.`, { ok: 'Delete', danger: true })) { delete S.trips[d.dataset.del]; save(); Sheet.close(); this.trips(); } return; }
        const r = e.target.closest('[data-id]'); if (r && r.dataset.id !== S.active) { if (T()?.sharing) Geo.stopSharing(); S.active = r.dataset.id; save(); Sheet.close(); Maps.day = 'all'; App.planDay = 'all'; App.boot(); Maps.refresh(); Maps.fit(Maps.main, true); Maps.fit(Maps.mini, true); toast('Switched trip'); }
      };
      $('#tr-new', b).onclick = () => { Sheet.closeAll(); Wizard.start('new'); };
      $('#tr-join', b).onclick = () => { Sheet.close(); this.join(); };
    } });
  },
  tripEdit(focusBudget) {
    const t = T(), m = { ...t.meta };
    Sheet.open(`<div class="sh-h"><h3>✏️ Trip details</h3>${closeBtn()}</div>
      <label class="fl">Trip name<input id="te-n" value="${esc(m.name)}"></label>
      <label class="fl">Destination<input id="te-d" value="${esc(m.dest || '')}" placeholder="Search city" autocomplete="off"></label><div id="te-r" class="results"></div>
      <div class="row gap"><label class="fl grow">Start<input type="date" id="te-s" value="${m.start || ''}"></label><label class="fl grow">End<input type="date" id="te-e" value="${m.end || ''}"></label></div>
      <div class="row gap"><label class="fl grow">Home currency<select id="te-h">${curOptions(m.home)}</select></label><label class="fl grow">Local currency<select id="te-l">${curOptions(m.local || m.home)}</select></label></div>
      <label class="fl">Time zone<select id="te-z">${[...new Set([m.tz, ...Object.values(D.COUNTRY).map((c) => c[2]), deviceTz()].filter(Boolean))].sort().map((z) => `<option ${z === m.tz ? 'selected' : ''}>${z}</option>`).join('')}</select></label>
      <label class="fl">Total budget (${m.home})<input id="te-b" inputmode="decimal" value="${m.budget || ''}" placeholder="optional, e.g. 60000"></label>
      ${!Object.keys(t.places).length && m.cc === 'VN' ? `<button class="btn ghost full" id="te-sample">✨ Load ready Hanoi plan</button>` : ''}
      <button class="btn pri full big" id="te-save">Save</button>`,
    { full: true, onMount: (b) => { wireClose(b); if (focusBudget) setTimeout(() => $('#te-b', b).focus(), 350);
      let items = [];
      $('#te-d', b).addEventListener('input', debounce(async () => { const q = $('#te-d', b).value; items = (await searchPlaces(q)) || []; $('#te-r', b).innerHTML = items.slice(0, 6).map((r, i) => `<button class="res" data-i="${i}"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></button>`).join(''); }, 400));
      $('#te-r', b).onclick = (e) => { const x = e.target.closest('[data-i]'); if (!x) return; const r = items[+x.dataset.i]; const c = D.COUNTRY[r.cc];
        m.dest = r.name + (r.cc && D.COUNTRY[r.cc] ? ', ' + D.COUNTRY[r.cc][0] : ''); m.lat = r.lat; m.lng = r.lng; m.cc = r.cc; $('#te-d', b).value = m.dest; $('#te-r', b).innerHTML = '';
        if (c) { $('#te-l', b).value = c[1]; const z = $('#te-z', b); if (![...z.options].some((o) => o.value === c[2])) z.add(new Option(c[2], c[2])); z.value = c[2]; } };
      const sm = $('#te-sample', b); if (sm) sm.onclick = () => { loadSample(t); Sheet.close(); toast('✨ Hanoi plan loaded'); };
      $('#te-save', b).onclick = () => {
        const s = $('#te-s', b).value, e = $('#te-e', b).value; if (s && e && e < s) return toast('End date is before start');
        const home = $('#te-h', b).value;
        putMeta({ name: $('#te-n', b).value.trim() || m.name, dest: m.dest, lat: m.lat, lng: m.lng, cc: m.cc, start: s, end: e || s, home, local: $('#te-l', b).value, tz: $('#te-z', b).value, budget: parseAmt($('#te-b', b).value) || 0 });
        if (!S.rates[home]) fetchRates(home);
        Sheet.close(); toast('Trip updated'); Maps.refresh();
      };
    } });
  },

  /* ---------- settings & backup ---------- */
  settings() {
    const st = S.settings;
    Sheet.open(`<div class="sh-h"><h3>⚙️ Settings</h3>${closeBtn()}</div>
      <label class="fl">Your name<input id="st-n" value="${esc(S.profile.name)}"></label>
      <div class="fl">Your colour<div class="swatches" id="st-c">${D.COLORS.map((c) => `<button style="--c:${c}" class="${c === S.profile.color ? 'on' : ''}" data-c="${c}"></button>`).join('')}</div></div>
      <div class="fl">Theme<div class="seg" id="st-th">${[['dark', '🌙 Dark'], ['light', '☀️ Light'], ['auto', '⚙️ Auto']].map(([k, l]) => `<button data-v="${k}" class="${st.theme === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="fl">Map style<div class="seg" id="st-ms">${[['street', '🗺️ Street'], ['dark', '🌙 Dark'], ['sat', '🛰️ Satellite']].map(([k, l]) => `<button data-v="${k}" class="${st.mapStyle === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <div class="fl">Language / भाषा / ભાષા<div class="seg" id="st-lang">${[['en', 'English'], ['hi', 'हिंदी'], ['gu', 'ગુજરાતી']].map(([k, l]) => `<button data-v="${k}" class="${(st.lang || 'en') === k ? 'on' : ''}">${l}</button>`).join('')}</div></div>
      <label class="fl">My UPI ID<input id="st-upi" value="${esc(T() ? me(T()).upi || '' : '')}" placeholder="name@okhdfcbank" autocapitalize="off"></label>
      <div class="sec-h"><h3>Phone & sync</h3></div>
      ${Native.hasBg() ? `<button class="toggle-row sm ${st.bgSync ? 'on' : ''}" id="st-bg"><span class="grow"><b>🔄 Background sync</b><small class="mut">Keeps syncing when Safar is in the background (shows a small notification). Turn on during the trip.</small></span><span class="sw"><i></i></span></button>` : ''}
      <button class="toggle-row sm ${st.groupAlerts !== false ? 'on' : ''}" id="st-al"><span class="grow"><b>🔔 Group alerts</b><small class="mut">"Ravi added ₹800" — when Safar is in the background</small></span><span class="sw"><i></i></span></button>
      <div class="list card"><button class="li" id="st-rem">⏰<span class="grow">Reminders</span>${ic('chevR', 18)}</button><button class="li" id="st-up">✨<span class="grow">Check for update</span><small class="mut">v${VERSION}</small>${ic('chevR', 18)}</button></div>
      <div class="sec-h"><h3>Backup</h3></div>
      <div class="card"><small class="mut">Save everything (all trips) as a file / text. Restore on a new phone.${IS_NATIVE ? ' The app also keeps a daily backup in Documents/Safar/backups.' : ''} Photos & document files are not in the backup.</small>
        <button class="btn pri full mt" id="st-drive">☁️ Save backup to Google Drive</button>
        <div class="row gap mt"><button class="btn ghost grow" id="st-exp">⬇️ Export</button><button class="btn ghost grow" id="st-imp">⬆️ Import</button></div>
        <input type="file" id="st-file" accept="application/json,.json,text/plain" hidden><small class="mut">${st.lastBackup ? 'Last backup ' + ago(st.lastBackup) : ''}</small></div>
      <details class="card"><summary>Advanced — sync servers</summary><small class="mut">MQTT WebSocket brokers (comma separated). Everyone in a group must use the same. Leave empty for defaults.</small>
        <textarea id="st-br" rows="2" placeholder="${D.BROKERS.join(', ')}">${esc(st.brokers)}</textarea><button class="btn ghost full mt" id="st-brs">Save & reconnect</button></details>
      <button class="btn ghost full danger-t" id="st-reset">Reset app (delete everything)</button>
      <p class="mut small center">Safar v${VERSION}</p>`,
    { full: true, onMount: (b) => { wireClose(b);
      $('#st-n', b).addEventListener('change', (e) => { S.profile.name = e.target.value.trim(); save(); for (const t of Object.values(S.trips)) { const mm = t.members[t.meId]; if (mm && t.id === S.active) put('m', { ...mm, name: S.profile.name || mm.name }); } });
      $('#st-c', b).onclick = (e) => { const x = e.target.closest('[data-c]'); if (!x) return; S.profile.color = x.dataset.c; save(); $$('#st-c button', b).forEach((y) => y.classList.toggle('on', y === x)); const t = T(); put('m', { ...t.members[t.meId], color: S.profile.color }); };
      $('#st-th', b).onclick = (e) => { const x = e.target.closest('[data-v]'); if (!x) return; st.theme = x.dataset.v; save(); App.applyTheme(); $$('#st-th button', b).forEach((y) => y.classList.toggle('on', y === x)); };
      $('#st-lang', b).onclick = (e) => { const x = e.target.closest('[data-v]'); if (x && x.dataset.v !== (st.lang || 'en')) I18N.set(x.dataset.v); };
      $('#st-upi', b).addEventListener('change', (e) => { const t = T(); if (!t) return; const v = e.target.value.trim(); if (v && !/^[\w.\-]{2,}@[a-z]{2,}$/i.test(v)) return toast('Looks wrong — like name@bank'); put('m', { ...t.members[t.meId], upi: v || null }); toast('UPI saved'); });
      const bg = $('#st-bg', b); if (bg) bg.onclick = () => { Native.bg(!st.bgSync); bg.classList.toggle('on', !!st.bgSync); toast(st.bgSync ? '🔄 Background sync on' : 'Background sync off'); };
      $('#st-al', b).onclick = (e) => { st.groupAlerts = st.groupAlerts === false; save(); $('#st-al', b).classList.toggle('on', st.groupAlerts !== false); if (st.groupAlerts !== false) Native.askWebNotif(); };
      $('#st-rem', b).onclick = () => Native.remSheet(); $('#st-up', b).onclick = () => Native.checkUpdate(true);
      $('#st-drive', b).onclick = () => Native.toDrive();
      $('#st-ms', b).onclick = (e) => { const x = e.target.closest('[data-v]'); if (!x) return; Maps.setStyle(x.dataset.v); $$('#st-ms button', b).forEach((y) => y.classList.toggle('on', y === x)); };
      $('#st-exp', b).onclick = async () => { saveNow(); const txt = JSON.stringify(S);
        if (!IS_NATIVE) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/json' })); a.download = `safar-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); toast('Backup downloaded'); }
        else { await copyText(txt); toast('Backup copied — paste it in WhatsApp “Message yourself” / Notes', { ms: 5000 }); } };
      $('#st-imp', b).onclick = () => Sheet.open(`<div class="sh-h"><h3>Import backup</h3>${closeBtn()}</div><button class="btn ghost full" id="im-f">📁 Choose backup file</button><p class="center mut small">— or paste backup text —</p><textarea id="im-t" rows="5"></textarea><button class="btn pri full mt" id="im-go">Restore</button>`,
        { onMount: (c) => { wireClose(c);
          const restore = async (txt) => { let o; try { o = JSON.parse(txt); } catch (e) { return toast('Not a valid backup'); } if (!o.trips) return toast('Not a Safar backup');
            if (!(await ask('Restore backup?', 'This replaces all data on this phone.', { ok: 'Restore', danger: true }))) return;
            localStorage.setItem(KEY, JSON.stringify(o)); location.reload(); };
          $('#im-f', c).onclick = () => $('#st-file', b).click();
          $('#st-file', b).onchange = async (e) => { const f = e.target.files[0]; if (f) restore(await f.text()); };
          $('#im-go', c).onclick = () => restore($('#im-t', c).value); } });
      $('#st-brs', b).onclick = () => { st.brokers = $('#st-br', b).value.trim(); save(); Sync.start(); toast('Reconnecting…'); };
      $('#st-reset', b).onclick = async () => { if (await ask('Delete everything?', 'All trips, expenses and settings on this phone will be erased.', { ok: 'Delete all', danger: true })) { Sync.stop(); localStorage.removeItem(KEY); location.reload(); } };
    } });
  }
};

/* ---------------- setup wizard ---------------- */
const Wizard = {
  open: false, i: 0, steps: [], d: {}, mode: 'first', items: [],
  start(mode = 'first', joinCode) {
    this.mode = mode; this.open = true; this.i = 0;
    const first = !Object.keys(S.trips).length;
    const today = new Date().toISOString().slice(0, 10);
    this.d = first ? { name: 'Vietnam Trip', dest: 'Hanoi, Vietnam', lat: 21.0285, lng: 105.8542, cc: 'VN', local: 'VND', tz: 'Asia/Ho_Chi_Minh', start: '2027-01-19', end: '2027-01-21', home: 'INR', buddies: [], sample: true, nameAuto: true }
      : { name: '', dest: '', lat: null, lng: null, cc: '', local: 'USD', tz: deviceTz(), start: addDays(today, 7), end: addDays(today, 10), home: T()?.meta.home || 'INR', buddies: [], sample: false };
    this.path = 'new';
    this.steps = mode === 'first' ? ['welcome', 'you', 'trip', 'buddies', 'plan'] : ['trip', 'buddies', 'plan'];
    if (joinCode) { this.path = 'join'; this.steps = ['you', 'join']; this.d.code = joinCode; }
    $('#wizard').classList.add('on'); hpush({ wiz: 1 }); this.render();
  },
  close(viaPop) { if (!this.open) return; this.open = false; $('#wizard').classList.remove('on'); $('#wizard').innerHTML = ''; if (!viaPop) { Sheet.ignore++; history.go(-(this.i + 1)); } },
  back() { // called on popstate
    if (this.i > 0) { this.i--; this.render(); }
    else if (this.mode !== 'first') this.close(true);
  },
  next() { if (!this.validate()) return; if (this.i < this.steps.length - 1) { this.i++; hpush({ wiz: 1 }); this.render(); } else this.finish(); },
  validate() {
    const s = this.steps[this.i], d = this.d;
    if (s === 'you') { d.you = $('#wz-n').value.trim(); if (!d.you) { toast('Enter your name'); return false; } S.profile.name = d.you; save(); }
    if (s === 'trip') { const dv = $('#wz-d').value.trim(); if (dv !== d.dest) { d.dest = dv; d.lat = null; d.lng = null; d.cc = ''; }
      d.name = $('#wz-tn').value.trim() || (d.dest ? d.dest.split(',')[0] + ' Trip' : 'My Trip'); d.start = $('#wz-s').value; d.end = $('#wz-e').value || d.start; d.local = $('#wz-l').value; d.home = $('#wz-h').value;
      if (!d.start) { toast('Pick start date'); return false; } if (d.end < d.start) { toast('End date is before start'); return false; } }
    if (s === 'join') { d.code = $('#wz-code').value.trim(); if (d.code.replace(/-/g, '').length !== 12) { toast('Code should be 12 letters'); return false; } }
    return true;
  },
  finish() {
    const d = this.d;
    if (this.path === 'join') { Tools.doJoin(S.profile.name, d.code); return; }
    makeTrip({ name: d.name, dest: d.dest, lat: d.lat, lng: d.lng, cc: d.cc, start: d.start, end: d.end, home: d.home, local: d.local, tz: d.tz, budget: 0 });
    const used = [S.profile.color];
    d.buddies.forEach((n) => { const c = D.COLORS.find((x) => !used.includes(x)) || D.COLORS[used.length % 12]; used.push(c); put('m', { id: uid(8), name: n, color: c, manual: true }, { batch: true }); });
    if (d.sample && d.cc === 'VN') loadSample(T());
    save(); this.close(); App.cur = 'home'; Sheet.closeAll(); App.boot(); Maps.refresh(); Maps.fit(Maps.mini, true); Maps.fit(Maps.main, true);
    toast(`🎉 ${esc(d.name)} is ready!`, { ms: 3500 }); setTimeout(() => burst(innerWidth / 2, innerHeight / 3, 26), 250);
  },
  render() {
    const s = this.steps[this.i], d = this.d; let h = '';
    const dots = `<div class="wz-dots">${this.steps.map((_, i) => `<i class="${i === this.i ? 'on' : i < this.i ? 'done' : ''}"></i>`).join('')}</div>`;
    if (s === 'welcome') h = `<div class="wz-logo">🧳</div><h1>Safar</h1><p class="wz-tag">Your complete trip companion — plan, map, split money${D.LIVE_SHARE ? ', find your friends' : ' together'}.</p>
      <div class="wz-feats"><span>🗓️ Day-wise itinerary</span><span>🗺️ Map with done / pending</span><span>💸 Expense split</span><span>💱 Live currency</span>${D.LIVE_SHARE ? '<span>📡 Friends live on map</span>' : '<span>👥 Shared group plan</span>'}<span>🆘 SOS & essentials</span></div>
      <button class="btn pri full big" id="wz-new">✨ Plan a new trip</button><button class="btn ghost full" id="wz-join">🤝 Join a friend's trip</button>`;
    if (s === 'you') h = `<div class="wz-e">👋</div><h2>What should we call you?</h2><p class="mut">Friends in your group will see this name.</p>
      <input id="wz-n" class="big-in" value="${esc(S.profile.name || d.you || '')}" placeholder="Your name" autocomplete="given-name">
      <div class="swatches center" id="wz-c">${D.COLORS.slice(0, 8).map((c) => `<button style="--c:${c}" class="${c === S.profile.color ? 'on' : ''}" data-c="${c}"></button>`).join('')}</div>`;
    if (s === 'join') h = `<div class="wz-e">🤝</div><h2>Enter trip code</h2><p class="mut">Your friend can find it in Group → Copy.</p>
      <input id="wz-code" class="big-in code-in" value="${esc(d.code || '')}" placeholder="XXXX-XXXX-XXXX" autocapitalize="characters" autocomplete="off">`;
    if (s === 'trip') h = `<div class="wz-e">🌏</div><h2>Where are you going?</h2>
      <label class="fl">Destination<input id="wz-d" value="${esc(d.dest)}" placeholder="Search city — Hanoi, Bangkok, Dubai…" autocomplete="off"></label><div id="wz-r" class="results"></div>
      <label class="fl">Trip name<input id="wz-tn" value="${esc(d.name)}" placeholder="e.g. Vietnam with friends"></label>
      <div class="row gap"><label class="fl grow">Start<input type="date" id="wz-s" value="${d.start}"></label><label class="fl grow">End<input type="date" id="wz-e" value="${d.end}"></label></div>
      <div class="row gap"><label class="fl grow">Local currency<select id="wz-l">${curOptions(d.local)}</select></label><label class="fl grow">Home currency<select id="wz-h">${curOptions(d.home)}</select></label></div>
      <small class="mut" id="wz-tz">${d.tz ? '🕐 ' + esc(d.tz) + ' · ' + tzDiffText(d.tz) : ''}</small>`;
    if (s === 'buddies') h = `<div class="wz-e">👥</div><h2>Who's coming?</h2><p class="mut">Add travel buddies for expense splitting. They can also join with the app later using your trip code.</p>
      <div class="row gap"><input id="wz-b" class="grow" placeholder="Friend's name" autocomplete="off"><button class="btn pri" id="wz-ba">${ic('plus', 18)}</button></div>
      <div class="chips wrap mt" id="wz-bl">${d.buddies.map((n, i) => `<span class="chip on">${esc(n)} <b data-x="${i}">✕</b></span>`).join('') || '<small class="mut">Solo? Just tap Next.</small>'}</div>`;
    if (s === 'plan') h = `<div class="wz-e">🗺️</div><h2>Start your itinerary</h2>
      ${d.cc === 'VN' ? `<button class="opt ${d.sample ? 'on' : ''}" data-s="1"><span class="big-e">✨</span><span><b>Ready-made Hanoi plan</b><small>14 top places over 3 days + Ha Long, Ninh Binh, Sapa ideas. Edit anything.</small></span></button>` : ''}
      <button class="opt ${!d.sample || d.cc !== 'VN' ? 'on' : ''}" data-s="0"><span class="big-e">📝</span><span><b>Start empty</b><small>Add places yourself — search, or long-press the map.</small></span></button>
      <div class="wz-sum card"><b>${esc(d.name)}</b><small class="mut">${esc(d.dest || '')} · ${fmtDay(d.start)} – ${fmtDay(d.end)} · ${d.local}</small></div>`;
    const last = this.i === this.steps.length - 1;
    $('#wizard').innerHTML = `<div class="wz-bg"></div><div class="wz-card">${s !== 'welcome' ? dots : ''}${h}
      ${s !== 'welcome' ? `<div class="row gap wz-nav">${this.i > 0 || this.mode !== 'first' ? `<button class="btn ghost" id="wz-back">Back</button>` : ''}<button class="btn pri grow big" id="wz-next">${last ? (this.path === 'join' ? 'Join trip 🚀' : "Let's go 🚀") : 'Next →'}</button></div>` : ''}</div>`;
    const w = $('#wizard');
    const nb = $('#wz-next', w); if (nb) nb.onclick = () => this.next();
    const bb = $('#wz-back', w); if (bb) bb.onclick = () => history.back();
    if (s === 'welcome') { $('#wz-new', w).onclick = () => { this.path = 'new'; this.next(); }; $('#wz-join', w).onclick = () => { this.path = 'join'; this.steps = ['welcome', 'you', 'join']; this.next(); }; }
    if (s === 'you') { $('#wz-c', w).onclick = (e) => { const x = e.target.closest('[data-c]'); if (!x) return; S.profile.color = x.dataset.c; $$('#wz-c button', w).forEach((y) => y.classList.toggle('on', y === x)); }; $('#wz-n', w).addEventListener('keydown', (e) => e.key === 'Enter' && this.next()); }
    if (s === 'join') $('#wz-code', w).addEventListener('input', (e) => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12); e.target.value = v.match(/.{1,4}/g)?.join('-') || ''; });
    if (s === 'trip') {
      $('#wz-d', w).addEventListener('input', debounce(async () => { const q = $('#wz-d', w).value; this.items = (await searchPlaces(q)) || [];
        $('#wz-r', w).innerHTML = this.items.slice(0, 6).map((r, i) => `<button class="res" data-i="${i}"><b>${esc(r.name)}</b><small>${esc(r.sub)}</small></button>`).join(''); }, 400));
      $('#wz-tn', w).addEventListener('input', () => (d.nameAuto = false));
      $('#wz-r', w).onclick = (e) => { const x = e.target.closest('[data-i]'); if (!x) return; const r = this.items[+x.dataset.i]; const c = D.COUNTRY[r.cc];
        d.dest = r.name + (c ? ', ' + c[0] : ''); d.lat = r.lat; d.lng = r.lng; d.cc = r.cc; $('#wz-d', w).value = d.dest; $('#wz-r', w).innerHTML = '';
        if (c) { d.local = c[1]; d.tz = c[2]; $('#wz-l', w).value = c[1]; $('#wz-tz', w).textContent = '🕐 ' + c[2] + ' · ' + tzDiffText(c[2]); }
        if (!$('#wz-tn', w).value.trim() || d.nameAuto) { $('#wz-tn', w).value = (c ? c[0] : r.name) + ' Trip'; d.nameAuto = true; }
        d.sample = r.cc === 'VN'; };
    }
    if (s === 'buddies') {
      const add = () => { const v = $('#wz-b', w).value.trim(); if (!v) return; d.buddies.push(v); this.render(); setTimeout(() => $('#wz-b').focus(), 30); };
      $('#wz-ba', w).onclick = add; $('#wz-b', w).addEventListener('keydown', (e) => e.key === 'Enter' && add());
      $('#wz-bl', w).onclick = (e) => { const x = e.target.closest('[data-x]'); if (x) { d.buddies.splice(+x.dataset.x, 1); this.render(); } };
    }
    if (s === 'plan') w.querySelectorAll('.opt').forEach((o) => (o.onclick = () => { d.sample = o.dataset.s === '1'; w.querySelectorAll('.opt').forEach((y) => y.classList.toggle('on', y === o)); }));
  }
};
