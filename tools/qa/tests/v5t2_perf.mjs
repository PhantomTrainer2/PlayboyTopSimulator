// Pacote T2 (V5): desempenho do acampamento de monstros e da masmorra de enigmas (informativo; pass = sem erro).
// Q=alta|ultra. Para cada mapa: tempo de geração (dados), de criação (lotes de 80, como o diálogo), pior quadro e
// quadros > 100 ms durante a criação, programas de shader novos, e ms/quadro (mediana/p90, CPU, GPU, desenhos,
// triângulos) numa visão geral e de perto. O acampamento grande é comparado com o "Acampamento" antigo (mapa base).
import { joinGMsys, mainEval, T2 } from './v5t2_lib.mjs';
const Q = process.env.Q || 'alta';

export default async ({ page, outDir, base, msgs }) => {
  const out = { quality: Q, maps: {} };
  await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);
  await mainEval(page, `await __t2.quality(${JSON.stringify(Q)}); await __t2.sleep(1500); return 1;`);
  const run = async (key, type, opts, views) => {
    const r = await mainEval(page, `
      await __t2.clear();
      const p0 = window.vtt.engine.renderer.info.programs?.length;
      const g = await __t2.gen(${JSON.stringify(type)}, ${JSON.stringify(opts)});
      await __t2.sleep(2500);
      const res = { n: g.n, genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, longFrames: g.longFrames, programsNew: (window.vtt.engine.renderer.info.programs?.length || 0) - (p0 || 0) };
      const views = ${JSON.stringify(views)};
      for (const [name, c] of Object.entries(views)) { __t2.cam(...c); await __t2.sleep(1800); res[name] = await __t2.measure(150); }
      return res;`, 240000);
    out.maps[key] = r.ok ? r.r : r.e;
    await page.screenshot({ path: `${outDir}/t2_perf_${key}_${Q}.png` });
  };
  await run('acampamento_antigo', 'camp', { size: 'large', seed: 4 }, { geral: [0, 46, 30, 0, 0, 0] });
  await run('acampamento_monstros', 'monster-camp', { size: 'large', seed: 4, layout: 'orc' }, { geral: [0, 46, 30, 0, 0, 0], perto: [5, 2.4, 6, -2, 1, -4] });
  await run('masmorra_enigmas', 'puzzle-dungeon', { size: 'large', seed: 4, counts: { levers: 1, plates: 1, statues: 1, runes: 1, scale: 1, mirrors: 1, keys: 1, traps: 1 } }, { geral: [25, 45, 45, 25, 0, 8], sala: [5, 7, 6, 0, 0.5, 0] });
  const errs = msgs.filter(m => /pageerror|\[error\]/.test(m));
  out.errors = errs.slice(0, 6);
  out.pass = !errs.some(m => /pageerror/.test(m)) && Object.values(out.maps).every(m => m && typeof m === 'object' && m.n > 0);
  return out;
};
