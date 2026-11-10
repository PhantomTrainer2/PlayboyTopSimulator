// Simulação física pura dos dados (cannon-es). Sem DOM/WebGL — roda também no Node.
// Simula de forma síncrona até todos repousarem (sleep), lê a face superior e grava
// keyframes compactos (30 fps) para reprodução idêntica em todos os clientes.
import * as CANNON from 'cannon-es';
import { getDieShape, kindsForSides, readFace } from './diceGeometry.js';
import { randomDie, seededRandom } from '../../core/util.js';

const STEP = 1 / 60;
const FPS = 30;
const MAX_TIME = 8;           // segundos de simulação no máximo
const GRAVITY = -9.82 * 4;    // gravidade escalada (dados de ~1 unidade)
const COCKED_DOT = 0.9;       // abaixo disso o dado está "encavalado"
const MAX_NUDGES = 3;

const r3 = v => Math.round(v * 1000) / 1000;

function cryptoSeed() {
  const buf = new Uint32Array(1);
  globalThis.crypto.getRandomValues(buf);
  return buf[0];
}

/** Quaternion uniforme aleatório (método de Shoemake). */
function randomQuat(rnd) {
  const u1 = rnd(), u2 = rnd() * Math.PI * 2, u3 = rnd() * Math.PI * 2;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  return new CANNON.Quaternion(a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3));
}

/** Remove quadros finais repetidos (dado já parado); o player mantém o último quadro. */
function trimTail(fr) {
  const n = fr.length / 7;
  const last = (n - 1) * 7;
  let keep = n;
  for (let i = n - 2; i >= 0; i--) {
    let same = true;
    for (let c = 0; c < 7; c++) if (fr[i * 7 + c] !== fr[last + c]) { same = false; break; }
    if (!same) break;
    keep = i + 1;
  }
  return fr.slice(0, keep * 7);
}

function makeConvex(shape) {
  return new CANNON.ConvexPolyhedron({
    vertices: shape.vertices.map(v => new CANNON.Vec3(v[0], v[1], v[2])),
    faces: shape.faces.map(f => f.slice()),
  });
}

function addPlane(world, material, position, euler) {
  const body = new CANNON.Body({ mass: 0, material, shape: new CANNON.Plane() });
  body.position.set(position[0], position[1], position[2]);
  body.quaternion.setFromEuler(euler[0], euler[1], euler[2]);
  world.addBody(body);
  return body;
}

/**
 * Simula uma rolagem física.
 * @param {{sides:number}[]} requests  um dado por request (d100 usa 2 corpos físicos)
 * @param {{seed?:number, trayWidth?:number, trayDepth?:number, maxDice?:number}} opts
 * @returns {{ values:number[], anim:object|null }}
 */
