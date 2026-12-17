// V9 (pacote B) — ajudantes: "antes" (OLD=1) serve os arquivos do ÚLTIMO COMMIT (git show HEAD:...) para a mesma página, para provar
// que o teste FALHA no código velho e passa no novo. OLD_FILES = lista separada por vírgula (relativa a public/js).
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const isOld = () => process.env.OLD === '1';
export const oldFiles = defaults => (process.env.OLD_FILES ? process.env.OLD_FILES.split(',') : defaults);

/**
 * Registra, num contexto ou página, a rota que serve a versão do último commit dos arquivos dados (`files`) e, para arquivos que têm
 * edições de OUTROS pacotes (ex.: engine/vfx.js), o arquivo atual com só os trechos meus desfeitos (`swaps` = { rel: [[novo, velho], …] }).
 * Um único tratador (o segundo registro não encadeia). Devolve a lista servida.
 */
export async function routeHead(target, files, swaps = {}, headPatches = {}) {
  const bodies = new Map();
  for (const rel of files) bodies.set(rel, execFileSync('git', ['show', 'HEAD:public/js/' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }));
  for (const [rel, list] of Object.entries(headPatches)) { let t = bodies.get(rel); for (const [from, to] of list) { if (!t.includes(from)) throw new Error(`routeHead: trecho não encontrado em HEAD:${rel}`); t = t.replace(from, to); } bodies.set(rel, t); } // só QA: ganchos de leitura no arquivo antigo
  for (const [rel, list] of Object.entries(swaps)) {
    let t = readFileSync(path.join(ROOT, 'public/js', rel), 'utf8').split('\r\n').join('\n');
    for (const [now, was] of list) { if (!t.includes(now)) throw new Error(`routeHead: trecho não encontrado em ${rel}`); t = t.split(now).join(was); }
    bodies.set(rel, t);
  }
  if (!bodies.size) return [];
  await target.route('**/js/**', async route => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (bodies.has(rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) });
    return route.continue();
  });
  return [...bodies.keys()];
}

/** Igual a joinAsPlayer (lib.mjs) mas com a versão antiga de alguns arquivos quando OLD=1. */
export async function joinPlayer(browser, base, roomId, name, msgs, files = []) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  if (isOld() && files.length) await routeHead(ctx, files);
  const pp = await ctx.newPage();
  pp.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
  pp.on('pageerror', e => msgs.push(`[P pageerror] ${e.message}`));
  pp.on('console', m => { if (m.type() === 'error') msgs.push(`[P error] ${m.text().slice(0, 300)}`); });
  await pp.goto(base + '/?room=' + roomId, { waitUntil: 'domcontentloaded' });
  await pp.waitForSelector('.join-form');
  await pp.fill('.join-form input[type=text]', name);
  await pp.click('.join-form button[type=submit]');
  await pp.waitForSelector('.scene-canvas', { timeout: 60000 });
  await pp.waitForTimeout(1500);
  return { ctx, page: pp };
}
