// V7 W2b (item 30, parte): hospital com fachada própria (FACADES.hospital: reboco, toldo branco e vermelho, letreiro
// vermelho, cadeiras de rodas na calçada). Confere os dados e tira fotos de fora e de dentro da recepção.
// pass = fachada aplicada (toldo + letreiro + 2 cadeiras de rodas), sem erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const style = process.env.STYLE || 'modern';
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('hospital', { size: 'medium', seed: 4, style: '${style}' });
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(30000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    const sign = ents.find(e => e.primitive === 'pack:store-sign' && e.params?.bg === '#ffffff');
    return { awning: ents.filter(e => e.primitive === 'pack:awning-stripes').length, sign: !!sign, wheelchairs: ents.filter(e => e.primitive === 'pack:wheelchair').length, n: ents.length };
  `, 240000);
  const r = g.r;
  const shot = async (name, cam) => {
    await mainEval(page, `const f = window.__f; f.cam(${cam.join(',')}); await f.frames(40);`);
    await page.screenshot({ path: `${outDir}/${name}.png` });
  };
  await shot('hosp_fora', [0, 5.5, 26, 0, 2.2, 0]);
  await shot('hosp_recepcao', [0, 1.6, 4, 0, 1.2, -6]);
  const pass = !!(r.awning >= 1 && r.sign && r.wheelchairs >= 2);
  return { pass, r, errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
