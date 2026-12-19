// Senja Sky Courier — game state, flight model, input and the render loop.
// You are the evening mail pilot of a sunset archipelago: thread eight
// glowing sky-rings between the volcano islands, watch the fuel and the
// hull, then land on runway 09 at Lapangan Senja before dark.

import { clamp, lerp, wrapAngle } from './sky.js';
import { buildWorld, terrainHeight, runwayLocal, ringScore } from './world.js';
import {
  Camera, Particles, drawSky, drawSea, drawIslands, drawClouds, drawRing,
  drawRunway, drawBoatsAndLight, drawPlane, drawCockpitFrame,
} from './render.js';
import {
  DASH_H, drawDashboard, drawCompass, drawMissionCard, drawObjectiveArrow,
  drawToast, drawVignette, drawTitle, drawPause, drawEnd,
} from './hud.js';
import { Sound } from './audio.js';

const W = 1280, H = 720;
const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) || 7;
const shot = params.get('shot') || '';

function fitCanvas() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
addEventListener('resize', fitCanvas);
fitCanvas();

const sound = new Sound();
const particles = new Particles();
const cam = new Camera(W, H);

let world, plane, game, mode, cockpit, toast, buttonRect, simTime, shake;
const keys = new Set();
const mouse = { x: -99, y: -99, down: false };

function freshPlane() {
  return {
    x: 520, z: -2080, y: 215,
    heading: Math.atan2(-350 - 520, -1250 + 2080),
    pitch: 0.02, bank: 0, speed: 47, throttle: 0.64,
    fuel: 1, hull: 100, gear: 0, flaps: false, stalled: false, vy: 0,
  };
}

function reset() {
  world = buildWorld(seed);
  plane = freshPlane();
  game = {
    phase: 'rings', ringIndex: 0, ringsDone: 0, ringPoints: 0,
    landingBonus: 0, score: 0, time: 0, grade: '—', endLine: '', fuelLeft: 1,
  };
  mode = 'title';
  cockpit = false;
  toast = null;
  buttonRect = null;
  simTime = 0;
  shake = 0;
  particles.list = [];
}

function showToast(text, colour = '#ffd166', life = 1.6) {
  toast = { text, colour, life, max: life };
}

function startFlight() {
  sound.start();
  sound.click();
  const keepWorld = world;
  reset();
  world = keepWorld;
  mode = 'flying';
  showToast('✉  RING 1 — FOLLOW THE GOLD ARROW', '#ffd166', 2.2);
}

// Deterministic screenshot poses: ?shot=play|volcano|land|start&seed=N
function poseShot(name) {
  reset();
  simTime = 14.25;
  if (name === 'start') {
    mode = 'title';
    plane.x = -80; plane.z = -1720; plane.y = 235;
    plane.heading = Math.atan2(-350 + 80, -1250 + 1720);
    plane.bank = 0.16; plane.speed = 49; plane.throttle = 0.66;
  } else if (name === 'play') {
    mode = 'flying';
    const ring = world.rings[0];
    plane.x = ring.x - Math.sin(ring.heading) * 295;
    plane.z = ring.z - Math.cos(ring.heading) * 295;
    plane.y = ring.y + 6;
    plane.heading = ring.heading;
    plane.bank = 0.22; plane.pitch = 0.01;
    plane.speed = 52; plane.throttle = 0.72; plane.fuel = 0.94;
    game.time = 38; game.score = 0;
  } else if (name === 'volcano') {
    mode = 'flying';
    game.ringIndex = 3; game.ringsDone = 3; game.ringPoints = 1320; game.score = 1320;
    world.rings.forEach((r, i) => { r.done = i < 3; });
    // South-east of Gunung Senja, banked toward ring 4 with the smoking
    // summit filling the left of the frame.
    plane.x = -450; plane.z = 1250; plane.y = 482;
    plane.heading = Math.atan2(-950 + 450, 1750 - 1250);
    plane.bank = -0.30; plane.pitch = 0.05;
    plane.speed = 55; plane.throttle = 0.78; plane.fuel = 0.71;
    game.time = 146;
  } else if (name === 'land') {
    mode = 'flying';
    game.phase = 'land'; game.ringIndex = 8; game.ringsDone = 8;
    game.ringPoints = 3380; game.score = 3380;
    world.rings.forEach((r) => { r.done = true; });
    const rw = world.runway;
    plane.x = rw.x - Math.sin(rw.heading) * 520;
    plane.z = rw.z - Math.cos(rw.heading) * 520;
    plane.y = 74;
    plane.heading = rw.heading;
    plane.bank = 0.05; plane.pitch = -0.055;
    plane.speed = 34; plane.throttle = 0.38; plane.fuel = 0.34;
    plane.gear = 1; plane.flaps = true;
    game.time = 264;
    cockpit = false;
  }
}

