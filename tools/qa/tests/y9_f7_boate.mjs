// V9 (F7) P2 — boate no navegador: clique REAL no centro da porta (jogadora) abre a porta e o token entra andando, no
// cyberpunk e na boate moderna; mapa salvo gerado com o código do HEAD abre sem erro (fachada com collider 'box' não
// bloqueia); fotos noturnas das peças refeitas.
// Uso: node run.mjs http://localhost:<porta> tests/y9_f7_boate.mjs out/f7_boate > out/f7_boate.json
// Env: PART=cyber,moderna,salvo,fotos  OLD=1 (serve as versões do commit BASE: o "antes", deve reprovar no clique)
//      BASE=<commit> (padrão 5565050, o último antes deste pacote; fixo para o "antes" não mudar quando houver commit)
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PARTS = (process.env.PART || 'cyber,moderna,salvo,fotos').split(',');
const FILES = ['build/cyberAtmos.js', 'build/assetsCyber.js', 'build/cyberTowers.js', 'build/cyberBlockAssets.js', 'mods/cyberAtmos.js', 'mods/cyberPedestrians.js', 'mods/cyberResidents.js', 'places/assetsUC.js'];
const ev = async (page, code, t = 300000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..'), BASE = process.env.BASE || '5565050';

/** Serve os arquivos do pacote como estavam no commit BASE. */
async function serveOld(page) {
  const bodies = new Map(FILES.map(f => [f, execFileSync('git', ['show', `${BASE}:public/js/${f}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })]));
  await page.route('**/js/**', route => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    return bodies.has(rel) ? route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) }) : route.continue();
  });
}
/** Recarrega e, se cair no formulário de entrada, entra de novo. */
async function reload(page, name, gm) {
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.scene-canvas, .join-form', { timeout: 120000 });
  if (await page.$('.join-form')) {
    await page.fill('.join-form input[type=text]', name);
    if (gm) { await page.check('.join-form input[type=checkbox]'); await page.fill('.join-form input[type=password]:visible', 'gm123'); }
    await page.click('.join-form button[type=submit]');
  }
  await page.waitForSelector('.scene-canvas', { timeout: 120000 });
  await sleep(3000);
}

/** Gera o mapa, cria e ativa a cena; espera vistas montadas e programas parados. `want` = o mapa precisa ter a boate. */
const BUILD = (type, opts, want) => `
  const app = window.vtt, st = app.store, R = app.engine.renderer;
  const { createScene } = await import('/js/shared/entities.js');
  const { createInBatches } = await import('/js/ui/generatorDialog.js');
  for (const f of ['establishments', 'church', 'city', 'themes', 'themeCity']) await import('/js/build/' + f + '.js');
  await import('/js/places/gen.js');
  const { generateMap } = await import('/js/engine/generators.js');
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let m = null, seed = 0;
  for (seed = 1; seed <= 6; seed++) { m = generateMap('${type}', { ...${JSON.stringify(opts)}, seed }); if (!${want} || m.entities.some(e => e.kind === 'door' && e.name === 'Entrada da boate')) break; }
  const r = await app.socket.request('scene.create', { scene: createScene({ ...m.scene, name: 'QA ${type} ' + seed }) });
  await createInBatches(app, m.entities, r.id);
  st.viewScene(r.id);
  await app.socket.request('scene.activate', { id: r.id });
  const list = () => Object.values(st.state.scenes[r.id].entities);
  for (let i = 0; i < 400 && list().some(e => e.kind === 'prop' && !app.scenes.view(e.id)?.content); i++) await sleep(250);
  let last = -1, same = 0;
  for (let i = 0; i < 160 && same < 10; i++) { await sleep(250); const n = R.info.programs.length; same = n === last ? same + 1 : 0; last = n; }
  return { sid: r.id, seed, entities: list().length, semVista: list().filter(e => e.kind === 'prop' && !app.scenes.view(e.id)?.content).length };
`;

/** Porta da boate: meio, normal para fora (a da fachada) e o que o raio do mouse acha no centro dela, visto da rua. */
const DOOR = `
  const app = window.vtt, st = app.store, E = Object.values(st.scene.entities);
  const front = E.find(e => e.primitive === 'pack:uc-club-front');
  const doors = E.filter(e => e.kind === 'door' && e.name === 'Entrada da boate');
  const d = doors.sort((a, b) => Math.hypot((a.a[0] + a.b[0]) / 2 - front.position[0], (a.a[1] + a.b[1]) / 2 - front.position[2]) - Math.hypot((b.a[0] + b.b[0]) / 2 - front.position[0], (b.a[1] + b.b[1]) / 2 - front.position[2]))[0];
  const ry = front.rotation[1], n = [Math.sin(ry), Math.cos(ry)];
  const mid = [(d.a[0] + d.b[0]) / 2, (d.bottom || 0) + 1.15, (d.a[1] + d.b[1]) / 2];
  return { id: d.id, mid, n, state: d.state || 'closed', locked: !!d.locked, y: d.bottom || 0 };
`;

async function openAndEnter({ page, browser, roomId, msgs, outDir, tag, out, P }) {
  const door = await ev(page, DOOR);
  const t = [door.n[1], -door.n[0]]; // tangente da fachada
  const at = (dn, dt) => [door.mid[0] + door.n[0] * dn + t[0] * dt, door.y, door.mid[2] + door.n[1] * dn + t[1] * dt];
  const tid = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.name === 'Jogadora').id, R = C.DEFAULT_RECIPE;
    const tk = createEntity('token', { name: 'Cliente QA ${tag}', position: ${JSON.stringify(at(1.5, 2.2))}, facing: ${Math.atan2(-door.n[0], -door.n[1])}, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 }, ownerIds: [pid] });
    await st.createEntities([tk]);
    await new Promise(r => setTimeout(r, 2500));
    return tk.id;`);
  // a jogadora olha a porta da rua e clica no meio dela (mouse de verdade)
  const cam = [door.mid[0] + door.n[0] * 4.6, door.y + 1.7, door.mid[2] + door.n[1] * 4.6];
  const aim = await ev(P.page, `
    const app = window.vtt, THREE = await import('three');
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    for (let i = 0; i < 240 && !(app.store.scene?.entities?.[${JSON.stringify(door.id)}] && app.scenes.view(${JSON.stringify(door.id)})); i++) await sleep(250);
    await sleep(2500);
    app.cameras.setMode('orbit');
    app.engine.camera.position.set(...${JSON.stringify(cam)});
    app.cameras.controls.target.set(...${JSON.stringify(door.mid)}); app.cameras.controls.update();
    for (let i = 0; i < 30; i++) await new Promise(r => requestAnimationFrame(r));
    const cv = app.engine.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3(...${JSON.stringify(door.mid)}).project(app.engine.camera);
    const hit = app.scenes.pick(new THREE.Vector2(v.x, v.y));
    return { x: cv.left + (v.x + 1) / 2 * cv.width, y: cv.top + (1 - v.y) / 2 * cv.height, hit: hit ? { id: hit.id, kind: hit.entity.kind, name: hit.entity.name || hit.entity.primitive } : null };
  `);
  await P.page.screenshot({ path: `${outDir}/${tag}_porta_antes.png` });
  await P.page.mouse.click(aim.x, aim.y);
  await sleep(1800);
  const after = await ev(page, `return window.vtt.store.entity(${JSON.stringify(door.id)}).state || 'closed';`);
  await P.page.screenshot({ path: `${outDir}/${tag}_porta_depois.png` });
  // o mestre põe o token de frente para a porta; a jogadora anda com W em 3ª pessoa
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(tid)}, { position: ${JSON.stringify(at(1.25, 0))} }); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  await ev(P.page, `
    const app = window.vtt, { yawBehind } = await import('/js/engine/cameras.js');
    app.cameras.setMode('follow', { view: app.scenes.view(${JSON.stringify(tid)}) });
    app.cameras.followYaw = yawBehind(${Math.atan2(-door.n[0], -door.n[1])});
    await new Promise(r => setTimeout(r, 900)); return 1;`);
  await P.page.keyboard.down('KeyW'); await sleep(2200); await P.page.keyboard.up('KeyW');
  await sleep(1500);
  const pos = await ev(page, `return window.vtt.store.entity(${JSON.stringify(tid)}).position;`);
  const depth = +(((pos[0] - door.mid[0]) * door.n[0] + (pos[2] - door.mid[2]) * door.n[1])).toFixed(2); // < 0 = para dentro
  await P.page.screenshot({ path: `${outDir}/${tag}_entrou.png` });
  out[tag] = { door: { state: door.state, locked: door.locked }, hit: aim.hit, stateAfter: after, depth, token: pos.map(v => +v.toFixed(2)) };
  out.checks[`${tag}: clique no meio da porta acha a porta`] = aim.hit?.id === door.id;
  out.checks[`${tag}: porta abre com o clique`] = door.state !== 'open' && after === 'open';
  out.checks[`${tag}: token entra andando (≥ 0,5 m para dentro)`] = depth <= -0.5;
}

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = { old: !!process.env.OLD, checks: {} };
  await page.setViewportSize({ width: 1300, height: 850 });
  if (process.env.OLD) await serveOld(page);
  const roomId = await joinAsGM(page, base);
  let P = null;
  const player = async () => {
    if (P) return P;
    P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
    if (process.env.OLD) { await serveOld(P.page); await reload(P.page, 'Jogadora', false); }
    return P;
  };
  const guard = async (name, fn) => { if (!PARTS.includes(name)) return; try { await fn(); } catch (e) { out[name + 'Erro'] = String(e.message || e).slice(0, 700); out.checks[name + ': sem erro no teste'] = false; } };

  await guard('cyber', async () => {
    out.cyberMapa = await ev(page, BUILD('cyberpunk', { size: 'medium' }, true), 900000);
    await openAndEnter({ page, browser, roomId, msgs, outDir, tag: 'cyber', out, P: await player() });
  });
  await guard('moderna', async () => {
    out.modernaMapa = await ev(page, BUILD('nightclub', { size: 'small', layout: 'modern' }, true), 900000);
    await openAndEnter({ page, browser, roomId, msgs, outDir, tag: 'moderna', out, P: await player() });
  });

  await guard('salvo', async () => {
    // mapa gerado e salvo com o código do commit BASE, reaberto com o código atual
    await serveOld(page);
    await reload(page, 'Mestre QA', true);
    const map = await ev(page, BUILD('cyberpunk', { size: 'medium' }, true), 900000);
    const fid = await ev(page, `
      const st = window.vtt.store, f = Object.values(st.scene.entities).find(e => e.primitive === 'pack:cyber-facade');
      await st.updateEntity(f.id, { collider: 'box' }); await new Promise(r => setTimeout(r, 1500)); return f.id;`);
    const n = await ev(page, `return Object.keys(window.vtt.store.scene.entities).length;`);
    await page.unroute('**/js/**');
    const before = msgs.filter(m => m.startsWith('[pageerror]')).length;
    await reload(page, 'Mestre QA', true);
    const r = await ev(page, `
      const app = window.vtt, st = app.store, sleep = ms => new Promise(r => setTimeout(r, ms));
      for (let i = 0; i < 480 && !(st.scene && Object.values(st.scene.entities).every(e => e.kind !== 'prop' || app.scenes.view(e.id)?.content)); i++) await sleep(250);
      const E = Object.values(st.scene.entities), v = app.scenes.view(${JSON.stringify(fid)});
      return { sid: st.viewSceneId, entities: E.length, semVista: E.filter(e => e.kind === 'prop' && !app.scenes.view(e.id)?.content).length, facadeBox: st.entity(${JSON.stringify(fid)}).collider, facadeSegs: v.segments().length };`, 600000);
    out.salvo = { sid: map.sid, antes: n, ...r, errosDePagina: msgs.filter(m => m.startsWith('[pageerror]')).length - before };
    out.checks['mapa salvo do código antigo abre sem erro e sem entidade perdida'] = r.entities === n && r.semVista === 0 && out.salvo.errosDePagina === 0;
    out.checks["fachada salva com collider 'box' não bloqueia"] = r.facadeBox === 'box' && r.facadeSegs === 0;
  });

  await guard('fotos', async () => {
    const S = await ev(page, `
      const app = window.vtt, st = app.store;
      const { createScene, createEntity } = await import('/js/shared/entities.js');
      await import('/js/build/assetsCyber.js'); await import('/js/build/cyberAtmos.js'); await import('/js/build/cyberBlockAssets.js'); await import('/js/places/assetsUC.js');
      const r = await app.socket.request('scene.create', { scene: createScene({ name: 'QA peças F7', environment: { sky: true, skyPreset: 'night', timeOfDay: 23, ambient: 0.55, cyberAtmos: true }, vision: { fogOfWar: false, globalLight: true }, bounds: { minX: -30, minZ: -30, size: 60 } }) });
      st.viewScene(r.id); await app.socket.request('scene.activate', { id: r.id });
      const at = (primitive, x, z, params = {}) => createEntity('prop', { primitive, position: [x, 0.02, z], params, collider: 'none' });
      const list = [at('pack:street-stall', -9, 0, { color: '#00e5ff' }), at('pack:cy-lona', -5, 0, { c: '#d24a1e' }), at('pack:hologram', -1.5, 0, { kind: 0, h: 3 }), at('pack:holo-big', 3, 0, { kind: 'dancer', h: 5, b: 1 }), at('pack:uc-club-front', 16, 0, { w: 13.5, doorW: 2.0 })];
      await st.createEntities(list);
      await new Promise(r => setTimeout(r, 4000));
      return { sid: r.id, ids: list.map(e => e.id) };`);
    const shot = async (name, pos, tgt) => {
      await ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(...${JSON.stringify(pos)}); app.cameras.controls.target.set(...${JSON.stringify(tgt)}); app.cameras.controls.update(); for (let i = 0; i < 25; i++) await new Promise(r => requestAnimationFrame(r)); await new Promise(r => setTimeout(r, 500)); return 1;`);
      await page.screenshot({ path: `${outDir}/${name}.png` });
    };
    await shot('pecas_fileira', [-3, 3.2, 10], [-3, 1.6, 0]);
    await shot('barraca_frente', [-9, 1.9, 3.6], [-9, 1.3, 0]);
    await shot('barraca_34', [-6.4, 2.8, 2.8], [-9, 1.2, 0]);
    await shot('barraca_tras', [-9.6, 2.2, -3.6], [-9, 1.3, 0]);
    await shot('barraca_lado', [-12.6, 1.8, 0.2], [-9, 1.3, 0]);
    await shot('lona_34', [-2.4, 2.8, 3.4], [-5, 1.4, 0]);
    await shot('holo_busto', [-1.5, 2.0, 3.6], [-1.5, 1.9, 0]);
    await shot('holo_grande', [3, 4, 9], [3, 3.6, 0]);
    await shot('fachada_boate', [16, 2.2, 9], [16, 1.8, 0]);
    out.fotos = { sid: S.sid };
  });

  out.pageErrors = msgs.filter(m => m.includes('pageerror')).slice(0, 8);
  out.pass = Object.values(out.checks).every(Boolean) && !out.pageErrors.length;
  return out;
};
