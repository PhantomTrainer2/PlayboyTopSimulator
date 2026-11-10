// V7 pacote W2a — inspeção por andar do shopping (não é teste de passagem; prints para olhar): gera o mapa, corta os
// andares acima de cada L (app.levels.manual = L), tira vista de cima do andar e vista de dentro do corredor.
// Saída: out/.../v7w2_<TAG>_<tam>_L<n>_{topo,dentro}.png e um JSON com contagens. Env: SIZE, SEED, TAG.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 5), TAG = process.env.TAG || 'x';
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store, app = window.vtt;
    await f.clear();
    const m = await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000); await new Promise(r => setTimeout(r, 2500));
    const kinds = {}; for (const e of m.entities) { const k = (e.primitive || e.kind).replace(/^pack:/, ''); kinds[k] = (kinds[k] || 0) + 1; }
    const floors = Math.max(...m.entities.map(e => e.level || 0)) + 1;
    const rooms = {}; for (const e of m.entities) if (e.kind === 'prop' && e.name === 'Piso') rooms[e.level || 0] = (rooms[e.level || 0] || 0) + 1;
    return { n: m.entities.length, W: m.building?.size?.[0], D: m.building?.size?.[1], floors, stairs: m.entities.filter(e => e.stairs).length, fences: kinds.fence || 0, seats: kinds['cinema-rows'] || 0, screens: kinds['cinema-screen'] || 0, gyms: kinds['gym-cluster'] || 0, counters: kinds['shop-counter'] || 0, signs: kinds['store-sign'] || 0, floorsPerLevel: rooms, npcs: m.entities.filter(e => e.kind === 'token' && e.npc).length };`, 240000);
  const out = { g: g.r, floors: {} };
  const span = Math.max(g.r.W || 36, g.r.D || 27);
  for (let L = 0; L < (g.r.floors || 1); L++) {
    await mainEval(page, `window.vtt.levels.manual = ${L}; window.vtt.levels._renderWidget?.(); await window.__f.frames(20); await new Promise(r => setTimeout(r, 1500));`);
    await mainEval(page, `const f = window.__f; f.cam(0.01, ${span * 1.0 + 6 + L * 0}, 0.02, 0, ${L * 3}, 0); await f.frames(30);`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outDir}/v7w2_${TAG}_${SIZE}_L${L}_topo.png` });
    // dentro do corredor do lado esquerdo, olhando para o átrio (altura de pessoa no andar)
    await mainEval(page, `const f = window.__f; f.cam(${-span * 0.22}, ${L * 3 + 1.6}, ${-span * 0.3}, 0, ${L * 3 + 1.2}, ${span * 0.2}); await f.frames(30);`);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${outDir}/v7w2_${TAG}_${SIZE}_L${L}_dentro.png` });
    out.floors[L] = true;
  }
  await mainEval(page, `window.vtt.levels.manual = null; window.vtt.levels._renderWidget?.(); await window.__f.frames(5);`);
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: !bad.length && !!g.ok, g: g.r, bad: bad.slice(0, 5) };
};
