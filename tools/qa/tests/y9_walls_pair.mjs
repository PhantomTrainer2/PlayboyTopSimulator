// V9 (1.1b) — custo PAREADO: a regra de hoje e a nova alternadas na mesma cena, mesma carga e mesma pose (hoje, nova, hoje, nova…), para a deriva da
// máquina (governor, relógio da placa) não contaminar. "hoje" é a regra antiga aplicada sobre o protótipo (listas pela regra do nome/posição).
// Reprova se a nova passar de TOL (10%) do tempo de quadro na média das poses. Env: MAPS=city,village PRESETS=alta,ultra N=40 REPS=3
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { ev, openMap, serve } from './y9_walls_lib.mjs';
import { FILES, SWAPS } from './y9_proto_swaps.mjs';
import { setPreset } from './y9_walls_cost.mjs';
const MAPS = (process.env.MAPS || 'city,village').split(','), PRESETS = (process.env.PRESETS || 'alta,ultra').split(','), N = Number(process.env.N || 40), REPS = Number(process.env.REPS || 3);
const GR = { media: [60, 85], alta: [80, 110], ultra: [100, 130] };
const HOOK = { 'mods/cityLod.js': [['  function isShell(v, g) {', '  function isShell(v, g) {\n    if (S.legacy) return false;'], ['  app.cityLod = {\n', '  app.cityLod = {\n    _S: S,\n']] };
const PAGE = (p) => `
  const Y = window.__y, app = window.vtt, st = app.store, T = window.__t, S = app.cityLod._S, B = st.scene.bounds || globalThis.__m.scene.bounds, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2, E = Object.values(st.scene.entities);
  for (let i = 0; i < 200 && S.dirty; i++) await T.sleep(50);
  // listas da regra de hoje (mods/cityLod.js do último commit, linhas 52-68)
  const old = new Map(); for (const g of S.groups.values()) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const e of E) if (e.kind === 'wall' && e.groupId === g.id && e.name === 'Parede externa') for (const q of [e.a, e.b]) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); } if (!Number.isFinite(x0)) { x0 = g.x0; x1 = g.x1; z0 = g.z0; z1 = g.z1; }
    const ins = (x, z, m) => x > x0 + m && x < x1 - m && z > z0 + m && z < z1 - m, ids = []; const doors = [];
    for (const e of E) { if (e.groupId !== g.id || e.roof || (e.lodKeep && e.kind !== 'door')) continue; if (e.kind === 'prop' || e.kind === 'light' || e.kind === 'emitter' || e.kind === 'note') { if (e.position && ins(e.position[0], e.position[2], 0.05)) ids.push(e.id); } else if (e.kind === 'wall') { if (e.name !== 'Parede externa') ids.push(e.id); } else if (e.kind === 'door') { const mx = (e.a[0] + e.b[0]) / 2, mz = (e.a[1] + e.b[1]) / 2; if (!e.lodKeep && ins(mx, mz, 0.4)) ids.push(e.id); else doors.push({ id: e.id, x: mx, y: (e.bottom || 0) + 1, z: mz, hidden: false }); } }
    old.set(g.id, { ids, doors }); }
  const cur = new Map([...S.groups.values()].map(g => [g.id, { ids: g.ids, walls: g.walls, floors: g.floors }])), curDoors = S.doors, oldDoors = [...old.values()].flatMap(o => o.doors);
  const showAll = () => { for (const v of app.scenes.views.values()) if (v._lodHidden) { if (v._lodDetached) { v._lodDetached = false; if (!v.root.parent) (v._lodParent || app.scenes.root).add(v.root); } else v.root.traverse(o => { if (o.userData._lodMask !== undefined) { o.layers.mask = o.userData._lodMask; delete o.userData._lodMask; } }); v._lodHidden = false; v._lodSleep = false; } for (const g of S.groups.values()) { g.key = null; g.hidden = false; g.wHid = false; g.fHid = false; } for (const l of [S.small, S.veh, curDoors, oldDoors]) for (const q of l) q.hidden = false; };
  const mode = async (k) => { showAll(); S.legacy = k === 'hoje'; for (const g of S.groups.values()) { const c = cur.get(g.id); g.ids = S.legacy ? old.get(g.id).ids : c.ids; g.walls = S.legacy ? [] : c.walls; g.floors = S.legacy ? [] : c.floors; } S.doors = S.legacy ? oldDoors : curDoors;
    S.fix = S.legacy ? { near: 26 / 1.1, inFar: 24 / 1.1, door: app.engine.camera.position.y > 40 ? 1 : 55, small: 100, veh: 137 } : {}; S.t = 1; await Y.settle(8); };
  const big = [...Y.G.values()].sort((a, b) => (b.f.maxX - b.f.minX) * (b.f.maxZ - b.f.minZ) - (a.f.maxX - a.f.minX) * (a.f.maxZ - a.f.minZ))[0];
  const P = { rua: () => Y.free(cx + B.size * 0.02, Y.groundY(cx + B.size * 0.02, cz + B.size * 0.36) + 1.7, cz + B.size * 0.36, 0), 'órbita45': () => Y.orbit(cx, 0, cz, 45, 0.35, 0.8), 'tática100': () => Y.orbit(cx, 0, cz, 100, 0.75, 0.8), perto: () => { const f = big.f; Y.orbit((f.minX + f.maxX) / 2, 1.5, (f.minZ + f.maxZ) / 2, Math.hypot(f.maxX - f.minX, f.maxZ - f.minZ) / 2 + 9, 0.3, 2.2); }, dentro: () => { const f = big.f; Y.free(f.minX + (f.maxX - f.minX) * 0.25, (f.bottom ?? 0) + 1.7, (f.minZ + f.maxZ) / 2 + 0.6, -Math.PI / 2); } };
  const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], out = {};
  for (const [k, f] of Object.entries(P)) { f(); const R = { hoje: [], nova: [] }, hid = {}; for (let r = 0; r < ${REPS}; r++) for (const m of r % 2 ? ['nova', 'hoje'] : ['hoje', 'nova']) { await mode(m); await T.sleep(700); R[m].push(await T.measure(${N})); hid[m] = [...app.scenes.views.values()].filter(v => v._lodHidden).length; }
    out[k] = Object.fromEntries(['hoje', 'nova'].map(m => [m, { f: med(R[m].map(q => q.frame)), cpu: med(R[m].map(q => q.cpu)), gpu: med(R[m].map(q => q.gpu ?? 0)), calls: med(R[m].map(q => q.calls)), hid: hid[m] }])); }
  await mode('nova'); return out;`;
