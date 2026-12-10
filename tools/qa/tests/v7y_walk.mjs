// V7-Y (bloco 1, item 40): andar sobre as colinas da vila em 3ª pessoa (token andando com W).
// Gera a vila (RELIEF, SIZE, SEED), escolhe no próprio mapa um vale e um morro a 12–25 m de distância, sem parede
// no caminho; cria um token virado para o morro, segue em 3ª pessoa e segura W. Amostra o token a cada 300 ms e
// compara com o chão sob ele (surfaceHeightAt do token): não pode afundar nem flutuar, e tem que subir.
// Saída: walk.json (amostras), walk_top.png (subindo) e walk_start.png. pass = tudo conferido.
import { mainEval, joinAsGM } from '../lib.mjs';
import path from 'node:path';

const RELIEF = process.env.RELIEF || 'hills', SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 3);
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async ({ page, base, outDir, msgs }) => {
  const out = { relief: RELIEF, size: SIZE, seed: SEED, checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  await joinAsGM(page, base);
  const g = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const flat = sc => { const o = {}; for (const k of ['environment', 'weather']) if (sc?.[k]) for (const [s, v] of Object.entries(sc[k])) o[k + '.' + s] = v; return o; };
    const old = Object.keys(st.scene.entities);
    for (let i = 0; i < old.length; i += 400) await st.deleteEntities(old.slice(i, i + 400));
    const m = generateMap('village', { size: '${SIZE}', seed: ${SEED}, relief: '${RELIEF}' });
    await st.updateScene(st.viewSceneId, flat(m.scene));
    for (let i = 0; i < m.entities.length; i += 200) await st.createEntities(m.entities.slice(i, i + 200));
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
    await new Promise(r => setTimeout(r, 4000));
    return m.entities.length;
  `, 600000);
  ok('gerou a vila', g.ok && g.r > 100, g.ok ? g.r : g.e);
  if (!g.ok) return out;

  // par vale → morro (sem parede no caminho e a 3 m de qualquer parede no início e no fim)
  const pick = await mainEval(page, `
    const app = window.vtt, st = app.store, E = Object.values(st.scene.entities);
    const tv = app.scenes.viewsOf('terrain')[0];
    const walls = E.filter(e => e.kind === 'wall' && e.a && e.b);
    const segD = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1; const t = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
    const nearWall = (x, z, r) => walls.some(w => segD(x, z, w.a, w.b) < r);
    const cand = [];
    for (let x = tv.minX + 8; x < tv.minX + tv.size - 8; x += 2) for (let z = tv.minZ + 8; z < tv.minZ + tv.size - 8; z += 2) {
      const y = tv.surfaceHeightAt(x, z); if (y === null) continue;
      if (nearWall(x, z, 3)) continue;
      cand.push({ x, y, z });
    }
    let best = null;
    for (const a of cand) for (const b of cand) {
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      if (d < 12 || d > 25 || b.y - a.y < 1.5) continue;
      if (best && b.y - a.y <= best.dy) continue;
      // o caminho inteiro sem parede (amostras de 1 m)
      let blocked = false;
      for (let s = 1; s < d && !blocked; s += 1) { const t = s / d; if (nearWall(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 0.9)) blocked = true; }
      if (!blocked) best = { a, b, dy: b.y - a.y, d };
    }
    return best ? { s: [best.a.x, best.a.y, best.a.z], g: [best.b.x, best.b.y, best.b.z], dy: best.dy, d: best.d, cand: cand.length } : null;
  `, 300000);
  if (!pick.ok || !pick.r) { ok('achou vale e morro sem parede no caminho', false, pick.ok ? pick.r : pick.e); return out; }
  const P = pick.r;
  out.path = { start: P.s.map(v => +v.toFixed(2)), goal: P.g.map(v => +v.toFixed(2)), dy: +P.dy.toFixed(2), d: +P.d.toFixed(1) };
  ok('achou vale e morro (desnível ≥ 1,5 m)', P.dy >= 1.5, out.path);

  // token virado para o morro, 3ª pessoa, segura W
  const made = await mainEval(page, `
    const app = window.vtt, st = app.store, P = ${JSON.stringify(P)};
    const { createEntity } = await import('/js/shared/entities.js');
    const fac = Math.atan2(P.g[2] - P.s[2], P.g[0] - P.s[0]);
    const tok = createEntity('token', { name: 'Caminhante QA', position: [P.s[0], P.s[1], P.s[2]], facing: fac, npc: null });
    await st.createEntities([tok]);
    await new Promise(r => setTimeout(r, 2500));
    const id = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Caminhante QA').id;
    const v = app.scenes.view(id);
    v.displayPos.set(P.s[0], P.s[1], P.s[2]); v.targetPos.set(P.s[0], P.s[1], P.s[2]);
    app.cameras.setMode('follow', { view: v });
    await new Promise(r => setTimeout(r, 800));
    return { id, mode: app.cameras.mode };
  `);
  if (!made.ok) { ok('criou o token', false, made.e); return out; }
  const TID = made.r.id;

  // V8 D3a: o 3º argumento de surfaceHeightAt é a altura de ONDE a sonda parte (como no jogo: y do token + 0,3). Com 3 fixo, em morros
  // acima de 3 m a sonda nascia abaixo do terreno e devolvia o fundo (-1,6 m) — falso desvio de ~6 m na vila nova (colinas mais altas).
  const sample = `(() => { const app = window.vtt, v = app.scenes.view('${TID}'); const x = v.displayPos.x, y = v.displayPos.y, z = v.displayPos.z; const ground = app.scenes.surfaceHeightAt(x, z, y + 0.3, '${TID}'); return { x, y, z, ground }; })()`;
  await page.keyboard.down('KeyW');
  const samples = [];
  let shotTop = false, reached = false;
  for (let i = 0; i < 60 && !reached; i++) {
    await sleep(300);
    const s = await mainEval(page, `return ${sample};`);
    if (!s.ok) break;
    samples.push({ ...s.r, t: i * 0.3 });
    const dGoal = Math.hypot(s.r.x - P.g[0], s.r.z - P.g[2]);
    if (dGoal < 1.5) reached = true;
    if (!shotTop && i >= 8 && s.r.y > P.s[1] + 1.2) { await page.screenshot({ path: path.join(outDir, 'walk_top.png') }); shotTop = true; }
  }
  await page.keyboard.up('KeyW');
  await sleep(600);
  await page.screenshot({ path: path.join(outDir, 'walk_end.png') });
  const ys = samples.map(s => s.y), gs = samples.map(s => s.ground ?? s.y);
  const dev = samples.map(s => s.y - (s.ground ?? s.y));
  const moved = samples.length ? Math.hypot(samples[samples.length - 1].x - P.s[0], samples[samples.length - 1].z - P.s[2]) : 0;
  out.walk = { samples: samples.length, moved: +moved.toFixed(2), reached, yMin: Math.min(...ys), yMax: Math.max(...ys), climbed: +(Math.max(...ys) - P.s[1]).toFixed(2), maxAbsDev: +Math.max(...dev.map(Math.abs)).toFixed(3), minDev: +Math.min(...dev).toFixed(3), maxDev: +Math.max(...dev).toFixed(3) };
  out.samples = samples.filter((_, k) => k % 3 === 0).map(s => ({ t: +s.t.toFixed(1), x: +s.x.toFixed(2), y: +s.y.toFixed(3), g: s.ground == null ? null : +s.ground.toFixed(3) }));
  ok('andou pelo menos 6 m', moved >= 6, out.walk);
  ok('sobe o morro (≥ 1 m acima da saída)', out.walk.climbed >= 1, out.walk);
  ok('pés no chão: desvio token×chão ≤ 0,12 m em todas as amostras', out.walk.maxAbsDev <= 0.12, out.walk);
  const errs = msgs.filter(m => /\[(error|pageerror)\]/.test(m) && !/favicon|ERR_NAME/.test(m));
  ok('sem erros de página', errs.length === 0, errs.slice(0, 5));
  out.pass = Object.values(out.checks).every(v => v === true);
  return out;
};
