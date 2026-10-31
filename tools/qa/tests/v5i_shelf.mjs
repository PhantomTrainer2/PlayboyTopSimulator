// V5 pacote I — pedido 68 (estantes de livros) + 69 (devolução no calendário): o mestre importa páginas PNG
// (digitalizadas) para um livro na estante gerada ("Estante antiga"), põe um à venda e outro para alugar. A jogadora
// abre a estante (duplo clique/E), pega o livro livre e lê as páginas PNG, não consegue tirar o livro à venda pelo
// inventário comum, compra (cobra), aluga (cobra + data de devolução no calendário dela), o dia passa e ela devolve
// com atraso (multa). Prints: v5i-shelf-*.png
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket, inv = app.inventory; const { createEntity } = await import('/js/shared/entities.js'); const wait = ms => new Promise(r => setTimeout(r, ms)); const money = id => (st.entity(id)?.inventory?.items || []).filter(i => i.kind === 'money').reduce((t, i) => t + i.qty, 0);`;
  const gm = async code => { const x = await mainEval(page, `${pre} ${code}`, 90000); return x.ok ? x.r : { err: x.e }; };
  const pl = async code => { const x = await mainEval(P.page, `${pre} ${code}`, 90000); return x.ok ? x.r : { err: x.e }; };

  out.setup = await gm(`
    const { primitiveEntities } = await import('/js/ui/objectCatalog.js');
    const { coinItem } = await import('/js/items/values.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const r = await st.createEntities([createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid] }), ...primitiveEntities('pack:bookshelf-old', [1.3, 0, 0])]);
    await wait(600);
    const [tok, shelf] = r.ids;
    await inv.add(tok, coinItem('brl', 200));
    // calendário em data conhecida
    const cal = app.calendar; await cal.setToday(cal.dayOf(2026, 2, 10)); await wait(300);
    // páginas digitalizadas (PNG) feitas no navegador
    const pages = [];
    for (let i = 1; i <= 3; i++) {
      const cv = document.createElement('canvas'); cv.width = 600; cv.height = 880; const c = cv.getContext('2d');
      c.fillStyle = '#efe2c4'; c.fillRect(0, 0, 600, 880); c.strokeStyle = '#6b4a2a'; c.lineWidth = 3; c.strokeRect(30, 30, 540, 820);
      c.fillStyle = '#3a2814'; c.font = 'bold 40px Georgia'; c.textAlign = 'center'; c.fillText('Constelação ' + ['do Lobo', 'da Serpente', 'do Corvo'][i - 1], 300, 110);
      c.fillStyle = '#1d2a55'; for (let k = 0; k < 9; k++) { const x = 120 + Math.cos(k * 1.7 + i) * 180 + 180, y = 260 + Math.sin(k * 2.3 + i) * 200 + 160; c.beginPath(); c.arc(x - 180, y - 120, 9, 0, 7); c.fill(); }
      c.font = 'italic 26px Georgia'; c.fillStyle = '#3a2814'; c.fillText('(página digitalizada ' + i + ')', 300, 800);
      const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
      pages.push({ text: '', img: (await app.uploadFile(new File([blob], 'atlas-' + i + '.png', { type: 'image/png' }))).url });
    }
    const atlas = await app.books.save({ style: 'book', title: 'Atlas das Estrelas', pages, coverColor: '#1d2a55' });
    const romance = await app.books.save({ style: 'book', title: 'Romance Proibido', pages: [{ text: '# Capítulo 1\\nEles se conheceram na feira.' }, { text: 'Fim.' }], coverColor: '#7a1428' });
    const enc = await app.books.save({ style: 'book', title: 'Enciclopédia Arcana', pages: Array.from({ length: 4 }, (_, i) => ({ text: 'Verbete ' + (i + 1) })), coverColor: '#4a3a12' });
    await app.books.shelfStock(shelf, atlas.id, { qty: 1 });
    await app.books.shelfStock(shelf, romance.id, { qty: 1, sale: 60 });
    await app.books.shelfStock(shelf, enc.id, { qty: 1, rent: { price: 8, days: 7, late: 2 } });
    await wait(600);
    return { tok, shelf, atlas: atlas.id, romance: romance.id, enc: enc.id, shelfItems: st.entity(shelf).inventory.items.map(i => i.name + (i.data.sale ? ' $' + i.data.sale : '') + (i.data.rent ? ' aluga' : '')), money: money(tok), today: cal.today };`);
  const { tok, shelf } = out.setup;
  await P.page.waitForTimeout(1200);

  // jogadora abre a estante pela ação padrão (duplo clique / E)
  out.open = await pl(`
    const e = st.entity(${JSON.stringify(shelf)});
    const lab = app.interactLabelProviders.map(f => { try { return f(e); } catch { return null; } }).find(Boolean);
    app.interaction.defaultActionFor(e)(); await wait(800);
    return { label: lab, spines: [...document.querySelectorAll('.bk-spine')].map(b => b.title) };`);
  await P.page.screenshot({ path: `${outDir}/v5i-shelf-window.png` });

  const clickSpine = name => `[...document.querySelectorAll('.bk-spine')].find(b => b.title.startsWith(${JSON.stringify(name)})).click(); await wait(300);`;
  const clickBtn = rx => `const b = [...document.querySelectorAll('.bk-shelf button')].find(b => ${rx}.test(b.textContent)); if (!b) return 'sem botão ' + ${JSON.stringify(String(rx))}; b.click(); await wait(1200);`;

  // pega o livro livre e lê as páginas PNG
  out.take = await pl(`${clickSpine('Atlas')} ${clickBtn('/Pegar/')} return { mine: inv.get(${JSON.stringify(tok)}).items.map(i => i.name), shelf: st.entity(${JSON.stringify(shelf)}).inventory.items.length };`);
  out.readAtlas = await pl(`
    const it = inv.get(${JSON.stringify(tok)}).items.find(i => i.name === 'Atlas das Estrelas');
    await app.books.readItem(it); await wait(1800);
    const ob = app.examine.stage.active.ctl.book; ob.next(); await wait(1200);
    return { label: document.querySelector('.vtt-stage .st-pg')?.textContent };`);
  await P.page.waitForTimeout(1500); // imagens das páginas carregam
  await P.page.screenshot({ path: `${outDir}/v5i-shelf-atlas.png` });
  await P.page.keyboard.press('Escape');

  // o livro à venda não sai pelo inventário comum
  out.steal = await pl(`
    const it = st.entity(${JSON.stringify(shelf)}).inventory.items.find(i => i.name === 'Romance Proibido');
    try { await inv.move(${JSON.stringify(shelf)}, ${JSON.stringify(tok)}, it.id, 1, { as: ${JSON.stringify(tok)} }); return 'pegou!'; } catch (e) { return e.message; }`);
  out.stealDrop = await pl(`
    const it = st.entity(${JSON.stringify(shelf)}).inventory.items.find(i => i.name === 'Romance Proibido');
    try { await inv.drop(${JSON.stringify(shelf)}, it.id, 1, [0.5, 0, 0.5]); return 'largou!'; } catch (e) { return e.message; }`);

  // compra (R$ 60)
  out.buy = await pl(`${clickSpine('Romance')} ${clickBtn('/Comprar/')} return { money: money(${JSON.stringify(tok)}), has: inv.get(${JSON.stringify(tok)}).items.some(i => i.name === 'Romance Proibido' && !i.data.sale) };`);
  // aluguel (R$ 8, 7 dias)
  out.rent = await pl(`${clickSpine('Enciclopédia')} ${clickBtn('/Alugar/')}
    const it = inv.get(${JSON.stringify(tok)}).items.find(i => i.name === 'Enciclopédia Arcana');
    const ev = [...app.calendar.events.values()].find(e => e.kind === 'rental');
    return { money: money(${JSON.stringify(tok)}), rental: it?.data?.rental, ev: ev && { title: ev.title, day: ev.day, scope: ev.scope, date: app.calendar.format(ev.day) }, today: app.calendar.today };`);
  await P.page.screenshot({ path: `${outDir}/v5i-shelf-rented.png` });
  out.gmSees = await gm(`await wait(300); return [...app.calendar.events.values()].filter(e => e.kind === 'rental').map(e => e.title + ' @' + app.calendar.format(e.day, { weekday: false }));`);
  // calendário da jogadora (aba lateral)
  out.calTab = await pl(`
    const b = [...document.querySelectorAll('.sidebar button')].find(b => b.title === 'Calendário' || /Calendário/.test(b.textContent));
    b?.click(); await wait(600);
    const cell = [...document.querySelectorAll('.cal-day')].find(d => d.textContent.startsWith('17')); cell?.click(); await wait(400);
    return { found: !!b, evs: [...document.querySelectorAll('.cal-ev b')].map(x => x.textContent) };`);
  await P.page.screenshot({ path: `${outDir}/v5i-shelf-calendar.png` });

  // passa o dia (2 dias de atraso) e devolve: multa de R$ 2/dia
  out.shift = await gm(`await app.calendar.shift(9); await wait(500); return app.calendar.today;`);
  await P.page.waitForTimeout(600);
  out.ret = await pl(`
    app.interaction.defaultActionFor(st.entity(${JSON.stringify(shelf)}))(); await wait(800);
    const late = document.querySelector('.bk-shelf')?.textContent.match(/(\\d+) dia\\(s\\) de atraso/)?.[1];
    ${clickBtn('/Devolver/')}
    return { late, money: money(${JSON.stringify(tok)}), back: st.entity(${JSON.stringify(shelf)}).inventory.items.find(i => i.name === 'Enciclopédia Arcana')?.data, evLeft: [...app.calendar.events.values()].filter(e => e.kind === 'rental').length, mine: inv.get(${JSON.stringify(tok)}).items.map(i => i.name) };`);
  out.chat = await gm(`return st.state.chat.filter(m => /📚/.test(m.text)).map(m => m.text);`);

  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  out.pass = !!(out.open?.spines?.length === 3 && /estante/i.test(out.open.label || '') && out.take?.mine?.includes('Atlas das Estrelas') && out.take.shelf === 2
    && /Página/.test(out.readAtlas?.label || '') && /venda/.test(out.steal || '') && /venda/.test(out.stealDrop || '')
    && out.buy?.money === 140 && out.buy.has && out.rent?.money === 132 && out.rent.rental?.due === out.setup.today + 7 && out.rent.ev?.scope === 'private' && out.rent.ev.day === out.setup.today + 7
    && out.gmSees?.length === 1 && out.calTab?.evs?.some(t => /Devolver/.test(t))
    && out.ret?.money === 128 && out.ret.late === '2' && out.ret.back?.rent?.price === 8 && !out.ret.back?.rental && out.ret.evLeft === 0 && !out.ret.mine.includes('Enciclopédia Arcana')
    && out.chat?.length >= 3 && !out.errors.length);
  return out;
};
