// V8 (W, 8.1) — mundo-fortaleza gótico ('war-fortress') no navegador. STEPS (vírgula): shots, walk, perf, runs  (padrão: shots,walk,perf,runs)
//  shots: mapa médio (semente 3): visão geral, basílica + bunker, fachada, trincheira (estrado + arame), estátua gigante, vitrais, blindado, fogo x névoa, noite
//  walk : token real (passo 0,12 m, chão do motor + physics.constrain) anda pela trincheira A de ponta a ponta e sobe/desce a passarela (escada 'stairs')
//  perf : A/B 'war' médio x 'war-fortress' médio na mesma página (mesmas câmeras): chamadas de desenho, triângulos, programas, quadro
//  runs : 3 tamanhos x 2 sementes: 0 erros de console, determinismo (mesmo mapa duas vezes), exércitos gerados, mapa abre
// Env: SIZE=medium SEED=3 Q=alta (preset gráfico)
import { ev, setup, genScene, cam, errs } from './x5_jc_lib.mjs';

export default async ({ page, outDir, base, msgs }) => {
  const STEPS = (process.env.STEPS || 'shots,walk,perf,runs').split(','), SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 3), Q = process.env.Q || 'alta';
  const out = { steps: STEPS, checks: {} };
  await setup(page, base, Q);
  await ev(page, `await import('/js/build/themeWar.js'); await import('/js/build/warMaps.js'); await import('/js/build/warFortress.js'); return 1;`, 90000);
  const shot = async (name, p, t, settle = 2500) => { await cam(page, p, t, settle); await page.screenshot({ path: `${outDir}/w_${name}.png` }); };
  const env = patch => ev(page, `const st = window.vtt.store; await st.updateScene(st.viewSceneId, ${JSON.stringify(patch)}); await window.__t.sleep(1500); return 1;`);

  if (STEPS.includes('shots') || STEPS.includes('walk')) {
    const g = await genScene(page, 'war-fortress', SIZE, SEED);
    out.gen = { n: g.n, genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs, worstFrame: g.worstFrame, kinds: g.kinds, prims: g.prims };
    const F = await ev(page, `return window.__t.map.fortress;`);
    const P = await ev(page, `return window.__t.map.entities.filter(e => e.kind === 'prop' && /wf-(knight|wreck|stained|column|bunker|floodlight)/.test(e.primitive)).map(e => ({ p: e.primitive.replace('pack:wf-', ''), pos: e.position, rot: e.rotation[1], par: e.params }));`);
    out.F = F;
    const S = F.size, W = F.W, fz = F.facadeZ, bz = F.bz, zA = F.zTA, kn = P.filter(e => e.p === 'knight'), wr = P.filter(e => e.p === 'wreck'), bk = P.filter(e => e.p === 'bunker'), fl = P.filter(e => e.p === 'floodlight');
    if (STEPS.includes('shots')) {
      await page.waitForTimeout(12000);   // some o aviso 'Preparando gráficos'
      await shot('overview', [S * 0.42, S * 0.52, S * 0.66], [0, 0, -S * 0.04]);
      await shot('overview_far', [S * 0.1, S * 0.95, S * 0.8], [0, 0, -S * 0.02]);
      await shot('basilica_bunker', [-(W / 2 + 22), 7, fz + 18], [-W * 0.3, 4, fz - 6]);
      await shot('facade', [0, 5.5, fz + 20], [0, 8.5, fz]);
      await shot('basilica_side', [W + 18, 9, bz + F.L * 0.15], [0, 5, bz + F.L * 0.05]);
      await shot('trench', [-S * 0.22, 1.7, zA + 1.3], [S * 0.12, -0.3, zA]);
      await shot('trench_wire', [-S * 0.08, 1.8, zA - 3.2], [S * 0.05, 0.4, zA + 8]);
      if (kn[0]) await shot('statue', [kn[0].pos[0] - 6, 3.4, kn[0].pos[2] + 11], [kn[0].pos[0], 4.4, kn[0].pos[2]]);
      if (kn[1]) await shot('statue2', [kn[1].pos[0] + 12, 5, kn[1].pos[2] + 6], [kn[1].pos[0], 4.2, kn[1].pos[2]]);
      await shot('glass_in', [2.5, 1.7, bz + F.plan.N * 0 + 3], [-W * 0.4, 6.5, bz + 3 + 7]);
      await shot('rose', [0, 1.8, bz + 2], [0, 11, bz + F.L / 2]);
      if (wr[0]) await shot('wreck', [wr[0].pos[0] + 9, 3, wr[0].pos[2] + 10], [wr[0].pos[0], 0.8, wr[0].pos[2]]);
      if (fl[0]) await shot('flood', [fl[0].pos[0] + 7, 2.4, fl[0].pos[2] + 14], [fl[0].pos[0], 5, fl[0].pos[2]]);
      await shot('fire_fog', [0, 1.5, fz + 16], [0, 2.8, fz + 1], 3000);
      await env({ 'environment.skyPreset': 'night', 'environment.timeOfDay': 23 });
      await shot('night_overview', [S * 0.42, S * 0.5, S * 0.66], [0, 0, -S * 0.04], 3000);
      await shot('night_fire', [0, 1.6, fz + 16], [0, 3, fz + 1], 3000);
      await shot('night_facade', [-W * 0.6, 4.5, fz + 22], [0, 7, fz], 3000);
      await env({ 'environment.skyPreset': 'cloudy', 'environment.timeOfDay': 15.6 });
    }
    if (STEPS.includes('walk') || STEPS.includes('floor')) {
      // profundidade REAL do fundo das trincheiras e das crateras: terreno sozinho (estrado escondido) x com o estrado
      out.floor = await ev(page, `
        const app = window.vtt, F = window.__t.map.fortress, sc = app.scenes;
        const duck = [...sc.views.values()].filter(v => v.e?.primitive === 'pack:wf-duckboards');
        const samp = (pts, step = 1) => { const o = []; for (let i = 1; i < pts.length; i++) { const [x0, z0] = pts[i - 1], [x1, z1] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / step)); for (let q = 0; q <= n; q++) o.push([x0 + (x1 - x0) * q / n, z0 + (z1 - z0) * q / n]); } return o; };
        const lines = { trA: F.trA, trB: F.trB, comm0: F.comm[0], comm1: F.comm[1] };
        const all = []; for (const [k, l] of Object.entries(lines)) for (const p of samp(l, 1)) all.push([k, p[0], p[1]]);
        const crat = (window.__t.map.entities.filter(e => e.primitive === 'pack:wf-scorch')).map(e => ['crater', e.position[0], e.position[2]]);
        const meas = () => [...all, ...crat].map(([k, x, z]) => [k, sc.surfaceHeightAt(x, z, 6, null)]);
        const withB = meas(); duck.forEach(v => { v.root.visible = false; }); const ter = meas(); duck.forEach(v => { v.root.visible = true; });
        const st = a => { const v = a.slice().sort((p, q) => p - q); return { min: +v[0].toFixed(3), med: +v[v.length >> 1].toFixed(3), max: +v[v.length - 1].toFixed(3) }; };
        const grp = {}; ter.forEach(([k, y], i) => { (grp[k] ||= { t: [], b: [] }).t.push(y); grp[k].b.push(withB[i][1]); });
        const res = {}; for (const [k, g] of Object.entries(grp)) res[k] = { terrain: st(g.t), board: st(g.b), gap: st(g.b.map((b, i) => b - g.t[i])) };
        return res;`, 120000);
      const fl = out.floor;
      // estrado a no máx. ~0,08 m do chão (onde há estrado); fundo realmente rebaixado
      out.checks.floorDepth = ['trA', 'trB'].every(k => fl[k].terrain.med < -0.15);
      out.checks.boardGap = ['trA', 'trB'].every(k => fl[k].gap.max < 0.12 && fl[k].gap.min > -0.12);
    }
    if (STEPS.includes('walk')) {
      out.walk = await ev(page, `
        const app = window.vtt, st = app.store, sid = st.viewSceneId, F = window.__t.map.fortress;
        const { createEntity } = await import('/js/shared/entities.js');
        const surf = (x, z, fy = 20) => app.scenes.surfaceHeightAt(x, z, fy, null);
        // ponto de largada: no pátio ao norte da trincheira A (no meio da linha, antes do parapeito)
        const zA = F.zTA, trA = F.trA, S0 = [trA[0][0] + 1.0, trA[0][1]];
        await st.createEntities([createEntity('token', { name: 'Andarilho', position: [S0[0], surf(S0[0], S0[1]), S0[1]], facing: 0 })], sid);
        await new Promise(r => setTimeout(r, 1500));
        const tokId = Object.values(st.state.scenes[sid].entities).find(e => e.name === 'Andarilho')?.id, tk = st.entity(tokId);
        const walk = (pts, fromY) => {
          let x = pts[0][0], z = pts[0][1], y = app.scenes.surfaceHeightAt(x, z, fromY ?? 20, tokId);
          const s = { blocked: 0, tooHigh: 0, minY: y, maxY: y, steps: 0, blockedAt: [] };
          for (let i = 1; i < pts.length; i++) {
            const tx = pts[i][0], tz = pts[i][1], cnt = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12));
            for (let q = 0; q < cnt; q++) {
              const nx = x + (tx - x) / (cnt - q), nz = z + (tz - z) / (cnt - q);
              const tv = app.scenes.view(tokId); if (tv?.displayPos) tv.displayPos.set(x, y, z);
              const yg = app.scenes.surfaceHeightAt(nx, nz, y + 0.6, tokId);
              const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
              if (c.blocked) { s.blocked++; if (s.blockedAt.length < 5) s.blockedAt.push([+nx.toFixed(2), +y.toFixed(2), +nz.toFixed(2), i]); }
              const ny = app.scenes.surfaceHeightAt(c.pos[0], c.pos[2], y + 0.6, tokId);
              if (ny - y > 0.62) s.tooHigh++;
              x = c.pos[0]; z = c.pos[2]; y = ny; s.steps++; if (y > s.maxY) s.maxY = y; if (y < s.minY) s.minY = y;
            }
          }
          s.end = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)];
          return s;
        };
        const res = {};
        // 1) desce na trincheira A por um vão do parapeito e anda pelo fundo de uma ponta à outra (pontos da linha central)
        const sb = Object.values(st.scene.entities).filter(e => e.primitive === 'pack:wf-sandbags');
        const mid = trA[2];   // centro da trincheira
        // acha um vão: ponto do eixo da trincheira em x ≈ -S*0.12 (entra pelo norte, sem cruzar parapeito: o vão fica em x livre)
        const approach = [];
        for (const dx of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6, 8, -8, 10, -10]) {
          const x = mid[0] + dx, zIn = mid[1] - 4.5, zOut = mid[1] + 0.1;
          const r = walk([[x, zIn], [x, zOut]], 20); if (r.blocked === 0) { approach.push({ x, r }); break; }
        }
        res.entry = approach.length ? { x: approach[0].x, end: approach[0].r.end, minY: +approach[0].r.minY.toFixed(2) } : null;
        if (res.entry) {
          const line = trA.map(p => [p[0], p[1]]);
          // do vão até a ponta oeste, depois até a ponta leste (fundo da trincheira): segue a polilinha
          const w1 = walk([[res.entry.x, trA[2][1]], ...line.slice(0, 2).reverse().map(p => [p[0], p[1]]).filter(p => p[0] < res.entry.x)], res.entry.end[1] + 0.6);
          const w2 = walk([[w1.end[0], w1.end[2]], ...line.slice(1).filter(p => p[0] > w1.end[0])], w1.end[1] + 0.6);
          res.trench = { west: { blocked: w1.blocked, tooHigh: w1.tooHigh, minY: +w1.minY.toFixed(2), maxY: +w1.maxY.toFixed(2), end: w1.end, at: w1.blockedAt }, east: { blocked: w2.blocked, tooHigh: w2.tooHigh, minY: +w2.minY.toFixed(2), maxY: +w2.maxY.toFixed(2), end: w2.end, at: w2.blockedAt } };
        }
        // 2) passarela 1: sobe pela escada norte, cruza o tabuleiro (h = 3 m) e desce pela escada sul
        const wk = F.walkways[0], wx = wk.x;
        const up = walk([[wx, wk.zN - 1.6], [wx, wk.zN + 0.2], [wx, wk.zN + 4.4], [wx, wk.zc], [wx, wk.zc + wk.D / 2 - 0.2]], 30);
        const down = walk([[wx, wk.zc + wk.D / 2 - 0.2], [wx, wk.zS - 4.4], [wx, wk.zS + 1.8]], up.end[1] + 0.6);
        res.walkway = { up: { blocked: up.blocked, tooHigh: up.tooHigh, maxY: +up.maxY.toFixed(2), end: up.end, at: up.blockedAt }, down: { blocked: down.blocked, tooHigh: down.tooHigh, minY: +down.minY.toFixed(2), end: down.end }, deckY: wk.h, reachedDeck: up.maxY >= wk.h - 0.2 };
        return res;`, 600000);
      const wk = out.walk;
      out.checks.walkEntry = !!wk.entry;
      out.checks.walkTrench = !!wk.trench && wk.trench.west.blocked === 0 && wk.trench.east.blocked === 0 && wk.trench.west.tooHigh === 0 && wk.trench.east.tooHigh === 0 && wk.trench.west.minY < -0.15;
      out.checks.walkway = !!wk.walkway && wk.walkway.reachedDeck && wk.walkway.up.blocked === 0 && wk.walkway.down.blocked === 0 && wk.walkway.up.tooHigh === 0 && wk.walkway.down.minY < 0.4;
      if (STEPS.includes('shots')) await shot('walkway', [F.walkways[0].x + 9, 5, F.walkways[0].zc + 12], [F.walkways[0].x, 2.5, F.walkways[0].zc], 2500);
    }
  }

  if (STEPS.includes('perf')) {
    const views = rec => ({ top: [rec.cx, rec.S * 0.8, rec.cz + rec.S * 0.6, rec.cx, 0, rec.cz], mid: [rec.cx - rec.S * 0.18, 9, rec.cz + rec.S * 0.22, rec.cx, 0, rec.cz - 6], near: [rec.cx - rec.S * 0.05, 2.6, rec.cz + rec.S * 0.3, rec.cx, 3, rec.cz - rec.S * 0.1] });
    out.perf = {};
    for (const type of ['war', 'war-fortress', 'war', 'war-fortress']) {
      const g = await genScene(page, type, 'medium', 4);
      const rec = { S: g.bounds.size, cx: g.bounds.minX + g.bounds.size / 2, cz: g.bounds.minZ + g.bounds.size / 2 };
      await page.waitForTimeout(+(process.env.WAIT || 20000));
      const row = { n: g.n, kinds: g.kinds, createMs: g.createMs, views: {} };
      for (const [k, c] of Object.entries(views(rec))) { row.views[k] = await ev(page, `const t = window.__t; t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500); return await t.measure(120);`, 180000); }
      const key = type + (out.perf[type] ? '#2' : '');
      out.perf[key] = row;
    }
    const pick = (r, k, f) => r.views[k][f];
    out.perfRatio = {};
    for (const k of ['top', 'mid', 'near']) for (const f of ['calls', 'tris', 'frame', 'cpu', 'gpu']) {
      const a = out.perf['war'].views[k][f], b = out.perf['war-fortress'].views[k][f], a2 = out.perf['war#2'].views[k][f], b2 = out.perf['war-fortress#2'].views[k][f];
      out.perfRatio[`${k}.${f}`] = a && b ? +((b + b2) / (a + a2)).toFixed(2) : null;
    }
    out.checks.perfCalls = ['top', 'mid', 'near'].every(k => out.perfRatio[`${k}.calls`] <= 1.3);
    out.perfNote = 'razão fortaleza/guerra (média das duas rodadas): chamadas de desenho, triângulos, quadro, CPU e GPU por câmera';
  }

  if (STEPS.includes('runs')) {
    out.runs = [];
    for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2]) {
      const g = await genScene(page, 'war-fortress', size, seed);
      const info = await ev(page, `
        const m = window.__t.map, st = window.vtt.store, E = m.entities, G = await import('/js/engine/generators.js');
        const m2 = G.generateMap('war-fortress', { size: ${JSON.stringify(size)}, seed: ${seed} });
        const hash = es => es.map(e => [e.kind, e.primitive || '', (e.position || e.a || []).join(','), (e.rotation || []).join(',')].join('|')).sort().join('\\n');
        const created = Object.values(st.scene.entities).length;
        return { det: hash(E) === hash(m2.entities), tokens: E.filter(e => e.kind === 'token').length, hostile: E.filter(e => e.kind === 'token' && e.disposition === 'hostile').length, lights: E.filter(e => e.kind === 'light').length, created, expected: E.length, programs: window.vtt.engine.renderer.info.programs?.length };`);
      await page.waitForTimeout(6000);
      out.runs.push({ size, seed, n: g.n, genMs: g.genMs, createMs: g.createMs, worstFrame: g.worstFrame, ...info });
    }
    out.checks.runsDet = out.runs.every(r => r.det);
    out.checks.runsArmies = out.runs.every(r => r.tokens >= 10 && r.hostile >= 2);
    out.checks.runsCreated = out.runs.every(r => r.created >= r.expected * 0.98);
  }

  out.errors = errs(msgs);
  out.checks.noErrors = !out.errors.length;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
