/* Dhaasu Zombie Attack - AR co-op zombie shooter.
   Android Chrome: real AR (WebXR, zombies walk on your floor).  iPhone / others: phone camera + gyro.
   No camera: a virtual night arena.  Rooms: everyone fights their own zombies, waves are shared. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import qrcode from "qrcode-generator";
import { joinRoom, newRoomCode } from "./net.js";

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const Q = new URLSearchParams(location.search);
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
const COLORS = ["#ff5d5d", "#ffb627", "#2ec4b6", "#7b9cff", "#c77dff", "#7bd389", "#ff8fab", "#f4d35e"];
const VARIANTS = ["uncle", "babu", "dulha"];
const LINES = {
  head: ["HEADSHOT!", "Ek dum sir mein!", "Khopdi khul gayi!", "Bulls-eye!"],
  kill: ["Gaya!", "Ek kam!", "Soja beta", "Khatam!"],
  hurt: ["Bhaago!", "Peeche dekho!", "Kaat liya!"],
};
const pick = (a) => a[Math.floor(Math.random() * a.length)];

/* ================================================================ renderer & scene */
const canvas = $("gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.setClearColor(0x000000, 0);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.05, 80);
camera.position.set(0, 1.55, 0);
scene.add(camera);
const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x3a2a20, 1.35);
const sun = new THREE.DirectionalLight(0xfff0dd, 1.6);
sun.position.set(2, 5, 3);
scene.add(hemi, sun);
const fitFov = () => { camera.fov = innerWidth < innerHeight ? 64 : 46; };
fitFov();
addEventListener("resize", () => {
  if (renderer.xr.isPresenting) return;
  fitFov();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
});

