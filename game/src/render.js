// The renderer: a hand-rolled perspective camera over the archipelago.
// Islands are terraced cone meshes shaded toward the setting sun, the sea is
// a projected grid with sun glints, rings glow, and the little mail plane is
// drawn as layered vector shapes in chase view (or hidden in cockpit view).

import { PAL, clamp, lerp, mixHex, terrainColour, hash2, TAU } from './sky.js';
import { PROFILE_R, PROFILE_Y, sparkleAt } from './world.js';

export const SUN = { heading: -2.25, elevation: 0.16 }; // low in the west

export class Camera {
  constructor(w, h) { this.w = w; this.h = h; this.f = h * 1.12; }
  place(plane, cockpit) {
    const back = cockpit ? 0 : 34;
    const up = cockpit ? 1.6 : 9;
    const sh = Math.sin(plane.heading), ch = Math.cos(plane.heading);
    this.x = plane.x - sh * back;
    this.y = plane.y + up - Math.sin(plane.pitch) * back * 0.55;
    this.z = plane.z - ch * back;
    const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
    this.fwd = [sh * cp, sp, ch * cp];
    this.right = [ch, 0, -sh];
    // Camera up is fwd x right, so terrain summits point at the sky.
    this.upv = [
      this.fwd[1] * this.right[2] - this.fwd[2] * this.right[1],
      this.fwd[2] * this.right[0] - this.fwd[0] * this.right[2],
      this.fwd[0] * this.right[1] - this.fwd[1] * this.right[0],
    ];
    this.roll = -plane.bank * 0.72;
    this.heading = plane.heading;
    this.pitch = plane.pitch;
  }
  // Project a world point; returns [sx, sy, depth] or null when behind.
  project(x, y, z) {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z;
    const cz = dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2];
    if (cz < 2) return null;
    let cx = dx * this.right[0] + dy * this.right[1] + dz * this.right[2];
    let cy = dx * this.upv[0] + dy * this.upv[1] + dz * this.upv[2];
    const cr = Math.cos(this.roll), sr = Math.sin(this.roll);
    const rx = cx * cr - cy * sr, ry = cx * sr + cy * cr;
    cx = rx; cy = ry;
    return [this.w / 2 + (cx / cz) * this.f, this.h / 2 - (cy / cz) * this.f, cz];
  }
  horizonY() {
    // Screen y of a far point at eye level straight ahead.
    const p = this.project(
      this.x + Math.sin(this.heading) * 8000, this.y,
      this.z + Math.cos(this.heading) * 8000);
    return p ? p[1] : this.h / 2;
  }
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

export function drawSky(ctx, cam, t) {
  const { w, h } = cam;
  const horizon = clamp(cam.horizonY(), -h * 0.4, h * 1.2);
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizon, 1));
  const stops = [0, 0.34, 0.55, 0.72, 0.88, 1];
  PAL.sky.forEach((c, i) => grad.addColorStop(stops[i], c));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Stars prick through the zenith where the sunset has already left.
  for (let i = 0; i < 90; i++) {
    const sx = hash2(i, 7, 99) * w;
    const sy = hash2(i, 13, 99) * h * 0.30;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.7 + i * 1.7));
    ctx.fillStyle = `rgba(255,244,220,${0.5 * tw * (1 - sy / (h * 0.34))})`;
    ctx.fillRect(sx, sy, 1.6, 1.6);
  }

  // The sun: a great disc sinking toward the sea, halo first, core last.
  const sunX = cam.x + Math.sin(SUN.heading) * 9000;
  const sunZ = cam.z + Math.cos(SUN.heading) * 9000;
  const sunY = cam.y + Math.tan(SUN.elevation) * 9000;
  const sp = cam.project(sunX, sunY, sunZ);
  if (sp) {
    const r = cam.f * 0.085;
    for (let i = 5; i >= 1; i--) {
      ctx.beginPath();
      ctx.arc(sp[0], sp[1], r * (1 + i * 0.85), 0, TAU);
      ctx.fillStyle = `${PAL.sunGlow}${0.05 + (5 - i) * 0.028})`;
      ctx.fill();
    }
    const core = ctx.createRadialGradient(sp[0], sp[1], r * 0.1, sp[0], sp[1], r);
    core.addColorStop(0, '#fffbe8');
    core.addColorStop(0.75, PAL.sunCore);
    core.addColorStop(1, '#ffb84d');
    ctx.beginPath(); ctx.arc(sp[0], sp[1], r, 0, TAU);
    ctx.fillStyle = core; ctx.fill();
  }
  return horizon;
}

