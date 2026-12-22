// V9 (2.2f) — sair da água pela margem (nunca preso em rio/lago). Mapa gerado de verdade (MAP, padrão 'medieval-city').
//  A) varredura: pontos da borda de cada água do mapa → altura da margem (raio de cima), altura do nadador (boneco),
//     o que a regra atual faz (swim.js: sobe se margem − pés ≤ 1,75 m, com raio a partir de pés + 1,9 m) e se há parede no caminho.
//  B) nado de verdade em até 4 bordas (as piores + 1 de controle): nadador a ~1 m da borda olhando para a terra, segura W 3,5 s;
//     se continuar na água, W + Espaço por 1,5 s. Aceite: margem alcançável (≤ 1,3 m acima da água, sem parede) → termina fora da
//     água, de pé na margem; margem alta demais/parede → pode ficar na água, mas NUNCA sai por baixo do mapa.
// Prints: f2b-water-*.png
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, sleep, useDnd, mkChar, maybeOld, watch, takeWatch, placeFollow, T } from './y9_f2b_lib.mjs';

/**
 * C) Espaço na água: lago montado à mão com uma borda 0,8 m acima da água (sai pulando). Vivo sai; morto não sai (jogadora e mestre);
 * Caído não sai para a jogadora e sai para o mestre; portão de movimento fechado (fora do turno) não sai. Lago e laje são apagados no fim.
 */
async function exitGate({ page, browser, base, roomId, msgs }) {
  const P = await joinAsPlayer(browser, base, roomId, 'Nadador', msgs);
  const pid = await ev(page, `return Object.values(window.vtt.store.state.users).find(u => u.name === 'Nadador').id;`);
  const C = await mkChar(page, { name: 'Afogada', pos: [0, 0, 10], owner: pid, hp: 30 });
  const J = JSON.stringify, id = C.id;
  const ids = await ev(page, `
    const app = window.vtt, st = app.store, { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([
      createEntity('water', { name: 'Lago C', position: [0, 0.15, 0], size: [12, 8], depth: 2.5 }),
      createEntity('prop', { name: 'Borda C', primitive: 'floor', params: { w: 3, d: 6, thickness: 0.2, material: 'stone' }, position: [7.2, 0.95, 0], collider: 'none' })]);
    await new Promise(r => setTimeout(r, 2500));
    return r.ids;`);
  const start = await ev(page, `
    const app = window.vtt, e = app.store.entity(${J(id)});
    for (let x = 5.4; x > 3.5; x -= 0.1) { const t = app.water.world.tokenWater(e, x, 0, -0.8); if (t && t.swim) return { x: +x.toFixed(2), floatY: +t.floatY.toFixed(3), depth: +t.depth.toFixed(2) }; }
    return null;`);
  const out = { start, cases: {} };
  if (start) {
    const one = async (who, cond, gate = false) => {
      const pg = who === 'mestre' ? page : P.page;
      // a borda carrega em cada aba no seu tempo: sem ela não há margem para sair
      await ev(pg, `for (let i = 0; i < 120 && window.vtt.scenes.surfaceHeightAt(6.05, 0, 2.5) < 0.9; i++) await new Promise(r => setTimeout(r, 250)); return 1;`);
      await ev(page, `
        const app = window.vtt, st = app.store;
        await app.socket.request('actor.update', { id: ${J(C.actorId)}, changes: { effects: [] } });
        app.cameras.setMode('orbit');
        await st.updateEntity(${J(id)}, { position: [${start.x}, ${start.floatY}, 0], facing: 0, pose: 'swim' });
        await new Promise(r => setTimeout(r, 300));
        ${cond ? `await app.socket.request('actor.update', { id: ${J(C.actorId)}, changes: { effects: [{ id: 'qa', conditionId: ${J(cond)}, name: ${J(cond)} }] } });` : ''}
        return 1;`);
      await sleep(700);
      const pre = await ev(pg, `
        const app = window.vtt, v = app.scenes.view(${J(id)});
        v.dragging = false; v.displayPos.set(${start.x}, ${start.floatY}, 0); v.targetPos.copy(v.displayPos); v.e.facing = 0;
        app.cameras.setMode('follow', { view: v });
        ${gate ? `window.__gate = app.interaction.moveGate; app.interaction.moveGate = () => ({ ok: false, reason: 'turno' });` : ''}
        await new Promise(r => setTimeout(r, 700));
        v.e.facing = 0;
        await new Promise(r => setTimeout(r, 400));
        const h = document.querySelector('.swim-hint');
        return { dead: !!app.scenes.isDead(v.e), down: !!app.scenes.isDown(v.e), hint: !!h && h.style.display === '', x: +v.displayPos.x.toFixed(2) };`);
      await pg.keyboard.press('Space');
      await sleep(1800);
      const pos = await ev(pg, `const app = window.vtt, v = app.scenes.view(${J(id)}); ${gate ? 'app.interaction.moveGate = window.__gate;' : ''} const p = v.displayPos; app.cameras.setMode('orbit'); return [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)];`);
      return { ...pre, pos, saiu: pos[0] > 6 && pos[1] > 0.5 };
    };
    out.cases.vivo = await one('jogadora', null);
    out.cases.mortoJogadora = await one('jogadora', 'dead');
    out.cases.caidoJogadora = await one('jogadora', 'caido');
    out.cases.foraDoTurno = await one('jogadora', null, true);
    out.cases.mortoMestre = await one('mestre', 'dead');
    out.cases.caidoMestre = await one('mestre', 'caido');
  }
  await ev(page, `const st = window.vtt.store; await st.deleteEntities(${J([...ids, id])}); await new Promise(r => setTimeout(r, 800)); return 1;`);
  await P.ctx.close().catch(() => 0);
  const c = out.cases;
  out.ok = !!start && c.vivo.saiu && c.vivo.hint && c.mortoJogadora.dead && !c.mortoJogadora.saiu && !c.mortoJogadora.hint
    && c.caidoJogadora.down && !c.caidoJogadora.saiu && !c.caidoJogadora.hint && !c.foraDoTurno.saiu && !c.foraDoTurno.hint
    && c.mortoMestre.dead && !c.mortoMestre.saiu && c.caidoMestre.saiu;
  return out;
}

