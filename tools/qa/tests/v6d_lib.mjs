// V6 pacote D (geradores e polígonos) — ajudantes: os mesmos do pacote T1 da V5 (T_HELPERS: gerar como o diálogo,
// câmera, medir quadros) + utilidades para achar objetos no mapa gerado e fotografar de perto.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export { T_HELPERS } from './v5t_lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** JS (para mainEval) que define window.__d: foco de câmera num ponto e espera de quadros. */
export const D_HELPERS = `
  window.__d = {
    async look(x, y, z, dist = 4, h = 1.6, ang = 0.6) {
      const app = window.vtt;
      app.cameras.setMode('orbit');
      app.engine.camera.position.set(x + Math.sin(ang) * dist, y + h, z + Math.cos(ang) * dist);
      app.cameras.controls.target.set(x, y, z); app.cameras.controls.update();
      for (let i = 0; i < 20; i++) await new Promise(r => requestAnimationFrame(r));
      await new Promise(r => setTimeout(r, 500));
    },
  };
`;

/**
 * "Antes" para A/B na mesma máquina: serve arquivos de public/js com trechos trocados (swaps = { 'engine/x.js':
 * [[textoNovo, textoVelho], …] }) ou, com HEAD = ['engine/x.js', …], a versão do último commit (git show HEAD:…).
 */
export async function routeSwap(page, swaps = {}, head = []) {
  const bodies = new Map();
  for (const [rel, list] of Object.entries(swaps)) {
    let s = readFileSync(path.join(ROOT, 'public/js', rel), 'utf8').split('\r\n').join('\n'); // o git do Windows grava CRLF
    for (const [now, old] of list) { if (!s.includes(now)) throw new Error(`routeSwap: trecho não encontrado em ${rel}`); s = s.split(now).join(old); }
    bodies.set(rel, s);
  }
  for (const rel of head) bodies.set(rel, execFileSync('git', ['show', 'HEAD:public/js/' + rel], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }));
  if (!bodies.size) return [];
  await page.route('**/js/**', async (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (bodies.has(rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) });
    return route.continue();
  });
  return [...bodies.keys()];
}
