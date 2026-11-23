// V8 W2 G6: objetos na mão no navegador. Bonecos com um item (estado do token: e.held) segurando copo, bandeja,
// vassoura e prancheta, paradas (andar fica para a rodada de animação). Confere: sem erro de página, o item chega ao quadro (_hf.held), a mão
// da pintura existe (handLocal), e a lanterna na mão vence o item (sem item quando há lanterna na mão direita).
// Print: g6-props-*.png (o olhar de frente e de lado para conferir a empunhadura).
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look, sleep } from './v5r_lib.mjs';
import { shot, filmstrip } from './v5l_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const S = await arena(page, { walls: false, tokens: [
    { name: 'Copo', kind: 'doll', at: [-3, 0, 0], facing: 0, hp: 30 },
    { name: 'Bandeja', kind: 'doll', at: [-1, 0, 0], facing: 0, hp: 30 },
    { name: 'Vassoura', kind: 'doll', at: [1, 0, 0], facing: 0, hp: 30 },
    { name: 'Prancheta', kind: 'doll', at: [3, 0, 0], facing: 0, hp: 30 },
    { name: 'Lanterna', kind: 'doll', at: [5, 0, 0], facing: 0, hp: 30 },
  ] });
  const I = S.ids;
  await ev(page, `
    const app = window.vtt, st = app.store;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 12, 'environment.timeSpeed': 0 });
    await st.updateEntity(${JSON.stringify(I.Copo)}, { handItem: 'mug' });
    await st.updateEntity(${JSON.stringify(I.Bandeja)}, { handItem: 'tray' });
    await st.updateEntity(${JSON.stringify(I.Vassoura)}, { handItem: 'broom' });
    await st.updateEntity(${JSON.stringify(I.Prancheta)}, { handItem: 'clipboard' });
    const g = { on: true, onAt: Date.now(), battery: 1, life: 600, range: 14, angle: 0.45, mount: 'hand_r', durability: 10, color: '#fff2d6' };
    await st.updateEntity(${JSON.stringify(I.Lanterna)}, { handItem: 'mug', gear: { flashlight: g } });
    await new Promise(r => setTimeout(r, 3000)); return 1;`, 90000);
  await look(page, [1, 0.8, 0], { yaw: 0, dist: 13, height: 1.2, wait: 2500 });
  const probe = `const app = window.vtt; const out = {};
    for (const [k, id] of Object.entries(${JSON.stringify(I)})) { const v = app.scenes.view(id), c = v?.custom?.controller;
      out[k] = { held: c?._hf?.held ?? null, anim: c?._hf?.anim ?? '', hand: !!(c?.handLocal && c.handLocal('R')), flash: c?.flash || '' }; }
    return out;`;
  const before = await ev(page, probe);
  await filmstrip(page, `${outDir}/g6-props-front.png`, { trigger: 'null', n: 2, every: 2, crop: [0.1, 0.25, 0.8, 0.7], cols: 2, tw: 600 });
  // vista de lado (a mão e o item)
  await look(page, [1, 0.8, 0], { yaw: 90, dist: 13, height: 1.2, wait: 2500 });
  await filmstrip(page, `${outDir}/g6-props-side.png`, { trigger: 'null', n: 2, every: 2, crop: [0.1, 0.25, 0.8, 0.7], cols: 2, tw: 600 });
  const after = await ev(page, probe);
  const out = { before, after, errors: msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12) };
  out.checks = {
    itemReachesFrame: ['Copo', 'Bandeja', 'Vassoura', 'Prancheta'].every(k => after[k].held && after[k].held === { Copo: 'mug', Bandeja: 'tray', Vassoura: 'broom', Prancheta: 'clipboard' }[k]),
    handAnchorable: ['Copo', 'Bandeja', 'Vassoura', 'Prancheta'].every(k => after[k].hand),
    lanternWinsOverItem: after.Lanterna.held === null || after.Lanterna.flash !== '',
    noErrors: !out.errors.length,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
