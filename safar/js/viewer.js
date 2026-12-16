/* Safar — full-screen document viewer with pinch-zoom, pan and double-tap.
   Photos open in full resolution, PDFs are re-drawn sharp at every zoom level (so small text stays readable),
   Word .docx opens as a page, anything else can be opened in another app. Works offline. */
function zoomPan(box, content, { max = 10, onSettle, onSwipe, onMove } = {}) {
  let s = 1, x = 0, y = 0, st = null, lastTap = 0, settleT, moved = false; const pts = new Map();
  const bw = () => box.clientWidth, bh = () => box.clientHeight, cw = () => content.offsetWidth * s, ch = () => content.offsetHeight * s;
  const clamp = () => { x = cw() <= bw() ? (bw() - cw()) / 2 : Math.min(0, Math.max(bw() - cw(), x)); y = ch() <= bh() ? (bh() - ch()) / 2 : Math.min(0, Math.max(bh() - ch(), y)); };
  const apply = () => { content.style.transform = `translate(${x}px,${y}px) scale(${s})`; onMove && onMove(); };
  const settle = () => { clearTimeout(settleT); settleT = setTimeout(() => onSettle && onSettle(api), 220); };
  const local = (e) => { const r = box.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const zoomAt = (ns, cx, cy) => { ns = Math.max(1, Math.min(max, ns)); x = cx - ((cx - x) * ns) / s; y = cy - ((cy - y) * ns) / s; s = ns; clamp(); apply(); settle(); };
  const snap = () => { const l = [...pts.values()]; st = { s, x, y, p: l.map((p) => ({ ...p })) }; if (l.length > 1) { st.d = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y); st.m = { x: (l[0].x + l[1].x) / 2, y: (l[0].y + l[1].y) / 2 }; } };
  box.addEventListener('pointerdown', (e) => {
    try { box.setPointerCapture(e.pointerId); } catch (x_) {} pts.set(e.pointerId, local(e)); snap(); moved = false;
    if (pts.size === 1) { const t = Date.now(), p = local(e); if (t - lastTap < 300) { zoomAt(s > 1.3 ? 1 : 3, p.x, p.y); lastTap = 0; } else lastTap = t; }
  });
  box.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, local(e)); const l = [...pts.values()];
    if (l.length >= 2 && st.d) { const d = Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y), m = { x: (l[0].x + l[1].x) / 2, y: (l[0].y + l[1].y) / 2 };
      const ns = Math.max(1, Math.min(max, (st.s * d) / st.d)); x = m.x - ((st.m.x - st.x) * ns) / st.s; y = m.y - ((st.m.y - st.y) * ns) / st.s; s = ns; moved = true; clamp(); apply(); settle(); }
    else if (l.length === 1 && st.p.length === 1) { const dx = l[0].x - st.p[0].x, dy = l[0].y - st.p[0].y; if (Math.abs(dx) + Math.abs(dy) > 6) moved = true;
      if (cw() > bw() + 1 || ch() > bh() + 1) { x = st.x + dx; y = st.y + dy; clamp(); apply(); settle(); } }
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return; const p0 = st && st.p.length === 1 ? st.p[0] : null, p1 = pts.get(e.pointerId); pts.delete(e.pointerId);
    if (p0 && !pts.size && onSwipe && s <= 1.02) { const dx = p1.x - p0.x, dy = p1.y - p0.y; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1); }
    if (pts.size) snap();
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('wheel', (e) => { e.preventDefault(); const p = local(e); zoomAt(s * (e.deltaY < 0 ? 1.15 : 1 / 1.15), p.x, p.y); }, { passive: false });
  const api = { get s() { return s; }, get x() { return x; }, get y() { return y; }, zoom: (f) => zoomAt(s * f, bw() / 2, bh() / 2), reset: () => { s = 1; clamp(); apply(); settle(); }, refit: () => { clamp(); apply(); } };
  return api;
}

