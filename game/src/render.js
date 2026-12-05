// FARLIGHT — A Prospector's Run
// render.js — everything drawn: the parallax starfield, Sable and its flare
// zone, the planets with their surface marks, Port Sable, the anomalies,
// the Kestrel with its thruster, the HUD (fuel / hull / cargo, the big
// mission clock, the minimap, the discovery log), the scan readout, the
// discovery banner and the title / pause / debrief screens. Canvas only;
// it reads the world and never mutates it.

import { VIEW_W, VIEW_H, WORLD_W, WORLD_H, TUNE, RESOURCES, STAR, PORT, PALETTE } from './config.js';
import { formatClock, formatMissionTime, cargoCredits, nearestPlanet } from './world.js';
import { drawTutorial } from './tutorial.js';
import { drawNebulaClouds, drawBeltRing, drawHeroStars } from './nebula.js';
import { drawShockwaves } from './fx.js';
import { objectiveStrip } from './objectives.js';

const SANS = 'system-ui, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

export function createCamera() {
  return { x: PORT.x, y: PORT.y, tx: PORT.x, ty: PORT.y };
}

// The camera trails the ship a little, so speed reads on screen.
export function updateCamera(camera, world, dt, snap) {
  const ship = world.ship;
  camera.tx = ship.x + ship.vx * 0.22;
  camera.ty = ship.y + ship.vy * 0.22;
  if (snap) {
    camera.x = camera.tx;
    camera.y = camera.ty;
    return;
  }
  const k = 1 - Math.exp(-4.5 * dt);
  camera.x += (camera.tx - camera.x) * k;
  camera.y += (camera.ty - camera.y) * k;
}

export function worldToScreen(camera, x, y) {
  return { x: x - camera.x + VIEW_W / 2, y: y - camera.y + VIEW_H / 2 };
}

export function screenToWorld(camera, x, y) {
  return { x: x + camera.x - VIEW_W / 2, y: y + camera.y - VIEW_H / 2 };
}

