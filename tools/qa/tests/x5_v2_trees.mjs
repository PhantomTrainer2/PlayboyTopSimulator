// V8 (V2, 3.4/A3a) — árvores orgânicas lado a lado: carvalho, bétula, sakura, momiji, matsu, salgueiro, pinheiro, palmeira, morta,
// ginkgo e sugi do Japão. Prints de longe, de perto (casca em relevo) e por baixo da copa. ORIG=1 mede o código de antes.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup, cam, measureGpu, routeOrigV2, PROGS_JS } from './x5_v2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const orig = await routeOrigV2(page);
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = { orig };
  const SP = [
    ['oak', {}], ['birch', {}], ['sakura', { season: 'spring' }], ['momiji', { season: 'autumn' }], ['matsu', {}], ['willow', {}],
    ['pine', {}], ['palm', {}], ['dead', {}], ['birch', { life: 'green', leafColor: '#e9b92a' }], ['pine', { leafColor: '#2f5a36', height: 11 }],
  ];
  out.build = await ev(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const t = G.terrainEntity(60, [{ op: 'fill', layer: 'grass' }], { biome: 'medieval', density: 6 });
    const ents = [createEntity('terrain', t)];
    const SP = ${JSON.stringify(SP)};
    SP.forEach(([sp, extra], i) => {
      const x = -30 + 3 + i * 5.2;
      ents.push(createEntity('prop', { name: 'T' + i, primitive: 'tree', params: { species: sp, season: 'summer', height: ${JSON.stringify(0)} || (sp === 'oak' ? 7 : sp === 'dead' ? 6 : 6), seed: 100 + i * 17, wind: 0.6, ...extra }, position: [x, 0, 0], rotation: [0, 0, 0], collider: 'markers', surface: 'grass', noCompanions: true }));
    });
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 5000));
    return { n: ents.length };`, 120000);
  out.wait = await settleWarm(page, 60000);
  await sleep(1500);
  out.progs0 = (await ev(page, PROGS_JS)).progs;
  const tag = process.env.ORIG ? 'orig' : 'new';
  const views = [
    ['row', [0, 3.2, 30], [0, 3, 0]],
    ['rowL', [-19, 2.5, 14], [-19, 3, 0]],
    ['rowR', [14, 2.5, 14], [14, 3, 0]],
    ['bark', [-27, 1.4, 3.2], [-27, 1.2, 0]],     // casca do carvalho de perto
    ['under', [-27, 1.2, 2.2], [-27, 5, 0]],       // por baixo da copa
    ['sakura', [-16.6, 2.2, 7], [-16.6, 3.2, 0]],
    ['matsu', [-6.2, 2.2, 8], [-6.2, 3.2, 0]],
  ];
  out.shots = {};
  for (const [name, pos, tgt] of views) {
    await cam(page, pos, tgt, 2200);
    await page.screenshot({ path: `${outDir}/trees-${tag}-${name}.png` });
    out.shots[name] = (await ev(page, PROGS_JS)).progs;
  }
  // estados (incêndio / carbonizada / caída): mesma geometria nova, sem erro e sem programa novo
  out.states = await ev(page, `
    const app = window.vtt, st = app.store, P = () => app.engine.renderer.info.programs.length, r = { p0: P() };
    const t = Object.values(st.scene.entities).filter(e => e.primitive === 'tree').sort((a, b) => a.position[0] - b.position[0]);
    await st.updateEntity(t[0].id, { wreck: { s: 'burnt' }, charred: 1 }).catch(e => { r.wreckErr = String(e.message || e); });
    await st.updateEntity(t[1].id, { burn: { t0: Date.now() / 1000, dur: 60 } }).catch(e => { r.burnErr = String(e.message || e); });
    await new Promise(x => setTimeout(x, 2500));
    r.p1 = P(); return r;`);
  await cam(page, [-24, 2.5, 9], [-24, 3, 0], 2200);
  await page.screenshot({ path: `${outDir}/trees-${tag}-states.png` });
  out.gpu = await measureGpu(page, 3000);
  out.progsEnd = (await ev(page, PROGS_JS)).progs;
  out.errors = msgs.filter(m => /pageerror|\[error\]|shader|GL|WebGL/i.test(m)).slice(0, 8);
  out.pass = !out.errors.length && out.progsEnd === out.progs0;
  return out;
};
