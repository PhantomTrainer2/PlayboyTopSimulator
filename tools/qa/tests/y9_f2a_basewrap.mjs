// só QA: roda um teste antigo (BASE_TEST) com a baseline do 2.1: engine/physics.js do último commit e groundGuard vazio, em todos os contextos.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export default async (args) => {
  const bodies = { 'engine/physics.js': execFileSync('git', ['show', 'HEAD:public/js/engine/physics.js'], { cwd: ROOT, encoding: 'utf8' }), 'mods/groundGuard.js': 'export function install() {}\n' };
  const attach = async t => t.route('**/js/**', async route => { const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, ''); if (bodies[rel] !== undefined) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies[rel] }); return route.fallback(); });
  const orig = args.browser.newContext.bind(args.browser);
  args.browser.newContext = async (...a) => { const c = await orig(...a); await attach(c); return c; };
  if (args.ctx) await attach(args.ctx); else await attach(args.page);
  const mod = await import(pathToFileURL(path.join(ROOT, 'tools/qa/tests', process.env.BASE_TEST + '.mjs')).href);
  return mod.default(args);
};