export function drawSea(ctx, cam, world, t, horizon) {
  const { w, h } = cam;
  const grad = ctx.createLinearGradient(0, Math.max(horizon, 0), 0, h);
  grad.addColorStop(0, '#c96a52');
  grad.addColorStop(0.12, '#7c4a63');
  grad.addColorStop(0.38, PAL.seaMid);
  grad.addColorStop(1, PAL.seaDeep);
  ctx.fillStyle = grad;
  ctx.fillRect(0, Math.max(horizon, 0), w, h);

  // Projected swell grid around the camera, fading with distance.
  const step = 220, range = 7;
  const gx0 = Math.round(cam.x / step), gz0 = Math.round(cam.z / step);
  ctx.lineWidth = 1;
  for (let i = -range; i <= range; i++) {
    for (const axis of [0, 1]) {
      ctx.beginPath();
      let pen = false;
      for (let j = -range; j <= range; j++) {
        const wx = axis === 0 ? (gx0 + i) * step : (gx0 + j) * step;
        const wz = axis === 0 ? (gz0 + j) * step : (gz0 + i) * step;
        const p = cam.project(wx, 0, wz);
        if (!p || p[0] < -w || p[0] > w * 2 || p[1] > h + 60) { pen = false; continue; }
        if (!pen) { ctx.moveTo(p[0], p[1]); pen = true; } else ctx.lineTo(p[0], p[1]);
      }
      ctx.strokeStyle = 'rgba(255,190,140,0.10)';
      ctx.stroke();
    }
  }

  // Sun glints: short bright dashes on grid cells that hash lucky, twinkling.
  for (let i = -range; i <= range; i++) {
    for (let j = -range; j <= range; j++) {
      const gx = gx0 + i, gz = gz0 + j;
      const luck = sparkleAt(gx, gz, world.seed);
      if (luck < 0.72) continue;
      const wx = gx * step + (luck - 0.72) * 500;
      const wz = gz * step + (sparkleAt(gz, gx, world.seed) - 0.5) * 160;
      const p = cam.project(wx, 0, wz);
      if (!p || p[2] > 4200) continue;
      const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 2.2 + luck * 40));
      const len = clamp(cam.f * 14 / p[2], 2, 26);
      ctx.strokeStyle = `rgba(255,205,140,${0.5 * tw * (1 - p[2] / 4200)})`;
      ctx.lineWidth = clamp(cam.f * 0.5 / p[2], 0.6, 2.4);
      ctx.beginPath();
      ctx.moveTo(p[0] - len / 2, p[1]);
      ctx.lineTo(p[0] + len / 2, p[1]);
      ctx.stroke();
    }
  }
}

