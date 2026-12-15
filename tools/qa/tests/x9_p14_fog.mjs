// X9 P14 (3.2 Névoa de guerra) — a borda da visão cortada por PAREDE (batente de porta) tinha ~1 texel de transição; agora é suave
// (alguns decímetros) sem vazar visão para trás da parede. Mede, como jogadora (token com visão):
//   - perfis de brilho em pixels de tela: borda por raio (z=0, x≈14) e borda por parede (sombra do batente, 2 perfis);
//   - atrás da parede continua escuro: máscara de visão lida da GPU (pontos atrás da parede cheia e atrás da parede com porta)
//     e luminância na tela do chão atrás da parede;
//   - face visível da parede NÃO escurece (2 ângulos) — comparada com o "antes";
//   - 0 programas de shader compilados no quadro ao mover o token (hook PD) e custo por quadro (GPU/CPU) do _render da névoa.
// ENV X9_TAG=antes|depois. "antes" serve vision.js e postfx.js de `git show 4105b36:` (page.route; commit anterior à borda suave) e grava out/x9_p14_antes.json;
// "depois" usa os arquivos atuais, lê o JSON do antes e confere os critérios. Fotos em <outDir> (tools/qa/out/x9_p14/).
// Uso: node tools/qa/run.mjs http://localhost:<porta> tools/qa/tests/x9_p14_fog.mjs tools/qa/out/x9_p14   (GPU=1 para medir custo de GPU)
import { mainEval, joinAsGM } from '../lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const ev = async (pg, code, t = 60000) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

// decodifica o PNG na página e devolve a luminância (0-255) em cada ponto (px) e a média de um bloco
const SAMPLE = async ({ b64, pts, block }) => {
  const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const D = g.getImageData(0, 0, img.width, img.height).data, W = img.width, H = img.height;
  const L = (x, y) => { x = Math.min(W - 1, Math.max(0, Math.round(x))); y = Math.min(H - 1, Math.max(0, Math.round(y))); const i = (y * W + x) * 4; return 0.2126 * D[i] + 0.7152 * D[i + 1] + 0.0722 * D[i + 2]; };
  const out = pts.map(p => L(p.x, p.y));
  let blk = null;
  if (block) { let s = 0, n = 0; for (let dy = -block.r; dy <= block.r; dy++) for (let dx = -block.r; dx <= block.r; dx++) { s += L(block.x + dx, block.y + dy); n++; } blk = s / n; }
  return { L: out, blk };
};

// largura 10%→90% (em pixels de tela) de um perfil que vai do claro ao escuro
function width(L, pts) {
  const s = L.slice().sort((a, b) => a - b), lo = s[Math.floor(s.length * 0.04)], hi = s[Math.floor(s.length * 0.96)], d = hi - lo;
  if (d < 12) return { w: null, lo, hi };
  const sm = L.map((_, i) => { let a = 0, n = 0; for (let k = -2; k <= 2; k++) { const j = i + k; if (j >= 0 && j < L.length) { a += L[j]; n++; } } return a / n; });
  let i90 = sm.findIndex(v => v < lo + 0.9 * d); if (i90 < 0) return { w: null, lo, hi };
  let i10 = sm.findIndex((v, i) => i >= i90 && v < lo + 0.1 * d); if (i10 < 0) i10 = sm.length - 1;
  return { w: +Math.hypot(pts[i10].x - pts[i90].x, pts[i10].y - pts[i90].y).toFixed(1), lo: +lo.toFixed(1), hi: +hi.toFixed(1), tail: +(sm.slice(Math.floor(sm.length * 0.8)).reduce((a, b) => a + b, 0) / Math.ceil(sm.length * 0.2)).toFixed(1) };
}

async function joinPlayerRouted(browser, base, roomId, name, route) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  if (route) await route(ctx);
  const pp = await ctx.newPage();
  pp.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
  await pp.goto(base + '/?room=' + roomId, { waitUntil: 'domcontentloaded' });
  await pp.waitForSelector('.join-form');
  await pp.fill('.join-form input[type=text]', name);
  await pp.click('.join-form button[type=submit]');
  await pp.waitForSelector('.scene-canvas', { timeout: 60000 });
  await pp.waitForTimeout(1500);
  return { ctx, page: pp };
}

