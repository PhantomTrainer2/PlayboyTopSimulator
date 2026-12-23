// V9 (2.3f) — levantar/inclinar móvel pesado com teste de Força (cliente + servidor, fluxo real com ficha e rolagem no chat).
// Mestre + Jogadora (com ficha do sistema da mesa). Dois caixotes: A (`liftDc` = -50: a rolagem real sempre passa) com um item
// escondido definido pelo mestre (`under`); B (`liftDc` = 99: a rolagem real sempre falha). Mede:
//   L1) A: inclinação máxima do conteúdo entre 15° e 20°, volta ao nível em ≤ 2 s; saquinho a ≤ 1,2 m com o item; `lifted` gravado;
//   L2) B (falha): balanço ≤ 6°, sem saquinho, sem `lifted`;
//   L3) token morto → `lift.try` recusado;
//   L4) programas de shader (renderer.info.programs) iguais antes e depois.
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
const ev = async (page, code, t = 90000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
export default async ({ page, browser, base, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const S = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const { createActorData } = await import('/js/ui/sheet.js');
    const pid = Object.values(st.state.users).find(u => u.name === 'Jogadora').id;
    const sys = st.system(st.state.settings.defaultSystem), type = Object.keys(sys.actorTypes || {})[0], base = createActorData(sys, type);
    const a = await app.socket.request('actor.create', { actor: { name: 'Forte', systemId: sys.id, type: base.type, data: base.data, ownerIds: [pid], visibility: 'all' } });
    const doll = { collider: { radius: 0.25, height: 1.7 } };
    await st.createEntities([
      createEntity('token', { name: 'Heroi', actorId: a.id, position: [0, 0, 0], facing: 0, ownerIds: [pid], ...doll }),
      createEntity('token', { name: 'Morta', actorId: a.id, position: [0, 0, 1.2], ownerIds: [pid], pose: 'dead', ...doll }),
      createEntity('prop', { name: 'Caixote A', primitive: 'pack:crate', position: [1.3, 0, 0], liftDc: -50, under: [{ name: 'Chave QA', icon: '🗝️', qty: 1, weight: 0.05 }] }),
      createEntity('prop', { name: 'Caixote B', primitive: 'pack:crate', position: [-1.3, 0, 0], liftDc: 99 }),
    ]);
    await new Promise(r => setTimeout(r, 3500));
    const id = n => Object.values(st.scene.entities).find(e => e.name === n).id;
    return { sys: sys.id, H: id('Heroi'), D: id('Morta'), A: id('Caixote A'), B: id('Caixote B'), sid: st.viewSceneId };`);
  const J = JSON.stringify;
  const prep = await ev(P.page, `
    const app = window.vtt; app.settings.dice3d = false;
    for (let i = 0; i < 40 && !(app.scenes.view(${J(S.A)})?.content && app.scenes.view(${J(S.B)})?.content); i++) await new Promise(r => setTimeout(r, 250));
    // espera o número de programas estabilizar (a compilação no ócio continua por um tempo depois de carregar a cena)
    let last = -1, same = 0;
    for (let i = 0; i < 40 && same < 4; i++) { await new Promise(r => setTimeout(r, 2000)); const n = app.engine.renderer.info.programs.length; same = n === last ? same + 1 : 0; last = n; }
    window.__p0 = app.engine.renderer.info.programs.map(p => p.name + '|' + p.cacheKey.length + '|' + p.cacheKey.slice(0, 60)); return { stable: same >= 4, programs: app.engine.renderer.info.programs.length, hasLift: !!app.lift, A: !!app.scenes.view(${J(S.A)})?.content, B: !!app.scenes.view(${J(S.B)})?.content,
      liftable: app.lift?.isLiftable(app.store.entity(${J(S.A)})), dcA: app.lift?.dcFor(app.store.entity(${J(S.A)})) };`);
  // mede a inclinação (graus) do conteúdo por ~2,6 s enquanto a ação roda
  const run = id => ev(P.page, `
    const app = window.vtt, THREE = await import('three'), v = app.scenes.view(${J(id)}), c = v.content, I = new THREE.Quaternion();
    let max = 0, maxY = 0, stop = false; const y0 = c.position.y;
    const loop = () => { max = Math.max(max, c.quaternion.angleTo(I) * 180 / Math.PI); maxY = Math.max(maxY, c.position.y - y0); if (!stop) requestAnimationFrame(loop); };
    loop();
    const t0 = performance.now();
    await app.lift.lift(app.store.entity(${J(id)}), app.store.entity(${J(S.H)}));
    await new Promise(r => setTimeout(r, 2600));
    stop = true;
    return { maxDeg: +max.toFixed(2), maxY: +maxY.toFixed(3), endDeg: +(c.quaternion.angleTo(I) * 180 / Math.PI).toFixed(3), endY: +(c.position.y - y0).toFixed(4), instOff: !!v._instOff, ms: Math.round(performance.now() - t0) };`);
  const sacks = (cx, cz) => ev(page, `
    const st = window.vtt.store;
    return Object.values(st.scene.entities).filter(e => e.kind === 'prop' && e.primitive === 'pack:sack' && e.inventory?.dropped && Math.hypot(e.position[0] - (${cx}), e.position[2] - (${cz})) <= 1.2).map(e => (e.inventory.items || []).map(i => i.name));`);
  const L1 = await run(S.A); await sleep(300);
  L1.sacks = await sacks(1.3, 0);
  L1.lifted = await ev(page, `return !!window.vtt.store.entity(${J(S.A)}).lifted;`);
  await sleep(3200);
  const L2 = await run(S.B); await sleep(300);
  L2.sacks = await sacks(-1.3, 0);
  L2.lifted = await ev(page, `return !!window.vtt.store.entity(${J(S.B)}).lifted;`);
  const L3 = await ev(P.page, `
    try { const r = await window.vtt.socket.request('lift.try', { sceneId: ${J(S.sid)}, tokenId: ${J(S.D)}, propId: ${J(S.B)}, skipped: true }); return { ok: true, r }; }
    catch (e) { return { ok: false, err: e.message }; }`);
  const L4 = await ev(P.page, `await new Promise(r => setTimeout(r, 2000)); const now = window.vtt.engine.renderer.info.programs.map(p => p.name + '|' + p.cacheKey.length + '|' + p.cacheKey.slice(0, 60)); const old = new Set(window.__p0); return { programs: now.length, novos: now.filter(x => !old.has(x)) };`);
  // ---------------- L5..L7 (revisão cruzada): a tecla F e a distância
  const K = await ev(page, `
    const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([
      createEntity('prop', { name: 'Caixote alto', primitive: 'pack:crate', position: [0, 0, 8] }),
      createEntity('prop', { name: 'Pedra enorme', primitive: 'pack:crate', position: [8, 0, 8] }),
      createEntity('prop', { name: 'Caixote C', primitive: 'pack:crate', position: [-8, 0, 8], liftDc: -50 })]);
    const THREE = await import('three'), { localBox } = await import('/js/actions/furniture.js');
    for (let i = 0; i < 40 && !r.ids.every(id => app.scenes.view(id)?.content); i++) await new Promise(q => setTimeout(q, 250));
    const s = localBox(app.scenes.view(r.ids[0])).getSize(new THREE.Vector3());
    await st.updateEntity(r.ids[0], { scale: [1 / s.x, 1.2 / s.y, 1 / s.z] });
    await st.updateEntity(r.ids[1], { scale: [2.6 / s.x, 0.7 / s.y, 2.6 / s.z] });
    await new Promise(q => setTimeout(q, 1500));
    return { tall: r.ids[0], heavy: r.ids[1], C: r.ids[2], natural: [s.x, s.y, s.z].map(n => +n.toFixed(2)) };`);
  // põe o herói (tela e servidor) em p olhando para +z, com a 3ª pessoa nele
  const put = async p => {
    await ev(page, `window.vtt.cameras.setMode('orbit'); await window.vtt.store.updateEntity(${J(S.H)}, { position: ${J(p)}, facing: ${Math.PI / 2}, pose: null, climbing: null }); return 1;`);
    await sleep(500);
    await ev(P.page, `const app = window.vtt, v = app.scenes.view(${J(S.H)}); app.cameras.setMode('orbit'); v.dragging = false; v.displayPos.set(...${J(p)}); v.targetPos.copy(v.displayPos); v.e.facing = ${Math.PI / 2}; app.cameras.setMode('follow', { view: v }); await new Promise(r => setTimeout(r, 900)); v.e.facing = ${Math.PI / 2}; await new Promise(r => setTimeout(r, 500)); return 1;`);
  };
  const look = id => ev(P.page, `
    const app = window.vtt, e = app.store.entity(${J(id)});
    const items = []; for (const fn of app.contextMenuProviders) { try { const r = fn({ entity: e, x: 0, y: 0, point: null }); if (Array.isArray(r)) items.push(...r); } catch { } }
    const h = document.querySelector('.tp-hint:not(.climb-hint):not(.swim-hint)'), c = document.querySelector('.climb-hint');
    return { dc: app.lift.dcFor(e), label: app.thirdPerson.labelFor(e), menu: items.some(i => /Levantar/.test(i.label || '')), alvo: app.actions.climbTarget(${J(S.H)})?.id === e.id, hintF: h && h.style.display === '' ? h.textContent : null, hintClimb: c && c.style.display === '' ? c.textContent : null };`);
  const pressF = () => ev(P.page, `
    const app = window.vtt, B = (await import('/js/actions/util.js')).B;
    if (!window.__ck) { window.__ck = true; const real = app.rules.check.bind(app.rules); app.rules.check = async (i, k, o) => (k === 'climb' ? { ok: true, skipped: true } : real(i, k, o)); const t0 = app.toast.bind(app); app.toast = (m, ...a) => { (window.__toasts ||= []).push(String(m)); return t0(m, ...a); }; }
    window.__toasts = []; window.__B = B; window.__seen = false; clearInterval(window.__sT); window.__sT = setInterval(() => { if (B.climbs.has(${J(S.H)})) window.__seen = true; }, 30); return 1;`)
    .then(() => P.page.keyboard.press('KeyF')).then(() => sleep(900))
    .then(() => ev(P.page, `const id = ${J(S.H)}; clearInterval(window.__sT); const r = { climbed: window.__seen, toasts: window.__toasts }; if (window.__B.climbs.has(id)) window.vtt.actions.letGo(id); await new Promise(q => setTimeout(q, 800)); return r;`));
  await put([0, 0, 7.15]);                                            // encostado no caixote de 1,2 m
  const L5 = { near: await look(K.tall), f: await pressF() };
  await put([0, 0, 6.2]);                                             // mesmo caixote, a 1,8 m: não é alvo de escalada
  L5.far = await look(K.tall);
  await put([8, 0, 6.35]);                                            // pedra baixa e pesada demais
  const L6 = { near: await look(K.heavy), f: await pressF() };
  // L7: o servidor ainda tem o herói a 4 m; a tela já está junto do caixote (andou agora): levantar funciona
  await put([-8, 0, 4]);
  const L7 = await ev(P.page, `
    const app = window.vtt, v = app.scenes.view(${J(S.H)}); window.__toasts = [];
    v.dragging = true; v.displayPos.set(-8, 0, 6.8); v.targetPos.copy(v.displayPos);
    const antes = app.store.entity(${J(S.H)}).position.slice();
    await app.lift.lift(app.store.entity(${J(K.C)}), app.store.entity(${J(S.H)}));
    await new Promise(r => setTimeout(r, 800));
    return { antes, depois: app.store.entity(${J(S.H)}).position.slice(), toasts: window.__toasts };`);
  L7.lifted = await ev(page, `return !!window.vtt.store.entity(${J(K.C)}).lifted;`);
  const pass = {
    L5_F_escala_1_2m: L5.near.alvo && L5.near.label !== 'Levantar (Força)' && !!L5.near.hintClimb && L5.f.climbed && L5.near.menu,
    L5_longe_F_levanta: !L5.far.alvo && L5.far.label === 'Levantar (Força)' && L5.far.menu,
    L6_pesado_nao_prende_F: L6.near.dc === null && L6.near.label !== 'Levantar (Força)' && L6.near.menu && !L6.f.toasts.some(t => /Pesado demais/i.test(t)),
    L7_distancia_fresca: L7.lifted && !L7.toasts.some(t => /perto/i.test(t)),
    L1_tilt: L1.maxDeg >= 15 && L1.maxDeg <= 20 && L1.endDeg < 0.5 && L1.endY < 0.001 && !L1.instOff,
    L1_sack: L1.sacks.length === 1 && L1.sacks[0].length === 1 && L1.sacks[0][0] === 'Chave QA' && L1.lifted,
    L2_failShake: L2.maxDeg > 0 && L2.maxDeg <= 6 && L2.endDeg < 0.5 && L2.sacks.length === 0 && !L2.lifted,
    L3_dead: !L3.ok && /condi|morto/i.test(L3.err || ''),
    L4_programs: prep.stable && L4.programs === prep.programs,
  };
  return { S, prep, L1, L2, L3, L4, K, L5, L6, L7, pass, PASS: Object.values(pass).every(Boolean) };
};
