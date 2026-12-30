// V9 (F7) — física do spinner em Node puro (sem navegador nem servidor): decolagem, aceleração, freio, altura mantida,
// tabuleiro, paredes, borda do mapa e carro/helicóptero/avião idênticos ao último commit; e o servidor (sync, sair no ar,
// roubo de baixo, queda sem piloto), num servidor próprio que o teste sobe e encerra.
// Uso: node tools/qa/tests/y9_f7_spinner_node.mjs [--fisica | --servidor]
//   VTT_ROOT=<outra cópia> roda o servidor de lá (prova de que reprova no último commit, com --servidor).
import { execFileSync, spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const load = rel => import(pathToFileURL(path.join(ROOT, rel)).href);
const only = process.argv[2] || '';

const checks = [];
const ck = (n, ok, d) => { checks.push({ n, ok: !!ok }); console.log(ok ? 'ok  ' : 'FAIL', n, d === undefined ? '' : JSON.stringify(d)); };
const r3 = n => Math.round(n * 1000) / 1000;

async function physics() {
const PH = await load('public/js/vehicles/physics.js');
const { SPINNER } = await load('public/js/vehicles/spinner.js');
const meta = { type: 'spinner', size: [SPINNER.wid, SPINNER.hgt, SPINNER.len], sound: 'rotor', phys: { maxSpeed: SPINNER.vMax, accel: SPINNER.accel } };
/** Mundo de caixas [x0, x1, y0, y1, z0, z1]; chão em y = 0. */
function world(boxes = [], bounds = null) {
  const inside = (b, x, z) => x >= b[0] && x <= b[1] && z >= b[4] && z <= b[5];
  return {
    boxes, bounds, fuel: null, engine: true, wreck: false, skill: 0.6,
    ground: () => 0, water: () => null, wind: () => ({ dir: [0, 1], strength: 0 }),
    solidGround: (x, z, fromY) => { let y = 0; for (const b of boxes) if (b[3] <= fromY && b[3] > y && inside(b, x, z)) y = b[3]; return y; },
    solidCeil: (x, z, fromY, max) => { let y = Infinity; for (const b of boxes) if (b[2] >= fromY && b[2] <= fromY + max && b[2] < y && inside(b, x, z)) y = b[2]; return y; },
  };
}
const sim0 = (x = 0, y = 0, z = 0, yaw = 0) => { const s = PH.newSim({ position: [x, y, z], rotation: [0, yaw, 0], vehicle: {} }); s.seed = 12.3; s.bias = 1; return s; };
const DT = 1 / 60;
const run = (s, env, inp, secs, each) => { let res = null; for (let t = 0; t < secs - 1e-9; t += DT) { const r = PH.step(s, inp, meta, env, DT); if (r) res = r; if (each && each(t + DT, r) === false) break; } return res; };

// ------------------------------------------------ decolar, acelerar, frear, pairar
{
  const env = world(), s = sim0();
  let takeoff = null;
  run(s, env, { up: true }, 4, t => { if (takeoff === null && s.alt >= 0.15) takeoff = t; return takeoff === null; });
  ck('decola em ≤ 1,6 s', takeoff !== null && takeoff <= 1.6, r3(takeoff));
  run(s, env, { up: true }, 3);
  run(s, env, {}, 2);
  const y0 = s.y; let dev = 0;
  run(s, env, {}, 10, () => { dev = Math.max(dev, Math.abs(s.y - y0)); });
  ck('sem comando varia ≤ 0,05 m de altura em 10 s', dev <= 0.05, { y: r3(y0), dev: r3(dev) });
  let t25 = null;
  run(s, env, { fwd: true }, 8, t => { if (s.speed >= 25) t25 = t; return t25 === null; });
  ck('0 a 25 m/s em ≤ 4,5 s', t25 !== null && t25 <= 4.5, r3(t25));
  run(s, env, { fwd: true }, 2);
  ck('velocidade máxima 28 m/s', Math.abs(s.speed - SPINNER.vMax) < 0.05, r3(s.speed));
  let tStop = null;
  run(s, env, {}, 8, t => { if (Math.hypot(s.vx, s.vz) < 0.05) tStop = t; return tStop === null; });
  ck('para sozinho em ≤ 3,5 s', tStop !== null && tStop <= 3.5, r3(tStop));
  run(s, env, {}, 1);
  ck('nivela sozinho', Math.abs(s.pitch) < 0.01 && Math.abs(s.roll) < 0.01, { pitch: r3(s.pitch), roll: r3(s.roll) });
  run(s, env, { up: true }, 30);
  ck('teto de voo 120 m', s.y <= 120 + 1e-6 && s.y > 119, r3(s.y));
}
// ------------------------------------------------ no chão não anda nem gira
{
  const env = world(), s = sim0();
  run(s, env, {}, 2);
  run(s, env, { fwd: true, left: true }, 3);
  ck('no chão não anda nem gira', Math.hypot(s.x, s.z) < 1e-6 && s.yaw === 0 && s.y === 0, { x: r3(s.x), z: r3(s.z), yaw: r3(s.yaw) });
}
// ------------------------------------------------ pousar sem dano; sem motor desce devagar
{
  const env = world(), s = sim0();
  run(s, env, { up: true }, 4);
  let impact = 0;
  run(s, env, { down: true }, 8, (t, r) => { impact = Math.max(impact, r?.impact || 0); });
  ck('pouso com descida normal não dá impacto', s.y === 0 && impact === 0, { y: s.y, impact });
  run(s, env, { up: true }, 4);
  const y = s.y; env.engine = false; let vmin = 0;
  run(s, env, {}, 2, () => { vmin = Math.min(vmin, s.vy); });
  ck('sem motor no ar desce a ~3 m/s', s.y < y - 3 && vmin >= -3.01, { de: r3(y), para: r3(s.y), vmin: r3(vmin) });
}
// ------------------------------------------------ tabuleiro a 6,2 m
{
  const deck = [-60, 60, 6.2, 7.15, -3, 3];
  const env = world([deck]), s = sim0();
  let top = 0, impact = 0;
  run(s, env, { up: true }, 6, (t, r) => { top = Math.max(top, s.y + SPINNER.hgt); impact = Math.max(impact, r?.impact || 0); });
  ck('sob o tabuleiro o topo para a ≥ 0,1 m dele, sem batida', top <= 6.2 - 0.1 && top > 5.8 && impact === 0, { topo: r3(top), impact });
  // de lado, na altura do tabuleiro: não entra
  const s2 = sim0(0, 0, -15);
  run(s2, env, { up: true }, 1.9);
  run(s2, env, {}, 1);
  const y2 = s2.y;
  run(s2, env, { fwd: true }, 4);
  ck('voando contra o tabuleiro de lado, para antes dele', s2.z + 2.2 <= -3 + 1e-6 && Math.abs(s2.y - y2) < 0.05, { y: r3(y2), bico: r3(s2.z + 2.2) });
  // por cima passa; descendo pousa em cima
  const s3 = sim0(0, 0, -9);
  run(s3, env, { up: true }, 2.6);
  run(s3, env, {}, 1);
  const slow = {};
  for (let t = 0; t < 8 && s3.z < -1; t += DT) { slow.fwd = s3.speed < 2; PH.step(s3, slow, meta, env, DT); }
  run(s3, env, {}, 3);
  run(s3, env, { down: true }, 6);
  ck('pousa em cima do tabuleiro', Math.abs(s3.y - 7.15) < 1e-3 && !s3.air, { y: r3(s3.y), z: r3(s3.z) });
}
// ------------------------------------------------ borda do mapa
{
  const env = world([], { x0: -30, z0: -30, x1: 30, z1: 30 }), s = sim0();
  run(s, env, { up: true }, 2);
  let edge = false, impact = 0;
  run(s, env, { fwd: true }, 6, (t, r) => { edge = edge || s.edge; impact = Math.max(impact, r?.impact || 0); });
  ck('para na borda do mapa com velocidade zero, sem impacto', edge && s.z <= 30 - SPINNER.len / 2 + 1e-6 && Math.abs(s.vz) < 0.2 && impact === 0, { z: r3(s.z), vz: r3(s.vz), impact });
  const out = sim0(0, 5, 60);
  run(out, env, { back: true }, 3);
  ck('quem já está fora pode voltar', out.z < 60, r3(out.z));
}
// ------------------------------------------------ 5.000 passos aleatórios: chão, teto e paredes
{
  let seed = 987654;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const boxes = [
    [-12, 12, 6.2, 7.15, 8, 14],   // tabuleiro
    [-26, -14, 0, 9, -10, 10],     // prédio (telhado a 9 m)
    [10, 22, 3.0, 3.3, -20, -8],   // marquise
    [-5, 5, 0, 0.3, -18, -12],     // degrau
    [16, 30, 14, 14.5, -5, 25],    // laje alta
  ];
  // paredes: retângulo fechado em x = ±34, z = ±34 até 60 m e um muro baixo em x = 6
  const seg = (ax, az, bx, bz, top, id) => ({ a: [ax, az], b: [bx, bz], bottom: 0, top, move: true, thickness: 0.3, id });
  const walls = [seg(-34, -34, 34, -34, 200, 'n'), seg(34, -34, 34, 34, 200, 'e'), seg(34, 34, -34, 34, 200, 's'), seg(-34, 34, -34, -34, 200, 'w'), seg(6, -6, 6, 6, 4, 'muro')];
  const env = world(boxes);
  const s = sim0(0, 0, 0);
  const inp = {};
  let bad = [], maxY = 0, others = [];
  const PTS = [[0, 0], [0, 2.2], [0, -2.2], [0.92, 0], [-0.92, 0]];
  for (let i = 0; i < 5000; i++) {
    if (i % 25 === 0) for (const k of ['fwd', 'back', 'left', 'right', 'up', 'down']) inp[k] = rnd() < (k === 'fwd' ? 0.6 : k === 'up' ? 0.4 : k === 'down' ? 0.3 : 0.25);
    const dt = 1 / 30;
    const x0 = s.x, z0 = s.z;
    PH.step(s, inp, meta, env, dt);
    // a mesma varredura em passos curtos do gerente de veículos
    const ddx = s.x - x0, ddz = s.z - z0, dd = Math.hypot(ddx, ddz), yMin = s.y + 0.25, yMax = s.y + SPINNER.hgt;
    if (dd > 0.25) {
      const N = Math.min(24, Math.ceil(dd / 0.25));
      for (let k = 1; k <= N; k++) { s.x = x0 + ddx * k / N; s.z = z0 + ddz * k / N; if (PH.collide(s, meta, walls, () => false, others, yMin, yMax, 0)) break; }
    } else PH.collide(s, meta, walls, () => false, others, yMin, yMax, 0);
    maxY = Math.max(maxY, s.y);
    if (s.y < -1e-6) bad.push({ i, chao: r3(s.y) });
    if (Math.abs(s.x) > 34 || Math.abs(s.z) > 34) bad.push({ i, parede: [r3(s.x), r3(s.z)] });
    if (yMin < 4 && Math.abs(s.z) < 6 && (x0 - 6) * (s.x - 6) < 0) bad.push({ i, muro: [r3(x0), r3(s.x), r3(s.y)] });
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    for (const [lx, lz] of PTS) {
      const px = s.x + lx * c + lz * sn, pz = s.z - lx * sn + lz * c;
      for (let b = 0; b < boxes.length; b++) {
        const B = boxes[b];
        // margem lateral: o `collide` das paredes pode empurrar alguns centímetros depois das sondas
        if (px < B[0] + 0.3 || px > B[1] - 0.3 || pz < B[4] + 0.3 || pz > B[5] - 0.3) continue;
        const o = Math.min(s.y + SPINNER.hgt, B[3]) - Math.max(s.y, B[2]);
        if (o > 0.02) bad.push({ i, caixa: b, sobra: r3(o), y: r3(s.y) });
      }
    }
    if (bad.length > 5) break;
  }
  ck('5.000 passos aleatórios sem atravessar chão, teto, laje ou parede', !bad.length, { bad: bad.slice(0, 5), maxY: r3(maxY) });
}
// ------------------------------------------------ carro, helicóptero e avião iguais ao último commit
{
  const dir = mkdtempSync(path.join(tmpdir(), 'vtt-head-'));
  const file = path.join(dir, 'physics_head.mjs');
  writeFileSync(file, execFileSync('git', ['show', 'HEAD:public/js/vehicles/physics.js'], { cwd: ROOT, encoding: 'utf8' }));
  const OLD = await import(pathToFileURL(file).href);
  const metas = {
    car: { type: 'car', size: [1.84, 1.55, 4.72], wheelbase: 2.74, phys: { maxSpeed: 40, accel: 6, brake: 10, grip: 7, steer: 0.55 } },
    heli: { type: 'heli', size: [2.4, 2.9, 7.3], phys: { accel: 9, climb: 6, ceiling: 160 } },
    plane: { type: 'plane', size: [10.6, 2.9, 7.3], phys: { maxSpeed: 62, accel: 7, vRot: 24, ceiling: 400 } },
  };
  const env = { fuel: null, wreck: false, engine: true, skill: 0.4, ground: (x, z) => (z > 40 && z < 60 ? (z - 40) * 0.05 : 0), water: () => null, wind: () => ({ dir: [0, 1], strength: 0 }) };
  const KEYS = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'vx', 'vz', 'vy', 'speed', 'rpm'];
  for (const [name, m] of Object.entries(metas)) {
    const a = sim0(), b = sim0();
    let diff = null;
    for (let i = 0; i < 600 && !diff; i++) {
      const inp = { fwd: i < 420, back: i > 480, left: i % 100 > 70, right: i % 137 > 110, up: i > 150 && i < 330, down: i > 400, brake: i % 211 > 200, boost: i % 173 > 160 };
      OLD.step(a, inp, { ...m }, env, DT);
      PH.step(b, inp, { ...m }, env, DT);
      const k = KEYS.find(k => !Object.is(a[k], b[k]));
      if (k) diff = { i, k, head: a[k], novo: b[k] };
    }
    ck(`${name}: mesma trajetória do HEAD em 600 passos`, !diff && Math.hypot(b.x, b.z) > 5, diff || { x: r3(b.x), y: r3(b.y), z: r3(b.z) });
  }
  rmSync(dir, { recursive: true, force: true });
}

}

