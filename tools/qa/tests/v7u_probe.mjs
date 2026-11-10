// V7 pacote U: histograma do mapa cyberpunk (primitivas de prop, luzes, emissores) para achar o que pesa.
// TYPE=cyberpunk SIZE=large SEED=4 node run.mjs http://localhost:3377 tests/v7u_probe.mjs out/v7u
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'cyberpunk', SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  const r = await mainEval(page, `
    const { generateMap } = await import('/js/engine/generators.js');
    await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (e) {}
    const m = generateMap('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const E = m.entities, prim = {}, light = {}, kinds = {};
    for (const e of E) {
      kinds[e.kind] = (kinds[e.kind] || 0) + 1;
      if (e.kind === 'prop') prim[e.primitive] = (prim[e.primitive] || 0) + 1;
      if (e.kind === 'light') { const k = (e.name || '?') + (e.castShadow ? ' [sombra]' : ''); light[k] = (light[k] || 0) + 1; }
    }
    const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 25);
    return { n: E.length, kinds, props: top(prim), lights: top(light), bounds: m.scene.bounds.size, towers: E.filter(e => /cyber-tower/.test(e.primitive || '')).length, towerNames: E.filter(e => /cyber-tower/.test(e.primitive || '')).slice(0, 3).map(e => [e.position, e.params]) };
  `, 300000);
  return r;
};
