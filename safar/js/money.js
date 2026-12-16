/* Safar — money extras: bill photos, bill scan (OCR), kitty, my wallet, couples, UPI, Excel report */
function loadScript(src) {
  return new Promise((res, rej) => { if ([...document.scripts].some((s) => s.src.endsWith(src))) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
}

/* ---------- bill photos: small JPEG, synced to the group as kind 'i' (personal ones stay on the phone) ---------- */
const Photos = {
  key: (t, id) => t.id + ':' + id,
  async setBill(t, eid, dataUrl, { local } = {}) {
    const u = now(), key = this.key(t, eid);
    if (dataUrl) {
      let d = dataUrl; for (const [mx, q] of [[1000, 0.6], [800, 0.5], [640, 0.45]]) { d = await shrinkDataUrl(dataUrl, mx, q); if (d.length < 140e3) break; }
      await IDB.put('imgs', key, { d, u });
      if (local) return;
      t.imgIdx[eid] = { u }; Sync.push('i', { id: eid, d, u });
    } else {
      await IDB.del('imgs', key); if (local) return;
      t.imgIdx[eid] = { u, del: 1 }; Sync.push('i', { id: eid, del: 1, u });
    }
    save(); emit('data');
  },
  async bill(t, eid) { const r = await IDB.get('imgs', this.key(t, eid)); return r ? r.d : null; },
  has(t, eid) { const x = t.imgIdx[eid]; return !!(x && !x.del); },
  async billRec(t, id) { const r = await IDB.get('imgs', this.key(t, id)); return r ? { id, d: r.d, u: r.u } : null; },
  async applyRemote(t, rec) {
    const cur = t.imgIdx[rec.id]; if (cur && cur.u >= rec.u) return false;
    if (rec.del) await IDB.del('imgs', this.key(t, rec.id)); else await IDB.put('imgs', this.key(t, rec.id), { d: rec.d, u: rec.u });
    t.imgIdx[rec.id] = rec.del ? { u: rec.u, del: 1 } : { u: rec.u }; save(); return true;
  }
};

/* ---------- bill scan: on-phone OCR (Tesseract, downloaded once ~6 MB), finds the total ---------- */
const Scan = {
  w: null,
  async worker() {
    if (this.w) return this.w;
    await loadScript('vendor/tesseract/tesseract.min.js');
    const base = new URL('vendor/tesseract/', location.href).href;
    this.w = await Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base.slice(0, -1), gzip: !IS_NATIVE, workerBlobURL: false });
    return this.w;
  },
  async run(dataUrl) { const w = await this.worker(); clearTimeout(this.idle); const { data } = await w.recognize(dataUrl); this.idle = setTimeout(() => { try { this.w && this.w.terminate(); } catch (e) {} this.w = null; }, 90e3); return this.parse(data.text || ''); },
  num(s) { // "250.000" / "250,000" / "1.250.000" / "125.50" / "250k"
    s = s.replace(/\s/g, ''); let k = 1; if (/k$/i.test(s)) { k = 1e3; s = s.slice(0, -1); }
    if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return +s.replace(/[.,]/g, '') * k;
    const m = s.match(/^(\d+(?:[.,]\d{3})*)([.,](\d{1,2}))?$/); if (!m) return NaN;
    return (+m[1].replace(/[.,]/g, '') + (m[3] ? +('0.' + m[3]) : 0)) * k;
  },
  parse(text) {
    const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
    const re = /\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?k?/gi;
    const nums = (l) => (l.match(re) || []).map((x) => this.num(x)).filter((v) => v > 0 && v < 2e8);
    const key = /(t[oô6][nñ]g|total|thanh\s*to[aá]n|th[aà]nh\s*ti[eề]n|grand|amount|c[oộ]ng|payment|to\s*pay|net)/i;
    let amount = null;
    for (let i = lines.length - 1; i >= 0 && amount == null; i--) if (key.test(lines[i])) { const v = nums(lines[i]).concat(i + 1 < lines.length ? nums(lines[i + 1]) : []); if (v.length) amount = Math.max(...v); }
    if (amount == null) { const all = lines.flatMap((l) => (/\d{2}[\/:-]\d{2}/.test(l) ? [] : nums(l))).filter((v) => !(v >= 1900 && v <= 2100)); if (all.length) amount = Math.max(...all); }
    const title = (lines.find((l) => /[a-z]{3,}/i.test(l) && !key.test(l) && l.length < 40) || '').replace(/[^\p{L}\p{N}&' .-]/gu, '').trim();
    return { amount, title, text };
  }
};

/* ---------- kitty (common pot) ---------- */
const Kitty = {
  ensure() { const t = T(); let k = kittyOf(t); if (!k) k = put('m', { id: 'kitty', name: 'Kitty', color: '#14b8a6', kitty: 1, holder: t.meId }); return k; },
  card(t) {
    const k = kittyOf(t), H = t.meta.home, L = t.meta.local;
    if (!k) return `<button class="card row-card kitty-new" data-act="kittyStart"><span class="big-e">🏦</span><div class="grow"><b>Start a kitty</b><small class="mut">Common pot — everyone puts money in, pay from it</small></div>${ic('plus', 18)}</button>`;
    const x = kittyInfo(t);
    return `<div class="card kitty"><div class="row"><span class="big-e">🏦</span><div class="grow"><small class="mut">KITTY · held by ${esc(k.holder === t.meId ? 'you' : member(k.holder).name)}</small><div class="tv">${fmtMoney(x.cash, H)}</div>${L && L !== H ? `<small class="mut">≈ ${fmtMoney(convert(x.cash, H, L), L)} cash left</small>` : '<small class="mut">cash left</small>'}</div></div>
      <div class="mh-row k3"><div><small>Put in</small><b>${fmtShort(x.inn, H)}</b></div><div><small>Spent</small><b>${fmtShort(x.spent, H)}</b></div><div><small>Returned</small><b>${fmtShort(x.back, H)}</b></div></div>
      <div class="row gap mt"><button class="btn pri grow sm" data-act="kittyAdd">${ic('plus', 15)} Add money</button><button class="btn ghost grow sm" data-act="kittyMore">More</button></div></div>`;
  },
  add() {
    const t = T(), m = t.meta, ppl = people(t); const sel = new Set(ppl.map((x) => x.id)); let c = m.local || m.home;
    Sheet.open(`<div class="sh-h"><h3>🏦 Add money to kitty</h3>${closeBtn()}</div>
      <div class="amt-box"><input id="ka-a" inputmode="decimal" placeholder="0" autocomplete="off"><select id="ka-c">${curOptions(c)}</select></div>
      <div class="amt-prev" id="ka-prev"></div>
      <div class="fl">Who put in (each)<div class="chips wrap" id="ka-p">${ppl.map((x) => `<button class="pchip on" data-p="${x.id}"><span class="av sm" style="--c:${x.color}">${esc(initials(x.name))}</span>${esc(x.id === t.meId ? 'Me' : x.name.split(' ')[0])}</button>`).join('')}</div></div>
      ${PayMode.html()}
      <button class="btn pri full big" id="ka-s">Add to kitty</button>`,
    { onMount: (b) => { wireClose(b);
      const upd = () => { const a = parseAmt($('#ka-a', b).value); $('#ka-prev', b).innerHTML = a ? `${sel.size} × ${fmtMoney(a, c)} = <b>${fmtMoney(a * sel.size, c)}</b>${c !== m.home && rateOf(c) ? ' ≈ ' + fmtMoney((a * sel.size) / rateOf(c), m.home) : ''}` : '<span class="mut">Amount each person puts in</span>'; };
      $('#ka-a', b).addEventListener('input', upd); $('#ka-c', b).onchange = (e) => { c = e.target.value; pst.c = c; PayMode.render(b, t, pst); upd(); }; upd();
      $('#ka-p', b).onclick = (e) => { const x = e.target.closest('[data-p]'); if (!x) return; sel.has(x.dataset.p) ? sel.delete(x.dataset.p) : sel.add(x.dataset.p); x.classList.toggle('on'); upd(); };
      const pst = { pm: PayMode.last(t, t.meId) || { m: 'cash' }, by: t.meId, c, pw: null }; PayMode.render(b, t, pst);
      $('#ka-s', b).onclick = () => { const a = parseAmt($('#ka-a', b).value); if (!(a > 0)) return toast('Enter amount'); if (!sel.size) return toast('Choose who put in'); const r = rateOf(c) ? 1 / rateOf(c) : null; if (!r) return toast(`Set a rate for ${c} first`);
        Kitty.ensure(); const { pm, pw } = PayMode.value(pst); PayMode.remember(t, t.meId, pm);
        [...sel].forEach((id) => put('e', { id: uid(8), c0: now(), k: 'settle', t: 'Kitty', a, c, r, cat: 'other', by: id, sp: { m: 'ex', w: { kitty: a } }, d: todayIn(m.tz), ...(pm ? { pm: id === t.meId || sel.size === 1 ? pm : { m: pm.m } } : {}), ...(id === t.meId && pw ? { pw } : {}) }, { batch: true }));
        save(); emit('data'); Sheet.close(); toast(`🏦 ${fmtMoney(a * sel.size, c)} added to kitty`); };
    } });
  },
  more() {
    const t = T(), k = kittyOf(t), x = kittyInfo(t), H = t.meta.home;
    Sheet.open(`<div class="sh-h"><h3>🏦 Kitty</h3>${closeBtn()}</div>
      <label class="fl">Who keeps the kitty cash<select id="km-h">${people(t).map((p) => `<option value="${p.id}" ${p.id === k.holder ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
      <div class="card"><div class="pk-h">Put in by</div>${people(t).map((p) => `<div class="leg"><span class="av sm" style="--c:${p.color}">${esc(initials(p.name))}</span>${esc(p.name)}<span class="grow"></span><b>${fmtMoney(Math.max(0, x.byMember[p.id] || 0), H)}</b></div>`).join('')}</div>
      <p class="mut small">To pay from the kitty, choose <b>🏦 Kitty</b> in "Paid by" when adding an expense.</p>
      <button class="btn ghost full" id="km-ret" ${x.cash > 0.5 ? '' : 'disabled'}>↩️ Return leftover ${fmtMoney(Math.max(0, x.cash), H)} to everyone</button>`,
    { onMount: (b) => { wireClose(b);
      $('#km-h', b).onchange = (e) => { put('m', { ...kittyOf(t), holder: e.target.value }); toast('Kitty holder updated'); };
      $('#km-ret', b).onclick = async () => {
        const ids = Object.keys(x.byMember).filter((id) => x.byMember[id] > 0 && t.members[id]); const tot = ids.reduce((s, id) => s + x.byMember[id], 0); if (!ids.length) return;
        const parts = ids.map((id) => [id, round2((x.cash * x.byMember[id]) / tot)]);
        if (!(await ask('Return kitty money?', parts.map(([id, v]) => `${esc(member(id).name)}: ${fmtMoney(v, H)}`).join('<br>'), { ok: 'Done — returned' }))) return;
        parts.forEach(([id, v]) => put('e', { id: uid(8), c0: now(), k: 'settle', t: 'Kitty return', a: v, c: H, r: 1, cat: 'other', by: 'kitty', sp: { m: 'ex', w: { [id]: v } }, d: todayIn(t.meta.tz) }, { batch: true }));
        save(); emit('data'); Sheet.closeAll(); toast('↩️ Kitty settled'); };
    } });
  }
};

/* ---------- my wallet (only on this phone): cash, card, ATM, exchange ---------- */
const Wallet = {
  list(t = T()) {
    const w = t.wallet; if (!w.list.length) { const L = t.meta.local, H = t.meta.home;
      w.list = [L && L !== H ? { id: 'w1', name: `Cash ${L}`, cur: L, e: '💵' } : null, { id: 'w2', name: `Cash ${H}`, cur: H, e: '💵' }, { id: 'w3', name: 'Card / Forex', cur: H, e: '💳' }].filter(Boolean); save(); }
    return w.list;
  },
  bal(t, wid) {
    const w = this.list(t).find((x) => x.id === wid); if (!w) return 0; let v = 0;
    for (const x of t.wallet.tx) { if (x.to === wid) v += +x.ato || 0; if (x.from === wid) v -= +x.afrom || 0; }
    const spend = (e) => { if (e.pw !== wid || e.del) return; const a = e.c === w.cur ? +e.a : e.pm?.chg && w.cur === t.meta.home ? +e.pm.chg : convert(+e.a, e.c, w.cur); v -= a || 0; };
    expenses(t).forEach((e) => e.by === t.meId && spend(e)); Object.values(t.pexp).forEach(spend);
    return round2(v);
  },
  chips(t, sel, id = 'ef-pw') {
    const l = this.list(t); sel = sel ?? t.wallet.last ?? '';
    return `<div class="fl" id="${id}-box">Paid with <small class="mut">(my wallet)</small><div class="chips hscroll" id="${id}">${l.map((w) => `<button type="button" class="chip ${sel === w.id ? 'on' : ''}" data-w="${w.id}">${w.e} ${esc(w.name)}</button>`).join('')}<button type="button" class="chip ${!sel ? 'on' : ''}" data-w="">—</button></div></div>`;
  },
  wire(b, id = 'ef-pw', cb) { const el = $('#' + id, b); if (!el) return; el.onclick = (e) => { const x = e.target.closest('[data-w]'); if (!x) return; $$('#' + id + ' .chip', b).forEach((y) => y.classList.toggle('on', y === x)); cb && cb(x.dataset.w); }; },
  picked(b, id = 'ef-pw') { const x = $('#' + id + ' .chip.on', b); const v = x ? x.dataset.w : ''; if (v) { T().wallet.last = v; } return v || null; },
  move(preset = {}) { // add money / ATM / exchange / count
    const t = T(), l = this.list(t); let mode = preset.mode || 'add';
    const opts = (sel) => l.map((w) => `<option value="${w.id}" ${w.id === sel ? 'selected' : ''}>${w.e} ${esc(w.name)} (${w.cur})</option>`).join('');
    Sheet.open(`<div class="sh-h"><h3>👛 Wallet</h3>${closeBtn()}</div>
      <div class="seg" id="wm-m">${[['add', '➕ Add'], ['move', '🏧 ATM / Exchange'], ['count', '🔢 Count']].map(([k, n]) => `<button data-m="${k}" class="${k === mode ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div id="wm-from" class="fl">From<select id="wm-f">${opts(l.find((w) => w.e === '💳')?.id)}</select><input id="wm-fa" class="mt" inputmode="decimal" placeholder="Amount taken out"></div>
      <div class="fl"><span id="wm-tl">To</span><select id="wm-t">${opts(preset.to || l[0]?.id)}</select><input id="wm-ta" class="mt" inputmode="decimal" placeholder="Amount"></div>
      <p class="mut small" id="wm-h"></p>
      <label class="fl">Note<input id="wm-n" placeholder="optional — e.g. ATM fee ₫50k, money changer"></label>
      <button class="btn pri full big" id="wm-s">Save</button>
      <details class="card"><summary>Add another wallet</summary><div class="row gap mt"><input id="wm-nn" class="grow" placeholder="Name e.g. Hetal's purse"><select id="wm-nc" class="w40">${curOptions(t.meta.local || t.meta.home)}</select></div><button class="btn ghost full mt" id="wm-add">Add wallet</button></details>`,
    { full: true, onMount: (b) => { wireClose(b);
      const ui = () => { $('#wm-from', b).style.display = mode === 'move' ? '' : 'none'; $('#wm-tl', b).textContent = mode === 'count' ? 'Wallet' : 'To';
        $('#wm-ta', b).placeholder = mode === 'count' ? 'How much is actually in it now' : 'Amount received';
        const w = l.find((x) => x.id === $('#wm-t', b).value); $('#wm-h', b).textContent = mode === 'count' ? `App thinks: ${fmtMoney(this.bal(t, w.id), w.cur)}. Counting fixes the difference.` : mode === 'move' ? 'ATM: from Card → to Cash (write both amounts, fees included).' : 'Money you brought / got from home.'; };
      $('#wm-m', b).onclick = (e) => { const x = e.target.closest('[data-m]'); if (!x) return; mode = x.dataset.m; $$('#wm-m button', b).forEach((y) => y.classList.toggle('on', y === x)); ui(); };
      $('#wm-t', b).onchange = ui; ui();
      $('#wm-s', b).onclick = () => {
        const to = $('#wm-t', b).value, ta = parseAmt($('#wm-ta', b).value), note = $('#wm-n', b).value.trim(); const rec = { id: uid(6), ts: now(), d: todayIn(t.meta.tz), note };
        if (mode === 'count') { if ($('#wm-ta', b).value.trim() === '') return toast('Enter the amount'); Object.assign(rec, { to, ato: round2(ta - this.bal(t, to)), note: note || 'Counted' }); }
        else if (mode === 'move') { const from = $('#wm-f', b).value, fa = parseAmt($('#wm-fa', b).value); if (!(fa > 0) || !(ta > 0)) return toast('Enter both amounts'); if (from === to) return toast('Choose two different wallets'); Object.assign(rec, { from, afrom: fa, to, ato: ta }); }
        else { if (!(ta > 0)) return toast('Enter amount'); Object.assign(rec, { to, ato: ta }); }
        t.wallet.tx.push(rec); save(); emit('data'); Sheet.close(); toast('👛 Wallet updated'); };
      $('#wm-add', b).onclick = () => { const n = $('#wm-nn', b).value.trim(); if (!n) return; t.wallet.list.push({ id: 'w' + uid(4), name: n, cur: $('#wm-nc', b).value, e: '👛' }); save(); emit('data'); Sheet.close(); toast('Wallet added'); };
    } });
  }
};

/* ---------- couples / families ---------- */
const Couples = {
  edit() {
    const t = T(), ppl = people(t), n = Math.max(1, Math.floor(ppl.length / 2) + 1);
    const groups = Array.from({ length: n }, (_, i) => 'g' + (i + 1));
    Sheet.open(`<div class="sh-h"><h3>👫 Couples / families</h3>${closeBtn()}</div>
      <p class="mut small">Put people who share money in the same group. Then you can split "by couple" and settle couple-to-couple.</p>
      <div class="card">${ppl.map((p) => `<div class="bal"><span class="av" style="--c:${p.color}">${esc(initials(p.name))}</span><b class="grow">${esc(p.name)}</b>
        <select data-u="${p.id}" class="w40"><option value="">Alone</option>${groups.map((g, i) => `<option value="${g}" ${p.unit === g ? 'selected' : ''}>👫 Couple ${i + 1}</option>`).join('')}</select></div>`).join('')}</div>
      <button class="btn pri full big" id="cp-s">Save</button>`,
    { onMount: (b) => { wireClose(b);
      $('#cp-s', b).onclick = () => { $$('select[data-u]', b).forEach((s) => { const m = t.members[s.dataset.u]; const u = s.value || null; if ((m.unit || null) !== u) put('m', { ...m, unit: u }, { batch: true }); }); save(); emit('data'); Sheet.close(); toast('👫 Saved'); };
    } });
  }
};

/* ---------- UPI ---------- */
const UPI = {
  link(to, amt, note) { const m = member(to); return `upi://pay?pa=${encodeURIComponent(m.upi)}&pn=${encodeURIComponent(m.name)}&am=${(+amt).toFixed(2)}&cu=INR&tn=${encodeURIComponent(note || 'Safar trip')}`; },
  async pay(from, to, amt) {
    const t = T(), m = member(to); if (!m.upi) return this.edit(to);
    const url = this.link(to, amt, `${t.meta.name} settle-up`);
    if (IS_NATIVE) openExternal(url); else location.href = url;
    setTimeout(async () => { const r = await PayMode.ask('Payment done?', `${fmtMoney(amt, 'INR')} to ${esc(m.name)} via UPI — which app?`, { by: from, c: 'INR', preset: { m: 'upi', app: PayMode.last(t, from)?.m === 'upi' ? PayMode.last(t, from).app : undefined } }); if (r) Act.settle({ from, to, amt, pay: r }); }, 2500);
  },
  edit(id) {
    const t = T(), m = member(id);
    Sheet.open(`<div class="sh-h"><h3>💳 UPI ID — ${esc(m.name)}</h3>${closeBtn()}</div><input id="up-v" value="${esc(m.upi || '')}" placeholder="name@okhdfcbank" autocomplete="off" autocapitalize="off"><p class="mut small">Shared with the group so everyone can pay with one tap.</p><button class="btn pri full mt" id="up-s">Save</button>`,
    { onMount: (b) => { wireClose(b); setTimeout(() => $('#up-v', b).focus(), 300);
      $('#up-s', b).onclick = () => { const v = $('#up-v', b).value.trim(); if (v && !/^[\w.\-]{2,}@[a-z]{2,}$/i.test(v)) return toast('Looks wrong — like name@bank'); put('m', { ...t.members[id], upi: v || null }); Sheet.close(); toast('UPI saved'); }; } });
  },
  ask(from, amt) { const t = T(), me_ = me(t); shareText(`Hi ${member(from).name.split(' ')[0]}, please pay ${fmtMoney(amt, t.meta.home)} for our ${t.meta.name} trip${me_.upi ? `\nUPI: ${me_.upi}` : ''}\n— via Safar`); }
};

/* ---------- save a file (web download / phone Documents + share) ---------- */
async function saveBlob(name, blob) {
  const P = window.Capacitor?.Plugins;
  if (IS_NATIVE && P?.Filesystem) {
    const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
    let uri;
    try { uri = (await P.Filesystem.writeFile({ path: 'Safar/' + name, data: b64, directory: 'DOCUMENTS', recursive: true })).uri; toast('Saved in Documents/Safar'); }
    catch (e) { uri = (await P.Filesystem.writeFile({ path: name, data: b64, directory: 'CACHE' })).uri; }
    if (P.Share) { try { await P.Share.share({ title: name, files: [uri] }); } catch (e) {} }
    return uri;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('⬇️ ' + name);
}

/* ---------- trip report (Excel) ---------- */
const Report = {
  async excel() {
    const t = T(), H = t.meta.home; toast('Making Excel…', { ms: 1500 });
    await loadScript('vendor/xlsx.mini.min.js');
    const ppl = people(t), bal = balances(t), plan = settlePlan(bal), ss = spendStats(t), nm = (id) => member(id).name;
    const r2 = (v) => Math.round(v * 100) / 100;
    const summary = [['Trip', t.meta.name], ['Dates', `${t.meta.start || ''} → ${t.meta.end || ''}`], ['Total spend (' + H + ')', r2(ss.total)], ['Expenses', ss.count], [],
      ['Person', 'Paid', 'Share (spent)', 'Balance (+ gets back / − owes)']].concat(ppl.map((p) => [p.name, r2(bal[p.id]?.paid || 0), r2(bal[p.id]?.spent || 0), r2(bal[p.id]?.net || 0)]),
      [[], ['Settle up', '', ''], ['From', 'To', 'Amount (' + H + ')']], plan.map((x) => [nm(x.from), nm(x.to), x.amt]));
    if (kittyOf(t)) { const k = kittyInfo(t); summary.push([], ['Kitty: put in', r2(k.inn)], ['Kitty: spent', r2(k.spent)], ['Kitty: cash left', r2(k.cash)]); }
    const ex = [['Date', 'What', 'Category', 'Amount', 'Currency', 'Amount ' + H, 'Paid by', 'Mode', 'UPI app / Card / Bank', 'Ref no.', 'Charged on statement ' + H, 'Split'].concat(ppl.map((p) => p.name + ' share'))];
    const pmCols = (e) => { const pm = e.pm || {}; const md = e.by === 'kitty' ? 'Kitty' : pm.m ? (PayMode.MODES.find((x) => x[0] === pm.m) || [, , pm.m])[2] : ''; return [md, pm.app || pm.card || pm.bank || '', pm.ref || '', pm.chg ? r2(pm.chg) : '']; };
    expenses(t).slice().reverse().forEach((e) => { const sh = shares(e); const c = D.EXP_CATS[e.cat] || D.EXP_CATS.other;
      ex.push([e.d || '', e.k === 'settle' ? `Settlement → ${nm(Object.keys(e.sp?.w || {})[0])}` : e.t, e.k === 'settle' ? 'Settlement' : c[1], +e.a, e.c, r2(expHome(e)), nm(e.by), ...pmCols(e), e.sp?.u ? 'by couple' : ({ eq: 'equal', ex: e.sp?.it ? 'items' : 'exact', sh: 'shares' })[e.sp?.m] || ''].concat(ppl.map((p) => r2(sh[p.id] || 0)))); });
    const cat = [['Category', 'Amount ' + H, '%']].concat(Object.entries(ss.byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => [(D.EXP_CATS[k] || D.EXP_CATS.other)[1], r2(v), Math.round((v / (ss.total || 1)) * 100)]));
    const day = [['Date', 'Amount ' + H]].concat(Object.entries(ss.byDay).sort().map(([d, v]) => [d, r2(v)]));
    const bk = [['Type', 'Booking', 'Date', 'Time', 'Price', 'Currency', 'Paid by']].concat(Bookings.all(t).map((x) => { const e = x.eid && t.expenses[x.eid] && !t.expenses[x.eid].del ? t.expenses[x.eid] : null; return [(D.BOOK_TYPES[x.type] || D.BOOK_TYPES.other)[1], x.title, x.d || '', x.tm || '', e ? +e.a : '', e ? e.c : '', e ? nm(e.by) : '']; }));
    const mine = [['Date', 'What', 'Amount', 'Currency', 'Amount ' + H, 'Mode', 'UPI app / Card / Bank', 'Ref no.', 'Charged on statement ' + H]].concat(Object.values(t.pexp).filter((e) => !e.del).map((e) => [e.d || '', e.t, +e.a, e.c, r2(expHome(e)), ...pmCols(e)]));
    const pmT = {}; expenses(t).forEach((e) => { const who = nm(e.by), md = pmCols(e); const k = who + '|' + (md[0] || 'Not set') + '|' + md[1]; const x = (pmT[k] ||= [who, md[0] || 'Not set', md[1], 0, 0, 0]); x[3]++; x[4] += expHome(e); x[5] += +(e.pm?.chg || 0); });
    const pmS = [['Person', 'Mode', 'UPI app / Card / Bank', 'Payments', 'Total ' + H, 'Charged on statement ' + H]].concat(Object.values(pmT).sort((a, b) => a[0].localeCompare(b[0]) || b[4] - a[4]).map((x) => [x[0], x[1], x[2], x[3], r2(x[4]), x[5] ? r2(x[5]) : '']));
    const wb = XLSX.utils.book_new();
    const add = (name, rows, w) => { const s = XLSX.utils.aoa_to_sheet(rows); s['!cols'] = (w || []).map((x) => ({ wch: x })); XLSX.utils.book_append_sheet(wb, s, name); };
    add('Summary', summary, [26, 16, 16, 30]); add('Expenses', ex, [11, 30, 14, 12, 9, 13, 14, 12, 22, 16, 14, 10].concat(ppl.map(() => 14))); add('Payment modes', pmS, [16, 14, 24, 10, 14, 18]); add('By category', cat, [18, 14, 6]); add('By day', day, [12, 14]);
    if (bk.length > 1) add('Bookings', bk, [12, 30, 11, 7, 12, 9, 14]); if (mine.length > 1) add('My personal', mine, [11, 30, 12, 9, 13, 12, 22, 16, 14]);
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    await saveBlob(`Safar-${(t.meta.name || 'trip').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-')}-report.xlsx`, new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  }
};

/* ---------- mode of payment: cash / UPI (which app) / card (which card) … on every payment, for tallying accounts ----------
   Saved on the expense as pm = { m, app, card, bank, ref, chg }. Cards are saved by name + last 4 digits only (never the full number). */
const PayMode = {
  MODES: [['cash', '💵', 'Cash'], ['upi', '📱', 'UPI'], ['card', '💳', 'Card'], ['forex', '🌐', 'Forex card'], ['bank', '🏦', 'Bank transfer'], ['other', '🧾', 'Other']],
  APPS: ['GPay', 'PhonePe', 'Paytm', 'BHIM', 'Amazon Pay', 'CRED', 'Bank app'],
  icon(m) { return (this.MODES.find((x) => x[0] === m) || ['', '🧾'])[1]; },
  short(pm) { if (!pm || !pm.m) return ''; if (pm.m === 'kitty') return '🏦 Kitty'; const i = this.icon(pm.m);
    if (pm.m === 'upi') return `${i} ${pm.app || 'UPI'}`; if (pm.m === 'card' || pm.m === 'forex') return `${i} ${pm.card || (pm.m === 'card' ? 'Card' : 'Forex card')}`;
    if (pm.m === 'bank') return `${i} ${pm.bank || 'Bank'}`; return `${i} ${(this.MODES.find((x) => x[0] === pm.m) || [, , 'Other'])[2]}`; },
  key(pm) { return !pm || !pm.m ? 'none' : pm.m === 'upi' ? 'upi:' + (pm.app || '') : pm.m === 'card' || pm.m === 'forex' ? pm.m + ':' + (pm.card || '') : pm.m === 'bank' ? 'bank:' + (pm.bank || '') : pm.m; },
  myCards() { return (S.settings.cards ||= []); },
  cardLabel(c) { return `${c.name}${c.last4 ? ' ••' + c.last4 : ''}`; },
  cardsOf(t, who, forex) { // my saved cards + cards this person used before
    const s = new Set(); if (who === t.meId) this.myCards().filter((c) => !forex === (c.type !== 'forex')).forEach((c) => s.add(this.cardLabel(c)));
    const m = forex ? 'forex' : 'card'; [...expenses(t), ...Object.values(t.pexp)].forEach((e) => { if (e.by === who && e.pm?.m === m && e.pm.card) s.add(e.pm.card); }); return [...s];
  },
  appsOf(t, who) { const s = new Set(); expenses(t).forEach((e) => { if (e.by === who && e.pm?.m === 'upi' && e.pm.app) s.add(e.pm.app); }); return [...s, ...this.APPS.filter((a) => !s.has(a))]; },
  last(t, who) { return (t.pmLast ||= {})[who] || null; },
  remember(t, who, pm) { if (pm && pm.m && who !== 'kitty') { (t.pmLast ||= {})[who] = { m: pm.m, app: pm.app, card: pm.card, bank: pm.bank }; } },
  /* the form section — st = { pm, by, c (currency), pw } is changed in place */
  html() { return `<div class="fl pm-box" id="pm-box"><span>Mode of payment <small class="mut">(for tallying accounts)</small></span><div id="pm-in"></div></div>`; },
  render(b, t, st) {
    const box = $('#pm-in', b); if (!box) return; const H = t.meta.home;
    if (st.by === 'kitty') { st.pm = { m: 'kitty' }; box.innerHTML = '<p class="small mut">🏦 Paid from kitty cash</p>'; return; }
    if (st.pm?.m === 'kitty') st.pm = null;
    const pm = st.pm || {}; const me_ = st.by === t.meId; let sub = '';
    if (pm.m === 'cash' && me_) { const cw = Wallet.list(t).filter((w) => w.e !== '💳'); if (!st.pw || !cw.some((w) => w.id === st.pw)) st.pw = (cw.find((w) => w.cur === st.c) || cw[0])?.id || null;
      sub = `<small class="mut">From which cash</small><div class="chips hscroll">${cw.map((w) => `<button type="button" class="chip ${st.pw === w.id ? 'on' : ''}" data-pw="${w.id}">${w.e} ${esc(w.name)}</button>`).join('')}</div>`; }
    else if (pm.m === 'upi') { const apps = this.appsOf(t, st.by);
      sub = `<small class="mut">Which UPI app</small><div class="chips hscroll">${apps.map((a) => `<button type="button" class="chip ${pm.app === a ? 'on' : ''}" data-app="${esc(a)}">${esc(a)}</button>`).join('')}</div>
        <input id="pm-ref" class="mt" value="${esc(pm.ref || '')}" placeholder="UPI ref / UTR no. (optional)" inputmode="numeric">`; }
    else if (pm.m === 'card' || pm.m === 'forex') { const cards = this.cardsOf(t, st.by, pm.m === 'forex');
      sub = `<small class="mut">Which ${pm.m === 'forex' ? 'forex card' : 'card'}</small><div class="chips hscroll">${cards.map((c) => `<button type="button" class="chip ${pm.card === c ? 'on' : ''}" data-card="${esc(c)}">${esc(c)}</button>`).join('')}<button type="button" class="chip" data-card="+">＋ Add card</button></div>
        <div class="row gap mt">${st.c !== H ? `<input id="pm-chg" class="grow" inputmode="decimal" value="${pm.chg || ''}" placeholder="Charged on statement (${H}) — optional">` : ''}<input id="pm-ref" class="grow" value="${esc(pm.ref || '')}" placeholder="Txn / approval no. (optional)"></div>`; }
    else if (pm.m === 'bank') sub = `<div class="row gap"><input id="pm-bank" class="grow" value="${esc(pm.bank || '')}" placeholder="Bank / account e.g. HDFC savings"><input id="pm-ref" class="grow" value="${esc(pm.ref || '')}" placeholder="UTR / ref (optional)"></div>`;
    else if (pm.m === 'other') sub = `<input id="pm-ref" value="${esc(pm.ref || '')}" placeholder="How? e.g. Paid by hotel, voucher">`;
    box.innerHTML = `<div class="chips wrap pm-m">${this.MODES.map(([k, e, n]) => `<button type="button" class="chip ${pm.m === k ? 'on' : ''}" data-m="${k}">${e} ${n}</button>`).join('')}</div>${sub ? `<div class="pm-sub">${sub}</div>` : ''}`;
    box.onclick = (e) => {
      const x = e.target.closest('[data-m],[data-app],[data-card],[data-pw]'); if (!x) return;
      if (x.dataset.m) { const nm = x.dataset.m; st.pm = nm === pm.m ? null : { m: nm, ...(nm === 'upi' && this.last(t, st.by)?.m === 'upi' ? { app: this.last(t, st.by).app } : {}), ...((nm === 'card' || nm === 'forex') && this.last(t, st.by)?.m === nm ? { card: this.last(t, st.by).card } : {}) }; st.touched = true; return this.render(b, t, st); }
      if (x.dataset.app) { st.pm = { ...pm, app: x.dataset.app }; return this.render(b, t, st); }
      if (x.dataset.pw) { st.pw = x.dataset.pw; return this.render(b, t, st); }
      if (x.dataset.card === '+') return this.addCard(pm.m === 'forex', (lbl) => { st.pm = { ...pm, card: lbl }; this.render(b, t, st); });
      if (x.dataset.card) { st.pm = { ...pm, card: x.dataset.card }; this.render(b, t, st); }
    };
    ['pm-ref', 'pm-chg', 'pm-bank'].forEach((id) => { const el = $('#' + id, box); if (el) el.addEventListener('input', () => { const k = { 'pm-ref': 'ref', 'pm-chg': 'chg', 'pm-bank': 'bank' }[id]; st.pm = { ...st.pm, [k]: k === 'chg' ? parseAmt(el.value) || null : el.value.trim() }; }); });
  },
  value(st) { // clean pm + wallet for saving
    const pm = st.pm && st.pm.m ? Object.fromEntries(Object.entries(st.pm).filter(([, v]) => v !== '' && v != null)) : null;
    let pw = null; const t = T(); if (st.by === t.meId && pm) { if (pm.m === 'cash') pw = st.pw || null; else if (pm.m === 'forex') pw = Wallet.list(t).find((w) => w.e === '💳')?.id || null; }
    return { pm, pw };
  },
  addCard(forex, cb) {
    Sheet.open(`<div class="sh-h"><h3>💳 Add ${forex ? 'forex card' : 'card'}</h3>${closeBtn()}</div>
      <input id="ac-n" placeholder="${forex ? 'e.g. Niyo Global / BookMyForex' : 'e.g. HDFC Tata Neu credit'}"><input id="ac-4" class="mt" inputmode="numeric" maxlength="4" placeholder="Last 4 digits (optional)">
      <p class="mut small">Only the name and last 4 digits — never the full card number. Saved on this phone.</p><button class="btn pri full mt" id="ac-s">Save card</button>`,
    { onMount: (b) => { wireClose(b); setTimeout(() => $('#ac-n', b).focus(), 300);
      $('#ac-4', b).addEventListener('input', (e) => (e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4)));
      $('#ac-s', b).onclick = () => { const n = $('#ac-n', b).value.trim(); if (!n) return toast('Card name?'); const c = { id: uid(5), name: n, last4: $('#ac-4', b).value.trim(), type: forex ? 'forex' : 'card' }; this.myCards().push(c); save(); Sheet.close(); cb && cb(this.cardLabel(c)); }; } });
  },
  /* settle-up / kitty: small "how was it paid" sheet → resolves { pm, pw } or null */
  ask(title, sub, { by, c, preset } = {}) {
    const t = T(); const st = { pm: preset || this.last(t, by), by, c: c || t.meta.home, pw: null };
    return new Promise((res) => { let out = null;
      Sheet.open(`<div class="sh-h"><h3>${title}</h3>${closeBtn()}</div><p class="small">${sub}</p>${this.html()}<button class="btn pri full big" id="pa-ok">Yes, paid ✓</button>`,
      { onClose: () => res(out), onMount: (b) => { wireClose(b); this.render(b, t, st); $('#pa-ok', b).onclick = () => { out = this.value(st); this.remember(t, by, out.pm); save(); Sheet.close(); }; } });
    });
  },
  /* my payments grouped by mode / app / card — to match with bank & card statements */
  mine(t) {
    const H = t.meta.home, g = {};
    const wn = (id) => Wallet.list(t).find((w) => w.id === id)?.name;
    const add = (e, kind) => { if (e.del || e.by !== t.meId) return; const cash = e.pm?.m === 'cash' && e.pw; const k = this.key(e.pm) + (cash ? ':' + e.pw : '');
      const x = (g[k] ||= { pm: e.pm, label: cash && wn(e.pw) ? '💵 ' + wn(e.pw) : e.pm?.m ? this.short(e.pm) : '', n: 0, tot: 0, chg: 0, list: [] }); x.n++; x.tot += expHome(e); x.chg += +(e.pm?.chg || 0); x.list.push({ e, kind }); };
    expenses(t).forEach((e) => add(e, e.k === 'settle' ? 'settle' : 'group')); Object.values(t.pexp).forEach((e) => add(e, 'me'));
    return Object.values(g).sort((a, b) => b.tot - a.tot);
  },
  mineCard(t) {
    const l = this.mine(t), H = t.meta.home; if (!l.length) return '';
    return `<div class="sec-h"><h3>🧾 My payments by mode</h3><small class="mut">to tally accounts</small></div><div class="card">${l.map((x, i) => `<div class="bal" data-act="pmList" data-i="${i}"><span class="big-e">${x.pm?.m ? this.icon(x.pm.m) : '❔'}</span><div class="grow"><b>${esc(x.label ? x.label.replace(/^\S+\s/, '') : 'Mode not set')}</b><small class="mut">${x.n} payment${x.n > 1 ? 's' : ''}${x.chg ? ` · statement ${fmtMoney(x.chg, H)}` : ''}</small></div><b>${fmtMoney(x.tot, H)}</b></div>`).join('')}</div>`;
  },
  list(i) {
    const t = T(), x = this.mine(t)[i], H = t.meta.home; if (!x) return;
    const rows = x.list.slice().sort((a, b) => (a.e.d || '').localeCompare(b.e.d || '') || a.e.c0 - b.e.c0);
    Sheet.open(`<div class="sh-h"><h3>${x.label ? esc(x.label) : '❔ Mode not set'}</h3>${closeBtn()}</div>
      <div class="card mine-sum"><div><small>Payments</small><b>${x.n}</b></div><div><small>Total</small><b>${fmtMoney(x.tot, H)}</b></div><div><small>On statement</small><b>${x.chg ? fmtMoney(x.chg, H) : '—'}</b></div></div>
      <div class="card">${rows.map(({ e, kind }) => `<div class="exp" data-x="${e.id}"><div class="exp-b"><div class="exp-t">${esc(e.k === 'settle' ? 'Settle-up → ' + member(Object.keys(e.sp?.w || {})[0]).name : e.t)}</div><div class="exp-s">${fmtDay(e.d)}${kind === 'me' ? ' · 🔒 only me' : ''}${e.pm?.ref ? ' · ref ' + esc(e.pm.ref) : ''}</div></div><div class="exp-a"><b>${fmtMoney(e.a, e.c)}</b>${e.c !== H ? `<small>${e.pm?.chg ? fmtMoney(e.pm.chg, H) + ' charged' : '≈ ' + fmtMoney(expHome(e), H)}</small>` : ''}</div></div>`).join('')}</div>
      <p class="mut small">Tap a payment to add its mode, ref no. or the amount charged on the statement.</p>`,
    { full: true, onMount: (b) => { wireClose(b); b.addEventListener('click', (ev) => { const r = ev.target.closest('[data-x]'); if (r) { Sheet.close(); Forms.expense(r.dataset.x); } }); } });
  }
};
