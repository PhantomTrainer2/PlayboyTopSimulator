// V9 (1.3) — custo por quadro em cada LOD (pintar, achar o retângulo pintado, recortar), quanto o recorte economiza e o custo de preparar a receita.
// Na thread principal, sem mais nada rodando (os tempos do worker na cidade são maiores: disputam CPU com a cena). Salva 768 × 1152 lado a lado.
import { joinAsGM } from '../lib.mjs';
import { writeFileSync } from 'node:fs';
import { N_HELPERS, ev, routeProbe } from './y9_npc_lib.mjs';
export default async ({ page, base, outDir }) => {
  await routeProbe(page); await joinAsGM(page, base); await ev(page, N_HELPERS); await page.waitForTimeout(4000);
  const r = await ev(page, `
    const { paintFrame, prepare, solidify } = await import('/js/characters/painter.js'); const { frameSpec } = await import('/js/characters/framing.js'); const C = window.vtt.characters;
    const rec = []; for (let i = 0; i < 8; i++) rec.push(C.normalize(C.randomRecipe(500 + i * 71, {})));
    const J = rec.map(r => JSON.stringify(r)); const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
    const out = { lods: {} };
    { const t = []; for (let i = 0; i < 80; i++) { const j = JSON.stringify({ ...rec[i % 8], seed: 7000 + i }); const t0 = performance.now(); const P = prepare(j); frameSpec(P, 'idle'); t.push(performance.now() - t0); } out.prepararMs = +med(t).toFixed(3); }
    const box = (ctx, W, H) => { const px = new Uint32Array(ctx.getImageData(0, 0, W, H).data.buffer); let y0 = 0, y1 = H - 1, x0 = W, x1 = -1; const em = y => { for (let i = y * W, n = i + W; i < n; i++) if (px[i]) return false; return true; }; while (y0 < H && em(y0)) y0++; if (y0 >= H) return null; while (y1 > y0 && em(y1)) y1--; for (let y = y0; y <= y1; y++) { const r = y * W; for (let x = 0; x < x0; x++) if (px[r + x]) { x0 = x; break; } for (let x = W - 1; x > x1; x--) if (px[r + x]) { x1 = x; break; } } return [x0, y0, x1 - x0 + 1, y1 - y0 + 1]; };
    const cut = new OffscreenCanvas(1, 1), cc = cut.getContext('2d', { willReadFrequently: true });
    for (const H of [128, 256, 448, 768, 1152]) {
      const tp = [], tb = [], tc = [], rt = []; let kb = 0;
      for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 8; i++) for (const an of ['idle', 'walk']) {
        const P = prepare(J[i]), sp = frameSpec(P, an), W = Math.round(H * sp.aspect), cv = new OffscreenCanvas(W, H), ctx = cv.getContext('2d', { willReadFrequently: true });
        const t0 = performance.now(); paintFrame(ctx, P, { theta: (i % 8) * Math.PI / 4, anim: an, frame: 3, expr: 'neutral', W, H, armed: null, noWeapons: true, auto: true, shadow: false }); solidify(ctx, cv); ctx.getImageData(0, 0, 1, 1);
        const t1 = performance.now(); const b = box(ctx, W, H); const t2 = performance.now(); cut.width = b[2]; cut.height = b[3]; cc.drawImage(cv, -b[0], -b[1]); const bm = cut.transferToImageBitmap(); const t3 = performance.now(); bm.close();
        if (pass) { tp.push(t1 - t0); tb.push(t2 - t1); tc.push(t3 - t2); rt.push(b[2] * b[3] / (W * H)); kb += W * H * 4 / 1024 / 16; }
        await new Promise(r => setTimeout(r, 0));
      }
      out.lods[H] = { pintarMs: +med(tp).toFixed(1), caixaMs: +med(tb).toFixed(2), recortarMs: +med(tc).toFixed(2), fracaoPintada: +med(rt).toFixed(2), KB_inteiro: Math.round(kb), KB_recortado: Math.round(kb * med(rt)) };
    }
    { // recortado + recolado = inteiro? (mesmo LOD: idêntico; LOD trocado: diferença máxima por canal)
      const P = prepare(J[1]), H = 768, W = Math.round(H * frameSpec(P, 'walk').aspect), cv = new OffscreenCanvas(W, H), ctx = cv.getContext('2d', { willReadFrequently: true }); paintFrame(ctx, P, { theta: 0.8, anim: 'walk', frame: 5, expr: 'neutral', W, H, armed: null, noWeapons: true, auto: true, shadow: false }); solidify(ctx, cv);
      const b = box(ctx, W, H), pad = [Math.max(0, b[0] - 1), Math.max(0, b[1] - 1)]; b[2] = Math.min(W - pad[0], b[2] + 2); b[3] = Math.min(H - pad[1], b[3] + 2); b[0] = pad[0]; b[1] = pad[1]; cut.width = b[2]; cut.height = b[3]; cc.drawImage(cv, -b[0], -b[1]); const bm = cut.transferToImageBitmap();
      out.recorteIgual = {}; for (const h of [768, 448, 256]) { const w = Math.round(h * W / H), A = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }), B = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }); A.drawImage(cv, 0, 0, w, h); const kx = w / W, ky = h / H; B.drawImage(bm, 0, 0, b[2], b[3], b[0] * kx, b[1] * ky, b[2] * kx, b[3] * ky); const x = A.getImageData(0, 0, w, h).data, y = B.getImageData(0, 0, w, h).data; let mx = 0, n = 0; for (let i = 0; i < x.length; i++) { const d = Math.abs(x[i] - y[i]) * ((i & 3) === 3 ? 1 : x[i | 3] / 255); if (d > mx) mx = d; if (d > 2) n++; } out.recorteIgual[h] = { maxDif: Math.round(mx), canaisAcimaDe2: n }; }
    }
    const P = prepare(J[3]), S = document.createElement('canvas'); S.width = 1800; S.height = 1152; const g = S.getContext('2d'); g.fillStyle = '#8a93a0'; g.fillRect(0, 0, 1800, 1152);
    [768, 1152].forEach((H, k) => { const W = Math.round(H * frameSpec(P, 'idle').aspect), cv = new OffscreenCanvas(W, H), ctx = cv.getContext('2d'); paintFrame(ctx, P, { theta: 0, anim: 'idle', frame: 0, expr: 'neutral', W, H, armed: null, noWeapons: true, auto: true, shadow: false }); solidify(ctx, cv); g.drawImage(cv, k * 900, 0, W * 1152 / H, 1152); });
    out.url = S.toDataURL('image/png'); return out;`, 240000);
  writeFileSync(`${outDir}/bench_768x1152.png`, Buffer.from(r.url.split(',')[1], 'base64')); delete r.url;
  return r;
};
