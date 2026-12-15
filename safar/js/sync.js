/* Safar — offline-first group sync, end-to-end encrypted with the trip code.
   • Every phone keeps the WHOLE trip on the phone, so the app works fully with no internet.
   • A change made offline waits in an outbox (t.outbox) and is sent as soon as any internet comes back.
   • Each record is a retained message on 2–3 public MQTT brokers (<base>/<kind>/<id>), so a friend who
     comes online hours later still gets everything — phones never need to be online at the same time.
   • On every (re)connect a phone downloads every record it is missing, then re-uploads anything a broker
     lost, so as long as one phone has the data it comes back.  AES-GCM key = PBKDF2(trip code). */
const SYNC_KINDS = ['meta', 'mp', 'i', ...Object.keys(COLL)]; // 'i' = bill photos (stored in IndexedDB)
const Sync = {
  clients: [], key: null, base: null, tripId: null, status: 'off', pings: new Set(), gen: 0, cycle: null, repT: null, dirtyT: null,

  brokers() {
    const custom = (S.settings.brokers || '').split(/[\s,]+/).filter(Boolean);
    return custom.length ? custom : D.BROKERS;
  },
  async start() {
    this.stop();
    const t = T(); if (!t || !t.code || !window.mqtt) { this.setStatus('off'); return; }
    t.outbox ||= {}; t.syncs ||= {};
    const gen = ++this.gen; this.tripId = t.id;
    this.setStatus('connecting');
    try { await this.derive(t.code); } catch (e) { console.error(e); this.setStatus('error'); return; }
    if (gen !== this.gen) return;
    for (const url of this.brokers()) {
      let c;
      try { c = mqtt.connect(url, { clientId: 'safar_' + uid(10), clean: true, keepalive: 30, reconnectPeriod: 5000, connectTimeout: 12000, protocolVersion: 4 }); }
      catch (e) { console.warn('mqtt', url, e); continue; }
      c._url = url; c._seen = {};
      c.on('connect', () => {
        c._seen = {}; c._healed = false; c._t0 = now();
        c.subscribe(this.base + '/#', { qos: 1 }, () => this.soonHeal(c, 2500));
        this.setStatus();
      });
      c.on('message', (topic, payload) => this.onMsg(topic, payload, c));
      ['close', 'offline', 'error', 'reconnect'].forEach((ev) => c.on(ev, () => this.setStatus()));
      this.clients.push(c);
    }
    this.setStatus();
  },
  stop() { this.gen++; this.clients.forEach((c) => { clearTimeout(c._hT); try { c.end(true); } catch (e) {} }); this.clients = []; this.key = null; this.cycle = null; this.setStatus('off'); },
  wake() { // internet came back / app reopened → reconnect right away instead of waiting for the retry timer
    const t = T(); if (!t || !t.code) return;
    if (!this.clients.length || this.tripId !== t.id) { this.start(); return; }
    this.clients.forEach((c) => { if (!c.connected && !c.reconnecting) { try { c.reconnect(); } catch (e) {} } });
    this.setStatus();
  },
  online() { return this.clients.filter((c) => c.connected).length; },
  pending(t = T()) { return t && t.code ? Object.keys(t.outbox || {}).length : 0; },
  setStatus(s) {
    if (!s) s = !this.clients.length ? 'off' : this.online() ? 'live' : navigator.onLine === false ? 'offline' : 'connecting';
    const prev = this.status;
    if (s === 'live' && prev !== 'live') this.cycle = { pend0: this.pending(), rx: 0, done: false };
    if (s !== prev) { this.status = s; emit('sync'); }
  },
  label(t = T()) { // short text for the header pill
    if (!t || !t.code) return 'Group';
    const n = this.pending(t);
    if (this.status === 'live') return n ? `Syncing ${n}` : 'Synced';
    if (n) return `${n} to sync`;
    return { offline: 'Offline', connecting: 'Connecting', error: 'Error', off: 'Offline' }[this.status] || 'Offline';
  },
  dirty() { clearTimeout(this.dirtyT); this.dirtyT = setTimeout(() => { save(); emit('sync'); }, 150); },
  async derive(code) {
    const enc = new TextEncoder(); code = code.trim().toUpperCase();
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode('safar|' + code)));
    this.base = 'safar/v1/' + [...h].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    const km = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
    this.key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('safar-salt-v1'), iterations: 150000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  },
  async enc(obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, this.key, new TextEncoder().encode(JSON.stringify(obj))));
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12);
    let s = ''; for (let i = 0; i < all.length; i += 0x8000) s += String.fromCharCode.apply(null, all.subarray(i, i + 0x8000));
    return btoa(s);
  },
  async dec(str) {
    const bin = atob(str); const all = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) all[i] = bin.charCodeAt(i);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, this.key, all.subarray(12));
    return JSON.parse(new TextDecoder().decode(pt));
  },
  async publishTo(c, kind, rec, retain = true) {
    if (!this.key || !c.connected) return;
    try {
      const payload = await this.enc(rec);
      c.publish(`${this.base}/${kind}/${rec.id}`, payload, { qos: 1, retain }, (err) => { if (!err && retain) this.acked(kind, rec, c); });
    } catch (e) { console.warn('publish', e); }
  },
  publish(kind, rec, retain = true) { this.clients.forEach((c) => c.connected && this.publishTo(c, kind, rec, retain)); },
  acked(kind, rec, c) { // a broker confirmed it has this record
    const k = kind + '/' + rec.id; c._seen[k] = Math.max(c._seen[k] || 0, rec.u || 0);
    const t = S.trips[this.tripId];
    if (t && t.outbox && t.outbox[k] && (rec.u || 0) >= t.outbox[k]) { delete t.outbox[k]; this.dirty(); this.soonReport(); }
  },
  push(kind, rec) { // called on every local change
    const t = T(); if (!t || !t.code) return;
    if (SYNC_KINDS.includes(kind) && rec.u) { (t.outbox ||= {})[kind + '/' + rec.id] = rec.u; this.dirty(); }
    if (t.id === this.tripId) this.publish(kind, rec);
  },
  async onMsg(topic, payload, c) {
    if (!this.key || !topic.startsWith(this.base + '/')) return;
    const [kind, id] = topic.slice(this.base.length + 1).split('/');
    const str = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
    if (!str) return;
    let rec; try { rec = await this.dec(str); } catch (e) { return; }
    const t = S.trips[this.tripId]; if (!t) return;
    if (kind === 'x') return this.onPing(rec, t);
    const k = kind + '/' + id;
    if (c) { c._seen[k] = Math.max(c._seen[k] || 0, rec.u || 0); if (!c._healed) this.soonHeal(c, 1500); }
    if (kind === 'sy') { if (rec.id !== t.meId && rec.u > ((t.syncs ||= {})[rec.id] || 0)) { t.syncs[rec.id] = rec.u; this.dirty(); } return; }
    if (kind === 'i') { if (t.outbox && t.outbox[k] && (rec.u || 0) >= t.outbox[k]) { delete t.outbox[k]; this.dirty(); } if (await Photos.applyRemote(t, rec)) { if (this.cycle) this.cycle.rx++; emit('data'); } return; }
    if (t.outbox && t.outbox[k] && (rec.u || 0) >= t.outbox[k]) { delete t.outbox[k]; this.dirty(); }
    const prev = COLL[kind] ? (t[COLL[kind]] || {})[id] : null;
    if (applyRemote(t, kind, rec)) { if (this.cycle) this.cycle.rx++; save(); emit(kind === 'l' ? 'locs' : 'data'); this.soonReport(); try { Notify.remote(kind, rec, prev && !prev.del ? prev : null, t); } catch (e) {} }
  },
  soonHeal(c, ms) { // wait until the broker has finished sending its stored records, then heal
    if (c._healed) return; clearTimeout(c._hT);
    c._hT = setTimeout(() => this.heal(c), Math.max(0, Math.min(ms, (c._t0 || now()) + 15000 - now())));
  },
  async heal(c) { // upload every record this broker is missing (offline changes, or data the broker lost)
    if (c._healed || !c.connected || !this.key) return; c._healed = true; clearTimeout(c._hT);
    const t = S.trips[this.tripId]; if (!t) return;
    const list = [['meta', { id: 'trip', ...t.meta }]];
    for (const k of Object.keys(COLL)) Object.values(t[COLL[k]] || {}).forEach((r) => list.push([k, r]));
    if (t.meet) list.push(['mp', t.meet]);
    if (t.locs[t.meId]) list.push(['l', t.locs[t.meId]]);
    for (const [kind, rec] of list) {
      if (!rec || !rec.u) continue;
      const k = kind + '/' + rec.id, have = c._seen[k] || 0;
      if (rec.u > have) await this.publishTo(c, kind, rec);
      else if (t.outbox && t.outbox[k] && have >= t.outbox[k]) delete t.outbox[k];
    }
    for (const [id, x] of Object.entries(t.imgIdx || {})) { // bill photos
      const k = 'i/' + id; if (!x || !x.u || (c._seen[k] || 0) >= x.u) { if (t.outbox?.[k] && (c._seen[k] || 0) >= t.outbox[k]) delete t.outbox[k]; continue; }
      const rec = x.del ? { id, del: 1, u: x.u } : await Photos.billRec(t, id); if (rec) await this.publishTo(c, 'i', rec);
    }
    t.lastSync = now(); await this.publishTo(c, 'sy', { id: t.meId, u: t.lastSync });
    this.dirty(); this.soonReport();
  },
  soonReport() { clearTimeout(this.repT); this.repT = setTimeout(() => this.report(), 2500); },
  report() { // one toast per "came online" so everyone sees data arrive
    const cy = this.cycle; if (!cy || cy.done || this.status !== 'live') return;
    if (this.clients.some((c) => c.connected && !c._healed)) return this.soonReport();
    cy.done = true; const t = T(); if (t) t.lastSync = now();
    const sent = Math.max(0, cy.pend0 - this.pending()), got = cy.rx;
    if (sent || got) toast(`☁️ Synced${sent ? ` · ↑ ${sent} sent` : ''}${got ? ` · ↓ ${got} new` : ''}`, { type: 'info' });
    emit('sync');
  },
  ping(type, text, extra = {}) {
    const t = T(); const rec = { id: uid(10), type, text, from: t.meId, u: now(), ...extra };
    this.pings.add(rec.id); this.publish('x', rec, false);
  },
  onPing(rec, t) {
    if (this.pings.has(rec.id) || rec.from === t.meId || now() - rec.u > 10 * 60e3) return;
    this.pings.add(rec.id);
    const m = member(rec.from, t);
    const msg = rec.type === 'help' ? `🆘 <b>${esc(m.name)}</b> needs help!` : rec.type === 'meet' ? `📍 <b>${esc(m.name)}</b>: meet here` : `👋 <b>${esc(m.name)}</b>: ${esc(rec.text || 'Ping!')}`;
    vibrate(rec.type === 'help' ? [300, 120, 300, 120, 600] : [80, 60, 80]);
    toast(msg, { type: rec.type === 'help' ? 'bad' : 'info', ms: rec.type === 'help' ? 15000 : 6000, action: rec.lat ? 'Show' : null,
      onAction: () => { App.tab('map'); setTimeout(() => Maps.flyTo(rec.lat, rec.lng, 17), 250); } });
  }
};

