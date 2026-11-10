// V7 pacote U: quadras vazias do cyberpunk. Conta pisos por nome (praça da torre, mercado, calçada, parque) e
// construções por quadra (aproximado pela posição). Sem pass/fail: informativo.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  const r = await mainEval(page, `
    const { generateMap } = await import('/js/engine/generators.js');
    await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (e) {}
    globalThis.__v7uLots = []; const m = generateMap('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
    const E = m.entities, byName = {}, prims = {};
    for (const e of E) {
      const k = e.kind === 'prop' ? (e.name || e.primitive) : e.kind; byName[k] = (byName[k] || 0) + 1;
    }
    const top = Object.entries(byName).sort((a, b) => b[1] - a[1]).slice(0, 30);
    const towerPos = E.filter(e => /cyber-tower/.test(e.primitive || '') || e.name === 'Arranha-céu').map(e => [Math.round(e.position[0]), Math.round(e.position[2])]);
    const facPos = E.filter(e => e.primitive === 'cyber-facade').map(e => [Math.round(e.position[0]), Math.round(e.position[2])]);
    const plazas = E.filter(e => /Praça/.test(e.name || '')).map(e => [Math.round(e.position[0]), Math.round(e.position[2])]);
    const markets = E.filter(e => e.name === 'Pátio do mercado').map(e => [Math.round(e.position[0]), Math.round(e.position[2])]);
    const parks = E.filter(e => e.name === 'Pátio do estacionamento').length;
    const sidewalks = E.filter(e => e.name === 'Calçada').length;
    return { dbg: globalThis.__v7uLots, bounds: m.scene.bounds.size, top, towers: towerPos.length, facades: facPos.length, plazas: plazas.length, markets: markets.length, parkingLots: parks, sidewalks, towerPos: towerPos.slice(0, 60), plazaPos: plazas.slice(0, 60), facPos: facPos.slice(0, 60) };
  `, 300000);
  return r;
};
