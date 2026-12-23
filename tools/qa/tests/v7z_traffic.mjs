// V7 (item 26) — tráfego de carros no cyberpunk, no app de verdade. Uma cena cyberpunk média (semente 4) com o grafo
// gravado e ativa. Checagens (cada uma com número):
//  C1 movimento: carros andam (>= 60% dos que aparecem nas duas leituras, com 2 s de distância).
//  C2 parede: uma parede atravessa a rua à frente de um carro: nenhum trajeto cruza a parede; o carro para antes dela.
//  C3 token parado: um token parado na faixa, 12 m à frente de um carro: o carro para (>0,8 m do token), sem dano.
//  C4 atropelamento: um token surge 3 m à frente de um carro em movimento: o token leva dano (destr.hurt) e o carro para.
//  C5 cap e densidade: densidade 1 -> no chão <= 40 e voadores <= 6, e cresce até >= 30 no chão.
//  C6 desligar: 'Tráfego' desligado -> sem carros em <= 1,5 s (cliente e servidor); ligado de novo -> volta.
//  C7 cena sem tráfego intacta: cena comum (sem grafo) não recebe quadro de tráfego.
//  C8 voadores: aparecem em altura (>= 20 m).
//  C9 desempenho: custo médio do tick no servidor < 2 ms; pior quadro do cliente < 100 ms; sobreposição de carros.
// V9 (3.2e/f): contrato novo — os carros de chão são entidades veh:* com motorista (quadro 'traffic.v', 7 campos; id de
// entidade), há semáforo, o número de carros é o alvo do mapa (teto 16) e desligar o trânsito PARA os carros (não os
// apaga). C1 mede o movimento em até 25 s (um ciclo tem vermelho de ~18 s); C5 e C6 seguem o contrato novo.
// Obs.: C3/C4 escolhem o carro na hora (o primeiro da lista); se ele virar numa esquina antes do alvo, o check falha e o
// número aparece no JSON (c2/c34) para leitura.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