/* ---------- my location ---------- */
const Geo = {
  watch: null, pos: null, lastPub: 0, lastPubPos: null, err: null,
  start() {
    if (this.watch != null || !navigator.geolocation) return; const saver = T()?.sharing === 'saver';
    this.watch = navigator.geolocation.watchPosition((p) => this.onPos(p), (e) => { this.err = e.message || 'Location blocked'; emit('geo'); },
      { enableHighAccuracy: !saver, maximumAge: saver ? 60000 : 5000, timeout: 30000 });
  },
  restart() { this.stop(); this.start(); },
  stop() { if (this.watch != null) navigator.geolocation.clearWatch(this.watch); this.watch = null; },
  once() { return new Promise((res) => navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => { this.onPos(p); res(this.pos); }, (e) => { this.err = e.message; emit('geo'); res(null); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }) : res(null)); },
  onPos(p) {
    this.err = null;
    this.pos = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy || 0), ts: now() };
    const t = T(); emit('geo');
    if (t && t.code && t.sharing && D.LIVE_SHARE) {
      if (t.shareUntil && now() > t.shareUntil) { t.sharing = false; save(); this.stopSharing(); toast('📡 Location sharing stopped (12 h)'); emit('sync'); return; }
      const moved = this.lastPubPos ? dist(this.lastPubPos, this.pos) : 1e9, gap = now() - this.lastPub;
      const go = t.sharing === 'saver' ? (moved > 150 && gap > 90e3) || gap > 300e3 : (moved > 12 && gap > 4000) || gap > 25000;
      if (go) this.publishMe();
    }
  },
  publishMe() {
    const t = T(); if (!t || !this.pos || !D.LIVE_SHARE) return;
    const rec = { id: t.meId, lat: this.pos.lat, lng: this.pos.lng, acc: this.pos.acc, ts: this.pos.ts, u: now() };
    t.locs[t.meId] = rec; this.lastPub = now(); this.lastPubPos = this.pos; save(); Sync.push('l', rec);
  },
  stopSharing() { const t = T(); if (!t) return; const rec = { id: t.meId, off: 1, ts: now(), u: now() }; t.locs[t.meId] = rec; save(); Sync.push('l', rec); }
};
