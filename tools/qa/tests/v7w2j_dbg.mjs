// TEMPORARIO (depuracao W2j): altura do corpo por tipo de movel e fotos de leito, maca e tomografo.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const r = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('hospital', { size: 'medium', seed: 4, style: 'modern' });
    await f.hideRoofs(true);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000); await f.frames(90);
    const all = Object.values(st.scene.entities);
    const rows = all.filter(x => x.kind === 'token' && x.pose === 'lie').map(e => {
      const v = window.vtt.scenes.view(e.id), m = v.mesh;
      const fur = all.find(x => x.id === e.furniture?.id);
      return { id: e.id, n: e.name, L: e.level, fh: e.furniture?.h, bedY: fur?.position[1], fprim: fur?.primitive, mesh: m.getWorldPosition(m.position.clone()).toArray().map(n => +n.toFixed(2)), pos: e.position.map(n => +n.toFixed(2)), fp: fur?.position.map(n => +n.toFixed(2)) };
    });
    return rows;
  `, 300000);
  const rows = r.r || [];
  const pick = prim => rows.find(x => x.fprim === prim && x.L === 0);
  const shots = [['bed', pick('pack:hospital-bed')], ['stretcher', pick('pack:stretcher')], ['ct', pick('pack:hosp-ct')]];
  for (const [nm, t] of shots) {
    if (!t) continue;
    await mainEval(page, `const f = window.__f; f.cam(${t.fp[0] + 1.6},${t.fp[1] + 1.9},${t.fp[2] + 1.5},${t.fp[0]},${t.fp[1] + 0.5},${t.fp[2]}); await f.frames(40); return true;`, 60000);
    await page.screenshot({ path: `${outDir}/fix_${nm}.png` });
  }
  return { rows: rows.map(x => [x.n, x.fprim, x.fh, x.bedY, x.mesh[1]]), errs: msgs.filter(m => /pageerror/i.test(m)).slice(0, 4) };
};
