// V8 P-PIPE (4.1a/4.1d) — código de página compartilhado pelos testes x5_pp_*: receitas de teste (humano m/f, centauro, Vanguarda, Sucata,
// criatura de horror, monstro do bestiário) e medição da caixa real do conteúdo pintado (em unidades do corpo), usando um canvas GRANDE com a
// mesma escala do quadro padrão (assim nada é cortado e dá para medir o que o quadro cortaria).
export const PAGE_LIB = `
  const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
  const DR = await import('/js/dnd/races.js'); const LK = await import('/js/dnd/look.js'); const AN = await import('/js/characters/anims.js');
  const FR = await import('/js/characters/warFactionRecipe.js'); const PT = await import('/js/characters/painter.js'); const RG = await import('/js/characters/rig.js');
  const U = await import('/js/characters/paint/util.js');
  const DIR_THETA = [0, 45, 90, 135, 180, -135, -90, -45].map(d => d * Math.PI / 180);
  const mkRec = name => {
    let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    if (name === 'hm') { const r = C.randomRecipe(11, { base: 'masc' }); r.name = 'hm'; return C.normalize(r); }
    if (name === 'hf') { const r = C.randomRecipe(12, { base: 'fem' }); r.name = 'hf'; return C.normalize(r); }
    if (name === 'hd') { const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; return C.normalize(r); }
    if (name === 'cent') {
      let r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.name = 'c';
      r = LK.applyRaceLook(r, DR.resolveRace('centauro', null), { rnd }); r.clothes.top = { id: 'tshirt', color: '#7a8fb0' };
      return C.normalize(r);
    }
    const m = /^vg([0-9])([a-z]*)$/.exec(name);
    if (m) { const roles = ['assalto', 'escudeiro', 'martelo', 'plasma', 'capitao']; const ords = FR.VG_ORDERS ? FR.VG_ORDERS : []; return FR.factionUnitRecipe('vanguarda', roles[+m[1]], { order: (ords[0] && ords[0].id) || null, k: 0, seed: 9100 }); }
    if (name === 'sc') return FR.factionUnitRecipe('sucata', 'chefe', { k: 0, seed: 9100 });
    if (name === 'rn') return FR.factionUnitRecipe('renegados', 'profeta', { k: 0, seed: 9100 });
    throw new Error('receita ' + name);
  };
  // caixa real do conteúdo (unidades do corpo): x relativo ao centro do quadro, y acima do chão. band=[y0,y1]: meia-largura só nas linhas dessa faixa de altura
  const bigBox = (rec, dir, anim, frame, K = 100, opts = {}, band = null) => {
    const P = PT.prepare(rec);
    const W = 640, H = 520, oy = H - 0.5 * K, ox = W / 2;
    const cv = U.makeCanvas(W, H); const g = cv.getContext('2d', { willReadFrequently: true });
    PT.paintFrame(g, P, { theta: DIR_THETA[dir], anim, frame, W, H, detail: 0, transform: { k: K, ox, oy }, ...opts });
    const px = g.getImageData(0, 0, W, H).data;
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, b0 = 1e9, b1 = -1e9;
    const by0 = band ? oy - band[1] * K : 0, by1 = band ? oy - band[0] * K : 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (px[(y * W + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (band && y >= by0 && y <= by1) { if (x < b0) b0 = x; if (x > b1) b1 = x; } }
    if (x0 > x1) return null;
    return { xl: (x0 - ox) / K, xr: (x1 + 1 - ox) / K, top: (oy - y0) / K, bot: (oy - (y1 + 1)) / K, bl: b0 > b1 ? 0 : (b0 - ox) / K, br: b0 > b1 ? 0 : (b1 + 1 - ox) / K };
  };
`;
