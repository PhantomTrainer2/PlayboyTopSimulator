// V7 (item 26) / V9 (3.2e/f): trânsito das cidades — simulação AUTORITATIVA no servidor.
//  - Grafo de ruas em scene.traffic (build/cyberGraph.js; um v1 salvo é normalizado na leitura). Só a cena ATIVA da sala
//    é simulada, e só com alguém conectado, a 10 Hz.
//  - Carros de chão: são ENTIDADES veh:* com vehicle.traffic e um motorista NPC (token) no assento 0. Posição, giro e a
//    posição dos ocupantes são gravados na memória a cada passo (no disco, só no próximo salvamento) e enviados em
//    'traffic.v' { sceneId, ts, c: [id, x, z, giro, velocidade, volante, bits, ...] } (bits: 1 freio, 2 seta esquerda,
//    4 seta direita, 8 alerta). Nenhum carro some à vista.
//  - Regras: semáforo (shared/trafficLights.js: verde, amarelo, vermelho geral), reserva do cruzamento (só entram
//    passagens que não se cruzam e com espaço na saída), quem vira para o lado aberto cede a quem vem de frente, fila,
//    pedestres (posição viva: api.livePos), paredes, carro largado na pista (fecha a rua e desvia se houver espaço),
//    batida (alerta, buzina; muito avariado o motorista abandona), roubo (api.trafficSim.release) e reposição.
//  - Atropelamento: chegou num token ainda rápido (> 3 m/s): dano round(v × 1,5) e arremesso (api.runoverThrow).
//  - Voadores (só o cyberpunk: scene.traffic.fly): visuais, em 'traffic.frame' como antes.
//  - Ajustes do mestre: settings.traffic = { on, max, lights: 'auto'|'flash'|'off', carjack }; cyberAtmos.traffic === false
//    continua desligando tudo; cyberAtmos.traffic_int vale só para os voadores.
//  - 'traffic.convert' { sceneId, op: 'begin'|'done'|'abort', traffic? }: trava por cena para um único mestre converter
//    uma cena salva (grafo v1 ou sem grafo) em trânsito v2.

import { allLiveRooms } from '../rooms.js';
import { SegGrid } from '../../public/js/shared/segGrid.js';
import { normalizeGraph, roadNet, movements, curveFor, curveAt, crossHalf, stopS, dimsOf, boxesOverlap, CROSS_OUT } from '../../public/js/build/cyberGraph.js';
import { stateOf, lightMode, LIGHT_MODES } from '../../public/js/shared/trafficLights.js';

const TICK_MS = 100;
const DT = TICK_MS / 1000;
const FLEET_MAX = 16;      // carros no chão por cena (teto duro)
const CAP_FLY = 6;         // voadores por cena
const SPAWN_EXTRA = 8, SPAWN_EVERY = 60000, SPAWN_AWAY = 70; // reposição: no máximo 8 por cena, longe dos jogadores
const ACC = 2.5, BRAKE = 5, HARD = 7;   // m/s² (acelerar, frear com folga, freio de emergência)
const STOP_DECEL = 3.5;                 // m/s²: frenagem no semáforo e na vez
const LOOK = 14;                        // m à frente que o carro enxerga (mais quando está rápido)
const STEP_U = 1.2;                     // m entre as amostras do caminho à frente
const SCAN_MS = 5000;                   // varredura de garantia (criar/apagar, embarque, portas e paredes varrem na hora)
const EGO_W = 1.0, TOKEN_R = 0.35;
const GAP_CAR = 0.8, GAP_PARKED = 6;    // folga até o carro da frente / até um veículo parado (espaço para desviar)
const CAREFUL_V = 2.8;                  // m/s junto de gente na faixa da saída (abaixo de 3 m/s não há atropelamento)
const BLOCK_S = 20, CLOSE_MS = 60000, RAMP = 10, RAMP_BACK = 8; // contorno: saída e volta para a faixa (m)
const LOCK_MS = 300000;
const COLOR_N = 12, FLY_SHAPES = 4;     // voadores: índices enviados ao cliente (modelo e cor)
const COLORS = ['#7a1c22', '#2a4f8a', '#1f2a33', '#e8e8e4', '#c9ccd1', '#0f5e4a']; // paleta fechada (build/trafficSetup.js)
const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' }, cid: 'server' };
const r2 = n => Math.round(n * 100) / 100;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = k => k * k * (3 - 2 * k);
// veículos que são objetos de colisão (não os tipos sem motor de cena)
const VEH_PRIM = /^(veh|mount):/;
const NOT_OBSTACLE = /^veh:(gas-station|fuel-pump|jerrycan|ramp)$/;
// W2-A (voadores): torres do cyberpunk (pack:cyber-tower, params w/d/h, centro no chão). Um corredor de voo só é usado
// se o teto dele ficar abaixo de FLY_CEIL; senão o corredor é sorteado de novo (FLY_TRIES). Carro voador segue acima do
// topo da torre que cruza (folga FLY_GAP) e mantém distância do carro voador da frente (FLY_FOLLOW), com desempate por id
// nos cruzamentos e prazo de 6 s para não travar.
const TOWER_PRIM = /^(pack:)?cyber-tower$/;
const FLY_CEIL = 130, FLY_GAP = 3, FLY_TRIES = 12, FLY_FOLLOW = 12, FLY_HOLD_MAX = 6, FLY_SEP = 8;

