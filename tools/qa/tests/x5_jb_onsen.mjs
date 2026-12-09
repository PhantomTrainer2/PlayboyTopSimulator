// V8 (J-B) — mapa Onsen + vegetação japonesa viva: gera o mapa (small/medium/large × 2 sementes), o estabelecimento (feudal e moderno), tira fotos
// (piscinas+vapor, pavilhão, bicas, bambuzal, campo de flores, cerejeira), põe um token de molho (terraço baixo e alto), mede A/B (antes = arquivos
// originais em tools/qa/v8/jb_orig via rota; depois = atual) e confere 0 erros no console.
// Env: PHASES=maps,estab,shots,soak,ab (padrão: tudo)  SEEDS=3,4  AB_SEED=3
import { readFileSync } from 'node:fs';
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

const ROOT = new URL('../../../', import.meta.url);
const rd = rel => readFileSync(new URL(rel, ROOT), 'utf8').split('\r\n').join('\n');
const FSIZE = process.env.FSIZE || 'small';
const PH = new Set((process.env.PHASES || 'maps,estab,shots,soak,ab').split(','));
const SEEDS = (process.env.SEEDS || '3,4').split(',').map(Number), AB_SEED = Number(process.env.AB_SEED || 3);

/** Serve os arquivos ANTES da J-B: gen.js e assetsClub.js originais (cópias em jb_orig) e assetsAsia.js sem a chamada installJpFlora. */
async function routeOrig(page) {
  const bodies = new Map();
  bodies.set('places/gen.js', rd('tools/qa/v8/jb_orig/gen.js.orig'));
  bodies.set('places/assetsClub.js', rd('tools/qa/v8/jb_orig/assetsClub.js.orig'));
  bodies.set('build/assetsAsia.js', rd('public/js/build/assetsAsia.js').replace(/^import \{ installJpFlora \}.*\n/m, '').replace(/^installJpFlora\(DEFS, FLOWER_KINDS\);\n/m, ''));
  await page.route('**/js/**', async route => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (bodies.has(rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) });
    return route.continue();
  });
}
const boot = async (page, base) => { const id = await joinGMsys(page, base, 'dnd5e'); await ev(page, T2); await ev(page, D2); await ev(page, `await __t2.quality('high'); await import('/js/mods/places.js'); return 1;`); return id; };
const GEN_MAP = (type, opts) => `
  await __t2.clear();
  const p0 = __d2.info().programs;
  const r = await __t2.gen(${JSON.stringify(type)}, ${JSON.stringify(opts)});
  const st = window.vtt.store;
  await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
  const s = await __d2.settle(2000);
  return { n: r.n, genMs: r.genMs, createMs: r.createMs, worstFrame: r.worstFrame, kinds: __t2.count(r.map.entities), pending: s.pending, programsBefore: p0 };`;
const GEN_ESTAB = (layout) => `
  await __t2.clear();
  const p0 = __d2.info().programs;
  const E = await import('/js/build/establishments.js'), st = window.vtt.store;
  const map = E.generateEstablishment('onsen', { size: 'medium', seed: 4, layout: ${JSON.stringify(layout)}, furnish: true, lights: true });
  const ents = structuredClone(map.entities);
  for (let i = 0; i < ents.length; i += 60) await st.createEntities(ents.slice(i, i + 60));
  await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'vision.globalLight': true });
  const s = await __d2.settle(2000);
  return { n: ents.length, kinds: __t2.count(ents), pending: s.pending, programsBefore: p0 };`;
const MEASURE = `await __t2.frames(60); const m = await __t2.measure(150); return m;`;

