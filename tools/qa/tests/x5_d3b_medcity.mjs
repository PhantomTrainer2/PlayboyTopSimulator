// V8 (D3b) — cidade medieval monumental: small/medium/large × sementes (0 erros), fotos (visão geral, cada distrito, níveis, dia e noite),
// caminhada do token do porto até a cidadela, determinismo e custo contra o gerador antigo (__legacyMedCity).
// Env: SIZES=small,medium,large  SEEDS=1,2  SHOTS_SEED=1  STEPS=runs,shots,walk,ab (padrão: todos)
import { joinGMsys, T2, D2, ev, genMap } from './x5_d2_lib.mjs';

const JS = new URL('../../../public/js/', import.meta.url);
/** Mesmo mapa no Node (determinístico): informações da cidade + altura do terreno (tiles de altura, como o motor amostra). */
async function nodeMap(size, seed) {
  const G = await import(new URL('engine/generators.js', JS));
  await import(new URL('build/establishments.js', JS)); await import(new URL('build/monsterCamp.js', JS)); await import(new URL('build/medieval.js', JS));
  const w = console.warn; console.warn = () => {}; let m; try { m = G.generateMap('medieval-city', { size, seed, relief: 'hills' }); } finally { console.warn = w; }
  const t = m.entities.find(e => e.kind === 'terrain'), R = t.res, sz = t.size, step = sz / (R - 1), minX = t.center[0] - sz / 2, minZ = t.center[1] - sz / 2, mh = Number(t.maxHeight) || 3, hR = mh * 1.25, hO = -mh * 0.25 + 0.01, H = new Float32Array(R * R);
  for (const [key, tl] of Object.entries(t.tiles || {})) { const [ti, tj] = key.split('_').map(Number), hb = Buffer.from(tl.h, 'base64'); for (let jj = 0; jj < 32; jj++) for (let ii = 0; ii < 32; ii++) { const i = ti * 32 + ii, j = tj * 32 + jj; if (i < R && j < R) H[j * R + i] = hb[jj * 32 + ii] / 255 * hR + hO; } }
  const sy = (x, z) => { const fx = (x - minX) / step, fz = (z - minZ) / step; if (fx < 0 || fz < 0 || fx > R - 1 || fz > R - 1) return 0; const i = Math.min(R - 2, Math.floor(fx)), j = Math.min(R - 2, Math.floor(fz)), tx = fx - i, tz = fz - j, a = H[j * R + i], b = H[j * R + i + 1], c = H[(j + 1) * R + i], d = H[(j + 1) * R + i + 1]; return a * (1 - tx) * (1 - tz) + b * tx * (1 - tz) + c * (1 - tx) * tz + d * tx * tz; };
  return { city: m.city, sy, ents: m.entities };
}