export function simulateRoll(requests, opts = {}) {
  const W = opts.trayWidth ?? 20;
  const D = opts.trayDepth ?? 12;
  const maxDice = opts.maxDice ?? 20;
  const rnd = seededRandom(opts.seed ?? cryptoSeed());

  const values = new Array(requests.length).fill(0);
  const physical = [];
  let used = 0;
  requests.forEach((r, i) => {
    const sides = Math.max(1, (r && r.sides) | 0);
    const kinds = kindsForSides(sides);
    if (!kinds || used + kinds.length > maxDice) { values[i] = randomDie(sides); return; }
    used += kinds.length;
    for (const kind of kinds) physical.push({ req: i, sides, kind, shape: getDieShape(kind) });
  });
  if (!physical.length) return { values, anim: null };

  // ---- mundo ----
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, GRAVITY, 0), allowSleep: true });
  world.solver.iterations = 12;
  const diceMat = new CANNON.Material('dado');
  const floorMat = new CANNON.Material('mesa');
  const wallMat = new CANNON.Material('borda');
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, floorMat, { friction: 0.3, restitution: 0.35 }));
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, wallMat, { friction: 0.05, restitution: 0.75 }));
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, diceMat, { friction: 0.12, restitution: 0.45 }));

  addPlane(world, floorMat, [0, 0, 0], [-Math.PI / 2, 0, 0]);          // chão (normal +Y)
  addPlane(world, wallMat, [-W / 2, 0, 0], [0, Math.PI / 2, 0]);       // normal +X
  addPlane(world, wallMat, [W / 2, 0, 0], [0, -Math.PI / 2, 0]);       // normal -X
  addPlane(world, wallMat, [0, 0, -D / 2], [0, 0, 0]);                 // normal +Z
  addPlane(world, wallMat, [0, 0, D / 2], [0, Math.PI, 0]);            // normal -Z

  // ---- arremesso: de uma borda aleatória em direção ao centro ----
  const ang = rnd() * Math.PI * 2;
  const dir = [Math.cos(ang), Math.sin(ang)];
  const perp = [-dir[1], dir[0]];
  const hw = W / 2 - 1.6, hd = D / 2 - 1.6;
  const s = Math.min(hw / Math.max(Math.abs(dir[0]), 1e-6), hd / Math.max(Math.abs(dir[1]), 1e-6));
  const start = [-dir[0] * s, -dir[1] * s];
  const perRow = 5;

  physical.forEach((d, k) => {
    const row = Math.floor(k / perRow);
    const col = (k % perRow) - (Math.min(perRow, physical.length) - 1) / 2;
    const lateral = col * 1.35 + (rnd() - 0.5) * 0.3;
    const x = Math.max(-W / 2 + 1.1, Math.min(W / 2 - 1.1, start[0] + perp[0] * lateral));
    const z = Math.max(-D / 2 + 1.1, Math.min(D / 2 - 1.1, start[1] + perp[1] * lateral));
    const y = 2.6 + row * 1.6 + rnd() * 0.8;

    const body = new CANNON.Body({
      mass: d.kind === 'd4' ? 0.8 : 1,
      material: diceMat,
      shape: makeConvex(d.shape),
      linearDamping: 0.1,
      angularDamping: 0.1,
      sleepSpeedLimit: 0.3,
      sleepTimeLimit: 0.25,
    });
    body.position.set(x, y, z);
    body.quaternion.copy(randomQuat(rnd));
    const speed = 13 + rnd() * 9;
    const side = (rnd() - 0.5) * 5;
    body.velocity.set(dir[0] * speed + perp[0] * side, -1.5 + rnd() * 3, dir[1] * speed + perp[1] * side);
    const spin = () => (rnd() < 0.5 ? -1 : 1) * (8 + rnd() * 14);
    body.angularVelocity.set(spin(), spin(), spin());
    world.addBody(body);
    d.body = body;
  });

  // ---- simulação + gravação ----
  const frames = physical.map(() => []);
  const record = () => {
    physical.forEach((d, k) => {
      const p = d.body.position, q = d.body.quaternion;
      frames[k].push(r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w));
    });
  };
  const quatArr = b => [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w];
  const allSleeping = () => physical.every(d => d.body.sleepState === CANNON.Body.SLEEPING);

  record();
  const maxSteps = Math.round(MAX_TIME / STEP);
  const stepsPerFrame = Math.round(1 / (STEP * FPS));
  const damp1 = Math.round(2.5 / STEP), damp2 = Math.round(4 / STEP);
  let step = 0, nudges = 0;
  while (step < maxSteps) {
    world.step(STEP);
    step++;
    if (step % stepsPerFrame === 0) record();
    // amortecimento progressivo: corta "caudas" longas de dados que não param
    if (step === damp1 || step === damp2) {
      const k = step === damp1 ? 0.3 : 0.75;
      for (const d of physical) { d.body.linearDamping = Math.max(d.body.linearDamping, k); d.body.angularDamping = Math.max(d.body.angularDamping, k); }
    }
    if (step > 20 && allSleeping()) {
      const cocked = physical.filter(d => readFace(d.shape, quatArr(d.body)).dot < COCKED_DOT);
      if (!cocked.length || nudges >= MAX_NUDGES) break;
      nudges++;
      for (const d of cocked) {
        d.body.wakeUp();
        d.body.velocity.set((rnd() - 0.5) * 2, 4 + rnd() * 2, (rnd() - 0.5) * 2);
        d.body.angularVelocity.set((rnd() - 0.5) * 12, (rnd() - 0.5) * 12, (rnd() - 0.5) * 12);
      }
    }
  }
  if (step % stepsPerFrame !== 0) record();

  // ---- leitura das faces ----
  const faceValues = physical.map(d => d.shape.values[readFace(d.shape, quatArr(d.body)).face]);
  const groups = new Map();
  physical.forEach((d, k) => {
    if (!groups.has(d.req)) groups.set(d.req, []);
    groups.get(d.req).push({ kind: d.kind, value: faceValues[k] });
  });
  for (const [req, parts] of groups) {
    if (parts.length === 1) { values[req] = parts[0].value; continue; }
    // d100: dezenas + unidades; 00 + 0 = 100
    const tens = parts.find(p => p.kind === 'd10t');
    const units = parts.find(p => p.kind === 'd10u');
    const total = (tens.value % 10) * 10 + (units.value % 10);
    values[req] = total === 0 ? 100 : total;
  }

  const total = frames[0].length / 7;
  const anim = {
    v: 1,
    fps: FPS,
    tray: [r3(W), r3(D)],
    count: total, // nº de quadros da rolagem inteira
    dice: physical.map((d, k) => ({ req: d.req, sides: d.sides, kind: d.kind, value: faceValues[k], frames: trimTail(frames[k]) })),
  };
  return { values, anim };
}
