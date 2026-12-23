// V9 (3.1) — torre redonda: os cordões de pedra são ANÉIS. Antes eram discos fechados: um tapava o vão da escada no terraço (e enterrava 12 cm os pés
// de quem está lá em cima), o outro cortava o térreo a 1,1 m do chão, inclusive o vão da porta. Raios contra a malha da primitiva; OLD=1 serve o último commit (reprova).
import { joinAsGM, mainEval } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
export default async ({ page, base }) => {
  if (process.env.OLD === '1') await routeSwap(page, {}, ['build/roundTower.js']);
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const THREE = await import('three'), { getPrimitive } = await import('/js/engine/primitives.js'); await import('/js/build/roundTower.js');
    const P = getPrimitive('pack:round-tower'), out = [], ray = new THREE.Raycaster();
    for (const [R, n] of [[3, 1], [4, 2], [5.5, 3]]) {
      const g = P.build({ R, n, seed: 1, flag: '#7a1420' }).object; g.updateMatrixWorld(true);
      const rIn = R - 0.85, rs0 = rIn - 1.25;
      const hit = (x, y, z, d) => { ray.set(new THREE.Vector3(x, y, z), d); const h = ray.intersectObject(g, true)[0]; return h ? h.point : null; }, down = new THREE.Vector3(0, -1, 0);
      const { FLOOR_H } = await import('/js/engine/generators.js'); const top = n * FLOOR_H;
      // terraço: anel da escada (24 giros) e miolo; térreo: miolo a partir de 2 m; porta: raio de fora para dentro a 1,04 m
      const c = { R, n, top: +top.toFixed(2), miolo: +(hit(0.15, top + 0.9, 0.1, down)?.y ?? -99).toFixed(3), vao: 0, piso: 0, alto: 0, terreo: +(hit(0.2, 2, 0.2, down)?.y ?? -99).toFixed(3) };
      for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, q = (rs0 + rIn) / 2, y = hit(q * Math.sin(a), top + 0.6, q * Math.cos(a), down)?.y ?? -99; if (y > top + 0.05) c.alto++; else if (y > top - 0.05) c.piso++; else c.vao++; }
      const d = hit(0, 1.04, R + 2, new THREE.Vector3(0, 0, -1)); c.porta = d ? +d.z.toFixed(2) : null; // tem de passar do muro (z < rIn)
      c.ok = Math.abs(c.miolo - top) < 0.03 && c.alto === 0 && c.vao >= 3 && c.piso >= 3 && c.terreo < 0.1 && (c.porta === null || c.porta < rIn - 0.1);
      out.push(c);
    }
    return out;`, 60000);
  const t = r.r || []; return { casos: t, erro: r.e, pass: t.length === 3 && t.every(c => c.ok) };
};
