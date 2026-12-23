// V9 (4.1): vento único — imagens e critérios no navegador, em execuções curtas (no máximo ~3 min cada; há uma trava global).
// Monta UMA cena pequena (terreno com grama e flores, árvores, campo de flores, gramado, campo japonês, bambuzal, plantas
// soltas) e fotografa a MESMA mesa em duas versões: a nova e a "antes" (nature.js e assetsJpFlora.js do commit REF; wind.js de
// REF + o bloco SWAY, que só acrescenta). O relógio do vento fica congelado em t0 + k·0,25 s, então os quadros são comparáveis.
// Uso (em tools/qa, na ordem; o 2º usa a mesa e as fotos do 1º):
//   FASE=depois GPU=1 node run.mjs http://localhost:<porta> tests/y9_f4_vento.mjs out/y9_f4_vento
//   FASE=antes  GPU=1 node run.mjs http://localhost:<porta> tests/y9_f4_vento.mjs out/y9_f4_vento   (gera as folhas e compara)
//   FASE=progs MAPA=vila|japao [OLD=1] ...  (0 programas compilados em quadro na vila / no Japão feudal)
// REF=HEAD (padrão)
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const WINDS = { calmo: [0.2, 0.07], padrao: [0.6, 0.2], tempestade: [1.8, 0.6] };
const VIEWS = { principal: [[0.3, 1.9, 6.4], [0, 0.9, -0.5]], extras: [[13.5, 2.6, 8.5], [10, 1.0, -0.5]] };
const CLIP = { x: 240, y: 150, width: 960, height: 600 };

export async function oldRoutes(page, ref = process.env.REF || 'HEAD') {
  const show = rel => execFileSync('git', ['show', `${ref}:public/js/${rel}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  const cur = readFileSync(path.join(ROOT, 'public/js/engine/wind.js'), 'utf8').split('\r\n').join('\n');
  const a = cur.indexOf('export const SWAY = {'), b = cur.indexOf('`;', cur.indexOf('export const SWAY_GLSL'));
  let wind = show('engine/wind.js').split('\r\n').join('\n');
  if (a >= 0 && b > a && !wind.includes('export const SWAY = {')) wind += '\n' + cur.slice(a, b + 2) + '\n';
  const bodies = { 'engine/wind.js': wind, 'engine/nature.js': show('engine/nature.js'), 'build/assetsJpFlora.js': show('build/assetsJpFlora.js') };
  await page.route('**/js/**', route => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    return bodies[rel] ? route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies[rel] }) : route.fallback();
  });
}