// ================================================================= modelo (contagens; a aparência é vista nas imagens)
async function model() {
  // o kit desenha texturas em canvas: aqui basta um canvas de mentira
  const ctx = new Proxy({}, { get: (t, k) => (k === 'createLinearGradient' ? () => ({ addColorStop() { } }) : (k in t ? t[k] : () => { })), set: (t, k, v) => ((t[k] = v), true) });
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) };
  const { buildSpinner } = await load('public/js/vehicles/spinner.js');
  for (const variant of ['civil', 'taxi', 'police']) {
    const { root, parts, meta } = buildSpinner({ variant });
    let meshes = 0, tris = 0, far = 0;
    root.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry, n = (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1);
      if (o === parts.far) far = n; else { meshes++; tris += n; }
    });
    ck(`modelo ${variant}: ≤ 16 malhas e ≤ 12 mil triângulos perto; 1 malha ≤ 1,5 mil longe`, meshes <= 16 && tris <= 12000 && far > 0 && far <= 1500, { meshes, tris, far });
    ck(`modelo ${variant}: 4 lugares, 2 portas e trem`, meta.type === 'spinner' && meta.seats.length === 4 && parts.doors.length === 2 && !!parts.gear);
  }
}

// ================================================================= servidor
async function server() {
  const { connect, table, sleep } = await import('./y9_f3b_p1_lib.mjs');
  const port = await freePort();
  const data = mkdtempSync(path.join(tmpdir(), 'vtt-f7-'));
  const child = spawn(process.execPath, ['server/index.js'], { cwd: process.env.VTT_ROOT || ROOT, env: { ...process.env, PORT: String(port), VTT_DATA: data }, stdio: 'ignore' });
  const extra = [];
  try {
    for (let i = 0; ; i++) { try { await fetch(`http://localhost:${port}/api/rooms`); break; } catch (e) { if (i > 100) throw e; await sleep(100); } }
    const T = await table(port);
    const { G, P, sid, create, interact } = T;
    const ent = async id => (await T.ents())[id];
    const spinner = (id, x, z, more = {}) => ({ kind: 'prop', id, name: id, primitive: 'veh:spinner', position: [x, 0, z], rotation: [0, 0, 0], interact: { type: 'vehicle', state: 'closed', hp: 130, maxHp: 130 }, vehicle: {}, ...more });
    const res = async q => { const r = await q; return r.ok ? r.data?.result : 'erro: ' + r.error; };
    const sync = (C, id, p) => C.send('veh.sync', { sceneId: sid, id, p, r: [0, 0, 0], s: 0, x: { alt: p[1], air: 1 }, ts: Math.round(performance.now()) });
    /** Voa em passos curtos, como o cliente (cada passo dentro da velocidade aceita). */
    const fly = async (C, id, from, to, step = 4) => {
      const d = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]), n = Math.max(1, Math.ceil(d / step));
      for (let i = 1; i <= n; i++) { await sleep(120); sync(C, id, from.map((v, k) => v + (to[k] - v) * i / n)); }
      await sleep(200);
    };
    const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.05;

    const made = await create([spinner('av1', 0, 0), T.tok('pil', 1.6, 0), T.tok('longe', 12, 0),
      spinner('alto', 20, 0, { position: [20, 3, 0] })]);
    if (!made.ok) throw new Error('criar: ' + made.error);
    const far = await res(interact(P, 'av1', 'enter', { tokenId: 'longe', seat: 0 }));
    ck('servidor: entrar de 12 m é recusado', far === 'far', far);
    await create([T.tok('peh', 21.5, 0)]);
    const below = await res(interact(P, 'alto', 'enter', { tokenId: 'peh', seat: 0 }));
    ck('servidor: entrar de 3 m abaixo é recusado', below === 'far', below);
    const okEnter = await res(interact(P, 'av1', 'enter', { tokenId: 'pil', seat: 0 }));
    ck('servidor: entrar de perto funciona', okEnter === 'entered', okEnter);

    await fly(P, 'av1', [0, 0, 0], [0, 40, 0]);
    let p = (await ent('av1')).position;
    ck('servidor: subida normal aceita', near(p, [0, 40, 0]), p);
    let n = P.events.length;
    sync(P, 'av1', [200, 40, 0]); await sleep(250);
    ck('servidor: teleporte de 200 m recusado, com veh.fix', near((await ent('av1')).position, [0, 40, 0]) && P.events.slice(n).some(m => m.t === 'veh.fix' && m.id === 'av1'), (await ent('av1')).position);
    n = P.events.length;
    sync(P, 'av1', [0, 400, 0]); await sleep(250);
    ck('servidor: y = 400 recusado', near((await ent('av1')).position, [0, 40, 0]) && P.events.slice(n).some(m => m.t === 'veh.fix'), (await ent('av1')).position);
    const b = (await T.state()).scenes[sid].bounds || { minX: -50, minZ: -50, size: 100 };
    const edge = b.minX + b.size;
    await fly(P, 'av1', [0, 40, 0], [edge - 2, 40, 0]);
    n = P.events.length;
    await sleep(400); sync(P, 'av1', [edge + 4, 40, 0]); await sleep(250);
    p = (await ent('av1')).position;
    ck('servidor: saída da borda recusada', p[0] <= edge && P.events.slice(n).some(m => m.t === 'veh.fix'), { borda: edge, x: p[0] });
    const mid = await res(interact(P, 'av1', 'exit', { tokenId: 'pil', position: [p[0], 0, 0] }));
    ck('servidor: sair a 40 m é recusado', mid === 'midair' && (await ent('pil')).vehicleId === 'av1', mid);

    // troca para o banco de trás no ar: desce; volta ao volante: para
    await res(interact(P, 'av1', 'seat', { tokenId: 'pil', seat: 2 }));
    await sleep(1300);
    const y1 = (await ent('av1')).position[1];
    ck('servidor: sem ninguém no volante, o AV desce', y1 < 39 && y1 > 30, y1);
    await res(interact(P, 'av1', 'seat', { tokenId: 'pil', seat: 0 }));
    await sleep(600);
    const y2 = (await ent('av1')).position[1]; await sleep(800);
    const y3 = (await ent('av1')).position[1];
    ck('servidor: piloto de volta ao volante interrompe a queda', y2 === y3 && y3 > 25, { y2, y3 });
    // o mestre sai no ar e o token fica na altura do AV
    const gmExit = await res(interact(G, 'av1', 'exit', { tokenId: 'pil', position: [0, 0, 0] }));
    const pil = await ent('pil');
    ck('servidor: mestre tira no ar, na altura do AV', gmExit === 'exited' && pil.position[1] > 25, { gmExit, pos: pil.position });
    await sleep(300);

    // piloto morre no ar
    await create([spinner('av3', -10, 10), T.tok('morto', -8.4, 10)]);
    await res(interact(P, 'av3', 'enter', { tokenId: 'morto', seat: 0 }));
    await fly(P, 'av3', [-10, 0, 10], [-10, 9, 10]);
    await G.req('entity.update', { sceneId: sid, id: 'morto', changes: { pose: 'dead' } });
    await sleep(800);
    sync(P, 'av3', [-10, 9, 10]); // o cliente do morto ainda manda: tem que ser ignorado
    await sleep(3000);
    const a3 = await ent('av3');
    ck('servidor: piloto morto no ar → AV desce até o chão', a3.position[1] === 0 && !a3.vehicle.driverCid, a3.position);

    // roubo de baixo para cima (AV do trânsito parado no ar)
    await create([spinner('tx1', 30, 30, { position: [30, 18, 30], vehicle: { traffic: { air: 0 } } }),
      { kind: 'token', id: 'npc', name: 'npc', npc: true, position: [30, 18, 30], vehicleId: 'tx1', seat: 0 },
      T.tok('ladrao', 31.5, 30), spinner('chao', -30, -30, { vehicle: { traffic: { air: 0 } } }),
      { kind: 'token', id: 'npc2', name: 'npc2', npc: true, position: [-30, 0, -30], vehicleId: 'chao', seat: 0 }, T.tok('ladrao2', -28.4, -30)]);
    const hj = await res(interact(P, 'tx1', 'hijack', { tokenId: 'ladrao' }));
    ck('servidor: roubo de baixo para cima recusado', hj === 'far' && (await ent('npc')).vehicleId === 'tx1', hj);
    const hj2 = await res(interact(P, 'chao', 'hijack', { tokenId: 'ladrao2' }));
    ck('servidor: controle — no chão, ao lado, o roubo funciona', hj2 === 'hijacked', hj2);

    // motorista desconecta a 40 m, com o mestre na sala
    const Q = await connect(port, T.roomId, { name: 'Piloto' }); extra.push(Q);
    await create([spinner('av4', 10, -20), { kind: 'token', id: 'queda', name: 'queda', position: [11.6, 0, -20], ownerIds: [Q.welcome.user.id] }]);
    await res(interact(Q, 'av4', 'enter', { tokenId: 'queda', seat: 0 }));
    await fly(Q, 'av4', [10, 0, -20], [10, 40, -20]);
    n = G.events.length;
    const t0 = Date.now();
    await Q.close();
    await sleep(250);
    const claim = await res(interact(G, 'av4', 'claim'));
    ck('servidor: mestre não assume o AV que está caindo', claim === 'nodriver', claim);
    let landed = null;
    while (Date.now() - t0 < 17000) { await sleep(400); if (G.events.slice(n).some(m => m.t === 'veh.sync' && m.id === 'av4' && m.final)) { landed = (Date.now() - t0) / 1000; break; } }
    const a4 = await ent('av4');
    const writes = G.events.slice(n).filter(m => m.t === 'entity.updated' && m.id === 'av4' && m.changes?.position).length;
    ck('servidor: desconectado a 40 m, o AV está no chão em ≤ 15 s', landed !== null && landed <= 15 && a4.position[1] === 0, { s: landed, y: a4.position[1] });
    ck('servidor: uma gravação só, no fim', writes === 1, writes);

    // destruído no ar: desce rápido
    await create([spinner('av5', -20, -10), T.tok('boom', -18.4, -10)]);
    await res(interact(P, 'av5', 'enter', { tokenId: 'boom', seat: 0 }));
    await fly(P, 'av5', [-20, 0, -10], [-20, 28, -10]);
    await G.req('entity.update', { sceneId: sid, id: 'av5', changes: { 'vehicle.wreck': true, 'vehicle.driverCid': null } });
    await sleep(2800);
    const a5 = await ent('av5');
    ck('servidor: destruído a 28 m, no chão em menos de 3 s', a5.position[1] === 0, a5.position);
  } finally {
    for (const c of extra) await c.close().catch(() => { });
    const gone = new Promise(r => child.once('exit', r));
    child.kill();
    await gone;
    rmSync(data, { recursive: true, force: true });
  }
}
async function freePort() {
  for (let port = 3900; port < 3999; port++) {
    const free = await new Promise(res => { const s = net.createServer(); s.once('error', () => res(false)); s.listen(port, () => s.close(() => res(true))); });
    if (free) return port;
  }
  throw new Error('sem porta livre');
}

if (only !== '--servidor') { await physics(); await model(); }
if (only !== '--fisica') { try { await server(); } catch (e) { ck('servidor: o teste rodou até o fim', false, String(e.stack || e)); } }

const failed = checks.filter(x => !x.ok).map(x => x.n);
console.log(JSON.stringify({ pass: !failed.length, total: checks.length, failed }));
process.exit(failed.length ? 1 : 0);