const Viewer = {
  /* doc = { name, kind: 'img'|'pdf'|'docx'|'file', blob, pages: [dataURL] (old saves / photos), start } */
  async open(doc) {
    const name = doc.name || '', pages = doc.pages || null; let i = doc.start || 0, n = pages ? pages.length : 1, pdf = null, zp = null, task = null, urls = [];
    Sheet.open(`<div class="vw-top"><button class="ib" data-close>${ic('x', 20)}</button><b class="grow vw-name">${esc(name)}</b><small class="mut" id="vw-n"></small>${doc.blob ? `<button class="ib" id="vw-sh" title="Open in other app">${ic('share', 18)}</button>` : ''}</div>
      <div class="vw-box" id="vw-box"><div class="vw-c" id="vw-c"></div><canvas class="vw-hd" id="vw-hd"></canvas><div class="vw-msg" id="vw-msg"></div></div>
      <div class="vw-bot"><button class="ib" id="vw-p">${ic('up', 18)}</button><button class="ib" id="vw-zo">−</button><span id="vw-z">100%</span><button class="ib" id="vw-zi">+</button><button class="ib" id="vw-x">${ic('down', 18)}</button></div>`,
    { full: true, cls: 'viewer', onClose: () => { try { task && task.cancel(); } catch (e) {} urls.forEach((u) => URL.revokeObjectURL(u)); try { pdf && pdf.destroy(); } catch (e) {} }, onMount: async (b) => {
      wireClose(b); const box = $('#vw-box', b), c = $('#vw-c', b), hd = $('#vw-hd', b), msg = $('#vw-msg', b), dpr = Math.min(3, window.devicePixelRatio || 1);
      const zl = () => { $('#vw-z', b).textContent = Math.round((zp ? zp.s : 1) * 100) + '%'; };
      const hideHd = () => { hd.style.display = 'none'; try { task && task.cancel(); } catch (e) {} };
      let pdfPage = null, fit = 1;
      const fitBox = (w, h) => { const bw = box.clientWidth, bh = box.clientHeight, k = Math.min(bw / w, bh / h); return { w: Math.round(w * k), h: Math.round(h * k) }; };
      const drawHd = async (z) => { // sharp re-draw of exactly what is on screen (PDF)
        if (!pdfPage || z.s <= 1.05) return hideHd(); try { task && task.cancel(); } catch (e) {}
        const bw = box.clientWidth, bh = box.clientHeight; hd.width = Math.round(bw * dpr); hd.height = Math.round(bh * dpr); hd.style.width = bw + 'px'; hd.style.height = bh + 'px';
        const vp = pdfPage.getViewport({ scale: fit * z.s * dpr, offsetX: z.x * dpr, offsetY: z.y * dpr }); const ctx = hd.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, hd.width, hd.height);
        task = pdfPage.render({ canvasContext: ctx, viewport: vp }); try { await task.promise; hd.style.display = 'block'; } catch (e) {} };
      const nav = () => { $('#vw-n', b).textContent = n > 1 ? `${i + 1} / ${n}` : ''; $('#vw-p', b).style.visibility = n > 1 ? '' : 'hidden'; $('#vw-x', b).style.visibility = n > 1 ? '' : 'hidden'; };
      const mk = () => { zp = zoomPan(box, c, { max: pdf ? 12 : 8, onSettle: (z) => { zl(); if (pdf) drawHd(z); }, onMove: () => { zl(); hideHd(); }, onSwipe: (d) => go(i + d) }); };
      const show = async () => {
        nav(); hideHd(); msg.textContent = ''; c.style.transform = ''; c.innerHTML = '';
        if (pages || doc.kind === 'img') {
          const src = pages ? pages[i] : (urls[0] ||= URL.createObjectURL(doc.blob)); const im = new Image(); im.decoding = 'async'; im.src = src; await im.decode().catch(() => {});
          const f = fitBox(im.naturalWidth || 1, im.naturalHeight || 1); im.style.width = f.w + 'px'; im.style.height = f.h + 'px'; im.draggable = false; c.appendChild(im);
        } else if (doc.kind === 'pdf') {
          if (!pdf) { msg.textContent = 'Opening PDF…'; await loadScript('vendor/pdfjs/pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.js', location.href).href;
            pdf = await pdfjsLib.getDocument({ data: await doc.blob.arrayBuffer() }).promise; n = pdf.numPages; nav(); msg.textContent = ''; }
          pdfPage = await pdf.getPage(i + 1); const v1 = pdfPage.getViewport({ scale: 1 }), f = fitBox(v1.width, v1.height); fit = f.w / v1.width;
          const cv = document.createElement('canvas'), k = Math.min(2 * dpr, Math.sqrt(9e6 / (f.w * f.h))); cv.width = Math.round(f.w * k); cv.height = Math.round(f.h * k); cv.style.width = f.w + 'px'; cv.style.height = f.h + 'px';
          const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); c.appendChild(cv);
          await pdfPage.render({ canvasContext: ctx, viewport: pdfPage.getViewport({ scale: fit * k }) }).promise;
        } else if (doc.kind === 'docx') {
          msg.textContent = 'Opening document…'; await loadScript('vendor/mammoth.browser.min.js');
          try { const r = await mammoth.convertToHtml({ arrayBuffer: await doc.blob.arrayBuffer() }, { convertImage: mammoth.images.imgElement((img) => img.read('base64').then((d) => ({ src: `data:${img.contentType};base64,${d}` }))) });
            const pg = document.createElement('div'); pg.className = 'docx-page'; pg.style.width = box.clientWidth + 'px'; pg.innerHTML = r.value || '<p>(empty document)</p>'; c.appendChild(pg); msg.textContent = ''; }
          catch (e) { msg.innerHTML = 'Could not open this Word file here.<br>Tap ⤴ (top right) to open it in another app.'; }
        } else msg.innerHTML = `${esc(name)}<br><br>This file type opens in another app — tap ⤴ at the top right.`;
        if (!zp) mk(); else zp.reset(); zp.refit(); zl();
      };
      const go = (j) => { if (j < 0 || j >= n || j === i) return; i = j; show(); };
      $('#vw-p', b).onclick = () => go(i - 1); $('#vw-x', b).onclick = () => go(i + 1);
      $('#vw-zi', b).onclick = () => zp && zp.zoom(1.5); $('#vw-zo', b).onclick = () => zp && zp.zoom(1 / 1.5);
      const sh = $('#vw-sh', b); if (sh) sh.onclick = () => openOutside(name, doc.blob);
      try { await show(); } catch (e) { console.error(e); msg.textContent = 'Could not open this file'; }
    } });
  }
};

/* open a file in another app (Android share sheet → Drive PDF viewer, Word, WhatsApp…) or download on the web */
async function openOutside(name, blob) {
  const P = window.Capacitor?.Plugins;
  if (IS_NATIVE && P?.Filesystem && P?.Share) {
    const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
    const { uri } = await P.Filesystem.writeFile({ path: 'open/' + name.replace(/[^\w.\- ]/g, '_'), data: b64, directory: 'CACHE', recursive: true });
    try { await P.Share.share({ title: name, files: [uri] }); } catch (e) {} return;
  }
  const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* photos anywhere in the app (bill photos, diary) open in the zoom viewer too */
function viewImages(list, start = 0, title = '') { if (list && list.length) Viewer.open({ name: title, pages: list, start }); }