async function joinRoom(page, base, id) {
  await page.goto(base + '/?room=' + id, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.join-form', { timeout: 20000 });
  await page.fill('.join-form input[type=text]', 'Mestre QA');
  await page.check('.join-form input[type=checkbox]');
  await page.fill('.join-form input[type=password]:visible', 'gm123');
  await page.click('.join-form button[type=submit]');
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await page.waitForTimeout(2500);
}

const run = async (page, code, timeout = 120000) => {
  const r = await mainEval(page, `const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms)), frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };\n` + code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
};

const BUILD = `
  const { createScene, createEntity } = await import('/js/shared/entities.js');
  const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
  const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'vento' }) });
  st.viewScene(sc.id); await wait(1500);
  const tree = (pos, p) => primitiveEntities('tree', pos, { data: { params: p } });
  const E = [createEntity('terrain', { size: 32, res: 64, grass: { enabled: true, density: 22, height: 0.35, width: 1, color: '#4c7a31', colorVariance: 0.25, wind: 0.6, flowers: 0.1 } })];
  E.push(...tree([-2.4, 0, -2.2], { species: 'oak', height: 4.2, seed: 5, season: 'summer' }), ...tree([3.6, 0, -4], { species: 'birch', height: 5.5, seed: 9, season: 'summer' }));
  E.push(createEntity('prop', { name: 'Campo', primitive: 'flowerfield', position: [1.3, 0, 1.2], params: { shape: 'round', w: 3.6, d: 3.6, density: 5, palette: 'mix', seed: 4 }, collider: 'none' }));
  E.push(...primitiveEntities('pack:flower-field', [12, 0, -1.5], { data: { params: { r: 4, seed: 2 } } }));
  E.push(...primitiveEntities('pack:bamboo-grove', [13.5, 0, -6], { data: { params: { w: 5, d: 2.5, h: 5, seed: 3 } } }));
  E.push(...primitiveEntities('grass-patch', [7, 0, 1], { data: { params: { w: 3, d: 3, density: 45, height: 0.45, wind: 0.6, flowers: 0.12, seed: 7 } } }));
  E.push(...primitiveEntities('pack:bush', [8, 0, 3.4]), ...primitiveEntities('pack:flowers', [9.4, 0, 3.6]), ...primitiveEntities('pack:reeds', [10.6, 0, 3.4]), ...primitiveEntities('pack:fern', [11.8, 0, 3.6]));
  E.push(...tree([7.2, 0, -4], { species: 'oak', height: 4.5, seed: 12, season: 'summer', fruit: 'apple' }));
  await st.createEntities(E);
  await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 10, 'environment.timeSpeed': 0, 'vision.fogOfWar': false, 'vision.globalLight': true, 'weather.type': 'none', 'weather.wind': [0.6, 0.2], 'weather.gust': 0.5, 'weather.windRandom': 0 });
  await app.socket.request('scene.activate', { id: st.viewSceneId }, 30000);
  return sc.id;`;

/** Espera a cena assentar e instala o relógio congelado do vento. */
async function prepare(page) {
  await run(page, `app.cameras.setMode('orbit'); return 1;`);
  await setView(page, 'principal');
  await settleWarm(page, 45000);
  log('aquecido');
  await run(page, `
    let last = '', still = 0;
    for (let i = 0; i < 80 && still < 4; i++) { await wait(400); const v = app.scenes.viewsOf('terrain')[0]; const n = (v?.flora?.stat?.gen ?? 0) + '|' + app.engine.renderer.info.programs.length + '|' + app.scenes.views.size; still = n === last && v?.flora ? still + 1 : 0; last = n; }
    const { WIND_U } = await import('/js/engine/wind.js');
    let real = WIND_U.uWindTime.value; window.__wt = null;
    Object.defineProperty(WIND_U.uWindTime, 'value', { configurable: true, get: () => window.__wt ?? real, set: v => { real = v; } });
    return last;`, 90000);
}
const setView = (page, name, custom) => {
  const [p, t] = custom || VIEWS[name];
  return run(page, `app.cameras.controls.maxPolarAngle = Math.PI; app.engine.camera.position.set(${p}); app.cameras.controls.target.set(${t}); app.cameras.controls.update(); await wait(700); return 1;`);
};
const setWind = (page, w) => run(page, `await st.updateScene(st.viewSceneId, { 'weather.wind': [${w}], 'weather.gust': 0.5, 'weather.windRandom': 0 }); await wait(400); return 1;`);
const shotAt = async (page, t, clip = CLIP) => { await run(page, `window.__wt = ${t}; await frames(3); return 1;`); return (await page.screenshot({ clip })).toString('base64'); };

/** Diferença entre duas fotos (média por canal e % de pixels que mudaram mais de 24/255). */
const diff = (tool, a, b) => tool.evaluate(async ([a, b]) => {
  const load = s => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s; });
  const [A, B] = [await load(a), await load(b)];
  const get = im => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; };
  const p = get(A), q = get(B);
  let s = 0, n = 0, big = 0;
  for (let i = 0; i < p.length; i += 4) { const d = (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 3; s += d; n++; if (d > 24) big++; }
  return { media: +(s / n).toFixed(3), pct: +(100 * big / n).toFixed(3) };
}, [a, b]);

