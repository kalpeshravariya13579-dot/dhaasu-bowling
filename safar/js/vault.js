/* Safar — documents vault: photos & PDFs of tickets, passport, visa… stored only on this phone (IndexedDB),
   viewable offline, with an optional PIN / fingerprint lock. PDFs are turned into page images once, so they open without internet. */
const Vault = {
  _until: 0,
  locked() { return !!S.settings.pin; },
  unlocked() { return !this.locked() || this._until > now(); },
  async hash(pin, salt) { const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '|' + pin))); return [...h].map((x) => x.toString(16).padStart(2, '0')).join(''); },
  bio() { // which fingerprint method this phone has
    const P = window.Capacitor?.Plugins; if (IS_NATIVE && P?.NativeBiometric) return 'native';
    if (!IS_NATIVE && window.PublicKeyCredential && location.protocol === 'https:') return 'webauthn'; return null;
  },
  async bioCheck() {
    try {
      if (this.bio() === 'native') { await window.Capacitor.Plugins.NativeBiometric.verifyIdentity({ reason: 'Open your documents', title: 'Safar' }); return true; }
      if (this.bio() === 'webauthn' && S.settings.pin?.cred) {
        const id = Uint8Array.from(atob(S.settings.pin.cred), (c) => c.charCodeAt(0));
        await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: [{ type: 'public-key', id }], userVerification: 'required', timeout: 60000 } }); return true;
      }
    } catch (e) { console.warn('bio', e); }
    return false;
  },
  unlock() {
    if (this.unlocked()) return Promise.resolve(true);
    return new Promise((res) => { let ok = false;
      const bioOn = S.settings.pin?.bio && this.bio();
      Sheet.open(`<div class="sh-h"><h3>🔒 Documents locked</h3>${closeBtn()}</div><input id="vl-p" class="pin" type="password" inputmode="numeric" maxlength="6" placeholder="PIN" autocomplete="off">
        <button class="btn pri full big mt" id="vl-go">Unlock</button>${bioOn ? `<button class="btn ghost full" id="vl-bio">👆 Use fingerprint</button>` : ''}`,
      { onClose: () => res(ok), onMount: (b) => { wireClose(b);
        const go = async () => { const p = S.settings.pin; if ((await this.hash($('#vl-p', b).value, p.s)) === p.h) { ok = true; this._until = now() + 5 * 60e3; Sheet.close(); } else { toast('Wrong PIN'); $('#vl-p', b).value = ''; vibrate([60, 40, 60]); } };
        $('#vl-go', b).onclick = go; $('#vl-p', b).addEventListener('keydown', (e) => e.key === 'Enter' && go());
        $('#vl-p', b).addEventListener('input', async (e) => { if (e.target.value.length === (S.settings.pin.n || 4)) go(); });
        const bb = $('#vl-bio', b); const tryBio = async () => { if (await this.bioCheck()) { ok = true; this._until = now() + 5 * 60e3; Sheet.close(); } };
        if (bb) { bb.onclick = tryBio; setTimeout(tryBio, 350); } else setTimeout(() => $('#vl-p', b).focus(), 300); } });
    });
  },
  settings(cb) {
    const on = this.locked(), bio = this.bio();
    Sheet.open(`<div class="sh-h"><h3>🔒 Document lock</h3>${closeBtn()}</div><p class="mut small">Locks PNR numbers and files (passport, tickets) in Bookings & docs. Asks again after 5 minutes.</p>
      ${on ? '' : `<input id="vs-p" class="pin" type="password" inputmode="numeric" maxlength="6" placeholder="New PIN (4–6 digits)"><input id="vs-p2" class="pin mt" type="password" inputmode="numeric" maxlength="6" placeholder="Repeat PIN">`}
      ${on ? `${bio ? `<button class="toggle-row ${S.settings.pin.bio ? 'on' : ''}" id="vs-bio"><span class="grow"><b>👆 Fingerprint</b><small class="mut">Unlock with fingerprint / face</small></span><span class="sw"><i></i></span></button>` : ''}<button class="btn ghost full danger-t" id="vs-off">Remove PIN lock</button>` : `<button class="btn pri full big mt" id="vs-set">Set PIN</button>`}
      <p class="mut small">Forgot the PIN? Files can't be opened — only "Reset app" clears them.</p>`,
    { onMount: (b) => { wireClose(b);
      const set = $('#vs-set', b); if (set) set.onclick = async () => { const a = $('#vs-p', b).value, c = $('#vs-p2', b).value; if (!/^\d{4,6}$/.test(a)) return toast('PIN: 4 to 6 digits'); if (a !== c) return toast('PINs don’t match');
        const s = uid(12); S.settings.pin = { s, h: await this.hash(a, s), n: a.length }; this._until = now() + 5 * 60e3; save(); Sheet.close(); toast('🔒 PIN set'); cb && cb(); };
      const off = $('#vs-off', b); if (off) off.onclick = async () => { if (!(await this.unlock())) return; delete S.settings.pin; save(); Sheet.close(); toast('Lock removed'); cb && cb(); };
      const bb = $('#vs-bio', b); if (bb) bb.onclick = async () => { const p = S.settings.pin;
        if (p.bio) { p.bio = 0; save(); bb.classList.remove('on'); return; }
        if (!(await this.unlock())) return;
        if (bio === 'webauthn') { try { const c = await navigator.credentials.create({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Safar' }, user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'safar', displayName: 'Safar' }, pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000 } });
          p.cred = btoa(String.fromCharCode(...new Uint8Array(c.rawId))); } catch (e) { return toast('Fingerprint not available here'); } }
        else if (!(await this.bioCheck())) return toast('Fingerprint not confirmed');
        p.bio = 1; save(); bb.classList.add('on'); toast('👆 Fingerprint on'); };
    } });
  },
  /* ---------- files ---------- */
  pre: (t, docId) => `${t.id}:${docId}:`,
  async count(t, docId) { try { return (await IDB.keys('files', this.pre(t, docId))).length; } catch (e) { return 0; } },
  async list(t, docId) { const ks = await IDB.keys('files', this.pre(t, docId)); const out = []; for (const k of ks) { const f = await IDB.get('files', k); if (f) out.push({ key: k, ...f }); } return out.sort((a, b) => a.ts - b.ts); },
  kindOf(f) { const n = (f.name || '').toLowerCase(), m = f.type || '';
    return m.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(n) ? 'img' : m === 'application/pdf' || n.endsWith('.pdf') ? 'pdf' : n.endsWith('.docx') || m.includes('wordprocessingml') ? 'docx' : 'file'; },
  async thumbOf(f, kind) {
    try { if (kind === 'img') return await readImage(f, 240, 0.7);
      if (kind === 'pdf') { await loadScript('vendor/pdfjs/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.js', location.href).href;
        const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise; const pg = await pdf.getPage(1), v = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 240 / v.width });
        const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise;
        const n = pdf.numPages; pdf.destroy(); return { th: c.toDataURL('image/jpeg', 0.7), n }; } } catch (e) { console.warn('thumb', e); }
    return null;
  },
  async add(t, docId, mode = 'file') { // keeps the ORIGINAL file, so zooming stays sharp
    const files = await pickFile(mode === 'photo' ? 'image/*' : '*/*', { multiple: true }); if (!files || !files.length) return [];
    const keys = [];
    for (const f of files) {
      toast(`📎 Saving ${esc(f.name || 'file')}…`, { ms: 1500 });
      try { const kind = this.kindOf(f); let blob = f;
        if (kind === 'img' && f.size > 15e6) blob = await (await fetch(await readImage(f, 4096, 0.92))).blob(); // only huge photos get reduced
        const th = await this.thumbOf(f, kind), rec = { name: f.name || 'file', kind, mime: f.type || '', blob, size: blob.size, ts: now() };
        if (th && th.th) { rec.th = th.th; rec.n = th.n; } else if (typeof th === 'string') rec.th = th;
        const key = this.pre(t, docId) + uid(6); await IDB.put('files', key, rec); keys.push(key); }
      catch (e) { console.error(e); toast(`Could not save ${esc(f.name || 'file')}`); }
    }
    return keys;
  },
  async view(key) { if (!(await this.unlock())) return; const f = await IDB.get('files', key); if (!f) return;
    if (f.pages) return Viewer.open({ name: f.name, pages: f.pages }); // saved by an older version
    Viewer.open({ name: f.name, kind: f.kind, blob: f.blob }); },
  remove(key) { return IDB.del('files', key); },
  async filesBox(t, docId, el, onChange) { // little file list used inside the booking form
    const l = await this.list(t, docId); const lockedNow = !this.unlocked();
    const ico = { img: '🖼️', pdf: '📕', docx: '📘', file: '📄' }, pg = (f) => (f.pages ? f.pages.length : f.n || 0);
    el.innerHTML = l.map((f) => `<div class="fchip" data-k="${f.key}">${f.th && !lockedNow ? `<img src="${f.th}" alt="">` : (ico[f.kind] || '📄')} <span>${esc(f.name.length > 22 ? f.name.slice(0, 20) + '…' : f.name)}</span>${pg(f) > 1 ? `<small>${pg(f)}p</small>` : ''}${lockedNow ? '' : `<button type="button" class="x" data-rm="${f.key}">${ic('x', 12)}</button>`}</div>`).join('') +
      `<button type="button" class="chip" data-add="photo">📷 Photo</button><button type="button" class="chip" data-add="file">📎 PDF / Word / file</button>`;
    el.onclick = async (e) => {
      const rm = e.target.closest('[data-rm]'); if (rm) { e.stopPropagation(); if (await ask('Remove file?', '', { ok: 'Remove', danger: true })) { await this.remove(rm.dataset.rm); this.filesBox(t, docId, el, onChange); onChange && onChange(); } return; }
      const ad = e.target.closest('[data-add]'); if (ad) { const k = await this.add(t, docId, ad.dataset.add); if (k.length) { this.filesBox(t, docId, el, onChange); onChange && onChange(k); } return; }
      const fc = e.target.closest('[data-k]'); if (fc) this.view(fc.dataset.k);
    };
  }
};
