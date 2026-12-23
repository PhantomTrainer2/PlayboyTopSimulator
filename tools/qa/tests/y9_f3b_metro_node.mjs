// V9 (3.2g) — a linha do metrô nos mapas gerados (interruptor ligado) e as contas puras de shared/metroLine.js. Node puro.
//  Por mapa (4 cidades + fantasma "silent", 3 tamanhos, N sementes): 1 linha, ≥ 3 estações (vai e vem ≥ 2), laço nos 4
//  lados, nada alto (parede, porta, prédio, objeto) no volume do trem (meia largura 1,9 m, de 5,2 a 10 m), escada sem
//  obstáculo e fora das ruas, pilar fora de cruzamento e faixa, enfeites retirados, linha antes de quem a refere.
//  Por linha: 1 h simulada com os trens a ≥ 20 m, velocidade/aceleração nos limites, portas no horário, vagão no traçado.
// Uso: node tests/y9_f3b_metro_node.mjs [sementes=8]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
for (const f of ['establishments', 'city', 'themes', 'themeCity', 'ghostCity']) await import(new URL(`build/${f}.js`, root));
const { METRO } = await import(new URL('build/metroPlan.js', root));
const L = await import(new URL('shared/metroLine.js', root));
const { SPEC } = L;

const SEEDS = +(process.argv[2] || 8);
const fails = new Map(); // regra → exemplos
const fail = (rule, ex) => { if (!fails.has(rule)) fails.set(rule, []); fails.get(rule).push(ex); };
const idOf = e => String(e.primitive || '').replace(/^pack:/, '');
const P = G.PACK_FOOTPRINTS;
const TALL = /^(tokyo-tower|jp-mirror-tower|cyber-tower|cy-mega|utility-pole|bell-tower|cy-crane|cy-chimney|cy-shack|jp-yokocho|h3-ferris)$/;
const FLAT = /^(floor|cy-floors|cy-puddles|cy-blockfx|road-paint|crosswalk|jp-set|tower-decor|puddle|oil-stain|checker-floor|water:.*|terrain|metro-.*)$/;

function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}
/** Dentro da caixa (orientada) do objeto, com folga? */
function inBox(e, x, z, pad) {
  const pk = P[idOf(e)], p = e.params || {}, w = +p.w || (idOf(e) === 'fence' && +p.length) || pk?.[0] || 0.5, d = +p.d || pk?.[1] || 0.5, ry = e.rotation?.[1] || 0;
  const dx = x - e.position[0], dz = z - e.position[2], lx = dx * Math.cos(ry) - dz * Math.sin(ry), lz = dx * Math.sin(ry) + dz * Math.cos(ry);
  return Math.abs(lx) <= w / 2 + pad && Math.abs(lz) <= d / 2 + pad;
}

