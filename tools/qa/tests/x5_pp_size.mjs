// V8 P-PIPE (4.1a) — tamanho aparente e posição dos pés MEDIDOS em pixels pintados (não pela geometria): para humano padrão/m/f em parado e andando,
// direções 0 e 2, pinta com o quadro antigo (PP.frame e PP.cel desligados, H=512) e com o novo (auto + cel), acha as linhas opacas do topo da cabeça e dos pés e converte
// para unidades do mundo pela altura do plano do token em cada modo (antigo: 1,25 un.; novo: 1,25·u/1,25 = u, pés a g acima da base do plano). Passa se a altura aparente muda ≤ 3%
// e os pés ficam a ≤ 0,03 un. de corpo do mesmo ponto.
import { mainEval } from '../lib.mjs';
import { PAGE_LIB } from './x5_pp_lib.mjs';
export default async ({ page, base }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, PAGE_LIB + `
    const FM = await import('/js/characters/framing.js');
    const H = 512, rows = [];
    const measure = (rec, anim, d, on) => {
      FM.PP.frame = on; FM.PP.cel = on;
      const P = PT.prepare(rec); const sp = FM.frameSpec(P, anim); const W = Math.round(H * sp.aspect);
      const cv = U.makeCanvas(W, H); const g = cv.getContext('2d', { willReadFrequently: true });
      PT.paintFrame(g, P, { theta: DIR_THETA[d], anim, frame: 0, W, H, detail: 1, auto: true, shadow: false });
      const px = g.getImageData(0, 0, W, H).data; let top = -1, bot = -1;
      for (let y = 0; y < H && top < 0; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 40) { top = y; break; }
      for (let y = H - 1; y >= 0 && bot < 0; y--) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 40) { bot = y; break; }
      const planeH = on ? sp.u : 1.25;        // altura do plano do token em unidades do corpo (corpo = 1)
      const baseY = on ? -sp.g : -0.025;      // y (mundo) da base do plano: a folga do quadro fica sob o chão
      const yTop = baseY + (H - top) / H * planeH, yBot = baseY + (H - 1 - bot) / H * planeH;
      return { spec: sp.key, top: +yTop.toFixed(4), feet: +yBot.toFixed(4), h: +(yTop - yBot).toFixed(4) };
    };
    for (const n of ['hd', 'hm', 'hf']) for (const anim of ['idle', 'walk']) for (const d of [0, 2]) {
      const rec = mkRec(n); const a = measure(rec, anim, d, false), b = measure(rec, anim, d, true);
      rows.push({ n, anim, d, old: a, nu: b, dH: +((b.h / a.h - 1) * 100).toFixed(2), dFeet: +(b.feet - a.feet).toFixed(4), dTop: +(b.top - a.top).toFixed(4) });
    }
    FM.PP.frame = true; FM.PP.cel = true;
    return rows;`, 300000);
  if (!r.ok) throw new Error(r.e);
  const rows = r.r; for (const x of rows) console.log(x.n, x.anim, 'd' + x.d, 'altura antes', x.old.h, 'depois', x.nu.h, x.dH + '%', 'pés Δ', x.dFeet, 'topo Δ', x.dTop, x.nu.spec);
  const worst = Math.max(...rows.map(x => Math.abs(x.dH))), worstF = Math.max(...rows.map(x => Math.abs(x.dFeet)));
  return { pass: worst <= 3 && worstF <= 0.03, worstHeightPct: worst, worstFeet: worstF, rows };
};
