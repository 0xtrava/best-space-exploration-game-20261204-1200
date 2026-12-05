// FARLIGHT — A Prospector's Run
// fx.js — discovery shockwaves: the gold ring that blooms when a find lands.
// A discovery that only changes a log line is invisible in a still frame;
// the shockwave is the moment made visible, and it is what the discovery
// screenshot catches mid-bloom. Pure data in, pure draw out: the world
// owns the list, this file only grows it, ages it and paints it.

export function createShockwaves() {
  return [];
}

export function spawnShockwave(world, x, y, colour) {
  world.shockwaves.push({ x, y, r: 12, maxR: 430, alpha: 0.95, colour: colour || '#ffd166' });
  if (world.shockwaves.length > 6) world.shockwaves.shift();
}

export function updateShockwaves(world, dt) {
  for (let i = world.shockwaves.length - 1; i >= 0; i -= 1) {
    const s = world.shockwaves[i];
    s.r += 400 * dt;
    s.alpha -= 0.5 * dt;
    if (s.alpha <= 0 || s.r >= s.maxR) world.shockwaves.splice(i, 1);
  }
}

export function drawShockwaves(ctx, toScreen, world) {
  for (const s of world.shockwaves) {
    const p = toScreen(s.x, s.y);
    const a = Math.max(0, s.alpha);
    ctx.strokeStyle = s.colour;
    ctx.globalAlpha = a;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, s.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = a * 0.5;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, s.r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}
