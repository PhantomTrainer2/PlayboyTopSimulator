// V7 pacote W2e (item 38) — fotos da boate grande para olhar: de fora (noite e dia), da porta do salão, da pista
// (perto do palco do DJ) e do bar. Tamanho: SIZE (small|medium|large, padrão large); semente SEED; TAG para a pasta.
// pass = pelo menos 6 fotos gravadas e sem erro de página.
import { join } from 'node:path';
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { shot } from './v5l_lib.mjs';
const SIZE = process.env.SIZE || 'large';
const SEED = Number(process.env.SEED || 7);
export default async ({ page, base, msgs, outDir }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    const m = await f.gen('nightclub', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    const ok = await f.ready(60000);
    const dressed = await f.dress(400); // como o diálogo do gerador: veste os NPCs com bonecos
    await new Promise(r => setTimeout(r, 3000));
    return { n: m.entities.length, ready: ok, dressed, W: m.building?.size?.[0] ?? null, D: m.building?.size?.[1] ?? null };`, 300000);
  if (!g.ok) return { pass: false, err: g.e };
  const { W, D } = g.r;
  const views = [
    ['1_fora_noite', [0, 4.5, D / 2 + 16], [0, 2.5, D / 2 - 2], 23.5],
    ['2_fora_dia', [-W * 0.25, 6, D / 2 + 22], [0, 2.5, 0], 14],
    ['3_porta_salao', [0, 1.6, D / 2 - 4], [0, 1.5, -D * 0.2], 23.5],
    ['4_pista_palco', [0, 1.7, D * 0.1], [0, 1.5, -D / 2 + 3], 23.5],
    ['5_bar_lado', [-W / 2 + 6, 1.7, 0], [-W / 2, 1.3, 0], 23.5],
    ['6_banheiro_deposito', [0, 1.6, -D / 2 + 9], [0, 1.4, -D / 2], 14],
  ];
  const outs = [];
  for (const [name, p, t, tod] of views) {
    await mainEval(page, `const f = window.__f, st = window.vtt.store;
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': ${tod}, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
      window.__f.cam(${p.join(',')}, ${t.join(',')}); await f.frames(30); await new Promise(r => setTimeout(r, 2500));`);
    const lum = await shot(page, join(outDir, `v7w3e_${name}.png`), { frames: 3 });
    outs.push({ name, lum });
  }
  const bad = msgs.filter(m => /pageerror/i.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: outs.length === 6 && !bad.length, size: SIZE, W, D, n: g.r.n, outs, bad: bad.slice(0, 5) };
};
