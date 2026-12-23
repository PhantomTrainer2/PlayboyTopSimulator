// V9 (3.3, pacote 9): os objetos "Monstro: …" do catálogo e dos geradores são tokens de terror de verdade (rastejante,
// sem_rosto, massa, cão); enforcado e vulto enfaixado seguem como cenário, remodelados; props já salvos abrem e aparecem.
// Grava a folha antes × depois (folha_enforcado.png / folha_embrulhado.png) — OLHE. Mede desenhos, programas e luzes, e
// confere que arma de haste parada cabe no quadro do boneco (framing = gear.poleRest).
// FOLHA=1 só grava as folhas. OLD=1 serve o código do último commit na mesa (tem que FALHAR: o catálogo cria props).
// Uso: GPU=1 node run.mjs http://localhost:3741 tests/y9_f3c_terror.mjs out/y9_f3c_terror
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const OLD_FILES = ['app.js', 'build/assetsHorror.js', 'build/horrorDecor.js', 'horror/acts.js', 'mods/horror.js', 'mods/horrorScenes.js'];
const EXPECT = { 'monster-crawler': 'rastejante', 'monster-tall': 'sem_rosto', 'monster-flesh': 'massa', 'monster-dog': 'cao' };

// folhas: modelo do último commit × modelo atual, 4 vistas + rosto, com luz normal e no escuro
const SHEET = `
  const THREE = await import('three');
  await import('/js/build/assetsHorror.js');
  const { getPrimitive } = await import('/js/engine/primitives.js');
  const build = id => { const r = getPrimitive('pack:' + id).build({}); return r.object || r; };
  const now = { 'monster-hanged': build('monster-hanged'), 'monster-wrapped': build('monster-wrapped') };
  await import('/js/build/assetsHorrorHead.js'); // registra por cima as definições do último commit
  const old = { 'monster-hanged': build('monster-hanged'), 'monster-wrapped': build('monster-wrapped') };
  const W = 300, H = 520, R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  R.setSize(W, H); R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true;
  const stats = o => { let meshes = 0, tris = 0; o.traverse(m => { if (m.isMesh) { meshes++; const g = m.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; } }); return { desenhos: meshes, triangulos: Math.round(tris) }; };
  const out = { sheets: {}, stats: {} };
  for (const [id, name, lo, hi, faceY] of [['monster-hanged', 'enforcado', 0.62, 2.92, 2.22], ['monster-wrapped', 'embrulhado', -0.02, 1.98, 1.78]]) {
    out.stats[name] = { antes: stats(old[id]), depois: stats(now[id]) };
    const sheet = document.createElement('canvas'); sheet.width = W * 5; sheet.height = H * 4;
    const g = sheet.getContext('2d');
    for (const [row, obj, dark] of [[0, old[id], false], [1, now[id], false], [2, old[id], true], [3, now[id], true]]) {
      const sc = new THREE.Scene(); sc.background = new THREE.Color(dark ? '#0c0d12' : '#6f747c');
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({ color: dark ? '#2a241e' : '#5b5248', roughness: 0.95 }));
      floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
      const sun = new THREE.DirectionalLight(dark ? '#8894c0' : '#fff1dc', dark ? 0.35 : 2.2); sun.position.set(2, 4, 3); sun.castShadow = true; sc.add(sun);
      sc.add(new THREE.HemisphereLight('#c8d4ee', '#3a2e24', dark ? 0.18 : 1.1));
      if (dark) { const torch = new THREE.PointLight('#ff9a4a', 5, 7, 1.6); torch.position.set(-1.1, 1.6, 1.2); sc.add(torch); }
      const holder = new THREE.Group(); holder.add(obj); sc.add(holder);
      for (const [col, ang, close] of [[0, 0, false], [1, 0.75, false], [2, Math.PI / 2, false], [3, Math.PI, false], [4, 0.35, true]]) {
        holder.rotation.y = -ang;
        const cy = close ? faceY : (lo + hi) / 2, span = close ? 0.62 : (hi - lo) * 1.06;
        const cam = new THREE.PerspectiveCamera(24, W / H, 0.05, 40);
        const dist = span / 2 / Math.tan(12 * Math.PI / 180);
        cam.position.set(0, cy + (close ? 0 : 0.35), dist); cam.lookAt(0, cy, 0);
        R.render(sc, cam);
        g.drawImage(R.domElement, col * W, row * H);
      }
      g.fillStyle = '#fff'; g.font = '18px sans-serif';
      g.fillText((row % 2 ? 'DEPOIS' : 'ANTES') + (dark ? ' (escuro)' : ''), 8, row * H + 22);
      g.fillStyle = '#000'; g.fillRect(0, row * H, sheet.width, 2);
    }
    out.sheets[name] = sheet.toDataURL('image/png');
  }
  R.dispose();
  return out;
`;