export default async ({ page, browser, outDir, base, msgs }) => {
  const MAP = process.env.MAP || 'medieval-city';
  const out = { old: await maybeOld(page), map: MAP };
  const roomId = await joinAsGM(page, base);
  await useDnd(page);
  out.C = await exitGate({ page, browser, base, roomId, msgs });
  if (process.env.ONLY === 'C') return { ...out, pass: out.C.ok };
  out.gen = await ev(page, `
    const app = window.vtt, st = app.store, G = await import('/js/engine/generators.js');
    const t0 = performance.now();
    const m = G.generateMap(${JSON.stringify(MAP)}, { size: 'small', seed: 5 });
    for (let i = 0; i < m.entities.length; i += 120) { const part = m.entities.slice(i, i + 120); try { await st.createEntities(part); } catch (err) { await new Promise(r => setTimeout(r, 3000)); await st.createEntities(part.filter(e => !st.entity(e.id))).catch(() => { }); } }
    const t1 = Date.now();
    while (Date.now() - t1 < 60000) { const ter = app.scenes.viewsOf('terrain'); if ((!ter.length || ter.every(v => v.content)) && app.scenes.viewsOf('water').length) break; await new Promise(r => setTimeout(r, 500)); }
    // margens de pedra/mureta são objetos: sem esperar o conteúdo deles a varredura muda de uma rodada para outra
    const t2 = Date.now();
    while (Date.now() - t2 < 90000) { const ps = app.scenes.viewsOf('prop'); const done = ps.filter(v => v.content).length; if (ps.length && done / ps.length > 0.97) break; await new Promise(r => setTimeout(r, 700)); }
    app.scenes.rebuildSegments?.();
    await new Promise(r => setTimeout(r, 4000));
    return { propsLoaded: app.scenes.viewsOf('prop').filter(v => v.content).length + '/' + app.scenes.viewsOf('prop').length, n: m.entities.length, ms: Math.round(performance.now() - t0), waters: app.scenes.viewsOf('water').map(v => ({ id: v.e.id, name: v.e.name, kind: v.e.waterKind || null, level: v.e.position?.[1] })) };`, 300000);
  const C = await mkChar(page, { name: 'Nadadora', pos: [0, 0, 0], hp: 60 });
  const id = C.id;
  out.scan = await ev(page, `
    const app = window.vtt, W = await import('/js/engine/water.js'), TR = await import('/js/engine/terrain.js');
    const tok = app.store.entity(${JSON.stringify(id)});
    const h = Math.max(0.4, tok.size?.[1] ?? 1.6);
    const res = { h, perWater: [], samples: [] };
    for (const v of app.scenes.viewsOf('water')) {
      const w = v.e; if (w.hidden) continue;
      let box; try { box = TR.waterWorldBox(w); } catch { box = null; }
      if (!box) continue;
      const inW = (x, z) => !!W.waterInfo(w, x, z);
      const cand = [];
      const [bx0, bz0, bx1, bz1] = box;
      const step = Math.max(1.5, Math.min(6, Math.max(bx1 - bx0, bz1 - bz0) / 40));
      for (let x = bx0; x <= bx1; x += step) for (let z = bz0; z <= bz1; z += step) {
        if (!inW(x, z)) continue;
        for (let k = 0; k < 8; k++) {
          const a = k * Math.PI / 4, dx = Math.cos(a), dz = Math.sin(a);
          if (inW(x + dx * 2.5, z + dz * 2.5)) continue;
          let s = 0; while (s < 3 && inW(x + dx * (s + 0.2), z + dz * (s + 0.2))) s += 0.2;
          cand.push({ ex: x + dx * s, ez: z + dz * s, dx, dz });
          break;
        }
      }
      // espalha até 30 amostras por água
      const pick = cand.filter((c, i) => i % Math.max(1, Math.floor(cand.length / 30)) === 0).slice(0, 30);
      let stuckH = 0, under = 0, wall = 0, ok = 0;
      for (const c of pick) {
        const wx = c.ex - c.dx * 1.0, wz = c.ez - c.dz * 1.0, lx = c.ex + c.dx * 0.8, lz = c.ez + c.dz * 0.8;
        const info = W.waterInfo(w, wx, wz); if (!info) continue;
        const level = info.level, floatY = level - h * 0.74;
        // margem "honesta": raio de nível + 1,6 m (o que um nadador alcança: até 1,3 m acima da água); bankHigh = de nível + 15 (torre, muro…)
        const bank = app.scenes.surfaceHeightAt(lx, lz, level + 1.6, null);
        const bankHigh = app.scenes.surfaceHeightAt(lx, lz, level + 15, null);
        const pred = app.scenes.surfaceHeightAt(lx, lz, floatY + 1.9, ${JSON.stringify(id)});
        // parede/árvore/objeto na altura da margem entre a água e a terra: ali ninguém sai (legítimo)
        const blocked = app.physics.constrain(tok, [wx, Math.max(bank, level) + 0.05, wz], [lx, Math.max(bank, level) + 0.05, lz]).blocked;
        let kind = 'ok';
        // isento: margem > 1,3 m acima da água, ou margem > 1 m ABAIXO da água (leito escavado que continua por baixo de outra coisa)
        if (bank - level > 1.3 || bank < level - 1.0) kind = 'alta_demais';
        else if (blocked) kind = 'parede';                                         // isento idem
        else if (bank - pred > 0.3) kind = 'por_baixo';                            // regra atual mede por baixo da borda
        else if (pred - floatY > 1.75) kind = 'alta';                              // regra atual recusa (relativa aos pés)
        if (kind === 'alta') stuckH++; else if (kind === 'por_baixo') under++; else if (kind === 'parede' || kind === 'alta_demais') wall++; else ok++;
        res.samples.push({ water: w.name, wx: +wx.toFixed(2), wz: +wz.toFixed(2), lx: +lx.toFixed(2), lz: +lz.toFixed(2), level: +level.toFixed(3), floatY: +floatY.toFixed(3), bank: +bank.toFixed(3), bankHigh: +bankHigh.toFixed(3), pred: +pred.toFixed(3), rise: +(bank - floatY).toFixed(3), blocked, kind, must: kind !== 'parede' && kind !== 'alta_demais' });
      }
      res.perWater.push({ name: w.name, kind: w.waterKind || null, n: pick.length, ok, alta: stuckH, por_baixo: under, isentos: wall });
    }
    return res;`, 240000);
  // ---------------- B) nado de verdade
  const S = out.scan.samples;
  const pickB = [];
  // obrigatórios: pior "alta", pior "por_baixo" e a pior "por_baixo" de cada água; isentos: 1 "parede" e 1 "alta_demais" (só não pode ir para baixo do mapa)
  for (const k of ['alta', 'por_baixo', 'parede', 'alta_demais']) { const s = S.filter(x => x.kind === k).sort((a, b) => b.rise - a.rise)[0]; if (s) pickB.push(s); }
  for (const wn of [...new Set(S.map(x => x.water))]) { const s = S.filter(x => x.water === wn && (x.kind === 'por_baixo' || x.kind === 'alta')).sort((a, b) => b.rise - a.rise)[0]; if (s && !pickB.includes(s)) pickB.push(s); }
  const okS = S.filter(x => x.kind === 'ok').sort((a, b) => b.rise - a.rise)[0]; if (okS) pickB.push(okS);
  await watch(page, id);
  out.B = [];
  for (const s of pickB) {
    const f = Math.atan2(s.lz - s.wz, s.lx - s.wx);
    await placeFollow(page, id, [s.wx, s.floatY, s.wz], f);
    await ev(page, `window.vtt.water?.settle?.(window.vtt.store.entity(${JSON.stringify(id)})); return 1;`);
    await sleep(1200); await takeWatch(page);
    await page.keyboard.down('KeyW'); await sleep(3500);
    let w = await takeWatch(page);
    let last = w[w.length - 1] || {};
    const afterW = { y: last.y, sw: last.sw, x: last.x, z: last.z };
    let usedSpace = false;
    if (last.sw || Math.abs(last.y - s.bank) > 0.35) { usedSpace = true; await page.keyboard.press('Space'); await sleep(1500); w = w.concat(await takeWatch(page)); last = w[w.length - 1] || {}; }
    await page.keyboard.up('KeyW'); await sleep(500);
    const fin = await ev(page, `const v = window.vtt.scenes.view(${JSON.stringify(id)}); return { y: +v.displayPos.y.toFixed(3), x: +v.displayPos.x.toFixed(3), z: +v.displayPos.z.toFixed(3), swim: !!v._wst?.fSwim, pose: v.e.pose || null, tw: (() => { const t = window.vtt.water?.world?.tokenWater?.(v.e, v.displayPos.x, v.displayPos.z, v.displayPos.y); return t ? { level: t.level, floorY: +t.floorY.toFixed(3), swim: t.swim } : null; })(), q: (() => { const q = window.vtt.water?.world?.query?.(v.displayPos.x, v.displayPos.z); return q ? { level: q.info.level, bed: q.info.bed } : null; })(), segs: window.vtt.scenes.segments.filter(sg => { const ax = sg.a[0], az = sg.a[1], bx = sg.b[0], bz = sg.b[1], px = v.displayPos.x, pz = v.displayPos.z, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)); return Math.hypot(ax + dx * t - px, az + dz * t - pz) < 3; }).slice(0, 8).map(sg => ({ id: sg.id, name: window.vtt.store.entity(sg.id)?.name, bottom: sg.bottom, top: sg.top, move: sg.move })), bankHere: +window.vtt.scenes.surfaceHeightAt(v.displayPos.x, v.displayPos.z, Math.max(v.displayPos.y, ${s.level}) + 1.6).toFixed(3) };`);
    const r = { sample: s, afterW, usedSpace, fin, trace: w.filter((_, i) => i % 6 === 0).map(q => [+q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2), q.sw, q.p, q.j]) };
    // sob o mapa = há chão logo acima dos pés (até 1,6 m acima do nível da água); obrigatório: fora da água e de pé na margem
    r.under = !fin.swim && fin.bankHere > fin.y + 0.35;
    r.ok = s.must ? (!fin.swim && !r.under && fin.y >= s.level - 0.1) : (fin.swim || (!r.under && fin.y >= s.level - 0.1));
    out.B.push(r);
    await page.screenshot({ path: `${outDir}/f2b-water-${process.env.MAP || 'medieval-city'}-${out.B.length}-${s.kind}.png` });
  }
  out.checks = { B_sai_sempre: out.B.length > 0 && out.B.every(r => r.ok), C_morto_caido_nao_saem: out.C.ok };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10);
  out.verdict = Object.fromEntries(Object.entries(out.checks).map(([k, v]) => [k, T(v)]));
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
