// V7 pacote Z (item 33, bloco 2) — escada rolante CARREGA tokens (servidor: server/mods/mallEscalator.js).
// Dois clientes: GM (lê posições do servidor a cada ~0,25 s) e jogadora (dona dos tokens; amostra displayPos a ~30 Hz).
// Casos:
//   up     token parado no térreo da escada 1 sobe até o andar de cima: tempo ~ (len+0,55−lz0)/0,45, y final = andar
//   down   escada 2 com escalator.dir 'down': token no alto desce até o térreo
//   walk   jogadora anda CONTRA o fluxo (drag real, 2,1 m/s por 1,5 s) em cima da escada 1; ao soltar, o ganho da
//          esteira (0,45 m/s × tempo de arrasto) soma ao passo. Critério (W4): conservação medida no servidor, sem relógio
//          do Node: enquanto há pendente, lz = clientEnd + 1,9·(ganho − pendente) (tol. 0,05 m); sem vazamento de drag/acc.
//          THROTTLE_GM=N limita a CPU da aba da mestra (teste sob carga).
//   off    (W4 S1) mestre tira o token da escada (3 m para o lado, piso de baixo): a esteira solta na hora ('left'), sem mexer
//   dead   token morto na zona não é movido
//   away   token ao lado da escada (fora da zona) não é movido
//   npc    token sem dono na zona é levado (decisão V7-Z; informativo)
//   cost   sem token na zona não há tick (escalator.stats.ticks parado); cena sem escada: nenhum tick
//   smooth amostragem do cliente da jogadora: y não cai, velocidade ≤ 1,2 m/s (sem salto: sem rubber band)
// Env: SIZE (medium), SEED (4), TAG. Saída: JSON com os passos.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 4), TAG = process.env.TAG || 'carry';
  const roomId = await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 2500));
    const escs = f.ents(e => e.kind === 'prop' && (e.primitive === 'stairs' || e.stairs) && /Escada rolante/.test(e.name || ''))
      .sort((a, b) => (a.level ?? 0) - (b.level ?? 0) || String(a.name).localeCompare(String(b.name)));
    return escs.map(e => ({ id: e.id, name: e.name, p: e.position, ry: e.rotation?.[1] || 0, len: e.params?.length ?? 6, hgt: e.params?.height ?? 3, w: e.params?.w ?? 1.2 }));`, 300000);
  if (!g.ok) return { pass: false, e: g.e };
  const escs = g.r;
  const out = { escs: escs.map(e => ({ name: e.name, hgt: e.hgt, len: e.len })), steps: {} };
  if (escs.length < 2) return { pass: false, out, why: 'precisa de 2 escadas rolantes (medium tem 2)' };

  // geometria igual a levels.js (stairEnds / stairsList): lz ao longo da rampa, a partir do térreo da escada
  const geo = e => ({ ...e, tan: e.hgt / e.len });
  const ramp = (e, lz, lx = 0) => [+(e.p[0] + lx * Math.cos(e.ry) + lz * Math.sin(e.ry)).toFixed(3), +(e.p[2] - lx * Math.sin(e.ry) + lz * Math.cos(e.ry)).toFixed(3)];
  const lzOf = (e, x, z) => (x - e.p[0]) * Math.sin(e.ry) + (z - e.p[2]) * Math.cos(e.ry);
  const yOn = (e, lz) => +(e.p[1] + lz * e.tan + 0.055).toFixed(3);
  // E0 (subida, andar 2→3) e E1 (descida, andar 1→2). O topo da escada 1→2 encosta numa parede da geometria atual do
  // shopping (a linha livre bloqueia o último passo): por isso a subida usa a escada 2→3 (ver agents.md, V7-Z).
  const E0 = geo(escs[1]), E1 = geo(escs[0]);
  const topPt = e => { const [x, z] = ramp(e, e.len + 0.55); return [x, +(e.p[1] + e.hgt).toFixed(3), z]; };
  const botPt = e => { const [x, z] = ramp(e, -0.55); return [x, +e.p[1].toFixed(3), z]; };

  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pid = (await mainEval(page, `return Object.values(window.vtt.store.state.users).find(u => u.role === 'player').id;`)).r;
  const mk = (name, pos, extra = {}) => mainEval(page, `
    const st = window.vtt.store; const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('token', { name: ${JSON.stringify(name)}, position: ${JSON.stringify(pos)}, ownerIds: ${extra.npc ? '[]' : `[${JSON.stringify(pid)}]`}${extra.pose ? `, pose: ${JSON.stringify(extra.pose)}` : ''} })]);
    return Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === ${JSON.stringify(name)})?.id ?? null;`);
  const get = (id) => mainEval(page, `const e = window.vtt.store.entity(${JSON.stringify(id)}); return e ? e.position : null;`);
  const wait = ms => mainEval(page, `await new Promise(r => setTimeout(r, ${ms})); return 1;`, ms + 30000);
  const stats = () => mainEval(page, `return await window.vtt.socket.request('escalator.stats', {});`).then(r => r.r);

  // ---- 1) up: token parado no térreo da escada 1 (lz = 0,3 m)
  const lz0 = 0.3;
  const tCreate = Date.now();
  // V8: custo do tick medido só na janela em que o token sobe (o acumulado do servidor vem de todos os testes anteriores)
  const sUp0 = await stats();
  const up = (await mk('Subindo', [ramp(E0, lz0)[0], yOn(E0, lz0) - 0.055, ramp(E0, lz0)[1]])).r;
  out.upId = up;
  await P.page.waitForTimeout(800);
  await mainEval(P.page, `
    // V8: amostra por QUADRO (rAF), não por setInterval: o displayPos só anda no quadro (tick); se o quadro para (máquina
    // compartilhada), a interpolação do cliente salta de uma vez (k = 1 para dt grande, de propósito). Esse salto é do
    // quadro parado, não da esteira: o critério ignora intervalos entre quadros > 100 ms (como já fazia com o relógio).
    window.__samp = []; const id = ${JSON.stringify(up)}; window.__sampOn = true;
    const loop = () => { if (!window.__sampOn) return; const v = window.vtt.scenes.view(id); if (v) window.__samp.push([performance.now(), v.displayPos.x, v.displayPos.y, v.displayPos.z]); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
    return 1;`);
  let tUp = null, last = null;
  const trace = [];
  while (Date.now() - tCreate < 26000) {
    const p = (await get(up)).r;
    if (!p) break;
    last = p; trace.push([+((Date.now() - tCreate) / 1000).toFixed(2), p[0], p[1], p[2]]);
    const ex0 = topPt(E0);
    if (Math.hypot(p[0] - ex0[0], p[2] - ex0[2]) < 0.03 && Math.abs(p[1] - ex0[1]) < 0.03) { tUp = (Date.now() - tCreate) / 1000; break; }
    await wait(300);
  }
  const sUp1 = await stats();
  const upMeanMs = sUp1 && sUp0 && sUp1.ticks > sUp0.ticks ? (sUp1.sumMs - sUp0.sumMs) / (sUp1.ticks - sUp0.ticks) : null;
  out.steps.up = { t: tUp, upMeanMs: upMeanMs != null ? +upMeanMs.toFixed(4) : null, last, exit: topPt(E0), lz: last ? +lzOf(E0, last[0], last[2]).toFixed(3) : null, trace: trace.filter((_, i) => i % 4 === 0).slice(0, 14) };
  await mainEval(P.page, `window.__sampOn = false; return 1;`);
  const samp = (await mainEval(P.page, `return window.__samp;`)).r || [];
  let backY = 0, maxV = 0, maxJump = 0, stalled = 0;
  for (let i = 1; i < samp.length; i++) {
    const [t0s, x0, y0, z0] = samp[i - 1], [t1s, x1, y1, z1] = samp[i];
    const dtS = Math.max(0.001, (t1s - t0s) / 1000), dxz = Math.hypot(x1 - x0, z1 - z0);
    // intervalo > 100 ms = a aba do cliente travou (amostra de 33 ms virou 300 ms sob carga): não é salto da esteira
    if (dtS > 0.1) { stalled++; continue; }
    if (y1 < y0 - 0.01) backY = Math.max(backY, y0 - y1);
    maxV = Math.max(maxV, dxz / dtS);
    maxJump = Math.max(maxJump, dxz);
  }
  // V8 (diagnóstico do salto): amostras em volta do maior salto (t, x, y, z)
  let jAt = -1, jMax = 0;
  for (let i = 1; i < samp.length; i++) { const d = Math.hypot(samp[i][1] - samp[i - 1][1], samp[i][3] - samp[i - 1][3]); if (d > jMax) { jMax = d; jAt = i; } }
  out.steps.smooth = { n: samp.length, stalled, backY: +backY.toFixed(4), maxSpeed: +maxV.toFixed(3), maxJump: +maxJump.toFixed(4),
    jumpAround: jAt > 0 ? samp.slice(Math.max(0, jAt - 4), jAt + 3).map(([t, x, y, z]) => [+(t % 100000).toFixed(0), +x.toFixed(3), +y.toFixed(3), +z.toFixed(3)]) : null };

  // ---- 2) down: a escada 2 vira 'down' (GM) e o token do alto desce até o térreo
  await mainEval(page, `await window.vtt.store.updateEntity(${JSON.stringify(escs[0].id)}, { escalator: { dir: 'down' } }); return 1;`);
  const lzD = E1.len - 0.6;
  const tCreateD = Date.now();
  const dn = (await mk('Descendo', [ramp(E1, lzD)[0], yOn(E1, lzD) - 0.055, ramp(E1, lzD)[1]])).r;
  let tDn = null, lastD = null;
  while (Date.now() - tCreateD < 26000) {
    const p = (await get(dn)).r; if (!p) break;
    lastD = p;
    const ex1 = botPt(E1);
    if (Math.hypot(p[0] - ex1[0], p[2] - ex1[2]) < 0.03 && Math.abs(p[1] - ex1[1]) < 0.03) { tDn = (Date.now() - tCreateD) / 1000; break; }
    await wait(300);
  }
  out.steps.down = { t: tDn, last: lastD, exit: botPt(E1) };
  // V8 (diagnóstico): motivo que o servidor registrou para o token da descida (dbg.why) e se ele foi carregado
  { const sd = await stats(); out.steps.down.dbg = { why: sd?.dbg?.why ?? null, carried: sd?.dbg?.carried ?? null, armed: sd?.dbg?.armed }; }

  // ---- 3) walk: token no meio da escada 1 (carregado pela esteira); a jogadora anda para baixo (contra o fluxo) 1,5 s
  const midLz = 3.0;
  const wk = (await mk('Contra', [ramp(E0, midLz)[0], yOn(E0, midLz) - 0.055, ramp(E0, midLz)[1]])).r;
  await wait(1000);
  const before = (await get(wk)).r;
  out.steps.walkBefore = before ? +lzOf(E0, before[0], before[2]).toFixed(3) : null;
  const thrG = Number(process.env.THROTTLE_GM || 0);
  const cdpG = thrG > 1 ? await page.context().newCDPSession(page) : null;
  if (cdpG) await cdpG.send('Emulation.setCPUThrottlingRate', { rate: thrG });
  await mainEval(page, `
    window.__ws = []; window.__wsOn = true;
    const id = ${JSON.stringify(wk)}, so = window.vtt.socket;
    (async () => { while (window.__wsOn) {
      let x = null; try { x = await so.request('escalator.stats', {}); } catch { }
      const c = x?.dbg?.carried?.[id] || null, lg = x?.dbg?.lastGain;
      window.__ws.push({ t: Date.now(), lz: c ? c.lz : null, pend: c ? (c.pend || 0) : null, drag: (x?.dbg?.drags || []).includes(id),
        acc: x?.dbg?.accum?.[id] ?? null, why: x?.dbg?.why?.[id] ?? null, gain: lg && lg.id === id ? lg : null });
      await new Promise(r => setTimeout(r, 80)); } })();
    return 1;`);
  await mainEval(P.page, `
    window.__walkRes = null;
    const id = ${JSON.stringify(wk)}, it = window.vtt.interaction, st = window.vtt.store;
    const v = window.vtt.scenes.view(id); const e0 = st.entity(id);
    const dir = { x: -Math.sin(${E0.ry}), z: -Math.cos(${E0.ry}) }; // − (direção da rampa): contra o fluxo
    const sp = 2.1, dt = 33, n = Math.round(1500 / dt);
    (async () => {
      let p = v.displayPos.toArray(); const t0 = performance.now();
      for (let i = 0; i < n; i++) {
        p = [p[0] + dir.x * sp * dt / 1000, p[1], p[2] + dir.z * sp * dt / 1000];
        v.dragging = true; v.displayPos.set(...p); v.targetPos.copy(v.displayPos);
        it._sendDrag(id, p.map(x => +x.toFixed(3)), e0.facing, false, true);
        await new Promise(r => setTimeout(r, dt));
      }
      v.dragging = false;
      await st.moveToken(id, p.map(x => +x.toFixed(3)), e0.facing);
      window.__walkRes = { end: p, secs: (performance.now() - t0) / 1000 };
    })();
    return 1;`);
  const wsamp = []; const tw = Date.now();
  let walkRes = null;
  while (Date.now() - tw < 12000) {
    const r = (await mainEval(P.page, `return window.__walkRes;`)).r;
    const s = (await mainEval(page, `
      const e = window.vtt.store.entity(${JSON.stringify(wk)});
      const x = await window.vtt.socket.request('escalator.stats', {});
      return { pos: e?.position ?? null, acc: x?.dbg?.accum?.[${JSON.stringify(wk)}] ?? null, car: !!x?.dbg?.carried?.[${JSON.stringify(wk)}] };`)).r;
    wsamp.push({ t: +((Date.now() - tw) / 1000).toFixed(2), lz: s?.pos ? +lzOf(E0, s.pos[0], s.pos[2]).toFixed(3) : null, acc: s?.acc ?? null, car: s?.car });
    if (r) { walkRes = r; break; }
    await wait(250);
  }
  out.walkSamples = wsamp.filter((_, i) => i % 2 === 0).slice(0, 16);
  // W4 (item 33): sem relógio do Node. No mesmo tick o servidor anda 0,45·dt e entrega 0,5·dt do pendente, então
  // enquanto há pendente: lz = clientEnd + 1,9·(ganho − pendente), com qualquer carga.
  const K = 1 + 0.45 / 0.5;
  const ws = (await mainEval(page, `
    const t0 = Date.now();
    const done = () => { const w = window.__ws; let g = null;
      for (let i = w.length - 1; i >= 0 && !g; i--) g = w[i].gain;
      if (!g) return false;
      const post = w.filter(s => s.gain && s.gain.t === g.t);
      return post.some(s => s.lz == null && /^exit@/.test(s.why || '')) || post.filter(s => s.pend === 0).length >= 3; };
    while (Date.now() - t0 < 12000 && !done()) await new Promise(r => setTimeout(r, 100));
    window.__wsOn = false; return window.__ws;`, 60000)).r || [];
  if (cdpG) await cdpG.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const gRec = [...ws].reverse().find(s => s.gain)?.gain ?? null, gain = gRec?.acc ?? null;
  const lzEnd = walkRes ? lzOf(E0, walkRes.end[0], walkRes.end[2]) : null;
  const post = gRec ? ws.filter(s => s.gain && s.gain.t === gRec.t) : [];
  const deliv = post.filter(s => s.lz != null && s.pend > 0 && gain - s.pend > 1e-3);
  const conserveErr = deliv.length && lzEnd != null ? Math.max(...deliv.map(s => Math.abs(s.lz - (lzEnd + K * (gain - s.pend))))) : null;
  const firstDone = post.find(s => s.lz != null && s.pend === 0);
  const afterErr = firstDone && lzEnd != null ? firstDone.lz - (lzEnd + K * gain) : null;
  const exited = post.some(s => s.lz == null && /^exit@/.test(s.why || ''));
  const leak = gRec ? post.some(s => s.t > gRec.t + 500 && (s.drag || s.acc != null)) : false;
  const accLast = Math.max(0, ...wsamp.map(s => s.acc ?? 0));
  const accRate = walkRes?.secs && gain != null ? gain / walkRes.secs : null;
  out.steps.walk = { before: out.steps.walkBefore, clientEnd: lzEnd != null ? +lzEnd.toFixed(3) : null, secs: walkRes?.secs != null ? +walkRes.secs.toFixed(2) : null,
    accLast: +accLast.toFixed(3), gainSrv: gain, accRate: accRate != null ? +accRate.toFixed(3) : null, nDeliv: deliv.length,
    conserveErr: conserveErr != null ? +conserveErr.toFixed(4) : null, afterErr: afterErr != null ? +afterErr.toFixed(4) : null,
    pendZeroS: firstDone ? +((firstDone.t - gRec.t) / 1000).toFixed(2) : null, exited, leak, thrG };

  // ---- 3b) off (W4 S1): o mestre tira o token da escada (3 m para o lado, piso de baixo): a esteira solta na hora
  const offId = (await mk('Fora', [ramp(E0, 3.0)[0], yOn(E0, 3.0) - 0.055, ramp(E0, 3.0)[1]])).r;
  await wait(1000);
  const pOff = (await get(offId)).r;
  const lzO = lzOf(E0, pOff[0], pOff[2]);
  const offTo = ramp(E0, lzO, 3.0);
  await mainEval(page, `window.vtt.store.moveToken(${JSON.stringify(offId)}, [${offTo[0]}, ${+(E0.p[1] + 0.02).toFixed(3)}, ${offTo[1]}], 0); return 1;`);
  await wait(400);
  const o0 = (await get(offId)).r;
  await wait(1500);
  const o1 = (await get(offId)).r;
  const so = await stats();
  out.steps.off = { moved: o0 && o1 ? +Math.hypot(o1[0] - o0[0], o1[2] - o0[2]).toFixed(4) : null, dy: o1 ? +(o1[1] - (E0.p[1] + 0.02)).toFixed(4) : null,
    why: so?.dbg?.why?.[offId] ?? null, carried: !!so?.dbg?.carried?.[offId] };

  // ---- 4) morto / fora da zona / sem dono (informativo)
  const dead = (await mk('Morto', [ramp(E0, 2.0)[0], yOn(E0, 2.0) - 0.055, ramp(E0, 2.0)[1]], { pose: 'dead' })).r;
  const aw = (await mk('Ao lado', [ramp(E0, 2.0, 2.6)[0], yOn(E0, 2.0) - 0.055, ramp(E0, 2.0, 2.6)[1]])).r;
  const npc = (await mk('NPC da esteira', [ramp(E0, 1.5)[0], yOn(E0, 1.5) - 0.055, ramp(E0, 1.5)[1]], { npc: true })).r;
  const d0 = (await get(dead)).r, a0 = (await get(aw)).r;
  await wait(3000);
  const d1 = (await get(dead)).r, a1 = (await get(aw)).r, n1 = (await get(npc)).r;
  out.steps.dead = { moved: d0 && d1 ? +Math.hypot(d1[0] - d0[0], d1[2] - d0[2]).toFixed(4) : null };
  out.steps.away = { moved: a0 && a1 ? +Math.hypot(a1[0] - a0[0], a1[2] - a0[2]).toFixed(4) : null };
  out.steps.npc = { lzStart: 1.5, lzAfter3s: n1 ? +lzOf(E0, n1[0], n1[2]).toFixed(3) : null };

  // ---- 5) custo: sem token na zona não há tick (cena com escada, ninguém na zona). Tira os tokens de teste da zona.
  await mainEval(page, `
    const sid = window.vtt.store.viewSceneId;
    const ids = Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'token' && ['Subindo', 'Descendo', 'Contra', 'Morto', 'Ao lado', 'NPC da esteira', 'Fora'].includes(e.name)).map(e => e.id);
    await window.vtt.socket.request('entity.delete', { sceneId: sid, ids });
    return ids.length;`);
  await wait(1500);
  const s0 = await stats();
  await wait(3000);
  const s1 = await stats();
  out.steps.cost = { ticks0: s0?.ticks, ticks1: s1?.ticks, timers: s1?.timers, meanMs: s1?.meanMs, maxMs: s1?.maxMs, writes: s1?.writes, writeMs: s1?.writeMs, why: s1?.dbg?.why };
  // cena sem escada: um token andando não arma tick
  await mainEval(page, `await window.__f.clear(); await new Promise(r => setTimeout(r, 800)); return 1;`);
  const bare = (await mainEval(page, `
    const { createEntity } = await import('/js/shared/entities.js');
    await window.vtt.store.createEntities([createEntity('token', { name: 'Sem escada', position: [0, 0.02, 0] })]);
    return Object.values(window.vtt.store.scene.entities).find(e => e.name === 'Sem escada')?.id ?? null;`)).r;
  const sb0 = await stats();
  await mainEval(page, `await window.vtt.store.updateEntity(${JSON.stringify(bare)}, { position: [1.0, 0.02, 0.5] }); return 1;`);
  await wait(2500);
  const sb1 = await stats();
  out.steps.noStairs = { ticks0: sb0?.ticks, ticks1: sb1?.ticks };

  const checks = (() => {
    const u = out.steps.up, d = out.steps.down, w = out.steps.walk;
    // tempo esperado = distância até a saída / 0,45 m/s (física da esteira). Janela: 0,85× a 1,3× + 1 s, porque o
    // tick do servidor atrasa sob carga (máquina compartilhada) e o clamp de dt (0,25 s) faz a esteira perder tempo.
    const win = (dist) => { const E = dist / 0.45; return [0.85 * E, 1.3 * E + 1]; };
    const [uLo, uHi] = win((E0.len + 0.55) - lz0), [dLo, dHi] = win(lzD + 0.55);
    out.expect = { upS: [+uLo.toFixed(1), +uHi.toFixed(1)], downS: [+dLo.toFixed(1), +dHi.toFixed(1)] };
    const upOk = u.t != null && u.t >= uLo && u.t <= uHi && u.last && Math.abs(u.last[1] - (E0.p[1] + E0.hgt)) < 0.05
      && Math.hypot(u.last[0] - u.exit[0], u.last[2] - u.exit[2]) < 0.08;
    const dnOk = d.t != null && d.t >= dLo && d.t <= dHi && d.last && Math.abs(d.last[1] - E1.p[1]) < 0.05;
    // andou contra o fluxo (ao menos 2 m para trás) e o ganho entregue ao soltar conserva (medido no servidor, sem relógio do Node)
    const TOL_W = 0.05;
    // accRate só confere sanidade (ganho = Σdt do servidor com clamp; secs = relógio da jogadora; já se mediu 0,343)
    const walkOk = w.gainSrv != null && w.clientEnd < w.before - 2 && w.accRate > 0.15 && w.accRate < 0.6 && !w.leak
      && w.nDeliv >= 2 && w.conserveErr != null && w.conserveErr <= TOL_W && (w.afterErr != null ? w.afterErr >= -TOL_W : w.exited);
    const offOk = out.steps.off.moved != null && out.steps.off.moved < 0.01 && out.steps.off.dy != null && Math.abs(out.steps.off.dy) < 0.05
      && !out.steps.off.carried && /^left@/.test(out.steps.off.why || '');
    const deadOk = out.steps.dead.moved != null && out.steps.dead.moved < 0.01;
    const awayOk = out.steps.away.moved != null && out.steps.away.moved < 0.01;
    const costOk = out.steps.cost.ticks0 != null && out.steps.cost.ticks0 === out.steps.cost.ticks1;
    const noStairsOk = out.steps.noStairs.ticks0 != null && out.steps.noStairs.ticks0 === out.steps.noStairs.ticks1;
    // sem rubber band: nada de recuo em y e nenhum salto > 12 cm entre amostras (~30 Hz; a esteira anda 1,5 cm por quadro)
    const smoothOk = out.steps.smooth.n > 100 && out.steps.smooth.backY < 0.02 && out.steps.smooth.maxJump < 0.12;
    const tickOk = out.steps.up.upMeanMs != null && out.steps.up.upMeanMs <= 1.0; // ≤ 1 ms médio por tick, janela com o token subindo
    out.checks = { upOk, dnOk, walkOk, deadOk, awayOk, costOk, noStairsOk, smoothOk, tickOk, offOk, npcInfo: 'token sem dono é levado pela esteira (decisão V7-Z, ver agents.md)' };
    return upOk && dnOk && walkOk && deadOk && awayOk && costOk && noStairsOk && smoothOk && tickOk && offOk;
  })();
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  return { pass: checks && !bad.length, out, bad: bad.slice(0, 5) };
};
