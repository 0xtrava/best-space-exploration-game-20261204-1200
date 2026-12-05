// FARLIGHT — A Prospector's Run
// world.js — the whole simulation: ship physics with real inertia, Sable's
// gravity, the asteroid belt, the flare cycle, scanning, mining, refining,
// docking, anomalies, the mission clock and the win / lose conditions.
// Pure step function: stepWorld(world, input, dt) advances one fixed step.
// Nothing here touches the DOM, the canvas or the network.

import { TUNE, RESOURCES, STAR, PORT, PLANET_DEFS, ANOMALY_DEFS, CACHE_DEFS, BELT, WORLD_W, WORLD_H } from './config.js';
import { mulberry32, pickWeighted, range } from './random.js';
import { createShockwaves, spawnShockwave, updateShockwaves } from './fx.js';

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function formatMissionTime(seconds) {
  const s = Math.floor(seconds);
  return `T+${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function cargoCredits(cargo) {
  return cargo.ferrum * RESOURCES.ferrum.credits
    + cargo.he3 * RESOURCES.he3.credits
    + cargo.xeno * RESOURCES.xeno.credits;
}

export function loadBestScore() {
  try {
    return Number(window.localStorage.getItem('farlight-best') || 0) || 0;
  } catch {
    return 0;
  }
}

export function saveBestScore(score) {
  try {
    const prev = loadBestScore();
    if (score > prev) window.localStorage.setItem('farlight-best', String(score));
  } catch {
    // Private mode or a host that blocks storage: best score just stays in memory.
  }
}

export function loadTutorialSeen() {
  try {
    return window.localStorage.getItem('farlight-tutorial-seen') === '1';
  } catch {
    return false;
  }
}

export function saveTutorialSeen() {
  try {
    window.localStorage.setItem('farlight-tutorial-seen', '1');
  } catch {
    // Private mode or a host that blocks storage: the tutorial just shows again.
  }
}

// Skip the first-run guide: marks it done and remembers it, so returning
// pilots never see it again.
export function skipTutorial(world) {
  if (!world.tutorial) return;
  world.tutorial.done = true;
  saveTutorialSeen();
}

export function createWorld(seed) {
  const rng = mulberry32(seed);
  const planets = PLANET_DEFS.map((def) => ({
    ...def,
    resources: def.resources.map((r) => ({ ...r })),
    scanned: false,
    surface: Array.from({ length: 9 }, () => ({
      a: rng() * Math.PI * 2,
      d: 0.25 + rng() * 0.6,
      r: 2 + rng() * 5,
    })),
  }));

  // Asteroid belt: a ring between the inner and outer planets, kept clear of
  // Port Sable, the planets and the anomalies so no run starts in a rock.
  const keepClear = [
    { x: PORT.x, y: PORT.y, r: 260 },
    ...planets.map((p) => ({ x: p.x, y: p.y, r: p.radius + 130 })),
    { x: ANOMALY_DEFS.hollow.x, y: ANOMALY_DEFS.hollow.y, r: 200 },
    { x: ANOMALY_DEFS.shard.x, y: ANOMALY_DEFS.shard.y, r: 200 },
    { x: ANOMALY_DEFS.wreck.x, y: ANOMALY_DEFS.wreck.y, r: 200 },
    { x: ANOMALY_DEFS.signal.x, y: ANOMALY_DEFS.signal.y, r: 200 },
    ...CACHE_DEFS.map((c) => ({ x: c.x, y: c.y, r: 130 })),
  ];
  const asteroids = [];
  let guard = 0;
  while (asteroids.length < BELT.count && guard < 900) {
    guard += 1;
    const angle = rng() * Math.PI * 2;
    const radius = range(rng, BELT.inner, BELT.outer);
    const x = STAR.x + Math.cos(angle) * radius;
    const y = STAR.y + Math.sin(angle) * radius * 0.92;
    if (x < 60 || x > WORLD_W - 60 || y < 60 || y > WORLD_H - 60) continue;
    if (keepClear.some((c) => Math.hypot(x - c.x, y - c.y) < c.r)) continue;
    if (asteroids.some((a) => Math.hypot(x - a.x, y - a.y) < 70)) continue;
    const tangent = angle + Math.PI / 2;
    const speed = 5 + rng() * 7;
    asteroids.push({
      x, y, r: 8 + rng() * 9,
      vx: Math.cos(tangent) * speed, vy: Math.sin(tangent) * speed,
      angle: rng() * Math.PI * 2, spin: (rng() - 0.5) * 0.6,
      crags: Array.from({ length: 4 }, () => ({ a: rng() * Math.PI * 2, d: rng() * 0.6, r: 2 + rng() * 3 })),
    });
  }

  // Three parallax starfield layers, laid out once from the seed.
  const starfield = [0.2, 0.45, 0.7].map((parallax, layer) => ({
    parallax,
    stars: Array.from({ length: 120 + layer * 60 }, () => ({
      x: rng() * WORLD_W, y: rng() * WORLD_H,
      r: 0.6 + rng() * (1.1 + layer * 0.5),
      tw: rng() * Math.PI * 2,
      warm: rng() < 0.25,
    })),
  }));

  const world = {
    seed,
    time: 0,
    clock: TUNE.clockStart,
    screen: 'title',
    outcome: null,
    ship: {
      x: PORT.x + 70, y: PORT.y + 30, vx: 0, vy: 0,
      angle: -Math.PI / 2, fuel: TUNE.fuelMax, hull: TUNE.hullMax,
      thrusting: false, thrustMag: 0,
    },
    cargo: { units: 0, ferrum: 0, he3: 0, xeno: 0 },
    planets,
    asteroids,
    starfield,
    anomalies: {
      hollow: { ...ANOMALY_DEFS.hollow, done: false },
      shard: { ...ANOMALY_DEFS.shard, done: false },
      comet: {
        ...ANOMALY_DEFS.comet, done: false,
        x: STAR.x + ANOMALY_DEFS.comet.orbitA, y: STAR.y, angle: 0,
      },
      wreck: { ...ANOMALY_DEFS.wreck, done: false },
      signal: { ...ANOMALY_DEFS.signal, done: false },
    },
    // Supply caches in the outer Reach. Hidden on the minimap until the
    // Signal is decoded; on screen they always show as small crates.
    caches: CACHE_DEFS.map((c) => ({ ...c, res: [...c.res], done: false })),
    cachesRevealed: false,
    scan: null, // { planetId, t }
    scanRings: [],
    mining: null, // { planetId, t }
    refining: null, // { t }
    docking: null, // { t }
    docked: false,
    banner: null, // { title, sub, t, dur }
    log: [],
    sfx: [],
    particles: [],
    shockwaves: createShockwaves(),
    flare: { state: 'idle', t: 0, nextAt: TUNE.flareEvery },
    reserveUsed: false,
    adrift: 0,
    hurtFlash: 0,
    shake: 0,
    minimapFlash: 0,
    navTarget: null,
    discoveries: [],
    best: loadBestScore(),
    hint: '',
    // First-run guide: step 0 thrust, 1 scan, 2 mine, 3 fill the hold.
    // Done from the start for returning pilots (remembered in localStorage)
    // and for staged screenshots, which must stay clean.
    tutorial: { step: 0, done: loadTutorialSeen() },
  };
  validateWorld(world);
  return world;
}

// Self-validation: runs at world creation and checks the seeded layout is
// actually playable. Never throws — a bad layout still loads, but every
// failed check is named in the console so a broken seed cannot ship
// silently. Returns the list of failures (empty when the layout is good).
export function validateWorld(world) {
  const failures = [];

  // 1. Every planet inside the world bounds (radius included).
  for (const p of world.planets) {
    if (p.x - p.radius < 0 || p.x + p.radius > WORLD_W
      || p.y - p.radius < 0 || p.y + p.radius > WORLD_H) {
      failures.push(`planet ${p.name} outside world bounds (${p.x}, ${p.y}, r ${p.radius})`);
    }
  }

  // 2. Port Sable clear of the belt: no asteroid inside the port's
  // keep-clear radius, so a run never starts in a rock.
  const portClear = 200;
  let nearestRock = Infinity;
  for (const a of world.asteroids) {
    nearestRock = Math.min(nearestRock, Math.hypot(a.x - PORT.x, a.y - PORT.y));
  }
  if (nearestRock < portClear) {
    failures.push(`Port Sable not clear of the belt — nearest asteroid ${Math.round(nearestRock)}px away (need ${portClear}px)`);
  }

  // 3. The cargo hold is reachable: at least one planet is mineable, and
  // mining the 60-unit quota fits the clock even at the slowest richness.
  const mineable = world.planets.filter((p) => p.resources.length > 0 && p.richness > 0);
  if (mineable.length === 0) {
    failures.push('no mineable planet defined — the 60-unit quota cannot be filled');
  } else {
    const slowest = Math.min(...mineable.map((p) => p.richness));
    const mineTimeWorst = (TUNE.holdMax * TUNE.mineCycle) / slowest;
    if (mineTimeWorst >= world.clock) {
      failures.push(`mining the ${TUNE.holdMax}-unit quota needs ~${Math.round(mineTimeWorst)}s at richness ${slowest}, clock is ${world.clock}s`);
    }
  }

  // 4. The clock is sufficient for the route at max speed: a greedy
  // nearest-neighbour tour (Port -> every planet -> Port) plus the
  // worst-case mining time and one scan per planet must fit the clock.
  const unvisited = [...world.planets];
  let px = PORT.x;
  let py = PORT.y;
  let routeDist = 0;
  while (unvisited.length > 0) {
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < unvisited.length; i += 1) {
      const d = Math.hypot(unvisited[i].x - px, unvisited[i].y - py);
      if (d < bestD) { bestD = d; bestI = i; }
    }
    routeDist += bestD;
    px = unvisited[bestI].x;
    py = unvisited[bestI].y;
    unvisited.splice(bestI, 1);
  }
  routeDist += Math.hypot(PORT.x - px, PORT.y - py);
  const routeTime = routeDist / TUNE.maxSpeed;
  const scanTime = world.planets.length * TUNE.scanTime;
  const mineTime = mineable.length > 0
    ? (TUNE.holdMax * TUNE.mineCycle) / Math.min(...mineable.map((p) => p.richness))
    : 0;
  const needed = routeTime + scanTime + mineTime;
  if (needed >= world.clock) {
    failures.push(`clock too short for the route: tour ~${Math.round(routeTime)}s + scans ${Math.round(scanTime)}s + mining ~${Math.round(mineTime)}s = ~${Math.round(needed)}s, clock is ${world.clock}s`);
  }

  // 5. The outer-Reach content is inside the world: the wreck, the Signal
  // and every supply cache, radius included.
  const outerSites = [
    { name: 'the Wreck of the Meridian', x: ANOMALY_DEFS.wreck.x, y: ANOMALY_DEFS.wreck.y, r: ANOMALY_DEFS.wreck.radius },
    { name: 'the Signal', x: ANOMALY_DEFS.signal.x, y: ANOMALY_DEFS.signal.y, r: ANOMALY_DEFS.signal.radius },
    ...CACHE_DEFS.map((c) => ({ name: `supply cache ${c.id}`, x: c.x, y: c.y, r: c.radius })),
  ];
  for (const s of outerSites) {
    if (s.x - s.r < 0 || s.x + s.r > WORLD_W || s.y - s.r < 0 || s.y + s.r > WORLD_H) {
      failures.push(`${s.name} outside world bounds (${s.x}, ${s.y}, r ${s.r})`);
    }
  }

  for (const f of failures) console.warn(`[FARLIGHT validateWorld] ${f}`);
  return failures;
}

export function addLog(world, text) {
  world.log.push({ t: world.time, text });
  if (world.log.length > 8) world.log.shift();
}

export function showBanner(world, title, sub, dur = 4) {
  world.banner = { title, sub: sub || '', t: 0, dur };
}

// The first-run guide advances only when the pilot actually does each
// step — thrust, then scan, then mine, then fill the hold. A pilot who
// already knows the loop clears it in seconds; a new one is never left
// guessing what to do next.
export function updateTutorial(world) {
  const t = world.tutorial;
  if (!t || t.done) return;
  const ship = world.ship;
  if (t.step === 0) {
    const startX = PORT.x + 70;
    const startY = PORT.y + 30;
    const moved = Math.hypot(ship.x - startX, ship.y - startY) > 220
      || Math.hypot(ship.vx, ship.vy) > 90;
    if (moved) t.step = 1;
  } else if (t.step === 1) {
    if (world.planets.some((p) => p.scanned)) t.step = 2;
  } else if (t.step === 2) {
    if (world.cargo.units >= 1) t.step = 3;
  } else if (t.step === 3) {
    if (world.cargo.units >= TUNE.holdMax) {
      t.done = true;
      saveTutorialSeen();
    }
  }
}

export function nearestPlanet(world, x, y) {
  let best = null;
  let bestD = Infinity;
  for (const p of world.planets) {
    const d = Math.hypot(x - p.x, y - p.y) - p.radius;
    if (d < bestD) { bestD = d; best = p; }
  }
  return { planet: best, edge: bestD };
}

export function spawnParticles(world, x, y, count, colour, speed, life, size) {
  for (let i = 0; i < count; i += 1) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.8);
    world.particles.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: life * (0.6 + Math.random() * 0.7), maxLife: life,
      size: size * (0.6 + Math.random() * 0.8), colour,
    });
  }
  if (world.particles.length > 420) world.particles.splice(0, world.particles.length - 420);
}

function finishRun(world, won, reason) {
  if (world.screen === 'end') return;
  const credits = cargoCredits(world.cargo);
  const timeLeft = Math.max(0, world.clock);
  const anomalyCount = world.discoveries.filter((d) => d.kind === 'anomaly').length;
  const allScanned = world.planets.every((p) => p.scanned);
  const score = won
    ? credits
      + Math.round(timeLeft) * TUNE.timeBonusPerSec
      + anomalyCount * TUNE.anomalyBonus
      + (allScanned ? TUNE.allScannedBonus : 0)
    : credits;
  world.outcome = {
    won, reason, score, credits,
    timeUsed: Math.round(world.time),
    timeLeft: Math.round(timeLeft),
    manifest: { ...world.cargo },
    discoveries: [...world.discoveries],
    anomalyBonus: anomalyCount * TUNE.anomalyBonus,
    timeBonus: won ? Math.round(timeLeft) * TUNE.timeBonusPerSec : 0,
    scanBonus: won && allScanned ? TUNE.allScannedBonus : 0,
    best: Math.max(world.best, score),
  };
  saveBestScore(score);
  world.screen = 'end';
  world.sfx.push(won ? 'win' : 'lose');
}

function completeScan(world, planet) {
  planet.scanned = true;
  world.scan = null;
  world.discoveries.push({ kind: 'planet', name: planet.name });
  const dots = '●'.repeat(planet.richness) + '○'.repeat(3 - planet.richness);
  const resNames = planet.resources.map((r) => RESOURCES[r.res].name).join(' + ');
  addLog(world, `Scanned ${planet.name} — ${resNames}, richness ${dots}`);
  world.sfx.push('scanDone');
}

function mineOneUnit(world, planet, rng) {
  const res = pickWeighted(rng, planet.resources);
  world.cargo[res] += 1;
  world.cargo.units += 1;
  spawnParticles(world, world.ship.x, world.ship.y, 5, RESOURCES[res].colour, 60, 0.5, 2.5);
  world.sfx.push('blip');
  if (world.cargo.units === TUNE.holdMax) {
    addLog(world, `Hold full — ${TUNE.holdMax} units. Return to Port Sable!`);
    showBanner(world, 'HOLD FULL', 'Fly home to Port Sable and dock', 4);
    world.sfx.push('chime');
  }
}

export function stepWorld(world, input, dt) {
  if (world.screen !== 'play') return;
  const ship = world.ship;
  const rng = mulberry32((world.seed * 7919 + Math.floor(world.time * 60)) >>> 0);

  world.time += dt;
  world.clock -= dt;
  if (world.hurtFlash > 0) world.hurtFlash -= dt;
  if (world.shake > 0) world.shake -= dt * 1.4;
  if (world.minimapFlash > 0) world.minimapFlash -= dt;
  if (world.banner) {
    world.banner.t += dt;
    if (world.banner.t > world.banner.dur) world.banner = null;
  }

  // --- Comet on its slow ellipse around Sable ---
  const comet = world.anomalies.comet;
  comet.angle += (Math.PI * 2 / ANOMALY_DEFS.comet.period) * dt;
  comet.x = STAR.x + Math.cos(comet.angle) * ANOMALY_DEFS.comet.orbitA;
  comet.y = STAR.y + Math.sin(comet.angle) * ANOMALY_DEFS.comet.orbitB;

  // --- Solar flare cycle: warning, then the burn, then quiet ---
  const flare = world.flare;
  if (flare.state === 'idle') {
    flare.nextAt -= dt;
    if (flare.nextAt <= 0) {
      flare.state = 'warn';
      flare.t = 0;
      showBanner(world, 'SOLAR FLARE IMMINENT', 'Clear the star — the flare zone is burning', TUNE.flareWarn);
      world.sfx.push('warn');
    }
  } else if (flare.state === 'warn') {
    flare.t += dt;
    if (flare.t >= TUNE.flareWarn) { flare.state = 'active'; flare.t = 0; }
  } else {
    flare.t += dt;
    const dStar = Math.hypot(ship.x - STAR.x, ship.y - STAR.y);
    if (dStar < TUNE.flareZone) {
      ship.hull -= TUNE.flareDrain * dt;
      world.hint = 'IN THE FLARE ZONE — GET CLEAR';
    }
    if (flare.t >= TUNE.flareActive) {
      flare.state = 'idle';
      flare.t = 0;
      flare.nextAt = TUNE.flareEvery;
    }
  }

  // --- Thrust, gravity, drag ---
  const mag = Math.hypot(input.tx || 0, input.ty || 0);
  ship.thrusting = false;
  ship.thrustMag = 0;
  if (mag > 0.05 && ship.fuel > 0) {
    const ux = (input.tx || 0) / Math.max(mag, 1);
    const uy = (input.ty || 0) / Math.max(mag, 1);
    const power = Math.min(mag, 1);
    ship.vx += ux * TUNE.accel * power * dt;
    ship.vy += uy * TUNE.accel * power * dt;
    ship.fuel = Math.max(0, ship.fuel - TUNE.fuelBurn * power * dt);
    ship.angle = Math.atan2(uy, ux);
    ship.thrusting = true;
    ship.thrustMag = power;
    // Thruster exhaust behind the ship.
    const bx = ship.x - Math.cos(ship.angle) * 16;
    const by = ship.y - Math.sin(ship.angle) * 16;
    world.particles.push({
      x: bx, y: by,
      vx: -Math.cos(ship.angle) * 120 + (Math.random() - 0.5) * 40,
      vy: -Math.sin(ship.angle) * 120 + (Math.random() - 0.5) * 40,
      life: 0.35, maxLife: 0.35, size: 3, colour: '#ffb347',
    });
  }
  if (input.brake) {
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > 1) {
      const ux = ship.vx / speed;
      const uy = ship.vy / speed;
      const cut = Math.min(speed, TUNE.brakeAccel * dt);
      ship.vx -= ux * cut;
      ship.vy -= uy * cut;
      if (ship.fuel > 0) ship.fuel = Math.max(0, ship.fuel - TUNE.fuelBurn * 0.4 * dt);
    }
  }
  // Sable pulls. Close in it is a free slingshot; too close and it burns.
  const dxStar = STAR.x - ship.x;
  const dyStar = STAR.y - ship.y;
  const dStar = Math.max(120, Math.hypot(dxStar, dyStar));
  const pull = Math.min(TUNE.starGravity / (dStar * dStar), 220);
  ship.vx += (dxStar / dStar) * pull * dt;
  ship.vy += (dyStar / dStar) * pull * dt;
  ship.vx *= (1 - TUNE.drag * dt);
  ship.vy *= (1 - TUNE.drag * dt);
  const speed = Math.hypot(ship.vx, ship.vy);
  if (speed > TUNE.maxSpeed) {
    ship.vx = (ship.vx / speed) * TUNE.maxSpeed;
    ship.vy = (ship.vy / speed) * TUNE.maxSpeed;
  }
  ship.x += ship.vx * dt;
  ship.y += ship.vy * dt;
  // World edge: a soft bounce, never a trap.
  if (ship.x < 30) { ship.x = 30; ship.vx = Math.abs(ship.vx) * 0.5; }
  if (ship.x > WORLD_W - 30) { ship.x = WORLD_W - 30; ship.vx = -Math.abs(ship.vx) * 0.5; }
  if (ship.y < 30) { ship.y = 30; ship.vy = Math.abs(ship.vy) * 0.5; }
  if (ship.y > WORLD_H - 30) { ship.y = WORLD_H - 30; ship.vy = -Math.abs(ship.vy) * 0.5; }
  if (speed > 20) ship.angle = Math.atan2(ship.vy, ship.vx);

  // --- Star touch ---
  if (Math.hypot(ship.x - STAR.x, ship.y - STAR.y) < TUNE.starRadius + TUNE.shipRadius) {
    ship.hull -= TUNE.starTouchDamage;
    const a = Math.atan2(ship.y - STAR.y, ship.x - STAR.x);
    ship.x = STAR.x + Math.cos(a) * (TUNE.starRadius + TUNE.shipRadius + 4);
    ship.y = STAR.y + Math.sin(a) * (TUNE.starRadius + TUNE.shipRadius + 4);
    ship.vx = Math.cos(a) * 200;
    ship.vy = Math.sin(a) * 200;
    world.hurtFlash = 0.5;
    world.shake = 0.5;
    world.sfx.push('thud');
    addLog(world, 'Too close to Sable — hull scorched!');
  }

  // --- Asteroids drift, and hurt when they hit ---
  for (const a of world.asteroids) {
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.angle += a.spin * dt;
    // Keep the belt a ring: nudge strays back toward their radius.
    const da = Math.hypot(a.x - STAR.x, a.y - STAR.y);
    if (da < BELT.inner - 60 || da > BELT.outer + 60) {
      const back = Math.atan2(STAR.y - a.y, STAR.x - a.x);
      a.vx += Math.cos(back) * 8 * dt;
      a.vy += Math.sin(back) * 8 * dt;
    }
  }
  for (let i = world.asteroids.length - 1; i >= 0; i -= 1) {
    const a = world.asteroids[i];
    const d = Math.hypot(ship.x - a.x, ship.y - a.y);
    if (d < a.r + TUNE.shipRadius) {
      ship.hull -= TUNE.asteroidDamage;
      const push = Math.atan2(ship.y - a.y, ship.x - a.x);
      ship.vx += Math.cos(push) * 180;
      ship.vy += Math.sin(push) * 180;
      spawnParticles(world, a.x, a.y, 14, '#c9a06a', 140, 0.7, 3);
      world.asteroids.splice(i, 1);
      world.hurtFlash = 0.45;
      world.shake = 0.45;
      world.sfx.push('thud');
      addLog(world, `Asteroid strike — hull ${Math.max(0, Math.round(ship.hull))}`);
    }
  }

  // --- Scan: E near a planet, 1.5 s of rising pings, then the readout ---
  if (input.scan && !world.scan) {
    const { planet, edge } = nearestPlanet(world, ship.x, ship.y);
    if (planet && edge < TUNE.scanRange) {
      if (planet.scanned) {
        world.hint = `${planet.name} already scanned`;
      } else {
        world.scan = { planetId: planet.id, t: 0 };
        world.sfx.push('ping');
      }
    } else {
      world.hint = 'No planet in scan range — fly closer';
    }
  }
  if (world.scan) {
    const planet = world.planets.find((p) => p.id === world.scan.planetId);
    world.scan.t += dt;
    if (Math.floor(world.scan.t * 6) !== Math.floor((world.scan.t - dt) * 6)) {
      world.scanRings.push({ x: planet.x, y: planet.y, r: planet.radius, maxR: planet.radius + 190, alpha: 0.9 });
    }
    const { edge } = nearestPlanet(world, ship.x, ship.y);
    if (edge > TUNE.scanRange + 120) {
      world.scan = null;
      world.hint = 'Scan broken — drifted out of range';
    } else if (world.scan.t >= TUNE.scanTime) {
      completeScan(world, planet);
    }
  }
  for (let i = world.scanRings.length - 1; i >= 0; i -= 1) {
    const ring = world.scanRings[i];
    ring.r += 260 * dt;
    ring.alpha -= 0.55 * dt;
    if (ring.alpha <= 0 || ring.r > ring.maxR) world.scanRings.splice(i, 1);
  }

  // --- Mining: hold near a scanned planet and the hold fills ---
  const { planet: near, edge: nearEdge } = nearestPlanet(world, ship.x, ship.y);
  const canMine = near && near.scanned && nearEdge < TUNE.mineRange && !world.refining && !world.docking;
  if (canMine && world.cargo.units < TUNE.holdMax) {
    if (!world.mining || world.mining.planetId !== near.id) {
      world.mining = { planetId: near.id, t: 0 };
      if (!world.discoveries.some((d) => d.kind === 'mined' && d.name === near.name)) {
        world.discoveries.push({ kind: 'mined', name: near.name });
        addLog(world, `Mining ${near.resources.map((r) => RESOURCES[r.res].name).join(' + ')} on ${near.name}`);
      }
    }
    world.mining.t += dt;
    if (world.mining.t >= TUNE.mineCycle / near.richness) {
      world.mining.t = 0;
      mineOneUnit(world, near, rng);
    }
  } else {
    world.mining = null;
  }

  // --- Refining: 5 Helium-3 becomes 25 fuel ---
  if (input.refine && !world.refining) {
    if (world.cargo.he3 >= TUNE.refineHe3) {
      world.refining = { t: 0 };
      world.sfx.push('clunk');
    } else {
      world.hint = `Need ${TUNE.refineHe3} Helium-3 to refine (have ${world.cargo.he3})`;
    }
  }
  if (world.refining) {
    world.refining.t += dt;
    if (world.refining.t >= TUNE.refineTime) {
      world.refining = null;
      world.cargo.he3 -= TUNE.refineHe3;
      world.cargo.units -= TUNE.refineHe3;
      ship.fuel = Math.min(TUNE.fuelMax, ship.fuel + TUNE.refineFuel);
      world.adrift = 0;
      addLog(world, `Refined 5 He-3 → +${TUNE.refineFuel} fuel`);
      world.sfx.push('clunk');
    }
  }

  // --- Docking at Port Sable: slow, close, 3 s, full tanks ---
  const dPort = Math.hypot(ship.x - PORT.x, ship.y - PORT.y);
  const shipSpeed = Math.hypot(ship.vx, ship.vy);
  if (dPort < TUNE.dockRange && shipSpeed < TUNE.dockSpeed && !world.refining) {
    if (!world.docking) world.docking = { t: 0 };
    world.docking.t += dt;
    if (world.docking.t >= TUNE.dockTime) {
      world.docking = null;
      ship.fuel = TUNE.fuelMax;
      world.adrift = 0;
      world.sfx.push('clunk');
      if (world.cargo.units >= TUNE.holdMax) {
        addLog(world, 'Docked at Port Sable — quota delivered!');
        finishRun(world, true, 'quota');
        return;
      }
      addLog(world, 'Docked at Port Sable — tanks full');
      showBanner(world, 'DOCKED — PORT SABLE', 'Tanks full. The Reach is waiting.', 3);
    }
  } else {
    world.docking = null;
  }

  // --- Anomalies: the Hollow, the Shard, the comet ---
  const hollow = world.anomalies.hollow;
  if (!hollow.done && Math.hypot(ship.x - hollow.x, ship.y - hollow.y) < 130) {
    hollow.done = true;
    hollow.doneAt = world.time;
    ship.hull = Math.min(TUNE.hullMax, ship.hull + 25);
    ship.fuel = Math.min(TUNE.fuelMax, ship.fuel + 15);
    world.discoveries.push({ kind: 'anomaly', name: 'the Hollow' });
    addLog(world, 'Salvaged the Hollow — +25 hull, +15 fuel');
    showBanner(world, 'DISCOVERY: THE HOLLOW', 'Derelict freighter salvaged — hull patched, tanks topped', 4);
    spawnShockwave(world, hollow.x, hollow.y, '#9fb4d8');
    world.minimapFlash = 3;
    world.sfx.push('chime');
  }
  const shard = world.anomalies.shard;
  if (!shard.done && Math.hypot(ship.x - shard.x, ship.y - shard.y) < 140) {
    shard.done = true;
    shard.doneAt = world.time;
    for (const p of world.planets) {
      if (!p.scanned) {
        p.scanned = true;
        world.discoveries.push({ kind: 'planet', name: p.name });
      }
    }
    world.discoveries.push({ kind: 'anomaly', name: 'the Shard' });
    addLog(world, 'The Shard sings — every planet’s richness revealed');
    showBanner(world, 'DISCOVERY: THE SHARD', 'All richness revealed — skip the poor rocks', 4);
    spawnShockwave(world, shard.x, shard.y, '#ffd166');
    world.minimapFlash = 3;
    world.sfx.push('chime');
  }
  if (!comet.done && Math.hypot(ship.x - comet.x, ship.y - comet.y) < 110) {
    comet.done = true;
    comet.doneAt = world.time;
    const haul = ['ferrum', 'ferrum', 'he3', 'he3', 'xeno', 'xeno'];
    for (const res of haul) {
      if (world.cargo.units < TUNE.holdMax) {
        world.cargo[res] += 1;
        world.cargo.units += 1;
      }
    }
    world.discoveries.push({ kind: 'anomaly', name: 'Comet Halvek' });
    addLog(world, 'Comet Halvek cache — +6 cargo units');
    showBanner(world, 'COMET CACHE', 'Halvek’s tail hid six units of ore', 4);
    spawnShockwave(world, comet.x, comet.y, '#bfe6ff');
    world.sfx.push('chime');
  }

  // --- The Wreck of the Meridian: fuel-heavy salvage for the long outer leg ---
  const wreck = world.anomalies.wreck;
  if (!wreck.done && Math.hypot(ship.x - wreck.x, ship.y - wreck.y) < 130) {
    wreck.done = true;
    wreck.doneAt = world.time;
    ship.hull = Math.min(TUNE.hullMax, ship.hull + 15);
    ship.fuel = Math.min(TUNE.fuelMax, ship.fuel + 30);
    world.discoveries.push({ kind: 'anomaly', name: 'the Wreck of the Meridian' });
    addLog(world, 'Salvaged the Wreck of the Meridian — +15 hull, +30 fuel');
    showBanner(world, 'DISCOVERY: THE WRECK', 'Derelict station stripped — tanks topped for the outer leg', 4);
    spawnShockwave(world, wreck.x, wreck.y, '#c9d6ea');
    world.minimapFlash = 3;
    world.sfx.push('chime');
  }

  // --- The Signal: decoding it lights every cache beacon on the minimap ---
  const signal = world.anomalies.signal;
  if (!signal.done && Math.hypot(ship.x - signal.x, ship.y - signal.y) < 130) {
    signal.done = true;
    signal.doneAt = world.time;
    world.cachesRevealed = true;
    world.discoveries.push({ kind: 'anomaly', name: 'the Signal' });
    addLog(world, 'The Signal decoded — cache beacons lit on the minimap');
    showBanner(world, 'DISCOVERY: THE SIGNAL', 'A repeating call — the caches are marked. Go collect.', 4);
    spawnShockwave(world, signal.x, signal.y, '#c98cff');
    world.minimapFlash = 3;
    world.sfx.push('chime');
  }

  // --- Supply caches: +3 cargo units each, free for the taking ---
  for (const cache of world.caches) {
    if (cache.done) continue;
    if (Math.hypot(ship.x - cache.x, ship.y - cache.y) < 70) {
      cache.done = true;
      cache.doneAt = world.time;
      let gained = 0;
      for (const res of cache.res) {
        if (world.cargo.units < TUNE.holdMax) {
          world.cargo[res] += 1;
          world.cargo.units += 1;
          gained += 1;
        }
      }
      world.discoveries.push({ kind: 'cache', name: 'Supply cache' });
      addLog(world, `Supply cache opened — +${gained} cargo units`);
      spawnParticles(world, cache.x, cache.y, 10, '#ffd166', 90, 0.6, 3);
      spawnShockwave(world, cache.x, cache.y, '#ffd166');
      world.sfx.push('blip');
      if (world.cargo.units >= TUNE.holdMax) {
        addLog(world, `Hold full — ${TUNE.holdMax} units. Return to Port Sable!`);
        showBanner(world, 'HOLD FULL', 'Fly home to Port Sable and dock', 4);
        world.sfx.push('chime');
      }
    }
  }

  // --- First-run guide: each step clears when the pilot actually does it ---
  updateTutorial(world);

  // --- Fuel: the one-time reserve, then the adrift countdown ---
  if (ship.fuel <= 0) {
    if (!world.reserveUsed) {
      world.reserveUsed = true;
      ship.fuel = TUNE.reserveFuel;
      addLog(world, 'EMERGENCY RESERVE — +10 fuel. Find a dock or refine He-3.');
      showBanner(world, 'EMERGENCY RESERVE', 'Tanks dry — reserve fuel engaged', 4);
      world.sfx.push('warn');
    } else {
      world.adrift += dt;
      world.hint = `ADRIFT — ${Math.ceil(TUNE.adriftLimit - world.adrift)}s before the run ends`;
      if (world.adrift >= TUNE.adriftLimit) {
        finishRun(world, false, 'adrift');
        return;
      }
    }
  } else {
    world.adrift = 0;
  }

  // --- Particles and shockwaves age out ---
  for (let i = world.particles.length - 1; i >= 0; i -= 1) {
    const p = world.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
    if (p.life <= 0) world.particles.splice(i, 1);
  }
  updateShockwaves(world, dt);

  // --- The clock and the hull end runs ---
  if (world.clock <= 0) {
    finishRun(world, false, 'clock');
    return;
  }
  if (ship.hull <= 0) {
    ship.hull = 0;
    finishRun(world, false, 'hull');
  }
}
