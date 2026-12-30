// V9 (4.2): zonas de cor do terreno no navegador, em execuções curtas (há uma trava global de navegador).
// Uso (em tools/qa):  FASE=<fase> Q=ultra GPU=1 node run.mjs http://localhost:<porta> tests/y9_f4_zonas.mjs out/y9_f4_zonas
//   FASE=portao  amostradores e varyings do programa do terreno (ultra com chuva) + desfazer do 1º traço em bloco vazio
//                (serve o terrain.js do commit REF = o "antes", onde o desfazer reprova; NOVO=1 usa o código atual)
//   FASE=chao    sem zona = igual ao antes; zona verde→dourada muda grama e chão só onde deve; trocar cor não refaz a flora
//                (a cor na lâmina usa a textura ligada à mão enquanto o P2b não passa zoneTex; com P2B=1 exige o anel real)
//   FASE=sync    2 mestres + jogadora: criar/editar/remover, Ctrl+Z/Y, permissão, recarregar, ampliar
//   FASE=custo   assar 24 zonas em terreno de 200 m, por quadro
// REF = 6f62a47 (último commit antes das zonas)
import { mainEval, joinAsGM } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const REF = process.env.REF || '6f62a47';

/** Serve a versão do commit REF para os arquivos de public/js listados. */
async function oldRoutes(page, rels) {
  const bodies = new Map(rels.map(rel => [rel, execFileSync('git', ['show', REF + ':public/js/' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })]));
  await page.route('**/js/**', route => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    return bodies.has(rel) ? route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) }) : route.fallback();
  });
}

/** Segundo cliente (jogadora ou 2º mestre) num contexto próprio. */
async function join2(browser, base, room, msgs, { gm = false, old = null, viewport = { width: 1000, height: 640 } } = {}) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  if (old) await oldRoutes(page, old);
  page.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
  page.on('pageerror', e => msgs.push('[2 pageerror] ' + e.message));
  page.on('console', m => { if (m.type() === 'error') msgs.push('[2 error] ' + m.text().slice(0, 300)); });
  await page.goto(base + '/?room=' + room, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.join-form', { timeout: 30000 });
  await page.fill('.join-form input[type=text]', gm ? 'Mestre 2' : 'Jogadora');
  if (gm) { await page.check('.join-form input[type=checkbox]'); await page.fill('.join-form input[type=password]:visible', 'gm123'); }
  await page.click('.join-form button[type=submit]');
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await page.waitForTimeout(1500);
  return { ctx, page };
}

