// V8 (Shopping 5, item 2) — carro estacionado na cobertura. Confere a derivação do andar (engine/levels.js levelOf) e a
// visibilidade (mods/cityLod.js: corte por andar) de um carro que sai da cobertura para o chão:
//  - no telhado: andar = NF (sem `level` numérico na ficha, derivado da altura);
//  - depois de descer ao chão (y = 0,02, mesma x/z): andar 0, a vista do carro na cena e visível com a câmera no térreo.
// Env: SIZE (medium), SEED (4), TAG.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 4), TAG = process.env.TAG || 'car';
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 2500));
    const { levelOf, FLOOR_H } = await import('/js/engine/levels.js');
    // veículo = prop com primitive 'veh:<tipo>' (generators.js vehicleEntity), nome 'Carro estacionado' (o da cobertura)
    const cars = Object.values(st.scene.entities).filter(e => e.kind === 'prop' && /^veh:/.test(e.primitive || '') && e.name === 'Carro estacionado');
    const roofCars = cars.filter(e => e.position[1] > 5);
    const c = roofCars[0];
    if (!c) return { none: true, n: cars.length, levels: [...new Set(Object.values(st.scene.entities).map(e => e.level ?? 'x'))], names: [...new Set(Object.values(st.scene.entities).filter(e => (e.level ?? 0) >= 2).map(e => e.kind + ':' + e.name))].slice(0, 120), cars: cars.map(e => [e.position[1], e.level ?? null]) };
    const before = { id: c.id, y: c.position[1], hasLevel: 'level' in c, levelOf: levelOf(c), FLOOR_H };
    const nRoof = roofCars.length;
    await st.updateEntity(c.id, { position: [c.position[0], 0.02, c.position[2]] });
    await new Promise(r => setTimeout(r, 1500));
    const after = Object.values(st.scene.entities).find(e => e.id === c.id);
    const view = window.vtt.scenes.view(c.id);
    const cab = Object.values(st.scene.entities).filter(e => e.kind === 'prop' && e.elevator && e.elevator.roof)[0];
    await f.look(after, 14, 3.0, 1.2); await f.frames(20);
    return { before, nRoof, after: { y: after.position[1], hasLevel: 'level' in after, levelOf: levelOf(after) }, attached: !!view?.root?.parent, visible: !!view?.root?.visible, layersMask: view?.root?.layers?.mask ?? null, cabRoof: !!cab };`, 300000);
  if (!g.ok) return { pass: false, e: g.e };
  const r = g.r;
  if (r.none) return { pass: false, out: r, why: 'sem carro no telhado' };
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${outDir}/v8e_${TAG}_chao.png` });
  const checks = {
    roofLevelNF: r.before.levelOf === 3 && r.before.hasLevel === false,
    groundLevel0: r.after.levelOf === 0 && r.after.y < 0.05 && r.after.hasLevel === false,
    attachedOnGround: r.attached === true && r.visible === true,
  };
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  checks.noErrors = bad.length === 0;
  return { pass: Object.values(checks).every(Boolean), checks, out: r, bad: bad.slice(0, 5) };
};
