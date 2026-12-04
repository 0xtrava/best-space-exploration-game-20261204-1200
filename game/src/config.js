// FARLIGHT — A Prospector's Run
// config.js — every tuning number, colour and system definition in one place.
// The world, the renderer and the screenshot staging all read from here, so a
// balance change is a one-line edit and the whole game follows it.

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const WORLD_W = 3600;
export const WORLD_H = 2600;

export const TUNE = {
  // Ship flight
  accel: 260, // px/s^2 at full thrust
  maxSpeed: 320, // px/s
  drag: 0.015, // near-zero; space barely slows you
  brakeAccel: 420, // retro-brake (Space)
  shipRadius: 13,
  // Fuel
  fuelMax: 100,
  fuelBurn: 3.5, // per second at full thrust
  fuelDocked: 100, // refuel to full at Port Sable
  reserveFuel: 10, // one-time emergency reserve
  adriftLimit: 10, // seconds adrift on an empty tank before the run ends
  // Hull and hazards
  hullMax: 100,
  asteroidDamage: 12,
  flareDrain: 4, // hull per second inside the flare zone
  flareZone: 300, // radius around Sable that burns
  flareWarn: 5, // seconds of warning before a flare
  flareActive: 8, // seconds a flare lasts
  flareEvery: 52, // seconds between flares
  starRadius: 92,
  starGravity: 3200000, // pull = G / dist^2, capped near the star
  starTouchDamage: 20,
  // Mission clock — 4:00. The optimal route takes ~85 s, so a 6:00 window
  // left the clock as decoration; 4:00 pressures route choices (detours to
  // the wreck, the Signal and the caches now cost real time) while a clean
  // run still finishes with room to spare. Playtested, not just cut.
  clockStart: 240, // 4:00 mission window
  // Scan and mining
  scanRange: 250, // scan from within planet radius + this
  scanTime: 1.5, // seconds a scan takes
  mineCycle: 1.2, // seconds per unit at richness 1 (divided by richness)
  mineRange: 78, // mine from within planet radius + this
  holdMax: 60, // cargo units for the quota
  // Refining and docking
  refineHe3: 5, // He-3 units consumed
  refineFuel: 25, // fuel gained
  refineTime: 4, // seconds
  dockRange: 110, // distance from Port Sable that counts as docked
  dockTime: 3, // seconds to refuel at the dock
  dockSpeed: 70, // must be slower than this to dock
  // Scoring
  creditFerrum: 10,
  creditHe3: 30,
  creditXeno: 50,
  timeBonusPerSec: 2,
  anomalyBonus: 50,
  allScannedBonus: 150,
};

export const RESOURCES = {
  ferrum: { name: 'Ferrum', short: 'FE', credits: 10, colour: '#e07840' },
  he3: { name: 'Helium-3', short: 'He3', credits: 30, colour: '#7fd4ff' },
  xeno: { name: 'Xenocrystals', short: 'XE', credits: 50, colour: '#c98cff' },
};

// The Sable Reach, inner to outer. Positions are seeded once per run so the
// same seed always lays the system out the same way.
export const STAR = { name: 'Sable', x: 1800, y: 1300 };

export const PORT = {
  name: 'Port Sable',
  x: 700,
  y: 1300,
  radius: 46,
};

