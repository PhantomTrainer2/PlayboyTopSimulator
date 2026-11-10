// V7 pacote W2h (bloco 4) — cópia própria da medida de desempenho do W2a (tests/v7w2_perf.mjs), que outro pacote
// reescreveu. Telhados LIGADOS (vista do jogador). Para cada alvo: de cima, de fora (¾ alto) e de dentro (1,6 m).
// Saída: desenhos e triângulos por quadro (renderer.drawn). Env: T=city:medium,mall:large, SEED, TAG.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
const TARGETS = (process.env.T || 'city:medium,mall:small,mall:medium,mall:large').split(',');
const SEED = Number(process.env.SEED || 4);
export default async ({ page, base, msgs }) => {
  const TAG = process.env.TAG || 'antes';
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const rows = [];
  for (const t of TARGETS) {
    const [type, size] = t.split(':');
    const g = await mainEval(page, `
      const f = window.__f, st = window.vtt.store;
      await f.clear();
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
      const m = await f.gen(${JSON.stringify(type)}, { size: ${JSON.stringify(size)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
      const ok = await f.ready(60000);
      await new Promise(r => setTimeout(r, 3500)); // cityLod reconstrói o índice 1,2 s depois da última mudança
      const bs = m.building?.size || (m.scene?.bounds ? [m.scene.bounds.maxX - m.scene.bounds.minX, m.scene.bounds.maxZ - m.scene.bounds.minZ] : [60, 60]);
      const span = Math.max(bs[0], bs[1]);
      return { n: m.entities.length, ready: ok, span, W: bs[0], D: bs[1] };`, 300000);
    if (!g.ok) { rows.push({ t, err: g.e }); continue; }
    const span = g.r.span, D = g.r.D;
    const views = {};
    await mainEval(page, `const f = window.__f; f.cam(0.01, ${span * 1.05 + 10}, 0.02, 0, 0, 0); await f.frames(30); await new Promise(r => setTimeout(r, 2500));`);
    views.topo = await mainEval(page, `const f = window.__f; await f.frames(3); return await f.drawn();`);
    await mainEval(page, `const f = window.__f; f.cam(0, ${2.4 + span * 0.1}, ${D / 2 + span * 0.85 + 4}, 0, 1.2, 0); await f.frames(30); await new Promise(r => setTimeout(r, 2500));`);
    views.fora = await mainEval(page, `const f = window.__f; await f.frames(3); return await f.drawn();`);
    await mainEval(page, `const f = window.__f; f.cam(0, 1.6, ${type === 'city' ? 0 : -D * 0.2}, 0, 1.4, ${type === 'city' ? 20 : D * 0.3}); await f.frames(30); await new Promise(r => setTimeout(r, 2500));`);
    views.dentro = await mainEval(page, `const f = window.__f; await f.frames(3); return await f.drawn();`);
    rows.push({ t, n: g.r.n, ready: g.r.ready, W: g.r.W, D: g.r.D, topo: views.topo.r, fora: views.fora.r, dentro: views.dentro.r });
  }
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: rows.every(r => !r.err) && !bad.length, tag: TAG, rows, bad: bad.slice(0, 8) };
};
