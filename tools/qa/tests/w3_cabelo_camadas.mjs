// W3 (cabelos): isolamento por camada do cabelo fv 3. Sem editar o código de produção: page.route devolve uma cópia de
// characters/paint/hairV3.js com portões (globalThis.__hl) em cada camada. Para cada caso gera uma folha de contato:
// todas as camadas; só uma camada ligada; todas menos uma. Saída: <outDir>/cab-<caso>.png
// node run.mjs http://localhost:3881 tests/w3_cabelo_camadas.mjs out/w3_cab
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

const GATES = [
  ['export function drawHairV3Back(S, HC, H) {', 'back'],
  ['export function drawHairV3Front(S, HC, H) {', 'front'],
  ['function paintCapV3(S, HC, H, cap) {', 'cap'],
  ['function drawFringeV3(S, HC, H, inf, tab) {', 'fringe'],
  ['function sideLocksV3(S, HC, H, lenY, inf, { w = 1, from = 0.26, light = false } = {}) {', 'side'],
  ['function backMassV3(S, HC, H, lenKey, inf) {', 'backMass'],
  ['function castV3(S, HC, build, dx, dy, alpha = 0.95) {', 'cast'],
];
const LAYERS = ['back', 'cap', 'fringe', 'side', 'backMass', 'cast'];
const CASES = [
  { name: 'curly_short_fedora', hair: 'curly_short', hat: 'fedora' },
  { name: 'curly_short_semchapeu', hair: 'curly_short', hat: 'none' },
  { name: 'bob_side', hair: 'bob_side', hat: 'none' },
  { name: 'curly_medium', hair: 'curly_medium', hat: 'none' },
];

export default async ({ page, base, outDir }) => {
  await page.route('**/js/characters/paint/hairV3.js*', async route => {
    const resp = await route.fetch();
    let body = await resp.text();
    for (const [sig, key] of GATES) {
      let sg = sig; if (!body.includes(sg) && key === 'side') sg = sig.replace('light = false }', 'light = false, slim = false }'); // W4 (cabelo): assinatura nova de sideLocksV3
      if (!body.includes(sg)) throw new Error('assinatura não encontrada: ' + sig);
      body = body.replace(sg, sg + ` if (globalThis.__hl && globalThis.__hl[${JSON.stringify(key)}] === false) return${sig.includes('sideLocks') ? '' : ' true'};`);
    }
    await route.fulfill({ response: resp, body, contentType: 'application/javascript' });
  });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const out = {};
  for (const c of CASES) {
    const r = await mainEval(page, `
      const C = await import('/js/characters/catalog.js');
      const I = await import('/js/characters/index.js');
      const rec0 = C.faceWithPreset(C.randomRecipe(31337, { face: 3 }), null, 31337, 3);
      const rec = JSON.parse(JSON.stringify(rec0));
      rec.base = 'fem'; rec.hair.style = ${JSON.stringify(c.hair)};
      rec.acc.hat = ${JSON.stringify(c.hat)} === 'none' ? { id: 'none' } : { id: ${JSON.stringify(c.hat)}, color: '#2e2a26' };
      const LAYERS = ${JSON.stringify(LAYERS)};
      const modes = [['todas', null]];
      for (const L of LAYERS) modes.push(['so ' + L, Object.fromEntries(LAYERS.map(x => [x, x === L]))]);
      for (const L of LAYERS) modes.push(['sem ' + L, Object.fromEntries(LAYERS.map(x => [x, x !== L]))]);
      const H = 448, cells = [];
      for (const [label, gate] of modes) {
        globalThis.__hl = gate ? { ...gate, sideLight: gate.side } : null;
        const cv = I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: H, expr: 'neutral' });
        cells.push({ label, png: cv.toDataURL('image/png').split(',')[1], w: cv.width, h: cv.height });
      }
      globalThis.__hl = null;
      // folha de contato: 6 colunas, cada célula com 224 px de altura e legenda
      const cw = Math.round(cells[0].w / 2), chh = 224, cols = 6, rows = Math.ceil(cells.length / cols);
      const sheet = document.createElement('canvas'); sheet.width = cols * cw; sheet.height = rows * (chh + 18);
      const g = sheet.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, sheet.width, sheet.height);
      for (let i = 0; i < cells.length; i++) {
        const img = new Image(); await new Promise(res => { img.onload = res; img.src = 'data:image/png;base64,' + cells[i].png; });
        const x = (i % cols) * cw, y = Math.floor(i / cols) * (chh + 18);
        g.drawImage(img, x, y + 18, cw, chh); g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(cells[i].label, x + 4, y + 13);
      }
      return { png: sheet.toDataURL('image/png').split(',')[1], n: cells.length, style: rec.hair.style, hat: rec.acc.hat.id, fv: rec.face.fv };
    `, 300000);
    if (!r.ok) throw new Error(r.e);
    writeFileSync(outDir + '/cab-' + c.name + '.png', Buffer.from(r.r.png, 'base64'));
    out[c.name] = { file: outDir + '/cab-' + c.name + '.png', n: r.r.n, style: r.r.style, hat: r.r.hat, fv: r.r.fv };
  }
  return { pass: true, out };
};
