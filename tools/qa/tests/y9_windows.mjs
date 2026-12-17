// V9 (1.5a) — a ficha (e toda janela) nunca se perde fora da tela: 0 <= top <= innerHeight-48, >= 120 px da barra de título
// visíveis na horizontal; janela maior que a tela fica limitada à tela (rolagem interna); botão "Centralizar Ficha".
// Jogando COMO MESTRE e como JOGADOR (mouse de verdade para arrastar). ANTES = ui/dom.js + ui/layout.js do último commit:
//   OLD=1 node run.mjs <base> tests/y9_windows.mjs out/y9_windows_old     (tem que FALHAR; o novo tem que passar)
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const OLD = process.env.OLD === '1';
  if (OLD) {
    await routeSwap(page, {}, ['ui/dom.js', 'ui/layout.js']);
    const orig = browser.newContext.bind(browser);
    const { execFileSync } = await import('node:child_process');
    const path = await import('node:path'); const { fileURLToPath } = await import('node:url');
    const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
    const bodies = { 'ui/dom.js': execFileSync('git', ['show', 'HEAD:public/js/ui/dom.js'], { cwd: ROOT, encoding: 'utf8' }), 'ui/layout.js': execFileSync('git', ['show', 'HEAD:public/js/ui/layout.js'], { cwd: ROOT, encoding: 'utf8' }) };
    browser.newContext = async (o) => { const c = await orig(o); await c.route('**/js/ui/*.js', r => { const rel = 'ui/' + new URL(r.request().url()).pathname.split('/').pop(); return bodies[rel] ? r.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies[rel] }) : r.continue(); }); return c; };
  }
  const roomId = await joinAsGM(page, base);
  const out = { roomId, old: OLD, cases: {} };
  const pre = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms));`;
  const run = pg => async code => { const x = await mainEval(pg, pre + code); return x.ok ? x.r : { err: x.e }; };
  const gm = run(page);
  const fails = [];
  const check = (name, checks) => { out.cases[name].checks = checks; for (const [k, v] of Object.entries(checks)) if (!v) fails.push(`${name}:${k}`); };
  const C = (name, v) => (out.cases[name] = v);

  // retângulo da janela e regra: 0 <= top <= vh-48, >= 120px da barra visíveis na horizontal
  const RECT = `const w = document.querySelector(ARG); const r = w.getBoundingClientRect(); const vw = innerWidth, vh = innerHeight; const visX = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), vw, vh, visX: Math.round(visX), okTop: r.top >= -0.5 && r.top <= vh - 48 + 0.5, ok120: visX >= Math.min(120, r.width) - 0.5 };`;
  const rect = (pg, sel = '.sheet-win') => run(pg)(RECT.replace('ARG', JSON.stringify(sel)));
  const inside = r => r.l >= -1 && r.t >= -1 && r.r <= r.vw + 1 && r.b <= r.vh + 1;

  const actor = await gm(`const { createActorData } = await import('/js/ui/sheet.js'); const base = createActorData(st.system('dnd5e'), st.system('dnd5e').defaultActorType || 'personagem');
    return (await s.request('actor.create', { actor: { name: 'Ficha Perdida', systemId: 'dnd5e', type: base.type, data: base.data } })).id;`);
  await gm(`app.openSheet(${JSON.stringify(actor)}); await wait(900); return 1;`);

  /** arrasta a janela pela barra de título com o mouse de verdade */
  const drag = async (toX, toY, sel = '.sheet-win') => {
    const hb = await page.locator(sel + ' .win-head').boundingBox();
    const sx = hb.x + 60, sy = hb.y + hb.height / 2;
    await page.mouse.move(sx, sy); await page.mouse.down();
    await page.mouse.move((sx + toX) / 2, (sy + toY) / 2, { steps: 4 }); await page.mouse.move(toX, toY, { steps: 6 });
    await page.mouse.up(); await page.waitForTimeout(250);
  };

  // ------------------------------------------------------------------ 1) abre dentro da tela
  {
    const n = 'W1_abre_dentro';
    const r = await rect(page); C(n, { r });
    check(n, { dentro: inside(r), regra: r.okTop && r.ok120 });
  }
  // 2) arrasta para fora (canto inferior direito, depois esquerda/baixo): regra 0<=top<=vh-48 e >=120px visíveis
  {
    const n = 'W2_arrastar_para_fora';
    await drag(1599, 899); const rBR = await rect(page);
    await drag(0, 899); const rBL = await rect(page);
    await drag(800, 899); const rB = await rect(page);
    await drag(800, 0); const rT = await rect(page);
    C(n, { rBR, rBL, rB, rT });
    check(n, { canto_inferior_direito: rBR.okTop && rBR.ok120, canto_inferior_esquerdo: rBL.okTop && rBL.ok120, embaixo: rB.okTop && rB.ok120, topo_nao_negativo: rT.t >= 0 && rT.okTop });
  }
  // 3) reduz o navegador de 1600x900 para 900x500 com a ficha no canto inferior direito
  {
    const n = 'W3_reduzir_navegador_1600x900_para_900x500';
    await page.setViewportSize({ width: 1600, height: 900 }); await page.waitForTimeout(300);
    await drag(1590, 890); const before = await rect(page);
    await page.setViewportSize({ width: 900, height: 500 }); await page.waitForTimeout(500);
    const after = await rect(page);
    const btn = await gm(`const w = document.querySelector('.sheet-win'); const b = w.querySelector('.win-btn[title="Fechar"]'); const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { reachable: e === b || b.contains(e), x: Math.round(r.left), y: Math.round(r.top) };`);
    const scroll = await gm(`const b = document.querySelector('.sheet-win .win-body'); return { sh: b.scrollHeight, ch: b.clientHeight, ov: getComputedStyle(b).overflow };`);
    await page.screenshot({ path: outDir + '/w3_900x500.png' });
    C(n, { before, after, btn, scroll });
    check(n, { regra: after.okTop && after.ok120, inteira_na_tela: inside(after), botao_fechar_alcancavel: btn.reachable && btn.x < after.vw && btn.y < after.vh, rolagem_interna: scroll.sh > scroll.ch && /auto|scroll/.test(scroll.ov) });
    await page.setViewportSize({ width: 1600, height: 900 }); await page.waitForTimeout(400);
  }
  // 4) posição explícita fora da tela e janela maior que a tela
  {
    const n = 'W4_posicao_explicita_e_janela_gigante';
    const r = await gm(`const { openWindow, getWindow } = await import('/js/ui/dom.js'); const { h } = await import('/js/ui/dom.js');
      openWindow('t-fora', { title: 'Fora', content: h('div', 'x'), x: 5000, y: 3000, width: 300 });
      openWindow('t-gigante', { title: 'Gigante', content: h('div', { style: { height: '4000px' } }, 'alto'), width: 3000, height: 3000, x: -400, y: -300 });
      await wait(300);
      const f = document.querySelectorAll('.window'); const rr = el => { const r = el.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
      const g = [...f].find(w => w.textContent.includes('Gigante')), o = [...f].find(w => w.textContent.includes('Fora'));
      const body = g.querySelector('.win-body');
      return { fora: rr(o), gigante: rr(g), vw: innerWidth, vh: innerHeight, scroll: body.scrollHeight > body.clientHeight, headReachable: (() => { const hb = g.querySelector('.win-head').getBoundingClientRect(); return hb.top >= 0 && hb.bottom <= innerHeight && hb.left >= 0 && hb.right <= innerWidth; })() };`);
    C(n, r);
    check(n, { fora_foi_para_dentro: r.fora.t <= r.vh - 48 && r.fora.t >= 0 && r.fora.l <= r.vw - 120 && r.fora.r >= 120, gigante_limitado_a_tela: r.gigante.r - r.gigante.l <= r.vw && r.gigante.b - r.gigante.t <= r.vh && r.gigante.t >= 0 && r.gigante.l >= -1, gigante_rola_por_dentro: r.scroll, barra_alcancavel: r.headReachable });
    await gm(`const { closeWindow } = await import('/js/ui/dom.js'); closeWindow('t-fora'); closeWindow('t-gigante'); return 1;`);
  }
  // 5) reabrir a ficha perdida a traz de volta (reabertura de janela já aberta)
  {
    const n = 'W5_reabrir_traz_de_volta';
    await gm(`const w = document.querySelector('.sheet-win'); w.style.left = '4000px'; w.style.top = '2500px'; return 1;`);
    const lost = await rect(page);
    await gm(`app.openSheet(${JSON.stringify(actor)}); await wait(200); return 1;`);
    const back = await rect(page);
    C(n, { lost, back });
    check(n, { estava_perdida: !lost.ok120 || !lost.okTop, voltou: back.okTop && back.ok120 && inside(back) });
  }
  // 6) minimizar / restaurar embaixo da tela
  {
    const n = 'W6_minimizar_restaurar';
    await drag(1000, 880); await gm(`document.querySelector('.sheet-win .win-btn[title="Minimizar"]').click(); await wait(200); return 1;`);
    const min = await rect(page);
    await gm(`document.querySelector('.sheet-win .win-btn[title="Minimizar"]').click(); await wait(300); return 1;`);
    const rest = await rect(page);
    C(n, { min, rest });
    check(n, { minimizada_ok: min.okTop && min.ok120, restaurada_dentro: rest.okTop && rest.ok120 && inside(rest) });
  }
  // 7) Centralizar Ficha: pelo botão da barra de cima (ficha perdida) e pelo ícone da barra de título
  {
    const n = 'W7_centralizar_ficha';
    await gm(`const w = document.querySelector('.sheet-win'); w.style.left = '4000px'; w.style.top = '2500px'; return 1;`);
    const top = await gm(`const b = document.querySelector('.center-sheet-btn'); if (b) b.click(); await wait(300); return !!b;`);
    const c1 = await rect(page);
    const mem = await gm(`const w = document.querySelector('.sheet-win'); const u = app.settings.ui || {}; const k = Object.keys(u.win || {}).find(k => /^sheet-/.test(k)); return { saved: k ? u.win[k] : null, now: [w.offsetLeft, w.offsetTop] };`);
    await drag(1590, 890);
    const ico = await gm(`const b = document.querySelector('.sheet-win .win-center'); if (b) b.click(); await wait(300); return !!b;`);
    const c2 = await rect(page);
    const cx = r => Math.abs((r.l + r.r) / 2 - r.vw / 2) <= 3, cy = r => Math.abs((r.t + r.b) / 2 - r.vh / 2) <= 3;
    C(n, { top, c1, mem, ico, c2 });
    check(n, { botao_na_barra_de_cima: top === true, centralizou_pela_barra: cx(c1) && cy(c1), posicao_lembrada: !!mem.saved && Math.abs(mem.saved[0] - mem.now[0]) <= 1 && Math.abs(mem.saved[1] - mem.now[1]) <= 1, icone_na_barra_de_titulo: ico === true, centralizou_pelo_icone: cx(c2) && cy(c2) });
  }
  // 8) sem ficha aberta o botão abre a do personagem (jogador) e centraliza
  {
    const n = 'W8_jogador_ficha_perdida';
    await gm(`document.querySelector('.sheet-win .win-btn[title="Fechar"]').click(); await wait(200); return 1;`);
    const P1 = await joinAsPlayer(browser, base, roomId, 'Jogadora1', msgs);
    const p1 = run(P1.page);
    const u1 = await gm(`return Object.values(st.state.users).find(u => u.name === 'Jogadora1').id;`);
    const a = await gm(`const { createActorData } = await import('/js/ui/sheet.js'); const { createEntity } = await import('/js/shared/entities.js'); const base = createActorData(st.system('dnd5e'), 'personagem');
      const id = (await s.request('actor.create', { actor: { name: 'Jogadora', systemId: 'dnd5e', type: base.type, data: base.data, ownerIds: [${JSON.stringify(u1)}], visibility: 'owners' } })).id;
      await st.createEntities([createEntity('token', { name: 'Jogadora', actorId: id, position: [0, 0, 0], ownerIds: [${JSON.stringify(u1)}] })]); await wait(600); return id;`);
    await p1(`app.openSheet(${JSON.stringify(a)}); await wait(900); const w = document.querySelector('.sheet-win'); w.style.left = '-5000px'; w.style.top = '4000px'; return 1;`);
    const lost = await rect(P1.page);
    await p1(`document.querySelector('.center-sheet-btn')?.click(); await wait(300); return 1;`);
    const back = await rect(P1.page);
    await P1.page.setViewportSize({ width: 900, height: 500 }); await P1.page.waitForTimeout(500);
    const small = await rect(P1.page);
    await P1.page.screenshot({ path: outDir + '/w8_player_900x500.png' });
    // sem ficha aberta: o botão abre a ficha do personagem
    await p1(`document.querySelector('.sheet-win .win-btn[title="Fechar"]').click(); await wait(200); document.querySelector('.center-sheet-btn')?.click(); await wait(900); return 1;`);
    const opened = await p1(`return !!document.querySelector('.sheet-win');`);
    C(n, { lost, back, small, opened });
    check(n, { estava_perdida: !lost.ok120 || !lost.okTop || !inside(lost), centralizou: inside(back) && back.okTop, reduzir_ok: small.okTop && small.ok120 && inside(small), sem_ficha_aberta_abre: opened === true });
    await P1.ctx.close();
  }
  // 9) HUD movida para fora (offset salvo) volta para dentro ao redimensionar; escala 1,5 não perde a janela
  {
    const n = 'W9_hud_e_escala';
    const r = await gm(`const part = app.layout.parts.find(p => document.querySelector(p.sel)?.getClientRects().length); if (!part) return { skip: true };
      app.layout.settings.off[part.id] = [6000, 4000]; app.layout.apply(); await wait(100);
      const before = document.querySelector(part.sel).getBoundingClientRect(); window.dispatchEvent(new Event('resize')); await wait(400);
      const after = document.querySelector(part.sel).getBoundingClientRect(); delete app.layout.settings.off[part.id]; app.layout.apply();
      return { id: part.id, before: [Math.round(before.left), Math.round(before.top)], after: [Math.round(after.left), Math.round(after.top), Math.round(after.right), Math.round(after.bottom)], vw: innerWidth, vh: innerHeight };`);
    C(n, { hud: r });
    const sc = await gm(`const { openWindow, closeWindow, h } = await import('/js/ui/dom.js'); app.layout.setScale('scale', 1.5);
      openWindow('t-escala', { title: 'Escala', content: h('div', 'x'), width: 900, height: 700, x: 900, y: 600 }); await wait(300);
      const r = document.querySelector('.window').getBoundingClientRect(); const out = { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight };
      closeWindow('t-escala'); app.layout.setScale('scale', 1); return out;`);
    C(n + '_escala', { sc });
    check(n, { hud_voltou: r.skip || (r.after[0] < r.vw - 8 && r.after[1] < r.vh - 8 && r.after[2] > 0 && r.after[3] > 0), janela_com_escala_dentro: sc.t >= 0 && sc.r <= sc.vw + 1 && sc.b <= sc.vh + 1 });
  }

  const errs = msgs.filter(m => !/favicon|WebGL|GPU|net::ERR|Failed to load resource|license|ResizeObserver/i.test(m)).slice(0, 6);
  out.errors = errs; out.fails = fails; out.pass = fails.length === 0 && errs.length === 0;
  return out;
};
