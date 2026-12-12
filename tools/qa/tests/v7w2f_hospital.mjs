// V7 pacote W2f (item 30, bloco 1: estrutura) — hospital de vários andares. Para cada tamanho (small/medium/large):
// gera o mapa (semente fixa), confere andares, elevador por andar, heliponto, ambulância, validação (0 erros) e
// tira fotos de fora e de dentro de cada andar (recepção, pronto-socorro, UTI, centro cirúrgico, etc.).
// Saída: out/.../v7w2f_<tam>_<vista>.png e JSON. pass = andares certos, sem erro de validação, sem erro de página.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';

const SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const SEED = Number(process.env.SEED || 4);
const EXPECT = { small: 4, medium: 5, large: 6 }; // V8 (P17): hospital moderno em L (4 e 5 andares) e H (6)

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const rows = {};
  for (const size of SIZES) {
    // dados: planta, contagens e pontos de câmera (dentro de cada andar, nas salas principais)
    const g = await mainEval(page, `
      const E = await import('/js/build/establishments.js');
      const { validateMap } = await import('/js/build/validate.js');
      const r = E.generateEstablishment('hospital', { seed: ${SEED}, style: 'modern', size: ${JSON.stringify(size)} });
      const ents = r.entities;
      const P = p => ents.filter(e => e.primitive === 'pack:' + p || e.primitive === p).length;
      const v = validateMap(ents);
      const levels = [...new Set(ents.map(e => e.level || 0))].sort((a, b) => a - b);
      const rooms = r.building.rooms || [];
      const types = {};
      for (const q of rooms) types[q.type] = (types[q.type] || 0) + 1;
      const perLevel = levels.map(L => ents.filter(e => (e.level || 0) === L).length);
      const pts = rooms.filter(q => ['hosp-lobby', 'hosp-er', 'hosp-or', 'hosp-icu', 'hosp-corridor', 'hosp-imaging', 'hosp-morgue', 'ward', 'hosp-room'].includes(q.type)).map(q => ({ t: q.type, L: q.L, x: (q.x0 + q.x1) / 2, z: (q.z0 + q.z1) / 2, x0: q.x0, x1: q.x1, z0: q.z0, z1: q.z1 }));
      return {
        size: r.building.size, floors: r.building.floors, n: ents.length, levels, perLevel,
        lift: P('hosp-elevator'), heli: P('hosp-helipad'), canopy: P('hosp-canopy'), ambulance: ents.filter(e => e.primitive === 'veh:van' && e.name === 'Ambulância').length,
        tv: P('hosp-tv'), vent: P('hosp-ventilator'), ct: P('hosp-ct'), spot: P('hosp-spot-cone'), morgue: P('hosp-morgue-wall'), labBench: P('hosp-lab-bench'),
        lights: ents.filter(e => e.kind === 'light').length, types, errors: v.errors.length, errs: v.errors.slice(0, 4), warn: v.warnings.length,
        pts: pts.slice(0, 40),
      };
    `, 240000);
    const info = g.r;
    rows[size] = info;
    if (!g.ok) { rows[size].e = g.e; continue; }
    // visual: gera o mapa na cena e tira fotos
    await mainEval(page, `
      const f = window.__f, st = window.vtt.store;
      await f.clear();
      await f.gen('hospital', { size: ${JSON.stringify(size)}, seed: ${SEED}, style: 'modern' });
      await f.hideRoofs(true);
      await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
      await f.ready(60000); await f.frames(60);
      return true;`, 300000);
    const cam = async (name, c) => {
      await mainEval(page, `const f = window.__f; f.cam(${c.join(',')}); await f.frames(40);`, 60000);
      await page.screenshot({ path: `${outDir}/v7w2f_${size}_${name}.png` });
    };
    const W = info.size?.[0] || 30, D = info.size?.[1] || 24;
    await cam('fora', [W * 0.9, 9, D * 1.2, 0, 3, 0]);
    await cam('fora_fundos', [-W * 0.9, 11, -D * 1.1, 0, 4, 0]);
    // dentro: uma foto por tipo de cômodo principal (uma por andar onde houver)
    const seen = new Set();
    for (const p of info.pts || []) {
      const key = p.t + '_' + p.L;
      if (seen.has(key) || seen.size >= 14) continue;
      seen.add(key);
      const h = 3 * (p.L || 0) + 1.6;
      // olha da porta/corredor para o centro da sala: câmera no lado do corredor (z mais próximo de zero)
      const cz = (p.z0 + p.z1) / 2, cx = (p.x0 + p.x1) / 2;
      if (p.t === 'hosp-corridor') { await cam(`${p.L}_${p.t}`, [p.x0 + 1.5, h, 0, p.x1 - 1, h - 0.5, 0]); continue; }
      // fileira da frente (z > 0): entra pelo lado do corredor (z0) e olha para a parede da frente, e vice-versa
      const front = cz > 0;
      const camZ = front ? p.z0 + 0.8 : p.z1 - 0.8, tZ = front ? p.z1 - 1.2 : p.z0 + 1.2;
      await cam(`${p.L}_${p.t}`, [cx, h, camZ, cx, h - 0.5, tZ]);
    }
  }
  const ok = SIZES.every(size => {
    const r = rows[size];
    // o heliponto fica no nível do telhado (= número de andares): o andar mais alto com piso é floors − 1
    return r && !r.e && r.floors === EXPECT[size] && Math.max(...r.levels) === EXPECT[size] && r.lift === EXPECT[size] && r.heli === 1 && r.canopy === 1 && r.ambulance === 1 && r.errors === 0;
  });
  return { pass: ok, rows, errs: msgs.filter(m => /pageerror/.test(m)).slice(0, 5) };
};
