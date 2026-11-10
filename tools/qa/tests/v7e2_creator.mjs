// V7 pacote E2 (item 46) — criador de personagem: seletor "Estilo do desenho" (Anime/Toon padrão × Clássico), cabelos e
// barbas novos na interface, prévia pintando sem erro nos dois estilos; receita antiga (sem style.art) abre como toon.
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const ev = async (code, t = 60000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  out.legacy = await ev(`const C = window.vtt.characters; const r = C.normalize({ v: 2, base: 'masc', hair: { style: 'messy' }, style: { light: 'warm', outline: 0.5 } }); return { art: r.style.art, light: r.style.light };`);
  await ev(`window.vtt.openCharacterCreator({}); await new Promise(r => setTimeout(r, 1500)); document.querySelector('button.tab[title="Corpo"]')?.click(); await new Promise(r => setTimeout(r, 800)); return 1;`);
  out.ui = await ev(`
    const lab = [...document.querySelectorAll('.tab-pane.active')].some(p => p.textContent.includes('Estilo do desenho'));
    const chips = [...document.querySelectorAll('button.chip')];
    const toon = chips.find(b => b.textContent.trim() === 'Anime / Toon'), classic = chips.find(b => b.textContent.trim() === 'Clássico (pintado)');
    return { field: !!lab, toonActive: !!toon?.classList.contains('active'), hasClassic: !!classic };`);
  await page.screenshot({ path: `${outDir}/e2c-criador-toon.png` });
  out.classic = await ev(`
    const classic = [...document.querySelectorAll('button.chip')].find(b => b.textContent.trim() === 'Clássico (pintado)');
    classic.click(); await new Promise(r => setTimeout(r, 1200));
    return [...document.querySelectorAll('button.chip')].find(b => b.textContent.trim() === 'Clássico (pintado)')?.classList.contains('active');`);
  await page.screenshot({ path: `${outDir}/e2c-criador-classico.png` });
  out.hair = await ev(`
    document.querySelector('button.tab[title="Cabelo"]')?.click(); await new Promise(r => setTimeout(r, 800));
    const t = document.body.textContent; return { sideSwept: t.includes('Médio liso com franja de lado'), balding: t.includes('Calvície (coroa careca)'), stubbleLight: t.includes('Por fazer (leve)'), handlebar: t.includes('Bigode guidão') };`);
  await page.screenshot({ path: `${outDir}/e2c-criador-cabelo.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 6);
  out.pass = out.legacy.art === 'toon' && out.ui.field && out.ui.toonActive && out.ui.hasClassic && out.classic === true && Object.values(out.hair).every(Boolean) && !out.errors.length;
  return out;
};
