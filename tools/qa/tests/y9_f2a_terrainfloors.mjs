// V9 (bloco 2.1b) — medição para o piso de segurança (mods/groundGuard.js): nos mapas GERADOS com terreno, existe piso/laje/objeto
// andável ENTERRADO (topo > 0,6 m abaixo do relevo no mesmo ponto) ou token abaixo do relevo? Se existir, o gancho "nunca abaixo
// do terreno" sem discriminador tiraria o token de um porão/caverna que funciona hoje. Só mede (não é teste de aceite).
// Uso (em tools/qa): node run.mjs http://localhost:3400 tests/y9_f2a_terrainfloors.mjs out/y9_f2a_tf
import { joinAsGM, mainEval } from '../lib.mjs';
const TYPES = (process.env.TYPES || 'tavern,village,forest,city,graveyard,camp,japan-feudal,japan-modern,cyberpunk,onsen,horror-village,horror-city,japan-feudal-inverno,tower,monster-camp,medieval-city,medieval-city:hills').split(',');

export default async ({ page, base }) => {
  const ev = async (code, t = 600000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  await joinAsGM(page, base);
  const out = { mapas: [] };
  for (const spec of TYPES) {
    const [type, relief] = spec.split(':');
    try {
      out.mapas.push(await ev(`
        const app = window.vtt, st = app.store, sc = app.scenes;
        const THREE = await import('three');
        const { generateMap } = await import('/js/engine/generators.js');
        const { createScene } = await import('/js/shared/entities.js');
        const { createInBatches } = await import('/js/ui/generatorDialog.js');
        const wait = ms => new Promise(r => setTimeout(r, ms));
        const prev = st.viewSceneId;
        const m = generateMap('${type}', { size: 'medium', seed: 1${relief ? `, relief: '${relief}'` : ''} });
        const r = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'QA terreno ${spec}' }) });
        const sid = r.id;
        await createInBatches(app, m.entities, sid);
        st.viewScene(sid);
        let tvs = [];
        for (let i = 0; i < 80; i++) { await wait(250); tvs = sc.viewsOf('terrain').filter(v => v.heights); if (tvs.length && sc.views.size >= m.entities.length * 0.9) break; }
        await wait(1500);
        const th = (x, z) => { let b = null; for (const v of tvs) { const h = v.surfaceHeightAt(x, z); if (h != null && (b === null || h > b)) b = h; } return b; };
        const nameOf = o => { let id = null; while (o && !id) { id = o.userData?.entityId; o = o.parent; } const e = id && st.entity(id); return e ? (e.name || e.primitive || e.kind) : '?'; };
        const terrObjs = new Set(tvs.map(v => v.content));
        const isTerr = o => { while (o) { if (terrObjs.has(o)) return true; o = o.parent; } return false; };
        const b = m.scene.bounds, rc = new THREE.Raycaster();
        let pontos = 0, enterrado = 0; const ex = new Map();
        for (let x = b.minX + 0.5; x < b.minX + b.size; x += 1) for (let z = b.minZ + 0.5; z < b.minZ + b.size; z += 1) {
          const h = th(x, z); if (h === null || h < 0.7) continue; // só onde o relevo sobe o bastante para enterrar algo
          pontos++;
          rc.set(new THREE.Vector3(x, h - 0.02, z), new THREE.Vector3(0, -1, 0)); rc.far = 60;
          const hits = rc.intersectObjects(sc.surfaces(null, [x, z]), true);
          for (const hh of hits) {
            if (hh.object === sc.ground || hh.object === sc.mapPlane || isTerr(hh.object) || !sc.isVisibleObject(hh.object)) continue;
            if (hh.point.y < h - 0.6) { enterrado++; const n = nameOf(hh.object); const c = ex.get(n) || { n: 0, ex: [] }; c.n++; if (c.ex.length < 2) c.ex.push([+x.toFixed(1), +hh.point.y.toFixed(2), +z.toFixed(1), +h.toFixed(2)]); ex.set(n, c); }
            break;
          }
        }
        const toks = Object.values(st.scene?.entities || {}).filter(e => e.kind === 'token');
        const sob = toks.map(t => { const h = th(t.position[0], t.position[2]); return h === null ? null : { n: t.name, y: t.position[1], h, d: t.position[1] - h }; }).filter(o => o && o.d < -0.1);
        const maxH = tvs.length ? Math.max(...tvs.map(v => { let mx = -1e9; for (const q of v.heights) if (q > mx) mx = q; return v._y ? v._y(mx) : mx; })) : null;
        st.viewScene(prev); await wait(500);
        await app.socket.request('scene.delete', { id: sid }).catch(() => 0);
        await wait(800);
        return { tipo: '${spec}', terrenos: tvs.length, alturaMax: maxH && +maxH.toFixed(2), pontosComRelevo: pontos, pisoEnterrado: enterrado,
          porObjeto: [...ex.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 6).map(([n, c]) => ({ n, qtd: c.n, ex: c.ex })),
          tokens: toks.length, tokensAbaixoDoRelevo: sob.length, exTokens: sob.slice(0, 3).map(o => ({ n: o.n, y: +o.y.toFixed(2), relevo: +o.h.toFixed(2) })) };`));
    } catch (e) { out.mapas.push({ tipo: spec, erro: String(e.message || e).slice(0, 300) }); }
  }
  return out;
};
