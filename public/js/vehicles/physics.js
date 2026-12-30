// Física arcade dos veículos (só roda no cliente de quem dirige; os outros interpolam).
// Convenções: yaw = rotation.y; frente = (sin yaw, cos yaw); esquerda = +X local; virar à esquerda aumenta
// o yaw; pitch negativo = nariz para cima. Estado: sim = { x, y, z, yaw, pitch, roll, vx, vz, vy, yawRate,
// steer, speed, air, rpm (0..1 do giro máximo), throttle, gear, alt, sails, wheelie, donut, slip }.
//
// env.skill (0..1) = perícia de quem dirige/pilota (0,5 = mediano): baixa → o carro derrapa e rabeia nas
// curvas/freadas e o avião/helicóptero "puxa" para os lados (tem que corrigir com A/D).

import { stepSpinner } from './spinner.js'; // V9 (F7): voo do spinner

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (k, dt) => 1 - Math.exp(-k * dt);
/** Ruído suave determinístico em [-1, 1]. */
const wander = (t, s) => Math.sin(t * 1.31 + s) * 0.55 + Math.sin(t * 2.71 + s * 2.3) * 0.3 + Math.sin(t * 5.3 + s * 4.1) * 0.15;

export function newSim(e) {
  const p = e.position, r = e.rotation || [0, 0, 0];
  return {
    x: p[0], y: p[1], z: p[2], yaw: r[1], pitch: r[0], roll: r[2], vx: 0, vz: 0, vy: 0, yawRate: 0, steer: 0, speed: 0, air: false,
    rpm: 0, throttle: 0, gear: 1, shiftT: 0, sails: e.vehicle?.sails ?? 0, ground: p[1], lastGround: p[1], crash: 0, wheelie: 0, donut: false,
    seed: Math.random() * 100, t: 0, bias: Math.random() < 0.5 ? -1 : 1, pushT: 0, lift: 0, slip: 0,
  };
}

/**
 * Um passo de simulação. inp = { fwd, back, left, right, brake(freio de mão), boost(Shift), up, down, jump }.
 * env = { ground(x, z, fromY) → y, water(x, z) → y|null, wind(x, z), fuel, wreck, engine, skill, starting, t }.
 * Retorna { impact } se bateu (velocidade do impacto em m/s, ponto).
 */
export function step(sim, inp, meta, env, dt) {
  const P = meta.phys || {};
  sim.t += dt;
  sim.crash = Math.max(0, sim.crash - dt);
  const engineOk = !env.wreck && env.fuel !== 0 && env.engine !== false && !env.starting;
  const canDrive = meta.noEngine || meta.type === 'mount' || meta.type === 'board' ? !env.wreck : engineOk;
  if (meta.type === 'spinner') return stepSpinner(sim, inp, meta, P, env, dt, canDrive); // V9 (F7)
  if (meta.type === 'heli') return stepHeli(sim, inp, meta, P, env, dt, canDrive);
  if (meta.type === 'plane') return stepPlane(sim, inp, meta, P, env, dt, canDrive);
  if (meta.type === 'boat') return stepBoat(sim, inp, meta, P, env, dt, canDrive);
  return stepGround(sim, inp, meta, P, env, dt, canDrive);
}

