// V9 (F4-P5c): folhas do retoque (sebe, fern e reeds da vila) de perto (1,2 m) e a 8 m, em palco próprio (sem mapa).
// ANTES=1 serve castleAssets.js e villageProps.js do commit 096a55f.
// Uso (de tools/qa, com o servidor na porta 3692): GPU=1 node run.mjs http://localhost:3692 tests/y9_f4_pecas2_p5c_folha.mjs out/y9_f4_p5c_depois
// Saída: sebe.png, fern.png, reeds.png e os três *_extra.png (vento, noite, de cima) na pasta pedida.
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { mainEval } from '../lib.mjs';
import { PALCO } from './y9_f4_espantalho_folha.mjs';

const BASE = process.env.BASE || '096a55f';
const OLD_FILES = ['build/castleAssets.js', 'build/villageProps.js'];

const CODE = tag => `
  const P = window.__palco, out = { num: {} }, PI = Math.PI, T = ${JSON.stringify(tag)};
  await import('/js/build/castleAssets.js'); await import('/js/build/villageProps.js');
  const { buildPrimitive } = await import('/js/engine/primitives.js');
  const mk = (id, p) => buildPrimitive(id, p, { entity: { id: 'folha' } }).object;
  const sheets = window.__folhas = {};
  const sheet = (name, cols, make) => { sheets[name] = () => { const cells = []; make((label, obj, o) => { out.num[label] = P.tris(obj); cells.push({ label: T + ' ' + label, img: P.cena(obj, { w: 520, h: 420, ...o }) }); }); return P.folha(cells, cols); }; };
  const h = L => mk('pack:hedge', { length: L });
  // distância = da câmera até o alvo, que fica na superfície olhada
  sheet('sebe', 4, shot => {
    for (const L of [1, 3, 8]) {
      shot(L + ' m face a 1,2 m', h(L), { az: 0.0, el: 0.14, dist: 1.2, alvo: [L > 1 ? 0.3 : 0, 0.65, 0.33], fov: 50 });
      shot(L + ' m ponta e quina a 1,2 m', h(L), { az: 0.95, el: 0.3, dist: 1.2, alvo: [L / 2, 0.75, 0.2], fov: 50 });
      shot(L + ' m topo a 1,2 m', h(L), { az: 0.35, el: 0.85, dist: 1.2, alvo: [0.1, 1.08, 0.1], fov: 50 });
      shot(L + ' m a 8 m', h(L), { az: 0.5, el: 0.22, dist: 8, alvo: [0, 0.6, 0], fov: L > 3 ? 55 : 30 });
    }
  });
  sheet('sebe_extra', 3, shot => {
    shot('silhueta do topo a 1,2 m', h(3), { az: 0.0, el: 0.02, dist: 1.2, alvo: [-0.4, 1.1, 0], fov: 50 });
    shot('ventania t=3', h(3), { az: 0.25, el: 0.2, dist: 1.4, alvo: [0.2, 0.9, 0.3], fov: 50, wind: [3, 1], t: 3.1 });
    shot('ventania t=5', h(3), { az: 0.25, el: 0.2, dist: 1.4, alvo: [0.2, 0.9, 0.3], fov: 50, wind: [3, 1], t: 4.7 });
    shot('noite a 8 m', h(8), { az: 0.45, el: 0.22, dist: 8, alvo: [0, 0.6, 0], fov: 55, night: true });
  });
  for (const [kind, y] of [['fern', 0.35], ['reeds', 0.95]]) {
    const m = v => mk('pack:vv-prop', { k: kind, v });
    sheet(kind, 4, shot => {
      for (let v = 0; v < 4; v++) shot(kind + ' v' + v + ' a 1,2 m', m(v), { az: 0.4, el: kind === 'fern' ? 0.6 : 0.3, dist: 1.2, alvo: [0.05, kind === 'fern' ? 0.3 : 1.1, 0.05], fov: 55 });
      for (let v = 0; v < 4; v++) shot(kind + ' v' + v + ' a 8 m', m(v), { az: 0.5, el: 0.28, dist: 8, alvo: [0, y, 0], fov: 22 });
    });
    sheet(kind + '_extra', 3, shot => {
      shot(kind + ' v2 de cima', m(2), { az: 0.2, el: 1.3, dist: 2.8, alvo: [0, 0.2, 0], fov: 50 });
      shot(kind + ' v0 inteiro', m(0), { az: 0.4, el: 0.3, dist: 2.8, alvo: [0, y, 0], fov: 45 });
      shot(kind + ' v0 ventania t=5', m(0), { az: 0.4, el: 0.3, dist: 2.8, alvo: [0, y, 0], fov: 45, wind: [3, 1], t: 4.7 });
    });
  }
  out.folhas = Object.keys(sheets);
  return out;
`;

export default async ({ page, base, outDir }) => {
  const errors = [], old = !!process.env.ANTES;
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /WebGLProgram|shader/i.test(m.text())) errors.push(m.text().slice(0, 600)); });
  if (old) for (const rel of OLD_FILES) {
    const body = execFileSync('git', ['show', `${BASE}:public/js/${rel}`], { encoding: 'utf8', maxBuffer: 64 << 20 });
    await page.route('**/js/' + rel, route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  }
  await page.goto(base, { waitUntil: 'load' });
  const r = await mainEval(page, PALCO + CODE(old ? 'ANTES' : 'DEPOIS'), 90000);
  if (!r.ok) return { pass: false, error: r.e, errors };
  for (const k of r.r.folhas) {   // uma folha por chamada
    const f = await mainEval(page, `return window.__folhas['${k}']();`, 90000);
    if (f.ok) writeFileSync(path.join(outDir, k + '.png'), Buffer.from(f.r.split(',')[1], 'base64')); else errors.push(k + ': ' + f.e);
  }
  return { pass: !errors.length, errors };
};
