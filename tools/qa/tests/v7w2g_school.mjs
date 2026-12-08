// V7 W2g (item 25): escola americana — formação completa. Gera a escola (SIZE, SEED, env), confere o conteúdo
// (saguão com vitrine e mural, corredor com armários, laboratório, informática, artes, música, biblioteca, cantina,
// ginásio com quadra e tabelas, auditório com palco, arquibancada, campo, ônibus escolar) e tira fotos de fora, de
// cima, de cada andar (app.levels.manual) e de dentro (saguão, corredor).
// pass = todos os objetos principais presentes, sem erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const SIZE = process.env.SIZE || 'medium';
  const SEED = process.env.SEED || '4';
  const gen = `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('school', { size: '${SIZE}', seed: ${SEED}, style: 'modern' });
    await f.hideRoofs(true);
    // o telhado continua desenhado mesmo com roofHidden (nesta build): para as fotos de cima e dos andares, tira-se a peça da cena de teste
    await st.deleteEntities(Object.values(st.scene.entities).filter(e => e.primitive === 'roof').map(e => e.id));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000); await f.frames(60);
    const ents = Object.values(st.scene.entities);
    // V8 (U-B): a bandeira da escola agora é a primitiva 'flag' (ao vento), não mais pack:sch-flag
    const prim = p => ents.filter(e => e.primitive === 'pack:' + p || (p === 'sch-flag' && e.primitive === 'flag')).length;
    const need = ['sch-trophy-case', 'sch-mural', 'sch-lab-bench', 'sch-pc', 'sch-easel', 'sch-piano', 'sch-lunch-counter', 'sch-lunch-table', 'sch-stage', 'sch-bleachers', 'sch-hoop', 'sch-court', 'sch-field', 'sch-school-bus', 'sch-flag', 'sch-bike-rack', 'locker', 'school-desk', 'chalkboard', 'cinema-rows', 'bus-stop', 'sch-skeleton', 'sch-microscope', 'sch-goalpost', 'sch-scoreboard', 'shower'];
    // a pequena não tem auditório (palco e poltronas) nem microscópio garantido: esses não entram na lista dela
    const need2 = '' === 'small' ? need.filter(p => !['sch-stage', 'cinema-rows', 'sch-microscope'].includes(p)) : need;
    const counts = Object.fromEntries(need2.map(p => [p, prim(p)]));
    return { counts, lockers: prim('locker'), n: ents.length, missing: need2.filter(p => !counts[p]) };
  `;
  const g = await mainEval(page, gen, 300000);
  const r = g.r;
  const D = SIZE === 'small' ? 28 : SIZE === 'large' ? 55 : 40;
  const pre = SIZE === 'small' ? 36 : SIZE === 'large' ? 80 : 55;
  const shot = async (name, cam) => {
    await mainEval(page, 'const f = window.__f; f.cam(' + cam.join(',') + '); await f.frames(40);');
    await page.screenshot({ path: outDir + '/' + name + '.png' });
  };
  const level = async L => {
    await mainEval(page, 'window.vtt.levels.manual = ' + L + '; window.vtt.levels._renderWidget?.(); await window.__f.frames(20); await new Promise(r => setTimeout(r, 1500));');
  };
  const tag = 'w2g_' + SIZE;
  await shot(tag + '_fora', [0, 9, D / 2 + 26, 0, 2.5, 0]);
  await shot(tag + '_topo', [0, pre * 1.2, D * 0.6, 0, 0, 0]);
  await level(0);
  await shot(tag + '_andar0', [0, pre * 1.1, 0.1, 0, 0, 0]);
  await level(1);
  await shot(tag + '_andar1', [0, pre * 1.1, 0.1, 0, 0, 0]);
  await level(null);
  await shot(tag + '_saguao', [0, 1.6, D / 2 - 2, 0, 1.2, -6]);
  await shot(tag + '_corredor', [0, 1.6, 0, 0, 1.2, -D / 2 + 2]);
  const errs = msgs.filter(m => /pageerror/.test(m)).slice(0, 5);
  const pass = r.missing.length === 0 && errs.length === 0;
  return { pass, r, errs };
};
