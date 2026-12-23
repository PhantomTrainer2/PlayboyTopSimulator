// V9 (3.2g) — metrô de ponta a ponta com DOIS clientes (mestre + jogadora, teclado de verdade): entrar a pé pela porta
// aberta, andar dentro (parede e banco barram), sentar/levantar no F, viajar (os dois veem o mesmo), reconectar no meio,
// portas fechadas barram, sair a pé em outra estação, mestre para/segue. Confere também: programas de shader compilados
// dentro de quadro, número de luzes e câmera presa ao vagão.
// Uso (em tools/qa): GPU=1 node run.mjs http://localhost:3641 tests/y9_f3b_metrocli_e2e.mjs out/y9_f3b_metrocli
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { run, makeCity } from './y9_f3b_metrocli_img.mjs';
import { writeFileSync } from 'node:fs';

/** Conta linkProgram fora do aquecimento (chamado de dentro do desenho = travada). */
const PROBE = `
  if (!window.__links) {
    window.__links = { inFrame: [], warm: 0 };
    // que objeto/material estava sendo desenhado quando o programa nasceu
    const R = window.vtt.engine.renderer, draw = R.renderBufferDirect.bind(R);
    let cur = '';
    R.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      let path = '', o = object;
      for (let i = 0; o && i < 5; i++, o = o.parent) path += '/' + (o.name || o.type) + (o.userData?.entityId ? '#' + o.userData.entityId : '');
      cur = material.type + ' ' + (material.name || '') + ' v' + +!!material.vertexColors + ' inst' + +!!object.isInstancedMesh + ' skin' + +!!object.isSkinnedMesh + ' ' + path;
      return draw(camera, scene, geometry, material, object, group);
    };
    const orig = WebGL2RenderingContext.prototype.linkProgram;
    WebGL2RenderingContext.prototype.linkProgram = function (p) {
      Error.stackTraceLimit = 60;
      const s = String(new Error().stack);
      if (!/renderBufferDirect/.test(s)) window.__links.warm++; else window.__links.inFrame.push(cur + ' :: ' + s.split('\\n').slice(2, 22).join(' | ').replace(/https?:\\/\\/[^/]+/g, '').slice(0, 1800));
      return orig.call(this, p);
    };
  }
  return true;
`;
const COMMON = `
  const lights = () => { let n = 0; app.engine.scene.traverse(o => { if (o.isLight) { let v = true; for (let p = o; p; p = p.parent) if (!p.visible) v = false; if (v) n++; } }); return n; };
  const state = id => {
    const e = st.entity(id), v = app.scenes.view(id), tr = app.metro.trains()[0];
    const r = e?.ride || null, car = r ? tr.cars[r.c] : null;
    const l = car && v ? L.toLocal(car, v.displayPos.x, v.displayPos.z, {}) : null;
    return { ride: r, pos: v ? v.displayPos.toArray().map(n => +n.toFixed(3)) : null, local: l ? [+l.x.toFixed(3), +l.z.toFixed(3)] : null, seat: r?.seat ?? null,
      s: +tr.s.toFixed(2), v: +tr.v.toFixed(2), dwell: tr.dwell, station: tr.station, doors: +tr.doors.toFixed(2), clock: app.metro.now() - Date.now(),
      camDist: v ? +app.engine.camera.position.distanceTo(v.displayPos).toFixed(2) : null, moveSpeed: v?.act?.speed ?? null,
      spots: [...(app.audio?._spotStates?.keys() || [])].filter(k => k.startsWith('metro:')), audio: app.audio?.ctx?.state };
  };
`;

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: [], data: {} };
  const save = () => writeFileSync(outDir + '/e2e.json', JSON.stringify(out, null, 1));
  const ck = (n, ok, d) => { out.checks.push({ n, ok: !!ok, ...(ok ? {} : { d }) }); save(); };
  const roomId = await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await run(page, `await window.__t.quality('media'); return true;`);
  const city = await makeCity(page, process.env.CITY || 'city');
  ck('cidade com metrô e frota pronta', city.line && city.stats?.ready, city);
  if (!city.line) return out;
  let P = await joinAsPlayer(browser, base, roomId, 'Ana', msgs);
  let pp = P.page;
  await mainEval(pp, T_HELPERS);
  await run(pp, `await window.__t.quality('media'); for (let i = 0; i < 100 && !app.metro?.stats?.ready; i++) await wait(300); await wait(3000); return true;`, 120000);
  const G = (code, t) => run(page, COMMON + code, t), J = (code, t) => run(pp, COMMON + code, t);
  const uid = await J(`return st.user?.id || st.state?.you?.id || app.store.user.id;`);

  // ficha da jogadora na plataforma da estação 1, de frente para uma porta
  const setup = await G(`
    const { createEntity } = await import('/js/shared/entities.js');
    await freeze(1, 8);
    const e = stationE(1), p = e.params;
    const tr = app.metro.trains()[0];
    // porta do carro 1 mais perto do meio da estação
    let best = null;
    for (const c of [0, 1]) for (const dx of [-2.1, 2.1]) {
      const w = L.toWorld(tr.cars[c], dx, tr.side * 1.35, {});
      const d = Math.hypot(w.x - e.position[0], w.z - e.position[2]);
      if (!best || d < best.d) best = { c, dx, d };
    }
    const w = L.toWorld(tr.cars[best.c], best.dx, tr.side * 3.0, {}), inW = L.toWorld(tr.cars[best.c], best.dx, tr.side * 0.3, {});
    const tk = createEntity('token', { name: 'Ana', position: [w.x, p.floor, w.z], ownerIds: ['${uid}'] });
    tk.id = (await st.createEntities([tk])).ids[0];
    await wait(2000);
    return { id: tk.id, car: best.c, door: best.dx, side: tr.side, toTrain: [inW.x - w.x, inW.z - w.z], floor: p.floor };
  `);
  out.data.setup = setup;
  const id = setup.id;
  await mainEval(page, PROBE); await mainEval(pp, PROBE);   // antes do 3ª pessoa: o trem de perto aparece pela 1ª vez aqui
  await J(`app.cameras.setMode('follow', { view: app.scenes.view('${id}') }); await wait(2500); return true;`);
  const before = { g: await G(`return lights();`), p: await J(`return lights();`) };

  /** Aponta a câmera para que W ande na direção (dx, dz) do mundo, e segura as teclas por ms. */
  const face = (dx, dz) => J(`app.cameras.followYaw = Math.atan2(${-dx}, ${-dz}); app.cameras.followPitch = 0.35; await window.__t.frames(5); return true;`);
  const hold = async (keys, ms) => { for (const k of keys) await pp.keyboard.down(k); await pp.waitForTimeout(ms); for (const k of keys) await pp.keyboard.up(k); await pp.waitForTimeout(700); };
  const carDir = (lx, lz) => J(`const e = st.entity('${id}'), P = app.metro.trains()[0].cars[e.ride ? e.ride.c : ${setup.car}]; return [P.dx * ${lx} - P.dz * ${lz}, P.dz * ${lx} + P.dx * ${lz}];`);
  const both = async () => ({ g: await G(`return state('${id}');`), p: await J(`return state('${id}');`) });
  await pp.bringToFront();

  // 1) entrar a pé
  await face(...setup.toTrain);
  await hold(['KeyW'], 1500);
  let s = await both(); out.data.entrou = s;
  ck('entrou a pé pela porta aberta (os dois veem)', s.p.ride && s.g.ride && s.p.ride.c === setup.car, s);
  await pp.screenshot({ path: outDir + '/e2e_1_entrou.png' });
  // 2) parede/banco barram
  let d = await carDir(1, 0); await face(...d); await hold(['KeyW'], 700);
  d = await carDir(0, 1); await face(...d); await hold(['KeyW'], 1500);
  s = await both(); out.data.parede = s;
  ck('banco/parede barram o lado', s.p.ride && Math.abs(s.p.ride.z) <= 0.85 && s.p.local && Math.abs(s.p.local[1]) <= 0.9, s.p);
  d = await carDir(1, 0); await face(...d); await hold(['KeyW', 'ShiftLeft'], 3500);
  s = await both(); out.data.ponta = s;
  ck('a ponta do vagão barra', s.p.ride && s.p.ride.x <= 4.11 && s.p.ride.x > 3.0, s.p);
  ck('mestre vê o mesmo lugar dentro do vagão', s.g.ride && Math.hypot(s.g.local[0] - s.p.local[0], s.g.local[1] - s.p.local[1]) < 0.2, s);
  // 3) sentar e levantar
  await pp.keyboard.press('KeyF'); await pp.waitForTimeout(1200);
  s = await both(); out.data.sentou = s;
  ck('F senta', s.p.seat !== null && s.g.seat === s.p.seat, s);
  await pp.screenshot({ path: outDir + '/e2e_2_sentada.png' });
  await pp.keyboard.press('KeyF'); await pp.waitForTimeout(1200);
  s = await both();
  ck('F levanta', s.p.seat === null && s.g.seat === null && s.p.ride, s);
  // 4) portas fechadas barram a saída
  await G(`await freeze(1, 17); return true;`);
  d = await carDir(-1, 0); await face(...d); await hold(['KeyW'], 900);
  d = await carDir(0, setup.side); await face(...d); await hold(['KeyW'], 1500);
  s = await both(); out.data.fechadas = s;
  ck('portas fechadas: ninguém sai', s.p.ride && Math.abs(s.p.local[1]) < 1.36, s.p);
  // 5) viajar: segue; os dois clientes e a câmera
  await G(`await app.socket.request('metro.ctl', { sceneId: st.viewSceneId, line: lineE().id, op: 'go' }); return true;`);
  const samples = [];
  for (let i = 0; i < 10; i++) {
    await pp.waitForTimeout(1500);
    const [g, p] = await Promise.all([G(`return state('${id}');`), J(`return state('${id}');`)]);
    samples.push({ g, p });
    if (i === 6) await pp.screenshot({ path: outDir + '/e2e_3_viajando.png' });
  }
  out.data.viagem = samples;
  const moving = samples.filter(q => q.p.v > 3);
  ck('o trem andou com a passageira', moving.length >= 3, samples.map(q => q.p.v));
  ck('relógio dos dois clientes difere < 30 ms (0,3 m a 10 m/s)', samples.every(q => Math.abs(q.g.clock - q.p.clock) < 30), samples.map(q => q.g.clock - q.p.clock));
  ck('sem escorregar: posição local parada durante a viagem', samples.every(q => q.p.local && Math.hypot(q.p.local[0] - samples[0].p.local[0], q.p.local[1] - samples[0].p.local[1]) < 0.05 && Math.hypot(q.g.local[0] - q.p.local[0], q.g.local[1] - q.p.local[1]) < 0.25), samples.map(q => [q.p.local, q.g.local]));
  ck('câmera vai junto (distância constante)', Math.max(...samples.map(q => q.p.camDist)) - Math.min(...samples.map(q => q.p.camDist)) < 0.8, samples.map(q => q.p.camDist));
  ck('sem animação de andar por causa do trem', moving.every(q => q.p.moveSpeed === null || q.p.moveSpeed < 0.6), moving.map(q => q.p.moveSpeed));
  // 6) reconectar no meio
  const linksA = await J(`return window.__links;`);
  await pp.reload({ waitUntil: 'domcontentloaded' });
  await pp.waitForSelector('.join-form, .scene-canvas', { timeout: 60000 });
  if (await pp.$('.join-form')) { await pp.fill('.join-form input[type=text]', 'Ana'); await pp.click('.join-form button[type=submit]'); }
  await pp.waitForSelector('.scene-canvas', { timeout: 60000 });
  await mainEval(pp, T_HELPERS);
  await J(`await window.__t.quality('media'); for (let i = 0; i < 100 && !app.metro?.stats?.ready; i++) await wait(300); await wait(3000); app.cameras.setMode('follow', { view: app.scenes.view('${id}') }); await wait(2000); return true;`, 120000);
  await mainEval(pp, PROBE);
  s = await both(); out.data.reconectou = s;
  ck('reconexão: é o mesmo usuário', (await J(`return st.user?.id || st.state?.you?.id || app.store.user.id;`)) === uid);
  ck('reconexão: continua no trem, mesmo lugar', s.p.ride && s.g.ride && Math.hypot(s.p.local[0] - s.g.local[0], s.p.local[1] - s.g.local[1]) < 0.25, s);
  ck('som de rodagem com o trem andando', moving.some(q => q.p.spots.length) && samples[0].p.audio === 'running', { audio: samples[0].p.audio, spots: samples.map(q => q.p.spots.length) });
  // internet de verdade: relógio com 80–150 ms de ida e volta aleatórios → correção suave, sem saltos
  const rede = await J(`
    const orig = app.socket.request.bind(app.socket), lag = () => wait(40 + Math.random() * 35);
    app.socket.request = async (t, ...a) => { if (t !== 'metro.clock') return orig(t, ...a); await lag(); const r = await orig(t, ...a); await lag(); return r; };
    const S = app.metro.S;
    S.offset += 90; // desvio de partida: tem de voltar aos poucos
    S.syncAt = 0; S.rtt = Infinity;
    let last = S.offset, step = 0;
    const t0 = performance.now();
    while (performance.now() - t0 < 5000) { await new Promise(r => requestAnimationFrame(r)); step = Math.max(step, Math.abs(S.offset - last)); last = S.offset; }
    app.socket.request = orig;
    return { step: +step.toFixed(2), rtt: S.rtt, clock: Math.round(app.metro.now() - Date.now()) };`);
  const ref = await G(`return Math.round(app.metro.now() - Date.now());`);
  out.data.rede = { ...rede, ref };
  ck('rede com atraso: sem salto de relógio (< 8 ms por quadro) e diferença < 90 ms', rede.rtt >= 70 && rede.step < 8 && Math.abs(rede.clock - ref) < 90, out.data.rede);
  // 7) parar e seguir
  await G(`await app.socket.request('metro.ctl', { sceneId: st.viewSceneId, line: lineE().id, op: 'stop' }); return true;`);
  await pp.waitForTimeout(800); const a = await J(`return state('${id}');`); await pp.waitForTimeout(1500); const b = await J(`return state('${id}');`);
  ck('mestre para os trens', a.s === b.s, [a.s, b.s]);
  ck('parado: o som de rodagem some', !b.spots.length, b.spots);
  // 8) descer em outra estação
  const dest = await G(`
    const tr = await freeze(2, 8);
    return { side: tr.side, station: tr.station };
  `);
  await pp.waitForTimeout(1500);
  await pp.bringToFront();
  // vai até a porta e sai
  const door = await J(`const e = st.entity('${id}'); return Math.abs(e.ride.x - 2.1) < Math.abs(e.ride.x + 2.1) ? 2.1 : -2.1;`);
  for (let i = 0; i < 6; i++) {
    const x = await J(`return st.entity('${id}').ride?.x ?? null;`);
    if (x === null || Math.abs(x - door) < 0.3) break;
    d = await carDir(Math.sign(door - x), 0); await face(...d); await hold(['KeyW'], Math.min(900, Math.abs(door - x) / 2.2 * 1000));
  }
  d = await carDir(0, dest.side); await face(...d); await hold(['KeyW'], 1800);
  s = await both(); out.data.saiu = { s, dest, door };
  ck('saiu a pé em outra estação', !s.p.ride && !s.g.ride && Math.abs(s.p.pos[1] - setup.floor) < 0.1, s);
  ck('os dois veem a saída no mesmo lugar', Math.hypot(s.p.pos[0] - s.g.pos[0], s.p.pos[2] - s.g.pos[2]) < 0.3, s);
  await pp.screenshot({ path: outDir + '/e2e_4_saiu.png' });
  // 9) portas fechadas: de fora não se entra
  await G(`await freeze(2, 17); return true;`);
  const back = await J(`const v = app.scenes.view('${id}'), e = stationE(2); const c = Math.cos(e.rotation[1]), sn = Math.sin(e.rotation[1]); const s = -e.params.side; return [sn * s, c * s];`);
  await face(...back); await hold(['KeyW'], 1500);
  s = await both(); out.data.fora = s;
  ck('portas fechadas: ninguém entra', !s.p.ride && !s.g.ride, s);
  // 10) entra de novo com elas abertas (ida e volta)
  await G(`await freeze(2, 8); return true;`);
  await pp.waitForTimeout(800);
  await face(...back); await hold(['KeyW'], 1500);
  s = await both();
  ck('entra de novo com a porta aberta', s.p.ride && s.g.ride, s);

  // 11) corpo carregado: pega na plataforma, viaja, larga dentro do vagão, pega de novo e sai com ele
  const req = (t, body) => G(`try { return await app.socket.request('${t}', { sceneId: st.viewSceneId, ...${JSON.stringify(body)} }); } catch (err) { return { erro: String(err.message || err) }; }`);
  const two = async body => {
    const q = `const st2 = id => { const e = st.entity(id), v = app.scenes.view(id); return { ride: e?.ride ? [e.ride.t, e.ride.c, +e.ride.x.toFixed(2), +e.ride.z.toFixed(2)] : null, pos: v.displayPos.toArray().map(n => +n.toFixed(2)) }; };
      return { a: st2('${id}'), b: st2('${body}') };`;
    const [g, p] = await Promise.all([G(q), J(q)]);
    return { g, p };
  };
  await G(`await freeze(2, 8); return true;`);
  await pp.waitForTimeout(800);
  const body = await G(`
    const { createEntity } = await import('/js/shared/entities.js');
    const e = st.entity('${id}'), tr = app.metro.trains()[0];
    const w = L.toWorld(tr.cars[e.ride.c], e.ride.x, tr.side * 2.2, {});
    const tk = createEntity('token', { name: 'Desacordado', position: [w.x, ${setup.floor}, w.z] });
    const made = (await st.createEntities([tk])).ids[0]; await wait(1500); return made;`);
  const pego = await req('actions.carry', { carrierId: id, targetId: body });
  await pp.waitForTimeout(1200);
  let c = await two(body); out.data.corpo = { pego, aBordo: c };
  ck('corpo carregado entra no trem junto', c.g.b.ride && c.p.b.ride && c.g.a.ride && c.g.b.ride[1] === c.g.a.ride[1], out.data.corpo);
  await req('metro.ctl', { line: city.line, op: 'go' });
  await pp.waitForTimeout(4000);
  c = await two(body); out.data.corpo.viagem = c;
  const near = (x, m) => x.a.ride && x.b.ride && Math.hypot(x.a.pos[0] - x.b.pos[0], x.a.pos[2] - x.b.pos[2]) < m;
  ck('corpo viaja junto nos dois clientes', near(c.g, 1.2) && near(c.p, 1.2), c);
  const solto = await req('actions.release', { carrierId: id });
  await pp.waitForTimeout(3000);
  c = await two(body); out.data.corpo.largado = { solto, c };
  ck('largado dentro do vagão: continua no trem, no mesmo ponto local, nos dois', c.g.b.ride && c.p.b.ride && near(c.g, 1.6) && near(c.p, 1.6) && Math.abs(c.p.b.pos[1] - setup.floor) < 0.35, out.data.corpo.largado);
  const pego2 = await req('actions.carry', { carrierId: id, targetId: body });
  await pp.waitForTimeout(1200);
  await G(`await freeze(3, 8); return true;`);
  await pp.waitForTimeout(1500);
  const sai = await J(`
    const tr = app.metro.trains()[0], e = st.entity('${id}');
    const x = Math.abs(e.ride.x - 2.1) < Math.abs(e.ride.x + 2.1) ? 2.1 : -2.1, w = L.toWorld(tr.cars[e.ride.c], x, tr.side * 1.85, {});
    try { return await app.socket.request('metro.leave', { sceneId: st.viewSceneId, id: '${id}', position: [w.x, ${setup.floor}, w.z] }); } catch (err) { return { erro: String(err.message || err) }; }`);
  await pp.waitForTimeout(1500);
  c = await two(body); out.data.corpo.saida = { pego2, sai, c };
  ck('sai do trem carregando: os dois descem na plataforma', !c.g.a.ride && !c.g.b.ride && !c.p.b.ride && Math.abs(c.p.a.pos[1] - setup.floor) < 0.15 && Math.abs(c.p.b.pos[1] - setup.floor) < 0.6, out.data.corpo.saida);
  await req('actions.release', { carrierId: id });

  // 12) parada no meio da linha: sair pelo lado leva à rua (o tabuleiro fica abaixo do vagão e sem saída), sem cair nem ficar preso
  const embarca = async () => {
    await G(`await freeze(3, 8); return true;`);
    await pp.waitForTimeout(800);
    await G(`const tr = app.metro.trains()[0], e = st.entity('${id}');
      if (!e.ride) { const w = L.toWorld(tr.cars[1], 2.1, tr.side * 1.8, {}); await st.updateEntities([{ id: '${id}', changes: { position: [w.x, ${setup.floor}, w.z] } }]); await wait(800);
        await app.socket.request('metro.board', { sceneId: st.viewSceneId, id: '${id}', line: '${city.line}', train: 0, car: 1 }); }
      return true;`);
    await pp.waitForTimeout(800);
    await G(`await freeze(3, 0, 0.5); return true;`);
    await pp.waitForTimeout(1200);
  };
  const onde = () => J(`const v = app.scenes.view('${id}'); return { ride: !!st.entity('${id}').ride, p: v.displayPos.toArray().map(n => +n.toFixed(2)) };`);
  out.data.meio = [];
  for (const sd of [1, -1]) {
    await embarca();
    const x = await J(`return st.entity('${id}').ride?.x ?? null;`);
    if (x !== null && Math.abs(Math.abs(x) - 2.1) > 0.3) { d = await carDir(Math.sign((x > 0 ? 2.1 : -2.1) - x), 0); await face(...d); await hold(['KeyW'], Math.min(900, Math.abs(Math.abs(x) - 2.1) / 2.2 * 1000)); }
    d = await carDir(0, sd); await face(...d);
    for (let i = 0; i < 3; i++) { await hold(['KeyW'], 1600); if (!await J(`return !!st.entity('${id}').ride;`)) break; }
    await pp.waitForTimeout(2000);
    const fora = await onde(), mestre = await G(`return app.scenes.view('${id}').displayPos.toArray().map(n => +n.toFixed(2));`);
    await pp.screenshot({ path: `${outDir}/e2e_5_meio_${sd > 0 ? 'a' : 'b'}.png` });
    // na rua dá para andar em algum dos quatro sentidos (não ficou dentro de pilar nem parede)
    let andou = 0, ate = fora;
    for (const [lx, lz] of [[0, sd], [1, 0], [-1, 0]]) {
      d = await carDir(lx, lz); await face(...d); await hold(['KeyW'], 900);
      ate = await onde(); andou = Math.hypot(ate.p[0] - fora.p[0], ate.p[2] - fora.p[2]);
      if (andou > 0.8) break;
    }
    out.data.meio.push({ sd, fora, mestre, andou, ate });
    ck(`parada no meio (lado ${sd}): desce na rua, no chão, nos dois`, !fora.ride && Math.abs(fora.p[1]) < 0.6 && Math.hypot(fora.p[0] - mestre[0], fora.p[2] - mestre[2]) < 0.3, { fora, mestre });
    ck(`parada no meio (lado ${sd}): não fica presa (anda na rua)`, andou > 0.8 && Math.abs(ate.p[1]) < 0.6, { andou, ate });
  }

  // 13) mestre desliga e liga a linha (jogadora não pode); quem está dentro desce na rua, apoiado
  await embarca();
  const negado = await J(`try { return await app.socket.request('metro.ctl', { sceneId: st.viewSceneId, line: '${city.line}', op: 'close' }); } catch (err) { return { erro: String(err.message || err) }; }`);
  const cru = await J(`try { await app.socket.request('entity.update', { sceneId: st.viewSceneId, id: '${city.line}', changes: { 'metro.closed': true } }); return { ok: true }; } catch (err) { return { erro: String(err.message || err) }; }`);
  ck('jogadora não desliga a linha (nem pelo metro.ctl, nem gravando a entidade)', negado.erro && cru.erro, { negado, cru });
  const fechou = await req('metro.ctl', { line: city.line, op: 'close' });
  await pp.waitForTimeout(2500);
  const rua = await two(body);
  const vis = await J(`return { frota: app.engine.scene.children.filter(o => o.name === 'metro-frota').some(o => o.visible), gates: [...app.metro.S.gateInfo.values()].some(k => k > 0) };`);
  out.data.fechada = { fechou, a: rua.p.a, vis };
  ck('linha desligada: passageira desce na rua, no chão', fechou.ok && !rua.g.a.ride && !rua.p.a.ride && Math.abs(rua.p.a.pos[1]) < 0.6, out.data.fechada);
  ck('linha desligada: trens somem e portões fechados', !vis.frota && !vis.gates, vis);
  await pp.screenshot({ path: outDir + '/e2e_6_desligada.png' });
  await G(`await freeze(3, 8); return true;`);
  await pp.waitForTimeout(800);
  const tenta = await req('metro.board', { id, line: city.line, train: 0, car: 1 });
  ck('linha desligada: não embarca', /fora de serviço/i.test(tenta.erro || ''), tenta);
  const linksB = await J(`return window.__links;`);
  await pp.reload({ waitUntil: 'domcontentloaded' });
  await pp.waitForSelector('.join-form, .scene-canvas', { timeout: 60000 });
  if (await pp.$('.join-form')) { await pp.fill('.join-form input[type=text]', 'Ana'); await pp.click('.join-form button[type=submit]'); }
  await pp.waitForSelector('.scene-canvas', { timeout: 60000 });
  await mainEval(pp, T_HELPERS);
  const re = await J(`await window.__t.quality('media'); for (let i = 0; i < 100 && !app.metro?.stats?.ready; i++) await wait(300); await wait(4000);
    return { closed: !!lineE().metro.closed, frota: app.engine.scene.children.filter(o => o.name === 'metro-frota').some(o => o.visible), ride: !!st.entity('${id}').ride };`, 120000);
  ck('recarregar com a linha desligada: continua desligada', re.closed && !re.frota && !re.ride, re);
  await mainEval(pp, PROBE);
  const abriu = await req('metro.ctl', { line: city.line, op: 'open' });
  await pp.waitForTimeout(2000);
  const volta = await J(`return { closed: !!lineE().metro.closed, frota: app.engine.scene.children.filter(o => o.name === 'metro-frota').some(o => o.visible) };`);
  ck('linha ligada de novo: trens voltam', abriu.ok && !volta.closed && volta.frota, { abriu, volta });
  await J(`app.cameras.setMode('follow', { view: app.scenes.view('${id}') }); await wait(1500); return true;`);

  // 14) derrubado nos trilhos fora da estação: o mestre põe a personagem à frente do trem e manda seguir
  await G(`await freeze(3, 0, 0.5); return true;`);
  await pp.waitForTimeout(800);
  await G(`
    const tr = app.metro.trains()[0], q = L.poseAt(lineE().metro.line, tr.s + tr.dir * 22, {});
    await st.updateEntities([{ id: '${id}', changes: { position: [q.x, ${setup.floor}, q.z] } }]);
    return true;`);
  await pp.waitForTimeout(1500);
  const where = () => J(`const v = app.scenes.view('${id}'), p = v.displayPos, e = st.entity('${id}');
    return { p: p.toArray().map(n => +n.toFixed(2)), axis: +L.nearestS(lineE().metro.line, p.x, p.z).d.toFixed(2), chao: +app.scenes.surfaceHeightAt(p.x, p.z, p.y + 0.6).toFixed(2), pose: e.pose || null, ride: !!e.ride };`);
  const antes = await where();
  const hits0 = await G(`return (await app.socket.request('metro.stats', {})).hits;`);
  await G(`await app.socket.request('metro.ctl', { sceneId: st.viewSceneId, line: lineE().id, op: 'go' }); return true;`);
  await pp.waitForTimeout(11000);
  await G(`await app.socket.request('metro.ctl', { sceneId: st.viewSceneId, line: lineE().id, op: 'stop' }); return true;`);
  await pp.waitForTimeout(2500);
  const depois = await where(), noMestre = await G(`return app.scenes.view('${id}').displayPos.toArray().map(n => +n.toFixed(2));`);
  const hits = await G(`return (await app.socket.request('metro.stats', {})).hits;`);
  out.data.derrubado = { antes, depois, noMestre, golpes: hits - hits0 };
  await pp.screenshot({ path: outDir + '/e2e_7_derrubada.png' });
  ck('derrubada: o trem acertou', hits > hits0, out.data.derrubado);
  ck('derrubada: termina apoiada, igual nos dois', Math.abs(depois.p[1] - depois.chao) < 0.45 && Math.hypot(depois.p[0] - noMestre[0], depois.p[2] - noMestre[2]) < 0.5, out.data.derrubado);
  ck('derrubada: não fica presa no viaduto (termina na rua ou numa plataforma)', !depois.ride && (depois.p[1] < 0.6 || depois.axis > 1.42), out.data.derrubado);

  const after = { g: await G(`return lights();`), p: await J(`return lights();`) };
  ck('número de luzes não mudou', after.g === before.g && after.p === before.p, { before, after });
  const links = { g: await G(`return window.__links;`), p: await J(`return window.__links;`) };
  links.p.inFrame.push(...linksA.inFrame, ...linksB.inFrame);
  out.data.links = links;
  // estação, viaduto e cobertura são vistas de entidade: o caminho só tem o id, que é traduzido para a primitiva
  const all = [...links.g.inFrame, ...links.p.inFrame].map(x => x.split(' :: ')[0]);
  const prims = await G(`return Object.fromEntries(${JSON.stringify([...new Set(all.join(' ').match(/#[A-Za-z0-9_-]+/g) || [])])}.map(k => [k, st.entity(k.slice(1))?.primitive || st.entity(k.slice(1))?.kind || '?']));`);
  const named = all.map(x => x + ' [' + [...new Set((x.match(/#[A-Za-z0-9_-]+/g) || []).map(k => prims[k]))].join(' ') + ']');
  const metro = named.filter(x => /metro-/.test(x));
  out.data.shaders = { doMetro: metro.length, metro: [...new Set(metro)], outros: [...new Set(named.filter(x => !/metro-/.test(x)))] };
  ck('nenhum shader do metrô compilado dentro do quadro', !metro.length, metro.slice(0, 3));
  out.data.stats = { g: await G(`return app.metro.stats;`), srv: await G(`return await app.socket.request('metro.stats', {});`) };
  out.pass = out.checks.every(c => c.ok);
  out.fails = out.checks.filter(c => !c.ok).map(c => c.n);
  save();
  await P.ctx.close();
  return { pass: out.pass, total: out.checks.length, fails: out.fails };
};
