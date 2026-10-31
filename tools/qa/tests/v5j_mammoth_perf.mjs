// V5 pacote J — item 29: custo do Mamute Pré-Histórico (mount:psychic-elephant), ANTES × AGORA na mesma sessão.
// "Antes" = vehicles/mounts.js e vehicles/psychic.js originais (cópia em tools/qa/v5/j_orig/vehicles, servida por
// page.route); "agora" = os arquivos atuais. Para 0, 1 e 5 mamutes na tela mede: chamadas de desenho e triângulos de um
// quadro (todos os passes: sombra, GTAO/SSR, bloom), vértices/malhas de um mamute, tempo de GPU do quadro (consulta de
// tempo da GPU), CPU das atualizações e do desenho, e o p50 dos quadros do navegador.
// Env: Q (alta) — preset gráfico; COUNTS (0,1,5); ROUNDS (2); MS (4000) de quadros por medida; LIGHTS (2) — luzes
// pontuais com sombra perto dos mamutes (tochas: cada uma desenha a cena 6× no mapa de sombra).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval, joinAsGM } from '../lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const ORIG = path.resolve(here, '..', 'v5', 'j_orig');
const Q = process.env.Q || 'alta';
const COUNTS = (process.env.COUNTS || '0,1,5').split(',').map(Number);

async function routeOrig(page) {
  await page.route('**/js/vehicles/**', async route => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    const f = path.join(ORIG, rel);
    if (fs.existsSync(f)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: fs.readFileSync(f, 'utf8') });
    return route.continue();
  });
}

async function run(browser, base, orig, outDir, msgs, shot) {
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => msgs.push(`[pageerror] ${e.message}`));
  page.on('console', m => { if (m.type() === 'error') msgs.push(`[error] ${m.text().slice(0, 300)}`); });
  if (orig) await routeOrig(page);
  await joinAsGM(page, base);
  const res = { orig };
  await mainEval(page, `
    const app = window.vtt; const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    { const ag = app.engine.applyGraphics.bind(app.engine); app.engine.applyGraphics = (g, i) => (g && Object.keys(g).length === 1 && (g.ssr === false || g.ssao === false)) ? null : ag(g, i); }
    app.cameras.setMode?.('orbit');
    const { createEntity } = await import('/js/shared/entities.js');
    const L = Number(${JSON.stringify(process.env.LIGHTS ?? '2')});
    if (L > 0) await app.store.createEntities([...Array(L)].map((_, i) => createEntity('light', { name: 'Tocha ' + i, type: 'point', position: [-6 + i * 12 / Math.max(1, L - 1), 4, 5], distance: 18, intensity: 8, castShadow: true })));
    const dbg = app.engine.renderer.getContext().getExtension('WEBGL_debug_renderer_info');
    return dbg ? app.engine.renderer.getContext().getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?';`).then(r => { res.gpu = r.r; });
  for (const n of COUNTS) {
    const r = await mainEval(page, `
      const app = window.vtt, st = app.store, E = app.engine, R = E.renderer, gl = R.getContext();
      const { createEntity } = await import('/js/shared/entities.js');
      const have = Object.values(st.scene.entities).filter(e => e.primitive === 'mount:psychic-elephant');
      const add = [];
      for (let i = have.length; i < ${n}; i++) add.push(createEntity('prop', { name: 'Mamute ' + i, primitive: 'mount:psychic-elephant', position: [-10 + i * 5, 0, (i % 2) * 3], rotation: [0, 0.6, 0] }));
      if (add.length) await st.createEntities(add);
      const ids = () => Object.values(st.scene.entities).filter(e => e.primitive === 'mount:psychic-elephant').map(e => e.id);
      for (let i = 0; i < 80 && !ids().every(id => app.vehicles?.manager?.metaOf(id)); i++) await new Promise(r => setTimeout(r, 250));
      const cam = E.camera; cam.position.set(0, 7, 21); app.cameras.controls.target.set(0, 2, 1); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 2500));
      // estatísticas de um mamute
      let geo = null;
      const id0 = ids()[0];
      if (id0) {
        const v = app.scenes.view(id0); geo = { meshes: 0, verts: 0, tris: 0, shadow: 0, mats: new Set() };
        v.root.traverse(o => { if (!(o.isMesh || o.isPoints) || !o.visible) return; geo.meshes++; const g = o.geometry; geo.verts += g.attributes.position.count; geo.tris += Math.round((g.index ? g.index.count : g.attributes.position.count) / 3); if (o.castShadow) geo.shadow++; geo.mats.add(o.material.uuid); });
        geo.mats = geo.mats.size;
      }
      // quadros normais do jogo por ~MS: tempo de GPU do quadro inteiro (EXT_disjoint_timer_query_webgl2 em volta do
      // PostFX.render), CPU das atualizações (todas as onUpdate) e do desenho, chamadas e triângulos por quadro
      const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const P = E.postfx, orig = P.render;
      const gpu = [], cpuR = [], cpuU = [], fr = [], pend = [];
      let frames = 0, tU = 0, last = performance.now();
      const collect = () => { for (let i = pend.length - 1; i >= 0; i--) { const q = pend[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); pend.splice(i, 1); } } };
      const offA = E.onUpdate(() => { tU = performance.now(); if (ext) collect(); }, -1e9);
      const offB = E.onUpdate(() => { cpuU.push(performance.now() - tU); }, 1e9);
      await new Promise(r => setTimeout(r, 400));
      R.info.autoReset = false; R.info.reset();
      P.render = function (...a) {
        let q = null; if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
        const t = performance.now();
        try { return orig.apply(this, a); } finally { cpuR.push(performance.now() - t); if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); } frames++; const n2 = performance.now(); fr.push(n2 - last); last = n2; }
      };
      await new Promise(r => setTimeout(r, ${Number(process.env.MS || 4000)}));
      P.render = orig; const calls = Math.round(R.info.render.calls / Math.max(1, frames)), tris = Math.round(R.info.render.triangles / Math.max(1, frames)); R.info.autoReset = true;
      await new Promise(r => setTimeout(r, 300)); if (ext) collect(); offA(); offB();
      const med = a => { const s = a.slice(3).sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(2) : null; };
      const avg = a => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : null;
      return { n: ids().length, frames, calls, tris, gpuMs: med(gpu), gpuAvg: avg(gpu), renderMs: med(cpuR), upMs: med(cpuU), frameP50: med(fr), geo, progs: R.info.programs.length };`, 240000);
    res['n' + n] = r.ok ? r.r : { error: r.e };
    if (shot && n === COUNTS[COUNTS.length - 1]) await page.screenshot({ path: `${outDir}/v5j-mammoth-${orig ? 'antes' : 'agora'}.png` });
  }
  await ctx.close();
  return res;
}