export function drawIslands(ctx, cam, world, t) {
  const faces = [];
  for (const isl of world.islands) {
    const dc = Math.hypot(isl.x - cam.x, isl.z - cam.z);
    if (dc > 9500) continue;
    // Foam collar where the island meets the sea.
    const foam = [];
    let foamOk = true;
    for (let i = 0; i < isl.seg; i++) {
      const a = (i / isl.seg) * TAU;
      const rr = isl.radius * isl.wobble[i] * 1.06;
      const p = cam.project(isl.x + Math.sin(a) * rr, 0.6, isl.z + Math.cos(a) * rr);
      if (!p) { foamOk = false; break; }
      foam.push(p);
    }
    if (foamOk && dc < 7000) {
      ctx.beginPath();
      foam.forEach((p, i) => i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
      ctx.closePath();
      ctx.strokeStyle = `rgba(255,240,220,${0.35 + 0.2 * Math.sin(t * 1.6 + isl.seed % 7)})`;
      ctx.lineWidth = clamp(cam.f * 3 / dc, 1, 5);
      ctx.stroke();
    }
    for (let lvl = 0; lvl < PROFILE_R.length - 1; lvl++) {
      for (let i = 0; i < isl.seg; i++) {
        const j = (i + 1) % isl.seg;
        const a0 = (i / isl.seg) * TAU, a1 = (j / isl.seg) * TAU;
        const pts3 = [
          [a0, isl.wobble[i], lvl], [a1, isl.wobble[j], lvl],
          [a1, isl.wobble[j], lvl + 1], [a0, isl.wobble[i], lvl + 1],
        ].map(([a, wob, l]) => {
          const rr = isl.radius * PROFILE_R[l] * (l === PROFILE_R.length - 1 ? 1 : wob);
          return [isl.x + Math.sin(a) * rr, isl.height * PROFILE_Y[l], isl.z + Math.cos(a) * rr];
        });
        const proj = pts3.map((p) => cam.project(p[0], p[1], p[2]));
        if (proj.some((p) => !p)) continue;
        const depth = proj.reduce((s, p) => s + p[2], 0) / 4;
        if (depth > 9500) continue;
        const midA = (a0 + a1) / 2;
        const sunSide = Math.cos(midA - SUN.heading);
        const hNorm = (PROFILE_Y[lvl] + PROFILE_Y[lvl + 1]) / 2;
        let colour = terrainColour(hNorm, sunSide, isl.volcano);
        if (isl.flat && lvl >= 2) colour = mixHex('#8fae5a', '#c9b078', hNorm);
        faces.push({ proj, depth, colour, isl, lvl, midA });
      }
    }
  }
  faces.sort((a, b) => b.depth - a.depth);
  for (const f of faces) {
    poly(ctx, f.proj, f.colour);
    // Lava seams glow on the great volcano's upper terraces.
    if (f.isl.volcano && f.lvl >= 3 && hash2(f.isl.seed, Math.round(f.midA * 10), f.lvl) > 0.55) {
      ctx.beginPath();
      ctx.moveTo((f.proj[0][0] + f.proj[1][0]) / 2, (f.proj[0][1] + f.proj[1][1]) / 2);
      ctx.lineTo((f.proj[2][0] + f.proj[3][0]) / 2, (f.proj[2][1] + f.proj[3][1]) / 2);
      ctx.strokeStyle = 'rgba(255,122,51,0.75)';
      ctx.lineWidth = clamp(cam.f * 2.2 / f.depth, 0.7, 4);
      ctx.stroke();
    }
  }
  drawPalms(ctx, cam, world);
}

function drawPalms(ctx, cam, world) {
  ctx.lineCap = 'round';
  for (const isl of world.islands) {
    if (Math.hypot(isl.x - cam.x, isl.z - cam.z) > 2600) continue;
    for (const palm of isl.palms) {
      const ground = isl.flat ? 12 : 8 + palm.s * 10;
      const base = cam.project(palm.x, ground, palm.z);
      if (!base || base[2] > 2600) continue;
      const s = clamp(cam.f * 13 * palm.s / base[2], 1.5, 30);
      if (s < 3) continue;
      const leanX = Math.sin(palm.lean) * s * 0.35;
      ctx.strokeStyle = '#5d4630';
      ctx.lineWidth = Math.max(1, s * 0.09);
      ctx.beginPath();
      ctx.moveTo(base[0], base[1]);
      ctx.quadraticCurveTo(base[0] + leanX * 0.4, base[1] - s * 0.6, base[0] + leanX, base[1] - s);
      ctx.stroke();
      ctx.strokeStyle = '#2e7d52';
      ctx.lineWidth = Math.max(1, s * 0.07);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU + palm.lean;
        ctx.beginPath();
        ctx.moveTo(base[0] + leanX, base[1] - s);
        ctx.quadraticCurveTo(
          base[0] + leanX + Math.cos(a) * s * 0.5, base[1] - s - Math.abs(Math.sin(a)) * s * 0.28,
          base[0] + leanX + Math.cos(a) * s * 0.78, base[1] - s + s * 0.16);
        ctx.stroke();
      }
    }
  }
}

