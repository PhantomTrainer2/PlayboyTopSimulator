// depuração (G6): bonecos sem paredes, câmera perto, e um quadro de conferência
import { joinAsGM } from '../lib.mjs';
import { ev, arena, look } from './v5r_lib.mjs';
import { filmstrip } from './v5l_lib.mjs';
export default async ({ page, base, outDir }) => {
  await joinAsGM(page, base);
  const S = await arena(page, { walls: false, tokens: [{ name: 'Copo', kind: 'doll', at: [-3, 0, 0], facing: 0, hp: 30 }, { name: 'Bandeja', kind: 'doll', at: [-1, 0, 0], facing: 0, hp: 30 }] });
  await look(page, [-2, 0.6, 0], { yaw: 0, dist: 7, height: 1.2, wait: 2500 });
  await filmstrip(page, outDir + '/dbg.png', { trigger: 'null', n: 2, every: 2, crop: [0.1, 0.2, 0.8, 0.7], cols: 2, tw: 600 });
  return { ids: Object.keys(S.ids) };
};
