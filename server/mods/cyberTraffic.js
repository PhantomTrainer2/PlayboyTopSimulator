// V7 (item 26): tráfego de carros do mapa cyberpunk — simulação AUTORITATIVA no servidor.
//  - Grafo de ruas vem da cena (scene.traffic, gerado por build/cyberGraph.js). Sem grafo (mapas antigos, outros
//    temas) não há tráfego e nenhum quadro é enviado.
//  - Só a cena ATIVA da sala é simulada, e só com alguém conectado. Um relógio de 100 ms (10 Hz) avança os carros e
//    envia 'traffic.frame' (uma mensagem por quadro, posições arredondadas). Nada disso vai para room.state nem
//    dispara salvamento: o estado do tráfego é descartável (some ao trocar de cena ou reiniciar o servidor).
//  - Carros: andam pelas faixas, seguem o carro da frente (mantêm distância), param antes de paredes (grade de
//    segmentos, shared/segGrid.js), de obstáculos parados (veículos estacionados e carros dos jogadores, pela posição
//    de veh.sync) e de tokens (jogadores/NPCs) que estejam na faixa à frente; semáforo simples nos cruzamentos grandes
//    (fase de 12 s); prioridade para quem chega primeiro nos cruzamentos pequenos; não entram no cruzamento se a rua de
//    saída estiver cheia. Carro preso (parado 25 s) some e reaparece em outra rua.
//  - Colisão com token: se o carro ainda estiver rápido (> 3 m/s) quando chega ao token, o token leva dano (mesma
//    regra do cliente: round(impacto × 1,5), 'destr.hurt' para o anfitrião de automação, ou PV direto sem anfitrião) e o
//    carro para por 2 s. Um token só leva uma batida a cada 2 s.
//  - Voadores: poucos carros em corredores altos (acima dos prédios), só visuais. Desviam de torres (sobem acima do
//    topo da que cruzam), param se houver token na frente na mesma altura (não atravessam tokens) e se houver outro
//    voador à frente ou cruzando. Modelo e cor são escolhidos entre os menos usados da cena (vizinhos variam).
//  - Ajustes do mestre (room.state.settings.cyberAtmos): 'traffic' (liga/desliga, padrão ligado) e 'traffic_int'
//    (densidade 0..1, padrão 0,25). Desligado: manda um quadro vazio e limpa a cena.
//  - Medição: 'traffic.stats' (mestre) devolve o custo médio e máximo do tick em ms.
import { SegGrid } from '../../public/js/shared/segGrid.js';
import { allLiveRooms } from '../rooms.js';
// (allLiveRooms: salas vivas; o relógio abaixo passa por todas)

