// V8 (P17) — draw calls do hospital moderno (small/medium/large) em poses fixas: aéreo, dentro do térreo (corredor), dentro de um andar de cima.
// Roda com o telhado no lugar (cityLod ativo: câmera dentro = corte por andar). Env: TAG (base|light|full), SIZES, SEED.
// Saída: out/x8_p17/drawcalls_<TAG>.json (calls/triângulos de UM quadro inteiro, todos os passes, via __f.drawn()).
import { writeFileSync, mkdirSync } from 'node:fs';
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
import { routeBefore } from './x8_p17_base_lib.mjs';
// BASE=1: serve a versão do HEAD dos arquivos do P17 (linha de base: hospital antigo retangular)
const P17_FILES = ['build/hospital.js', 'engine/generators.js', 'build/rooftops.js', 'engine/architecture.js'];

const SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const SEED = Number(process.env.SEED || 4);
const TAG = process.env.TAG || 'base';

export default async ({ page, base, outDir, msgs }) => {
  if (process.env.BASE === '1') await routeBefore(page);
  // LIGHT=1: o hospital novo SEM plan.detail = 'full' (andares do meio com detalhe 'light': sem o ar-condicionado split)
  else if (process.env.LIGHT === '1') await routeSwap(page, { 'build/hospital.js': [[", detail: 'full', preFurnish", ', preFurnish']] });
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const rows = {};
  for (const size of SIZES) {
    const g = await mainEval(page, `
      const E = await import('/js/build/establishments.js');
      const r = E.generateEstablishment('hospital', { seed: ${SEED}, style: 'modern', size: ${JSON.stringify(size)} });
      const rooms = (r.building.rooms || []).filter(q => q.type === 'hosp-corridor');
      const pick = L => { const c = rooms.filter(q => q.L === L).sort((a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0))[0]; return c ? { x: (c.x0 + c.x1) / 2, z: (c.z0 + c.z1) / 2 } : { x: 0, z: 0 }; };
      return { size: r.building.size, floors: r.building.floors, c0: pick(0), c1: pick(1) };
    `, 240000);
    if (!g.ok) { rows[size] = { err: g.e }; continue; }
    const info = g.r;
    await mainEval(page, `
      const f = window.__f, st = window.vtt.store;
      await f.clear();
      await f.gen('hospital', { size: ${JSON.stringify(size)}, seed: ${SEED}, style: 'modern' });
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
      const E0 = await import('/js/build/establishments.js'); const want = E0.generateEstablishment('hospital', { seed: ${SEED}, style: 'modern', size: ${JSON.stringify(size)} }).entities.length; for (let i = 0; i < 400 && Object.keys(window.vtt.store.scene.entities).length < want; i++) await new Promise(r => setTimeout(r, 300)); // espera TODAS as entidades chegarem (f.gen devolve antes do fim com ~2500 entidades)
      await f.ready(60000); await f.frames(60);
      return true;`, 300000);
    const wait = await settleWarm(page);
    const poses = {
      aereo: [0, 70, 70, 0, 0, 0],
      terreo: [info.c0.x, 1.6, info.c0.z, info.c0.x + 4, 1.4, info.c0.z],
      andar1: [info.c1.x, 4.6, info.c1.z, info.c1.x + 4, 4.4, info.c1.z],
    };
    const row = { info, wait: { settled: wait.settled, programs: wait.programs }, poses };
    for (const [name, p] of Object.entries(poses)) {
      await mainEval(page, `window.__f.cam(${p.join(',')}); await window.__f.frames(45); window.vtt.cityLod?.refresh?.();`, 60000);
      await page.waitForTimeout(2500); // o corte do cityLod verifica 3×/s: espera assentar
      // mediana de 7 amostras (cada uma = 1 quadro inteiro, todos os passes)
      const d = await mainEval(page, 'await window.__f.frames(10); const a = []; for (let i = 0; i < 7; i++) a.push(await window.__f.drawn()); a.sort((x, y) => x.calls - y.calls); return { ...a[3], min: a[0].calls, max: a[6].calls };', 120000);
      row[name] = d.r;
    }
    rows[size] = row;
  }
  mkdirSync(new URL('../out/x8_p17/', import.meta.url), { recursive: true });
  writeFileSync(new URL(`../out/x8_p17/drawcalls_${TAG}.json`, import.meta.url), JSON.stringify(rows, null, 1));
  return { tag: TAG, rows, errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
