/* Safar — app shell, screens, actions */
const VERSION = '1.4.1';
let lastXY = [innerWidth / 2, innerHeight / 2];
document.addEventListener('pointerdown', (e) => { lastXY = [e.clientX, e.clientY]; }, true);

const App = {
  cur: 'home', planDay: 'all', planFilter: 'all', moneyTab: 'list', balUnit: 1, rq: null, dirty: new Set(),

  init() {
    load(); this.applyTheme();
    window.addEventListener('popstate', () => {
      if (Sheet.ignore > 0) { Sheet.ignore--; return; }
      if (Sheet.stack.length) { Sheet.close(true); return; }
      if (Wizard.open) { Wizard.back(); return; }
      if (this.cur !== 'home') this.tab('home', true);
    });
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]'); if (!el) return;
      const f = Act[el.dataset.act]; if (f) { e.preventDefault(); f(el.dataset, el, e); }
    });
    listeners.add((w) => this.onEmit(w));
    $('#nav').innerHTML = [['home', 'Home'], ['plan', 'Plan'], ['map', 'Map'], ['money', 'Money'], ['more', 'More']]
      .map(([k, l]) => `<button data-act="tab" data-t="${k}" id="nav-${k}">${ic(k, 23)}<span>${l}</span></button>`).join('');
    $('#fab').innerHTML = ic('plus', 28);
    if (!S.active || !T()) { Wizard.start(); }
    else this.boot();
    setInterval(() => { if (this.cur === 'home') this.render(); }, 60e3);
    if ('serviceWorker' in navigator && !IS_NATIVE && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) Sync.wake(); });
    window.addEventListener('online', () => { Sync.wake(); if (T()?.code) toast('📶 Back online — syncing…', { ms: 2000 }); });
    window.addEventListener('offline', () => { Sync.setStatus(); if (T()?.code) toast('📴 Offline — keep adding, everything saves on this phone', { ms: 3500 }); });
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {} // ask the phone not to clear our saved data
    try { I18N.init(); } catch (e) { console.error(e); }
    try { Native.init(); } catch (e) { console.error(e); }
  },
  boot() {
    this.tab(this.cur || 'home', true);
    Sync.start();
    const home = T().meta.home;
    if (!S.rates[home] || now() - S.rates[home].ts > 6 * 3600e3) fetchRates(home);
    if (navigator.permissions) navigator.permissions.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') Geo.start(); }).catch(() => {});
    if (!D.LIVE_SHARE) { // feature off: stop any old sharing and tell the group to hide our marker
      for (const tr of Object.values(S.trips)) if (tr.sharing) { tr.sharing = false; if (tr.id === S.active) Geo.stopSharing(); }
      save();
    } else if (T().sharing) Geo.start();
  },
  applyTheme() {
    const th = S.settings.theme === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : S.settings.theme;
    document.documentElement.dataset.theme = th;
    $('meta[name=theme-color]')?.setAttribute('content', th === 'light' ? '#f3f5fb' : '#0a0f1f');
    try { const SB = window.Capacitor?.Plugins?.SystemBars || window.Capacitor?.registerPlugin?.('SystemBars'); SB?.setStyle?.({ style: th === 'light' ? 'LIGHT' : 'DARK' }); } catch (e) {}
  },
  onEmit(w) {
    if (!T()) return;
    if (w === 'geo' || w === 'locs') { this.mapsSoon(); if (this.cur === 'map') this.soon('map'); if (w === 'locs' && this.cur === 'home') this.soon('home'); return; }
    if (w === 'sync') { this.soon(this.cur); return; }
    if (w === 'rates') { this.soon(this.cur); return; }
    this.mapsSoon(); this.soon(this.cur);
  },
  mapsSoon() { clearTimeout(this.mt); this.mt = setTimeout(() => Maps.refresh(), 120); },
  soon(s) { this.dirty.add(s); if (this.rq) return; this.rq = requestAnimationFrame(() => { this.rq = null; const d = [...this.dirty]; this.dirty.clear(); d.forEach((x) => x === this.cur && this.renderScreen(x)); }); },
  render() { this.renderScreen(this.cur); },
  renderScreen(s) {
    if (!T()) return;
    try { ({ home: () => this.renderHome(), plan: () => this.renderPlan(), map: () => this.renderMapUI(), money: () => this.renderMoney(), more: () => this.renderMore() })[s]?.(); }
    catch (e) { console.error(e); }
  },
  tab(name, noPush) {
    if (!noPush && name !== this.cur && name !== 'home') hpush({ tab: name });
    this.cur = name;
    $$('.screen').forEach((s) => s.classList.toggle('on', s.id === 's-' + name));
    $$('#nav button').forEach((b) => b.classList.toggle('on', b.dataset.t === name));
    this.fabVis();
    this.render();
    if (name === 'map') { Maps.initMain($('#bigmap')); Maps.resize(); Geo.start(); }
    if (name === 'home') { Maps.initMini($('#minimap')); Maps.resize(); }
    $('#s-' + name).scrollTop = name === this.cur ? $('#s-' + name).scrollTop : 0;
  },

  fabVis() { $('#fab').classList.toggle('hide', this.cur === 'map' || this.cur === 'more' || (this.cur === 'money' && this.moneyTab !== 'list')); },
  /* ---------------- HOME ---------------- */
  renderHome() {
    const t = T(), m = t.meta, st = tripStatus(t), ps = places(t), done = ps.filter((p) => p.status === 'done').length, tot = ps.length;
    const pct = tot ? Math.round((done * 100) / tot) : 0, mem = people(t), days = tripDays(m);
    const C = 2 * Math.PI * 34, first = (S.profile.name || '').split(' ')[0];
    const flag = D.CUR[m.local]?.[1] || '🌍';
    $('#home-top').innerHTML = `
      <header class="hdr">
        <div><div class="hello">Namaste${first ? ', ' + esc(first) : ''} 👋</div>
        <button class="trip-sw" data-act="trips">${esc(m.name)} ${ic('down', 16)}</button></div>
        <button class="pill s-${Sync.status}${Sync.pending(t) ? ' pend' : ''}" data-act="group">${t.code ? (Sync.status === 'live' && !Sync.pending(t) ? '☁️' : Sync.status === 'live' ? '⏫' : Sync.pending(t) ? '⏳' : '📴') : ic('users', 16)} ${Sync.label(t)}</button>
      </header>
      <div class="hero">
        <div class="hero-l">
          <span class="chip-w">${st.k === 'during' ? '🟢 ' : st.k === 'before' ? '⏳ ' : ''}${st.txt}</span>
          <h1>${flag} ${esc(m.dest || m.name)}</h1>
          <div class="hero-d">${days.length ? `${fmtDay(days[0])} → ${fmtDay(days[days.length - 1])} · ${days.length} day${days.length > 1 ? 's' : ''}` : 'Add trip dates'}</div>
          <div class="hero-s"><span>📍 ${tot} places</span><span>👥 ${mem.length}</span>${m.local && m.local !== m.home ? `<span>💱 ${m.local}</span>` : ''}</div>
        </div>
        <div class="ring"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34" class="rb"/><circle cx="40" cy="40" r="34" class="rf" style="stroke-dasharray:${C};stroke-dashoffset:${C * (1 - pct / 100)}"/></svg>
          <div class="ring-t"><b>${pct}%</b><small>${done}/${tot}</small></div></div>
      </div>
      <div class="quick">
        <button data-act="placeForm"><span class="qi" style="--q:#8b5cf6">📍</span>Add place</button>
        <button data-act="expForm"><span class="qi" style="--q:#f59e0b">💸</span>Expense</button>
        <button data-act="tool" data-k="conv"><span class="qi" style="--q:#06b6d4">💱</span>Convert</button>
        <button data-act="tool" data-k="sos"><span class="qi" style="--q:#f43f5e">🆘</span>SOS</button>
      </div>`;
    const lg = $('#mini-legend');
    if (lg) lg.innerHTML = `<span class="lg ok">✓ ${done} done</span><span class="lg pe">⏳ ${ps.filter((p) => p.status === 'pending').length} pending</span>${t.code && D.LIVE_SHARE ? `<span class="lg mb">👥 ${Object.entries(t.locs).filter(([id, l]) => id !== t.meId && l && !l.off && now() - l.ts < 5 * 60e3).length} live</span>` : ''}`;

    // up next
    const today = todayIn(m.tz); const ref = days.includes(today) ? today : st.k === 'before' ? days[0] : null;
    const next = ps.find((p) => p.status === 'pending' && p.day === ref) || ps.find((p) => p.status === 'pending' && p.day) || ps.find((p) => p.status === 'pending');
    const b = balances(t)[t.meId] || { net: 0, spent: 0 }; const ss = spendStats(t);
    const pk = t.packing.length ? t.packing.filter((x) => x.done).length : 0;
    let html = '';
    if (next) {
      const cat = D.PLACE_CATS[next.cat] || D.PLACE_CATS.sight; const di = days.indexOf(next.day); const dd = Geo.pos && next.lat != null ? dist(Geo.pos, next) : null;
      html += `<div class="card next">
        <div class="lbl">UP NEXT ${di >= 0 ? `· DAY ${di + 1}` : '· WISHLIST'}${next.time ? ' · ' + next.time : ''}</div>
        <div class="next-n" data-act="placeSheet" data-id="${next.id}"><span class="big-e">${cat[0]}</span><div><b>${esc(next.name)}</b>${next.notes ? `<small>${esc(next.notes)}</small>` : ''}${dd != null ? `<small>📍 ${fmtDist(dd)} away</small>` : ''}</div></div>
        <div class="row gap"><button class="btn ok grow" data-act="setStatus" data-id="${next.id}" data-st="done">${ic('check', 18)} Mark done</button>${next.lat != null ? `<button class="btn pri grow" data-act="nav" data-id="${next.id}">${ic('nav', 18)} Navigate</button>` : ''}</div>
      </div>`;
    } else if (tot) html += `<div class="card next done-all"><div class="big-e">🏆</div><b>All places covered!</b><small class="mut">Add more from the Plan tab.</small></div>`;
    else html += `<div class="card empty"><div class="big-e">🗺️</div><b>No places yet</b><small class="mut">Add places you want to visit — they show on the map and you can tick them off.</small><button class="btn pri" data-act="placeForm">${ic('plus', 18)} Add first place</button></div>`;

    html = Head.card(t) + html;
    const hotel = Bookings.tonight(t); if (hotel) html += `<div class="card row-card" data-act="bookingDriver" data-id="${hotel.id}"><span class="big-e">🏨</span><div class="grow"><small class="mut">TONIGHT</small><b>${esc(hotel.title)}</b></div><span class="btn sm pri">🚕 Driver card</span></div>`;
    html += this.todayCard(t);
    html += Board.homeCard(t);
    html += `<div class="grid2">
      <div class="card tile" data-act="tab" data-t="money"><div class="lbl">TRIP SPEND</div><div class="tv">${fmtMoney(ss.total, m.home)}</div>
        <small class="${b.net > 0.5 ? 'gtxt' : b.net < -0.5 ? 'rtxt' : 'mut'}">${b.net > 0.5 ? 'You get back ' + fmtMoney(b.net, m.home) : b.net < -0.5 ? 'You owe ' + fmtMoney(-b.net, m.home) : 'All settled ✓'}</small>
        ${m.budget ? `<div class="bar"><i style="width:${Math.min(100, (ss.total / m.budget) * 100)}%;${ss.total > m.budget ? 'background:var(--bad)' : ''}"></i></div><small class="mut">of ${fmtMoney(m.budget, m.home)} budget</small>` : ''}</div>
      <div class="card tile" data-act="tool" data-k="wx"><div class="lbl">LOCAL TIME</div><div class="tv">${m.tz ? timeIn(m.tz) : '--'}</div>
        <small class="mut">🇮🇳 ${timeIn('Asia/Kolkata')} IST${m.tz ? ' · ' + tzDiffText(m.tz) : ''}</small><div id="home-wx" class="mut small">🌤️ …</div></div>
    </div>`;
    if (days.length) {
      html += `<div class="sec-h"><h3>Day by day</h3><button class="link" data-act="tab" data-t="plan">See plan ${ic('chevR', 16)}</button></div><div class="hscroll">` +
        days.map((d, i) => { const l = ps.filter((p) => p.day === d), dn = l.filter((p) => p.status === 'done').length;
          return `<div class="daycard ${d === today ? 'today' : ''}" data-act="planDay" data-d="${d}" style="--dc:${D.DAY_COLORS[i % D.DAY_COLORS.length]}"><small>DAY ${i + 1}</small><b>${fmtDay(d, { weekday: 'short', day: 'numeric', month: 'short' })}</b><div class="bar"><i style="width:${l.length ? (dn / l.length) * 100 : 0}%"></i></div><small>${dn}/${l.length} done</small></div>`; }).join('') + '</div>';
    }
    html += `<div class="card row-card" data-act="tool" data-k="pack"><span class="big-e">🧳</span><div class="grow"><b>Packing list</b><div class="bar"><i style="width:${t.packing.length ? (pk / t.packing.length) * 100 : 0}%"></i></div></div><small class="mut">${pk}/${t.packing.length}</small></div>`;
    $('#home-bottom').innerHTML = html;
    if (m.lat != null) weather(m.lat, m.lng).then((w) => { const el = $('#home-wx'); if (el && w?.current) { const x = D.WX[w.current.weather_code] || ['🌡️', '']; el.textContent = `${x[0]} ${Math.round(w.current.temperature_2m)}°C ${x[1]}`; } else if (el) el.textContent = ''; });
    else $('#home-wx').textContent = '';
  },

  /* ---------------- PLAN ---------------- */
  renderPlan() {
    const t = T(), days = tripDays(t.meta), ps = places(t), done = ps.filter((p) => p.status === 'done').length;
    const today = todayIn(t.meta.tz);
    if (this.planDay !== 'all' && this.planDay !== 'w' && !days.includes(this.planDay)) this.planDay = 'all';
    const chips = [['all', 'All days']].concat(days.map((d, i) => [d, `D${i + 1} · ${fmtDay(d, { day: 'numeric', month: 'short' })}`]), [['w', '☆ Wishlist']]);
    const secs = this.planDay === 'all' ? [...days, 'w'] : [this.planDay];
    const fl = (p) => this.planFilter === 'all' || (this.planFilter === 'pending' ? p.status === 'pending' : p.status === 'done');
    let html = `<header class="hdr"><div><h2>Itinerary</h2><small class="mut">${done} of ${ps.length} places done</small></div>
      <div class="row gap"><button class="ib" data-act="tab" data-t="map" title="Map">${ic('map', 20)}</button><button class="ib pri" data-act="placeForm">${ic('plus', 20)}</button></div></header>
      <div class="bar big"><i style="width:${ps.length ? (done / ps.length) * 100 : 0}%"></i></div>
      <div class="chips hscroll">${chips.map(([k, l]) => `<button class="chip ${this.planDay === k ? 'on' : ''} ${k === today ? 'today' : ''}" data-act="planDay" data-d="${k}">${l}</button>`).join('')}</div>
      <div class="seg">${[['all', 'All'], ['pending', '⏳ Pending'], ['done', '✅ Done']].map(([k, l]) => `<button class="${this.planFilter === k ? 'on' : ''}" data-act="planFilter" data-f="${k}">${l}</button>`).join('')}</div>`;
    for (const sec of secs) {
      const list = ps.filter((p) => (sec === 'w' ? !p.day || !days.includes(p.day) : p.day === sec));
      const di = days.indexOf(sec), dc = di >= 0 ? D.DAY_COLORS[di % D.DAY_COLORS.length] : '#94a3b8';
      const dn = list.filter((p) => p.status === 'done').length; const shown = list.filter(fl);
      if (this.planDay === 'all' && sec === 'w' && !list.length) continue;
      html += `<div class="day" style="--dc:${dc}">
        <div class="day-h"><div><b>${sec === 'w' ? '☆ Wishlist / Ideas' : `Day ${di + 1}`}</b>${sec !== 'w' ? `<small>${fmtDay(sec, { weekday: 'long', day: 'numeric', month: 'short' })}${sec === today ? ' · TODAY' : ''}</small>` : '<small>Not scheduled yet</small>'}</div>
          <div class="row"><span class="cnt">${dn}/${list.length}</span>${sec !== 'w' ? `<button class="ib sm" data-act="diary" data-d="${sec}" title="Diary & photos">📔</button>` : ''}${list.length > 1 && sec !== 'w' ? `<button class="ib sm" data-act="sortDay" data-d="${sec}" title="Sort by time">${ic('sort', 16)}</button>` : ''}<button class="ib sm" data-act="mapDay" data-d="${sec}">${ic('map', 16)}</button><button class="ib sm" data-act="placeForm" data-day="${sec === 'w' ? '' : sec}">${ic('plus', 16)}</button></div></div>
        <div class="bar"><i style="width:${list.length ? (dn / list.length) * 100 : 0}%"></i></div>
        ${sec !== 'w' ? Bookings.events(t, sec).map((ev) => `<div class="tl-ev" data-act="bookingOpen" data-id="${ev.b.id}"><span>${ev.e}</span>${ev.tm ? `<b>${ev.tm}</b>` : ''}<span class="grow">${esc(ev.txt)}</span>${ev.b.type === 'hotel' && (ev.b.addr || ev.b.vi) ? '<small>🚕</small>' : ''}</div>`).join('') : ''}
        <div class="tl-list">${shown.map((p, i) => (i ? this.legBetween(shown[i - 1], p) : '') + this.tlItem(p, list.indexOf(p) + 1)).join('') || `<div class="tl-empty" data-act="placeForm" data-day="${sec === 'w' ? '' : sec}">${list.length ? 'Nothing in this filter' : '+ Add a place for this day'}</div>`}</div>
      </div>`;
    }
    $('#s-plan').innerHTML = html;
  },
  legBetween(a, b) { // #20 rough distance & travel time between two stops (no internet needed)
    if (a.lat == null || b.lat == null) return ''; const d = (dist(a, b) || 0) * 1.3; if (d < 60) return '';
    const walk = Math.round(d / 80), car = Math.round(d / 330 + 4);
    return `<div class="tl-leg" data-act="legNav" data-a="${a.id}" data-b="${b.id}">${d < 1600 ? `🚶 ${walk} min` : `🚗 ~${car} min`} · ${fmtDist(d)}${d >= 1600 && d < 3500 ? ` <span class="mut">(walk ${walk} min)</span>` : ''}</div>`;
  },
  tlItem(p, n) {
    const cat = D.PLACE_CATS[p.cat] || D.PLACE_CATS.sight; const dd = Geo.pos && p.lat != null ? dist(Geo.pos, p) : null; const t = T();
    return `<div class="tl st-${p.status || 'pending'}">
      <button class="chk" data-act="toggleDone" data-id="${p.id}" aria-label="done">${p.status === 'skip' ? '–' : ic('check', 18)}</button>
      <div class="tl-b" data-act="placeSheet" data-id="${p.id}">
        <div class="tl-top"><span class="num">${n}</span>${p.time ? `<span class="tm">${p.time}</span>` : ''}<span>${cat[0]} ${cat[1]}</span></div>
        <div class="tl-n">${esc(p.name)}</div>
        ${p.notes ? `<div class="tl-note">${esc(p.notes)}</div>` : ''}
        <div class="tl-m">${dd != null ? `<span>📍 ${fmtDist(dd)}</span>` : ''}${p.cost ? `<span>💰 ${fmtMoney(p.cost, t.meta.local || t.meta.home)}</span>` : ''}${p.status === 'done' && p.doneBy ? `<span>✓ ${esc(member(p.doneBy).name.split(' ')[0])} · ${ago(p.doneAt)}</span>` : ''}${p.lat == null ? '<span class="mut">no location</span>' : ''}</div>
      </div>
      ${p.lat != null ? `<button class="ib sm nav" data-act="nav" data-id="${p.id}">${ic('nav', 17)}</button>` : ''}
    </div>`;
  },

  /* ---------------- MAP overlay ---------------- */
  renderMapUI() {
    const t = T(), days = tripDays(t.meta), ps = places(t);
    const chips = [['all', 'All']].concat(days.map((d, i) => [d, 'Day ' + (i + 1)]), [['w', '☆']]);
    const vis = Maps.day === 'all' ? ps : ps.filter((p) => (Maps.day === 'w' ? !p.day : p.day === Maps.day));
    const friends = Object.entries(t.locs).filter(([id, l]) => id !== t.meId && l && !l.off && l.lat != null && t.members[id] && !t.members[id].del);
    $('#map-ui').innerHTML = `
      <div class="map-top"><div class="chips hscroll">${chips.map(([k, l]) => `<button class="chip glass ${Maps.day === k ? 'on' : ''}" data-act="mapDay" data-d="${k}">${l}</button>`).join('')}</div>
        <div class="legend glass"><span class="lg ok">✓ ${vis.filter((p) => p.status === 'done').length}</span><span class="lg pe">⏳ ${vis.filter((p) => p.status === 'pending').length}</span>${vis.some((p) => p.status === 'skip') ? `<span class="lg sk">– ${vis.filter((p) => p.status === 'skip').length}</span>` : ''}</div></div>
      <div class="map-btns">
        <button class="ib glass" data-act="mapStyle" title="Map style">${ic('layers', 20)}</button>
        <button class="ib glass" data-act="fit" title="Fit">${ic('fit', 20)}</button>
        <button class="ib glass ${Geo.pos ? 'blue' : ''}" data-act="locate" title="My location">${ic('locate', 20)}</button>
        <button class="ib glass ${t.code ? (Sync.status === 'live' ? 'green' : '') : ''}" data-act="group" title="Group">${ic('users', 20)}</button>
      </div>
      ${!D.LIVE_SHARE ? '' : t.code ? `<div class="map-people hscroll">
        <button class="mp-me glass ${t.sharing ? 'on' : ''}" data-act="toggleShare"><span class="dot"></span>${t.sharing ? (t.sharing === 'saver' ? 'Sharing · saver' : 'Sharing live') : 'Share my location'}</button>
        ${friends.map(([id, l]) => { const m = member(id); const fresh = now() - l.ts < 5 * 60e3;
          return `<button class="mp glass" data-act="findMember" data-id="${id}"><span class="av" style="--c:${m.color}">${esc(initials(m.name))}${fresh ? '<i></i>' : ''}</span><span><b>${esc(m.name.split(' ')[0])}</b><small>${Geo.pos ? fmtDist(dist(Geo.pos, l)) + ' · ' : ''}${ago(l.ts)}</small></span></button>`; }).join('')}
        ${!friends.length ? `<span class="glass mp-hint">Friends appear here when they share location</span>` : ''}
      </div>` : `<div class="map-people"><button class="mp-me glass" data-act="group">👥 Start group — see friends live</button></div>`}
      ${!ps.length ? `<div class="map-hint glass">Long-press on the map to add a place 📍</div>` : ''}
      ${Geo.err ? `<div class="map-hint glass warn">📍 ${esc(Geo.err)} — allow location in phone settings</div>` : ''}`;
  },

  /* ---------------- MONEY ---------------- */
  renderMoney() {
    const t = T(), m = t.meta, ss = spendStats(t), bal = balances(t), my = bal[t.meId] || { net: 0, spent: 0 }, ppl = people(t);
    const loc = m.local && m.local !== m.home ? convert(ss.total, m.home, m.local) : null;
    let html = `<header class="hdr"><div><h2>Money</h2><small class="mut">${ss.count} expenses · ${ppl.length} people</small></div>
      <div class="row gap"><button class="ib" data-act="moneyShare">${ic('share', 20)}</button><button class="ib pri" data-act="expForm">${ic('plus', 20)}</button></div></header>
      <div class="money-hero">
        <div class="lbl">TOTAL TRIP SPEND</div><div class="mh-v">${fmtMoney(ss.total, m.home)}</div>
        ${loc != null ? `<div class="mh-l">≈ ${fmtMoney(loc, m.local)}</div>` : ''}
        <div class="mh-row"><div><small>My share</small><b>${fmtMoney(my.spent, m.home)}</b></div><div><small>${my.net >= 0 ? 'I get back' : 'I owe'}</small><b class="${my.net > 0.5 ? 'gtxt' : my.net < -0.5 ? 'rtxt' : ''}">${fmtMoney(Math.abs(my.net), m.home)}</b></div>
        <div data-act="budget"><small>Budget</small><b>${m.budget ? fmtMoney(m.budget - ss.total, m.home) + ' left' : 'Set ›'}</b></div></div>
        ${m.budget ? `<div class="bar light"><i style="width:${Math.min(100, (ss.total / m.budget) * 100)}%"></i></div>` : ''}
      </div>
      <div class="seg">${[['list', 'Expenses'], ['bal', 'Balances'], ['stats', 'Stats'], ['mine', 'Mine']].map(([k, l]) => `<button class="${this.moneyTab === k ? 'on' : ''}" data-act="moneyTab" data-k="${k}">${l}</button>`).join('')}</div>`;
    if (this.moneyTab === 'list') html += `<div class="qchips"><small class="mut">Quick add & split</small><div class="chips hscroll">
        ${[['flight', '✈️ Flight'], ['hotel', '🏨 Hotel']].map(([k, l]) => `<button class="chip bk" data-act="bookForm" data-k="${k}">${l}</button>`).join('')}
        ${['food', 'transport', 'tickets', 'shopping', 'sim', 'other'].map((k) => { const c = D.EXP_CATS[k]; return `<button class="chip" data-act="expQuick" data-c="${k}">${c[0]} ${k === 'transport' ? 'Ride' : c[1]}</button>`; }).join('')}
        <button class="chip" data-act="persForm">🔒 Only me</button></div></div>` + this.expList(t);
    else if (this.moneyTab === 'bal') html += this.balView(t, bal);
    else if (this.moneyTab === 'mine') html += this.mineView(t, bal);
    else html += this.statsView(t, ss);
    $('#s-money').innerHTML = html;
  },
  expList(t) {
    const list = expenses(t); if (!list.length) return `<div class="card empty"><div class="big-e">💸</div><b>No expenses yet</b><small class="mut">Add what you spend — in any currency. Splits & who-owes-whom are calculated automatically.</small><button class="btn pri" data-act="expForm">${ic('plus', 18)} Add expense</button></div>`;
    const g = {}; list.forEach((e) => (g[e.d || '—'] ||= []).push(e)); const days = tripDays(t.meta);
    const nm = (id) => (id === 'kitty' ? '🏦 Kitty' : member(id).name);
    return Object.entries(g).map(([d, l]) => {
      const di = days.indexOf(d); const tot = l.filter((e) => e.k !== 'settle').reduce((s, e) => s + expHome(e), 0);
      return `<div class="eg-h"><b>${d === '—' ? 'No date' : fmtDay(d, { weekday: 'short', day: 'numeric', month: 'short' })}${di >= 0 ? ` · Day ${di + 1}` : ''}</b><small>${fmtMoney(tot, t.meta.home)}</small></div>` +
        l.map((e) => {
          if (e.k === 'settle') { const to = Object.keys(e.sp?.w || {})[0]; return `<div class="exp settle" data-act="expForm" data-id="${e.id}"><div class="exp-ic">${to === 'kitty' || e.by === 'kitty' ? '🏦' : '🤝'}</div><div class="exp-b"><div class="exp-t">${esc(nm(e.by))} → ${esc(nm(to))}</div><div class="exp-s">${to === 'kitty' ? 'Put in kitty' : e.by === 'kitty' ? 'Kitty return' : 'Settlement'}${e.pm && e.by !== 'kitty' ? ' · ' + esc(PayMode.short(e.pm)) : ''}</div></div><div class="exp-a"><b>${fmtMoney(e.a, e.c)}</b></div></div>`; }
          const c = D.EXP_CATS[e.cat] || D.EXP_CATS.other; const sh = Object.keys(shares(e)); const n = sh.length;
          return `<div class="exp" data-act="expForm" data-id="${e.id}"><div class="exp-ic" style="--q:${c[2]}">${c[0]}</div>
            <div class="exp-b"><div class="exp-t">${esc(e.t || c[1])}</div><div class="exp-s">${e.bk ? '📄 ' : e.pid ? '📍 ' : ''}${Photos.has(t, e.id) ? '📷 ' : ''}${esc(nm(e.by))} paid${e.pm && e.by !== 'kitty' ? ' · ' + esc(PayMode.short(e.pm)) : ''} · ${e.sp?.u ? '👫 by couple' : e.sp?.it ? '🧾 items' : n > 1 ? 'split ' + n : n === 1 && sh[0] === e.by ? 'personal' : 'for ' + esc(nm(sh[0]))}</div></div>
            <div class="exp-a"><b>${fmtMoney(e.a, e.c)}</b>${e.c !== t.meta.home ? `<small>${fmtMoney(expHome(e), t.meta.home)}</small>` : ''}</div></div>`;
        }).join('');
    }).join('');
  },
  balView(t, bal) {
    const H = t.meta.home, ppl = people(t), hasU = ppl.some((p) => p.unit), byU = hasU && this.balUnit;
    const rows = byU ? Object.entries(balancesByUnit(bal, t)).map(([k, x]) => ({ key: k, name: unitName(k, t), x, color: member(units(t)[k]?.[0] || k).color, mine: unitKey(me(t)) === k }))
      : ppl.map((p) => ({ key: p.id, name: p.name + (p.id === t.meId ? ' (you)' : ''), x: bal[p.id] || { paid: 0, share: 0, net: 0 }, color: p.color, p, mine: p.id === t.meId }));
    let h = Kitty.card(t);
    h += `<div class="row gap mini bal-tools">${hasU ? `<div class="seg sm grow">${[[0, '👤 Person'], [1, '👫 Couple']].map(([k, l]) => `<button data-act="balUnit" data-k="${k}" class="${(+!!byU) === k ? 'on' : ''}">${l}</button>`).join('')}</div>` : ''}<button class="btn ghost sm" data-act="couples">👫 ${hasU ? 'Edit couples' : 'Make couples'}</button></div>`;
    h += `<div class="card">${rows.map((r) => `<div class="bal" ${r.p ? `data-act="upiEdit" data-id="${r.p.id}"` : ''}><span class="av" style="--c:${r.color}">${esc(byU ? '👫' : initials(r.p ? r.p.name : r.name))}</span><div class="grow"><b>${esc(r.name)}</b><small class="mut">paid ${fmtMoney(r.x.paid, H)} · share ${fmtMoney(r.x.share, H)}${r.x.kitty ? ` · 🏦 ${fmtMoney(r.x.kitty, H)}` : ''}${r.p?.upi ? ' · 💳 UPI' : ''}</small></div>
        <b class="${r.x.net > 0.5 ? 'gtxt' : r.x.net < -0.5 ? 'rtxt' : 'mut'}">${r.x.net > 0.5 ? '+' : ''}${Math.abs(r.x.net) < 0.5 ? '✓' : fmtMoney(r.x.net, H)}</b></div>`).join('')}
      <button class="btn ghost full" data-act="addPerson">${ic('plus', 16)} Add person</button></div>`;
    const plan = settlePlan(byU ? balancesByUnit(bal, t) : bal);
    const myUnit = unitKey(me(t));
    const pick = (key, prefMe) => (byU ? (units(t)[key] || [key]).slice().sort((a, b) => (a === t.meId ? -1 : b === t.meId ? 1 : 0))[0] : key); // a real person in a unit
    const payee = (key) => (byU ? (units(t)[key] || [key]).map((id) => t.members[id]).find((x) => x?.upi)?.id || pick(key) : key);
    h += `<div class="sec-h"><h3>Settle up</h3><small class="mut">fewest payments</small></div>`;
    h += plan.length ? plan.map((x) => { const from = pick(x.from), to = payee(x.to), iPay = byU ? x.from === myUnit : x.from === t.meId, iGet = byU ? x.to === myUnit : x.to === t.meId;
      const nmF = byU ? unitName(x.from, t) : member(x.from).name, nmT = byU ? unitName(x.to, t) : member(x.to).name; const upi = member(to).upi && H === 'INR';
      return `<div class="card settle-row"><span class="av" style="--c:${member(from).color}">${esc(byU ? '👫' : initials(nmF))}</span><div class="grow"><b>${esc(nmF)}</b> pays <b>${esc(nmT)}</b><div class="tv">${fmtMoney(x.amt, H)}</div>${t.meta.local && t.meta.local !== H ? `<small class="mut">≈ ${fmtMoney(convert(x.amt, H, t.meta.local), t.meta.local)}</small>` : ''}
        <div class="row gap mini">${iPay ? (upi ? `<button class="btn pri sm" data-act="upiPay" data-from="${from}" data-to="${to}" data-amt="${x.amt}">💳 Pay via UPI</button>` : H === 'INR' ? `<button class="link" data-act="upiEdit" data-id="${to}">+ Add ${esc(member(to).name.split(' ')[0])}'s UPI</button>` : '') : ''}${iGet ? `<button class="btn ghost sm" data-act="upiAsk" data-from="${from}" data-amt="${x.amt}">💬 Ask</button>` : ''}</div></div>
        <button class="btn ok sm" data-act="settle" data-from="${from}" data-to="${to}" data-amt="${x.amt}">Paid ✓</button></div>`; }).join('')
      : `<div class="card empty small"><div class="big-e">🤝</div><b>Everyone is settled</b></div>`;
    if (H === 'INR' && !me(t).upi) h += `<button class="btn ghost full" data-act="upiEdit" data-id="${t.meId}">💳 Add my UPI ID — friends pay you in one tap</button>`;
    return h;
  },
  statsView(t, ss) {
    const H = t.meta.home; if (!ss.total) return `<div class="card empty"><div class="big-e">📊</div><b>Stats appear after your first expense</b></div>`;
    const cats = Object.entries(ss.byCat).sort((a, b) => b[1] - a[1]); const R = 54, C = 2 * Math.PI * R; let off = 0;
    const segs = cats.map(([k, v]) => { const c = (D.EXP_CATS[k] || D.EXP_CATS.other)[2]; const len = (v / ss.total) * C; const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${c}" stroke-width="20" stroke-dasharray="${Math.max(0, len - 2)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`; off += len; return s; }).join('');
    const days = Object.entries(ss.byDay).sort((a, b) => a[0].localeCompare(b[0])); const mx = Math.max(...days.map((d) => d[1]));
    const td = tripDays(t.meta); const bal = balances(t);
    return `<div class="card"><div class="donut"><svg viewBox="0 0 140 140">${segs}</svg><div class="dc"><small>Total</small><b>${fmtShort(ss.total, H)}</b></div></div>
      ${cats.map(([k, v]) => { const c = D.EXP_CATS[k] || D.EXP_CATS.other; return `<div class="leg"><span class="sw" style="background:${c[2]}"></span>${c[0]} ${c[1]}<span class="grow"></span><b>${fmtMoney(v, H)}</b><small class="mut">${Math.round((v / ss.total) * 100)}%</small></div>`; }).join('')}</div>
      <div class="sec-h"><h3>Per day</h3><small class="mut">avg ${fmtMoney(ss.total / Math.max(1, days.length), H)}</small></div>
      <div class="card bars">${days.map(([d, v]) => `<div class="bc"><small>${fmtShort(v, H)}</small><i style="height:${(v / mx) * 100}%"></i><span>${d === '—' ? '—' : td.indexOf(d) >= 0 ? 'D' + (td.indexOf(d) + 1) : fmtDay(d, { day: 'numeric', month: 'short' })}</span></div>`).join('')}</div>
      <div class="sec-h"><h3>Per person</h3></div>
      <div class="card">${people(t).map((m) => { const v = bal[m.id]?.spent || 0; return `<div class="leg"><span class="av sm" style="--c:${m.color}">${esc(initials(m.name))}</span>${esc(m.name)}<span class="grow"></span><b>${fmtMoney(v, H)}</b></div><div class="bar thin"><i style="width:${(v / ss.total) * 100}%;background:${m.color}"></i></div>`; }).join('')}</div>
      <button class="btn ghost full" data-act="report">📊 Download Excel report</button>`;
  },
  mineView(t, bal) {
    const H = t.meta.home, my = bal[t.meId] || { spent: 0 }; const pl = Object.values(t.pexp).filter((e) => !e.del).sort((a, b) => (b.d || '').localeCompare(a.d || '') || b.c0 - a.c0);
    const pt = pl.reduce((s, e) => s + expHome(e), 0);
    let h = `<div class="card mine-sum"><div><small>My share (group)</small><b>${fmtMoney(my.spent, H)}</b></div><div><small>Only me</small><b>${fmtMoney(pt, H)}</b></div><div><small>My total</small><b>${fmtMoney(my.spent + pt, H)}</b></div></div>`;
    h += `<div class="sec-h"><h3>👛 My wallet</h3><button class="link" data-act="walletMove">${ic('plus', 15)} Add / ATM / Count</button></div><div class="card">` +
      Wallet.list(t).map((w) => { const v = Wallet.bal(t, w.id); return `<div class="bal" data-act="walletMove" data-to="${w.id}"><span class="big-e">${w.e}</span><div class="grow"><b>${esc(w.name)}</b>${w.cur !== H ? `<small class="mut">≈ ${fmtMoney(convert(v, w.cur, H) || 0, H)}</small>` : ''}</div><b class="${v < 0 ? 'rtxt' : ''}">${fmtMoney(v, w.cur)}</b></div>`; }).join('') +
      `<small class="mut">Only on this phone. Choose 💵 Cash or 🌐 Forex card in "Mode of payment" and it's taken from here.</small></div>`;
    const tx = t.wallet.tx.slice(-5).reverse(); const wn = (id) => Wallet.list(t).find((w) => w.id === id);
    if (tx.length) h += `<div class="card small">${tx.map((x) => `<div class="leg"><span>${x.from ? '🏧' : x.note === 'Counted' ? '🔢' : '➕'}</span><span class="grow">${x.from ? `${esc(wn(x.from)?.name || '')} → ` : ''}${esc(wn(x.to)?.name || '')}${x.note && x.note !== 'Counted' ? ` · <span class="mut">${esc(x.note)}</span>` : ''}</span><b>${x.ato >= 0 ? '+' : ''}${fmtMoney(x.ato, wn(x.to)?.cur || H)}</b></div>`).join('')}</div>`;
    h += PayMode.mineCard(t);
    h += `<div class="sec-h"><h3>🔒 Only-me expenses</h3><button class="link" data-act="persForm">${ic('plus', 15)} Add</button></div>`;
    h += pl.length ? pl.map((e) => { const c = D.EXP_CATS[e.cat] || D.EXP_CATS.other; return `<div class="exp" data-act="expForm" data-id="${e.id}"><div class="exp-ic" style="--q:${c[2]}">${c[0]}</div><div class="exp-b"><div class="exp-t">${esc(e.t)}</div><div class="exp-s">${fmtDay(e.d)}${e.pm ? ' · ' + esc(PayMode.short(e.pm)) : e.pw && wn(e.pw) ? ' · ' + wn(e.pw).e + ' ' + esc(wn(e.pw).name) : ''}</div></div><div class="exp-a"><b>${fmtMoney(e.a, e.c)}</b>${e.c !== H ? `<small>${fmtMoney(expHome(e), H)}</small>` : ''}</div></div>`; }).join('')
      : `<div class="card empty small"><b>Shopping for home, gifts…</b><small class="mut">Things you don't split. Never shared with the group.</small></div>`;
    return h;
  },
  todayCard(t) { // #15 today's money at a glance
    const d = todayIn(t.meta.tz), H = t.meta.home; const l = expenses(t).filter((e) => e.d === d && e.k !== 'settle'); const pl = Object.values(t.pexp).filter((e) => !e.del && e.d === d);
    if (!l.length && !pl.length) return '';
    const tot = l.reduce((s, e) => s + expHome(e), 0), mine = l.reduce((s, e) => s + (shares(e)[t.meId] || 0), 0) + pl.reduce((s, e) => s + expHome(e), 0);
    return `<div class="card today-card" data-act="tab" data-t="money"><div class="lbl">TODAY</div><div class="row"><div class="grow"><b>${fmtMoney(tot, H)}</b><small class="mut">group spent · ${l.length} bill${l.length > 1 ? 's' : ''}</small></div><div class="right"><b>${fmtMoney(mine, H)}</b><small class="mut">my part</small></div></div></div>`;
  },

  /* ---------------- MORE ---------------- */
  renderMore() {
    const t = T(), m = t.meta;
    const tiles = [['conv', '💱', 'Currency', 'Live rates + cheat sheet', '#06b6d4'], ['pack', '🧳', 'Packing list', `${t.packing.filter((x) => x.done).length}/${t.packing.length} packed`, '#8b5cf6'],
      ['sos', '🆘', 'Emergency', 'Numbers, embassy, SOS', '#f43f5e'], ['group', '👥', 'Group', t.code ? 'Code ' + t.code.slice(0, 4) + '…' : 'Shared plan & money', '#22c55e'],
      ['docs', '📄', 'Bookings & docs', 'Tickets, hotel — price & split', '#f59e0b'], ['phr', '🗣️', 'Phrases', D.PHRASES[m.cc]?.name || 'Local language', '#ec4899'],
      ['wx', '🌤️', 'Weather & time', 'Forecast, world clock', '#3b82f6'], ['split', '🧮', 'Quick split', 'Split any bill fast', '#14b8a6'],
      ['board', '📌', 'Group board', 'Notices, polls, tasks', '#a855f7'], ['food', '🍜', 'Food guide', 'Veg phrases, dishes, prices', '#ef4444'],
      ['mem', '📸', 'Memories', 'Photo diary + trip reel', '#f97316'], ['wallet', '👛', 'My wallet', 'Cash, card, ATM', '#10b981'],
      ['rem', '⏰', 'Reminders', 'Flights, check-out, 9:30 PM spend', '#eab308']];
    $('#s-more').innerHTML = `<header class="hdr"><div><h2>Toolkit</h2><small class="mut">Everything for the trip</small></div><button class="ib" data-act="settings">${ic('more', 20)}</button></header>
      <div class="tools">${tiles.map(([k, e, n, s, c]) => `<button class="tool" data-act="tool" data-k="${k}" style="--q:${c}"><span class="qi">${e}</span><b>${n}</b><small>${esc(s)}</small></button>`).join('')}</div>
      <div class="card list">
        <button class="li" data-act="trips">🧭<span class="grow">My trips</span><small class="mut">${Object.keys(S.trips).length}</small>${ic('chevR', 18)}</button>
        <button class="li" data-act="tripEdit">✏️<span class="grow">Edit trip details</span>${ic('chevR', 18)}</button>
        <button class="li" data-act="settings">⚙️<span class="grow">Settings & backup</span>${ic('chevR', 18)}</button>
      </div>
      <p class="mut small center">Safar v${VERSION} · Maps © OpenStreetMap, CARTO · Weather Open-Meteo · Rates ExchangeRate-API</p>`;
  },

  addPlaceAt(lat, lng) { vibrate(25); Forms.place(null, { lat, lng, day: Maps.day !== 'all' && Maps.day !== 'w' ? Maps.day : '' }, true); }
};

