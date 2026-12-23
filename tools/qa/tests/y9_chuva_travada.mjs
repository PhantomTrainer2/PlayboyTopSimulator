// V9 — chuva em cidade cheia: a conferência de teto (water/wetness.js) não pode travar o quadro, e a resposta tem de ser a mesma
// do raio contra TODOS os objetos. Antes: 500-700 ms a cada ~4,7 s no cyberpunk médio. Uso: node run.mjs <base> tests/y9_chuva_travada.mjs out/<pasta>
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const r = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
    await t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js');
    const { createScene } = await import('/js/shared/entities.js'), THREE = await import('three'), { WaterWorld } = await import('/js/water/world.js').catch(() => ({}));
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await wait(1500);
    const g = await t.gen('cyberpunk', { size: 'medium', seed: 4, night: false }), m = g.map, flat = {};
    for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false; flat.traffic = m.scene.traffic; flat.bounds = m.scene.bounds; flat['weather.type'] = 'rain'; flat['weather.intensity'] = 0.7;
    await st.updateScene(st.viewSceneId, flat);
    await app.socket.request('scene.activate', { id: st.viewSceneId }, 20000);
    await wait(40000);
    const longs = [], hook = []; let last = performance.now();
    const i = app.frameHooks.findIndex(f => /refreshLists/.test(String(f))), f0 = app.frameHooks[i];
    app.frameHooks[i] = (...a) => { const t0 = performance.now(); f0(...a); hook.push(performance.now() - t0); };
    const end = performance.now() + 30000;
    while (performance.now() < end) { await new Promise(r => requestAnimationFrame(r)); const n = performance.now(); longs.push(n - last); last = n; }
    app.frameHooks[i] = f0;
    const q = (l, p) => { const s = [...l].sort((a, b) => a - b); return +s[Math.floor((s.length - 1) * p)].toFixed(2); };
    // mesma resposta do raio completo (tokens parados há mais de um ciclo)
    const all = [...app.scenes.views.values()].filter(v => (v.e.kind === 'prop' || v.e.kind === 'model') && v.content).map(v => v.content);
    const rc = new THREE.Raycaster(), UP = new THREE.Vector3(0, 1, 0), diff = []; let n = 0, covered = 0, unknown = 0;
    for (const v of app.scenes.tokens()) {
      const s = v._wet, p = v.displayPos; if (!s || v.e.concealed) continue;
      if (s.roof === undefined) { unknown++; continue; }
      if (Math.abs(p.x - s.roofX) + Math.abs(p.z - s.roofZ) > 0.01) continue;
      const h = (v.e.size?.[1] ?? 1.7); let hit = false, same = false;
      for (const dy of [h]) { rc.set(new THREE.Vector3(p.x, p.y + (WaterWorld?.heightOf ? WaterWorld.heightOf(v.e) : dy) + 0.08, p.z), UP); rc.far = 30; hit = rc.intersectObjects(all, true).length > 0; }
      n++; if (hit) covered++; if (hit !== s.roof) diff.push({ v, name: v.e.name, role: v.e.npc?.role, p: p.toArray().map(x => +x.toFixed(2)), full: hit, got: s.roof });
      if (n % 5 === 0) await wait(0);
    }
    // diferença só vale como erro se o raio completo NÃO muda sozinho: a resposta guardada tem até 4 s, e coisas passam por cima (voadores)
    for (const d of diff) d.seen = new Set(), d.by = new Set();
    for (let k = 0; k < 40 && diff.length; k++) {
      for (const d of diff) { const p = d.v.displayPos; rc.set(new THREE.Vector3(p.x, p.y + WaterWorld.heightOf(d.v.e) + 0.08, p.z), UP); rc.far = 30; const x = rc.intersectObjects(all, true)[0]; d.seen.add(!!x); d.last = !!x; d.now = d.v._wet.roof;
        if (x) { let o = x.object; const v = [...app.scenes.views.values()].find(q => { for (let u = o; u; u = u.parent) if (u === q.content) return true; return false; }); d.by.add((v?.e.primitive || v?.e.name || '?') + '@' + x.distance.toFixed(1)); } }
      await wait(200);
    }
    for (const d of diff) { delete d.v; d.muda = d.seen.size > 1; d.seen = [...d.seen]; d.by = [...d.by].slice(0, 6); }
    const wrong = diff.filter(d => !d.muda && d.now !== d.last);
    return { errados: wrong.length, tokens: app.scenes.tokens().length, objetos: all.length, quadroMs: { p50: q(longs, 0.5), p99: q(longs, 0.99), max: q(longs, 1), acima200: longs.filter(x => x > 200).length }, ganchoMs: { p99: q(hook, 0.99), max: q(hook, 1) }, conferidos: n, comTeto: covered, semResposta: unknown, diferentes: diff.length, ex: diff.slice(0, 5) };
  `, 400000);
  const o = r.r || {}, pass = { ganchoNaoTrava: o.ganchoMs?.max < 40, semQuadroLongo: o.quadroMs?.acima200 === 0, conferiu: o.conferidos > 100 && o.comTeto > 0 && o.comTeto < o.conferidos && o.semResposta === 0, mesmaResposta: o.errados === 0 };
  return { erro: r.ok ? null : r.e, out: o, pass, PASS: !!r.ok && Object.values(pass).every(Boolean) };
};
