// V8 (J-A) — perfil de custo de montagem das primitivas novas do Japao feudal (CPU puro, sem render): cada build() chamado direto.
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

export default async ({ page, base, msgs }) => {
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  const r = await ev(page, `
    const { getPrimitive } = await import('/js/engine/primitives.js');
    await import('/js/build/assetsAsia.js');
    const out = {};
    const time = (id, params, rep = 2) => {
      const d = getPrimitive(id); if (!d) return null;
      const ts = [];
      for (let i = 0; i < rep; i++) { const t = performance.now(); const o = d.build({ ...(d.defaults || {}), ...params }, {}); ts.push(+(performance.now() - t).toFixed(1)); const obj = o?.object || o; obj?.traverse?.(m => { if (m.geometry) m.geometry.dispose?.(); }); o?.dispose?.(); }
      return ts;
    };
    out.pagoda5 = time('pack:pagoda', { floors: 5 });
    out.castle = time('pack:castle-jp', { w: 9, seed: 1 });
    out.castleSnow = time('pack:castle-jp', { w: 9, seed: 1, snow: true });
    out.hill = time('pack:hill-jp', { r: 6, h: 4, seed: 3 });
    out.zen = time('pack:zen-garden', {});
    out.koi = time('pack:koi', { rx: 1.9, rz: 3.6, n: 7, seed: 3 });
    out.shoji = time('pack:shoji-glow', { w: Array.from({ length: 120 }, (_, i) => [i, 0, i + 1, 0, 0.5, 2]) });
    const ring = Array.from({ length: 30 }, (_, i) => [Math.cos(i / 30 * 6.283) * 10.1, Math.sin(i / 30 * 6.283) * 10.1]);
    out.bankPath = time('pack:moat-bank', { kind: 'path', pts: ring, hw: 1.5, wy: 0.05, h: 0.42, seed: 3 });
    out.bankPond = time('pack:moat-bank', { kind: 'pond', size: [6.6, 10.5], coast: 0.5, round: true, cx: 0, cz: 0, wy: 0.05, h: 0.4, seed: 3, nz: 0, nw: 1.1 });
    out.snow = time('pack:snow-set', { items: Array.from({ length: 40 }, (_, i) => ['r', i * 3, 3, 0, 0, 6, 5, 1.5, 0.4, true]) });
    out.rays = time('pack:god-rays', { rays: Array.from({ length: 14 }, (_, i) => [i, i, 2, 10, 0.5, 0.1]) });
    return out;`, 300000);
  return { r, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8), pass: true };
};
