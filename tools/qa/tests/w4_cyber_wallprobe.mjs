// W4 (cyber, item 2): onde fica a parede externa em relacao a pele 'pack:cyber-facade' (espessura, offset, janelas reais)
import { sleep } from './v5l_lib.mjs';
import { setup, ev } from './w4_vis_lib.mjs';
export default async ({ page, base }) => {
  const res = {};
  res.setup = await setup(page, base, 'cyberpunk', { size: 'medium', seed: 1 });
  await sleep(3000);
  res.probe = await ev(page, `
    const E = globalThis.__w4.entities, B = globalThis.__w4.scene.bounds, c = [B.minX + B.size / 2, B.minZ + B.size / 2];
    const F = E.filter(e => e.primitive === 'pack:cyber-facade' && (e.params?.h || 0) >= 12 && (e.params?.h || 0) <= 24).sort((p, q) => Math.hypot(p.position[0] - c[0], p.position[2] - c[1]) - Math.hypot(q.position[0] - c[0], q.position[2] - c[1]));
    const out = [];
    for (const f of F.slice(0, 3)) {
      const ry = f.rotation?.[1] || 0, n = [Math.sin(ry), Math.cos(ry)];
      const near = E.filter(e => (e.kind === 'wall' || e.kind === 'window') && e.a && e.b && ((e.a[0] + e.b[0]) / 2 - f.position[0]) ** 2 + ((e.a[1] + e.b[1]) / 2 - f.position[2]) ** 2 < 36);
      out.push({ pos: f.position, ry, params: f.params, near: near.map(e => { const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]; return { k: e.kind, g: e.groupId, th: e.thickness, lvl: e.level, bottom: e.bottom, h: e.height, sill: e.sill, lit: e.lit, along: +((m[0] - f.position[0]) * n[1] - (m[1] - f.position[2]) * n[0]).toFixed(2), off: +((m[0] - f.position[0]) * n[0] + (m[1] - f.position[2]) * n[1]).toFixed(2), len: +Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]).toFixed(2) }; }).slice(0, 40) });
    }
    return out;`, 30000);
  res.pass = true; return res;
};
