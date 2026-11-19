// Cyber 8: rastro passo a passo das escadas de incêndio (diagnóstico). Gera o cyberpunk (SEED/SIZE) UMA vez e anda todas
// as escadas desse mapa (até NFE) pela mesma rotina do v7z_cyber_walk. Devolve, por escada: posição, H, bloqueios e o
// resumo; para a PRIMEIRA escada que bloqueia, devolve o rastro completo (posição local, altura do chão, bloqueio, segmentos).
// (O gerador não é determinístico entre páginas: por isso o rastro sai do mesmo mapa que bloqueou.)
import { joinAsGM } from '../lib.mjs';
import { ev, setup } from './v5s_lib.mjs';

export default async ({ page, base, msgs }) => {
  const SEED = Number(process.env.SEED || 4), SIZE = process.env.SIZE || 'large', NFE = Number(process.env.NFE || 8);
  await joinAsGM(page, base);
  await setup(page, { Q: process.env.Q || 'alta' });
  const out = { seed: SEED, size: SIZE };
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('cyberpunk', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, night: true });
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    app.cityLod?.set({ on: false });
    await st.createEntities([createEntity('token', { name: 'Andarilho QA', position: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 9000));
    const tkFound = Object.values(st.state?.scenes?.[st.viewSceneId]?.entities || {}).find(e => e.name === 'Andarilho QA');
    window.__cyWalk = { ents: m.entities, tokenId: tkFound?.id };
    return { n: m.entities.length, fire: m.entities.filter(e => e.primitive === 'pack:cy-fire-escape').length };`, 400000);
  out.trace = await ev(page, `
    const app = window.vtt;
    const { escapeLayout } = await import('/js/build/cyberBlockAssets.js');
    const { ents, tokenId } = window.__cyWalk;
    const tk = app.store.entity(tokenId) || app.scenes.view(tokenId)?.e;
    const FE = ents.filter(e => e.primitive === 'pack:cy-fire-escape').slice(0, ${NFE});
    const results = []; let firstTrace = null; let dropHits = null;
    for (const f of FE) {
      const L = escapeLayout(f.params.H), p = f.position, ry = f.rotation[1], c = Math.cos(ry), s = Math.sin(ry);
      const W = (lx, lz) => [p[0] + lx * c + lz * s, p[2] - lx * s + lz * c];
      const L2 = (wx, wz) => { const dx = wx - p[0], dz = wz - p[2]; return [+(dx * c - dz * s).toFixed(2), +(dx * s + dz * c).toFixed(2)]; };
      const pts = [], lab = [];
      pts.push(W(L.treads[0].x0 + 0.15, 1.3)); lab.push('inicio (calcada)');
      pts.push(W(L.treads[0].x0 + 0.15, L.treads[0].z)); lab.push('pe do lance 0');
      L.flights.forEach((ft, k) => {
        for (const t of ft) { pts.push(W((t.x0 + t.x1) / 2, t.z)); lab.push('lance ' + k + ' y' + t.y.toFixed(2)); }
        const lnd = L.landings[k]; pts.push(W((lnd.x0 + lnd.x1) / 2, 0.5)); lab.push('patamar ' + (k + 1) + ' y' + lnd.y.toFixed(2));
      });
      const top = L.landings[L.landings.length - 1];
      pts.push(W((top.x0 + top.x1) / 2, -1.4)); lab.push('topo');
      let x = pts[0][0], z = pts[0][1];
      { const _tv = app.scenes.view(tokenId); if (_tv?.displayPos) _tv.displayPos.set(x, 6, z); }
      let y = app.scenes.surfaceHeightAt(x, z, 6, tokenId);
      const steps = []; let nb = 0, firstBlock = null;
      const near = (nx, nz) => (app.scenes.segments || []).filter(sg => { const ax = sg.a[0], az = sg.a[1], bx = sg.b[0], bz = sg.b[1]; const L2d = (bx - ax) ** 2 + (bz - az) ** 2 || 1; const t = Math.max(0, Math.min(1, ((nx - ax) * (bx - ax) + (nz - az) * (bz - az)) / L2d)); return Math.hypot(ax + t * (bx - ax) - nx, az + t * (bz - az) - nz) < 0.5; })
        .slice(0, 4).map(sg => { const en = sg.id ? app.store.entity(sg.id) : null; return { k: en?.kind || null, n: en?.name || null, bot: +(sg.bottom ?? 0).toFixed(2), top: +(sg.top ?? 99).toFixed(2), a: sg.a.map(v => +v.toFixed(2)), b: sg.b.map(v => +v.toFixed(2)) }; });
      for (let i = 1; i < pts.length; i++) {
        const tx = pts[i][0], tz = pts[i][1];
        const k = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
        for (let q = 0; q < k; q++) {
          const nx = x + (tx - x) / (k - q), nz = z + (tz - z) / (k - q);
          { const _tv = app.scenes.view(tokenId); if (_tv?.displayPos) _tv.displayPos.set(x, y, z); } // Cyber 8: o gancho de altura (levels.js) usa a posição do token: sincroniza com o andarilho
          const yg = app.scenes.surfaceHeightAt(nx, nz, y + 0.6, tokenId);
          if (!dropHits && yg < y - 0.6) { const THREE = await import("three"); const rc = new THREE.Raycaster(new THREE.Vector3(nx, y + 0.6, nz), new THREE.Vector3(0, -1, 0), 0, y + 10.6); const surf = app.scenes.surfaces(tokenId, [nx, nz]); const hs = rc.intersectObjects(surf, true).slice(0, 8); dropHits = { at: L2(nx, nz), yFrom: +y.toFixed(2), yGround: +yg.toFixed(2), nSurf: surf.length, hitsFull: rc.intersectObjects(app.scenes.surfaces(tokenId), true).slice(0, 6).map(h => ({ y: +h.point.y.toFixed(2), parent: h.object.parent?.name || null, ud: h.object.userData?.entityId ?? null, prim: (app.views ? null : null) })), hits: hs.map(h => ({ y: +h.point.y.toFixed(2), obj: h.object.name || h.object.type, parent: h.object.parent?.name || null, ud: h.object.userData?.entityId ?? null, vis: h.object.visible })) }; }
          const cc = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
          const row = { step: steps.length, goal: lab[i - 1], localFrom: L2(x, z), localTo: L2(nx, nz), yFrom: +y.toFixed(2), yGround: +yg.toFixed(2), blocked: !!cc.blocked, pushedTo: L2(cc.pos[0], cc.pos[2]) };
          if (cc.blocked) { nb++; if (!firstBlock) firstBlock = { ...row, segs: near(nx, nz) }; }
          steps.push(row);
          const ny = app.scenes.surfaceHeightAt(cc.pos[0], cc.pos[2], y + 0.6, tokenId);
          x = cc.pos[0]; z = cc.pos[2]; y = ny;
        }
      }
      const bi = steps.findIndex(r => r.blocked); const dh = dropHits; dropHits = null;
      const item = { at: [+p[0].toFixed(2), +p[2].toFixed(2)], ry: +ry.toFixed(3), H: f.params.H, K: L.K, nBloqueios: nb, maxY: +Math.max(...steps.map(r => r.yGround)).toFixed(2), topo: +L.ys[L.ys.length - 1].toFixed(2) };
      results.push(item); if (dh && !nb) item.queda = dh;
      if (nb && !firstTrace) firstTrace = { ...item, queda: dh, primeiroBloqueio: firstBlock, antesDoBloqueio: steps.slice(Math.max(0, bi - 10), bi), todos: steps.map(r => [r.step, r.goal, r.localTo[0], r.localTo[1], r.yGround, r.blocked ? 1 : 0]) };
    }
    return { escadas: results, primeiroComBloqueio: firstTrace };`, 900000);
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  return out;
};