export default async ({ browser, base, outDir, msgs }) => {
  const runs = [];
  const rounds = Number(process.env.ROUNDS || 2);
  for (let k = 0; k < rounds; k++) for (const orig of (k % 2 ? [false, true] : [true, false])) runs.push(await run(browser, base, orig, outDir, msgs, k === 0));
  const med = a => { const s = a.filter(x => x != null).sort((x, y) => x - y); return s.length ? s[s.length >> 1] : null; };
  const sum = {};
  for (const side of ['antes', 'agora']) {
    const rs = runs.filter(r => r.orig === (side === 'antes'));
    sum[side] = Object.fromEntries(COUNTS.map(n => ['n' + n, {
      gpuMs: med(rs.map(r => r['n' + n]?.gpuMs)), renderMs: med(rs.map(r => r['n' + n]?.renderMs)), upMs: med(rs.map(r => r['n' + n]?.upMs)), frameP50: med(rs.map(r => r['n' + n]?.frameP50)),
      calls: med(rs.map(r => r['n' + n]?.calls)), tris: med(rs.map(r => r['n' + n]?.tris)), geo: rs[0]?.['n' + n]?.geo || null,
    }]));
  }
  const top = 'n' + COUNTS[COUNTS.length - 1], base0 = 'n' + COUNTS[0];
  // custo dos N mamutes = (GPU + CPU de atualização + CPU de desenho) com N − sem nenhum
  const cost = side => ['gpuMs', 'upMs', 'renderMs'].reduce((acc, k) => acc + (sum[side][top][k] ?? 0) - (sum[side][base0][k] ?? 0), 0);
  const out = { Q, lights: Number(process.env.LIGHTS ?? 2), gpu: runs[0]?.gpu, sum, mammothCostMs: { antes: +cost('antes').toFixed(2), agora: +cost('agora').toFixed(2) }, runs, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 10) };
  out.pass = runs.every(r => COUNTS.every(n => r['n' + n] && !r['n' + n].error)) && !out.errors.length;
  return out;
};
