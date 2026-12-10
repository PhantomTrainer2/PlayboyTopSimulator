// Pacote T2 (V5, pedido 67): CIDADE MEDIEVAL GRANDE no app de verdade (mesa D&D 5e).
//  1) gera a cidade grande pelo mesmo caminho do diálogo (lotes de 80, NPCs vestidos antes) medindo geração, criação e o
//     pior quadro durante a criação;
//  2) contagens por código: muralha, torres, portões, casas, lojas, tendas, castelo (andares/cômodos), NPCs dentro do
//     castelo/casas/lojas/ruas, cavaleiros com ficha, rei no trono com a chave do tesouro, animais, rio e peixes,
//     acampamentos e monstros; LOD de interiores do T1 (app.cityLod.stats);
//  3) prints (visão geral, castelo, sala do trono, salão de banquetes, rua, mercado, fazenda/pasto, rio/ponte,
//     acampamento) e ms/quadro em qualidade alta e ultra (visão geral e rua);
//  4) um token entra no torreão e SOBE a escada andando (3ª pessoa, W) até o 1º andar;
//  5) jogadora entra na mesa e a cena carrega.
// pass = tudo conferido e sem erro de página.  Variáveis: SIZE (large), SEED (4), LAYOUT (round).
import { joinGMsys, joinAsPlayer, mainEval, T2 } from './v5t2_lib.mjs';

