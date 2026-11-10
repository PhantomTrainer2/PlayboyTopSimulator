// V7 pacote R — item 43: menu do botão direito em grupos (dropdowns) para o mestre e para a jogadora (menos itens).
// Mede quantas linhas aparecem de cara (antes = todas), abre um grupo, usa a busca, confere a API (`group` e
// fn.menuGroup; sem grupo → heurística ou "Outros") e que nenhum item some.
// Prints: v7r-menu-gm.png (menu fechado), v7r-menu-gm-open.png (grupo aberto), v7r-menu-search.png, v7r-menu-player.png.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId };
  const P = await joinAsPlayer(browser, base, roomId, 'Ana', msgs);
  const pre = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms));`;
  const gm = async code => { const x = await mainEval(page, `${pre} const { createEntity } = await import('/js/shared/entities.js'); ${code}`); return x.ok ? x.r : { err: x.e }; };
  const pl = async code => { const x = await mainEval(P.page, `${pre} ${code}`); return x.ok ? x.r : { err: x.e }; };
  const J = JSON.stringify;

  out.setup = await gm(`
    const { shopData } = await import('/js/build/catalog.js');
    const ana = Object.values(st.state.users).find(u => u.name === 'Ana').id;
    const r = await st.createEntities([
      createEntity('token', { name: 'Ana', position: [0, 0, 0], ownerIds: [ana], disposition: 'friendly' }),
      createEntity('token', { name: 'Lojista', position: [1.5, 0, 0], disposition: 'neutral', npc: { role: 'vendor' }, shop: shopData('general', 'medieval') }),
    ]);
    await wait(700);
    // mod de teste: um item com grupo, um provedor com grupo e um item sem pista nenhuma
    const p1 = ({ entity: e }) => (e?.kind === 'token' ? [{ icon: '🧪', label: 'Teste QA com grupo', group: 'Combate', action: () => { window.__qa = 'grupo'; } }, { icon: '🧩', label: 'Zzz qa sem pista', action: () => { window.__qa = 'outros'; } }] : null);
    const p2 = ({ entity: e }) => (e?.kind === 'token' ? [{ icon: '🧷', label: 'Xyz do provedor', action: () => {} }] : null); p2.menuGroup = 'Social';
    app.contextMenuProviders.push(p1, p2);
    return { ana: r.ids[0], npc: r.ids[1] };`);
  const { ana, npc } = out.setup;
  const openMenu = (who, id) => (who === 'gm' ? gm : pl)(`
    document.querySelector('.ctx-menu')?.remove();
    app._contextMenu({ entity: st.entity(${J(id)}), x: 520, y: 140, point: null }); await wait(250);
    const m = document.querySelector('.ctx-menu');
    const vis = el => el.offsetParent !== null;
    const main = m.querySelector('.ctx-main');
    const top = [...main.children].filter(c => c.matches('.ctx-item') && vis(c));
    const groups = [...main.querySelectorAll('.ctx-group')].map(g => g.querySelector('.ctx-glabel').textContent + ':' + g.querySelector('.ctx-count').textContent);
    const all = [...main.querySelectorAll('.ctx-item:not(.ctx-group)')].map(b => b.textContent);
    return { top: top.length, groups, all: all.length, labels: all, search: !!m.querySelector('.ctx-search'), h: Math.round(m.getBoundingClientRect().height) };`);

  out.gm = await openMenu('gm', npc);
  await page.screenshot({ path: `${outDir}/v7r-menu-gm.png` });
  out.gmOpen = await gm(`
    const g = [...document.querySelectorAll('.ctx-menu .ctx-group')].find(b => /Combate/.test(b.textContent)); g?.click(); await wait(200);
    const sub = g?.nextElementSibling; return { open: !!sub && !sub.hidden, items: sub ? [...sub.querySelectorAll('.ctx-item')].map(b => b.textContent) : [] };`);
  await page.screenshot({ path: `${outDir}/v7r-menu-gm-open.png` });
  out.gmSearch = await gm(`
    const i = document.querySelector('.ctx-menu .ctx-search'); if (!i) return null;
    i.value = 'dinheiro'; i.dispatchEvent(new Event('input')); await wait(150);
    return [...document.querySelectorAll('.ctx-menu .ctx-results .ctx-item')].map(b => b.textContent);`);
  await page.screenshot({ path: `${outDir}/v7r-menu-search.png` });
  // a ação de dentro de um grupo funciona (e conta para os "mais usados")
  out.run = await gm(`
    document.querySelector('.ctx-menu')?.remove();
    app._contextMenu({ entity: st.entity(${J(npc)}), x: 520, y: 140, point: null }); await wait(200);
    const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].find(x => /Zzz qa sem pista/.test(x.textContent));
    const grp = b?.closest('.ctx-sub')?.previousElementSibling?.querySelector('.ctx-glabel')?.textContent;
    b?.click(); await wait(100);
    const soc = [...document.querySelectorAll('.ctx-menu .ctx-item')];
    return { ran: window.__qa, grp, closed: !document.querySelector('.ctx-menu'), uses: Object.keys(JSON.parse(localStorage.getItem('vtt:menuUse') || '{}')).length };`);
  out.where = await gm(`
    document.querySelector('.ctx-menu')?.remove();
    app._contextMenu({ entity: st.entity(${J(npc)}), x: 520, y: 140, point: null }); await wait(200);
    const find = rx => { const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].find(x => rx.test(x.textContent)); return b?.closest('.ctx-sub')?.previousElementSibling?.querySelector('.ctx-glabel')?.textContent || (b ? 'solto' : null); };
    const r = { comGrupo: find(/Teste QA com grupo/), provedor: find(/Xyz do provedor/), semPista: find(/Zzz qa sem pista/), excluir: find(/Excluir/), donos: find(/Definir donos/) };
    document.querySelector('.ctx-menu')?.remove(); return r;`);
  // sem perder itens: a lista agrupada tem todos os itens da lista plana
  out.unit = await gm(`
    const { groupMenu, guessGroup } = await import('/js/ui/menuGroups.js');
    const flat = [{ header: 'X' }]; for (let i = 0; i < 30; i++) flat.push(i % 7 === 0 ? '-' : { icon: '•', label: ['Atacar', 'Abrir ficha', 'Excluir', 'Conversar', 'Vender itens', 'Ligar luz', 'Algo estranho'][i % 7] + ' ' + i, action: () => i });
    const g = groupMenu(flat);
    const n = g.reduce((s, it) => s + (it && it.group ? it.items.length : it && it.action ? 1 : 0), 0);
    const small = groupMenu(flat.slice(0, 6));
    return { outros: guessGroup({ label: 'Zzz qa sem pista' }), inN: flat.filter(x => x && x.action).length, outN: n, groups: g.filter(x => x && x.group === true).map(x => x.label), smallFlat: !small.some(x => x && x.group === true) };`);
  // jogadora: menu do próprio token e do NPC
  out.player = await openMenu('pl', ana);
  await P.page.screenshot({ path: `${outDir}/v7r-menu-player.png` });
  out.playerNpc = await openMenu('pl', npc);
  await P.ctx.close();

  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m) && !/favicon|WebGL|GPU/i.test(m)).slice(0, 25);
  out.checks = {
    menu_mestre_agrupado: out.gm.groups.length >= 3 && out.gm.top < out.gm.all * 0.6 && out.gm.all >= 15,
    abre_grupo: out.gmOpen.open && out.gmOpen.items.some(x => /Teste QA com grupo/.test(x)),
    busca: out.gm.search && Array.isArray(out.gmSearch) && out.gmSearch.some(x => /dinheiro/i.test(x)),
    acao_roda: out.run.ran === 'outros' && out.run.closed && out.run.uses > 0,
    api_grupos: out.where.comGrupo === 'Combate' && out.where.provedor === 'Social' && ['Outros', 'solto'].includes(out.where.semPista) && out.unit.outros === 'Outros' && out.where.excluir === 'Edição' && out.where.donos === 'Mestre',
    nada_some: out.unit.inN === out.unit.outN && out.unit.smallFlat,
    jogadora: out.player.all > 0 && out.player.all < out.gm.all && out.playerNpc.all > 0,
  };
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
