// V8 (P17): serve ao navegador os arquivos do P17 como estavam ANTES (commit 16aae88; o P17 entrou no commit fd4dd77) — "hospital antigo" para A/B.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const P17_FILES = ['build/hospital.js', 'engine/generators.js', 'build/rooftops.js', 'engine/architecture.js', 'build/city.js', 'mods/cityLod.js'];
export async function routeBefore(page, files = P17_FILES, ref = '16aae88') {
  const bodies = new Map();
  for (const rel of files) bodies.set(rel, execFileSync('git', ['show', `${ref}:public/js/${rel}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }));
  await page.route('**/js/**', async (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (bodies.has(rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) });
    return route.continue();
  });
}
