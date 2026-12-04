// V8 (V1) — triângulos por camada da flora (instâncias × índices/3) e GPU por vista.
import { joinAsGM } from '../lib.mjs';
import { ev, setup, genMap, routeOrigV1 } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await routeOrigV1(page); await joinAsGM(page, base); await setup(page, { Q: process.env.Q || 'alta' });
  const out = {}; out.gen = await genMap(page, process.env.MAP || 'village', 7); out.wait = await settleWarm(page, 60000);
  out.layers = await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; const r = {}; let T = 0; for (const L of tv.flora.layers) { let n = 0; const A = L.off.array; for (let i = 0; i < L.hwm * 32; i++) if (A[i * 4] > -9e8) n++; const idx = L.geo.index.count / 3; r[L.name] = { inst: n, trisPer: idx, verts: L.geo.attributes.position.count, tris: Math.round(n * idx) }; T += n * idx; } r.total = T; return r;`);
  return out;
};