export function drawClouds(ctx, cam, world, t) {
  const sorted = world.clouds
    .map((c) => {
      // Wrap clouds around the camera so the sky never empties.
      let x = c.x, z = c.z;
      const span = 9000;
      x = cam.x + (((x - cam.x) % span) + span * 1.5) % span - span / 2;
      z = cam.z + (((z - cam.z) % span) + span * 1.5) % span - span / 2;
      return { ...c, x: x + t * 6 % span, z };
    })
    .map((c) => ({ c, p: cam.project(c.x, c.y, c.z) }))
    .filter((o) => o.p && o.p[2] < 9000)
    .sort((a, b) => b.p[2] - a.p[2]);
  for (const { c, p } of sorted) {
    const s = cam.f * c.s / p[2];
    if (s < 6) continue;
    const fade = clamp(1 - p[2] / 9000, 0, 1) * 0.85;
    for (let i = 0; i < 5; i++) {
      const ox = (hash2(c.seed, i, 3) - 0.5) * s * 1.7;
      const oy = (hash2(c.seed, i, 5) - 0.5) * s * 0.34;
      const rx = s * (0.55 + hash2(c.seed, i, 7) * 0.6);
      const ry = rx * 0.34;
      const g = ctx.createRadialGradient(p[0] + ox, p[1] + oy - ry * 0.4, 1, p[0] + ox, p[1] + oy, rx);
      g.addColorStop(0, `rgba(255,214,178,${0.55 * fade})`);
      g.addColorStop(0.6, `rgba(240,150,140,${0.34 * fade})`);
      g.addColorStop(1, 'rgba(160,90,130,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(p[0] + ox, p[1] + oy, rx, ry, 0, 0, TAU);
      ctx.fill();
    }
  }
}

export function drawRing(ctx, cam, ring, state, t) {
  // state: 'next' | 'todo' | 'done'
  const centre = cam.project(ring.x, ring.y, ring.z);
  if (!centre) return null;
  const right = [Math.cos(ring.heading), 0, -Math.sin(ring.heading)];
  const pts = [];
  const SEG = 40;
  for (let i = 0; i <= SEG; i++) {
    const a = (i / SEG) * TAU;
    const px = ring.x + right[0] * Math.cos(a) * ring.r;
    const py = ring.y + Math.sin(a) * ring.r;
    const pz = ring.z + right[2] * Math.cos(a) * ring.r;
    const p = cam.project(px, py, pz);
    if (!p) return centre;
    pts.push(p);
  }
  const colour = state === 'next' ? PAL.ringNext : state === 'done' ? PAL.ringDone : PAL.ringTodo;
  const pulse = state === 'next' ? 0.75 + 0.25 * Math.sin(t * 4.2) : 1;
  const width = clamp(cam.f * 1.5 / centre[2], 1.2, 13);
  ctx.lineCap = 'round';
  for (const [wMul, alpha] of [[3.4, 0.16], [1.9, 0.30], [1, 0.95]]) {
    ctx.beginPath();
    pts.forEach((p, i) => i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
    ctx.strokeStyle = colour;
    ctx.globalAlpha = alpha * pulse * (state === 'todo' ? 0.55 : 1);
    ctx.lineWidth = width * wMul;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Orbiting sparkles mark the live ring; a tick marks a threaded one.
  if (state === 'next') {
    for (let i = 0; i < 8; i++) {
      const a = t * 1.6 + (i / 8) * TAU;
      const idx = Math.floor(((a % TAU) / TAU) * SEG);
      const p = pts[idx];
      ctx.beginPath();
      ctx.arc(p[0], p[1], clamp(width * 0.55, 1.5, 6), 0, TAU);
      ctx.fillStyle = '#fff6d8';
      ctx.fill();
    }
  }
  const labelR = clamp(cam.f * 9 / centre[2], 0, 30);
  if (labelR > 9) {
    ctx.beginPath();
    ctx.arc(centre[0], centre[1] - cam.f * ring.r / centre[2] - labelR * 0.4, labelR * 0.62, 0, TAU);
    ctx.fillStyle = 'rgba(27,22,38,0.82)';
    ctx.fill();
    ctx.strokeStyle = colour; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#fff4e0';
    ctx.font = `700 ${labelR * 0.85}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(ring.index + 1), centre[0], centre[1] - cam.f * ring.r / centre[2] - labelR * 0.38);
  }
  return centre;
}

export function drawRunway(ctx, cam, runway, t, active) {
  const s = Math.sin(runway.heading), c = Math.cos(runway.heading);
  const corner = (along, across, y = runway.y) =>
    cam.project(runway.x + s * along + c * across, y, runway.z + c * along - s * across);
  const L = runway.length / 2, W = runway.width / 2;
  const quad = [corner(-L, -W), corner(-L, W), corner(L, W), corner(L, -W)];
  if (quad.some((p) => !p)) return;
  poly(ctx, quad, '#3c3648');
  // Apron glow so the strip reads at thumbnail size.
  ctx.beginPath();
  quad.forEach((p, i) => i === 0 ? ctx.moveTo(p[0], p[1]) : ctx.lineTo(p[0], p[1]));
  ctx.closePath();
  ctx.strokeStyle = active ? 'rgba(255,209,102,0.9)' : 'rgba(255,240,220,0.45)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Threshold piano keys, centreline dashes, touchdown zone.
  const strip = (along, across, la, wa, colour) => {
    const q = [corner(along - la / 2, across - wa / 2, runway.y + 0.25),
               corner(along - la / 2, across + wa / 2, runway.y + 0.25),
               corner(along + la / 2, across + wa / 2, runway.y + 0.25),
               corner(along + la / 2, across - wa / 2, runway.y + 0.25)];
    if (q.every((p) => p)) poly(ctx, q, colour);
  };
  for (let i = -3; i <= 3; i++) if (i !== 0) strip(-L + 26, i * 5.4, 34, 2.6, '#f5ecd8');
  for (let d = -L + 80; d < L - 40; d += 64) strip(d, 0, 34, 1.8, '#f5ecd8');
  strip(-L + 120, -8, 46, 4, '#ffd166');
  strip(-L + 120, 8, 46, 4, '#ffd166');
  const numP = corner(-L + 62, 0, runway.y + 0.3);
  if (numP && numP[2] < 1600) {
    ctx.fillStyle = '#f5ecd8';
    ctx.font = `800 ${clamp(cam.f * 15 / numP[2], 6, 44)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('09', numP[0], numP[1]);
  }
  // Edge lights and PAPI: two white, two red when on the glide slope.
  for (let d = -L; d <= L; d += 56) {
    for (const side of [-W - 3, W + 3]) {
      const p = corner(d, side, runway.y + 1.2);
      if (!p) continue;
      const r = clamp(cam.f * 0.85 / p[2], 0.8, 4.5);
      const blink = 0.75 + 0.25 * Math.sin(t * 3 + d * 0.05);
      ctx.beginPath(); ctx.arc(p[0], p[1], r * 2.6, 0, TAU);
      ctx.fillStyle = `rgba(255,209,102,${0.20 * blink})`; ctx.fill();
      ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU);
      ctx.fillStyle = '#ffe9b0'; ctx.fill();
    }
  }
  for (let i = 0; i < 4; i++) {
    const p = corner(-L + 118, -W - 12 - i * 6, runway.y + 1.6);
    if (!p) continue;
    const r = clamp(cam.f * 1.1 / p[2], 1, 6);
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU);
    ctx.fillStyle = i < 2 ? '#ffffff' : '#ff4d4d';
    ctx.fill();
  }
  // Approach light gantry flashing toward the final approach fix.
  for (let i = 1; i <= 5; i++) {
    const p = corner(-L - i * 52, 0, runway.y + 2);
    if (!p) continue;
    const on = Math.floor(t * 2.4 - i * 0.55) % 3 === 0;
    const r = clamp(cam.f * 1.2 / p[2], 1, 6);
    ctx.beginPath(); ctx.arc(p[0], p[1], r * (on ? 2.2 : 1), 0, TAU);
    ctx.fillStyle = on ? 'rgba(255,255,240,0.95)' : 'rgba(255,220,160,0.5)';
    ctx.fill();
  }
}

export function drawBoatsAndLight(ctx, cam, world, t) {
  for (const boat of world.boats) {
    const x = boat.x + Math.sin(boat.heading) * t * boat.speed % 400;
    const z = boat.z + Math.cos(boat.heading) * t * boat.speed % 400;
    const p = cam.project(x, 1.5, z);
    if (!p || p[2] > 4200) continue;
    const s = clamp(cam.f * 17 / p[2], 1, 42);
    if (s < 3) continue;
    // Hull, white sail, wake.
    ctx.fillStyle = 'rgba(255,240,220,0.35)';
    ctx.beginPath();
    ctx.ellipse(p[0], p[1] + s * 0.12, s * 0.9, s * 0.14, 0, 0, TAU);
    ctx.fill();
    poly(ctx, [[p[0] - s * 0.55, p[1]], [p[0] + s * 0.55, p[1]],
               [p[0] + s * 0.34, p[1] + s * 0.2], [p[0] - s * 0.34, p[1] + s * 0.2]], '#7a3b2e');
    poly(ctx, [[p[0], p[1] - s * 1.25], [p[0], p[1] - s * 0.05], [p[0] + s * 0.62, p[1] - s * 0.05]], '#fff4e0');
    poly(ctx, [[p[0], p[1] - s * 1.05], [p[0], p[1] - s * 0.05], [p[0] - s * 0.44, p[1] - s * 0.05]], '#ffd9a8');
  }
  const lh = world.lighthouse;
  const base = cam.project(lh.x, lh.y, lh.z);
  const top = cam.project(lh.x, lh.y + 46, lh.z);
  if (base && top && base[2] < 6000) {
    const wdt = clamp(cam.f * 5 / base[2], 1, 16);
    for (let i = 0; i < 4; i++) {
      const y0 = lerp(base[1], top[1], i / 4), y1 = lerp(base[1], top[1], (i + 1) / 4);
      const w0 = wdt * (1 - i * 0.13), w1 = wdt * (1 - (i + 1) * 0.13);
      poly(ctx, [[base[0] - w0, y0], [base[0] + w0, y0], [base[0] + w1, y1], [base[0] - w1, y1]],
        i % 2 ? '#f2762e' : '#fff4e0');
    }
    const sweep = t * 0.7;
    const beamEnd = cam.project(lh.x + Math.sin(sweep) * 700, lh.y + 40, lh.z + Math.cos(sweep) * 700);
    if (beamEnd) {
      const g = ctx.createLinearGradient(top[0], top[1], beamEnd[0], beamEnd[1]);
      g.addColorStop(0, 'rgba(255,240,190,0.55)');
      g.addColorStop(1, 'rgba(255,240,190,0)');
      ctx.strokeStyle = g;
      ctx.lineWidth = clamp(cam.f * 7 / base[2], 1.5, 22);
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(top[0], top[1]); ctx.lineTo(beamEnd[0], beamEnd[1]); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(top[0], top[1], clamp(cam.f * 2 / base[2], 1.2, 7), 0, TAU);
    ctx.fillStyle = '#fff6d8'; ctx.fill();
  }
  // Volcano smoke: a slow plume of grey-rose puffs over Gunung Senja.
  const vol = world.islands[0];
  for (let i = 0; i < 14; i++) {
    const age = ((t * 0.045 + i / 14) % 1);
    const px = vol.x + age * 420 + Math.sin(age * 9 + i) * 26;
    const py = vol.height + 18 + age * 330;
    const pz = vol.z - age * 130;
    const p = cam.project(px, py, pz);
    if (!p || p[2] > 9000) continue;
    const r = cam.f * (26 + age * 120) / p[2];
    const g = ctx.createRadialGradient(p[0], p[1], 1, p[0], p[1], r);
    g.addColorStop(0, `rgba(214,178,178,${0.34 * (1 - age)})`);
    g.addColorStop(1, 'rgba(150,110,130,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.fill();
  }
}

// The mail plane, seen from behind and slightly above: cream fuselage, teal
// wings with orange tips, spinning prop blur, blinking nav lights, mail sacks
// visible through the canopy glass, registration on the tail.
export function drawPlane(ctx, cam, plane, t) {
  const cx = cam.w / 2;
  const cy = cam.h * 0.60 + Math.sin(t * 2.1) * 2.5 - plane.pitch * 46;
  const S = cam.h / 720;
  const bank = plane.bank;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(bank * 0.82);
  ctx.scale(S, S);

  // Soft shadow of the airframe on the light, offset toward the sun side.
  ctx.fillStyle = 'rgba(20,10,30,0.18)';
  ctx.beginPath(); ctx.ellipse(10, 58, 150, 17, 0, 0, TAU); ctx.fill();

  const wingY = 6 + Math.abs(bank) * -8;
  // Main wing: long teal span, orange tips, aileron lines, rivet rows.
  const wing = (dir) => {
    const tipX = dir * 218, tipY = wingY - 26 - dir * bank * 30;
    const grad = ctx.createLinearGradient(0, wingY, tipX, tipY);
    grad.addColorStop(0, '#0a5c63');
    grad.addColorStop(0.72, PAL.teal);
    grad.addColorStop(0.9, PAL.orange);
    grad.addColorStop(1, '#ffb84d');
    poly(ctx, [[dir * 18, wingY - 15], [tipX, tipY - 7], [tipX + dir * 8, tipY + 4],
               [dir * 22, wingY + 17]], grad);
    ctx.strokeStyle = 'rgba(10,40,44,0.55)';
    ctx.lineWidth = 1.6;
    for (const f of [0.38, 0.62, 0.84]) {
      ctx.beginPath();
      ctx.moveTo(dir * lerp(20, 218, f), lerp(wingY - 14, tipY - 6, f));
      ctx.lineTo(dir * lerp(24, 224, f), lerp(wingY + 15, tipY + 3, f));
      ctx.stroke();
    }
    // Navigation light: red port, green starboard, strobing.
    const on = (t * 1.4 + (dir > 0 ? 0.5 : 0)) % 1 < 0.12;
    ctx.beginPath(); ctx.arc(tipX + dir * 6, tipY - 1, on ? 7 : 4, 0, TAU);
    ctx.fillStyle = dir < 0 ? 'rgba(255,70,70,0.35)' : 'rgba(90,255,150,0.35)';
    ctx.fill();
    ctx.beginPath(); ctx.arc(tipX + dir * 6, tipY - 1, 3, 0, TAU);
    ctx.fillStyle = dir < 0 ? '#ff5252' : '#69f0ae';
    ctx.fill();
  };
  wing(-1); wing(1);

  // Tailplane and fin with the sunset stripe and registration.
  poly(ctx, [[-74, 40], [74, 40], [58, 56], [-58, 56]], PAL.teal);
  poly(ctx, [[-7, 6], [9, 6], [15, -58], [-3, -64]], PAL.cream);
  poly(ctx, [[-4, -30], [12, -28], [14, -46], [-2, -50]], PAL.orange);
  ctx.fillStyle = PAL.ink;
  ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(4, -14); ctx.rotate(Math.PI / 2);
  ctx.fillText('PK-SENJA', 0, 3);
  ctx.restore();

  // Fuselage: a tapered cream body, belly shaded, cheatline stripe.
  const body = ctx.createLinearGradient(0, -34, 0, 62);
  body.addColorStop(0, '#fff8ea');
  body.addColorStop(0.55, PAL.cream);
  body.addColorStop(1, '#d9b98f');
  ctx.beginPath();
  ctx.moveTo(0, -38);
  ctx.bezierCurveTo(27, -34, 34, -6, 30, 26);
  ctx.bezierCurveTo(27, 50, 15, 62, 0, 62);
  ctx.bezierCurveTo(-15, 62, -27, 50, -30, 26);
  ctx.bezierCurveTo(-34, -6, -27, -34, 0, -38);
  ctx.fillStyle = body; ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,40,0.35)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-31, 20); ctx.quadraticCurveTo(0, 30, 31, 20);
  ctx.lineTo(29, 33); ctx.quadraticCurveTo(0, 43, -29, 33);
  ctx.closePath();
  ctx.fillStyle = PAL.orange; ctx.fill();

  // Canopy glass with sky glint and the pilot's silhouette.
  const glass = ctx.createLinearGradient(-16, -30, 16, 6);
  glass.addColorStop(0, '#ffe2b0');
  glass.addColorStop(0.45, '#7fb6c9');
  glass.addColorStop(1, '#274b63');
  ctx.beginPath();
  ctx.moveTo(0, -33);
  ctx.bezierCurveTo(17, -31, 21, -16, 18, -2);
  ctx.bezierCurveTo(15, 8, -15, 8, -18, -2);
  ctx.bezierCurveTo(-21, -16, -17, -31, 0, -33);
  ctx.fillStyle = glass; ctx.fill();
  ctx.beginPath(); ctx.arc(0, -13, 7.5, 0, TAU);
  ctx.fillStyle = 'rgba(36,26,51,0.85)'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 2, 11, 7, 0, Math.PI, TAU);
  ctx.fillStyle = 'rgba(36,26,51,0.85)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-12, -27); ctx.quadraticCurveTo(-4, -31, 5, -29); ctx.stroke();

  // Landing gear legs and spats, down when slow or on approach.
  if (plane.gear > 0.05) {
    ctx.strokeStyle = '#4a3b30'; ctx.lineWidth = 4;
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 17, 48);
      ctx.lineTo(dir * (26 + plane.gear * 8), 48 + plane.gear * 30);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(dir * (27 + plane.gear * 8), 52 + plane.gear * 30, 7, 11, dir * 0.2, 0, TAU);
      ctx.fillStyle = '#2c2434'; ctx.fill();
      ctx.beginPath();
      ctx.ellipse(dir * (27 + plane.gear * 8), 52 + plane.gear * 30, 3, 5, dir * 0.2, 0, TAU);
      ctx.fillStyle = '#cbb8a4'; ctx.fill();
    }
  }

  // Propeller blur disc ahead of the nose, with two blade ghosts.
  const propR = 44;
  const disc = ctx.createRadialGradient(0, -40, 4, 0, -40, propR);
  disc.addColorStop(0, 'rgba(255,240,220,0.05)');
  disc.addColorStop(0.82, 'rgba(255,240,220,0.13)');
  disc.addColorStop(0.97, 'rgba(255,214,160,0.30)');
  disc.addColorStop(1, 'rgba(255,214,160,0)');
  ctx.beginPath(); ctx.ellipse(0, -40, propR, propR * 0.30, 0, 0, TAU);
  ctx.fillStyle = disc; ctx.fill();
  const bladeA = t * (26 + plane.throttle * 44);
  ctx.strokeStyle = 'rgba(60,44,36,0.5)';
  ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const off of [0, Math.PI]) {
    const a = bladeA + off;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 8, -40 + Math.sin(a) * 3);
    ctx.lineTo(Math.cos(a) * propR * 0.96, -40 + Math.sin(a) * propR * 0.29);
    ctx.stroke();
  }
  ctx.beginPath(); ctx.arc(0, -40, 7, 0, TAU);
  ctx.fillStyle = PAL.orange; ctx.fill();
  ctx.beginPath(); ctx.arc(-2, -42, 2.6, 0, TAU);
  ctx.fillStyle = '#ffe9b0'; ctx.fill();

  ctx.restore();
}

