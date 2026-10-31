// Diagnóstico do pacote V (modo criativo): tipos de entidade numa vila/cidade, custo do pick atual, exemplos de dados.
import { joinAsGM, mainEval } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';

export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS + 'return 1;');
  const out = {};
  out.gen = await mainEval(page, `
    await __f.clear();
    const m = await __f.gen(${JSON.stringify(process.env.MAP || 'village')}, {});
    await __f.sleep(4000);
    const ents = Object.values(vtt.store.scene.entities);
    const kinds = {}; const prims = {};
    for (const e of ents) { kinds[e.kind] = (kinds[e.kind] || 0) + 1; if (e.primitive) prims[e.primitive] = (prims[e.primitive] || 0) + 1; }
    const veh = ents.find(e => e.interact?.type === 'vehicle');
    const fire = ents.find(e => e.interact?.type === 'fire');
    const tree = ents.find(e => /^tree/.test(e.primitive || ''));
    const terr = ents.find(e => e.kind === 'terrain');
    const strip = o => JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'string' && v.length > 120 ? '<' + v.length + ' chars>' : v));
    return { n: ents.length, kinds, prims: Object.entries(prims).sort((a, b) => b[1] - a[1]).slice(0, 40), veh: veh && strip(veh), fire: fire && strip(fire), tree: tree && strip(tree), terrKeys: terr && Object.keys(terr), terrGrass: terr?.grass, sceneKeys: Object.keys(vtt.store.scene), helpers: vtt.scenes.showHelpers };
  `, 120000);
  out.pick = await mainEval(page, `
    const s = vtt.scenes; const T = await import('three');
    __f.cam(0, 60, 60, 0, 0, 0); await __f.frames(10);
    const t0 = performance.now(); let n = 0, hits = 0;
    for (let i = 0; i < 40; i++) { const r = s.pick(new T.Vector2(Math.random() * 1.6 - 0.8, Math.random() * 1.6 - 0.8)); n++; if (r) hits++; }
    const tp = (performance.now() - t0) / n;
    const t1 = performance.now();
    for (let i = 0; i < 40; i++) s.groundPoint(new T.Vector2(Math.random() * 1.6 - 0.8, Math.random() * 1.6 - 0.8));
    const tg = (performance.now() - t1) / 40;
    return { pickMs: +tp.toFixed(2), groundMs: +tg.toFixed(2), hits, pickables: s.pickables().length, views: s.views.size };
  `, 60000);
  await page.screenshot({ path: outDir + '/probe.png' });
  return out;
};
