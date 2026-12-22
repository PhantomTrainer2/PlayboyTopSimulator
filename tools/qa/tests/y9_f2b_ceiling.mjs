// V9 (2.2c) — "teto fantasma" no raio de teto da escalada e "caixas" de objetos que agarram o ar. Mapa gerado (MAP, padrão 'village').
//  A) varre faces escaláveis (paredes e objetos) e compara, na coluna do escalador (0,28 m fora da face), o teto que a escalada
//     enxerga HOJE (cópia fiel de nearSolids/ceilingAt de actions/climb.js:261-291) com um teto "honesto": só malhas visíveis
//     (pais visíveis, material visível, não transparente-zero, sem linha/ponto/sprite) e, no telhado, o raio contra a malha do
//     telhado (no lugar da caixa alinhada aos eixos do `footprint`). Fantasma = hoje há teto abaixo do topo da face e o honesto não.
//  C) objetos escaláveis: a face da caixa (OBB) está a mais de 0,6 m da malha na altura do peito → escalar "o ar".
// Aceite (novo): A.fantasmas = 0 e C.facesNoAr = 0.
import { joinAsGM } from '../lib.mjs';
import { ev, maybeOld, T } from './y9_f2b_lib.mjs';

export default async ({ page, base, msgs }) => {
  const MAP = process.env.MAP || 'village';
  const out = { old: await maybeOld(page), map: MAP };
  await joinAsGM(page, base);
  out.gen = await ev(page, `
    const app = window.vtt, st = app.store, G = await import('/js/engine/generators.js');
    const m = G.generateMap(${JSON.stringify(MAP)}, { size: 'small', seed: 7 });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    const t0 = Date.now();
    while (Date.now() - t0 < 90000) { const ps = app.scenes.viewsOf('prop'); const done = ps.filter(v => v.content).length; if (ps.length && done / ps.length > 0.97) break; await new Promise(r => setTimeout(r, 700)); }
    await new Promise(r => setTimeout(r, 4000));
    app.scenes.rebuildSegments?.();
    return { n: m.entities.length, props: app.scenes.viewsOf('prop').length, withContent: app.scenes.viewsOf('prop').filter(v => v.content).length };`, 300000);
  out.r = await ev(page, `
    const app = window.vtt, st = app.store, THREE = await import('three'), B = (await import('/js/actions/util.js')).B;
    const RX_CEIL = /floor|piso|roof|telhado|laje|slab|ceiling|teto|balc|varanda|awning|toldo|marquise|platform|plataforma|deck|mezanino/i;
    const UP = new THREE.Vector3(0, 1, 0), rc = new THREE.Raycaster(), o3 = new THREE.Vector3();
    // ---- cópia fiel de climb.js nearSolids/ceilingAt (sem o cache)
    const nearSolids = (x, z) => { const list = []; for (const v of app.scenes.viewsOf('prop')) { const e = v.e; if (!v.content || B.carriers.has(e.id) || /^(veh|mount):/.test(e.primitive || '')) continue; if (e.collider === 'none' && !e.roof && !RX_CEIL.test((e.primitive || '') + ' ' + (e.name || ''))) continue; if (Math.hypot(e.position[0] - x, e.position[2] - z) > (e.roof ? 30 : 12)) continue; list.push(v.content); } return list; };
    const entOf = o => { while (o) { if (o.userData?.entityId) return o.userData.entityId; o = o.parent; } return null; };
    const chainVis = o => { while (o) { if (!o.visible && !o.userData?.lotHidden) return false; o = o.parent; } return true; };
    const matVis = o => [].concat(o.material || []).every(m => m && m.visible !== false && !(m.transparent && (m.opacity ?? 1) < 0.05) && m.colorWrite !== false);
    const ceilNow = (x, z, y, far) => {
      let best = Infinity, why = null;
      rc.set(o3.set(x, y, z), UP); rc.far = far;
      const hits = rc.intersectObjects(nearSolids(x, z), true);
      for (const h of hits) if (h.object.visible !== false) { best = h.point.y; why = { src: 'malha', h }; break; }
      for (const v of app.scenes.viewsOf('prop')) { const e = v.e, f = e.roof && e.footprint; if (!f) continue; const eave = e.position[1]; if (eave > y && eave < best && x >= f.minX - 0.15 && x <= f.maxX + 0.15 && z >= f.minZ - 0.15 && z <= f.maxZ + 0.15) { best = eave; why = { src: 'telhado-caixa', roof: v }; } }
      return { y: best, why };
    };
    // depois da correção (plano F2B 2.2c): o teste usa a função REAL exportada (app.actions.ceilingAt); sem ela, a cópia fiel acima
    const realCeil = typeof app.actions?.ceilingAt === 'function';
    const ceilUse = realCeil ? ((x, z, y, far) => ({ y: app.actions.ceilingAt(x, z, y, far), why: null })) : ceilNow;
    const ceilHonest = (x, z, y, far) => {
      let best = Infinity;
      rc.set(o3.set(x, y, z), UP); rc.far = far;
      for (const h of rc.intersectObjects(nearSolids(x, z), true)) {
        const o = h.object, id = entOf(o), ve = id ? app.scenes.view(id) : null;
        if (!o.isMesh || o.isLine || o.isPoints || o.isSprite || o.userData?.helper) continue;
        if (!matVis(o)) continue;
        if (!chainVis(o) && !(ve?.e?.roof || ve?._shadowOnly)) continue;
        best = h.point.y; break;
      }
      for (const v of app.scenes.viewsOf('prop')) { const e = v.e, f = e.roof && e.footprint; if (!f || !v.content) continue; if (!(x >= f.minX - 0.15 && x <= f.maxX + 0.15 && z >= f.minZ - 0.15 && z <= f.maxZ + 0.15)) continue;
        rc.set(o3.set(x, y, z), UP); rc.far = far; const hh = rc.intersectObject(v.content, true)[0]; if (hh && hh.point.y < best) best = hh.point.y; }
      return best;
    };
    const descr = (why) => {
      if (!why) return null;
      if (why.src === 'telhado-caixa') { const e = why.roof.e; return { src: why.src, prim: e.primitive, name: e.name, rot: +(e.rotation?.[1] || 0).toFixed(2) }; }
      const o = why.h.object, id = entOf(o), e = id ? st.entity(id) : null;
      return { src: 'malha', type: o.type, mesh: (o.name || '').slice(0, 30), prim: e?.primitive || null, name: e?.name || null, collider: e?.collider ?? null, chainVis: chainVis(o), matVis: matVis(o), helper: !!o.userData?.helper, ud: Object.keys(o.userData || {}).slice(0, 6) };
    };
    // ---- faces escaláveis
    const faces = [];
    for (const v of app.scenes.viewsOf('wall')) {
      const e = v.e; if (!(app.actions.climbValue(e) > 0) || !e.a || !e.b) continue;
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], len = Math.hypot(dx, dz); if (len < 1) continue;
      const ux = dx / len, uz = dz / len, th = e.thickness ?? 0.2;
      for (let t = 0.6; t < len - 0.5; t += 1.5) for (const sd of [1, -1]) {
        const px = e.a[0] + ux * t - uz * sd * (th / 2 + 0.3), pz = e.a[1] + uz * t + ux * sd * (th / 2 + 0.3);
        const gy = app.scenes.surfaceHeightAt(px, pz, (e.bottom || 0) + 0.6);
        if (Math.abs(gy - (e.bottom || 0)) > 0.6) continue;
        const f = app.actions.findClimbable([px, gy, pz], { id: e.id, reach: 0.8, minFacing: -2 });
        if (f) faces.push({ f, gy, kind: 'wall', id: e.id });
      }
    }
    const propFacesAir = [];
    for (const v of app.scenes.viewsOf('prop')) {
      const e = v.e; if (e.roof || !v.content || !(app.actions.climbValue(e) > 0)) continue;
      const segs = app.scenes.segments.filter(s => s.id === e.id && s.a && s.b); if (segs.length < 3) continue;
      const cx = segs.reduce((a, s) => a + s.a[0] + s.b[0], 0) / (2 * segs.length), cz = segs.reduce((a, s) => a + s.a[1] + s.b[1], 0) / (2 * segs.length);
      for (const s of segs) {
        const mx = (s.a[0] + s.b[0]) / 2, mz = (s.a[1] + s.b[1]) / 2, sl = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) || 1;
        let nx = -(s.b[1] - s.a[1]) / sl, nz = (s.b[0] - s.a[0]) / sl; if ((mx - cx) * nx + (mz - cz) * nz < 0) { nx = -nx; nz = -nz; }
        const px = mx + nx * 0.35, pz = mz + nz * 0.35, gy = app.scenes.surfaceHeightAt(px, pz, (s.bottom ?? 0) + 0.6);
        const f = app.actions.findClimbable([px, gy, pz], { id: e.id, reach: 0.8, minFacing: -2 });
        if (!f) continue;
        faces.push({ f, gy, kind: 'prop', id: e.id });
        // C) a malha de verdade está perto da face? (peito = base + 1,2 m)
        const yc = Math.max(gy, f.bottom) + 1.2; if (yc > f.top - 0.1) continue;
        rc.set(o3.set(px, yc, pz), new THREE.Vector3(-nx, 0, -nz)); rc.far = 4;
        const hh = rc.intersectObject(v.content, true).find(h => h.object.isMesh && matVis(h.object));
        const gap = hh ? hh.distance - 0.35 : 9;
        if (gap > 0.6) propFacesAir.push({ prim: e.primitive, name: e.name, gap: +gap.toFixed(2), top: +f.top.toFixed(2) });
      }
    }
    // ---- A) teto
    let blocked = 0, phantom = 0; const cats = {}, legit = {}, ex = [];
    let honestBlocked = 0; const legitList = [], freeList = [];
    for (const { f, gy, kind } of faces) {
      const x = f.ax + f.ux * f.t + f.nx * 0.28, z = f.az + f.uz * f.t + f.nz * 0.28;
      const y0 = Math.max(gy, f.bottom) + 0.3, far = Math.max(0.2, f.top - y0);
      const hon = ceilHonest(x, z, y0, far + 0.01);
      if (hon < f.top - 0.05) { honestBlocked++; legitList.push({ x, z, y0, far, top: f.top }); } else freeList.push({ x, z, y0, far, top: f.top });
      const now = ceilUse(x, z, y0, far + 0.01);
      if (!(now.y < f.top - 0.05)) continue;
      blocked++;
      const d = descr(now.why) || { src: 'real', type: 'Mesh', matVis: true, chainVis: true };
      if (hon >= f.top - 0.05) {
        phantom++;
        const key = d.src === 'telhado-caixa' ? 'telhado (caixa do footprint)' : (d.type !== 'Mesh' ? 'objeto ' + d.type : !d.matVis ? 'material invisível' : !d.chainVis ? 'pai invisível' : d.helper ? 'ajudante' : 'outro: ' + (d.prim || d.name));
        cats[key] = (cats[key] || 0) + 1;
        if (ex.length < 12) ex.push({ kind, faceTop: +f.top.toFixed(2), at: [+x.toFixed(2), +y0.toFixed(2), +z.toFixed(2)], ceilNow: +now.y.toFixed(2), honest: Number.isFinite(hon) ? +hon.toFixed(2) : null, d });
      } else { const k = d.src === 'telhado-caixa' ? 'telhado' : (d.prim || d.name || d.type); legit[k] = (legit[k] || 0) + 1; }
    }
    // A2) telhado escondido pelo corte de visão (metade visible=false, metade material "só sombra", como engine/levels.js):
    //     onde havia teto de verdade, a escalada continua parando
    const SO = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); SO.userData.shadowOnly = true; /* igual a SHADOW_ONLY de levels.js */ const saved = []; let k2 = 0;
    const soViews = [];
    for (const v of app.scenes.viewsOf('prop')) if (v.e.roof && v.content) { soViews.push([v, v._shadowOnly]); v._shadowOnly = true; /* como levels.js setShadowOnly: o corte marca a vista */ v.content.traverse(o => { if (o.isMesh) { saved.push([o, o.visible, o.material]); if (k2++ % 2) o.visible = false; else o.material = SO; } }); }
    let lostHidden = 0;
    for (const L of legitList) { const now = ceilUse(L.x, L.z, L.y0, L.far + 0.01); if (!(now.y < L.top - 0.05)) lostHidden++; }
    // com o telhado escondido o teto fantasma NÃO pode voltar: face livre (teto honesto acima do topo) não pode ter teto abaixo do topo
    let phantomHidden = 0; for (const L of freeList) { const now = ceilUse(L.x, L.z, L.y0, L.far + 0.01); if (now.y < L.top - 0.05) phantomHidden++; }
    for (const [o, vis, mat] of saved) { o.visible = vis; o.material = mat; } for (const [v, so] of soViews) v._shadowOnly = so;
    const airBy = {}; for (const a of propFacesAir) airBy[a.prim] = (airBy[a.prim] || 0) + 1;
    // faces escaláveis por primitiva (comparar antes/depois: objetos maciços — pedra, contêiner, armário, estante, caixote — não podem sumir)
    const propBy = {}; for (const F of faces) if (F.kind === 'prop') { const pr = st.entity(F.id)?.primitive || '?'; propBy[pr] = (propBy[pr] || 0) + 1; }
    const SOLID = /rock|boulder|pedra|container|cupboard|wardrobe|bookshelf|shelf|crate|chest|locker|fridge|cabinet/i;
    const solidFaces = Object.entries(propBy).filter(([k]) => SOLID.test(k)).reduce((a, [, n]) => a + n, 0);
    return { realCeil, faces: faces.length, wallFaces: faces.filter(x => x.kind === 'wall').length, propFaces: faces.filter(x => x.kind === 'prop').length, blocked, honestBlocked, lostHidden, phantomHidden, freeFaces: freeList.length, roofMeshesHidden: saved.length, phantom, phantomBy: cats, legitBy: legit, examples: ex, airFaces: propFacesAir.length, airBy, airEx: propFacesAir.slice(0, 10), propBy, solidFaces };`, 300000);
  // A) sem fantasma E sem perder os tetos de verdade (antes da correção: village 199 bloqueios − 39 fantasmas = 160 legítimos)
  out.checks = {
    A_sem_fantasma: out.r.phantom === 0,
    A_mantem_tetos: out.r.blocked - out.r.phantom >= out.r.honestBlocked - 2,
    A2_telhado_escondido: out.r.lostHidden === 0,
    A2_sem_fantasma_escondido: out.r.phantomHidden === 0,
    C_sem_face_no_ar: out.r.airFaces === 0,
  };
  // depois da correção, conferir também (plano F2B 2.2c): propFaces >= antes − faces no ar (village 218 − 82 = 136; city 1519 − 177 = 1342)
  if (process.env.MIN_PROP_FACES) out.checks.C_nao_filtra_demais = out.r.propFaces >= Number(process.env.MIN_PROP_FACES);
  if (process.env.MIN_SOLID_FACES) out.checks.C_mantem_solidos = out.r.solidFaces >= Number(process.env.MIN_SOLID_FACES);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.verdict = Object.fromEntries(Object.entries(out.checks).map(([k, v]) => [k, T(v)]));
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