function checkMap(k, type, map) {
  const ents = map.entities, lines = L.linesOf(ents);
  if (lines.length !== 1) return fail('1 linha por mapa', `${k}: ${lines.length}`);
  const { line, run } = lines[0].metro, ghost = type === 'horror-city';
  const idx = ents.indexOf(lines[0]);
  if (!/^tv[0-9a-z]{10,}$/.test(lines[0].id || '')) fail('id aleatório da linha', `${k}: ${lines[0].id}`);
  if (ents.some((e, i) => i < idx && (e.ride || /^pack:metro-/.test(e.primitive || '')))) fail('a linha vem antes de quem a refere', k);
  if (line.st.length < (line.loop ? 3 : 2) || line.st.length > 6) fail('número de estações', `${k}: ${line.st.length}`);
  if (line.st.some((s, i) => i && s.s <= line.st[i - 1].s)) fail('estações em ordem de s', k);
  if (Math.abs(L.pathLength(line.path) - line.len) > 0.01) fail('len = comprimento do path', `${k}: ${line.len}`);
  if (run.on !== true || run.t0 !== 0 || run.off !== 0) fail('relógio inicial', k);
  if (line.trains !== L.trainCount(line)) fail('número de trens', k);
  // peças contínuas (fim de uma = começo da outra; no laço, fecha)
  const p = {}, q = {};
  let acc = 0;
  for (let i = 0; i < line.path.length; i++) {
    const len = L.pieceLength(line.path[i]);
    acc += len;
    if (i === line.path.length - 1 && !line.loop) break;
    L.poseAt(line, acc - 1e-4, p); L.poseAt(line, acc + 1e-4, q);
    if (Math.hypot(p.x - q.x, p.z - q.z) > 0.01 || p.dx * q.dx + p.dz * q.dz < 0.999) fail('traçado contínuo', `${k}: peça ${i}`);
  }
  // o laço visita os 4 lados: há um trecho reto em cada sentido
  if (line.loop) {
    const dirs = new Set(line.path.filter(s => s[0] === 'l').map(s => `${Math.sign(s[3] - s[1])},${Math.sign(s[4] - s[2])}`));
    if (dirs.size !== 4) fail('laço nos 4 lados', `${k}: ${[...dirs]}`);
  }
  // volume do trem
  const high = ents.filter(e => (e.kind === 'wall' || e.kind === 'door') && (e.bottom || 0) + (e.height ?? 3) >= SPEC.VOL_Y0 && (e.bottom || 0) < SPEC.VOL_Y1);
  const tall = ents.filter(e => e.kind === 'prop' && Array.isArray(e.position) && e.position[1] < 3 && TALL.test(idOf(e)));
  const rects = (map.city?.buildings || []).filter(b => b.rect && (b.floors ?? 3) >= 2).map(b => b.rect);
  let hits = 0, ex = null;
  for (let s = 0; s <= line.len; s += 0.4) {
    L.poseAt(line, s, p);
    for (const lat of [-1.9, -1, 0, 1, 1.9]) {
      const x = p.x - p.dz * lat, z = p.z + p.dx * lat;
      const w = high.find(e => segDist(x, z, e.a, e.b) < 0.05) || tall.find(e => inBox(e, x, z, 0)) || rects.find(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
      if (w) { hits++; ex ||= `${k}: s=${s.toFixed(1)} (${x.toFixed(1)}, ${z.toFixed(1)}) ${w.primitive || w.kind || 'prédio'}`; }
    }
  }
  if (hits) fail('volume do trem livre', `${ex} (${hits} pontos)`);
  // retirados
  const gone = ents.filter(e => /^(monorail|cy-station|jp-viaduct|cy-walkway)$/.test(idOf(e)));
  if (gone.length) fail('enfeites substituídos saem do mapa', `${k}: ${gone.map(idOf)}`);
  // árvore a menos de 2,6 m do eixo
  for (const e of ents) if (idOf(e) === 'tree' && L.nearestS(line, e.position[0], e.position[2]).d < 2.5) { fail('árvore fora do eixo', k); break; }
  // estações e coberturas
  const st = ents.filter(e => idOf(e) === 'metro-station'), covers = ents.filter(e => idOf(e) === 'metro-cover'), decks = ents.filter(e => idOf(e) === 'metro-deck');
  if (st.length !== line.st.length || covers.length !== st.length) fail('1 estação e 1 cobertura por parada', `${k}: ${st.length}/${covers.length}/${line.st.length}`);
  if (decks.some(e => !e.roof || e.level !== 2) || covers.some(e => !e.roof || e.level !== 3) || st.some(e => e.roof || e.level !== 0)) fail('corte: tabuleiro e cobertura são roof; estação não', k);
  const deckLen = decks.reduce((n, e) => n + L.pieceLength(e.params.path[0]), 0);
  if (Math.abs(deckLen - line.len) > 0.1 || decks.some(e => L.pieceLength(e.params.path[0]) > 36.01)) fail('tabuleiro cobre o traçado em trechos ≤ 36 m', `${k}: ${deckLen.toFixed(1)}/${line.len}`);
  const segs = ents.filter(e => e.kind === 'wall' || e.kind === 'door'), ground = ents.filter(e => (e.kind === 'prop' || e.kind === 'model') && Array.isArray(e.position) && e.position[1] > -1 && e.position[1] < 9.4 && !FLAT.test(idOf(e)) && idOf(e) !== 'street-corner');
  const walls = ents.filter(e => e.kind === 'floor' || (e.primitive === 'floor' && e.params?.material === 'asphalt'));
  for (const e of st) {
    const found = L.lineOfStation(ents, e);
    if (!found || found.entity !== lines[0]) { fail('a estação acha a sua linha pela posição', k); continue; }
    const S = e.params, pose = L.stationPose(line, found.st);
    if (S.side !== line.st[found.st].side || S.name !== line.st[found.st].name) fail('estação e parada combinam', k);
    // a escada ocupa do chão até 2,2 m acima do degrau (e o patamar de cima, até a ponta da plataforma)
    const top = Math.sign(S.stair.x0 || -S.stair.x1) * S.len / 2;
    const lo = Math.min(S.stair.x0, S.stair.x1, top), hi = Math.max(S.stair.x0, S.stair.x1, top);
    const stepY = lx => S.floor * Math.max(0, Math.min(1, (lx - S.stair.x1) / (S.stair.x0 - S.stair.x1)));
    let bad = null;
    for (let lx = lo; lx <= hi; lx += 0.3) for (let lz = S.stair.z - 0.75; lz <= S.stair.z + 0.75; lz += 0.3) {
      const w = L.toWorld(pose, lx, lz);
      const head = stepY(lx) + 2.2;
      const hit = segs.find(s => (s.bottom || 0) < head && segDist(w.x, w.z, s.a, s.b) < (s.kind === 'door' ? 1.1 : 0.05)) || ground.find(g => g.position[1] < head && inBox(g, w.x, w.z, 0));
      if (hit) bad ||= `${k}: ${S.name} (${w.x.toFixed(1)}, ${w.z.toFixed(1)}) ${hit.primitive || hit.kind}`;
    }
    if (bad) fail('escada sem obstáculo', bad);
    if (Math.abs(S.stair.z) - S.stair.w / 2 < S.edge + S.w - 0.01) fail('escada por fora da plataforma', `${k}: z=${S.stair.z}`);
    if (Math.abs(S.stair.n * S.stair.rise - S.floor) > 0.05 || S.doors.length !== 4) fail('escada chega ao piso; 4 portões', k);
  }
  // pilares × faixas e cruzamentos (verdade do mapa, não do planejador)
  const cross = ents.filter(e => idOf(e) === 'crosswalk').flatMap(e => (e.params.list || []).map(c => [e.position[0] + c[0], e.position[2] + c[1]]));
  const nodes = map.scene.traffic?.nodes || [];
  let pillars = 0;
  for (const e of decks) for (const [px, pz] of e.params.pillars) {
    const x = e.position[0] + px, z = e.position[2] + pz;
    pillars++;
    if (nodes.some(n => Math.abs(x - n[0]) < n[5] && Math.abs(z - n[1]) < n[6])) fail('pilar fora de cruzamento', `${k}: (${x.toFixed(1)}, ${z.toFixed(1)})`);
    if (cross.some(c => Math.hypot(x - c[0], z - c[1]) < 1.6)) fail('pilar fora de faixa', `${k}: (${x.toFixed(1)}, ${z.toFixed(1)})`);
  }
  if (pillars < line.len / 40) fail('há pilares', `${k}: ${pillars} em ${line.len} m`);
  if (map.scene.traffic && map.scene.traffic.mid !== true) fail('traffic.mid marcado', k);
  // gente
  const people = ents.filter(e => e.npc?.role === 'commuter'), riding = people.filter(e => e.ride);
  if (ghost ? people.length : riding.length !== line.trains * 2) fail('passageiros (fantasma sem ninguém)', `${k}: ${people.length}/${riding.length}`);
  if (riding.some(e => e.ride.line !== lines[0].id || !L.SEATS[e.ride.seat] || e.pose !== 'sit')) fail('passageiro sentado, ligado à linha', k);
  if (people.filter(e => !e.ride).some(e => e.position[1] !== SPEC.FLOOR)) fail('quem espera está no piso da plataforma', k);
}

/** 1 h de relógio a 10 Hz: distância entre trens, velocidade, aceleração, portas, paradas, vagão no traçado. */
function checkRun(k, line) {
  const run = { on: true, t0: 0, off: 0 }, tt = L.timetable(line), T0 = 1766448000000;
  const a = {}, b = {}, p = {}, dt = 0.1;
  let prev = [], minGap = Infinity, vmax = 0, vcurve = 0, amax = 0, jump = 0, badDoor = 0, stops = new Set(), carOff = 0;
  for (let n = 0; n <= 36000; n++) {
    const now = T0 + n * dt * 1000, cur = [];
    for (let i = 0; i < line.trains; i++) {
      const T = L.trainAt(line, run, i, now, {});
      cur.push(T);
      vmax = Math.max(vmax, T.v);
      L.poseAt(line, T.s, p);
      if (p.curve) vcurve = Math.max(vcurve, T.v);
      const o = prev[i];
      if (o) {
        let d = Math.abs(T.s - o.s);
        if (line.loop) d = Math.min(d, line.len - d);
        jump = Math.max(jump, d - SPEC.V_STRAIGHT * dt);
        if (o.dwell === T.dwell) amax = Math.max(amax, Math.abs(T.v - o.v) / dt);
      }
      if (T.doors > 0 && (!T.dwell || T.v > 1e-6 || Math.abs(T.s - line.st[T.station].s) > 1e-3 && Math.abs(Math.abs(T.s - line.st[T.station].s) - line.len) > 1e-3)) badDoor++;
      if (T.dwell) {
        stops.add(T.station);
        if (Math.abs(T.tau + T.left - SPEC.DWELL) > 1e-6) badDoor++;
        const want = T.tau < 1 ? T.tau : T.tau < 15.5 ? 1 : T.tau < 16.5 ? 16.5 - T.tau : 0;
        if (Math.abs(T.doors - want) > 1e-6 || T.chime !== (T.tau >= 14 && T.tau < 16.5)) badDoor++;
      }
      if (n % 7 === 0) for (let c = 0; c < line.cars; c++) {
        const C = L.carPose(line, T.s, c, {});
        carOff = Math.max(carOff, L.nearestS(line, C.x, C.z).d);
      }
    }
    for (let i = 0; i < cur.length; i++) for (let j = i + 1; j < cur.length; j++) {
      let d = Math.abs(cur[i].s - cur[j].s);
      if (line.loop) d = Math.min(d, line.len - d);
      minGap = Math.min(minGap, d);
    }
    prev = cur;
  }
  const trainLen = SPEC.CAR_LEN + (line.cars - 1) * SPEC.CAR_PITCH;
  if (line.trains > 1 && !(minGap >= 20 && minGap > trainLen)) fail('trens nunca a menos de 20 m', `${k}: ${minGap.toFixed(1)} m`);
  if (vmax > 10.001 || vcurve > 4.501 || amax > 1.02 || jump > 0.02) fail('velocidade ≤ 10 (4,5 na curva), aceleração ≤ 1, sem salto', `${k}: v=${vmax.toFixed(2)} curva=${vcurve.toFixed(2)} a=${amax.toFixed(2)} salto=${jump.toFixed(3)}`);
  if (badDoor) fail('portas só paradas na estação, no horário', `${k}: ${badDoor}`);
  if (stops.size !== line.st.length) fail('todas as estações são visitadas', `${k}: ${stops.size}/${line.st.length}`);
  if (carOff > 1.0) fail('vagão sobre o traçado (corda ≤ 1 m)', `${k}: ${carOff.toFixed(2)}`);
  // parada pelo mestre: congela e volta de onde estava
  const now = T0 + 12345678, x = L.trainAt(line, run, 0, now, a).s, stopped = L.stopRun(run, now);
  if (Math.abs(L.trainAt(line, stopped, 0, now + 99999, b).s - x) > 1e-6 || Math.abs(L.trainAt(line, L.goRun(stopped, now + 99999), 0, now + 99999, b).s - x) > 1e-3) fail('parar e seguir', k);
  // próximo trem
  for (let i = 0; i < line.st.length; i++) {
    const w = L.nextArrival(line, run, i, now);
    if (!(w >= 0 && w <= tt.T)) { fail('próximo trem', `${k}: ${w}`); continue; }
    if (w > 0 && !L.trainAt(line, run, 0, now, a).dwell) {
      let ok = false;
      for (let t = 0; t < line.trains; t++) { const q = L.trainAt(line, run, t, now + (w + 0.01) * 1000, b); if (q.dwell && q.station === i) ok = true; }
      if (!ok) fail('próximo trem chega na hora dita', `${k}: estação ${i} em ${w.toFixed(1)} s`);
    }
  }
  return { T: tt.T, minGap };
}

METRO.on = true;
const TYPES = [['city', {}], ['japan-modern', {}], ['cyberpunk', {}], ['horror-city', {}], ['horror-city', { layout: 'silent' }]];
const stats = { maps: 0, loop: 0, shuttle: 0, stations: 0, T: [1e9, 0], gap: 1e9, planMs: 0 };
const warn = console.warn;
const planWarn = [];
console.warn = (...a) => { if (/metrô/.test(a[0])) planWarn.push(a.join(' ')); };
for (const [type, opts] of TYPES) for (const size of ['small', 'medium', 'large']) for (let seed = 1; seed <= SEEDS; seed++) {
  const k = `${type}${opts.layout ? ':' + opts.layout : ''} ${size} ${seed}`;
  const map = G.generateMap(type, { ...opts, size, seed });
  stats.maps++;
  checkMap(k, type, map);
  const line = L.linesOf(map.entities)[0]?.metro.line;
  if (!line) continue;
  line.loop ? stats.loop++ : stats.shuttle++;
  stats.stations += line.st.length;
  const r = checkRun(k, line);
  stats.T = [Math.min(stats.T[0], Math.round(r.T)), Math.max(stats.T[1], Math.round(r.T))];
  stats.gap = Math.min(stats.gap, Math.round(r.gap ?? r.minGap));
}
// mesma semente, mesmo mapa (fora os ids)
const strip = m => JSON.stringify(m.entities.map(e => [e.primitive || e.kind, e.position, e.a, e.b, e.params, e.metro, e.ride && { ...e.ride, line: 0 }])); // ids dos geradores são aleatórios
for (const type of ['city', 'cyberpunk', 'japan-modern']) if (strip(G.generateMap(type, { size: 'medium', seed: 3 })) !== strip(G.generateMap(type, { size: 'medium', seed: 3 }))) fail('mesma semente, mesmo mapa', type);
// opção da geração também liga
METRO.on = false;
if (L.linesOf(G.generateMap('city', { size: 'small', seed: 1, metro: true }).entities).length !== 1) fail('opção metro: true liga', 'city');
if (L.linesOf(G.generateMap('city', { size: 'small', seed: 1 }).entities).length !== 0) fail('desligado por padrão', 'city');
console.warn = warn;
if (planWarn.length) fail('planejador sem erro', planWarn[0]);

// vai e vem (sem laço): 1 trem, vai e volta sem virar o vagão
{
  const line = { style: 'moderno', h: 6.2, floor: 7.15, loop: false, R: 10, path: [['l', -100, 0, 100, 0]], len: 200, cars: 2, st: [{ s: 20, side: 1, name: 'a' }, { s: 100, side: -1, name: 'b' }, { s: 180, side: 1, name: 'c' }] };
  line.trains = L.trainCount(line);
  if (line.trains !== 1) fail('vai e vem leva 1 trem', String(line.trains));
  checkRun('vai e vem', line);
  const seq = [], run = { on: true, t0: 0, off: 0 };
  let yaws = new Set();
  for (let t = 0; t < 3 * L.timetable(line).T; t += 1) { const T = L.trainAt(line, run, 0, t * 1000, {}); if (T.dwell && seq[seq.length - 1] !== T.station) seq.push(T.station); yaws.add(Math.round(L.carPose(line, T.s, 0, {}).yaw * 100)); }
  if (!seq.slice(0, 5).join(',').startsWith('0,1,2,1,0')) fail('vai e vem: 0,1,2,1,0', seq.slice(0, 6).join(','));
  if (yaws.size !== 1) fail('vai e vem: o vagão não vira', [...yaws].join(','));
}
// interior: lugares sentados válidos, corredor livre, vãos só com a porta aberta, ida e volta mundo ↔ vagão
{
  if (L.SEATS.length !== 16) fail('16 lugares', String(L.SEATS.length));
  for (let x = -3.8; x <= 3.8; x += 0.1) if (!L.innerFree(x, 0.4, 0.25, 0)) { fail('corredor livre', x.toFixed(1)); break; }
  for (const side of [-1, 1]) for (const dx of SPEC.DOOR_X) {
    if (!L.innerFree(dx, side * 1.3, 0.2, side)) fail('vão aberto passa', `${dx},${side}`);
    if (L.innerFree(dx, side * 1.3, 0.2, 0) || L.innerFree(dx, side * 1.3, 0.2, -side)) fail('porta fechada barra', `${dx},${side}`);
    if (L.innerCrosses(dx, side * 0.4, dx, side * 1.34, side) || !L.innerCrosses(dx, side * 0.4, dx, side * 1.34, 0)) fail('passo pela porta', `${dx},${side}`);
  }
  if (!L.innerCrosses(0.4, 0.4, 0.4, 1.3, 1)) fail('banco não se atravessa', '');
  const pose = { x: 10, z: -4, dx: Math.cos(0.7), dz: Math.sin(0.7) }, w = L.toWorld(pose, 2, -1), l = L.toLocal(pose, w.x, w.z);
  if (Math.hypot(l.x - 2, l.z + 1) > 1e-9 || Math.abs(L.facingLocal(pose, L.facingWorld(pose, 1.2)) - 1.2) > 1e-9) fail('mundo ↔ vagão', `${l.x},${l.z}`);
}

// custo do relógio do servidor no maior mapa: cyberpunk grande, semente 1, com os passageiros NPC (uma volta, 500 ms por passo)
{
  const { register } = await import(new URL('../../../server/mods/metro.js', import.meta.url));
  const set = (o, path, v) => { const k = path.split('.'), last = k.pop(); k.reduce((a, b) => a[b], o)[last] = v; };
  const api = { handlers: {}, refKeys: [], entityChangeHooks: [], messageGuards: [], send() {}, combatMoveCheck: () => null, isDeadToken: () => false, applyEntityChanges: (c, room, sid, e, ch) => { for (const k in ch) set(e, k, ch[k]); } };
  register(api);
  const map = G.generateMap('cyberpunk', { size: 'large', seed: 1, metro: true }), line = L.linesOf(map.entities)[0].metro.line;
  const entities = Object.fromEntries(map.entities.map((e, i) => [e.id || 'e' + i, e]));
  for (const id in entities) entities[id].id = id;
  const room = { state: { activeSceneId: 's', scenes: { s: { entities } } }, clients: new Set([{ cid: 'h', user: { id: 'u' } }]), hostCid: 'h' };
  const steps = Math.ceil(L.timetable(line).T * 2), T0 = 1766448000000;
  let sum = 0, max = 0, first = 0;
  for (let n = 0; n <= steps; n++) {
    const t0 = performance.now();
    api.metro.tick(room, T0 + n * 500);
    const ms = performance.now() - t0;
    if (!n) first = ms; else { sum += ms; max = Math.max(max, ms); }
  }
  const cost = { entities: map.entities.length, tokens: map.entities.filter(e => e.kind === 'token').length, trains: line.trains, riders: api.metro.stats.riders, ticks: steps, firstMs: +first.toFixed(2), avgMs: +(sum / steps).toFixed(3), maxMs: +max.toFixed(2) };
  console.log('custo cyberpunk large 1', JSON.stringify(cost));
  if (cost.avgMs > 1 || line.trains < 2 || cost.riders < line.trains * 2) fail('custo do relógio no maior mapa (média ≤ 1 ms)', JSON.stringify(cost));
}

for (const [rule, ex] of fails) console.log(`FAIL ${rule} (${ex.length}x): ${ex.slice(0, 3).join(' | ')}`);
console.log(JSON.stringify(stats));
console.log(fails.size ? 'FALHOU' : 'PASSOU');
process.exit(fails.size ? 1 : 0);
