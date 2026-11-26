// V9 (W3, pedestres) — prova de pré-compilação: o programa do pedestre nasce ao carregar a cena cyber (warmObject),
// não no 1º quadro em que o pedestre aparece. Um observador de quadros (rAF) instalado ANTES de criar a cena anota,
// a cada quadro, se o mesh 'pedestres-cyber' está na cena com instâncias e a lista de programas de shader.
// Primeiro quadro com pedestre = F. Passa se: programas novos entre F-1 e F+3 = 0 (o primeiro aparecimento não compila).
// Q por variável de ambiente (run.mjs aplica Q=media|alta|ultra). node tools/qa/run.mjs http://localhost:3871 tools/qa/tests/v9_pedestres_progs.mjs tools/qa/out/v9p
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';

const SEED = Number(process.env.SEED || 4), SIZE = process.env.SIZE || 'large';

export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('alta'); return 1;`, 60000);
  // observador: instalado antes da cena existir. Guarda a lista de chaves só quando ela muda (memória pequena).
  await mainEval(page, `
    const app = window.vtt, R = app.engine.renderer;
    window.__pl = { frames: [], snaps: {}, last: -1, lastKeys: '' };
    const loop = () => {
      const P = window.__pl, m = app.engine.scene?.getObjectByName('pedestres-cyber');
      const inScene = !!(m && m.parent && m.visible && m.count > 0);
      const n = R.info.programs.length;
      if (n !== P.last) { P.snaps[P.frames.length] = R.info.programs.map(p => String(p.cacheKey || p.name || '?')); P.last = n; }
      P.frames.push({ n, inScene, count: m ? m.count : -1 });
      if (P.frames.length < 40000) requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    return 1;`, 30000);
  // cena cyberpunk grande (mesma semente e geração do v9_pedestres_browser), pedestres ligados pelo padrão
  const setup = await mainEval(page, `
    const t = window.__t, app = t.app, st = app.store;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    window.__pl.sceneAt = window.__pl.frames.length;
    const { map: m } = await t.make('cyberpunk', { size: ${JSON.stringify(SIZE)}, seed: ${SEED} });
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400));
    await st.updateScene(st.viewSceneId, flat);
    if (m.scene.traffic) await st.updateScene(st.viewSceneId, { traffic: m.scene.traffic }).catch(() => null);
    return { n: m.entities.length, walks: (m.scene.traffic?.walks || []).length };`, 600000);
  // espera a cena assentar: pedestres aparecem e a contagem de programas para de mudar
  await mainEval(page, `await new Promise(r => setTimeout(r, 15000)); return 1;`, 60000);
  const r = await mainEval(page, `
    const app = window.vtt, P = window.__pl, F = P.frames;
    const first = F.findIndex(f => f.inScene);
    if (first < 0) return { error: 'pedestres nunca apareceram', frames: F.length, ped: app.cyberPedestrians?.stats };
    const snapAt = i => { let k = -1; for (const s of Object.keys(P.snaps).map(Number).sort((a, b) => a - b)) if (s <= i) k = s; return k < 0 ? [] : P.snaps[k]; };
    const pre = snapAt(first - 1), post = snapAt(first + 3);
    const preSet = new Set(pre);
    const fresh = post.filter(k => !preSet.has(k));
    // programas que nasceram antes do 1º pedestre (pré-compilação): quantos e em que quadro
    const sceneAt = P.sceneAt || 0;
    const beforeFirst = snapAt(first - 1).length - snapAt(Math.max(0, sceneAt - 1)).length;
    const drawn = F.slice(first, first + 60).filter(f => f.inScene).length;
    return { firstFrame: first, framesTotal: F.length, sceneFrame: sceneAt, programsAtFirst: pre.length, programsAfter3: post.length,
      programsBeforeFirstFromSceneStart: beforeFirst, freshAtFirstAppearance: fresh.length, freshKeys: fresh.slice(0, 3).map(k => k.slice(0, 160)),
      inSceneNext60: drawn, ped: app.cyberPedestrians?.stats, Q: app.engine.settings?.preset };`, 120000);
  r.pass = !!r.r && !r.r.error && r.r.freshAtFirstAppearance === 0 && r.r.inSceneNext60 > 0;
  r.setup = setup;
  r.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return r;
};
