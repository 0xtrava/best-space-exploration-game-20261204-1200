// FARLIGHT — A Prospector's Run
// shots.js — deterministic screenshot staging. ?shot=title|scan|discovery|end
// runs the REAL simulation forward from a fresh world with a scripted
// autopilot (the same stepWorld the player runs, driven by a PD flight
// controller), then stops at a chosen moment so the frame is a genuine
// render of the game — never hand-drawn, composited or edited.
// The end shot's autopilot flies the whole loop: scan and mine Tarn,
// Vessa and Ilyra, fill the hold on Ostran, and dock at Port Sable for the
// WIN debrief. If it cannot win, stageShot reports that instead of faking it.

import { TUNE, PORT } from './config.js';
import { stepWorld, addLog } from './world.js';

const DT = 1 / 60;

// A PD flight controller: aim for a cruise velocity toward the target that
// shrinks as we arrive, then accelerate the difference. Returns a thrust
// vector in -1..1, the same shape the keyboard produces. A deadband keeps
// the ship from burning fuel on tiny corrections, and it cuts thrust
// entirely once it has settled on the target.
function flyToward(world, tx, ty, opts) {
  const ship = world.ship;
  const maxCruise = (opts && opts.maxCruise) || TUNE.maxSpeed * 0.85;
  const dx = tx - ship.x;
  const dy = ty - ship.y;
  const dist = Math.hypot(dx, dy);
  const speed = Math.hypot(ship.vx, ship.vy);
  if (dist < 14 && speed < 25) return { tx: 0, ty: 0 };
  const cruise = Math.min(maxCruise, dist * 1.1);
  const wantX = dist > 0.01 ? (dx / dist) * cruise : 0;
  const wantY = dist > 0.01 ? (dy / dist) * cruise : 0;
  let ax = (wantX - ship.vx) * 2.5;
  let ay = (wantY - ship.vy) * 2.5;
  const mag = Math.hypot(ax, ay);
  if (mag < 14) return { tx: 0, ty: 0 };
  if (mag > TUNE.accel) {
    ax = (ax / mag) * TUNE.accel;
    ay = (ay / mag) * TUNE.accel;
  }
  return { tx: ax / TUNE.accel, ty: ay / TUNE.accel };
}

function holdNear(world, planet, standoff) {
  const dx = world.ship.x - planet.x;
  const dy = world.ship.y - planet.y;
  const d = Math.max(1, Math.hypot(dx, dy));
  const tx = planet.x + (dx / d) * (planet.radius + standoff);
  const ty = planet.y + (dy / d) * (planet.radius + standoff);
  const distToHold = Math.hypot(tx - world.ship.x, ty - world.ship.y);
  const speed = Math.hypot(world.ship.vx, world.ship.vy);
  // On station and nearly still: cut thrust and drift. The mining and scan
  // ranges have room for the drift, and re-engaging costs less than hovering.
  if (distToHold < 30 && speed < 40) return { tx: 0, ty: 0 };
  return flyToward(world, tx, ty);
}

function planetById(world, id) {
  return world.planets.find((p) => p.id === id);
}

// One autopilot task. Each returns { done, input } every step.
function runTask(world, task) {
  const ship = world.ship;
  switch (task.type) {
    case 'fly': {
      const input = flyToward(world, task.x, task.y);
      const d = Math.hypot(task.x - ship.x, task.y - ship.y);
      const speed = Math.hypot(ship.vx, ship.vy);
      return { done: d < (task.radius || 60) && speed < 120, input };
    }
    case 'scan': {
      const planet = planetById(world, task.planet);
      if (planet.scanned) return { done: true, input: { tx: 0, ty: 0, brake: false, scan: false, refine: false } };
      const edge = Math.hypot(ship.x - planet.x, ship.y - planet.y) - planet.radius;
      if (edge > TUNE.scanRange - 30) {
        return { done: false, input: { ...holdNear(world, planet, 120), brake: false, scan: false, refine: false } };
      }
      const input = { ...holdNear(world, planet, 120), brake: false, scan: !world.scan, refine: false };
      return { done: false, input };
    }
    case 'mine': {
      const planet = planetById(world, task.planet);
      const startUnits = task.startUnits;
      // Done when the requested units are mined OR the hold is full: the
      // ship can pick up an incidental unit while leaving a planet (mining
      // runs whenever it is in range, whatever the task), so counting on an
      // exact cargo total can ask for more than the hold can take.
      if (world.cargo.units >= TUNE.holdMax
        || world.cargo.units - startUnits >= task.units) return { done: true, input: { tx: 0, ty: 0, brake: false, scan: false, refine: false } };
      const input = { ...holdNear(world, planet, 40), brake: false, scan: false, refine: false };
      return { done: false, input };
    }
    case 'visit': {
      const a = world.anomalies[task.anomaly];
      const d = Math.hypot(a.x - ship.x, a.y - ship.y);
      if (a.done) return { done: true, input: { tx: 0, ty: 0, brake: false, scan: false, refine: false } };
      const input = flyToward(world, a.x, a.y);
      return { done: d < 100, input };
    }
    case 'cache': {
      const cache = world.caches.find((c) => c.id === task.cache);
      if (!cache || cache.done) return { done: true, input: { tx: 0, ty: 0, brake: false, scan: false, refine: false } };
      const input = flyToward(world, cache.x, cache.y);
      const d = Math.hypot(cache.x - ship.x, cache.y - ship.y);
      return { done: d < 60, input };
    }
    case 'dock': {
      if (world.screen === 'end') return { done: true, input: { tx: 0, ty: 0, brake: false, scan: false, refine: false } };
      const d = Math.hypot(PORT.x - ship.x, PORT.y - ship.y);
      // Creep in for the last stretch: docking needs speed under 70 inside
      // 110 px, and a fast flyby never settles there.
      const cruise = d < 400 ? 85 : TUNE.maxSpeed * 0.85;
      const input = { ...flyToward(world, PORT.x, PORT.y, { maxCruise: cruise }), brake: false, scan: false, refine: false };
      return { done: false, input };
    }
    case 'wait': {
      task.elapsed = (task.elapsed || 0) + DT;
      return { done: task.elapsed >= task.seconds, input: { tx: 0, ty: 0, brake: true, scan: false, refine: false } };
    }
    default:
      return { done: true, input: { tx: 0, ty: 0, brake: false, scan: false, refine: false } };
  }
}

