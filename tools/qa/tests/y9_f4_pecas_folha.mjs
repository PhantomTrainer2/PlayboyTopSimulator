// V9 (4.1, P5a passo 1): folha das peças do build/plantKit.js, no palco próprio (sem mapa). Mede triângulos de cada peça.
// Uso: GPU=1 node run.mjs http://localhost:3721 tests/y9_f4_pecas_folha.mjs out/y9_f4_plantkit
// PECA=<trecho do nome> monta só as peças que casam (teste rápido).
// FOLHA=pacote (passo 2): as peças do pacote básico (assetPack / assetPack2) como entram no jogo.
// ANTES=1: kit = plantKit guardado em out/f4_antes/src; pacote = assetPack e assetPack2 do último commit (routeSwap).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { mainEval } from '../lib.mjs';
import { PALCO } from './y9_f4_espantalho_folha.mjs';
import { routeSwap } from './v6d_lib.mjs';

const KIT_ANTES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../out/f4_antes/src/public/js/build/plantKit.js');

const CODE = `
  // THREE já vem do PALCO (mesmo escopo)
  const P = window.__palco, out = { num: {} };
  const K = await import('/js/build/plantKit.js'), { vcol } = await import('/js/build/kit3d.js');
  const PI = Math.PI;
  // [nome, altura para enquadrar, montagem]
  const PECAS = [
    ['folha em faixa', 0.35, o => { for (let i = 0; i < 5; i++) K.leafStrip(o, { base: [0, 0, 0], yaw: i * 1.26, el: 1.2, len: 0.42, width: 0.09, droop: 1.3, segs: 5, color: '#4f8a32' }); }],
    ['haste torta', 0.6, o => { K.stem(o, { pts: [[0, 0, 0], [0.05, 0.2, 0], [-0.03, 0.4, 0.02], [0.02, 0.6, 0]], r0: 0.035, r1: 0.012, sides: 7, color: '#4b3a2a', tip: '#6a7a3a', smooth: 18, flare: 0.7, cap: true, jag: 0.02 }); }],
    ['tufo de lâminas', 0.4, o => { K.blades(o, { n: 24, len: [0.2, 0.42], width: 0.022, spread: 0.08, colors: ['#4f7a2e', '#6a8a38', '#8a9a4a'], segs: 3 }); }],
    ['fronde', 0.55, o => { for (let i = 0; i < 9; i++) K.frond(o, { yaw: i / 9 * PI * 2, el: 1.15 + (i % 3) * 0.12, len: 0.55, droop: 1.7, pairs: 12, color: '#3f7a2c' }); }],
    ['raminhos', 0.4, o => { for (let i = 0; i < 14; i++) K.twigCluster(o, { at: [Math.sin(i * 2.4) * 0.12, 0.16 + (i % 4) * 0.06, Math.cos(i * 2.4) * 0.12], r: 0.11, n: 4, colors: ['#3a6b30', '#2f5a2a', '#4a7a34'], seed: i + 3 }); }],
    ['vaso redondo', 0.75, o => { K.flowerPot(o, { r: 0.2, h: 0.24, plants: [{ sp: 'poppy', n: 4 }, { sp: 'daisy', n: 4 }, { sp: 'lavender', n: 3, scale: 0.75 }], trail: 10, seed: 4 }); }],
    ['canteiro', 0.6, o => { K.flowerPot(o, { shape: 'box', w: 1.1, d: 0.5, h: 0.16, pot: '#6b4e30', plants: [{ sp: 'daisy', n: 8 }, { sp: 'poppy', n: 6 }, { sp: 'buttercup', n: 6 }, { sp: 'lavender', n: 4, scale: 0.6 }], trail: 18, seed: 9 }); }],
    ['repolho', 0.3, o => { K.heads(o, { kind: 'cabbage', r: 0.22, seed: 3 }); }],
    ['alface', 0.3, o => { K.heads(o, { kind: 'lettuce', r: 0.2, seed: 5 }); }],
    ['acelga (hakusai)', 0.45, o => { K.heads(o, { kind: 'hakusai', r: 0.2, seed: 7 }); }],
    ['capítulo (cardo)', 0.25, o => { K.heads(o, { kind: 'capitulum', r: 0.13, seed: 2 }); }],
    ['botão', 0.3, o => { K.heads(o, { kind: 'bud', r: 0.14, seed: 2 }); }],
    ['musgo', 0.2, o => { K.mossPatch(o, { rx: 0.24, rz: 0.17, n: 80, h: 0.035, seed: 6 }); }],
    ['cacto (costelas)', 1.3, o => { K.ribbed(o, { pts: [[0, 0, 0], [0, 0.5, 0], [0.01, 1.15, 0]], r: 0.14, r1: 0.11, spines: { every: 1 } }); K.ribbed(o, { pts: [[0.05, 0.45, 0], [0.28, 0.5, 0], [0.32, 0.68, 0], [0.32, 0.92, 0]], r: 0.075, ribs: 10, spines: { every: 2 } }); K.ribbed(o, { pts: [[-0.05, 0.6, 0], [-0.25, 0.68, 0], [-0.27, 0.95, 0]], r: 0.065, ribs: 10 }); }],
  ];
  const cells = [], far = [];
  for (const [name, H, fill] of PECAS.filter(p => p[0].includes(window.__so || ''))) {
    const g = K.plantGeometry('folha:' + name, fill), m = new THREE.Mesh(g, vcol(0.9, 0)); m.castShadow = m.receiveShadow = true;
    out.num[name] = P.tris(m).tris;
    g.computeBoundingBox(); const bb = g.boundingBox, w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), h = bb.max.y - Math.min(0, bb.min.y);
    const size = Math.max(w, h);
    cells.push({ label: name + ' (' + out.num[name] + ' tri)', img: P.cena(m, { az: 0.5, el: 0.42, dist: size * 2.5 + 0.1, alvo: [0, h * 0.42, 0], w: 400, h: 340 }) });
    far.push({ label: name, img: P.cena(m, { az: 2.4, el: 0.95, dist: size * 2.6 + 0.1, alvo: [0, h * 0.3, 0], w: 400, h: 340 }) });
  }
  const cols = Math.min(4, cells.length);
  window.__folhas = { pecas: () => P.folha(cells, cols), pecas_de_cima: () => P.folha(far, cols) };
  out.folhas = Object.keys(window.__folhas);
  return out;
`;