const run = async (page, code, timeout = 120000) => {
  const r = await mainEval(page, `const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms)), frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
const TV = () => app.scenes.viewsOf('terrain')[0];
const until = async (fn, ms = 20000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await wait(100); } return false; };
` + code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
};

/** Cena nova só com um terreno de 32 m sem blocos pintados; ativa para os jogadores. */
const newScene = (page, name, weather = 'none', terr = '{ size: 32, res: 64 }') => run(page, `
  const { createScene, createEntity } = await import('/js/shared/entities.js');
  const sc = await app.socket.request('scene.create', { scene: createScene({ name: '${name}' }) });
  st.viewScene(sc.id); await wait(800);
  await st.createEntities([createEntity('terrain', ${terr})]);
  await st.updateScene(sc.id, { 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'vision.fogOfWar': false, 'vision.globalLight': true, 'weather.type': '${weather}', 'weather.intensity': 0.8, 'weather.wind': [0, 0], 'weather.gust': 0, 'weather.windRandom': 0 });
  await app.socket.request('scene.activate', { id: sc.id }, 30000);
  await until(() => TV()?.flora);
  return sc.id;`);

/** Conta amostradores e folga de varyings de um material já desenhado (programa real, religado à parte). */
const PROBE = `
  const R = app.engine.renderer, gl = R.getContext();
  const probe = mat => {
    const prog = R.properties.get(mat).currentProgram.program;
    const S = new Set([gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_3D, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY, gl.SAMPLER_2D_ARRAY_SHADOW, gl.SAMPLER_CUBE_SHADOW, gl.INT_SAMPLER_2D, gl.UNSIGNED_INT_SAMPLER_2D]);
    let samplers = 0; const list = [];
    for (let i = 0; i < gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i++) { const u = gl.getActiveUniform(prog, i); if (S.has(u.type)) { samplers += u.size; list.push(u.name + 'x' + u.size); } }
    const src = gl.getAttachedShaders(prog).map(s => ({ type: gl.getShaderParameter(s, gl.SHADER_TYPE), code: gl.getShaderSource(s) }));
    const vs = src.find(s => s.type === gl.VERTEX_SHADER).code, fs = src.find(s => s.type === gl.FRAGMENT_SHADER).code;
    const link = n => {
      const inj = (code, stmt) => { const m = code.lastIndexOf('void main'), e = code.lastIndexOf('}'); let decl = ''; for (let k = 0; k < n; k++) decl += 'varying vec4 vttDum' + k + ';\\n'; let body = ''; for (let k = 0; k < n; k++) body += stmt(k); return code.slice(0, m) + decl + code.slice(m, e) + body + code.slice(e); };
      const a = inj(vs, k => 'vttDum' + k + ' = vec4(position * ' + (k + 1) + '.0, float(gl_VertexID));\\n');
      const b = inj(fs, k => 'pc_fragColor.rgb += vttDum' + k + '.rgb * 1e-7 + vttDum' + k + '.a * 1e-9;\\n');
      const p = gl.createProgram();
      for (const [t, c] of [[gl.VERTEX_SHADER, a], [gl.FRAGMENT_SHADER, b]]) { const s = gl.createShader(t); gl.shaderSource(s, c); gl.compileShader(s); gl.attachShader(p, s); gl.deleteShader(s); }
      gl.linkProgram(p);
      const ok = gl.getProgramParameter(p, gl.LINK_STATUS), log = ok ? '' : (gl.getProgramInfoLog(p) || '').slice(0, 200);
      gl.deleteProgram(p);
      return { ok, log };
    };
    const base = link(0);
    let extra = 0, hi = 33, fail = '';   // busca binária (cada religação recompila o programa inteiro)
    while (base.ok && hi - extra > 1) { const mid = (extra + hi) >> 1, r = link(mid); if (r.ok) extra = mid; else { hi = mid; fail = r.log; } }
    return { samplers, list, religa: base.ok, varyingsLivres: extra, falha: fail, chave: mat.customProgramCacheKey() };
  };
`;

async function portao({ page, browser, base, msgs }) {
  const old = process.env.NOVO === '1' ? null : ['engine/terrain.js'];
  const out = { codigo: old ? REF : 'atual' };
  if (old) await oldRoutes(page, old);
  const room = await joinAsGM(page, base);
  await newScene(page, 'portao', 'rain');
  out.warm = await settleWarm(page, 150000);
  await run(page, `app.cameras.setMode('orbit'); app.engine.camera.position.set(6, 7, 9); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update(); await frames(30); return 1;`);
  out.gfx = await run(page, `const s = app.engine.settings; const gl = app.engine.renderer.getContext();
    return { preset: s.preset, maxShadowLights: s.maxShadowLights, weather: st.scene.weather, maxTex: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS), maxVary: gl.getParameter(gl.MAX_VARYING_VECTORS) };`);
  out.terreno = await run(page, PROBE + `return probe(TV().material);`, 180000);
  out.flora = await run(page, PROBE + `return probe(TV().flora.material);`, 180000);

  // desfazer do 1º traço em bloco sem dados (mestre + jogadora)
  const P = await join2(browser, base, room, msgs, { old });
  await run(P.page, `await until(() => TV()?.flora, 40000); return 1;`);
  const dirt = `const v = TV(); return { peso: +v._layerWeightAt(0, 0, 1).toFixed(3), blocos: Object.keys(v.e.tiles || {}).length };`;
  const u = { antes: { gm: await run(page, dirt), jog: await run(P.page, dirt) } };
  await run(page, `const tool = app.terrain.tool, v = TV(); const keys = v.applyBrush({ x: 0, z: 0, radius: 3, strength: 1, mode: 'paint', layer: 'dirt', relief: false }); for (let i = 0; i < 3; i++) v.applyBrush({ x: 0, z: 0, radius: 3, strength: 1, mode: 'paint', layer: 'dirt', relief: false }); tool._sendAll(keys); await wait(1800); return 1;`);
  u.pintado = { gm: await run(page, dirt), jog: await run(P.page, dirt) };
  u.undo = await run(page, `const m = await st.undo(); await wait(1500); return m;`);
  u.desfeito = { gm: await run(page, dirt), jog: await run(P.page, dirt) };
  u.redo = await run(page, `const m = await st.redo(); await wait(1500); return m;`);
  u.refeito = { gm: await run(page, dirt), jog: await run(P.page, dirt) };
  out.desfazer = u;
  // passo 1: chave de grass apagada pelo desfazer tem de sair da tela (mancha de flores)
  out.chaveApagada = await run(page, `await wait(1700); const id = TV().e.id;
    await st.updateEntity(id, { 'grass.flowerPatches': [{ x: 0, z: 0, r: 3, colors: ['#ff2a1a'] }] }); await wait(800);
    const com = TV().flora.patches.length; await st.undo(); await wait(800);
    return { com, depois: TV().flora.patches.length, temChave: 'flowerPatches' in (TV().e.grass || {}) };`);
  // vizinho (fora do plano, só registrado): desfazer um ✂️ num bloco que já tinha pintura
  out.vizinhoCorte = await run(page, `await wait(1700); const tool = app.terrain.tool, v = TV(), R = v.res, i = Math.round((0 - v.minX) / v.step), c = () => v.gmask[i * R + i];
    const antes = c(); let keys; for (let k = 0; k < 4; k++) keys = v.applyBrush({ x: 0, z: 0, radius: 2, strength: 1, mode: 'cut' }); tool._sendAll(keys); await wait(1200);
    const cortado = c(); await st.undo(); await wait(1200); return { antes, cortado, depoisDoDesfazer: c() };`);
  await P.ctx.close();
  out.pass = u.pintado.jog.peso > 0.5 && u.desfeito.gm.peso < 0.05 && u.desfeito.jog.peso < 0.05 && u.refeito.jog.peso > 0.5
    && out.chaveApagada.com === 1 && out.chaveApagada.depois === 0 && out.terreno.religa;
  return out;
}

const VIEW = { width: 1600, height: 900 };
const CLIP = { x: 260, y: 120, width: 940, height: 640 };
const TOP = `app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 24, 0.02); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update();`;
const LOW = `app.cameras.setMode('orbit'); app.engine.camera.position.set(2, 4.2, 12.5); app.cameras.controls.target.set(3.5, 0, 1.5); app.cameras.controls.update();`;
/** Zona verde→dourada do aceite: retângulo 10×8 no centro, borda suave 3 m. */
const GOLD = { o: 1, n: 'Dourada', s: 'rect', p: [[0, 0]], w: 10, d: 8, a: 0, f: 3, c1: '#b9963a', c2: '#c9a63f', m: 0.35, sc: 5, k: 1 };

/** Relógio do vento parado e flora assentada (nenhuma célula nova por 1,2 s). */
const settle = (page, cam) => run(page, `${cam || ''}
  const { WIND_U } = await import('/js/engine/wind.js');
  if (!window.__fz) { window.__fz = 1; Object.defineProperty(WIND_U.uWindTime, 'value', { configurable: true, get: () => 7, set: () => { } }); }
  let last = -1, still = 0;
  for (let i = 0; i < 120 && still < 4; i++) { await wait(300); const v = TV(); const g = v.flora?.stat.gen ?? 0; still = g === last && !v.zoneMap?.pending && v.flora && v.flora.qi >= v.flora.queue.length ? still + 1 : 0; last = g; }
  await frames(8);
  return still >= 4;`);
const flora = (page, on) => run(page, `TV().flora.group.visible = ${on}; await frames(6); return 1;`);
const shot = async (page, dir, name) => { const buf = await page.screenshot({ clip: CLIP }); if (name) writeFileSync(path.join(dir, name + '.png'), buf); return buf.toString('base64'); };
const diff = (page, a, b) => page.evaluate(async ([a, b]) => {
  const load = s => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s; });
  const get = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const p = get(await load(a)), q = get(await load(b));
  let s = 0, n = 0, big = 0;
  for (let i = 0; i < p.length; i += 4) { const d = (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 3; s += d; n++; if (d > 16) big++; }
  return { media: +(s / n).toFixed(3), pct16: +(100 * big / n).toFixed(3) };
}, [a, b]);

