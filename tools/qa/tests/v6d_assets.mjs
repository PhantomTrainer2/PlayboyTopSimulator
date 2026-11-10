// V6 pacote D — item 19 ("polígonos extras nos assets"). Constrói cada asset do pacote (pack:*) como o jogo faz
// (build + mergeStatic) e mede: triângulos, draw calls depois da fusão, malhas antes, materiais, triângulos DUPLICADOS
// (mesmas 3 posições a 1 mm — malha repetida/sobreposta no mesmo asset) e peças "pesadas para o tamanho" (cilindro/esfera
// com segmentos demais para o raio). Depois gera cidade e vila médias e soma o custo real: instâncias × triângulos
// por (primitiva + parâmetros), para saber quais assets pesam na cena.
// Env: MAPS (city,village), ORIG=1 → serve assetPack*.js/kit3d.js do último commit (antes), OUT (nome do json).
import { writeFileSync } from 'node:fs';
import { joinAsGM, mainEval } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
export default async ({ page, base, outDir }) => {
  const E = process.env;
  const orig = E.ORIG ? await routeSwap(page, {}, (E.ORIG_FILES || 'engine/assetPack.js,engine/assetPack2.js').split(',')) : [];
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const THREE = await import('three');
    const P = await import('/js/engine/primitives.js');
    const { mergeStatic } = await import('/js/engine/optimize.js');
    const G = await import('/js/engine/generators.js');
    await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); await import('/js/build/city.js');
    const visible = o => { for (let p = o; p; p = p.parent) if (p.visible === false) return false; return true; };
    const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    function stats(id, params = {}) {
      const res = P.buildPrimitive(id, params, {});
      if (!res) return null;
      const obj = res.object;
      try { res.tick?.(0.016, 0); } catch { } // acende/apaga (lit/out) já decidido antes de contar
      obj.updateMatrixWorld(true);
      // antes da fusão: malhas e peças pesadas para o tamanho
      let pre = 0; const heavy = []; const triKeys = new Map(); let dup = 0, glued = 0, tris = 0;
      const nrm = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
      obj.traverse(o => {
        if (!o.isMesh || !visible(o)) return;
        pre++;
        const g = o.geometry, pos = g.attributes.position, idx = g.index;
        const n = (idx ? idx.count : pos.count) / 3, inst = o.isInstancedMesh ? o.count : 1;
        tris += n * inst;
        if (!g.boundingSphere) g.computeBoundingSphere();
        const s = new THREE.Vector3(); o.getWorldScale(s);
        const rad = g.boundingSphere.radius * Math.max(s.x, s.y, s.z);
        if (n >= 60 && n / Math.max(0.01, rad * 100) > 12) heavy.push([Math.round(n), +rad.toFixed(3), g.type || '']);
        if (o.isInstancedMesh || n > 40000) return;
        for (let t = 0; t < n; t++) {
          const ia = idx ? idx.getX(t * 3) : t * 3, ib = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, ic = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
          const k = [a.fromBufferAttribute(pos, ia).applyMatrix4(o.matrixWorld), b.fromBufferAttribute(pos, ib).applyMatrix4(o.matrixWorld), c.fromBufferAttribute(pos, ic).applyMatrix4(o.matrixWorld)]
            .map(p => Math.round(p.x * 1000) + ',' + Math.round(p.y * 1000) + ',' + Math.round(p.z * 1000)).sort().join('|');
          if (k.split('|')[0] === k.split('|')[1] || k.split('|')[1] === k.split('|')[2]) continue; // degenerado
          nrm.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a));
          const prev = triKeys.get(k);
          // mesmo lado = triângulo repetido (malha duplicada); lados opostos = faces coladas (internas, nunca vistas)
          if (prev) { if (prev.dot(nrm) > 0) dup++; else glued++; } else triKeys.set(k, nrm.clone());
        }
      });
      if (!res.tick) mergeStatic(obj);
      let calls = 0; const mats = new Set();
      obj.traverse(o => { if (!o.isMesh || !visible(o)) return; calls += Array.isArray(o.material) ? (o.geometry.groups.length || 1) : 1; for (const m of [].concat(o.material)) mats.add(m.uuid); });
      try { res.dispose?.(); } catch { }
      heavy.sort((x, y) => y[0] / y[1] - x[0] / x[1]);
      return { tris: Math.round(tris), calls, pre, mats: mats.size, dup, glued, heavy: heavy.slice(0, 4) };
    }
    // 1) catálogo
    const ids = new Set(P.listPrimitives().map(d => d.id).filter(id => id.startsWith('pack:')));
    for (const k of Object.keys(G.PACK_FOOTPRINTS)) if (!k.startsWith('veh:')) ids.add('pack:' + k);
    const cat = {};
    for (const id of [...ids].sort()) { if (!P.getPrimitive(id)) continue; try { cat[id] = { c: P.getPrimitive(id).category, ...stats(id) }; } catch (e) { cat[id] = { err: String(e.message || e) }; } }
    // 2) custo nas cenas geradas
    const scenes = {};
    for (const [type, seed] of ${JSON.stringify((E.MAPS || 'city:1,village:1').split(',').map(s => s.split(':')))}) {
      const m = G.generateMap(type, { size: 'medium', seed });
      const groups = new Map();
      for (const e of m.entities) if (e.kind === 'prop' && e.primitive && P.getPrimitive(e.primitive)) { const k = e.primitive + '|' + JSON.stringify(e.params || {}); groups.set(k, (groups.get(k) || 0) + 1); }
      const per = {}; let total = 0;
      for (const [k, n] of groups) {
        const i = k.indexOf('|'), id = k.slice(0, i), params = JSON.parse(k.slice(i + 1));
        let st; try { st = stats(id, params); } catch { st = null; }
        if (!st) continue;
        const p = per[id] ||= { n: 0, tris: 0, calls: 0 };
        p.n += n; p.tris += st.tris * n; p.calls += st.calls * n; total += st.tris * n;
      }
      scenes[type + ':' + seed] = { total, top: Object.entries(per).sort((x, y) => y[1].tris - x[1].tris).slice(0, 40) };
    }
    return { cat, scenes };
  `, 1200000);
  if (r.ok) writeFileSync(`${outDir}/${E.OUT || 'v6d_assets'}.json`, JSON.stringify(r.r, null, 1));
  const cat = r.ok ? r.r.cat : {};
  const list = Object.entries(cat).filter(([, s]) => s && !s.err);
  return {
    pass: !!r.ok, orig,
    n: list.length, errs: Object.entries(cat).filter(([, s]) => s?.err).slice(0, 10),
    dups: list.filter(([, s]) => s.dup > 0 || s.glued > 0).map(([id, s]) => [id, s.dup, s.glued, s.tris]).sort((x, y) => y[1] + y[2] - x[1] - x[2]).slice(0, 40),
    heavy: list.sort((x, y) => y[1].tris - x[1].tris).slice(0, 40).map(([id, s]) => [id, s.tris, s.calls, s.pre, s.heavy[0] || null]),
    scenes: r.ok ? Object.fromEntries(Object.entries(r.r.scenes).map(([k, v]) => [k, { total: v.total, top: v.top.slice(0, 25).map(([id, p]) => [id, p.n, p.tris]) }])) : r.e,
  };
};
