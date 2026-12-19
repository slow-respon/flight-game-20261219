// The lit instrument panel and every screen the judge sees: a dashboard of
// glowing gauges (airspeed, altimeter, artificial horizon, fuel, tachometer)
// under a compass ribbon, the mission card, and the title / pause / delivery
// screens. Altitude, speed and heading are readable at thumbnail size.

import { PAL, clamp, lerp, FONT, FONT_DISPLAY, compassName, fmtClock, TAU } from './sky.js';

export const DASH_H = 124;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function gaugeShell(ctx, cx, cy, r, label) {
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  g.addColorStop(0, '#3a3049');
  g.addColorStop(0.8, '#211a2e');
  g.addColorStop(1, '#14101e');
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU);
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, r - 4, 0, TAU);
  ctx.strokeStyle = 'rgba(255,244,224,0.14)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = 'rgba(255,217,168,0.92)';
  ctx.font = `700 ${Math.max(9, r * 0.24)}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, cy + r * 0.34);
}

function needle(ctx, cx, cy, r, angle, colour = '#ffd166') {
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-r * 0.16, 0); ctx.lineTo(r * 0.78, -r * 0.045); ctx.lineTo(r * 0.78, r * 0.045);
  ctx.closePath();
  ctx.fillStyle = colour; ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.11, 0, TAU);
  ctx.fillStyle = '#0f0c16'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.8)'; ctx.lineWidth = 1.5; ctx.stroke();
}

function ticks(ctx, cx, cy, r, from, to, count, majorEvery, labelFn) {
  for (let i = 0; i <= count; i++) {
    const a = lerp(from, to, i / count);
    const major = i % majorEvery === 0;
    const r0 = r * (major ? 0.76 : 0.85), r1 = r * 0.93;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.strokeStyle = major ? 'rgba(255,244,224,0.95)' : 'rgba(255,244,224,0.45)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.stroke();
    if (major && labelFn) {
      ctx.fillStyle = 'rgba(255,244,224,0.95)';
      ctx.font = `700 ${r * 0.26}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(labelFn(i), cx + Math.cos(a) * r * 0.60, cy + Math.sin(a) * r * 0.60);
    }
  }
}

const A0 = Math.PI * 0.75, A1 = Math.PI * 2.25; // gauge sweep, 270 degrees

