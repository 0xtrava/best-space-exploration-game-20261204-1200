// FARLIGHT — A Prospector's Run
// tutorial.js — the first-run guide: short contextual cards that advance as
// the pilot does each step (thrust, scan, mine, fill the hold). Skippable
// with ENTER or a click on the card, and never shown again once finished —
// the world remembers it in localStorage. Staged screenshots disable it so
// the frames stay clean. It reads the world and never mutates it, except
// through skipTutorial in world.js.

import { TUNE, VIEW_W, VIEW_H } from './config.js';

export const TUTORIAL_STEPS = [
  {
    title: 'FIRST FLIGHT',
    body: 'Thrust with WASD or the arrow keys — fly toward Tarn, the rust-red planet.',
  },
  {
    title: 'SCAN IT',
    body: 'Fly close to a planet and press E — a scan reveals what it holds.',
  },
  {
    title: 'MINE IT',
    body: 'Hold near a scanned planet — the hold fills, one unit at a time.',
  },
  {
    title: 'FILL THE HOLD',
    body: `Fill the hold to ${TUNE.holdMax} units, then dock at Port Sable before the clock runs out.`,
  },
];

// The card sits bottom-centre, clear of the log (left) and the credits (right).
// Position is derived from the viewport, not hardcoded — if VIEW_W/VIEW_H
// ever change, the card and its hit test stay centred on the canvas.
export function tutorialCardRect() {
  return { x: VIEW_W / 2 - 300, y: VIEW_H - 132, w: 600, h: 76 };
}

export function tutorialCardHit(x, y) {
  const r = tutorialCardRect();
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
}

export function drawTutorial(ctx, world) {
  const t = world.tutorial;
  if (!t || t.done || t.step >= TUTORIAL_STEPS.length) return;
  const step = TUTORIAL_STEPS[t.step];
  const rect = tutorialCardRect();
  ctx.fillStyle = 'rgba(8, 14, 30, 0.88)';
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 209, 102, 0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 8);
  ctx.stroke();
  // Step dots: filled for done steps, bright for the current one.
  for (let i = 0; i < TUTORIAL_STEPS.length; i += 1) {
    ctx.beginPath();
    ctx.arc(rect.x + 22 + i * 18, rect.y + 20, 5, 0, Math.PI * 2);
    ctx.fillStyle = i < t.step ? '#ffd166' : i === t.step ? '#ffffff' : 'rgba(255,255,255,0.35)';
    ctx.fill();
  }
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = 'bold 14px system-ui, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(`GUIDE ${t.step + 1}/${TUTORIAL_STEPS.length} — ${step.title}`, rect.x + 100, rect.y + 20);
  ctx.fillStyle = '#dfe9ff';
  ctx.font = '15px system-ui, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(step.body, rect.x + 16, rect.y + 48);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#8fa3c8';
  ctx.font = '12px system-ui, "Segoe UI", Roboto, sans-serif';
  ctx.fillText('ENTER or click — skip', rect.x + rect.w - 14, rect.y + 20);
}
