// Ajudantes do pacote M (V5 — vegetação e fogo que se espalha).
//  - ORIG=1: serve os arquivos originais (antes do pacote M) guardados em tools/qa/v5/m_orig/ (page.route), para o A/B.
//  - showcase(page, opts): cena com terreno, pinheiros, carvalho, bétula e arbustos em posições fixas.
//  - shot(page, file, cam, target): print com a câmera numa posição fixa.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval } from '../lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const ORIG_DIR = path.resolve(here, '..', 'v5', 'm_orig');
const MAP = {
  'engine/nature.js': 'engine/nature.js', 'engine/assetPack.js': 'engine/assetPack.js', 'engine/terrain.js': 'engine/terrain.js',
  'engine/wind.js': 'engine/wind.js', 'engine/particles.js': 'engine/particles.js', 'destruction/fire.js': 'destruction/fire.js',
  'destruction/rules.js': 'destruction/rules.js', 'destruction/ui.js': 'destruction/ui.js', 'mods/nature.js': 'mods/nature.js', 'mods/destruction.js': 'mods/destruction.js',
};

/** ORIG=1 → os módulos do cliente voltam ao estado anterior ao pacote M (mods novos do M ficam vazios). */
export async function routeOrig(page) {
  if (!process.env.ORIG) return false;
  for (const [rel, src] of Object.entries(MAP)) {
    const body = fs.readFileSync(path.join(ORIG_DIR, src), 'utf8');
    await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
  }
  // mods novos do pacote M: no "antes" não existem
  for (const rel of ['mods/wildfire.js', 'engine/burn.js']) {
    if (rel === 'engine/burn.js') continue; // importado pelos arquivos novos apenas
    await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: 'export function install() {}' }));
  }
  return true;
}

export const ev = async (pg, code, t = 60000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Qualidade gráfica (alta/ultra/media…) + sem relógio correndo + sem névoa de guerra. */
export async function setup(page, { Q = 'alta', hour = 12 } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store;
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS['${Q}'] });
    await st.updateScene(st.viewSceneId, { 'environment.timeSpeed': 0, 'environment.timeOfDay': ${hour}, 'vision.fogOfWar': false });
    return Object.keys(QUALITY_PRESETS);`);
}

/** Cena de vitrine: terreno 60 m com grama, trilha de terra; pinheiros, carvalho, bétula e arbustos fixos. */
export async function showcase(page, { size = 60 } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const { terrainEntity } = await import('/js/engine/generators.js');
    const tree = (x, z, params, name = 'Árvore') => createEntity('prop', { name, primitive: 'tree', collider: 'none', surface: 'grass', position: [x, 0, z], rotation: [0, (x * 7.3 + z) % 6.28, 0], noCompanions: true, params: { season: 'summer', wind: 0.6, leafColor: '', blossomColor: '', ...params } });
    const bush = (x, z, seed, extra = {}) => createEntity('prop', { name: 'Arbusto', primitive: 'pack:bush', collider: 'none', position: [x, 0, z], rotation: [0, seed * 1.7, 0], noCompanions: true, params: { seed, ...extra } });
    const ents = [terrainEntity(${size}, [{ op: 'fill', layer: 'grass' }, { op: 'stroke', layer: 'dirt', mode: 'paint', points: [[-30, 6], [0, 5.5], [30, 7]], radius: 1.3, strength: 1 }], { density: 22, height: 0.35 })];
    ents.push(tree(-6, -4, { species: 'pine', height: 9, seed: 11 }, 'Pinheiro A'));
    ents.push(tree(-1.5, -8, { species: 'pine', height: 11.5, seed: 202 }, 'Pinheiro B'));
    ents.push(tree(3.5, -5, { species: 'pine', height: 7.5, seed: 33 }, 'Pinheiro C'));
    ents.push(tree(-10, -9, { species: 'pine', height: 10, seed: 404 }, 'Pinheiro D'));
    ents.push(tree(9, -3, { species: 'oak', height: 6.5, seed: 77 }, 'Carvalho'));
    ents.push(tree(12, 2, { species: 'birch', height: 7, seed: 5 }, 'Bétula'));
    ents.push(tree(-13, 0, { species: 'oak', height: 6, seed: 19 }, 'Carvalho 2'));
    [[-3.2, 1.8, 3], [-1.4, 2.9, 4], [0.3, 1.5, 5], [1.9, 2.7, 6], [3.6, 1.6, 7], [5.2, 2.4, 8], [-5, 0.5, 9], [6.8, 0.8, 10]].forEach(([x, z, s]) => ents.push(bush(x, z, s)));
    await st.createEntities(ents);
    await new Promise(r => setTimeout(r, 4000));
    const ids = {}; for (const e of Object.values(st.scene.entities)) if (e.name && /Pinheiro|Carvalho|Bétula|Arbusto|Terreno/.test(e.name)) (ids[e.name] ||= []).push(e.id);
    return ids;`, 120000);
}

