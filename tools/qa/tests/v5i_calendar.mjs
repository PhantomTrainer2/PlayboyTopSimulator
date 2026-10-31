// V5 pacote I — pedido 69 (calendário): o mestre define a data e marca um evento público; as duas jogadoras veem
// no painel e a Ana também no app "📅 Calendário" do celular. O evento privado da Ana não chega à Bia (o mestre vê);
// o evento do grupo chega às duas. Pelo console a Ana não cria/edita/apaga evento público e a Bia não mexe no
// privado da Ana. A hora da cena passando da meia-noite vira o dia. Prints: v5i-cal-*.png
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const A = await joinAsPlayer(browser, base, roomId, 'Ana', msgs);
  const B = await joinAsPlayer(browser, base, roomId, 'Bia', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket, cal = app.calendar; const wait = ms => new Promise(r => setTimeout(r, ms)); const tr = async (t, m) => { try { await s.request(t, m); return 'OK'; } catch (e) { return 'ERRO ' + e.message; } };`;
  const run = (p, to = 60000) => async code => { const x = await mainEval(p, `${pre} ${code}`, to); return x.ok ? x.r : { err: x.e }; };
  const gm = run(page), pa = run(A.page), pb = run(B.page);

  out.gm = await gm(`
    await cal.setConfig({ preset: 'gregorian', era: '' });
    await cal.setToday(cal.dayOf(2026, 9, 20)); await wait(300);
    const pub = await cal.save({ title: 'Festival da Colheita', day: cal.today + 2, hour: 18, scope: 'public', kind: 'quest', color: '#64d98a', desc: 'Na praça central. Tragam oferendas.' });
    const ana = Object.values(st.state.users).find(u => u.name === 'Ana').id;
    const ph = await app.comms.state.savePhone({ name: 'Celular da Ana', owners: [ana] });
    await wait(500);
    return { pub: pub.id, today: cal.today, text: cal.nowText(), phone: ph.id };`);
  await A.page.waitForTimeout(800);

  // Ana: evento privado e do grupo
  out.ana = await pa(`
    const priv = await cal.save({ title: 'Comprar flechas (segredo)', day: cal.today + 1, scope: 'private', kind: 'reminder' });
    const grp = await cal.save({ title: 'Encontro do grupo na taverna', day: cal.today + 3, hour: 20, scope: 'group', kind: 'quest' });
    await wait(500);
    return { priv: priv.id, grp: grp.id, sees: [...cal.events.values()].map(e => e.title), today: cal.today };`);
  await B.page.waitForTimeout(600);
  out.bia = await pb(`return { sees: [...cal.events.values()].map(e => e.title), server: Object.values((await s.request('cal.get', {})).events).map(e => e.title), today: cal.today };`);
  out.gmSees = await gm(`await wait(200); return [...cal.events.values()].map(e => e.title + ' [' + e.scope + ']');`);

  // console: recusas
  out.refuseAna = await pa(`return {
    criarPublico: await tr('cal.save', { event: { title: 'Feriado falso', day: cal.today, scope: 'public' } }),
    editarPublico: await tr('cal.save', { event: { id: ${JSON.stringify(out.gm.pub)}, title: 'Festival cancelado' } }),
    apagarPublico: await tr('cal.delete', { id: ${JSON.stringify(out.gm.pub)} }),
    mudarData: await tr('cal.config', { shift: 5 }),
  };`);
  out.refuseBia = await pb(`return {
    editarPrivadoDaAna: await tr('cal.save', { event: { id: ${JSON.stringify(out.ana.priv)}, title: 'hack' } }),
    apagarPrivadoDaAna: await tr('cal.delete', { id: ${JSON.stringify(out.ana.priv)} }),
    editarGrupoDaAna: await tr('cal.save', { event: { id: ${JSON.stringify(out.ana.grp)}, title: 'hack' } }),
  };`);
  out.pubStill = await gm(`return cal.events.get(${JSON.stringify(out.gm.pub)})?.title;`);

  // painel da Ana (aba) e o app do celular
  out.panel = await pa(`
    const b = [...document.querySelectorAll('.sidebar button')].find(b => b.title === 'Calendário' || /Calendário/.test(b.textContent));
    b.click(); await wait(500);
    [...document.querySelectorAll('.cal-day')].find(d => d.textContent.startsWith('22'))?.click(); await wait(300);
    return { today: document.querySelector('.cal-today')?.textContent, day: [...document.querySelectorAll('.cal-ev b')].map(x => x.textContent) };`);
  await A.page.screenshot({ path: `${outDir}/v5i-cal-panel.png` });
  out.phone = await pa(`
    app.comms.phone.open(); await wait(600);
    const appBtn = [...document.querySelectorAll('.ph-app')].find(b => /Calendário/.test(b.textContent));
    if (!appBtn) return 'sem app: ' + [...document.querySelectorAll('.ph-app')].map(b => b.textContent).join('|');
    appBtn.click(); await wait(500);
    return { items: [...document.querySelectorAll('.ph-cal .cal-ev b')].map(x => x.textContent), head: document.querySelector('.ph-cal .cal-today')?.textContent };`);
  await A.page.screenshot({ path: `${outDir}/v5i-cal-phone.png` });
  out.biaPanel = await pb(`
    const b = [...document.querySelectorAll('.sidebar button')].find(b => b.title === 'Calendário' || /Calendário/.test(b.textContent));
    b.click(); await wait(500);
    return [...document.querySelectorAll('.cal-ev b')].map(x => x.textContent);`);
  await B.page.screenshot({ path: `${outDir}/v5i-cal-bia.png` });

  // meia-noite: 23:58 → 00:02 na cena ativa vira o dia
  out.midnight = await gm(`
    const before = cal.today;
    await st.updateScene(st.state.activeSceneId, { 'environment.timeOfDay': 23.97 }); await wait(300);
    await st.updateScene(st.state.activeSceneId, { 'environment.timeOfDay': 0.03 }); await wait(500);
    const mid = cal.today;
    await st.updateScene(st.state.activeSceneId, { 'environment.timeOfDay': 14 }); await wait(300);
    await st.updateScene(st.state.activeSceneId, { 'environment.timeOfDay': 10 }); await wait(300);
    return { before, mid, after: cal.today };`);
  out.anaToday = await pa(`await wait(300); return cal.today;`);

  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 20);
  const R = out.refuseAna, Rb = out.refuseBia;
  out.pass = !!(out.ana?.sees?.includes('Festival da Colheita') && !out.bia?.sees?.includes('Comprar flechas (segredo)') && !out.bia.server.includes('Comprar flechas (segredo)')
    && out.bia.sees.includes('Festival da Colheita') && out.bia.sees.includes('Encontro do grupo na taverna') && out.gmSees?.some(t => /segredo/.test(t))
    && /ERRO/.test(R?.criarPublico) && /ERRO/.test(R.editarPublico) && /ERRO/.test(R.apagarPublico) && /ERRO/.test(R.mudarData)
    && /ERRO/.test(Rb?.editarPrivadoDaAna) && /ERRO/.test(Rb.apagarPrivadoDaAna) && /ERRO/.test(Rb.editarGrupoDaAna) && out.pubStill === 'Festival da Colheita'
    && out.panel?.day?.includes('Festival da Colheita') && out.phone?.items?.includes('Festival da Colheita') && out.phone.items.includes('Comprar flechas (segredo)')
    && !out.biaPanel?.includes?.('Comprar flechas (segredo)') && out.midnight?.mid === out.midnight.before + 1 && out.midnight.after === out.midnight.mid && out.anaToday === out.midnight.mid && !out.errors.length);
  return out;
};
