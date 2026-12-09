// V8 (D3b): cópia de w4_torres_subida.mjs com a altura inicial do chão lida a partir de 80 m (a cidadela monumental fica acima dos 10 m fixos do original).
// W4 (torres, item 17): guarda da subida das torres medievais até o topo.
// Regressão que ele pega: o mods/cityLod.js tira os interiores do grafo antes do 1º quadro, então a matriz de mundo
// das vistas fica identidade; sem o `updateWorldMatrix(true, true)` do `_surfIndexView` (engine/sceneManager.js) o
// piso é indexado na célula errada e o token cai ~3 m ao sair da escada no 1º andar. O teste C5 (v8w2_C5_probe.mjs)
// NÃO pega isso, pois para 1 m antes do topo da escada.
// Fase A: a mesma caminhada do C5 (natural, um token novo por torre, com await entre torres).
// Sonda dos pisos do 1º andar (upperProbe): uma consulta vertical no centro de cada peça de piso de nível >= 1,
// a 0,6 m acima; "caiu" = altura achada abaixo de (y da peça - 0,15).
// Fases forçadas e SÍNCRONAS (nenhum quadro no meio) com as matrizes de mundo dos pisos/escadas das torres zeradas:
//  B = indexador ANTIGO (sem updateWorldMatrix)  -> só informativo (sensibilidade): espera-se B.upper.fell > 0
//  C = indexador ATUAL                            -> deve subir tudo e não ter quedas
// pass = A.reached === towers && C.reached === towers && upperNatural.fell === 0 && C.upper.fell === 0
// Env: SEED (3), SIZE (medium).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 3);

