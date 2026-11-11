// V7 (H2): A/B do 1º carro depois do pacote H. VAR = cur | preH | noStat | tokSweep | gfxSweep.
//  cur      = código atual (H)
//  preH     = sceneManager.js com as mudanças do H revertidas em memória (token dispara a varredura; sem _warmStatic)
//  noStat   = H sem as duas chamadas de _warmStatic (mantém a exclusão do token na varredura)
//  tokSweep = H, mas o token volta a disparar a varredura (só a linha _warmAt muda; _warmStatic fica)
//  gfxSweep = H + varredura de cena (_warmAt) também ao trocar gráficos (candidato de correção)
// Espera de assentamento (programas parados por 8 s) antes do 1º carro. Registra as varreduras (_warmShaders)
// em relação ao applyGraphics e a lista de programas novos do 1º carro (cacheKey resumido), para comparar.
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
const VAR = process.env.VAR || 'cur';
export const SWAPS = {
  preH: {
    'engine/sceneManager.js': [
      ['this.engine.on?.(\'graphics\', () => { if (this._tokTemplate) this._warmTokenTemplate(); this._warmStatic(); });', 'this.engine.on?.(\'graphics\', () => { if (this._tokTemplate) this._warmTokenTemplate(); });'],
      ['    this._warmTokenTemplate();\n    this._warmStatic();', '    this._warmTokenTemplate();'],
      ['if (e.kind !== \'prop\' && e.kind !== \'token\') this._warmAt = performance.now() + 900;', 'if (e.kind !== \'prop\') this._warmAt = performance.now() + 900;'],
    ],
  },
  noStat: {
    'engine/sceneManager.js': [
      ['this._warmTokenTemplate(); this._warmStatic(); });', 'this._warmTokenTemplate(); });'],
      ['    this._warmTokenTemplate();\n    this._warmStatic();', '    this._warmTokenTemplate();'],
    ],
  },
  tokSweep: {
    'engine/sceneManager.js': [
      ['if (e.kind !== \'prop\' && e.kind !== \'token\') this._warmAt = performance.now() + 900;', 'if (e.kind !== \'prop\') this._warmAt = performance.now() + 900;'],
    ],
  },
  gfxSweep: {
    'engine/sceneManager.js': [
      ['this._warmTokenTemplate(); this._warmStatic(); });', 'this._warmTokenTemplate(); this._warmStatic(); this._warmAt = performance.now() + 900; });'],
    ],
  },
};
export default async ({ page, base }) => {
  await routeSwap(page, SWAPS[VAR] || {});
  await joinAsGM(page, base);
  const setup = (await mainEval(page, `
    const app = window.vtt, st = app.store;
    window.__sw = []; window.__gfx = null;
    const sm = app.scenes, orig = sm._warmShaders.bind(sm);
    sm._warmShaders = () => { window.__sw.push(Math.round(performance.now())); return orig(); };
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('village', { size: 'small', seed: 7 });
    const tVil = Math.round(performance.now());
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    ${process.env.Q ? `const R = await import('/js/engine/renderer.js'); window.__gfx = Math.round(performance.now()); app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    let last = -1, still = 0; const t1 = performance.now();
    while (still < 8 && performance.now() - t1 < 120000) { await new Promise(r => setTimeout(r, 1000)); const n = app.engine.renderer.info.programs.length; still = n === last ? still + 1 : 0; last = n; }
    return { programs: last, settleS: Math.round((performance.now() - t1) / 1000), tVil, gfx: window.__gfx, sweeps: window.__sw.slice(-12), now: Math.round(performance.now()) };`, 150000)).r;
  const spawn = (label, make, dump) => mainEval(page, `
    const app = window.vtt, st = app.store;
    const G = await import('/js/engine/generators.js');
    const P0 = app.engine.renderer.info.programs;
    const before0 = new Set(P0);
    const p0 = P0.length;
    const ts = []; let last = performance.now(), stop = false;
    const loop = () => { const n = performance.now(); ts.push(n - last); last = n; if (!stop) requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    await new Promise(r => setTimeout(r, 1000));
    const before = ts.length;
    const t0 = performance.now();
    const r = await st.createEntities([${make}]);
    const id = r.ids[0];
    let visibleAt = null;
    for (let i = 0; i < 80 && visibleAt == null; i++) { await new Promise(r => setTimeout(r, 100)); const v = app.scenes.view(id); if (v && v.root.visible && (v.content || v.root.children.length)) visibleAt = Math.round(performance.now() - t0); }
    await new Promise(r => setTimeout(r, 2500));
    stop = true;
    const pre = ts.slice(2, before), post = ts.slice(before);
    const mx = a => Math.round(Math.max(...a));
    const fresh = app.engine.renderer.info.programs.filter(p => !before0.has(p));
    return { label: ${JSON.stringify(label)}, preMax: mx(pre), postMax: mx(post), slow: post.filter(x => x > 100).length, newPrograms: app.engine.renderer.info.programs.length - p0, visibleAt${dump ? ', fresh: fresh.map(p => String(p.cacheKey || p.name || "").slice(0, 160))' : ''} };`, 90000).then(r => r.ok ? r.r : r);
  const out = { var: VAR, setup };
  out.car1 = await spawn('1º carro', `G.vehicleEntity('sedan', [3, 0, 3], 0.4, { color: '#c03030' })`, true);
  out.car2 = await spawn('2º carro', `G.vehicleEntity('sedan', [-3, 0, 3], 0.4, { color: '#3030c0' })`, false);
  out.truck = await spawn('caminhão', `G.vehicleEntity('truck', [6, 0, -4], 0, {})`, false);
  return out;
};