// Cockpit frame: pillars, glareshield and a windshield glint. The lit
// dashboard itself is drawn by the HUD module over the lower frame.
export function drawCockpitFrame(ctx, cam, plane, t) {
  const { w, h } = cam;
  const sway = -plane.bank * 14;
  ctx.fillStyle = '#241a33';
  // Side pillars.
  for (const dir of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(dir < 0 ? 0 : w, 0);
    ctx.lineTo(dir < 0 ? w * 0.085 + sway : w * 0.915 + sway, 0);
    ctx.lineTo(dir < 0 ? w * 0.155 + sway : w * 0.845 + sway, h * 0.82);
    ctx.lineTo(dir < 0 ? 0 : w, h * 0.82);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,184,77,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(dir < 0 ? w * 0.085 + sway : w * 0.915 + sway, 0);
    ctx.lineTo(dir < 0 ? w * 0.155 + sway : w * 0.845 + sway, h * 0.82);
    ctx.stroke();
  }
  // Roof bar and centre post.
  ctx.fillRect(0, 0, w, h * 0.045);
  ctx.fillRect(w / 2 - 5 + sway, 0, 10, h * 0.30);
  // Windshield glint sweeping with the bank.
  const g = ctx.createLinearGradient(w * 0.2 + sway * 4, 0, w * 0.55 + sway * 4, h * 0.7);
  g.addColorStop(0, 'rgba(255,226,176,0)');
  g.addColorStop(0.5, 'rgba(255,226,176,0.10)');
  g.addColorStop(1, 'rgba(255,226,176,0)');
  ctx.fillStyle = g;
  ctx.fillRect(w * 0.1, 0, w * 0.8, h * 0.8);
  // A little hula charm on the glareshield, swinging with the turn.
  const hx = w * 0.80 + sway * 2.2, hy = h * 0.795;
  ctx.strokeStyle = 'rgba(255,244,224,0.6)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.moveTo(w * 0.80, h * 0.045); ctx.lineTo(hx, hy - 16); ctx.stroke();
  ctx.beginPath(); ctx.arc(hx, hy - 8, 6, 0, TAU); ctx.fillStyle = '#f2b880'; ctx.fill();
  ctx.beginPath(); ctx.ellipse(hx, hy + 6, 9, 12, Math.sin(t * 3) * 0.24, 0, TAU);
  ctx.fillStyle = '#39d5c0'; ctx.fill();
}

