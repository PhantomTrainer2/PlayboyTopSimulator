// Diagnóstico: quais objetos/materiais do 1º token real geraram programas novos (depois do token-modelo).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  return (await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer;
    ${process.env.Q ? `const RR = await import('/js/engine/renderer.js'); app.engine.applyGraphics({ ...app.engine.settings, ...RR.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} });` : ''}
    await new Promise(r => setTimeout(r, 12000));
    const keys0 = new Set(R.info.programs.map(p => p.cacheKey));
    const { createEntity } = await import('/js/shared/entities.js');
    const res = await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 4000));
    const fresh = new Set(R.info.programs.filter(p => !keys0.has(p.cacheKey)).map(p => p.cacheKey));
    const v = app.scenes.view(res.ids[0]);
    const hits = [];
    const path = o => { const a = []; for (let x = o; x && x !== v.root; x = x.parent) a.push(x.name || x.type); return a.reverse().join('/'); };
    v.root.traverse(o => {
      for (const m of [].concat(o.material || [])) {
        if (!m) continue;
        const pr = R.properties.get(m);
        const keys = [];
        for (const k of ['currentProgram']) if (pr?.[k]?.cacheKey && fresh.has(pr[k].cacheKey)) keys.push('main');
        if (pr?.programs) for (const [, prog] of pr.programs) if (fresh.has(prog.cacheKey)) keys.push('variant');
        hits.push({ obj: path(o), type: o.type, mat: m.type + (m.name ? ':' + m.name : ''), fresh: keys.length, visible: o.visible });
      }
    });
    const t = app.scenes._tokTemplate; const tmpl = [];
    t?.root.traverse(o => { for (const m of [].concat(o.material || [])) if (m) tmpl.push(path.call(null, o).replace(/^/, '') + ' ' + m.type); });
    const all = R.info.programs.map(p => p.cacheKey);
    const diffs = [];
    for (const fk of fresh) {
      const f = fk.split(','); let best = null, bd = 1e9;
      for (const ok of keys0) { const o = ok.split(','); if (o[0] !== f[0] || o.length !== f.length) continue; let d = 0; const idx = []; for (let i = 0; i < f.length; i++) if (f[i] !== o[i]) { d++; idx.push(i + ':' + o[i] + '->' + f[i]); } if (d < bd) { bd = d; best = idx; } }
      diffs.push(f[0] + ' ' + (best ? best.slice(0, 8).join(' ') : 'sem par'));
    }
    const freshList = R.info.programs.filter(p => fresh.has(p.cacheKey)).map(p => (p.name || '?') + ' | ' + p.cacheKey.slice(0, 140));
    return { diffs, freshList, freshTotal: fresh.size, hits: hits.filter(h => h.fresh), allParts: hits.map(h => h.obj + ' ' + h.mat + (h.visible ? '' : ' (oculto)')), templateParts: tmpl };`, 90000)).r;
};
