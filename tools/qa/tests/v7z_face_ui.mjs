// V7 face6 — criador de personagem, aba Rosto (pela interface, no Edge):
// 1) grade de presets com miniaturas (32 sem filtro, miniaturas não vazias); 2) escolher preset grava face.preset e os
// traços dele; 3) slider "Largura da cabeça" muda a prévia; 4) Sortear troca só o rosto (corpo, cabelo, roupa iguais);
// 5) Limpar volta ao automático da semente; 6) Criar token e reabrir preserva preset/altura; 7) ficha antiga (fv 1)
// abre com "Rosto clássico", sem grade, não muda sozinha; "Atualizar rosto" vai para fv 2 e mantém as marcas.
// Pass = todos os checks true e nenhum erro de página.
// node run.mjs http://localhost:3499 tests/v7z_face_ui.mjs out/v7z_face_ui
import { mainEval, joinAsGM } from '../lib.mjs';

const HELP = `
const sleep = ms => new Promise(r => setTimeout(r, ms));
const C = await import('/js/characters/catalog.js');
const app = window.vtt;
const tab = t => [...document.querySelectorAll('button.tab')].find(b => b.title === t);
const btn = (txt, sel = 'button') => [...document.querySelectorAll(sel)].find(b => b.textContent.trim().includes(txt));
const field = lab => [...document.querySelectorAll('.cc2-field')].find(f => f.querySelector('.cc2-label')?.textContent.startsWith(lab));
const setSlider = async (lab, v) => { const s = field(lab).querySelector('input[type=range]'); s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); await sleep(120); };
const stageHash = () => { const c = document.querySelector('.cc2-stage canvas'); return c ? c.toDataURL() : ''; };
const thumbOk = cv => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let mn = 255, mx = 0; for (let i = 0; i < d.length; i += 4) { mn = Math.min(mn, d[i]); mx = Math.max(mx, d[i]); } return mx - mn > 12; };
const closeCreator = async () => { btn('Cancelar', '.cc2-actions button')?.click(); await sleep(400); };
`;

