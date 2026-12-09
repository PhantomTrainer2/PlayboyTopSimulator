// V8 (W) — soma de triângulos por primitiva do mapa 'war-fortress' médio (diagnóstico de custo)
import { ev, setup, genScene } from './x5_jc_lib.mjs';
export default async ({ page, base }) => {
  await setup(page, base, process.env.Q || 'alta');
  await ev(page, `await import('/js/build/themeWar.js'); await import('/js/build/warMaps.js'); await import('/js/build/warFortress.js'); return 1;`, 90000);
  await genScene(page, process.env.TYPE || 'war-fortress', 'medium', 4);
  await page.waitForTimeout(8000);
  return await ev(page, `
    const sc = window.vtt.scenes, by = {};
    for (const v of sc.views.values()) { const k = v.e?.primitive || v.e?.kind; let t = 0, m = 0; v.root.traverse(o => { if (o.isMesh && o.visible) { const g = o.geometry; t += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1); m++; } }); const r = by[k] ||= { n: 0, tris: 0, meshes: 0 }; r.n++; r.tris += Math.round(t); r.meshes += m; }
    return Object.entries(by).sort((a, b) => b[1].tris - a[1].tris).slice(0, 14).map(([k, v]) => k + ' x' + v.n + ' tris=' + v.tris + ' meshes=' + v.meshes);`, 120000);
};