const HELPERS = `
  const app = window.vtt, st = app.store, sc = app.scenes;
  const { createEntity } = await import('/js/shared/entities.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));
  const R = app.engine.renderer;
  const Y = window.__y = { wait, raf };
  Y.cam = () => { app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 3.4, 7.5); app.cameras.controls.target.set(0, 1.1, 0); app.cameras.controls.update(); };
  // desenhos por quadro (todas as passadas), mediana de 12 quadros
  Y.calls = async () => {
    const auto = R.info.autoReset; R.info.autoReset = false; const v = [];
    for (let i = 0; i < 13; i++) { R.info.reset(); await raf(); if (i) v.push(R.info.render.calls); }
    R.info.autoReset = auto; v.sort((a, b) => a - b); return v[v.length >> 1];
  };
  Y.lights = () => { let n = 0; (sc.scene || app.engine.scene).traverse(o => { if (o.isLight) n++; }); return n; };
  Y.programs = () => R.info.programs.length;
  Y.ent = id => st.scene?.entities?.[id];
  Y.meshes = id => { let n = 0; sc.view(id)?.root?.traverse(o => { if (o.isMesh && o.visible && o.geometry?.attributes?.position?.count > 0) n++; }); return n; };
  Y.waitView = async id => { for (let i = 0; i < 400; i++) { await raf(); if (Y.meshes(id) > 0) return true; } return false; };
  Y.del = async ids => { await st.deleteEntities(ids); for (let i = 0; i < 100 && ids.some(id => sc.view(id)); i++) await raf(); };
  Y.cam(); await wait(1500);
  return true;
`;

// restos de rodadas anteriores na mesma mesa saem antes (senão os programas já nascem compilados)
const CLEAN = `
  const st = window.vtt.store;
  const ids = Object.values(st.scene.entities).filter(e => /^pack:monster-/.test(e.primitive || '') || e.horror).map(e => e.id);
  if (ids.length) await st.deleteEntities(ids);
  await new Promise(r => setTimeout(r, 800));
  return ids.length;
`;

// sessão limpa: programas compilados ao pôr SÓ o enforcado e o vulto (ocioso = variação no mesmo tempo sem pôr nada)
const PROGRAMS = `
  const app = window.vtt, st = app.store, Y = window.__y, { wait } = Y, R = app.engine.renderer;
  const { createEntity } = await import('/js/shared/entities.js');
  // espera o aquecimento de fundo acabar: contador parado por 10 s (teto 120 s)
  const settle = async () => { let last = -1, same = 0, t = 0; while (same < 10 && t++ < 120) { await wait(1000); const n = Y.programs(); same = n === last ? same + 1 : 0; last = n; } return same >= 10; };
  const estavel = await settle();
  const seen = new Set(R.info.programs), p1 = seen.size;
  const r = await st.createEntities(['monster-hanged', 'monster-wrapped'].map((id, i) => createEntity('prop', { primitive: 'pack:' + id, params: {}, position: [-1 + i * 2, 0, 0], collider: 'none' })));
  for (const id of r.ids) await Y.waitView(id);
  await wait(5000);
  const nomes = {};
  for (const p of R.info.programs) if (!seen.has(p)) nomes[p.name || '?'] = (nomes[p.name || '?'] || 0) + 1;
  const p2 = Y.programs();
  await Y.del(r.ids); await wait(300);
  return { estavel, antes: p1, depois: p2, novos: p2 - p1, nomes };
`;

