// W4 (cabelo): isolamento por camada do cabelo fv 3, recorte da CABEÇA ampliado, com direção. Mesmo mecanismo do
// w3_cabelo_camadas.mjs (page.route + globalThis.__hl). Env: DIR (padrão 0,1,2,4) | CASES=hair:hat,... | SKIN (hex) | H (padrão 448) | K (ampliação, padrão 3)
// node run.mjs http://localhost:3881 tests/w4_cabelo_camadas.mjs out/w4_cab
import { writeFileSync, readFileSync } from 'node:fs';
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
const DIRS = (process.env.DIR || '0,1,2,4').split(',').map(Number);
const CASES = (process.env.CASES || 'curly_short:fedora,curly_short:none,bob_side:none,curly_medium:none').split(',').map(s => { const [hair, hat] = s.split(':'); return { name: hair + '_' + hat, hair, hat }; });
const SKIN = process.env.SKIN || '';
const H = +(process.env.H || 448), K = +(process.env.K || 3);
const MODES = process.env.MODES || 'todas,so cap,so fringe,so side,so backMass,so back,sem cap,sem fringe,sem side,sem backMass,sem back,sem cast';

export default async ({ page, base, outDir }) => {
  await page.route('**/js/characters/paint/hairV3.js*', async route => {
    const resp = await route.fetch();
    let body = (process.env.ORIG ? readFileSync(process.env.ORIG, 'utf8') : await resp.text()).replace(/\r\n/g, '\n'); // ORIG = hairV3.js de referência (antes)
    for (const [sig, key] of GATES) {
      let sg = sig; if (!body.includes(sg) && key === 'side') sg = sig.replace('light = false }', 'light = false, slim = false }'); // W4: assinatura nova de sideLocksV3
      if (!body.includes(sg)) throw new Error('assinatura não encontrada: ' + sig);
      body = body.replace(sg, sg + ` if (globalThis.__hl && globalThis.__hl[${JSON.stringify(key)}] === false) return${sig.includes('sideLocks') ? '' : ' true'};`);
    }
    await route.fulfill({ response: resp, body, contentType: 'application/javascript' });
  });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const out = {};
  for (const c of CASES) for (const dir of DIRS) {
    const r = await mainEval(page, `
      const C = await import('/js/characters/catalog.js');
      const I = await import('/js/characters/index.js');
      const rec0 = C.faceWithPreset(C.randomRecipe(31337, { face: 3 }), null, 31337, 3);
      const rec = JSON.parse(JSON.stringify(rec0));
      rec.base = 'fem'; rec.hair.style = ${JSON.stringify(c.hair)};
      if (${JSON.stringify(SKIN)}) rec.body.skin = ${JSON.stringify(SKIN)};
      rec.acc.hat = ${JSON.stringify(c.hat)} === 'none' ? { id: 'none' } : { id: ${JSON.stringify(c.hat)}, color: '#2e2a26' };
      const LAYERS = ${JSON.stringify(LAYERS)};
      const want = ${JSON.stringify(MODES)}.split(',');
      const modes = [['todas', null]];
      for (const L of LAYERS) modes.push(['so ' + L, Object.fromEntries(LAYERS.map(x => [x, x === L]))]);
      for (const L of LAYERS) modes.push(['sem ' + L, Object.fromEntries(LAYERS.map(x => [x, x !== L]))]);
      const cells = [];
      for (const [label, gate] of modes) {
        if (!want.includes(label)) continue;
        globalThis.__hl = gate ? { ...gate, sideLight: gate.side } : null;
        cells.push({ label, cv: I.renderFrame(rec, { dir: ${dir}, anim: 'idle', frame: 0, height: ${H}, expr: 'neutral' }) });
      }
      globalThis.__hl = null;
      const topOf = cv => { const w = cv.width, h = cv.height; const d = cv.getContext('2d').getImageData(0, 0, w, h).data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) return y; return 0; };
      const y0 = Math.min(...cells.map(c => topOf(c.cv)));
      const k = ${K}, w0 = cells[0].cv.width, h0 = cells[0].cv.height, sx = w0 * 0.3, sw = w0 * 0.4, sh = h0 * 0.2;
      const cw = Math.round(sw * k), chh = Math.round(sh * k), cols = ${process.env.COLS || 6}, rows = Math.ceil(cells.length / cols);
      const sheet = document.createElement('canvas'); sheet.width = cols * cw; sheet.height = rows * (chh + 18);
      const g = sheet.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, sheet.width, sheet.height); g.imageSmoothingEnabled = false;
      cells.forEach((c, i) => { const x = (i % cols) * cw, y = Math.floor(i / cols) * (chh + 18); g.drawImage(c.cv, sx, Math.max(0, y0 - 4), sw, sh, x, y + 18, cw, chh); g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(c.label, x + 4, y + 13); });
      return { png: sheet.toDataURL('image/png').split(',')[1], n: cells.length };
    `, 300000);
    if (!r.ok) throw new Error(r.e);
    const f = outDir + '/cab-' + c.name + '-d' + dir + '.png';
    writeFileSync(f, Buffer.from(r.r.png, 'base64'));
    out[c.name + '-d' + dir] = f;
  }
  return { pass: true, out };
};
