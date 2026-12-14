/* Dhaasu Bowling - Rapier physics for the alley.
   three.js axes: x across (+right), y up, z = -(distance down the lane). Foul line at z=0, head pin at z=-HEAD. */

export const PIN_MASS = 1.55, BALL_MASS = 6.35, PIN_COM = 0.145;
const MU_BALL = 1.0, MU_PIN = 0.45; // combined with the Multiply rule

export function createPhysics(R, LAY, pinProfile, O) {
  O = Object.assign({ ballMass: BALL_MASS, pinI: 0.0165, ccd: true, deckMu: 0.45, pinMu: MU_PIN, pinRest: 0.7, ballRest: 0.65, pinLinD: 0.02, pinAngD: 0.08, kickRest: 0.6 }, O || {});
  const { LW, GW, GD, EDGE, HEAD, DECK_END, DECK_Y0, OIL_END, KICK_Y0, PIT_FLOOR, PIT_BACK, CAP_H, BALL_R } = LAY;
  const world = new R.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = 1 / 120;
  try { world.integrationParameters.numSolverIterations = 8; } catch (e) {}
  const eq = new R.EventQueue(true);
  const MUL = R.CoefficientCombineRule.Multiply;

  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
  function cub(hx, hy, hz, x, y, z, mu, rest) {
    const d = R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(mu).setFrictionCombineRule(MUL)
      .setRestitution(rest == null ? 0.1 : rest).setRestitutionCombineRule(R.CoefficientCombineRule.Min);
    return world.createCollider(d, fixed);
  }

  /* round gutter built from flat convex slabs along the arc: a long triangle mesh gave the ball
     "ghost" bumps on its internal edges and sometimes launched it into the air */
  const Rg = (GW * GW / 4 + GD * GD) / (2 * GD);
  function gutterSlabs(x0, side) {
    const cx = x0 + side * (LW + GW / 2), cy = -GD + Rg, half = Math.asin(GW / 2 / Rg), N = 10;
    const z0 = 3.0, z1 = -(DECK_END + 0.08), hz = (z0 - z1) / 2, zc = (z0 + z1) / 2, T = 0.03;
    for (let k = 0; k < N; k++) {
      const a0 = -half + (2 * half * k) / N, a1 = -half + (2 * half * (k + 1)) / N, am = (a0 + a1) / 2;
      const len = 2 * Rg * Math.sin((a1 - a0) / 2) + 0.004;
      /* slab centre sits T/2 below the arc chord midpoint, along the inward normal */
      const mx = cx + Rg * Math.sin(am) * Math.cos((a1 - a0) / 2), my = cy - Rg * Math.cos(am) * Math.cos((a1 - a0) / 2);
      const nx = -Math.sin(am), ny = Math.cos(am); // inward (towards the arc centre)
      const q = { x: 0, y: 0, z: Math.sin(am / 2), w: Math.cos(am / 2) };
      /* 3 mm below the lane top so no slab corner pokes up at the lane edge */
      const d = R.ColliderDesc.cuboid(len / 2, T / 2, hz).setTranslation(mx - nx * T / 2, my - ny * T / 2 - 0.003, zc).setRotation(q)
        .setFriction(0.25).setFrictionCombineRule(MUL).setRestitution(0.05).setRestitutionCombineRule(R.CoefficientCombineRule.Min);
      world.createCollider(d, fixed);
    }
  }

  function laneStatics(x0) {
    const T = 0.1; // slab thickness under every surface
    /* lane bed: ONE slab from behind the foul line to the tail plank.  Separate slabs per
       friction zone left seams that kicked the ball into the air; the oil pattern is now
       applied by changing the ball's own friction as it travels (see oilMu) */
    cub(LW, T, (DECK_END + 3.5) / 2, x0, -T, -(DECK_END - 3.5) / 2, O.deckMu, 0.15);
    for (const s of [-1, 1]) {
      gutterSlabs(x0, s);
      /* invisible rails above the outer gutter lip: nothing leaves the lane sideways */
      cub(0.02, 0.35, (KICK_Y0 + 3) / 2, x0 + s * (EDGE + 0.02), 0.3, -(KICK_Y0 - 3) / 2, 0.2, 0.3);
      /* kickbacks (lively side boards beside the pin deck) */
      cub(0.015, (0.98 - PIT_FLOOR) / 2, (PIT_BACK - KICK_Y0) / 2, x0 + s * (EDGE + 0.019), (0.98 + PIT_FLOOR) / 2, -(KICK_Y0 + PIT_BACK) / 2, 0.3, O.kickRest);
    }
    /* pit floor, soft back curtain, hood over the deck */
    cub(EDGE, 0.1, (PIT_BACK - DECK_END) / 2, x0, PIT_FLOOR - 0.1, -(DECK_END + PIT_BACK) / 2, 0.9, 0.05);
    cub(EDGE, (0.98 - PIT_FLOOR) / 2, 0.05, x0, (0.98 + PIT_FLOOR) / 2, -(PIT_BACK - 0.07), 1.0, 0.0);
    cub(EDGE, 0.05, (PIT_BACK - KICK_Y0) / 2, x0, 1.03, -(KICK_Y0 + PIT_BACK) / 2, 0.5, 0.1);
  }
  /* shared approach floor behind the foul line */
  cub(LAY.WALL_X, 0.1, 3.5, 0, -0.1, 3.49, 0.5, 0.1);

  /* pin collider: two convex hulls (body up to the neck, then the head) with real mass properties */
  const profile = pinProfile;
  function hullPts(z0, z1, seg) {
    const pts = [];
    for (const [r, z] of profile) {
      if (z < z0 - 1e-6 || z > z1 + 1e-6) continue;
      if (r < 0.004) { pts.push(0, z, 0); continue; } // apex / cup centre: one point, not a ring of duplicates
      for (let k = 0; k < seg; k++) {
        const a = (2 * Math.PI * k) / seg;
        pts.push(r * Math.cos(a), z, r * Math.sin(a));
      }
    }
    return new Float32Array(pts);
  }
  const PIN_LOWER = hullPts(0.012, 0.256, 12), PIN_UPPER = hullPts(0.25, 0.382, 12);

  const lanes = [];
  let ballSeq = 0;
  function makeLane(x0, main) {
    laneStatics(x0);
    const L = { x0, main, pins: [], ball: null, sweep: null, sweepY: 0.95, sweepZ: -(HEAD - 0.5) };
    for (let i = 0; i < 10; i++) {
      const rb = world.createRigidBody(
        R.RigidBodyDesc.dynamic().setCcdEnabled(O.ccd).setLinearDamping(O.pinLinD).setAngularDamping(O.pinAngD).setCanSleep(true),
      );
      const mk = (d, part) => {
        d.setFriction(O.pinMu).setFrictionCombineRule(MUL).setRestitution(O.pinRest)
          .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(25);
        /* the flat cylinder foot carries the real mass (a many-sided hull base rocks on the deck) */
        if (part === 0) d.setMassProperties(PIN_MASS, { x: 0, y: PIN_COM, z: 0 }, { x: O.pinI, y: 0.0024, z: O.pinI }, { w: 1, x: 0, y: 0, z: 0 });
        else d.setMassProperties(0.0001, { x: 0, y: 0.2, z: 0 }, { x: 1e-7, y: 1e-7, z: 1e-7 }, { w: 1, x: 0, y: 0, z: 0 });
        return world.createCollider(d, rb);
      };
      const c0 = mk(R.ColliderDesc.cylinder(0.008, 0.0215).setTranslation(0, 0.008, 0), 0);
      const c1 = mk(R.ColliderDesc.convexHull(PIN_LOWER), 1), c2 = mk(R.ColliderDesc.convexHull(PIN_UPPER), 1);
      const p = { i, rb, cols: [c0, c1, c2], spot: [x0 + LAY.SPOTS[i][0], -LAY.SPOTS[i][1]], gone: false, held: false, lift: 0, live: true, kin: false };
      c0.userData = c1.userData = c2.userData = { kind: "pin", lane: L, pin: p };
      L.pins.push(p);
    }
    const brb = world.createRigidBody(R.RigidBodyDesc.dynamic().setCcdEnabled(true).setLinearDamping(0.03).setAngularDamping(0.02).setCanSleep(false));
    const bc = world.createCollider(
      R.ColliderDesc.ball(BALL_R).setDensity(O.ballMass / ((4 / 3) * Math.PI * BALL_R ** 3)).setFriction(MU_BALL).setFrictionCombineRule(MUL)
        .setRestitution(O.ballRest).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(60),
      brb,
    );
    L.ball = { rb: brb, col: bc, live: false, gutter: false, t: 0, gone: false };
    bc.userData = { kind: "ball", lane: L };
    parkBall(L);
    /* sweep bar: kinematic slab the pinsetter drives.  Its target is reached gradually across the
       physics sub-steps (see step) so a slow frame can never teleport it through the pins */
    const srb = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(x0, 5, L.sweepZ).setCcdEnabled(true));
    L.sweepCol = world.createCollider(R.ColliderDesc.cuboid(EDGE - 0.03, 0.1, 0.04).setTranslation(0, 0.088, 0).setFriction(0.3).setRestitution(0.0), srb);
    L.sweep = srb;
    L.sweepCur = { x: x0, y: 5, z: L.sweepZ };
    L.sweepTgt = { x: x0, y: 5, z: L.sweepZ };
    rack(L);
    lanes.push(L);
    return L;
  }

  function parkBall(L) {
    const b = L.ball;
    b.rb.setTranslation({ x: L.x0, y: -5 - lanes.length, z: 30 + ballSeq++ }, false);
    b.rb.setLinvel({ x: 0, y: 0, z: 0 }, false);
    b.rb.setAngvel({ x: 0, y: 0, z: 0 }, false);
    b.rb.setEnabled(false);
    b.live = false;
  }
  function placePin(p, lift) {
    p.rb.setBodyType(R.RigidBodyType.Dynamic, true);
    p.rb.setEnabled(true);
    p.rb.setTranslation({ x: p.spot[0], y: 0.0005 + (lift || 0), z: p.spot[1] }, true);
    p.rb.setRotation({ w: 1, x: 0, y: 0, z: 0 }, true);
    p.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    p.gone = false; p.live = true; p.kin = false; p.held = false; p.lift = 0;
  }
  function holdPin(p, lift) { // pin hanging in the setting deck (kinematic)
    if (!p.kin) { /* teleport, don't drag the pin up through the deck from the pit */
      p.rb.setEnabled(true);
      p.rb.setBodyType(R.RigidBodyType.KinematicPositionBased, true);
      p.rb.setTranslation({ x: p.spot[0], y: 0.0005 + lift, z: p.spot[1] }, true);
      p.rb.setRotation({ w: 1, x: 0, y: 0, z: 0 }, true);
      p.kin = true;
    }
    p.held = true; p.live = true; p.gone = false; p.lift = lift;
    p.rb.setNextKinematicTranslation({ x: p.spot[0], y: 0.0005 + lift, z: p.spot[1] });
  }
  function releasePin(p) {
    p.rb.setBodyType(R.RigidBodyType.Dynamic, true);
    p.rb.setTranslation({ x: p.spot[0], y: 0.0005, z: p.spot[1] }, true);
    p.rb.setRotation({ w: 1, x: 0, y: 0, z: 0 }, true);
    p.rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
    p.kin = false; p.held = false; p.lift = 0;
    p.rb.sleep();
  }
  function removePin(p) {
    p.rb.setEnabled(false);
    p.rb.setTranslation({ x: p.spot[0], y: -8, z: p.spot[1] }, false);
    p.live = false; p.gone = true; p.held = false; p.kin = false;
  }
  function rack(L) { L.pins.forEach((p) => placePin(p, 0)); }

  const _q = { x: 0, y: 0, z: 0, w: 1 };
  function pinUpY(p) { // y component of the pin's up axis
    const q = p.rb.rotation();
    return 1 - 2 * (q.x * q.x + q.z * q.z);
  }
  /* standing = upright and still on the pin deck */
  function standing(L, p) {
    if (!p.live || p.gone) return false;
    if (p.held) return true;
    const t = p.rb.translation();
    return pinUpY(p) > 0.9 && t.y > -0.02 && t.y < 0.06 && Math.abs(t.x - L.x0) < LW + 0.01 && -t.z < DECK_END - 0.02;
  }
  function pinMoving(p) {
    if (!p.live || p.gone || p.kin || p.rb.isSleeping()) return false;
    const v = p.rb.linvel(), w = p.rb.angvel();
    return v.x * v.x + v.y * v.y + v.z * v.z > 0.0025 || w.x * w.x + w.y * w.y + w.z * w.z > 0.09;
  }

  /* ball release (three coords): position, linear velocity, angular velocity */
  function throwBall(L, pos, vel, ang) {
    const b = L.ball;
    b.rb.setEnabled(true);
    b.rb.setTranslation(pos, true);
    b.rb.setRotation({ w: 1, x: 0, y: 0, z: 0 }, true);
    b.rb.setLinvel(vel, true);
    b.rb.setAngvel(ang, true);
    b.live = true; b.gutter = false; b.t = 0; b.gone = false;
  }

  /* oil pattern: slick heads, drying from OIL_END, grippy pin deck (combined = ballMu * deckMu) */
  function oilMu(gy) {
    const oil = 0.04, dry = 0.19, deck = O.deckMu;
    const t1 = Math.min(1, Math.max(0, (gy - (OIL_END - 0.6)) / 1.2));
    const t2 = Math.min(1, Math.max(0, (gy - (DECK_Y0 - 0.2)) / 0.4));
    return (oil + (dry - oil) * t1 + (deck - dry) * t2) / O.deckMu;
  }

  /* pinsetter drives the bar here; solid=false lets it pass back over dead wood without
     shoving pins down the lane towards the bowler */
  function setSweep(L, x, y, z, solid) {
    L.sweepTgt = { x, y, z };
    if (L.sweepCol.isEnabled() !== solid) L.sweepCol.setEnabled(solid);
  }

  /* fixed-step integration with an accumulator; returns contact sound events */
  let acc = 0;
  const events = [];
  function step(dt) {
    acc = Math.min(acc + dt, 1 / 15);
    events.length = 0;
    const N = Math.min(8, Math.floor(acc / world.timestep + 1e-9));
    let n = 0;
    while (acc >= world.timestep && n < 8) {
      for (const L of lanes) {
        const c = L.sweepCur, t = L.sweepTgt, k = 1 / Math.max(1, N - n);
        c.x += (t.x - c.x) * k; c.y += (t.y - c.y) * k; c.z += (t.z - c.z) * k;
        L.sweep.setNextKinematicTranslation(c);
      }
      world.step(eq);
      acc -= world.timestep;
      n++;
      eq.drainContactForceEvents((e) => {
        const c1 = world.getCollider(e.collider1()), c2 = world.getCollider(e.collider2());
        const u1 = c1 && c1.userData, u2 = c2 && c2.userData;
        const kind = (u1 && u1.kind === "ball") || (u2 && u2.kind === "ball") ? "ball" : "pin";
        const lane = (u1 && u1.lane) || (u2 && u2.lane);
        events.push({ kind, f: e.totalForceMagnitude(), lane, other: !u1 || !u2 ? "static" : "dyn" });
      });
      for (const L of lanes) {
        const b = L.ball;
        if (b.live) {
          b.t += world.timestep;
          const t = b.rb.translation();
          const mu = oilMu(-t.z);
          if (Math.abs(mu - (b.mu || 0)) > 0.002) { b.col.setFriction(mu); b.mu = mu; }
          if (!b.gutter && Math.abs(t.x - L.x0) > LW + 0.03 && -t.z < HEAD - 0.4 && -t.z > 0) b.gutter = true;
          if (b.gutter && -t.z < DECK_END) { // a real gutter never lets the ball climb back out
            const gc = L.x0 + Math.sign(t.x - L.x0) * (LW + GW / 2), v = b.rb.linvel();
            b.rb.setLinvel({ x: v.x * 0.9 + (gc - t.x) * 0.6, y: v.y, z: v.z }, true);
          }
          if (t.y < PIT_FLOOR + 0.2 || -t.z > PIT_BACK - 0.25) b.gone = true;
        }
        for (const p of L.pins) {
          if (!p.live || p.kin) continue;
          const t = p.rb.translation();
          if (t.y < -0.12 || -t.z > DECK_END + 0.02) p.gone = true;
        }
      }
    }
    return events;
  }

  return { R, world, lanes, makeLane, setSweep, rack, placePin, holdPin, releasePin, removePin, parkBall, throwBall, standing, pinMoving, pinUpY, step, LAY };
}