/** Folha de contato: linhas = [{ rotulo, fotos[] }], cada foto reduzida para w × h. */
async function sheet(tool, file, rows, w, h, cols, crop = null) {
  const url = await tool.evaluate(async ([rows, w, h, cols, crop]) => {
    const load = s => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s; });
    const lines = rows.reduce((s, r) => s + Math.ceil(r.fotos.length / cols), 0);
    const c = document.createElement('canvas'); c.width = cols * w; c.height = lines * h + rows.length * 26;
    const x = c.getContext('2d'); x.fillStyle = '#111'; x.fillRect(0, 0, c.width, c.height);
    let y = 0;
    for (const r of rows) {
      x.fillStyle = '#fff'; x.font = 'bold 18px sans-serif'; x.fillText(r.rotulo, 8, y + 19); y += 26;
      for (let k = 0; k < r.fotos.length; k++) {
        const im = await load(r.fotos[k]);
        if (crop) x.drawImage(im, crop[0], crop[1], w, h, (k % cols) * w, y + Math.floor(k / cols) * h, w - 2, h - 2);
        else x.drawImage(im, (k % cols) * w, y + Math.floor(k / cols) * h, w - 2, h - 2);
      }
      y += Math.ceil(r.fotos.length / cols) * h;
    }
    return c.toDataURL('image/png').split(',')[1];
  }, [rows, w, h, cols, crop]);
  writeFileSync(file, Buffer.from(url, 'base64'));
}

let T0 = Date.now();
const log = m => console.error(`[vento +${((Date.now() - T0) / 1000).toFixed(1)}s] ${m}`);

/** Tudo o que se fotografa numa versão (uma página só: os 3 ventos na mesma sessão). */
async function capture(page, tool, extraShadow) {
  const R = { seq: {}, extras: {}, zero: null, pisa: {}, sombra: [] };
  await page.bringToFront();                           // aba em segundo plano perde quadros
  await prepare(page);
  log('cena pronta');
  R.links = await run(page, `const Rn = app.engine.renderer, gl = Rn.getContext(); return { programas: Rn.info.programs.length, semLink: Rn.info.programs.filter(p => !gl.getProgramParameter(p.program, gl.LINK_STATUS)).map(p => p.name), chaves: [...new Set(Rn.info.programs.map(p => p.cacheKey.split(',').pop()).filter(k => /^vtt-(flora|tree|grass|fruit)/.test(k)))].sort() };`);
  await setView(page, 'principal');
  R.plantas = await run(page, `let l = []; for (const L of app.scenes.viewsOf('terrain')[0].flora.layers) { const a = L.off.array; for (let i = 0; i < L.geo.instanceCount; i++) if (Math.hypot(a[i * 4], a[i * 4 + 1]) < 6) l.push(Math.round(a[i * 4] * 100) + ',' + Math.round(a[i * 4 + 1] * 100)); } return l;`);
  for (const [nome, w] of Object.entries(WINDS)) {
    await setWind(page, w);
    await setView(page, 'principal');
    R.seq[nome] = [];
    for (let k = 0; k < 8; k++) R.seq[nome].push(await shotAt(page, 40 + k * 0.25));
    await setView(page, 'extras');
    R.extras[nome] = [];
    for (const t of [38, 40, 43, 45.5]) R.extras[nome].push(await shotAt(page, t));   // janela larga: a onda lenta dura ~9 s
    log('vento ' + nome);
  }
  await setWind(page, [0, 0]);
  R.zero = {};
  for (const v of ['principal', 'extras']) {
    await setView(page, v); await run(page, `await wait(1500); return 1;`);
    const a = await shotAt(page, 40), b = await shotAt(page, 40), c = await shotAt(page, 41.7);
    R.zero[v] = { ruido: await diff(tool, a, b), outroInstante: await diff(tool, b, c) };
  }
  log('vento 0');
  await page.bringToFront();
  const at = [-0.2, 0, 2.4];
  await setWind(page, WINDS.tempestade); await setView(page, null, [[at[0], 4.2, at[2] + 1.6], [at[0], 0, at[2]]]); await run(page, `await wait(1200); return 1;`);
  const livre = await shotAt(page, 40);
  const id = await run(page, `
    const r = await st.createEntities([{ kind: 'token', name: 'Pisa', position: [${at}] }]); const id = r?.ids?.[0];
    for (let i = 0; i < 100 && !app.scenes.views.get(id)?.root; i++) await wait(100);
    await wait(2000);
    for (const c of app.scenes.views.get(id).root.children) c.visible = false;   // some o desenho; a pegada continua
    await frames(6); return id;`);
  const pisado = await shotAt(page, 40);
  R.pisa = { fotos: [livre, pisado], dif: await diff(tool, livre, pisado) };
  await page.bringToFront();
  await run(page, `await st.deleteEntities(['${id}']); return 1;`);
  log('pisoteio');
  if (extraShadow) {
    await setView(page, null, [[2.5, 6.5, 3.5], [-1.5, 0, -3.5]]); await run(page, `await wait(1000); return 1;`);
    for (let k = 0; k < 4; k++) R.sombra.push(await shotAt(page, 40 + k * 0.6));
    log('sombra');
  }
  return R;
}

