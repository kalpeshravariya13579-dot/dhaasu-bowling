/* Safar — memories: photo diary (per place & day, only on this phone) and the trip reel video */
const Memories = {
  key: (t, id) => t.id + ':' + id,
  async add(preset = {}) {
    const t = T(); const files = await pickFile('image/*', { multiple: true }); if (!files || !files.length) return 0;
    const day = preset.day || (tripDays(t.meta).includes(todayIn(t.meta.tz)) ? todayIn(t.meta.tz) : '');
    let n = 0; toast(`📸 Saving ${files.length} photo${files.length > 1 ? 's' : ''}…`, { ms: 1500 });
    for (const f of files) { try { const d = await readImage(f, 1600, 0.82), th = await shrinkDataUrl(d, 320, 0.7); const id = uid(8);
      await IDB.put('photos', this.key(t, id), { d, th, place: preset.place || '', day, ts: f.lastModified || now() }); t.photoIdx[id] = { place: preset.place || '', day, ts: f.lastModified || now() }; n++; } catch (e) { console.error(e); } }
    save(); emit('data'); toast(`📸 ${n} photo${n > 1 ? 's' : ''} saved`); return n;
  },
  ids(t, { place, day } = {}) { return Object.entries(t.photoIdx || {}).filter(([, x]) => (place == null || x.place === place) && (day == null || x.day === day)).sort((a, b) => a[1].ts - b[1].ts).map(([id]) => id); },
  async thumbs(t, ids) { const out = []; for (const id of ids) { const r = await IDB.get('photos', this.key(t, id)); if (r) out.push({ id, th: r.th, d: r.d }); } return out; },
  async strip(el, opts) { // thumbnails row inside a sheet
    const t = T(); const l = await this.thumbs(t, this.ids(t, opts.place ? { place: opts.place } : { day: opts.day }));
    el.innerHTML = l.map((x, i) => `<img src="${x.th}" data-i="${i}" alt="">`).join('') + `<button type="button" class="ph-add" data-add="1">📸<small>Add</small></button>`;
    el.onclick = async (e) => { if (e.target.closest('[data-add]')) { if (await this.add(opts)) this.strip(el, opts); return; } const im = e.target.closest('[data-i]'); if (im) this.viewer(l, +im.dataset.i, el, opts); };
  },
  viewer(l, i, el, opts) {
    const t = T();
    Sheet.open(`<div class="sh-h"><h3>📸 <span id="mv-n"></span></h3>${closeBtn()}</div><div class="iv"><img id="mv-img" alt=""></div>
      <div class="row gap"><button class="btn ghost" id="mv-p">${ic('up', 16)}</button><button class="btn ghost" id="mv-x">${ic('down', 16)}</button><span class="grow"></span><button class="btn ghost" id="mv-sh">${ic('share', 16)}</button><button class="btn danger ghost" id="mv-del">${ic('trash', 16)}</button></div>`,
    { full: true, onMount: (b) => { wireClose(b); const show = () => { $('#mv-img', b).src = l[i].d; $('#mv-n', b).textContent = `${i + 1}/${l.length}`; }; show();
      $('#mv-img', b).onclick = () => Viewer.open({ name: 'Photo', pages: l.map((x) => x.d), start: i });
      $('#mv-p', b).onclick = () => { i = (i - 1 + l.length) % l.length; show(); }; $('#mv-x', b).onclick = () => { i = (i + 1) % l.length; show(); };
      $('#mv-sh', b).onclick = async () => { const blob = await (await fetch(l[i].d)).blob(); saveBlob(`safar-photo-${i + 1}.jpg`, blob); };
      $('#mv-del', b).onclick = async () => { if (!(await ask('Delete photo?', 'Only from Safar — your phone gallery keeps it.', { ok: 'Delete', danger: true }))) return;
        await IDB.del('photos', this.key(t, l[i].id)); delete t.photoIdx[l[i].id]; save(); l.splice(i, 1); emit('data'); if (!l.length) { Sheet.close(); } else { i = i % l.length; show(); } if (el) this.strip(el, opts); }; } });
  },
  day(day) {
    const t = T(), days = tripDays(t.meta), di = days.indexOf(day);
    Sheet.open(`<div class="sh-h"><h3>📔 ${di >= 0 ? `Day ${di + 1} · ${fmtDay(day)}` : 'Diary'}</h3>${closeBtn()}</div>
      <textarea id="dy-t" rows="5" placeholder="What happened today? Best food, funny moments…">${esc(t.diary[day] || '')}</textarea>
      <div class="sec-h"><h3>Photos</h3></div><div class="ph-strip big" id="dy-ph"></div>
      <p class="mut small">Saved only on this phone. Used in your trip reel 🎬</p>`,
    { full: true, onClose: () => { const v = $('#dy-t')?.value; }, onMount: (b) => { wireClose(b); this.strip($('#dy-ph', b), { day });
      $('#dy-t', b).addEventListener('input', debounce((e) => { t.diary[day] = e.target.value; save(); }, 400)); } });
  },
  gallery() {
    const t = T(), days = tripDays(t.meta);
    const draw = async (b) => {
      const groups = days.map((d, i) => [d, `Day ${i + 1} · ${fmtDay(d)}`]).concat([['', 'Other photos']]);
      let h = ''; for (const [d, label] of groups) { const ids = this.ids(t, { day: d }); if (!ids.length && !t.diary[d] && d === '') continue; const th = await this.thumbs(t, ids.slice(0, 4));
        h += `<div class="card mem-day" data-day="${d}"><div class="row"><b class="grow">${label}</b><small class="mut">${ids.length} 📸${t.diary[d] ? ' · 📔' : ''}</small></div>${th.length ? `<div class="mem-th">${th.map((x) => `<img src="${x.th}" alt="">`).join('')}</div>` : '<small class="mut">Tap to add photos & a note</small>'}</div>`; }
      $('#mg-list', b).innerHTML = h;
    };
    Sheet.open(`<div class="sh-h"><h3>📸 Memories</h3>${closeBtn()}</div>
      <button class="btn pri full big" id="mg-reel">🎬 Make trip reel</button>
      <p class="mut small">A ~40 second video: your route on the map, photos day by day, and trip stats. Share it on WhatsApp / Instagram.</p>
      <div id="mg-list"></div>`,
    { full: true, onMount: (b, entry) => { wireClose(b); draw(b); const off = () => draw(b); listeners.add(off); entry.onClose = () => listeners.delete(off);
      $('#mg-list', b).onclick = (e) => { const x = e.target.closest('[data-day]'); if (x) this.day(x.dataset.day); };
      $('#mg-reel', b).onclick = () => Reel.make(); } });
  }
};

