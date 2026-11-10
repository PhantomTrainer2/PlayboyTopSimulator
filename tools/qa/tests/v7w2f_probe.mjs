// V7 W2f — sonda (não é teste de passagem): itens do hospital por cômodo (contagem por primitiva).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const size = process.env.SIZE || 'medium';
  const r = await mainEval(page, `
    const E = await import('/js/build/establishments.js');
    const res = E.generateEstablishment('hospital', { seed: 4, style: 'modern', size: ${JSON.stringify(size)} });
    const out = [];
    for (const q of res.building.rooms) {
      const inside = res.entities.filter(e => e.kind !== 'light' && (e.level || 0) === q.L && e.position[0] > q.x0 && e.position[0] < q.x1 && e.position[2] > q.z0 && e.position[2] < q.z1);
      const names = {};
      for (const e of inside) { const k = (e.primitive || e.kind).replace('pack:', ''); names[k] = (names[k] || 0) + 1; }
      out.push({ L: q.L, t: q.type, x: [q.x0, q.x1], z: [q.z0, q.z1], n: inside.length, names });
    }
    return out.filter(x => /hosp|ward|doctor|pharm|restroom|stock/.test(x.t));
  `, 120000);
  return { pass: true, r: r.r, ok: r.ok, e: r.e };
};
