// V7 W1e — A/B do hitch (lanterna) na mesma rodada: W1E_BEFORE=<pasta> serve os arquivos antigos de W1e
// (labels, assets, superFloor, serviceAnims) via page.route; sem a variável roda o código atual.
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import hitch from './hitch.mjs';
const BEFORE = process.env.W1E_BEFORE || '';
const OLD = { 'places/assets.js': 'assets.before.js', 'places/labels.js': 'labels.before.js', 'places/superFloor.js': 'superFloor.before.js', 'characters/serviceAnims.js': 'serviceAnims.before.js', 'mods/serviceAnims.js': 'mods_serviceAnims.before.js' };
export default async (ctx) => {
  if (BEFORE) await ctx.page.route('**/js/**', async route => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (OLD[rel] && existsSync(path.join(BEFORE, OLD[rel]))) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readFileSync(path.join(BEFORE, OLD[rel]), 'utf8') });
    return route.continue();
  });
  const r = await hitch(ctx);
  return { ...r, before: BEFORE ? 'sim' : 'nao' };
};
