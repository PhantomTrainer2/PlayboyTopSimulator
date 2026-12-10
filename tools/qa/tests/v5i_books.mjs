// V5 pacote I — pedido 90 (notas e livros do mestre): o mestre cria carta medieval, pergaminho e um livro de 6
// páginas com capa PNG; entrega à jogadora; ela vê na mochila ("📚 Livros e notas"), lê a carta, desenrola o
// pergaminho e folheia o livro com cliques de mouse de verdade (livro aberto que vira a página). Texto com HTML
// aparece como texto (sem XSS). Pelo console a jogadora não cria/edita/entrega livro nem lê o que não tem.
// Largar a nota no chão vira um papel 3D (não um saquinho). Prints: v5i-books-*.png
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const { createEntity } = await import('/js/shared/entities.js'); const wait = ms => new Promise(r => setTimeout(r, ms));`;
  const gm = async code => { const x = await mainEval(page, `${pre} ${code}`, 60000); return x.ok ? x.r : { err: x.e }; };
  const pl = async code => { const x = await mainEval(P.page, `${pre} ${code}`, 60000); return x.ok ? x.r : { err: x.e }; };

  // capa PNG gerada no navegador e enviada para a mesa
  out.setup = await gm(`
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const r = await st.createEntities([createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid] })]);
    const cv = document.createElement('canvas'); cv.width = 300; cv.height = 440;
    const c = cv.getContext('2d'); const g = c.createLinearGradient(0, 0, 300, 440); g.addColorStop(0, '#1d4d2b'); g.addColorStop(1, '#0b1f12'); c.fillStyle = g; c.fillRect(0, 0, 300, 440);
    c.strokeStyle = '#e8c45a'; c.lineWidth = 8; c.strokeRect(16, 16, 268, 408); c.fillStyle = '#e8c45a'; c.font = 'bold 46px Georgia'; c.textAlign = 'center'; c.fillText('HERBÁRIO', 150, 150); c.font = '28px Georgia'; c.fillText('das Terras', 150, 200); c.fillText('Altas', 150, 236);
    c.beginPath(); c.arc(150, 320, 50, 0, 7); c.fill();
    const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    const a = await app.uploadFile(new File([blob], 'capa-herbario.png', { type: 'image/png' }));
    return { tok: r.ids[0], pid, cover: a.url };`);
  const { tok, cover } = out.setup;

  out.create = await gm(`
    const B = app.books;
    const letter = await B.save({ style: 'letter-medieval', title: 'Carta do Barão', pages: [{ text: '# Ao viajante\\nVenha ao castelo antes da lua cheia. Traga o amuleto e não confie no ferreiro.\\n\\n— Barão de Valmor' }], seal: '#7a1020' });
    const scroll = await B.save({ style: 'scroll', title: 'Mapa do Tesouro', pages: [{ text: '# Pergaminho antigo\\nDez passos ao norte do carvalho partido. Cave onde a sombra toca a pedra ao meio-dia. <img src=x onerror="window.__xss=1"><script>window.__xss=2</script>' }] });
    const pages = Array.from({ length: 6 }, (_, i) => ({ text: (i % 2 === 0 ? '# Capítulo ' + (i / 2 + 1) + '\\n' : '') + ['A raiz de mandrágora grita ao ser arrancada; use cera nos ouvidos.', 'A flor-da-lua só abre à meia-noite e cura febres.', 'O cogumelo azul brilha no escuro: é venenoso.', 'Chá de sálvia acalma a tosse.', 'Folhas de urtiga, fervidas, fortalecem o sangue.', 'Fim do herbário. Que os deuses guiem sua colheita.'][i] + '\\n\\n' + 'Nota de margem: colha com a lua minguante. '.repeat(3) }));
    const book = await B.save({ style: 'book', title: 'Herbário das Terras Altas', author: 'Irmã Odila', pages, cover: ${JSON.stringify(cover)}, coverColor: '#1d4d2b' });
    const secret = await B.save({ style: 'notebook', title: 'Diário secreto do mestre', pages: [{ text: 'não é para a jogadora' }] });
    await wait(300);
    for (const id of [letter.id, scroll.id, book.id]) await B.give(id, ${JSON.stringify(tok)});
    await wait(700);
    return { letter: letter.id, scroll: scroll.id, book: book.id, secret: secret.id, inv: st.entity(${JSON.stringify(tok)}).inventory.items.map(i => i.kind + ':' + i.name) };`);
  const ids = out.create;

  // jogadora: inventário mostra os livros com os nomes
  await P.page.waitForTimeout(800);
  out.playerInv = await pl(`
    await inv.open(${JSON.stringify(tok)}); await wait(800);
    const sec = document.querySelector('.inv-books');
    return { section: sec?.querySelector('summary')?.textContent, rows: [...(sec?.querySelectorAll('.bk-line') || [])].map(r => r.textContent), kinds: inv.get(${JSON.stringify(tok)}).items.map(i => i.kind) };`);
  await P.page.screenshot({ path: `${outDir}/v5i-books-inventory.png` });

  // carta (pelo botão 📖 Ler do inventário)
  out.letter = await pl(`
    const btn = [...document.querySelectorAll('.inv-books .bk-line')].find(r => /Carta/.test(r.textContent))?.querySelector('button');
    btn.click(); await wait(2500);
    return { open: app.examine.isOpen, title: document.querySelector('.vtt-stage .st-title')?.textContent };`);
  await P.page.screenshot({ path: `${outDir}/v5i-books-letter.png` });
  // gira a carta arrastando o mouse
  // V8: a tela 'Preparando gráficos…' (engine/progressiveWarm.js, z-index 60) cobre o palco enquanto compila os shaders da cena maior; o mouse só chega ao palco depois que ela some
  await P.page.waitForFunction(() => !document.querySelector('.warm-overlay'), undefined, { timeout: 90000 });
  const vp = await P.page.evaluate(() => { const r = document.querySelector('.vtt-stage').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const cx = vp.x + vp.w / 2, cy = vp.y + vp.h / 2;
  await P.page.mouse.move(cx, cy); await P.page.mouse.down(); for (let i = 1; i <= 10; i++) await P.page.mouse.move(cx + i * 14, cy + i * 3); await P.page.mouse.up();
  await P.page.waitForTimeout(500);
  await P.page.screenshot({ path: `${outDir}/v5i-books-letter-rotated.png` });
  out.letterRot = await pl(`const q = app.examine.stage.pivot.quaternion; return [q.x, q.y, q.z, q.w].map(v => +v.toFixed(3));`);
  await P.page.keyboard.press('Escape');
  await P.page.waitForTimeout(300);

  // pergaminho (desenrola) + texto com HTML fica como texto
  out.scroll = await pl(`
    const it = inv.get(${JSON.stringify(tok)}).items.find(i => i.data?.bookId === ${JSON.stringify(ids.scroll)});
    await inv.use(${JSON.stringify(tok)}, it.id); await wait(500);
    const early = app.examine.stage.active?.object?.children?.[0]?.scale?.y;
    await wait(1600);
    [...document.querySelectorAll('.vtt-stage .st-ui button')].find(b => /Texto/.test(b.textContent)).click(); await wait(300);
    const panel = document.querySelector('.vtt-stage .st-text');
    return { early: +(early || 0).toFixed(2), late: +app.examine.stage.active.object.children[0].scale.y.toFixed(2), panelText: panel?.textContent?.slice(0, 220), imgsInPanel: panel?.querySelectorAll('img,script').length, xss: window.__xss ?? null };`);
  await P.page.screenshot({ path: `${outDir}/v5i-books-scroll.png` });
  await P.page.keyboard.press('Escape');

  // livro: abre e folheia com cliques de verdade (metade direita = próxima)
  out.bookOpen = await pl(`
    const it = inv.get(${JSON.stringify(tok)}).items.find(i => i.data?.bookId === ${JSON.stringify(ids.book)});
    await app.books.readItem(it); await wait(2500);
    return { label: document.querySelector('.vtt-stage .st-pg')?.textContent, title: document.querySelector('.vtt-stage .st-title')?.textContent };`);
  await P.page.screenshot({ path: `${outDir}/v5i-books-cover.png` });
  const clickRight = async () => { await P.page.mouse.click(cx + 120, cy); };
  await clickRight(); await P.page.waitForTimeout(1100);
  await pl(`app.examine.stage.active.ctl.book.speed = 0.15; return 1;`); // câmera lenta só para o print do meio da virada
  await clickRight(); await P.page.waitForTimeout(1500);
  await P.page.screenshot({ path: `${outDir}/v5i-books-turning.png` });
  await pl(`app.examine.stage.active.ctl.book.speed = 1; return 1;`);
  await P.page.waitForTimeout(1300);
  out.spread = await pl(`return document.querySelector('.vtt-stage .st-pg')?.textContent;`);
  await P.page.screenshot({ path: `${outDir}/v5i-books-spread.png` });
  await P.page.keyboard.press('ArrowRight'); await P.page.waitForTimeout(1100);
  await P.page.keyboard.press('ArrowRight'); await P.page.waitForTimeout(1100);
  out.spread2 = await pl(`return document.querySelector('.vtt-stage .st-pg')?.textContent;`);
  await P.page.mouse.click(cx - 120, cy); await P.page.waitForTimeout(1100);
  out.back = await pl(`return document.querySelector('.vtt-stage .st-pg')?.textContent;`);
  out.turnCount = await pl(`const ob = app.examine.stage.active; return { t: null, open: !!ob };`);
  await P.page.keyboard.press('Escape');

  // aba "📚 Livros" da jogadora: o que ela tem, com os nomes
  out.panel = await pl(`
    const b = [...document.querySelectorAll('.sidebar button')].find(b => b.title === 'Livros' || /Livros/.test(b.textContent));
    b?.click(); await wait(700);
    return [...document.querySelectorAll('.bk-list .bk-item b')].map(x => x.textContent);`);
  await P.page.screenshot({ path: `${outDir}/v5i-books-panel.png` });

  // console da jogadora: o servidor recusa
  out.refuse = await pl(`
    const tr = async (t, m) => { try { await s.request(t, m); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };
    return {
      criar: await tr('books.save', { book: { style: 'book', title: 'Livro pirata', pages: [{ text: 'x' }] } }),
      editar: await tr('books.save', { book: { id: ${JSON.stringify(ids.book)}, title: 'Hackeado' } }),
      apagar: await tr('books.delete', { id: ${JSON.stringify(ids.book)} }),
      entregar: await tr('books.give', { id: ${JSON.stringify(ids.secret)}, sceneId: st.viewSceneId, tokenId: ${JSON.stringify(tok)} }),
      lerSecreto: await tr('books.read', { id: ${JSON.stringify(ids.secret)}, sceneId: st.viewSceneId }),
      lerMeu: (await s.request('books.read', { id: ${JSON.stringify(ids.book)}, sceneId: st.viewSceneId })).book.pages.length,
      listaVe: app.books.list().map(b => b.name),
    };`);
  out.titleStill = await gm(`return (await app.books.get(${JSON.stringify(ids.book)}, { fresh: true })).title;`);

  // a jogadora larga a carta no chão: vira papel/carta 3D (não saquinho) e continua lendo de perto
  out.drop = await pl(`
    const it = inv.get(${JSON.stringify(tok)}).items.find(i => i.data?.bookId === ${JSON.stringify(ids.letter)});
    const r = await inv.drop(${JSON.stringify(tok)}, it.id, 1, [0.8, 0, 0.3]); await wait(1500);
    const e = st.entity(r.id);
    const read = await s.request('books.read', { id: ${JSON.stringify(ids.letter)}, sceneId: st.viewSceneId }).then(() => 'lê').catch(e => e.message);
    const lab = app.interactLabelProviders.map(f => { try { return f(e); } catch { return null; } }).find(Boolean);
    return { id: r.id, primitive: e?.primitive, params: e?.params, name: e?.name, read, label: lab };`);
  await gm(`app.cameras.focusOn?.([0.8, 0, 0.3]); await wait(1500); return 1;`);
  await page.screenshot({ path: `${outDir}/v5i-books-dropped.png` });

  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  const R = out.refuse;
  out.pass = !!(out.panel?.length === 3 && out.playerInv?.rows?.length === 3 && /Carta do Barão/.test(out.playerInv.rows.join()) && out.letter?.open && out.letterRot?.some((v, i) => i < 3 && Math.abs(v) > 0.05)
    && out.scroll?.early < out.scroll?.late && out.scroll.late > 0.95 && out.scroll.imgsInPanel === 0 && out.scroll.xss === null && /onerror/.test(out.scroll.panelText || '')
    && out.bookOpen?.label === 'Capa' && /Páginas 2–3/.test(out.spread || '') && /Página 6/.test(out.spread2 || '') && /Páginas 4–5/.test(out.back || '')
    && /ERRO/.test(R?.criar) && /ERRO/.test(R?.editar) && /ERRO/.test(R?.apagar) && /ERRO/.test(R?.entregar) && /ERRO/.test(R?.lerSecreto) && R?.lerMeu === 6 && !R.listaVe.includes('Diário secreto do mestre')
    && out.titleStill === 'Herbário das Terras Altas' && out.drop?.primitive === 'vtt:book' && /^Ler/.test(out.drop.label || '') && out.drop.read === 'lê' && !out.errors.length);
  return out;
};
