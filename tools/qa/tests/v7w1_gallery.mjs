// V7 pacote W1 — galeria dos estabelecimentos de comércio e comida (itens 28, 29, 32, 34–37, 39).
// Para cada tipo e tamanho: gera o mapa (semente fixa), tira foto de fora (fachada), de dentro (salão, de cima e
// oblíqua) e mede desenhos/triângulos do quadro. TAG=antes|depois separa as saídas.
// Saída: out/.../v7w1_<TAG>_<tipo>_<tam>_<vista>.png  (vistas: fora, alto, topo)
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
// ORIG=1: serve as versões do último commit dos arquivos de estabelecimento (antes), com a MESMA câmera
const ORIG_FILES = ['build/establishments.js', 'places/gen.js', 'places/assets.js', 'mods/places.js'];

const TYPES = (process.env.TYPES || 'market-small,market-big,butcher,restaurant,cafe,icecream').split(',');
const SIZES = (process.env.SIZES || 'medium').split(',');
const SEED = Number(process.env.SEED || 5);

export default async ({ page, base, outDir, msgs }) => {
  const TAG = process.env.TAG || 'antes';
  const orig = process.env.ORIG ? await routeSwap(page, {}, ORIG_FILES) : [];
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const rows = [];
  for (const type of TYPES) for (const size of SIZES) {
    const g = await mainEval(page, `
      const f = window.__f, st = window.vtt.store;
      await f.clear();
      const opts = { size: ${JSON.stringify(size)}, seed: ${SEED}, style: 'modern', culture: 'italian' };
      const t0 = performance.now();
      const m = await f.gen(${JSON.stringify(type)}, opts);
      const genMs = Math.round(performance.now() - t0);
      await f.hideRoofs(true);
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
      const ok = await f.ready(30000);
      const bs = m.building?.size || [12, 12];
      return { n: m.entities.length, genMs, ready: ok, W: bs[0], D: bs[1], kinds: [...new Set(m.entities.map(e => e.primitive || e.kind))].length, entrance: m.scene?.bounds || null };
    `, 240000);
    if (!g.ok) { rows.push({ type, size, err: g.e }); continue; }
    const W = g.r.W, D = g.r.D, span = Math.max(W, D);
    const tag = `${TAG}_${type}_${size}`;
    const shots = {};
    // fora: de frente para a porta (+Z), a rua à vista
    await mainEval(page, `const f = window.__f; f.cam(0, ${2.4 + span * 0.1}, ${D / 2 + span * 0.85 + 4}, 0, 1.2, 0); await f.frames(40);`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${outDir}/v7w1_${tag}_fora.png` }); shots.fora = `v7w1_${tag}_fora.png`;
    const outD = await mainEval(page, `const f = window.__f; await f.frames(5); return await f.drawn();`);
    // dentro, oblíqua alta: da entrada para o salão (a sala principal fica do lado da porta, +Z)
    await mainEval(page, `const f = window.__f; f.cam(0, 2.5, ${D / 2 - 2.4}, 0, 1.0, ${-D * 0.1}); await f.frames(40);`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${outDir}/v7w1_${tag}_alto.png` }); shots.alto = `v7w1_${tag}_alto.png`;
    const inD = await mainEval(page, `const f = window.__f; await f.frames(5); return await f.drawn();`);
    // de cima: planta com corredores e seções
    await mainEval(page, `const f = window.__f; f.cam(0.01, ${span * 1.05}, 0.02, 0, 0, 0); await f.frames(40);`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${outDir}/v7w1_${tag}_topo.png` }); shots.topo = `v7w1_${tag}_topo.png`;
    rows.push({ type, size, n: g.r.n, genMs: g.r.genMs, ready: g.r.ready, kinds: g.r.kinds, fora: outD.r, dentro: inD.r, W, D, shots });
  }
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: rows.every(r => !r.err) && !bad.length, tag: TAG, orig, rows, bad: bad.slice(0, 8) };
};
