// V8 (D3b): cópia de v8w2_C_towers.mjs com a altura inicial do chão lida a partir de 80 m (a cidadela monumental fica acima dos 10 m fixos do original).
// V8 W2-C2: torres medievais. Gera a cidade (SIZE, SEED) como o gerador da mesa (t.gen), confere que cada torre tem
// porta e conteúdo em TODOS os andares, e anda pelo trajeto REAL: rua → porta → hall → escada (entidade 'stairs' com
// extra.stairs: bottom/top) → patamar → próxima escada → topo. Passo a passo (0,12 m) com o chão do motor
// (surfaceHeightAt) e a colisão (physics.constrain), como v7z_cyber_walk. pass = todas as torres com conteúdo e
// >= 90% das torres chegam ao topo sem bloqueio.
// Env: SIZE (padrão medium), SEED (padrão 1). Ex.: SEED=1 node run.mjs http://localhost:3700 tests/v8w2_C_towers.mjs out/v8w2C_towers
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 1);

export default async ({ page, base, msgs }) => {
  const out = { size: SIZE, seed: SEED, checks: {} };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.mods(); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 120000);
  const r = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene, createEntity } = await import('/js/shared/entities.js');
    const { FLOOR_H, stairPath } = await import('/js/engine/levels.js');
    const { generateMap } = await import('/js/engine/generators.js');
    const { createInBatches } = await import('/js/ui/generatorDialog.js');
    globalThis.__legacyMedCity = ${process.env.LEGACY ? "true" : "false"};   // D3b: LEGACY=1 compara com o gerador antigo
    const m = generateMap('medieval-city', { size: '${SIZE}', seed: ${SEED} });
    // portas das torres abertas JÁ na criação (a física lê o estado ao montar a cena)
    for (const e of m.entities) if (e.kind === 'door' && /^Porta da (torre|prisão)$/.test(e.name || '')) e.state = 'open';
    const scr = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'Torres QA' }) });
    await createInBatches(app, m.entities, scr.id);
    st.viewScene(scr.id); await app.socket.request('scene.activate', { id: scr.id });
    await t.sleep(2500);
    // V8-W2 C5: a malha dos props só existe depois de montada (buildPrimitive + warmObject, assíncrono). Sem esperar,
    // o piso/escada do térreo ficam fora do índice de superfícies e o token anda "no escuro". Espera até zerar (ou estabilizar).
    const pendingProps = () => [...app.scenes.views.values()].filter(v => (v.e?.kind === 'prop' || v.e?.kind === 'model') && !v.content && !v._shadowOnly).length;
    const pendingBefore = pendingProps(); let pend = pendingBefore, stable = 0, tWait = Date.now();
    while (pend > 0 && Date.now() - tWait < 240000) { await t.sleep(1000); const now = pendingProps(); stable = now === pend ? stable + 1 : 0; pend = now; if (stable >= 15) break; }
    const pendingAfter = pend, waitMs = Date.now() - tWait;
    await t.sleep(1000);
    const ents = Object.values(st.scene.entities);
    const doors = ents.filter(e => e.kind === 'door' && /^Porta da (torre|prisão)$/.test(e.name || ''));
    const info = doors.map(d => {
      const same = ents.filter(e => e.groupId === d.groupId);
      const roof = same.find(e => e.roof && e.footprint);
      const levels = [...new Set(same.filter(e => (e.kind === "prop" && !e.roof) || e.kind === "stairs").map(e => e.level ?? 0))].sort((a, b) => a - b);
      const content = levels.map(L => same.filter(e => (e.level ?? 0) === L && e.kind === 'prop' && !/^(Porta|Janela|Parede)/.test(e.name || '')).length);
      const stairs = same.filter(e => e.stairs).sort((a, b) => a.stairs.fromLevel - b.stairs.fromLevel);
      return { g: d.groupId, door: d, roof: !!roof, fp: roof ? roof.footprint : null, contentByLevel: content, floors: levels.length, stairs, chests: same.filter(e => e.interact?.type === 'chest').length };
    });
    const noContent = info.filter(t => t.contentByLevel.some(c => c === 0) || t.stairs.length < t.floors - 1);
    const plans = info.map(t => {
      const f = t.fp, C = [(f.minX + f.maxX) / 2, (f.minZ + f.maxZ) / 2];
      const a = t.door.a, b = t.door.b, M = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      // normal da PAREDE da porta (a entrada é perpendicular ao batente, como o jogador faz)
      let nx = -(b[1] - a[1]), nz = (b[0] - a[0]); const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
      if (nx * (M[0] - C[0]) + nz * (M[1] - C[1]) < 0) { nx = -nx; nz = -nz; }
      return { g: t.g, S: [M[0] + nx * 2.5, M[1] + nz * 2.5], M, C, inside: [M[0] - nx * 1.2, M[1] - nz * 1.2],
        // o último degrau fica a 1 m da ponta de cima (a ponta está fora do piso de cima, junto da parede)
        flights: t.stairs.map(s => { const b = s.stairs.bottom, tp = s.stairs.top, L = Math.hypot(tp[0] - b[0], tp[2] - b[2]) || 1; const k = Math.max(0, (L - 1.0) / L); const hp = stairPath(s), path = hp ? hp.map(q => [q[0], q[2]]) : null;   // V8 D2: lance em caracol — sobe pela espiral
          return { path, posY: s.position[1], rotY: s.rotation?.[1], w: s.params?.w, len: s.params?.length, hgt: s.params?.height, from: s.stairs.fromLevel, bottom: [b[0], b[2]], top: path ? path[path.length - 1] : [b[0] + (tp[0] - b[0]) * k, b[2] + (tp[2] - b[2]) * k], topY: tp[1] }; }),
        topY: Math.max(...t.stairs.map(s => s.stairs.top[1]), 0), floors: t.floors };
    });
    window.__cwPlans = plans; window.__cwSid = st.viewSceneId;
    return { pendingBefore, pendingAfter, waitMs, total: info.length, withoutContent: noContent.length, noContentSample: noContent.slice(0, 3).map(t => ({ g: t.g, floors: t.floors, contentByLevel: t.contentByLevel, stairs: t.stairs.length })), chestsTotal: info.reduce((a, t) => a + t.chests, 0), fusedDecor: ents.filter(e => e.primitive === 'pack:tower-decor').length, n: ents.length, plans: plans.length };
  `, 900000);
  if (!r.ok) throw new Error(r.e);
  out.build = r.r;
  out.checks.allTowersHaveContent = r.r.withoutContent === 0 && r.r.total > 0;
  // andarilhas: uma por torre (a primeira NWALK, todas se 0)
  const N = Number(process.env.NWALK || 0) || r.r.plans;
  const walks = [];
  for (let k = 0; k < N; k++) {
    const w = await mainEval(page, `
      const app = window.vtt, st = app.store, p = window.__cwPlans[${k}], sid = window.__cwSid;
      const { createEntity } = await import('/js/shared/entities.js');
      const surf = (x, z) => app.scenes.surfaceHeightAt(x, z, 80, null);   // D3b: a cidadela fica a +20..+28 m (antes: origem fixa em 10 m)
      await st.createEntities([createEntity('token', { name: 'Andarilha ${k}', position: [p.S[0], surf(p.S[0], p.S[1]), p.S[1]], facing: 0 })], sid);
      await new Promise(r => setTimeout(r, 1500));
      const tokId = Object.values(st.state.scenes[sid].entities).find(e => e.name === 'Andarilha ${k}')?.id;
      const tk = st.entity(tokId);
      const blockedAt = [];
      const walk = (pts, fromY) => {
        let x = pts[0][0], z = pts[0][1];
        let y = app.scenes.surfaceHeightAt(x, z, (fromY ?? 0) + 0.3, tokId);   // V8 D2: +0,3 — o fim do lance em caracol fica na face do degrau
        const s = { blocked: 0, tooHigh: 0, maxY: y, steps: 0 };
        for (let i = 1; i < pts.length; i++) {
          const tx = pts[i][0], tz = pts[i][1];
          const n = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
          for (let q = 0; q < n; q++) {
            const nx = x + (tx - x) / (n - q), nz = z + (tz - z) / (n - q);
            const _tv = app.scenes.view(tokId); if (_tv?.displayPos) _tv.displayPos.set(x, y, z);
            const yg = app.scenes.surfaceHeightAt(nx, nz, y + 0.6, tokId);
            const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
            if (c.blocked) { s.blocked++; if (blockedAt.length < 4) { const near = (app.scenes.segments || []).filter(sg => { const ax = sg.a[0], az = sg.a[1], bx = sg.b[0], bz = sg.b[1]; const L2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1; const tt = Math.max(0, Math.min(1, ((nx - ax) * (bx - ax) + (nz - az) * (bz - az)) / L2)); return Math.hypot(ax + tt * (bx - ax) - nx, az + tt * (bz - az) - nz) < 0.9; }); blockedAt.push([+nx.toFixed(2), +nz.toFixed(2), +y.toFixed(2), i, JSON.stringify(near.slice(0, 4).map(sg => { const en = sg.id ? app.store.entity(sg.id) : null; return [en?.kind || null, en?.name || null, sg.a.map(v => +v.toFixed(2)), sg.b.map(v => +v.toFixed(2)), +(sg.bottom ?? 0).toFixed(2), +(sg.top ?? 99).toFixed(2)]; }))]); } }
            const ny = app.scenes.surfaceHeightAt(c.pos[0], c.pos[2], y + 0.6, tokId);
            if (ny - y > 0.62) s.tooHigh++;
            x = c.pos[0]; z = c.pos[2]; y = ny; s.steps++; if (y > s.maxY) s.maxY = y;
          }
        }
        s.end = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)];
        return s;
      };
      const legs = [];
      const pathIn = [p.S, p.M, p.inside];
      legs.push(["entrada", walk(pathIn, surf(p.S[0], p.S[1]))]);
      let cur = [p.inside[0], p.inside[1]], y = legs[0][1].end[1];
      for (const f of p.flights) {
        const a = walk([cur, f.bottom], y); legs.push(['hall->escada' + f.from, a]); y = a.end[1];
        const b = f.path ? walk(f.path, y) : walk([f.bottom, f.top], y); legs.push(['subida' + f.from, b]); y = b.end[1];
        cur = f.top;
      }
      const top = Math.max(...legs.map(l => l[1].maxY));
      const blocked = legs.reduce((a, l) => a + l[1].blocked, 0);
      return { k: ${k}, flights: p.flights.map(f => [f.from, f.bottom, f.top, f.posY, f.rotY, f.w, f.len, f.hgt, f.topY]), floors: p.floors, topY: +p.topY.toFixed(2), maxY: +top.toFixed(2), reachedTop: top >= p.topY - 0.6, blocked, blockedAt, legs: legs.map(([n, s]) => [n, s.blocked, +s.maxY.toFixed(2), s.end]) };
    `, 900000);
    if (!w.ok) { walks.push({ k, error: w.e }); continue; }
    walks.push(w.r);
  }
  out.walks = walks;
  const reached = walks.filter(w => w.reachedTop).length;
  out.reachedTopShare = walks.length ? +(reached / walks.length).toFixed(3) : 0;
  out.checks.reachedTopAtLeast90 = walks.length > 0 && reached / walks.length >= 0.9;
  out.checks.entryNoBlock = walks.every(w => w.legs && w.legs[0][1] === 0);
  out.checks.noErrors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).length === 0;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
