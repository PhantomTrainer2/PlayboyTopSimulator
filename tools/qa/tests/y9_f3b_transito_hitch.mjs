// V9 (3.2f) — travadas com o trânsito andando (cyberpunk médio): quadros longos e programas de shader novos em 40 s com o
// trânsito ligado, depois de desligar e religar. Serve para achar quem compila ou trava (TYPE=city para a cidade moderna;
// `born[].who` = objeto cujo desenho ou aquecimento criou o programa; `inFrame` = criado dentro do desenho do jogo).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const r = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
    await t.quality('alta'); await import('/js/build/themes.js'); await import('/js/build/themeCity.js');
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await wait(1500);
    const g = await t.gen('${process.env.TYPE || 'cyberpunk'}', { size: 'medium', seed: 4, night: false }), m = g.map, flat = {};
    for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false; flat.traffic = m.scene.traffic; flat.bounds = m.scene.bounds;
    await st.updateScene(st.viewSceneId, flat);
    await app.socket.request('scene.activate', { id: st.viewSceneId }, 20000);
    await wait(40000);
    const R = app.engine.renderer;
    // quem gasta o quadro longo: cada gancho de quadro cronometrado, e quem usa um programa novo
    const slow = {};
    app.frameHooks.forEach((fn, i) => { app.frameHooks[i] = function (...a) { const t = performance.now(); try { return fn.apply(this, a); } finally { const d = performance.now() - t; if (d > 60) { const k = String(fn).replace(/\s+/g, ' ').slice(0, 90); slow[k] = Math.max(slow[k] || 0, Math.round(d)); } } }; });
    const owner = key => { const out = new Set(); app.engine.scene.traverse(o => { for (const m of [].concat(o.material || [])) { if (R.properties.get(m).currentProgram?.cacheKey === key || [...(R.properties.get(m).programs?.keys?.() || [])].includes(key)) out.add((o.name || o.type) + '<' + (o.parent?.name || o.parent?.type) + ' ' + m.type + (o.isInstancedMesh ? ' inst' : '')); } }); return [...out].slice(0, 4); };
    // programa que nasce DENTRO do render do jogo (compilado em quadro) × fora dele (aquecimento assíncrono)
    const inFrame = [];
    const P = app.engine.postfx, o0 = P.render;
    P.render = function (...a) { const have = new Set(R.info.programs.map(p => p.cacheKey)); try { return o0.apply(this, a); } finally { for (const p of R.info.programs) if (!have.has(p.cacheKey)) inFrame.push({ at: Math.round(performance.now()), key: p.cacheKey.slice(0, 90) }); } };
    const who = new Map(), names = o => { const out = []; for (let q = o; q && out.length < 4; q = q.parent) out.push(q.name || q.type); return out.join('<'); };
    for (const fn of ['compile', 'compileAsync', 'renderBufferDirect']) {
      const orig = R[fn];
      R[fn] = function (...a) {
        const have = R.info.programs.length, ret = orig.apply(this, a);
        for (let i = have; i < R.info.programs.length; i++) { const obj = fn === 'renderBufferDirect' ? a[4] : a[0]; who.set(R.info.programs[i].cacheKey, fn + ' ' + names(obj) + (fn === 'renderBufferDirect' ? ' ' + a[3].type : '') + (obj?.isInstancedMesh ? ' inst' : '') + (obj?.isSkinnedMesh ? ' skin' : '')); }
        return ret;
      };
    }
    const run = async (label, ms) => {
      const have = new Set(R.info.programs.map(p => p.cacheKey)), longs = [], born = [];
      let last = performance.now(), on = true; const t0 = last;
      const fl = () => {
        const n = performance.now(), d = n - last; last = n;
        const fresh = R.info.programs.filter(p => !have.has(p.cacheKey));
        for (const p of fresh) { have.add(p.cacheKey); born.push({ at: Math.round(n - t0), name: p.name, full: p.cacheKey }); }
        if (d > 250) longs.push({ at: Math.round(n - t0), ms: Math.round(d), born: fresh.length });
        if (on) requestAnimationFrame(fl);
      };
      const f0 = inFrame.length;
      requestAnimationFrame(fl); await wait(ms); on = false;
      return { label, longs: longs.slice(0, 8).map(l => l.ms), nLong: longs.length, born: born.slice(0, 10).map(b => ({ at: b.at, who: who.get(b.full) || owner(b.full) })), nBorn: born.length, inFrame: inFrame.slice(f0).map(x => x.key.slice(0, 60)) };
    };
    const out = [];
    out.push(await run('ligado', 30000));
    await app.socket.request('room.settings', { changes: { 'traffic.on': false } });
    out.push(await run('desligado', 20000));
    await app.socket.request('room.settings', { changes: { 'traffic.on': true } });
    out.push(await run('religado', 30000));
    const grp = app.engine.scene.getObjectByName('trafego-cyber');
    out.push({ flyRows: app.trafficCyber.rows.filter(([, q]) => q.fly).length, flyMeshes: grp?.children.length ?? null, sigs: app.trafficLights.stats, slow });
    return out;`, 600000);
  return { out: r.r, scriptError: r.ok ? undefined : r.e, pass: !!r.ok };
};
