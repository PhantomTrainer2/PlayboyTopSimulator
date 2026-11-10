// V7 W1 — A/B do hitch com os uniformes/clientes SEM boneco (diagnóstico: as bonecas novas criam programas?).
import { routeSwap } from './v6d_lib.mjs';
import hitch from './hitch.mjs';
export default async (ctx) => {
  await routeSwap(ctx.page, { 'characters/serviceOutfits.js': [['export function serviceMedia(role, seed, name, opts = {}) {', 'export function serviceMedia(role, seed, name, opts = {}) { return null;']] }, []);
  return hitch(ctx);
};