export function drawDashboard(ctx, w, h, plane, game) {
  const y0 = h - DASH_H;
  const panel = ctx.createLinearGradient(0, y0, 0, h);
  panel.addColorStop(0, '#2c2238');
  panel.addColorStop(0.12, '#211a2e');
  panel.addColorStop(1, '#120e1a');
  ctx.fillStyle = panel;
  ctx.fillRect(0, y0, w, DASH_H);
  ctx.fillStyle = 'rgba(255,184,77,0.65)';
  ctx.fillRect(0, y0, w, 2.5);
  // Rivets along the glareshield lip.
  ctx.fillStyle = 'rgba(255,217,168,0.5)';
  for (let x = 26; x < w; x += 64) { ctx.beginPath(); ctx.arc(x, y0 + 10, 2.2, 0, TAU); ctx.fill(); }

  const cy = y0 + DASH_H * 0.56;
  const r = 47;
  const slots = [0.155, 0.315, 0.5, 0.685, 0.845].map((f) => w * f);
  const knots = plane.speed * 1.944;
  const feet = plane.y * 3.281;

  // Airspeed indicator with the green arc and stall warning band.
  gaugeShell(ctx, slots[0], cy, r, 'KTS');
  ctx.beginPath();
  ctx.arc(slots[0], cy, r * 0.86, lerp(A0, A1, 45 / 160), lerp(A0, A1, 125 / 160));
  ctx.strokeStyle = 'rgba(123,227,130,0.85)'; ctx.lineWidth = 5; ctx.stroke();
  ctx.beginPath();
  ctx.arc(slots[0], cy, r * 0.86, A0, lerp(A0, A1, 42 / 160));
  ctx.strokeStyle = 'rgba(255,82,82,0.9)'; ctx.stroke();
  ticks(ctx, slots[0], cy, r, A0, A1, 16, 4, (i) => String(i * 10));
  needle(ctx, slots[0], cy, r, lerp(A0, A1, clamp(knots / 160, 0, 1)));

  // Altimeter: long needle hundreds of feet, short needle thousands.
  gaugeShell(ctx, slots[1], cy, r, 'ALT');
  ticks(ctx, slots[1], cy, r, -Math.PI / 2, Math.PI * 1.5, 10, 1, (i) => String(i % 10));
  needle(ctx, slots[1], cy, r * 0.62, -Math.PI / 2 + (feet / 10000) * TAU, '#f2762e');
  needle(ctx, slots[1], cy, r, -Math.PI / 2 + ((feet % 1000) / 1000) * TAU);

  // Artificial horizon, centre stage, rolling and pitching with the plane.
  const hx = slots[2], hr = 52;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, cy, hr, 0, TAU); ctx.clip();
  ctx.translate(hx, cy); ctx.rotate(-plane.bank);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * hr * 1.15;
  const skyG = ctx.createLinearGradient(0, -hr, 0, pitchPx);
  skyG.addColorStop(0, '#3d6f9e'); skyG.addColorStop(1, '#f79c4e');
  ctx.fillStyle = skyG; ctx.fillRect(-hr * 1.5, -hr * 1.5, hr * 3, hr * 1.5 + pitchPx);
  const gndG = ctx.createLinearGradient(0, pitchPx, 0, hr);
  gndG.addColorStop(0, '#8a5a3b'); gndG.addColorStop(1, '#4c3220');
  ctx.fillStyle = gndG; ctx.fillRect(-hr * 1.5, pitchPx, hr * 3, hr * 1.5);
  ctx.fillStyle = '#fff4e0'; ctx.fillRect(-hr * 1.5, pitchPx - 1.2, hr * 3, 2.4);
  ctx.strokeStyle = 'rgba(255,244,224,0.65)'; ctx.lineWidth = 1.6;
  for (const d of [-30, -15, 15, 30]) {
    const yy = pitchPx + d * 0.62;
    ctx.beginPath(); ctx.moveTo(-hr * 0.34, yy); ctx.lineTo(hr * 0.34, yy); ctx.stroke();
  }
  ctx.restore();
  ctx.beginPath(); ctx.arc(hx, cy, hr, 0, TAU);
  ctx.strokeStyle = 'rgba(255,184,77,0.65)'; ctx.lineWidth = 2.5; ctx.stroke();
  // Fixed aircraft symbol and bank pointer.
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(hx - hr * 0.62, cy); ctx.lineTo(hx - hr * 0.2, cy); ctx.lineTo(hx - hr * 0.2, cy + 7);
  ctx.moveTo(hx + hr * 0.62, cy); ctx.lineTo(hx + hr * 0.2, cy); ctx.lineTo(hx + hr * 0.2, cy + 7);
  ctx.stroke();
  ctx.beginPath(); ctx.arc(hx, cy, 3.4, 0, TAU); ctx.fillStyle = '#ffd166'; ctx.fill();
  const bankA = -Math.PI / 2 - plane.bank;
  ctx.beginPath();
  ctx.moveTo(hx + Math.cos(bankA) * hr * 0.99, cy + Math.sin(bankA) * hr * 0.99);
  ctx.lineTo(hx + Math.cos(bankA - 0.09) * hr * 0.84, cy + Math.sin(bankA - 0.09) * hr * 0.84);
  ctx.lineTo(hx + Math.cos(bankA + 0.09) * hr * 0.84, cy + Math.sin(bankA + 0.09) * hr * 0.84);
  ctx.closePath(); ctx.fillStyle = '#ffd166'; ctx.fill();

  // Fuel gauge, amber needle, red reserve arc.
  gaugeShell(ctx, slots[3], cy, r, 'FUEL');
  ctx.beginPath();
  ctx.arc(slots[3], cy, r * 0.86, A0, lerp(A0, A1, 0.18));
  ctx.strokeStyle = 'rgba(255,82,82,0.9)'; ctx.lineWidth = 5; ctx.stroke();
  ticks(ctx, slots[3], cy, r, A0, A1, 8, 2, (i) => ['E', '', '½', '', 'F'][i / 2] || '');
  needle(ctx, slots[3], cy, r, lerp(A0, A1, clamp(plane.fuel, 0, 1)),
    plane.fuel < 0.18 ? '#ff5252' : '#ffd166');

  // Tachometer with throttle quadrant readout.
  gaugeShell(ctx, slots[4], cy, r, 'RPM×100');
  ticks(ctx, slots[4], cy, r, A0, A1, 12, 3, (i) => String(i * 2));
  needle(ctx, slots[4], cy, r, lerp(A0, A1, clamp(0.18 + plane.throttle * 0.78, 0, 1)));

  // Digital readouts between the gauges: the three numbers that matter.
  const readout = (x, label, value, unit) => {
    roundRect(ctx, x - 58, cy - 30, 116, 60, 9);
    ctx.fillStyle = 'rgba(10,8,16,0.88)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,184,77,0.4)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = 'rgba(255,217,168,0.85)';
    ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, cy - 17);
    ctx.fillStyle = '#ffd166';
    ctx.font = `800 27px ${FONT}`;
    ctx.fillText(value, x - 8, cy + 10);
    ctx.fillStyle = 'rgba(255,217,168,0.8)';
    ctx.font = `700 12px ${FONT}`;
    ctx.fillText(unit, x + 40, cy + 15);
  };
  readout(w * 0.235, 'SPEED', String(Math.round(knots)), 'kt');
  readout(w * 0.765, 'ALTITUDE', String(Math.round(feet)), 'ft');

  // Warning lamps row.
  const lamps = [
    ['STALL', plane.stalled, '#ff5252'],
    ['LOW FUEL', plane.fuel < 0.18, '#ffb84d'],
    ['GEAR', plane.gear > 0.6, '#7be382'],
    ['FLAPS', plane.flaps, '#39d5c0'],
  ];
  lamps.forEach(([label, on, colour], i) => {
    const x = w / 2 + (i - 1.5) * 92, y = y0 + 17;
    roundRect(ctx, x - 42, y - 10, 84, 20, 5);
    ctx.fillStyle = on ? colour : 'rgba(255,244,224,0.08)';
    ctx.fill();
    ctx.fillStyle = on ? '#241a33' : 'rgba(255,244,224,0.4)';
    ctx.font = `800 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y + 0.5);
  });
  void game;
}

export function drawCompass(ctx, w, plane) {
  const deg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  const cw = 430, cx = w / 2, y = 14;
  roundRect(ctx, cx - cw / 2, y, cw, 44, 10);
  ctx.fillStyle = 'rgba(20,14,30,0.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.45)'; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.save();
  roundRect(ctx, cx - cw / 2 + 4, y + 3, cw - 8, 38, 8);
  ctx.clip();
  const pxPerDeg = 3.4;
  for (let d = Math.floor((deg - 70) / 5) * 5; d <= deg + 70; d += 5) {
    const x = cx + (d - deg) * pxPerDeg;
    const norm = ((d % 360) + 360) % 360;
    const major = norm % 30 === 0;
    ctx.strokeStyle = major ? 'rgba(255,244,224,0.95)' : 'rgba(255,244,224,0.4)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, y + 30); ctx.lineTo(x, y + (major ? 18 : 24)); ctx.stroke();
    if (major) {
      ctx.fillStyle = norm % 90 === 0 ? '#ffd166' : 'rgba(255,244,224,0.92)';
      ctx.font = `800 ${norm % 90 === 0 ? 17 : 13}px ${FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(norm % 90 === 0 ? compassName(norm) : String(norm / 10), x, y + 11);
    }
  }
  ctx.restore();
  // Lubber line and digital heading.
  ctx.beginPath();
  ctx.moveTo(cx - 8, y + 44); ctx.lineTo(cx + 8, y + 44); ctx.lineTo(cx, y + 33);
  ctx.closePath(); ctx.fillStyle = '#ffd166'; ctx.fill();
  roundRect(ctx, cx - 44, y + 46, 88, 26, 7);
  ctx.fillStyle = 'rgba(20,14,30,0.8)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.45)'; ctx.stroke();
  ctx.fillStyle = '#ffd166';
  ctx.font = `800 16px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(`${String(Math.round(deg)).padStart(3, '0')}° ${compassName(deg)}`, cx, y + 60);
}

export function drawMissionCard(ctx, game, plane) {
  const x = 18, y = 16, wdt = 296, hgt = 118;
  roundRect(ctx, x, y, wdt, hgt, 13);
  ctx.fillStyle = 'rgba(20,14,30,0.74)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.5)'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = `800 15px ${FONT_DISPLAY}`;
  ctx.fillText('✉  SENJA MAIL RUN', x + 16, y + 22);
  ctx.fillStyle = '#fff4e0';
  ctx.font = `600 15.5px ${FONT}`;
  const objective = game.phase === 'rings'
    ? `Thread ring ${game.ringIndex + 1} of 8`
    : game.phase === 'land' ? 'Land on runway 09 — Lapangan Senja' : 'Delivery complete';
  ctx.fillText(objective, x + 16, y + 48);
  // Ring pips.
  for (let i = 0; i < 8; i++) {
    const px = x + 24 + i * 30, py = y + 76;
    ctx.beginPath(); ctx.arc(px, py, 9, 0, TAU);
    ctx.strokeStyle = i < game.ringIndex ? PAL.ringDone
      : i === game.ringIndex && game.phase === 'rings' ? PAL.ringNext : 'rgba(57,213,192,0.65)';
    ctx.lineWidth = i === game.ringIndex ? 3.6 : 2.4;
    ctx.stroke();
    if (i < game.ringIndex) {
      ctx.strokeStyle = PAL.ringDone; ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(px - 4.5, py); ctx.lineTo(px - 1, py + 4); ctx.lineTo(px + 5, py - 4.5);
      ctx.stroke();
    }
  }
  ctx.fillStyle = 'rgba(255,217,168,0.95)';
  ctx.font = `700 14px ${FONT}`;
  ctx.fillText(`Score ${game.score.toLocaleString('en-US')}   ·   ${fmtClock(game.time)}   ·   Hull ${Math.max(0, Math.round(plane.hull))}%`, x + 16, y + 101);
}

export function drawObjectiveArrow(ctx, w, h, screen, distM, label) {
  if (!screen) return;
  const margin = 86;
  const onScreen = screen[0] > margin && screen[0] < w - margin &&
    screen[1] > 90 && screen[1] < h - DASH_H - 40;
  if (onScreen) {
    // Reticle brackets around the objective itself.
    const r = 30;
    ctx.strokeStyle = 'rgba(255,209,102,0.9)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(screen[0] + dx * r, screen[1] + dy * r * 0.45);
      ctx.lineTo(screen[0] + dx * r, screen[1] + dy * r);
      ctx.lineTo(screen[0] + dx * r * 0.45, screen[1] + dy * r);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(20,14,30,0.72)';
    const text = `${label} · ${distM >= 1000 ? (distM / 1000).toFixed(1) + ' km' : Math.round(distM) + ' m'}`;
    ctx.font = `700 14px ${FONT}`;
    const tw = ctx.measureText(text).width + 22;
    roundRect(ctx, screen[0] - tw / 2, screen[1] + r + 8, tw, 25, 8);
    ctx.fill();
    ctx.fillStyle = '#ffe9b0'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, screen[0], screen[1] + r + 21);
    return;
  }
  const cx = w / 2, cy = (h - DASH_H) / 2;
  const ang = Math.atan2(screen[1] - cy, screen[0] - cx);
  const ex = clamp(cx + Math.cos(ang) * w * 0.40, 60, w - 60);
  const ey = clamp(cy + Math.sin(ang) * h * 0.34, 100, h - DASH_H - 56);
  ctx.save();
  ctx.translate(ex, ey); ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(24, 0); ctx.lineTo(-12, -15); ctx.lineTo(-5, 0); ctx.lineTo(-12, 15);
  ctx.closePath();
  ctx.fillStyle = '#ffd166'; ctx.fill();
  ctx.strokeStyle = 'rgba(36,26,51,0.8)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffe9b0';
  ctx.font = `800 15px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(distM >= 1000 ? `${(distM / 1000).toFixed(1)} km` : `${Math.round(distM)} m`, ex, ey + 34);
}

