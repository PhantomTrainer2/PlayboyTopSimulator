// Pacote T2 (V5, pedidos 62 e 66) pela interface da aba 🏗️ Construir: cartões "Acampamento de monstros" (Formato =
// tribo) e "Masmorra de enigmas" ("Quantas…" = quais enigmas), gerar a masmorra só com alavancas + estátuas + espelhos
// pelo botão ✨ Gerar, e o acampamento na lista de construções da ferramenta 🏠.
import { joinGMsys, mainEval, T2 } from './v5t2_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v ? true : (info ?? false); };
  await joinGMsys(page, base, 'dnd5e');
  await mainEval(page, T2);
  const open = await mainEval(page, `
    const btn = [...document.querySelectorAll('.sidebar button, .sidebar [role=tab]')].find(b => /Construir/.test(b.title || b.textContent || ''));
    btn?.click(); await __t2.sleep(900);
    const cards = [...document.querySelectorAll('.gen-card')].map(c => c.textContent.trim());
    const houseOpts = [...document.querySelectorAll('select option')].map(o => o.value);
    return { found: !!btn, camp: cards.some(c => /Acampamento de monstros/.test(c)), dungeon: cards.some(c => /Masmorra de enigmas/.test(c)), tool: houseOpts.includes('monster-camp') };`);
  out.open = open.ok ? open.r : open.e;
  ok('cartões novos na aba Construir + acampamento na ferramenta 🏠', open.ok && open.r.camp && open.r.dungeon && open.r.tool, open.r);
  const camp = await mainEval(page, `
    [...document.querySelectorAll('.gen-card')].find(c => /Acampamento de monstros/.test(c.textContent))?.click();
    await __t2.sleep(500);
    const sel = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'goblin'));
    return { tribes: sel ? [...sel.options].map(o => o.textContent) : null };`);
  ok('Formato do acampamento = tribo', camp.ok && camp.r.tribes?.some(t => /Orcs/.test(t)) && camp.r.tribes?.some(t => /Kobolds/.test(t)), camp.r);
  await page.screenshot({ path: `${outDir}/t2_ui_camp_card.png` });
  const gen = await mainEval(page, `
    const st = window.vtt.store;
    const fire = (el, ev) => el.dispatchEvent(new Event(ev, { bubbles: true }));
    [...document.querySelectorAll('.gen-card')].find(c => /Masmorra de enigmas/.test(c.textContent))?.click();
    await __t2.sleep(500);
    const det = [...document.querySelectorAll('details')].find(d => [...d.querySelectorAll('input[type=number]')].some(i => /Alavancas/.test(i.title)));
    if (det) det.open = true;
    const inp = re => [...document.querySelectorAll('input[type=number]')].find(i => re.test(i.title));
    for (const [re, v] of [[/^Alavancas/, '1'], [/^Estátuas/, '1'], [/^Espelhos/, '1']]) { const i = inp(re); if (i) { i.value = v; fire(i, 'change'); } }
    await __t2.sleep(400);
    const dest = [...document.querySelectorAll('select')].find(s => [...s.options].some(o => o.value === 'here'));
    if (dest) { dest.value = 'new'; fire(dest, 'change'); }
    const before = st.viewSceneId;
    [...document.querySelectorAll('button')].find(b => /✨ Gerar/.test(b.textContent)).click();
    for (let i = 0; i < 300 && (st.viewSceneId === before || !Object.values(st.scene?.entities || {}).some(e => e.puzzle)); i++) await __t2.sleep(100);
    await __t2.sleep(3000);
    const kinds = Object.values(st.scene.entities).filter(e => e.kind === 'note' && e.puzzle).map(e => e.puzzle.kind).sort();
    return { det: !!det, kinds, scene: st.scene?.name, n: Object.keys(st.scene.entities).length };`, 180000);
  out.gen = gen.ok ? gen.r : gen.e;
  ok('✨ Gerar com só alavancas + estátuas + espelhos', gen.ok && gen.r.kinds.join() === 'levers,mirrors,statues', gen.r);
  await mainEval(page, `__t2.cam(24, 40, 30, 24, 0, 0); await __t2.sleep(2000); return 1;`);
  await page.screenshot({ path: `${outDir}/t2_ui_dungeon.png` });
  const errs = msgs.filter(m => /pageerror|\[error\]/.test(m));
  out.errors = errs.slice(0, 6);
  out.pass = Object.values(out.checks).every(v => v === true) && !errs.some(m => /pageerror/.test(m));
  return out;
};