export default async ({ page, base, msgs }) => {
  await joinAsGM(page, base);
  const ev = async (code, t = 120000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  // 1) abrir o criador (receita nova = fv 2), aba Rosto, grade de presets com miniaturas
  out.open = await ev(`${HELP}
    window.__cc = app.openCharacterCreator({});
    await sleep(1500);
    const t0 = performance.now();
    tab('Rosto')?.click();
    let cells = [], cvs = [], nb = 0;
    for (let i = 0; i < 100 && nb < 32; i++) { await sleep(200); cells = [...document.querySelectorAll('.cc2-faces button.cc2-face')]; cvs = cells.map(b => b.querySelector('canvas')); nb = cvs.filter(thumbOk).length; }
    return { fv: window.__cc.recipe.face.fv, cells: cells.length, nonBlank: nb, ms: Math.round(performance.now() - t0) };`);
  // 2) escolher um preset: grava face.preset e os traços do preset
  out.preset = await ev(`${HELP}
    const before = JSON.stringify(window.__cc.recipe.face);
    btn('Cansado', '.cc2-faces button.cc2-face').click(); await sleep(400);
    const f = window.__cc.recipe.face;
    const act = [...document.querySelectorAll('.cc2-faces button.cc2-face.active')].map(b => b.title);
    return { changed: before !== JSON.stringify(f), preset: f.preset, eyes: f.eyes, fv: f.fv, active: act };`);
  // 3) slider de largura: muda a receita e a prévia
  out.slider = await ev(`${HELP}
    const a = stageHash(); await setSlider('Largura da cabeça', 1.2); await sleep(600); const b = stageHash();
    return { previewChanged: a !== b, hw: window.__cc.recipe.face.hw, fh: window.__cc.recipe.face.fh };`);
  // 4) sortear: só o rosto muda
  out.sortear = await ev(`${HELP}
    const keep = r => JSON.stringify({ body: r.body, hair: r.hair, clothes: r.clothes, acc: r.acc, weapons: r.weapons, base: r.base });
    const k0 = keep(window.__cc.recipe); const f0 = JSON.stringify(window.__cc.recipe.face);
    btn('Sortear rosto').click(); await sleep(400);
    const post = window.__cc.recipe;
    return { bodySame: keep(post) === k0, faceChanged: JSON.stringify(post.face) !== f0, fv: post.face.fv, preset: post.face.preset };`);
  // 5) limpar volta ao automático da semente
  out.limpar = await ev(`${HELP}
    const auto = C.faceAuto(JSON.parse(JSON.stringify(window.__cc.recipe)));
    btn('Limpar').click(); await sleep(400);
    const f = window.__cc.recipe.face;
    return { presetAuto: auto.face.preset, presetNow: f.preset, hwAuto: auto.face.hw, hwNow: f.hw };`);
  // 6) criar token com preset + altura, achar o token, reabrir: preserva
  out.save = await ev(`${HELP}
    const nm = document.querySelector('.cc2-left input[type=text]'); nm.value = 'QA Rosto'; nm.dispatchEvent(new Event('input', { bubbles: true }));
    btn('Sortear rosto').click(); await sleep(200);
    await setSlider('Altura do rosto', 1.1);
    const want = JSON.parse(JSON.stringify(window.__cc.recipe.face));
    btn('Criar token', '.cc2-actions button').click();
    await sleep(3500);
    const tok = Object.values(app.store.scene.entities).find(e => e.kind === 'token' && e.name === 'QA Rosto');
    if (!tok) return { found: false };
    const got = tok.media?.recipe?.face || {};
    const res = { found: true, fv: got.fv, preset: got.preset === want.preset, hw: got.hw === want.hw, fh: got.fh === want.fh, wantFh: want.fh };
    app.openCharacterCreator({ tokenId: tok.id }); await sleep(1500);
    tab('Rosto')?.click(); await sleep(800);
    res.reopenActive = [...document.querySelectorAll('.cc2-faces button.cc2-face.active')].map(b => b.title);
    res.reopenFh = field('Altura do rosto')?.querySelector('input[type=range]')?.value;
    await closeCreator();
    return res;`);
  // 7) ficha antiga (fv 1): aviso, sem grade, nada muda sozinho; "Atualizar rosto" -> fv 2 mantendo marcas e semente
  out.legacy = await ev(`${HELP}
    const r1 = JSON.parse(JSON.stringify(C.randomRecipe(555, { era: 'moderno' })));
    r1.face.fv = 1; delete r1.face.preset; delete r1.face.hw; delete r1.face.fh;
    r1.marks = ['scar_cheek', 'mole'];
    const seed = C.normalize(r1).seed;
    window.__cc3 = app.openCharacterCreator({ recipe: C.normalize(r1) }); await sleep(1500);
    tab('Rosto')?.click(); await sleep(800);
    const res = { hasNote: [...document.querySelectorAll('.cc2-note')].some(n => n.textContent.includes('Rosto clássico')) };
    res.fvBefore = window.__cc3.recipe.face.fv;
    res.gridBefore = document.querySelectorAll('.cc2-faces').length;
    res.limparDisabled = !!btn('Limpar')?.disabled;
    btn('Atualizar rosto').click(); await sleep(600);
    res.fvAfter = window.__cc3.recipe.face.fv; res.presetAfter = window.__cc3.recipe.face.preset;
    res.marksKept = window.__cc3.recipe.marks.includes('scar_cheek') && window.__cc3.recipe.marks.includes('mole');
    res.seedKept = window.__cc3.recipe.seed === seed;
    res.gridAfter = document.querySelectorAll('.cc2-faces button.cc2-face').length;
    res.noteGone = ![...document.querySelectorAll('.cc2-note')].some(n => n.textContent.includes('Rosto clássico'));
    await closeCreator();
    return res;`);
  out.pageErrors = msgs.filter(m => m.startsWith('[pageerror]')).slice(0, 5);
  out.checks = {
    grid32: out.open.cells === 32 && out.open.fv === 3, // V8 G10c: receita nova = fv 3 (anime)
    thumbs: out.open.nonBlank >= 30,
    preset: out.preset.changed && out.preset.preset === 'cansado' && out.preset.eyes === 'tired' && out.preset.active.length === 1,
    slider: out.slider.previewChanged && Math.abs(out.slider.hw - 1.2) < 1e-6,
    sortear: out.sortear.bodySame && out.sortear.fv === 3,
    limpar: out.limpar.presetNow === out.limpar.presetAuto && Math.abs(out.limpar.hwNow - out.limpar.hwAuto) < 1e-6,
    saveReopen: out.save.found === true && out.save.fv === 3 && out.save.preset === true && out.save.hw === true && out.save.fh === true && out.save.reopenActive.length === 1 && Math.abs(+out.save.reopenFh - 1.1) < 0.011,
    legacy: out.legacy.hasNote && out.legacy.gridBefore === 0 && out.legacy.fvBefore === 1 && out.legacy.limparDisabled && out.legacy.fvAfter === 2 && out.legacy.marksKept && out.legacy.seedKept && out.legacy.gridAfter === 32 && out.legacy.noteGone,
    noPageErrors: out.pageErrors.length === 0,
  };
  out.pass = Object.values(out.checks).every(Boolean);
  return out;
};