export class Particles {
  constructor() { this.list = []; }
  burst(x, y, z, colour, n = 42, speed = 26) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, b = (Math.random() - 0.5) * Math.PI;
      this.list.push({
        x, y, z, life: 1, decay: 0.55 + Math.random() * 0.7, colour,
        vx: Math.cos(a) * Math.cos(b) * speed, vy: Math.sin(b) * speed + 6,
        vz: Math.sin(a) * Math.cos(b) * speed, size: 1.6 + Math.random() * 2.6,
      });
    }
  }
  puff(x, y, z) {
    this.list.push({
      x, y, z, life: 0.55, decay: 0.9, colour: '255,226,196',
      vx: (Math.random() - 0.5) * 3, vy: 1.5, vz: (Math.random() - 0.5) * 3,
      size: 2.4 + Math.random() * 2, grow: true,
    });
  }
  update(dt) {
    for (const p of this.list) {
      p.life -= p.decay * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vy -= (p.grow ? -2 : 13) * dt;
      if (p.grow) p.size += dt * 7;
    }
    this.list = this.list.filter((p) => p.life > 0);
  }
  draw(ctx, cam) {
    for (const p of this.list) {
      const s = cam.project(p.x, p.y, p.z);
      if (!s) continue;
      const r = clamp(cam.f * p.size / s[2], 0.7, 15);
      ctx.beginPath(); ctx.arc(s[0], s[1], r, 0, TAU);
      ctx.fillStyle = `rgba(${p.colour},${clamp(p.life, 0, 1) * 0.85})`;
      ctx.fill();
    }
  }
}
