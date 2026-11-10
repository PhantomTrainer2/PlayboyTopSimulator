// V7-P2 diagnóstico: perfil de CPU (CDP) só na janela em que o 1º carro (KIND) nasce e aparece.
// Lista as funções com mais tempo próprio e total (arquivo:linha). Mesma vila do v7p2_carTime.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await new Promise(r => setTimeout(r, 8000));
    return 1;`, 120000);
  const KIND = process.env.KIND || 'car';
  const make = KIND === 'car' ? `G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })` : `G.vehicleEntity('truck', [6, 0, -4], 0, {})`;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start');
  const r = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    const r = await st.createEntities([${make}]);
    const id = r.ids[0]; const t0 = performance.now();
    await new Promise(r => setTimeout(r, Number(process.env.WIN || 1500)));
    return { ms: Math.round(performance.now() - t0) };`, 150000)).r;
  const { profile } = await cdp.send('Profiler.stop');
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const dt = profile.timeDeltas, counts = new Map();
  profile.samples.forEach((id, i) => counts.set(id, (counts.get(id) || 0) + (dt[i] || 0)));
  const key = f => `${f.functionName || '(anon)'} ${String(f.url).split('/js/').pop()}:${f.lineNumber + 1}`;
  const self = new Map(), total = new Map();
  for (const [id, us] of counts) {
    const k0 = key(byId.get(id).callFrame); self.set(k0, (self.get(k0) || 0) + us);
    const seenK = new Set();
    for (let p = id; p != null; p = parent.get(p)) { const k = key(byId.get(p).callFrame); if (seenK.has(k)) continue; seenK.add(k); total.set(k, (total.get(k) || 0) + us); }
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${Math.round(v / 1000)}ms ${k}`);
  return { r, self: top(self, 30), total: top(total, 45) };
};