/** Pontos do chão (vista de cima) classificados pela distância ao retângulo da zona: dentro e a mais de f m. */
const samplePoints = page => run(page, `
  const cv = app.engine.renderer.domElement.getBoundingClientRect(), cam = app.engine.camera, out = [];
  cam.updateMatrixWorld();
  for (let x = -14; x <= 14; x += 0.4) for (let z = -12; z <= 12; z += 0.4) {
    const qx = Math.abs(x) - 5, qz = Math.abs(z) - 4, d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
    const cls = d < -2 ? 'dentro' : d > 3 ? 'fora' : null;
    if (!cls) continue;
    const p = cam.position.clone().set(x, TV().surfaceHeightAt(x, z) ?? 0, z).project(cam);
    const sx = cv.left + (p.x + 1) / 2 * cv.width - ${CLIP.x}, sy = cv.top + (1 - p.y) / 2 * cv.height - ${CLIP.y};
    if (sx > 2 && sy > 2 && sx < ${CLIP.width} - 2 && sy < ${CLIP.height} - 2) out.push([cls, Math.round(sx), Math.round(sy)]);
  }
  return out;`);
/** Cor média por classe e a diferença média por ponto entre duas fotos. */
const colors = (page, a, b, pts) => page.evaluate(async ([a, b, pts]) => {
  const load = s => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s; });
  const get = async s => { const im = await load(s); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return x; };
  const A = await get(a), B = await get(b), out = {};
  for (const [cls, x, y] of pts) {
    const p = A.getImageData(x - 1, y - 1, 3, 3).data, q = B.getImageData(x - 1, y - 1, 3, 3).data;
    const o = out[cls] ||= { n: 0, antes: [0, 0, 0], depois: [0, 0, 0], dif: 0 };
    let d = 0;
    for (let k = 0; k < 3; k++) { let s = 0, t = 0; for (let i = 0; i < 36; i += 4) { s += p[i + k]; t += q[i + k]; } o.antes[k] += s / 9; o.depois[k] += t / 9; d += Math.abs(s - t) / 9; }
    o.dif += d / 3; o.n++;
  }
  for (const o of Object.values(out)) { o.antes = o.antes.map(v => +(v / o.n).toFixed(1)); o.depois = o.depois.map(v => +(v / o.n).toFixed(1)); o.dif = +(o.dif / o.n).toFixed(2); }
  return out;
}, [a, b, pts]);

