// V6-B (13): conversa SENTADO. Dois bonecos em cadeiras frente a frente (um de PNG), dois num banco de praça e dois
// sentados no chão conversam: a animação pintada é a sentada + reação ("<sentado>~T<reação>"), quem fala gesticula,
// quem escuta reage; editar o token não encerra a conversa (servidor); levantar encerra. Também confere uma vila
// gerada: NPCs sentados em conversa usam a animação composta. Prints de frente e de lado.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, cam } from './v6b_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const imp = await import('/js/characters/import/analyze.js');
    const wiz = await import('/js/characters/import/wizard.js');
    const mdl = await import('/js/characters/import/model.js');
    const fr = C.renderFrame(C.randomRecipe(4242, { base: 'fem' }), { dir: 0, anim: 'idle', height: 700 });
    const id = fr.getContext('2d').getImageData(0, 0, fr.width, fr.height);
    const img = { w: id.width, h: id.height, data: id.data };
    const det = imp.detectSkeleton(img);
    const png = await wiz.buildMedia(app, { img, joints: det.joints, hem: det.info?.hem ?? null, shape: { ...mdl.SHAPE_DEFAULTS }, adjust: { brightness: 0, contrast: 1, saturation: 1, hue: 0, tint: '#ffffff', tintAmount: 0 }, height: 1.7, name: 'PNG', back: null, backUrl: null, backFlip: true, side: null, sideUrl: null, sideFlip: false, acc: [], strokes: [], modelInfo: null });
    const doll = (seed, base) => { const r = C.randomRecipe(seed, { base }); return { media: C.media(r), size: C.tokenSize(r) }; };
    const T = (name, at, m) => createEntity('token', { name, position: at, facing: Math.PI / 2, ...m, collider: { radius: 0.25, height: 1.7 } });
    const list = [
      createEntity('prop', { name: 'CadA', primitive: 'pack:chair-wood', position: [0, 0, -0.9], rotation: [0, 0, 0] }),
      createEntity('prop', { name: 'CadB', primitive: 'pack:chair-wood', position: [0, 0, 0.9], rotation: [0, Math.PI, 0] }),
      createEntity('prop', { name: 'Banco', primitive: 'pack:bench-park', position: [6, 0, 0], rotation: [0, 0, 0] }),
      T('Ana', [0.8, 0, -1.6], doll(11, 'fem')), T('Png', [0.8, 0, 1.6], { media: png, size: app.charImport.tokenSize(png) }),
      T('Bruno', [5.4, 0, 1.2], doll(22, 'masc')), T('Clara', [6.6, 0, 1.2], doll(33, 'fem')),
      T('Davi', [-5.5, 0, 0], doll(44, 'masc')), T('Eva', [-4.5, 0, 0.6], doll(55, 'fem')),
    ];
    await st.createEntities(list);
    await new Promise(r => setTimeout(r, 2500));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
    const I = {}; for (const n of ['CadA', 'CadB', 'Banco', 'Ana', 'Png', 'Bruno', 'Clara', 'Davi', 'Eva']) I[n] = by(n);
    const a = app.actions;
    await a.sit(I.Ana, I.CadA); await a.sit(I.Png, I.CadB); await a.sit(I.Bruno, I.Banco, [5.45, 0, 0.5]); await a.sit(I.Clara, I.Banco, [6.55, 0, 0.5]);
    await a.setPose(I.Davi, 'sit_floor'); await a.setPose(I.Eva, 'sit_floor');
    await new Promise(r => setTimeout(r, 2500));
    window.__I = I;
    const poses = {}; for (const n of ['Ana', 'Png', 'Bruno', 'Clara', 'Davi', 'Eva']) poses[n] = st.entity(I[n]).pose || null;
    return { I, poses, puppet: !!png };`, 240000);
  const I = out.setup.I;
  const anim = () => ev(page, `const app = window.vtt, o = {}; for (const n of ['Ana', 'Png', 'Bruno', 'Clara', 'Davi', 'Eva']) { const v = app.scenes.view(window.__I[n]); o[n] = v?.custom?.controller?.curAnim || null; } return o;`);
  out.before = await anim();
  out.talk = await ev(page, `const so = window.vtt.social, I = window.__I;
    const a = await so.talk([I.Ana, I.Png], 'pleasant'); const b = await so.talk([I.Bruno, I.Clara], 'tense'); const c = await so.talk([I.Davi, I.Eva], 'unpleasant');
    return [a?.joined?.length, b?.joined?.length, c?.joined?.length];`);
  await sleep(2500);
  out.during = [];
  for (let i = 0; i < 3; i++) {
    out.during.push(await ev(page, `const app = window.vtt, so = app.social, o = {}; for (const n of ['Ana', 'Png', 'Bruno', 'Clara', 'Davi', 'Eva']) { const id = window.__I[n], v = app.scenes.view(id), r = so.reaction(id); o[n] = { painted: v?.custom?.controller?.curAnim || null, want: r?.anim || null, speaking: r?.speaking ?? null, pose: app.store.entity(id).pose }; } return o;`));
    if (i === 0) {
      await cam(page, [0, 0, 0], { yaw: 90, dist: 3.6, height: 0.6, tY: 0.6, wait: 1500 }); await page.screenshot({ path: `${outDir}/chairs-side.png` });
      await cam(page, [0, 0, 0], { yaw: 35, dist: 3.6, height: 0.9, tY: 0.6, wait: 1500 }); await page.screenshot({ path: `${outDir}/chairs-34.png` });
      await cam(page, [6, 0, 0], { yaw: 0, dist: 3.4, height: 0.7, tY: 0.6, wait: 1500 }); await page.screenshot({ path: `${outDir}/bench.png` });
      await cam(page, [-5, 0, 0.3], { yaw: 20, dist: 3.4, height: 0.9, tY: 0.3, wait: 1500 }); await page.screenshot({ path: `${outDir}/floor.png` });
    }
    await sleep(3700);
  }
  const all = out.during.flatMap(d => Object.values(d));
  out.composed = all.filter(x => /~T/.test(x.painted || '')).length;
  out.matches = all.filter(x => x.painted && x.want && x.painted.endsWith('~T' + x.want)).length;
  out.total = all.length;
  out.speakers = all.filter(x => x.speaking).length;
  // editar o token sentado (mestre muda o nome) não encerra a conversa
  await ev(page, `await window.vtt.store.updateEntity(window.__I.Ana, { name: 'Ana Maria' }); return 1;`);
  await sleep(800);
  out.afterEdit = await ev(page, `return !!window.vtt.store.entity(window.__I.Ana).social;`);
  // levantar no lugar continua a conversa (de pé); sair andando encerra (e a outra fica sozinha → acaba)
  await ev(page, `await window.vtt.actions.setPose(window.__I.Ana, 'stand'); return 1;`);
  await sleep(1500);
  out.afterStand = await ev(page, `const st = window.vtt.store; return { ana: !!st.entity(window.__I.Ana).social, pose: st.entity(window.__I.Ana).pose || null };`);
  await ev(page, `const st = window.vtt.store, p = st.entity(window.__I.Ana).position; await st.moveToken(window.__I.Ana, [p[0] + 2.5, p[1], p[2] - 1.5], 0); return 1;`);
  await sleep(1500);
  out.afterWalk = await ev(page, `const st = window.vtt.store; return { ana: !!st.entity(window.__I.Ana).social, png: !!st.entity(window.__I.Png).social };`);
  // vila gerada: NPCs sentados conversando
  out.village = await ev(page, `const app = window.vtt, st = app.store;
    const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('city', { size: 'small', seed: 11 });
    const seated = m.entities.filter(e => e.kind === 'token' && e.pose === 'sit' && e.social?.k === 'talk').length;
    return { seated };`, 120000);
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = out.talk.every(n => n === 2) && out.composed >= out.total * 0.8 && out.matches >= out.total * 0.8 && out.speakers >= 3
    && out.afterEdit === true && out.afterWalk.ana === false && out.afterWalk.png === false && out.village.seated > 0 && !out.pageErrors.length;
  return out;
};