export default async ({ page, outDir, base, msgs }) => {
  const SIZES = (process.env.SIZES || 'small,medium,large').split(','), SEEDS = (process.env.SEEDS || '1,2').split(',').map(Number), SS = Number(process.env.SHOTS_SEED || 1);
  const STEPS = (process.env.STEPS || 'runs,shots,walk,ab').split(',');
  const out = { runs: [], checks: {}, steps: STEPS };
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality('high'); return 1;`);
  const prog0 = await ev(page, `return __d2.info().programs;`);
  const errCount = () => msgs.filter(m => /pageerror|\[error\]/i.test(m)).length;
  const e0 = errCount();
  const measureAt = async (p = [0, 60, 110], t = [0, 5, 0]) => ev(page, `__t2.cam(${p.join(',')}, ${t.join(',')}); await __t2.frames(40); return await __t2.measure(150);`, 120000);
  const clear = async () => ev(page, `await __t2.clear(); await __d2.sleep(2000); return 1;`, 180000);

  // ---- 1) tamanhos × sementes: sem erro de console, ninguém caindo, determinismo (hash do Node igual em duas gerações)
  if (STEPS.includes('runs')) {
    for (const size of SIZES) for (const seed of SEEDS) {
      const eb = errCount(), t0 = Date.now();
      const g = await genMap(page, 'medieval-city', { size, seed, relief: 'hills' });
      const run = { size, seed, ...g, ms: Date.now() - t0 };
      run.programs = await ev(page, `return __d2.info().programs;`);
      run.errors = errCount() - eb;
      const n1 = await nodeMap(size, seed), n2 = await nodeMap(size, seed);
      const hash = ents => ents.map(e => [e.kind, e.primitive || '', e.name || '', (e.position || e.a || []).map(v => Math.round(v * 100) / 100).join(',')].join('|')).sort().join('\n');
      run.deterministic = hash(n1.ents) === hash(n2.ents);
      run.mon = n1.city.mon ? { cathedral: !!n1.city.mon.upper?.cathedral, mansions: n1.city.mon.upper?.mansions, rows: n1.city.mon.rows?.houses, port: n1.city.mon.port && { piers: n1.city.mon.port.piers, cranes: n1.city.mon.port.cranes, warehouses: n1.city.mon.port.warehouses } } : null;
      out.runs.push(run);
      await clear();
    }
  }

  // ---- 2) fotos: cada distrito e cada nível, dia (Golden Hour) e noite, na medium seed SS
  if (STEPS.includes('shots')) {
    const NM = await nodeMap('medium', SS), C = NM.city, M = C.mon;
    await genMap(page, 'medieval-city', { size: 'medium', seed: SS, relief: 'hills' });
    const at = (x, z) => NM.sy(x, z);
    const shot = async (name, p, t) => { await ev(page, `__t2.cam(${p[0]}, ${p[1]}, ${p[2]}, ${t[0]}, ${t[1]}, ${t[2]}); await __t2.frames(45); return 1;`); await page.screenshot({ path: `${outDir}/${name}.png` }); };
    const rows = [];
    const sets = {
      overview: () => [[150, at(0, 0) + 110, 170], [-10, 12, 0]],
      overview2: () => [[-160, at(0, 0) + 90, 150], [10, 10, 10]],
      citadel: () => [[0, at(0, 20) + 13, 54], [0, at(0, -6) + 6, -6]],
      wall: () => [[34, at(34, C.wallInRadius + 22) + 5, C.wallInRadius + 26], [0, at(0, C.wallInRadius) + 7, C.wallInRadius]],
      barbican: () => [[-14, at(-14, M.gate.gate[1] + 30) + 9, M.gate.gate[1] + 30], [0, at(0, M.gate.gate[1]) + 4, M.gate.gate[1] + 3]],
      plaza: () => [[M.plaza.x + 24, at(M.plaza.x + 24, M.plaza.z + 14) + 9, M.plaza.z + 14], [M.plaza.x - 12, at(M.plaza.x, M.plaza.z) + 4, M.plaza.z - 12]],
      plaza_low: () => [[M.plaza.x + 10, at(M.plaza.x + 10, M.plaza.z + 12) + 1.8, M.plaza.z + 12], [M.plaza.x - 8, at(M.plaza.x, M.plaza.z) + 3, M.plaza.z - 12]],
      street: () => { const r = M.plaza; return [[r.x + 8, at(r.x + 8, r.z + 24) + 1.9, r.z + 24], [r.x - 3, at(r.x, r.z + 5) + 2.2, r.z + 2]]; },
      port: () => { const f = M.port.front; return [[f + 34, at(f + 12, 26) + 8, 30], [f - 10, 2.5, 0]]; },
      bridge: () => { const f = M.port.front + 10; return [[f - 26, 5, 18], [f, 2.6, 0]]; },
      port2: () => { const f = M.port.front; return [[f - 38, 5, -4], [f + 6, 2, 4]]; },
      levels: () => [[M.port.front - 2, 4, 6], [0, 18, 0]],
    };
    if (M?.upper?.cathedral) {
      const k = M.upper.cathedral, fx = Math.sin(k.rot), fz = Math.cos(k.rot), sx = Math.cos(k.rot), sz = -Math.sin(k.rot), g = at(k.x, k.z);
      const P = (f, sd, up) => [k.x + fx * f + sx * sd, g + up, k.z + fz * f + sz * sd];
      sets.cathedral = () => [P(16, 30, 8), [k.x + fx * 4, g + 8, k.z + fz * 4]];
      sets.cathedral_front = () => [P(26, 4, 4), [k.x + fx * 6, g + 8, k.z + fz * 6]];
      sets.cathedral_back = () => [P(-34, 22, 14), [k.x, g + 5, k.z]];
      sets.upper = () => [P(10, 62, 24), [k.x, g + 6, k.z]];
    }
    for (const [name, f] of Object.entries(sets)) { const [p, t] = f(); await shot(`day_${name}`, p, t); rows.push(name); }
    // noite: mesmo conjunto reduzido
    await ev(page, `const M = await import('/js/build/medievalCity.js'); const st = window.vtt.store; await st.updateScene(st.viewSceneId, { environment: M.envPreset('night') }); await __d2.sleep(1500); return 1;`);
    for (const name of ['overview', 'citadel', 'plaza', 'port', 'cathedral', 'bridge', 'wall']) { if (!sets[name]) continue; const [p, t] = sets[name](); await shot(`night_${name}`, p, t); }
    out.shots = rows;
    out.info = { levels: M.levels, wallH: M.wallH, plaza: M.plaza, upper: M.upper, rows: M.rows, port: M.port, gate: M.gate, details: M.details };
    await clear();
  }

  // ---- 3) caminhada do token: porto → ponte/estrada → praça → avenida principal → portão da cidadela → pátio (passo de 0,12 m, degrau máximo 0,62 m)
  if (STEPS.includes('walk')) {
    const NM = await nodeMap('medium', SS), C = NM.city, M = C.mon, f = M.port.front;
    await genMap(page, 'medieval-city', { size: 'medium', seed: SS, relief: 'hills' });
    const ch = C.castle.half, rc = ch + 6.5, ri = C.wallInRadius, pts = [[f + 24, 0], [f - 6, 0], [ri + 8, 0], [ri - 4, 0], [rc, 0], [rc, rc], [rc - 4, rc + 3.9], [0, rc + 3.9], [0, ch + 1], [0, ch - 8]];
    out.walk = await ev(page, `
      const app = window.vtt, st = app.store, sid = st.viewSceneId, P = ${JSON.stringify(pts)};
      const { createEntity } = await import('/js/shared/entities.js');
      const surf = (x, z, y = 60) => app.scenes.surfaceHeightAt(x, z, y, null);
      await st.createEntities([createEntity('token', { name: 'Andarilha', position: [P[0][0], surf(P[0][0], P[0][1]) + 3, P[0][1]], facing: 0 })], sid);
      await new Promise(r => setTimeout(r, 1500));
      const tokId = Object.values(st.state.scenes[sid].entities).find(e => e.name === 'Andarilha')?.id, tk = st.entity(tokId);
      // portões abertos (o da muralha já nasce aberto; o do castelo também)
      let x = P[0][0], z = P[0][1], y = surf(x, z, 60);
      const s = { blocked: 0, tooHigh: 0, maxY: y, minY: y, steps: 0, at: [], legs: [] };
      for (let i = 1; i < P.length; i++) {
        const tx = P[i][0], tz = P[i][1], cnt = Math.max(1, Math.ceil(Math.hypot(tx - x, tz - z) / 0.12)); let b0 = s.blocked;
        for (let q = 0; q < cnt; q++) {
          const nx = x + (tx - x) / (cnt - q), nz = z + (tz - z) / (cnt - q);
          const tv = app.scenes.view(tokId); if (tv?.displayPos) tv.displayPos.set(x, y, z);
          const yg = surf(nx, nz, y + 0.6);
          const c = app.physics.constrain(tk, [x, y, z], [nx, yg, nz]);
          if (c.blocked) { s.blocked++; if (s.at.length < 6) s.at.push([+nx.toFixed(2), +y.toFixed(2), +nz.toFixed(2), i]); }
          const ny = surf(c.pos[0], c.pos[2], y + 0.6);
          if (ny - y > 0.62) s.tooHigh++;
          x = c.pos[0]; z = c.pos[2]; y = ny; s.steps++; if (y > s.maxY) s.maxY = y; if (y < s.minY) s.minY = y;
        }
        s.legs.push({ to: P[i], blocked: s.blocked - b0, y: +y.toFixed(2) });
      }
      s.end = [+x.toFixed(2), +y.toFixed(2), +z.toFixed(2)];
      return s;`, 600000);
    out.walk.expectedTop = M.levels.citadel;
    await clear();
  }

  // ---- 4) custo: nova × antiga (medium e large) — chamadas de desenho, triângulos, quadro, programas
  if (STEPS.includes('ab')) {
    out.ab = {};
    for (const size of ['medium', 'large']) {
      const NM = await nodeMap(size, SS), C = NM.city, ri = C.wallInRadius, vs = {};
      for (const legacy of [true, false]) {
        await ev(page, `globalThis.__legacyMedCity = ${legacy}; return 1;`);
        const g = await genMap(page, 'medieval-city', { size, seed: SS, relief: 'hills' });
        await ev(page, `await __d2.sleep(2500); return 1;`);
        const p1 = await measureAt([0, ri * 0.9, ri * 1.45], [0, 4, 0]), p2 = await measureAt([ri * 0.5, 4, ri * 0.6], [0, 10, 0]);
        vs[legacy ? 'old' : 'new'] = { gen: { n: g.n, genMs: g.genMs, createMs: g.createMs, viewsMs: g.viewsMs }, far: p1, near: p2, programs: await ev(page, `return __d2.info().programs;`) };
        await clear();
      }
      await ev(page, `globalThis.__legacyMedCity = false; return 1;`);
      out.ab[size] = { ...vs, ratioCallsFar: +(vs.new.far.calls / vs.old.far.calls).toFixed(2), ratioCallsNear: +(vs.new.near.calls / vs.old.near.calls).toFixed(2), ratioTrisFar: +(vs.new.far.tris / vs.old.far.tris).toFixed(2) };
    }
  }

  out.progs = { before: prog0, after: await ev(page, `return __d2.info().programs;`) };
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(e0, e0 + 15);
  out.checks.noErrors = !out.errors.length && out.runs.every(r => !r.errors);
  out.checks.deterministic = out.runs.every(r => r.deterministic);
  if (out.walk) out.checks.walk = out.walk.blocked <= 2 && out.walk.tooHigh === 0 && out.walk.maxY > out.walk.expectedTop - 3;
  if (out.ab?.medium) out.checks.drawCallsMedium = out.ab.medium.ratioCallsFar <= 1.2;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
