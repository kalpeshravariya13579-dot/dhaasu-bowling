/* Safar — phone features: reminders & nightly summary (#8, #15), alerts when the group adds things (#32),
   app update check (#10), background sync (#31, Android app), daily auto-backup + "save to Drive" (#34),
   things shared to Safar from Google Maps (#21). On the web version the parts that need the app quietly do less. */
const Native = {
  P() { return window.Capacitor?.Plugins || {}; },
  ready: false, schT: null, ids: { min: 9100, max: 9900 },
  async init() {
    const P = this.P();
    window.safarShared = () => this.takeShared();
    if (IS_NATIVE) {
      try { await P.LocalNotifications?.createChannel({ id: 'safar', name: 'Safar reminders & updates', importance: 4, visibility: 1 }); } catch (e) {}
      try { P.LocalNotifications?.addListener('localNotificationActionPerformed', (a) => { const x = a?.notification?.extra || {}; if (x.tab) App.tab(x.tab); }); } catch (e) {}
      try { P.App?.addListener('appStateChange', (s) => { if (s.isActive) { Sync.wake(); this.takeShared(); this.reschedule(); } }); } catch (e) {}
      try { P.SafarNative?.addListener('shared', () => this.takeShared()); } catch (e) {}
      setTimeout(() => this.takeShared(), 800);
      if (S.settings.bgSync && T()?.code) this.bg(true);
    }
    listeners.add((w) => { if (w === 'data') this.reschedule(); });
    this.reschedule(); setTimeout(() => this.checkUpdate(), 4000); setTimeout(() => this.autoBackup(), 9000);
  },
  /* ---------- shared from Google Maps (Android app) ---------- */
  async takeShared() { try { const r = await this.P().SafarNative?.takeShared(); if (r && r.text) MapsLink.intake(r.text); } catch (e) {} },
  /* ---------- time in the trip's time zone → epoch ms ---------- */
  at(date, time, tz) {
    if (!date) return null; const [y, mo, d] = date.split('-').map(Number), [h, mi] = (time || '09:00').split(':').map(Number);
    let ms = Date.UTC(y, mo - 1, d, h, mi); for (let i = 0; i < 2; i++) ms = Date.UTC(y, mo - 1, d, h, mi) - tzOffsetMin(tz || deviceTz(), new Date(ms)) * 60000; return ms;
  },
  /* ---------- reminders list (also shown in the Reminders sheet) ---------- */
  plan(t = T()) {
    if (!t) return []; const tz = t.meta.tz || deviceTz(), out = [], H = t.meta.home, st = S.settings.rem || {};
    if (st.book !== false) for (const b of Bookings.all(t)) {
      const btz = b.tz === 'ist' ? 'Asia/Kolkata' : tz;
      if (b.type === 'flight' && b.d && b.tm) { const a = this.at(b.d, b.tm, btz); out.push({ k: 'b' + b.id, at: a - 3 * 3600e3, title: `✈️ Flight in 3 hours — ${b.title}`, body: `${b.tm} · reach the airport early. Passport ready?` }, { k: 'c' + b.id, at: a - 24 * 3600e3, title: `✈️ Flight tomorrow — ${b.title}`, body: 'Web check-in, passport, visa printout, power bank in cabin bag.' }); }
      if (['train', 'tour'].includes(b.type) && b.d && b.tm) out.push({ k: 'b' + b.id, at: this.at(b.d, b.tm, btz) - 3600e3, title: `${(D.BOOK_TYPES[b.type] || D.BOOK_TYPES.other)[0]} In 1 hour — ${b.title}`, body: b.tm });
      if (b.type === 'hotel' && b.d2) out.push({ k: 'o' + b.id, at: this.at(b.d2, b.tm2 || '12:00', btz) - 90 * 60e3, title: `🧳 Check-out at ${b.tm2 || '12:00'} — ${b.title}`, body: 'Pack up, check the room, passports from the safe.' });
    }
    if (st.place !== false) places(t).filter((p) => p.status === 'pending' && p.day && p.time).forEach((p) => out.push({ k: 'p' + p.id, at: this.at(p.day, p.time, tz) - 30 * 60e3, title: `📍 In 30 min: ${p.name}`, body: `${p.time}${p.notes ? ' · ' + p.notes.slice(0, 80) : ''}`, tab: 'plan' }));
    (t.rem || []).forEach((r) => out.push({ k: 'r' + r.id, at: this.at(r.d, r.tm, tz), title: `⏰ ${r.text}`, body: t.meta.name, custom: r.id }));
    if (st.night !== false) tripDays(t.meta).forEach((d) => { const l = expenses(t).filter((e) => e.d === d && e.k !== 'settle'), pl = Object.values(t.pexp).filter((e) => !e.del && e.d === d);
      const tot = l.reduce((s, e) => s + expHome(e), 0), mine = l.reduce((s, e) => s + (shares(e)[t.meId] || 0), 0) + pl.reduce((s, e) => s + expHome(e), 0);
      out.push({ k: 'n' + d, at: this.at(d, '21:30', tz), title: tot ? `💰 Today: ${fmtMoney(tot, H)} spent` : '💰 Add today’s bills', body: tot ? `Your part ${fmtMoney(mine, H)}. Add any missing bills before you sleep.` : 'Anything spent today that is not in Safar yet?', tab: 'money', night: 1 }); });
    return out.filter((x) => x.at > now() + 30e3 && x.at < now() + 45 * 864e5).sort((a, b) => a.at - b.at);
  },
  reschedule() { clearTimeout(this.schT); this.schT = setTimeout(() => this.schedule(), 2500); },
  async schedule() {
    const list = this.plan(); const LN = this.P().LocalNotifications;
    if (!IS_NATIVE || !LN) { // web: remind while the app is open
      (this.webT || []).forEach(clearTimeout); this.webT = list.filter((x) => x.at - now() < 6 * 3600e3).map((x) => setTimeout(() => { toast(`${esc(x.title)}<br><small>${esc(x.body)}</small>`, { type: 'info', ms: 9000 }); this.webNote(x.title, x.body); }, x.at - now()));
      return;
    }
    try {
      const pend = await LN.getPending(); const mine = (pend.notifications || []).filter((n) => n.id >= this.ids.min && n.id < this.ids.max); if (mine.length) await LN.cancel({ notifications: mine.map((n) => ({ id: n.id })) });
      if (!list.length) return;
      const perm = await LN.checkPermissions(); if (perm.display !== 'granted') { if (S.settings.askedNotif) return; S.settings.askedNotif = 1; save(); const r = await LN.requestPermissions(); if (r.display !== 'granted') return; }
      await LN.schedule({ notifications: list.slice(0, 60).map((x, i) => ({ id: this.ids.min + i, title: x.title, body: x.body, channelId: 'safar', smallIcon: 'ic_stat_safar', schedule: { at: new Date(x.at), allowWhileIdle: true }, extra: { tab: x.tab || 'home' } })) });
    } catch (e) { console.warn('schedule', e); }
  },
  /* ---------- #32 alert now (only when the app is in the background) ---------- */
  async notify(lines) {
    if (!document.hidden || S.settings.groupAlerts === false) return; const body = lines.map((l) => l.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"')).join('\n');
    const LN = this.P().LocalNotifications;
    if (IS_NATIVE && LN) { try { await LN.schedule({ notifications: [{ id: 9950 + Math.floor(Math.random() * 40), title: lines.length > 1 ? `Safar · ${lines.length} updates` : 'Safar', body, channelId: 'safar', smallIcon: 'ic_stat_safar', extra: { tab: 'home' } }] }); } catch (e) {} return; }
    this.webNote(lines.length > 1 ? `Safar · ${lines.length} updates` : 'Safar', body);
  },
  async webNote(title, body) { try { if (!('Notification' in window) || Notification.permission !== 'granted') return; const r = await navigator.serviceWorker?.getRegistration(); if (r) r.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }); else new Notification(title, { body }); } catch (e) {} },
  async askWebNotif() { if (IS_NATIVE || !('Notification' in window)) return; if (Notification.permission === 'default') await Notification.requestPermission(); },
  /* ---------- #10 app update ---------- */
  newer(a, b) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) > (y[i] || 0)) return true; if ((x[i] || 0) < (y[i] || 0)) return false; } return false; },
  async checkUpdate(manual) {
    if (navigator.onLine === false) { if (manual) toast('No internet'); return; }
    try { const v = await fetchJ(D.APP_URL + 'app/version.json?ts=' + now(), 8000);
      if (!this.newer(v.version, VERSION)) { if (manual) toast(`✓ You have the latest version (${VERSION})`); return; }
      if (!IS_NATIVE) { // web version: new files are already live — just reload
        if (manual || S.settings.webSeen !== v.version) { S.settings.webSeen = v.version; save(); toast(`✨ Safar ${v.version} is ready`, { action: 'Reload', onAction: () => location.reload(), ms: 9000 }); } return; }
      if (!manual && S.settings.skipVer === v.version) return;
      Sheet.open(`<div class="sh-h"><h3>✨ Update — Safar ${esc(v.version)}</h3>${closeBtn()}</div>${v.notes ? `<div class="card small">${v.notes.map((n) => `<p>• ${esc(n)}</p>`).join('')}</div>` : ''}
        <p class="mut small">Your trip data stays — the new version installs over this one.</p><button class="btn pri full big" id="up-go">⬇️ Download update</button><button class="btn ghost full" id="up-skip">Later</button>`,
      { onMount: (b) => { wireClose(b); $('#up-go', b).onclick = () => { openExternal(v.apk.startsWith('http') ? v.apk : D.APP_URL + v.apk); Sheet.close(); toast('Open the downloaded file to install', { ms: 6000 }); }; $('#up-skip', b).onclick = () => { S.settings.skipVer = v.version; save(); Sheet.close(); }; } });
    } catch (e) { if (manual) toast('Could not check — try later'); }
  },
  /* ---------- #31 background sync (Android app keeps a small "Safar sync" notification while on) ---------- */
  bg(on) { S.settings.bgSync = !!on; save(); try { this.P().SafarNative?.bgSync({ on: !!on }); } catch (e) {} },
  hasBg() { return IS_NATIVE && !!this.P().SafarNative; },
  /* ---------- #34 backup ---------- */
  backupText() { saveNow(); return JSON.stringify(S); },
  async autoBackup(force) {
    const last = S.settings.lastBackup || 0; if (!force && now() - last < 20 * 3600e3) return; if (!T()) return;
    const P = this.P(), name = `safar-backup-${new Date().toISOString().slice(0, 10)}.json`;
    if (IS_NATIVE && P.Filesystem) {
      try { await P.Filesystem.writeFile({ path: 'Safar/backups/' + name, data: this.backupText(), directory: 'DOCUMENTS', encoding: 'utf8', recursive: true }); }
      catch (e) { try { await P.Filesystem.writeFile({ path: 'backups/' + name, data: this.backupText(), directory: 'DATA', encoding: 'utf8', recursive: true }); } catch (e2) { return; } }
      S.settings.lastBackup = now(); save();
      try { for (const dir of ['DOCUMENTS', 'DATA']) { const r = await P.Filesystem.readdir({ path: dir === 'DOCUMENTS' ? 'Safar/backups' : 'backups', directory: dir }).catch(() => null); const fl = (r?.files || []).map((f) => f.name || f).filter((n) => /^safar-backup-/.test(n)).sort(); for (const old of fl.slice(0, -7)) await P.Filesystem.deleteFile({ path: (dir === 'DOCUMENTS' ? 'Safar/backups/' : 'backups/') + old, directory: dir }); } } catch (e) {}
    }
  },
  async toDrive() { // share today's backup file → pick Google Drive
    const blob = new Blob([this.backupText()], { type: 'application/json' }); await saveBlob(`safar-backup-${new Date().toISOString().slice(0, 10)}.json`, blob); S.settings.lastBackup = now(); save();
  },
  /* ---------- reminders sheet ---------- */
  remSheet() {
    const t = T(); t.rem ||= []; const st = (S.settings.rem ||= {});
    const draw = (b) => { const l = this.plan(t); $('#rm-l', b).innerHTML = l.length ? l.slice(0, 25).map((x) => `<div class="leg rem"><span class="grow"><b>${esc(x.title)}</b><small class="mut">${new Date(x.at).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: t.meta.tz || undefined })}${t.meta.tz && t.meta.tz !== 'Asia/Kolkata' ? ' (trip time)' : ''}</small></span>${x.custom ? `<button class="ib sm" data-rdel="${x.custom}">${ic('trash', 14)}</button>` : ''}</div>`).join('') : '<p class="mut small center">Nothing coming up</p>'; };
    Sheet.open(`<div class="sh-h"><h3>⏰ Reminders</h3>${closeBtn()}</div>
      <p class="mut small">${IS_NATIVE ? 'Your phone reminds you even when Safar is closed.' : 'In the web version reminders show while Safar is open — the Android app reminds you even when closed.'}</p>
      ${[['book', '✈️ Flights, check-out, tours'], ['place', '📍 30 min before timed places'], ['night', '💰 9:30 PM — today’s spend']].map(([k, l]) => `<button class="toggle-row sm ${st[k] !== false ? 'on' : ''}" data-rk="${k}"><span class="grow"><b>${l}</b></span><span class="sw"><i></i></span></button>`).join('')}
      <div class="card"><input id="rm-t" placeholder="Reminder — e.g. Passport bag me rakha?"><div class="chips hscroll mt">${['🛂 Passport bag me rakha?', '🔌 Charger & power bank', '💵 Change money', '📱 Activate eSIM'].map((x) => `<button class="chip" data-rs="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        <div class="row gap mt"><input type="date" id="rm-d" class="grow" value="${todayIn(t.meta.tz)}"><input type="time" id="rm-tm" class="w40" value="09:00"></div><button class="btn pri full mt" id="rm-add">Add reminder</button></div>
      <div class="sec-h"><h3>Coming up</h3></div><div class="card" id="rm-l"></div>`,
    { full: true, onMount: (b) => { wireClose(b); draw(b);
      $$('[data-rk]', b).forEach((x) => (x.onclick = () => { const k = x.dataset.rk; st[k] = st[k] === false; x.classList.toggle('on', st[k] !== false); save(); draw(b); this.reschedule(); }));
      b.addEventListener('click', (e) => { const s = e.target.closest('[data-rs]'); if (s) $('#rm-t', b).value = s.dataset.rs; const d = e.target.closest('[data-rdel]'); if (d) { t.rem = t.rem.filter((r) => r.id !== d.dataset.rdel); save(); draw(b); this.reschedule(); } });
      $('#rm-add', b).onclick = () => { const text = $('#rm-t', b).value.trim(); if (!text) return toast('Write the reminder'); t.rem.push({ id: uid(6), text, d: $('#rm-d', b).value, tm: $('#rm-tm', b).value || '09:00' }); save(); $('#rm-t', b).value = ''; draw(b); this.reschedule(); toast('⏰ Reminder added'); this.askWebNotif(); };
    } });
  }
};
