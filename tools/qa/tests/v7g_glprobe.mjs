// V7 (G): sonda de programas WebGL. Envolve (antes de qualquer script do jogo) deleteProgram, linkProgram,
// getProgramParameter, useProgram e getProgramInfoLog no WebGL2: guarda a pilha de quem DESCARTOU cada programa e
// registra cada consulta a um programa já descartado (ou nulo). Depois roda o teste indicado por PROBE_TEST
// (ex.: tests/v6e_themes.mjs) com o mesmo `page`, e devolve o que foi pego junto com as mensagens GL_INVALID.
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mainEval } from '../lib.mjs';
const PROBE_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'v7g_probe_init.js');
const here = path.dirname(fileURLToPath(import.meta.url));
export default async (ctx) => {
  if (process.env.NOCHECK) await ctx.page.addInitScript('window.__NOCHECK = 1;');
  await ctx.page.addInitScript({ path: PROBE_FILE });
  const modPath = process.env.PROBE_TEST || 'tests/v6e_themes.mjs';
  const mod = (await import(pathToFileURL(path.resolve(here, '..', modPath)).href)).default;
  const res = await mod(ctx);
  const probe = (await mainEval(ctx.page, `return { stat: window.__stat, bad: (window.__bad || []).slice(0, 40), nBad: (window.__bad || []).length };`, 30000)).r;
  const gl = ctx.msgs.filter(m => /GL_INVALID|Program object expected/.test(m));
  return { test: res, probe, glMsgs: gl.length, glSample: gl.slice(0, 3) };
};
