// V8 (J-A) — carga FRIA do Japao feudal numa pagina nova: perfil de CPU (CDP) + contagem de programas/texturas/canvas.
// Env: LEGACY=1 liga __legacyJpFeudal ANTES de gerar. TYPE=japan-feudal SEED=1 SIZE=medium Q=media TOP=30
import { joinGMsys, T2, D2, ev } from './x5_d2_lib.mjs';

export default async ({ page, ctx, base, msgs }) => {
  const TYPE = process.env.TYPE || 'japan-feudal', SEED = Number(process.env.SEED || 1), SIZE = process.env.SIZE || 'medium', LEG = process.env.LEGACY === '1', TOP = Number(process.env.TOP || 30);
  await joinGMsys(page, base, 'dnd5e');
  await ev(page, T2); await ev(page, D2);
  await ev(page, `await __t2.quality(${JSON.stringify(process.env.Q || 'media')}); return 1;`);
  // contadores no contexto da pagina: tempo bloqueado em compile/link/consulta de programa, uploads de textura, canvases criados, tarefas longas
  await ev(page, `
    const W = { prog: 0, progN: 0, tex: 0, texN: 0, canvases: 0, long: [], names: null };
    const P = WebGL2RenderingContext.prototype;
    const wrap = (name, key, cnt) => { const o = P[name]; P[name] = function (...a) { const t = performance.now(); try { return o.apply(this, a); } finally { W[key] += performance.now() - t; if (cnt) W[cnt]++; } }; };
    for (const n of ['compileShader', 'linkProgram', 'getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'getShaderInfoLog']) wrap(n, 'prog', n === 'linkProgram' ? 'progN' : null);
    for (const n of ['texImage2D', 'texSubImage2D', 'texStorage2D', 'generateMipmap']) wrap(n, 'tex', 'texN');
    const cc = document.createElement.bind(document); document.createElement = (t, ...r) => { if (String(t).toLowerCase() === 'canvas') W.canvases++; return cc(t, ...r); };
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) W.long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] }); } catch {}
    window.__W = W; return 1;`);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 1000 });
  const prog0 = await ev(page, `return __d2.info().programs;`);
  await cdp.send('Profiler.start');
  const t0 = Date.now();
  let gen = null, err = null;
  try {
    gen = await ev(page, `
      globalThis.__legacyJpFeudal = ${LEG ? 'true' : 'false'};
      const st = window.vtt.store; const G = await import('/js/engine/generators.js');
      const t0 = performance.now();
      const map = G.generateMap(${JSON.stringify(TYPE)}, { size: ${JSON.stringify(SIZE)}, seed: ${SEED} });
      const genMs = Math.round(performance.now() - t0);
      let ents = structuredClone(map.entities);
      try { const f = await import('/js/npc/cityFolk.js'); await f.dressGenerated(window.vtt, ents); } catch {}
      const t1 = performance.now(), batches = [];
      for (let i = 0; i < ents.length; i += 80) { const b0 = performance.now(); await st.createEntities(ents.slice(i, i + 80)); batches.push(Math.round(performance.now() - b0)); }
      const createMs = Math.round(performance.now() - t1);
      const t2 = performance.now();
      const s = await __d2.settle(1500);
      return { n: ents.length, genMs, createMs, batches, settleMs: Math.round(performance.now() - t2), pending: s.pending };`, 600000);
  } catch (e) { err = String(e.message || e); }
  const wall = Date.now() - t0;
  const prof = (await cdp.send('Profiler.stop')).profile;
  const W = await ev(page, `const R = window.vtt.engine.renderer; const c = {}; for (const p of R.info.programs) c[p.name] = (c[p.name] || 0) + 1; return { prog: Math.round(window.__W.prog), progLinks: window.__W.progN, tex: Math.round(window.__W.tex), texN: window.__W.texN, canvases: window.__W.canvases, long: window.__W.long.sort((a, b) => b - a).slice(0, 10), programs: R.info.programs.length, names: c, geos: R.info.memory.geometries, textures: R.info.memory.textures };`);
  // assinatura de material de cada malha da cena (o que decide o programa de shader): histograma + exemplo de nome
  const sigs = await ev(page, `
    const sc = window.vtt.engine.scene, H = {};
    sc.traverse(o => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
      for (const m of [].concat(o.material)) {
        const k = [m.type, o.isInstancedMesh ? 'inst' : '', o.isSkinnedMesh ? 'skin' : '', m.vertexColors ? 'vc' : '', m.map ? 'map' : '', m.normalMap ? 'nrm' : '', m.roughnessMap ? 'rgh' : '', m.aoMap ? 'ao' : '', m.emissiveMap ? 'emi' : '', m.alphaMap ? 'alpha' : '', m.alphaTest ? 'at' : '', m.transparent ? 'tr' : '', m.side, m.flatShading ? 'flat' : '', m.fog === false ? 'nofog' : '', m.blending !== 1 ? 'bl' + m.blending : '', m.depthWrite === false ? 'nodw' : '', m.polygonOffset ? 'po' : '', m.envMap ? 'env' : '', m.transmission ? 'trans' : '', m.clearcoat ? 'cc' : '', m.sheen ? 'sheen' : '', m.onBeforeCompile && m.onBeforeCompile.toString().length > 40 ? 'obc' : '', m.customProgramCacheKey ? m.customProgramCacheKey() : '', o.castShadow ? 'cast' : ''].join('|');
        (H[k] = H[k] || { n: 0, ex: m.name || o.name || o.parent?.name || '' }).n++;
      }
    });
    return H;`);
  // agrega o tempo proprio por funcao e por arquivo
  const byId = new Map(prof.nodes.map(n => [n.id, n]));
  const self = new Map();
  for (let i = 0; i < prof.samples.length; i++) self.set(prof.samples[i], (self.get(prof.samples[i]) || 0) + (prof.timeDeltas[i] || 0) / 1000);
  const fn = new Map(), file = new Map();
  for (const [id, ms] of self) {
    const cf = byId.get(id).callFrame, url = (cf.url || '(native)').replace(/^https?:\/\/[^/]+/, '');
    const k = `${cf.functionName || '(anon)'} ${url}:${cf.lineNumber + 1}`;
    fn.set(k, (fn.get(k) || 0) + ms); file.set(url, (file.get(url) || 0) + ms);
  }
  const top = m => [...m].sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([k, v]) => `${Math.round(v)} ms  ${k}`);
  // tempo total (inclusivo) por arquivo de montagem de interesse: sobe pelos pais
  const parent = new Map(); for (const n of prof.nodes) for (const c of n.children || []) parent.set(c, n.id);
  const incl = new Map(), keys = ['terrain.js', 'basin', 'water', 'assetsAsia', 'assetsPagoda', 'assetsJpTerrain', 'assetsJpGarden', 'assetsSnow', 'themeFeudal', 'sceneManager', 'proceduralTextures', 'kit3d', 'mergeStatic', 'three.module', 'physics', 'collid', 'nature.js', 'groundCover', 'floraRing'];
  for (const [id, ms] of self) {
    const seen = new Set();
    for (let cur = id; cur != null; cur = parent.get(cur)) { const url = byId.get(cur).callFrame.url || ''; for (const k of keys) if (url.includes(k) && !seen.has(k)) { seen.add(k); incl.set(k, (incl.get(k) || 0) + ms); } }
  }
  return { sigs, LEG, wall, err, gen, programsBefore: prog0, W, profMs: Math.round([...self.values()].reduce((a, b) => a + b, 0)), inclusiveByFile: [...incl].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${Math.round(v)} ms ${k}`), topFunctions: top(fn), topFiles: top(file), errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 6), pass: !err };
};
