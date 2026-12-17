// V7 (Z): teste de regressão do corte de interiores (mods/cityLod.js) e do lote estático (engine/staticLots.js).
// Casos num prédio com telhado (cyberpunk):
//  A. câmera de cima (aérea, 60 m): interiores escondidos; fachada e telhado visíveis
//  B. câmera DENTRO do prédio (1,7 m): interiores visíveis
//  C. câmera de fora, perto (< 26 m): interiores visíveis
//  D. câmera de fora, longe (> 26 m): escondidos de novo (volta sem hitch: só troca de layer/grafo)
//  E. lote estático ligado: nenhum lote desenha malha de parede escondida pelo cityLod
// SIZE=medium SEED=4 TYPE=cyberpunk node run.mjs http://localhost:3486 tests/v7z_lod.mjs out/v7z_lod
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), TYPE = process.env.TYPE || 'cyberpunk';
  await mainEval(page, `await window.__t.quality('alta'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) {} return 1;`, 60000);
  const g = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const _rq = app.socket.request.bind(app.socket); app.socket.request = (t2, p2 = {}, to = 15000) => _rq(t2, p2, Math.max(to, 240000));
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const gen = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const m = gen.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    // prédio com telhado e pelo menos um andar de dentro e uma parede de fachada
    const roofs = E.filter(e => e.roof && e.footprint && e.groupId);
    let pick = null;
    for (const r of roofs) {
      const f = r.footprint;
      const inside = E.filter(e => e.groupId === r.groupId && !e.roof && e.kind !== 'token' && e.name !== 'Parede externa' && (e.kind === 'wall' || e.kind === 'prop'));
      const ext = E.filter(e => e.groupId === r.groupId && e.name === 'Parede externa');
      if (inside.length >= 4 && ext.length >= 2) { pick = { gid: r.groupId, rid: r.id, f: { x0: f.minX, x1: f.maxX, z0: f.minZ, z1: f.maxZ }, nInside: inside.length, nExt: ext.length }; break; }
    }
    window.__t.pick = pick;
    return { n: E.length, pick };
  `, 600000);
  if (!g.r || !g.r.pick) return { pass: false, e: String(g.e || 'sem prédio com interior').slice(0, 300), r: g.r };
  const P = g.r.pick;
  const cx = (P.f.x0 + P.f.x1) / 2, cz = (P.f.z0 + P.f.z1) / 2;
  // mede, para o prédio P: interiores escondidos (por view), fachada/telhado visíveis e malhas visíveis de interior
  const measure = () => mainEval(page, `
    const app = window.__t.app, E = app.store.scene?.entities || {}, cam = app.engine.camera;
    const gid = ${JSON.stringify(P.gid)}, rid = ${JSON.stringify(P.rid)};
    // V8 (P17): lodKeep (pátio a céu aberto do hospital em L/H) é exterior por projeto e fica sempre desenhado: fora da conta de interior
    const ids = Object.values(E).filter(e => e.groupId === gid && !e.roof && e.kind !== 'token' && !e.lodKeep).map(e => e.id);
    const ew = Object.values(E).filter(e => e.groupId === gid && e.kind === 'wall' && e.name === 'Parede externa');
    const box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const w of ew) for (const p of [w.a, w.b]) { box.x0 = Math.min(box.x0, p[0]); box.x1 = Math.max(box.x1, p[0]); box.z0 = Math.min(box.z0, p[1]); box.z1 = Math.max(box.z1, p[1]); }
    // interior = parede interna e móvel/prop; portas de fachada (entrada) e paredes externas ficam de fora da conta
    let intHid = 0, intShown = 0, extShown = 0, extHid = 0; const cnt = [];
    const roofY = Math.max(-Infinity, ...Object.values(E).filter(e => e.groupId === gid && e.roof && e.position).map(e => e.position[1])); // V9: base mais alta dos telhados do prédio
    for (const id of ids) {
      const e = E[id], v = app.scenes.view(id); if (!v) continue;
      const ext = e.name === 'Parede externa';
      if (ext) { if (v._lodHidden) extHid++; else extShown++; continue; }
      if (e.kind === 'door' || e.kind === 'window') continue; // portas e janelas de fachada ficam na fachada
      // V9 (1.1a): paredes, piso, escada, cascas (_lodShell, pack:bld-fakeint) e itens na altura do telhado nunca saem do desenho (regra do dono): fora da conta de interior
      if (e.kind === 'wall' || (e.kind === 'prop' && (e.primitive === 'floor' || e.primitive === 'stairs' || e.stairs || /^pack:bld-fakeint/.test(e.primitive || '') || (e.position && e.position[1] >= roofY - 0.1)))) continue;
      if (v._lodShell) continue;
      // props do grupo fora da pegada (toldo, letreiro, varanda) são exterior: fora da conta de interior
      // a regra do cityLod usa a caixa das paredes externas (não a do telhado, que tem beiral)
      if (e.kind === 'prop' && e.position && !(e.position[0] > box.x0 + 0.05 && e.position[0] < box.x1 - 0.05 && e.position[2] > box.z0 + 0.05 && e.position[2] < box.z1 - 0.05)) continue;
      if (v._lodHidden) intHid++; else { intShown++; if (cnt.length < 8) cnt.push([e.kind, e.primitive || '', (e.name || '').slice(0, 30), e.position ? e.position.map(v => +v.toFixed(1)) : null, e.lodKeep ? 'lodKeep' : '']); } // V9: quais contam como interior visível (diagnóstico)
    }
    const rv = app.scenes.view(rid);
    // o cityLod nunca esconde telhado (só roofHidden/andares): o telhado é "visível para o corte" se não estiver oculto
    const roofShown = !E[rid]?.roofHidden;
    // amostra do que conta como interior visível (nome, tipo, posição) e estado do telhado (diagnóstico)
    const shownNames = ids.map(id => E[id]).filter(e => e && e.kind !== 'door' && e.name !== 'Parede externa' && !(app.scenes.view(e.id)?._lodHidden)).slice(0, 8).map(e => [e.kind, e.primitive || '', (e.name || '').slice(0, 30), e.position ? e.position.map(v => +v.toFixed(1)) : (e.a ? e.a.map(v => +v.toFixed(1)) : null)]);
    const roofInfo = { has: !!rv, rootVisible: rv?.root?.visible ?? null, parent: !!rv?.root?.parent, lodHidden: rv?._lodHidden ?? null, roofHidden: !!E[rid]?.roofHidden, levelHidden: !!app.levels?.hidden?.has?.(rid) };
    return { intHid, intShown, extShown, extHid, roofShown, roofInfo, shownNames, cnt, cam: [cam.position.x, cam.position.y, cam.position.z].map(v => +v.toFixed(1)), stats: app.cityLod?.stats || null };
  `, 120000);
  const cases = {
    A_aerea: [cx, 60, cz + 30, cx, 0, cz],
    B_dentro: [cx, 1.7, cz, cx + 5, 1.6, cz],
    C_fora_perto: [P.f.x0 - 5, 1.7, cz, cx, 1.6, cz],
    D_fora_longe: [cx, 1.7, cz + 60, cx, 1.6, cz],
  };
  const res = {};
  for (const [k, c] of Object.entries(cases)) {
    await mainEval(page, `window.__t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await window.__t.sleep(2500); return 1;`, 120000);
    res[k] = (await measure()).r;
  }
  // E: lote estático ligado; nenhum lote pode desenhar parede escondida
  await mainEval(page, `window.vtt.engine.applyGraphics({ staticLots: true }); await window.__t.sleep(2500); return 1;`, 120000);
  await mainEval(page, `window.__t.cam(${cases.A_aerea.map(v => +v.toFixed(2)).join(',')}); await window.__t.sleep(2500); return 1;`, 120000);
  const lotE = (await mainEval(page, `
    const app = window.__t.app, L = app.scenes._lots;
    if (!L) return { on: false, why: 'sem StaticLots' };
    let bad = 0, batches = 0;
    for (const b of L.batches.values()) {
      batches++;
      for (const mesh of b.hidden) { const u = L.units.get(mesh); if (u && (u.v._lodHidden || !u.v.root.parent)) bad++; }
    }
    return { on: L.on, batches, bad, off: L.off, offReason: L.offReason };
  `, 120000)).r;
  const pass = !!(res.A_aerea && res.A_aerea.intShown === 0 && res.A_aerea.intHid > 0 && res.A_aerea.extShown > 0 && res.A_aerea.roofShown)
    && !!(res.B_dentro && res.B_dentro.intShown > 0)
    && !!(res.C_fora_perto && res.C_fora_perto.intShown > 0)
    && !!(res.D_fora_longe && res.D_fora_longe.intShown === 0 && res.D_fora_longe.intHid > 0)
    && !!(lotE && lotE.on && lotE.bad === 0);
  return { pick: P, cases: res, lotE, errors: msgs.filter(m => /pageerror/i.test(m)).slice(0, 5), pass };
};
