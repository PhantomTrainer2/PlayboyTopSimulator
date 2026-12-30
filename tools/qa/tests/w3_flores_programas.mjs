// W3 (geradores, 3b) — quais programas de shader novos aparecem com o campo de flores (Q=ultra e padrão).
// Etapas: linha de base → 1º campo (programas novos = os que vêm com o campo) → 2º campo idêntico (se não cria nenhum
// programa, os do 1º eram o primeiro uso do material vcol(0.9,0) deste campo, e não de cada campo) → lista com cacheKey.
// Também confere se o material do campo tem vertexColors e se algum programa de base já usa vertexColors.
// Q=ultra node run.mjs http://localhost:3890 tests/w3_flores_programas.mjs out/w3_flores_programas_ultra
import { mainEval, joinAsGM } from '../lib.mjs';

const HELP = `
  const app = window.vtt, st = app.store, R = app.engine.renderer;
  const { createEntity } = await import('/js/shared/entities.js');
  const frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(() => r())); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const settle = async () => { let last = -1, same = 0; for (let i = 0; i < 600 && same < 15; i++) { await frames(1); const p = R.info.programs.length; same = p === last ? same + 1 : 0; last = p; } return last; };
  const progs = () => R.info.programs.map(p => ({ key: String(p.cacheKey || p.name || '?'), name: p.name || '?', n: p.usedTimes ?? null }));
  const short = s => s.slice(0, 260);
  const meshesOf = () => { const o = []; app.engine.scene.traverse(x => { if (x.isMesh && x.name === 'flowerFieldBare') o.push(x); }); return o; };
  const waitMesh = async (id, n = 300) => { for (let i = 0; i < n; i++) { if (meshesOf().some(m => m.userData.entityId === id)) break; await frames(3); } await frames(4); };
  const newOf = (before, after) => { const set = new Set(before.map(p => p.key)); return after.filter(p => !set.has(p.key)); };
  const spec = (k) => ({ shape: 'rect', w: 10, d: 6, density: 3, palette: 'rosa', seed: 30 + k, dx: -12 + 12 * k, dz: 20 });
`;

export default async ({ page, base }) => {
  const roomId = await joinAsGM(page, base);
  const ev = async (code, t = 240000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = { quality: process.env.Q || 'normal' };

  out.base = await ev(HELP + `
    await frames(3); await settle(); await sleep(8000); await settle();
    const P = progs();
    const vcolBase = P.filter(p => /vertexColors|vertexcolors|vcol/i.test(p.key)).length;
    const cam = app.engine.camera; const dir = cam.getWorldDirection(new (await import('three')).Vector3());
    const t = dir.y < -0.05 ? Math.min(20, -cam.position.y / dir.y) : 18;
    window.__ffp = { cx: cam.position.x + dir.x * t, cz: cam.position.z + dir.z * t };
    return { programs: P.length, vcolBase, sample: P.slice(0, 3).map(p => short(p.key)) };
  `);

  out.one = await ev(HELP + `
    const before = progs();
    const { cx, cz } = window.__ffp;
    const s = spec(0);
    const e = createEntity('prop', { name: 'Campo (prog)', primitive: 'flowerfield', params: { shape: s.shape, w: s.w, d: s.d, density: s.density, palette: s.palette, seed: s.seed }, position: [cx + s.dx, 0, cz + s.dz], collider: 'none', castShadow: false, receiveShadow: true, surface: 'grass', noCompanions: true });
    await st.createEntities([e]);
    await waitMesh(e.id);
    await settle(); await sleep(2000); await settle();
    const after = progs();
    const m = meshesOf().find(x => x.userData.entityId === e.id);
    const vc = m ? !!m.material.vertexColors : null;
    const nw = newOf(before, after);
    window.__ffp.first = e.id;
    return { programsBefore: before.length, programsAfter: after.length, newCount: nw.length, newPrograms: nw.map(p => ({ name: p.name, key: short(p.key) })), materialVertexColors: vc, materialType: m ? m.material.type : null, roughness: m ? m.material.roughness : null };
  `);

  out.second = await ev(HELP + `
    const before = progs();
    const { cx, cz } = window.__ffp;
    const s = spec(1);
    const e = createEntity('prop', { name: 'Campo (prog 2)', primitive: 'flowerfield', params: { shape: s.shape, w: s.w, d: s.d, density: s.density, palette: s.palette, seed: s.seed }, position: [cx + s.dx, 0, cz + s.dz], collider: 'none', castShadow: false, receiveShadow: true, surface: 'grass', noCompanions: true });
    await st.createEntities([e]);
    await waitMesh(e.id);
    await settle(); await sleep(2000); await settle();
    const after = progs();
    return { newCount: newOf(before, after).length, programsAfter: after.length };
  `);

  out.ids = await ev(HELP + `
    // onde o campo aparece: o material do campo é o mesmo objeto de todas as malhas de campo?
    const ms = meshesOf();
    const mats = new Set(ms.map(m => m.material.uuid));
    return { meshes: ms.length, distinctMaterials: mats.size };
  `);
  return out;
};