const setZone = (page, id, z) => run(page, `await st.updateEntity(TV().e.id, { 'grass.zones.${id}': ${JSON.stringify(z)} }); await until(() => !TV().zoneMap.pending); await frames(6); return 1;`);

/**
 * Textura de zonas no uniforme da flora (mesmo programa, nada recompila): '1x1' = a neutra (peso 0, como sem zonas),
 * 'assada' = view.zoneMap.tex. Sem P2b o anel não passa zoneTex ao material, então 'assada' é ligada à mão aqui.
 */
const floraTex = (page, qual) => run(page, `const v = TV(), u = v.flora.material.userData.u.uZoneTex;
  if (!window.__z1) { window.__z1 = new (v.zoneMap.tex.constructor)(new Uint8Array(4), 1, 1); window.__z1.needsUpdate = true; }
  u.value = ${qual === '1x1' ? 'window.__z1' : 'v.zoneMap.tex'}; await frames(6); return 1;`);

// ---------------------------------------------------------------- chão e flora: sem zona = igual; zona muda só onde deve
async function chao({ page, browser, base, msgs, outDir }) {
  const P2B = process.env.P2B === '1';   // fase final: a grama tem de mudar SEM ajuda do teste (floraRing passa zoneTex)
  const out = { exigeP2b: P2B };
  const room = await joinAsGM(page, base);
  await newScene(page, 'chao', 'none', '{ size: 32, res: 65 }');
  await run(page, `await st.updateScene(st.viewSceneId, { 'grid.show': false }); await wait(300); return 1;`);
  out.warm = await settleWarm(page, 150000);
  await settle(page, TOP);
  await flora(page, false);
  const chaoNovo = await shot(page, outDir), chaoNovo2 = await shot(page, outDir);
  const H = await join2(browser, base, room, msgs, { gm: true, old: ['engine/terrain.js'], viewport: VIEW });
  await run(H.page, `await until(() => TV()?.flora, 40000); return 1;`);
  await settleWarm(H.page, 150000);
  await settle(H.page, TOP);
  await flora(H.page, false);
  const chaoHead = await shot(H.page, outDir);
  out.chaoSemZona = { ruido: await diff(page, chaoNovo, chaoNovo2), novoXhead: await diff(page, chaoNovo, chaoHead), headChave: await run(H.page, `return TV().material.customProgramCacheKey();`), chave: await run(page, `return TV().material.customProgramCacheKey();`) };
  await H.ctx.close();

  // flora: textura 1×1 (hoje) × textura assada de peso 0 (zona com força 0: rgb da zona, a = 0)
  await flora(page, true);
  await settle(page);
  const f1 = await shot(page, outDir);
  await setZone(page, 'zzero', { ...GOLD, s: 'all', k: 0, f: 0 });
  await settle(page);
  out.p2bLigado = await run(page, `const v = TV(); window.__zo = v.flora.material.userData.u.uZoneTex.value; return window.__zo === v.zoneMap.tex;`);
  await floraTex(page, '1x1');
  const f1x1 = await shot(page, outDir);
  await floraTex(page, 'assada');
  const f2 = await shot(page, outDir);
  // com P2B=1 volta o que o jogo pôs; sem P2b a textura assada continua ligada à mão para as fotos da grama
  if (P2B) await run(page, `TV().flora.material.userData.u.uZoneTex.value = window.__zo; await frames(6); return 1;`);
  out.floraPeso0 = { '1x1_x_assada': await diff(page, f1x1, f2), antesDaZona: await diff(page, f1, f2), texelRGBA: await run(page, `return [...TV().zoneMap.data.slice(0, 4)];`) };
  await run(page, `await st.updateEntity(TV().e.id, { 'grass.zones.zzero': null }); await wait(500); return 1;`);

  // zona verde → dourada: antes
  await settle(page);
  const pts = await samplePoints(page);
  const gA = await shot(page, outDir, 'topo_grama_antes');
  await flora(page, false); const cA = await shot(page, outDir, 'topo_chao_antes');
  await settle(page, LOW); await shot(page, outDir, 'zona_chao_antes');
  await flora(page, true); await shot(page, outDir, 'zona_grama_antes');

  await mainEval(page, PD + '; return 1;', 60000);
  const progs0 = await run(page, `window.__pd.mark('z'); return app.engine.renderer.info.programs.length;`);
  await setZone(page, 'zgold', GOLD);
  await settle(page);
  await shot(page, outDir, 'zona_grama_depois');
  await flora(page, false); await shot(page, outDir, 'zona_chao_depois');
  await settle(page, TOP); const cD = await shot(page, outDir, 'topo_chao_depois');
  await flora(page, true); await settle(page); const gD = await shot(page, outDir, 'topo_grama_depois');
  out.chao = await colors(page, cA, cD, pts);
  out.grama = await colors(page, gA, gD, pts);

  // trocar cor: nenhuma célula da flora é refeita
  const g0 = await run(page, `return TV().flora.stat.gen;`);
  await setZone(page, 'zgold', { ...GOLD, c1: '#6a5aa8', c2: '#4a7a9a' });
  await run(page, `await wait(1500); return 1;`);
  const g1 = await run(page, `return TV().flora.stat.gen;`);
  const gC = await shot(page, outDir, 'topo_grama_outra_cor');
  out.trocaCor = { genAntes: g0, genDepois: g1, mudou: (await colors(page, gD, gC, pts)).dentro.dif };
  out.programas = await run(page, `const r = window.__pd.report('z'); return { antes: ${progs0}, depois: app.engine.renderer.info.programs.length, emQuadro: r.byVia?.RENDER || 0 };`);

  const muda = o => o.dentro.dif > 8 && o.fora.dif < 1;
  out.pass = out.chaoSemZona.novoXhead.media <= 1 && out.floraPeso0['1x1_x_assada'].media <= Math.max(0.05, out.chaoSemZona.ruido.media)
    && muda(out.chao) && muda(out.grama) && (!P2B || out.p2bLigado) && g1 === g0 && out.trocaCor.mudou > 8 && out.programas.emQuadro === 0;
  return out;
}