const PACOTE = tag => `
  const P = window.__palco, out = { num: {} }, T = ${JSON.stringify(tag)};
  await import('/js/engine/assetPack.js');
  const { buildPrimitive } = await import('/js/engine/primitives.js');
  const cells = [];
  for (const id of ['potted-plant', 'flowers', 'mushroom', 'mushroom-glow', 'fern', 'cactus', 'reeds', 'cactus-pot', 'bonsai'].filter(i => i.includes(window.__so || ''))) {
    const obj = buildPrimitive('pack:' + id, {}, { entity: { id: 'folha' } }).object;
    out.num[id] = P.tris(obj).tris;
    obj.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(obj), h = bb.max.y, size = Math.max(h, bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    const y = id === 'bonsai' ? 1.02 : h * 0.48, near = id === 'bonsai' ? 0.6 : size;
    cells.push({ label: T + ' ' + id + ' (' + out.num[id] + ' tri)', img: P.cena(obj, { az: 0.5, el: 0.3, dist: near * 1.9 + 0.12, alvo: [0, y, 0], w: 420, h: 380 }) });
    cells.push({ label: T + ' ' + id + ' de cima', img: P.cena(obj, { az: -0.8, el: 0.85, dist: near * 2.3 + 0.15, alvo: [0, y * 0.8, 0], w: 420, h: 380, night: id === 'mushroom-glow' }) });
  }
  // castleAssets (P5a): [rótulo, id, params, az, el, dist, alvo]
  await import('/js/build/castleAssets.js');
  const castelo = [];
  for (const [nome, id, params, az, el, dist, alvo] of [
    ['hedge 2 m', 'hedge', { length: 2 }, 0.5, 0.28, 3.6, [0, 0.55, 0]], ['hedge rente', 'hedge', { length: 4 }, 0.25, 0.4, 2.0, [0.6, 0.75, 0]],
    ['flower-bed 0', 'flower-bed', { seed: 0 }, 0.35, 0.55, 3.0, [0, 0.25, 0]], ['flower-bed 1', 'flower-bed', { seed: 1 }, -0.4, 0.9, 3.0, [0, 0.2, 0]],
    ['flower-bed 2', 'flower-bed', { seed: 2 }, 0, 0.25, 2.6, [0, 0.35, 0]], ['flower-bed 3 rente', 'flower-bed', { seed: 3 }, 0.6, 0.45, 1.6, [0.45, 0.35, 0.2]],
    ['tent fruit', 'market-tent', { goods: 'fruit', tiers: 1 }, 0.15, 0.2, 3.0, [0, 1.3, 0]], ['tent apoth', 'market-tent', { goods: 'apoth', tiers: 1 }, -0.15, 0.15, 3.0, [0, 1.25, 0]],
    ['apoth barril', 'market-tent', { goods: 'apoth', tiers: 1 }, 0.3, 0.3, 1.5, [-1.0, 0.65, 1.6]], ['apoth cesto', 'market-tent', { goods: 'apoth', tiers: 1 }, -0.3, 0.55, 1.3, [1.75, 0.3, 1.75]],
    ['apoth ervas penduradas', 'market-tent', { goods: 'apoth', tiers: 1 }, 0.35, 0.05, 1.5, [0.2, 1.45, 1.18]], ['fruit repolhos', 'market-tent', { goods: 'fruit', tiers: 1 }, 0.2, 0.3, 1.4, [-0.25, 1.22, 0.3]],
  ].filter(c => c[0].includes(window.__so || ''))) {
    const obj = buildPrimitive('pack:' + id, params, { entity: { id: 'folha' } }).object, tris = P.tris(obj).tris;
    out.num[nome] = tris;
    castelo.push({ label: T + ' ' + nome + ' (' + tris + ' tri)', img: P.cena(obj, { az, el, dist, alvo, w: 420, h: 380 }) });
  }
  window.__folhas = { pacote: () => P.folha(cells, 4), castelo: () => P.folha(castelo, 4) };
  out.folhas = Object.keys(window.__folhas);
  return out;
`;

export default async ({ page, base, outDir, msgs }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const pacote = process.env.FOLHA === 'pacote', antes = !!process.env.ANTES;
  if (antes && pacote) await routeSwap(page, {}, ['engine/assetPack.js', 'engine/assetPack2.js', 'build/castleAssets.js']);
  if (antes && !pacote) await page.route('**/js/build/plantKit.js', route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readFileSync(KIT_ANTES, 'utf8') }));
  await page.goto(base, { waitUntil: 'load' });
  const r = await mainEval(page, `window.__so = ${JSON.stringify(process.env.PECA || '')};` + PALCO + (pacote ? PACOTE(antes ? 'ANTES' : 'DEPOIS') : CODE), 90000);
  if (!r.ok) return { pass: false, error: r.e, errors };
  for (const k of r.r.folhas) {   // uma folha por chamada
    const f = await mainEval(page, `return window.__folhas['${k}']();`, 60000);
    if (f.ok) writeFileSync(path.join(outDir, k + '.png'), Buffer.from(f.r.split(',')[1], 'base64')); else errors.push(k + ': ' + f.e);
  }
  return { pass: !errors.length, num: r.r.num, errors };
};
