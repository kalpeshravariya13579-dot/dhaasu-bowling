/* Safar — IndexedDB for big things that don't fit in localStorage: bill photos, document files, diary photos.
   Keys are "<tripId>:<id>". Everything here stays on the phone except bill photos (synced small). */
const IDB = {
  _db: null,
  open() {
    if (this._db) return Promise.resolve(this._db);
    return new Promise((res, rej) => {
      const r = indexedDB.open('safar-files', 1);
      r.onupgradeneeded = () => { const db = r.result; for (const s of ['imgs', 'files', 'photos']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s); };
      r.onsuccess = () => { this._db = r.result; res(this._db); };
      r.onerror = () => rej(r.error);
    });
  },
  async tx(store, mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => { const tr = db.transaction(store, mode); const st = tr.objectStore(store); const out = fn(st); tr.oncomplete = () => res(out && 'result' in out ? out.result : out); tr.onerror = () => rej(tr.error); });
  },
  get(store, key) { return this.tx(store, 'readonly', (s) => s.get(key)).catch(() => null); },
  put(store, key, val) { return this.tx(store, 'readwrite', (s) => s.put(val, key)); },
  del(store, key) { return this.tx(store, 'readwrite', (s) => s.delete(key)).catch(() => null); },
  async keys(store, prefix = '') {
    const db = await this.open();
    return new Promise((res) => { const out = []; const tr = db.transaction(store, 'readonly'); const rq = tr.objectStore(store).openKeyCursor(prefix ? IDBKeyRange.bound(prefix, prefix + '￿') : undefined);
      rq.onsuccess = () => { const c = rq.result; if (c) { out.push(c.key); c.continue(); } else res(out); }; rq.onerror = () => res(out); });
  }
};

/* images: read a picked file → resized JPEG data URL */
function readImage(file, max = 1280, q = 0.7) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const img = new Image();
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', q)); };
    img.onerror = (e) => { URL.revokeObjectURL(url); rej(e); }; img.src = url;
  });
}
function shrinkDataUrl(d, max, q) { return fetch(d).then((r) => r.blob()).then((b) => readImage(b, max, q)); }
function pickFile(accept = 'image/*', { capture, multiple } = {}) {
  return new Promise((res) => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; if (capture) i.setAttribute('capture', capture); if (multiple) i.multiple = true;
    i.onchange = () => res(multiple ? [...i.files] : i.files[0] || null); i.click(); });
}
function viewImages(list, start = 0, title = '') { // fullscreen pager for data URLs
  if (!list.length) return; let i = start;
  Sheet.open(`<div class="sh-h"><h3>${esc(title) || '🖼️'}</h3><small class="mut" id="iv-n"></small>${closeBtn()}</div><div class="iv"><img id="iv-img" alt=""></div>
    ${list.length > 1 ? `<div class="row gap"><button class="btn ghost grow" id="iv-p">${ic('up', 16)} Prev</button><button class="btn ghost grow" id="iv-x">Next ${ic('down', 16)}</button></div>` : ''}`,
  { full: true, onMount: (b) => { wireClose(b); const show = () => { $('#iv-img', b).src = list[i]; $('#iv-n', b).textContent = list.length > 1 ? `${i + 1}/${list.length}` : ''; }; show();
    const p = $('#iv-p', b), x = $('#iv-x', b); if (p) { p.onclick = () => { i = (i - 1 + list.length) % list.length; show(); }; x.onclick = () => { i = (i + 1) % list.length; show(); }; } } });
}
