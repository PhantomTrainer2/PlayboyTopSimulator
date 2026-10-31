// V5 pacote M — custo do relógio do fogo no SERVIDOR durante um incêndio grande (floresta gerada + 300 arbustos e
// 150 árvores): amostra wildfire.state (tickMs = ms do relógio de 1 s; prof = etapas) a cada 2 s.
import { joinAsGM } from '../lib.mjs';
import { setup, ev, sleep } from './v5m_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await setup(page, { Q: 'baixa' in {} ? 'baixa' : 'media', hour: 15 });
  await ev(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const m = generateMap('forest', { size: 'large', seed: 4 });
    let s = 12345; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const extra = [];
    for (let i = 0; i < 300; i++) extra.push(createEntity('prop', { name: 'Arbusto', primitive: 'pack:bush', collider: 'none', params: {}, position: [r() * 84 - 42, 0, r() * 84 - 42], rotation: [0, r() * 6.28, 0], noCompanions: true }));
    for (let i = 0; i < 150; i++) { const sp = ['pine', 'oak', 'pine', 'birch'][i % 4]; extra.push(createEntity('prop', { name: 'Árvore', primitive: 'tree', collider: 'none', surface: 'grass', params: { species: sp, height: 8, seed: 1 + i, wind: 0.6, season: '' }, position: [r() * 84 - 42, 0, r() * 84 - 42], rotation: [0, 0, 0], noCompanions: true })); }
    const all = m.entities.concat(extra);
    for (let i = 0; i < all.length; i += 100) { await st.createEntities(all.slice(i, i + 100)); await new Promise(r => setTimeout(r, 400)); }
    await st.updateScene(st.viewSceneId, { weather: { ...(m.scene.weather || {}), type: 'none', intensity: 0, layers: [], wind: [0.6, -0.9] } });
    return 1;`, 240000);
  await sleep(5000);
  await ev(page, `const app = window.vtt; for (const [x, z] of [[-20, -10], [10, 15], [25, -20], [-5, 25], [-30, 20]]) await app.wildfire.ignite(x, z, 5);
    const veg = Object.values(app.store.scene.entities).filter(e => /^tree|pack:bush/.test(e.primitive || '')).slice(0, 12).map(e => e.id); await app.destruction.ignite(veg, true); return 1;`);
  const samples = [];
  for (let k = 0; k < 16; k++) {
    await sleep(2000);
    samples.push(await ev(page, `const s = await window.vtt.wildfire.state(); return { burning: s.burning, burnt: s.burnt, tickMs: s.tickMs, prof: s.prof };`));
  }
  const ticks = samples.map(s => s.tickMs).filter(x => x != null).sort((a, b) => a - b);
  return { samples, tickP50: ticks[ticks.length >> 1], tickMax: ticks[ticks.length - 1], errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10), pass: true };
};