/* virtual night arena (used when there is no camera) */
const arena = new THREE.Group();
(() => {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#1b2416"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 20 + Math.random() * 40;
    g.fillStyle = `rgb(${v * 0.8 | 0},${v | 0},${v * 0.6 | 0})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2 + Math.random() * 3);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); t.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, roughness: 1 }));
  arena.add(ground);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: "varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "varying vec3 p;void main(){float h=normalize(p).y;vec3 c=mix(vec3(.05,.07,.06),vec3(.02,.02,.07),clamp(h*1.6,0.,1.));float m=pow(max(0.,dot(normalize(p),normalize(vec3(.4,.5,-.8)))),400.);gl_FragColor=vec4(c+vec3(1.,.95,.8)*m*2.,1.);}",
  }));
  arena.add(sky);
  /* tombstones and dead stumps for depth cues */
  const stone = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.9 });
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, r = 9 + Math.random() * 18;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8 + Math.random() * 0.5, 0.14), stone);
    m.position.set(Math.cos(a) * r, 0.35, Math.sin(a) * r);
    m.rotation.set((Math.random() - 0.5) * 0.25, Math.random() * 3, (Math.random() - 0.5) * 0.2);
    arena.add(m);
  }
})();
const fogV = new THREE.FogExp2(0x0a0f0c, 0.06);

/* ================================================================ assets */
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const loadGLB = (u) => new Promise((res, rej) => loader.load(u, res, undefined, rej));
let ZT = null, GUN = null;
const assetsReady = Promise.all([loadGLB("zassets/zombie.glb"), loadGLB("zassets/pistol.glb")]).then(([z, g]) => {
  ZT = z;
  GUN = g.scene;
  z.scene.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; if (o.material) o.material.envMapIntensity = 0.6; } });
});

/* ================================================================ sound (synthesised, no files) */
let AC = null, master = null;
function audio() {
  if (AC) return AC;
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); master = AC.createGain(); master.gain.value = 0.9; master.connect(AC.destination); } catch (e) { AC = null; }
  return AC;
}
function noiseBuf(sec) {
  const b = AC.createBuffer(1, Math.floor(AC.sampleRate * sec), AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
const sfx = {
  shot() {
    if (!audio()) return;
    const t = AC.currentTime, n = AC.createBufferSource(); n.buffer = noiseBuf(0.35);
    const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(5200, t); f.frequency.exponentialRampToValueAtTime(300, t + 0.25);
    const g = AC.createGain(); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    n.connect(f); f.connect(g); g.connect(master); n.start(t);
    const o = AC.createOscillator(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15);
    const og = AC.createGain(); og.gain.setValueAtTime(0.8, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(og); og.connect(master); o.start(t); o.stop(t + 0.2);
  },
  click(hi) {
    if (!audio()) return;
    const t = AC.currentTime, o = AC.createOscillator(); o.type = "square"; o.frequency.value = hi ? 2400 : 1300;
    const g = AC.createGain(); g.gain.setValueAtTime(0.18, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.05);
  },
  splat(head) {
    if (!audio()) return;
    const t = AC.currentTime, n = AC.createBufferSource(); n.buffer = noiseBuf(0.2);
    const f = AC.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = head ? 900 : 500; f.Q.value = 1.2;
    const g = AC.createGain(); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    n.connect(f); f.connect(g); g.connect(master); n.start(t);
    if (head) { const o = AC.createOscillator(); o.frequency.value = 1760; const og = AC.createGain(); og.gain.setValueAtTime(0.25, t + 0.05); og.gain.exponentialRampToValueAtTime(0.001, t + 0.5); o.connect(og); og.connect(master); o.start(t + 0.05); o.stop(t + 0.5); }
  },
  groan(vol, pan) {
    if (!audio()) return;
    const t = AC.currentTime, d = 0.9 + Math.random() * 0.8;
    const o = AC.createOscillator(); o.type = "sawtooth"; o.frequency.setValueAtTime(70 + Math.random() * 40, t); o.frequency.linearRampToValueAtTime(50 + Math.random() * 30, t + d);
    const lfo = AC.createOscillator(); lfo.frequency.value = 6 + Math.random() * 4; const lg = AC.createGain(); lg.gain.value = 8; lfo.connect(lg); lg.connect(o.frequency);
    const f = AC.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 500 + Math.random() * 300; f.Q.value = 3;
    const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35 * vol, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    const p = AC.createStereoPanner ? AC.createStereoPanner() : null;
    o.connect(f); f.connect(g);
    if (p) { p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(master); } else g.connect(master);
    o.start(t); lfo.start(t); o.stop(t + d); lfo.stop(t + d);
  },
  hurt() {
    if (!audio()) return;
    const t = AC.currentTime, o = AC.createOscillator(); o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.3);
    const g = AC.createGain(); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.4);
  },
  horn(up) {
    if (!audio()) return;
    const t = AC.currentTime;
    [0, 0.18, 0.36].forEach((dt, i) => {
      const o = AC.createOscillator(); o.type = "triangle"; o.frequency.value = (up ? [392, 523, 659] : [330, 262, 196])[i];
      const g = AC.createGain(); g.gain.setValueAtTime(0.0001, t + dt); g.gain.exponentialRampToValueAtTime(0.3, t + dt + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + dt + 0.4);
      o.connect(g); g.connect(master); o.start(t + dt); o.stop(t + dt + 0.45);
    });
  },
};
const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

/* ================================================================ effects: blood, dirt, muzzle flash */
const dotTex = (() => {
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.4, "rgba(255,255,255,.6)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
})();
const parts = [];
const partGeo = new THREE.PlaneGeometry(1, 1);
function burst(pos, color, n, speed, size, life, gravity = 6) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color, transparent: true, depthWrite: false }));
    m.position.copy(pos);
    m.scale.setScalar(size * (0.6 + Math.random() * 0.8));
    scene.add(m);
    parts.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.8, (Math.random() - 0.5) * speed), t: 0, life: life * (0.6 + Math.random() * 0.6), g: gravity });
  }
}
function stepParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.t += dt;
    p.v.y -= p.g * dt;
    p.m.position.addScaledVector(p.v, dt);
    p.m.material.opacity = 1 - p.t / p.life;
    if (p.t >= p.life) { scene.remove(p.m); p.m.material.dispose(); parts.splice(i, 1); }
  }
}
const blobMat = new THREE.MeshBasicMaterial({
  map: (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(0,0,0,.7)"); r.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })(),
  transparent: true, depthWrite: false,
});
const blobGeo = new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2);

/* ================================================================ first-person gun */
const gunRig = new THREE.Group();
scene.add(gunRig);
let gunModel = null, muzzle = null, flash = null, flashLight = null, recoil = 0;
function setupGun() {
  gunModel = GUN.clone();
  gunModel.scale.setScalar(0.85);
  gunModel.position.set(0.13, -0.15, -0.30);
  gunModel.rotation.set(0.04, 0.06, 0);
  gunRig.add(gunModel);
  muzzle = gunModel.getObjectByName("muzzle") || gunModel;
  flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color: 0xffd27a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  flash.scale.setScalar(0.16);
  flash.visible = false;
  muzzle.add(flash);
  flashLight = new THREE.PointLight(0xffc070, 0, 6, 2);
  gunRig.add(flashLight);
  flashLight.position.set(0.12, -0.08, -0.6);
  gunModel.traverse((o) => { if (o.isMesh) { o.renderOrder = 10; o.material.depthTest = true; } });
}

/* ================================================================ player view: XR / camera+gyro / virtual */
let MODE = "virtual";            // xr | cam | virtual
let floorY = 0;
const pPos = new THREE.Vector3(), pDir = new THREE.Vector3(), camQ = new THREE.Quaternion();
let xrRef = null, xrHitSrc = null, xrFloorSet = false, xrSession = null;
const reticle = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.16, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7bd389 }));
reticle.visible = false;
reticle.matrixAutoUpdate = false;
scene.add(reticle);

/* gyro (DeviceOrientationControls math) */
let gyro = null, gyroOn = false;
const zee = new THREE.Vector3(0, 0, 1), q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)), eul = new THREE.Euler(), q0 = new THREE.Quaternion();
let yaw0 = null;
function onOrient(e) { if (e.alpha != null) { gyro = e; gyroOn = true; } }
function gyroQuat(q) {
  const a = THREE.MathUtils.degToRad(gyro.alpha || 0), b = THREE.MathUtils.degToRad(gyro.beta || 0), g = THREE.MathUtils.degToRad(gyro.gamma || 0);
  const orient = THREE.MathUtils.degToRad((screen.orientation && screen.orientation.angle) || window.orientation || 0);
  eul.set(b, a, -g, "YXZ");
  q.setFromEuler(eul);
  q.multiply(q1);
  q.multiply(q0.setFromAxisAngle(zee, -orient));
}
/* drag-to-look for desktop / no gyro */
let lookYaw = 0, lookPitch = 0;
let drag = null;
canvas.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 }; });
addEventListener("pointermove", (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag.moved += Math.abs(dx) + Math.abs(dy);
  drag.x = e.clientX; drag.y = e.clientY;
  if (!gyroOn && MODE !== "xr") { lookYaw -= dx * 0.005; lookPitch = clamp(lookPitch - dy * 0.004, -1.2, 1.2); }
});
addEventListener("pointerup", (e) => {
  if (!drag) return;
  const tap = drag.moved < 12 && performance.now() - drag.t < 400;
  drag = null;
  if (tap && e.target === canvas && G.state === "play") fire();
});
addEventListener("keydown", (e) => {
  if (e.code === "Space") { e.preventDefault(); if (G.state === "play") fire(); }
  if (e.key === "r" || e.key === "R") reload();
  if (e.key === "ArrowLeft") lookYaw += 0.15;
  if (e.key === "ArrowRight") lookYaw -= 0.15;
});

async function startCamera() {
  try {
    const st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
    const v = $("vid");
    v.srcObject = st;
    await v.play().catch(() => {});
    v.style.display = "block";
    return true;
  } catch (e) { return false; }
}
async function startGyro() {
  try {
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      const r = await DeviceOrientationEvent.requestPermission();
      if (r !== "granted") return false;
    }
    addEventListener("deviceorientation", onOrient);
    return true;
  } catch (e) { return false; }
}
async function xrSupported() {
  try { return !!(navigator.xr && (await navigator.xr.isSessionSupported("immersive-ar"))); } catch (e) { return false; }
}
async function startXR() {
  const s = await navigator.xr.requestSession("immersive-ar", {
    requiredFeatures: ["hit-test"], optionalFeatures: ["dom-overlay", "local-floor"], domOverlay: { root: $("ui") },
  });
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local");
  await renderer.xr.setSession(s);
  xrSession = s;
  xrRef = await s.requestReferenceSpace("local");
  const viewer = await s.requestReferenceSpace("viewer");
  xrHitSrc = await s.requestHitTestSource({ space: viewer });
  s.addEventListener("select", () => { if (!xrFloorSet) placeFloor(); else if (G.state === "play") fire(); });
  s.addEventListener("end", () => { xrSession = null; renderer.xr.enabled = false; if (G.state === "play" || G.state === "floor") endGame("AR band ho gaya"); });
  $("ui").addEventListener("beforexrselect", (ev) => { if (ev.target.closest && ev.target.closest("button")) ev.preventDefault(); });
  return true;
}
function placeFloor() {
  if (!reticle.visible) return;
  floorY = new THREE.Vector3().setFromMatrixPosition(reticle.matrix).y;
  xrFloorSet = true;
  reticle.visible = false;
  sfx.click(true);
  beginPlay();
}

/* ================================================================ zombies */
const zombies = [];
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), tmpV3 = new THREE.Vector3();
const HIT_PARTS = [
  // [name, from bone, to bone (or null = extend), radius, damage]
  ["head", "head", null, 0.13, 100],
  ["chest", "chest", "neck", 0.17, 40],
  ["belly", "spine", "chest", 0.16, 40],
  ["hips", "hips", "spine", 0.16, 35],
  ["thighL", "thighL", "shinL", 0.09, 22], ["thighR", "thighR", "shinR", 0.09, 22],
  ["shinL", "shinL", "footL", 0.07, 18], ["shinR", "shinR", "footR", 0.07, 18],
  ["armL", "upper_armL", "forearmL", 0.075, 22], ["armR", "upper_armR", "forearmR", 0.075, 22],
  ["foreL", "forearmL", "handL", 0.065, 18], ["foreR", "forearmR", "handR", 0.065, 18],
];
class Zombie {
  constructor(variant, x, z, speed) {
    const root = SkeletonUtils.clone(ZT.scene);
    const drop = [];
    root.traverse((o) => { if (o.userData && o.userData.variant && o.userData.variant !== variant) drop.push(o); });
    drop.forEach((o) => o.parent && o.parent.remove(o));
    root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; });
    this.root = root;
    this.variant = variant;
    root.position.set(x, floorY - 1.8, z);
    scene.add(root);
    this.mixer = new THREE.AnimationMixer(root);
    this.act = {};
    for (const clip of ZT.animations) this.act[clip.name] = this.mixer.clipAction(clip);
    ["attack", "hit", "die"].forEach((k) => { const a = this.act[k]; if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } });
    this.cur = null;
    this.play("idle", 0);
    this.bones = {};
    root.traverse((o) => { if (o.isBone) this.bones[o.name] = o; });
    this.hp = 100;
    this.state = "rise";
    this.t = 0;
    this.speed = speed;
    this.atkT = 0;
    this.hitT = 0;
    this.groanT = 1 + Math.random() * 4;
    this.blob = new THREE.Mesh(blobGeo, blobMat);
    this.blob.position.set(x, floorY + 0.005, z);
    scene.add(this.blob);
    this.spheres = HIT_PARTS.map((h) => ({ name: h[0], c: new THREE.Vector3(), r: h[3], dmg: h[4], a: h[1], b: h[2] }));
    burst(tmpV.set(x, floorY + 0.05, z), 0x5b4630, 26, 2.2, 0.12, 1.1, 5);
  }
  play(name, fade = 0.25) {
    const a = this.act[name];
    if (!a || this.cur === a) return a;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (this.cur) this.cur.fadeOut(fade);
    this.cur = a;
    return a;
  }
  updateSpheres() {
    for (const s of this.spheres) {
      const A = this.bones[s.a];
      if (!A) continue;
      A.getWorldPosition(s.c);
      if (s.b && this.bones[s.b]) {
        this.bones[s.b].getWorldPosition(tmpV2);
        s.c.lerp(tmpV2, 0.5);
      } else if (s.name === "head" && this.bones.neck) {
        this.bones.neck.getWorldPosition(tmpV2);
        tmpV3.copy(s.c).sub(tmpV2).normalize();
        s.c.addScaledVector(tmpV3, 0.1);
      }
    }
  }
  update(dt) {
    this.t += dt;
    const r = this.root;
    const dx = pPos.x - r.position.x, dz = pPos.z - r.position.z, dist = Math.hypot(dx, dz);
    if (this.state !== "dead") r.rotation.y = Math.atan2(dx, dz);
    if (this.state === "rise") {
      const k = Math.min(1, this.t / 1.4);
      r.position.y = floorY - 1.8 * (1 - k * k * (3 - 2 * k));
      if (Math.random() < dt * 14) burst(tmpV.set(r.position.x, floorY + 0.03, r.position.z), 0x5b4630, 2, 1.4, 0.08, 0.7, 5);
      if (k >= 1) { this.state = "walk"; this.play("walk", 0.4); }
    } else if (this.state === "walk") {
      const sp = this.speed * (this.hitT > 0 ? 0.25 : 1);
      if (dist > 0.75) { r.position.x += (dx / dist) * sp * dt; r.position.z += (dz / dist) * sp * dt; }
      if (this.act.walk) this.act.walk.timeScale = 0.8 + sp * 0.75;
      if (dist < 0.85) { this.state = "attack"; this.atkT = 0; this.dealt = false; this.play("attack", 0.15).reset().play(); }
    } else if (this.state === "attack") {
      this.atkT += dt;
      if (!this.dealt && this.atkT > 0.46) {
        this.dealt = true;
        if (dist < 1.15) hurtPlayer(9 + G.wave * 1.5, r.position);
      }
      if (this.atkT > 1.0) {
        if (dist < 0.95) { this.atkT = 0; this.dealt = false; this.cur = null; this.play("attack", 0.1); }
        else { this.state = "walk"; this.play("walk", 0.3); }
      }
    } else if (this.state === "dead") {
      if (this.t > 2.4) r.position.y -= dt * 0.35;
      if (this.t > 5) { this.remove(); return false; }
    }
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0 && this.state === "walk") this.play("walk", 0.2); }
    this.groanT -= dt;
    if (this.groanT <= 0 && this.state !== "dead") {
      this.groanT = 3 + Math.random() * 6;
      const vol = clamp(1.6 / (dist + 0.5), 0.05, 1);
      const pan = Math.sin(r.rotation.y - yawOf(camQ));
      sfx.groan(vol, -pan);
    }
    this.blob.position.set(r.position.x, floorY + 0.005, r.position.z);
    this.blob.visible = this.state !== "rise" || this.t > 0.6;
    this.mixer.update(dt);
    return true;
  }
  damage(dmg, part, point) {
    if (this.state === "dead") return false;
    this.hp -= dmg;
    burst(point, part === "head" ? 0x8a0a0a : 0x6a0c0c, part === "head" ? 26 : 12, 2.4, 0.05, 0.6, 7);
    if (this.hp <= 0) {
      this.state = "dead";
      this.t = 0;
      this.play("die", 0.12);
      return true;
    }
    if (this.state === "walk" || this.state === "attack") {
      this.hitT = 0.35;
      this.state = "walk";
      const a = this.act.hit;
      if (a) { a.reset().setEffectiveWeight(1).fadeIn(0.05).play(); if (this.cur && this.cur !== a) this.cur.fadeOut(0.05); this.cur = a; }
      const r = this.root, dx = r.position.x - pPos.x, dz = r.position.z - pPos.z, d = Math.hypot(dx, dz) || 1;
      r.position.x += (dx / d) * 0.12; r.position.z += (dz / d) * 0.12;
    }
    return false;
  }
  remove() {
    scene.remove(this.root);
    scene.remove(this.blob);
    this.mixer.stopAllAction();
  }
}
const yawOf = (q) => { tmpV.set(0, 0, -1).applyQuaternion(q); return Math.atan2(-tmpV.x, -tmpV.z); };

/* ================================================================ game state */
const G = {
  state: "menu", wave: 0, hp: 100, kills: 0, hs: 0, shots: 0, hits: 0, ammo: 12, reloading: 0, fireCD: 0,
  queue: 0, spawnT: 0, left: 0, down: false, room: null, net: null, me: null, players: new Map(), leader: false,
  joinTs: Date.now(), waveAt: 0, nextWaveAt: 0, over: false, arena: "medium",
};
const MAG = 12;
const perPlayer = (n) => Math.min(40, 3 + 2 * n);
const zSpeed = (n) => 0.42 + Math.min(0.5, n * 0.045);

function arenaRange() {
  if (MODE === "virtual") return [7, 11];
  return G.arena === "small" ? [3.2, 4.5] : G.arena === "big" ? [6, 9] : [4.5, 6.5];
}
function spawnOne() {
  const fwd = yawOf(camQ);
  const behind = Math.random() < 0.22 && G.wave > 1;
  const a = fwd + (behind ? Math.PI + (Math.random() - 0.5) * 1.6 : (Math.random() - 0.5) * 2.0);
  const [r0, r1] = arenaRange();
  const d = r0 + Math.random() * (r1 - r0);
  const x = pPos.x - Math.sin(a) * d, z = pPos.z - Math.cos(a) * d;
  const v = VARIANTS[Math.floor(Math.random() * VARIANTS.length)];
  const sp = zSpeed(G.wave) * (v === "dulha" ? 1.15 : v === "babu" ? 0.9 : 1) * (0.85 + Math.random() * 0.3);
  zombies.push(new Zombie(v, x, z, sp));
}

function hurtPlayer(d, from) {
  if (G.down || G.state !== "play") return;
  G.hp = Math.max(0, G.hp - d);
  sfx.hurt();
  buzz([60, 30, 60]);
  const v = $("dmg");
  v.style.opacity = "1";
  setTimeout(() => (v.style.opacity = "0"), 180);
  if (Math.random() < 0.3) popup(pick(LINES.hurt), "#ff8a8a");
  if (G.hp <= 0) goDown();
  hud();
}
function goDown() {
  G.down = true;
  $("downmsg").classList.remove("hide");
  zombies.forEach((z) => { if (z.state !== "dead") { z.state = "dead"; z.t = 2.3; z.play("idle"); } });
  G.queue = 0;
  G.left = 0;
  sfx.horn(false);
  sendSt();
  if (!G.net) setTimeout(() => endGame(), 1500);
}

/* ---------------- shooting */
const ray = new THREE.Ray();
function fire() {
  if (G.state !== "play" || G.down) return;
  if (G.reloading > 0 || G.fireCD > 0) return;
  if (G.ammo <= 0) { sfx.click(false); reload(); return; }
  G.ammo--;
  G.shots++;
  G.fireCD = 0.2;
  recoil = 1;
  sfx.shot();
  buzz(25);
  if (flash) { flash.visible = true; flash.material.rotation = Math.random() * 6; flashLight.intensity = 4; setTimeout(() => { flash.visible = false; flashLight.intensity = 0; }, 55); }
  ray.origin.copy(pPos).setY(camPosWorld.y);
  ray.direction.set(0, 0, -1).applyQuaternion(camQ).normalize();
  let best = null;
  for (const z of zombies) {
    if (z.state === "dead" || z.state === "rise" && z.t < 0.7) continue;
    z.root.updateMatrixWorld(true);
    z.updateSpheres();
    for (const s of z.spheres) {
      tmpV.copy(s.c).sub(ray.origin);
      const tca = tmpV.dot(ray.direction);
      if (tca < 0) continue;
      const d2 = tmpV.lengthSq() - tca * tca;
      if (d2 > s.r * s.r) continue;
      const t = tca - Math.sqrt(s.r * s.r - d2);
      if (!best || t < best.t || (Math.abs(t - best.t) < 0.05 && s.name === "head")) best = { t, z, s };
    }
  }
  if (best) applyHit(best.z, best.s, ray.at(best.t, new THREE.Vector3()));
  if (G.ammo <= 0) setTimeout(reload, 250);
  hud();
}
function applyHit(z, s, point) {
  G.hits++;
  const head = s.name === "head";
  sfx.splat(head);
  const killed = z.damage(s.dmg, s.name, point);
  hitMarker(head);
  if (killed) {
    G.kills++;
    if (head) G.hs++;
    G.left = Math.max(0, G.left - 1);
    popup(head ? pick(LINES.head) : pick(LINES.kill), head ? "#ffd27a" : "#fff");
    if (G.net) G.net.send({ t: "kf", name: G.me.name, col: G.me.col, head });
    feed(G.me.name, G.me.col, head);
    sendSt();
  }
}
function reload() {
  if (G.reloading > 0 || G.ammo === MAG || G.state !== "play") return;
  G.reloading = 1.3;
  sfx.click(false);
  setTimeout(() => sfx.click(true), 900);
  hud();
}

/* ================================================================ waves (leader decides, everyone fights their own) */
function startWave(n) {
  if (n <= G.wave && !(n === 1 && G.wave === 0)) return;
  G.wave = n;
  if (G.down) { G.down = false; G.hp = 60; $("downmsg").classList.add("hide"); }
  G.hp = Math.min(100, G.hp + (n > 1 ? 25 : 0));
  G.queue = perPlayer(n);
  G.left = G.queue;
  G.spawnT = 1.0;
  G.waveAt = performance.now();
  sfx.horn(true);
  banner(`Wave ${n}`, `${G.left} zombie aa rahe hain!`);
  sendSt();
  hud();
}
function leaderTick() {
  if (!G.leader || G.state !== "play" || G.over) return;
  const now = performance.now();
  const team = [...activePlayers()];
  const everyoneDone = team.every((p) => p.down || (p.wave >= G.wave && p.left === 0));
  const allDown = team.length && team.every((p) => p.down);
  if (allDown) { finishTeam(); return; }
  if (G.wave === 0) { if (now - G.playAt > 2500) announceWave(1); return; }
  /* someone joined late or missed the message: send them the current wave again */
  if (G.net && team.some((p) => p.ready && !p.down && p.wave < G.wave) && now - (G.resendAt || 0) > 3000) { G.resendAt = now; G.net.send({ t: "wave", n: G.wave }); }
  if (everyoneDone) {
    if (!G.nextWaveAt) { G.nextWaveAt = now + 5000; if (G.net) G.net.send({ t: "clear", n: G.wave }); waveClear(); }
    else if (now >= G.nextWaveAt) { G.nextWaveAt = 0; announceWave(G.wave + 1); }
  }
}
function announceWave(n) { if (G.net) G.net.send({ t: "wave", n }); startWave(n); }
function waveClear() { banner(`Wave ${G.wave} saaf!`, "+25 health · agla wave 5 sec mein"); sfx.horn(true); }
function finishTeam() {
  if (G.over) return;
  if (G.net) G.net.send({ t: "over" });
  endGame();
}

/* ================================================================ players / room */
function me() { return { id: G.net ? G.net.id : "solo", name: G.me.name, col: G.me.col, hp: G.hp, kills: G.kills, hs: G.hs, wave: G.wave, left: G.left + G.queue * 0, down: G.down, ready: G.state === "play", ts: G.joinTs }; }
function* activePlayers() {
  yield me();
  const now = performance.now();
  for (const p of G.players.values()) if (now - p.t < 7000) yield p;
}
function electLeader() {
  const list = [...activePlayers()].sort((a, b) => a.ts - b.ts || (a.id < b.id ? -1 : 1));
  G.leader = !G.net || list[0].id === me().id;
}
function sendSt() { if (G.net) G.net.send({ ...me(), t: "st" }); }
function onNet(m) {
  const now = performance.now();
  if (m.t === "st" || m.t === "hi") {
    const p = G.players.get(m.from) || {};
    Object.assign(p, { id: m.from, name: String(m.name || "?").slice(0, 14), col: m.col || "#fff", hp: +m.hp || 0, kills: +m.kills || 0, hs: +m.hs || 0,
      wave: +m.wave || 0, left: +m.left || 0, down: !!m.down, ready: !!m.ready, ts: +m.ts || Date.now(), t: now });
    const fresh = !G.players.has(m.from);
    G.players.set(m.from, p);
    if (m.t === "hi") sendSt();
    if (fresh && G.state !== "lobby") feedText(`${p.name} aa gaya`, p.col);
    if (G.state === "lobby" && p.ready) goPlaySetup();
    if (G.state === "lobby") renderLobby();
  } else if (m.t === "bye") {
    G.players.delete(m.from);
    if (G.state === "lobby") renderLobby();
  } else if (m.t === "start") {
    if (G.state === "lobby") goPlaySetup();
  } else if (m.t === "wave") {
    if (G.state === "play" || G.state === "floor") { if (G.state === "play") startWave(m.n); else G.pendingWave = m.n; }
  } else if (m.t === "clear") {
    if (G.state === "play" && !G.leader) waveClear();
  } else if (m.t === "kf") {
    feed(String(m.name || "?").slice(0, 14), m.col || "#fff", !!m.head);
  } else if (m.t === "over") {
    if (G.state === "play") endGame();
  } else if (m.t === "again") {
    if (G.state === "over") { resetRun(); goPlaySetup(); }
  }
}
setInterval(() => {
  if (!G.net) return;
  if (G.state === "lobby" || G.state === "play" || G.state === "floor" || G.state === "over") sendSt();
  electLeader();
  if (G.state === "lobby") renderLobby();
  $("netdot").className = G.net.connected() ? "on" : "";
}, 1000);
setInterval(leaderTick, 500);

/* ================================================================ HUD */
function hud() {
  $("hpbar").style.width = G.hp + "%";
  $("hpbar").style.background = G.hp > 50 ? "#7bd389" : G.hp > 25 ? "#ffb627" : "#ff5d5d";
  $("hpnum").textContent = Math.ceil(G.hp);
  $("ammo").textContent = G.reloading > 0 ? "Reload…" : `${G.ammo} / ${MAG}`;
  $("wave").textContent = G.wave ? `Wave ${G.wave}` : "Tayyar ho jao";
  $("left").textContent = G.wave ? `${G.left} zombie baaki` : "";
  $("kills").textContent = `${G.kills} kills · ${G.hs} headshots`;
  const team = [...activePlayers()];
  $("team").innerHTML = G.net ? team.sort((a, b) => b.kills - a.kills).map((p) =>
    `<div class="tm${p.down ? " dn" : ""}"><i style="background:${p.col}"></i><b>${esc(p.name)}</b><span>${p.down ? "💀" : Math.ceil(p.hp) + "❤"}</span><span>${p.kills}</span></div>`).join("") : "";
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
function popup(txt, col) {
  const d = document.createElement("div");
  d.className = "pop"; d.textContent = txt; d.style.color = col || "#fff";
  $("pops").appendChild(d);
  setTimeout(() => d.remove(), 1100);
}
function hitMarker(head) {
  const h = $("hitm");
  h.className = head ? "show head" : "show";
  clearTimeout(h._t);
  h._t = setTimeout(() => (h.className = ""), 160);
}
function banner(a, b) {
  $("ban1").textContent = a; $("ban2").textContent = b || "";
  const el = $("banner"); el.classList.remove("hide"); el.classList.remove("anim"); void el.offsetWidth; el.classList.add("anim");
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.add("hide"), 2600);
}
function feed(name, col, head) { feedText(`<b style="color:${col}">${esc(name)}</b> ne ${head ? "headshot 🎯" : "zombie"} giraya`, null, true); }
function feedText(html, col, raw) {
  const d = document.createElement("div");
  if (raw) d.innerHTML = html; else { d.textContent = html; if (col) d.style.color = col; }
  $("feed").prepend(d);
  while ($("feed").children.length > 4) $("feed").lastChild.remove();
  setTimeout(() => d.remove(), 5000);
}
/* radar: zombies around you, forward is up */
const rc = $("radar"), rx = rc.getContext("2d");
function drawRadar() {
  const W = rc.width, R = W / 2 - 4, yaw = yawOf(camQ), range = MODE === "virtual" ? 12 : 8;
  rx.clearRect(0, 0, W, W);
  rx.fillStyle = "rgba(10,20,14,.55)"; rx.beginPath(); rx.arc(W / 2, W / 2, R, 0, 7); rx.fill();
  rx.strokeStyle = "rgba(123,211,137,.5)"; rx.lineWidth = 1.5; rx.beginPath(); rx.arc(W / 2, W / 2, R, 0, 7); rx.stroke();
  rx.beginPath(); rx.arc(W / 2, W / 2, R / 2, 0, 7); rx.stroke();
  rx.fillStyle = "rgba(123,211,137,.18)"; rx.beginPath(); rx.moveTo(W / 2, W / 2); rx.arc(W / 2, W / 2, R, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); rx.fill();
  const arrows = [];
  for (const z of zombies) {
    if (z.state === "dead") continue;
    const dx = z.root.position.x - pPos.x, dz = z.root.position.z - pPos.z, d = Math.hypot(dx, dz);
    const ang = Math.atan2(-dx, -dz) - yaw; // 0 = straight ahead
    const rr = Math.min(R - 4, (d / range) * R);
    const sx = W / 2 - Math.sin(ang) * rr, sy = W / 2 - Math.cos(ang) * rr;
    rx.fillStyle = d < 1.6 ? "#ff3b3b" : "#ffb627";
    rx.beginPath(); rx.arc(sx, sy, d < 1.6 ? 5 : 4, 0, 7); rx.fill();
    let a = ((ang + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    if (d < 3.2 && Math.abs(a) > 0.65) arrows.push(a);
  }
  rx.fillStyle = "#fff"; rx.beginPath(); rx.arc(W / 2, W / 2, 3, 0, 7); rx.fill();
  const ar = $("arrows");
  ar.innerHTML = arrows.slice(0, 4).map((a) => `<div class="arw" style="transform:translate(-50%,-50%) rotate(${-a}rad) translateY(-38vmin)"></div>`).join("");
}

/* ================================================================ flow: menu → lobby → play → over */
function show(id) { ["menu", "lobby", "setup", "play", "over"].forEach((k) => $(k).classList.toggle("hide", k !== id)); }
function resetRun() {
  zombies.splice(0).forEach((z) => z.remove());
  Object.assign(G, { wave: 0, hp: 100, kills: 0, hs: 0, shots: 0, hits: 0, ammo: MAG, reloading: 0, queue: 0, left: 0, down: false, over: false, nextWaveAt: 0, pendingWave: 0 });
  $("downmsg").classList.add("hide");
}
function myName() {
  const n = ($("name").value || "").trim().slice(0, 14) || "Player " + Math.floor(Math.random() * 90 + 10);
  store.set("dz-name", n);
  let col = store.get("dz-col");
  if (!col) { col = COLORS[Math.floor(Math.random() * COLORS.length)]; store.set("dz-col", col); }
  G.me = { name: n, col };
}
function enterRoom(code) {
  myName();
  G.room = code;
  G.joinTs = Date.now();
  G.net = joinRoom(code, onNet, () => {});
  G.net.send({ ...me(), t: "hi" });
  setTimeout(() => G.net && G.net.send({ ...me(), t: "hi" }), 1500);
  G.state = "lobby";
  history.replaceState(null, "", location.pathname + "?room=" + code);
  const url = location.origin + location.pathname + "?room=" + code;
  try { const qr = qrcode(0, "M"); qr.addData(url); qr.make(); $("qr").innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2 }); } catch (e) { $("qr").textContent = url; }
  $("rcode").textContent = code;
  $("rurl").textContent = url;
  show("lobby");
  renderLobby();
}
function renderLobby() {
  electLeader();
  const list = [...activePlayers()].sort((a, b) => a.ts - b.ts);
  $("plist").innerHTML = list.map((p, i) => `<div class="pl"><i style="background:${p.col}"></i>${esc(p.name)}${i === 0 ? ' <small>👑 leader</small>' : ""}${p.id === me().id ? " <small>(tum)</small>" : ""}</div>`).join("");
  $("lstart").classList.toggle("hide", !G.leader);
  $("lwait").classList.toggle("hide", G.leader);
  $("pcount").textContent = list.length;
}
async function goPlaySetup() {
  G.state = "setup";
  show("setup");
  const xr = await xrSupported();
  $("sxr").classList.toggle("hide", !xr);
  $("scam").textContent = xr ? "📷 Camera mode (bina AR)" : "📷 Camera se khelo";
}
async function launch(kind) {
  audio(); AC && AC.resume && AC.resume();
  /* iPhone: motion permission must be asked inside the tap, before anything else is awaited */
  const gyroP = kind === "cam" ? startGyro() : null;
  await assetsReady;
  if (!gunModel) setupGun();
  G.arena = $("arena").value;
  if (kind === "xr") {
    try { await startXR(); MODE = "xr"; } catch (e) { alert("AR shuru nahi hua: " + (e && e.message ? e.message : e) + "\nCamera mode chalu kar rahe hain."); kind = "cam"; }
  }
  if (kind === "cam") {
    const ok = await startCamera();
    await (gyroP || startGyro());
    MODE = ok ? "cam" : "virtual";
    if (!ok) feedText("Camera nahi mila — virtual maidan chalu", "#ffb627");
  }
  if (kind === "virtual") MODE = "virtual";
  scene.fog = MODE === "virtual" ? fogV : null;
  if (MODE === "virtual") scene.add(arena); else scene.remove(arena);
  if (MODE !== "cam") $("vid").style.display = "none";
  show("play");
  if (MODE === "xr") { G.state = "floor"; $("floorhint").classList.remove("hide"); }
  else beginPlay();
}
function beginPlay() {
  $("floorhint").classList.add("hide");
  G.state = "play";
  G.playAt = performance.now();
  if (G.pendingWave) { startWave(G.pendingWave); G.pendingWave = 0; }
  sendSt();
  hud();
  if (!G.net || G.leader) banner("Tayyar?", "Pehla wave aa raha hai…");
}
function endGame(why) {
  if (G.state === "over") return;
  G.over = true;
  G.state = "over";
  try { if (xrSession) xrSession.end(); } catch (e) {}
  const team = [...activePlayers()].sort((a, b) => b.kills - a.kills);
  const acc = G.shots ? Math.round((G.hits / G.shots) * 100) : 0;
  $("osub").textContent = (why ? why + " · " : "") + `Wave ${G.wave} tak pahunche`;
  $("ostats").innerHTML = `<div><b>${G.kills}</b>kills</div><div><b>${G.hs}</b>headshots</div><div><b>${acc}%</b>nishana</div>`;
  $("oteam").innerHTML = G.net ? team.map((p, i) => `<div class="pl"><i style="background:${p.col}"></i>${i === 0 ? "🏆 " : ""}${esc(p.name)} <small>${p.kills} kills · ${p.hs} HS</small></div>`).join("") : "";
  $("oagain").textContent = G.net ? (G.leader ? "Sab phir se khelo" : "Leader ka intezaar…") : "Phir se khelo";
  $("oagain").disabled = !!G.net && !G.leader;
  show("over");
  sfx.horn(false);
  sendSt();
}

/* ================================================================ main loop */
const camPosWorld = new THREE.Vector3();
let last = performance.now();
renderer.setAnimationLoop((time, frame) => {
  const now = performance.now();
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  /* where am I looking? */
  if (MODE === "xr" && frame && xrRef) {
    const pose = frame.getViewerPose(xrRef);
    if (pose) {
      const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
      m.decompose(camPosWorld, camQ, tmpV);
      pPos.set(camPosWorld.x, floorY, camPosWorld.z);
    }
    if (!xrFloorSet && xrHitSrc) {
      const hits = frame.getHitTestResults(xrHitSrc);
      if (hits.length) {
        const p = hits[0].getPose(xrRef);
        reticle.visible = true;
        reticle.matrix.fromArray(p.transform.matrix);
      } else reticle.visible = false;
    }
  } else {
    if (gyroOn && gyro) gyroQuat(camera.quaternion);
    else camera.quaternion.setFromEuler(eul.set(lookPitch, lookYaw, 0, "YXZ"));
    camera.position.set(0, 1.55, 0);
    camQ.copy(camera.quaternion);
    camPosWorld.copy(camera.position);
    pPos.set(0, 0, 0);
    floorY = 0;
  }
  /* gun follows the view, with recoil and a little sway */
  gunRig.position.copy(camPosWorld);
  gunRig.quaternion.copy(camQ);
  if (gunModel) {
    recoil = Math.max(0, recoil - dt * 7);
    const rl = G.reloading > 0 ? Math.sin((1 - G.reloading / 1.3) * Math.PI) : 0;
    /* keep the pistol in the lower-right corner whatever the screen shape */
    const vf = MODE === "xr" ? 70 : camera.fov, asp = MODE === "xr" ? innerWidth / innerHeight : camera.aspect;
    const hh = 0.3 * Math.tan(THREE.MathUtils.degToRad(vf / 2)), hw = hh * asp;
    gunModel.position.set(Math.min(0.12, hw * 0.66), -Math.min(0.13, hh * 0.62) - rl * 0.12, -0.30 + recoil * 0.05);
    gunModel.rotation.set(0.05 + recoil * 0.35 - rl * 0.6, 0.12, rl * 0.4);
    gunModel.visible = G.state === "play" && !G.down;
  }
  if (G.state === "play") {
    G.fireCD = Math.max(0, G.fireCD - dt);
    if (G.reloading > 0) { G.reloading -= dt; if (G.reloading <= 0) { G.reloading = 0; G.ammo = MAG; hud(); } }
    if (G.queue > 0 && !G.down) {
      G.spawnT -= dt;
      const alive = zombies.filter((z) => z.state !== "dead").length;
      if (G.spawnT <= 0 && alive < 6 + G.wave) { spawnOne(); G.queue--; G.spawnT = Math.max(0.6, 2.6 - G.wave * 0.15) * (0.6 + Math.random() * 0.8); }
    }
  }
  for (let i = zombies.length - 1; i >= 0; i--) if (!zombies[i].update(dt)) zombies.splice(i, 1);
  /* keep zombies from stacking into each other */
  for (let i = 0; i < zombies.length; i++) for (let j = i + 1; j < zombies.length; j++) {
    const a = zombies[i].root.position, b = zombies[j].root.position, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d > 0 && d < 0.55 && zombies[i].state !== "dead" && zombies[j].state !== "dead") {
      const push = (0.55 - d) * 0.5;
      a.x -= (dx / d) * push; a.z -= (dz / d) * push; b.x += (dx / d) * push; b.z += (dz / d) * push;
    }
  }
  stepParts(dt);
  if (G.state === "play") { drawRadar(); if (Math.floor(now / 250) !== Math.floor((now - dt * 1000) / 250)) hud(); }
  renderer.render(scene, camera);
});

/* ================================================================ wire up the menus */
$("name").value = store.get("dz-name") || "";
$("bsolo").onclick = () => { myName(); G.net = null; G.leader = true; resetRun(); goPlaySetup(); };
$("bcreate").onclick = () => { resetRun(); enterRoom(newRoomCode()); };
$("bjoin").onclick = () => {
  const c = ($("jcode").value || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (c.length < 4) { $("jcode").focus(); return; }
  resetRun(); enterRoom(c);
};
$("lstart").onclick = () => { G.net && G.net.send({ t: "start" }); goPlaySetup(); };
$("lshare").onclick = async () => {
  const url = $("rurl").textContent;
  try { if (navigator.share) await navigator.share({ title: "Dhaasu Zombie Attack", text: "Mere room mein aao, zombies maarne hain!", url }); else { await navigator.clipboard.writeText(url); $("lshare").textContent = "Link copy ho gaya ✓"; } } catch (e) {}
};
$("sxr").onclick = () => launch("xr");
$("scam").onclick = () => launch("cam");
$("svirt").onclick = () => launch("virtual");
$("bfire").addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); fire(); });
$("breload").addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); reload(); });
$("bquit").onclick = () => { if (confirm("Game chhod doge?")) { if (G.net) G.net.send({ t: "bye" }); endGame("Tumne game chhoda"); } };
$("oagain").onclick = () => {
  if (G.net) { if (!G.leader) return; G.net.send({ t: "again" }); }
  resetRun();
  goPlaySetup();
};
$("ohome").onclick = () => { if (G.net) { G.net.send({ t: "bye" }); G.net.close(); G.net = null; } G.players.clear(); resetRun(); G.state = "menu"; history.replaceState(null, "", location.pathname); show("menu"); };
addEventListener("pagehide", () => { if (G.net) G.net.send({ t: "bye" }); });
if (Q.get("room")) { $("jcode").value = Q.get("room").toUpperCase(); $("joinhint").classList.remove("hide"); }
show("menu");
window.__z = { G, zombies, spawnOne, fire, startWave, launch, camera, hurt: hurtPlayer,
  killAll() { zombies.forEach((z) => { if (z.state !== "dead" && z.state !== "rise") { z.updateSpheres(); applyHit(z, z.spheres[0], z.spheres[0].c.clone()); } }); }, get MODE() { return MODE; }, set look(v) { lookYaw = v[0]; lookPitch = v[1]; } };