/* ---------- trip reel: canvas animation recorded to a video file (MP4 where the phone supports it, else WebM) ---------- */
const Reel = {
  W: 720, H: 1280, FPS: 30,
  async collect() {
    const t = T(), m = t.meta, days = tripDays(m), ps = places(t), ss = spendStats(t), bal = balances(t);
    const pts = ps.filter((p) => p.lat != null && (p.status === 'done' || !ps.some((x) => x.status === 'done')));
    let km = 0; days.forEach((d) => { const l = pts.filter((p) => p.day === d); for (let i = 1; i < l.length; i++) km += (dist(l[i - 1], l[i]) || 0) / 1000; });
    const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
    const dayScenes = [];
    for (let i = 0; i < days.length && dayScenes.length < 14; i++) { const d = days[i]; const ids = Memories.ids(t, { day: d }).slice(0, 3); const imgs = [];
      for (const id of ids) { const r = await IDB.get('photos', Memories.key(t, id)); if (r) { const im = await load(r.d); if (im) imgs.push({ im, cap: r.place && t.places[r.place] ? t.places[r.place].name : '' }); } }
      const done = ps.filter((p) => p.day === d && p.status === 'done').map((p) => p.name);
      if (imgs.length || done.length) dayScenes.push({ i, d, imgs, done, note: (t.diary[d] || '').split('\n')[0].slice(0, 90) }); }
    const top = Object.entries(ss.byCat).sort((a, b) => b[1] - a[1])[0];
    return { t, m, days, pts, km, ss, ppl: people(t), bal, dayScenes, top, flag: D.CUR[m.local]?.[1] || '🌍' };
  },
  async make() {
    const info = await this.collect();
    if (!info.pts.length && !info.dayScenes.length) return toast('Add places or photos first — then make the reel');
    const W = this.W, H = this.H, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const scenes = this.plan(info); const total = scenes.reduce((s, z) => s + z.dur, 0);
    const types = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const mime = window.MediaRecorder ? types.find((tp) => MediaRecorder.isTypeSupported(tp)) : null;
    if (!mime || !c.captureStream) return toast('This phone can’t record video here — try Chrome / the app');
    let rec, chunks = [], ac, stopped = false;
    Sheet.open(`<div class="sh-h"><h3>🎬 Trip reel</h3>${closeBtn()}</div><div class="reel-box" id="rl-box"></div><div class="bar"><i id="rl-bar" style="width:0%"></i></div><p class="mut small center" id="rl-st">Recording… keep this screen open (${Math.round(total)} s)</p><div id="rl-out"></div>`,
    { full: true, onClose: () => { stopped = true; try { rec && rec.state !== 'inactive' && rec.stop(); } catch (e) {} try { ac && ac.close(); } catch (e) {} }, onMount: async (b) => {
      wireClose(b); $('#rl-box', b).appendChild(c);
      const stream = c.captureStream(this.FPS);
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); const dest = ac.createMediaStreamDestination(); this.music(ac, dest, total); dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr)); } catch (e) {}
      rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4e6 }); rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      rec.onstop = async () => { if (stopped && !chunks.length) return; const ext = mime.includes('mp4') ? 'mp4' : 'webm'; const blob = new Blob(chunks, { type: mime.split(';')[0] });
        const out = $('#rl-out', b); if (!out) return; $('#rl-st', b).textContent = `Done · ${(blob.size / 1e6).toFixed(1)} MB · ${ext.toUpperCase()}`;
        const url = URL.createObjectURL(blob); out.innerHTML = `<video src="${url}" controls playsinline class="reel-v"></video><button class="btn pri full big" id="rl-save">⬇️ Save / share video</button>`;
        c.remove(); $('#rl-save', b).onclick = () => saveBlob(`${(info.m.name || 'trip').replace(/[^\w -]/g, '').trim().replace(/\s+/g, '-')}-reel.${ext}`, blob); };
      rec.start(250); const t0 = performance.now();
      const frame = () => { if (stopped) return; const tt = (performance.now() - t0) / 1000; if (tt >= total) { this.draw(x, scenes, total - 0.001, info); rec.stop(); try { ac && ac.close(); } catch (e) {} return; }
        this.draw(x, scenes, tt, info); const bar = $('#rl-bar', b); if (bar) bar.style.width = (tt / total) * 100 + '%'; requestAnimationFrame(frame); };
      requestAnimationFrame(frame);
    } });
  },
  plan(info) {
    const s = [{ k: 'title', dur: 3.2 }]; if (info.pts.length > 1) s.push({ k: 'map', dur: 5.5 });
    info.dayScenes.forEach((d) => s.push({ k: 'day', d, dur: d.imgs.length ? 1.2 + 2.3 * d.imgs.length : 3 }));
    s.push({ k: 'stats', dur: 4.5 }, { k: 'end', dur: 2.5 }); let a = 0; s.forEach((z) => { z.t0 = a; a += z.dur; }); return s;
  },
  ease: (v) => (v < 0 ? 0 : v > 1 ? 1 : 1 - Math.pow(1 - v, 3)),
  bg(x, a, b) { const g = x.createLinearGradient(0, 0, this.W, this.H); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, this.W, this.H); },
  text(x, s, y, size, { w = 800, col = '#fff', a = 1, al = 'center', max } = {}) { x.globalAlpha = a; x.fillStyle = col; x.textAlign = al; x.font = `${w} ${size}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
    let str = String(s); if (max) while (x.measureText(str).width > max && str.length > 3) str = str.slice(0, -2); if (str !== String(s)) str = str.trimEnd() + '…'; x.fillText(str, al === 'center' ? this.W / 2 : 60, y); x.globalAlpha = 1; },
  draw(x, scenes, tt, info) {
    const z = scenes.find((s) => tt >= s.t0 && tt < s.t0 + s.dur) || scenes[scenes.length - 1]; const p = (tt - z.t0) / z.dur, W = this.W, H = this.H, E = this.ease;
    const fade = Math.min(1, p * z.dur / 0.4, (1 - p) * z.dur / 0.4);
    if (z.k === 'title') { this.bg(x, '#4f46e5', '#06b6d4'); this.text(x, info.flag, 520, 150, { a: E(p * 3) }); this.text(x, info.m.name || 'Our trip', 680, 64, { a: E(p * 2.5 - 0.3), max: W - 80 });
      const dd = info.days; this.text(x, dd.length ? `${fmtDay(dd[0])} → ${fmtDay(dd[dd.length - 1])}` : '', 760, 34, { w: 600, a: E(p * 2.5 - 0.6) }); this.text(x, `${info.ppl.length} friends · ${info.m.dest || ''}`, 820, 30, { w: 500, a: E(p * 2.5 - 0.8), col: '#e0f2fe' }); }
    else if (z.k === 'map') this.mapScene(x, info, p);
    else if (z.k === 'day') this.dayScene(x, z.d, p, z.dur, info);
    else if (z.k === 'stats') { this.bg(x, '#0f172a', '#312e81'); const H_ = info.m.home; const rows = [['📍', `${info.pts.length}`, 'places'], ['🛣️', `${info.km.toFixed(1)} km`, 'explored'], ['💸', fmtMoney(info.ss.total, H_), 'spent together'], ['👤', fmtMoney(info.ss.total / Math.max(1, info.ppl.length), H_), 'per person']];
      if (info.top) rows.push([(D.EXP_CATS[info.top[0]] || D.EXP_CATS.other)[0], (D.EXP_CATS[info.top[0]] || D.EXP_CATS.other)[1], 'biggest spend']);
      this.text(x, 'Trip in numbers', 220, 52, { a: E(p * 4) }); rows.forEach((r, i) => { const a = E(p * 4 - 0.4 - i * 0.35); const y = 370 + i * 170; x.globalAlpha = a; x.fillStyle = 'rgba(255,255,255,.08)'; x.beginPath(); x.roundRect ? x.roundRect(70, y - 70, W - 140, 130, 28) : x.rect(70, y - 70, W - 140, 130); x.fill(); x.globalAlpha = 1;
        this.text(x, r[0], y + 18, 56, { a, al: 'left' }); x.textAlign = 'left'; x.globalAlpha = a; x.fillStyle = '#fff'; x.font = `800 46px system-ui, sans-serif`; x.fillText(r[1], 170, y + 6); x.fillStyle = '#a5b4fc'; x.font = `500 26px system-ui, sans-serif`; x.fillText(r[2], 170, y + 44); x.globalAlpha = 1; }); }
    else { this.bg(x, '#06b6d4', '#8b5cf6'); this.text(x, '🧳', 560, 120, { a: E(p * 3) }); this.text(x, 'Till the next trip!', 700, 54, { a: E(p * 3 - 0.3) }); this.text(x, 'made with Safar', 780, 28, { w: 500, a: E(p * 3 - 0.6), col: '#e0f2fe' }); }
    if (fade < 1) { x.globalAlpha = 1 - fade; x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.globalAlpha = 1; }
  },
  mapScene(x, info, p) {
    const W = this.W, H = this.H; this.bg(x, '#0b1224', '#13203f'); const pts = info.pts;
    const la = pts.map((q) => q.lat), lo = pts.map((q) => q.lng), cx = Math.cos(((Math.min(...la) + Math.max(...la)) / 2) * Math.PI / 180);
    const x0 = Math.min(...lo), x1 = Math.max(...lo), y0 = Math.min(...la), y1 = Math.max(...la); const sw = Math.max((x1 - x0) * cx, 1e-4), sh = Math.max(y1 - y0, 1e-4);
    const s = Math.min((W - 140) / sw, (H - 520) / sh); const ox = (W - sw * s) / 2, oy = 260 + (H - 520 - sh * s) / 2;
    const P = (q) => [ox + (q.lng - x0) * cx * s, oy + (y1 - q.lat) * s];
    x.strokeStyle = 'rgba(255,255,255,.05)'; x.lineWidth = 1; for (let i = 0; i < 14; i++) { x.beginPath(); x.moveTo(0, i * 100); x.lineTo(W, i * 100); x.stroke(); x.beginPath(); x.moveTo(i * 60, 0); x.lineTo(i * 60, H); x.stroke(); }
    const order = info.days.flatMap((d) => pts.filter((q) => q.day === d)).concat(pts.filter((q) => !info.days.includes(q.day))); const n = order.length, upto = this.ease(p * 1.2) * (n - 1);
    x.lineWidth = 6; x.lineCap = 'round'; for (let i = 1; i < n; i++) { const f = Math.min(1, Math.max(0, upto - (i - 1))); if (f <= 0) break; const [ax, ay] = P(order[i - 1]), [bx, by] = P(order[i]);
      const di = info.days.indexOf(order[i].day); x.strokeStyle = D.DAY_COLORS[(di < 0 ? 0 : di) % D.DAY_COLORS.length]; x.beginPath(); x.moveTo(ax, ay); x.lineTo(ax + (bx - ax) * f, ay + (by - ay) * f); x.stroke(); }
    order.forEach((q, i) => { if (i > upto + 0.5) return; const [px, py] = P(q); x.fillStyle = '#fff'; x.beginPath(); x.arc(px, py, 11, 0, 7); x.fill(); x.fillStyle = '#8b5cf6'; x.beginPath(); x.arc(px, py, 6, 0, 7); x.fill(); });
    const cur = order[Math.min(n - 1, Math.round(upto))]; this.text(x, 'Our route', 150, 52); this.text(x, cur ? cur.name : '', H - 170, 36, { w: 700, max: W - 100 }); this.text(x, `${n} places · ${info.km.toFixed(1)} km`, H - 115, 28, { w: 500, col: '#a5b4fc' });
  },
  dayScene(x, d, p, dur, info) {
    const W = this.W, H = this.H, k = d.imgs.length;
    if (!k) { this.bg(x, '#1e1b4b', '#0e7490'); this.text(x, `Day ${d.i + 1}`, 420, 70); this.text(x, fmtDay(d.d, { weekday: 'long', day: 'numeric', month: 'short' }), 480, 30, { w: 500, col: '#a5f3fc' });
      d.done.slice(0, 6).forEach((nm, i) => this.text(x, '✓ ' + nm, 620 + i * 64, 34, { w: 600, a: this.ease(p * 3 - i * 0.25), max: W - 100 })); if (d.note) this.text(x, `“${d.note}”`, 1080, 26, { w: 500, col: '#e0e7ff', max: W - 100 }); return; }
    const intro = 1.2 / dur; if (p < intro) { this.bg(x, '#111827', '#4c1d95'); const q = p / intro; this.text(x, `Day ${d.i + 1}`, 600, 90, { a: this.ease(q * 2) }); this.text(x, fmtDay(d.d, { weekday: 'long', day: 'numeric', month: 'short' }), 670, 32, { w: 500, a: this.ease(q * 2 - 0.3), col: '#c4b5fd' }); return; }
    const q = (p - intro) / (1 - intro) * k, i = Math.min(k - 1, Math.floor(q)), f = q - i, im = d.imgs[i].im;
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H); const sc = Math.max(W / im.width, H / im.height) * (1.06 + 0.08 * f); const iw = im.width * sc, ih = im.height * sc;
    x.globalAlpha = Math.min(1, f * 5, (1 - f) * 5 + (i === k - 1 ? 1 : 0)); x.drawImage(im, (W - iw) / 2 - 20 * f, (H - ih) / 2 - 30 * f, iw, ih); x.globalAlpha = 1;
    const g = x.createLinearGradient(0, H - 360, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.75)'); x.fillStyle = g; x.fillRect(0, H - 360, W, 360);
    this.text(x, `DAY ${d.i + 1}`, H - 150, 26, { w: 800, col: '#c4b5fd', al: 'left' }); this.text(x, d.imgs[i].cap || d.done[0] || fmtDay(d.d), H - 100, 40, { w: 800, al: 'left', max: W - 120 });
  },
  music(ac, dest, total) { // soft generated background tune
    const g = ac.createGain(); g.gain.value = 0.0001; g.connect(dest); const t0 = ac.currentTime + 0.05; g.gain.exponentialRampToValueAtTime(0.16, t0 + 1.5); g.gain.setValueAtTime(0.16, t0 + total - 2); g.gain.exponentialRampToValueAtTime(0.0001, t0 + total);
    const chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]]; const bar = 2.4;
    for (let b = 0; b * bar < total; b++) { const ch = chords[b % 4], st = t0 + b * bar;
      ch.forEach((fq) => { const o = ac.createOscillator(), v = ac.createGain(); o.type = 'triangle'; o.frequency.value = fq / 2; v.gain.setValueAtTime(0, st); v.gain.linearRampToValueAtTime(0.25, st + 0.4); v.gain.linearRampToValueAtTime(0, st + bar); o.connect(v); v.connect(g); o.start(st); o.stop(st + bar + 0.05); });
      for (let n = 0; n < 6; n++) { const o = ac.createOscillator(), v = ac.createGain(), s = st + n * (bar / 6); o.type = 'sine'; o.frequency.value = ch[n % 3] * 2; v.gain.setValueAtTime(0, s); v.gain.linearRampToValueAtTime(0.12, s + 0.02); v.gain.exponentialRampToValueAtTime(0.001, s + 0.38); o.connect(v); v.connect(g); o.start(s); o.stop(s + 0.4); } }
  }
};
