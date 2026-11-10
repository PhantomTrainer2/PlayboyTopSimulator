// V7 pacote E2 — ajudantes: serve a versão "antes" (cópia guardada em out/v7e2_src0 no início do pacote) dos arquivos
// de aparência do boneco, para comparar antes/depois na mesma rodada.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const SRC0 = path.join(here, '..', 'out', 'v7e2_src0', 'public', 'js');

/** Arquivos que o E2 mexe (aparência): só esses voltam à versão antiga. */
export const E2_FILES = () => {
  const out = [];
  const walk = (d, rel) => { for (const n of readdirSync(d)) { const p = path.join(d, n), r = rel ? rel + '/' + n : n; if (statSync(p).isDirectory()) walk(p, r); else out.push(r); } };
  for (const sub of ['characters/paint', 'npc']) walk(path.join(SRC0, sub), sub);
  out.push('characters/catalog.js', 'characters/rig.js', 'characters/painter.js', 'ui/charCreator.js');
  return out.filter(r => existsSync(path.join(SRC0, r)));
};

export async function routeOld(page, files = E2_FILES()) {
  const bodies = new Map(files.map(r => [r, readFileSync(path.join(SRC0, r), 'utf8')]));
  await page.context().route('**/js/**', async (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (bodies.has(rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) });
    return route.continue();
  });
  return [...bodies.keys()];
}
