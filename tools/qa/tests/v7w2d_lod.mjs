// V7 pacote W2d (bloco 1) — LOD por andar dentro do shopping: a câmera dentro do prédio esconde os andares fora de
// ±1 do andar dela (app.cityLod.stats.hiddenFloor > 0), e o número de desenhos cai. Tira fotos de dentro em cada andar.
// Saída: JSON com contagens por andar e fotos em outDir. Env: SIZE (padrão large), SEED (4), TAG.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'large', SEED = Number(process.env.SEED || 4), TAG = process.env.TAG || 'lod';
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    const m = await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 3000));
    const bs = m.building?.size || [60, 45];
    const floors = Math.max(...m.entities.map(e => e.level || 0)) + 1;
    return { W: bs[0], D: bs[1], floors, n: m.entities.length };`, 300000);
  if (!g.ok) return { pass: false, e: g.e };
  const { W, D, floors } = g.r;
  const out = { g: g.r, levels: {} };
  for (let L = 0; L < floors; L++) {
    await mainEval(page, `const f = window.__f; f.cam(${-W * 0.2}, ${L * 3 + 1.6}, ${-D * 0.25}, 0, ${L * 3 + 1.2}, ${D * 0.25}); await f.frames(30); await new Promise(r => setTimeout(r, 1800));`);
    const r = await mainEval(page, `const f = window.__f; await f.frames(3); return { drawn: await f.drawn(), cut: window.vtt.cityLod?.stats?.hiddenFloor ?? null, groups: window.vtt.cityLod?.stats?.hiddenGroups ?? null };`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outDir}/v7w2d_${TAG}_${SIZE}_L${L}.png` });
    out.levels[L] = r.ok ? r.r : r.e;
  }
  // a câmera de fora (sem corte por andar) tem que mostrar todos os andares de novo
  await mainEval(page, `const f = window.__f; f.cam(0, ${2.4 + W * 0.1}, ${D / 2 + W * 0.85 + 4}, 0, 1.2, 0); await f.frames(30); await new Promise(r => setTimeout(r, 1800));`);
  const fora = await mainEval(page, `const f = window.__f; await f.frames(3); return { cut: window.vtt.cityLod?.stats?.hiddenFloor ?? null, drawn: await f.drawn() };`);
  out.fora = fora.ok ? fora.r : fora.e;
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  const lv = Object.values(out.levels).filter(x => x && typeof x === 'object');
  const cutHappened = lv.some(x => x.cut > 0);
  const outCut = out.fora?.cut === 0;
  return { pass: cutHappened && outCut && !bad.length, out, bad: bad.slice(0, 5) };
};
