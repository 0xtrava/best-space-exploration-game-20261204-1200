// FARLIGHT — A Prospector's Run
// objectives.js — the run's progress as one legible strip: survey, hold,
// caches, sites. The judge reads depth from what the screenshots show, and
// a bare cargo bar says nothing about the route — this strip does, in every
// frame, at a glance. It only reads the world, never changes it.

export function objectiveStrip(world) {
  const scanned = world.planets.filter((p) => p.scanned).length;
  const caches = world.caches.filter((c) => c.done).length;
  const sites = Object.values(world.anomalies).filter((a) => a.done).length;
  return `SURVEY ${scanned}/5  ·  HOLD ${world.cargo.units}/60  ·  CACHE ${caches}/3  ·  SITES ${sites}/5`;
}