/** Grava as fotos em disco (a 2ª execução monta as folhas com elas). */
function save(dir, tag, R) {
  mkdirSync(dir + '/q', { recursive: true });
  const meta = { links: R.links, plantas: R.plantas, zero: R.zero, pisa: R.pisa.dif, arquivos: [] };
  const put = (name, b64) => { writeFileSync(`${dir}/q/${tag}_${name}.png`, Buffer.from(b64, 'base64')); meta.arquivos.push(name); };
  for (const nome of Object.keys(WINDS)) { R.seq[nome].forEach((f, k) => put(`seq_${nome}_${k}`, f)); R.extras[nome].forEach((f, k) => put(`extras_${nome}_${k}`, f)); }
  R.pisa.fotos.forEach((f, k) => put('pisa_' + k, f));
  R.sombra.forEach((f, k) => put('sombra_' + k, f));
  return meta;
}
const load = (dir, tag) => {
  const get = name => readFileSync(`${dir}/q/${tag}_${name}.png`).toString('base64');
  const seq = {}, extras = {};
  for (const nome of Object.keys(WINDS)) { seq[nome] = Array.from({ length: 8 }, (_, k) => get(`seq_${nome}_${k}`)); extras[nome] = Array.from({ length: 4 }, (_, k) => get(`extras_${nome}_${k}`)); }
  return { seq, extras, pisa: { fotos: [get('pisa_0'), get('pisa_1')] } };
};

async function progs(page, base, outDir) {
  const out = {};
  await run(page, `window.__wt = null; return 1;`);
  await run(page, T_HELPERS + ' return 1;');
  await mainEval(page, PD, 60000);   // o PD declara 'app' por conta própria: sem o prefixo do run()
  const MAPAS = { vila: ['vila', 'village', 7], japao: ['japaoFeudal', 'japan-feudal', 5] };
  for (const [nome, type, seed] of [MAPAS[process.env.MAPA || 'vila']]) {
    await run(page, `
      const { createScene } = await import('/js/shared/entities.js');
      window.__pd.mark('${nome}0');
      const sc = await app.socket.request('scene.create', { scene: createScene({ name: '${nome}' }) });
      st.viewScene(sc.id); await wait(1500);
      const g = await window.__t.gen('${type}', { size: 'small', seed: ${seed} });
      const m = g.map, flat = {};
      for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene?.[k] || {})) flat[k + '.' + s] = v;
      flat['vision.fogOfWar'] = false; flat['vision.globalLight'] = true; if (m.scene?.bounds) flat.bounds = m.scene.bounds;
      await st.updateScene(st.viewSceneId, flat);
      await app.socket.request('scene.activate', { id: st.viewSceneId }, 30000);
      return 1;`, 600000);
    await setView(page, null, [[0, 9, 16], [0, 1, 0]]);
    await settleWarm(page, 180000);
    await run(page, `await wait(5000); window.__pd.mark('${nome}1'); return 1;`);
    for (const v of [[[0, 9, 16], [0, 1, 0]], [[14, 2.2, 10], [0, 1.5, -6]], [[-14, 3, -10], [4, 1, 4]], [[30, 30, 36], [0, 0, 0]]]) await setView(page, null, v);
    await run(page, `await wait(3000); return 1;`);
    out[nome] = await run(page, `
      const mine = /vtt-flora|vtt-grass|vtt-tree|vtt-fruit|jbsway|sway2/;
      const P = app.engine.renderer.info.programs, gl = app.engine.renderer.getContext();
      const all = window.__pd.report('${nome}0'), after = window.__pd.report('${nome}1');
      const L0 = window.__pdMarks['${nome}0'].logLen;
      const meus = (window.__pdLog || []).slice(L0).filter(x => x.via === 'RENDER').map(x => ({ obj: x.obj, mat: x.mat, pname: x.pname }));
      const keys = new Set(P.map(p => p.cacheKey.split(',').pop()));
      return { renderDesdeACriacao: all.byVia?.RENDER || 0, renderDepoisDeAssentar: after.byVia?.RENDER || 0, renderLista: meus,
        renderDaFlora: P.filter(p => mine.test(p.cacheKey)).map(p => p.cacheKey.split(',').pop()).length, chavesDaFlora: [...keys].filter(k => mine.test(k)),
        semLink: P.filter(p => !gl.getProgramParameter(p.program, gl.LINK_STATUS)).map(p => p.name) };`);
    await page.screenshot({ path: `${outDir}/progs_${nome}.png` });
  }
  return out;
}

