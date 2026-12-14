/* Dhaasu Bowling 3D engine: three.js renderer for the Blender-built alley + Rapier physics.
   The game logic (players, scoring, phone controller, network) stays in index.html and talks to
   this through window.DB3D.create().  Game coordinates: x across, y down the lane, z up.
   three.js: (x, y, z)_three = (x, z, -y)_game. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import RAPIER from "@dimforge/rapier3d-compat";
import { createPhysics } from "./physics.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));

async function create(opts) {
  const base = opts.base || "assets3d/";
  const onEvent = opts.onEvent || (() => {});
  if (typeof WebAssembly !== "object") throw new Error("no-wasm");

  /* ---------------- renderer ---------------- */
  const canvas = document.createElement("canvas");
  canvas.id = "gl3d";
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;display:block";
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", stencil: false });
  } catch (e) {
    throw new Error("no-webgl");
  }
  const isGL2 = renderer.capabilities.isWebGL2;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0306);
  const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 80);
  cam.layers.enable(1);
  const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  /* ---------------- loading ---------------- */
  await RAPIER.init();
  const getJSON = (u) => fetch(base + u).then((r) => r.json());
  const [LAY, PROF] = await Promise.all([getJSON("layout.json"), getJSON("pin_profile.json")]);
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const glb = (u) => new Promise((res, rej) => loader.load(base + u, res, undefined, rej));
  const [alley, pinG, ballG, setter] = await Promise.all([glb("alley.glb"), glb("pin.glb"), glb("ball.glb"), glb("pinsetter.glb")]);
  const { HEAD, LW, EDGE, BALL_R, LANES, LP } = LAY;
  const BR = BALL_R;

  /* environment light from the Blender panorama (LDR fallback on old GPUs) */
  let envTex = null;
  try {
    const pm = new THREE.PMREMGenerator(renderer);
    const hdr = await new Promise((res, rej) => new RGBELoader().setDataType(isGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType).load(base + "env.hdr", res, undefined, rej));
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    envTex = pm.fromEquirectangular(hdr).texture;
    hdr.dispose();
    pm.dispose();
  } catch (e) {
    envTex = null;
  }
  scene.environment = envTex;

  /* ---------------- alley ---------------- */
  const reflMats = [], emissive = { gold: [], pink: [], teal: [], warm: [], flame: [] };
  const laneRoot = alley.scene;
  laneRoot.traverse((o) => {
    if (!o.isMesh) return;
    o.matrixAutoUpdate = false;
    o.updateMatrix();
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (m.map) m.map.anisotropy = ANISO;
      const n = m.name || "";
      if (/^lane_(heads|pine|deck)$|^lane_mark$|^foul_line$/.test(n)) {
        o.layers.set(1); // lane surfaces are not drawn into their own reflection
        o.receiveShadow = true;
        if (!reflMats.includes(m)) reflMats.push(m);
      }
      if (/^lane_mark$|^foul_line$/.test(n)) {
        m.polygonOffset = true;
        m.polygonOffsetFactor = -2;
        m.polygonOffsetUnits = -2;
      }
      if (n === "approach" || n === "lane_approach") o.receiveShadow = true;
      if (/^fairy_gold|^string_fairy_gold/.test(n)) emissive.gold.push(m);
      if (/fairy_pink/.test(n)) emissive.pink.push(m);
      if (/fairy_teal/.test(n)) emissive.teal.push(m);
      if (/^bulb_warm$/.test(n)) emissive.warm.push(m);
      if (/^flame$/.test(n)) emissive.flame.push(m);
      m.envMapIntensity = /^lane_/.test(n) ? 0.6 : /gold|brass|copper|alu/.test(n) ? 1.0 : 0.8;
    }
  });
  scene.add(laneRoot);
  for (const k in emissive) emissive[k] = [...new Set(emissive[k])];

  /* ---------------- planar reflection on the glossy lane ---------------- */
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;
  const RU = { reflTex: { value: black }, texMat: { value: new THREE.Matrix4() }, reflK: { value: 0.42 } };
  for (const m of reflMats) {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, RU);
      sh.vertexShader = "uniform mat4 texMat;\nvarying vec4 vRP;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\nvRP=texMat*modelMatrix*vec4(transformed,1.0);");
      const inj = `{vec2 ru=vRP.xy/vRP.w;float rough=clamp(roughnessFactor*1.0,0.0,1.0);
        vec3 rc=texture2D(reflTex,ru).rgb*.5+texture2D(reflTex,ru+vec2(0.,.0012)).rgb*.25+texture2D(reflTex,ru-vec2(0.,.0012)).rgb*.25;
        float fr=.06+.94*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),5.);
        outgoingLight=outgoingLight*(1.-.12*reflK)+rc*reflK*fr;}\n`;
      const tag = sh.fragmentShader.includes("#include <opaque_fragment>") ? "#include <opaque_fragment>" : "#include <output_fragment>";
      sh.fragmentShader = "uniform sampler2D reflTex;\nuniform float reflK;\nvarying vec4 vRP;\n" + sh.fragmentShader.replace(tag, inj + tag);
    };
    m.customProgramCacheKey = () => "lane-refl";
    m.needsUpdate = true;
  }
  const rCam = new THREE.PerspectiveCamera();
  let rt = null;
  const _d = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(0, 1, 0), _o = new THREE.Vector3(),
    _pl = new THREE.Plane(), _cp = new THREE.Vector4(), _q4 = new THREE.Vector4();
  function renderRefl() {
    if (!rt) { RU.reflTex.value = black; return; }
    rCam.position.set(cam.position.x, -cam.position.y, cam.position.z);
    _d.set(0, 0, -1).applyQuaternion(cam.quaternion);
    _t.copy(cam.position).add(_d); _t.y = -_t.y;
    _u.set(0, 1, 0).applyQuaternion(cam.quaternion); _u.y = -_u.y;
    rCam.up.copy(_u);
    rCam.lookAt(_t);
    rCam.near = cam.near; rCam.far = cam.far;
    rCam.projectionMatrix.copy(cam.projectionMatrix);
    rCam.updateMatrixWorld();
    rCam.matrixWorldInverse.copy(rCam.matrixWorld).invert();
    RU.texMat.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(rCam.projectionMatrix).multiply(rCam.matrixWorldInverse);
    _pl.setFromNormalAndCoplanarPoint(_n, _o);
    _pl.applyMatrix4(rCam.matrixWorldInverse);
    _cp.set(_pl.normal.x, _pl.normal.y, _pl.normal.z, _pl.constant);
    const e = rCam.projectionMatrix.elements;
    _q4.set((Math.sign(_cp.x) + e[8]) / e[0], (Math.sign(_cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    _cp.multiplyScalar(2 / _cp.dot(_q4));
    e[2] = _cp.x; e[6] = _cp.y; e[10] = _cp.z + 1 - 0.003; e[14] = _cp.w;
    rCam.projectionMatrixInverse.copy(rCam.projectionMatrix).invert();
    RU.reflTex.value = black;
    const sm = renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, rCam);
    renderer.setRenderTarget(null);
    renderer.shadowMap.needsUpdate = sm;
    RU.reflTex.value = rt.texture;
  }

  /* ---------------- glow sprites for every little bulb (no bloom pass on TV GPUs) ---------------- */
  const glowTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.2, "rgba(255,255,255,.55)"); r.addColorStop(0.5, "rgba(255,255,255,.12)"); r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const glowGroups = [];
  function bulbCenters(mesh) {
    /* each joined object is a set of tiny spheres: cluster vertices into bulb centres */
    const p = mesh.geometry.attributes.position, m = mesh.matrixWorld, v = new THREE.Vector3();
    const cells = new Map();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      const k = Math.round(v.x / 0.06) + "," + Math.round(v.y / 0.06) + "," + Math.round(v.z / 0.06);
      let c = cells.get(k);
      if (!c) cells.set(k, (c = [0, 0, 0, 0]));
      c[0] += v.x; c[1] += v.y; c[2] += v.z; c[3]++;
    }
    return [...cells.values()].map((c) => [c[0] / c[3], c[1] / c[3], c[2] / c[3]]);
  }
  laneRoot.updateMatrixWorld(true);
  const glowSpec = [
    [/^(fairy|string_fairy)_gold/, 0xffb050, 0.10, 0.9],
    [/^(fairy|string_fairy)_pink/, 0xff3a8a, 0.10, 0.9],
    [/^(fairy|string_fairy)_teal/, 0x40ffe0, 0.10, 0.9],
    [/^sign_bulbs/, 0xffc070, 0.16, 1.0],
    [/^pendant_bulbs/, 0xffc070, 0.9, 0.55],
    [/^(deepstambh_flames|diya_emblems)/, 0xff9a30, 0.12, 0.9],
    [/^kandil_(orange|pink)/, 0xff7030, 1.1, 0.16],
    [/^neon_edges/, 0x30ffd8, 0.0, 0],
  ];
  laneRoot.traverse((o) => {
    if (!o.isMesh) return;
    for (const [re, col, size, op] of glowSpec) {
      if (!size || !re.test(o.name)) continue;
      const pts = bulbCenters(o);
      const geo = new THREE.BufferGeometry();
      const arr = new Float32Array(pts.length * 3), ph = new Float32Array(pts.length);
      pts.forEach((q, i) => { arr.set(q, i * 3); ph[i] = Math.random() * 6.28; });
      geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
      geo.setAttribute("phase", new THREE.BufferAttribute(ph, 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: { map: { value: glowTex }, color: { value: new THREE.Color(col) }, size: { value: size }, op: { value: op }, time: { value: 0 }, scale: { value: 500 }, tw: { value: /fairy|sign/.test(o.name) ? 1 : 0.15 } },
        vertexShader: "attribute float phase;uniform float size,scale,time,tw;varying float vA;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=size*scale/-mv.z;vA=1.-tw*.5+tw*.5*sin(time*2.3+phase);gl_Position=projectionMatrix*mv;}",
        fragmentShader: "uniform sampler2D map;uniform vec3 color;uniform float op;varying float vA;void main(){gl_FragColor=vec4(color*op*vA,1.)*texture2D(map,gl_PointCoord).a;}",
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const pts3 = new THREE.Points(geo, mat);
      pts3.frustumCulled = false;
      scene.add(pts3);
      glowGroups.push(mat);
      break;
    }
  });

  /* ---------------- lights ---------------- */
  const hemi = new THREE.HemisphereLight(0xffe2c4, 0x2a0a10, envTex ? 0.25 : 0.75);
  scene.add(hemi);
  const deckSpots = [];
  for (const lx of LANES) {
    const s = new THREE.SpotLight(0xfff0dc, lx === 0 ? 2.6 : 2.0, 6.5, 0.85, 0.6, 1.2);
    s.position.set(lx, 0.78, -(LAY.MASK_Y + 0.15));
    s.target.position.set(lx, 0, -(HEAD + 0.45));
    if (lx === 0) {
      s.castShadow = true;
      s.shadow.mapSize.set(1024, 1024);
      s.shadow.bias = -0.0004;
      s.shadow.camera.near = 0.3;
      s.shadow.camera.far = 4;
    }
    scene.add(s, s.target);
    deckSpots.push(s);
  }
  const lanePts = [];
  for (const [x, y] of [[-LP / 2, 2], [LP / 2, 2], [-LP / 2, 9], [LP / 2, 9]]) {
    const pl = new THREE.PointLight(0xffc488, 2.2, 9, 1.6);
    pl.position.set(x, 1.95, -y);
    scene.add(pl);
    lanePts.push(pl);
  }

  /* ---------------- pins (instanced: hero LOD for the player's lane, light LOD next door) ---------------- */
  let pinGeoHi, pinGeoLo, pinMat;
  pinG.scene.traverse((o) => {
    if (!o.isMesh) return;
    o.updateMatrixWorld();
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (/lod/.test(o.name)) pinGeoLo = g; else { pinGeoHi = g; pinMat = o.material; }
  });
  pinGeoLo.translate(-0.25, 0, 0); /* LOD1 sat 25 cm to the side in Blender */
  pinGeoLo.computeBoundingSphere();
  pinMat.envMapIntensity = 0.65;
  pinMat.color.setScalar(0.92);
  const pinHi = new THREE.InstancedMesh(pinGeoHi, pinMat, 10);
  const pinLo = new THREE.InstancedMesh(pinGeoLo, pinMat, 20);
  for (const im of [pinHi, pinLo]) { im.castShadow = true; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); }

  /* ---------------- ball: swirl mask tinted per player in the shader ---------------- */
  let ballGeo = null, holeGeo = null, ballMat0 = null, holeMat = null;
  ballG.scene.updateMatrixWorld(true);
  ballG.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
    if (/hole/.test(o.material.name)) { holeGeo = g; holeMat = o.material; } else { ballGeo = g; ballMat0 = o.material; }
  });
  const maskTex = await new Promise((res) => new THREE.TextureLoader().load(base + "ball_mask.png", res, undefined, () => res(null)));
  if (maskTex) { maskTex.flipY = false; maskTex.anisotropy = ANISO; }
  function ballMaterial(colHex) {
    const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.09, metalness: 0.0, clearcoat: 1.0, clearcoatRoughness: 0.04, envMapIntensity: 1.25 });
    const c = new THREE.Color(colHex);
    const hsl = {}; c.getHSL(hsl);
    const dark = new THREE.Color().setHSL(hsl.h, Math.min(1, hsl.s * 1.05), Math.max(0.05, hsl.l * 0.22));
    const light = new THREE.Color().setHSL(hsl.h, hsl.s * 0.75, Math.min(0.9, 0.55 + hsl.l * 0.35));
    m.userData.u = { mask: { value: maskTex }, cDark: { value: dark.convertSRGBToLinear() }, cLight: { value: light.convertSRGBToLinear() }, cLogo: { value: new THREE.Color(0xffd27a).convertSRGBToLinear() } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, m.userData.u);
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vBUv;").replace("#include <uv_vertex>", "#include <uv_vertex>\nvBUv=uv;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D mask;uniform vec3 cDark,cLight,cLogo;varying vec2 vBUv;")
        .replace("#include <map_fragment>", "{vec3 mk=texture2D(mask,vBUv).rgb;diffuseColor.rgb=mix(mix(cDark,cLight,mk.r),cLogo,mk.g);}");
    };
    m.customProgramCacheKey = () => "ball-tint";
    return m;
  }
  if (!ballGeo) ballGeo = new THREE.SphereGeometry(BR, 48, 32);
  /* phone hand -> where the ball is held/released: never above 0.46 m and never closer than
     0.6 m behind the foul line, so it sits low in the bowler's view instead of over the sign */
  const handY = (py) => clamp(py, -0.6, 0.7);
  const handZ = (pz) => BR + clamp((pz - 0.11) / 0.99, 0, 1) * 0.35;
  const ballCache = new Map();
  const ballMatFor = (col) => { if (!ballCache.has(col)) ballCache.set(col, ballMaterial(col)); return ballCache.get(col); };
  function makeBallMesh(col) {
    const g = new THREE.Group();
    const shell = new THREE.Mesh(ballGeo, maskTex ? ballMatFor(col) : ballMat0);
    shell.castShadow = true;
    g.add(shell);
    if (holeGeo) g.add(new THREE.Mesh(holeGeo, holeMat));
    g.userData.shell = shell;
    scene.add(g);
    return g;
  }
  /* soft contact shadow under each ball (the deck spot only covers the pins) */
  const blobTex = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(0,0,0,.8)"); r.addColorStop(0.45, "rgba(0,0,0,.35)"); r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  function makeBlob() {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: 0.75 }));
    b.rotation.x = -Math.PI / 2;
    b.renderOrder = 2;
    b.layers.set(1);
    scene.add(b);
    return b;
  }

  /* ---------------- pinsetter meshes per lane ---------------- */
  const setterSrc = {};
  setter.scene.traverse((o) => { if (o.isMesh || o.isGroup) setterSrc[o.name] = o; });
  const sweepSrc = setter.scene.getObjectByName("sweep"), deckSrc = setter.scene.getObjectByName("deck");
  setter.scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (m.name === "alu") { m.color.setRGB(0.3, 0.31, 0.33); m.metalness = 0.6; m.roughness = 0.55; m.envMapIntensity = 0.5; }
      if (m.name === "stripe_gold" || m.name === "sweep_face") m.envMapIntensity = 0.4;
    }
  });

  /* ---------------- physics ---------------- */
  const P = createPhysics(RAPIER, LAY, PROF.profile);
  const lanes = LANES.map((x0, k) => {
    const L = P.makeLane(x0, x0 === 0);
    L.ballMesh = makeBallMesh(x0 === 0 ? "#ffb627" : ["#3d7dd8", "#c0392b", "#16a085", "#8e44ad"][k % 4]);
    L.ballMesh.visible = false;
    L.blob = makeBlob();
    L.sweepMesh = sweepSrc.clone();
    L.deckMesh = deckSrc.clone();
    L.sweepMesh.position.set(x0, 0.95, -(HEAD - 0.5));
    L.deckMesh.position.set(x0, 1.45, -(HEAD + 1.5 * LAY.ROW));
    scene.add(L.sweepMesh, L.deckMesh);
    L.sweepMesh.visible = L.deckMesh.visible = false;
    L.auto = { st: "idle", t: 2 + k * 3.5 + Math.random() * 3, rs: null };
    return L;
  });
  const main = lanes[1];

  /* ---------------- aim guide ---------------- */
  const NDOT = 12;
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffb627, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const dots = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.045, 0.42).rotateX(-Math.PI / 2), dotMat, NDOT);
  dots.layers.set(1);
  dots.frustumCulled = false;
  dots.renderOrder = 3;
  scene.add(dots);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.155, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffb627, transparent: true, opacity: 0.7, depthWrite: false }));
  ring.layers.set(1);
  ring.renderOrder = 3;
  scene.add(ring);

  /* ---------------- pin & ball sync ---------------- */
  const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), HID = new THREE.Matrix4().makeScale(0, 0, 0);
  function syncPins() {
    let lo = 0;
    for (const L of lanes) {
      for (const p of L.pins) {
        let m = HID;
        if (p.live) {
          const t = p.rb.translation(), r = p.rb.rotation();
          V.set(t.x, t.y, t.z);
          QT.set(r.x, r.y, r.z, r.w);
          m = M4.compose(V, QT, S1);
        }
        if (L === main) pinHi.setMatrixAt(p.i, m); else pinLo.setMatrixAt(lo++, m);
      }
    }
    pinHi.instanceMatrix.needsUpdate = pinLo.instanceMatrix.needsUpdate = true;
  }
  function syncBall(L) {
    const b = L.ball, g = L.ballMesh;
    if (b.live) {
      const t = b.rb.translation(), r = b.rb.rotation();
      g.position.set(t.x, t.y, t.z);
      g.quaternion.set(r.x, r.y, r.z, r.w);
      g.visible = t.y > -0.3;
    }
    const y = g.position.y;
    L.blob.visible = g.visible && y > 0.0 && y < 0.6 && -g.position.z < LAY.DECK_END;
    L.blob.position.set(g.position.x, 0.002, g.position.z);
    L.blob.material.opacity = 0.75 * clamp(1 - (y - BR) * 2.2, 0, 1);
    L.blob.scale.setScalar(1 + (y - BR) * 1.6);
  }

  /* ---------------- pinsetter (driven by the game's own timeline for the main lane) ---------------- */
  /* the game's 2D timeline drops the bar 50 cm before the head pin; in 3D it comes down just
     behind the facade (17.49 m) so pins lying at the front of the deck are caught too */
  const BAR0 = HEAD - 0.5, BAR1 = 19.67, BAR3 = LAY.MASK_Y + 0.07;
  function pinsetterPose(L, by, bz, D, show) {
    const y3 = BAR3 + ((by - BAR0) * (BAR1 - BAR3)) / (BAR1 - BAR0);
    const back = L.lastBy != null && y3 < L.lastBy - 1e-4; /* return stroke: pass over, never push pins forward */
    L.lastBy = y3;
    L.sweepMesh.visible = L.deckMesh.visible = show;
    L.sweepMesh.position.set(L.x0, bz, -y3);
    L.deckMesh.position.set(L.x0, D - 0.065, -(HEAD + 1.5 * LAY.ROW));
    P.setSweep(L, L.x0, show ? bz : 6, -y3, show && !back);
  }
  function beginReset(L, full) {
    L.rsKeep = full ? [] : L.pins.filter((p) => P.standing(L, p));
    L.rsFull = full;
    L.rsRacked = false;
    L.rsReleased = false;
    L.lastBy = null;
  }
  /* lift: how far the deck has raised the kept pins; once released they stay on the deck
     (the deck going back up must not take them along) */
  function resetUpdate(L, lift, grabbed, setNow, released) {
    if (L.rsFull && setNow && !L.rsRacked) {
      L.rsRacked = true;
      L.pins.forEach((p) => P.holdPin(p, 1.2));
      L.rsKeep = L.pins.slice();
    }
    if (released && (!L.rsFull || L.rsRacked)) L.rsReleased = true;
    for (const p of L.rsKeep) {
      if (L.rsReleased) { if (p.kin) P.releasePin(p); continue; }
      if (grabbed || (L.rsFull && L.rsRacked)) P.holdPin(p, lift);
    }
  }
  function endReset(L) {
    for (const p of L.pins) {
      if (L.rsKeep.includes(p)) P.releasePin(p);
      else P.removePin(p);
    }
    L.sweepMesh.visible = L.deckMesh.visible = false;
    P.setSweep(L, L.x0, 6, -BAR3, false);
  }

  /* ---------------- neighbour lanes: auto bowlers with a short pinsetter cycle ---------------- */
  function autoStep(L, dt) {
    const a = L.auto;
    a.t -= dt;
    if (a.st === "idle" && a.t <= 0) {
      const sp = 6.5 + Math.random() * 2.5, x = (Math.random() - 0.5) * 0.5, side = -(Math.random() * 12 - 2);
      P.throwBall(L, { x: L.x0 + x, y: BR + 0.002, z: -0.3 }, { x: (Math.random() - 0.5) * 0.12, y: 0, z: -sp }, { x: (-0.3 * sp) / BR, y: 0, z: side });
      L.ballMesh.visible = true;
      a.st = "roll"; a.t = 7;
    } else if (a.st === "roll" && (a.t <= 0 || (L.ball.gone && a.t < 4))) {
      P.parkBall(L); L.ballMesh.visible = false;
      const st = L.pins.filter((p) => P.standing(L, p)).length;
      beginReset(L, true);
      a.st = "reset"; a.rt = 0; a.left = st;
    } else if (a.st === "reset") {
      a.rt += dt;
      const t = a.rt;
      const bz = 0.95 + (0.015 - 0.95) * ease(t / 0.45) + (0.95 - 0.015) * ease((t - 2.3) / 0.5);
      const by = HEAD - 0.5 + (LAY.DECK_END + 0.25 - HEAD + 0.5) * ease((t - 0.45) / 0.85) - (LAY.DECK_END + 0.25 - HEAD + 0.5) * ease((t - 1.3) / 0.5);
      const D = 1.45 + (0.395 - 1.45) * ease((t - 1.8) / 0.65) + (1.45 - 0.395) * ease((t - 2.6) / 0.5);
      pinsetterPose(L, by, bz, D, true);
      resetUpdate(L, Math.max(0, D - 0.395), true, t > 1.8, t > 2.5);
      if (t > 3.15) { endReset(L); a.st = "idle"; a.t = 4 + Math.random() * 9; }
    }
  }

  /* ---------------- camera rig ---------------- */
  const camPos = new THREE.Vector3(0, 1.2, 4), camLook = new THREE.Vector3(0, 0.4, -18), tp = new THREE.Vector3(), tl = new THREE.Vector3();
  let fov = 36, camT = 0;
  function camUpdate(dt, view) {
    camT += dt;
    let tf = 30, k = 2.2;
    const ph = view.phase;
    if (ph === "lobby" || ph === "over") {
      const s = Math.sin(camT * 0.12);
      tp.set(Math.sin(camT * 0.09) * 1.6, 1.25 + 0.25 * Math.sin(camT * 0.07), 1.5 - 6.5 * (0.5 + 0.5 * s));
      tl.set(Math.sin(camT * 0.05) * 0.6, 0.75, -HEAD - 0.4);
      tf = 38; k = 0.8;
    } else if (ph === "aim") {
      const hx = view.aimX || 0;
      tp.set(hx * 0.4, 1.0, 2.3);
      tl.set(hx * 0.15, -0.3, -12);
      tf = 30; k = 2.5;
    } else if ((ph === "roll" || ph === "after") && main.ball.live) {
      const t = main.ball.rb.translation();
      const gy = -t.z;
      if (gy < HEAD - 5.2) {
        tp.set(t.x * 0.6, 0.62, t.z + 3.6);
        tl.set(t.x * 0.35, 0.18, t.z - 12);
        tf = 30; k = 5;
      } else {
        tp.set(0.0, 0.72, -(HEAD - 5.6));
        tl.set(0, 0.22, -(HEAD + 0.45));
        tf = 24; k = 3;
      }
    } else {
      tp.set(0, 0.72, -(HEAD - 5.6));
      tl.set(0, 0.25, -(HEAD + 0.45));
      tf = 24; k = 2.5;
    }
    const kk = Math.min(1, dt * k);
    camPos.lerp(tp, kk);
    camLook.lerp(tl, kk);
    fov += (tf - fov) * kk;
    cam.position.copy(camPos);
    cam.lookAt(camLook);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    for (const g of glowGroups) g.uniforms.scale.value = renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360));
  }

  /* ---------------- quality tiers (auto steps down on slow TVs) ---------------- */
  let Q = 3, pr = 1, rScale = 0.5;
  function fit() {
    const w = innerWidth, h = innerHeight, dpr = pr * Math.min(1.5, devicePixelRatio || 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    if (rScale > 0) {
      const rw = Math.max(64, Math.round(w * dpr * rScale)), rh = Math.max(64, Math.round(h * dpr * rScale));
      if (!rt) rt = new THREE.WebGLRenderTarget(rw, rh); else rt.setSize(rw, rh);
    } else if (rt) { rt.dispose(); rt = null; }
  }
  function setQ(q) {
    Q = clamp(q, 1, 3);
    pr = Q === 3 ? 1 : Q === 2 ? 0.8 : 0.6;
    rScale = Q === 3 ? 0.5 : Q === 2 ? 0.33 : 0;
    deckSpots[1].castShadow = Q >= 2;
    lanePts.forEach((l, i) => (l.visible = Q >= 2 || i < 2));
    RU.reflK.value = Q >= 2 ? 0.42 : 0;
    renderer.shadowMap.needsUpdate = true;
    scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
    fit();
  }
  addEventListener("resize", fit);
  const lockQ = /[?&]lockq/.test(location.search);
  let fpsN = 0, fpsT = 0, slow = 0, fps = 60;

  /* ---------------- sound events from contacts ---------------- */
  let lastSnd = 0;
  function sounds(evs) {
    const now = performance.now();
    for (const e of evs) {
      if (e.lane !== main) { if (e.f > 400 && now - lastSnd > 60) { lastSnd = now; onEvent("far", Math.min(3, e.f / 900)); } continue; }
      const v = Math.min(8, e.f / (e.kind === "ball" ? 900 : 260));
      if (v > 0.25 && now - lastSnd > 22) { lastSnd = now; onEvent("hit", v, e.kind === "ball"); }
    }
  }

  /* ---------------- public API ---------------- */
  let time = 0, active = false, throwCol = "#ffb627";
  const api = {
    canvas, renderer, scene, camera: cam, lanes, physics: P,
    get quality() { return Q; }, setQuality: setQ,
    get fps() { return fps; },
    setActive(v) { active = v; },
    /* pins: game-coordinate view used for scoring and the mini map */
    pinsState() {
      return main.pins.map((p) => {
        const t = p.rb.translation();
        return { i: p.i, x: t.x, y: -t.z, down: !P.standing(main, p), gone: !p.live || p.gone };
      });
    },
    standingCount() { return main.pins.filter((p) => P.standing(main, p)).length; },
    standingSet() { return main.pins.filter((p) => P.standing(main, p)).map((p) => p.i); },
    anyMoving() { return main.pins.some((p) => P.pinMoving(p)) || (main.ball.live && !main.ball.gone && (() => { const v = main.ball.rb.linvel(); return v.x * v.x + v.z * v.z > 0.0025; })()); },
    rack() { P.rack(main); main.rsKeep = []; },
    setStanding(idx) { for (const p of main.pins) { if (idx.includes(p.i)) P.placePin(p, 0); else P.removePin(p); } },
    /* game coords in: position (x, y along the lane, z height), speed m/s, angle deg, hook -1..1 */
    throwBall(g) {
      const a = (g.ang * Math.PI) / 180, sp = g.speed;
      const rollFrac = 0.3, side = -11 * clamp(g.hook, -1, 1) * (sp / 8);
      const rz = g.hand ? handZ(g.z) : BR + 0.002, ry = g.hand ? handY(g.y) : g.y;
      P.throwBall(main, { x: g.x, y: Math.max(BR + 0.002, rz), z: -ry }, { x: Math.sin(a) * sp, y: rz > BR + 0.05 ? -0.4 : 0, z: -Math.cos(a) * sp },
        { x: (-rollFrac * sp) / BR, y: 0, z: side });
      throwCol = g.color || throwCol;
      main.ballMesh.userData.shell.material = maskTex ? ballMatFor(throwCol) : ballMat0;
      main.ballMesh.visible = true;
    },
    ballState() {
      const b = main.ball;
      if (!b.live) return null;
      const t = b.rb.translation(), v = b.rb.linvel();
      return { x: t.x, y: -t.z, z: t.y, vx: v.x, vy: -v.z, speed: Math.hypot(v.x, v.z), gone: b.gone, gutter: b.gutter, t: b.t };
    },
    clearBall() { P.parkBall(main); main.ballMesh.visible = false; },
    beginReset(full) { beginReset(main, full); },
    resetPose(by, bz, D, lift, grabbed, setNow, released) { pinsetterPose(main, by, bz, D, true); resetUpdate(main, lift, grabbed, setNow, released); },
    endReset() { endReset(main); },
    step(dt) {
      time += dt;
      for (const L of lanes) if (L !== main) autoStep(L, dt);
      const evs = P.step(dt);
      sounds(evs);
      return evs;
    },
    /* view: {phase, aimX, aimAng, hand:{on,x,py,pz}, color} */
    render(dt, view) {
      if (!active) return;
      fpsN++; fpsT += dt;
      if (fpsT >= 1) {
        fps = fpsN / fpsT;
        if (fps < 34 && Q > 1 && !lockQ) { if (++slow >= 3) { setQ(Q - 1); slow = 0; } } else slow = 0;
        fpsN = 0; fpsT = 0;
      }
      syncPins();
      for (const L of lanes) syncBall(L);
      /* the ball in the bowler's hand while aiming */
      const aiming = view.phase === "aim";
      if (aiming && !main.ball.live) {
        const h = view.hand && view.hand.on ? view.hand : null;
        const gx = h ? h.x : view.aimX, gy = h ? handY(h.py) : 0.2, gz = h ? handZ(h.pz) : BR;
        main.ballMesh.visible = true;
        main.ballMesh.position.set(gx, gz, -gy);
        main.ballMesh.rotation.set(-0.3 + (h ? h.py * 2.5 : 0), 0, 0);
        main.ballMesh.userData.shell.material = maskTex ? ballMatFor(view.color || "#ffb627") : ballMat0;
        syncBall(main);
        main.blob.visible = true;
      } else if (!main.ball.live) main.ballMesh.visible = false;
      dots.visible = ring.visible = aiming;
      if (aiming) {
        dotMat.color.set(view.color || "#ffb627");
        ring.material.color.set(view.color || "#ffb627");
        const a = ((view.aimAng || 0) * Math.PI) / 180, x0 = view.hand && view.hand.on ? view.hand.x : view.aimX;
        QT.setFromAxisAngle(_n, -a);
        for (let i = 0; i < NDOT; i++) {
          const d = 1.6 + i * 1.15 + i * i * 0.03;
          V.set(x0 + Math.tan(a) * d, 0.003, -(d - 0.2));
          S1.set(1, 1, 1 + i * 0.12);
          dots.setMatrixAt(i, M4.compose(V, QT, S1));
        }
        S1.set(1, 1, 1);
        dots.instanceMatrix.needsUpdate = true;
        ring.position.set(x0, 0.0025, 0.2);
        dotMat.opacity = 0.55 + 0.3 * Math.sin(time * 4);
      }
      for (const g of glowGroups) g.uniforms.time.value = time;
      camUpdate(dt, view);
      scene.updateMatrixWorld();
      if (Q >= 2) renderRefl();
      renderer.shadowMap.needsUpdate = Q >= 2;
      renderer.render(scene, cam);
    },
  };
  setQ(opts.quality || 3);
  if (opts.container) opts.container.prepend(canvas); else document.body.prepend(canvas);
  return api;
}

window.DB3D = { create, THREE };
