/* Safar — group live sync over public MQTT brokers, end-to-end encrypted with the trip code.
   Every record is a retained message: <base>/<kind>/<id>. AES-GCM key = PBKDF2(trip code). */
const Sync = {
  clients: [], key: null, base: null, tripId: null, seen: {}, status: 'off', healT: null, pings: new Set(), gen: 0,

  brokers() {
    const custom = (S.settings.brokers || '').split(/[\s,]+/).filter(Boolean);
    return custom.length ? custom : D.BROKERS;
  },
  async start() {
    this.stop();
    const t = T(); if (!t || !t.code || !window.mqtt) { this.setStatus('off'); return; }
    const gen = ++this.gen; this.tripId = t.id; this.seen = {};
    this.setStatus('connecting');
    try { await this.derive(t.code); } catch (e) { console.error(e); this.setStatus('error'); return; }
    if (gen !== this.gen) return;
    for (const url of this.brokers()) {
      let c;
      try { c = mqtt.connect(url, { clientId: 'safar_' + uid(10), clean: true, keepalive: 30, reconnectPeriod: 5000, connectTimeout: 12000, protocolVersion: 4 }); }
      catch (e) { console.warn('mqtt', url, e); continue; }
      c._url = url;
      c.on('connect', () => {
        c.subscribe(this.base + '/#', { qos: 1 });
        this.setStatus(); clearTimeout(this.healT); this.healT = setTimeout(() => this.heal(), 2500);
      });
      c.on('message', (topic, payload) => this.onMsg(topic, payload));
      ['close', 'offline', 'error', 'reconnect'].forEach((ev) => c.on(ev, () => this.setStatus()));
      this.clients.push(c);
    }
  },
  stop() { this.gen++; clearTimeout(this.healT); this.clients.forEach((c) => { try { c.end(true); } catch (e) {} }); this.clients = []; this.key = null; this.setStatus('off'); },
  online() { return this.clients.filter((c) => c.connected).length; },
  setStatus(s) {
    if (!s) s = !this.clients.length ? 'off' : this.online() ? 'live' : 'connecting';
    if (s !== this.status) { this.status = s; emit('sync'); }
  },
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
  async publish(kind, rec, retain = true) {
    if (!this.key || !this.online()) return;
    try {
      const payload = await this.enc(rec); const topic = `${this.base}/${kind}/${rec.id}`;
      this.clients.forEach((c) => c.connected && c.publish(topic, payload, { qos: 1, retain }));
    } catch (e) { console.warn('publish', e); }
  },
  push(kind, rec) { const t = T(); if (t && t.code && t.id === this.tripId) this.publish(kind, rec); },
  async onMsg(topic, payload) {
    if (!this.key || !topic.startsWith(this.base + '/')) return;
    const [kind, id] = topic.slice(this.base.length + 1).split('/');
    const str = typeof payload === 'string' ? payload : new TextDecoder().decode(payload);
    if (!str) return;
    let rec; try { rec = await this.dec(str); } catch (e) { return; }
    const t = S.trips[this.tripId]; if (!t) return;
    if (kind === 'x') return this.onPing(rec, t);
    const k = kind + '/' + id; this.seen[k] = Math.max(this.seen[k] || 0, rec.u || 0);
    if (applyRemote(t, kind, rec)) { save(); emit(kind === 'l' ? 'locs' : 'data'); }
  },
  heal() { // publish anything we have that the brokers don't (or have older)
    const t = S.trips[this.tripId]; if (!t) return;
    const send = (kind, rec) => { if (!rec || !rec.u) return; const k = kind + '/' + rec.id; if (!(k in this.seen) || rec.u > this.seen[k]) this.publish(kind, rec); };
    send('meta', { id: 'trip', ...t.meta });
    for (const k of ['m', 'p', 'e']) Object.values(t[COLL[k]]).forEach((r) => send(k, r));
    if (t.locs[t.meId]) send('l', t.locs[t.meId]);
    if (t.meet) send('mp', t.meet);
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
    if (this.watch != null || !navigator.geolocation) return;
    this.watch = navigator.geolocation.watchPosition((p) => this.onPos(p), (e) => { this.err = e.message || 'Location blocked'; emit('geo'); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
  },
  stop() { if (this.watch != null) navigator.geolocation.clearWatch(this.watch); this.watch = null; },
  once() { return new Promise((res) => navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => { this.onPos(p); res(this.pos); }, (e) => { this.err = e.message; emit('geo'); res(null); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }) : res(null)); },
  onPos(p) {
    this.err = null;
    this.pos = { lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy || 0), ts: now() };
    const t = T(); emit('geo');
    if (t && t.code && t.sharing && D.LIVE_SHARE) {
      const moved = this.lastPubPos ? dist(this.lastPubPos, this.pos) : 1e9;
      if ((moved > 12 && now() - this.lastPub > 4000) || now() - this.lastPub > 25000) this.publishMe();
    }
  },
  publishMe() {
    const t = T(); if (!t || !this.pos || !D.LIVE_SHARE) return;
    const rec = { id: t.meId, lat: this.pos.lat, lng: this.pos.lng, acc: this.pos.acc, ts: this.pos.ts, u: now() };
    t.locs[t.meId] = rec; this.lastPub = now(); this.lastPubPos = this.pos; save(); Sync.push('l', rec);
  },
  stopSharing() { const t = T(); if (!t) return; const rec = { id: t.meId, off: 1, ts: now(), u: now() }; t.locs[t.meId] = rec; save(); Sync.push('l', rec); }
};
