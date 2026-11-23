// V8 pacote E2 (oficina): geração pura de cidades (sem renderizar). Para cada semente: base (sem o tipo novo) x pós.
// Conta entidades, oficinas (elevador), mecânicos, carros no elevador, órfãos (sem groupId) e distância à oficina.
// Env: TYPE=cyberpunk|city  SIZE=large|medium|small  SEEDS=1,2,3,4,5  KIND=cy-garage|garage
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'cyberpunk', SIZE = process.env.SIZE || 'large', KIND = process.env.KIND || 'cy-garage';
  const SEEDS = (process.env.SEEDS || '1,2,3,4,5').split(',').map(Number);
  const rows = [];
  for (const seed of SEEDS) {
    const row = { seed };
    const VARS = (process.env.VARS || 'base,post').split(',');
    for (const variant of VARS) {
      const counts = variant === 'base' ? { [KIND]: 0 } : variant === 'swap' ? { 'cy-workshop': 0 } : {};
      const r = await mainEval(page, `
        const G = await window.__t.mods();
        const map = G.generateMap(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${seed}, counts: ${JSON.stringify(counts)} });
        const E = map.entities;
        const elev = E.filter(e => e.kind === 'prop' && e.name === 'Elevador de carro');
        const mech = E.filter(e => e.kind === 'token' && e.npc?.role === 'mechanic');
        const cars = E.filter(e => e.kind === 'prop' && e.name === 'Carro no elevador');
        const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
        const near = elev.map(el => ({ mech: mech.filter(m => dist(m.position, el.position) < 4).length, car: cars.filter(c => dist(c.position, el.position) < 3).length, grp: el.groupId ?? null }));
        const orph = [...elev, ...mech, ...cars].filter(e => !e.groupId).length;
        return { n: E.length, elev: elev.length, mech: mech.length, cars: cars.length, near, orph, bounds: map.scene?.bounds?.size ?? null,
          mechNames: mech.map(m => m.name), mechCyberarm: mech.map(m => !!m.media?.recipe?.acc?.cyberarm) };`, 900000);
      row[variant] = r.r ?? { err: r.e };
    }
    rows.push(row);
  }
  return { TYPE, SIZE, KIND, rows };
};