/** Rotação/marcha de um veículo terrestre com câmbio automático. */
function gearbox(sim, meta, P, vf, thr, dt, canDrive) {
  const eng = meta._eng || { idle: 0.13, gears: 5 };
  const G = meta.gears || eng.gears || 5;
  const top = P.maxSpeed || 40;
  const v = Math.abs(vf);
  if (!canDrive) { sim.rpm += (0 - sim.rpm) * damp(3, dt); sim.gear = 1; return 1; }
  sim.shiftT = Math.max(0, sim.shiftT - dt);
  if (vf < -0.3) sim.gear = -1;
  else if (sim.gear < 1) sim.gear = 1;
  const gTop = g => top * Math.pow(Math.max(1, g) / G, 0.8);
  let target;
  if (sim.gear === -1) target = eng.idle + (1 - eng.idle) * clamp(v / (top * 0.22), 0, 1);
  else {
    let r = eng.idle + (1 - eng.idle) * clamp(v / gTop(sim.gear), 0, 1.06);
    // embreagem patinando na saída
    if (sim.gear === 1) r = Math.max(r, eng.idle + (thr ? 0.34 : 0) * (1 - clamp(v / (gTop(1) * 0.5), 0, 1)));
    if (sim.shiftT <= 0) {
      if (thr && r > 0.9 && sim.gear < G) { sim.gear++; sim.shiftT = meta.truck ? 0.45 : 0.22; sim.shifted = true; }
      else if (sim.gear > 1 && (r < 0.36 || (!thr && r < 0.45 && v < gTop(sim.gear - 1) * 0.9))) { sim.gear--; sim.shiftT = 0.15; sim.shifted = true; }
    }
    target = eng.idle + (1 - eng.idle) * clamp(v / gTop(sim.gear), 0, 1.06);
    if (sim.gear === 1) target = Math.max(target, eng.idle + (thr ? 0.34 : 0) * (1 - clamp(v / (gTop(1) * 0.5), 0, 1)));
  }
  if (sim.donut) target = Math.max(target, 0.72);
  sim.rpm += (target - sim.rpm) * damp(sim.shiftT > 0 ? 14 : 8, dt);
  // torque: marcha baixa empurra mais; durante a troca, nada
  return sim.shiftT > 0.05 ? 0.15 : 1.25 - 0.5 * (Math.max(1, sim.gear) - 1) / Math.max(1, G - 1);
}