/** Câmera fixa (órbita) e print. */
export async function shot(page, file, cam, target, wait = 1200) {
  await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${cam.join(',')}); app.cameras.controls.target.set(${target.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
  await page.screenshot({ path: file });
}

/** Mede ms/quadro (CPU do laço + intervalo entre quadros) por N quadros. */
export async function measure(page, frames = 240) {
  return ev(page, `
    const app = window.vtt; const eng = app.engine;
    const dts = []; let last = performance.now();
    await new Promise(res => { let n = 0; const f = () => { const t = performance.now(); dts.push(t - last); last = t; if (++n >= ${frames}) res(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    dts.sort((a, b) => a - b);
    const q = p => +dts[Math.floor(p * (dts.length - 1))].toFixed(2);
    const info = eng.renderer.info;
    return { p50: q(0.5), p90: q(0.9), p99: q(0.99), mean: +(dts.reduce((a, b) => a + b, 0) / dts.length).toFixed(2), calls: info.render.calls, tris: info.render.triangles, programs: info.programs?.length };`, 120000);
}

/**
 * Quadros normais do jogo por ~ms: tempo de GPU do quadro inteiro (EXT_disjoint_timer_query_webgl2 em volta do
 * PostFX.render), CPU das atualizações e do desenho, p50 dos quadros, chamadas/triângulos por quadro, programas.
 * (mesmo método do v5j_mammoth_perf)
 */
export async function measureGpu(page, ms = 4000) {
  return ev(page, `
    const app = window.vtt, E = app.engine, R = E.renderer, gl = R.getContext();
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const P = E.postfx, orig = P.render;
    const gpu = [], cpuR = [], cpuU = [], fr = [], pend = [];
    let frames = 0, tU = 0, last = performance.now();
    const collect = () => { for (let i = pend.length - 1; i >= 0; i--) { const q = pend[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); pend.splice(i, 1); } } };
    const offA = E.onUpdate(() => { tU = performance.now(); if (ext) collect(); }, -1e9);
    const offB = E.onUpdate(() => { cpuU.push(performance.now() - tU); }, 1e9);
    await new Promise(r => setTimeout(r, 400));
    const progs0 = R.info.programs.length;
    R.info.autoReset = false; R.info.reset();
    P.render = function (...a) {
      let q = null; if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
      const t = performance.now();
      try { return orig.apply(this, a); } finally { cpuR.push(performance.now() - t); if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); } frames++; const n2 = performance.now(); fr.push(n2 - last); last = n2; }
    };
    await new Promise(r => setTimeout(r, ${ms}));
    P.render = orig; const calls = Math.round(R.info.render.calls / Math.max(1, frames)), tris = Math.round(R.info.render.triangles / Math.max(1, frames)); R.info.autoReset = true;
    await new Promise(r => setTimeout(r, 300)); if (ext) collect(); offA(); offB();
    const med = a => { const s = a.slice(3).sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(2) : null; };
    const p90 = a => { const s = a.slice(3).sort((x, y) => x - y); return s.length ? +s[Math.floor(s.length * 0.9)].toFixed(2) : null; };
    return { frames, calls, tris, gpuMs: med(gpu), gpuP90: p90(gpu), renderMs: med(cpuR), upMs: med(cpuU), upP90: p90(cpuU), frameP50: med(fr), frameP90: p90(fr), progs: R.info.programs.length, newProgs: R.info.programs.length - progs0 };`, ms + 60000);
}

/**
 * A/B no MESMO quadro-a-quadro (resiste à GPU dividida com outros testes): alterna o estado A/B em blocos de
 * blockMs (codeA/codeB rodam na página) e separa o tempo de GPU de cada quadro pelo estado em que foi desenhado
 * (descarta 2 quadros depois de cada troca). Devolve medianas e a diferença B − A.
 */
export async function measureAB(page, codeA, codeB, { blocks = 16, blockMs = 450 } = {}) {
  return ev(page, `
    const app = window.vtt, E = app.engine, R = E.renderer, gl = R.getContext();
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext) return { error: 'sem EXT_disjoint_timer_query_webgl2' };
    const setA = async () => { ${codeA} }, setB = async () => { ${codeB} };
    const P = E.postfx, orig = P.render;
    const pend = [], res = { A: [], B: [] }, cpu = { A: [], B: [] };
    let tag = 'A', skip = 2, tU = 0;
    const collect = () => { for (let i = pend.length - 1; i >= 0; i--) { const [q, t] = pend[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) res[t].push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); pend.splice(i, 1); } } };
    const offA = E.onUpdate(() => { tU = performance.now(); collect(); }, -1e9);
    const offB = E.onUpdate(() => { if (skip <= 0) cpu[tag].push(performance.now() - tU); }, 1e9);
    P.render = function (...a) {
      let q = null; if (skip <= 0) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
      try { return orig.apply(this, a); } finally { if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push([q, tag]); } skip--; }
    };
    for (let k = 0; k < ${blocks}; k++) {
      tag = k % 2 ? 'B' : 'A'; skip = 2;
      if (tag === 'A') await setA(); else await setB();
      await new Promise(r => setTimeout(r, ${blockMs}));
    }
    P.render = orig; await setA();
    await new Promise(r => setTimeout(r, 300)); collect(); offA(); offB();
    const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(2) : null; };
    const out = { gpuA: med(res.A), gpuB: med(res.B), cpuA: med(cpu.A), cpuB: med(cpu.B), nA: res.A.length, nB: res.B.length };
    out.dGpu = out.gpuA != null && out.gpuB != null ? +(out.gpuB - out.gpuA).toFixed(2) : null;
    out.dCpu = out.cpuA != null && out.cpuB != null ? +(out.cpuB - out.cpuA).toFixed(2) : null;
    return out;`, blocks * blockMs + 60000);
}