export default async ({ page, base, outDir, msgs }) => {
  const res = {}; mkdirSync(path.resolve(outDir), { recursive: true });
  await serve(page, FILES, { ...SWAPS, ...HOOK });
  let join = true;
  for (const map of MAPS) {
    const R = res[map] = {};
    try {
      R.open = await openMap(page, base, map, { preset: PRESETS[0], join, extra: /hospital|mall/.test(map) ? { style: 'modern' } : {} }); join = false;
      for (const p of PRESETS) {
        await setPreset(page, p); const out = R[p] = await ev(page, PAGE(p), 600000);
        const sum = k => Object.values(out).reduce((a, q) => a + q[k].f, 0); R[p + '_delta%'] = +((sum('nova') / sum('hoje') - 1) * 100).toFixed(1);
        // grama: alcance de hoje × proposto, alternados, na rua e em órbita
        if (process.env.GRASS !== '0' && GR[p]) { const G = {}; for (const r of [GR[p][0], GR[p][1], GR[p][0], GR[p][1]]) { await setPreset(page, p, { grassRadius: r }); const m = await ev(page, `const Y = window.__y, T = window.__t, B = window.vtt.store.scene.bounds || globalThis.__m.scene.bounds, cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2, o = {}; for (const [k, f] of [['rua', () => Y.free(cx + B.size * 0.02, Y.groundY(cx + B.size * 0.02, cz + B.size * 0.36) + 1.7, cz + B.size * 0.36, 0)], ['órbita45', () => Y.orbit(cx, 0, cz, 45, 0.35, 0.8)]]) { f(); await Y.settle(8); await T.sleep(2500); const m = await T.measure(${N}); o[k] = { f: m.frame, cpu: m.cpu, gpu: m.gpu, calls: m.calls, mtri: +(m.tris / 1e6).toFixed(2) }; } return o;`, 120000); (G['r' + r] ||= []).push(m); } R[p + '_grama'] = G; }
        writeFileSync(path.join(outDir, 'y9_pair.json'), JSON.stringify(res, null, 1));
      }
    } catch (e) { R.error = String(e.stack || e).slice(0, 900); }
    writeFileSync(path.join(outDir, 'y9_pair.json'), JSON.stringify(res, null, 1));
  }
  const d = Object.entries(res).flatMap(([m, r]) => Object.entries(r).filter(([k]) => k.endsWith('_delta%')).map(([k, v]) => [m + ' ' + k, v]));
  return { pass: d.length > 0 && d.every(([, v]) => v <= Number(process.env.TOL || 10)) && !Object.values(res).some(r => r.error), delta: Object.fromEntries(d), errors: Object.values(res).map(r => r.error).filter(Boolean), msgs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
