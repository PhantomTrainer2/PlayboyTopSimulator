// V9 (4.1, P5b): folhas das plantas da vila, do cyber, dos lugares e da feira, num palco próprio (sem mapa).
// ANTES=1 serve os cinco arquivos do último commit (routeSwap). Uma folha por chamada (FOLHA=vila|casas|feira).
// Uso: FOLHA=vila GPU=1 node run.mjs http://localhost:3751 tests/y9_f4_pecas2_folha.mjs out/y9_f4_p2_vila_depois
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { mainEval } from '../lib.mjs';
import { PALCO } from './y9_f4_espantalho_folha.mjs';
import { routeSwap } from './v6d_lib.mjs';

const HEAD = ['engine/assetPack2.js', 'build/villageProps.js', 'build/villageAssets.js', 'build/cyberBlockAssets.js', 'build/stallGoods3d.js', 'places/assetsUB.js'];

const CODE = (sheet, tag) => `
  const P = window.__palco, out = { num: {} }, PI = Math.PI;
  await import('/js/build/villageProps.js'); await import('/js/build/villageAssets.js'); await import('/js/build/cyberBlockAssets.js');
  await import('/js/engine/assetPack.js'); await import('/js/engine/assetStalls.js');
  const { UB_DEFS } = await import('/js/places/assetsUB.js');
  const { buildPrimitive } = await import('/js/engine/primitives.js');
  const mk = (id, p) => buildPrimitive(id, p, { entity: { id: 'folha' } }).object;
  const ub = (id, p = {}) => UB_DEFS[id].build({ ...UB_DEFS[id].defaults, ...p }, {});
  const cells = [], T = ${JSON.stringify(tag)};
  const shot = (name, obj, o) => { const t = P.tris(obj); out.num[name] = t; cells.push({ label: T + ' ' + name, img: P.cena(obj, { w: 460, h: 380, ...o }) }); };
  const sheet = ${JSON.stringify(sheet)};
  if (sheet === 'vila') {
    const veg = v => mk('pack:vv-prop', { k: 'veg', v });
    shot('horta v0 perto', veg(0), { az: 0.45, el: 0.6, dist: 3.6, alvo: [0, 0.3, 0] });
    shot('horta v0 de cima', veg(0), { az: 0.0, el: 1.3, dist: 3.8, alvo: [0, 0.3, 0] });
    shot('horta v1 rente', veg(1), { az: -0.5, el: 0.28, dist: 2.1, alvo: [-0.2, 0.36, 0.1] });
    shot('horta v2 a 9 m', veg(2), { az: 0.6, el: 0.55, dist: 9, alvo: [0, 0.3, 0] });
    const wall = () => mk('pack:vv-stonewall', { pts: [[-3, 0], [3, 0]], ys: [0, 0.3], hh: 0.9 });
    shot('mureta perto', wall(), { az: 0.25, el: 0.55, dist: 3.2, alvo: [0, 1.0, 0] });
    shot('mureta a 10 m', wall(), { az: 0.4, el: 0.45, dist: 10, alvo: [0, 0.7, 0] });
    const roof = () => mk('pack:vv-roofkit', { t: 'A', w: 8.4, d: 6.4, h: 2.9, ov: 0.5, v: 1 });
    shot('musgo da palha', roof(), { az: 0.35, el: 0.75, dist: 11, alvo: [0, 1.2, 0] });
    shot('musgo da palha perto', roof(), { az: 0.2, el: 0.85, dist: 4, alvo: [0.3, 1.0, 2.2] });
  } else if (sheet === 'casas') {
    const house = () => mk('pack:vv-shell', { t: 'B2', w: 10, d: 8, m: 0, v: 0 });
    shot('floreira perto', house(), { az: 0.3, el: 0.12, dist: 2.5, alvo: [1.3, 3.85, 4.7] });
    shot('floreira a 10 m', house(), { az: 0.2, el: -0.12, dist: 10, alvo: [0, 3.9, 4.5] });
    const pl = () => ub('planter-box', { w: 1.6 });
    shot('jardineira perto', pl(), { az: 0.45, el: 0.45, dist: 3.1, alvo: [0, 0.6, 0] });
    shot('jardineira a 9 m', pl(), { az: 0.3, el: 0.4, dist: 9, alvo: [0, 0.6, 0] });
    shot('palmeira', ub('palm-planter'), { az: 0.4, el: 0.2, dist: 8.2, alvo: [0.1, 1.9, 0] });
    shot('palmeira de baixo', ub('palm-planter'), { az: 0.6, el: -0.3, dist: 4.6, alvo: [0.15, 3.0, 0] });
    shot('palmeira de cima', ub('palm-planter'), { az: 0.5, el: 0.75, dist: 6.5, alvo: [0.15, 2.4, 0] });
    shot('palmeira ventania t=3', ub('palm-planter'), { az: 0.0, el: 0.2, dist: 8.2, alvo: [0.1, 1.9, 0], wind: [3, 1], t: 3.1 });
    shot('palmeira ventania t=5', ub('palm-planter'), { az: 0.0, el: 0.2, dist: 8.2, alvo: [0.1, 1.9, 0], wind: [3, 1], t: 4.7 });
    shot('jardineira ventania', pl(), { az: 0.45, el: 0.45, dist: 3.1, alvo: [0, 0.6, 0], wind: [3, 1], t: 4.7 });
    shot('vaso da escada', ub('lib-stairs', {}), { az: 0.35, el: 0.3, dist: 2.3, alvo: [4.25, 1.2, 0.5] });
    shot('escada inteira', ub('lib-stairs', {}), { az: 0.35, el: 0.35, dist: 15, alvo: [0, 0.6, 1] });
    shot('horta hidropônica', mk('pack:cy-hydro', {}), { az: 0.4, el: 0.5, dist: 4.4, alvo: [0, 0.75, 0] });
    shot('hidropônica perto', mk('pack:cy-hydro', {}), { az: 0.1, el: 0.6, dist: 2.0, alvo: [-0.3, 0.9, 0] });
    shot('hidropônica noite', mk('pack:cy-hydro', {}), { az: 0.4, el: 0.4, dist: 4.4, alvo: [0, 0.75, 0], night: true });
  } else {
    const st = kind => mk('pack:market-stall', { kind, style: 'medieval' });
    for (const kind of ['flowers', 'fruit', 'herbs', 'healer']) {
      shot(kind + ' inteira', st(kind), { az: 0.3, el: 0.22, dist: 7, alvo: [0, 1.1, 0.2] });
      shot(kind + ' bancada', st(kind), { az: 0.2, el: 0.25, dist: 3.0, alvo: [0, 1.45, 0.4] });
      shot(kind + ' chão', st(kind), { az: 0.35, el: 0.55, dist: 2.3, alvo: [1.25, 0.35, 0.9] });
    }
    shot('ervas penduradas (por baixo do toldo)', st('herbs'), { az: 0.25, el: -0.22, dist: 2.4, alvo: [0, 2.02, 0.9] });
    shot('cenouras no caixote (de cima)', st('fruit'), { az: 0.0, el: 1.35, dist: 1.5, alvo: [1.35, 0.1, 1.05] });
  }
  out.url = P.folha(cells, sheet === 'feira' ? 3 : sheet === 'vila' ? 2 : 3);
  return out;
`;

export default async ({ page, base, outDir, msgs }) => {
  const errors = [], sheet = process.env.FOLHA || 'vila', tag = process.env.ANTES ? 'ANTES' : 'DEPOIS';
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /WebGLProgram|shader/i.test(m.text())) errors.push(m.text().slice(0, 600)); });
  if (process.env.ANTES) await routeSwap(page, {}, HEAD);
  await page.goto(base, { waitUntil: 'load' });
  const r = await mainEval(page, PALCO + CODE(sheet, tag), 180000);
  if (!r.ok) return { pass: false, error: r.e, errors };
  writeFileSync(path.join(outDir, sheet + '.png'), Buffer.from(r.r.url.split(',')[1], 'base64'));
  return { pass: !errors.length, num: r.r.num, errors };
};