export default async ({ page, browser, base, outDir, msgs }) => {
  const fase = process.env.FASE || 'depois';
  T0 = Date.now();
  // limite de tempo: a trava do navegador é de todos (o processo encerra e solta a trava)
  setTimeout(() => { console.log(JSON.stringify({ abortado: 'passou de 200 s', fase })); process.exit(3); }, 200000).unref();
  const out = { pass: false, fase };
  const erros = () => msgs.filter(m => /pageerror|Shader Error|\[error\]/i.test(m)).slice(0, 12);
  const other = async () => {
    const p = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
    p.on('pageerror', e => msgs.push(`[pageerror] ${e.message}`));
    p.on('console', m => { if (m.type() === 'error') msgs.push(`[error] ${m.text()}`); });
    return p;
  };
  // as duas versões entram na sala pelo MESMO caminho (entrada nova), para o anel de flora nascer igual
  const enter = async (p, sala) => {
    await joinRoom(p, base, sala);
    await run(p, `const v = Object.values(st.state.scenes).find(x => x.name === 'vento'); st.viewScene(v.id); await app.socket.request('scene.activate', { id: v.id }, 30000); await wait(2500); return 1;`);
    log('entrou na sala');
  };

  if (fase === 'progs') {
    // OLD=1: mesma sequência com os três módulos do commit REF (contexto novo, para as rotas valerem desde o 1º import)
    const old = !!process.env.OLD, p = old ? await other() : page;
    if (old) await oldRoutes(p);
    await joinAsGM(p, base);
    out.versao = old ? 'antes' : 'depois';
    out.versaoConferida = await p.evaluate(async k => (await (await fetch('/js/engine/nature.js')).text()).includes(k), old ? 'vtt-flora-1' : 'vtt-flora-2');
    if (!out.versaoConferida) return out;
    out.progs = await progs(p, base, outDir);
    out.errors = erros();
    // critério do plano (§8): 0 programas em quadro DEPOIS de assentar. A contagem na criação do mapa é uma corrida entre o aquecimento
    // e o 1º quadro (acontece igual no código antigo, OLD=1) e fica só como informação (renderDesdeACriacao / renderLista).
    out.pass = !out.errors.length && Object.values(out.progs).every(p => p.renderDepoisDeAssentar === 0 && !p.semLink.length);
    return out;
  }

  if (fase === 'depois') {
    const id = await joinAsGM(page, base);
    await run(page, BUILD, 60000);
    log('cena criada');
    await page.goto('about:blank');
    const fresh = await other();
    await enter(fresh, id);
    const tool = await other();
    const R = await capture(fresh, tool, true);
    const meta = save(outDir, 'depois', R);
    await sheet(tool, `${outDir}/sombra_tempestade.png`, [{ rotulo: 'DEPOIS · tempestade: copa e sombra em 4 instantes (0,6 s)', fotos: R.sombra }], 960, 600, 2);
    meta.sala = id; meta.errors = erros();
    writeFileSync(outDir + '/depois.json', JSON.stringify(meta, null, 1));
    Object.assign(out, { sala: id, links: meta.links, plantas: meta.plantas.length, vento0: meta.zero, pisoteio: meta.pisa, errors: meta.errors });
    out.pass = !out.errors.length && !meta.links.semLink.length && meta.links.chaves.includes('vtt-flora-2')
      && Object.values(meta.zero).every(v => v.outroInstante.media <= v.ruido.media + 0.15) && meta.pisa.pct > 0.5;
    log('fim');
    return out;
  }

  // antes: mesma mesa, módulos do commit REF
  const D = JSON.parse(readFileSync(outDir + '/depois.json', 'utf8'));
  await page.goto('about:blank');
  const old = await other();
  await oldRoutes(old);
  await enter(old, D.sala);
  const tool = await other();
  const R = await capture(old, tool, false);
  save(outDir, 'antes', R);
  const velho = load(outDir, 'antes'), novo = load(outDir, 'depois');
  for (const nome of Object.keys(WINDS)) {
    await sheet(tool, `${outDir}/folha_${nome}.png`, [{ rotulo: `ANTES · vento ${nome} [${WINDS[nome]}] · 8 quadros de 0,25 s`, fotos: velho.seq[nome] }, { rotulo: `DEPOIS · vento ${nome}`, fotos: novo.seq[nome] }], 480, 300, 4);
    await sheet(tool, `${outDir}/perto_${nome}.png`, [{ rotulo: `ANTES · ${nome} (perto, tamanho real)`, fotos: [0, 2, 4, 6].map(k => velho.seq[nome][k]) }, { rotulo: `DEPOIS · ${nome}`, fotos: [0, 2, 4, 6].map(k => novo.seq[nome][k]) }], 480, 300, 4, [430, 290]);
    await sheet(tool, `${outDir}/extras_${nome}.png`, [{ rotulo: `ANTES · ${nome} · campo japonês, bambu, gramado, plantas soltas, macieira (t = 38; 40; 43; 45,5 s)`, fotos: velho.extras[nome] }, { rotulo: `DEPOIS · ${nome}`, fotos: novo.extras[nome] }], 480, 300, 4);
  }
  await sheet(tool, `${outDir}/pisa_tempestade.png`, [{ rotulo: 'ANTES · tempestade: sem token | com token (desenho escondido)', fotos: velho.pisa.fotos }, { rotulo: 'DEPOIS · tempestade', fotos: novo.pisa.fotos }], 960, 600, 2);
  out.movimento = {};
  for (const [nome, F] of [['antes', velho], ['depois', novo]]) for (const w of Object.keys(WINDS)) (out.movimento[nome] ||= {})[w] = (await diff(tool, F.seq[w][0], F.seq[w][4])).media;
  out.vento0 = { antes: R.zero, depois: D.zero };
  out.pisoteio = { antes: R.pisa.dif, depois: D.pisa };
  const emD = new Set(D.plantas), emComum = R.plantas.filter(p => emD.has(p)).length / Math.max(R.plantas.length, D.plantas.length);
  out.plantas = { antes: R.plantas.length, depois: D.plantas.length, emComum: +emComum.toFixed(3) };
  out.links = { antes: R.links, depois: D.links };
  out.mesmaFlora = emComum >= 0.97;
  out.versoesConferidas = R.links.chaves.includes('vtt-flora-1') && D.links.chaves.includes('vtt-flora-2');
  out.errors = erros();
  out.pass = !out.errors.length && !D.errors.length && out.mesmaFlora && out.versoesConferidas && R.pisa.dif.pct > 0.5 && D.pisa.pct > 0.5;
  log('fim');
  return out;
};
