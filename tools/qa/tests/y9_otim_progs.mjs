// V9 (otimização): cópia de y9_walls_progs com OCC_OFF=1 (recorte por oclusão desligado) para comparar programas novos com e sem o recorte.
// V9 (1.1) — 0 programas de shader novos durante o jogo com a regra nova (parede/piso nunca saem; portas, objetos e carros em alcance maior; grama e árvores mais longe).
// Abre o mapa, instala o diagnóstico (x5_diag_progs_lib), marca e percorre poses (rua, órbitas de 30 a 300 m, perto de prédios, dentro). Passa com 0 programas novos no total.
// Env: MAPS=village,city PRESET=ultra SIZE=medium SEED=1
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { ev, openMap } from './y9_walls_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
const MAPS = (process.env.MAPS || 'village,city').split(','), PRESET = process.env.PRESET || 'ultra', SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 1);
const TOUR = `
  const Y = window.__y, app = window.vtt, st = app.store, T = window.__t, B = st.scene.bounds || globalThis.__m.scene.bounds, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
  const gs = [...Y.G.values()].sort((a, b) => (b.f.maxX - b.f.minX) * (b.f.maxZ - b.f.minZ) - (a.f.maxX - a.f.minX) * (a.f.maxZ - a.f.minZ)).slice(0, 4);
  let n = 0;
  for (const r of [30, 60, 100, 160, 250, 320]) for (const az of [0.3, 1.9, 3.5, 5.1]) for (const el of [0.2, 0.6, 1.1]) { Y.orbit(cx, 0, cz, r, el, az); await Y.settle(3); n++; }
  for (const g of gs) {
    const x = (g.f.minX + g.f.maxX) / 2, z = (g.f.minZ + g.f.maxZ) / 2, rad = Math.max(g.f.maxX - g.f.minX, g.f.maxZ - g.f.minZ);
    for (const r of [rad * 0.8 + 6, rad + 25, rad + 70]) for (let a = 0; a < 6; a++) { Y.orbit(x, 1.5, z, r, 0.25 + 0.15 * (a % 3), a * 1.05); await Y.settle(3); n++; }
    for (const d of [4, 14, 40, 90, 150]) for (let a = 0; a < 4; a++) { const az = a * 1.57 + 0.4; Y.free(x + Math.sin(az) * (rad / 2 + d), Y.groundY(x, z) + 1.7, z + Math.cos(az) * (rad / 2 + d), az + Math.PI); await Y.settle(3); n++; }
    Y.free(x, Y.groundY(x, z) + 1.7, z, 0.5); await Y.settle(4); n++;
    Y.free(x + 1, Y.groundY(x, z) + 1.7, z + 1, 2.5); await Y.settle(4); n++;
  }
  await T.sleep(1500);
  return n;`;
export default async ({ page, base, outDir, msgs }) => {
  const res = { preset: PRESET, maps: {} }; mkdirSync(path.resolve(outDir), { recursive: true });
  let join = true;
  for (const type of MAPS) {
    try {
      const open = await openMap(page, base, type, { size: SIZE, seed: SEED, preset: PRESET, join, extra: /hospital|mall/.test(type) ? { style: 'modern' } : {} }); join = false;
      await ev(page, PD + '; return 1;', 60000);
      if (process.env.OCC_OFF === '1') await ev(page, 'window.vtt.occlusion.off = true; return 1;'); // V9 otim: controle com o recorte desligado
      const m0 = await ev(page, `return window.__pd.mark('tour');`, 30000);
      const poses = await ev(page, TOUR, 900000);
      const rep = await ev(page, `return window.__pd.report('tour', { full: true });`, 60000);
      res.maps[type] = { open: { programs: open.programs, stuckWarm: open.stuckWarm }, poses, before: rep.before, after: rep.after, byVia: rep.byVia, fresh: (rep.fresh || []).map(f => ({ name: f.name, via: f.via, users: f.users, closestDiff: f.closestDiff })) };
    } catch (e) { res.maps[type] = { error: String(e.stack || e).slice(0, 900) }; join = true; }
    writeFileSync(path.join(outDir, `y9_progs_${PRESET}.json`), JSON.stringify(res, null, 1));
  }
  res.pass = Object.values(res.maps).every(m => !m.error && m.after === m.before) && !msgs.some(m => /pageerror/.test(m));
  return { pass: res.pass, preset: PRESET, maps: Object.fromEntries(Object.entries(res.maps).map(([k, m]) => [k, m.error ? { error: m.error } : { poses: m.poses, before: m.before, after: m.after, byVia: m.byVia }])) };
};
