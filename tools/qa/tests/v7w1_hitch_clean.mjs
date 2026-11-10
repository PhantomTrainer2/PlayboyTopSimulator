// V7 W1 — hitch da lanterna com cena LIMPA antes (A/B): ORIG=1 serve os arquivos de estabelecimento do último commit.
// Conta os bonecos (media.recipe) da vila gerada e os programas de shader antes/depois de acender.
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
import hitch from './hitch.mjs';
const ORIG_FILES = ['build/establishments.js', 'places/gen.js', 'places/assets.js', 'mods/places.js'];
export default async (ctx) => {
  const { page, base } = ctx;
  if (process.env.ORIG) await routeSwap(page, {}, ORIG_FILES);
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  await mainEval(page, `await window.__f.clear(); return true;`, 120000);
  const r = await hitch(ctx);
  const dolls = (await mainEval(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'token' && e.media?.recipe).length;`, 60000)).r;
  return { ...r, dolls, orig: !!process.env.ORIG };
};
