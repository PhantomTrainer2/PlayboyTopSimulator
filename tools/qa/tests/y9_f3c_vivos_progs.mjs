// V9 (3.3, pacote 1): 0 programa de shader compilado DENTRO do quadro por causa dos monstros-boneco e contagem de luzes igual.
// Diagnóstico de x5_diag_progs_lib (PRECOMPILE = warmObject; RENDER = no quadro). Cria, gira, ataca, fere, anda e mata alguns
// monstros. OLD=1 = bestiary.js do último commit, para comparar o que já era assim.
// Uso: GPU=1 node run.mjs http://localhost:3601 tests/y9_f3c_vivos_progs.mjs out/y9_f3c_vivos
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

export default async ({ page, base }) => {
  const OLD = process.env.OLD === '1';
  if (OLD) await routeSwap(page, {}, ['mods/bestiary.js', 'characters/dollMedia.js']);
  await joinAsGM(page, base);
  await mainEval(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 5, 13); app.cameras.controls.target.set(0, 1, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 6000));`, 60000);
  const i = await mainEval(page, PD);
  if (!i.ok) return { pass: false, erro: i.e };
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer, wait = ms => new Promise(r => setTimeout(r, ms));
    const lights = () => { let n = 0; app.engine.scene.traverse(o => { if (o.isLight) n++; }); return n; };
    const l0 = lights(), p0 = R.info.programs.length, i0 = window.__pdLog.length;
    const list = ['goblin', 'orc', 'troll', 'espectro', 'lich', 'gigante-colina', 'kobold', 'harpia'], ids = [];
    for (let i = 0; i < list.length; i++) ids.push(...await app.bestiary.spawn(list[i], { position: [(i % 4) * 3 - 4.5, 0, i < 4 ? -2 : 2], select: false }));
    await wait(5000);
    const apos = { programas: R.info.programs.length, linhas: window.__pdLog.length };
    for (const id of ids) await st.updateEntity(id, { facing: Math.PI * 0.75 });
    await wait(1500);
    for (const id of ids) app.arms.animator.play(id, 'attack-thrust');
    await wait(1500);
    for (const id of ids) app.arms.animator.play(id, 'hit');
    await wait(1500);
    for (const id of ids) { const v = app.scenes.view(id); await st.updateEntity(id, { position: [v.e.position[0] + 1.5, 0, v.e.position[2]] }); }
    await wait(2500);
    for (const id of ids) await st.updateEntity(id, { pose: 'dead' });
    await wait(3500);
    const log = window.__pdLog.slice(i0);
    const dentro = log.filter(x => x.via === 'RENDER');
    return { luzes: [l0, lights()], programas: [p0, apos.programas, R.info.programs.length], compilados: log.length, noQuadro: dentro.length, noQuadroDepoisDeCriados: window.__pdLog.slice(apos.linhas).filter(x => x.via === 'RENDER').length, quais: dentro.slice(0, 12).map(x => ({ n: x.pname || x.name, obj: x.obj, mat: x.mat, dif: x.closestDiff?.slice(0, 4), sombra: x.shadowPass })) };`, 120000);
  return r.ok ? { old: OLD, ...r.r, pass: r.r.noQuadro === 0 } : { pass: false, erro: r.e };
};