function stepGround(sim, inp, meta, P, env, dt, canDrive) {
  const mount = meta.type === 'mount';
  const board = meta.type === 'board';
  const bike = meta.type === 'bike';
  const hover = meta.hover || 0;
  const skill = env.skill ?? 0.6, lowC = 1 - skill;
  const steerIn = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
  sim.steer += (steerIn - sim.steer) * damp(mount || board ? 10 : 6, dt);
  let fx = Math.sin(sim.yaw), fz = Math.cos(sim.yaw);
  let vf = sim.vx * fx + sim.vz * fz;
  const max = P.maxSpeed || 40;
  let acc = 0;
  const onGround = !sim.air;
  const thr = canDrive && inp.fwd ? 1 : 0;
  // cavalo de pau: Shift + acelerador + virar, devagar (carro e moto)
  const wantDonut = !mount && !board && !meta.pedal && inp.boost && steerIn && thr && Math.abs(vf) < 8;
  sim.donut = !!wantDonut && onGround;
  // empinar (moto): Shift + acelerador
  if (bike && meta.wheelie) {
    const want = inp.boost && thr && !steerIn && vf > 1.5 && vf < 32 && onGround ? 0.5 + 0.08 * Math.sin(sim.t * 3) : 0;
    sim.wheelie += (want - sim.wheelie) * damp(want ? 2.2 : 4, dt);
    if (sim.wheelie < 0.002) sim.wheelie = 0;
  } else if (board) {
    sim.wheelie += ((inp.boost && Math.abs(vf) > 0.5 ? 0.16 : 0) - sim.wheelie) * damp(8, dt); // manual
  } else sim.wheelie = 0;
  let torque = 1;
  if (onGround) {
    if (mount) {
      // marchas: passo → trote (W) → galope (W + Shift); S freia e anda de ré devagar
      const target = !canDrive ? 0 : inp.fwd ? (inp.boost ? max : max * 0.45) : inp.back ? -max * 0.12 : 0;
      acc = clamp((target - vf) * 2.2, -P.brake || -8, P.accel || 6);
    } else if (board) {
      // skate: remadas periódicas com W; S = freio com o pé; rolamento perde velocidade aos poucos
      sim.pushT -= dt;
      if (inp.fwd && sim.pushT <= 0 && vf < max * 0.92) { vf += 1.7 * (1 - vf / max); sim.pushT = 0.75; sim.pushed = true; }
      if (inp.back) acc -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, P.brake || 3.5);
      acc -= Math.sign(vf) * 0.16 + vf * Math.abs(vf) * 0.004;
    } else {
      torque = gearbox(sim, meta, P, vf, thr, dt, canDrive);
      const top = max * (inp.boost && meta.boost ? 1.15 : 1);
      if (thr && !sim.donut) acc += (P.accel || 6) * torque * Math.max(0, 1 - (Math.max(0, vf) / top) ** 2) * (vf < -0.5 ? 2 : 1) * (1 - sim.wheelie * 0.25);
      if (sim.donut) acc += (2.2 - vf) * 2;
      if (inp.back) {
        if (vf > 0.6) acc -= P.brake || 10;
        else if (canDrive) acc -= (P.accel || 6) * 0.55 * Math.max(0, 1 - Math.max(0, -vf) / (top * 0.22));
      }
      if (inp.brake) acc -= Math.sign(vf) * (P.brake || 10) * 0.7;
      if (!thr && !inp.back) acc -= Math.sign(vf) * Math.min(Math.abs(vf) * 4, 0.9 + Math.abs(vf) * 0.05);
    }
    acc -= vf * Math.abs(vf) * 0.0016;
    const before = vf;
    vf += acc * dt;
    // freando de frente com S: para em 0 e a ré começa no quadro seguinte. O limiar (5 cm/s) evita ficar preso
    // com um resto de velocidade minúsculo (1e-19, da projeção) depois de bater/empurrar uma parede — o carro
    // ficava ~4 s parado antes de dar ré (V5, item 4)
    if ((inp.back && before > 0.05 && vf < 0 && !mount && !board) || ((inp.brake || (board && inp.back)) && Math.abs(before) > 1e-3 && Math.sign(before) !== Math.sign(vf))) vf = 0;
    else if (Math.abs(vf) < 1e-6) vf = 0;
    { const dv = vf - (sim.vx * fx + sim.vz * fz); sim.vx += fx * dv; sim.vz += fz * dv; }
    // direção (modelo bicicleta); montarias e motos giram mais fácil em baixa velocidade
    const speedK = clamp(Math.abs(vf) / max, 0, 1);
    let targetRate;
    if (mount) targetRate = sim.steer * (P.turn || 1.8) * (1 - speedK * 0.55) * (vf < -0.1 ? -1 : 1);
    else if (board) targetRate = Math.abs(vf) < 0.5 ? sim.steer * 1.6 : sim.steer * (1.1 + 0.4 * speedK) * Math.min(1, Math.abs(vf) / 1.2) * Math.sign(vf);
    else if (sim.donut) targetRate = steerIn * (bike ? 2.7 : 2.3);
    else {
      const ang = sim.steer * (P.steer || 0.55) * (1 - 0.6 * speedK) * (1 - sim.wheelie * 0.7);
      targetRate = vf * Math.tan(ang) / (meta.wheelbase || 2.6);
      if ((inp.brake || (inp.boost && steerIn && !bike)) && Math.abs(vf) > 5) targetRate *= 1.7; // freio de mão / cavalo de pau em velocidade
    }
    // perícia: perícia baixa rabeia (o traseiro escapa) nas curvas, freadas e aceleradas fortes
    if (!mount && !board && !meta.pedal && Math.abs(vf) > 6 && !sim.donut) {
      const excite = lowC * lowC * (Math.abs(sim.steer) * 0.9 + thr * 0.25 + (inp.back && vf > 3 ? 0.7 : 0) + (inp.brake ? 0.5 : 0)) * Math.min(1, Math.abs(vf) / 22);
      targetRate += wander(sim.t * 1.4, sim.seed) * excite * 1.6;
    }
    const grip = (P.grip || 7) * (inp.brake ? 0.25 : 1) * (sim.donut ? 0.15 : 1);
    sim.yawRate += (targetRate - sim.yawRate) * damp(mount ? 12 : board ? 10 : grip * (0.55 + 0.45 * skill) * 1.1, dt);
  }
  sim.yaw += sim.yawRate * dt;
  fx = Math.sin(sim.yaw); fz = Math.cos(sim.yaw);
  // escorregamento lateral (derrapagem): a aderência remove a velocidade lateral; perícia baixa = menos aderência
  const rx = fz, rz = -fx;
  const vl = sim.vx * rx + sim.vz * rz;
  const skillGrip = mount || board || meta.pedal ? 1 : clamp(0.42 + 0.66 * skill, 0.35, 1.1) + (Math.abs(vf) < 6 ? 0.4 : 0);
  const handbrake = inp.brake || (inp.boost && steerIn && !bike && !mount && !board && Math.abs(vf) > 7);
  const g = onGround ? damp((P.grip || 7) * (handbrake ? 0.18 : 1) * (sim.donut ? 0.08 : 1) * (mount ? 2 : 1) * skillGrip, dt) : 0;
  sim.vx -= rx * vl * g; sim.vz -= rz * vl * g;
  sim.slip = Math.abs(vl) + (sim.donut ? 6 : 0) + (thr && sim.gear === 1 && Math.abs(vf) < 4 && lowC > 0.6 && !mount && !board ? 2 : 0);
  sim.speed = sim.vx * fx + sim.vz * fz;
  // posição + chão (amostras: centro, frente, trás; laterais só para carros)
  const nx = sim.x + sim.vx * dt, nz = sim.z + sim.vz * dt;
  const L = (meta.size?.[2] || 4) * 0.42, W = (meta.size?.[0] || 1.8) * 0.4;
  const from = sim.y - hover + 1.4;
  let h = env.ground(nx, nz, from);
  let hf = env.ground(nx + fx * L, nz + fz * L, from);
  let hb = env.ground(nx - fx * L, nz - fz * L, from);
  const narrow = mount || bike || board;
  let hl = narrow ? h : env.ground(nx + fz * W, nz - fx * W, from);
  let hr = narrow ? h : env.ground(nx - fz * W, nz + fx * W, from);
  if (hover) {
    // levitação: flutua sobre o chão E sobre a água
    const w = env.water(nx, nz);
    if (w !== null) { h = Math.max(h, w); hf = Math.max(hf, w); hb = Math.max(hb, w); hl = hr = h; }
  }
  const ground = Math.max(h, (hf + hb) / 2);
  let res = null;
  const stepMax = hover ? hover + 0.6 : mount ? 0.7 : board ? 0.25 : 0.55;
  if (ground + hover - sim.y > stepMax && !sim.air) {
    // degrau alto demais: bate
    res = { impact: Math.abs(sim.speed), normal: [-fx * Math.sign(sim.speed || 1), -fz * Math.sign(sim.speed || 1)] };
    sim.vx *= -0.2; sim.vz *= -0.2;
  } else { sim.x = nx; sim.z = nz; }
  if (hover) {
    // sobe com Espaço, desce com Ctrl (até 4 m acima do normal)
    sim.lift = clamp(sim.lift + ((inp.up ? 1 : 0) - (inp.down ? 1 : 0)) * dt * 1.6, 0, 4);
    const ty = ground + hover + sim.lift;
    sim.y += (ty - sim.y) * damp(3, dt);
    sim.air = false; sim.vy = 0;
  } else {
    if (inp.jump && (mount || board) && !sim.air && (P.jump || 0) > 0) { sim.vy = P.jump || 4.5; sim.air = true; sim.jumped = true; }
    if (sim.air) {
      sim.vy -= 9.81 * dt;
      sim.y += sim.vy * dt;
      if (sim.y <= ground) {
        if (sim.vy < -7) res = { impact: -sim.vy * 0.6, land: true };
        else if (board || mount) sim.landed = true;
        sim.y = ground; sim.vy = 0; sim.air = false;
      }
    } else {
      // moto empinada: gira em torno da roda traseira, então o centro sobe junto
      const wl = sim.wheelie > 0 ? Math.abs(meta.rearAxle || L) * Math.sin(sim.wheelie) * 0.98 : 0;
      const vyG = (ground - sim.ground) / Math.max(dt, 1e-3);
      if (ground + wl < sim.y - 0.25 && Math.abs(sim.speed) > 6) { sim.air = true; sim.vy = Math.max(0, sim.lastVy || 0); }
      else { sim.y += (ground + wl - sim.y) * damp(18, dt); sim.lastVy = clamp(vyG, -20, 20); }
    }
  }
  sim.ground = ground;
  // inclinação pelo terreno + rolagem/arfagem pela aceleração (só visual)
  const wb = L * 2;
  const tp = Math.atan2(hb - hf, wb), tr = Math.atan2(hl - hr, W * 2);
  let lean = 0;
  if (bike || board) lean = sim.donut ? -steerIn * 0.22 : -clamp(sim.speed * sim.yawRate / 9.81, -0.7, 0.7) * (board ? 0.4 : 1);
  else if (!mount) lean = clamp(sim.speed * sim.yawRate * 0.012, -0.08, 0.08);
  // moto empinada: gira em torno da roda traseira
  const wh = sim.wheelie;
  sim.pitch += ((sim.air ? -sim.vy * 0.02 : tp) - clamp(acc * 0.004, -0.04, 0.04) - wh - sim.pitch) * damp(8, dt);
  sim.roll += (-tr * (mount ? 0.2 : 1) + lean - sim.roll) * damp(bike ? 4 : 8, dt);
  if (mount || board || meta.pedal) sim.rpm += ((canDrive ? 0.15 + 0.85 * Math.abs(sim.speed) / max : 0) - sim.rpm) * damp(4, dt);
  sim.throttle = thr;
  return res;
}