function runTasks(world, tasks, maxSteps) {
  let steps = 0;
  let taskIndex = 0;
  // Per-task timing for the capture script: which leg of the route ate the
  // clock, so a slow autopilot can be tuned instead of guessed at.
  window.__shotTaskLog = [];
  while (taskIndex < tasks.length && steps < maxSteps && world.screen === 'play') {
    const task = tasks[taskIndex];
    if (task.type === 'mine' && task.startUnits === undefined) task.startUnits = world.cargo.units;
    const { done, input } = runTask(world, task);
    stepWorld(world, input, DT);
    steps += 1;
    if (done) {
      window.__shotTaskLog.push({
        task: taskIndex, type: task.type, steps, time: Math.round(world.time),
        cargo: world.cargo.units, clock: Math.round(world.clock),
        fuel: Math.round(world.ship.fuel), hull: Math.round(world.ship.hull),
      });
      taskIndex += 1;
    }
  }
  // Progress snapshot for the capture script to print on failure.
  window.__shotDebug = {
    taskIndex, tasks: tasks.length, steps, finished: taskIndex >= tasks.length,
    screen: world.screen, cargo: world.cargo.units,
    clock: Math.round(world.clock), hull: Math.round(world.ship.hull),
    fuel: Math.round(world.ship.fuel), time: Math.round(world.time),
  };
  return { steps, finished: taskIndex >= tasks.length, screen: world.screen };
}

function launch(world) {
  world.screen = 'play';
  // Staged frames stay clean: the first-run guide never shows in a shot.
  if (world.tutorial) world.tutorial.done = true;
  addLog(world, 'ISV Kestrel departed Port Sable');
}

