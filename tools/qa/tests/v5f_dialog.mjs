// V5 pacote F — itens 46 e 6 pela interface da aba 🏗️ Construir:
//  - gerar uma vila com "🌾 Grama: Densa" e altura 0,8 m → o terreno sai com a grama escolhida;
//  - "🌾 Grama desta cena": o slider Quantidade muda a grama do mapa já gerado; "✂️ Cortar grama" abre o pincel;
//  - gerar uma floresta NA CENA ATUAL ao lado da vila: o terreno existente é ampliado e recebe a trilha da floresta.
import { mainEval, joinAsGM } from '../lib.mjs';
import { F_HELPERS } from './v5f_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, F_HELPERS);
  const out = {};
  out.open = (await mainEval(page, `
    const btn = [...document.querySelectorAll('.sidebar button, .sidebar [role=tab]')].find(b => /Construir/.test(b.title || b.textContent || ''));
    btn?.click();
    await new Promise(r => setTimeout(r, 800));
    return { found: !!btn, cards: document.querySelectorAll('.gen-card').length };`)).r;
  out.gen = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    const fire = (el, ev) => el.dispatchEvent(new Event(ev, { bubbles: true }));
    [...document.querySelectorAll('.gen-card')].find(c => /Vila/.test(c.textContent))?.click();
    await f.sleep(300);
    const sels = [...document.querySelectorAll('select')];
    const grassSel = sels.find(s => [...s.options].some(o => o.value === 'dense'));
    grassSel.value = 'dense'; fire(grassSel, 'change');
    const hRange = grassSel.closest('.gen-grid').querySelector('input[type=range]');
    hRange.value = '0.8'; fire(hRange, 'input'); fire(hRange, 'change');
    const sizeSel = sels.find(s => [...s.options].some(o => o.value === 'large') && [...s.options].some(o => o.value === 'small'));
    sizeSel.value = 'small'; fire(sizeSel, 'change');
    const dest = sels.find(s => [...s.options].some(o => o.value === 'here'));
    dest.value = 'here'; fire(dest, 'change');
    await f.sleep(400);
    [...document.querySelectorAll('button')].find(b => /✨ Gerar/.test(b.textContent)).click();
    for (let i = 0; i < 200 && !Object.values(st.scene.entities).some(e => e.kind === 'terrain'); i++) await f.sleep(100);
    await f.sleep(6000);
    const t = Object.values(st.scene.entities).find(e => e.kind === 'terrain');
    return { grass: t?.grass, size: t?.size };`, 180000)).r;
  out.scene = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    const sec = [...document.querySelectorAll('.lp-section')].find(s => /Grama desta cena/.test(s.textContent));
    const box = sec?.parentElement;
    const r = box?.querySelector('input[type=range]');
    if (r) { r.value = '40'; r.dispatchEvent(new Event('input', { bubbles: true })); }
    await f.sleep(1200);
    const t = Object.values(st.scene.entities).find(e => e.kind === 'terrain');
    const cut = [...(box?.querySelectorAll('button') || [])].find(b => /Cortar grama/.test(b.textContent));
    cut?.click();
    await f.sleep(400);
    return { hasSection: !!sec, density: t?.grass?.density, tool: f.app.interaction.tool, mode: f.app.terrain?.tool?.modeId };`, 60000)).r;
  await page.screenshot({ path: `${outDir}/v5f_dialog_grass.png` });
  out.merge = (await mainEval(page, `
    const f = window.__f, st = f.app.store;
    f.app.interaction.setTool('select');
    const v = f.app.scenes.viewsOf('terrain')[0];
    const before = { size: v.size, minX: v.minX };
    // floresta ao lado (alvo da câmera em x = +70)
    f.cam(70, 60, 60, 70, 0, 0);
    await f.sleep(500);
    const fire = (el, ev) => el.dispatchEvent(new Event(ev, { bubbles: true }));
    [...document.querySelectorAll('.gen-card')].find(c => /Floresta/.test(c.textContent))?.click();
    await f.sleep(400);
    const prev = f.app.store.scene && Object.keys(st.scene.entities).length;
    [...document.querySelectorAll('button')].find(b => /✨ Gerar/.test(b.textContent)).click();
    for (let i = 0; i < 300 && Object.keys(st.scene.entities).length < prev + 40; i++) await f.sleep(100);
    await f.sleep(4000);
    const terrains = Object.values(st.scene.entities).filter(e => e.kind === 'terrain').length;
    // a trilha da floresta (terra) aparece no terreno ampliado
    let dirt = 0, n = 0;
    for (let x = 50; x <= 90; x += 0.5) for (let z = -30; z <= 30; z += 0.5) { const s = v.surfaceTypeAt(x, z); if (s) { n++; if (s === 'dirt') dirt++; } }
    f.cam(35, 120, 90, 35, 0, 0);
    await f.sleep(3000); await f.frames(20);
    return { before, after: { size: v.size, minX: v.minX, maxX: v.minX + v.size }, terrains, dirt, n };`, 240000)).r;
  await page.screenshot({ path: `${outDir}/v5f_dialog_merge.png` });
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !!(out.open?.found && out.gen?.grass?.density >= 19 && Math.abs((out.gen.grass.height ?? 0) - 0.8) < 1e-6
    && out.scene?.hasSection && out.scene.density === 40 && out.scene.tool === 'terrain' && out.scene.mode === 'cut'
    && out.merge?.terrains === 1 && out.merge.after.maxX >= 90 && out.merge.dirt > 30 && !out.errors.length);
  return out;
};
