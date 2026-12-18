// V9 (otimização) — de onde vem o custo do recorte real (app.occlusion) por quadro: lista de paredes, lista de pisos/telhados, rasterização
// e testes por malha. 60 quadros com câmera parada (buffer reaproveitado) e 60 com refazer todo quadro. Env: MAPS=city,mall POSES=perto,orbita45 ; GPU=1
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { ev, openMap, setPreset, O_HELPERS } from './y9_otim_lib.mjs';
const MAPS = (process.env.MAPS || 'city,mall').split(','), POSES = (process.env.POSES || 'perto,orbita45').split(',');
const PROF = `
  const app = window.vtt, E = app.engine, occ = app.occlusion, S = E.settings;
  S.occlusion = true; occ.off = false;
  const T = { prep: 0, walls: 0, slabs: 0 };
  const wrap = (name, key) => { const f = occ[name]; occ[name] = function (...a) { const t0 = performance.now(); try { return f.apply(this, a); } finally { T[key] += performance.now() - t0; } }; return () => { occ[name] = f; }; };
  const un = [wrap('_prepare', 'prep'), wrap('_gatherWalls', 'walls'), wrap('_gatherSlabs', 'slabs')];
  const run = force => { for (const k in T) T[k] = 0; occ.resetStats(); occ.timing = true; for (let i = 0; i < 60; i++) { if (force) occ._cam = null; E._loop(); } occ.timing = false; const s = occ.stats, n = Math.max(1, s.quadros);
    return { quadros: s.quadros, reaproveitados: s.reaproveitados, prepararMs: +(T.prep / n).toFixed(2), paredesMs: +(T.walls / n).toFixed(2), pisosMs: +(T.slabs / n).toFixed(2), restoMs: +((T.prep - T.walls - T.slabs) / n).toFixed(2), testesMs: +(s.testMs / n).toFixed(2), poligonos: s.oclusores, px: s.px, paredesNaLista: occ._wallList?.length, paredesDesenhadas: occ._draw.length, pisosNaLista: occ._slabList?.length, testadas: Math.round(s.testadas / n), cacheadas: Math.round(s.cacheadas / n), recortadas: Math.round(s.recortadas / n) }; };
  run(false); const out = { parado: run(false), movendo: run(true) }; un.forEach(f => f()); return out;`;
export default async ({ page, base, outDir, msgs }) => {
  const res = {}, file = path.join(path.resolve(outDir), 'occ_prof2.json'); mkdirSync(path.dirname(file), { recursive: true });
  let first = true;
  for (const map of MAPS) {
    const R = res[map] = {};
    try {
      R.open = (await openMap(page, base, map, { preset: 'alta', join: first, extra: /hospital|mall/.test(map) ? { style: 'modern' } : {} })).n; first = false;
      await ev(page, O_HELPERS + ' return 1;'); await setPreset(page, 'alta');
      for (const p of POSES) { await ev(page, `await window.__o.pose('${p}'); return 1;`, 60000); R[p] = await ev(page, PROF, 300000); writeFileSync(file, JSON.stringify(res, null, 1)); }
    } catch (e) { R.error = String(e.stack || e).slice(0, 600); }
    writeFileSync(file, JSON.stringify(res, null, 1));
  }
  return { ok: !Object.values(res).some(r => r.error), res };
};
