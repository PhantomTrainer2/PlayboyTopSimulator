// V8 W2-C5: teste oficial de SUBIDA das torres (substitui o v8w2_C_towers.mjs como medida de subida). Uma execução de
// navegador por semente: gera a cidade (SIZE, SEED), espera o conteúdo dos props, e para CADA torre cria um token novo
// e faz a caminhada real: entrada (S -> M -> dentro, a partir de y = 10), depois hall -> pé da escada -> topo de cada lance.
// Passo de 0,12 m, app.physics.constrain, altura = app.scenes.surfaceHeightAt(x, z, y + 0,6). A torre conta como
// "no topo" se o y máximo chega a topY - 0,6 (topY = maior ponta de cima das escadas). Env: SEED (1|2|3), SIZE.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 1);

export default async ({ page, base, msgs }) => {
  const out = { seed: SEED, size: SIZE };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 120000);
  const r = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene, createEntity } = await import('/js/shared/entities.js');
    const { generateMap } = await import('/js/engine/generators.js');
    const { createInBatches } = await import('/js/ui/generatorDialog.js');
    const m = generateMap('medieval-city', { size: '${SIZE}', seed: ${SEED} });
    for (const e of m.entities) if (e.kind === 'door' && /^Porta da (torre|prisão)$/.test(e.name || '')) e.state = 'open';
    const scr = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'Subida torres QA' }) });
    await createInBatches(app, m.entities, scr.id);
    st.viewScene(scr.id); await app.socket.request('scene.activate', { id: scr.id });
    await t.sleep(2500);
    // espera o conteúdo dos props (a malha é assíncrona): até zerar, ou estabilizar por 15 s
    const pendingProps = () => [...app.scenes.views.values()].filter(v => (v.e?.kind === 'prop' || v.e?.kind === 'model') && !v.content && !v._shadowOnly).length;
    let pend = pendingProps(), stable = 0; const tW = Date.now();
    while (pend > 0 && Date.now() - tW < 240000) { await t.sleep(1000); const now = pendingProps(); stable = now === pend ? stable + 1 : 0; pend = now; if (stable >= 15) break; }
    await t.sleep(1000);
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
        return { from: s.stairs.fromLevel, bottom: [b2[0], b2[2]], top: [b2[0] + (tp[0] - b2[0]) * kk, b2[2] + (tp[2] - b2[2]) * kk] };
      });
      return { g: d.groupId, S: [M[0] + nx * 2.5, M[1] + nz * 2.5], M, inside: [M[0] - nx * 1.2, M[1] - nz * 1.2], flights, topY: Math.max(...stairs.map(s => s.stairs.top[1]), 0) };
    });
    const results = [];
    for (let k = 0; k < plans.length; k++) {
      const p = plans[k];
      const surf = (x, z) => app.scenes.surfaceHeightAt(x, z, 10, null);
      await st.createEntities([createEntity('token', { name: 'Subida ' + k, position: [p.S[0], surf(p.S[0], p.S[1]), p.S[1]], facing: 0 })], scr.id);
      await t.sleep(1200);
      const tokId = Object.values(st.state.scenes[scr.id].entities).find(e => e.name === 'Subida ' + k)?.id;
      const tk = st.entity(tokId);
      const dropAt = (x, z, fromY) => {
        const list = app.scenes._surfacesAt(x, z, tokId);
        const rc = new THREE.Raycaster(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0), 0, fromY + 10);
        const hits = rc.intersectObjects(list, true).slice(0, 4).map(h => ({ y: +h.point.y.toFixed(3), d: +h.distance.toFixed(3), obj: (h.object.name || h.object.type || '') + (h.object.visible ? '' : '[hid]') }));
        const floorViews = [...app.scenes.views.values()].filter(v => v.e && /Piso|Escada/.test(v.e.name || '') && Math.abs((v.e.position?.[0] ?? 999) - x) < 3 && Math.abs((v.e.position?.[2] ?? 999) - z) < 3)
          .map(v => ({ name: v.e.name, lvl: v.e.level ?? 0, pos: v.e.position.map(q => +q.toFixed(2)), content: !!v.content, visible: v.root.visible, inIdx: list.includes(v.content) }));
        return { nList: list.length, hits, floorViews, pendingNow: pendingProps() };
      };
      let dropInfo = null;
      const walk = (pts, fromY) => {
        let x = pts[0][0], z = pts[0][1], y = app.scenes.surfaceHeightAt(x, z, fromY ?? 0, tokId);
        let maxY = y, blocked = 0;
        for (let i = 1; i < pts.length; i++) {
          const tx = pts[i][0], tz = pts[i][1];
          const n = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
          for (let q = 0; q < n; q++) {
            const nx = x + (tx - x) / (n - q), nz = z + (tz - z) / (n - q);
            const _tv = app.scenes.view(tokId); if (_tv?.displayPos) _tv.displayPos.set(x, y, z);
            const yg = app.scenes.surfaceHeightAt(nx, nz, y + 0.6, tokId);
            const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
            if (c.blocked) blocked++;
            const ny = app.scenes.surfaceHeightAt(c.pos[0], c.pos[2], y + 0.6, tokId);
            if (!dropInfo && y > 2.5 && ny < 1.0) dropInfo = { from: [+x.toFixed(3), +z.toFixed(3), +y.toFixed(3)], to: [+c.pos[0].toFixed(3), +c.pos[2].toFixed(3), +ny.toFixed(3)], fromY: +(y + 0.6).toFixed(3), at: dropAt(c.pos[0], c.pos[2], y + 0.6) };
            x = c.pos[0]; z = c.pos[2]; y = ny; if (y > maxY) maxY = y;
          }
        }
        return { end: [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)], maxY, blocked };
      };
      const legs = [];
      const e0 = walk([p.S, p.M, p.inside], 10); legs.push(['entrada', e0.blocked, +e0.maxY.toFixed(2)]);
      let cur = p.inside, yy = e0.end[1], maxAll = e0.maxY, blockedAll = e0.blocked;
      for (const f of p.flights) {
        const a = walk([cur, f.bottom], yy); legs.push(['hall->escada' + f.from, a.blocked, +a.maxY.toFixed(2)]); yy = a.end[1];
        const b = walk([f.bottom, f.top], yy); legs.push(['subida' + f.from, b.blocked, +b.maxY.toFixed(2)]); yy = b.end[1];
        maxAll = Math.max(maxAll, a.maxY, b.maxY); blockedAll += a.blocked + b.blocked; cur = f.top;
      }
      const reached = p.flights.length > 0 && maxAll >= p.topY - 0.6;
      results.push({ k, reached, maxY: +maxAll.toFixed(2), topY: +p.topY.toFixed(2), blocked: blockedAll, legs, drop: reached ? null : dropInfo });
      dropInfo = null;
      st.deleteEntities ? null : null;
    }
    const reachedN = results.filter(x => x.reached).length;
    return { towers: results.length, reached: reachedN, share: results.length ? +(reachedN / results.length).toFixed(3) : 0, pendingBefore: pend, results };
  `, 1500000);
  if (!r.ok) throw new Error(r.e);
  out.summary = { towers: r.r.towers, reached: r.r.reached, share: r.r.share, pendingAfter: r.r.pendingBefore };
  out.results = r.r.results;
  out.pass = r.r.towers > 0 && r.r.share >= 0.9;
  return out;
};