function stepBoat(sim, inp, meta, P, env, dt, canDrive) {
  const water = env.water(sim.x, sim.z);
  const afloat = water !== null;
  const lowC = 1 - (env.skill ?? 0.6);
  const steerIn = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
  sim.steer += (steerIn - sim.steer) * damp(4, dt);
  let fx = Math.sin(sim.yaw), fz = Math.cos(sim.yaw);
  let vf = sim.vx * fx + sim.vz * fz;
  const max = P.maxSpeed || 20;
  let acc = 0;
  if (meta.sail) {
    // velas: W iça, S recolhe; empuxo pelo vento conforme o ângulo
    sim.sails = clamp(sim.sails + ((inp.fwd ? 1 : 0) - (inp.back ? 1 : 0)) * dt * 0.5, 0, 1);
    const w = env.wind(sim.x, sim.z);
    const ws = Math.max(0.15, w.strength);
    const wa = Math.atan2(w.dir[0], w.dir[1]);
    let rel = wa - sim.yaw; rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const eff = Math.max(0.12, 0.35 + 0.65 * Math.cos(rel)) * (Math.abs(rel) > 2.6 ? 0.3 : 1); // contra o vento rende pouco
    sim.windRel = rel; sim.windStrength = ws;
    acc = (P.accel || 1.5) * sim.sails * ws * eff * 2.2 - vf * 0.12;
    if (inp.brake) acc -= vf * 0.6;
  } else {
    if (canDrive && inp.fwd) acc += (P.accel || 5) * Math.max(0, 1 - (vf / max) ** 2);
    if (inp.back) acc -= vf > 0.5 ? (P.brake || 3) : (canDrive ? (P.accel || 5) * 0.4 : 0);
    acc -= vf * Math.abs(vf) * 0.006 + vf * 0.15;
  }
  if (!afloat) acc = -vf * 6; // encalhado
  vf += acc * dt;
  { const dv = vf - (sim.vx * fx + sim.vz * fz); sim.vx += fx * dv; sim.vz += fz * dv; }
  let rudder = sim.steer * (P.turn || 0.6) * (0.25 + clamp(Math.abs(vf) / max, 0, 1)) * (vf < -0.2 ? -1 : 1);
  rudder += wander(sim.t * 0.7, sim.seed) * lowC * lowC * 0.35 * clamp(Math.abs(vf) / max, 0, 1);
  sim.yawRate += (rudder - sim.yawRate) * damp(1.6, dt);
  sim.yaw += sim.yawRate * dt;
  fx = Math.sin(sim.yaw); fz = Math.cos(sim.yaw);
  const vl = sim.vx * fz - sim.vz * fx;
  const g = damp(P.grip || 1.6, dt);
  sim.vx -= fz * vl * g; sim.vz += fx * vl * g;
  sim.speed = sim.vx * fx + sim.vz * fz;
  sim.slip = Math.abs(vl);
  const nx = sim.x + sim.vx * dt, nz = sim.z + sim.vz * dt;
  if (env.water(nx, nz) === null && afloat) { sim.vx *= -0.3; sim.vz *= -0.3; return { impact: Math.abs(sim.speed) * 0.5, aground: true }; }
  sim.x = nx; sim.z = nz;
  const t = env.t || 0;
  const wy = afloat ? water : env.ground(sim.x, sim.z, sim.y + 2);
  const bob = afloat ? Math.sin(t * 1.3 + sim.x * 0.3) * 0.05 + Math.sin(t * 0.7 + sim.z * 0.2) * 0.04 : 0;
  sim.y += (wy - (meta.draft || 0.2) + bob - sim.y) * damp(4, dt);
  const sp = clamp(sim.speed / max, -1, 1);
  sim.pitch += ((meta.sail ? 0 : -sp * 0.09) + Math.sin(t * 1.1) * 0.012 * (afloat ? 1 : 0) - sim.pitch) * damp(3, dt);
  sim.roll += (sim.yawRate * sp * (meta.sail ? -0.25 : 0.5) + Math.sin(t * 0.9 + 1) * 0.02 * (afloat ? 1 : 0) + (meta.sail ? -(sim.sails * Math.sin(sim.windRel || 0) * (sim.windStrength || 0) * 0.06) : 0) - sim.roll) * damp(2.5, dt);
  sim.rpm += ((canDrive && !meta.sail ? 0.08 + 0.85 * Math.abs(sp) + (inp.fwd ? 0.25 : 0) : 0) - sim.rpm) * damp(3, dt);
  sim.throttle = inp.fwd ? 1 : 0;
  sim.aground = !afloat;
  return null;
}

