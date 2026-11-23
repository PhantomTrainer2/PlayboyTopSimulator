// V8 W2 D7: foto de um alvo (câmera a ~2 m, altura de olhos, sem token na frente). TARGET: gym | sushi | mezanino.
// Env: TYPE, SIZE, SEED, LAYOUT, CULTURE, TARGET, TAG. Ex.: TARGET=gym TYPE=mall SIZE=medium SEED=1 node run.mjs ... tests/v8w2_D7_shot.mjs out/D7
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'mall', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 1), TARGET = process.env.TARGET || 'gym', TAG = process.env.TAG || TARGET;
  await mainEval(page, `await window.__t.quality('media'); return 1;`, 60000);
  const g = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1200);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}${process.env.LAYOUT ? `, layout: '${process.env.LAYOUT}'` : ''}${process.env.CULTURE ? `, culture: '${process.env.CULTURE}'` : ''} });
    const E = g.map.entities, T = '${TARGET}';
    let hit = null;
    if (T === 'gym') hit = E.find(e => e.kind === 'prop' && e.primitive === 'pack:gym-cluster');
    else if (T === 'sushi') hit = E.find(e => e.kind === 'token' && JSON.stringify(e).includes('sit_floor'));
    else if (T === 'mezanino') hit = E.find(e => e.kind === 'prop' && (e.level === 1) && /VIP|Camarote|mezanino|Mezanino/i.test(e.name || '')) || E.find(e => e.kind === 'prop' && e.level === 1 && e.primitive && /sofa|armchair|coffee|bar/i.test(e.primitive));
    if (!hit) return { none: true, n: E.length };
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false });
    const p = hit.position || hit.a || [0, 0, 0];
    const lvl = hit.level ?? 0, y0 = lvl * 3;
    window.__t.shot = { x: p[0], y: y0, z: p[2], name: hit.name, prim: hit.primitive || hit.kind, level: lvl };
    return { n: E.length, hit: { name: hit.name, prim: hit.primitive || hit.kind, x: p[0], z: p[2], level: lvl } };
  `, 600000);
  if (!g.r || g.r.none) return { pass: false, e: 'alvo nao encontrado', r: g.r };
  const s = (await mainEval(page, `return window.__t.shot;`, 60000)).r;
  // câmera: 2,0 m à frente (+Z) do alvo, altura de olhos 1,6 m sobre o piso do andar, olhando o alvo a 1,0 m
  await mainEval(page, `window.__t.cam(${(s.x + 1.2).toFixed(2)}, ${(s.y + 2.0).toFixed(2)}, ${(s.z - 3.0).toFixed(2)}, ${(s.x).toFixed(2)}, ${(s.y + 1.0).toFixed(2)}, ${(s.z).toFixed(2)}); await window.__t.sleep(9000); return 1;`, 120000);
  await page.screenshot({ path: `${outDir}/shot_${TAG}.png` });
  return { pass: true, target: s, tag: TAG };
};
