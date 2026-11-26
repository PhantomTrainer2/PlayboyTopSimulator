// W3 (boca a tamanho de token): captura antes/depois da boca fv 3 + métrica de contraste.
// Para cada combinação (mouth thin/full/grin × pele clara/escura × altura 128/256/448):
//  - hash dos pixels (448 px não pode mudar entre antes e depois);
//  - contraste WCAG entre a boca e a pele ao redor: a boca é a região que muda quando a boca é desenhada/não desenhada
//    (mesma cena, portão globalThis.__noMouth); a pele é o anel de 4 px em volta dessa região.
// TAG=antes serve headV3.js com o ramo novo desligado (lowMouth = false: é o código de antes). TAG=depois usa o arquivo atual.
// Saída: <outDir>/boca-<TAG>.json e boca-<TAG>.png. node run.mjs http://localhost:3881 tests/w3_boca_captura.mjs out/w3_boca
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

const TAG = process.env.TAG || 'antes';

export default async ({ page, base, outDir }) => {
  await page.route('**/js/characters/paint/headV3.js*', async route => {
    const resp = await route.fetch();
    let body = (await resp.text()).split('\r\n').join('\n'); // o arquivo usa CRLF; as assinaturas abaixo usam LF
    const sig = [
      'const lowMouth = S.toon && f.fv === 3 && !(S.detail > 0);',
      '  if (lowMouth) {\n    if (pL.vis > 0.15 || pR.vis > 0.15) {',
      '  } else if (pL.vis > 0.15 || pR.vis > 0.15) {\n    ctx.fillStyle = lipCol;',
    ];
    for (const s of sig) if (!body.includes(s)) throw new Error('assinatura não encontrada: ' + s.slice(0, 60));
    body = body.replace(sig[0], TAG === 'antes' ? 'const lowMouth = false;' : sig[0])
      .replace(sig[1], '  if (globalThis.__noMouth) {} else if (lowMouth) {\n    if (pL.vis > 0.15 || pR.vis > 0.15) {')
      .replace(sig[2], '  } else if (!globalThis.__noMouth && (pL.vis > 0.15 || pR.vis > 0.15)) {\n    ctx.fillStyle = lipCol;');
    await route.fulfill({ response: resp, body, contentType: 'application/javascript' });
  });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js');
    const I = await import('/js/characters/index.js');
    const MOUTHS = ['thin', 'full', 'grin'], SKINS = { clara: '#f1c7a5', escura: '#5a3524' }, HS = [128, 256, 448];
    const fnv = d => { let h = 2166136261 >>> 0; for (let i = 0; i < d.length; i += 3) { h ^= d[i]; h = Math.imul(h, 16777619) >>> 0; } return h; };
    const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const L = (d, i) => 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
    const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const hashes = {}, stats = {}, cells = [];
    for (const m of MOUTHS) for (const [sk, col] of Object.entries(SKINS)) for (const H of HS) {
      const rec = C.faceWithPreset(C.randomRecipe(555, { face: 3 }), null, 555, 3);
      rec.base = 'masc'; rec.face.mouth = m; rec.body.skin = col; rec.hair.style = 'short';
      globalThis.__noMouth = false;
      const cv = I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: H, expr: 'neutral' });
      globalThis.__noMouth = true;
      const cn = I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: H, expr: 'neutral' });
      globalThis.__noMouth = false;
      const W = cv.width, Hh = cv.height, A = cv.getContext('2d').getImageData(0, 0, W, Hh).data, B = cn.getContext('2d').getImageData(0, 0, W, Hh).data;
      const key = m + '|' + sk + '|' + H;
      hashes[key] = fnv(A);
      let x0 = W, x1 = -1, y0 = Hh, y1 = -1, n = 0; const mask = new Uint8Array(W * Hh);
      for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (A[i] !== B[i] || A[i + 1] !== B[i + 1] || A[i + 2] !== B[i + 2] || A[i + 3] !== B[i + 3]) { mask[y * W + x] = 1; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      let cM = 0, cS = 0, nM = 0, nS = 0, cM2 = 0;
      if (n) {
        for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) if (mask[y * W + x]) { cM += L(A, (y * W + x) * 4); nM++; }
        const ex = 4;
        for (let y = Math.max(0, y0 - ex); y <= Math.min(Hh - 1, y1 + ex); y++) for (let x = Math.max(0, x0 - ex); x <= Math.min(W - 1, x1 + ex); x++) if (!mask[y * W + x]) { cS += L(B, (y * W + x) * 4); nS++; }
      }
      const lM = nM ? cM / nM : 0, lS = nS ? cS / nS : 0;
      stats[key] = { pxBoca: n, bw: n ? x1 - x0 + 1 : 0, bh: n ? y1 - y0 + 1 : 0, lumBoca: +lM.toFixed(3), lumPele: +lS.toFixed(3), contraste: n ? +ratio(lM, lS).toFixed(2) : 0, W, H: Hh };
      cells.push({ key, png: cv.toDataURL('image/png').split(',')[1] });
    }
    return { hashes, stats, cells };
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const { hashes, stats, cells } = r.r;
  writeFileSync(outDir + '/boca-' + TAG + '.json', JSON.stringify({ hashes, stats }, null, 1));
  // folha de conferência (6 colunas, altura 256 por célula)
  const sheet = await mainEval(page, `
    const cells = ${JSON.stringify(cells)};
    const imgs = []; for (const c of cells) { const img = new Image(); await new Promise(res => { img.onload = res; img.src = 'data:image/png;base64,' + c.png; }); imgs.push({ key: c.key, img }); }
    const cellH = 256, cols = 6, rowsN = Math.ceil(imgs.length / cols);
    const cw = Math.max(...imgs.map(x => Math.round(cellH * x.img.width / x.img.height)));
    const out = document.createElement('canvas'); out.width = cols * (cw + 6); out.height = rowsN * (cellH + 22);
    const g = out.getContext('2d'); g.fillStyle = '#3b3750'; g.fillRect(0, 0, out.width, out.height);
    imgs.forEach((x, i) => { const cx = (i % cols) * (cw + 6), cy = Math.floor(i / cols) * (cellH + 22); g.drawImage(x.img, cx, cy + 20, Math.round(cellH * x.img.width / x.img.height), cellH); g.fillStyle = '#fff'; g.font = '13px sans-serif'; g.fillText(x.key, cx + 4, cy + 14); });
    return out.toDataURL('image/png').split(',')[1];
  `, 300000);
  if (!sheet.ok) throw new Error(sheet.e);
  writeFileSync(outDir + '/boca-' + TAG + '.png', Buffer.from(sheet.r, 'base64'));
  return { pass: true, tag: TAG, stats };
};