export default async ({ page, browser, base, outDir, msgs }) => {
  const TAG = process.env.X9_TAG || 'depois';
  fs.mkdirSync(outDir, { recursive: true });
  const checks = [], M = { tag: TAG };
  const ck = (n, ok, d) => checks.push({ n, ok: !!ok, d });
  // "antes": os dois arquivos do HEAD (sem tocar no trabalho dos outros agentes)
  let route = null;
  if (TAG === 'antes') {
    const head = f => execSync(`git show 4105b36:public/js/engine/${f}`, { cwd: ROOT, maxBuffer: 1 << 26 }).toString('utf8');
    const bodies = { 'vision.js': head('vision.js'), 'postfx.js': head('postfx.js') };
    route = c => c.route(/\/js\/engine\/(vision|postfx)\.js(\?.*)?$/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: bodies[r.request().url().match(/(vision|postfx)\.js/)[0]] }));
    await route(page.context());
  }
  const roomId = await joinAsGM(page, base);
  const P = await joinPlayerRouted(browser, base, roomId, 'Jogadora', route);
  const gm = (code, t) => ev(page, code, t), pl = (code, t) => ev(P.page, code, t);

  // ---- cena: parede cheia (z=-4), parede com porta de 3 m (z=5), token com visão 14 m na origem; dia claro, sem relógio
  M.setup = await gm(`
    const app = window.vtt, st = app.store; const wait = ms => new Promise(r => setTimeout(r, ms));
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    await st.updateScene(st.viewSceneId, { 'environment.timeSpeed': 0, 'environment.timeOfDay': 12, 'vision.fogOfWar': true });
    await st.createEntities([
      createEntity('wall', { name: 'W1', a: [-10, -4], b: [10, -4], height: 3, thickness: 0.3, material: 'stone' }),
      createEntity('wall', { name: 'W2a', a: [-10, 5], b: [-1.5, 5], height: 3, thickness: 0.3, material: 'stone' }),
      createEntity('wall', { name: 'W2b', a: [1.5, 5], b: [10, 5], height: 3, thickness: 0.3, material: 'stone' }),
      createEntity('token', { name: 'Espiã', position: [0, 0, 0], ownerIds: [pid], vision: { enabled: true, range: 14, mode: 'normal' } }),
    ]);
    await wait(2500);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { tok: E('Espiã'), sid: st.viewSceneId, active: st.state.activeSceneId };`, 120000);
  const tokId = M.setup.tok;
  await pl(`const app = window.vtt; const v = app.scenes.view('${tokId}'); app.cameras.setMode('orbit'); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  M.settle = await settleWarm(P.page, 90000);
  M.info = await pl(`const app = window.vtt, V = app.vision; return { active: V.active, res: V.res, bounds: V.bounds, texelM: +(V.bounds.size / V.res).toFixed(3), fowRes: app.engine.settings.fowRes, soft: !!V.rtVisionSoft, edge: V.fowCfg().edge, segs: app.scenes.segments.length, srcs: V.sourcePolys.length };`);
  ck('névoa ativa para a jogadora, com fonte de visão e paredes', M.info.active && M.info.srcs === 1 && M.info.segs >= 3, M.info);

  const look = (pos, tgt, wait = 1200) => pl(`const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`);
  const proj = pts => pl(`const app = window.vtt, c = app.engine.camera, r = app.engine.renderer.domElement.getBoundingClientRect(); c.updateMatrixWorld();
    return ${JSON.stringify(pts)}.map(p => { const v = new (c.position.constructor)(p[0], p[1], p[2]).project(c); return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height }; });`);
  const shot = async (name, extra) => { const buf = await P.page.screenshot({ path: `${outDir}/${TAG}-${name}.png` }); return buf; };
  const sample = async (buf, pts, block) => P.page.evaluate(SAMPLE, { b64: buf.toString('base64'), pts, block });
  // perfil entre dois pontos do chão (n amostras)
  const profile = async (name, A, B, cam, tgt) => {
    await look(cam, tgt, 1600);
    const n = 240, pts3 = [];
    for (let i = 0; i < n; i++) { const t = i / (n - 1); pts3.push([A[0] + (B[0] - A[0]) * t, 0, A[1] + (B[1] - A[1]) * t]); }
    const pts = await proj(pts3);
    const buf = await shot('perfil-' + name);
    const s = await sample(buf, pts, null);
    return { ...width(s.L, pts), n, spanPx: +Math.hypot(pts[n - 1].x - pts[0].x, pts[n - 1].y - pts[0].y).toFixed(0) };
  };

  // visão geral (foto)
  await look([0, 34, 0.5], [0, 0, 0], 1800);
  await shot('geral');
  // perfis
  M.rad = await profile('raio', [11.5, 0], [15.5, 0], [13.5, 11, 0.4], [13.5, 0, 0]);
  M.jambA = await profile('batenteA', [0.6, 8], [5.6, 8], [3.1, 11, 8.4], [3.1, 0, 8]);
  M.jambB = await profile('batenteB', [-0.6, 10], [-6.0, 10], [-3.3, 11, 10.4], [-3.3, 0, 10]);

  // face visível da parede W1 (lado do token): 2 ângulos; bloco 9x9 no centro da face
  const faceProbe = async (name, cam, tgt, face) => {
    await look(cam, tgt, 1600);
    const p = (await proj([face]))[0];
    const buf = await shot('face-' + name);
    const s = await sample(buf, [], { x: p.x, y: p.y, r: 4 });
    return +s.blk.toFixed(2);
  };
  M.faceFront = await faceProbe('frontal', [3, 1.6, -0.5], [3, 1.4, -4], [3, 1.4, -3.85]);
  M.faceOblique = await faceProbe('obliqua', [-5, 2.2, -0.3], [3, 1.4, -4], [3, 1.4, -3.85]);
  M.faceFar = await faceProbe('longe', [3, 4, 6], [3, 1.4, -4], [3, 1.4, -3.85]);
  // porta: vista do batente (foto)
  await look([0, 9, -3], [0, 0, 6.5], 1600); await shot('porta');
  await look([8, 5, 4], [2, 0, 8], 1600); await shot('porta-obliqua');

  // máscara lida da GPU: pontos atrás da parede cheia (z<-4) e atrás da parede com porta (z>5, fora do cone)
  M.mask = await pl(`
    const app = window.vtt, R = app.engine.renderer, V = app.vision, b = V.bounds, rt = V.rtVisionSoft || V.rtVision;
    await new Promise(r => setTimeout(r, 500));
    const buf = new Uint8Array(4);
    const at = (x, z) => { const px = Math.min(V.res - 1, Math.max(0, Math.floor((x - b.minX) / b.size * V.res))), py = Math.min(V.res - 1, Math.max(0, Math.floor((z - b.minZ) / b.size * V.res))); R.readRenderTargetPixels(rt, px, py, 1, 1, buf); return buf[0] / 255; };
    const maxOf = pts => +Math.max(...pts.map(p => at(p[0], p[1]))).toFixed(3);
    const behind1 = [], behind2 = [], front = [];
    for (let x = -8; x <= 8; x += 0.5) for (const z of [-4.2, -4.3, -4.5, -5, -6]) behind1.push([x, z]);
    for (let x = 2.6; x <= 8; x += 0.5) for (const z of [5.2, 5.3, 5.5, 6]) behind2.push([x, z]);
    for (const x of [-6, -3, 0, 3, 6]) for (const z of [-1, 1, 3]) front.push([x, z]);
    // perfil da máscara ao longo do batente (z=8, x 0..5) e do raio (z=0, x 12..14.5)
    const prof = (x0, x1, z, n) => { const o = []; for (let i = 0; i <= n; i++) o.push(+at(x0 + (x1 - x0) * i / n, z).toFixed(3)); return o; };
    return { which: V.rtVisionSoft ? 'soft' : 'hard', behindFull: maxOf(behind1), behindDoor: maxOf(behind2), frontMin: +Math.min(...front.map(p => at(p[0], p[1]))).toFixed(3), jamb: prof(1.8, 3.0, 8, 24), rad: prof(12.5, 14.4, 0, 19) };`);

  // ---- movimento do token: 0 programas no quadro + custo por quadro (o GM move o token de um lado para o outro)
  await look([0, 22, 14], [0, 0, 1], 1500);
  await pl(PD);
  await pl(`window.__pd.mark('mov'); return 1;`);
  const mover = gm(`
    const app = window.vtt, st = app.store; const wait = ms => new Promise(r => setTimeout(r, ms));
    let x = 0, dir = 1;
    for (let i = 0; i < 120; i++) { x += dir * 0.2; if (x > 3.5) dir = -1; if (x < -3.5) dir = 1; await st.updateEntity('${tokId}', { position: [x, 0, 0] }); await wait(60); }
    await st.updateEntity('${tokId}', { position: [0, 0, 0] });
    return 1;`, 120000);
  await sleep(500);
  M.perf = await pl(`
    const app = window.vtt, E = app.engine, R = E.renderer, gl = R.getContext(), V = app.vision;
    const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    const gpu = [], cpu = [], fr = [], pend = []; let renders = 0, last = performance.now(), stop = false;
    const orig = V._render;
    const collect = () => { for (let i = pend.length - 1; i >= 0; i--) { const q = pend[i]; if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) { if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q); pend.splice(i, 1); } } };
    V._render = function (...a) { let q = null; if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); } const t = performance.now(); try { return orig.apply(this, a); } finally { cpu.push(performance.now() - t); renders++; if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pend.push(q); } } };
    const tick = () => { const n = performance.now(); fr.push(n - last); last = n; if (ext) collect(); if (!stop) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
    const t0 = performance.now(); await new Promise(r => setTimeout(r, 7000)); stop = true;
    V._render = orig; await new Promise(r => setTimeout(r, 400)); if (ext) collect();
    const med = a => { const s = a.slice(3).sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(3) : null; };
    const p90 = a => { const s = a.slice(3).sort((x, y) => x - y); return s.length ? +s[Math.floor(s.length * 0.9)].toFixed(3) : null; };
    const mean = a => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(3) : null;
    return { secs: +((performance.now() - t0) / 1000).toFixed(1), frames: fr.length, renders, hasTimer: !!ext, gpuMsMed: med(gpu), gpuMsMean: mean(gpu), cpuRenderMsMed: med(cpu), cpuRenderMsMean: mean(cpu), frameMed: med(fr), frameP90: p90(fr), frameMean: mean(fr.slice(3)) };`, 60000);
  await mover;
  M.progs = await pl(`const r = window.__pd.report('mov', { full: false }); return { before: r.before, after: r.after, byVia: r.byVia };`);
  ck('0 programas de shader no quadro ao mover o token', (M.progs.byVia.RENDER || 0) === 0 && M.progs.after === M.progs.before, M.progs);
  ck('token andou (a máscara foi refeita)', M.perf.renders >= 20, M.perf);
  // custo isolado do passe novo (só no "depois")
  if (TAG === 'depois') {
    M.soften = await pl(`
      const app = window.vtt, R = app.engine.renderer, gl = R.getContext(), V = app.vision, ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const b = V.bounds, N = 40; const buf = new Uint8Array(4);
      for (let i = 0; i < 4; i++) V._softenVision(b);
      R.readRenderTargetPixels(V.rtVisionSoft, 0, 0, 1, 1, buf);
      const t = performance.now(); let q = null; if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
      for (let i = 0; i < N; i++) V._softenVision(b);
      if (ext) gl.endQuery(ext.TIME_ELAPSED_EXT);
      R.readRenderTargetPixels(V.rtVisionSoft, 0, 0, 1, 1, buf);
      const wall = (performance.now() - t) / N; let gpu = null;
      if (ext) { for (let i = 0; i < 50 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); i++) await new Promise(r => setTimeout(r, 50)); if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(ext.GPU_DISJOINT_EXT)) gpu = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6 / N; }
      return { res: V.res, wallMsPerCall: +wall.toFixed(3), gpuMsPerCall: gpu == null ? null : +gpu.toFixed(3) };`);
  }

  M.consoleErrors = msgs.filter(m => /error/i.test(m) && !/favicon|reqfail|WebSocket/i.test(m)).slice(0, 5);
  await shot('final');

  // ---- critérios
  const fAntes = path.join(outDir, 'x9_p14_antes.json');
  fs.writeFileSync(path.join(outDir, `x9_p14_${TAG}.json`), JSON.stringify(M, null, 1));
  if (TAG === 'depois') {
    const A = fs.existsSync(fAntes) ? JSON.parse(fs.readFileSync(fAntes, 'utf8')) : null;
    ck('existe o resultado do "antes"', !!A, fAntes);
    if (A) {
      const wA = Math.max(...['jambA', 'jambB'].map(k => A[k].w ?? 0)), wD = Math.min(...['jambA', 'jambB'].map(k => M[k].w ?? 0));
      ck('borda por parede: transição >= 3 px maior que antes e >= 2x (min depois vs max antes)', M.jambA.w != null && M.jambB.w != null && wD >= wA + 3 && wD >= 2 * wA, { antes: [A.jambA, A.jambB], depois: [M.jambA, M.jambB] });
      ck('borda por raio: transição praticamente igual (±25% ou ±3 px)', A.rad.w != null && M.rad.w != null && Math.abs(M.rad.w - A.rad.w) <= Math.max(3, 0.25 * A.rad.w), { antes: A.rad, depois: M.rad });
      ck('atrás da parede cheia (máscara) <= 10% e não mais clara que antes + 0,05', M.mask.behindFull <= 0.1 && M.mask.behindFull <= A.mask.behindFull + 0.05, { antes: A.mask.behindFull, depois: M.mask.behindFull });
      ck('atrás da parede com porta (máscara) <= 10% e não mais clara que antes + 0,05', M.mask.behindDoor <= 0.1 && M.mask.behindDoor <= A.mask.behindDoor + 0.05, { antes: A.mask.behindDoor, depois: M.mask.behindDoor });
      for (const k of ['jambA', 'jambB']) ck(`atrás da parede na tela (${k}): cauda do perfil <= antes + 10% do contraste`, M[k].tail <= A[k].tail + 0.1 * (A[k].hi - A[k].lo), { antes: A[k].tail, depois: M[k].tail, contraste: A[k].hi - A[k].lo });
      ck('área aberta (longe de paredes) continua 100% visível na máscara', M.mask.frontMin >= A.mask.frontMin - 0.03, { antes: A.mask.frontMin, depois: M.mask.frontMin });
      for (const k of ['faceFront', 'faceOblique', 'faceFar']) ck(`face visível da parede não escurece (${k}) >= 95% do antes`, M[k] >= 0.95 * A[k], { antes: A[k], depois: M[k] });
      const dGpu = (M.perf.gpuMsMed != null && A.perf.gpuMsMed != null) ? +(M.perf.gpuMsMed - A.perf.gpuMsMed).toFixed(3) : null;
      const dCpu = +(M.perf.cpuRenderMsMed - A.perf.cpuRenderMsMed).toFixed(3);
      M.perfDelta = { gpuMsMed: dGpu, cpuRenderMsMed: dCpu, frameMed: +(M.perf.frameMed - A.perf.frameMed).toFixed(2), frameP90: +(M.perf.frameP90 - A.perf.frameP90).toFixed(2), soften: M.soften };
      ck('custo por quadro do _render da névoa (movendo): GPU +<= 0,5 ms (ou CPU, sem timer)', dGpu != null ? dGpu <= 0.5 : dCpu <= 0.5, M.perfDelta);
      ck('custo isolado do passe de suavização <= 0,5 ms/chamada', M.soften && (M.soften.gpuMsPerCall ?? M.soften.wallMsPerCall) <= 0.5, M.soften);
    }
    ck('sem erros de console', M.consoleErrors.length === 0, M.consoleErrors);
    fs.writeFileSync(path.join(outDir, `x9_p14_${TAG}.json`), JSON.stringify({ ...M, checks }, null, 1));
  }
  await P.ctx.close().catch(() => { });
  return { pass: checks.every(c => c.ok), tag: TAG, checks, M };
};
