// V6 item 16 — tochas flutuando nos parques das vilas: lista luzes/tochas fora de casas sem um suporte embaixo.
import { joinAsGM, mainEval } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    const out = {};
    for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2, 3, 4, 5]) {
      const m = G.generateMap('village', { size, seed });
      const E = m.entities;
      const walls = E.filter(e => e.kind === 'wall');
      const lights = E.filter(e => (e.kind === 'light' || /tocha|torch|lantern|lampi|braseiro|brazier/i.test((e.name || '') + (e.primitive || '') + (e.asset || ''))) && e.position);
      const props = E.filter(e => e.kind === 'prop' && e.position);
      const sus = [];
      for (const l of lights) {
        const [x, y, z] = l.position;
        if (y < 0.6) continue;
        // apoio: algum objeto (não luz) a até 0,6 m em XZ ou parede a até 0,5 m
        const prop = props.find(p => p !== l && !/tocha|torch/i.test((p.name || '') + (p.primitive || '')) && Math.hypot(p.position[0] - x, p.position[2] - z) < 0.7);
        const wall = walls.find(w => { const ax = w.a[0], az = w.a[1], bx = w.b[0], bz = w.b[1]; const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz; let t = L2 ? ((x - ax) * dx + (z - az) * dz) / L2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - ax - dx * t, z - az - dz * t) < 0.6; });
        if (!prop && !wall) sus.push({ kind: l.kind, name: l.name, prim: l.primitive || l.asset || '', p: l.position.map(v => Math.round(v * 10) / 10), group: l.groupId ? String(l.groupId).slice(0, 12) : '' });
      }
      out[size + ':' + seed] = sus.slice(0, 8);
      out[size + ':' + seed + ':n'] = sus.length;
    }
    return out;
  `, 600000);
  return { r, pass: !!r.ok };
};
