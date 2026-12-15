// V8 (P17): CÓPIA de v7z_hosp_floors com espera das entidades todas (f.gen devolve antes do fim no hospital grande); BASE=1/LIGHT=1 como x8_p17_floors_base.
// V7 pacote Z (hospital, corte por andar com lodSpan 0): troca de andar com token seguido, no hospital grande.
// Teleporta o token seguido para o piso do andar 1 (patamar da escada) e para o andar 2 perto do elevador, e confere:
//  (a) o token fica de pé no andar (y ≈ nível do piso, sem cair em 2 s) e o piso desse andar volta a aparecer
//      (view anexada à cena, não só invisível);
//  (b) o mesmo pelo elevador (andar 2);
//  (c) pior quadro durante a troca < 100 ms.
// Limite: é teleporte, não caminhada (a física de escada não é exercida aqui). pass = (a) e (b) e (c).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

import { routeSwap } from './v6d_lib.mjs';
import { routeBefore } from './x8_p17_base_lib.mjs';
const P17_FILES = ['build/hospital.js', 'engine/generators.js', 'build/rooftops.js', 'engine/architecture.js'];
export default async ({ page, base }) => {
  const HSTYLE = process.env.HSTYLE === 'medieval' ? 'medieval' : 'modern'; // medieval: sem elevador (escada), 2/3/4 andares
  if (process.env.BASE === '1') await routeBefore(page);
  else if (process.env.HEADREF === '1') await routeBefore(page, undefined, 'fd4dd77'); // P17 antes da correção da troca de andar
  else if (process.env.SPAN0 === '1') await routeSwap(page, { 'build/hospital.js': [['ez, Math.PI, { level: L });', 'ez, Math.PI, { level: L, extra: { lodSpan: 0 } });']] });
  else if (process.env.LIGHT === '1') await routeSwap(page, { 'build/hospital.js': [[", detail: 'full', preFurnish", ', preFurnish']] });
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  // K6: Q=media|alta|ultra aplica o preset (antes este teste ignorava Q e sempre rodava no padrão)
  if (process.env.Q) await mainEval(page, `const R = await import('/js/engine/renderer.js'); window.vtt.engine.applyGraphics({ ...window.vtt.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} }); return 1;`, 30000);
  const setup = await mainEval(page, `
    const f = window.__f, app = window.vtt, st = app.store;
    await f.clear();
    await f.gen('hospital', { size: 'large', seed: 4, style: ${JSON.stringify(HSTYLE)} });
    const E0 = await import('/js/build/establishments.js'); const want = E0.generateEstablishment('hospital', { seed: 4, style: ${JSON.stringify(HSTYLE)}, size: 'large' }).entities.length; for (let i = 0; i < 400 && Object.keys(window.vtt.store.scene.entities).length < want; i++) await new Promise(r => setTimeout(r, 300));
    await f.ready(60000); await f.frames(40);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
    const ents = Object.values(st.scene.entities);
    const floors = (L) => ents.filter(e => e.kind === 'prop' && e.primitive === 'floor' && (e.level || 0) === L && e.params);
    const big = (L) => floors(L).sort((a, b) => (b.params.w * b.params.d) - (a.params.w * a.params.d))[0];
    const el = (L) => ents.find(e => e.primitive === 'pack:hosp-elevator' && (e.level || 0) === L);
    const s1 = big(1), s2 = big(2), e2 = el(2);
    const { createEntity } = await import('/js/shared/entities.js');
    const tok = createEntity('token', { name: 'Teste de andar', position: [s1 ? s1.position[0] : 0, 0.02, s1 ? s1.position[2] : 0], facing: 0, disposition: 'neutral' });
    await st.createEntities([tok]);
    await new Promise(r => setTimeout(r, 1500));
    const tid = Object.values(st.scene.entities).find(e => e.name === 'Teste de andar').id;
    app.cameras.setMode('follow', { view: app.scenes.view(tid) });
    await new Promise(r => setTimeout(r, 800));
    return { tid, s1: s1 ? { x: s1.position[0], y: s1.position[1], z: s1.position[2], id: s1.id, w: s1.params.w, d: s1.params.d } : null,
      s2: s2 ? { x: s2.position[0], y: s2.position[1], z: s2.position[2], id: s2.id } : null,
      el2: e2 ? { x: e2.position[0], y: e2.position[1], z: e2.position[2] } : null, lod: app.cityLod.stats };
  `, 300000);
  if (!setup.ok) return { pass: false, e: String(setup.e).slice(0, 800) };
  // K6: a 1ª visita a andar só é medida depois do assentamento (como o jogador, após o overlay); NOWAIT=1 = antigo
  const wait = await settleWarm(page);
  const S = setup.r;
  const jump = (label, x, y, z) => mainEval(page, `
    const app = window.vtt, st = app.store, sm = app.scenes, tid = ${JSON.stringify(setup.r.tid)};
    const R = app.engine.renderer, info = R.info;
    const p0 = R.info.programs.length; // K6: programas novos por passo (causa do pico)
    const fr = []; let last = performance.now();
    const off = app.engine.on('rendered', () => { const n = performance.now(); fr.push(n - last); last = n; });
    await st.updateEntity(tid, { position: [${x}, ${y}, ${z}] });
    await new Promise(r => setTimeout(r, 2000));
    off();
    const v = sm.view(tid), e = st.scene.entities[tid];
    const slabs = Object.values(st.scene.entities).filter(q => q.kind === 'prop' && q.primitive === 'floor' && Math.abs((q.position?.[1] ?? -9) - ${y}) < 0.2 && q.params);
    const attached = slabs.some(q => sm.view(q.id)?.root?.parent);
    const ylast = v?.displayPos?.y ?? null;
    return { label: ${JSON.stringify(label)}, yStored: e.position[1], yShown: ylast, attachedFloorView: attached, floorsAtLevel: slabs.length,
      worst: Math.max(...fr.slice(1)), newPrograms: R.info.programs.length - p0, lod: app.cityLod.stats };
  `, 60000).then(r => r.r);
  const a = await jump('andar 1 (patamar)', S.s1.x, S.s1.y + 0.02, S.s1.z);
  const b = await jump('andar 2 (piso)', S.s2.x, S.s2.y + 0.02, S.s2.z);
  const c = S.el2 ? await jump('andar 2 (elevador)', S.el2.x + 1, S.el2.y + 0.02, S.el2.z) : null; // medieval: sem elevador
  const back = await jump('volta ao térreo', 0, 0.02, 0);
  // segunda volta (já compilado): se o pior quadro cair, o pico da 1ª visita é compilação de programas, não a troca
  const a2 = await jump('2ª volta: andar 1', S.s1.x, S.s1.y + 0.02, S.s1.z);
  const b2 = await jump('2ª volta: andar 2', S.s2.x, S.s2.y + 0.02, S.s2.z);
  const rows = [a, b, c, back, a2, b2].filter(Boolean);
  const stays = r => r.yShown != null && Math.abs(r.yShown - r.yStored) < 0.3;
  const ok = stays(a) && a.attachedFloorView && stays(b) && b.attachedFloorView && (!c || (stays(c) && c.attachedFloorView)) && rows.every(r => r.worst < 100);
  return { pass: !!ok, style: HSTYLE, newProgramsTotal: rows.reduce((n, r) => n + r.newPrograms, 0), wait, setup: S, rows, note: 'teleporte, não caminhada; sem jogador real (token criado pelo mestre)' };
};