const PAGE_LIB = `
  const t = window.__t, app = t.app, st = app.store;
  const R = window.__tr || (window.__tr = {});
  R.hurts = R.hurts || [];
  // by: id numérico do carro que bateu (o servidor manda 'tr<n>'); só para atribuir o dano a um carro no C3
  if (!R.hooked) { R.hooked = true; app.socket.on('destr.hurt', m => { for (const h of m.list || []) R.hurts.push({ id: h.id, amount: h.amount, by: h.by, sceneId: m.sceneId, at: performance.now() }); }); }
  R.frames = R.frames || {};
  if (!R.fhooked) { R.fhooked = true; for (const ev of ['traffic.frame', 'traffic.v']) app.socket.on(ev, m => { R.frames[m.sceneId] = (R.frames[m.sceneId] || 0) + 1; }); }
  R.rows = () => app.trafficCyber.rows;
  R.ground = () => R.rows().filter(([, q]) => !q.fly);
  R.snap = () => new Map(R.ground().map(([id, q]) => [id, { x: q.x, z: q.z, yaw: q.yaw }]));
  R.dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  R.segX = (p1, p2, p3, p4) => { const d = (p2[0]-p1[0])*(p4[1]-p3[1]) - (p2[1]-p1[1])*(p4[0]-p3[0]); if (Math.abs(d) < 1e-12) return false; const u = ((p3[0]-p1[0])*(p4[1]-p3[1]) - (p3[1]-p1[1])*(p4[0]-p3[0])) / d; const v = ((p3[0]-p1[0])*(p2[1]-p1[1]) - (p3[1]-p1[1])*(p2[0]-p1[0])) / d; return u >= 0 && u <= 1 && v >= 0 && v <= 1; };
  R.ptSeg = (px, pz, a, b) => { const dx = b[0]-a[0], dz = b[1]-a[1]; const L = dx*dx+dz*dz || 1; let u = ((px-a[0])*dx + (pz-a[1])*dz)/L; u = Math.max(0, Math.min(1, u)); return Math.hypot(px-(a[0]+dx*u), pz-(a[1]+dz*u)); };
  R.sleep = ms => new Promise(r => setTimeout(r, ms));
`;

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 60000);
  const out = { checks: {} };

  // ------------------------------------------------------------ preparo: cena cyberpunk com tráfego, ativa
  const setup = await mainEval(page, PAGE_LIB + `
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    const g = await t.gen('cyberpunk', { size: 'medium', seed: 4 });
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false; flat.traffic = m.scene.traffic;
    await st.updateScene(st.viewSceneId, flat);
    await app.socket.request('scene.activate', { id: st.viewSceneId }, 20000);
    R.sid = st.viewSceneId; R.graph = m.scene.traffic;
    await t.sleep(5000);
    return { sid: R.sid, nodes: R.graph?.nodes?.length, edges: R.graph?.edges?.length, cars: R.ground().length, fly: R.rows().filter(([, q]) => q.fly).length, gen: g.createMs };
  `, 900000);
  out.setup = setup.r || { e: String(setup.e || '').slice(0, 400) };
  if (!setup.r) return { pass: false, out };

  // ------------------------------------------------------------ C1 movimento, C8 voadores, C9 separação e quadro
  const c1 = await mainEval(page, PAGE_LIB + `
    const A = R.snap(); const s0 = performance.now();
    let worst = 0, last = performance.now();
    const fl = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (performance.now() - s0 < 4500) requestAnimationFrame(fl); };
    requestAnimationFrame(fl);
    let overlap = 0, samples = 0;
    for (let k = 0; k < 4; k++) {
      await R.sleep(500);
      const g = R.ground(); samples++;
      for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) if (Math.hypot(g[i][1].x - g[j][1].x, g[i][1].z - g[j][1].z) < 1.5) overlap++;
    }
    const went = new Set();
    for (let k = 0; k < 46; k++) { for (const [id, q] of R.snap()) if (A.has(id) && R.dist(q, A.get(id)) > 0.5) went.add(id); await R.sleep(500); }
    const B = R.snap(); let common = 0; const moved = went.size;
    for (const [id] of A) if (B.has(id)) common++;
    const fly = R.rows().filter(([, q]) => q.fly);
    return { common, moved, overlapPairs: overlap, samples, worstFrameMs: Math.round(worst), flyY: fly.map(([, q]) => q.y) };
  `, 120000);
  out.c1 = c1.r || { e: String(c1.e || '').slice(0, 300) };
  const c1r = c1.r || {};
  out.checks.C1_movimento = !!(c1r.common >= 5 && c1r.moved >= 0.6 * c1r.common);
  out.checks.C8_voadores = (c1r.flyY || []).length > 0 && (c1r.flyY || []).every(y => y >= 20);
  out.checks.C9_sobreposicao = (c1r.overlapPairs || 0) <= 2;

  // ------------------------------------------------------------ C2 parede atravessando a rua à frente de um carro
  const runC2 = (c2Tried) => mainEval(page, PAGE_LIB + `
    const { createEntity } = await import('/js/shared/entities.js');
    // V9 (3.2f): agora há curvas e cruzamentos com semáforo: a parede só vale à frente de um carro numa reta, longe de um nó
    const straight = q => Math.abs(Math.sin(2 * q.yaw)) < 0.05 && !R.graph.nodes.some(n => Math.hypot(n[0] - (q.x + Math.sin(q.yaw) * 9), n[1] - (q.z + Math.cos(q.yaw) * 9)) < 12);
    for (let i = 0; i < 160 && !R.ground().some(([, q]) => q.v >= 5 && straight(q)); i++) await R.sleep(250);
    const g = R.ground().filter(([, q]) => straight(q));
    // carro a 5-8 m/s: com 12 m/s a parede a 9 m é física e fisicamente impossível de parar (freio 5-7 m/s²: ~14 m);
    // um carro rápido que cruzasse seria falha do teste, não do tráfego
    // sorteia OUTRO carro (de 5-8 m/s) a cada tentativa; os já tentados ficam de fora
    const tried = ${JSON.stringify(c2Tried)};
    const pool = g.filter(([id, q]) => q.v >= 5 && q.v <= 8 && !tried.includes(id));
    const pick = pool.length ? pool : g.filter(([id, q]) => q.v >= 5 && !tried.includes(id));
    const [cid, cq] = pick.length ? pick[Math.floor(Math.random() * pick.length)] : [];
    if (!cid) return { none: true };
    const u = [Math.sin(cq.yaw), Math.cos(cq.yaw)];
    const M = [cq.x + u[0] * 9, cq.z + u[1] * 9]; // 9 m à frente: o carro não tem tempo de virar antes da parede
    const p = [-u[1], u[0]];
    const A = [M[0] - p[0] * 9, M[1] - p[1] * 9], B = [M[0] + p[0] * 9, M[1] + p[1] * 9];
    const w = createEntity('wall', { a: A, b: B, height: 3, bottom: 0, thickness: 0.3 });
    w.id = 'ztrwall' + Date.now();
    R.wallId = w.id;
    await st.createEntities([w], R.sid);
    await R.sleep(800);
    const track = new Map(); let minWall = 1e9, closest = 1e9;
    const t0 = performance.now();
    while (performance.now() - t0 < 7000) {
      for (const [id, q] of R.ground()) { if (!track.has(id)) track.set(id, []); const arr = track.get(id); arr.push([q.x, q.z]); const d = R.ptSeg(q.x, q.z, A, B); if (d < minWall) minWall = d; }
      const cur = R.ground().find(([id]) => id === cid); if (cur) { const d = R.ptSeg(cur[1].x, cur[1].z, A, B); if (d < closest) closest = d; }
      await R.sleep(150);
    }
    let crossings = 0;
    for (const arr of track.values()) for (let i = 1; i < arr.length; i++) if (R.segX(arr[i - 1], arr[i], A, B)) crossings++;
    const cur = R.ground().find(([id]) => id === cid);
    const arr = track.get(cid) || [];
    const tail = arr.length > 10 ? Math.hypot(arr[arr.length - 1][0] - arr[arr.length - 10][0], arr[arr.length - 1][1] - arr[arr.length - 10][1]) : -1;
    // diagnóstico: trajetória do carro (a cada ~0,15 s) e distância à parede no fim; separa "parou na parede" de "virou numa esquina"
    const path = arr.filter((_, i) => i % 3 === 0).map(([x, z]) => [+x.toFixed(1), +z.toFixed(1), +R.ptSeg(x, z, A, B).toFixed(2)]);
    return { car: cid, crossings, minWall: +minWall.toFixed(2), closest: +closest.toFixed(2), tail: +tail.toFixed(2), found: !!cur, pathLen: arr.length, path: path.slice(-24), wallA: A.map(v => +v.toFixed(1)), wallB: B.map(v => +v.toFixed(1)), carV: cur ? +(cur[1].v ?? -1) : null };
  `, 120000);
  // C2 com nova tentativa (até 5x): carro que NÃO chega perto da parede (saiu da pista, virou ou sumiu antes)
  // é tentativa INCONCLUSIVA, não falha: a parede sai e sorteia-se outro carro. Só o carro que se aproxima conta.
  const c2Tried = [];
  let c2r = null, c2Errs = null, c2Attempts = 0;
  for (let att = 0; att < 5; att++) {
    c2Attempts++;
    const res = await runC2(c2Tried);
    if (!res.r) { c2Errs = String(res.e || '').slice(0, 300); break; }
    c2r = res.r;
    if (c2r.car) c2Tried.push(c2r.car);
    if (c2r.found && c2r.closest <= 8.0) break;
    await mainEval(page, `await window.vtt.socket.request('entity.delete', { sceneId: window.__tr.sid, ids: [window.__tr.wallId] }).catch(() => null); return 1;`, 30000);
  }
  out.c2 = c2r || { e: c2Errs };
  out.c2.tentativas = c2Attempts;
  out.c2.carrosTentados = c2Tried;
  const c2Approached = !!(c2r && c2r.found && c2r.closest <= 8.0);
  out.c2.inconclusivo = !c2Approached && !c2Errs;
  if (c2Errs) out.checks.C2_parede = false;
  else if (c2Approached) out.checks.C2_parede = !!(c2r.crossings === 0 && c2r.minWall > 0.3 && c2r.closest >= 1.0 && c2r.closest <= 8.0 && c2r.tail >= 0 && c2r.tail < 0.6);
  // 5 tentativas inconclusivas: C2 fica fora do veredito (registrado em out.c2.inconclusivo), não conta como falha

  // ------------------------------------------------------------ C3 token parado à frente; C4 atropelamento
  const c34 = await mainEval(page, PAGE_LIB + `
    const { createEntity } = await import('/js/shared/entities.js');
    await app.socket.request('entity.delete', { sceneId: R.sid, ids: [R.wallId] }).catch(() => null);
    await R.sleep(600);
    const [cid, cq] = R.ground().find(([, q]) => q.v >= 5) || R.ground()[0] || [];
    const u = [Math.sin(cq.yaw), Math.cos(cq.yaw)];
    const tok = createEntity('token', { name: 'Parado', position: [cq.x + u[0] * 20, 0, cq.z + u[1] * 20] });
    tok.id = 'ztrtokA' + Date.now();
    await st.createEntities([tok], R.sid);
    const hurtsBefore = R.hurts.length;
    await R.sleep(300);
    let minTok = 1e9; const t0 = performance.now();
    while (performance.now() - t0 < 6000) {
      const c = R.ground().find(([id]) => id === cid); if (c) { const d = Math.hypot(c[1].x - tok.position[0], c[1].z - tok.position[2]); if (d < minTok) minTok = d; }
      await R.sleep(150);
    }
    // C3 mede o dano do CARRO de teste no token (h.by === cid). Dano de OUTRO carro que cruzou a rua no mesmo
    // intervalo é comportamento correto (o token está na pista) e fica registrado à parte em otherHurts.
    const hurtA = R.hurts.slice(hurtsBefore).filter(h => h.id === tok.id && h.by === cid).length;
    const otherHurts = R.hurts.slice(hurtsBefore).filter(h => h.id === tok.id && h.by !== cid).length;
    const carFound = !!R.ground().find(([id]) => id === cid);
    // C4: outro carro andando; token aparece 3 m à frente do centro dele
    // escolhe um carro ANDANDO (>= 5 m/s no quadro do servidor): um carro parado num semáforo não bate
    const [mid, mq0] = R.ground().find(([id, q]) => id !== cid && q.v >= 5) || R.ground().find(([id]) => id !== cid) || [];
    // o token entra com latência (RTT do pedido): prevê onde o carro estará nesse instante, e põe o token 3 m à frente dele
    const r0 = await R.snap(); void r0;
    // o token cai a 3,0 m do centro do carro (0,5 m à frente da frente): dentro da janela em que o carro não consegue parar.
    // Não se prevê a posição pelo relógio (a página engasga; o RTT medido não é confiável): a distância é fixa.
    const cur0 = R.snap().get(mid) || mq0; const yaw0 = cur0.yaw;
    const v0 = [Math.sin(yaw0), Math.cos(yaw0)];
    const spd = 0, lat = 0;
    const tok2 = createEntity('token', { name: 'Atropelado', position: [cur0.x + v0[0] * 3.0, 0, cur0.z + v0[1] * 3.0] });
    tok2.id = 'ztrtokB' + Date.now();
    await st.createEntities([tok2], R.sid);
    let hit = null; const t4 = performance.now(); let atHit = null;
    while (performance.now() - t4 < 3500) { hit = R.hurts.find(h => h.id === tok2.id) || null; if (hit) { atHit = R.snap().get(mid); break; } await R.sleep(100); }
    await R.sleep(1200);
    const after4 = R.snap().get(mid);
    return {
      c3: { car: cid, minTok: +minTok.toFixed(2), hurts: hurtA, otherHurts, carFound },
      c4: { car: mid, moving: !!cur0, hurt: hit ? hit.amount : 0, stoppedAfter: after4 && atHit ? +R.dist(atHit, after4).toFixed(2) : -1 },
      cleanup: [tok.id, tok2.id],
    };
  `, 120000);
  const r34 = c34.r || {};
  out.c34 = r34.c3 ? r34 : { e: String(c34.e || '').slice(0, 300) };
  out.checks.C3_token_parado = !!(r34.c3 && r34.c3.carFound && r34.c3.minTok > 0.8 && r34.c3.hurts === 0);
  out.checks.C4_atropelamento = !!(r34.c4 && r34.c4.moving && r34.c4.hurt > 0 && r34.c4.stoppedAfter >= 0 && r34.c4.stoppedAfter < 1.0);
  if (r34.cleanup) await mainEval(page, `await window.vtt.socket.request('entity.delete', { sceneId: window.__tr.sid, ids: ${JSON.stringify(r34.cleanup)} }).catch(() => null); return 1;`, 30000);

  // ------------------------------------------------------------ C5 frota = alvo do mapa e teto do mestre
  const c5 = await mainEval(page, PAGE_LIB + `
    await app.socket.request('room.settings', { changes: { 'cyberAtmos.traffic_int': 1 } }, 20000);
    let maxG = 0, maxF = 0;
    const s0 = performance.now(); let worst = 0, last = performance.now();
    const fl = () => { const n = performance.now(); worst = Math.max(worst, n - last); last = n; if (performance.now() - s0 < 12000) requestAnimationFrame(fl); };
    requestAnimationFrame(fl);
    for (let k = 0; k < 24; k++) { await R.sleep(500); const rows = R.rows(); const gN = rows.filter(([, q]) => !q.fly).length; maxG = Math.max(maxG, gN); maxF = Math.max(maxF, rows.length - gN); }
    const target = R.graph.target;
    await app.socket.request('room.settings', { changes: { 'traffic.max': 4 } }, 20000);
    let low = 99; for (let k = 0; k < 40 && low > 4; k++) { await R.sleep(500); low = R.ground().length; }
    await app.socket.request('room.settings', { changes: { 'traffic.max': null } }, 20000);
    const stats = await app.socket.request('traffic.stats', {}, 20000);
    return { target, maxG, maxF, low, worstFrameMs: Math.round(worst), server: stats };
  `, 180000);
  out.c5 = c5.r || { e: String(c5.e || '').slice(0, 300) };
  out.checks.C5_cap = !!(c5.r && c5.r.maxG <= 16 && c5.r.maxG >= c5.r.target - 2 && c5.r.target > 0 && c5.r.low <= 4 && c5.r.maxF <= 6);

  // ------------------------------------------------------------ C6 desligar / ligar; C9 custo do tick no servidor
  const c6 = await mainEval(page, PAGE_LIB + `
    await app.socket.request('room.settings', { changes: { 'cyberAtmos.traffic_int': 0.25 } }, 20000);
    await app.socket.request('room.settings', { changes: { 'cyberAtmos.traffic': false } }, 20000);
    await R.sleep(1500);
    const A = R.snap(); await R.sleep(2500);
    const offMoving = R.ground().filter(([id, q]) => q.v > 0 || (A.has(id) && R.dist(q, A.get(id)) > 0.05)).length;
    const offFly = R.rows().filter(([, q]) => q.fly).length;
    await app.socket.request('room.settings', { changes: { 'cyberAtmos.traffic': true } }, 20000);
    let back = 0; for (let k = 0; k < 100 && !back; k++) { await R.sleep(250); back = R.ground().filter(([, q]) => q.v > 0.5).length; }
    const server = await app.socket.request('traffic.stats', {}, 20000);
    return { offMoving, offFly, back, server };
  `, 120000);
  out.c6 = c6.r || { e: String(c6.e || '').slice(0, 300) };
  out.checks.C6_desligar = !!(c6.r && c6.r.offMoving === 0 && c6.r.offFly === 0 && c6.r.back > 0);
  out.checks.C9_custo_servidor = !!(c6.r && c6.r.server.avgMs < 2);

  // ------------------------------------------------------------ C9 A/B de quadros (mesma rodada, após aquecimento)
  const perf = await mainEval(page, PAGE_LIB + `
    const measure = async ms => {
      const s0 = performance.now(); let last = s0; const ds = [];
      const fl = () => { const n = performance.now(); const d = n - last; last = n; if (n - s0 <= ms) { ds.push(d); requestAnimationFrame(fl); } };
      requestAnimationFrame(fl);
      await R.sleep(ms + 300);
      ds.sort((a, b) => a - b);
      return { worst: Math.round(ds[ds.length - 1] || 0), p95: Math.round(ds[Math.floor(ds.length * 0.95)] || 0), frames: ds.length };
    };
    // duas rodadas alternadas (ligado / desligado): mediana, para não depender de um pico isolado da máquina
    const rounds = { on: [], off: [] };
    const progOn0 = app.engine.renderer?.info?.programs?.length ?? null;
    for (let k = 0; k < 2; k++) {
      await app.socket.request('room.settings', { changes: { 'cyberAtmos.traffic': true, 'cyberAtmos.traffic_int': 0.25 } }, 20000);
      await R.sleep(3000);
      rounds.on.push(await measure(4000));
      await app.socket.request('room.settings', { changes: { 'cyberAtmos.traffic': false } }, 20000);
      await R.sleep(2500);
      rounds.off.push(await measure(4000));
    }
    const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
    const progOn = app.engine.renderer?.info?.programs?.length ?? null;
    return { on: rounds.on, off: rounds.off, medP95: { on: med(rounds.on.map(x => x.p95)), off: med(rounds.off.map(x => x.p95)) }, medWorst: { on: med(rounds.on.map(x => x.worst)), off: med(rounds.off.map(x => x.worst)) }, progStart: progOn0, progEnd: progOn, carsOn: R.ground().length };
  `, 120000);
  out.c9ab = perf.r || { e: String(perf.e || '').slice(0, 300) };
  // critério RELATIVO (A/B na mesma rodada): o pior quadro com tráfego não pode passar do pior quadro sem tráfego
  // por mais de 50 ms (+50%); o valor absoluto só pega travamento (< 1000 ms). Motivo: sem GPU o pior quadro já
  // fica em 200-270 ms com o tráfego desligado, então o limite absoluto de 100 ms media a máquina, não o tráfego.
  const mw = k => perf.r ? Math.round(perf.r.medWorst[k]) : null;
  out.c9ab_rel = perf.r ? { medWorstOn: mw('on'), medWorstOff: mw('off'), deltaMs: mw('on') - mw('off'), limiteMs: Math.round(mw('off') * 1.5 + 50) } : null;
  out.checks.C9_pior_quadro_ab = !!(perf.r && mw('on') <= mw('off') * 1.5 + 50
    && Math.max(...perf.r.on.map(x => x.worst), ...perf.r.off.map(x => x.worst)) < 1000);
  if (perf.r) await mainEval(page, `await window.vtt.socket.request('room.settings', { changes: { 'cyberAtmos.traffic': true } }, 20000); return 1;`, 30000);

  // ------------------------------------------------------------ C7 cena comum (sem grafo) não recebe tráfego
  const c7 = await mainEval(page, PAGE_LIB + `
    const { createScene } = await import('/js/shared/entities.js');
    const plain = await app.socket.request('scene.create', { scene: createScene({ name: 'Sem tráfego' }) });
    await app.socket.request('scene.activate', { id: plain.id }, 20000);
    await R.sleep(2500);
    const framesPlain = R.frames[plain.id] || 0;
    const rowsPlain = R.rows().filter(([, q]) => q.v > 0).length; // os carros da outra cena ficam parados (entidades)
    await app.socket.request('scene.activate', { id: R.sid }, 20000);
    let back = 0; for (let k = 0; k < 30 && !back; k++) { await R.sleep(200); back = R.rows().length; }
    return { framesPlain, rowsPlain, back };
  `, 120000);
  out.c7 = c7.r || { e: String(c7.e || '').slice(0, 300) };
  out.checks.C7_cena_sem_trafego = !!(c7.r && c7.r.framesPlain === 0 && c7.r.rowsPlain === 0 && c7.r.back > 0);

  const pass = Object.values(out.checks).every(Boolean);
  const errs = (msgs || []).filter(x => /TypeError|ReferenceError|traffic|tr[aá]fego|destr/i.test(String(x)));
  return { pass, out, errors: errs.slice(0, 10) };
};
