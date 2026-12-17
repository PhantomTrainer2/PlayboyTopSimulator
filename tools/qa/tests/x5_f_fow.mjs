// V8 F (3.2) — Editor unificado de névoa de guerra: sliders em tempo real (prévia local, gravação só ao soltar), outro cliente vê,
// raio global e por token, 3 estilos (sem programa novo ao alternar), cores, jogador não altera, botões.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = {}, checks = [];
  const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); };
  const P = await joinAsPlayer(browser, base, roomId, 'Espiã', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms));
    const win = () => [...document.querySelectorAll('.win-body')].find(b => b.textContent.includes('Estilo') && b.textContent.includes('Alcance por token'));
    const rowOf = lab => [...win().querySelectorAll('label')].find(l => l.firstElementChild && l.firstElementChild.textContent.trim().startsWith(lab));
    const drag = (lab, v) => { const r = rowOf(lab).querySelector('input[type=range]'); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); return r; };
    const release = r => r.dispatchEvent(new Event('change', { bubbles: true }));
    const typeNum = (lab, v) => { const n = rowOf(lab).querySelector('input[type=number]'); n.value = v; n.dispatchEvent(new Event('change', { bubbles: true })); };
    const atm = () => app.engine.postfx.atmosphere.uniforms;
    const progs = () => app.engine.renderer.info.programs.length; `;
  const gm = (code, t) => ev(page, PRE + code, t);
  const pl = (code, t) => ev(P.page, PRE + code, t);

  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const list = [
      createEntity('wall', { name: 'P1', a: [-12, 8], b: [12, 8], height: 3, thickness: 0.3, material: 'brick' }),
      createEntity('wall', { name: 'P2', a: [-12, -14], b: [12, -14], height: 3, thickness: 0.3, material: 'stone' }),
      createEntity('prop', { name: 'Caixa A', primitive: 'crate', position: [6, 0, 5] }),
      createEntity('prop', { name: 'Caixa B', primitive: 'crate', position: [-7, 0, 6] }),
      createEntity('prop', { name: 'Caixa C', primitive: 'crate', position: [9, 0, -7] }),
      createEntity('prop', { name: 'Barril D', primitive: 'barrel', position: [-9, 0, -8] }),
      createEntity('token', { name: 'Espiã', position: [0, 0, 0], ownerIds: [pid], vision: { enabled: true, range: 14, mode: 'normal' } }),
      createEntity('token', { name: 'Gato do Escuro', position: [3, 0, 3], ownerIds: [pid], vision: { enabled: true, range: 20, mode: 'darkvision', darkRange: 18 } }),
      createEntity('token', { name: 'Vigia', position: [4, 0, -3], disposition: 'hostile' }),
    ];
    await st.createEntities(list);
    await wait(2500);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { tok: E('Espiã'), dark: E('Gato do Escuro'), sid: st.viewSceneId, active: st.state.activeSceneId };`);
  const I = out.setup;
  ck('cena em edição é a ativa (jogadores recebem scene.updated)', I.sid === I.active, I);
  // V9 (1.4a): em 3ª pessoa o jogador não tem névoa (nem o passe de desfoque); os checks de estilo valem no modo TÁTICO (iso)
  await pl(`const v = app.scenes.view('${I.tok}'); app.cameras.setMode('iso'); await wait(1500); return 1;`);

  // ---- botão do topo (só mestre) e painel
  out.btn = { gm: await gm(`return !!document.querySelector('.fow-edit-btn');`), pl: await pl(`return !!document.querySelector('.fow-edit-btn');`) };
  ck('botão do editor só no topo do mestre', out.btn.gm === true && out.btn.pl === false, out.btn);
  await gm(`document.querySelector('.fow-edit-btn').click(); await wait(600); return 1;`);
  out.open = await gm(`const w = win(); return !!w && [...w.querySelectorAll('.win-body, label')].length > 5;`);
  ck('painel abre com os controles', out.open === true, out.open);
  out.plOpen = await pl(`app.openFowPanel(); await wait(800); return !!win();`);
  ck('jogador não consegue abrir o editor', out.plOpen === false, out.plOpen);

  // modo "visão do grupo" para o mestre ver a névoa
  await gm(`rowOf('Modo').querySelector('select').value = 'party'; rowOf('Modo').querySelector('select').dispatchEvent(new Event('change', { bubbles: true })); await wait(300); return app.vision.mode;`);

  // ---- sliders em tempo real e persistência
  out.pre = await pl(`return { d: st.scene.vision.density, ver: st.scene.vision.exploredBrightness };`);
  out.drag = await gm(`
    window.__cnt = 0; const o = s.request.bind(s); s.request = (t, m) => { if (t === 'scene.update') window.__cnt++; return o(t, m); };
    const r = rowOf('Densidade').querySelector('input[type=range]');
    for (let i = 1; i <= 10; i++) { r.value = 1 - i * 0.05; r.dispatchEvent(new Event('input', { bubbles: true })); }
    await wait(250);
    const mid = { dens: atm().fowDensity.value, num: rowOf('Densidade').querySelector('input[type=number]').value, sent: window.__cnt };
    release(r); await wait(200);
    return { mid, sentAfter: window.__cnt };`);
  ck('arrastar muda a névoa na hora (uniform) e o número espelha', Math.abs(out.drag.mid.dens - 0.5) < 0.01 && +out.drag.mid.num === 0.5, out.drag.mid);
  ck('nada é enviado ao arrastar; 1 envio ao soltar', out.drag.mid.sent === 0 && out.drag.sentAfter === 1, out.drag);
  await P.page.waitForTimeout(1200);
  out.plDens = await pl(`return { d: st.scene.vision.density, atm: atm().fowDensity.value };`);
  ck('outro cliente vê a densidade gravada', Math.abs(out.plDens.d - 0.5) < 0.01 && Math.abs(out.plDens.atm - 0.5) < 0.01, out.plDens);
  // número digitado (brilho do explorado) também grava
  await gm(`typeNum('Brilho', 0.6); await wait(900); return 1;`);
  out.plEb = await pl(`return { v: st.scene.vision.exploredBrightness, atm: atm().exploredBrightness.value };`);
  ck('campo numérico grava e o outro cliente vê (brilho do explorado)', Math.abs(out.plEb.v - 0.6) < 0.01 && Math.abs(out.plEb.atm - 0.6) < 0.01, out.plEb);
  await gm(`typeNum('Densidade', 1); typeNum('Brilho', 0.28); await wait(800); return 1;`);

  // ---- raio global
  out.base = await pl(`await wait(600); return app.vision.sourcePolys.map(x => ({ r: x.range, d: x.dark || 0 }));`);
  ck('base: tokens com 14 m e 20 m (+ visão no escuro 18 m)', out.base.some(x => x.r === 14) && out.base.some(x => x.r === 20 && x.d === 18), out.base);
  await gm(`typeNum('Raio de visão global', 6); await wait(1200); return 1;`);
  out.glob = await pl(`await wait(800); return { src: app.vision.sourcePolys.map(x => ({ r: x.range, d: x.dark || 0, det: x.detect || 0 })), gr: st.scene.vision.globalRange };`);
  ck('raio global 6 m limita TODOS os tokens (inclusive a visão no escuro)', out.glob.src.length === 2 && out.glob.src.every(x => x.r === 6 && x.d <= 6), out.glob);
  out.globGm = await gm(`await wait(300); return app.vision.sourcePolys.map(x => x.range);`);
  ck('mestre (visão do grupo) também vê o raio global', out.globGm.length === 2 && out.globGm.every(r => r === 6), out.globGm);
  await P.page.screenshot({ path: `${outDir}/x5f-global6.png` });
  await gm(`typeNum('Raio de visão global', 0); await wait(1200); return 1;`);
  out.glob0 = await pl(`await wait(800); return app.vision.sourcePolys.map(x => ({ r: x.range, d: x.dark || 0 }));`);
  ck('raio global 0 volta ao raio de cada token', out.glob0.some(x => x.r === 14) && out.glob0.some(x => x.r === 20 && x.d === 18), out.glob0);

  // ---- raio por token
  out.tokRow = await gm(`const rows = [...win().querySelectorAll('[data-token-id]')]; return rows.map(r => r.dataset.tokenId);`);
  ck('lista de tokens no painel (3 tokens)', out.tokRow.length === 3 && out.tokRow.includes(I.tok), out.tokRow);
  await gm(`const r = win().querySelector('[data-token-id="${I.tok}"] input[type=number]'); r.value = 9; r.dispatchEvent(new Event('change', { bubbles: true })); await wait(1200); return 1;`);
  out.tokR = await pl(`await wait(500); return { e: st.entity('${I.tok}').vision.range, src: app.vision.sourcePolys.map(x => x.range).sort() };`);
  ck('alcance por token grava e vale para o outro cliente', out.tokR.e === 9 && out.tokR.src.includes(9), out.tokR);
  await gm(`const inp = [...win().querySelectorAll('input[type=number]')].find(n => n.parentElement.textContent.startsWith('Todos')); inp.value = 12; [...win().querySelectorAll('button')].find(b => b.textContent === 'Aplicar a todos').click(); await wait(1200); return 1;`);
  out.allR = await pl(`await wait(500); return Object.values(st.scene.entities).filter(e => e.kind === 'token').map(e => e.vision?.range);`);
  ck('"Aplicar a todos" grava em todos os tokens', out.allR.length === 3 && out.allR.every(r => r === 12), out.allR);
  await gm(`for (const [id, r] of [['${I.tok}', 14], ['${I.dark}', 20]]) { const n = win().querySelector('[data-token-id="' + id + '"] input[type=number]'); n.value = r; n.dispatchEvent(new Event('change', { bubbles: true })); } await wait(1200); return 1;`);

  // ---- estilos: sem programa novo ao alternar
  await gm(`typeNum('Raio de visão global', 8); await wait(1000); return 1;`);
  out.ready = await pl(`for (let i = 0; i < 40 && !app.engine.postfx.fowBlurPass?._ready; i++) await wait(500); return !!app.engine.postfx.fowBlurPass?._ready;`, 40000);
  ck('passe de desfoque pré-compilado no ócio', out.ready === true, out.ready);
  await pl(`await wait(1500); return 1;`);
  const clickStyle = id => gm(`win().querySelector('[data-style="${id}"]').click(); await wait(1500); return 1;`);
  // V9: espera o aquecimento de shaders assentar; senão os programas que ainda estão sendo aquecidos entram na conta da troca de estilo
  out.settle = await pl(`const p = app.scenes?.progressive; return p ? await p.settle(60000) : null;`, 90000);
  out.p0 = await pl(`return progs();`);
  out.cycle = [];
  for (let k = 0; k < 3; k++) {
    for (const id of ['volumetric', 'blur', 'tactical']) {
      await clickStyle(id);
      out.cycle.push(await pl(`await wait(700); const p = app.engine.postfx; return { style: st.scene.vision.style, fowStyle: atm().fowStyle.value, blur: !!p.fowBlurPass?.enabled, n: progs() };`));
    }
  }
  const nset = new Set(out.cycle.map(c => c.n));
  ck('alternar 3 estilos × 3 não cria programa de shader', nset.size === 1 && out.cycle[0].n === out.p0, { p0: out.p0, ns: [...nset] });
  ck('estilo chega ao jogador e liga o passe só no desfoque', out.cycle.slice(0, 3).map(c => `${c.fowStyle}/${c.blur}`).join() === '1/false,2/true,0/false', out.cycle.slice(0, 3));

  // capturas: tático, volumétrico, desfoque (jogador)
  await P.page.evaluate(() => { document.body.dataset.qa = ''; });
  await pl(`const v = app.scenes.view('${I.tok}'); app.cameras.setMode('iso'); await wait(1500); return 1;`);
  await P.page.screenshot({ path: `${outDir}/x5f-style-tatico.png` });
  await clickStyle('volumetric'); await P.page.waitForTimeout(1500);
  await P.page.screenshot({ path: `${outDir}/x5f-style-volumetrico.png` });
  await P.page.waitForTimeout(1200);
  await P.page.screenshot({ path: `${outDir}/x5f-style-volumetrico2.png` });
  await clickStyle('blur'); await P.page.waitForTimeout(1500);
  await P.page.screenshot({ path: `${outDir}/x5f-style-desfoque.png` });
  // cores (estilo tático)
  await clickStyle('tactical');
  await gm(`[...win().querySelectorAll('button')].find(b => b.title === 'Azul-noite').click(); await wait(1500); return 1;`);
  out.colA = await pl(`await wait(500); const c = atm().fowColor.value; return { hex: st.scene.vision.color, rgb: [c.r, c.g, c.b].map(x => +x.toFixed(3)) };`);
  ck('cor azul-noite chega ao outro cliente (uniform)', out.colA.hex === '#0a1230' && out.colA.rgb[2] > out.colA.rgb[0], out.colA);
  await P.page.screenshot({ path: `${outDir}/x5f-cor-azul.png` });
  await gm(`[...win().querySelectorAll('button')].find(b => b.title === 'Sépia').click(); await wait(1500); return 1;`);
  await P.page.waitForTimeout(600);
  await P.page.screenshot({ path: `${outDir}/x5f-cor-sepia.png` });
  await gm(`[...win().querySelectorAll('button')].find(b => b.title === 'Preto').click(); await wait(800); return 1;`);

  // ---- botões: ver como jogador, limpar explorado, restaurar padrão
  out.prev = await gm(`const b = [...win().querySelectorAll('button')].find(b => b.textContent.includes('Ver como jogador')); app.vision.mode = 'off'; b.click(); await wait(300); const a = app.vision.mode; b.click(); await wait(300); return { a, b: app.vision.mode };`);
  ck('"Ver como jogador" alterna visão do grupo / mestre', out.prev.a === 'party' && out.prev.b === 'off', out.prev);
  out.clr = await gm(`const b = [...win().querySelectorAll('button')].find(b => b.textContent.includes('Limpar explorado')); const t0 = Date.now(); b.click(); await wait(1000); return { at: st.state.fogResetAt?.[st.viewSceneId] || 0, t0 };`);
  ck('"Limpar explorado" reseta a exploração da cena', out.clr.at >= out.clr.t0 - 60000 && out.clr.at > 0, out.clr);
  await gm(`drag('Densidade', 0.3); release(drag('Densidade', 0.3)); typeNum('Raio de visão global', 5); await wait(800); [...win().querySelectorAll('button')].find(b => b.textContent.includes('Restaurar')).click(); await wait(1200); return 1;`);
  out.rest = await pl(`await wait(500); const v = st.scene.vision; return { style: v.style, color: v.color, density: v.density, eb: v.exploredBrightness, gr: v.globalRange, edge: v.edge };`);
  ck('"Restaurar padrão" grava os padrões', out.rest.style === 'tactical' && out.rest.density === 1 && out.rest.gr === 0 && out.rest.eb === 0.28 && out.rest.edge === 0.75 && out.rest.color === '#000000', out.rest);

  // ---- jogador não altera a névoa
  out.hack = await pl(`try { await s.request('scene.update', { id: st.viewSceneId, changes: { 'vision.density': 0.1 } }); return 'aceitou'; } catch (e) { return String(e.message || e); }`);
  await gm(`await wait(600); return 1;`);
  out.hackV = await gm(`return st.scene.vision.density;`);
  ck('servidor recusa scene.update de jogador e a densidade não muda', out.hack !== 'aceitou' && out.hackV === 1, { hack: out.hack, v: out.hackV });

  // ---- erros de console
  const errs = msgs.filter(m => /error|erro/i.test(m) && !/favicon|ResizeObserver|WebGL|GPU stall/i.test(m));
  ck('sem erros de página', errs.length === 0, errs.slice(0, 5));
  const pass = checks.every(c => c.ok);
  return { pass, checks, out, msgs: msgs.slice(0, 20) };
};