/* ---------------- actions ---------------- */
const Act = {
  tab: (d) => App.tab(d.t),
  planDay: (d) => { App.planDay = d.d; if (App.cur !== 'plan') App.tab('plan'); else App.render(); },
  planFilter: (d) => { App.planFilter = d.f; App.render(); },
  moneyTab: (d) => { App.moneyTab = d.k; App.render(); App.fabVis(); },
  mapDay: (d) => { Maps.day = d.d; if (App.cur !== 'map') App.tab('map'); else App.render(); Maps.refresh(); setTimeout(() => Maps.fit(Maps.main), 80); },
  sortDay: (d) => { sortDayByTime(d.d); toast('Sorted by time'); },
  placeForm: (d) => { Sheet.top()?.wrap.querySelector('.pd') && Sheet.close(); Forms.place(d.id || null, { day: d.day ?? defaultDay() }); },
  placeSheet: (d) => Forms.placeDetail(d.id),
  expForm: (d) => Forms.expense(d.id || null),
  expQuick: (d) => Forms.expense(null, { cat: d.c }),
  persForm: () => Forms.expense(null, {}, { personal: true }),
  pmList: (d) => PayMode.list(+d.i),
  kittyStart: async () => { if (await ask('Start a kitty?', 'A common pot: everyone puts money in, one person keeps the cash, and you choose 🏦 Kitty as "Paid by" for shared bills.', { ok: 'Start' })) { Kitty.ensure(); Kitty.add(); } },
  kittyAdd: () => Kitty.add(),
  kittyMore: () => Kitty.more(),
  couples: () => Couples.edit(),
  balUnit: (d) => { App.balUnit = +d.k; App.render(); },
  upiEdit: (d) => UPI.edit(d.id),
  upiPay: (d) => UPI.pay(d.from, d.to, +d.amt),
  upiAsk: (d) => UPI.ask(d.from, +d.amt),
  walletMove: (d) => Wallet.move(d.to ? { to: d.to } : {}),
  report: () => Report.excel().catch((e) => { console.error(e); toast('Could not make the report'); }),
  moneyShare: () => Sheet.open(`<h3>Share money summary</h3><div class="list card"><button class="li" data-act="shareMoney" data-x="1">💬<span class="grow">Summary for WhatsApp</span>${ic('chevR', 16)}</button><button class="li" data-act="report" data-x="1">📊<span class="grow">Excel report (all expenses)</span>${ic('chevR', 16)}</button></div>`,
    { onMount: (b) => b.querySelectorAll('[data-x]').forEach((x) => x.addEventListener('click', () => Sheet.close(), true)) }),
  bookForm: (d) => Forms.booking({ type: d.k || 'flight' }),
  toggleDone: (d) => { const p = T().places[d.id]; setStatus(d.id, p.status === 'done' ? 'pending' : 'done'); },
  setStatus: (d) => { setStatus(d.id, d.st); if (Maps.main) Maps.main.closePopup(); },
  nav: (d) => { const p = T().places[d.id]; if (p && p.lat != null) openExternal(navUrl(p.lat, p.lng, d.mode || 'walking')); },
  navTo: (d) => openExternal(navUrl(d.lat, d.lng, 'walking')),
  fit: () => Maps.fit(Maps.main),
  locate: async () => { Geo.start(); if (Geo.pos) Maps.flyTo(Geo.pos.lat, Geo.pos.lng, 16); else { toast('Finding you…'); const p = await Geo.once(); if (p) Maps.flyTo(p.lat, p.lng, 16); else toast('📍 Location not available — allow it in settings'); } },
  mapStyle: () => { const o = ['street', 'dark', 'sat']; const n = o[(o.indexOf(S.settings.mapStyle) + 1) % 3]; Maps.setStyle(n); toast({ street: '🗺️ Street map', dark: '🌙 Dark map', sat: '🛰️ Satellite' }[n]); },
  findMember: (d) => { const l = T().locs[d.id]; if (l) { if (App.cur !== 'map') App.tab('map'); setTimeout(() => Maps.flyTo(l.lat, l.lng, 17), 150); } },
  toggleShare: () => Tools.toggleShare(),
  group: () => Tools.group(),
  trips: () => Tools.trips(),
  tripEdit: () => Tools.tripEdit(),
  settings: () => Tools.settings(),
  budget: () => Tools.tripEdit(true),
  tool: (d) => ({ conv: Tools.converter, pack: Tools.packing, sos: Tools.sos, group: Tools.group, docs: Tools.docs, phr: Tools.phrases, wx: Tools.weather, split: Tools.quickSplit, food: Tools.food,
    board: () => Board.open(), mem: () => Memories.gallery(), rem: () => Native.remSheet(), wallet: () => { App.moneyTab = 'mine'; App.tab('money'); } })[d.k]?.call(Tools),
  board: () => Board.open(),
  diary: (d) => Memories.day(d.d),
  driver: (d) => Driver.forPlace(d.id),
  bookingOpen: (d) => { const t = T(); const own = t.docs.find((x) => x.id === d.id); if (own) { if (!Vault.unlocked()) return Vault.unlock().then((ok) => ok && Forms.booking(own)); return Forms.booking(own); } Bookings.detail(d.id); },
  bookingDriver: (d) => { const b = Bookings.all(T()).find((x) => x.id === d.id); if (b) Driver.forBooking(b); },
  legNav: (d) => { const t = T(), a = t.places[d.a], b = t.places[d.b]; if (a && b) openExternal(`https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lng}&destination=${b.lat},${b.lng}&travelmode=${(dist(a, b) || 0) * 1.3 < 1600 ? 'walking' : 'driving'}`); },
  headStart: () => Head.start(),
  headTick: (d) => Head.tick(d.h, d.w),
  headClose: (d) => { const h = T().heads[d.h]; if (h) put('h', { ...h, closed: 1 }); },
  addPerson: () => Tools.addPerson(),
  settle: async (d) => {
    const t = T(); const r = d.pay || await PayMode.ask('🤝 Mark as paid?', `${esc(member(d.from).name)} paid ${esc(member(d.to).name)} <b>${fmtMoney(+d.amt, t.meta.home)}</b>`, { by: d.from, c: t.meta.home });
    if (!r) return;
    put('e', { id: uid(8), c0: now(), k: 'settle', t: 'Settlement', a: +d.amt, c: t.meta.home, r: 1, cat: 'other', by: d.from, sp: { m: 'ex', w: { [d.to]: +d.amt } }, d: todayIn(t.meta.tz), ...(r.pm ? { pm: r.pm } : {}), ...(r.pw ? { pw: r.pw } : {}) });
    toast('🤝 Settlement recorded');
  },
  shareMoney: () => {
    const t = T(), H = t.meta.home, ss = spendStats(t), bal = balances(t), plan = settlePlan(bal);
    let s = `💰 ${t.meta.name} — expenses\nTotal: ${fmtMoney(ss.total, H)}\n\n`;
    people(t).forEach((m) => (s += `${m.name}: spent ${fmtMoney(bal[m.id]?.spent || 0, H)}, paid ${fmtMoney(bal[m.id]?.paid || 0, H)}\n`));
    if (kittyOf(t)) s += `🏦 Kitty cash left: ${fmtMoney(kittyInfo(t).cash, H)}\n`;
    s += plan.length ? '\n🤝 Settle up:\n' + plan.map((x) => `• ${member(x.from).name} → ${member(x.to).name}: ${fmtMoney(x.amt, H)}`).join('\n') : '\n✅ All settled';
    shareText(s + '\n\n— via Safar app');
  },
  fab: () => {
    if (App.cur === 'money') return Forms.expense(null);
    Sheet.open(`<h3>Quick add</h3><div class="qa">
      <button data-act="placeForm" data-x="1"><span class="qi" style="--q:#8b5cf6">📍</span><b>Place</b><small>to itinerary</small></button>
      <button data-act="expForm" data-x="1"><span class="qi" style="--q:#f59e0b">💸</span><b>Expense</b><small>split bill</small></button>
      <button data-act="ping" data-x="1"><span class="qi" style="--q:#22c55e">👋</span><b>Ping group</b><small>“I’m here”</small></button>
      <button data-act="tool" data-k="conv" data-x="1"><span class="qi" style="--q:#06b6d4">💱</span><b>Convert</b><small>currency</small></button>
      <button class="wide" data-act="bookForm" data-k="flight" data-x="1"><span class="qi" style="--q:#0ea5e9">✈️</span><span><b>Booking</b><small>flight, hotel, visa — price, who paid & split</small></span></button></div>`,
    { onMount: (b) => b.querySelectorAll('[data-x]').forEach((x) => x.addEventListener('click', () => Sheet.close(), true)) });
  },
  ping: () => Tools.ping(),
  clearMeet: () => { const t = T(); t.meet = { id: 'mp', lat: null, lng: null, by: t.meId, u: now() }; save(); Sync.push('mp', t.meet); Maps.refresh(); Maps.main?.closePopup(); },
  speak: (d) => { try { const u = new SpeechSynthesisUtterance(d.txt); u.lang = d.lang; u.rate = 0.85; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch (e) { toast('Speech not available'); } },
  call: (d) => openExternal('tel:' + d.n),
  copy: async (d) => { await copyText(d.v); toast('Copied ✓'); },
  ext: (d) => openExternal(d.url)
};
function defaultDay() {
  const t = T(); const days = tripDays(t.meta); const today = todayIn(t.meta.tz);
  if (App.cur === 'plan' && App.planDay !== 'all') return App.planDay === 'w' ? '' : App.planDay;
  return days.includes(today) ? today : days[0] || '';
}
function setStatus(id, st) {
  const t = T(), p = t.places[id]; if (!p) return;
  put('p', { ...p, status: st, doneAt: st === 'done' ? now() : null, doneBy: st === 'done' ? t.meId : null });
  if (st === 'done') { burst(lastXY[0], lastXY[1]); vibrate([20, 40, 30]); toast(`✅ ${esc(p.name)} — done!`); }
  const top = Sheet.top(); if (top && top.body.querySelector('.pd')) Forms.placeDetail(id, true);
}
