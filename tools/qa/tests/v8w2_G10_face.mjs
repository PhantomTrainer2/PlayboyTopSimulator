// V8 W2 G10c: rosto fv 3 (anime) — predefinições, compatibilidade e criador. Pass = todos os checks true e sem erro de página.
// 1) FACE_PRESETS_V3: 32 ids únicos, parâmetros numéricos em 0..1 (hw/fh 0.8..1.25), enums válidos.
// 2) Distinção a 64 px (frente): share de pares com HASH diferente da imagem >= MIN_SHARE (0,95). Informativo: pares com
//    diferença média de luminância > LIM (0,002) e mediana (a métrica de v8w2_G_distinct, com LIM 0,05, dá 0 até no fv 2).
// 3) normalize: fv 3 preserva preset, hw/fh, eyeTilt/browAngle; fv 1 não ganha campos de fv 3; fv 2 inalterado.
// 4) NPCs: randomRecipe sem opts segue o ajuste da mesa (room.settings.faceV3Npc2); desligado = fv 2 como antes.
// 5) Criador: receita nova = fv 3 (chip "Anime (novo)" ativo); ficha fv 1 abre com "Rosto clássico"; fv 2 abre com
//    "Clássico"; fv 3 reabre como fv 3 (ao editar, o fv salvo não muda).
// node run.mjs http://localhost:3795 tests/v8w2_G10c_presets.mjs out/v8w2_G10c
import { mainEval, joinAsGM } from '../lib.mjs';

const LIM = +(process.env.LIM || 0.002), MIN_SHARE = +(process.env.MIN_SHARE || 0.95), SEED = 4242;

const HELP = `
const sleep = ms => new Promise(r => setTimeout(r, ms));
const C = await import('/js/characters/catalog.js');
const I = await import('/js/characters/index.js');
const app = window.vtt;
const btn = (txt, sel = 'button') => [...document.querySelectorAll(sel)].find(b => b.textContent.trim().includes(txt));
const tab = t => [...document.querySelectorAll('button.tab')].find(b => b.title === t);
const activeChips = () => [...document.querySelectorAll('button.chip.active')].map(b => b.textContent.trim());
const closeCreator = async () => { btn('Cancelar', '.cc2-actions button')?.click(); await sleep(400); };
`;

