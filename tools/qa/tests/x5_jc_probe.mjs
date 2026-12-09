// V8 (J-C) — sonda do bloom do cyberpunk: lista, por tipo de material emissivo/HDR da cena, luminância linear × intensidade,
// e tira fotos com limiar/força diferentes (via environment.bloomThreshold/bloomStrength, sem recarregar).
// Env: SIZE=medium SEED=3 THRS=0.85,1.6,2.2,2.6 STRS=0.32 Q=alta
import { setup, genScene, ev, cam, whiteFrac } from './x5_jc_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3), Q = process.env.Q || 'alta';
  const out = { SIZE, SEED, Q, shots: [] };
  await setup(page, base, Q);
  const g = await genScene(page, 'cyberpunk', SIZE, SEED);
  out.gen = { n: g.n, createMs: g.createMs, bounds: g.bounds };
  await ev(page, `await window.__t.sleep(2500); return 1;`);
  out.mats = await ev(page, `
    const THREE = await import('three');
    const app = window.vtt, seen = new Map(), lum = c => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    app.engine.scene.traverse(o => {
      if (!o.isMesh && !o.isInstancedMesh && !o.isPoints) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (!m || seen.has(m.uuid)) continue;
        let v = 0, kind = '';
        if (m.isMeshBasicMaterial) { v = lum(m.color) * (m.vertexColors ? 0.5 : 1); kind = 'basic' + (m.vertexColors ? '-vc' : '') + (m.map ? '-map' : ''); if (m.blending === 2) kind += '-add'; }
        else if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) { v = lum(m.emissive) * (m.emissiveIntensity ?? 1); kind = 'std' + (m.emissiveMap ? '-emimap' : ''); }
        else continue;
        if (v < 0.15) continue;
        seen.set(m.uuid, { v: +v.toFixed(2), kind, obj: (o.parent?.name || o.name || o.type).slice(0, 24), col: (m.emissive || m.color).getHexString(), ei: m.emissiveIntensity ?? null });
      }
    });
    const arr = [...seen.values()].sort((a, b) => b.v - a.v);
    const hist = { '<0.5': 0, '0.5-0.85': 0, '0.85-1.6': 0, '1.6-2.2': 0, '2.2-2.6': 0, '>2.6': 0 };
    for (const a of arr) hist[a.v < 0.5 ? '<0.5' : a.v < 0.85 ? '0.5-0.85' : a.v < 1.6 ? '0.85-1.6' : a.v < 2.2 ? '1.6-2.2' : a.v < 2.6 ? '2.2-2.6' : '>2.6']++;
    return { n: arr.length, hist, top: arr.slice(0, 60) };`);
  const B = g.bounds, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2, S = B.size;
  const views = { sky: [[cx + S * 0.18, 30, cz + S * 0.22], [cx, 40, cz - S * 0.1]], street: [[cx + 4, 2.6, cz + 30], [cx, 9, cz - 10]] };
  const thrs = (process.env.THRS || '0.85,1.6,2.2,2.6').split(',').map(Number), strs = (process.env.STRS || '0.32').split(',').map(Number);
  out.runs = [];
  for (const [vn, [p, t]] of Object.entries(views)) {
    await cam(page, p, t, 2500);
    for (const th of thrs) for (const st of strs) {
      await ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, { 'environment.bloomThreshold': ${th}, 'environment.bloomStrength': ${st} }); await window.__t.frames(20); return 1;`);
      const buf = await page.screenshot({ timeout: 150000 });
      const f = `${outDir}/probe_${vn}_t${th}_s${st}.png`;
      (await import('node:fs')).writeFileSync(f, buf);
      out.runs.push({ view: vn, th, st, ...(await whiteFrac(page, buf, [0, 0, 1, 1])) });
    }
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return out;
};
