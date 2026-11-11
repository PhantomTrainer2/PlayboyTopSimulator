// V5 pacote T1 — cidades (57), formatos/contadores (58) e terror (61), conferidos por código e com prints de cima:
//  1) cidade pequena/média/grande × 3 sementes: todas as construções pedidas (hospital, escola, biblioteca, açougue,
//     mercado, shopping, supermercado, restaurante + lojas, casas pequenas/grandes, mansões), praças, lago e ponte (G),
//     NPCs nas lojas e nas casas (contagem por tipo), conversas (social.talk) e gente sentada; formatos diferentes
//  2) contadores: { hospital: 2, 'house-small': 14, mall: 0, park: 1 } respeitados
//  3) vila de terror e cidade fantasma: cemitério, igreja, catacumbas (masmorra), lugares macabros, decoração
//  4) cria a cidade média na cena (como o diálogo: NPCs vestidos, lotes de 80): K reconhece as conversas
//     (app.social.animFor), assentos existem, prints de cima/rua; LOD esconde interiores longe
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const out = {};
  const REQ = ['hospital', 'school', 'library', 'butcher', 'market', 'mall', 'supermarket', 'restaurant'];
  out.cities = (await mainEval(page, `
    const t = window.__t; const G = await t.mods();
    const REQ = ${JSON.stringify(REQ)};
    const rows = [];
    for (const size of ['small', 'medium', 'large']) for (const seed of [101, 202, 303]) {
      const t0 = performance.now();
      const m = G.generateMap('city', { size, seed });
      const ms = Math.round(performance.now() - t0);
      const E = m.entities, B = m.city.buildings;
      const kinds = {}; for (const b of B) kinds[b.kind] = (kinds[b.kind] || 0) + 1;
      const gk = new Map(B.map(b => [b.groupId, b.kind]));
      const toks = E.filter(e => e.kind === 'token');
      const npcBy = {}; for (const e of toks) { const k = gk.get(e.groupId) || 'rua/praça'; npcBy[k] = (npcBy[k] || 0) + 1; }
      const shopsNoNpc = B.filter(b => !/house|mansion|apartment/.test(b.kind) && !toks.some(e => e.groupId === b.groupId)).map(b => b.kind);
      const housesNoNpc = B.filter(b => /house|mansion/.test(b.kind) && !toks.some(e => e.groupId === b.groupId)).length;
      const talk = toks.filter(e => e.social?.k === 'talk');
      const groups = new Set(talk.map(e => e.social.g));
      const buying = [...groups].filter(g => { const l = talk.filter(e => e.social.g === g); return l.some(e => e.npc?.role === 'customer') && l.some(e => e.shop || /vendor|cashier|butcher|pharmacist|jeweler|gunsmith|barber|waiter|barista/.test(e.npc?.role || '')); }).length;
      const seated = toks.filter(e => e.pose === 'sit');
      const seatOk = seated.every(e => E.some(p => p.id === e.furniture?.id));
      rows.push({ size, seed, ms, n: E.length, layout: m.city.layout, placed: m.city.placed, wanted: m.city.wanted, bounds: m.scene.bounds.size,
        missing: REQ.filter(k => !kinds[k]), kinds, parks: m.city.types?.park || 0,
        lakes: E.filter(e => e.kind === 'water' && e.name === 'Lago').length, bridges: E.filter(e => e.primitive === 'water:bridge').length, trees: E.filter(e => e.primitive === 'tree').length,
        npcs: toks.length, npcBy, shopsNoNpc, housesNoNpc, talkGroups: groups.size, buying, seated: seated.length, seatOk,
        kids: toks.filter(e => e.npc?.age === 'child').length, families: new Set(toks.filter(e => e.npc?.role === 'resident').map(e => e.groupId)).size });
    }
    return rows;`, 300000)).r;
  // 2) contadores
  out.counts = (await mainEval(page, `
    const t = window.__t; const G = await t.mods();
    const want = { hospital: 2, 'house-small': 14, mall: 0, park: 1, cafe: 2 };
    const m = G.generateMap('city', { size: 'medium', seed: 77, counts: want });
    const kinds = {}; for (const b of m.city.buildings) kinds[b.kind] = (kinds[b.kind] || 0) + 1;
    const v = G.generateMap('village', { size: 'small', seed: 78, counts: { church: 1, 'house-large': 4, butcher: 0 } });
    const vk = {}; for (const b of v.city.buildings) vk[b.kind] = (vk[b.kind] || 0) + 1;
    return { kinds, parks: m.city.types?.park, ok: kinds.hospital === 2 && kinds['house-small'] === 14 && !kinds.mall && kinds.cafe === 2 && m.city.types?.park === 1,
      village: vk, vok: vk.church === 1 && vk['house-large'] === 4 && !vk.butcher };`, 120000)).r;
  // 3) terror
  out.horror = (await mainEval(page, `
    const t = window.__t; const G = await t.mods();
    const rows = [];
    for (const [type, size, seed] of [['horror-village', 'small', 5], ['horror-village', 'large', 6], ['horror-city', 'medium', 7], ['horror-city', 'large', 8]]) {
      const m = G.generateMap(type, { size, seed });
      const E = m.entities, has = re => E.filter(e => re.test(e.primitive || '')).length;
      rows.push({ type, size, n: E.length, layout: m.city.layout, placed: m.city.placed, wanted: m.city.wanted,
        tombs: has(/tombstone|cross-wood/), sarcophagus: has(/sarcophagus/), church: has(/church-altar/), catacombs: E.some(e => e.kind === 'note' && /Catacumbas|Túneis/.test(e.title || e.name)),
        dungeonWalls: E.filter(e => e.kind === 'wall' && !e.groupId).length, ritual: has(/ritual-circle/), hanged: has(/hanging-body|cage-hanging/) + E.filter(e => e.kind === 'token' && /enforcad/i.test(e.name || '')).length /* V7: enforcado é token com física desde T3 */, grave: has(/grave-dirt/),
        decor: E.filter(e => e.horrorDecor).length, monsters: E.filter(e => e.monster).length, mood: m.scene.mood, fog: !!m.scene.environment?.fog?.enabled, npcs: E.filter(e => e.kind === 'token').length });
    }
    return rows;`, 300000)).r;
  // 4) cidade média criada na cena: conversas reconhecidas, assentos, prints, LOD
  out.live = (await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
    const g = await t.gen('city', { size: 'medium', seed: 404, night: false, layout: 'radial' });
    window.__t.bounds = g.map.scene.bounds;
    await t.sleep(4000);
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token');
    const talkers = toks.filter(e => e.social?.k === 'talk' && (!e.pose || e.pose === 'stand'));
    let recognized = 0;
    for (const e of talkers.slice(0, 40)) { const v = app.scenes.view(e.id); const a = v && app.social?.animFor?.(v, e); if (a && /talk|nod|laugh|listen|think|cross|shrug|scratch|hands|point|shake|tap|face/.test(a.anim)) recognized++; }
    const dolls = toks.filter(e => e.media?.type === 'doll').length;
    const recipes = new Set(toks.filter(e => e.media?.type === 'doll').map(e => JSON.stringify(e.media.recipe))).size;
    const seated = toks.filter(e => e.pose === 'sit');
    const seatsExist = seated.filter(e => st.scene.entities[e.furniture?.id]).length;
    const sheets = toks.filter(e => e.actorId).length;
    return { createMs: g.createMs, worstFrame: g.worstFrame, n: g.n, tokens: toks.length, talkers: talkers.length, recognized, checked: Math.min(40, talkers.length), dolls, recipes, seated: seated.length, seatsExist, sheets, lod: app.cityLod?.stats || null };`, 900000)).r;
  const b = out.live ? await mainEval(page, `return window.__t.bounds;`).then(r => r.r) : { minX: -100, minZ: -100, size: 200 };
  const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2, S = b.size;
  const shots = { top: [cx, S * 0.9, cz + 1, cx, 0, cz], oblique: [cx - S * 0.35, S * 0.35, cz + S * 0.35, cx, 0, cz], street: [cx + 2, 1.9, cz + 30, cx + 2, 1.5, cz] };
  out.shotMs = {};
  for (const [k, c] of Object.entries(shots)) {
    const t0 = Date.now();
    try {
      const r = (await mainEval(page, `const t = window.__t; t.cam(${c.join(',')}); await t.sleep(3500); return window.vtt.cityLod?.stats || null;`, 240000)).r;
      if (k === 'top') out.lodTop = r; if (k === 'street') out.lodStreet = r;
      await page.screenshot({ path: `${outDir}/t_city_${k}.png` });
    } catch (err) { out['shotErr_' + k] = String(err.message || err).slice(0, 200); }
    out.shotMs[k] = Date.now() - t0;
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/404/.test(m)).slice(0, 12);
  const c = out.cities || [];
  out.checks = {
    required: c.every(r => !r.missing.length && r.placed === r.wanted),
    largerLarge: c.filter(r => r.size === 'large').every(r => r.bounds >= 250),
    parksLakes: c.filter(r => r.size === 'large').every(r => r.parks >= 3 && r.bridges >= 1),
    npcsInShops: c.every(r => r.shopsNoNpc.length <= 1),
    npcsInHouses: c.every(r => r.housesNoNpc <= 2),
    talking: c.every(r => r.talkGroups >= 3 && r.buying >= 1 && r.seatOk),
    shapes: new Set(c.filter(r => r.size === 'large').map(r => r.layout)).size >= 2,
    counts: !!(out.counts?.ok && out.counts?.vok),
    horror: (out.horror || []).every(h => h.tombs >= 10 && h.sarcophagus && h.church && h.catacombs && h.decor > 20 && h.mood === 'horror' && h.placed === h.wanted) && (out.horror || []).filter(h => h.type === 'horror-village').every(h => h.ritual && h.hanged && h.grave),
    live: !!out.live && out.live.recognized >= Math.min(5, out.live.checked) && out.live.seatsExist === out.live.seated && out.live.dolls > 0 && out.live.recipes < out.live.dolls,
    lod: !!out.lodTop && out.lodTop.hiddenGroups > 0 && (out.lodStreet?.hiddenGroups ?? 99) < out.lodTop.groups,
  };
  out.pass = !out.errors.length && Object.values(out.checks).every(Boolean);
  return out;
};
