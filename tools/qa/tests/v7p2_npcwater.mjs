// V7-P2 (item 4): varredura de todos os tipos de mapa — NPC/monstro que nasce dentro d'água, abaixo do nível
// (waterInfo, espelho do shader), sem nadar. BEFORE=1 serve o gerador sem a correção (medieval.js e generators.js
// trocados em memória via routeSwap; o disco não muda). Sementes 1 e 2, tamanhos pequeno e médio.
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
export default async ({ page, base }) => {
  if (process.env.BEFORE) {
    await routeSwap(page, {
      'build/medieval.js': [[`    const p = rd.pts.slice(2).find(dryRoad);
    if (!p) continue;`, `    const p = rd.pts[2];`]],
      'engine/generators.js': [[`  const wet = keepOutOfWater(out.entities || []);`, `  const wet = { moved: 0, removed: 0 };`]],
    }, []);
  }
  await joinAsGM(page, base);
  const r = (await mainEval(page, `
    const G = await import('/js/engine/generators.js'), W = await import('/js/engine/water.js');
    const per = {}, samples = [];
    let wetTotal = 0, tokens = 0, maps = 0;
    for (const t of G.MAP_TYPES) {
      for (const size of ['small', 'medium']) for (const seed of [1, 2]) {
        let m; try { m = G.generateMap(t.id, { size, seed }); } catch (e) { per[t.id + ' erro'] = String(e).slice(0, 120); continue; }
        maps++;
        const waters = (m.entities || []).filter(e => e.kind === 'water');
        for (const e of m.entities || []) {
          if (e.kind !== 'token' || !(e.npc || e.monster)) continue;
          tokens++;
          const [x, y, z] = e.position;
          for (const w of waters) {
            const i = W.waterInfo(w, x, z);
            if (i && i.edge > 0 && y < i.level - 0.02) {
              wetTotal++; per[t.id] = (per[t.id] || 0) + 1;
              if (samples.length < 6) samples.push({ type: t.id, size, seed, name: e.name, pos: e.position, level: i.level, edge: +i.edge.toFixed(2) });
              break;
            }
          }
        }
      }
    }
    return { maps, tokens, wetTotal, per, samples };`, 900000)).r;
  return { ...r, mode: process.env.BEFORE ? 'antes' : 'depois', pass: !!process.env.BEFORE || (r.wetTotal === 0 && r.maps > 0) };
};
