// K7 diagnostico: quais programas nascem na 1a visita ao patamar/piso do hospital (pos-assentamento).
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  if (process.env.Q) await mainEval(page, `const R = await import('/js/engine/renderer.js'); window.vtt.engine.applyGraphics({ ...window.vtt.engine.settings, ...R.QUALITY_PRESETS[${JSON.stringify(process.env.Q)}], preset: ${JSON.stringify(process.env.Q)} }); return 1;`, 30000);
  const setup = await mainEval(page, `
    const f = window.__f, app = window.vtt, st = app.store;
    await f.clear();
    await f.gen('hospital', { size: 'large', seed: 4, style: 'modern' });
    await f.ready(60000); await f.frames(40);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0 });
    const ents = Object.values(st.scene.entities);
    const floors = (L) => ents.filter(e => e.kind === 'prop' && e.primitive === 'floor' && (e.level || 0) === L && e.params);
    const big = (L) => floors(L).sort((a, b) => (b.params.w * b.params.d) - (a.params.w * a.params.d))[0];
    const s1 = big(1), s2 = big(2);
    const { createEntity } = await import('/js/shared/entities.js');
    const tok = createEntity('token', { name: 'Teste de andar', position: [s1.position[0], 0.02, s1.position[2]], facing: 0, disposition: 'neutral' });
    await st.createEntities([tok]);
    await new Promise(r => setTimeout(r, 1500));
    const tid = Object.values(st.scene.entities).find(e => e.name === 'Teste de andar').id;
    app.cameras.setMode('follow', { view: app.scenes.view(tid) });
    await new Promise(r => setTimeout(r, 800));
    return { tid, s1: { x: s1.position[0], y: s1.position[1], z: s1.position[2] }, s2: { x: s2.position[0], y: s2.position[1], z: s2.position[2] } };
  `, 300000);
  if (!setup.ok) return { e: String(setup.e).slice(0, 800) };
  const wait = await settleWarm(page);
  const S = setup.r;
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, sm = app.scenes, tid = ${JSON.stringify(S.tid)};
    const R = app.engine.renderer;
    const names = () => R.info.programs.map(p => p.name + ' | ' + (p.cacheKey || '').slice(0, 400));
    const before = new Set(R.info.programs.map(p => p));
    // quem está escondido agora (antes do passo)
    const det = [];
    for (const v of sm.views.values()) if (v._lodDetached && v.root) det.push({ id: v.e?.id, kind: v.e?.kind, primitive: v.e?.primitive, level: v.e?.level, seen: !!(v.root.userData), mats: (() => { const m = new Set(); v.root.traverse(o => { if (o.material) [].concat(o.material).forEach(x => m.add(x.type + ':' + x.uuid.slice(0,6))); }); return [...m].slice(0,4); })() });
    const detCount = det.length;
    await st.updateEntity(tid, { position: [${S.s1.x}, ${S.s1.y + 0.02}, ${S.s1.z}] });
    await new Promise(r => setTimeout(r, 2000));
    const added = R.info.programs.filter(p => !before.has(p)).map(p => ({ name: p.name, cacheKey: (p.cacheKey || '').slice(0, 700) }));
    return { detCount, det: det.slice(0, 12), added, total: R.info.programs.length };
  `, 90000);
  return { wait, detail: r.r, err: r.ok ? null : r.e };
};