function objective() {
  if (game.phase === 'rings') {
    const ring = world.rings[game.ringIndex];
    return { x: ring.x, y: ring.y, z: ring.z, label: `RING ${game.ringIndex + 1}` };
  }
  const rw = world.runway;
  return { x: rw.x, y: rw.y + 6, z: rw.z, label: 'RUNWAY 09' };
}

function endFlight(won, line) {
  game.phase = won ? 'won' : 'lost';
  game.endLine = line;
  game.fuelLeft = plane.fuel;
  mode = 'ended';
  if (won) {
    const total = game.score;
    game.grade = total >= 4200 ? 'S' : total >= 3600 ? 'A' : total >= 3000 ? 'B' : 'C';
    sound.fanfare();
    particles.burst(plane.x, plane.y + 14, plane.z, '255,209,102', 70, 34);
    particles.burst(plane.x, plane.y + 20, plane.z, '57,213,192', 50, 28);
  } else {
    sound.crash();
    shake = 1;
    particles.burst(plane.x, plane.y + 4, plane.z, '255,150,90', 60, 30);
  }
}

function stepPhysics(dt) {
  game.time += dt;
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  const climb = keys.has('ArrowUp') || keys.has('KeyW');
  const dive = keys.has('ArrowDown') || keys.has('KeyS');

  let bankTarget = (right ? 0.95 : 0) - (left ? 0.95 : 0);
  let pitchTarget = (climb ? 0.40 : 0) - (dive ? 0.40 : 0);
  if (mouse.down && mode === 'flying') {
    bankTarget = clamp((mouse.x / W - 0.5) * 2.4, -1, 1);
    pitchTarget = clamp((0.46 - mouse.y / H) * 1.15, -0.45, 0.45);
  }
  // Gentle autopilot nudge back inside the archipelago.
  const fromHome = Math.hypot(plane.x, plane.z);
  if (fromHome > 5000) {
    const home = Math.atan2(-plane.x, -plane.z);
    bankTarget = clamp(wrapAngle(home - plane.heading) * 1.6, -0.9, 0.9);
    if (!toast || toast.life < 0.4) showToast('⚠  TURN BACK — OPEN SEA AHEAD', '#ff8a7a', 1.4);
  }

  plane.bank = lerp(plane.bank, bankTarget, 1 - Math.exp(-dt * 3.4));
  const stallSpeed = plane.flaps ? 19 : 24;
  plane.stalled = plane.speed < stallSpeed && plane.y > terrainHeight(world, plane.x, plane.z) + 26;
  if (plane.stalled) pitchTarget = Math.min(pitchTarget, -0.34);
  plane.pitch = lerp(plane.pitch, pitchTarget, 1 - Math.exp(-dt * 2.6));

  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (keys.has('ControlLeft') || keys.has('ControlRight')) plane.throttle = clamp(plane.throttle - dt * 0.55, 0, 1);
  plane.flaps = keys.has('Space');

  if (plane.fuel > 0) {
    plane.fuel = clamp(plane.fuel - dt * (0.0011 + plane.throttle * 0.0021), 0, 1);
    if (plane.fuel === 0) { showToast('⚠  TANKS DRY — GLIDE FOR THE RUNWAY', '#ff8a7a', 2.4); sound.warn(); }
  }
  const thrust = plane.fuel > 0 ? plane.throttle * 17 : 0;
  const drag = 0.0038 * plane.speed * plane.speed * (plane.flaps ? 1.75 : 1);
  plane.speed = clamp(
    plane.speed + (thrust - drag - Math.sin(plane.pitch) * 11.5) * dt, 8, 78);

  const turnRate = Math.tan(plane.bank) * 13.5 / Math.max(plane.speed, 20);
  plane.heading = wrapAngle(plane.heading + turnRate * dt);
  const liftSink = plane.stalled ? -9 : 0;
  plane.vy = Math.sin(plane.pitch) * plane.speed + liftSink;
  plane.x += Math.sin(plane.heading) * Math.cos(plane.pitch) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * Math.cos(plane.pitch) * plane.speed * dt;
  plane.y += plane.vy * dt;
  plane.y = Math.min(plane.y, 980);

  const wantGear = (game.phase === 'land' && plane.speed < 46) || plane.speed < 33 ? 1 : 0;
  plane.gear = lerp(plane.gear, wantGear, 1 - Math.exp(-dt * 1.8));

  if (Math.random() < dt * 22) {
    particles.puff(
      plane.x - Math.sin(plane.heading) * 9,
      plane.y - 1.5,
      plane.z - Math.cos(plane.heading) * 9);
  }
  if (plane.stalled) shake = Math.max(shake, 0.35);

  checkRing();
  checkGround();
}