export const PLANET_DEFS = [
  {
    id: 'tarn', name: 'Tarn', kind: 'rocky',
    x: 1150, y: 800, radius: 52,
    resources: [{ res: 'ferrum', weight: 1 }],
    richness: 1, hazard: 'Dust storms',
    base: '#b06a3b', dark: '#7a4423', light: '#d99a63',
  },
  {
    id: 'vessa', name: 'Vessa', kind: 'ocean',
    x: 1250, y: 1900, radius: 62,
    resources: [{ res: 'ferrum', weight: 0.6 }, { res: 'he3', weight: 0.4 }],
    richness: 2, hazard: 'Rough seas',
    base: '#2e6fb0', dark: '#1b4a7d', light: '#6fb7e8',
  },
  {
    id: 'koru', name: 'Koru', kind: 'desert',
    x: 2350, y: 800, radius: 56,
    resources: [{ res: 'ferrum', weight: 1 }],
    richness: 1, hazard: 'Sand squalls',
    base: '#c99a4a', dark: '#8f6a2c', light: '#ecd08a',
  },
  {
    id: 'ilyra', name: 'Ilyra', kind: 'moon',
    x: 2880, y: 1380, radius: 44,
    resources: [{ res: 'he3', weight: 1 }],
    richness: 2, hazard: 'Cryo geysers',
    base: '#9aa7b8', dark: '#5f6d80', light: '#d3dde8',
    moonOf: { name: 'Gas giant Orrun', x: 2680, y: 1560, radius: 96 },
  },
  {
    id: 'ostran', name: 'Ostran', kind: 'ice',
    x: 3200, y: 550, radius: 66,
    resources: [{ res: 'xeno', weight: 1 }],
    richness: 3, hazard: 'Shard ice',
    base: '#a8d8e8', dark: '#5f9db5', light: '#eaf7ff',
  },
];

export const ANOMALY_DEFS = {
  hollow: {
    id: 'hollow', name: 'the Hollow', kind: 'derelict',
    x: 800, y: 2050, radius: 34,
    blurb: 'Derelict freighter — salvage: +25 hull, +15 fuel',
  },
  shard: {
    id: 'shard', name: 'the Shard', kind: 'artifact',
    x: 3150, y: 2050, radius: 30,
    blurb: 'Alien artifact — reveals every planet’s richness',
  },
  comet: {
    id: 'comet', name: 'Comet Halvek', kind: 'comet',
    blurb: 'Moving cache — +6 cargo units on the fly',
    orbitA: 1500, orbitB: 920, period: 95,
  },
  wreck: {
    id: 'wreck', name: 'the Wreck of the Meridian', kind: 'derelict',
    x: 2700, y: 380, radius: 34,
    blurb: 'Derelict station — salvage: +15 hull, +30 fuel',
  },
  signal: {
    id: 'signal', name: 'the Signal', kind: 'signal',
    x: 3400, y: 2100, radius: 30,
    blurb: 'Repeating signal — decodes the cache beacons',
  },
};

// Supply caches: small floating crates in the outer Reach, each worth
// +3 cargo units on the fly. They are hidden on the minimap until the
// Signal is decoded — finding the Signal changes what the map shows.
export const CACHE_DEFS = [
  { id: 'cache-a', name: 'Supply cache', x: 2400, y: 1950, res: ['ferrum', 'ferrum', 'he3'], radius: 26 },
  { id: 'cache-b', name: 'Supply cache', x: 3050, y: 1100, res: ['ferrum', 'he3', 'he3'], radius: 26 },
  { id: 'cache-c', name: 'Supply cache', x: 3400, y: 900, res: ['he3', 'xeno', 'xeno'], radius: 26 },
];

// The asteroid belt sits between the inner planets and the outer ones.
export const BELT = { inner: 1050, outer: 1400, count: 46 };

export const PALETTE = {
  spaceTop: '#04060f',
  spaceBottom: '#0a1024',
  starCore: '#fff3c4',
  starMid: '#ffb347',
  starEdge: '#ff5e3a',
  hudPanel: 'rgba(6, 12, 26, 0.72)',
  hudBorder: 'rgba(140, 190, 255, 0.35)',
  hudText: '#dfe9ff',
  hudDim: '#8fa3c8',
  hudGold: '#ffd166',
  hudGreen: '#7ee787',
  hudRed: '#ff6b6b',
  hudCyan: '#7fd4ff',
  fuel: '#ffb347',
  hull: '#7ee787',
  cargo: '#c98cff',
  navLine: 'rgba(255, 209, 102, 0.85)',
  scanRing: 'rgba(127, 212, 255, 0.9)',
  bannerGold: '#ffd166',
};
