// V8 P4 (facções 2D): ASSINATURA de canvas — hash de pixels de vários personagens/monstros em 8 direções × animações × 2 quadros.
// Uso: rode antes e depois da mudança (saída em outDir/sig_<tag>.json, tag = env TAG, padrão 'run'); compare com tools/qa/tests/x6_p4_sigcmp.mjs.
// Os presets das facções entram SEM `frame` e com o corpo antigo (zangão = rastejante): têm de continuar idênticos (prova do contrato).
// Env: H (altura do quadro, 192), ANIMS (lista), TAG.
import { mainEval } from '../lib.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const DR = await import('/js/dnd/races.js'); const LK = await import('/js/dnd/look.js'); const AN = await import('/js/characters/anims.js');
    const HS = await import('/js/horror/spec.js'); const WC = await import('/js/build/warCreatures.js');
    const H = ${+(process.env.H || 192)}, FP = 2;
    const names = ${JSON.stringify(process.env.ANIMS || '')} ? ${JSON.stringify(process.env.ANIMS || '')}.split(',') : ['idle','walk','run','attack','death','hurt','shoot','hx_twitch','hx_sway','hx_broken','hx_heavy','hx_frenzy','hx_crawl','hx_crawl_idle','hx_run4','hx_spiderwalk','hx_spider','hx_spider_run','hx_spider_idle','hx_scream','hx_lunge','hx_smash','hx_slither','hx_mass','hx_float','hx_headspin','hx_spasm'];
    const recipes = {};
    recipes.default = Object.assign(JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)), { seed: 77, name: 'd' });
    { let r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.name = 'c'; let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; r = LK.applyRaceLook(r, DR.resolveRace('centauro', null), { rnd }); r.clothes.top = { id: 'tshirt', color: '#7a8fb0' }; recipes.centauro = r; }
    for (const p of HS.PRESETS) recipes['h_' + p.id] = HS.designToRecipe(p.design);
    for (const p of WC.WAR_CREATURE_PRESETS) recipes['w_' + p.id] = WC.warCreatureRecipe(p.design);
    for (const p of WC.FACTION_CREATURE_PRESETS) {
      const d = { ...p.design }; delete d.frame;
      if (p.id === 'enx_zangao') Object.assign(d, { body: 'rastejante', idle: 'rastejar', walk: 'rastejar', run: 'quatro', height: 1.35 });
      recipes['f_' + p.id] = WC.warCreatureRecipe(HS.normalizeDesign(d));
    }
    const fnv = px => { let h = 0x811c9dc5; for (let i = 0; i < px.length; i++) { h ^= px[i]; h = Math.imul(h, 16777619) >>> 0; } return h >>> 0; };
    const out = {}, blk = {}, errs = []; let n = 0; const t0 = performance.now();
    for (const [key, rec] of Object.entries(recipes)) {
      const o = out[key] = {}; const ob = blk[key] = {};
      for (const a of names) {
        let acc = 0x811c9dc5; let ok = true; const bv = [];
        try {
          const D = AN.ANIMS[AN.resolveAnim(a)];
          for (let d = 0; d < 8; d++) for (let f = 0; f < FP; f++) {
            const fr = Math.floor(f * (D.frames / FP));
            const cv = I.renderFrame(rec, { dir: d, anim: a, frame: fr, height: H }); n++;
            const px = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
            { const w = cv.width, h = cv.height, G = 4, b = new Array(G * G).fill(0); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; b[Math.floor(y * G / h) * G + Math.floor(x * G / w)] += px[i] + px[i + 1] + px[i + 2] + px[i + 3]; } bv.push(b); }
            acc = Math.imul(acc ^ fnv(px), 16777619) >>> 0; acc = Math.imul(acc ^ cv.width, 16777619) >>> 0;
          }
        } catch (e) { ok = false; errs.push(key + ' ' + a + ': ' + String(e.stack || e).slice(0, 200)); }
        o[a] = ok ? acc.toString(16) : 'ERR'; ob[a] = bv;
      }
    }
    return { n, ms: Math.round(performance.now() - t0), nErr: errs.length, errs: errs.slice(0, 10), sig: out, blk };
  `, 1800000);
  if (!r.ok) throw new Error(r.e);
  const dir = path.join(outDir, 'x6_p4'); mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `sig_${process.env.TAG || 'run'}.json`);
  writeFileSync(f, JSON.stringify(r.r.sig)); writeFileSync(f.replace('sig_', 'sigb_'), JSON.stringify(r.r.blk));
  console.error('sig salvo em ' + f + ' (' + r.r.n + ' quadros, ' + r.r.ms + ' ms, erros ' + r.r.nErr + ')');
  return { pass: r.r.nErr === 0, n: r.r.n, ms: r.r.ms, nErr: r.r.nErr, errs: r.r.errs, file: f };
};