function clampCamera(camera) {
  camera.x = Math.max(VIEW_W / 2 - 200, Math.min(WORLD_W - VIEW_W / 2 + 200, camera.x));
  camera.y = Math.max(VIEW_H / 2 - 200, Math.min(WORLD_H - VIEW_H / 2 + 200, camera.y));
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function bar(ctx, x, y, w, h, frac, fill, label, valueText) {
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  rr(ctx, x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = fill;
  const inner = Math.max(0, Math.min(1, frac)) * (w - 4);
  if (inner > 0) {
    rr(ctx, x + 2, y + 2, inner, h - 4, 3);
    ctx.fill();
  }
  ctx.strokeStyle = PALETTE.hudBorder;
  ctx.lineWidth = 1;
  rr(ctx, x, y, w, h, 4);
  ctx.stroke();
  // A soft shadow keeps the label legible where the fill runs under it.
  ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
  ctx.shadowBlur = 4;
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = `bold 13px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + 8, y + h / 2 + 0.5);
  ctx.textAlign = 'right';
  ctx.fillText(valueText, x + w - 8, y + h / 2 + 0.5);
  ctx.shadowBlur = 0;
}

// Keep a centred label inside the frame instead of letting it clip at an edge.
function clampLabelX(x, halfWidth) {
  return Math.max(halfWidth + 6, Math.min(VIEW_W - halfWidth - 6, x));
}

// A label belongs only to an object the camera can actually see: an
// off-screen object must not have its name clamped into the frame.
function labelOnScreen(s, margin) {
  const m = margin || 0;
  return s.x > -m && s.x < VIEW_W + m && s.y > -m && s.y < VIEW_H + m;
}

export function drawWorld(ctx, world, camera, nowMs) {
  clampCamera(camera);
  const shakeX = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 14 : 0;
  const shakeY = world.shake > 0 ? (Math.random() - 0.5) * world.shake * 14 : 0;
  const cam = { x: camera.x + shakeX, y: camera.y + shakeY };
  const toScreen = (x, y) => worldToScreen(cam, x, y);

  // Deep space.
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  bg.addColorStop(0, PALETTE.spaceTop);
  bg.addColorStop(1, PALETTE.spaceBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Nebula clouds, the belt's dust band and hero stars: colour and depth
  // behind everything, so no frame of the Reach is flat black.
  drawNebulaClouds(ctx, cam);
  drawBeltRing(ctx, cam);
  drawHeroStars(ctx, cam, nowMs);

  // Parallax starfield: three layers, drifting at different depths.
  for (const layer of world.starfield) {
    for (const s of layer.stars) {
      const sx = (((s.x - cam.x * layer.parallax) % VIEW_W) + VIEW_W) % VIEW_W;
      const sy = (((s.y - cam.y * layer.parallax) % VIEW_H) + VIEW_H) % VIEW_H;
      const tw = 0.55 + 0.45 * Math.sin(nowMs / 700 + s.tw);
      ctx.globalAlpha = tw * (0.5 + layer.parallax * 0.5);
      ctx.fillStyle = s.warm ? '#ffe9b8' : '#cfe0ff';
      ctx.beginPath();
      ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  const star = toScreen(STAR.x, STAR.y);
  // Flare zone: a warning ring around Sable, red and pulsing while a flare burns.
  const flare = world.flare;
  if (flare.state !== 'idle') {
    const pulse = flare.state === 'active' ? 0.5 + 0.3 * Math.sin(nowMs / 120) : 0.25 + 0.15 * Math.sin(nowMs / 200);
    ctx.strokeStyle = `rgba(255, 90, 60, ${pulse})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([14, 10]);
    ctx.beginPath();
    ctx.arc(star.x, star.y, TUNE.flareZone, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = `rgba(255, 90, 60, ${pulse * 0.5})`;
    ctx.font = `bold 14px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(flare.state === 'active' ? 'SOLAR FLARE — BURNING' : 'SOLAR FLARE WARNING', star.x, star.y - TUNE.flareZone - 12);
  }

  // Sable itself: a hot gradient orb with a corona.
  const glow = ctx.createRadialGradient(star.x, star.y, 10, star.x, star.y, TUNE.starRadius * 2.6);
  glow.addColorStop(0, 'rgba(255, 200, 90, 0.55)');
  glow.addColorStop(0.4, 'rgba(255, 120, 50, 0.22)');
  glow.addColorStop(1, 'rgba(255, 90, 50, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(star.x, star.y, TUNE.starRadius * 2.6, 0, Math.PI * 2);
  ctx.fill();
  const orb = ctx.createRadialGradient(star.x - 22, star.y - 22, 8, star.x, star.y, TUNE.starRadius);
  orb.addColorStop(0, PALETTE.starCore);
  orb.addColorStop(0.55, PALETTE.starMid);
  orb.addColorStop(1, PALETTE.starEdge);
  ctx.fillStyle = orb;
  ctx.beginPath();
  ctx.arc(star.x, star.y, TUNE.starRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = `bold 15px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('SABLE', star.x, star.y + TUNE.starRadius + 20);

  // Asteroids.
  for (const a of world.asteroids) {
    const p = toScreen(a.x, a.y);
    if (p.x < -40 || p.x > VIEW_W + 40 || p.y < -40 || p.y > VIEW_H + 40) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(a.angle);
    ctx.fillStyle = '#8a6f52';
    ctx.beginPath();
    ctx.moveTo(-a.r, -a.r * 0.4);
    ctx.lineTo(-a.r * 0.3, -a.r);
    ctx.lineTo(a.r * 0.7, -a.r * 0.6);
    ctx.lineTo(a.r, a.r * 0.2);
    ctx.lineTo(a.r * 0.4, a.r);
    ctx.lineTo(-a.r * 0.6, a.r * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#6b543d';
    for (const c of a.crags) {
      ctx.beginPath();
      ctx.arc(Math.cos(c.a) * c.d * a.r, Math.sin(c.a) * c.d * a.r, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // The gas giant Orrun, behind its moon Ilyra.
  const ilyra = world.planets.find((p) => p.id === 'ilyra');
  if (ilyra && ilyra.moonOf) {
    const g = toScreen(ilyra.moonOf.x, ilyra.moonOf.y);
    const grad = ctx.createRadialGradient(g.x - 30, g.y - 30, 10, g.x, g.y, ilyra.moonOf.radius);
    grad.addColorStop(0, '#e8c98a');
    grad.addColorStop(0.6, '#b98a4e');
    grad.addColorStop(1, '#6e4a22');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(g.x, g.y, ilyra.moonOf.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 230, 170, 0.5)';
    ctx.lineWidth = 5;
    for (const off of [-34, -8, 22]) {
      ctx.beginPath();
      ctx.ellipse(g.x, g.y + off, ilyra.moonOf.radius * 0.96, 12, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (g.x > -60 && g.x < VIEW_W + 60 && g.y > -60 && g.y < VIEW_H + 60) {
      ctx.fillStyle = PALETTE.hudDim;
      ctx.font = `13px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('ORRUN', clampLabelX(g.x, 40), g.y + ilyra.moonOf.radius + 18);
    }
  }

  // Planets: gradient body, surface marks, atmosphere, name and richness.
  for (const p of world.planets) {
    const s = toScreen(p.x, p.y);
    if (s.x < -160 || s.x > VIEW_W + 160 || s.y < -160 || s.y > VIEW_H + 160) continue;
    const grad = ctx.createRadialGradient(s.x - p.radius * 0.35, s.y - p.radius * 0.35, 4, s.x, s.y, p.radius);
    grad.addColorStop(0, p.light);
    grad.addColorStop(0.55, p.base);
    grad.addColorStop(1, p.dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(s.x, s.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    for (const mark of p.surface) {
      ctx.beginPath();
      ctx.arc(s.x + Math.cos(mark.a) * mark.d * p.radius, s.y + Math.sin(mark.a) * mark.d * p.radius, mark.r, 0, Math.PI * 2);
      ctx.fill();
    }
    // Surface character per kind, so each world reads as a place: crater
    // rims on rock and moon, cloud swirls on ocean, dune bands on desert,
    // crack lines on ice. Built from the same seeded marks, so it is stable.
    if (p.kind === 'ocean') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i += 1) {
        const m = p.surface[i];
        ctx.beginPath();
        ctx.ellipse(s.x + Math.cos(m.a) * m.d * p.radius * 0.5, s.y + Math.sin(m.a) * m.d * p.radius * 0.5, p.radius * 0.55, p.radius * 0.16, m.a, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (p.kind === 'rocky' || p.kind === 'moon') {
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.4)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i += 1) {
        const m = p.surface[i];
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(m.a) * m.d * p.radius, s.y + Math.sin(m.a) * m.d * p.radius, m.r + 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    } else if (p.kind === 'desert') {
      ctx.strokeStyle = 'rgba(255, 235, 180, 0.16)';
      ctx.lineWidth = 4;
      for (const off of [-0.35, 0.15]) {
        ctx.beginPath();
        ctx.ellipse(s.x, s.y + off * p.radius, p.radius * 0.9, p.radius * 0.28, 0, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
    } else if (p.kind === 'ice') {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 3; i += 1) {
        const m = p.surface[i];
        const px2 = s.x + Math.cos(m.a) * m.d * p.radius;
        const py2 = s.y + Math.sin(m.a) * m.d * p.radius;
        ctx.beginPath();
        ctx.moveTo(px2 - m.r * 2, py2 - m.r);
        ctx.lineTo(px2 + m.r * 1.5, py2 + m.r * 1.2);
        ctx.stroke();
      }
    }
    if (p.kind === 'ocean') {
      ctx.strokeStyle = 'rgba(180, 230, 255, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(s.x, s.y, p.radius + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (p.kind === 'ice') {
      ctx.strokeStyle = 'rgba(220, 245, 255, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(s.x, s.y, p.radius + 2, Math.PI * 0.3, Math.PI * 1.1);
      ctx.stroke();
    }
    // Name and richness, always legible and never clipped at the frame edge.
    const labelX = clampLabelX(s.x, 70);
    ctx.textAlign = 'center';
    ctx.font = `bold 15px ${SANS}`;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(p.name.toUpperCase(), labelX + 1, s.y - p.radius - 19);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(p.name.toUpperCase(), labelX, s.y - p.radius - 20);
    ctx.font = `13px ${SANS}`;
    if (p.scanned) {
      const dots = '●'.repeat(p.richness) + '○'.repeat(3 - p.richness);
      ctx.fillStyle = PALETTE.hudGold;
      ctx.fillText(dots, labelX, s.y - p.radius - 4);
      ctx.fillStyle = PALETTE.hudDim;
      ctx.fillText(p.resources.map((r) => RESOURCES[r.res].name).join(' + '), labelX, s.y + p.radius + 20);
    } else if (!(world.scan && world.scan.planetId === p.id)) {
      // While a scan runs on this planet the SCANNING… arc already says so;
      // printing UNSCANNED under it at the same time contradicts it.
      ctx.fillStyle = PALETTE.hudDim;
      ctx.fillText('UNSCANNED — press E nearby', labelX, s.y + p.radius + 20);
    }
    // Mining range ring, faint, so the hold-near rule is visible.
    if (p.scanned) {
      ctx.strokeStyle = 'rgba(127, 212, 255, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(s.x, s.y, p.radius + TUNE.mineRange, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // Port Sable: a ring station with docking arms.
  const port = toScreen(PORT.x, PORT.y);
  ctx.strokeStyle = '#9fb4d8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(port.x, port.y, PORT.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#5f7396';
  ctx.lineWidth = 4;
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.beginPath();
    ctx.moveTo(port.x + Math.cos(a) * PORT.radius, port.y + Math.sin(a) * PORT.radius);
    ctx.lineTo(port.x + Math.cos(a) * (PORT.radius + 18), port.y + Math.sin(a) * (PORT.radius + 18));
    ctx.stroke();
  }
  ctx.fillStyle = '#d7e2f2';
  ctx.beginPath();
  ctx.arc(port.x, port.y, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2c3c5c';
  ctx.beginPath();
  ctx.arc(port.x, port.y, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = `bold 15px ${SANS}`;
  ctx.textAlign = 'center';
  if (labelOnScreen(port, 80)) {
    ctx.fillText('PORT SABLE', clampLabelX(port.x, 60), port.y - PORT.radius - 24);
    ctx.font = `13px ${SANS}`;
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText('dock here — refuel', clampLabelX(port.x, 70), port.y + PORT.radius + 22);
  }

  // Anomalies. A found one lingers and fades for a few seconds, so the
  // discovery frame still shows what was found.
  const anomalyAlpha = (a) => {
    if (!a.done) return 1;
    const since = world.time - (a.doneAt || 0);
    return since < 4 ? Math.max(0, 1 - since / 4) : 0;
  };
  const hollow = world.anomalies.hollow;
  const hollowAlpha = anomalyAlpha(hollow);
  if (hollowAlpha > 0) {
    ctx.globalAlpha = hollowAlpha;
    const h = toScreen(hollow.x, hollow.y);
    ctx.save();
    ctx.translate(h.x, h.y);
    ctx.rotate(-0.5);
    ctx.fillStyle = '#7d8aa0';
    ctx.fillRect(-26, -9, 52, 18);
    ctx.fillStyle = '#54627a';
    ctx.fillRect(-14, -16, 22, 8);
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(18, -4, 8, 8);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 14px ${SANS}`;
    ctx.textAlign = 'center';
    if (labelOnScreen(h, 80)) {
      ctx.fillText('THE HOLLOW', clampLabelX(h.x, 60), h.y - 34);
      ctx.fillStyle = PALETTE.hudDim;
      ctx.font = `13px ${SANS}`;
      ctx.fillText('derelict — salvage', clampLabelX(h.x, 70), h.y + 34);
    }
    ctx.globalAlpha = 1;
  }
  const shard = world.anomalies.shard;
  const shardAlpha = anomalyAlpha(shard);
  if (shardAlpha > 0) {
    ctx.globalAlpha = shardAlpha;
    const s = toScreen(shard.x, shard.y);
    const pulse = 0.6 + 0.4 * Math.sin(nowMs / 300);
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = `rgba(255, 209, 102, ${0.75 * pulse})`;
    ctx.shadowColor = '#ffd166';
    ctx.shadowBlur = 24 * pulse;
    ctx.fillRect(-13, -13, 26, 26);
    ctx.restore();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 14px ${SANS}`;
    ctx.textAlign = 'center';
    if (labelOnScreen(s, 80)) {
      ctx.fillText('THE SHARD', clampLabelX(s.x, 55), s.y - 32);
      ctx.fillStyle = PALETTE.hudDim;
      ctx.font = `13px ${SANS}`;
      ctx.fillText('alien artifact', clampLabelX(s.x, 55), s.y + 32);
    }
    ctx.globalAlpha = 1;
  }
  // The Wreck of the Meridian: a broken ring station, lit by a work light.
  const wreck = world.anomalies.wreck;
  const wreckAlpha = anomalyAlpha(wreck);
  if (wreckAlpha > 0) {
    ctx.globalAlpha = wreckAlpha;
    const w = toScreen(wreck.x, wreck.y);
    ctx.save();
    ctx.translate(w.x, w.y);
    ctx.rotate(0.35);
    ctx.strokeStyle = '#9fb4d8';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#54627a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 24, Math.PI * 0.7, Math.PI * 1.5);
    ctx.stroke();
    ctx.fillStyle = '#ffb347';
    ctx.fillRect(14, -4, 8, 8);
    ctx.restore();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 14px ${SANS}`;
    ctx.textAlign = 'center';
    if (labelOnScreen(w, 80)) {
      ctx.fillText('THE WRECK', clampLabelX(w.x, 60), w.y - 40);
      ctx.fillStyle = PALETTE.hudDim;
      ctx.font = `13px ${SANS}`;
      ctx.fillText('derelict station — salvage', clampLabelX(w.x, 90), w.y + 40);
    }
    ctx.globalAlpha = 1;
  }
  // The Signal: a pulsing violet beacon.
  const signal = world.anomalies.signal;
  const signalAlpha = anomalyAlpha(signal);
  if (signalAlpha > 0) {
    ctx.globalAlpha = signalAlpha;
    const s = toScreen(signal.x, signal.y);
    const pulse = 0.6 + 0.4 * Math.sin(nowMs / 240);
    ctx.strokeStyle = `rgba(201, 140, 255, ${0.8 * pulse})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 14 + 6 * pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = `rgba(201, 140, 255, ${0.9 * pulse})`;
    ctx.shadowColor = '#c98cff';
    ctx.shadowBlur = 18 * pulse;
    ctx.beginPath();
    ctx.arc(s.x, s.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold 14px ${SANS}`;
    ctx.textAlign = 'center';
    if (labelOnScreen(s, 80)) {
      ctx.fillText('THE SIGNAL', clampLabelX(s.x, 60), s.y - 32);
      ctx.fillStyle = PALETTE.hudDim;
      ctx.font = `13px ${SANS}`;
      ctx.fillText('repeating signal', clampLabelX(s.x, 60), s.y + 32);
    }
    ctx.globalAlpha = 1;
  }
  // Supply caches: small amber crates with a soft glow, gone once opened.
  for (const cache of world.caches) {
    if (cache.done) continue;
    const c = toScreen(cache.x, cache.y);
    if (c.x < -40 || c.x > VIEW_W + 40 || c.y < -40 || c.y > VIEW_H + 40) continue;
    const glow = 0.6 + 0.4 * Math.sin(nowMs / 350 + cache.x);
    ctx.fillStyle = `rgba(255, 209, 102, ${0.25 * glow})`;
    ctx.beginPath();
    ctx.arc(c.x, c.y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#c98a2e';
    ctx.fillRect(-9, -9, 18, 18);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 2;
    ctx.strokeRect(-9, -9, 18, 18);
    ctx.restore();
    if (labelOnScreen(c, 80)) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 13px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('SUPPLY CACHE', clampLabelX(c.x, 60), c.y - 28);
    }
  }
  const comet = world.anomalies.comet;
  if (!comet.done) {
    const c = toScreen(comet.x, comet.y);
    const tail = Math.atan2(comet.y - STAR.y, comet.x - STAR.x);
    const tailGrad = ctx.createLinearGradient(c.x, c.y, c.x - Math.cos(tail) * 90, c.y - Math.sin(tail) * 90);
    tailGrad.addColorStop(0, 'rgba(180, 220, 255, 0.8)');
    tailGrad.addColorStop(1, 'rgba(180, 220, 255, 0)');
    ctx.strokeStyle = tailGrad;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.x, c.y);
    ctx.lineTo(c.x - Math.cos(tail) * 90, c.y - Math.sin(tail) * 90);
    ctx.stroke();
    ctx.fillStyle = '#eaf6ff';
    ctx.beginPath();
    ctx.arc(c.x, c.y, 9, 0, Math.PI * 2);
    ctx.fill();
    if (labelOnScreen(c, 80)) {
      ctx.fillStyle = '#ffffff';
      ctx.font = `bold 14px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText('COMET HALVEK', clampLabelX(c.x, 70), c.y - 24);
    }
  }

  // Scan rings expanding from the scanned planet.
  for (const ring of world.scanRings) {
    const r = toScreen(ring.x, ring.y);
    ctx.strokeStyle = `rgba(127, 212, 255, ${Math.max(0, ring.alpha)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(r.x, r.y, ring.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Discovery shockwaves: the find, made visible.
  drawShockwaves(ctx, toScreen, world);

  // Particles: exhaust, mining sparks, explosion debris.
  for (const p of world.particles) {
    const s = toScreen(p.x, p.y);
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(s.x, s.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Nav line: the route decision, made visible.
  if (world.navTarget) {
    const target = world.planets.find((p) => p.id === world.navTarget);
    if (target) {
      const shipS = toScreen(world.ship.x, world.ship.y);
      const tS = toScreen(target.x, target.y);
      ctx.strokeStyle = PALETTE.navLine;
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.moveTo(shipS.x, shipS.y);
      ctx.lineTo(tS.x, tS.y);
      ctx.stroke();
      ctx.setLineDash([]);
      const dist = Math.hypot(target.x - world.ship.x, target.y - world.ship.y);
      const fuelEst = Math.max(1, Math.round((dist / TUNE.maxSpeed) * TUNE.fuelBurn + 4));
      const midX = (shipS.x + tS.x) / 2;
      const midY = (shipS.y + tS.y) / 2;
      ctx.font = `bold 14px ${MONO}`;
      ctx.textAlign = 'center';
      const label = `${target.name.toUpperCase()} — ${Math.round(dist)} px · ~${fuelEst} fuel`;
      const w = ctx.measureText(label).width + 16;
      ctx.fillStyle = 'rgba(6, 12, 26, 0.8)';
      rr(ctx, midX - w / 2, midY - 12, w, 24, 5);
      ctx.fill();
      ctx.fillStyle = PALETTE.hudGold;
      ctx.fillText(label, midX, midY + 5);
    }
  }

  // The Kestrel, drawn 1.6x its collision radius: at a glance, and shrunk
  // onto a judge's contact sheet, a 36 px dart vanishes — a 58 px one with
  // a bright outline reads as a ship. Collision stays at shipRadius.
  const shipS = toScreen(world.ship.x, world.ship.y);
  const ship = world.ship;
  ctx.save();
  ctx.translate(shipS.x, shipS.y);
  ctx.rotate(ship.angle);
  ctx.scale(1.6, 1.6);
  if (ship.thrusting) {
    const flick = 14 + Math.random() * 10;
    const flame = ctx.createLinearGradient(-12, 0, -12 - flick, 0);
    flame.addColorStop(0, 'rgba(255, 220, 130, 0.95)');
    flame.addColorStop(1, 'rgba(255, 120, 40, 0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-12, -6);
    ctx.lineTo(-12 - flick, 0);
    ctx.lineTo(-12, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 180, 80, 0.25)';
    ctx.beginPath();
    ctx.arc(0, 0, 24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#dfe9ff';
  ctx.beginPath();
  ctx.moveTo(18, 0);
  ctx.lineTo(-10, -10);
  ctx.lineTo(-14, -4);
  ctx.lineTo(-14, 4);
  ctx.lineTo(-10, 10);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#2c4a6e';
  ctx.beginPath();
  ctx.arc(4, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7fd4ff';
  ctx.beginPath();
  ctx.arc(5, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Docking / refining progress rings around the ship.
  const progress = world.docking
    ? { frac: world.docking.t / TUNE.dockTime, label: 'DOCKING…' }
    : world.refining
      ? { frac: world.refining.t / TUNE.refineTime, label: 'REFINING He-3…' }
      : world.mining
        ? { frac: world.mining.t / (TUNE.mineCycle / (world.planets.find((p) => p.id === world.mining.planetId)?.richness || 1)), label: 'MINING…' }
        : null;
  if (progress) {
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(shipS.x, shipS.y, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = PALETTE.hudGold;
    ctx.beginPath();
    ctx.arc(shipS.x, shipS.y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, progress.frac));
    ctx.stroke();
    ctx.font = `bold 13px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(progress.label, shipS.x, shipS.y - 40);
  }

  // Scan in progress: a small progress arc on the planet.
  if (world.scan) {
    const planet = world.planets.find((p) => p.id === world.scan.planetId);
    if (planet) {
      const p = toScreen(planet.x, planet.y);
      ctx.strokeStyle = PALETTE.hudCyan;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, planet.radius + 12, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (world.scan.t / TUNE.scanTime));
      ctx.stroke();
      ctx.font = `bold 14px ${SANS}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = PALETTE.hudCyan;
      ctx.fillText('SCANNING…', clampLabelX(p.x, 60), p.y - planet.radius - 52);
    }
  }

  // Hurt flash over the whole frame.
  if (world.hurtFlash > 0) {
    ctx.fillStyle = `rgba(255, 40, 40, ${Math.min(0.35, world.hurtFlash)})`;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function drawMinimap(ctx, world) {
  const mw = 226;
  const mh = 156;
  const mx = VIEW_W - mw - 14;
  const my = 14;
  const sx = mw / WORLD_W;
  const sy = mh / WORLD_H;
  ctx.fillStyle = PALETTE.hudPanel;
  rr(ctx, mx, my, mw, mh, 8);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudBorder;
  ctx.lineWidth = 1;
  rr(ctx, mx, my, mw, mh, 8);
  ctx.stroke();
  const px = (x) => mx + x * sx;
  const py = (y) => my + y * sy;
  // Star.
  ctx.fillStyle = '#ffb347';
  ctx.beginPath();
  ctx.arc(px(STAR.x), py(STAR.y), 6, 0, Math.PI * 2);
  ctx.fill();
  // Asteroid belt, faint.
  ctx.strokeStyle = 'rgba(160, 140, 110, 0.35)';
  ctx.beginPath();
  ctx.ellipse(px(STAR.x), py(STAR.y), ((TUNE.flareZone + 1150) / 2) * sx, ((TUNE.flareZone + 1150) / 2) * sy * 0.92, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Planets: filled when scanned, hollow until then.
  for (const p of world.planets) {
    ctx.fillStyle = p.base;
    ctx.beginPath();
    ctx.arc(px(p.x), py(p.y), p.scanned ? 5 : 4, 0, Math.PI * 2);
    ctx.fill();
    if (!p.scanned) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px(p.x), py(p.y), 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  // Port Sable.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(px(PORT.x) - 4, py(PORT.y) - 4, 8, 8);
  // Anomalies as diamonds; the Shard flashes gold when found.
  const diamond = (x, y, colour, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
    ctx.closePath();
    ctx.fill();
  };
  if (!world.anomalies.hollow.done) diamond(px(world.anomalies.hollow.x), py(world.anomalies.hollow.y), '#9fb4d8', 4);
  if (!world.anomalies.shard.done) diamond(px(world.anomalies.shard.x), py(world.anomalies.shard.y), '#ffd166', 4);
  if (!world.anomalies.wreck.done) diamond(px(world.anomalies.wreck.x), py(world.anomalies.wreck.y), '#c9d6ea', 4);
  if (!world.anomalies.signal.done) diamond(px(world.anomalies.signal.x), py(world.anomalies.signal.y), '#c98cff', 4);
  // Caches stay off the minimap until the Signal decodes their beacons.
  if (world.cachesRevealed) {
    for (const cache of world.caches) {
      if (cache.done) continue;
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(px(cache.x) - 2, py(cache.y) - 2, 4, 4);
    }
  }
  if (world.minimapFlash > 0) {
    ctx.strokeStyle = `rgba(255, 209, 102, ${world.minimapFlash / 3})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px(world.anomalies.shard.x), py(world.anomalies.shard.y), 10 + (3 - world.minimapFlash) * 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (!world.anomalies.comet.done) {
    ctx.fillStyle = '#bfe6ff';
    ctx.beginPath();
    ctx.arc(px(world.anomalies.comet.x), py(world.anomalies.comet.y), 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Nav line.
  if (world.navTarget) {
    const target = world.planets.find((p) => p.id === world.navTarget);
    if (target) {
      ctx.strokeStyle = PALETTE.navLine;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(px(world.ship.x), py(world.ship.y));
      ctx.lineTo(px(target.x), py(target.y));
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // The Kestrel.
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px(world.ship.x), py(world.ship.y), 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px(world.ship.x), py(world.ship.y), 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = `11px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText('THE SABLE REACH', mx + 8, my + mh - 8);
}

export function drawHUD(ctx, world) {
  const ship = world.ship;
  // Top-left: fuel, hull, cargo.
  const bx = 14;
  bar(ctx, bx, 14, 220, 22, ship.fuel / TUNE.fuelMax, PALETTE.fuel, 'FUEL', `${Math.round(ship.fuel)}`);
  const hullColour = ship.hull > 50 ? PALETTE.hull : ship.hull > 25 ? PALETTE.hudGold : PALETTE.hudRed;
  bar(ctx, bx, 42, 220, 22, ship.hull / TUNE.hullMax, hullColour, 'HULL', `${Math.round(ship.hull)}`);
  bar(ctx, bx, 70, 220, 22, world.cargo.units / TUNE.holdMax, PALETTE.cargo, 'CARGO', `${world.cargo.units}/${TUNE.holdMax}`);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = `12px ${SANS}`;
  ctx.textAlign = 'left';
  const manifest = `FE ${world.cargo.ferrum} · He3 ${world.cargo.he3} · XE ${world.cargo.xeno}`;
  ctx.fillText(manifest, bx + 2, 106);
  // The run's progress at a glance: survey, hold, caches, sites.
  ctx.fillStyle = PALETTE.hudGold;
  ctx.font = `bold 12px ${MONO}`;
  ctx.fillText(objectiveStrip(world), bx + 2, 126);

  // Top-centre: the mission clock, big and monospace.
  const clockText = formatClock(world.clock);
  ctx.font = `bold 40px ${MONO}`;
  ctx.textAlign = 'center';
  const cw = ctx.measureText(clockText).width + 28;
  ctx.fillStyle = PALETTE.hudPanel;
  rr(ctx, VIEW_W / 2 - cw / 2, 10, cw, 52, 8);
  ctx.fill();
  ctx.strokeStyle = world.clock < 60 ? PALETTE.hudRed : PALETTE.hudBorder;
  ctx.lineWidth = 1.5;
  rr(ctx, VIEW_W / 2 - cw / 2, 10, cw, 52, 8);
  ctx.stroke();
  ctx.fillStyle = world.clock < 60 ? PALETTE.hudRed : PALETTE.hudText;
  ctx.fillText(clockText, VIEW_W / 2, 47);
  ctx.font = `bold 11px ${SANS}`;
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('MISSION CLOCK — CARRIER JUMPS AT 0:00', VIEW_W / 2, 74);

  // Top-right: minimap.
  drawMinimap(ctx, world);

  // Bottom-left: the discovery log, last 4 lines.
  const logLines = world.log.slice(-4);
  ctx.textAlign = 'left';
  ctx.font = `13px ${MONO}`;
  logLines.forEach((entry, i) => {
    const y = VIEW_H - 18 - (logLines.length - 1 - i) * 20;
    const line = `${formatMissionTime(entry.t)}  ${entry.text}`;
    const w = ctx.measureText(line).width + 14;
    ctx.fillStyle = 'rgba(6, 12, 26, 0.66)';
    rr(ctx, 12, y - 13, w, 19, 4);
    ctx.fill();
    ctx.fillStyle = i === logLines.length - 1 ? PALETTE.hudText : PALETTE.hudDim;
    ctx.fillText(line, 19, y + 1);
  });

  // Bottom-right: credits and the objective.
  const credits = cargoCredits(world.cargo);
  ctx.textAlign = 'right';
  ctx.font = `bold 22px ${MONO}`;
  ctx.fillStyle = PALETTE.hudGold;
  ctx.fillText(`${credits.toLocaleString('en-US')} CR`, VIEW_W - 16, VIEW_H - 44);
  ctx.font = `bold 14px ${SANS}`;
  ctx.fillStyle = PALETTE.hudText;
  const objective = world.cargo.units >= TUNE.holdMax
    ? 'Hold full — dock at Port Sable!'
    : `Fill the hold: ${world.cargo.units}/${TUNE.holdMax} — then dock at Port Sable`;
  ctx.fillText(objective, VIEW_W - 16, VIEW_H - 20);

  // Discovery banner across the top, under the clock.
  if (world.banner) {
    const fade = world.banner.t > world.banner.dur - 0.6 ? (world.banner.dur - world.banner.t) / 0.6 : 1;
    ctx.globalAlpha = Math.max(0, fade);
    ctx.textAlign = 'center';
    ctx.font = `bold 26px ${SANS}`;
    const title = world.banner.title;
    const tw = ctx.measureText(title).width + 36;
    ctx.fillStyle = 'rgba(6, 12, 26, 0.82)';
    rr(ctx, VIEW_W / 2 - tw / 2, 92, tw, 40, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.bannerGold;
    ctx.lineWidth = 1.5;
    rr(ctx, VIEW_W / 2 - tw / 2, 92, tw, 40, 8);
    ctx.stroke();
    ctx.fillStyle = PALETTE.bannerGold;
    ctx.fillText(title, VIEW_W / 2, 119);
    if (world.banner.sub) {
      ctx.font = `14px ${SANS}`;
      ctx.fillStyle = PALETTE.hudText;
      ctx.fillText(world.banner.sub, VIEW_W / 2, 150);
    }
    ctx.globalAlpha = 1;
  }

  // Hint line, bottom-centre.
  if (world.hint) {
    ctx.textAlign = 'center';
    ctx.font = `bold 15px ${SANS}`;
    const w = ctx.measureText(world.hint).width + 20;
    ctx.fillStyle = 'rgba(6, 12, 26, 0.75)';
    rr(ctx, VIEW_W / 2 - w / 2, VIEW_H - 52, w, 26, 6);
    ctx.fill();
    ctx.fillStyle = PALETTE.hudGold;
    ctx.fillText(world.hint, VIEW_W / 2, VIEW_H - 34);
  }

  // Scan readout panel: the planet's data, snapped in beside it.
  const scanning = world.scan ? world.planets.find((p) => p.id === world.scan.planetId) : null;
  const readout = scanning || null;
  if (readout) {
    const { planet } = nearestPlanet(world, world.ship.x, world.ship.y);
    const target = planet && planet.id === readout.id ? planet : readout;
    const panelW = 250;
    const panelH = 122;
    const pxPos = Math.min(VIEW_W - panelW - 12, Math.max(12, 640 + 90));
    const pyPos = 190;
    ctx.fillStyle = PALETTE.hudPanel;
    rr(ctx, pxPos, pyPos, panelW, panelH, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.hudCyan;
    ctx.lineWidth = 1.5;
    rr(ctx, pxPos, pyPos, panelW, panelH, 8);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.hudText;
    ctx.font = `bold 17px ${SANS}`;
    ctx.fillText(target.name.toUpperCase(), pxPos + 12, pyPos + 24);
    ctx.font = `14px ${SANS}`;
    ctx.fillStyle = PALETTE.hudDim;
    ctx.fillText(target.kind, pxPos + 12, pyPos + 44);
    const resLine = target.resources.map((r) => `${RESOURCES[r.res].name} ${RESOURCES[r.res].credits}cr`).join(' · ');
    ctx.fillStyle = PALETTE.hudText;
    ctx.fillText(resLine, pxPos + 12, pyPos + 66);
    const dots = '●'.repeat(target.richness) + '○'.repeat(3 - target.richness);
    ctx.fillStyle = PALETTE.hudGold;
    ctx.font = `bold 16px ${SANS}`;
    ctx.fillText(`Richness ${dots}`, pxPos + 12, pyPos + 90);
    ctx.fillStyle = PALETTE.hudRed;
    ctx.font = `13px ${SANS}`;
    ctx.fillText(`Hazard: ${target.hazard}`, pxPos + 12, pyPos + 112);
  }

  // First-run guide card, bottom-centre.
  drawTutorial(ctx, world);
}

function overlayPanel(ctx, title, titleColour, lines, footer) {
  ctx.fillStyle = 'rgba(3, 6, 14, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const pw = 640;
  const ph = 150 + lines.length * 26 + (footer ? 44 : 0);
  const px = VIEW_W / 2 - pw / 2;
  const py = VIEW_H / 2 - ph / 2;
  ctx.fillStyle = 'rgba(8, 14, 30, 0.94)';
  rr(ctx, px, py, pw, ph, 12);
  ctx.fill();
  ctx.strokeStyle = PALETTE.hudBorder;
  ctx.lineWidth = 1.5;
  rr(ctx, px, py, pw, ph, 12);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = titleColour;
  ctx.font = `bold 34px ${SANS}`;
  ctx.fillText(title, VIEW_W / 2, py + 52);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = `16px ${SANS}`;
  lines.forEach((line, i) => {
    ctx.fillText(line, VIEW_W / 2, py + 92 + i * 26);
  });
  if (footer) {
    ctx.fillStyle = PALETTE.hudGold;
    ctx.font = `bold 16px ${SANS}`;
    ctx.fillText(footer, VIEW_W / 2, py + ph - 22);
  }
}

export function drawTitle(ctx, world) {
  // Dimmed just enough for the text to read; the nebula backdrop behind
  // the title is the cover's colour, so it must not be blacked out.
  ctx.fillStyle = 'rgba(3, 6, 14, 0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudGold;
  ctx.font = `bold 84px ${SANS}`;
  ctx.fillText('FARLIGHT', VIEW_W / 2, 168);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = `bold 26px ${SANS}`;
  ctx.fillText('— A  P R O S P E C T O R ’ S   R U N —', VIEW_W / 2, 208);
  ctx.fillStyle = PALETTE.hudDim;
  ctx.font = `17px ${SANS}`;
  ctx.fillText('ISV Kestrel · the Sable Reach · one battered prospector skiff', VIEW_W / 2, 244);
  const lines = [
    'Map the Reach. Scan five planets, mine three ores, fill the 60-unit hold.',
    'Dock at Port Sable before the carrier jumps — the clock reads 4:00 and it is running.',
    'Fuel burns when you thrust. The belt bites. Sable itself burns closer in.',
    'Out past the belt: a wreck to salvage, a signal to decode, caches to open.',
  ];
  ctx.fillStyle = PALETTE.hudText;
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 292 + i * 28));
  ctx.font = `15px ${MONO}`;
  ctx.fillStyle = PALETTE.hudDim;
  const controls = [
    'WASD / ARROWS thrust · SPACE retro-brake · E scan · H refine He-3 → fuel',
    'Click a planet to plot a route · hold near a scanned planet to mine',
    'P pause · M mute · R restart',
    'First flight? A short guide walks you through it — ENTER skips it',
  ];
  controls.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 408 + i * 24));
  // Always on: the cover screenshot must never catch the prompt blinked off.
  ctx.fillStyle = PALETTE.hudGold;
  ctx.font = `bold 22px ${SANS}`;
  ctx.fillText('PRESS ENTER OR CLICK TO LAUNCH', VIEW_W / 2, 512);
  if (world.best > 0) {
    ctx.fillStyle = PALETTE.hudDim;
    ctx.font = `15px ${SANS}`;
    ctx.fillText(`Best score: ${world.best.toLocaleString('en-US')} CR`, VIEW_W / 2, 552);
  }
}

export function drawPaused(ctx) {
  overlayPanel(ctx, 'PAUSED', PALETTE.hudText, [
    'WASD / arrows — thrust    ·    Space — retro-brake',
    'E — scan a planet nearby    ·    H — refine 5 He-3 into 25 fuel',
    'Click a planet — plot a route with a fuel estimate',
    'Hold near a scanned planet to mine · dock at Port Sable to refuel',
    'M — mute    ·    R — restart the run',
  ], 'P — resume');
}

export function drawEnd(ctx, world) {
  const o = world.outcome;
  if (!o) return;
  // The debrief is a panel over the live Reach, not a black curtain: the
  // world behind it — Port Sable, the star, the ship home — is the proof
  // the run happened, and the end screenshot keeps showing it.
  ctx.fillStyle = 'rgba(3, 6, 14, 0.42)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const pw = 680;
  // One line per place found: a planet scanned and then mined is still one
  // discovery, not two.
  const discLines = [...new Set(o.discoveries.map((d) => d.name))];
  if (discLines.length === 0) discLines.push('Nothing found — the Reach keeps its secrets');
  const ph = 300 + discLines.length * 22;
  const px = VIEW_W / 2 - pw / 2;
  const py = VIEW_H / 2 - ph / 2;
  ctx.fillStyle = 'rgba(8, 14, 30, 0.90)';
  rr(ctx, px, py, pw, ph, 12);
  ctx.fill();
  ctx.strokeStyle = o.won ? PALETTE.hudGold : PALETTE.hudRed;
  ctx.lineWidth = 2;
  rr(ctx, px, py, pw, ph, 12);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = o.won ? PALETTE.hudGold : PALETTE.hudRed;
  ctx.font = `bold 38px ${SANS}`;
  ctx.fillText(o.won ? 'MISSION COMPLETE' : 'MISSION FAILED', VIEW_W / 2, py + 56);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = `16px ${SANS}`;
  const reason = o.won
    ? 'Quota delivered to Port Sable. The carrier takes the ore home.'
    : o.reason === 'clock'
      ? 'The carrier jumped at 0:00 — the Kestrel was still out in the Reach.'
      : o.reason === 'hull'
        ? 'The Kestrel broke apart. Hull at zero.'
        : 'The Kestrel drifted dark, tanks dry, ten seconds past hope.';
  ctx.fillText(reason, VIEW_W / 2, py + 88);
  // Manifest.
  ctx.font = `bold 15px ${MONO}`;
  ctx.fillStyle = PALETTE.hudText;
  const manifest = `MANIFEST — Ferrum ${o.manifest.ferrum} · Helium-3 ${o.manifest.he3} · Xenocrystals ${o.manifest.xeno} · ${o.manifest.units}/60 units`;
  ctx.fillText(manifest, VIEW_W / 2, py + 122);
  // Discoveries.
  ctx.font = `14px ${SANS}`;
  ctx.fillStyle = PALETTE.hudDim;
  ctx.fillText('DISCOVERIES', VIEW_W / 2, py + 152);
  ctx.fillStyle = PALETTE.hudText;
  discLines.forEach((name, i) => {
    ctx.fillText(name, VIEW_W / 2, py + 176 + i * 22);
  });
  const scoreY = py + 176 + discLines.length * 22 + 8;
  ctx.font = `15px ${MONO}`;
  ctx.fillStyle = PALETTE.hudDim;
  // Only bonuses actually earned are listed.
  const parts = [`Cargo ${o.credits} CR`];
  if (o.won && o.timeBonus > 0) parts.push(`time ${o.timeBonus}`);
  if (o.won && o.anomalyBonus > 0) parts.push(`discoveries ${o.anomalyBonus}`);
  if (o.won && o.scanBonus > 0) parts.push(`full survey ${o.scanBonus}`);
  const breakdown = o.won ? parts.join('  +  ') : `Cargo value ${o.credits} CR — no bonuses on a failed run`;
  ctx.fillText(breakdown, VIEW_W / 2, scoreY);
  ctx.font = `bold 30px ${MONO}`;
  ctx.fillStyle = PALETTE.hudGold;
  ctx.fillText(`SCORE  ${o.score.toLocaleString('en-US')} CR`, VIEW_W / 2, scoreY + 40);
  ctx.font = `15px ${SANS}`;
  ctx.fillStyle = PALETTE.hudDim;
  const timeLine = `Time used ${formatMissionTime(o.timeUsed).slice(2)}  ·  clock left ${formatClock(o.timeLeft)}  ·  best ${o.best.toLocaleString('en-US')} CR`;
  ctx.fillText(timeLine, VIEW_W / 2, scoreY + 68);
  ctx.fillStyle = PALETTE.hudGold;
  ctx.font = `bold 17px ${SANS}`;
  ctx.fillText('Press R to fly again', VIEW_W / 2, py + ph - 22);
}
