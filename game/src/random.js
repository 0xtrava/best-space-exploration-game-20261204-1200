// FARLIGHT — A Prospector's Run
// random.js — mulberry32, a small seeded generator. One seed lays out the
// whole system (starfield, asteroids, planet surface marks) the same way
// every time, so a screenshot staged from a seed repeats exactly.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pick one entry from a weighted list [{res, weight}, ...] with a seeded roll.
export function pickWeighted(rng, entries) {
  let total = 0;
  for (const e of entries) total += e.weight;
  let roll = rng() * total;
  for (const e of entries) {
    roll -= e.weight;
    if (roll <= 0) return e.res;
  }
  return entries[entries.length - 1].res;
}

// A value in [min, max) from a seeded roll.
export function range(rng, min, max) {
  return min + rng() * (max - min);
}
