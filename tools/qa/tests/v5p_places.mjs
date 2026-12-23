// V5 pacote P — gera sorveteria, cafeteria, mercado (produtos-paródia), boate (show ligado) e onsen na cena atual,
// confere os dados e tira prints de dentro de cada um (OLHAR). Q=ultra para a qualidade ultra.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  if (process.env.Q) await mainEval(page, `await window.vtt.applyGraphics({ ...window.vtt.settings.graphics, preset: '${process.env.Q}', quality: '${process.env.Q}' });`);
  const out = {};
  const shot = async (name) => { await page.waitForTimeout(500); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  await mainEval(page, `await window.vtt.store.updateScene(window.vtt.store.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 13, 'environment.timeSpeed': 0 });`);
  const only = (process.env.ONLY || 'market,icecream,cafe,club,onsen').split(',');

  if (only.includes('market')) {
    out.market = (await mainEval(page, `
      const f = window.__f; await f.clear();
      await f.gen('market-small', { size: 'medium', seed: 2, style: 'modern' }); await f.hideRoofs(true); await f.ready();
      const sh = f.byPrim('grocery-shelf'), fr = f.byPrim('display-fridge');
      const g = sh[0]; f.look(g, 1.5, 1.3, 0.8, 0.2); await f.frames(40);
      const loot = f.ents(e => e.inventory?.items?.some(i => i.data?.preset?.startsWith('pp-'))).length;
      const shop = f.ents(e => e.interact?.shop?.items?.some(i => i.id?.startsWith('pp-'))).length;
      return { shelves: sh.length, fridges: fr.length, lootWithParody: loot, shopsWithParody: shop };`, 120000)).r;
    await shot('p_market_shelf');
    await mainEval(page, `const f = window.__f; const fr = f.byPrim('display-fridge')[0]; if (fr) { f.look(fr, 1.6, 1.4, 1.0); await f.frames(30); }`);
    await shot('p_market_fridge');
    await mainEval(page, `const f = window.__f; const sh = f.byPrim('grocery-shelf'); const g = sh[Math.min(3, sh.length - 1)]; f.look(g, 4.5, 2.6, 0.7, 1.5); await f.frames(30);`);
    await shot('p_market_aisle');
  }
  if (only.includes('icecream')) {
    out.icecream = (await mainEval(page, `
      const f = window.__f; await f.clear();
      await f.gen('icecream', { size: 'medium', seed: 5 }); await f.hideRoofs(true); await f.ready();
      const c = f.byPrim('gelato-case')[0];
      f.look(c, 2.6, 1.9, 0.9); await f.frames(40);
      return { case: !!c, shop: c?.interact?.shop?.items?.length, clerk: f.ents(e => e.kind === 'token' && e.shop?.kind === 'icecream').length, tables: f.byPrim('bistro-table').length, sign: f.byPrim('icecream-sign').length, topping: f.byPrim('topping-bar').length };`, 120000)).r;
    await shot('p_icecream_counter');
    await mainEval(page, `const f = window.__f; const c = f.byPrim('gelato-case')[0]; f.look(c, 7, 5.5, 0.3, 0); await f.frames(30);`);
    await shot('p_icecream_room');
  }
  if (only.includes('cafe')) {
    out.cafe = (await mainEval(page, `
      const f = window.__f; await f.clear();
      await f.gen('cafe', { size: 'large', seed: 7 }); await f.hideRoofs(true); await f.ready();
      const c = f.byPrim('cafe-counter')[0], m = f.byPrim('espresso-machine')[0];
      f.look(c, 2.4, 1.8, 1.1); await f.frames(40);
      return { counter: !!c, machine: !!m, grinder: f.byPrim('coffee-grinder').length, pastry: f.byPrim('pastry-case').length, tables: f.byPrim('bistro-table').length, sofa: f.byPrim('sofa').length, shop: c?.interact?.shop?.items?.length };`, 120000)).r;
    await shot('p_cafe_counter');
    await mainEval(page, `const f = window.__f; const c = f.byPrim('cafe-counter')[0]; f.look(c, 7.5, 5.5, 0.3, 0); await f.frames(30);`);
    await shot('p_cafe_room');
  }
  if (only.includes('club')) {
    out.club = (await mainEval(page, `
      const f = window.__f, st = window.vtt.store; await f.clear();
      const m = await f.gen('nightclub', { size: 'medium', seed: 3, layout: 'modern' }); await f.hideRoofs(true);
      await st.updateScene(st.viewSceneId, { club: m.scene.club, 'environment.timeOfDay': 23.5 }); await f.ready();
      await f.dress(10); await f.ready();
      const fl = f.byPrim('dance-floor')[0], dj = f.byPrim('dj-booth')[0];
      f.look(fl, (fl.params?.d || 4) / 2 + 2.4, 2.55, 0.9); await f.frames(60);
      return { floor: !!fl, dj: !!dj, heads: f.byPrim('moving-head').length, lasers: f.byPrim('laser-fx').length, ball: f.byPrim('mirror-ball').length, dancers: f.ents(e => e.kind === 'token' && e.social?.k === 'dance').length, guards: f.ents(e => e.npc?.role === 'guard').length, stage: f.ents(e => e.kind === 'light' && e.show).length, show: window.vtt.places.show.state().on };`, 120000)).r;
    for (let k = 0; k < 3; k++) { await shot('p_club_show_' + k); await page.waitForTimeout(350); }
  }
  if (only.includes('onsen')) {
    out.onsen = (await mainEval(page, `
      const f = window.__f; await f.clear();
      await f.gen('onsen', { size: 'medium', seed: 4, layout: 'feudal' }); await f.hideRoofs(true); await f.ready();
      const p = f.byPrim('onsen-pool');
      f.look(p[0], 4.5, 3.2, 0.4, 1.2); await f.frames(40);
      return { pools: p.length, bathers: f.ents(e => e.kind === 'token' && e.furniture?.id && p.some(x => x.id === e.furniture.id)).length, fence: f.byPrim('bamboo-fence').length, wash: f.byPrim('wash-station').length };`, 120000)).r;
    await shot('p_onsen');
  }
  out.errors = (await mainEval(page, `return window.__f.errors.slice(0, 10);`)).r;
  const bad = msgs.filter(m => /pageerror|\[error\]/.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: !bad.length && !out.errors?.length, out, bad: bad.slice(0, 10) };
};