export default async ({ page, base }) => {
  const out = { seed: SEED, size: SIZE };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 120000);
  const r = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app, sm = app.scenes;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const THREE = await import('three');
    const { createScene, createEntity } = await import('/js/shared/entities.js');
    const { stairPath } = await import('/js/engine/levels.js');
    const { generateMap } = await import('/js/engine/generators.js');
    const { createInBatches } = await import('/js/ui/generatorDialog.js');
    const m = generateMap('medieval-city', { size: '${SIZE}', seed: ${SEED} });
    for (const e of m.entities) if (e.kind === 'door' && /^Porta da (torre|prisão)$/.test(e.name || '')) e.state = 'open';
    const scr = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'Subida torres W4' }) });
    await createInBatches(app, m.entities, scr.id);
    st.viewScene(scr.id); await app.socket.request('scene.activate', { id: scr.id });
    await t.sleep(2500);
    const pendingProps = () => [...sm.views.values()].filter(v => (v.e?.kind === 'prop' || v.e?.kind === 'model') && !v.content && !v._shadowOnly).length;
    const pendingStairs = () => [...sm.views.values()].filter(v => v.e?.stairs && !v.content && !v._shadowOnly).length;
    const tW = Date.now();
    while ((pendingProps() > 0 || pendingStairs() > 0) && Date.now() - tW < 240000) await t.sleep(500);
    const readyMs = Date.now() - tW;
    const ents = Object.values(st.scene.entities);
    const doors = ents.filter(e => e.kind === 'door' && /^Porta da (torre|prisão)$/.test(e.name || ''));
    const plans = doors.map(d => {
      const same = ents.filter(e => e.groupId === d.groupId);
      const roof = same.find(e => e.roof && e.footprint); const f = roof.footprint, C = [(f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2];
      const a = d.a, b = d.b, M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let nx = -(b[1] - a[1]), nz = (b[0] - a[0]); const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
      if (nx * (M[0] - C[0]) + nz * (M[1] - C[1]) < 0) { nx = -nx; nz = -nz; }
      const stairs = same.filter(e => e.stairs).sort((x, y) => x.stairs.fromLevel - y.stairs.fromLevel);
      const flights = stairs.map(s => {
        const b2 = s.stairs.bottom, tp = s.stairs.top, Lf = Math.hypot(tp[0] - b2[0], tp[2] - b2[2]) || 1; const kk = Math.max(0, (Lf - 1.0) / Lf);
        const hp = stairPath(s), path = hp ? hp.map(q => [q[0], q[2]]) : null;   // V8 D2: lance em caracol — sobe pela espiral
        return { path, from: s.stairs.fromLevel, bottom: [b2[0], b2[2]], top: path ? path[path.length - 1] : [b2[0] + (tp[0] - b2[0]) * kk, b2[2] + (tp[2] - b2[2]) * kk] };
      });
      return { g: d.groupId, S: [M[0] + nx * 2.5, M[1] + nz * 2.5], M, inside: [M[0] - nx * 1.2, M[1] - nz * 1.2], flights, topY: Math.max(...stairs.map(s => s.stairs.top[1]), 0) };
    });
    const groups = new Set(plans.map(p => p.g));
    const towerFloorViews = () => [...sm.views.values()].filter(v => v.e && groups.has(v.e.groupId) && /Piso|Escada|Pisos|Torre redonda/.test(v.e.name || '') && v.content);   // V8 D2: o casco da torre redonda (lajes dos andares) e os lances em caracol
    // ---- medição SÓ-LEITURA (antes de qualquer surfaceHeightAt): matriz de mundo velha?
    const _p = new THREE.Vector3();
    const isIdent = M => M.elements.every((x, i) => Math.abs(x - (i % 5 === 0 ? 1 : 0)) < 1e-9);
    const staleOf = v => {
      const R = v.root; if (!R) return null;
      const rootStale = _p.setFromMatrixPosition(R.matrixWorld).distanceTo(R.position) > 0.01;
      let meshStale = false;
      if (v.content && R.position.length() > 0.5) v.content.traverse(o => { if (!meshStale && o.isMesh && isIdent(o.matrixWorld)) meshStale = true; });
      return { detached: !R.parent, rootStale, meshStale };
    };
    const pre = { surfIdx: !!sm._surfIdx, dirty: sm._surfDirty?.size ?? null, cityLod: app.cityLod?.stats ?? null };
    const cnt = list => { const c = { n: list.length, detached: 0, rootStale: 0, meshStale: 0, detachedAndStale: 0 }; for (const v of list) { const s = staleOf(v); if (!s) continue; if (s.detached) c.detached++; if (s.rootStale) c.rootStale++; if (s.meshStale) c.meshStale++; if (s.detached && (s.rootStale || s.meshStale)) c.detachedAndStale++; } return c; };
    pre.allProps = cnt([...sm.views.values()].filter(v => v.e?.kind === 'prop' && v.content));
    pre.towerFloors = cnt(towerFloorViews());
    // ---- caminhada (igual ao C5)
    const walkTower = (p, tokId, tk) => {
      const walk = (pts, fromY) => {
        let x = pts[0][0], z = pts[0][1], y = sm.surfaceHeightAt(x, z, (fromY ?? 0) + 0.3, tokId);   // V8 D2: +0,3 — o fim do lance em caracol fica na face do degrau; o raio de cima dele não pode nascer rente
        let maxY = y, blocked = 0;
        for (let i = 1; i < pts.length; i++) {
          const tx = pts[i][0], tz = pts[i][1];
          const n = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
          for (let q = 0; q < n; q++) {
            const nx = x + (tx - x) / (n - q), nz = z + (tz - z) / (n - q);
            const _tv = sm.view(tokId); if (_tv?.displayPos) _tv.displayPos.set(x, y, z);
            const yg = sm.surfaceHeightAt(nx, nz, y + 0.6, tokId);
            const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
            if (c.blocked) blocked++;
            const ny = sm.surfaceHeightAt(c.pos[0], c.pos[2], y + 0.6, tokId);
            x = c.pos[0]; z = c.pos[2]; y = ny; if (y > maxY) maxY = y;
          }
        }
        return { end: [x, y, z], maxY, blocked };
      };
      const e0 = walk([p.S, p.M, p.inside], sm.surfaceHeightAt(p.S[0], p.S[1], 80, null));
      let cur = p.inside, yy = e0.end[1], maxAll = e0.maxY, minHall = Infinity, blockedAll = e0.blocked;
      for (const f of p.flights) {
        const a = walk([cur, f.bottom], yy); yy = a.end[1]; minHall = Math.min(minHall, a.end[1]);
        const b = f.path ? walk(f.path, yy) : walk([f.bottom, f.top], yy); yy = b.end[1];
        maxAll = Math.max(maxAll, a.maxY, b.maxY); blockedAll += a.blocked + b.blocked; cur = f.top;
      }
      return { reached: p.flights.length > 0 && maxAll >= p.topY - 0.6, maxY: +maxAll.toFixed(2), hallEnd: +minHall.toFixed(2), blocked: blockedAll };
    };
    const summarize = rs => ({ reached: rs.filter(x => x.reached).length, of: rs.length, fail: rs.map((x, k) => x.reached ? null : k + '(' + x.maxY + ',hall ' + x.hallEnd + ')').filter(Boolean).join(' ') });
    // ---- fase A: natural (um token novo por torre, com await entre torres, como o C5)
    const A = []; let tok0 = null;
    for (let k = 0; k < plans.length; k++) {
      const p = plans[k];
      await st.createEntities([createEntity('token', { name: 'TorreW4 ' + k, position: [p.S[0], sm.surfaceHeightAt(p.S[0], p.S[1], 80, null), p.S[1]], facing: 0 })], scr.id);
      let tokId = null;
      for (let w = 0; w < 100 && !(tokId && sm.view(tokId)); w++) { await t.sleep(100); tokId = Object.values(st.state.scenes[scr.id].entities).find(e => e.name === 'TorreW4 ' + k)?.id ?? null; }
      const tk = st.entity(tokId); if (!tok0) tok0 = { tokId, tk };
      A.push(walkTower(p, tokId, tk));
    }
    // ---- fases forçadas (síncronas: nenhum quadro entre zerar as matrizes e caminhar)
    const proto = Object.getPrototypeOf(sm);
    const SURF_CELL = 8, SURF_KEY = (ix, iz) => (ix + 32768) * 65536 + (iz + 32768);
    function oldIndex(S, v) { // cópia do _surfIndexView SEM a linha da W3 (updateWorldMatrix)
      const id = v.e?.id; let en = S.entries.get(id);
      if (en) this._surfUncell(S, en); else S.entries.set(id, en = { v, content: null, cells: [], tryAt: 0 });
      en.v = v; en.content = v.content || null;
      if (!v.content) { S.pending.add(v); return; }
      const box = (this._surfBox ||= new THREE.Box3()).setFromObject(v.content);
      if (box.isEmpty()) { en.tryAt = performance.now(); S.pending.add(v); return; }
      const x0 = Math.floor((box.min.x - 0.05) / SURF_CELL), x1 = Math.floor((box.max.x + 0.05) / SURF_CELL);
      const z0 = Math.floor((box.min.z - 0.05) / SURF_CELL), z1 = Math.floor((box.max.z + 0.05) / SURF_CELL);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > 256) { S.big.add(v); return; }
      for (let ix = x0; ix <= x1; ix++) for (let iz = z0; iz <= z1; iz++) { const k = SURF_KEY(ix, iz); let c = S.cells.get(k); if (!c) S.cells.set(k, c = new Set()); c.add(v); en.cells.push(k); }
    }
    const stale = () => { const L = towerFloorViews(); for (const v of L) { v.root.matrixWorld.identity(); v.content.traverse(o => o.matrixWorld.identity()); sm._surfMark(v.e.id); } return L.length; };
    const drain = () => { let i = 0; while ((sm._surfDirty?.size || 0) > 0 && i++ < 100) sm.surfaceHeightAt(0, 0, 10, null); return i; };
    // pisos do 1º andar (o que o jogador pisa ao sair da escada): para cada peça de piso de nível >= 1 das torres
    // (piso avulso ou item 'floor' do pacote fundido), uma consulta vertical no centro dela, a 0,6 m acima. Pontos sobre
    // a escada (gancho de degrau) ficam de fora. caiu = altura achada abaixo de (y da peça - 0,15).
    const upperPts = [];
    {
      const lm = app.levels, stl = lm?.stairsList?.() || [];
      const onStairs = (x, z) => stl.some(S2 => lm.stepHeightAt(S2, x, z) != null);
      for (const p of plans) for (const e of ents) {
        if (e.groupId !== p.g || (e.level ?? 0) < 1 || e.kind !== 'prop') continue;
        if (e.primitive === 'floor') { const [x, y, z] = e.position; if (!onStairs(x, z)) upperPts.push({ g: p.g, n: e.name, x, z, y }); }
        else if (/^pack:round-tower/.test(e.primitive || '') || e.stairs || e.roof) continue;   // V8 D2: as lajes da torre redonda vêm no casco: o chão de cima é conferido pela mobília que fica sobre ele (abaixo)
        else if (e.primitive === 'pack:tower-decor' && /Mobília/.test(e.name || '')) { for (const it of e.params?.items || []) if (Math.abs(it.y || 0) < 0.01) { const x = e.position[0] + it.x, z = e.position[2] + it.z, y = e.position[1]; if (!onStairs(x, z)) upperPts.push({ g: p.g, n: e.name + '/' + it.id, x, z, y }); } }
        else if (e.position && e.collider !== 'none' && !/Porta|Janela|Parede/.test(e.name || '')) { const [x, y, z] = e.position; if (!onStairs(x, z)) upperPts.push({ g: p.g, n: e.name, x, z, y }); }   // baú, cama, etc. sobre a laje
        else if (e.primitive === 'pack:tower-decor' && /Pisos/.test(e.name || '')) for (const it of e.params?.items || []) if (it.id === 'floor') { const x = e.position[0] + it.x, z = e.position[2] + it.z, y = e.position[1] + (it.y || 0); if (!onStairs(x, z)) upperPts.push({ g: p.g, n: e.name + '/item', x, z, y }); }
      }
    }
    const upperProbe = () => { const bad = []; let fell = 0; for (const q of upperPts) { const h = sm.surfaceHeightAt(q.x, q.z, q.y + 0.6, tok0.tokId); if (h < q.y - 0.15) { fell++; bad.push(q.n + '@' + q.x.toFixed(1) + ',' + q.z.toFixed(1) + ' esp ' + q.y.toFixed(2) + ' achou ' + h.toFixed(2)); } } return { pts: upperPts.length, fell, bad: bad.slice(0, 6) }; };
    const phase = (useOld, doDrain) => {
      if (useOld) sm._surfIndexView = oldIndex; else delete sm._surfIndexView;
      try {
        const n = stale();
        const dirtyBefore = sm._surfDirty?.size || 0;
        const drained = doDrain ? drain() : 0;
        const up = upperProbe();
        const rs = plans.map(p => walkTower(p, tok0.tokId, tok0.tk));
        return { staleViews: n, dirtyBefore, drainedQueries: drained, ...summarize(rs), upper: up };
      } finally { delete sm._surfIndexView; }
    };
    const upperNatural = upperProbe();
    const B = phase(true, true);
    const Cc = phase(false, true);
    for (const v of towerFloorViews()) { v.root.updateWorldMatrix(true, true); sm._surfMark(v.e.id); } drain();
    return { towers: plans.length, readyMs, pre, A: summarize(A), upperNatural, sensibilidade: B.upper.fell > 0 ? 'ok (indexador antigo cai)' : 'FRACA (indexador antigo nao caiu)', B, C: Cc, ownIndexerLeft: Object.prototype.hasOwnProperty.call(sm, '_surfIndexView'), protoHasFix: /updateWorldMatrix/.test(proto._surfIndexView.toString()) };
  `, 1500000);
  if (!r.ok) throw new Error(r.e);
  Object.assign(out, r.r);
  out.pass = r.r.A.reached === r.r.towers && r.r.C.reached === r.r.towers && r.r.upperNatural.fell === 0 && r.r.C.upper.fell === 0;
  return out;
};
