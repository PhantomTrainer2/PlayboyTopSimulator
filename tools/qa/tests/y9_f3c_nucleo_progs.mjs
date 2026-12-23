// V9 (3.3, pacote 2): 0 programa de shader compilado DENTRO do quadro por causa das criaturas (troll e dragão vermelho jovem) e
// contagem de luzes igual. Mesmo diagnóstico de y9_f3c_vivos_progs (x5_diag_progs_lib: PRECOMPILE = warmObject; RENDER = no quadro),
// com membro perdido, ferimento, molhado, neve e morte. OLD=1 = arquivos existentes do último commit, para comparar.
// Uso: GPU=1 node run.mjs http://localhost:3611 tests/y9_f3c_nucleo_progs.mjs out/y9_f3c_nucleo
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

const OLD_FILES = ['mods/bestiary.js', 'dnd/monsterArt.js', 'characters/dollMedia.js', 'characters/catalog.js', 'characters/painter.js', 'characters/framing.js', 'characters/anims.js', 'engine/tokenAnimator.js'];

export default async ({ page, base }) => {
  const OLD = process.env.OLD === '1';
  if (OLD) await routeSwap(page, {}, OLD_FILES);
  await joinAsGM(page, base);
  await mainEval(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 5, 13); app.cameras.controls.target.set(0, 1, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 6000));`, 60000);
  // espera o aquecimento progressivo da cena (flora, chão) terminar: a contagem de programas parada por 8 s
  await mainEval(page, `const P = () => window.vtt.engine.renderer.info.programs.length; let n = P(), t = performance.now(); const t0 = t; while (performance.now() - t0 < 60000 && performance.now() - t < 8000) { await new Promise(r => setTimeout(r, 500)); if (P() !== n) { n = P(); t = performance.now(); } }`, 90000);
  const i = await mainEval(page, PD);
  if (!i.ok) return { pass: false, erro: i.e };
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store, R = app.engine.renderer, wait = ms => new Promise(r => setTimeout(r, ms));
    const lights = () => { let n = 0; app.engine.scene.traverse(o => { if (o.isLight) n++; }); return n; };
    const l0 = lights(), p0 = R.info.programs.length, i0 = window.__pdLog.length;
    const list = ['goblin', 'orc', 'troll', 'dragao-vermelho-jovem', 'espectro', 'troll', 'dragao-vermelho-jovem'], ids = [];
    for (let i = 0; i < list.length; i++) ids.push(...await app.bestiary.spawn(list[i], { position: [(i % 4) * 3.4 - 5, 0, i < 4 ? -2 : 2], select: false }));
    await wait(6000);
    const apos = { programas: R.info.programs.length, linhas: window.__pdLog.length };
    for (const id of ids) await st.updateEntity(id, { facing: Math.PI * 0.75 });
    await wait(1500);
    for (const id of ids) app.arms.animator.play(id, 'attack-thrust');
    await wait(1500);
    for (const id of ids) app.arms.animator.play(id, 'attack-overhead');
    await wait(1500);
    for (const id of ids) app.arms.animator.play(id, 'hit');
    await wait(1500);
    for (const id of ids) { const v = app.scenes.view(id); await st.updateEntity(id, { position: [v.e.position[0] + 1.5, 0, v.e.position[2]] }); }
    await wait(2500);
    for (const id of ids) await st.updateEntity(id, { limbs: { armL: true }, wounds: [{ u: 0.5, v: 0.55, t: 'cut', s: 1.3 }], wet: 1, snowy: 0.6 }).catch(() => {});
    await wait(3000);
    for (const id of ids) await st.updateEntity(id, { pose: 'dead' });
    await wait(3500);
    const log = window.__pdLog.slice(i0);
    const dentro = log.filter(x => x.via === 'RENDER');
    return { luzes: [l0, lights()], programas: [p0, apos.programas, R.info.programs.length], compilados: log.length, noQuadro: dentro.length, noQuadroDepoisDeCriados: window.__pdLog.slice(apos.linhas).filter(x => x.via === 'RENDER').length, quais: dentro.slice(0, 20).map(x => ({ n: x.pname || x.name, obj: x.obj, mat: x.mat, dif: x.closestDiff?.slice(0, 4), sombra: x.shadowPass })) };`, 150000);
  return r.ok ? { old: OLD, ...r.r, pass: r.r.noQuadro === 0 && r.r.luzes[0] === r.r.luzes[1] } : { pass: false, erro: r.e };
};
