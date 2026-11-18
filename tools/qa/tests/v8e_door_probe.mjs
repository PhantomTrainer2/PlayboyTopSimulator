// V8 (Shopping 5, item 1) — sonda da porta do elevador. Mede no CLIENTE, por quadro (rAF), com timestamps:
// estado interact.state das duas cabines, fração de abertura k (folhas animadas, 0 = fechada, 1 = aberta), se a cabine
// está ligada à cena (root.parent: LOD por andar tira o prop da cena e então o tick só roda a cada ~0,5 s), e o
// instante em que a resposta do servidor (elevator.ride) chegou. O servidor fecha a porta DOOR_MS = 2600 ms depois do
// ride; a diferença (fechou no cliente − resposta) é a medida direta do servidor.
// Env: SIZE (medium), SEED (4), LOOK (0 = câmera no térreo olhando a cabine 0; 1 = câmera no 1º andar olhando a 1).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 4), LOOK = process.env.LOOK || '0';
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 2500));
    const cabs = f.ents(e => e.kind === 'prop' && e.elevator).map(e => ({ id: e.id, level: e.elevator.level, x: e.position[0], y: e.position[1], z: e.position[2] })).sort((a, b) => a.level - b.level);
    const { createEntity } = await import('/js/shared/entities.js');
    const c0 = cabs[0];
    await st.createEntities([createEntity('token', { name: 'Sonda', position: [c0.x, 0.02, c0.z + 0.7], ownerIds: [] })]);
    const tok = Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === 'Sonda');
    return { cabs, tok: tok?.id ?? null };`, 300000);
  if (!g.ok) return { pass: false, e: g.e };
  const { cabs, tok } = g.r;
  const c0 = cabs[0], c1 = cabs[1];
  await mainEval(page, `const f = window.__f; const cab = window.vtt.store.entity(${JSON.stringify(LOOK === '1' ? c1.id : c0.id)}); f.look(cab, 4.5, 1.6, 1.3); await f.frames(20); return 1;`);
  await page.waitForTimeout(800);
  // amostragem por quadro, 6 s; a chamada ao servidor sai logo depois de iniciar a amostragem
  const started = await mainEval(page, `
    window.__dl = []; window.__ev = {}; const t0 = performance.now(); window.__t0 = t0;
    const ids = [${JSON.stringify(c0.id)}, ${JSON.stringify(c1.id)}];
    const snap = () => ids.map(id => {
      const e = window.vtt.store.entity(id); const v = window.vtt.scenes.view(id); const xs = [];
      v?.root?.traverse(o => { if (o.userData?.part && o.isMesh) xs.push(Math.abs(o.position.x)); });
      return { s: e?.interact?.state ?? null, k: xs.length ? +((Math.max(...xs) - 0.3) / 0.5).toFixed(3) : null, att: !!v?.root?.parent, vis: !!v?.root?.visible };
    });
    let prev = '';
    const loop = () => {
      const t = +(performance.now() - t0).toFixed(0);
      const sn = snap(); const key = JSON.stringify(sn);
      if (key !== prev) { window.__dl.push({ t, sn }); prev = key; }
      if (performance.now() - t0 < 7000) requestAnimationFrame(loop);
    };
    loop();
    window.__frames = 0; const cnt = () => { window.__frames++; if (performance.now() - t0 < 7000) requestAnimationFrame(cnt); }; requestAnimationFrame(cnt);
    const tq = performance.now();
    try {
      const r = await window.vtt.socket.request('elevator.ride', { sceneId: window.vtt.store.viewSceneId, cabinId: ${JSON.stringify(c0.id)}, tokenId: ${JSON.stringify(tok)}, toLevel: 1 });
      window.__ev.respAt = +(performance.now() - t0).toFixed(0); window.__ev.reqAt = +(tq - t0).toFixed(0); window.__ev.ok = r?.ok;
    } catch (e) { window.__ev.err = String(e.message || e); }
    return 1;`);
  await page.waitForTimeout(7500);
  const res = (await mainEval(page, `return { dl: window.__dl, ev: window.__ev, frames: window.__frames };`)).r;
  // resumo: primeira vez aberta, primeira vez fechada (cabine 0 e 1), e tempo de cada estado
  const dl = res.dl;
  const first = (pred) => { const r = dl.find(pred); return r ? r.t : null; };
  const summary = {
    respAt: res.ev.respAt ?? null,
    openAt0: first(r => r.sn[0].s === 'open'), closedAt0: res.ev.respAt != null ? first(r => r.t > res.ev.respAt && r.sn[0].s === 'closed') : null,
    openAt1: first(r => r.sn[1].s === 'open'), closedAt1: res.ev.respAt != null ? first(r => r.t > res.ev.respAt && r.sn[1].s === 'closed') : null,
    kMaxCab1: Math.max(...dl.map(r => r.sn[1].k ?? 0)), kMaxCab0: Math.max(...dl.map(r => r.sn[0].k ?? 0)),
    attCab1: [...new Set(dl.map(r => r.sn[1].att))], attCab0: [...new Set(dl.map(r => r.sn[0].att))],
    frames: res.frames,
  };
  summary.openDurCab0 = summary.closedAt0 != null && summary.openAt0 != null ? +((summary.closedAt0 - summary.openAt0) / 1000).toFixed(2) : null;
  summary.closeLagFromResp0 = summary.closedAt0 != null ? +((summary.closedAt0 - summary.respAt) / 1000).toFixed(2) : null;
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  return { summary, ev: res.ev, look: LOOK, rows: dl.slice(0, 120), bad: bad.slice(0, 5) };
};