export function stageShot(world, name) {
  const camera = { x: 1250, y: 1300, tx: 1250, ty: 1300 };
  if (name === 'title') {
    // Title over the live star map: Port Sable left, Sable right, Tarn above.
    camera.x = 1250;
    camera.y = 1300;
    camera.tx = 1250;
    camera.ty = 1300;
    return { ok: true, camera, steps: 0 };
  }

  launch(world);
  if (name === 'scan') {
    // Fly to Vessa but do NOT finish the scan in the task list: the frame
    // must catch the scan mid-flight — rings expanding, readout panel up.
    const result = runTasks(world, [
      { type: 'fly', x: 1150, y: 800, radius: 160 },
      { type: 'scan', planet: 'tarn' },
      { type: 'mine', planet: 'tarn', units: 6 },
      { type: 'fly', x: 1250, y: 1900, radius: 180 },
    ], 60 * 240);
    const vessa = planetById(world, 'vessa');
    let guard = 0;
    while ((!world.scan || world.scan.t < 0.75) && guard < 60 * 20 && world.screen === 'play') {
      stepWorld(world, { ...holdNear(world, vessa, 120), brake: false, scan: !world.scan, refine: false }, DT);
      guard += 1;
    }
    if (!world.scan || world.scan.t < 0.5) {
      return { ok: false, camera, steps: result.steps, reason: 'scan never started at Vessa' };
    }
    camera.x = world.ship.x;
    camera.y = world.ship.y;
    camera.tx = camera.x;
    camera.ty = camera.y;
    return { ok: true, camera, steps: result.steps + guard };
  }

  if (name === 'belt') {
    // Ilyra sits inside the belt: the moon, gas giant Orrun behind it,
    // rocks all around, and the mining ring on. The frame catches the loop
    // mid-mine, not after it.
    const result = runTasks(world, [
      { type: 'fly', x: 1150, y: 800, radius: 160 },
      { type: 'scan', planet: 'tarn' },
      { type: 'mine', planet: 'tarn', units: 6 },
      { type: 'fly', x: 2880, y: 1380, radius: 180 },
      { type: 'scan', planet: 'ilyra' },
    ], 60 * 300);
    const ilyra = planetById(world, 'ilyra');
    if (!ilyra.scanned) {
      return { ok: false, camera, steps: result.steps, reason: 'Ilyra scan never finished' };
    }
    // Hold on station until mining is STABLE, not just started: the ship
    // arrives with outward velocity and can cross out of the 78 px mine
    // range before the ring reads, so wait for 12 continuous steps of
    // mining (ring ~1/3 drawn) and re-approach if it drops.
    let stable = 0;
    let guard = 0;
    while (guard < 60 * 15 && world.screen === 'play') {
      stepWorld(world, { ...holdNear(world, ilyra, 40), brake: false, scan: false, refine: false }, DT);
      guard += 1;
      if (world.mining) {
        stable += 1;
        if (stable >= 12) break;
      } else {
        stable = 0;
      }
    }
    if (!world.mining) {
      return { ok: false, camera, steps: result.steps + guard, reason: 'mining never stabilised at Ilyra' };
    }
    camera.x = world.ship.x;
    camera.y = world.ship.y;
    camera.tx = camera.x;
    camera.ty = camera.y;
    return { ok: true, camera, steps: result.steps + guard + 20 };
  }

  if (name === 'discovery') {
    const result = runTasks(world, [
      { type: 'fly', x: 1150, y: 800, radius: 160 },
      { type: 'scan', planet: 'tarn' },
      { type: 'mine', planet: 'tarn', units: 10 },
      // Swing south of Sable on the way out: the straight line from Tarn to
      // the Shard threads the star itself and scorches the hull.
      { type: 'fly', x: 1900, y: 2250, radius: 120 },
      { type: 'visit', anomaly: 'shard' },
      // 0.7 s after the trigger the shockwave is ~290 px wide and still
      // bright, and the banner is up: the discovery, mid-bloom.
      { type: 'wait', seconds: 0.7 },
    ], 60 * 300);
    if (!world.anomalies.shard.done) {
      return { ok: false, camera, steps: result.steps, reason: 'Shard discovery never triggered' };
    }
    camera.x = world.ship.x;
    camera.y = world.ship.y;
    camera.tx = camera.x;
    camera.ty = camera.y;
    return { ok: true, camera, steps: result.steps };
  }

  if (name === 'end') {
    const result = runTasks(world, [
      { type: 'fly', x: 1150, y: 800, radius: 160 },
      { type: 'scan', planet: 'tarn' },
      { type: 'mine', planet: 'tarn', units: 12 },
      { type: 'fly', x: 1250, y: 1900, radius: 180 },
      { type: 'scan', planet: 'vessa' },
      { type: 'mine', planet: 'vessa', units: 12 },
      { type: 'fly', x: 2880, y: 1380, radius: 160 },
      { type: 'scan', planet: 'ilyra' },
      { type: 'mine', planet: 'ilyra', units: 12 },
      // Detour past the outer belt to open supply cache B on the way out —
      // the end frame then shows the new outer-Reach content in the log
      // and the manifest. 12 + 12 + 12 + 3 (cache) + 21 (Ostran) = 60.
      { type: 'cache', cache: 'cache-b' },
      { type: 'fly', x: 3200, y: 550, radius: 180 },
      { type: 'scan', planet: 'ostran' },
      { type: 'mine', planet: 'ostran', units: 21 },
      { type: 'dock' },
    ], 60 * 360);
    if (world.screen !== 'end' || !world.outcome || !world.outcome.won) {
      return {
        ok: false, camera, steps: result.steps,
        reason: `autopilot did not win (screen=${world.screen}, cargo=${world.cargo.units}/60, clock=${Math.round(world.clock)}s left, hull=${Math.round(world.ship.hull)}, fuel=${Math.round(world.ship.fuel)})`,
      };
    }
    // Frame the finish wide: Port Sable left, Sable right, the debrief
    // panel between them over the live Reach — the world stays visible
    // around the panel instead of a black curtain.
    camera.x = 1250;
    camera.y = 1300;
    camera.tx = camera.x;
    camera.ty = camera.y;
    return { ok: true, camera, steps: result.steps };
  }

  return { ok: false, camera, steps: 0, reason: `unknown shot "${name}"` };
}
