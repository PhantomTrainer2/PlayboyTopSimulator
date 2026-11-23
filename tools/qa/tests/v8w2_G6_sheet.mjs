// V8 W2 G6: folha de conferência dos objetos na mão (aproximada). G6_SET=0|1|2 escolhe o grupo de 4 itens.
// Cada boneco segura um item (estado do token e.held) em pé, parado. Prints: g6-sheet-<grupo>-front.png e -side.png.
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look } from './v5r_lib.mjs';
import { filmstrip } from './v5l_lib.mjs';

const GROUPS = [
  ['mug', 'bottle', 'tray', 'broom'],
  ['book', 'bag', 'wrench', 'hammer'],
  ['clipboard', 'staff', 'pen', 'phone', 'torch'],
  ['mug', 'tray'], // zoom (G6_DIST)
];
const DIST = process.env.G6_DIST ? Number(process.env.G6_DIST) : null;

export default async ({ page, base, outDir }) => {
  const g = Number(process.env.G6_SET || 0);
  const items = GROUPS[g] || GROUPS[0];
  await joinAsGM(page, base);
  const tokens = items.map((id, i) => ({ name: id, kind: 'doll', at: [(i - (items.length - 1) / 2) * 1.1, 0, 0], facing: 0, hp: 30 }));
  const S = await arena(page, { walls: false, tokens });
  const I = S.ids;
  await ev(page, `
    const app = window.vtt, st = app.store;
    await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 12, 'environment.timeSpeed': 0 });
    for (const [name, id] of Object.entries(${JSON.stringify(I)})) { await st.updateEntity(id, { handItem: name }); }
    await new Promise(r => setTimeout(r, 2500)); return 1;`, 90000);
    await look(page, [0, 0.9, 0], { yaw: 0, dist: DIST || 4.5 + items.length * 0.4, height: 1.1, wait: 2500 });
  await filmstrip(page, `${outDir}/g6-sheet-${g}-front.png`, { trigger: 'null', n: 2, every: 2, crop: [0.08, 0.22, 0.84, 0.6], cols: 2, tw: 700 });
  await look(page, [0, 0.9, 0], { yaw: 90, dist: DIST || 4.5 + items.length * 0.4, height: 1.1, wait: 2500 });
  await filmstrip(page, `${outDir}/g6-sheet-${g}-side.png`, { trigger: 'null', n: 2, every: 2, crop: [0.08, 0.22, 0.84, 0.6], cols: 2, tw: 700 });
  const probe = await ev(page, `const app = window.vtt, out = {};
    for (const [name, id] of Object.entries(${JSON.stringify(I)})) { const c = app.scenes.view(id)?.custom?.controller; out[name] = c?._hf?.held ?? null; }
    return out;`);
  return { group: g, items, held: probe, errors: [] };
};
