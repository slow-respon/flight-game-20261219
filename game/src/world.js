// The archipelago: a ring of volcanic islands in a sunset sea, the courier
// route of eight sky-rings threaded between them, and the home runway island
// where every delivery ends. Generated from the seed, identical every load.

import { makeRng, hash2, clamp, lerp, TAU } from './sky.js';

export const WORLD_R = 5200;          // playable radius, metres
export const RING_R = 30;             // sky-ring radius, metres

// Island profile: radius factor and height factor per terrace level.
export const PROFILE_R = [1.0, 0.78, 0.56, 0.36, 0.18, 0.03];
export const PROFILE_Y = [0.0, 0.16, 0.42, 0.68, 0.88, 1.0];

function makeIsland(rng, x, z, radius, height, volcano, name) {
  const seg = 16;
  const wobble = [];
  for (let i = 0; i < seg; i++) wobble.push(0.82 + rng() * 0.36);
  const palms = [];
  const palmCount = Math.round(radius / 26);
  for (let i = 0; i < palmCount; i++) {
    const a = rng() * TAU, rr = radius * (0.55 + rng() * 0.38);
    palms.push({ x: x + Math.sin(a) * rr, z: z + Math.cos(a) * rr, s: 0.7 + rng() * 0.7, lean: rng() * TAU });
  }
  return { x, z, radius, height, volcano, name, seg, wobble, palms, seed: Math.floor(rng() * 1e9) };
}

export function islandHeightAt(isl, x, z) {
  const d = Math.hypot(x - isl.x, z - isl.z) / isl.radius;
  if (d >= 1) return 0;
  for (let i = 0; i < PROFILE_R.length - 1; i++) {
    if (d <= PROFILE_R[i] && d >= PROFILE_R[i + 1]) {
      const t = (PROFILE_R[i] - d) / (PROFILE_R[i] - PROFILE_R[i + 1]);
      return isl.height * lerp(PROFILE_Y[i], PROFILE_Y[i + 1], t);
    }
  }
  return isl.height;
}

export function buildWorld(seed) {
  const rng = makeRng(seed * 7919 + 17);
  const islands = [];

  // The great volcano, north-west of the route, smoking over the whole map.
  islands.push(makeIsland(rng, -1500, 1900, 980, 560, true, 'Gunung Senja'));
  islands.push(makeIsland(rng, 1750, 1500, 720, 380, true, 'Api Kecil'));
  islands.push(makeIsland(rng, -2300, -300, 640, 300, false, 'Pulau Kura'));
  islands.push(makeIsland(rng, 2400, -900, 700, 330, false, 'Pulau Ombak'));
  islands.push(makeIsland(rng, 300, 3100, 620, 270, false, 'Pulau Jauh'));
  islands.push(makeIsland(rng, -700, -2600, 680, 300, false, 'Pulau Selatan'));
  islands.push(makeIsland(rng, 2900, 700, 460, 210, false, 'Karang Timur'));
  islands.push(makeIsland(rng, -3100, 900, 520, 240, false, 'Karang Barat'));

  // Scattered islets fill the sea lanes between the big islands.
  for (let i = 0; i < 16; i++) {
    const a = rng() * TAU, d = 900 + rng() * 3300;
    const x = Math.sin(a) * d, z = Math.cos(a) * d;
    if (islands.some((o) => Math.hypot(o.x - x, o.z - z) < o.radius + 420)) continue;
    islands.push(makeIsland(rng, x, z, 190 + rng() * 300, 60 + rng() * 150, false, ''));
  }

  // Home field: a long, low island south-east, flattened for the runway.
  const runway = { x: 1150, z: -1750, heading: 0.62, length: 580, width: 56, y: 12.5 };
  const home = makeIsland(rng, runway.x, runway.z, 660, 10, false, 'Lapangan Senja');
  home.flat = true;
  islands.push(home);

  // The courier route: eight rings in a great clockwise sweep of the islands,
  // climbing over the volcano shoulder and diving back toward home field.
  const route = [
    { x: -350, z: -1250, y: 190 },
    { x: -1250, z: -350, y: 260 },
    { x: -1650, z: 750, y: 380 },
    { x: -950, z: 1750, y: 520 },
    { x: 350, z: 2250, y: 460 },
    { x: 1450, z: 1650, y: 400 },
    { x: 2050, z: 350, y: 300 },
    { x: 1750, z: -950, y: 220 },
  ];
  const rings = route.map((p, i) => {
    const prev = i === 0 ? { x: 500, z: -2050 } : route[i - 1];
    const next = i === route.length - 1 ? { x: runway.x, z: runway.z } : route[i + 1];
    return {
      ...p, r: RING_R, index: i, done: false,
      heading: Math.atan2(next.x - prev.x, next.z - prev.z),
    };
  });

  // Clouds drift in a slab over the islands; boats and a lighthouse dress the sea.
  const clouds = [];
  for (let i = 0; i < 70; i++) {
    clouds.push({
      x: (rng() - 0.5) * 9000, z: (rng() - 0.5) * 9000,
      y: 520 + rng() * 340, s: 90 + rng() * 210, seed: rng() * 100,
    });
  }
  const boats = [];
  for (let i = 0; i < 9; i++) {
    boats.push({
      x: (rng() - 0.5) * 5200, z: (rng() - 0.5) * 5200,
      heading: rng() * TAU, speed: 3 + rng() * 4,
    });
  }
  const lighthouse = { x: -620, z: -1980, y: 0 };
  const lhIsle = makeIsland(rng, lighthouse.x, lighthouse.z, 150, 34, false, 'Mercusuar');
  islands.push(lhIsle);
  lighthouse.y = 34;

  return { seed, islands, rings, runway, clouds, boats, lighthouse };
}

export function terrainHeight(world, x, z) {
  let h = 0;
  for (const isl of world.islands) {
    if (Math.abs(x - isl.x) > isl.radius || Math.abs(z - isl.z) > isl.radius) continue;
    h = Math.max(h, islandHeightAt(isl, x, z));
  }
  return h;
}

// Is the point over the runway strip? Returns along/across in metres, or null.
export function runwayLocal(runway, x, z) {
  const dx = x - runway.x, dz = z - runway.z;
  const s = Math.sin(runway.heading), c = Math.cos(runway.heading);
  const along = dx * s + dz * c;
  const across = dx * c - dz * s;
  if (Math.abs(along) > runway.length / 2 + 60 || Math.abs(across) > runway.width) return null;
  return { along, across };
}

// Sea sparkle: deterministic glints on a coarse grid, denser toward the sun.
export function sparkleAt(gx, gz, seed) {
  return hash2(gx, gz, seed ^ 0x5eed);
}

export function ringScore(distance) {
  // Dead centre pays 500, the rim still pays 150.
  return Math.round(150 + 350 * clamp(1 - distance / RING_R, 0, 1));
}
