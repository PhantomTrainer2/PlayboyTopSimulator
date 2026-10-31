// V5 pacote I — pedido 90 pela interface do mestre (qualidade ULTRA, como o mestre joga): aba "📚 Livros",
// "➕ Livro" → título, nº de páginas, texto, aviso de texto que não cabe, salvar, prévia 3D; "➕ Nova nota" papel
// amassado; "⬇️ Pôr no mapa" (livro fechado deitado no chão). Prints: v5i-editor-*.png
import { mainEval, joinAsGM } from '../lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  await joinAsGM(page, base);
  const out = {};
  const gm = async code => { const x = await mainEval(page, `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); const setVal = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }; ${code}`, 90000); return x.ok ? x.r : { err: x.e }; };

  out.ultra = await gm(`
    const { QUALITY_PRESETS } = await import('/js/engine/renderer.js');
    app.engine.applyGraphics({ ...QUALITY_PRESETS.ultra });
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    await st.createEntities([...primitiveEntities('pack:bookshelf-modern', [3, 0, -1]), ...primitiveEntities('pack:anvil', [-3, 0, 0])]);
    await wait(1500);
    return Object.keys(QUALITY_PRESETS);`);

  out.editor = await gm(`
    const tab = [...document.querySelectorAll('.sidebar button')].find(b => b.title === 'Livros' || /Livros/.test(b.textContent));
    tab.click(); await wait(500);
    [...document.querySelectorAll('.sidebar button')].find(b => /➕ Livro/.test(b.textContent)).click(); await wait(600);
    const win = document.querySelector('.bk-win .bk-edit');
    const inputs = [...win.querySelectorAll('input[type=text]')];
    setVal(inputs[0], 'Manual do Caçador');
    setVal(inputs[1], 'Mestre Gaspar');
    const count = win.querySelector('input[type=number][max="300"]'); setVal(count, '4'); await wait(300);
    const ta = document.querySelector('.bk-win .bk-text');
    setVal(ta, '# Lobisomens\\nPrata, fogo e paciência. ' + 'Nunca cace sozinho na lua cheia. '.repeat(40)); await wait(500);
    const warn = document.querySelector('.bk-win .bk-warn')?.textContent;
    setVal(document.querySelector('.bk-win .bk-text'), '# Lobisomens\\nPrata, fogo e paciência. Nunca cace sozinho na lua cheia.'); await wait(400);
    const warn2 = document.querySelector('.bk-win .bk-warn')?.textContent;
    [...document.querySelectorAll('.bk-win button')].find(b => b.textContent === '▶').click(); await wait(300);
    setVal(document.querySelector('.bk-win .bk-text'), '## Vampiros\\nAlho ajuda, estaca resolve.'); await wait(300);
    return { warn, warn2, pageLabel: [...document.querySelectorAll('.bk-win b')].map(b => b.textContent).find(t => /Página/.test(t)) };`);
  await page.screenshot({ path: `${outDir}/v5i-editor-window.png` });
  out.saved = await gm(`
    [...document.querySelectorAll('.bk-win button')].find(b => /Salvar/.test(b.textContent)).click(); await wait(1200);
    const b = app.books.list().find(x => x.title === 'Manual do Caçador');
    const full = b && await app.books.get(b.id, { fresh: true });
    return { id: b?.id, pages: full?.pages.length, p2: full?.pages[1]?.text, author: full?.author };`);
  out.preview = await gm(`
    [...document.querySelectorAll('.bk-win button')].find(b => /Prévia/.test(b.textContent)).click(); await wait(2500);
    const ob = app.examine.stage.active.ctl.book; ob.next(); await wait(1300);
    return { open: app.examine.isOpen, label: document.querySelector('.vtt-stage .st-pg')?.textContent };`);
  await page.screenshot({ path: `${outDir}/v5i-editor-preview-ultra.png` });
  await gm(`app.examine.close(); return 1;`);

  // nota: papel amassado
  out.note = await gm(`
    const sel = [...document.querySelectorAll('.sidebar select')].find(s => /Nova nota/.test(s.textContent));
    setVal(sel, 'crumpled'); await wait(600);
    const wins = [...document.querySelectorAll('.bk-win .bk-edit')]; const win = wins[wins.length - 1];
    setVal(win.querySelector('input[type=text]'), 'Bilhete amassado');
    setVal(win.querySelector('.bk-text'), 'Eles sabem quem você é.\\nFuja antes do amanhecer.\\n\\n— um amigo'); await wait(300);
    [...win.parentElement.querySelectorAll('button')].find(b => /Salvar/.test(b.textContent)).click(); await wait(900);
    [...win.parentElement.querySelectorAll('button')].find(b => /Prévia/.test(b.textContent)).click(); await wait(2600);
    return { open: app.examine.isOpen, saved: app.books.list().some(b => b.name === 'Bilhete amassado' && b.style === 'crumpled') };`);
  await page.screenshot({ path: `${outDir}/v5i-editor-crumpled.png` });
  await gm(`app.examine.close(); return 1;`);

  // pôr o livro no mapa (centro da tela) e olhar de perto
  out.map = await gm(`
    const b = app.books.list().find(x => x.title === 'Manual do Caçador');
    app.cameras.focusOn?.([0, 0, 0]); await wait(600);
    const r = await app.books.spawn(b.id, [0, 0, 0]); await wait(2500);
    const e = st.entity(r.entityId);
    const v = app.scenes.view(r.entityId);
    return { primitive: e?.primitive, built: !!v?.content, name: e?.name };`);
  await gm(`for (const w of [...document.querySelectorAll('.window .win-close, .window button[title="Fechar"]')]) w.click(); app.cameras.flyTo([0.55, 0.75, 0.7], [0, 0.05, 0], 0.1); await wait(1500); return document.querySelectorAll('.window').length;`);
  await page.screenshot({ path: `${outDir}/v5i-editor-onmap.png` });

  // item "genérico" (achado num móvel) vira livro de verdade: 📝 Escrever este livro
  out.convert = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const r = await st.createEntities([createEntity('token', { name: 'Baú-teste', position: [-1, 0, 1] })]); await wait(500);
    const tok = r.ids[0];
    await app.inventory.add(tok, { kind: 'generic', name: 'Diário velho', icon: '📓' }); await wait(400);
    await app.inventory.open(tok); await wait(600);
    [...document.querySelectorAll('.inv-slot.filled')].find(c => c.title.startsWith('Diário velho')).click(); await wait(300);
    const btn = [...document.querySelectorAll('.inv-details button')].find(b => /Escrever este livro/.test(b.textContent));
    if (!btn) return 'sem botão';
    btn.click(); await wait(1500);
    const it = app.inventory.get(tok).items.find(i => i.name === 'Diário velho');
    return { kind: it?.kind, bookId: it?.data?.bookId, editor: [...document.querySelectorAll('.bk-win .window-title, .bk-win .win-title')].map(t => t.textContent).join('|') || document.querySelectorAll('.bk-win').length };`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 20);
  out.pass = !!(/passou do tamanho/.test(out.editor?.warn || '') && !out.editor.warn2 && out.saved?.pages === 4 && /Vampiros/.test(out.saved.p2 || '') && out.saved.author === 'Mestre Gaspar'
    && out.preview?.open && /Página/.test(out.preview.label || '') && out.note?.open && out.note.saved && out.map?.primitive === 'vtt:book' && out.map.built && out.convert?.kind === 'book' && !!out.convert.bookId && !out.errors.length);
  return out;
};