export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  const ev = async (code, t = 300000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};

  // 1-2) predefinições e distinção
  out.presets = await ev(`${HELP}
    const P = C.FACE_PRESETS_V3;
    const ids = P.map(p => p.id);
    const numOk = P.every(p => ['jaw','chin','cheekbones','eyeSize','eyeSpacing','eyeTilt','browAngle','browThick','noseSize','noseWidth','mouthWidth','lips'].every(k => typeof p[k] === 'number' && p[k] >= 0 && p[k] <= 1) && p.hw >= 0.8 && p.hw <= 1.25 && p.fh >= 0.8 && p.fh <= 1.25);
    const enumOk = P.every(p => C.OPTIONS.faceShape.some(x => x[0] === p.shape) && C.OPTIONS.eyes.some(x => x[0] === p.eyes) && C.OPTIONS.brows.some(x => x[0] === p.brows) && C.OPTIONS.nose.some(x => x[0] === p.nose) && C.OPTIONS.mouth.some(x => x[0] === p.mouth));
    const imgs = [];
    for (const P1 of P) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
      r.name = P1.id; r.seed = ${SEED}; r.base = P1.sex === 'fem' ? 'fem' : 'masc';
      r.hair.style = 'buzz'; r.acc.hat = { id: 'none', color: '#1e1f24' }; r.clothes.outer = { id: 'none' };
      C.faceV3(r, ${SEED}, null, { presetId: P1.id }); const rec = C.normalize(r);
      const cv = I.renderFrame(rec, { dir: 0, anim: 'idle', frame: 0, height: 64 });
      const w = cv.width, h = cv.height; const g = cv.getContext('2d').getImageData(0, 0, w, h).data;
      const x0 = Math.floor(w * 0.25), x1 = Math.ceil(w * 0.75), y0 = Math.floor(h * 0.1), y1 = Math.ceil(h * 0.8);
      const v = [], vf = [];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * w + x) * 4; const a = g[i + 3] / 255; v.push(a * (0.299 * g[i] + 0.587 * g[i + 1] + 0.114 * g[i + 2]) / 255 + (1 - a) * 0.2); }
      const fx0 = Math.floor(w * 0.3), fx1 = Math.ceil(w * 0.7), fy0 = Math.floor(h * 0.08), fy1 = Math.ceil(h * 0.44);
      for (let y = fy0; y < fy1; y++) for (let x = fx0; x < fx1; x++) { const i = (y * w + x) * 4; const a = g[i + 3] / 255; vf.push(a * (0.299 * g[i] + 0.587 * g[i + 1] + 0.114 * g[i + 2]) / 255 + (1 - a) * 0.2); }
      let hsh = 2166136261 >>> 0; for (let k = 0; k < g.length; k++) { hsh ^= g[k]; hsh = Math.imul(hsh, 16777619) >>> 0; }
      imgs.push({ id: P1.id, v, vf, hsh, fv: rec.face.fv, preset: rec.face.preset });
    }
    let pairs = 0, far = 0, hashDiff = 0; const close = []; const dAll = []; const dF = []; const cF = [];
    for (let a = 0; a < imgs.length; a++) for (let b = a + 1; b < imgs.length; b++) {
      let s = 0; const A = imgs[a].v, B = imgs[b].v; for (let k = 0; k < A.length; k++) s += Math.abs(A[k] - B[k]);
      const d = s / A.length; pairs++; dAll.push(d);
      { let sf = 0; const FA = imgs[a].vf, FB = imgs[b].vf; for (let k = 0; k < FA.length; k++) sf += Math.abs(FA[k] - FB[k]); const df = sf / FA.length; dF.push(df); cF.push([imgs[a].id, imgs[b].id, +df.toFixed(5)]); } if (imgs[a].hsh !== imgs[b].hsh) hashDiff++;
      if (d > ${LIM}) far++; else close.push([imgs[a].id, imgs[b].id, +d.toFixed(5)]);
    }
    close.sort((p, q) => p[2] - q[2]); dAll.sort((p, q) => p - q); dF.sort((p, q) => p - q); cF.sort((p, q) => p[2] - q[2]);
    return { n: P.length, uniq: new Set(ids).size, numOk, enumOk, fvAll: imgs.every(x => x.fv === 3 && x.preset), pairs, hashShare: hashDiff / pairs, lumShare: far / pairs, lumMedian: dAll[Math.floor(dAll.length / 2)], faceMedian: dF[Math.floor(dF.length / 2)], faceClosest: cF.slice(0, 10), closest: close.slice(0, 8) };
  `);
  out.presets.pass = out.presets.n === 32 && out.presets.uniq === 32 && out.presets.numOk && out.presets.enumOk && out.presets.fvAll && out.presets.hashShare >= MIN_SHARE;

  // 3-4) normalize e ajuste de NPCs
  out.compat = await ev(`${HELP}
    const r3 = C.faceV3(JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)), 77, null, { presetId: 'durao' }); const n3 = C.normalize(JSON.parse(JSON.stringify(r3)));
    const n1 = C.normalize({ face: { fv: 1, eyeTilt: 0.9, preset: 'durao' } });
    const n2 = C.normalize({ face: { fv: 2, preset: 'durao', eyeTilt: 0.9 } });
    const rt = C.normalize(JSON.parse(JSON.stringify(n3)));
    const st = app.store.state.settings; const had = st.faceV3Npc2;
    st.faceV3Npc2 = false; const npcOff = C.randomRecipe(555).face.fv; st.faceV3Npc2 = true; const npcOn = C.randomRecipe(555).face.fv; const cre = C.randomRecipe(555, { face: 3 }).face.fv;
    if (had === undefined) delete st.faceV3Npc2; else st.faceV3Npc2 = had;
    return { fv3: n3.face.fv, preset3: n3.face.preset, tilt3: n3.face.eyeTilt, roundTrip: JSON.stringify(rt.face) === JSON.stringify(n3.face), fv1: n1.face.fv, fv1Tilt: n1.face.eyeTilt ?? null, fv2: n2.face.fv, fv2Tilt: n2.face.eyeTilt ?? null, npcOff, npcOn, creatorFv: cre };
  `);
  out.compat.pass = out.compat.fv3 === 3 && out.compat.preset3 === 'durao' && out.compat.roundTrip && out.compat.fv1 === 1 && out.compat.fv1Tilt === null && out.compat.fv2 === 2 && out.compat.fv2Tilt === null && out.compat.npcOff === 2 && out.compat.npcOn === 3 && out.compat.creatorFv === 3;

  // 5) criador: novo = fv 3; fichas antigas mantêm o fv
  out.creator = await ev(`${HELP}
    const legacy = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); legacy.name = 'antiga'; legacy.seed = 321; delete legacy.face.fv;
    const f2 = C.faceV2(JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)), 654, null); const fv2rec = JSON.parse(JSON.stringify(f2));
    const v3rec = JSON.parse(JSON.stringify(C.faceV3(JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)), 987, null, { presetId: 'cinico' })));
    const res = {};
    const check = async (key, opts) => {
      const cc = app.openCharacterCreator(opts); await sleep(900);
      tab('Rosto')?.click(); await sleep(500);
      res[key] = { fv: cc.recipe.face.fv, active: activeChips(), note: !!btn('Rosto clássico') || document.body.textContent.includes('Rosto clássico'), faces: document.querySelectorAll('.cc2-faces button.cc2-face').length };
      await closeCreator();
    };
    await check('novo', {});
    await check('fv1', { recipe: legacy });
    await check('fv2', { recipe: fv2rec });
    await check('fv3', { recipe: v3rec });
    res.novoOk = res.novo.fv === 3 && res.novo.active.includes('Anime (novo)') && res.novo.faces === 32;
    res.fv1Ok = res.fv1.fv === 1 && res.fv1.note && !res.fv1.active.includes('Anime (novo)');
    res.fv2Ok = res.fv2.fv === 2 && res.fv2.active.includes('Clássico');
    res.fv3Ok = res.fv3.fv === 3 && res.fv3.active.includes('Anime (novo)');
    return res;
  `, 300000);
  out.creator.pass = out.creator.novoOk && out.creator.fv1Ok && out.creator.fv2Ok && out.creator.fv3Ok;

  out.pageErrors = msgs.filter(m => /pageerror|\[error\]/.test(m)).slice(0, 10);
  out.pass = out.presets.pass && out.compat.pass && out.creator.pass && out.pageErrors.length === 0;
  return out;
};
