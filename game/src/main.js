// FARLIGHT — A Prospector's Run
// main.js — boot, the fixed-step loop, screen flow and ?shot= handling.
// The game runs at a fixed 1/60 s simulation step so play and the staged
// screenshots run the same world. Nothing here loads over the network.

import { VIEW_W, VIEW_H, PORT } from './config.js';
import { createWorld, stepWorld, addLog, nearestPlanet, validateWorld, skipTutorial } from './world.js';
import { createInput, attachInput, takePressed, drainPressed, readSimInput } from './input.js';
import { createAudio, unlockAudio, setMuted, updateHum, playSound } from './audio.js';
import { createCamera, updateCamera, drawWorld, drawHUD, drawTitle, drawPaused, drawEnd, screenToWorld } from './render.js';
import { tutorialCardHit } from './tutorial.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number(params.get('seed'));
const seed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : 1;
const shotName = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');

const world = createWorld(seed);
validateWorld(world); // fixer pass: confirm the seeded layout is playable
const input = createInput();
const audio = createAudio();
const camera = createCamera();
attachInput(input, canvas);

let hintSetAt = 0;
let lastFrame = performance.now();
let acc = 0;
const STEP = 1 / 60;

// For playtesting and debugging from the console / automation.
window.__farlight = { world, camera };

// Click a planet: plot a route to it (or scan it when close enough).
function handleClick() {
  if (!input.mouse.clicked) return;
  const w = screenToWorld(camera, input.mouse.clickedX, input.mouse.clickedY);
  input.mouse.clicked = false;
  // A click on the guide card dismisses it — the card is not a planet.
  if (world.tutorial && !world.tutorial.done
    && tutorialCardHit(input.mouse.clickedX, input.mouse.clickedY)) {
    skipTutorial(world);
    return;
  }
  if (world.screen === 'title') {
    launchRun();
    return;
  }
  if (world.screen !== 'play') return;
  const { planet, edge } = nearestPlanet(world, w.x, w.y);
  if (planet && edge < 160) {
    if (!planet.scanned && edge < 250) {
      // A click on a close, unscanned planet scans it.
      input.pressed.add('scan');
    } else {
      world.navTarget = world.navTarget === planet.id ? null : planet.id;
    }
    return;
  }
  world.navTarget = null;
}

function launchRun() {
  unlockAudio(audio);
  world.screen = 'play';
  addLog(world, 'ISV Kestrel departed Port Sable');
}

function restartRun() {
  const fresh = createWorld((Math.random() * 1e9) | 0);
  Object.assign(world, fresh);
  validateWorld(world); // re-validate the fresh seed on every restart
  world.screen = 'play';
  addLog(world, 'ISV Kestrel departed Port Sable');
  camera.x = world.ship.x;
  camera.y = world.ship.y;
  camera.tx = camera.x;
  camera.ty = camera.y;
}

function frame(now) {
  const elapsed = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;

  // Global keys, on every screen.
  if (takePressed(input, 'mute')) setMuted(audio, !audio.muted);
  if (takePressed(input, 'restart') && world.screen !== 'title') restartRun();

  if (world.screen === 'title') {
    if (takePressed(input, 'launch')) launchRun();
    handleClick();
    // Slow drift over the star map behind the title.
    const t = now / 1000;
    camera.tx = 1250 + Math.sin(t * 0.08) * 60;
    camera.ty = 1300 + Math.cos(t * 0.06) * 40;
    updateCamera(camera, world, elapsed, false);
    drawWorld(ctx, world, camera, now);
    drawTitle(ctx, world);
  } else if (world.screen === 'paused') {
    if (takePressed(input, 'pause')) world.screen = 'play';
    drawWorld(ctx, world, camera, now);
    drawHUD(ctx, world);
    drawPaused(ctx);
  } else if (world.screen === 'end') {
    updateHum(audio, 0);
    drawWorld(ctx, world, camera, now);
    drawEnd(ctx, world);
  } else {
    // ENTER skips the first-run guide (on the title screen it launches).
    if (takePressed(input, 'launch') && world.tutorial && !world.tutorial.done) {
      skipTutorial(world);
    }
    if (takePressed(input, 'pause')) {
      world.screen = 'paused';
    } else {
      acc += elapsed;
      let n = 0;
      while (acc >= STEP && n < 5) {
        const simInput = readSimInput(input);
        stepWorld(world, simInput, STEP);
        acc -= STEP;
        n += 1;
        if (world.screen !== 'play') break;
      }
      if (n === 5) acc = 0;
      // Drain the frame's sound events.
      while (world.sfx.length > 0) playSound(audio, world.sfx.shift());
      updateHum(audio, world.ship.thrustMag);
      // Hints fade after a few seconds.
      if (world.hint) {
        if (hintSetAt === 0) hintSetAt = now;
        if (now - hintSetAt > 4000) { world.hint = ''; hintSetAt = 0; }
      } else {
        hintSetAt = 0;
      }
      handleClick();
      updateCamera(camera, world, elapsed, false);
      drawWorld(ctx, world, camera, now);
      drawHUD(ctx, world);
    }
  }

  drainPressed(input);
  requestAnimationFrame(frame);
}

if (shotName) {
  // Screenshot staging: run the sim forward, paint twice, signal ready.
  const staged = stageShot(world, shotName);
  if (!staged.ok) {
    statusLine.textContent = `shot failed: ${staged.reason || 'unknown'}`;
    document.title = 'FARLIGHT — shot failed';
    window.__shotError = staged.reason || 'unknown';
    window.__shotReady = false;
  } else {
    // Take the staged camera as-is: updateCamera would re-aim it at the
    // ship, which breaks the title framing (Port Sable left, Sable right).
    camera.x = staged.camera.x;
    camera.y = staged.camera.y;
    camera.tx = staged.camera.tx;
    camera.ty = staged.camera.ty;
    const now = performance.now();
    drawWorld(ctx, world, camera, now);
    if (world.screen === 'title') drawTitle(ctx, world);
    if (world.screen === 'play') drawHUD(ctx, world);
    if (world.screen === 'end') drawEnd(ctx, world);
    // Second paint, as the live loop would.
    drawWorld(ctx, world, camera, now + 16);
    if (world.screen === 'title') drawTitle(ctx, world);
    if (world.screen === 'play') drawHUD(ctx, world);
    if (world.screen === 'end') drawEnd(ctx, world);
    statusLine.textContent = `FARLIGHT — shot ${shotName} (seed ${seed}, ${staged.steps} steps)`;
    window.__shotReady = true;
  }
} else {
  statusLine.textContent = 'FARLIGHT — A Prospector’s Run · WASD thrust · E scan · H refine · P pause · M mute';
  requestAnimationFrame(frame);
}
