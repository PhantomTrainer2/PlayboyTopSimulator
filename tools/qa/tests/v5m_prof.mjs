// V5 pacote M — diagnóstico (informativo): perfil de CPU do cliente (CDP Profiler) durante um incêndio grande
// (mesma floresta do v5m_perf). Lista as funções com mais tempo próprio.
import { joinAsGM } from '../lib.mjs';
import { setup, ev, sleep } from './v5m_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta', hour: 15 });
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
    app.cameras.setMode('orbit'); app.engine.camera.position.set(8, 26, 58); app.cameras.controls.target.set(0, 0, 4); app.cameras.controls.update();
    return 1;`, 240000);
  await sleep(10000);
  await ev(page, `const app = window.vtt; for (const [x, z] of [[-20, -10], [10, 15], [25, -20], [-5, 25], [-30, 20]]) await app.wildfire.ignite(x, z, 5);
    const veg = Object.values(app.store.scene.entities).filter(e => /^tree|pack:bush/.test(e.primitive || '')).slice(0, 12).map(e => e.id); await app.destruction.ignite(veg, true); return 1;`);
  await sleep(20000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  await sleep(6000);
  const { profile } = await cdp.send('Profiler.stop');
  const self = new Map();
  const dt = profile.timeDeltas || [];
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const hits = new Map();
  (profile.samples || []).forEach((id, i) => hits.set(id, (hits.get(id) || 0) + (dt[i] || 0)));
  let total = 0;
  for (const [id, us] of hits) {
    const n = byId.get(id); const cf = n.callFrame;
    const key = `${cf.functionName || '(anon)'} ${String(cf.url).split('/').slice(-2).join('/')}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) || 0) + us); total += us;
  }
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, us]) => `${(us / 1000).toFixed(0)} ms ${(us / total * 100).toFixed(1)}% ${k}`);
  const st = await ev(page, `return { ...window.vtt.wildfire.debug(), burningProps: Object.values(window.vtt.store.scene.entities).filter(e => e.burn).length };`);
  return { totalMs: Math.round(total / 1000), st, top, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 5), pass: true };
};
