// V5 pacote T1 — diagnóstico: perfil de CPU (CDP) enquanto a cidade é criada; lista as funções com mais tempo próprio
// e total (por arquivo:linha). TYPE/SIZE/SEED como no v5t_perf. PHASE=create (padrão) | load (recarrega a página).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPE = process.env.TYPE || 'city', SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  const PHASE = process.env.PHASE || 'create';
  let r;
  if (PHASE === 'load') {
    r = (await mainEval(page, `const t = window.__t; await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); return 1;`, 900000)).r;
    await page.waitForTimeout(3000);
    await cdp.send('Profiler.start');
    const t0 = Date.now();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.join-form', { timeout: 60000 }).catch(() => null);
    r = { reload: true };
    await page.waitForTimeout(1000);
    r.ms = Date.now() - t0;
  } else if (PHASE === 'steady') {
    r = (await mainEval(page, `const t = window.__t; const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); const b = g.map.scene.bounds; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx, b.size * 0.75, cz + b.size * 0.95, cx, 0, cz); await t.sleep(8000); return { n: g.n };`, 900000)).r;
    await cdp.send('Profiler.start');
    await page.waitForTimeout(6000);
  } else {
    await cdp.send('Profiler.start');
    r = (await mainEval(page, `const t = window.__t; const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED}, night: false }); return { createMs: g.createMs, worstFrame: g.worstFrame, longFrames: g.longFrames, n: g.n };`, 900000)).r;
  }
  const { profile } = await cdp.send('Profiler.stop');
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const self = new Map();
  const dt = profile.timeDeltas;
  const counts = new Map();
  profile.samples.forEach((id, i) => counts.set(id, (counts.get(id) || 0) + (dt[i] || 0)));
  for (const [id, us] of counts) {
    const n = byId.get(id);
    const f = n.callFrame;
    const k = `${f.functionName || '(anon)'} ${String(f.url).split('/js/').pop()}:${f.lineNumber + 1}`;
    self.set(k, (self.get(k) || 0) + us);
  }
  // tempo total (inclusivo) por função: soma dos descendentes
  const parent = new Map();
  for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const total = new Map();
  for (const [id, us] of counts) {
    const seenK = new Set();
    for (let p = id; p != null; p = parent.get(p)) {
      const f = byId.get(p).callFrame;
      const k = `${f.functionName || '(anon)'} ${String(f.url).split('/js/').pop()}:${f.lineNumber + 1}`;
      if (seenK.has(k)) continue;
      seenK.add(k);
      total.set(k, (total.get(k) || 0) + us);
    }
  }
  const top = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${Math.round(v / 1000)}ms ${k}`);
  return { r, self: top(self, 30), total: top(total, 45), pass: true, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
