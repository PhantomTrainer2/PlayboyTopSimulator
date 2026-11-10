// V7 pacote C2b (item 46) — criador, aba Roupas: peças agrupadas por categoria, escolha de estampa (chips "Estampa")
// e "Cor secundária" aparecendo com a estampa escolhida; a escolha vira o desenho da peça na prévia (sem erro).
import { mainEval, joinAsGM } from '../lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const ev = async (code, t = 60000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const out = {};
  await ev(`window.vtt.openCharacterCreator({}); await new Promise(r => setTimeout(r, 1500)); document.querySelector('button.tab[title="Roupas"]')?.click(); await new Promise(r => setTimeout(r, 800)); return 1;`);
  out.groups = await ev(`
    const heads = [...document.querySelectorAll('.tab-pane.active div')].map(d => d.textContent.trim()).filter(t => ['Estampadas', 'Sociais e ternos', 'Casuais e esportivas', 'Sem peça', 'Medieval'].includes(t));
    return [...new Set(heads)];`);
  // escolhe "Camiseta de bolinhas" (parte de cima) e depois a estampa "Tie-dye"
  out.before = await ev(`
    const chip = [...document.querySelectorAll('button.chip')].find(b => b.textContent.trim() === 'Camiseta de bolinhas');
    chip?.click(); await new Promise(r => setTimeout(r, 900));
    return { hasPattern: [...document.querySelectorAll('.tab-pane.active div')].some(d => d.textContent.trim() === 'Estampa'), chip: !!chip };`);
  await page.screenshot({ path: `${outDir}/c2b-criador-roupas-antes.png` });
  out.after = await ev(`
    const tie = [...document.querySelectorAll('button.chip')].find(b => b.textContent.trim() === 'Tie-dye');
    tie?.click(); await new Promise(r => setTimeout(r, 900));
    const active = [...document.querySelectorAll('button.chip.active')].map(b => b.textContent.trim());
    const sec = [...document.querySelectorAll('.tab-pane.active div')].some(d => d.textContent.trim().startsWith('Cor secundária'));
    return { tieActive: active.includes('Tie-dye'), secondary: sec };`);
  await page.screenshot({ path: `${outDir}/c2b-criador-roupas-depois.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 6);
  out.pass = out.groups.length >= 2 && out.before.chip && out.before.hasPattern && out.after.tieActive && out.after.secondary && !out.errors.length;
  return out;
};
