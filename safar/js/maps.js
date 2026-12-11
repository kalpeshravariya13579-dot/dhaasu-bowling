/* Safar — Leaflet maps (main + home mini map) */
const Maps = {
  main: null, mini: null, day: 'all', tiles: {}, lay: {},
  styles: {
    street: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'],
    dark: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'],
    sat: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', 'Imagery © Esri'],
    esri: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', '© Esri, OpenStreetMap']
  },
  labels: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  tileFail: 0,
  addTiles(map, name) {
    let st = this.styles[name] || this.styles.street;
    if (name !== 'sat' && this.tileFail > 8) st = this.styles.esri; // OSM blocked → Esri streets
    if (map._tile) map.removeLayer(map._tile); if (map._lab) { map.removeLayer(map._lab); map._lab = null; }
    map._tile = L.tileLayer(st[0], { attribution: st[1], maxZoom: 19 }).addTo(map);
    map._tile.on('tileerror', () => { if (++this.tileFail === 9 && name !== 'sat') { this.addTiles(map, name); } });
    if (name === 'sat') map._lab = L.tileLayer(this.labels, { maxZoom: 19, pane: 'overlayPane' }).addTo(map);
    map.getContainer().classList.toggle('dark-tiles', name === 'dark');
  },
  center() { const m = T()?.meta; return m && m.lat ? [m.lat, m.lng] : [21.0285, 105.8542]; },
  make(el, interactive) {
    if (!window.L) return null;
    const map = L.map(el, { zoomControl: false, attributionControl: true, dragging: interactive, touchZoom: interactive, scrollWheelZoom: interactive,
      doubleClickZoom: interactive, boxZoom: false, keyboard: false, tap: interactive, tapHold: interactive }).setView(this.center(), 13);
    map.attributionControl.setPrefix('');
    this.addTiles(map, S.settings.mapStyle);
    map._g = L.layerGroup().addTo(map);
    return map;
  },
  setStyle(name) {
    S.settings.mapStyle = name; save();
    for (const map of [this.main, this.mini]) if (map) this.addTiles(map, name);
  },
  initMain(el) {
    if (this.main) return; this.main = this.make(el, true); if (!this.main) return;
    this.main.on('contextmenu', (e) => App.addPlaceAt(e.latlng.lat, e.latlng.lng));
    this.refresh(); this.fit(this.main, true);
  },
  initMini(el) {
    if (this.mini || !el) return; this.mini = this.make(el, false); if (!this.mini) return;
    this.mini.on('click', () => App.tab('map')); this.refresh(); this.fit(this.mini, true);
  },
  pinIcon(p, n) {
    const t = T(); const days = tripDays(t.meta); const di = days.indexOf(p.day);
    const dc = di >= 0 ? D.DAY_COLORS[di % D.DAY_COLORS.length] : '#94a3b8';
    const lab = p.status === 'done' ? '✓' : p.status === 'skip' ? '–' : (p.day ? n : '★');
    return L.divIcon({ className: '', iconSize: [34, 42], iconAnchor: [17, 40], popupAnchor: [0, -36],
      html: `<div class="pin st-${p.status}" style="--dc:${dc}"><span>${lab}</span></div>` });
  },
  memberIcon(m, loc, isMe) {
    const stale = now() - (loc.ts || 0) > 5 * 60e3;
    return L.divIcon({ className: '', iconSize: [44, 56], iconAnchor: [22, 22],
      html: `<div class="mpin ${stale ? 'stale' : ''} ${isMe ? 'me' : ''}" style="--c:${m.color}"><b>${esc(initials(m.name))}</b><i>${esc(isMe ? 'You' : m.name.split(' ')[0])}</i></div>` });
  },
  popup(p) {
    const cat = D.PLACE_CATS[p.cat] || D.PLACE_CATS.sight; const days = tripDays(); const di = days.indexOf(p.day);
    const st = { done: '✅ Done', skip: '⏭️ Skipped', pending: '⏳ Pending' }[p.status || 'pending'];
    return `<div class="pop"><div class="pop-t">${cat[0]} ${esc(p.name)}</div><div class="pop-s">${di >= 0 ? 'Day ' + (di + 1) : 'Wishlist'}${p.time ? ' · ' + p.time : ''} · ${st}</div>
      <div class="pop-a">${p.status !== 'done' ? `<button data-act="setStatus" data-id="${p.id}" data-st="done">✓ Done</button>` : `<button data-act="setStatus" data-id="${p.id}" data-st="pending">↺ Undo</button>`}
      <button data-act="nav" data-id="${p.id}">🧭 Go</button><button data-act="placeSheet" data-id="${p.id}">⋯</button></div></div>`;
  },
  draw(map, full) {
    const t = T(); if (!map || !t) return; const g = map._g; g.clearLayers();
    const days = tripDays(t.meta); const all = places(t).filter((p) => p.lat != null);
    const show = full && this.day !== 'all' ? all.filter((p) => (this.day === 'w' ? !p.day : p.day === this.day)) : all;
    // routes per day
    const byDay = {}; show.forEach((p) => { if (p.day) (byDay[p.day] ||= []).push(p); });
    for (const [d, list] of Object.entries(byDay)) {
      if (list.length < 2) continue; const di = days.indexOf(d);
      L.polyline(list.map((p) => [p.lat, p.lng]), { color: D.DAY_COLORS[(di < 0 ? 0 : di) % D.DAY_COLORS.length], weight: full ? 4 : 3, opacity: 0.75, dashArray: '2 9', lineCap: 'round' }).addTo(g);
    }
    const cnt = {};
    show.forEach((p) => {
      const key = p.day || 'w'; cnt[key] = (cnt[key] || 0) + 1;
      const mk = L.marker([p.lat, p.lng], { icon: this.pinIcon(p, cnt[key]), zIndexOffset: p.status === 'pending' ? 200 : 0, interactive: full }).addTo(g);
      if (full) mk.bindPopup(() => this.popup(p), { className: 'spop', closeButton: false, minWidth: 220 });
    });
    if (t.meet && t.meet.lat && full) {
      L.marker([t.meet.lat, t.meet.lng], { icon: L.divIcon({ className: '', iconSize: [40, 40], iconAnchor: [8, 38], html: '<div class="meet">🚩</div>' }) })
        .addTo(g).bindPopup(`<div class="pop"><div class="pop-t">🚩 Meet point</div><div class="pop-s">${esc(t.meet.label || '')} · set by ${esc(member(t.meet.by).name)} ${ago(t.meet.u)}</div><div class="pop-a"><button data-act="navTo" data-lat="${t.meet.lat}" data-lng="${t.meet.lng}">🧭 Go</button><button data-act="clearMeet">✕ Clear</button></div></div>`, { className: 'spop', closeButton: false });
    }
    // members
    if (D.LIVE_SHARE) for (const [id, loc] of Object.entries(t.locs)) {
      if (id === t.meId || !loc || loc.off || loc.lat == null) continue; const m = member(id, t); if (m.name === 'Unknown') continue;
      const mk = L.marker([loc.lat, loc.lng], { icon: this.memberIcon(m, loc, false), zIndexOffset: 900, interactive: full }).addTo(g);
      if (full) mk.bindPopup(`<div class="pop"><div class="pop-t">${esc(m.name)}</div><div class="pop-s">📡 ${ago(loc.ts)}${Geo.pos ? ' · ' + fmtDist(dist(Geo.pos, loc)) + ' away' : ''}</div><div class="pop-a"><button data-act="navTo" data-lat="${loc.lat}" data-lng="${loc.lng}">🧭 Go to ${esc(m.name.split(' ')[0])}</button></div></div>`, { className: 'spop', closeButton: false });
    }
    if (Geo.pos) {
      if (full && Geo.pos.acc && Geo.pos.acc < 500) L.circle([Geo.pos.lat, Geo.pos.lng], { radius: Geo.pos.acc, color: '#3b82f6', weight: 1, fillOpacity: 0.08 }).addTo(g);
      L.marker([Geo.pos.lat, Geo.pos.lng], { icon: L.divIcon({ className: '', iconSize: [22, 22], iconAnchor: [11, 11], html: '<div class="medot"></div>' }), zIndexOffset: 1000, interactive: false }).addTo(g);
    }
  },
  refresh() { this.draw(this.main, true); this.draw(this.mini, false); },
  fit(map = this.main, initial) {
    if (!map) return; const t = T(); const pts = [];
    const full = map === this.main;
    let ps = places(t).filter((p) => p.lat != null && (!full || this.day === 'all' || (this.day === 'w' ? !p.day : p.day === this.day)));
    if ((!full || this.day === 'all') && ps.some((p) => p.day)) ps = ps.filter((p) => p.day);
    ps.forEach((p) => pts.push([p.lat, p.lng]));
    if (!initial || !pts.length) { Object.entries(t.locs).forEach(([id, l]) => { if (l && !l.off && l.lat != null && now() - l.ts < 3600e3) pts.push([l.lat, l.lng]); }); }
    if (pts.length > 3) { // ignore far outliers (airport, day trips) so the city cluster stays readable
      const med = (a) => { const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; };
      const c = { lat: med(pts.map((x) => x[0])), lng: med(pts.map((x) => x[1])) };
      const ds = pts.map((x) => dist(c, { lat: x[0], lng: x[1] })); const lim = Math.max(3 * med(ds), 3000);
      const kept = pts.filter((x, i) => ds[i] <= lim); if (kept.length >= 2) pts.splice(0, pts.length, ...kept);
    }
    if (pts.length > 1) map.fitBounds(pts, { padding: full ? [70, 70] : [24, 24], maxZoom: 16, animate: !initial });
    else if (pts.length === 1) map.setView(pts[0], 15, { animate: !initial });
    else map.setView(this.center(), 12);
  },
  flyTo(lat, lng, z = 16) { if (this.main) this.main.flyTo([lat, lng], z, { duration: 0.8 }); },
  resize() { setTimeout(() => { this.main && this.main.invalidateSize(); this.mini && this.mini.invalidateSize(); }, 60); }
};