// ---------------------------------------------------------------- sincronização, desfazer, permissões, recarregar, ampliar
const STATE = `
  const v = TV(); v.zoneMap.step(Infinity);
  const D = v.zoneMap.data; let h = 0, n = 0;
  for (let i = 0; i < D.length; i += 4) if (D[i + 3]) { h = Math.imul(h ^ (D[i] | D[i + 1] << 8 | D[i + 2] << 16 | D[i + 3] << 24) ^ i, 16777619); n++; }
  return { h: h >>> 0, n, zonas: Object.keys(v.e.grass.zones || {}).sort().join(), flor: [[-8, 0], [8, 0], [0, 9]].map(p => v.flowerMixAt(p[0], p[1])?.mode || '-').join(), manchas: v.flora.patches.length };`;

async function sync({ page, browser, base, msgs }) {
  const out = {}, fail = [];
  const room = await joinAsGM(page, base);
  await newScene(page, 'sync', 'none', '{ size: 32, res: 65 }');
  await settleWarm(page, 150000);
  const G2 = await join2(browser, base, room, msgs, { gm: true });
  const P = await join2(browser, base, room, msgs);
  for (const c of [G2, P]) await run(c.page, `await until(() => TV()?.flora, 40000); return 1;`);
  const all = async () => [await run(page, STATE), await run(G2.page, STATE), await run(P.page, STATE)];
  const same = async (nome, esperado = null) => {
    await page.waitForTimeout(1700);   // (também passa da janela de 1,5 s que funde passos do histórico)
    const s = await all(), k = x => JSON.stringify(x);
    if (k(s[0]) !== k(s[1]) || k(s[0]) !== k(s[2])) fail.push(nome + ': clientes diferentes ' + k(s));
    if (esperado && k(s[0]) !== k(esperado)) fail.push(nome + ': ' + k(s[0]) + ' ≠ ' + k(esperado));
    return s[0];
  };
  const upd = (pg, changes) => run(pg, `await st.updateEntity(TV().e.id, ${JSON.stringify(changes)}); return 1;`);
  const key = async k => { await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press(k); };

  const S0 = await same('início');
  const za = { o: 1, s: 'circle', p: [[-8, 0]], r: 4, f: 2, c1: '#b9963a', fl: { mode: 'mono', sp: ['poppy'], cols: ['#d9241a'], dens: 2 } };
  await upd(page, { 'grass.zones.zaaaaaa': za });
  const S1 = await same('criar');
  await upd(page, { 'grass.zones.zaaaaaa': { ...za, c1: '#a5662a', r: 5 } });
  const S2 = await same('editar');
  await upd(page, { 'grass.zones.zaaaaaa': null });
  const S3 = await same('remover');
  out.estados = { S0, S1, S2, S3 };
  if (!(S0.n === 0 && S1.n > 0 && S2.h !== S1.h && S3.n === 0 && S1.flor.startsWith('mono'))) fail.push('estados criar/editar/remover não mudaram como esperado');
  await key('Control+z'); await same('desfazer remover', S2);
  await key('Control+z'); await same('desfazer editar', S1);
  await key('Control+z'); await same('desfazer criar', { ...S0 });
  await key('Control+y'); await same('refazer criar', S1);
  await key('Control+y'); await same('refazer editar', S2);
  await key('Control+y'); await same('refazer remover', S3);

  // 2 mestres em zonas diferentes ao mesmo tempo
  const zb = { o: 2, s: 'rect', p: [[8, 0]], w: 8, d: 6, f: 2, c1: '#4f7a2e', fl: { mode: 'none' } }, zc = { o: 3, s: 'circle', p: [[0, 9]], r: 4, f: 2, c1: '#6a5aa8', fl: { mode: 'mix' } };
  await Promise.all([upd(page, { 'grass.zones.zbbbbbb': zb }), upd(G2.page, { 'grass.zones.zcccccc': zc })]);
  const D = await same('2 mestres');
  out.doisMestres = D;
  if (D.zonas !== 'zbbbbbb,zcccccc' || !D.flor.includes('none') || !D.flor.includes('mix')) fail.push('2 mestres: ' + D.zonas + ' ' + D.flor);
  await key('Control+z');
  const D2 = await same('desfazer do mestre 1');
  if (D2.zonas !== 'zcccccc') fail.push('desfazer do mestre 1 devia tirar só a dele: ' + D2.zonas);
  await key('Control+y'); await same('refazer do mestre 1', D);

  // mistura do mapa inteiro e manchas antigas: chave apagada pelo desfazer sai da tela
  await upd(page, { 'grass.flowerMix': { mode: 'species', sp: ['daisy'] } });
  const M = await same('flowerMix');
  await key('Control+z'); const M0 = await same('desfazer flowerMix', D);
  await upd(page, { 'grass.flowerPatches': [{ x: 0, z: 0, r: 3, colors: ['#ff2a1a'] }] });
  const F = await same('mancha');
  await key('Control+z'); const F0 = await same('desfazer mancha', D);
  out.chaveApagada = { flowerMix: [M.flor, M0.flor], manchas: [F.manchas, F0.manchas] };
  if (!M.flor.includes('species') || M0.flor.includes('species') || F.manchas !== 1 || F0.manchas !== 0) fail.push('chave apagada continua na tela: ' + JSON.stringify(out.chaveApagada));

  // jogador não edita o terreno
  out.jogador = await run(P.page, `try { await st.updateEntity(TV().e.id, { 'grass.zones.zjjjjjj': { s: 'all', c1: '#ff0000' } }); return 'ACEITOU'; } catch (e) { return 'recusado: ' + e.message; }`);
  if (!out.jogador.startsWith('recusado')) fail.push('jogador não foi recusado');
  await same('depois da recusa', D);

  // V9 (P2b): desfazer um ✂️ num bloco já pintado devolve a grama nos 3 clientes (bloco sem 'g' volta à base)
  const GM0 = `const v = TV(), i = Math.round((0 - v.minX) / v.step); return v.gmask[i * v.res + i];`;
  const grama = async () => [await run(page, GM0), await run(G2.page, GM0), await run(P.page, GM0)];
  const pincel = o => run(page, `const tool = app.terrain.tool, v = TV(); let keys; for (let k = 0; k < 4; k++) keys = v.applyBrush(${JSON.stringify(o)}); tool._sendAll(keys); await wait(2000); return 1;`);
  const corte = { antes: await grama() };
  await pincel({ x: 0, z: 0, radius: 3, strength: 1, mode: 'paint', layer: 'dirt', relief: false });
  await pincel({ x: 0, z: 0, radius: 2, strength: 1, mode: 'cut' });
  corte.cortado = await grama();
  await key('Control+z'); await page.waitForTimeout(1700);
  corte.desfeito = await grama();
  out.corte = corte;
  if (!(corte.cortado.every((g, i) => g < corte.antes[i] - 50) && corte.desfeito.every((g, i) => g === corte.antes[i]))) fail.push('desfazer do corte de grama: ' + JSON.stringify(corte));

  // recarregar mantém
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.scene-canvas, .join-form', { timeout: 60000 });
  if (await page.$('.join-form')) {
    await page.fill('.join-form input[type=text]', 'Mestre QA'); await page.check('.join-form input[type=checkbox]');
    await page.fill('.join-form input[type=password]:visible', 'gm123'); await page.click('.join-form button[type=submit]');
  }
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await run(page, `await until(() => TV()?.flora, 40000); return 1;`);
  await same('recarregar', D);

  // ampliar o terreno não desloca a zona
  const at = `const v = TV(), z = v.zoneMap; z.step(Infinity); return [[8, 0], [0, 9], [11, 2], [-9, -9]].map(([x, y]) => { const i = Math.floor((x - v.tMin.x) / z.cell), j = Math.floor((y - v.tMin.y) / z.cell), o = (j * z.n + i) * 4; return [z.data[o + 3] ? [...z.data.slice(o, o + 3)] : 0, z.data[o + 3], v.flowerMixAt(x, y)?.mode || '-']; });`;
  const a0 = await run(page, at);
  const size = await run(page, `await app.terrain.growTo(-40, -40, 40, 40); await until(() => TV().size > 60 && TV().flora, 30000); await wait(1500); return TV().size;`);
  const a1 = await run(page, at);
  const perto = a0.every((q, i) => Math.abs(q[1] - a1[i][1]) <= 40 && q[2] === a1[i][2] && (!q[0] || !a1[i][0] || q[0].every((c, k) => Math.abs(c - a1[i][0][k]) <= 6)));
  out.ampliar = { lado: size, antes: a0, depois: a1 };
  if (!(size > 60 && perto)) fail.push('ampliar deslocou a zona');
  await G2.ctx.close(); await P.ctx.close();
  out.falhas = fail;
  out.pass = fail.length === 0;
  return out;
}

