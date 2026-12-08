// V8 (D2, 5.2b) — torre redonda: gera o mapa 'tower' (3 variantes), abre a porta, anda de verdade (passo 0,12 m, chão do motor
// = surfaceHeightAt + colisão = physics.constrain) da rua até o topo pela escada em caracol, e tira fotos (longe, perto,
// dentro olhando para cima, topo). Confere luzes reais, programas novos e contagem de entidades.
// Env: LAYOUTS=vigia,mago,prisao  SEED=3  SIZE=medium
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const layouts = (process.env.LAYOUTS || 'vigia,mago,prisao').split(','), SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 3);
  const out = { runs: [], checks: {} };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); await import('/js/build/towers.js'); return 1;`);
  let first = true;
  for (const layout of layouts) {
    await ev(page, `await __t2.clear(); return 1;`, 120000);
    const prog0 = await ev(page, `return __d2.info().programs;`);
    const mk = await ev(page, `
      const G = await import('/js/engine/generators.js'), st = window.vtt.store;
      const m = G.generateMap('tower', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, layout: ${JSON.stringify(layout)} });
      for (const e of m.entities) if (e.kind === 'door' && /^Porta da (torre|prisão)$/.test(e.name || '')) e.state = 'open';
      const ents = structuredClone(m.entities);
      const t0 = performance.now(); const ids = [];
      for (let i = 0; i < ents.length; i += 60) { const r = await st.createEntities(ents.slice(i, i + 60)); ids.push(...(r?.ids || [])); }
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
      const s = await __d2.settle(2500);
      const kinds = __t2.count(m.entities), lights = m.entities.filter(e => e.kind === 'light').length;
      const shell = m.entities.find(e => e.primitive === 'pack:round-tower');
      return { createMs: Math.round(performance.now() - t0), n: m.entities.length, kinds, lights, pending: s.pending, shell: shell ? { R: shell.params.R, n: shell.params.n, pos: shell.position, th: shell.rotation[1] } : null, chests: m.entities.filter(e => e.interact?.type === 'chest').length };`, 300000);
    const prog1 = await ev(page, `return __d2.info().programs;`);
    const run = { layout, ...mk, programs: { before: prog0, after: prog1 } };
    if (!mk.shell) { run.error = 'sem casco redondo'; out.runs.push(run); continue; }
    // caminhada real
    const w = await ev(page, `
      const app = window.vtt, st = app.store, sid = st.viewSceneId, { R, n, pos, th: TH } = ${JSON.stringify(mk.shell)};   // V8: TH = ângulo do mundo da porta (a porta fica deslocada do eixo, como na quadrada)
      const { createEntity } = await import('/js/shared/entities.js');
      const DEG = Math.PI / 180, FL = 3, rIn = R - 0.85, rs0 = rIn - 1.25, rm = (rs0 + rIn) / 2;
      const P = (r, th) => [pos[0] + r * Math.sin(th + TH), pos[2] + r * Math.cos(th + TH)];
      const S = P(R + 2.5, 0);
      const surf = (x, z) => app.scenes.surfaceHeightAt(x, z, 20, null);
      await st.createEntities([createEntity('token', { name: 'Andarilha', position: [S[0], surf(S[0], S[1]), S[1]], facing: 0 })], sid);
      await new Promise(r => setTimeout(r, 1500));
      const tokId = Object.values(st.state.scenes[sid].entities).find(e => e.name === 'Andarilha')?.id, tk = st.entity(tokId);
      const blockedAt = [];
      const walk = (pts, fromY) => {
        let x = pts[0][0], z = pts[0][1], y = app.scenes.surfaceHeightAt(x, z, fromY ?? 0, tokId);
        const s = { blocked: 0, tooHigh: 0, maxY: y, steps: 0 };
        for (let i = 1; i < pts.length; i++) {
          const tx = pts[i][0], tz = pts[i][1], cnt = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
          for (let q = 0; q < cnt; q++) {
            const nx = x + (tx - x) / (cnt - q), nz = z + (tz - z) / (cnt - q);
            const tv = app.scenes.view(tokId); if (tv?.displayPos) tv.displayPos.set(x, y, z);
            const yg = app.scenes.surfaceHeightAt(nx, nz, y + 0.6, tokId);
            const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
            if (c.blocked) { s.blocked++; if (blockedAt.length < 6) blockedAt.push([+nx.toFixed(2), +y.toFixed(2), +nz.toFixed(2), i]); }
            const ny = app.scenes.surfaceHeightAt(c.pos[0], c.pos[2], y + 0.6, tokId);
            if (ny - y > 0.62) s.tooHigh++;
            x = c.pos[0]; z = c.pos[2]; y = ny; s.steps++; if (y > s.maxY) s.maxY = y;
          }
        }
        s.end = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)];
        return s;
      };
      const legs = [];
      legs.push(['entrada', walk([S, P(R - 0.5, 0), P(R - 1.6, 0)], 10)]);
      let y = legs[0][1].end[1];
      // até o início do lance 0 (θ = 90°), pelo centro do térreo
      legs.push(['ate-escada', walk([P(R - 1.6, 0), P(1.0, 40 * DEG), P(rm, 82 * DEG)], y)]); y = legs[1][1].end[1];
      for (let f = 0; f < n; f++) {
        const a0 = (90 + 270 * f) * DEG, pts = [];
        for (let q = 0; q <= 20 * 3; q++) pts.push(P(rm, a0 + (q / 60) * 270 * DEG));
        const r = walk(pts, y); legs.push(['lance' + f, r]); y = r.end[1];
        if (f < n - 1) continue;
      }
      // do patamar final até o centro do topo (faixa fechada da laje)
      const aEnd = (90 + 270 * n) * DEG;
      const r2 = walk([P(rm, aEnd), P(rm, aEnd + 12 * DEG), P(1.0, aEnd + 12 * DEG), P(0.2, aEnd + 12 * DEG)], y); legs.push(['topo', r2]);
      const maxY = Math.max(...legs.map(l => l[1].maxY)), blocked = legs.reduce((a, l) => a + l[1].blocked, 0), tooHigh = legs.reduce((a, l) => a + l[1].tooHigh, 0);
      return { maxY: +maxY.toFixed(2), topY: n * FL, reachedTop: maxY >= n * FL - 0.35, endY: legs[legs.length - 1][1].end[1], blocked, tooHigh, blockedAt, legs: legs.map(([nm, s]) => [nm, s.blocked, +s.maxY.toFixed(2), s.end]) };`, 600000);
    run.walk = w;
    // V8: menu "Subir/Descer" (levels.climb) em cada lance em caracol: o token vai da ponta de baixo à de cima pela espiral e volta
    run.menu = await ev(page, `
      const app = window.vtt, st = app.store, lm = app.levels, tk = Object.values(st.state.scenes[st.viewSceneId].entities).find(e => e.name === 'Andarilha');
      const flights = Object.values(st.scene.entities).filter(e => e.stairs?.helix).sort((a, b) => a.stairs.fromLevel - b.stairs.fromLevel);
      const { stairEnds } = await import('/js/engine/levels.js');
      const res = { flights: flights.length, up: [], down: [], menu: 0 };
      const view = () => app.scenes.view(tk.id);
      for (const f of flights) {
        const en = stairEnds(f);
        await st.moveToken(tk.id, en.bottom, 0); await new Promise(r => setTimeout(r, 400));
        const items = app.contextMenuProviders.flatMap(p => p({ entity: f }) || []).filter(i => /escada/i.test(i.label || ''));
        res.menu += items.length;
        await lm.climb(f);
        const p = view().displayPos;
        res.up.push({ from: f.stairs.fromLevel, endY: +p.y.toFixed(2), wantY: en.top[1], dist: +Math.hypot(p.x - en.top[0], p.z - en.top[2]).toFixed(2) });
      }
      for (const f of flights.slice().reverse()) {
        const en = stairEnds(f);
        await st.moveToken(tk.id, en.top, 0); await new Promise(r => setTimeout(r, 400));
        await lm.climb(f);
        const p = view().displayPos;
        res.down.push({ from: f.stairs.fromLevel, endY: +p.y.toFixed(2), wantY: en.bottom[1], dist: +Math.hypot(p.x - en.bottom[0], p.z - en.bottom[2]).toFixed(2) });
      }
      return res;`, 120000);
    // fotos: só na primeira variante (e perto/dentro em todas)
    const cx = mk.shell.pos[0], cz = mk.shell.pos[2], R = mk.shell.R, topY = mk.shell.n * 3;
    const shots = [['far', cx + 15, 21, cz + 19, cx, 3.0, cz], ['near', cx + 7, 2.6, cz + 9.5, cx, 3.8, cz], ['door', cx + (R + 4.3) * Math.sin(mk.shell.th) + 2.2 * Math.cos(mk.shell.th), 1.6, cz + (R + 4.3) * Math.cos(mk.shell.th) - 2.2 * Math.sin(mk.shell.th), cx + R * Math.sin(mk.shell.th), 1.4, cz + R * Math.cos(mk.shell.th)], ['inside', cx + 0.3, 1.5, cz - 0.3, cx - 1.5, 4.0, cz + 2.0], ['top', cx + R * 0.1, topY + 2.8, cz + R * 0.1 + 0.6, cx, topY + 0.3, cz - R * 0.5]];
    for (const [name, px, py, pz, tx, ty, tz] of shots) {
      if (!first && !['near', 'inside'].includes(name)) continue;
      await ev(page, `__t2.cam(${px}, ${py}, ${pz}, ${tx}, ${ty}, ${tz}); await __t2.frames(40); return 1;`);
      await page.screenshot({ path: `${outDir}/tower_${layout}_${name}.png` });
    }
    first = false;
    out.runs.push(run);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.checks.allReachedTop = out.runs.every(r => r.walk?.reachedTop);
  out.checks.noBlock = out.runs.every(r => r.walk?.blocked === 0);
  out.checks.menuClimb = out.runs.every(r => r.menu && r.menu.flights >= 2 && r.menu.menu >= r.menu.flights && r.menu.up.every(u => Math.abs(u.endY - u.wantY) < 0.35 && u.dist < 0.6) && r.menu.down.every(u => Math.abs(u.endY - u.wantY) < 0.35 && u.dist < 0.6));
  out.checks.lightsOk = out.runs.every(r => r.lights <= 8);
  out.checks.noErrors = !out.errors.length;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
