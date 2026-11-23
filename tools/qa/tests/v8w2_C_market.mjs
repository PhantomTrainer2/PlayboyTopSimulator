// V8 pacote W2-C: feirinhas da cidade medieval. Conta tendas, feirantes (um por tenda, atrás do balcão), tipos de
// loja distintos e tira um print da praça do mercado. Env: SEED (padrão 1), MAP=medieval-city, SIZE=medium.
// Ex.: SEED=1 node run.mjs http://localhost:3620 tests/v8w2C_market.mjs out/v8w2C_market
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir }) => {
  const SEED = +(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium';
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 120000);
  const r = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 15 });
    const g = await t.gen('medieval-city', { size: '${SIZE}', seed: ${SEED} });
    await t.sleep(2500);
    const ents = Object.values(st.scene.entities);
    const tents = ents.filter(e => e.primitive === 'pack:market-tent' || /^Tenda:/.test(e.name || ''));
    const vendors = ents.filter(e => e.kind === 'token' && e.npc?.role === 'vendor' || /\(feirante\)/.test(e.name || ''));
    const kinds = [...new Set(tents.map(e => e.name))];
    const shops = tents.map(e => e.interact?.shop?.items?.length || 0);
    // feirante mais próximo de cada tenda (distância no plano)
    const near = tents.map(tn => { let best = 1e9; for (const v of vendors) { const d = Math.hypot(v.position[0] - tn.position[0], v.position[2] - tn.position[2]); if (d < best) best = d; } return +best.toFixed(2); });
    const c = tents[0]?.position || [0, 0, 0];
    return { tents: tents.length, vendors: vendors.length, kinds, shopItems: shops, vendorDistM: near, cam: c };
  `, 900000);
  const res = r.r;
  await mainEval(page, `const t = window.__t; t.cam(${res.cam[0]}, 9, ${res.cam[2] + 14}, ${res.cam[0]}, 1, ${res.cam[2]}); await t.sleep(2500); await t.frames(20); return 1;`, 120000);
  await page.screenshot({ path: `${outDir}/market.png` });
  const pass = res.tents >= 4 && res.vendors >= res.tents && res.vendorDistM.every(d => d < 3);
  return { pass, ...res };
};
