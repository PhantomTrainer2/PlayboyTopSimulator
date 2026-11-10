// V7-P2 (item 3): linha de base de desenho nos mapas grandes — chamadas de desenho, triângulos, quadro, CPU e GPU
// (T.measure), qualidade "média", mesmo mapa (tamanho médio, semente 3), mesma rodada. TYPES=a,b,c para escolher.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPES = (process.env.TYPES || 'city,medieval-city,village,horror-city').split(',');
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3);
  const out = {};
  for (const type of TYPES) {
    const g = (await mainEval(page, `const t = window.__t; await t.clear(); await t.quality('media');
      const g = await t.gen('${type}', { size: '${SIZE}', seed: ${SEED}, night: false });
      const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2;
      t.cam(cx, b.size * 0.45, cz + b.size * 0.55, cx, 0, cz); await t.sleep(6000);
      const m = await t.measure(180);
      return { n: g.n, worstFrame: g.worstFrame, createMs: g.createMs, ...m };`, 900000)).r;
    out[type] = g;
  }
  return out;
};
