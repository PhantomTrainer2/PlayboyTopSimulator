// V8 S2 (1.4a/1.4b/1.3c) no app de verdade: registro único sem duplicados, tecla 1 só troca de câmera, Q dispara a
// habilidade 1, rebind recusa (alerta na interface, nada é salvo), jogador com NPC selecionado + 3 → câmera no próprio token.
// Uso: cd tools/qa && node run.mjs http://localhost:3902 tests/x5_s2_keys.mjs out/x5s2keys
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = { roomId, checks: {} };
  const ck = (n, v) => { out.checks[n] = !!v; };
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  out.setup = (await mainEval(page, `
    const app = window.vtt, st = app.store; const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const r = await st.createEntities([createEntity('token', { name: 'Heroína', position: [0, 0, 0], ownerIds: [pid] }), createEntity('token', { name: 'NPC Alheio', position: [3, 0, 0] })]);
    return { pid, ids: r.ids };`)).r;
  await P.page.waitForTimeout(1500);
  const [ownId, npcId] = out.setup.ids;

  // 1) registro único em ambos os papéis: zero duplicados (fora aliases), zero reservados/fixos
  const audit = pg => mainEval(pg, `
    const app = window.vtt; const K = await import('/js/engine/keys.js');
    const seen = new Map(), dups = [], bad = [];
    for (const a of app.keys.actions.values()) {
      if (a.alias) continue;
      for (const k of a.keys) {
        const c = K.conflictKey(k);
        if (K.isBrowserReserved(k)) bad.push([a.id, k, 'browser']);
        else if (K.fixedOf(k)) bad.push([a.id, k, 'fixa']);
        if (seen.has(c)) dups.push([a.id, seen.get(c), k]); else seen.set(c, a.id);
      }
    }
    return { n: app.keys.actions.size, aliases: [...app.keys.actions.values()].filter(a => a.alias).map(a => a.id + '→' + a.alias), dups, bad,
      tabela: K.auditBinds(K.DEFAULT_BINDS), labels: Object.fromEntries(['interact', 'veh.enter', 'class.slot1', 'class.slot6', 'camera.follow', 'move.flip', 'act.mode', 'undo', 'animal.attack'].map(i => [i, app.keys.label(i)])) };`);
  out.gmAudit = (await audit(page)).r; out.pAudit = (await audit(P.page)).r;
  ck('registro_gm_sem_duplicados', !out.gmAudit.dups.length && !out.gmAudit.bad.length && !out.gmAudit.tabela.length);
  ck('registro_jogador_sem_duplicados', !out.pAudit.dups.length && !out.pAudit.bad.length);

  // 1b) toda ação com tecla tem ouvinte (nenhuma tecla ficou 'morta' depois da migração)
  out.orfas = (await mainEval(page, `const K = window.vtt.keys; return [...K.actions.values()].filter(a => (a.alias ? K.keysOf(a.id) : a.keys).length && !(K._handlers.get('down:' + a.id)?.size)).map(a => a.id);`)).r;
  // teclas SEGURADAS (lidas por isDown a cada quadro) não têm ouvinte de evento — são esperadas
  const held = /^(move.(forward|back|left|right|run)|camera.(rotL|rotR|free.up|free.down)|veh.(up|down))$/;
  ck('toda_acao_com_tecla_tem_ouvinte', out.orfas.filter(i => !held.test(i)).length === 0);

  // 2) tecla 1 só troca a câmera; Q dispara a habilidade 1; Ctrl+Z não dispara a habilidade 3
  const spy = pg => mainEval(pg, `
    const app = window.vtt; window.__hits = [];
    for (const id of ['class.slot1', 'class.slot3', 'camera.orbit', 'undo', 'interact', 'animal.attack', 'act.mode']) app.keys.on(id, () => { window.__hits.push(id); return false; });
    return Object.fromEntries(['class.slot1', 'class.slot3'].map(i => [i, app.keys._handlers.get('down:' + i)?.size || 0]));`);
  out.handlers = (await spy(page)).r;
  ck('habilidade_de_classe_tem_handler_real', out.handlers['class.slot1'] >= 2); // o do módulo de classes + o espião
  const hits = async pg => (await mainEval(pg, `const h = window.__hits.slice(); window.__hits.length = 0; return h;`)).r;
  await page.mouse.move(600, 400); await page.mouse.click(600, 400); // foco no canvas
  await mainEval(page, `window.__hits.length = 0; return 1;`);
  await page.keyboard.press('Digit1'); out.k1 = await hits(page);
  out.cam1 = (await mainEval(page, `return window.vtt.cameras.mode`)).r;
  await page.keyboard.press('KeyQ'); out.kq = await hits(page);
  await page.keyboard.press('KeyZ'); out.kz = await hits(page);
  await page.keyboard.press('KeyF'); out.kf = await hits(page);
  await page.keyboard.press('KeyR'); out.kr = await hits(page);
  ck('tecla1_so_camera', out.k1.join() === 'camera.orbit' && out.cam1 === 'orbit');
  ck('Q_dispara_slot1', out.kq.join() === 'class.slot1');
  ck('Z_dispara_slot3', out.kz.join() === 'class.slot3');
  ck('F_interagir_R_animal', out.kf.includes('interact') && out.kr.includes('animal.attack'));

  // 3) rebind recusa (alerta na interface, nada salvo)
  out.rebind = (await mainEval(page, `
    const app = window.vtt; const root = app.keys.renderSettings((await import('/js/ui/dom.js')).h);
    document.body.append(root);
    const row = [...root.querySelectorAll('.key-row')].find(r => r.querySelector('.form-label')?.textContent.startsWith('Habilidade de classe 1'));
    const btn = row.querySelector('.key-btn'); const warn = () => row.nextElementSibling;
    const key = (code, o = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...o }));
    const tries = {};
    const attempt = (name, code, o) => { btn.click(); key(code, o); tries[name] = { warn: warn().textContent, shown: warn().style.display !== 'none', btn: btn.textContent, keys: app.keys.keysOf('class.slot1').join() }; };
    attempt('dup', 'KeyF'); attempt('camera', 'Digit2'); attempt('navegador', 'KeyW', { ctrlKey: true }); attempt('f5', 'F5'); attempt('f11', 'F11'); attempt('mesa', 'F1'); attempt('mesa2', 'F2');
    // Esc cancela a captura; capturando de novo, aceita uma tecla livre
    btn.click(); key('Numpad7'); tries.livre = { keys: app.keys.keysOf('class.slot1').join(), btn: btn.textContent, saved: localStorage.getItem('vtt:keys:v2') };
    // reset volta ao padrão
    row.querySelector('button.mini').click(); tries.reset = app.keys.keysOf('class.slot1').join();
    root.remove();
    return tries;`)).r;
  const R = out.rebind;
  ck('rebind_dup_alerta_e_nao_salva', R.dup.shown && /em uso/.test(R.dup.warn) && R.dup.keys === 'KeyQ' && R.camera.shown && R.camera.keys === 'KeyQ');
  ck('rebind_navegador_alerta', R.navegador.shown && /navegador/.test(R.navegador.warn) && R.f5.shown && R.f11.shown && R.navegador.keys === 'KeyQ');
  ck('rebind_mesa_alerta', R.mesa.shown && /reservada da mesa/.test(R.mesa.warn) && R.mesa.keys === 'KeyQ');
  ck('rebind_livre_salva_e_reset', R.livre.keys === 'Numpad7' && /Numpad7/.test(R.livre.saved || '') && R.reset === 'KeyQ');
  // sem armadilha de teclado: captura aberta + tecla recusada + painel fechado → o jogo volta a receber as teclas; clicar 2× não empilha
  out.trap = (await mainEval(page, `
    const app = window.vtt; const root = app.keys.renderSettings((await import('/js/ui/dom.js')).h); document.body.append(root);
    const row = [...root.querySelectorAll('.key-row')].find(r => r.querySelector('.form-label')?.textContent.startsWith('Habilidade de classe 1'));
    const btn = row.querySelector('.key-btn');
    const key = (code, o = {}) => { const ev = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...o }); document.body.dispatchEvent(ev); return ev; }; // alvo = body (como numa tecla real; no alvo window o stopPropagation não segura os outros ouvintes)
    window.__hits.length = 0;
    btn.click(); key('KeyF'); btn.click(); btn.click();
    const duringCapture = key('KeyQ').defaultPrevented; // capturando: Q seria uma tentativa de tecla (livre? não: é o próprio padrão) — só confere que o jogo não recebeu
    const gameGotKeyWhileCapturing = window.__hits.includes('class.slot1');
    btn.click(); key('KeyF'); // recusada, captura segue aberta
    root.remove();            // painel fechado/removido com a captura aberta
    window.__hits.length = 0;
    const ev = key('KeyQ');
    const r1 = { hitsAfterRemove: window.__hits.slice(), prevented: ev.defaultPrevented };
    // clique fora também cancela
    const root2 = app.keys.renderSettings((await import('/js/ui/dom.js')).h); document.body.append(root2);
    const b2 = [...root2.querySelectorAll('.key-btn')][0]; b2.click();
    window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); window.__hits.length = 0; key('KeyQ');
    const r2 = { hitsAfterOutsideClick: window.__hits.slice(), label: b2.textContent };
    root2.remove();
    return { duringCapture, gameGotKeyWhileCapturing, ...r1, ...r2 };`)).r;
  ck('captura_nao_prende_o_teclado', out.trap.gameGotKeyWhileCapturing === false && out.trap.hitsAfterRemove.includes('class.slot1') && out.trap.hitsAfterOutsideClick.includes('class.slot1'));

  // painel de atalhos lista tudo (screenshot)
  await mainEval(page, `const app = window.vtt; const i = app.sideTabs.buttons.findIndex(b => b.title === 'Ajustes'); app.sideTabs.select(i); await new Promise(r => setTimeout(r, 400)); const d = document.querySelector('details.keys-box'); if (d) { d.open = true; d.scrollIntoView(); } return !!d;`);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${outDir}/x5s2-atalhos.png` });
  out.painel = (await mainEval(page, `const rows = [...document.querySelectorAll('.keys-box .key-row')]; return { linhas: rows.length, fixas: [...document.querySelectorAll('.keys-box .form-section')].map(s => s.textContent).slice(-1)[0], alias: document.querySelectorAll('.keys-box .key-alias').length };`)).r;
  ck('painel_lista_tudo', out.painel.linhas >= 60 && out.painel.alias >= 8 && /fixas/.test(out.painel.fixas));

  // 4) 1.3c: jogador com o NPC selecionado + 3 → câmera no PRÓPRIO token (nunca no NPC); mestre continua livre
  out.p3 = (await mainEval(P.page, `
    const app = window.vtt, it = app.interaction;
    const r = {};
    it.select(['${npcId}']); r.sel = [...it.selected];
    app.setCameraMode('follow');
    r.follow = app.cameras.followTarget?.e?.id || null; r.mode = app.cameras.mode;
    app.setCameraMode('orbit'); it.select([]);
    app.setCameraMode('follow'); r.follow2 = app.cameras.followTarget?.e?.id || null;
    app.setCameraMode('orbit'); it.select(['${ownId}']); app.setCameraMode('follow'); r.follow3 = app.cameras.followTarget?.e?.id || null;
    app.setCameraMode('orbit');
    // pela tecla (como o jogador faria)
    it.select(['${npcId}']);
    return r;`)).r;
  await P.page.mouse.click(500, 300);
  await P.page.keyboard.press('Digit3');
  await P.page.waitForTimeout(300);
  out.p3key = (await mainEval(P.page, `return { follow: window.vtt.cameras.followTarget?.e?.id || null, mode: window.vtt.cameras.mode };`)).r;
  ck('jogador_NPC_selecionado_3_vai_no_proprio', out.p3.follow === ownId && out.p3.follow2 === ownId && out.p3.follow3 === ownId && out.p3key.follow === ownId);
  out.gm3 = (await mainEval(page, `
    const app = window.vtt, it = app.interaction; it.select(['${npcId}']); app.setCameraMode('follow'); const f = app.cameras.followTarget?.e?.id; app.setCameraMode('orbit'); return f;`)).r;
  ck('mestre_continua_livre', out.gm3 === npcId);

  // Ctrl+Z desfaz (registro) e NÃO dispara a habilidade 3 — por último, porque desfaz a criação dos tokens do teste
  await mainEval(page, 'window.__hits.length = 0; return 1;');
  await page.mouse.click(600, 400);
  await page.keyboard.press('Control+KeyZ'); out.kcz = await hits(page);
  ck('CtrlZ_so_desfaz_nao_dispara_slot3', out.kcz.join() === 'undo');

  await P.ctx.close();
  out.errors = msgs.filter(m => /pageerror|\[error\]|P error/i.test(m)).slice(0, 25);
  out.pass = Object.values(out.checks).every(Boolean) && !out.errors.length;
  return out;
};
