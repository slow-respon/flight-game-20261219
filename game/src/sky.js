// Senja Sky Courier — shared math, seeded randomness and the sunset palette.
// Everything in the game is drawn with plain canvas vector shapes: no images,
// no fonts, no libraries, so it plays offline from its own files.

export const TAU = Math.PI * 2;

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function smooth(a, b, t) { const u = clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }
export function wrapAngle(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
export function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }

// Deterministic PRNG (mulberry32) so ?seed= screenshots and routes repeat exactly.
export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Small value-noise field used for island silhouettes and sea sparkle.
export function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(z | 0, 668265263) + Math.imul(seed | 0, 974634211);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// The golden-hour palette. Sky stops run zenith -> horizon; terrain stops run
// shoreline sand -> jungle -> dry grass -> volcanic rock -> pale summit.
export const PAL = {
  sky: ['#241243', '#4a2568', '#8c3a6d', '#d95d5f', '#f79c4e', '#ffd98a'],
  sunCore: '#fff3c4',
  sunGlow: 'rgba(255,176,84,',
  seaDeep: '#173a5e',
  seaMid: '#1d5a74',
  seaLit: '#e8845a',
  sand: '#f2cf9a',
  jungle: '#2e7d52',
  jungleDark: '#1d5c3d',
  grass: '#7fae4e',
  rock: '#6e5648',
  summit: '#cbb8a4',
  crater: '#3a2c33',
  lava: '#ff7a33',
  cream: '#fff4e0',
  teal: '#0f7d84',
  orange: '#f2762e',
  ink: '#241a33',
  panel: '#1b1626',
  amber: '#ffb84d',
  gold: '#ffd166',
  ringNext: '#ffd166',
  ringTodo: '#39d5c0',
  ringDone: '#7be382',
};

export function mixHex(a, b, t) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  const c = pa.map((v, i) => Math.round(lerp(v, pb[i], clamp(t, 0, 1))));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

// Terrain colour by normalised height, warmed on the sun side, cooled in shade.
export function terrainColour(t, sunSide, volcano) {
  let base;
  if (t < 0.13) base = mixHex(PAL.sand, PAL.jungle, t / 0.13);
  else if (t < 0.45) base = mixHex(PAL.jungle, PAL.grass, (t - 0.13) / 0.32);
  else if (t < 0.78) base = mixHex(PAL.grass, PAL.rock, (t - 0.45) / 0.33);
  else base = mixHex(PAL.rock, volcano ? PAL.crater : PAL.summit, (t - 0.78) / 0.22);
  const warm = clamp(sunSide, -1, 1);
  if (warm > 0) return shade(base, 1 + warm * 0.22, warm * 14, warm * 2, -warm * 10);
  return shade(base, 1 + warm * 0.30, warm * 4, warm * 2, -warm * 16);
}

export function shade(rgb, mul, dr, dg, db) {
  const m = /rgb\((\d+),(\d+),(\d+)\)/.exec(rgb);
  if (!m) return rgb;
  const c = [1, 2, 3].map((i) => clamp(Math.round(+m[i] * mul + [dr, dg, db][i - 1]), 0, 255));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

export const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
export const FONT_DISPLAY = '"Avenir Next", "Segoe UI", system-ui, sans-serif';

export function compassName(deg) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(((deg % 360) + 360) % 360 / 45) % 8];
}

export function fmtClock(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
