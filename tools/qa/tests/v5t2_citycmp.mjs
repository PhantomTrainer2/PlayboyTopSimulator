// Pacote T2 (V5, 67) — comparação no MESMO navegador/máquina: cidade grande moderna do T1 ('city') × cidade medieval
// grande ('medieval-city'): tempo de criação, pior quadro durante a criação e ms/quadro (alta) numa visão geral e
// numa visão baixa (rua). Cada mapa numa mesa nova (a medieval primeiro: o cache de shaders do navegador só ajudaria a outra). Informativo (a máquina é dividida com os testes de outros pacotes).
import { joinGMsys, mainEval, T2 } from './v5t2_lib.mjs';
const TYPES = (process.env.TYPES || 'medieval-city,city').split(',');

export default async function run({ page, base }) {
  const out = {};
  for (const type of TYPES) {
    // cada mapa numa mesa nova (página recarregada)
    await joinGMsys(page, base, 'dnd5e');
    await mainEval(page, T2);
    await mainEval(page, `await import('/js/build/city.js'); await __t2.quality('alta'); await __t2.sleep(1500); return 1;`);
    const g = await mainEval(page, `const r = await __t2.gen('${type}', { size: 'large', seed: 4, night: false, layout: '${type === 'medieval-city' ? 'round' : 'grid'}' }); const b = r.map.scene.bounds; window.__b = b; return { n: r.n, createMs: r.createMs, viewsMs: r.viewsMs, worst: r.worstFrame, long: r.longFrames, size: b.size };`, 900000);
    await page.waitForTimeout(8000);
    const m1 = await mainEval(page, `const b = window.__b, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; __t2.cam(cx, b.size * 0.45, cz + b.size * 0.5, cx, 0, cz); await __t2.sleep(3000); return await __t2.measure(150);`, 120000);
    const m2 = await mainEval(page, `const b = window.__b, cx = b.minX + b.size / 2, cz = b.minZ + b.size / 2; __t2.cam(cx + 4, 2.0, cz + b.size * 0.18, cx + 4, 2.0, cz - 10); await __t2.sleep(3000); return await __t2.measure(150);`, 120000);
    out[type] = { gen: g.ok ? g.r : g.e, geral: m1.ok ? m1.r : m1.e, baixa: m2.ok ? m2.r : m2.e };
  }
  return out;
}