const TICK_MS = 100;
const DT = TICK_MS / 1000;
const CAP_GROUND = 40;     // carros no chão por cena (teto duro)
const CAP_FLY = 6;         // voadores por cena
const CAR_LEN = 4.6, CAR_HALF_W = 1.0;
const ACC = 2.5, BRAKE = 5, HARD = 7;   // m/s² (acelerar, frear com folga, freio de emergência)
const LOOK = 14;                        // m à frente que o carro enxerga
const LIGHT_SECS = 12;                  // fase do semáforo
const PARKED_R = 2.3, TOKEN_R = 0.35;
const KIND_N = 7, COLOR_N = 12, FLY_SHAPES = 4;         // índices enviados ao cliente (modelo e cor)
const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' } };
const r2 = n => Math.round(n * 100) / 100;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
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
  const stats = { ticks: 0, sumMs: 0, maxMs: 0, lastMs: 0, cars: 0, frames: 0, scanSum: 0, scanN: 0, scanMax: 0, stepSum: 0, stepN: 0, stepMax: 0, dead: 0, hits: 0 };

  const cfgOf = room => room.state.settings?.cyberAtmos || {};
  const onOf = room => cfgOf(room).traffic !== false;
  const densityOf = room => (typeof cfgOf(room).traffic_int === 'number' ? clamp(cfgOf(room).traffic_int, 0, 1) : 0.25);
  const carTarget = (room) => (onOf(room) ? Math.min(CAP_GROUND, Math.round(3 + 37 * densityOf(room))) : 0);
  const flyTarget = (room) => (onOf(room) ? Math.min(CAP_FLY, Math.round(6 * densityOf(room))) : 0);

  // ------------------------------------------------------------ grafo
  function parseGraph(g) {
    const N = g.nodes.length, E = g.edges.length;
    const nx = new Float64Array(N), nz = new Float64Array(N), light = new Uint8Array(N), phase = new Uint8Array(N);
    const out = Array.from({ length: N }, () => []);
    for (let i = 0; i < N; i++) { const n = g.nodes[i]; nx[i] = n[0]; nz[i] = n[1]; light[i] = n[3] ? 1 : 0; phase[i] = n[4] ? 1 : 0; }
    const av = new Uint8Array(E);
    const ef = new Int32Array(E), et = new Int32Array(E), ex = new Float64Array(E), ez = new Float64Array(E), eux = new Float64Array(E), euz = new Float64Array(E), el = new Float64Array(E), eax = new Uint8Array(E);
    for (let i = 0; i < E; i++) {
      const e = g.edges[i];
      av[i] = e[8] ? 1 : 0; ef[i] = e[0]; et[i] = e[1]; ex[i] = e[2]; ez[i] = e[3]; eux[i] = e[4]; euz[i] = e[5]; el[i] = e[6]; eax[i] = e[7];
      out[e[0]].push(i);
    }
    return { N, E, nx, nz, light, phase, out, ef, et, ex, ez, eux, euz, el, eax, av };
  }

  // ------------------------------------------------------------ cena: paredes, tokens, veículos estacionados
  function scan(st, sc, room) {
    const toks = [], parked = [], towers = [];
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
      } else if (e.kind === 'token' && !e.vehicleId && e.pose !== 'dead' && !e.hidden) toks.push(e.id);
      else if (e.kind === 'prop' && VEH_PRIM.test(e.primitive || '') && !NOT_OBSTACLE.test(e.primitive) && Array.isArray(e.position)) parked.push(e.id);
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
    st.toks = toks; st.parked = parked; st.towers = towers;
    st.tIds = new Array(toks.length + 1); st.tb = new Float64Array(3 * (toks.length + 1)); st.pb = new Float64Array(3 * (parked.length + 1));
    st.flyAlt = Math.max(30, maxTop + 8);
  }

  /** V7: posições dos tokens e dos veículos parados lidas UMA vez por quadro (x, y, z em buffers planos). */
  function fillBuffers(st) {
    const ents = st.sc.entities, tb = st.tb, pb = st.pb;
    let n = 0, m = 0;
    for (let i = 0; i < st.toks.length; i++) {
      const t = ents[st.toks[i]]; if (!t) continue;
      tb[n * 3] = t.position[0]; tb[n * 3 + 1] = t.position[1]; tb[n * 3 + 2] = t.position[2];
      st.tIds[n] = st.toks[i]; n++;
    }
    for (let i = 0; i < st.parked.length; i++) {
      const v = ents[st.parked[i]]; if (!v) continue;
      pb[m * 3] = v.position[0]; pb[m * 3 + 1] = v.position[1]; pb[m * 3 + 2] = v.position[2]; m++;
    }
    st.nTok = n; st.nPark = m;
  }

  // ------------------------------------------------------------ carros
  const rnd = (a, b) => a + Math.random() * (b - a);
  const newId = st => ++st.seq;

  function laneFree(st, edge, s, margin) {
    for (const c of st.cars) if (c.e === edge && Math.abs(c.s - s) < margin) return false;
    return true;
  }
  function obstacleFree(st, x, z, r) {
    for (const c of st.cars) if (Math.hypot(c.x - x, c.z - z) < r) return false;
    // gente e carros parados: folga de 5 m (o mapa tem ~140 NPCs; 11 m deixava quase nenhum ponto livre)
    for (const id of st.toks) { const t = st.sc.entities[id]; if (t && Math.hypot(t.position[0] - x, t.position[2] - z) < 5) return false; }
    for (const id of st.parked) { const v = st.sc.entities[id]; if (v && Math.hypot(v.position[0] - x, v.position[2] - z) < 5) return false; }
    return true;
  }
  /** Escolhe a próxima aresta a partir de um nó (sem voltar, se houver outra saída). */
  function nextEdge(g, node, from) {
    const outs = g.out[node];
    if (!outs.length) return -1;
    const fwd = outs.filter(e => g.et[e] !== from);
    let pool = fwd.length ? fwd : outs;
    // Cyber 8: rua de mão única sem saída (nó de chegada sem arestas de saída) faz o carro sumir no fim dela. Se houver
    // outra saída que continue, escolhe essa; só entra na sem saída quando não há alternativa.
    const live = pool.filter(e => g.out[g.et[e]].length > 0);
    if (live.length) pool = live;
    return pool[Math.floor(Math.random() * pool.length)];
  }
  function spawnCar(st, g, room) {
    if (!g.E) return false;
    for (let tries = 0; tries < 30; tries++) {
      const e = Math.floor(Math.random() * g.E);
      const s = rnd(0, Math.max(0, g.el[e] - 6));
      if (g.el[e] < 6) continue;
      const x = g.ex[e] + g.eux[e] * s, z = g.ez[e] + g.euz[e] * s;
      if (!obstacleFree(st, x, z, 9) || !laneFree(st, e, s, 9)) continue;
      const c = {
        id: 'tr' + newId(st), e, s, v: 0, x, z, yaw: Math.atan2(g.eux[e], g.euz[e]), vMax: g.av[e] ? 12 : 8,
        kind: Math.floor(Math.random() * KIND_N), color: Math.floor(Math.random() * COLOR_N), next: -1, stunT: 0, idle: 0, yieldT: 0,
      };
      c.vMax *= rnd(0.9, 1.1);
      c.next = nextEdge(g, g.et[e], e);
      st.cars.push(c);
      return true;
    }
    return false;
  }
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

  /** Obstáculo à frente na faixa (caixa estreita): devolve a distância até o ponto de parada, ou -1. */
  function aheadBox(fx, fz, ux, uz, y, ox, oz, oy, r) {
    const rx = ox - fx, rz = oz - fz;
    const along = rx * ux + rz * uz;
    const lat = -rx * uz + rz * ux;
    if (along < -r || along > LOOK + r) return -1;
    if (Math.abs(lat) > CAR_HALF_W + r + 0.3) return -1;
    if (Math.abs(oy - y) > 2.2) return -1;
    return Math.max(0, along - r - 0.2);
  }

  /** Token: além da frente do carro (até 1,2 m atrás da frente, porque o carro passou por cima) conta como obstáculo de distância 0. */
  function tokAhead(fx, fz, ux, uz, ox, oz, oy) {
    const rx = ox - fx, rz = oz - fz;
    const along = rx * ux + rz * uz;
    const lat = -rx * uz + rz * ux;
    if (along < -1.2 || along > LOOK + TOKEN_R) return -1;
    if (Math.abs(lat) > CAR_HALF_W + TOKEN_R + 0.3) return -1;
    if (Math.abs(oy) > 2.2) return -1;
    return Math.max(0, along - TOKEN_R - 0.2);
  }

  /** Um passo do tráfego de solo: freio por obstáculo, semáforo, prioridade, saída cheia, parede e tokens. */
  function stepGround(st, g, room, now) {
    const byEdge = st.byEdge;
    let hitList = null;
    for (const c of st.cars) {
      const e = c.e;
      const ux = g.eux[e], uz = g.euz[e];
      const len = g.el[e];
      const halfF = CAR_LEN / 2 + 0.2;
      const fx = c.x + ux * halfF, fz = c.z + uz * halfF;
      let dStop = Infinity;
      // carro da frente na mesma faixa
      const list = byEdge[e];
      for (const o of list) if (o !== c && o.s > c.s) {
        const d = o.s - c.s - CAR_LEN - 1.0;
        if (d < dStop && d < LOOK) dStop = d;
      }
      // ... e o carro que já entrou na rua seguinte (cruzamento): sem isto, o de trás batia no de trás
      if (c.next >= 0) for (const o of byEdge[c.next] || []) {
        const d = (len - c.s) + o.s - CAR_LEN - 1.0;
        if (d < dStop && d < LOOK) dStop = d;
      }
      // paredes (raio curto à frente, na altura do carro)
      if (st.walls) {
        const dw = st.walls.ray(fx, fz, ux, uz, LOOK, 0.3, 1.4);
        if (dw < LOOK) dStop = Math.min(dStop, Math.max(0, dw - 0.6));
      }
      // obstáculos parados e carros dos jogadores (círculos de PARKED_R), tokens (raio pequeno)
      // (posições lidas uma vez por quadro em st.pb / st.tb: ver fillBuffers)
      const pb = st.pb, tb = st.tb;
      for (let i = 0, k = 0; i < st.nPark; i++, k += 3) {
        const d = aheadBox(fx, fz, ux, uz, 0, pb[k], pb[k + 2], pb[k + 1], PARKED_R);
        if (d >= 0 && d < dStop) dStop = d;
      }
      for (let i = 0, k = 0; i < st.nTok; i++, k += 3) {
        const d = tokAhead(fx, fz, ux, uz, tb[k], tb[k + 2], tb[k + 1]);
        if (d >= 0 && d < dStop) {
          dStop = Math.min(dStop, d);
          // atropelamento: chegou batendo no token
          if (d < 0.6 && c.v > 3) (hitList ||= []).push({ id: st.tIds[i], v: c.v, car: c.id });
        }
      }
      // semáforo e prioridade no fim da aresta
      const rest = len - c.s;
      const node = g.et[e];
      if (rest < LOOK && c.stunT <= 0) {
        if (g.light[node]) {
          const green = ((Math.floor(now / LIGHT_SECS) + g.phase[node]) % 2 === 0) ? 0 : 1; // 0: eixo x verde
          if (green !== g.eax[e] && rest > 1.2) dStop = Math.min(dStop, rest - 1.2);
        } else if (rest > 1.2 && c.yieldT < 20) {
          // cruzamento pequeno: cede a quem chega de outra rua e está mais perto do nó
          for (const oe of st.inEdges[node]) {
            if (g.eax[oe] === g.eax[e]) continue;
            for (const o of byEdge[oe] || []) {
              const dO = g.el[oe] - o.s;
              if (dO < 8 && dO < rest && o.v > 0.5) dStop = Math.min(dStop, rest - 1.2);
            }
          }
        }
        // a rua de saída precisa ter espaço (não entra no cruzamento travando a rua)
        if (c.next >= 0 && rest < 8 && rest > 1.2 && c.yieldT < 20) {
          for (const o of byEdge[c.next] || []) if (o.s < 6) { dStop = Math.min(dStop, rest - 1.2); break; }
        }
      }
      // velocidade-alvo
      let vT = c.vMax;
      if (c.stunT > 0) { vT = 0; c.stunT -= DT; }
      if (dStop < Infinity) {
        if (dStop < 0.3) vT = 0;
        else vT = Math.min(vT, Math.sqrt(2 * BRAKE * dStop));
      }
      if (c.v < vT) c.v = Math.min(vT, c.v + ACC * DT);
      else c.v = Math.max(vT, c.v - HARD * DT);
      // parado sem motivo visível (fila de cruzamento): conta para o desbloqueio
      if (c.v < 0.05) { c.idle += DT; c.yieldT += DT; } else { c.idle = 0; c.yieldT = Math.max(0, c.yieldT - DT); }
      // andar; a parede não pode ser atravessada num passo (corta o avanço)
      let step = c.v * DT;
      if (st.walls && step > 0) {
        const dw = st.walls.ray(fx, fz, ux, uz, step + 0.6, 0.3, 1.4);
        if (dw < step + 0.6) step = Math.max(0, dw - 0.6);
      }
      c.s += step;
      // passou do fim da aresta: vai para a próxima (ou some, se for beco sem saída)
      let guard = 0;
      while (c.s >= g.el[c.e] && guard++ < 3) {
        const from = c.e;
        const nd = c.next;
        if (nd < 0) { c.gone = true; stats.dead++; break; }
        c.s -= g.el[from];
        c.e = nd;
        c.next = nextEdge(g, g.et[nd], from);
      }
      if (c.gone) continue;
      const E = c.e;
      c.x = g.ex[E] + g.eux[E] * c.s; c.z = g.ez[E] + g.euz[E] * c.s;
      c.yaw = Math.atan2(g.eux[E], g.euz[E]);
    }
    return hitList;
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
    if (!st || st.sid !== sid) {
      const g = parseGraph(sc.traffic);
      st = { sid, sc, g, cars: [], fly: [], walls: null, wsig: null, toks: [], parked: [], flyAlt: 30, scanT: 0, spawnT: 0, flyT: 0, seq: 0, byEdge: null, inEdges: null, bounds: null, hitCd: new Map() };
      st.inEdges = Array.from({ length: g.N }, () => []);
      for (let i = 0; i < g.E; i++) st.inEdges[g.et[i]].push(i);
      st.bounds = sc.bounds ? { minX: sc.bounds.minX, maxX: sc.bounds.minX + sc.bounds.size, minZ: sc.bounds.minZ, maxZ: sc.bounds.minZ + sc.bounds.size } : { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };
      sims.set(room, st);
    }
    st.sc = sc;
    return st;
  }

  function tickRoom(room, now) {
    const st0 = simFor(room);
    const on = onOf(room) && st0;
    if (!on) {
      const had = sims.get(room);
      if (had && (had.cars.length || had.fly.length)) { had.cars = []; had.fly = []; broadcast(room, { t: 'traffic.frame', sceneId: had.sid, ts: now, n: 0, c: [] }); }
      return;
    }
    const st = st0, g = st.g;
    // varredura só quando entram/saem entidades (sinalizado por entity.create/delete) e a cada 2 s por garantia: o custo
    // de varrer a cena inteira a cada quadro estourava o orçamento do tick
    if (st.dirty || now - st.scanT > 2000 || !st.scanned) {
      st.dirty = false;
      const tA = process.hrtime.bigint();
      scan(st, st.sc, room); st.scanT = now; st.scanned = true;
      const ms = Number(process.hrtime.bigint() - tA) / 1e6; stats.scanSum += ms; stats.scanN++; if (ms > stats.scanMax) stats.scanMax = ms;
    }
    // quantidade-alvo (cena com menos carros ganha novos devagar; ao baixar a densidade, os excedentes somem)
    const want = carTarget(room), wantFly = flyTarget(room);
    while (st.cars.length > want) st.cars.pop();
    while (st.fly.length > wantFly) st.fly.pop();
    if (st.cars.length < want && now >= st.spawnT) { const fast = st.cars.length < want / 2; if (spawnCar(st, g, room)) st.spawnT = now + (fast ? 300 : 700); else st.spawnT = now + 300; }
    if (st.fly.length < wantFly && now >= st.flyT) { spawnFly(st); st.flyT = now + 1500; }
    // índice por aresta deste quadro
    // (listas reaproveitadas: um quadro não aloca E arrays novos, o que pesava no coletor de lixo)
    if (!st.byEdge) st.byEdge = Array.from({ length: g.E }, () => []);
    else for (let i = 0; i < g.E; i++) st.byEdge[i].length = 0;
    for (const c of st.cars) if (!c.gone) st.byEdge[c.e].push(c);
    if (st.cars.length || st.fly.length) fillBuffers(st);
    const tS = process.hrtime.bigint();
    const hits = stepGround(st, g, room, now);
    const stepMs = Number(process.hrtime.bigint() - tS) / 1e6; stats.stepSum += stepMs; stats.stepN++; if (stepMs > stats.stepMax) stats.stepMax = stepMs;
    // desbloqueio: carro parado há muito tempo some (reaparece em outra rua)
    st.cars = st.cars.filter(c => !c.gone && !(c.idle > 25));
    // atropelamentos (um por token a cada 2 s)
    if (hits) {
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
    // quadro
    const rows = [];
    for (const c of st.cars) rows.push(c.id.slice(2) | 0, r2(c.x), r2(c.z), r2(c.yaw), c.kind, c.color, 0, 0, r2(c.v));
    for (const f of st.fly) rows.push((f.id.slice(2) | 0) + 100000, r2(f.x), r2(f.z), r2(Math.atan2(f.ux, f.uz)), f.kind, f.color, r2(f.alt), 1, r2(f.v));
    broadcast(room, { t: 'traffic.frame', sceneId: st.sid, ts: now, n: st.cars.length + st.fly.length, c: rows });
    stats.frames++;
  }

  // relógio: 10 Hz, só nas salas com alguém conectado
  const timer = setInterval(() => {
    const now = Date.now();
    for (const room of allLiveRooms()) {
      if (![...room.clients].some(c => c.user)) continue;
      const t0 = process.hrtime.bigint();
      try { tickRoom(room, now); } catch (err) { console.warn('[tráfego]', err?.message || err); }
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

  // gancho de teste (node): permite rodar um quadro sem relógio nem navegador (tools/qa/tests/v7z_traffic_sim.mjs)
  api.trafficSim = { tickRoom, simFor, sims, scan };

  // ------------------------------------------------------------ medição (mestre)
  handlers['traffic.stats'] = (client, room) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    return { ticks: stats.ticks, avgMs: stats.ticks ? Math.round(stats.sumMs / stats.ticks * 1000) / 1000 : 0, maxMs: Math.round(stats.maxMs * 1000) / 1000, lastMs: Math.round(stats.lastMs * 1000) / 1000, frames: stats.frames, cars: stats.cars, scanAvgMs: stats.scanN ? Math.round(stats.scanSum / stats.scanN * 1000) / 1000 : 0, scanMaxMs: Math.round(stats.scanMax * 1000) / 1000, stepAvgMs: stats.stepN ? Math.round(stats.stepSum / stats.stepN * 1000) / 1000 : 0, stepMaxMs: Math.round(stats.stepMax * 1000) / 1000, target: carTarget(room), flyTarget: flyTarget(room), dead: stats.dead, hits: stats.hits };
  };
}