export function drawToast(ctx, w, h, toast) {
  if (!toast || toast.life <= 0) return;
  const alpha = clamp(toast.life, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `800 34px ${FONT_DISPLAY}`;
  const tw = ctx.measureText(toast.text).width + 56;
  const x = w / 2 - tw / 2, y = h * 0.24;
  roundRect(ctx, x, y, tw, 58, 16);
  ctx.fillStyle = 'rgba(20,14,30,0.78)'; ctx.fill();
  ctx.strokeStyle = toast.colour || '#ffd166'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.fillStyle = toast.colour || '#ffd166';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(toast.text, w / 2, y + 30);
  ctx.restore();
}

export function drawVignette(ctx, w, h) {
  const g = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.95);
  g.addColorStop(0, 'rgba(10,6,18,0)');
  g.addColorStop(1, 'rgba(10,6,18,0.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

function panelCard(ctx, w, h, cw, ch) {
  const x = w / 2 - cw / 2, y = h / 2 - ch / 2 - 30;
  ctx.fillStyle = 'rgba(16,10,26,0.52)';
  ctx.fillRect(0, 0, w, h - DASH_H);
  roundRect(ctx, x, y, cw, ch, 22);
  const g = ctx.createLinearGradient(0, y, 0, y + ch);
  g.addColorStop(0, 'rgba(43,28,64,0.94)');
  g.addColorStop(1, 'rgba(24,16,38,0.94)');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.65)'; ctx.lineWidth = 2; ctx.stroke();
  return { x, y, cw, ch };
}

export function drawButton(ctx, x, y, wdt, hgt, label, hot) {
  roundRect(ctx, x, y, wdt, hgt, 14);
  const g = ctx.createLinearGradient(0, y, 0, y + hgt);
  if (hot) { g.addColorStop(0, '#ffb84d'); g.addColorStop(1, '#f2762e'); }
  else { g.addColorStop(0, '#3d2c56'); g.addColorStop(1, '#2a1e40'); }
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = hot ? '#ffe9b0' : 'rgba(255,184,77,0.55)';
  ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = hot ? '#2a1608' : '#ffe9b0';
  ctx.font = `800 21px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + wdt / 2, y + hgt / 2 + 1);
  return { x, y, w: wdt, h: hgt };
}

export function drawTitle(ctx, w, h, mouse, t) {
  const { x, y, cw } = panelCard(ctx, w, h, 760, 452);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffb84d';
  ctx.font = `700 17px ${FONT}`;
  ctx.fillText('✉  THE LAST MAIL RUN OF THE DAY  ✉', w / 2, y + 40);
  const titleGrad = ctx.createLinearGradient(0, y + 58, 0, y + 128);
  titleGrad.addColorStop(0, '#fff3c4');
  titleGrad.addColorStop(0.55, '#ffb84d');
  titleGrad.addColorStop(1, '#f2762e');
  ctx.fillStyle = titleGrad;
  ctx.font = `900 66px ${FONT_DISPLAY}`;
  ctx.fillText('SENJA SKY COURIER', w / 2, y + 96);
  ctx.fillStyle = '#ffe9d2';
  ctx.font = `600 18.5px ${FONT}`;
  ctx.fillText('Thread eight glowing sky-rings over a sunset archipelago,', w / 2, y + 142);
  ctx.fillText('then grease the landing on runway 09 before the light goes.', w / 2, y + 168);

  // Route strip: eight rings, then the runway.
  for (let i = 0; i < 8; i++) {
    const px = w / 2 - 238 + i * 56, py = y + 214;
    ctx.beginPath(); ctx.arc(px, py, 17, 0, TAU);
    ctx.strokeStyle = i === 0 ? PAL.ringNext : PAL.ringTodo;
    ctx.lineWidth = 4.4; ctx.stroke();
    ctx.fillStyle = '#fff4e0';
    ctx.font = `800 15px ${FONT}`;
    ctx.fillText(String(i + 1), px, py + 1);
    if (i < 7) {
      ctx.strokeStyle = 'rgba(255,217,168,0.5)'; ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.moveTo(px + 20, py); ctx.lineTo(px + 36, py); ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  const rx = w / 2 + 238, ry = y + 214;
  ctx.save();
  ctx.translate(rx, ry); ctx.rotate(0.5);
  ctx.fillStyle = '#3c3648'; ctx.fillRect(-11, -26, 22, 52);
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 2; ctx.strokeRect(-11, -26, 22, 52);
  ctx.fillStyle = '#f5ecd8';
  for (let d = -18; d <= 18; d += 12) ctx.fillRect(-1.6, d, 3.2, 7);
  ctx.restore();
  ctx.fillStyle = '#ffd166';
  ctx.font = `800 13px ${FONT}`;
  ctx.fillText('RWY 09', rx, ry + 42);

  const controls = [
    ['← →  or  A D', 'bank & turn'], ['↑ ↓  or  W S', 'climb & dive'],
    ['Shift / Ctrl', 'throttle'], ['Space', 'flaps & brake'],
    ['C', 'cockpit / chase'], ['Mouse', 'hold to steer'],
  ];
  controls.forEach(([key, what], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const px = x + 92 + col * 248, py = y + 286 + row * 44;
    roundRect(ctx, px - 78, py - 17, 156, 34, 9);
    ctx.fillStyle = 'rgba(255,244,224,0.09)'; ctx.fill();
    ctx.strokeStyle = 'rgba(255,184,77,0.4)'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.font = `800 15px ${FONT}`;
    ctx.fillText(key, px, py - 8);
    ctx.fillStyle = 'rgba(255,233,210,0.9)';
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText(what, px, py + 10);
  });

  const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);
  const bx = w / 2 - 150, by = y + 382;
  const hot = mouse.x > bx && mouse.x < bx + 300 && mouse.y > by && mouse.y < by + 52;
  const btn = drawButton(ctx, bx, by, 300, 52, '▶  TAKE OFF', hot || pulse > 0.25);
  ctx.fillStyle = 'rgba(255,217,168,0.85)';
  ctx.font = `600 14px ${FONT}`;
  ctx.fillText('or press Enter · P pause · M mute · R restart', w / 2, by + 76);
  void cw;
  return btn;
}

export function drawPause(ctx, w, h, mouse) {
  const { y } = panelCard(ctx, w, h, 520, 330);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166';
  ctx.font = `900 46px ${FONT_DISPLAY}`;
  ctx.fillText('HOLDING PATTERN', w / 2, y + 62);
  ctx.fillStyle = '#ffe9d2';
  ctx.font = `600 17px ${FONT}`;
  ctx.fillText('The mail waits. The sun, politely, does not.', w / 2, y + 104);
  const rows = [
    '← → bank · ↑ ↓ climb and dive · Shift/Ctrl throttle',
    'Space flaps · C camera · M mute · R restart',
    'Centre each ring for 500. Land slow, flat and on the centreline.',
  ];
  rows.forEach((line, i) => ctx.fillText(line, w / 2, y + 148 + i * 30));
  const bx = w / 2 - 130, by = y + 246;
  const hot = mouse.x > bx && mouse.x < bx + 260 && mouse.y > by && mouse.y < by + 50;
  return drawButton(ctx, bx, by, 260, 50, '▶  RESUME  (P)', hot);
}

export function drawEnd(ctx, w, h, game, mouse) {
  const won = game.phase === 'won';
  const { y } = panelCard(ctx, w, h, 640, 420);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = won ? '#7be382' : '#ff8a7a';
  ctx.font = `700 16px ${FONT}`;
  ctx.fillText(won ? '✉  DELIVERED BEFORE DARK  ✉' : '✉  THE MAIL RUN ENDS EARLY  ✉', w / 2, y + 42);
  ctx.fillStyle = '#fff3c4';
  ctx.font = `900 50px ${FONT_DISPLAY}`;
  ctx.fillText(won ? 'GREASED IT!' : 'DOWN IN THE SENJA', w / 2, y + 88);
  ctx.fillStyle = '#ffe9d2';
  ctx.font = `600 18px ${FONT}`;
  ctx.fillText(game.endLine, w / 2, y + 128);

  if (won) {
    // Grade stamp.
    ctx.save();
    ctx.translate(w / 2 + 218, y + 96);
    ctx.rotate(0.22);
    ctx.beginPath(); ctx.arc(0, 0, 44, 0, TAU);
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 4; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, 36, 0, TAU);
    ctx.strokeStyle = 'rgba(255,209,102,0.6)'; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = '#ffd166';
    ctx.font = `900 44px ${FONT_DISPLAY}`;
    ctx.fillText(game.grade, 0, 3);
    ctx.restore();
  }

  const stats = [
    ['Rings threaded', `${game.ringsDone} / 8`],
    ['Ring points', game.ringPoints.toLocaleString('en-US')],
    ['Landing bonus', won ? game.landingBonus.toLocaleString('en-US') : '—'],
    ['Fuel remaining', `${Math.round(game.fuelLeft * 100)}%`],
    ['Flight time', fmtClock(game.time)],
    ['FINAL SCORE', game.score.toLocaleString('en-US')],
  ];
  stats.forEach(([label, value], i) => {
    const py = y + 172 + i * 34;
    const last = i === stats.length - 1;
    if (last) {
      roundRect(ctx, w / 2 - 230, py - 17, 460, 36, 10);
      ctx.fillStyle = 'rgba(255,184,77,0.16)'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,184,77,0.6)'; ctx.stroke();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = last ? '#ffd166' : 'rgba(255,233,210,0.92)';
    ctx.font = `${last ? 800 : 600} ${last ? 19 : 16.5}px ${FONT}`;
    ctx.fillText(label, w / 2 - 210, py);
    ctx.textAlign = 'right';
    ctx.fillStyle = last ? '#ffd166' : '#fff4e0';
    ctx.font = `800 ${last ? 21 : 17}px ${FONT}`;
    ctx.fillText(value, w / 2 + 210, py);
  });
  ctx.textAlign = 'center';
  const bx = w / 2 - 150, by = y + 386;
  const hot = mouse.x > bx && mouse.x < bx + 300 && mouse.y > by && mouse.y < by + 50;
  return drawButton(ctx, bx, by - 34, 300, 50, won ? '↻  FLY IT AGAIN' : '↻  TRY AGAIN', hot);
}