// ---------------------------------------------------------------- custo de assar no navegador (24 zonas, terreno de 200 m)
async function custo({ page, base }) {
  await joinAsGM(page, base);
  await newScene(page, 'custo', 'none', '{ size: 200, res: 401 }');
  await settleWarm(page, 180000);
  const out = await run(page, `
    const zonas = {};
    for (let i = 0; i < 24; i++) {
      const x = ((i * 67) % 160) - 80, z = ((i * 41) % 150) - 75, s = ['circle', 'rect', 'stroke', 'circle'][i % 4];
      zonas['grass.zones.z' + (100000 + i)] = { o: i, s: i === 0 ? 'all' : s, p: s === 'stroke' ? Array.from({ length: 40 }, (_, k) => [x + k * 1.2, z + Math.sin(k / 3) * 5]) : [[x, z]], r: s === 'stroke' ? 4 : 16, w: 30, d: 22, a: 25, f: 3, c1: '#b9963a', c2: '#8f8a35' };
    }
    const v = TV(), zm = v.zoneMap, orig = zm.step, t = [];
    zm.step = function (ms) { const a = performance.now(), had = this.pending; const r = orig.call(this, ms); if (had) t.push(performance.now() - a); return r; };
    const g0 = v.flora.stat.gen;
    await st.updateEntity(v.e.id, zonas);
    await until(() => !zm.pending, 120000);
    t.sort((a, b) => a - b);
    const { ZoneMap } = await import('/js/engine/floraZones.js');
    const fresh = new ZoneMap(v); const a = performance.now(); fresh.set(v.e.grass.zones, v.e.grass.color); fresh.step(Infinity); const carga = performance.now() - a; fresh.dispose();
    return { texels: zm.n * zm.n, quadros: t.length, p50: +t[t.length >> 1].toFixed(2), p99: +t[Math.floor(t.length * 0.99)].toFixed(2), pior: +t[t.length - 1].toFixed(2), cargaInteiraMs: Math.round(carga) };`, 240000);
  out.pass = out.p99 <= 1.5;
  return out;
}

export default async (env) => {
  const FASE = process.env.FASE || 'portao';
  const { msgs, outDir } = env;
  mkdirSync(outDir, { recursive: true });
  const fases = { portao, chao, sync, custo };
  const out = { fase: FASE, ...(await fases[FASE](env)) };
  out.erros = msgs.filter(m => /pageerror|\[error\]|texture units|Shader Error/i.test(m)).slice(0, 12);
  if (out.erros.length) out.pass = false;
  return out;
};
