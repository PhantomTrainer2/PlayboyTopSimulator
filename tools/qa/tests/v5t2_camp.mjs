// Pacote T2 (V5, pedido 66): acampamento de monstros no app de verdade (mesa D&D 5e).
//  1) gera o mapa "Acampamento de monstros" (goblins) pelo mesmo caminho do diálogo; conta paliçada, tendas, totens,
//     torres, jaulas, saque, fogueira; monstros com ficha automática do bestiário (ataques) e armas no inventário;
//  2) prints de cima e de perto (fogueira/tendas/monstros);
//  3) "dentro de outros mapas": generateEstablishment (ferramenta 🏠) sem terreno + app.monsterCamps.place no meio de
//     uma cena com outro mapa (orcs);
// pass = tudo conferido e sem erro de página.
import { joinGMsys, mainEval, T2 } from './v5t2_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);

  // ---------------------------------------------------------------- 1) mapa do acampamento goblin
  const g = await mainEval(page, `
    const r = await __t2.gen('monster-camp', { size: 'medium', seed: 11, layout: 'goblin' });
    const m = r.map;
    const P = id => m.entities.filter(e => e.primitive === 'pack:' + id).length;
    return { n: r.n, genMs: r.genMs, createMs: r.createMs, viewsMs: r.viewsMs, worstFrame: r.worstFrame, longFrames: r.longFrames,
      palisade: P('spike-palisade'), tents: P('hide-tent'), chief: P('chief-tent'), totems: P('skull-totem'), towers: P('watchtower-log'), cages: P('cage'), loot: P('loot-pile'), fire: P('bonfire'), spit: P('spit-roast'), barricades: P('spike-barricade'), banners: P('tribe-banner'),
      monsters: m.entities.filter(e => e.monster).map(e => e.monster.id), camp: { name: m.camp?.name, tribe: m.camp?.tribe, radius: m.camp?.radius } };`, 120000);
  out.gen = g.ok ? g.r : g.e;
  ok('gerou o acampamento', g.ok && g.r.palisade >= 12 && g.r.tents >= 4 && g.r.chief === 1 && g.r.totems >= 2 && g.r.towers >= 1 && g.r.cages >= 1 && g.r.loot >= 1 && g.r.fire === 1 && g.r.spit === 1, g.r);
  ok('goblins, hobgoblins, chefe e lobos', g.ok && g.r.monsters.filter(x => x === 'goblin').length >= 5 && g.r.monsters.includes('hobgoblin') && g.r.monsters.includes('bugbear') && g.r.monsters.includes('lobo'), g.r?.monsters);

  // fichas automáticas (servidor) + armas no inventário + mídia de monstro
  await page.waitForTimeout(2500);
  const sh = await mainEval(page, `
    const st = window.vtt.store;
    const toks = Object.values(st.scene.entities).filter(e => e.kind === 'token' && e.monster);
    const rows = toks.map(t => { const a = st.actor(t.actorId); return { name: t.name, id: t.monster.id, media: t.media?.type, actor: !!a, type: a?.type, hp: a?.data?.pv?.value ?? a?.data?.pv, atk: (a?.data?.ataques || []).map(x => x.name), inv: (t.inventory?.items || []).map(i => i.name) }; });
    const prisoner = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.npc?.role === 'prisoner');
    return { n: rows.length, withSheet: rows.filter(r => r.actor).length, sample: rows.slice(0, 4), allMedia: rows.every(r => r.media === 'monster'), weapons: rows.filter(r => r.inv.length).length, prisoner: prisoner ? { name: prisoner.name, media: prisoner.media?.type } : null };`);
  out.sheets = sh.ok ? sh.r : sh.e;
  ok('cada monstro com ficha do bestiário', sh.ok && sh.r.n >= 10 && sh.r.withSheet === sh.r.n && sh.r.sample.every(s => s.type === 'monstro' && s.atk.length), sh.r);
  ok('armas no inventário dos monstros', sh.ok && sh.r.weapons >= sh.r.n - 3 && sh.r.sample.some(s => s.inv.some(n => /Cimitarra|Arco|Espada|Maça/.test(n))), sh.r?.sample);
  ok('prisioneiro na jaula vestido (boneco)', sh.ok && sh.r.prisoner && sh.r.prisoner.media === 'doll', sh.r?.prisoner);

  // ---------------------------------------------------------------- 2) prints
  await mainEval(page, `__t2.cam(0, 46, 22, 0, 0, 0); await __t2.sleep(3500); return 1;`);
  await page.screenshot({ path: `${outDir}/t2_camp_top.png` });
  await mainEval(page, `__t2.cam(4.5, 2.4, 3.5, -2.5, 1.0, -4.5); await __t2.sleep(3000); return 1;`);
  await page.screenshot({ path: `${outDir}/t2_camp_close.png` });
  await mainEval(page, `__t2.cam(0, 4, 26, 0, 1.5, 10); await __t2.sleep(2500); return 1;`);
  await page.screenshot({ path: `${outDir}/t2_camp_gate.png` });
  await mainEval(page, `__t2.cam(-3.5, 2.6, -2.5, 0, 1.4, -9.6); await __t2.sleep(2500); return 1;`);
  await page.screenshot({ path: `${outDir}/t2_camp_chief.png` });
  const perf = await mainEval(page, `__t2.cam(0, 46, 22, 0, 0, 0); await __t2.sleep(1500); return await __t2.measure(120);`, 60000);
  out.perf = perf.ok ? perf.r : perf.e;

  // ---------------------------------------------------------------- 3) dentro de outros mapas
  const site = await mainEval(page, `
    const E = await import('/js/build/establishments.js');
    const r = E.generateEstablishment('monster-camp', { seed: 5, style: 'medieval', size: 'medium' });
    const ok2 = E.ESTABLISHMENTS.some(x => x.id === 'monster-camp');
    return { tool: ok2, terrain: r.entities.filter(e => e.kind === 'terrain').length, n: r.entities.length, building: r.building && { size: r.building.size, floors: r.building.floors, gid: !!r.building.groupId } };`);
  out.site = site.ok ? site.r : site.e;
  ok('ferramenta 🏠: acampamento sem terreno próprio', site.ok && site.r.tool && site.r.terrain === 0 && site.r.building?.gid, site.r);
  const placed = await mainEval(page, `
    await __t2.clear();
    await __t2.gen('village', { size: 'small', seed: 3 });
    const before = Object.keys(window.vtt.store.scene.entities).length;
    const r = await window.vtt.monsterCamps.place([60, 0, 0], { tribe: 'orc', size: 'small', rotation: 270 });
    await __t2.sleep(2500);
    const st = window.vtt.store;
    const ents = Object.values(st.scene.entities);
    const orcs = ents.filter(e => e.monster?.id === 'orc');
    return { before, created: r.ids.length, orcs: orcs.length, terrains: ents.filter(e => e.kind === 'terrain').length, near: orcs.every(t => Math.hypot(t.position[0] - 60, t.position[2]) < 16), sheets: orcs.filter(t => st.actor(t.actorId)).length };`, 120000);
  out.placed = placed.ok ? placed.r : placed.e;
  ok('posto no meio de outro mapa (menu do chão)', placed.ok && placed.r.orcs >= 4 && placed.r.terrains === 1 && placed.r.near && placed.r.sheets === placed.r.orcs, placed.r);
  await mainEval(page, `__t2.cam(60, 30, 26, 60, 0, 0); await __t2.sleep(3000); return 1;`);
  await page.screenshot({ path: `${outDir}/t2_camp_in_village.png` });

  const errs = msgs.filter(m => /pageerror|\[error\]/.test(m));
  out.errors = errs.slice(0, 8);
  out.pass = Object.values(out.checks).every(v => v === true) && !errs.some(m => /pageerror/.test(m));
  return out;
};