// catálogo: cada entrada "Monstro: …" colocada como o mestre coloca (app.spawnPrimitive)
const CATALOG = `
  const app = window.vtt, st = app.store, Y = window.__y, { wait, raf } = Y;
  const { getPrimitive } = await import('/js/engine/primitives.js');
  const out = {};
  // um piso 3 m acima: o monstro colocado embaixo não pode subir para cima dele
  const { createEntity } = await import('/js/shared/entities.js');
  const roof = (await st.createEntities([createEntity('prop', { primitive: 'floor', name: 'Teto de teste', params: { w: 3, d: 3 }, position: [0, 3, 0], collider: 'box' })])).ids;
  await wait(600);
  out.sobTeto = { id: await app.spawnPrimitive('pack:monster-dog', [0, 0, 0]) };
  await wait(400);
  out.sobTeto.y = st.scene.entities[out.sobTeto.id]?.position?.[1];
  await Y.del([out.sobTeto.id, ...roof]);
  await wait(300);
  for (const id of ['monster-crawler', 'monster-tall', 'monster-flesh', 'monster-dog', 'monster-hanged', 'monster-wrapped']) {
    const o = out[id] = { label: getPrimitive('pack:' + id)?.label };
    const l0 = Y.lights(), c0 = await Y.calls();
    const eid = await app.spawnPrimitive('pack:' + id, [0, 0, 0]);
    app.interaction.select([]);
    await Y.waitView(eid); await wait(1800);
    const e = Y.ent(eid);
    o.kind = e.kind; o.nome = e.name; o.primitiva = e.primitive || null; o.midia = e.media?.type || null;
    o.horror = e.horror?.id ?? null; o.receitaTerror = !!e.media?.recipe?.horror; o.ficha = !!e.actorId; o.malhas = Y.meshes(eid);
    o.desenhos = (await Y.calls()) - c0; o.luzes = Y.lights() - l0;
    await Y.del([eid]); await wait(300);
  }
  return out;
`;

// props salvos (como num mapa antigo): os 6 abrem como prop e aparecem
const SAVED = `
  const app = window.vtt, st = app.store, Y = window.__y, { wait } = Y;
  const { createEntity } = await import('/js/shared/entities.js');
  const ids = ['monster-crawler', 'monster-tall', 'monster-flesh', 'monster-dog', 'monster-hanged', 'monster-wrapped'];
  const out = {}, made = [];
  const put = async (list, from) => {
    const r = await st.createEntities(list.map((id, i) => createEntity('prop', { name: 'Monstro: antigo', primitive: 'pack:' + id, params: {}, position: [-5 + (from + i) * 2, 0, 0], collider: id === 'monster-hanged' ? 'none' : 'box' })));
    for (let i = 0; i < list.length; i++) { await Y.waitView(r.ids[i]); out[list[i]] = { malhas: Y.meshes(r.ids[i]), kind: Y.ent(r.ids[i]).kind }; made.push(r.ids[i]); }
    await wait(1500);
  };
  await put(ids.slice(0, 4), 0);
  await put(ids.slice(4), 4);
  window.__saved = made;
  return { itens: out };
`;

// gerador (decoração de cômodo sem cena em loop): os 4 viram pedido de token com o predefinido certo; os 2 seguem prop
const GENERATOR = `
  const app = window.vtt;
  const { decorate, MONSTERS } = await import('/js/build/horrorDecor.js');
  const { dressGenerated } = await import('/js/npc/cityFolk.js');
  const room = { x0: -4, x1: 4, z0: -4, z1: 4, y: 0, L: 0, area: 64, corridor: false, groupId: null };
  const tokens = {}, props = {};
  for (let seed = 0; seed < 80; seed++) {
    for (const e of decorate([], [room], { monsters: true, monsterChance: 1, tokens: false, seed: 'qa' + seed }).create) {
      if (e.kind === 'token' && e.hxSpawn?.preset) tokens[e.hxSpawn.preset] ||= e;
      else if (e.kind === 'prop' && /pack:monster-/.test(e.primitive)) props[e.primitive.slice(5)] ||= e.name;
    }
  }
  const list = Object.values(tokens);
  await dressGenerated(app, list);
  return { tokens: list.map(e => ({ horror: e.horror?.id, nome: e.name, midia: e.media?.type, size: e.size, pendente: !!e.hxSpawn })), props };
`;

// haste parada (quadro = gear.poleRest): nenhum pixel nas bordas laterais e no topo, 8 direções
const POLE = `
  const { paintFrame, prepare } = await import('/js/characters/painter.js');
  const { normalize, randomRecipe } = await import('/js/characters/catalog.js');
  const { idleSpec } = await import('/js/characters/framing.js');
  const out = {};
  const { dollRecipe } = await import('/js/dnd/look.js');
  const { monsterById } = await import('/js/dnd/monsters.js');
  const list = ['spear', 'staff', 'halberd', 'pike', 'lance', 'javelin'].map(type => [type, { ...randomRecipe(7, { era: 'medieval', base: 'masc' }), weapons: [{ type, mount: 'hand' }] }]);
  for (const id of ['gnoll', 'lich', 'diabo-barbado']) list.push([id, dollRecipe(monsterById(id).art.doll, id)]);
  for (const [type, rec] of list) {
    const P = prepare(normalize(rec));
    const spec = idleSpec(P), H = 448, W = Math.round(H * spec.aspect);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
    let borda = 0;
    for (let dir = 0; dir < 8; dir++) {
      g.clearRect(0, 0, W, H);
      paintFrame(g, P, { theta: dir * Math.PI / 4, anim: 'idle', frame: 0, W, H, detail: 2, auto: true, spec, shadow: false });
      const d = g.getImageData(0, 0, W, H).data;
      for (let y = 0; y < H - 4; y++) for (const x of [0, W - 1]) if (d[(y * W + x) * 4 + 3] > 127) borda++;
      for (let x = 0; x < W; x++) if (d[x * 4 + 3] > 127) borda++;
    }
    out[type] = { quadro: spec.u.toFixed(2) + 'x' + spec.w.toFixed(2), borda };
  }
  return out;
`;