const SIZE = process.env.SIZE || 'large', SEED = Number(process.env.SEED || 4), LAYOUT = process.env.LAYOUT || 'round';
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  const roomId = await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);
  await mainEval(page, `await __t2.quality('alta'); return 1;`);

  // ---------------------------------------------------------------- 1) gerar
  const g = await mainEval(page, `
    const r = await __t2.gen('medieval-city', { size: '${SIZE}', seed: ${SEED}, layout: '${LAYOUT}' });
    window.__city = r.map.city;
    return { n: r.n, genMs: r.genMs, createMs: r.createMs, viewsMs: r.viewsMs, worstFrame: r.worstFrame, longFrames: r.longFrames, kinds: __t2.count(r.map.entities), city: { ...r.map.city, buildings: undefined } };`, 600000);
  out.gen = g.ok ? g.r : g.e;
  ok('gerou a cidade', g.ok && g.r.n > 2500, g.r);
  await sleep(4000);

  // ---------------------------------------------------------------- 2) contagens
  const c = await mainEval(page, `
    const st = window.vtt.store, E = Object.values(st.scene.entities), C = window.__city;
    const P = id => E.filter(e => e.primitive === id).length;
    const toks = E.filter(e => e.kind === 'token');
    const grp = re => toks.filter(t => re.test(t.groupId || '')).length;
    const npcs = toks.filter(t => t.npc);
    const keepId = (E.find(e => e.primitive === 'pack:royal-throne') || {}).groupId;
    const keepEnts = E.filter(e => e.groupId === keepId);
    const floors = new Set(keepEnts.filter(e => e.primitive === 'floor').map(e => e.level ?? 0)).size;
    const king = toks.find(t => t.npc?.role === 'king');
    const knights = toks.filter(t => t.monster?.id === 'cavaleiro');
    // V7 (fechamento): o 1º "river" da lista é o FOSSO (fish 0); o rio de verdade se chama "Rio"
    const river = E.find(e => e.kind === 'water' && e.waterKind === 'river' && e.name === 'Rio') || E.find(e => e.kind === 'water' && e.waterKind === 'river');
    const fauna = {}; for (const id of ['cow', 'sheep', 'deer', 'boar', 'rabbit', 'chicken']) fauna[id] = P('pack:' + id);
    const mounts = E.filter(e => /^mount:/.test(e.primitive || '')).length;
    const monsters = {}; for (const t of toks) if (t.monster && t.monster.id !== 'cavaleiro') monsters[t.monster.id] = (monsters[t.monster.id] || 0) + 1;
    const lod = window.vtt.cityLod?.stats || null;
    return {
      walls: E.filter(e => e.kind === 'wall' && e.name === 'Muralha da cidade').length, castleWalls: E.filter(e => e.kind === 'wall' && e.name === 'Muralha do castelo').length,
      // V7 (Y3, item 17): as torres da muralha são prédios entráveis ('Porta da torre') + as redondas vazias do castelo
      // V8 D3b: as torres da muralha monumental são peças 'pack:city-tower' (22 = 14 maciças/entráveis + 8 estágios sobre as torres do portão); as 'Porta da torre' (14) são um subconjunto delas: não somar de novo
      towers: P('pack:castle-tower') + Math.max(P('pack:city-tower'), E.filter(e => e.kind === 'door' && e.name === 'Porta da torre').length), battlements: P('pack:battlement'), gates: E.filter(e => e.kind === 'door' && e.name === 'Portão da cidade').length, castleGate: E.filter(e => e.kind === 'door' && e.name === 'Portão do castelo').length,
      // V8 D3b: a cidade monumental tem poucas casas com interior (casa-*) e dezenas de casas geminadas (peça pack:city-rowhouse, sem interior) + mansões (pack:city-mansion)
      houses: new Set(E.filter(e => /^casa-/.test(e.groupId || '')).map(e => e.groupId)).size + P('pack:city-rowhouse') + P('pack:city-mansion'), shops: new Set(E.filter(e => /^estab-/.test(e.groupId || '')).map(e => e.groupId)).size,
      tents: P('pack:market-tent'), keepFloors: floors, keepRooms: C.castle.rooms, throne: P('pack:royal-throne'), stairs: keepEnts.filter(e => e.stairs).length,
      npcs: npcs.length, inCastle: grp(/^castelo-/), inHouses: grp(/^casa-/), inShops: grp(/^estab-/), inChurch: toks.filter(t => (t.groupId || '').startsWith('casa-') === false && t.npc?.role === 'faithful').length,
      street: npcs.filter(t => !t.groupId).length,
      king: king ? { name: king.name, pose: king.pose, key: king.inventory?.items?.[0]?.name, actor: !!st.actor(king.actorId) } : null,
      knights: knights.length, knightSheets: knights.filter(t => st.actor(t.actorId)?.type === 'monstro').length,
      dressed: npcs.filter(t => t.media?.type === 'doll').length,
      fauna, mounts, river: river ? { fish: river.fish, width: river.width, pts: river.path?.length } : null, bridge: P('water:bridge') + P('pack:city-bridge'), // V8 D3b: ponte habitada = pack:city-bridge
      camps: C.camps, monsters, lod,
      kinds: Object.entries(E.reduce((a, e) => (a[e.kind] = (a[e.kind] || 0) + 1, a), {})).map(([k, v]) => k + ':' + v).join(' '),
    };`, 60000);
  out.counts = c.ok ? c.r : c.e;
  const C = c.ok ? c.r : {};
  ok('muralha com torres e 4 portões', C.walls >= 12 && C.towers >= 20 && C.gates === 4 && C.battlements >= 20, C);
  ok('castelo: muralha interna, portão, torreão de 3 andares com sala do trono e escada', C.castleWalls === 4 && C.castleGate === 1 && C.keepFloors >= 3 && C.throne === 1 && C.stairs >= 2 && (C.keepRooms || []).length >= 12, C.keepRooms);
  ok('casas, lojas e tendas', C.houses >= 25 && C.shops >= 8 && C.tents >= 6, { houses: C.houses, shops: C.shops, tents: C.tents });
  ok('gente no castelo, lojas e ruas', C.inCastle >= 20 && C.inShops >= 10 && C.street >= 25 && C.dressed >= C.npcs * 0.9, { inCastle: C.inCastle, inShops: C.inShops, street: C.street, dressed: C.dressed, npcs: C.npcs });
  // V8 D3b (PENDENTE, decisão do dono): este limite NÃO foi afrouxado. A cidade monumental troca as casas com interior (≈41 → 0–2, a maioria fora da muralha) por casas geminadas
  // (pack:city-rowhouse, peças sem interior nem moradores), então hoje não há 'resident' com groupId casa-*; o gerador antigo tinha ≈54 moradores. Ver o relatório.
  ok('gente nas casas (moradores)', C.inHouses >= 30, { inHouses: C.inHouses });
  ok('rei no trono com a chave do tesouro; cavaleiros com ficha', C.king?.pose === 'sit' && /tesouro/.test(C.king?.key || '') && C.knights >= 4 && C.knightSheets === C.knights, { king: C.king, knights: C.knights, sheets: C.knightSheets });
  ok('animais, rio com peixes e ponte', Object.values(C.fauna || {}).every(n => n >= 2) && C.mounts >= 3 && C.river?.fish >= 1 && C.bridge >= 1, { fauna: C.fauna, mounts: C.mounts, river: C.river });
  ok('acampamentos de monstros e inimigos fora', (C.camps || []).length >= 2 && Object.values(C.monsters || {}).reduce((a, b) => a + b, 0) >= 25, { camps: C.camps, monsters: C.monsters });
  ok('LOD de interiores do T1 pega as construções', C.lod && C.lod.groups >= 30, C.lod);

  // ---------------------------------------------------------------- 3) prints e desempenho
  const pos = await mainEval(page, `
    const E = Object.values(window.vtt.store.scene.entities);
    const avg = l => l.length ? [l.reduce((a, e) => a + e.position[0], 0) / l.length, l.reduce((a, e) => a + e.position[2], 0) / l.length] : [0, 0];
    // V8 D3b: a ponte do rio é a pack:city-bridge (ponte habitada)
    const th = E.find(e => e.primitive === 'pack:royal-throne');
    const ban = E.find(e => e.primitive === 'pack:table-long' && e.groupId === th.groupId && (e.level ?? 0) === 1);
    return { throne: th.position, hall: ban ? ban.position : null, tents: avg(E.filter(e => e.primitive === 'pack:market-tent')), cows: avg(E.filter(e => e.primitive === 'pack:cow')), fields: (E.find(e => e.primitive === 'pack:crop-field') || {}).position?.filter((_, i) => i !== 1) || null, bridge: (E.find(e => e.primitive === 'water:bridge' || e.primitive === 'pack:city-bridge') || {}).position, camp: window.__city.camps[0], ri: window.__city.wallInRadius };`);
  const S = pos.ok ? pos.r : null;
  out.pos = S;
  const shot = async (name, cam, wait = 3500, pre = '') => { await mainEval(page, `${pre}; __t2.cam(${cam.join(',')}); await __t2.sleep(${wait}); return 1;`); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  const ri = S?.ri || 100;
  await shot('t2c_overview', [0, ri * 1.55, ri * 1.25, 0, 0, 0], 6000);
  await shot('t2c_castle', [26, 22, 62, 0, 4, 0], 4000);
  if (S?.throne) await shot('t2c_throne', [S.throne[0] + 1.5, 6.5, S.throne[2] + 9, S.throne[0], 0.6, S.throne[2] + 1.5], 4000, `window.vtt.levels.manual = 0; window.vtt.levels._t = 1`);
  if (S?.hall) await shot('t2c_banquet', [S.hall[0] + 2, 9.5, S.hall[2] + 8, S.hall[0], 3.4, S.hall[2]], 4000, `window.vtt.levels.manual = 1; window.vtt.levels._t = 1`);
  await mainEval(page, `window.vtt.levels.manual = null; window.vtt.levels._t = 1; return 1;`);
  await shot('t2c_street', [36, 1.8, 2.2, 70, 2.2, 0], 4000);
  if (S?.tents) await shot('t2c_market', [S.tents[0] + 14, 9, S.tents[1] + 16, S.tents[0], 0.5, S.tents[1]], 4000);
  if (S?.cows) await shot('t2c_farm', [S.cows[0] + 12, 7, S.cows[1] + 14, S.cows[0] + 3, 0.5, S.cows[1]], 4000);
  if (S?.fields) await shot('t2c_fields', [S.fields[0] + 10, 11, S.fields[1] + 18, S.fields[0], 0, S.fields[1]], 3500);
  if (S?.bridge) await shot('t2c_river', [S.bridge[0] - 14, 7, S.bridge[2] + 14, S.bridge[0], 0, S.bridge[2]], 4000);
  if (S?.camp) await shot('t2c_camp', [S.camp.x * 0.86, 22, S.camp.z * 0.86 + 6, S.camp.x, 0, S.camp.z], 4000);
  const perf = {};
  for (const q of ['alta', 'ultra']) {
    await mainEval(page, `await __t2.quality('${q}'); await __t2.sleep(3000); return 1;`, 180000); // troca de qualidade recompila a cidade inteira
    const m1 = await mainEval(page, `__t2.cam(0, ${ri * 1.55}, ${ri * 1.25}, 0, 0, 0); await __t2.sleep(2500); return await __t2.measure(150);`, 120000);
    const m2 = await mainEval(page, `__t2.cam(36, 1.8, 2.2, 70, 2.2, 0); await __t2.sleep(2500); return await __t2.measure(150);`, 120000);
    const lod = await mainEval(page, `return window.vtt.cityLod?.stats || null;`);
    perf[q] = { geral: m1.ok ? m1.r : m1.e, rua: m2.ok ? m2.r : m2.e, lodRua: lod.ok ? lod.r : null };
  }
  out.perf = perf;
  await page.screenshot({ path: `${outDir}/t2c_street_ultra.png` });
  await mainEval(page, `await __t2.quality('alta'); return 1;`, 180000); // V7-Y: a troca recompila a cidade inteira (o padrão de 30 s estourava aqui, não na escada)

  // ---------------------------------------------------------------- 4) subir a escada do torreão andando
  const st0 = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { stairEnds } = await import('/js/engine/levels.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const th = Object.values(st.scene.entities).find(e => e.primitive === 'pack:royal-throne');
    const s = Object.values(st.scene.entities).find(e => e.groupId === th.groupId && e.stairs && (e.stairs.fromLevel ?? 0) === 0);
    const ends = stairEnds(s);
    const f = Math.atan2(ends.top[2] - ends.bottom[2], ends.top[0] - ends.bottom[0]);
    // V7-Y (relevo): o torreão fica num platô (pé da escada a ~4,19 m); começar em y=0,02 punha o token sob o chão
    const start = [ends.bottom[0] - Math.cos(f) * 0.6, ends.bottom[1] + 0.02, ends.bottom[2] - Math.sin(f) * 0.6];
    const C = app.characters, recipe = C.DEFAULT_RECIPE;
    const tok = createEntity('token', { name: 'Visitante do castelo', position: start, facing: f, media: C.media(recipe), size: C.tokenSize(recipe), collider: { radius: 0.25, height: 1.7 } });
    const r = await st.createEntities([tok]);
    // V7 (fechamento): espera os PISOS do torreão ganharem malha (entram depois do pré-aquecimento); com 2,5 s fixos o
    // token caía pelo chão do 1º degrau (o mesmo problema do v5d_stairs)
    const gid = s.groupId, t0 = Date.now();
    while (Date.now() - t0 < 25000) {
      const fl = [...app.scenes.views.values()].filter(v => v.e?.groupId === gid && v.e?.primitive === 'floor');
      if (fl.length && fl.every(v => v.content)) break;
      await new Promise(r => setTimeout(r, 300));
    }
    await new Promise(r => setTimeout(r, 500));
    const id = r.ids[0];
    const v = app.scenes.view(id);
    app.cameras.setMode('follow', { view: v });
    const { yawBehind } = await import('/js/engine/cameras.js');
    app.cameras.followYaw = yawBehind(f);
    await new Promise(r => setTimeout(r, 600));
    return { id, ends, f, len: Math.hypot(ends.top[0] - ends.bottom[0], ends.top[2] - ends.bottom[2]) };`, 60000);
  out.stairs = st0.ok ? st0.r : st0.e;
  if (st0.ok) {
    const T = st0.r.id;
    await page.keyboard.down('KeyW');
    const t0 = Date.now();
    let maxY = 0, last = null, shotDone = false;
    while (Date.now() - t0 < 9000) {
      await sleep(60);
      const p = await mainEval(page, `const v = window.vtt.scenes.view(${JSON.stringify(T)}); return [v.displayPos.x, v.displayPos.y, v.displayPos.z];`);
      if (!p.ok) break;
      last = p.r; maxY = Math.max(maxY, p.r[1]);
      if (!shotDone && p.r[1] > 1.4) { shotDone = true; await page.screenshot({ path: `${outDir}/t2c_stairs_up.png` }); }
      if (p.r[1] > 2.95) break;
    }
    await page.keyboard.up('KeyW');
    await sleep(1200);
    const fin = await mainEval(page, `const st = window.vtt.store; const t = st.entity(${JSON.stringify(T)}); return { pos: t.position, level: window.vtt.levels?.levelOf?.(t) ?? null };`);
    out.stairs.walk = { maxY: +maxY.toFixed(2), last, final: fin.ok ? fin.r : fin.e };
    await page.screenshot({ path: `${outDir}/t2c_stairs_top.png` });
    ok('token sobe a escada do torreão andando (3ª pessoa)', maxY > 2.9 && fin.ok && fin.r.pos[1] > 2.9, out.stairs.walk);
    await mainEval(page, `window.vtt.cameras.setMode('orbit'); return 1;`);
  } else ok('token sobe a escada do torreão andando (3ª pessoa)', false, st0.e);

  // ---------------------------------------------------------------- 5) jogadora entra
  const tj = Date.now();
  let pp = null;
  try {
    const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
    pp = P.page;
    // o mestre dá um token à jogadora na praça do mercado (sem token, a névoa de guerra esconde o mapa)
    await mainEval(page, `
      const st = window.vtt.store, { createEntity } = await import('/js/shared/entities.js');
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false }); // o print da jogadora mostra a cidade
      const uid = Object.values(st.state.users).find(u => u.name === 'Jogadora')?.id;
      const C = window.vtt.characters, recipe = C.DEFAULT_RECIPE;
      await st.createEntities([createEntity('token', { name: 'Aventureira', position: [${S?.tents?.[0] ?? 0} + 2, 0.02, ${S?.tents?.[1] ?? 60} + 3], ownerIds: uid ? [uid] : [], media: C.media(recipe), size: C.tokenSize(recipe), collider: { radius: 0.25, height: 1.7 }, vision: { enabled: true, range: 40, mode: 'normal' } })]);
      return 1;`);
    const pr = await mainEval(pp, `await new Promise(r => setTimeout(r, 5000)); const app = window.vtt, st = app.store; const t = Object.values(st.scene.entities).find(e => e.name === 'Aventureira'); if (t) { app.cameras.setMode('orbit'); app.engine.camera.position.set(t.position[0] + 8, 9, t.position[2] + 12); app.cameras.controls.target.set(t.position[0], 1, t.position[2]); app.cameras.controls.update(); } await new Promise(r => setTimeout(r, 3000)); return { ents: Object.keys(st.scene?.entities || {}).length, views: app.scenes.views.size, mine: !!t };`, 120000);
    out.player = { joinMs: Date.now() - tj, ...(pr.ok ? pr.r : { e: pr.e }) };
    await pp.screenshot({ path: `${outDir}/t2c_player.png` });
    ok('jogadora entra e a cena carrega', pr.ok && pr.r.ents > 2000 && pr.r.views > 1500, out.player);
    await P.ctx.close();
  } catch (err) { ok('jogadora entra e a cena carrega', false, String(err)); }

  const errs = msgs.filter(m => /pageerror|\[error\]|\[P error\]|P pageerror/.test(m));
  out.errors = errs.slice(0, 10);
  out.pass = Object.values(out.checks).every(v => v === true) && !errs.some(m => /pageerror/.test(m));
  return out;
};