function stepHeli(sim, inp, meta, P, env, dt, canDrive) {
  const g = env.ground(sim.x, sim.z, sim.y + 0.5);
  const lowC = 1 - (env.skill ?? 0.6);
  sim.rpm += ((canDrive ? 1 : 0) - sim.rpm) * damp(0.5, dt);
  const lift = sim.rpm > 0.85;
  const steerIn = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
  const airborne = sim.y > g + 0.15;
  // perícia baixa: a cauda gira sozinha e o helicóptero escorrega de lado
  const yawDrift = airborne ? wander(sim.t * 0.8, sim.seed) * lowC * lowC * 0.9 + sim.bias * lowC * lowC * 0.25 : 0;
  sim.yawRate += (steerIn * 1.1 + yawDrift - sim.yawRate) * damp(3, dt);
  if (sim.y > g + 0.2 || lift) sim.yaw += sim.yawRate * dt;
  const fwdIn = (inp.fwd ? 1 : 0) - (inp.back ? 1 : 0);
  const fx = Math.sin(sim.yaw), fz = Math.cos(sim.yaw);
  if (airborne) {
    sim.vx += fx * fwdIn * (P.accel || 8) * dt;
    sim.vz += fz * fwdIn * (P.accel || 8) * dt;
    const side = wander(sim.t * 0.6, sim.seed + 9) * lowC * lowC * 3.2 + sim.bias * lowC * lowC * 1.2;
    sim.vx += fz * side * dt; sim.vz -= fx * side * dt;
  }
  const drag = damp(airborne ? 0.55 : 6, dt);
  sim.vx -= sim.vx * drag; sim.vz -= sim.vz * drag;
  const vIn = (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
  const targetVy = lift ? vIn * (P.climb || 5) + (airborne ? wander(sim.t * 1.1, sim.seed + 3) * lowC * lowC * 1.4 : 0) : -4;
  sim.vy += (targetVy - sim.vy) * damp(2, dt);
  sim.x += sim.vx * dt; sim.z += sim.vz * dt;
  sim.y += sim.vy * dt;
  let res = null;
  if (sim.y <= g) { if (sim.vy < -6) res = { impact: -sim.vy, land: true }; sim.y = g; sim.vy = Math.max(0, sim.vy); }
  sim.y = Math.min(sim.y, (P.ceiling || 150));
  const vf = sim.vx * fx + sim.vz * fz, vl = sim.vx * fz - sim.vz * fx;
  sim.speed = vf;
  sim.pitch += ((airborne ? fwdIn * 0.18 + vf * 0.006 : 0) - sim.pitch) * damp(3, dt);
  sim.roll += ((airborne ? -sim.yawRate * 0.12 + vl * 0.01 : 0) - sim.roll) * damp(3, dt);
  sim.air = airborne;
  sim.alt = sim.y - g;
  sim.throttle = clamp(0.4 + vIn * 0.6 + Math.abs(fwdIn) * 0.3, 0, 1);
  return res;
}

function stepPlane(sim, inp, meta, P, env, dt, canDrive) {
  const g = env.ground(sim.x, sim.z, sim.y + 0.5);
  const lowC = 1 - (env.skill ?? 0.6);
  sim.throttle = clamp((sim.throttle || 0) + ((inp.fwd ? 1 : 0) - (inp.back ? 1 : 0)) * dt * 0.6, 0, 1);
  if (!canDrive) sim.throttle = 0;
  sim.rpm += (sim.throttle - sim.rpm) * damp(2, dt);
  const max = P.maxSpeed || 60, vRot = P.vRot || 24;
  let v = Math.max(0, sim.speed || 0);
  const onGround = sim.y <= g + 0.05 && !sim.air;
  v += (sim.rpm * (P.accel || 7) * (1 - (v / max) ** 2) - v * 0.02 - (onGround ? (inp.back && sim.throttle < 0.05 ? 6 : 0.4) : 0) + (onGround ? 0 : -Math.sin(sim.pitch) * 9.81 * 0.6)) * dt;
  v = clamp(v, 0, max * 1.2);
  const steerIn = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
  const pitchIn = (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
  let res = null;
  if (onGround) {
    sim.roll += (0 - sim.roll) * damp(5, dt);
    // na pista: perícia baixa faz o avião puxar para um lado na corrida de decolagem
    const pull = lowC * lowC * (sim.bias * 0.5 + wander(sim.t, sim.seed) * 0.4) * Math.min(1, v / 15);
    sim.yawRate = (steerIn * 0.6 + pull) * Math.min(1, v / 6) * (1 - Math.min(0.7, v / max));
    sim.yaw += sim.yawRate * dt;
    sim.pitch += ((pitchIn > 0 && v > vRot ? -0.18 : 0) - sim.pitch) * damp(3, dt);
    if (pitchIn > 0 && v > vRot) { sim.air = true; sim.y = g + 0.1; }
    else sim.y = g;
  } else {
    // no ar: perícia baixa = o avião rola/puxa para os lados sozinho (corrija com A/D) e o nariz oscila
    const pullRoll = lowC * lowC * (sim.bias * 0.45 + wander(sim.t * 0.9, sim.seed) * 0.55);
    sim.roll += (steerIn * -0.7 - pullRoll - sim.roll) * damp(2, dt);
    sim.yawRate = -Math.tan(sim.roll) * 9.81 / Math.max(10, v) * 0.9 + lowC * lowC * wander(sim.t * 0.6, sim.seed + 5) * 0.12;
    sim.yaw += sim.yawRate * dt;
    const stall = v < vRot * 0.75;
    const pitchWander = lowC * lowC * wander(sim.t * 1.2, sim.seed + 11) * 0.18;
    sim.pitch += ((stall ? 0.35 : -pitchIn * 0.45 + pitchWander) - sim.pitch) * damp(stall ? 1 : 1.5, dt);
    sim.y += -Math.sin(sim.pitch) * v * dt - (stall ? 3 * dt : 0);
    if (sim.y <= g + 0.05) {
      const hard = v > max * 0.8 || sim.pitch > 0.25 || Math.abs(sim.roll) > 0.5;
      res = { impact: hard ? v * 0.8 : 0, land: true };
      sim.y = g; sim.air = false; sim.pitch = 0;
      if (hard) v *= 0.3;
    }
  }
  const fx = Math.sin(sim.yaw) * Math.cos(sim.pitch), fz = Math.cos(sim.yaw) * Math.cos(sim.pitch);
  sim.vx = fx * v; sim.vz = fz * v;
  sim.x += sim.vx * dt; sim.z += sim.vz * dt;
  sim.speed = v;
  sim.alt = sim.y - g;
  sim.pitchIn = pitchIn;
  sim.y = Math.min(sim.y, P.ceiling || 300);
  return res;
}

// ------------------------------------------------------------------ colisões 2D
/** Círculos que aproximam o veículo (locais [x, z], raio). */
export function hullCircles(meta) {
  const [w, , l] = meta.size || [1.8, 1.5, 4.5];
  const r = Math.max(0.25, Math.min(w, l) / 2 * 0.95);
  const n = Math.max(1, Math.round(l / (r * 1.6)));
  const out = [];
  for (let i = 0; i < n; i++) out.push([0, n === 1 ? 0 : -l / 2 + r + (i * (l - 2 * r)) / (n - 1), r]);
  return out;
}

/**
 * Resolve colisão contra segmentos (paredes etc.) e outros círculos dinâmicos.
 * segs: [{a, b, bottom, top, move, id}] (já filtrados por proximidade), skip(id) → ignora, others: [{x, z, r, id}].
 * Retorna o maior impacto { impact, nx, nz, id, point } ou null. Ajusta sim.x/z e velocidade.
 */
export function collide(sim, meta, segs, skip, others, yMin, yMax, nOthers = others.length) {
  const circles = meta._circles || (meta._circles = hullCircles(meta));
  const s = Math.sin(sim.yaw), c = Math.cos(sim.yaw);
  let best = null;
  for (let iter = 0; iter < 2; iter++) {
    for (const [lx, lz, r] of circles) {
      const cx = sim.x + lx * c + lz * s, cz = sim.z - lx * s + lz * c;
      for (let k = 0; k < segs.length; k++) {
        const sg = segs[k];
        if (!sg.move || skip(sg.id)) continue;
        if ((sg.top ?? 99) < yMin || (sg.bottom ?? 0) > yMax) continue;
        const ax = sg.a[0], az = sg.a[1], bx = sg.b[0], bz = sg.b[1];
        const dx = bx - ax, dz = bz - az;
        const l2 = dx * dx + dz * dz;
        let t = l2 > 0 ? ((cx - ax) * dx + (cz - az) * dz) / l2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ax + dx * t, pz = az + dz * t;
        let nx = cx - px, nz = cz - pz;
        const d = Math.hypot(nx, nz);
        const rr = r + (sg.thickness || 0.1) / 2;
        if (d >= rr || d < 1e-6) continue;
        nx /= d; nz /= d;
        const pen = rr - d;
        sim.x += nx * pen; sim.z += nz * pen;
        best = hit(sim, nx, nz, best, sg.id, px, pz, null);
      }
      for (let k = 0; k < nOthers; k++) {
        const o = others[k];
        let nx = cx - o.x, nz = cz - o.z;
        const d = Math.hypot(nx, nz);
        const rr = r + o.r;
        if (d >= rr || d < 1e-6) continue;
        nx /= d; nz /= d;
        // V8 (2.3b): "fantasma" (token a pé): o carro passa por cima — só registra o impacto (atropelamento), sem empurrar nem
        // refletir a velocidade; um choque sólido (parede, outro veículo) vale mais que o fantasma
        if (o.ghost) {
          const vn = sim.vx * nx + sim.vz * nz;
          if (vn < 0 && (!best || (best.other?.ghost && -vn > best.impact))) best = { impact: -vn, nx, nz, id: o.id, point: [o.x + nx * o.r, o.z + nz * o.r], other: o };
          continue;
        }
        const pen = rr - d;
        sim.x += nx * pen * (o.soft ? 0.5 : 1); sim.z += nz * pen * (o.soft ? 0.5 : 1);
        best = hit(sim, nx, nz, best, o.id, o.x + nx * o.r, o.z + nz * o.r, o);
      }
    }
  }
  return best;
}
function hit(sim, nx, nz, best, id, px, pz, other) {
  const vn = sim.vx * nx + sim.vz * nz;
  if (vn < 0) {
    const e = 0.25;
    sim.vx -= (1 + e) * vn * nx; sim.vz -= (1 + e) * vn * nz;
    sim.vx *= 0.92; sim.vz *= 0.92;
    sim.yawRate *= 0.6;
    const impact = -vn;
    if (!best || best.other?.ghost || impact > best.impact) return { impact, nx, nz, id, point: [px, pz], other };
  }
  return best;
}