export default async ({ page, base, outDir }) => {
  const out = { fails: [] };
  const fail = m => out.fails.push(m);
  const head = rel => execFileSync('git', ['show', 'HEAD:public/js/' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
  await page.route('**/js/build/assetsHorrorHead.js', r => r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: head('build/assetsHorror.js') }));
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const sh = await mainEval(page, SHEET, 120000);
  if (!sh.ok) fail('folha: ' + sh.e);
  else {
    out.modelos = sh.r.stats;
    out.folhas = [];
    for (const [n, u] of Object.entries(sh.r.sheets)) { const f = `${outDir}/folha_${n}.png`; writeFileSync(f, Buffer.from(u.split(',')[1], 'base64')); out.folhas.push(f); }
    for (const [n, s] of Object.entries(sh.r.stats)) if (s.depois.desenhos > s.antes.desenhos) fail(`${n}: desenhos ${s.antes.desenhos} -> ${s.depois.desenhos}`);
  }
  if (process.env.FOLHA === '1') { out.pass = !out.fails.length; return out; }

  if (process.env.OLD === '1') await routeSwap(page, {}, OLD_FILES);
  await joinAsGM(page, base);
  const run = async (name, code, t = 180000) => { const r = await mainEval(page, code, t); if (!r.ok) { fail(`${name}: ${r.e}`); return null; } return (out[name] = r.r); };
  await run('preparo', HELPERS);
  if (await run('restos', CLEAN)) { await joinAsGM(page, base); await run('preparo', HELPERS); }
  await run('programas', PROGRAMS);
  const cat = await run('catalogo', CATALOG, 240000);
  if (cat) {
    if (!(Math.abs(cat.sobTeto.y) < 0.2)) fail(`sob o teto: nasceu em y=${cat.sobTeto.y}`);
    for (const [id, preset] of Object.entries(EXPECT)) {
      const o = cat[id];
      if (o.kind !== 'token' || o.midia !== 'doll' || !o.receitaTerror || o.horror !== preset) fail(`catálogo ${id}: ${o.kind}/${o.midia}/${o.horror} (esperado token ${preset})`);
      else if (!o.ficha) fail(`catálogo ${id}: token sem ficha`);
      if (o.luzes) fail(`${id}: luzes ${o.luzes}`);
    }
    for (const id of ['monster-hanged', 'monster-wrapped']) {
      const o = cat[id];
      if (o.kind !== 'prop' || /monstro/i.test(o.nome + o.label) || !o.malhas) fail(`cenário ${id}: ${o.kind} "${o.nome}" / "${o.label}" malhas ${o.malhas}`);
    }
  }
  const saved = await run('salvos', SAVED);
  if (saved) for (const [id, o] of Object.entries(saved.itens)) if (o.kind !== 'prop' || !o.malhas) fail(`salvo ${id}: ${o.kind}, ${o.malhas} malhas`);
  await page.screenshot({ path: `${outDir}/salvos.png` });
  await mainEval(page, 'await window.__y.del(window.__saved || []); return true;', 60000);
  const gen = await run('gerador', GENERATOR);
  if (gen) {
    const got = gen.tokens.map(t => t.horror).sort().join(',');
    if (got !== Object.values(EXPECT).sort().join(',')) fail(`gerador: tokens ${got}`);
    for (const t of gen.tokens) if (t.midia !== 'doll' || t.pendente) fail(`gerador ${t.horror}: não virou token pronto`);
    if (Object.keys(gen.props).sort().join(',') !== 'monster-hanged,monster-wrapped') fail(`gerador: props ${Object.keys(gen.props)}`);
  }
  const pole = await run('haste', POLE);
  if (pole) for (const [n, o] of Object.entries(pole)) if (o.borda) fail(`haste ${n}: ${o.borda} px na borda do quadro`);
  out.pass = !out.fails.length;
  return out;
};
