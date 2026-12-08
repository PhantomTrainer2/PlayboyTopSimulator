// V8 (V2) — ajudantes dos testes de chão com relevo / hera / árvores. ORIG=1 serve os arquivos de antes do pacote (tools/qa/v8/v2_orig/).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export { ev, sleep, setup, measureGpu, genMap, cam, CALLS_JS } from './x5_v1_lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const ORIG_DIR = path.resolve(here, '..', 'v8', 'v2_orig');
const FILES = ['engine/nature.js', 'engine/terrain.js', 'engine/proceduralTextures.js', 'engine/floraRing.js', 'build/themeFeudal.js'];

/** ORIG=1 → os módulos voltam ao estado anterior ao pacote V2 (para o A/B). Os arquivos novos (ivy/curbs) ficam vazios. */
export async function routeOrigV2(page) {
  if (!process.env.ORIG) return false;
  for (const rel of FILES) {
    const f = path.join(ORIG_DIR, rel);
    if (!fs.existsSync(f)) continue;
    const body = fs.readFileSync(f, 'utf8');
    await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
  }
  for (const rel of ['mods/ivy.js', 'mods/curbs.js']) await page.route(new RegExp('/js/' + rel.replace(/[.]/g, '\\.') + '(\\?.*)?$'), r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body: 'export function install() {}' }));
  return true;
}

/** Programas de shader ativos e erros de GL (para provar "0 programas novos"). */
export const PROGS_JS = `const R = window.vtt.engine.renderer; return { progs: R.info.programs.length };`;
