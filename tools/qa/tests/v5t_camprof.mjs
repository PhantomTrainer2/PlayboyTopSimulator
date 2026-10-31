// V5 pacote T1 — diagnóstico: perfil de CPU ao mover a câmera da vista de cima para a oblíqua (cidade média criada).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const r0 = (await mainEval(page, `const t = window.__t, st = t.app.store; await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false });
    const g = await t.gen('city', { size: 'medium', seed: 404, night: false, layout: 'radial' }); const b = g.map.scene.bounds; window.__b = b;
    const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; t.cam(cx, b.size * 0.9, cz + 1, cx, 0, cz); await t.sleep(8000); return { createMs: g.createMs };`, 900000)).r;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 }); await cdp.send('Profiler.start');
  const t0 = Date.now();
  const r1 = (await mainEval(page, `const t = window.__t, b = window.__b; const cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2, S = b.size;
    const R = t.app.engine.renderer, gl = R.getContext(); const before = new Set(R.info.programs); const n0 = R.info.programs.length;
    const slow = []; const og = gl.getProgramInfoLog.bind(gl); gl.getProgramInfoLog = p => { const q = performance.now(); const r = og(p); const d = performance.now() - q; if (d > 20) slow.push({ p, d }); return r; };
    t.cam(cx - S * 0.35, S * 0.35, cz + S * 0.35, cx, 0, cz); const q = performance.now(); await t.frames(5); const f5 = performance.now() - q; await t.sleep(3000);
    window.__slow = slow; window.__og = og; window.__before = before;
    const neu = R.info.programs.filter(p => !before.has(p));
    const map = new Map(R.info.programs.map(p => [p.program, p]));
    const owner = new Map();
    t.app.engine.scene.traverse(o => { for (const m of [].concat(o.material || [])) { const pr = m && R.properties.get(m)?.currentProgram; if (pr && !owner.has(pr)) { let id = null; for (let x = o; x && !id; x = x.parent) id = x.userData?.entityId; const e = id && t.app.store.entity(id); owner.set(pr, (e ? (e.kind === 'prop' ? e.primitive : e.kind) : o.type) + '/' + m.type + (o.isInstancedMesh ? '/inst' : '')); } } });
    return { f5: Math.round(f5), progs: [n0, R.info.programs.length], newProgs: neu.slice(0, 30).map(p => (owner.get(p) || '?') + ' ' + String(p.cacheKey).length), slow: slow.sort((a, b) => b.d - a.d).slice(0, 10).map(x => Math.round(x.d) + 'ms ' + (owner.get(map.get(x.p)) || map.get(x.p)?.name || '?')), lod: t.app.cityLod.stats };`, 300000)).r;
  const r2 = (await mainEval(page, `const t = window.__t, R = t.app.engine.renderer, gl = R.getContext(); gl.getProgramInfoLog = window.__og;
    const map = new Map(R.info.programs.map(p => [p.program, p]));
    const owner = new Map();
    t.app.engine.scene.traverse(o => { for (const m of [].concat(o.material || [])) { const pr = m && R.properties.get(m)?.currentProgram; if (pr && !owner.has(pr)) { let id = null; for (let x = o; x && !id; x = x.parent) id = x.userData?.entityId; const e = id && t.app.store.entity(id); owner.set(pr, (e ? (e.kind === 'prop' ? e.primitive : e.kind) : (o.name || o.type)) + '/' + m.type + '/' + (m.name || '') + (o.isInstancedMesh ? '/inst' : '') + '/' + Object.keys(m.defines || {}).join(',')); } } });
    return { slow: window.__slow.sort((a, b) => b.d - a.d).slice(0, 12).map(x => Math.round(x.d) + 'ms ' + (owner.get(map.get(x.p)) || (map.get(x.p)?.name) || '?') + ' key' + String(map.get(x.p)?.cacheKey || '').slice(0, 120)), newProgs: R.info.programs.filter(p => !window.__before.has(p)).length,
      diffs: (() => { const olds = [...window.__before]; const out = []; for (const p of R.info.programs.filter(p => !window.__before.has(p)).slice(0, 12)) { const nk = String(p.cacheKey).split(','); let best = null, bd = 1e9; for (const o of olds) { const ok = String(o.cacheKey).split(','); if (ok.length !== nk.length || ok[0] !== nk[0]) continue; let d = 0; for (let i = 0; i < nk.length; i++) if (ok[i] !== nk[i]) d++; if (d < bd) { bd = d; best = ok; } } if (!best) { out.push('sem par: ' + nk.slice(0, 6).join(',')); continue; } const dif = []; for (let i = 0; i < nk.length; i++) if (best[i] !== nk[i]) dif.push(i + ':' + best[i] + '→' + nk[i]); out.push(nk[0] + ' ' + dif.join(' ')); } return out; })() };`, 600000)).r;
  const ms = Date.now() - t0;
  const { profile } = await cdp.send('Profiler.stop');
  const byId = new Map(profile.nodes.map(n => [n.id, n])); const parent = new Map(); for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const self = new Map(); profile.samples.forEach((id, i) => self.set(id, (self.get(id) || 0) + (profile.timeDeltas[i] || 0)));
  const tot = new Map();
  for (const [id, us] of self) { const seen = new Set(); for (let p = id; p != null; p = parent.get(p)) { const f = byId.get(p).callFrame; const k = (f.functionName || '(anon)') + ' ' + String(f.url).split('/').pop() + ':' + f.lineNumber; if (seen.has(k)) continue; seen.add(k); tot.set(k, (tot.get(k) || 0) + us); } }
  const top = m => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => Math.round(v / 1000) + 'ms ' + (typeof k === 'number' ? (byId.get(k).callFrame.functionName + ' ' + String(byId.get(k).callFrame.url).split('/').pop() + ':' + byId.get(k).callFrame.lineNumber) : k));
  return { r0, r1, r2, ms, total: top(tot), pass: true, errors: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
