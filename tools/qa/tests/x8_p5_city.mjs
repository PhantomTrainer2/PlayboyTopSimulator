// V8 (P5, 5.1-5.6) — navegador: cidade medieval monumental (medium, semente 1, relevo hills; env SIZE/SEED/RELIEF).
//  1) escada do adarve: surfaceHeightAt ao longo do eixo cresce ate o topo (+-0,05) = ameia.y + 0,18;
//  2) physics.constrain de um token: sobe a escada, atravessa o gap do lado de dentro e fica no adarve; e bloqueado no parapeito de fora, no parapeito
//     de dentro (fora do gap) e na ponta do lanço (torre/tampa) — a torre confirma a correcao do localRect (5.1);
//  3) fotos: fachada da catedral (dia e noite: rosacea emissiva e torres gemeas), escada encostada na muralha (dia) e parapeito do adarve;
//  3b) grade levadica (5.7): interact close -> constrain pelo portal bloqueado; open -> passa; folha sobe ~3,5 m; fotos aberta/fechada;
//  4) 0 programas de shader compilados em RENDER depois de settleWarm (hook PD).
// Uso: cd tools/qa && node run.mjs http://localhost:<porta> tests/x8_p5_city.mjs out/x8p5_nav
import { joinGMsys, T2, D2, ev, genMap } from './x5_d2_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 1), RELIEF = process.env.RELIEF || 'hills';
  const out = { size: SIZE, seed: SEED, relief: RELIEF, checks: {}, stairs: [], shots: [] };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); return 1;`);
  const g = await genMap(page, 'medieval-city', { size: SIZE, seed: SEED, relief: RELIEF });
  out.gen = { n: g.n, genMs: g.genMs, createMs: g.createMs, pending: g.pending };
  // ---- ajudantes de caminhada (passo de 0,12 m, como v7z_cyber_walk / x5_d3b_medcity: chao do motor + colisao)
  await ev(page, `
    const app = window.vtt, st = app.store, sid = st.viewSceneId;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: 'Andarilha P5', position: [0, 40, 0], facing: 0 })], sid);
    await new Promise(r => setTimeout(r, 1500));
    const tokId = Object.values(st.state.scenes[sid].entities).find(e => e.name === 'Andarilha P5')?.id, tk = st.entity(tokId);
    const surf = (x, z, y) => app.scenes.surfaceHeightAt(x, z, y, null);
    window.__p5 = {
      surf, tokId,
      walk(start, pts) {
        let [x, y, z] = start; const s = { blocked: 0, maxY: y, minY: y, firstBlock: null, steps: 0 };
        for (const [tx, tz] of pts) {
          const cnt = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
          for (let q = 0; q < cnt; q++) {
            const nx = x + (tx - x) / (cnt - q), nz = z + (tz - z) / (cnt - q);
            const tv = app.scenes.view(tokId); if (tv?.displayPos) tv.displayPos.set(x, y, z);
            const yg = surf(nx, nz, y + 0.6);
            const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
            if (c.blocked) { s.blocked++; if (!s.firstBlock) s.firstBlock = [+nx.toFixed(2), +y.toFixed(2), +nz.toFixed(2)]; }
            const ny = surf(c.pos[0], c.pos[2], y + 0.6);
            x = c.pos[0]; z = c.pos[2]; y = ny; s.steps++; if (y > s.maxY) s.maxY = y; if (y < s.minY) s.minY = y;
          }
        }
        s.end = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)];
        return s;
      },
    };
    return 1;`, 60000);

  const wait = await settleWarm(page, 240000);
  out.warm = { settled: wait.settled, programs: wait.programs, mode: wait.mode };
  await ev(page, PD, 60000);
  await ev(page, `window.__pd.mark('p5'); return 1;`, 10000);
  const errs0 = msgs.filter(m => /pageerror|\[error\]/i.test(m)).length;

  // ---- 1 e 2) cada escada do adarve
  const info = await ev(page, `
    const st = window.vtt.store, ents = Object.values(st.scene.entities);
    const stairs = ents.filter(e => e.kind === 'prop' && e.primitive === 'stairs' && e.name === 'Escada da muralha');
    const batts = ents.filter(e => e.primitive === 'pack:battlement' && e.params?.gap);
    return { stairs: stairs.map(e => ({ id: e.id, pos: e.position, rot: e.rotation, params: e.params, st: e.stairs })), batts: batts.map(b => ({ pos: b.position, rot: b.rotation, params: b.params })),
      cath: ents.find(e => e.primitive === 'pack:city-cathedral-deco')?.position || null };`, 60000);
  out.nStairs = info.stairs.length;
  out.checks.fourStairs = info.stairs.length >= 3;
  for (const [i, S] of info.stairs.entries()) {
    const psi = S.rot[1], dir = [Math.sin(psi), Math.cos(psi)], xl = [Math.cos(psi), -Math.sin(psi)];
    const wallDir = S.st.openSide === 'right' ? xl : [-xl[0], -xl[1]], nIn = [-wallDir[0], -wallDir[1]];
    const len = S.params.length, y0 = S.pos[1], top = S.st.top[1], foot = [S.pos[0], S.pos[2]], tp = [S.st.top[0], S.st.top[2]];
    const bt = info.batts.map(b => ({ b, d: Math.hypot(b.pos[0] - tp[0], b.pos[2] - tp[1]) })).sort((a, c) => a.d - c.d)[0]?.b;
    const WT = 2.4, off = WT / 2 + 0.78, topErr = bt ? Math.abs(top - (bt.pos[1] + 0.18)) : null;
    const res = { i, y0, top, len, steps: S.params.steps, openSide: S.st.openSide, topErr: topErr === null ? null : +topErr.toFixed(3), caps: bt?.params.caps, gap: bt?.params.gap };
    // 1) altura do chao ao longo do eixo
    const axis = await ev(page, `
      const p5 = window.__p5, A = ${JSON.stringify({ foot, dir, len, top })}, hs = [];
      for (const f of [...Array.from({ length: 48 }, (_, k) => 0.03 + k * 0.02), 0.99]) hs.push(+p5.surf(A.foot[0] + A.dir[0] * A.len * f, A.foot[1] + A.dir[1] * A.len * f, A.top + 3).toFixed(3));
      return hs;`, 30000);
    let mono = true; for (let k = 1; k < axis.length; k++) if (axis[k] < axis[k - 1] - 0.02) mono = false;
    res.axis = { first: axis[0], last: axis[axis.length - 1], monotonic: mono, lastErr: +Math.abs(axis[axis.length - 1] - top).toFixed(3) };
    // 2) token: sobe, atravessa o gap, anda no adarve, bate no parapeito de fora / de dentro / na ponta
    const A = { foot, dir, nIn, len, top, y0, tp, off };
    const w = await ev(page, `
      const p5 = window.__p5, A = ${JSON.stringify(A)};
      const P = (t, lat) => [A.tp[0] - A.dir[0] * t - A.nIn[0] * lat, A.tp[1] - A.dir[1] * t - A.nIn[1] * lat];   // t = recuo do topo, lat = para a muralha
      const r = {};
      const f0 = [A.foot[0] - A.dir[0] * 1.2, A.foot[1] - A.dir[1] * 1.2];
      r.climb = p5.walk([f0[0], p5.surf(f0[0], f0[1], A.y0 + 1.5), f0[1]], [[A.foot[0] + A.dir[0] * (A.len + 0.6), A.foot[1] + A.dir[1] * (A.len + 0.6)]]);   // empurra contra a tampa do topo: o token para no ultimo degrau
      const [px, py, pz] = [...r.climb.end];
      // do ponto a 0,3 m do topo (ultimo degrau, 0,18 m acima do topo da parede) atravessa o gap em direcao ao eixo da muralha (adarve)
      const g0 = [r.climb.end[0], r.climb.end[2]], g1 = [g0[0] - A.nIn[0] * A.off, g0[1] - A.nIn[1] * A.off];   // do ultimo degrau para o eixo da muralha
      r.cross = p5.walk([g0[0], r.climb.end[1], g0[1]], [g1]);
      // no adarve: para fora (alem do parapeito externo, 2 m) -> bloqueia
      const adY = r.cross.end[1];
      r.outer = p5.walk([g1[0], adY, g1[1]], [[g1[0] - A.nIn[0] * 2.2, g1[1] - A.nIn[1] * 2.2]]);
      // no adarve a 7 m do topo (fora do gap): para dentro (parapeito interno) -> bloqueia
      const a7 = P(7.0, A.off), a7i = P(7.0, A.off - 2.2);
      r.inner = p5.walk([a7[0], adY, a7[1]], [a7i]);
      // no adarve: ao longo do adarve para a ponta do lanco (torre ou tampa), 14 m -> bloqueia
      const e0 = g1, e1 = P(-13.0, A.off);
      r.endwall = p5.walk([e0[0], adY, e0[1]], [e1]);
      // controle: caminhar no adarve para o lado oposto (6 m) nao bloqueia
      const c1 = P(7.0, A.off);   // (e0 ja esta ~0,25 m antes do topo)
      r.free = p5.walk([e0[0], adY, e0[1]], [c1]);
      return r;`, 120000);
    const run = len / S.params.steps, vStop = (w.climb.end[0] - foot[0]) * dir[0] + (w.climb.end[2] - foot[1]) * dir[1];   // onde o token parou ao longo da escada
    res.stopMargin = { fromLastStepStart: +(vStop - (len - run)).toFixed(3), toEnd: +(len - vStop).toFixed(3), run: +run.toFixed(3) };
    res.walk = { climbBlocked: w.climb.blocked, climbEnd: w.climb.end, climbEndY: w.climb.end[1], crossBlocked: w.cross.blocked, crossEndY: w.cross.end[1], outerBlocked: w.outer.blocked, innerBlocked: w.inner.blocked, endBlocked: w.endwall.blocked, endFirst: w.endwall.firstBlock, freeBlocked: w.free.blocked, freeEndY: w.free.end[1] };
    res.pass = mono && res.axis.lastErr <= 0.05 && (topErr !== null && topErr <= 0.02) && Math.abs(w.climb.end[1] - top) <= 0.05 && w.cross.blocked === 0 && Math.abs(w.cross.end[1] - top) <= 0.12
      && w.outer.blocked > 0 && w.inner.blocked > 0 && w.endwall.blocked > 0 && w.free.blocked === 0
      && res.stopMargin.fromLastStepStart >= 0.1 && res.stopMargin.toEnd >= 0.08;   // folga de pelo menos ~0,1 m dos dois lados do degrau onde o token para (antes 0,02)
    out.stairs.push(res);
  }
  out.checks.stairsWalk = out.stairs.length > 0 && out.stairs.every(s => s.pass);

  // ---- 3) fotos
  const shot = async (name, p, t) => { await ev(page, `__t2.cam(${p.join(',')}, ${t.join(',')}); await __t2.frames(50); return 1;`); await page.waitForTimeout(2500); const f = `${outDir}/p5_${name}.png`; await page.screenshot({ path: f }); out.shots.push(f); };
  if (info.cath) {
    const c = await ev(page, `
      const ents = Object.values(window.vtt.store.scene.entities);
      const g = ents.find(e => e.primitive === 'pack:city-cathedral-deco'), r = ents.find(e => e.primitive === 'pack:city-cathedral-roof');
      const gid = g?.groupId; const door = ents.find(e => e.kind === 'door' && e.name === 'Portal da catedral' && e.groupId === gid);
      const m = window.vtt.store.scene; const M = null;
      // frente da catedral = lado do portal: direcao do centro das paredes ate o portal
      const walls = ents.filter(e => e.kind === 'wall' && e.groupId === gid), xs = walls.flatMap(w => [w.a[0], w.b[0]]), zs = walls.flatMap(w => [w.a[1], w.b[1]]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
      const dm = door ? [(door.a[0] + door.b[0]) / 2, (door.a[1] + door.b[1]) / 2] : [cx, cz];
      let fx = dm[0] - cx, fz = dm[1] - cz; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
      const y = door ? door.bottom : 0;
      return { door: dm, y, fx, fz, sx: fz, sz: -fx, cx, cz, rot: g.rotation };`, 30000);
    const P = (f, sd, up) => [c.door[0] + c.fx * f + c.sx * sd, c.y + up, c.door[1] + c.fz * f + c.sz * sd];
    out.cathedral = c;
    // a catedral fica a ~15 m do muro do castelo (o muro tapa a vista de frente, de baixo): as fotos sao de cima e de 3/4
    await shot('cathedral_front_day', P(20, 0, 22), [c.door[0], c.y + 7, c.door[1]]);
    await shot('cathedral_34_day', P(26, 12, 24), [c.door[0], c.y + 7, c.door[1]]);
    await shot('cathedral_34b_day', P(18, -14, 20), [c.door[0], c.y + 7, c.door[1]]);
    await ev(page, `const M = await import('/js/build/medievalCity.js'); const st = window.vtt.store; await st.updateScene(st.viewSceneId, { environment: M.envPreset('night') }); await __d2.sleep(2500); return 1;`);
    await shot('cathedral_front_night', P(20, 0, 22), [c.door[0], c.y + 7, c.door[1]]);
    await shot('cathedral_34_night', P(26, 12, 24), [c.door[0], c.y + 7, c.door[1]]);
    await ev(page, `const M = await import('/js/build/medievalCity.js'); const st = window.vtt.store; await st.updateScene(st.viewSceneId, { environment: M.envPreset('day') }); await __d2.sleep(2500); return 1;`);
  }
  for (const [i, S] of info.stairs.slice(0, 2).entries()) {
    const psi = S.rot[1], dir = [Math.sin(psi), Math.cos(psi)], xl = [Math.cos(psi), -Math.sin(psi)];
    const wallDir = S.st.openSide === 'right' ? xl : [-xl[0], -xl[1]], nIn = [-wallDir[0], -wallDir[1]];
    const y0 = S.pos[1], top = S.st.top[1], len = S.params.length, mid = [S.pos[0] + dir[0] * len / 2, S.pos[2] + dir[1] * len / 2], ym = (y0 + top) / 2;
    await shot(`stair${i}_city_side`, [mid[0] + nIn[0] * 12, ym + 3, mid[1] + nIn[1] * 12], [mid[0], ym, mid[1]]);
    await shot(`stair${i}_along`, [S.pos[0] - dir[0] * 9 + nIn[0] * 5, y0 + 3.2, S.pos[2] - dir[1] * 9 + nIn[1] * 5], [mid[0] + dir[0] * 2, ym + 1, mid[1] + dir[1] * 2]);
    await shot(`stair${i}_top_adarve`, [S.st.top[0] - dir[0] * 9 - nIn[0] * 1.98, top + 1.9, S.st.top[2] - dir[1] * 9 - nIn[1] * 1.98], [S.st.top[0] - nIn[0] * 1.98, top + 0.4, S.st.top[2] - nIn[1] * 1.98]);
  }

  // ---- 3b) grade levadica (5.7): fechar -> bloqueia; abrir -> passa; a folha sobe ~3,5 m; fotos; abre/fecha sem compilar shader
  const gi = await ev(page, `
    const st = window.vtt.store, ents = Object.values(st.scene.entities);
    const d = ents.find(e => e.kind === 'door' && e.doorType === 'portcullis'), b = ents.find(e => e.primitive === 'pack:city-barbican');
    if (!d) return null;
    const M = [(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2], dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1], L = Math.hypot(dx, dz);
    let n = [-dz / L, dx / L]; if (n[0] * (M[0]) + n[1] * (M[1]) < 0) n = [-n[0], -n[1]];   // n aponta para FORA da cidade
    return { id: d.id, M, n, state: d.state, bottom: d.bottom, height: d.height, by: b.position[1], grate: b.params.grate };`, 30000);
  if (gi) {
    const leafY = () => ev(page, `const v = window.vtt.scenes.view('${gi.id}'); return v?.parts?.leaves?.[0] ? +v.parts.leaves[0].obj.position.y.toFixed(2) : null;`, 15000);
    const cross = (fromOut) => ev(page, `
      const p5 = window.__p5, G = ${JSON.stringify(gi)}, s = ${fromOut ? 1 : -1};
      const A = [G.M[0] + G.n[0] * 2.6 * s, G.M[1] + G.n[1] * 2.6 * s], B = [G.M[0] - G.n[0] * 2.6 * s, G.M[1] - G.n[1] * 2.6 * s];
      const r = p5.walk([A[0], p5.surf(A[0], A[1], G.bottom + 3), A[1]], [B]);
      r.crossed = Math.hypot(r.end[0] - B[0], r.end[2] - B[1]) < 0.3; return r;`, 60000);
    const act = async (a) => { await ev(page, `await window.vtt.store.interact('${gi.id}', '${a}'); return 1;`, 30000); await page.waitForTimeout(6500); };
    const G = { door: { state: gi.state, bottom: gi.bottom, barbicanY: gi.by, height: gi.height, lintelGap: +((gi.by + 5.2) - (gi.bottom + gi.height)).toFixed(3), grateOff: gi.grate === false, leafYInitial: await leafY() } };
    await act('close'); G.closed = { state: (await ev(page, `return window.vtt.store.entity('${gi.id}').state;`)), leafY: await leafY(), walkOut: await cross(true), walkIn: await cross(false) };
    const camG = (up) => [gi.M[0] + gi.n[0] * 9, gi.bottom + up, gi.M[1] + gi.n[1] * 9];
    await shot('portcullis_closed', camG(2.2), [gi.M[0], gi.bottom + 3.6, gi.M[1]]);
    await act('open'); G.open = { state: (await ev(page, `return window.vtt.store.entity('${gi.id}').state;`)), leafY: await leafY(), walkOut: await cross(true), walkIn: await cross(false) };
    await shot('portcullis_open', camG(2.2), [gi.M[0], gi.bottom + 3.6, gi.M[1]]);
    for (let k = 0; k < 2; k++) { await act('close'); await act('open'); }   // ciclos extras para o contador de programas
    G.pass = G.door.grateOff && G.door.lintelGap <= 0 && G.door.lintelGap >= -0.25 && G.closed.state === 'closed' && G.closed.leafY <= 0.2 && G.closed.walkOut.blocked > 0 && G.closed.walkIn.blocked > 0
      && G.open.state === 'open' && G.open.leafY >= 3.3 && G.open.walkOut.blocked === 0 && G.open.walkIn.blocked === 0 ;
    out.portcullis = G; out.checks.portcullis = G.pass;
  } else out.checks.portcullis = false;

  // ---- 4) programas de shader em RENDER depois do aquecimento
  const rep = await ev(page, `return window.__pd.report('p5', { full: true });`, 30000);
  out.progs = { fresh: rep.fresh?.length ?? 0, byVia: rep.byVia, render: (rep.fresh || []).filter(f => f.via === 'RENDER').map(f => ({ name: f.name, closestDiff: f.closestDiff, users: f.users, stack: (f.stack || []).slice(0, 4) })) };
  out.progs.renderLog = await ev(page, `return (window.__pdLog || []).filter(x => x.via === 'RENDER').slice(-4).map(x => ({ name: x.name, frame: x.frame, obj: x.obj, mat: x.mat, objMat: x.objMat, ancestors: x.ancestors, flags: x.objFlags }));`, 15000);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(errs0, errs0 + 15);
  out.checks.noRenderPrograms = (rep.byVia?.RENDER || 0) === 0;
  out.checks.noErrors = out.errors.length === 0;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
