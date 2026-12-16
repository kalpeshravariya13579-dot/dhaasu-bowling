/* Dhaasu Zombie - room networking over public MQTT relays (same relays as Dhaasu Bowling).
   Every phone publishes to and listens on one room topic on all relays; messages are de-duplicated,
   so there is no host server and no player limit beyond what the relays carry. */

const RELAYS_DEFAULT = [
  { u: "wss://public.cloud.shiftr.io", user: "public", pass: "public" },
  { u: "wss://broker.emqx.io:8084/mqtt" },
  { u: "wss://broker.hivemq.com:8884/mqtt" },
];
/* ?relay=ws://host:port lets a test run against a local broker */
const RELAYS = (() => { try { const r = new URLSearchParams(location.search).get("relay"); return r ? [{ u: r }] : RELAYS_DEFAULT; } catch (e) { return RELAYS_DEFAULT; } })();
const rnd = (n) => Math.random().toString(36).slice(2, 2 + n);

/* tiny MQTT 3.1.1 client (QoS 0) - from Dhaasu Bowling */
function mqttClient(r, cid, onMsg, onUp, onFail) {
  const enc = new TextEncoder(), dec = new TextDecoder();
  const S = (t) => { const b = enc.encode(t); return [b.length >> 8, b.length & 255, ...b]; };
  const RL = (n) => { const o = []; do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; o.push(d); } while (n > 0); return o; };
  const PK = (h, b) => new Uint8Array([h, ...RL(b.length), ...b]);
  let ws = null, buf = new Uint8Array(0), up = false, ping = null, pid = 1, stop = false, tries = 0, ever = false;
  const subs = [];
  const api = {
    get up() { return up; },
    sub(t) { subs.push(t); if (up) doSub(t); },
    pub(t, txt) { try { if (up && ws.readyState === 1) ws.send(PK(0x30, [...S(t), ...enc.encode(txt)])); } catch (e) {} },
    close() { stop = true; try { ws && ws.close(); } catch (e) {} },
  };
  function doSub(t) { pid = (pid % 65000) + 1; try { ws.send(PK(0x82, [pid >> 8, pid & 255, ...S(t), 0])); } catch (e) {} }
  function parse() {
    for (;;) {
      if (buf.length < 2) return;
      let m = 1, len = 0, i = 1, b;
      do { if (i >= buf.length) return; b = buf[i++]; len += (b & 127) * m; m *= 128; } while (b & 128);
      if (buf.length < i + len) return;
      const h = buf[0], body = buf.slice(i, i + len);
      buf = buf.slice(i + len);
      const ty = h >> 4;
      if (ty === 2) {
        if (body[1] === 0) {
          up = true; ever = true; tries = 0; subs.forEach(doSub);
          clearInterval(ping); ping = setInterval(() => { try { ws.send(PK(0xc0, [])); } catch (e) {} }, 20000);
          onUp && onUp();
        } else { try { ws.close(); } catch (e) {} }
      } else if (ty === 3) {
        const tl = (body[0] << 8) | body[1];
        let o = 2 + tl;
        if ((h >> 1) & 3) o += 2;
        try { onMsg(dec.decode(body.subarray(2, 2 + tl)), dec.decode(body.subarray(o))); } catch (e) {}
      }
    }
  }
  function open() {
    if (stop) return;
    try { ws = new WebSocket(r.u, ["mqtt"]); } catch (e) { fail(); return; }
    ws.binaryType = "arraybuffer";
    buf = new Uint8Array(0);
    const to = setTimeout(() => { if (!up) { try { ws.close(); } catch (e) {} } }, 7000);
    ws.onopen = () => {
      let f = 2;
      const pl = [...S(cid)];
      if (r.user) { f |= 128; pl.push(...S(r.user)); }
      if (r.pass) { f |= 64; pl.push(...S(r.pass)); }
      ws.send(PK(0x10, [...S("MQTT"), 4, f, 0, 30, ...pl]));
    };
    ws.onmessage = (e) => { const d = new Uint8Array(e.data), nb = new Uint8Array(buf.length + d.length); nb.set(buf); nb.set(d, buf.length); buf = nb; parse(); };
    ws.onclose = () => { clearTimeout(to); clearInterval(ping); const was = up; up = false; if (stop) return; if (was || ever) setTimeout(open, 1500); else fail(); };
  }
  function fail() { tries++; if (onFail && onFail(tries) === false) return; if (!stop) setTimeout(open, Math.min(20000, 2000 * tries)); }
  open();
  return api;
}

export function newRoomCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let s = "";
  for (let i = 0; i < 5; i++) s += A[Math.floor(Math.random() * A.length)];
  return s;
}

/* join a room: returns {id, send(msg), close(), connected()} ; onMsg(msg) gets every other player's message */
export function joinRoom(code, onMsg, onStatus) {
  const id = rnd(8);
  const topic = "dhaasu-zombie/v1/" + code.toUpperCase();
  const seen = new Map();
  let seq = 0;
  const clients = RELAYS.map((r, ri) => {
    const c = mqttClient(r, "z-" + id + "-" + ri, (t, txt) => {
      let d;
      try { d = JSON.parse(txt); } catch (e) { return; }
      if (!d || typeof d.from !== "string" || d.from === id || typeof d.m !== "object" || !d.m) return;
      const k = d.from + ":" + d.s;
      if (seen.has(k)) return;
      seen.set(k, Date.now());
      if (seen.size > 4000) { const cut = Date.now() - 60000; for (const [kk, tt] of seen) if (tt < cut) seen.delete(kk); }
      d.m.from = d.from.slice(0, 12);
      onMsg(d.m);
    }, () => onStatus && onStatus(clients.filter((x) => x && x.up).length));
    c.sub(topic);
    return c;
  });
  return {
    id,
    send(m) { const txt = JSON.stringify({ from: id, s: ++seq, m }); clients.forEach((c) => c.pub(topic, txt)); },
    connected() { return clients.filter((c) => c.up).length; },
    close() { clients.forEach((c) => c.close()); },
  };
}
