// V7 pacote W2a — diagnóstico (não é teste de passagem): o que está perto do pouso da escada no andar de cima.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const r = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    const m = await f.gen('mall', { size: 'medium', seed: 7, style: 'modern' });
    const px = 11.85, pz = -9.55, out = [];
    for (const e of m.entities) {
      if (e.level !== 2 && !(e.kind === 'prop' && e.name === 'Piso' && e.level === 2)) continue;
      const p = e.position || e.a || [0, 0, 0];
      const x = e.kind === 'wall' ? (e.a[0] + e.b[0]) / 2 : e.position?.[0], z = e.kind === 'wall' ? (e.a[1] + e.b[1]) / 2 : e.position?.[2];
      if (x == null) continue;
      if (Math.hypot(x - px, z - pz) < 3) out.push([e.kind, e.primitive || '', e.name || '', +x.toFixed(2), +z.toFixed(2)]);
    }
    const doors = m.entities.filter(e => e.kind === 'door' && e.level === 2).map(e => [e.name, e.a.map(v => +v.toFixed(1)), e.b.map(v => +v.toFixed(1))]);
    return { near: out, doorsL2: doors.slice(0, 20) };`, 200000);
  return { pass: true, r };
};