export default async ({ page, outDir, base, msgs, ctx }) => {
  const out = { checks: {}, maps: [], ab: {} };
  const shot = async (name) => { await page.waitForTimeout(400); await page.screenshot({ path: `${outDir}/${name}.png` }); };
  const cam = async (px, py, pz, tx, ty, tz, n = 45) => ev(page, `__t2.cam(${px}, ${py}, ${pz}, ${tx}, ${ty}, ${tz}); await __t2.frames(${n}); return 1;`);

  // ---------------------------------------------------------------- A/B ANTES (página com os arquivos originais)
  if (PH.has('ab')) {
    const q = await ctx.newPage();
    q.on('pageerror', e => msgs.push(`[pageerror-antes] ${e.message}`));
    await routeOrig(q);
    await boot(q, base);
    await ev(q, GEN_ESTAB('feudal'), 240000); await ev(q, `__t2.cam(8, 9, 15, 0, 0.5, 2); await __t2.frames(30); return 1;`);
    out.ab.estabBefore = await ev(q, MEASURE, 240000);
    await q.screenshot({ path: `${outDir}/ab_estab_before.png` });
    await ev(q, GEN_MAP('japan-feudal', { size: FSIZE, seed: AB_SEED }), 400000);
    await ev(q, `__t2.cam(0, 26, 30, 0, 0, 0); await __t2.frames(30); return 1;`);
    out.ab.feudalBefore = await ev(q, MEASURE, 240000);
    await q.screenshot({ path: `${outDir}/ab_feudal_before.png` });
    out.ab.glMsgsOrigPage = msgs.filter(m => /WebGL|INVALID/i.test(m)).length; // V8: mensagens WebGL só da página ANTES (antes do close)
    await q.close();
    out.ab.glMsgsAfterClose = msgs.filter(m => /WebGL|INVALID/i.test(m)).length;
  }

  // ---------------------------------------------------------------- página atual
  await boot(page, base);
  const reqPrims = ['pack:onsen-pavilion', 'pack:onsen-terrace', 'pack:volcanic-rock', 'pack:bamboo-screen', 'pack:oke', 'pack:shishi-odoshi', 'pack:onsen-mist', 'pack:bamboo-grove', 'pack:onsen-pool'];
  out.registered = await ev(page, `const P = await import('/js/engine/primitives.js'); return ${JSON.stringify(reqPrims)}.map(id => [id, !!P.getPrimitive(id)]);`);
  out.checks.registered = out.registered.every(([, ok]) => ok);

  if (PH.has('maps')) {
    for (const size of ['small', 'medium', 'large']) for (const seed of SEEDS) {
      const r = await ev(page, GEN_MAP('onsen', { size, seed }), 400000);
      await ev(page, `__t2.cam(${size === 'small' ? 24 : 30}, ${size === 'small' ? 22 : 28}, ${size === 'small' ? 36 : 44}, 0, 0.6, 0); await __t2.frames(40); return 1;`);
      const m = await ev(page, `await __t2.frames(40); return await __t2.measure(90);`, 240000);
      await shot(`map_${size}_${seed}`);
      const lights = await ev(page, `let dir = 0, dirShadow = 0, pointShadow = 0, point = 0; window.vtt.engine.scene.traverse(o => { if (o.isDirectionalLight && o.visible) { dir++; if (o.castShadow) dirShadow++; } if (o.isPointLight && o.visible) { point++; if (o.castShadow) pointShadow++; } }); return { dir, dirShadow, point, pointShadow };`);
      const det = await ev(page, `const G = await import('/js/engine/generators.js'); const strip = k => JSON.stringify(G.generateMap('onsen', { size: ${JSON.stringify(size)}, seed: ${seed} }).entities, (key, v) => (key === 'id' || key === 'groupId' || key === 'furnitureId') ? undefined : v); return strip() === strip();`);
      out.maps.push({ size, seed, ...r, measure: m, lights, det });
    }
    out.checks.mapsNoPending = out.maps.every(r => r.pending === 0);
    out.checks.determinism = out.maps.every(r => r.det === true);
    out.checks.lightBudget = out.maps.every(r => r.lights.dirShadow <= 1 && r.lights.pointShadow <= 6);
  }

  if (PH.has('estab')) {
    out.estab = {};
    for (const layout of ['feudal', 'modern']) {
      out.estab[layout] = await ev(page, GEN_ESTAB(layout), 240000);
      await ev(page, `__t2.cam(8, 9, 15, 0, 0.5, 2); await __t2.frames(40); return 1;`);
      if (layout === 'feudal') out.ab.estabAfter = await ev(page, MEASURE, 240000);
      await shot(`estab_${layout}`);
    }
  }

  if (PH.has('shots') || PH.has('soak')) {
    await ev(page, GEN_MAP('onsen', { size: 'medium', seed: AB_SEED }), 400000);
    const info = await ev(page, `
      const E = Object.values(window.vtt.store.scene.entities), by = p => E.filter(e => e.primitive === p);
      const pools = by('pack:onsen-pool').map(e => ({ id: e.id, p: e.position, v: e.params.variant, w: e.params.w, d: e.params.d }));
      return { pools, pav: by('pack:onsen-pavilion')[0]?.position, shishi: by('pack:shishi-odoshi').map(e => e.position), groves: by('pack:bamboo-grove').map(e => e.position), fields: by('pack:flower-field').map(e => e.position), trees: by('tree').filter(e => e.params.species === 'sakura').map(e => e.position) };`);
    out.info = { pools: info.pools.length, variants: info.pools.map(p => p.v) };
    if (PH.has('shots')) {
      const lo = info.pools.find(p => Math.abs(p.p[1] - 0.51) < 0.02 && p.p[0] < 0) || info.pools[1];
      await cam(lo.p[0] + 7, 6.5, lo.p[2] + 9, lo.p[0], 0.8, lo.p[2], 60); await shot('shot_pools_steam');
      await cam(0, 21, 36, 0, 0.5, 6, 60); await shot('shot_overview');
      await cam(-9, 3.2, 21, 0, 1.6, 10, 50); await shot('shot_pavilion');
      await cam(5, 1.6, 17, 0, 1.2, 10, 50); await shot('shot_pavilion_inside');
      const sh = info.shishi[0];
      if (sh) { await cam(sh[0] + 1.3, sh[1] + 1.1, sh[2] + 2.0, sh[0], sh[1] + 0.5, sh[2], 60); await shot('shot_shishi_odoshi'); }
      const hi = info.pools[info.pools.length - 1];
      await cam(hi.p[0] + 3.4, hi.p[1] + 1.1, hi.p[2] + 2.4, hi.p[0] + hi.w / 2, hi.p[1] + 0.8, hi.p[2], 60); await shot('shot_pool_spout');
      const g = info.groves[0];
      if (g) { await cam(g[0] + 6, 2.4, g[2] + 9, g[0], 3.4, g[2], 50); await shot('shot_bamboo_a'); await ev(page, `await new Promise(r => setTimeout(r, 1600)); return 1;`); await shot('shot_bamboo_b'); }
      const f = info.fields[0];
      if (f) { await cam(f[0] + 5, 2.6, f[2] + 7, f[0], 0.2, f[2], 50); await shot('shot_flower_field'); }
      const t = info.trees[0];
      if (t) { await cam(t[0] + 6, 3.2, t[2] + 8, t[0], 3.4, t[2], 50); await shot('shot_sakura'); }
    }
    if (PH.has('soak')) {
      const hiP = info.pools[info.pools.length - 1], loP = info.pools.find(p => Math.abs(p.p[1] - 0.51) < 0.02) || info.pools[1];
      out.soak = [];
      for (const [label, P] of [['terraco-baixo', loP], ['terraco-alto', hiP], ['pavilhao', info.pools[0]]]) {
        const r = await ev(page, `
          const app = window.vtt, st = app.store, P = ${JSON.stringify(P)};
          const { createEntity } = await import('/js/shared/entities.js');
          const C = await import('/js/characters/catalog.js');
          await st.createEntities([createEntity('token', { name: 'Kenji-${label}', position: [P.p[0] + P.w / 2 + 2.5, P.p[1], P.p[2] + 2.8], media: { type: 'doll', recipe: { ...C.randomRecipe(11), name: 'Kenji' } }, size: [1, 1.7] })]);
          await new Promise(r => setTimeout(r, 1500));
          const tok = Object.values(st.scene.entities).find(e => e.name === 'Kenji-${label}');
          await app.places.soak(tok.id, P.id);
          await new Promise(r => setTimeout(r, 2800));
          const a = st.entity(tok.id), dx = a.position[0] - P.p[0], dz = a.position[2] - P.p[2];
          const inside = (dx * dx) / ((P.w / 2) ** 2) + (dz * dz) / ((P.d / 2) ** 2) < 1, y = a.position[1];
          const res = { pose: a.pose, furn: a.furniture?.id === P.id, inside, y: +y.toFixed(2), poolY: P.p[1], expr: a.expression };
          if ('${label}' === 'terraco-alto') { __t2.cam(P.p[0] + 2.6, P.p[1] + 1.4, P.p[2] + 3.4, P.p[0], P.p[1] + 0.6, P.p[2]); await __t2.frames(50); }
          window.__jbTok = tok.id;
          return res;`, 120000);
        if (label === 'terraco-alto') await shot('shot_soak_high'); // V8: foto com o token AINDA de molho (antes do leave)
        r.afterLeave = await ev(page, `
          const st = window.vtt.store, app = window.vtt; await app.places.leave(window.__jbTok); await new Promise(r => setTimeout(r, 1800));
          const b = st.entity(window.__jbTok); return { furn: !!b.furniture, pose: b.pose || null, y: +b.position[1].toFixed(2) };`, 60000);
        out.soak.push({ label, ...r });
      }
      out.checks.soak = out.soak.every(s => s.pose === 'sit' && s.furn && s.inside && Math.abs(s.y - s.poolY) < 0.1 && !s.afterLeave.furn);
    }
  }

  if (PH.has('ab') || PH.has('feudal')) {
    await ev(page, GEN_MAP('japan-feudal', { size: FSIZE, seed: AB_SEED }), 400000);
    await ev(page, `__t2.cam(0, 26, 30, 0, 0, 0); await __t2.frames(30); return 1;`);
    out.ab.feudalAfter = await ev(page, MEASURE, 240000);
    await shot('ab_feudal_after');
    out.feudalLinkBad = await ev(page, `const R = window.vtt.engine.renderer, gl = R.getContext(), bad = []; for (const p of R.info.programs) { if (!gl.getProgramParameter(p.program, gl.LINK_STATUS)) bad.push({ name: p.name, log: gl.getProgramInfoLog(p.program).slice(0, 600) }); } return bad;`);
    if (PH.has('feudal')) { await ev(page, GEN_MAP('japan-modern', { size: 'small', seed: AB_SEED }), 400000); await shot('modern_small'); }
  }

  out.glMsgsTotal = msgs.filter(m => /WebGL|INVALID/i.test(m)).length;
  out.errors = msgs.filter(m => /pageerror|\[error\]|Shader Error|WebGL|INVALID/i.test(m)).slice(0, 15);
  out.checks.noErrors = out.errors.length === 0;
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