function checkRing() {
  if (game.phase !== 'rings') return;
  const ring = world.rings[game.ringIndex];
  const d = Math.hypot(plane.x - ring.x, plane.y - ring.y, plane.z - ring.z);
  if (d > 25) return;
  const points = ringScore(d);
  ring.done = true;
  game.ringsDone += 1;
  game.ringPoints += points;
  game.score += points;
  game.ringIndex += 1;
  const perfect = d < 8;
  sound.ring(perfect);
  particles.burst(ring.x, ring.y, ring.z, perfect ? '255,209,102' : '57,213,192', perfect ? 64 : 42, 30);
  if (game.ringIndex >= world.rings.length) {
    game.phase = 'land';
    showToast('✉  ALL RINGS!  LAND ON RUNWAY 09', '#7be382', 2.8);
  } else {
    showToast(`${perfect ? '◎ PERFECT CENTRE' : '◎ RING THREADED'}  +${points}`, perfect ? '#ffd166' : '#39d5c0', 1.7);
  }
}

function checkGround() {
  const rw = world.runway;
  const local = runwayLocal(rw, plane.x, plane.z);
  const ground = terrainHeight(world, plane.x, plane.z);

  if (local && plane.y <= rw.y + 1.8 && game.phase === 'land') {
    const headingOff = Math.abs(wrapAngle(plane.heading - rw.heading));
    const sink = -plane.vy;
    if (sink > 10 || plane.speed > 60 || headingOff > 0.65) {
      endFlight(false, 'Too fast, too steep or too sideways — the little plane folds a gear on runway 09.');
      return;
    }
    const centreBonus = Math.round(320 * clamp(1 - Math.abs(local.across) / 20, 0, 1));
    const softBonus = Math.round(320 * clamp(1 - sink / 8, 0, 1));
    const speedBonus = Math.round(220 * clamp(1 - Math.abs(plane.speed - 30) / 26, 0, 1));
    const fuelBonus = Math.round(plane.fuel * 260);
    const timeBonus = Math.max(0, Math.round(420 - game.time));
    game.landingBonus = 400 + centreBonus + softBonus + speedBonus + fuelBonus + timeBonus;
    game.score += game.landingBonus;
    plane.y = rw.y + 1.8;
    sound.thump();
    const quality = sink < 2.2 && Math.abs(local.across) < 6 ? 'A butter-smooth touchdown on the centreline, mail intact, sun still up.'
      : sink < 4.5 ? 'A firm but happy arrival — the mail sacks barely bounce.'
      : 'A bumpy arrival, but every letter made it home.';
    endFlight(true, quality);
    return;
  }
  if (plane.y <= Math.max(ground, 0) + 1.6) {
    if (ground > 4) {
      endFlight(false, game.phase === 'rings'
        ? 'The hillside arrived first. The rings keep their secret a little longer.'
        : 'So close — the island shoulder caught a wingtip short of the runway.');
    } else {
      endFlight(false, 'A gentle ditching in the sunset sea. The mail is damp, the pilot is fine.');
    }
  }
}

addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (shot) return;
  if (e.code === 'Enter' && (mode === 'title' || mode === 'ended')) startFlight();
  if (e.code === 'KeyR' && mode !== 'title') startFlight();
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (mode === 'flying') mode = 'paused';
    else if (mode === 'paused') mode = 'flying';
  }
  if (e.code === 'KeyC') { cockpit = !cockpit; showToast(cockpit ? 'COCKPIT VIEW' : 'CHASE VIEW', '#ffe9b0', 1.1); }
  if (e.code === 'KeyM') showToast(sound.toggleMute() ? 'SOUND OFF' : 'SOUND ON', '#ffe9b0', 1.1);
});
addEventListener('keyup', (e) => keys.delete(e.code));

function canvasPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) / rect.width * W,
    y: (e.clientY - rect.top) / rect.height * H,
  };
}
canvas.addEventListener('mousemove', (e) => Object.assign(mouse, canvasPos(e)));
canvas.addEventListener('mousedown', (e) => {
  Object.assign(mouse, canvasPos(e));
  mouse.down = true;
  sound.start();
  if (buttonRect && mouse.x >= buttonRect.x && mouse.x <= buttonRect.x + buttonRect.w &&
      mouse.y >= buttonRect.y && mouse.y <= buttonRect.y + buttonRect.h) {
    if (mode === 'paused') mode = 'flying';
    else startFlight();
  }
});
addEventListener('mouseup', () => { mouse.down = false; });

function drawScene() {
  cam.place(plane, cockpit);
  if (shake > 0.01) {
    cam.x += (Math.random() - 0.5) * shake * 2.4;
    cam.y += (Math.random() - 0.5) * shake * 2.4;
  }
  const horizon = drawSky(ctx, cam, simTime);
  drawSea(ctx, cam, world, simTime, horizon);
  drawClouds(ctx, cam, world, simTime);
  drawIslands(ctx, cam, world, simTime);
  drawBoatsAndLight(ctx, cam, world, simTime);
  drawRunway(ctx, cam, world.runway, simTime, game.phase === 'land');

  // Rings far to near so the live one glows over the rest.
  const ringOrder = [...world.rings].sort((a, b) =>
    Math.hypot(b.x - cam.x, b.z - cam.z) - Math.hypot(a.x - cam.x, a.z - cam.z));
  let objectiveScreen = null;
  for (const ring of ringOrder) {
    const state = ring.done ? 'done'
      : game.phase === 'rings' && ring.index === game.ringIndex ? 'next' : 'todo';
    const centre = drawRing(ctx, cam, ring, state, simTime);
    if (state === 'next') objectiveScreen = centre;
  }
  particles.draw(ctx, cam);

  if (cockpit) drawCockpitFrame(ctx, cam, plane, simTime);
  else drawPlane(ctx, cam, plane, simTime);

  drawVignette(ctx, W, H);

  if (mode !== 'title') {
    drawCompass(ctx, W, plane);
    drawMissionCard(ctx, game, plane);
    if (mode === 'flying') {
      const obj = objective();
      const screen = game.phase === 'rings' && objectiveScreen
        ? objectiveScreen
        : cam.project(obj.x, obj.y, obj.z);
      const dist = Math.hypot(plane.x - obj.x, plane.y - obj.y, plane.z - obj.z);
      drawObjectiveArrow(ctx, W, H, screen, dist, obj.label);
    }
  }
  drawDashboard(ctx, W, H, plane, game);
  drawToast(ctx, W, H, toast);

  buttonRect = null;
  if (mode === 'title') buttonRect = drawTitle(ctx, W, H, mouse, simTime);
  else if (mode === 'paused') buttonRect = drawPause(ctx, W, H, mouse);
  else if (mode === 'ended') buttonRect = drawEnd(ctx, W, H, game, mouse);

  // Controls hint, quiet in the corner while flying.
  if (mode === 'flying') {
    ctx.fillStyle = 'rgba(255,233,210,0.66)';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillText('←→ bank · ↑↓ pitch · Shift/Ctrl throttle · Space flaps · C camera · P pause',
      W - 18, H - DASH_H - 18);
  }
}

let lastTs = performance.now();
function frame(ts) {
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  if (!shot) {
    if (mode === 'flying') {
      simTime += dt;
      stepPhysics(dt);
    } else if (mode === 'title') {
      // The title scene drifts: a slow banked circuit over the home islands.
      simTime += dt;
      plane.heading = wrapAngle(plane.heading + dt * 0.055);
      plane.bank = lerp(plane.bank, 0.24, dt);
      plane.x += Math.sin(plane.heading) * plane.speed * dt;
      plane.z += Math.cos(plane.heading) * plane.speed * dt;
      plane.y = 235 + Math.sin(simTime * 0.24) * 26;
    } else if (mode === 'ended') {
      simTime += dt;
      plane.speed = Math.max(0, plane.speed - dt * 9);
      plane.x += Math.sin(plane.heading) * plane.speed * dt;
      plane.z += Math.cos(plane.heading) * plane.speed * dt;
      if (game.phase === 'won') plane.y = world.runway.y + 1.8;
    }
    particles.update(dt);
    if (toast) toast.life -= dt;
    shake = Math.max(0, shake - dt * 1.7);
    sound.update(plane.throttle, plane.speed, mode === 'flying' || mode === 'ended');
  }
  drawScene();
  requestAnimationFrame(frame);
}

reset();
if (shot) poseShot(shot);
requestAnimationFrame(frame);
