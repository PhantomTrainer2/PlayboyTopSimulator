// V7 pacote W2h (bloco 5) — A/B de desempenho na MESMA rodada. ANTES=1 serve, em memória (page.route), os arquivos
// com as mudanças do W2e desligadas. SNAP=<pasta> serve cópias congeladas (establishments.js, cityLod.js) do estado
// "antes" de um corte, para editar o código durante a medição. Sem isso: como está no disco.
// Medidor próprio: tests/v7w2h_perf.mjs (cópia do W2a; tests/v7w2_perf.mjs foi reescrito por outro pacote).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { routeSwap } from './v6d_lib.mjs';
import { mainEval } from '../lib.mjs';
import perf from './v7w2h_perf.mjs';

const SWAPS = {
  'mods/cityLod.js': [
    ['function syncGroup(g, show, ref, cx, cz) {', 'function syncGroup(g, show, ref) {'],
    ['> 1 || farFrom(e, v, tok, cx, cz));', '> 1);'],
    ['hf += syncGroup(g, show, ref, ref != null ? cp.x : null, ref != null ? cp.z : null); }', 'hf += syncGroup(g, show, ref); }'],
  ],
  'build/establishments.js': [
    ["else if (L >= 1 && !top && side === 'R' && k === 0) r.type = 'restroom';", 'else if (false) r.type = null;'],
    ['else if (top && side === \'R\' && k < Math.max(3, n - 1)) { r.type = \'cinema-sala\'; }', 'else if (top && side === \'R\' && k < 3) { r.type = \'cinema-sala\'; }'],
    ["if (F.wallItem('kiosk', { sides: ['back', 'left', 'right'] })) {", 'if (false) {'],
    ["if (r && diners < 8 && R.chance(0.6)) {", 'if (false) {'],
  ],
};

async function snapRoute(page, dir, map) {
  const bodies = new Map(Object.entries(map).map(([rel, f]) => [rel, readFileSync(path.join(dir, f), 'utf8')]));
  await page.route('**/js/**', async (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (bodies.has(rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) });
    return route.continue();
  });
}

// guarda: se a troca gerar código inválido, o mod não instala e a medida sai errada; aqui isso falha alto
export default async (ctx) => {
  if (process.env.ANTES === '1') await routeSwap(ctx.page, SWAPS);
  // W3 (Shopping 7): NOROOF=1 tira a cobertura (laje, mureta, vagas, carros, guarita, cabine) só para o A/B de desempenho
  if (process.env.NOROOF === '1') await routeSwap(ctx.page, { 'build/establishments.js': [['if (NF >= 3) mallRoofPark(', 'if (false && NF >= 3) mallRoofPark(']] });
  if (process.env.SNAP) await snapRoute(ctx.page, process.env.SNAP, { 'build/establishments.js': 'establishments.js', 'mods/cityLod.js': 'cityLod.js' });
  // A/B da escada: OLDESC=<arquivo> serve a versão anterior de mods/mallEscalator.js (13 malhas) em vez do disco.
  if (process.env.OLDESC) await snapRoute(ctx.page, path.dirname(process.env.OLDESC), { 'mods/mallEscalator.js': path.basename(process.env.OLDESC) });
  const out = await perf(ctx);
  const chk = await mainEval(ctx.page, 'return { cityLod: typeof window.vtt?.cityLod, stats: window.vtt?.cityLod?.stats ?? null };');
  out.cityLodOk = !!(chk.ok && chk.r.cityLod === 'object');
  out.pass = out.pass && out.cityLodOk;
  return out;
};