export function register(api) {
  const { handlers, isGM, broadcast, send } = api;
  const sims = new WeakMap();   // room → estado da simulação
  const locks = new WeakMap();  // room → Map(sceneId → { cid, at }) (conversão de cena)
  const stats = { ticks: 0, sumMs: 0, maxMs: 0, lastMs: 0, cars: 0, frames: 0, scanSum: 0, scanN: 0, scanMax: 0, stepSum: 0, stepN: 0, stepMax: 0, dead: 0, hits: 0 };

  const cfgOf = room => room.state.settings?.cyberAtmos || {};
  const userCfg = room => room.state.settings?.traffic || {};
  const onOf = room => cfgOf(room).traffic !== false;
  const groundOn = room => onOf(room) && userCfg(room).on !== false;
  const densityOf = room => (typeof cfgOf(room).traffic_int === 'number' ? clamp(cfgOf(room).traffic_int, 0, 1) : 0.25);
  const flyTarget = (room) => (onOf(room) ? Math.min(CAP_FLY, Math.round(6 * densityOf(room))) : 0);
  /** Quantos carros de chão a cena deve ter: o ajuste do mestre, senão o que o mapa criou. */
  const carTarget = (room) => {
    if (!groundOn(room)) return 0;
    const st = sims.get(room);
    const n = userCfg(room).max ?? st?.sc?.traffic?.target ?? st?.target0 ?? 0;
    return clamp(Math.floor(Number(n) || 0), 0, FLEET_MAX);
  };

  // ------------------------------------------------------------ cena: paredes, tokens, veículos, frota
  const alive = (room, d) => !!d && d.pose !== 'dead' && !d.dead && !api.isDeadToken?.(room, d);
  const eligible = e => !!(e && e.vehicle?.traffic && !e.vehicle.wreck && !e.vehicle.doom && !e.vehicle.driverCid && !e.wreck && !e.hidden && Array.isArray(e.position));
  const playerToken = (room, t) => (t.ownerIds || []).some(uid => room.state.users?.[uid]?.role !== 'gm');

  function scan(st, sc, room) {
    const toks = [], parked = [], towers = [], vehicles = [], riders = new Map();
    let maxTop = 0, wallsN = 0, doorsN = 0;
    // for-in (sem alocar um array com as ~milhares de entidades a cada varredura)
    for (const k in sc.entities) {
      const e = sc.entities[k];
      if (e.kind === 'wall') {
        if (e.state === 'destroyed' || e.state === 'open' || e.blocksMove === false || !Array.isArray(e.a) || !Array.isArray(e.b)) continue;
        const top = (e.bottom || 0) + (e.height ?? 3);
        if (top > maxTop) maxTop = top;
        wallsN++;
      } else if (e.kind === 'door') {
        if (!(e.state === 'closed' || e.state === 'locked') || !Array.isArray(e.a) || !Array.isArray(e.b)) continue;
        const top = (e.bottom || 0) + (e.height ?? 2.2);
        if (top > maxTop) maxTop = top;
        doorsN++;
      } else if (e.kind === 'token') {
        if (e.vehicleId) { let l = riders.get(e.vehicleId); if (!l) riders.set(e.vehicleId, (l = [])); l.push(e.id); }
        else if (e.pose !== 'dead' && !e.hidden) toks.push(e.id);
      } else if (e.kind === 'prop' && VEH_PRIM.test(e.primitive || '') && !NOT_OBSTACLE.test(e.primitive) && Array.isArray(e.position)) vehicles.push(e);
      // W2-A: torres (cyber-tower) entram na conta dos voadores: caixa no chão e altura do topo (antes só paredes contavam)
      else if (e.kind === 'prop' && TOWER_PRIM.test(e.primitive || '') && Array.isArray(e.position) && e.params) {
        const hw = (+e.params.w || 12) / 2, hd = (+e.params.d || 12) / 2;
        towers.push({ x0: e.position[0] - hw, x1: e.position[0] + hw, z0: e.position[2] - hd, z1: e.position[2] + hd, top: (+e.params.h || 30) + 0.5 });
      }
    }
    // a grade de paredes só é refeita quando a contagem muda (paredes criadas, apagadas, abertas ou destruídas)
    const sig = wallsN + ':' + doorsN;
    if (sig !== st.wsig || (!st.walls && wallsN + doorsN > 0)) {
      st.wsig = sig;
      const wallRefs = [];
      for (const k in sc.entities) {
        const e = sc.entities[k];
        if (e.kind === 'wall' && e.state !== 'destroyed' && e.state !== 'open' && e.blocksMove !== false && Array.isArray(e.a) && Array.isArray(e.b)) wallRefs.push(e);
        else if (e.kind === 'door' && (e.state === 'closed' || e.state === 'locked') && Array.isArray(e.a) && Array.isArray(e.b)) wallRefs.push(e);
      }
      const segs = wallRefs.map(e => (e.kind === 'wall'
        ? { a: e.a, b: e.b, bottom: e.bottom || 0, top: (e.bottom || 0) + (e.height ?? 3), thickness: e.thickness ?? 0.2, move: true }
        : { a: e.a, b: e.b, bottom: e.bottom || 0, top: (e.bottom || 0) + (e.height ?? 2.2), thickness: e.thickness ?? 0.08, move: true }));
      st.walls = segs.length ? new SegGrid(segs, { cell: 4 }) : null;
    }
    st.toks = toks; st.towers = towers; st.riders = riders;
    st.tq = new Array(toks.length); // velocidade de cada token (mantida entre varreduras por id)
    for (let i = 0; i < toks.length; i++) {
      let q = st.prevTok.get(toks[i]);
      if (!q) { const p = sc.entities[toks[i]].position; st.prevTok.set(toks[i], (q = { x: p[0], z: p[2], vx: 0, vz: 0, still: 0 })); }
      st.tq[i] = q;
    }
    if (toks.length > near.length) near = new Int32Array(toks.length * 2);
    st.tIds = new Array(toks.length + 1); st.tb = new Float64Array(3 * (toks.length + 1));
    st.tv = new Float64Array(2 * (toks.length + 1));
    st.flyAlt = Math.max(30, maxTop + 8);
    syncFleet(st, room, vehicles);
  }

  /** Frota = veículos com vehicle.traffic e motorista NPC vivo no assento 0; o resto é veículo parado (obstáculo). */
  function syncFleet(st, room, vehicles) {
    const ents = st.sc.entities, have = new Map(st.cars.map(c => [c.id, c])), parked = [], keep = new Set();
    for (const e of vehicles) {
      let drv = null;
      if (eligible(e)) for (const id of st.riders.get(e.id) || []) { const t = ents[id]; if (t?.npc && (t.seat ?? 0) === 0 && alive(room, t)) { drv = t; break; } }
      if (drv) {
        const c = have.get(e.id);
        if (c) { c.drv = drv.id; keep.add(e.id); continue; }
        const nc = keep.size < FLEET_MAX ? enroll(st, room, e, drv) : null;
        if (nc) { st.cars.push(nc); keep.add(e.id); continue; }
      }
      parked.push(e.id);
    }
    for (const c of st.cars) if (!keep.has(c.id)) freeCar(room, st, c);
    st.cars = st.cars.filter(c => keep.has(c.id));
    st.parked = parked;
    if (st.target0 === undefined) st.target0 = st.cars.length;
    if (!st.tpl && st.cars.length) makeTemplate(st, st.cars[0]);
  }
  function makeTemplate(st, c) {
    const car = st.sc.entities[c.id], drv = st.sc.entities[c.drv];
    if (car && drv) st.tpl = { car: JSON.parse(JSON.stringify(car)), drv: JSON.parse(JSON.stringify(drv)) };
  }

  /** Posições dos tokens (vivas) e dos veículos parados lidas UMA vez por quadro. */
  function fillBuffers(st, room) {
    const ents = st.sc.entities, tb = st.tb, tv = st.tv, tq = st.tq;
    let n = 0;
    for (let i = 0; i < st.toks.length; i++) {
      const t = ents[st.toks[i]]; if (!t || t.vehicleId || t.pose === 'dead') continue;
      const p = api.livePos?.(room, st.sid, t) || t.position;
      tb[n * 3] = p[0]; tb[n * 3 + 1] = p[1]; tb[n * 3 + 2] = p[2];
      const q = tq[i];
      if (p[0] !== q.x || p[2] !== q.z) { q.vx = (p[0] - q.x) / DT; q.vz = (p[2] - q.z) / DT; q.x = p[0]; q.z = p[2]; q.still = 0; }
      else if (++q.still > 3) q.vx = q.vz = 0; // a posição viva chega aos saltos (uns 5 Hz): só zera depois de 0,4 s
      tv[n * 2] = q.vx; tv[n * 2 + 1] = q.vz;
      st.tIds[n] = st.toks[i]; n++;
    }
    st.nTok = n;
    const boxes = st.boxes;
    let m = 0;
    for (let i = 0; i < st.parked.length; i++) {
      const v = ents[st.parked[i]]; if (!v?.position) continue;
      const b = (boxes[m] ||= {});
      const ry = v.rotation?.[1] || 0, d = dimsOf(v.primitive);
      b.x = v.position[0]; b.y = v.position[1]; b.z = v.position[2]; b.ux = Math.sin(ry); b.uz = Math.cos(ry); b.hl = d[0] / 2; b.hw = d[1] / 2; b.car = null;
      m++;
    }
    for (const c of st.cars) {
      const b = (boxes[m] ||= {});
      syncBox(b, c); c.box = b;
      m++;
    }
    boxes.length = m;
  }
  function syncBox(b, c) { b.x = c.x; b.y = c.y; b.z = c.z; b.ux = Math.sin(c.yaw); b.uz = Math.cos(c.yaw); b.hl = c.L / 2; b.hw = c.W / 2; b.car = c; }

  // ------------------------------------------------------------ frota: entrar e sair
  /** Põe a entidade no trânsito, na faixa mais próxima (a mais de 6 m de qualquer faixa, sai do trânsito). */
  function enroll(st, room, e, drv) {
    const net = st.net, ry = e.rotation?.[1] || 0, hx = Math.sin(ry), hz = Math.cos(ry);
    const [x, y, z] = e.position;
    let best = null, bs = Infinity;
    for (const E of net.edges) {
      const lon = clamp((x - E.x0) * E.ux + (z - E.z0) * E.uz, 0, E.len);
      const d = Math.hypot(E.x0 + E.ux * lon - x, E.z0 + E.uz * lon - z);
      const score = d + 2 * (1 - (E.ux * hx + E.uz * hz));
      if (d <= 6 && score < bs) { bs = score; best = { E, lon }; }
    }
    if (!best) { e.vehicle.traffic = false; api.applyEntityChanges(SYS, room, st.sid, e, { 'vehicle.traffic': false }); return null; }
    const [L, W] = dimsOf(e.primitive);
    const c = { id: e.id, drv: drv.id, e: best.E.i, s: best.lon, next: -1, curve: null, u: 0, v: 0, vMax: (best.E.av ? 12 : 8) * (0.9 + Math.random() * 0.2),
      x, y, z, yaw: ry, L, W, res: -1, mov: null, stunT: 0, hazT: 0, idle: 0, blockT: 0, pedT: 0, hornAt: 0, hornOff: 0, ov: null, steer: 0, bits: 0, hp: e.interact?.hp, obs: null, box: null };
    c.next = nextEdge(st, c.e);
    const m = c.next >= 0 ? curveFor(net, c.e, c.next) : null;
    c.s = Math.min(c.s, best.E.len - (m?.rin || 0));
    place(st, c);
    write(st, room, c, e);
    return c;
  }
  function freeCar(room, st, c) {
    hornStop(room, st, c);
    if (c.res >= 0) {
      const l = st.box.get(c.res);
      if (l) { const i = l.findIndex(o => o.car === c); if (i >= 0) l.splice(i, 1); }
      c.res = -1; c.mov = null;
    }
    for (const [k, o] of st.held) if (o === c) st.held.delete(k);
  }
  /** Tira o carro do trânsito (roubo, motorista que abandona): vira um carro comum onde está. */
  function release(room, sid, id, motivo) {
    const st = sims.get(room);
    if (!st || st.sid !== sid) return false;
    const c = st.cars.find(o => o.id === id), e = st.sc.entities[id];
    if (!c || !e) return false;
    freeCar(room, st, c);
    st.cars.splice(st.cars.indexOf(c), 1);
    st.parked.push(id);
    st.dirty = true;
    e.vehicle.traffic = false;
    api.applyEntityChanges(SYS, room, sid, e, { 'vehicle.traffic': false, position: e.position, rotation: e.rotation, ...(motivo === 'roubo' ? {} : { 'vehicle.engine': false }) });
    return true;
  }
  function speedOf(room, sid, id) {
    const st = sims.get(room);
    return st && st.sid === sid ? st.cars.find(c => c.id === id)?.v : undefined;
  }

  // ------------------------------------------------------------ caminho
  /** Próxima faixa: entre as passagens permitidas, evitando ruas fechadas. */
  function nextEdge(st, e) {
    let pool = movements(st.net, e);
    if (st.closed.size) { const open = pool.filter(m => !st.closed.has(m.n)); if (open.length) pool = open; }
    return pool.length ? pool[Math.floor(Math.random() * pool.length)].n : -1;
  }
  /** Desvio lateral (m, à direita) do contorno de um carro largado. */
  function latAt(o, s) {
    if (!o || s <= o.s0 || s >= o.s3) return 0;
    if (s < o.s1) return o.lat * smooth((s - o.s0) / (o.s1 - o.s0));
    return s <= o.s2 ? o.lat : o.lat * (1 - smooth((s - o.s2) / (o.s3 - o.s2)));
  }
  function slopeAt(o, s) {
    if (!o || s <= o.s0 || s >= o.s3) return 0;
    if (s < o.s1) { const k = (s - o.s0) / (o.s1 - o.s0); return o.lat * 6 * k * (1 - k) / (o.s1 - o.s0); }
    if (s <= o.s2) return 0;
    const k = (s - o.s2) / (o.s3 - o.s2);
    return -o.lat * 6 * k * (1 - k) / (o.s3 - o.s2);
  }
  function edgeAt(E, s, ov, out) {
    const lat = latAt(ov, s), sl = slopeAt(ov, s);
    out.x = E.x0 + E.ux * s - E.uz * lat; out.z = E.z0 + E.uz * s + E.ux * lat;
    const dx = E.ux - E.uz * sl, dz = E.uz + E.ux * sl, d = Math.hypot(dx, dz) || 1;
    out.ux = dx / d; out.uz = dz / d;
    return out;
  }
  /** Onde o centro do carro estará daqui a `u` metros do caminho dele. */
  function pathPoint(st, c, u, out) {
    const net = st.net;
    if (c.curve) {
      const rem = c.curve.len - c.u;
      return u <= rem ? curveAt(c.curve, c.u + u, out) : edgeAt(net.edges[c.next], c.curve.rout + u - rem, null, out);
    }
    const E = net.edges[c.e], s = c.s + u;
    if (c.next >= 0) {
      const m = curveFor(net, c.e, c.next), start = E.len - m.rin;
      if (s > start) {
        if (!m.len) return edgeAt(net.edges[c.next], s - E.len, null, out);
        const d = s - start;
        return d <= m.len ? curveAt(m, d, out) : edgeAt(net.edges[c.next], m.rout + d - m.len, null, out);
      }
    }
    return edgeAt(E, s, c.ov, out);
  }
  const P = { x: 0, z: 0, ux: 0, uz: 0 };
  let near = new Int32Array(4096); // índices dos tokens perto do carro da vez
  let px = new Float64Array(64), pz = new Float64Array(64), pux = new Float64Array(64), puz = new Float64Array(64);
  function place(st, c) {
    pathPoint(st, c, 0, P);
    c.x = P.x; c.z = P.z; c.yaw = Math.atan2(P.ux, P.uz);
  }
  /** Grava posição e giro no carro e nos ocupantes (só na memória). */
  function write(st, room, c, e) {
    e.position = [c.x, c.y, c.z];
    e.rotation = [e.rotation?.[0] || 0, c.yaw, e.rotation?.[2] || 0];
    for (const id of st.riders?.get(c.id) || []) {
      const t = st.sc.entities[id];
      if (t?.vehicleId === c.id) t.position = [c.x, c.y, c.z];
    }
  }

  // ------------------------------------------------------------ reserva do cruzamento
  const conflicts = new WeakMap(); // rede (grafo em uso) → Map(par de passagens → cruzam?)
  function movePoints(net, mv) {
    const E = net.edges[mv.e], N = net.edges[mv.n], m = curveFor(net, mv.e, mv.n), pts = [];
    const inA = E.len - (crossHalf(net, mv.e) + 2.75), outB = crossHalf(net, mv.n, true) + 2.75;
    const push = q => pts.push(q.x, q.z, q.ux, q.uz);
    for (let s = Math.max(0, inA); s < E.len - m.rin; s += 0.7) push(edgeAt(E, s, null, P));
    for (let u = 0; u <= m.len && m.len; u += 0.7) push(curveAt(m, u, P));
    for (let s = m.rout; s <= outB; s += 0.7) push(edgeAt(N, s, null, P));
    return pts;
  }
  function conflict(net, a, b) {
    let m = conflicts.get(net);
    if (!m) conflicts.set(net, (m = new Map()));
    const ka = a.e * 100000 + a.n, kb = b.e * 100000 + b.n, key = ka < kb ? ka + ':' + kb : kb + ':' + ka;
    let v = m.get(key);
    if (v === undefined) {
      const A = movePoints(net, a), B = movePoints(net, b);
      v = false;
      for (let i = 0; i < A.length && !v; i += 4) for (let j = 0; j < B.length; j += 4) {
        if (boxesOverlap(A[i], A[i + 1], A[i + 2], A[i + 3], 2.75, 1.15, B[j], B[j + 1], B[j + 2], B[j + 3], 2.75, 1.15)) { v = true; break; }
      }
      m.set(key, v);
    }
    return v;
  }
  const wide = k => k === 'F' || k === 'U';
  /** Pede o cruzamento. `force` = já passou da linha (carro recolocado): entra na lista sem perguntar. */
  function grant(st, c, node, force) {
    const net = st.net;
    if (c.next < 0) return false;
    let list = st.box.get(node);
    if (!list) st.box.set(node, (list = []));
    if (!force && st.closed.has(c.next)) c.next = nextEdge(st, c.e);
    const kind = curveFor(net, c.e, c.next).kind, E = net.edges[c.e];
    if (!force) {
      if (st.held.has(c.next) && st.held.get(c.next) !== c) return false;
      for (const o of st.cars) if (o !== c && o.e === c.e && !o.curve && o.s > c.s && o.res !== node) return false; // quem está na frente vai antes
      for (const o of list) {
        if (o.car === c) continue;
        if (o.mov.e !== c.e && conflict(net, o.mov, { e: c.e, n: c.next })) return false;
        if (wide(kind) && wide(o.kind)) return false;
      }
      if (wide(kind) && c.idle < 15) for (const o of st.cars) {
        const Q = net.edges[o.e];
        if (o !== c && !o.curve && Q.t === node && Q.ux * E.ux + Q.uz * E.uz < -0.9 && Q.len - o.s < 14 && o.v > 0.5 && o.next >= 0 && !wide(curveFor(net, o.e, o.next).kind)) return false;
      }
      // espaço na saída: o carro tem de caber inteiro depois do cruzamento
      const N = net.edges[c.next];
      let free = Infinity;
      for (const o of st.cars) {
        if (o === c) continue;
        if (o.e === c.next && !o.curve) free = Math.min(free, o.s - o.L / 2 - 1);
        else if (o.res >= 0 && o.mov.n === c.next) free -= o.L + 1.5;
      }
      for (const b of st.boxes) {
        if (b.car) continue;
        const rx = b.x - N.x0, rz = b.z - N.z0;
        const lon = rx * N.ux + rz * N.uz, lat = rz * N.ux - rx * N.uz;
        if (lon > 0 && lon < N.len && Math.abs(lat) < b.hw + EGO_W) free = Math.min(free, lon - b.hl - 1);
      }
      if (free < crossHalf(net, c.next, true) + c.L + 0.5) return false;
    }
    list.push({ car: c, mov: { e: c.e, n: c.next }, kind });
    c.res = node; c.mov = { e: c.e, n: c.next };
    return true;
  }
  const unreserve = (st, c) => {
    const l = st.box.get(c.res);
    if (l) { const i = l.findIndex(o => o.car === c); if (i >= 0) l.splice(i, 1); }
    c.res = -1; c.mov = null;
  };

  // ------------------------------------------------------------ carro largado na pista
  function goAround(st, c, now) {
    const net = st.net, E = net.edges[c.e], b = c.obs;
    st.closed.set(c.e, now + CLOSE_MS);
    if (st.sc.traffic.mid || c.curve || c.ov || !b || b.car) return false; // pilares no meio: espera de pisca-alerta
    const rx = b.x - E.x0, rz = b.z - E.z0;
    const lon = rx * E.ux + rz * E.uz;
    const ext = Math.abs(b.ux * E.ux + b.uz * E.uz) * b.hl + Math.abs(b.ux * E.uz - b.uz * E.ux) * b.hw;
    if (lon <= c.s || lon > E.len) return false;
    const s2 = lon + ext + c.L / 2 + 1, s1 = Math.min(c.s + RAMP, s2), s3 = s2 + RAMP_BACK;
    const m = c.next >= 0 ? curveFor(net, c.e, c.next) : null;
    if (s3 > E.len - Math.max(m?.rin || 0, crossHalf(net, c.e))) return false;
    // avenida: a outra faixa do mesmo sentido; rua estreita: a contramão
    const lane = net.edges.find(q => q.i !== E.i && (E.av ? q.f === E.f && q.t === E.t : q.f === E.t && q.t === E.f));
    const lat = E.av ? (lane ? lane.o - E.o : 0) : -2 * E.o;
    if (!lat) return false;
    if (lane) {
      for (const o of st.cars) {
        if (o === c) continue;
        if (o.res >= 0 && o.mov.n === lane.i) return false;
        if (o.e !== lane.i) continue;
        const s = E.av ? o.s : E.len - o.s;
        if (s > c.s - 8 && s < s3 + 30) return false;
      }
    }
    const ov = { s0: c.s, s1, s2, s3, lat };
    for (let s = c.s + STEP_U; s <= s3; s += STEP_U) {
      edgeAt(E, s, ov, P);
      for (const o of st.boxes) if (o.car !== c && boxesOverlap(P.x, P.z, P.ux, P.uz, c.L / 2 + 0.1, EGO_W, o.x, o.z, o.ux, o.uz, o.hl, o.hw)) return false;
    }
    c.ov = ov;
    if (lane) st.held.set(lane.i, c);
    c.blockT = 0;
    return true;
  }

  // ------------------------------------------------------------ avisos
  function horn(room, st, c, now) {
    if (now - c.hornAt < 6000) return;
    c.hornAt = now; c.hornOff = now + 600;
    broadcast(room, { t: 'interact', sceneId: st.sid, entityId: c.id, action: 'horn', result: 'horn', value: { on: true }, by: 'sistema' });
  }
  /** Solta a buzina que estiver tocando (o carro pode estar saindo do trânsito ou parando de ser simulado). */
  function hornStop(room, st, c) {
    if (!c.hornOff) return;
    c.hornOff = 0;
    broadcast(room, { t: 'interact', sceneId: st.sid, entityId: c.id, action: 'horn', result: 'horn', value: { on: false }, by: 'sistema' });
  }
  const hornOff = (room, st, c, now) => { if (now >= c.hornOff) hornStop(room, st, c); };
  /** Muito avariado: o motorista desce e se afasta; o carro vira um carro comum. */
  function abandon(room, st, c) {
    const e = st.sc.entities[c.id], d = st.sc.entities[c.drv];
    release(room, st.sid, c.id, 'batida');
    if (!e || !d) return;
    const cos = Math.cos(c.yaw), sin = Math.sin(c.yaw), k = st.net.left ? -1.9 : 1.9;
    api.applyEntityChanges(SYS, room, st.sid, d, { vehicleId: null, seat: null, board: null, pose: null, position: [c.x - cos * k, c.y, c.z + sin * k] });
    api.npcReact?.(room, st.sid, d.id, { k: 'batida', from: [c.x, c.y, c.z] });
  }

  // ------------------------------------------------------------ passo dos carros
  /** Maior velocidade que ainda permite parar em `d` metros com a desaceleração `a`, andando o passo deste quadro. */
  const brakeTo = (d, a) => (d < 0.05 ? 0 : a * (Math.sqrt(DT * DT + 2 * d / a) - DT));
  function stepCar(st, room, c, now, mode, hitList) {
    const net = st.net;
    if (!c.curve && c.next < 0) c.next = nextEdge(st, c.e);
    let E = net.edges[c.e];
    // parado no vermelho: nada muda até o verde (metade da frota, na maior parte do tempo)
    if (c.why === 'light' && c.v === 0 && !c.curve && c.stunT <= 0 && c.hazT <= 0 && mode === 'auto' && stateOf(net.nodes[E.t], E.axis, now, mode) !== 'G') { c.idle += DT; return; }
    const m = c.next >= 0 ? curveFor(net, c.e, c.next) : null;
    const look = Math.max(LOOK, c.v * c.v / STOP_DECEL / 2 + 6);
    let dStop = Infinity, why = null, obs = null;
    const stop = (d, reason, o = null) => { if (d < dStop) { dStop = Math.max(0, d); why = reason; obs = o; } };

    // caminho à frente (amostras a cada STEP_U)
    const n = Math.min(px.length, Math.ceil((look + c.L / 2 + GAP_PARKED) / STEP_U) + 1);
    for (let k = 0; k < n; k++) { pathPoint(st, c, k * STEP_U, P); px[k] = P.x; pz[k] = P.z; pux[k] = P.ux; puz[k] = P.uz; }
    const hl = c.L / 2 + 0.1, reach = (n - 1) * STEP_U + c.L / 2 + 5;
    const fdx = Math.sin(c.yaw), fdz = Math.cos(c.yaw);
    for (const b of st.boxes) {
      if (b.car === c || Math.abs(b.y - c.y) > 2.2) continue;
      const dx = b.x - c.x, dz = b.z - c.z;
      if (dx * dx + dz * dz > (reach + b.hl) * (reach + b.hl)) continue;
      for (let k = 0; k < n; k++) {
        const sx = b.x - px[k], sz = b.z - pz[k], rr = hl + EGO_W + b.hl + b.hw;
        if (sx * sx + sz * sz > rr * rr || !boxesOverlap(px[k], pz[k], pux[k], puz[k], hl, EGO_W, b.x, b.z, b.ux, b.uz, b.hl, b.hw)) continue;
        if (k === 0) {
          // já encostados: só para quem tem o outro à frente (dois de frente um para o outro: o id menor segue)
          if (dx * fdx + dz * fdz <= 0) break;
          if (b.car && -(dx * b.ux + dz * b.uz) > 0 && c.id < b.car.id) break;
        }
        stop(k * STEP_U - STEP_U - (b.car ? GAP_CAR : GAP_PARKED), b.car ? 'car' : 'parked', b);
        break;
      }
    }
    // paredes (raio curto à frente, na altura do carro; nas curvas não, o raio é reto)
    const start = E.len - (m?.rin || 0);
    const fx = c.x + fdx * (c.L / 2 + 0.2), fz = c.z + fdz * (c.L / 2 + 0.2);
    const wallLen = c.curve ? 0 : Math.min(look, m?.len ? Math.max(0, start - c.s) : look);
    if (st.walls && wallLen > 0) {
      const dw = st.walls.ray(fx, fz, fdx, fdz, wallLen, 0.3, 1.4);
      if (dw < wallLen) stop(dw - 0.6, 'wall');
    }
    // tokens no caminho (posição viva)
    const tb = st.tb, front = c.L / 2 + 0.2, side = c.W / 2 + TOKEN_R + 0.3;
    let nn = 0;
    const around = Math.max(reach, look + 12); // a faixa de pedestres da saída fica um pouco além do caminho
    for (let i = 0; i < st.nTok; i++) {
      const dx = tb[i * 3] - c.x, dz = tb[i * 3 + 2] - c.z;
      // V9 (3.2g): só quem está na altura da rua (gente na plataforma do metrô ou numa passarela não é pedestre na faixa)
      if (dx * dx + dz * dz <= around * around && Math.abs(tb[i * 3 + 1] - c.y) <= 2.2) near[nn++] = i;
    }
    for (let q = 0; q < nn; q++) {
      const i = near[q], tx = tb[i * 3], tz = tb[i * 3 + 2];
      const dx = tx - c.x, dz = tz - c.z;
      if (dx * dx + dz * dz > reach * reach || Math.abs(tb[i * 3 + 1] - c.y) > 2.2) continue;
      let lat = Infinity, along = 0;
      for (let k = 0; k + 1 < n; k++) {
        const ax = px[k], az = pz[k], vx = px[k + 1] - ax, vz = pz[k + 1] - az, l2 = vx * vx + vz * vz || 1;
        const t = Math.max(0, Math.min(1, ((tx - ax) * vx + (tz - az) * vz) / l2));
        const d = Math.hypot(ax + vx * t - tx, az + vz * t - tz);
        if (d < lat) { lat = d; along = (k + t) * STEP_U; }
      }
      const rel = along - front;
      if (lat > side || rel < -1.2) continue;
      const d = Math.max(0, rel - TOKEN_R - 0.2);
      stop(d, 'ped');
      if (d < 0.6 && c.v > 3) hitList.push({ id: st.tIds[i], v: c.v, car: c.id });
    }

    // cruzamento: linha de parada antes da faixa de pedestres
    let dLine = Infinity, exitPed = false, lineD = Infinity; // lineD: tem de parar na linha
    if (!c.curve && c.next >= 0) {
      const node = E.t, nd = net.nodes[node];
      dLine = stopS(net, c.e, c.L) - c.s;
      if (dLine > -0.3 && !c.ov) {
        // pedestre na faixa (na chegada ou na saída) ou andando para ela
        const N = net.edges[c.next], chE = crossHalf(net, c.e), chN = crossHalf(net, c.next, true);
        if (dLine < look) for (let q = 0; q < nn; q++) {
          const i = near[q], tx = tb[i * 3], tz = tb[i * 3 + 2];
          for (let side2 = 0; side2 < 2; side2++) {
            const Q = side2 ? N : E, lo = side2 ? chN + 0.3 : E.len - chE - CROSS_OUT, hi = side2 ? chN + CROSS_OUT : E.len - chE - 0.3;
            const rx = tx - Q.x0, rz = tz - Q.z0, lon = rx * Q.ux + rz * Q.uz;
            if (lon < lo || lon > hi) continue;
            const lat = rz * Q.ux - rx * Q.uz, vlat = st.tv[i * 2 + 1] * Q.ux - st.tv[i * 2] * Q.uz;
            if (Math.abs(lat) <= side || (Math.abs(lat) <= side + 1.5 && lat * vlat < 0 && Math.abs(vlat) > 0.3)) { stop(dLine, 'ped'); lineD = Math.max(0, dLine); if (Q === N) exitPed = true; }
          }
        }
        const lit = nd[3] && mode === 'auto';
        const red = lit && stateOf(nd, E.axis, now, mode) !== 'G';
        const canStop = c.v * c.v / (2 * STOP_DECEL) <= dLine + 0.25;
        const range = Math.max(2.5, c.v * c.v / (2 * STOP_DECEL) + 2);
        if (red && canStop) {
          if (c.res === node) unreserve(st, c);
          stop(dLine, 'light'); lineD = Math.max(0, dLine);
        } else if (c.res !== node && dLine <= range) {
          if (dStop <= dLine && why === 'ped') { /* parado por pedestre: não segura o cruzamento */ } else {
            if (c.res >= 0) unreserve(st, c);
            if (!grant(st, c, node, false)) { stop(dLine, 'yield'); lineD = Math.max(0, dLine); }
          }
        } else if (c.res === node && why === 'ped' && dStop <= dLine && canStop) unreserve(st, c);
      } else if (dLine <= -0.3 && c.res !== node && c.s > E.len / 2) grant(st, c, node, true);
    } else if (c.curve && c.res !== E.t) grant(st, c, E.t, true);

    // já no cruzamento (inclusive virando): cede a quem está ou vai entrar na faixa de pedestres da saída
    let careful = false;
    if (c.res >= 0 && !c.ov && (c.curve || c.e === c.mov.n || dLine <= -0.3)) {
      const N = net.edges[c.mov.n], lo = crossHalf(net, c.mov.n, true) + 0.3, hi = lo + CROSS_OUT - 0.3;
      const ahead = (c.curve ? c.curve.len - c.u + lo - c.curve.rout : c.e === c.mov.n ? lo - c.s : E.len - c.s + lo) - c.L / 2;
      if (ahead > -0.5) for (let i = 0; i < st.nTok; i++) {
        const rx = tb[i * 3] - N.x0, rz = tb[i * 3 + 2] - N.z0, lon = rx * N.ux + rz * N.uz;
        if (lon < lo || lon > hi || Math.abs(tb[i * 3 + 1] - c.y) > 2.2) continue;
        const lat = rz * N.ux - rx * N.uz, vlat = st.tv[i * 2 + 1] * N.ux - st.tv[i * 2] * N.uz;
        if (Math.abs(lat) > side + 2.5) continue;
        careful = true;
        if (Math.abs(lat) <= side || (Math.abs(lat) <= side + 1.5 && lat * vlat < 0 && Math.abs(vlat) > 0.3)) stop(ahead, 'ped');
      }
    }

    // velocidade-alvo
    let vT = c.vMax;
    if (careful) vT = Math.min(vT, CAREFUL_V);
    if (c.curve) vT = Math.min(vT, c.curve.vmax);
    else if (m?.len) vT = Math.min(vT, Math.sqrt(m.vmax * m.vmax + 6 * Math.max(0, start - c.s)));
    if (c.ov) vT = Math.min(vT, 3);
    if (c.stunT > 0) { vT = 0; c.stunT -= DT; }
    // o alvo já conta o passo deste quadro (v·DT + v²/2a <= distância): quem começou a frear continua podendo parar.
    // A linha usa sempre STOP_DECEL (a mesma da conta "dá para parar?"), mesmo que haja também um carro ou pedestre
    if (dStop < Infinity) vT = Math.min(vT, brakeTo(dStop, BRAKE));
    if (lineD < Infinity) vT = Math.min(vT, brakeTo(lineD, STOP_DECEL));
    const v0 = c.v;
    if (c.v < vT) c.v = Math.min(vT, c.v + ACC * DT);
    else c.v = Math.max(vT, c.v - HARD * DT);
    let step = c.v * DT;
    // nunca passa da linha de parada nem encosta no que está à frente; parede não se atravessa num passo
    if (dStop < Infinity) step = Math.min(step, dStop + 0.3);
    if (lineD < Infinity) step = Math.min(step, lineD);
    if (!c.curve && c.res !== E.t && dLine > -0.3) step = Math.min(step, Math.max(0, dLine)); // sem a vez, não passa da linha
    if (st.walls && step > 0 && !c.curve) {
      const dw = st.walls.ray(fx, fz, fdx, fdz, step + 0.6, 0.3, 1.4);
      if (dw < step + 0.6) step = Math.max(0, dw - 0.6);
    }
    if (step < c.v * DT - 1e-9) c.v = step / DT;

    c.why = why; // motivo do que está à frente (testes e diagnóstico)
    // parado: motivo, buzina e carro largado na pista
    if (c.v < 0.05) c.idle += DT; else c.idle = 0;
    if (why === 'ped' && c.v < 0.05) { c.pedT += DT; if (c.pedT >= 3) horn(room, st, c, now); } else c.pedT = 0;
    let waiting = false;
    if (c.v < 0.05 && (why === 'parked' || why === 'wall')) {
      c.blockT += DT; c.obs = obs;
      if (c.blockT >= BLOCK_S) { waiting = !goAround(st, c, now); }
    } else if (c.v > 0.5) c.blockT = 0;

    // alguém parado na faixa da saída: depois de BLOCK_S, escolhe outra rua (e ninguém mais entra naquela por um tempo)
    if (exitPed && c.pedT >= BLOCK_S && !c.curve && dLine > -0.3) {
      st.closed.set(c.next, now + CLOSE_MS);
      const other = nextEdge(st, c.e);
      if (!st.closed.has(other)) { if (c.res >= 0) unreserve(st, c); c.next = other; c.pedT = 0; }
    }

    // andar
    const yaw0 = c.yaw;
    if (c.curve) {
      c.u += step;
      if (c.u >= c.curve.len) {
        const over = c.u - c.curve.len;
        c.s = c.curve.rout + over; c.e = c.next; c.curve = null; c.u = 0;
        c.next = nextEdge(st, c.e);
      }
    } else {
      if (c.ov) step /= Math.hypot(1, slopeAt(c.ov, c.s));
      c.s += step;
      if (c.ov && c.s >= c.ov.s3) { c.ov = null; for (const [k, o] of st.held) if (o === c) st.held.delete(k); }
      if (c.next >= 0) {
        const mv = curveFor(net, c.e, c.next), at = E.len - mv.rin;
        if (mv.len) { if (c.s >= at) { c.curve = mv; c.u = Math.min(c.s - at, step); c.ov = null; } }
        else if (c.s >= E.len) { c.s -= E.len; c.e = c.next; c.next = nextEdge(st, c.e); }
      } else if (c.s >= E.len) { c.s = E.len; c.v = 0; stats.dead++; }
    }
    E = net.edges[c.e];
    place(st, c);
    // saiu do cruzamento: a cauda já passou
    if (c.res >= 0 && !c.curve && c.e === c.mov.n && c.s >= crossHalf(net, c.e, true) + c.L / 2 + 0.3) unreserve(st, c);

    // luzes e volante
    let dyaw = c.yaw - yaw0;
    dyaw -= Math.PI * 2 * Math.round(dyaw / (Math.PI * 2));
    c.steer = step > 0.01 ? clamp(Math.atan(2.7 * dyaw / step), -0.6, 0.6) : c.steer * 0.8;
    let bits = c.v < v0 - 0.05 || c.v < 0.05 ? 1 : 0;
    const turn = c.curve || (c.next >= 0 ? curveFor(net, c.e, c.next) : null);
    if (turn && turn.kind !== 'S' && (c.curve || E.len - turn.rin - c.s < 15)) {
      // N = lado da mão (direita; em Tóquio esquerda), F e U = o outro
      bits |= (turn.kind === 'N') !== net.left ? 4 : 2;
    }
    if (c.hazT > 0 || waiting) bits |= 8;
    if (c.hazT > 0) c.hazT -= DT;
    c.bits = bits;
  }

  /** Um passo do tráfego de solo. Devolve os atropelamentos. */
  function stepGround(st, room, now) {
    const ents = st.sc.entities, mode = lightMode(room.state.settings, st.sc.traffic);
    // quem mudou por fora (motorista saiu, alguém assumiu, explodiu, o mestre arrastou) e batidas
    for (let i = st.cars.length - 1; i >= 0; i--) {
      const c = st.cars[i], e = ents[c.id], d = ents[c.drv];
      if (!eligible(e) || !d || d.vehicleId !== c.id || (d.seat ?? 0) !== 0 || !alive(room, d)) {
        freeCar(room, st, c); st.cars.splice(i, 1); if (e) st.parked.push(c.id); st.dirty = true; continue;
      }
      if (Math.hypot(e.position[0] - c.x, e.position[2] - c.z) > 0.05) {
        freeCar(room, st, c);
        const nc = enroll(st, room, e, d);
        if (nc) st.cars[i] = nc; else { st.cars.splice(i, 1); st.parked.push(c.id); }
        continue;
      }
      const hp = e.interact?.hp;
      if (typeof hp === 'number') {
        if (typeof c.hp === 'number' && hp < c.hp) {
          c.stunT = 6; c.hazT = 6; horn(room, st, c, now);
          if (hp <= 0.3 * (e.interact.maxHp ?? 0)) { abandon(room, st, c); continue; }
        }
        c.hp = hp;
      }
    }
    for (const [k, t] of st.closed) if (now >= t) st.closed.delete(k);
    fillBuffers(st, room);
    const hits = [];
    for (const c of st.cars) {
      hornOff(room, st, c, now);
      stepCar(st, room, c, now, mode, hits);
      if (c.box) syncBox(c.box, c); // quem vem depois neste quadro já vê a posição nova
      write(st, room, c, ents[c.id]);
    }
    return hits;
  }

  // ------------------------------------------------------------ reposição e excedentes
  /** O ponto está a pelo menos SPAWN_AWAY de todo token de jogador? */
  function awayFromPlayers(st, room, x, z) {
    for (let i = 0; i < st.nTok; i++) {
      const t = st.sc.entities[st.tIds[i]];
      if (t && playerToken(room, t) && Math.hypot(st.tb[i * 3] - x, st.tb[i * 3 + 2] - z) < SPAWN_AWAY) return false;
    }
    for (const list of st.riders?.values() || []) for (const id of list) {
      const t = st.sc.entities[id];
      if (t && playerToken(room, t) && Math.hypot(t.position[0] - x, t.position[2] - z) < SPAWN_AWAY) return false;
    }
    return true;
  }
  function respawn(st, room) {
    if (st.cars.length) makeTemplate(st, st.cars[Math.floor(Math.random() * st.cars.length)]);
    const tpl = st.tpl, create = handlers['entity.create'];
    if (!tpl || !create) return false;
    const [L] = dimsOf(tpl.car.primitive);
    for (let tries = 0; tries < 40; tries++) {
      const E = st.net.edges[Math.floor(Math.random() * st.net.edges.length)];
      const lo = crossHalf(st.net, E.i, true) + L, hi = stopS(st.net, E.i, L);
      if (lo > hi) continue;
      const s = lo + Math.random() * (hi - lo), x = E.x0 + E.ux * s, z = E.z0 + E.uz * s;
      if (!awayFromPlayers(st, room, x, z) || st.boxes.some(b => Math.hypot(b.x - x, b.z - z) < 9)) continue;
      const id = 'tv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
      const car = JSON.parse(JSON.stringify(tpl.car)), drv = JSON.parse(JSON.stringify(tpl.drv));
      Object.assign(car, { id, position: [x, car.position[1], z], rotation: [0, Math.atan2(E.ux, E.uz), 0] });
      car.vehicle = { traffic: true, engine: true, lights: !!car.vehicle?.lights };
      if (car.interact) car.interact.hp = car.interact.maxHp;
      delete car.inventory;
      if (car.params?.color) car.params.color = COLORS[Math.floor(Math.random() * COLORS.length)];
      Object.assign(drv, { id: 'td' + id.slice(2), vehicleId: id, position: car.position.slice(), seat: 0, pose: 'sit' });
      delete drv.inventory;
      create(SYS, room, { sceneId: st.sid, entities: [car, drv] });
      st.dirty = true;
      return true;
    }
    return false;
  }
  /** O mestre baixou o teto: apaga um carro excedente (com o motorista), só longe dos jogadores. */
  function trim(st, room) {
    const del = handlers['entity.delete'];
    if (!del) return false;
    const c = st.cars.find(o => o.id.startsWith('tv') && !st.sc.entities[o.id]?.inventory?.items?.length
      && awayFromPlayers(st, room, o.x, o.z) && !(st.riders.get(o.id) || []).some(id => id !== o.drv));
    if (!c) return false;
    makeTemplate(st, c);
    freeCar(room, st, c);
    st.cars.splice(st.cars.indexOf(c), 1);
    del(SYS, room, { sceneId: st.sid, ids: [c.id, c.drv] });
    if (st.sc.traffic.spawned > 0) st.sc.traffic.spawned--;
    st.dirty = true;
    return true;
  }

  // ------------------------------------------------------------ voadores
  const rnd = (a, b) => a + Math.random() * (b - a);
  const newId = st => ++st.seq;

  /** W2-A: altura do topo mais alta de todas as torres que o corredor cruza (0 se nenhuma; amostras a cada 3 m). */
  function flyNeedAlt(st, x0, z0, ux, uz, L) {
    const T = st.towers || [];
    let need = 0;
    if (!T.length) return 0;
    for (let s = 0; s <= L + 3; s += 3) {
      const u = Math.min(s, L), x = x0 + ux * u, z = z0 + uz * u;
      for (const t of T) if (t.top > need && x > t.x0 - 2 && x < t.x1 + 2 && z > t.z0 - 2 && z < t.z1 + 2) need = t.top;
    }
    return need;
  }
  /** Distância entre dois segmentos no plano (0 se cruzam). */
  function segDist(ax, az, bx, bz, cx, cz, dx, dz) {
    const cr = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
    const d1 = cr(cx, cz, dx, dz, ax, az), d2 = cr(cx, cz, dx, dz, bx, bz), d3 = cr(ax, az, bx, bz, cx, cz), d4 = cr(ax, az, bx, bz, dx, dz);
    if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0;
    const pt = (px, pz, qx, qz, rx, rz) => { const vx = qx - px, vz = qz - pz, l2 = vx * vx + vz * vz || 1; const t = Math.max(0, Math.min(1, ((rx - px) * vx + (rz - pz) * vz) / l2)); return Math.hypot(px + vx * t - rx, pz + vz * t - rz); };
    return Math.min(pt(ax, az, bx, bz, cx, cz), pt(ax, az, bx, bz, dx, dz), pt(cx, cz, dx, dz, ax, az), pt(cx, cz, dx, dz, bx, bz));
  }
  /** Variedade dos voadores: sorteia entre os índices (modelo ou cor) menos usados pelos voadores da cena, para que
   *  dois voadores vizinhos só repitam o tipo/cor quando não há mais nenhum livre (COLOR_N = 12). W5: o 'modelo' do voador é
   *  a silhueta do cliente (0 sedã, 1 táxi, 2 van de carga, 3 moto/drone de entrega): FLY_SHAPES = 4 em vez de KIND_N. */
  function pickVariant(list, key, n) {
    const used = new Array(n).fill(0);
    for (const f of list) used[f[key]]++;
    const least = Math.min(...used);
    const pool = [];
    for (let i = 0; i < n; i++) if (used[i] === least) pool.push(i);
    return pool[Math.floor(Math.random() * pool.length)];
  }
  /** Novo voador: corredor sorteado que não passa de FLY_CEIL; o carro voa acima da torre mais alta do corredor. */
  function spawnFly(st) {
    const b = st.bounds;
    for (let t = 0; t < FLY_TRIES; t++) {
      const x0 = rnd(b.minX, b.maxX), z0 = rnd(b.minZ, b.maxZ), x1 = rnd(b.minX, b.maxX), z1 = rnd(b.minZ, b.maxZ);
      const L = Math.hypot(x1 - x0, z1 - z0) || 1, ux = (x1 - x0) / L, uz = (z1 - z0) / L;
      const need = flyNeedAlt(st, x0, z0, ux, uz, L);
      if (need + FLY_GAP > FLY_CEIL) continue;
      const alt = Math.max(st.flyAlt + rnd(0, 6), need ? need + FLY_GAP + rnd(0, 2) : 0);
      // W2-A: corredores à mesma altura (±4 m) não podem chegar a menos de FLY_SEP um do outro (nem nascer em cima): a
      // distância é geométrica, então os carros voadores nunca se encontram mesmo com paradas e cruzamentos
      if (st.fly.some(g => Math.abs(g.alt - alt) <= 4 && segDist(x0, z0, x0 + ux * L, z0 + uz * L, g.x0, g.z0, g.x0 + g.ux * g.L, g.z0 + g.uz * g.L) < FLY_SEP)) continue;
      const n = newId(st);
      st.fly.push({ id: 'fy' + n, n, x0, z0, ux, uz, L, s: 0, v: rnd(12, 18), alt, kind: pickVariant(st.fly, 'kind', FLY_SHAPES), color: pickVariant(st.fly, 'color', COLOR_N), hold: false, flyWait: 0, x: x0, z: z0 });
      return true;
    }
    return false;
  }
  /** W2-A: outro voador à frente (mesma altura, faixa de 3 m, até FLY_FOLLOW) ou cruzando a < 6 m com id menor. */
  function flyBlocked(st, f) {
    for (const g of st.fly) {
      if (g === f || Math.abs(g.alt - f.alt) > 4) continue;
      const rx = g.x - f.x, rz = g.z - f.z;
      const along = rx * f.ux + rz * f.uz, lat = -rx * f.uz + rz * f.ux;
      if (f.ux * g.ux + f.uz * g.uz > 0.8 && along > 0 && along < FLY_FOLLOW && Math.abs(lat) < 3) return true; // mesma direção: quem vem atrás espera
      if (Math.hypot(rx, rz) < 6 && g.n < f.n) return true;
    }
    return false;
  }

  function stepFly(st) {
    // voadores: param se houver token na altura e perto na frente (não atravessam tokens)
    for (const f of st.fly) {
      let hold = false;
      const fx = f.x0 + f.ux * f.s, fz = f.z0 + f.uz * f.s;
      const tb = st.tb;
      for (let i = 0, k = 0; i < st.nTok; i++, k += 3) {
        const dx = tb[k] - fx, dz = tb[k + 2] - fz;
        if (Math.abs(tb[k + 1] - f.alt) < 3 && dx * dx + dz * dz < 36) { hold = true; break; }
      }
      // W2-A: outro voador na frente (ou cruzando) segura este; prazo de FLY_HOLD_MAX s para não travar em cadeia
      if (!hold) {
        if (flyBlocked(st, f)) { if (f.flyWait < FLY_HOLD_MAX) { hold = true; f.flyWait += DT; } }
        else f.flyWait = 0;
      }
      f.hold = hold;
      f.v = hold ? Math.max(0, f.v - HARD * DT) : Math.min(16, f.v + ACC * DT);
      f.s += f.v * DT;
      if (f.s >= f.L) { f.s = f.L; f.x0 = f.x0 + f.ux * f.L; f.z0 = f.z0 + f.uz * f.L; f.gone = true; }
      f.x = f.x0 + f.ux * f.s; f.z = f.z0 + f.uz * f.s;
    }
    st.fly = st.fly.filter(f => !f.gone);
  }

  // ------------------------------------------------------------ dano de atropelamento
  function hurt(room, sid, sc, list, from) {
    if (!list.length) return;
    const host = [...room.clients].find(c => c.user && c.cid === room.hostCid);
    if (host) { send(host, { t: 'destr.hurt', sceneId: sid, list, from }); return; }
    // sem mestre (anfitrião de automação) conectado: desconta o PV direto
    for (const h of list) {
      const t = sc.entities[h.id];
      if (!t) continue;
      const a = t.actorId && room.state.actors[t.actorId];
      if (a) {
        const sys = room.state.systems?.[a.systemId];
        const res = sys?.damageResource || 'pv';
        const cur = Number(a.data?.[res]?.value) || 0;
        const changes = { [`data.${res}.value`]: Math.max(-9999, cur - h.amount) };
        const before = JSON.parse(JSON.stringify(a));
        api.applyChanges(a, changes);
        api.sendActorChange(room, before, a, changes);
      } else if (t.stats?.hp) {
        api.applyEntityChanges(SYS, room, sid, t, { 'stats.hp': { value: t.stats.hp.value - h.amount, max: t.stats.hp.max } });
      }
    }
    api.scheduleSave(room);
  }

  // ------------------------------------------------------------ tick
  function simFor(room) {
    const sid = room.state.activeSceneId;
    const sc = room.state.scenes[sid];
    if (!sc?.traffic?.nodes?.length || !sc.traffic.edges?.length) return null;
    let st = sims.get(room);
    if (!st || st.sid !== sid || st.src !== sc.traffic) { // cena trocada, convertida (v1 → v2) ou mapa gerado de novo
      if (st) for (const c of st.cars) hornStop(room, st, c);
      const graph = normalizeGraph(sc.traffic);
      st = { sid, sc, src: sc.traffic, air: !!(graph.fly || sc.traffic.v !== 2), net: roadNet(graph), cars: [], fly: [], walls: null, wsig: null, toks: [], parked: [], boxes: [], riders: new Map(),
        prevTok: new Map(), box: new Map(), held: new Map(), closed: new Map(), flyAlt: 30, scanT: 0, flyT: 0, spawnAt: 0, trimAt: 0, seq: 0, bounds: null, hitCd: new Map(), offSent: false };
      st.bounds = sc.bounds ? { minX: sc.bounds.minX, maxX: sc.bounds.minX + sc.bounds.size, minZ: sc.bounds.minZ, maxZ: sc.bounds.minZ + sc.bounds.size } : { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
      sims.set(room, st);
    }
    st.sc = sc;
    return st;
  }
  function lockOf(room, sid) {
    const m = locks.get(room), l = m?.get(sid);
    if (!l) return null;
    if (Date.now() - l.at < LOCK_MS && [...room.clients].some(c => c.cid === l.cid)) return l;
    m.delete(sid); // o mestre caiu (ou demorou demais): a trava fica livre
    return null;
  }

  function sendGround(st, room, now) {
    const rows = [];
    for (const c of st.cars) rows.push(c.id, r2(c.x), r2(c.z), Math.round(c.yaw * 1000) / 1000, r2(c.v), r2(c.steer), c.bits);
    broadcast(room, { t: 'traffic.v', sceneId: st.sid, ts: now, c: rows });
    stats.frames++;
  }

  function tickRoom(room, now) {
    const st = simFor(room);
    if (!st || !onOf(room)) {
      const had = st || sims.get(room);
      if (had?.fly.length) { had.fly = []; broadcast(room, { t: 'traffic.frame', sceneId: had.sid, ts: now, n: 0, c: [] }); }
      if (had) halt(had, room, now);
      return;
    }
    // varredura só quando entram/saem entidades (sinalizado por entity.create/delete) e a cada 2 s por garantia: o custo
    // de varrer a cena inteira a cada quadro estourava o orçamento do tick
    if (st.dirty || now - st.scanT > SCAN_MS || !st.scanned) {
      st.dirty = false;
      const tA = process.hrtime.bigint();
      scan(st, st.sc, room); st.scanT = now; st.scanned = true;
      const ms = Number(process.hrtime.bigint() - tA) / 1e6; stats.scanSum += ms; stats.scanN++; if (ms > stats.scanMax) stats.scanMax = ms;
    }
    if (!st.spawnAt) st.spawnAt = now + SPAWN_EVERY;
    const tS = process.hrtime.bigint();
    let hits = null;
    if (!groundOn(room) || lockOf(room, st.sid)) { halt(st, room, now); fillBuffers(st, room); }
    else if (st.cars.length) { st.offSent = false; hits = stepGround(st, room, now); }
    else fillBuffers(st, room);
    const stepMs = Number(process.hrtime.bigint() - tS) / 1e6; stats.stepSum += stepMs; stats.stepN++; if (stepMs > stats.stepMax) stats.stepMax = stepMs;
    // atropelamentos (um por token a cada 2 s)
    if (hits?.length) {
      const list = [];
      for (const h of hits) {
        const last = st.hitCd.get(h.id) || 0;
        if (now - last < 2000) continue;
        st.hitCd.set(h.id, now);
        const amount = Math.round(h.v * 1.5);
        if (amount > 0) { list.push({ id: h.id, amount, type: 'contundente', by: h.car }); stats.hits++; }
        const car = st.cars.find(c => c.id === h.car);
        // V8 (2.3b): o mesmo arremesso (ragdoll) dos veículos dos jogadores (settings.vehicles.throwMul); quem simula é o mestre
        // (anfitrião) — sem mestre online só há o dano, como antes
        try {
          const tk = st.sc.entities[h.id];
          const host = [...room.clients].find(c => c.user && c.cid === room.hostCid);
          if (car && tk && host && amount > 0 && tk.pose !== 'dead' && !tk.vehicleId) api.runoverThrow?.(room, st.sid, tk, { dx: Math.sin(car.yaw), dz: Math.cos(car.yaw), impact: h.v, uid: host.user.id, from: [car.x, tk.position[1], car.z], vid: h.car });
        } catch (err) { console.warn('[tráfego] arremesso', err.message); }
        if (car) { car.v = 0; car.stunT = 2; }
      }
      if (list.length) hurt(room, st.sid, st.sc, list, null);
    }
    // reposição (uma por minuto, no máximo SPAWN_EXTRA por cena) e excedentes do teto
    if (groundOn(room) && !lockOf(room, st.sid)) {
      const want = carTarget(room);
      if (st.cars.length < want && now >= st.spawnAt && (st.sc.traffic.spawned || 0) < SPAWN_EXTRA) {
        st.spawnAt = now + SPAWN_EVERY;
        if (respawn(st, room)) st.sc.traffic.spawned = (st.sc.traffic.spawned || 0) + 1;
      } else if (st.cars.length >= want) st.spawnAt = now + SPAWN_EVERY;
      if (typeof userCfg(room).max === 'number' && st.cars.length > want && now >= st.trimAt) { st.trimAt = now + 1000; trim(st, room); }
      if (st.cars.length) sendGround(st, room, now);
    }
    // voadores (só o cyberpunk)
    const wantFly = st.air ? flyTarget(room) : 0, had = st.fly.length;
    while (st.fly.length > wantFly) st.fly.pop();
    if (st.fly.length < wantFly && now >= st.flyT) { spawnFly(st); st.flyT = now + 1500; }
    if (st.fly.length) stepFly(st);
    if (st.fly.length || had) {
      const rows = [];
      for (const f of st.fly) rows.push((f.id.slice(2) | 0) + 100000, r2(f.x), r2(f.z), r2(Math.atan2(f.ux, f.uz)), f.kind, f.color, r2(f.alt), 1, r2(f.v));
      broadcast(room, { t: 'traffic.frame', sceneId: st.sid, ts: now, n: st.fly.length, c: rows });
    }
  }
  /** Trânsito desligado (ou cena em conversão): os carros ficam parados onde estão; um último quadro avisa. */
  function halt(st, room, now) {
    for (const c of st.cars) hornStop(room, st, c);
    if (st.offSent || !st.cars.length) return;
    for (const c of st.cars) { c.v = 0; c.bits = 0; c.steer = 0; }
    sendGround(st, room, now);
    st.offSent = true;
  }

  // relógio: 10 Hz, só nas salas com alguém conectado
  const timer = setInterval(() => {
    const now = Date.now();
    for (const room of allLiveRooms()) {
      if (![...room.clients].some(c => c.user)) continue;
      const t0 = process.hrtime.bigint();
      try { tickRoom(room, now); } catch (err) { console.warn('[tráfego]', err?.stack || err); }
      const ms = Number(process.hrtime.bigint() - t0) / 1e6;
      stats.ticks++; stats.sumMs += ms; stats.lastMs = ms; if (ms > stats.maxMs) stats.maxMs = ms;
      const st = sims.get(room); stats.cars = st ? st.cars.length + st.fly.length : 0;
    }
  }, TICK_MS);
  timer.unref?.();

  // varredura sob demanda: criar/apagar entidade marca a sala (a varredura roda no próximo quadro)
  for (const name of ['entity.create', 'entity.delete']) {
    const orig = handlers[name];
    if (!orig) continue;
    handlers[name] = (client, room, msg) => {
      const out = orig(client, room, msg);
      const st = sims.get(room);
      if (st) st.dirty = true;
      return out;
    };
  }
  // ...e quem embarca, sai, é escondido ou posto/tirado do trânsito, e porta ou parede que abre, fecha ou cai
  api.entityChangeHooks?.push((client, room, sid, e, changes) => {
    const st = sims.get(room);
    if (!st || st.sid !== sid || !changes) return;
    const wall = e?.kind === 'wall' || e?.kind === 'door';
    for (const k in changes) if (k === 'vehicleId' || k === 'seat' || k === 'hidden' || k.startsWith('vehicle.traffic') || k === 'vehicle' || (wall && (k === 'state' || k === 'a' || k === 'b'))) { st.dirty = true; return; }
  });

  // ------------------------------------------------------------ ajustes do mestre (settings.traffic)
  const settings = handlers['room.settings'];
  if (settings) {
    handlers['room.settings'] = (client, room, msg) => {
      const ch = msg?.changes;
      if (ch && typeof ch === 'object') for (const key of Object.keys(ch)) {
        if (!/^traffic(\.|$)/.test(key)) continue;
        if (key === 'traffic.on' || key === 'traffic.carjack') ch[key] = ch[key] !== false;
        else if (key === 'traffic.max' && (ch[key] === null || (typeof ch[key] === 'number' && Number.isFinite(ch[key])))) ch[key] = ch[key] === null ? null : clamp(Math.round(ch[key]), 0, FLEET_MAX); // null: volta ao do mapa
        else if (!(key === 'traffic.lights' && LIGHT_MODES.includes(ch[key]))) delete ch[key];
      }
      return settings(client, room, msg);
    };
  }

  // ------------------------------------------------------------ conversão de cena salva (um mestre só)
  const finiteRows = (rows, min) => Array.isArray(rows) && rows.length <= 20000 && rows.every(r => Array.isArray(r) && r.length >= min && r.length <= 12 && r.every(Number.isFinite));
  const validGraph = g => !!g && g.v === 2 && finiteRows(g.nodes, 7) && finiteRows(g.edges, 10) && g.edges.every(e => g.nodes[e[0]] && g.nodes[e[1]]);
  /** Sobras de uma conversão interrompida (mestre caiu): carros da frota e os motoristas deles. */
  function purgeLeftovers(room, sid, sc) {
    const ridersOf = new Map();
    for (const k in sc.entities) { const t = sc.entities[k]; if (t.kind === 'token' && t.vehicleId) { if (!ridersOf.has(t.vehicleId)) ridersOf.set(t.vehicleId, []); ridersOf.get(t.vehicleId).push(t); } }
    const ids = [];
    for (const k in sc.entities) {
      const e = sc.entities[k];
      if (e.kind !== 'prop' || !e.vehicle?.traffic || e.vehicle.driverCid || e.inventory?.items?.length) continue;
      const riders = ridersOf.get(e.id) || [];
      if (riders.every(t => t.npc?.role === 'driver')) ids.push(e.id, ...riders.map(t => t.id));
    }
    if (ids.length) handlers['entity.delete']?.(SYS, room, { sceneId: sid, ids });
    return ids.length;
  }
  handlers['traffic.convert'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const sid = msg.sceneId, sc = room.state.scenes[sid];
    if (!sc) throw new Error('Cena não encontrada');
    const l = lockOf(room, sid);
    if (msg.op === 'begin') {
      if (sc.traffic?.v === 2) return { granted: false, reason: 'done' };
      if (!onOf(room)) return { granted: false, reason: 'off' };
      if (l && l.cid !== client.cid) return { granted: false, reason: 'busy' };
      if (!locks.has(room)) locks.set(room, new Map());
      locks.get(room).set(sid, { cid: client.cid, at: Date.now() });
      const removed = purgeLeftovers(room, sid, sc);
      return { granted: true, removed, graph: sc.traffic?.nodes?.length ? normalizeGraph(sc.traffic) : null };
    }
    if (!l || l.cid !== client.cid) return { granted: false, reason: 'nolock' };
    if (msg.op === 'done') {
      const graph = msg.traffic || normalizeGraph(sc.traffic);
      if (!validGraph(graph)) throw new Error('Grafo de ruas inválido');
      // alvo da frota gravado na cena (sobrevive a reinício do servidor)
      graph.target ??= Math.min(FLEET_MAX, Object.values(sc.entities).filter(e => e.kind === 'prop' && e.vehicle?.traffic).length);
      sc.traffic = graph;
      api.scheduleSave(room);
      broadcast(room, null, c => (isGM(c) || sid === room.state.activeSceneId ? { t: 'scene.updated', id: sid, changes: { traffic: graph } } : null));
    }
    locks.get(room).delete(sid);
    return { granted: true };
  };

  // gancho de teste (node): permite rodar um quadro sem relógio nem navegador (tools/qa/tests/v7z_traffic_sim.mjs)
  api.trafficSim = { tickRoom, simFor, sims, scan, release, speedOf };

  // ------------------------------------------------------------ medição (mestre)
  handlers['traffic.stats'] = (client, room) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    return { ticks: stats.ticks, avgMs: stats.ticks ? Math.round(stats.sumMs / stats.ticks * 1000) / 1000 : 0, maxMs: Math.round(stats.maxMs * 1000) / 1000, lastMs: Math.round(stats.lastMs * 1000) / 1000, frames: stats.frames, cars: stats.cars, scanAvgMs: stats.scanN ? Math.round(stats.scanSum / stats.scanN * 1000) / 1000 : 0, scanMaxMs: Math.round(stats.scanMax * 1000) / 1000, stepAvgMs: stats.stepN ? Math.round(stats.stepSum / stats.stepN * 1000) / 1000 : 0, stepMaxMs: Math.round(stats.stepMax * 1000) / 1000, target: carTarget(room), flyTarget: flyTarget(room), dead: stats.dead, hits: stats.hits };
  };
}
