// V8 C2 (2.4g) — olho mágico: abre e fecha devolvendo câmera/modo/fov/near; nenhum programa de shader novo ao ativar;
// movimento do token travado; ESC e botão direito saem; névoa de guerra só mostra o lado de fora junto à porta.
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
export default async ({ page, browser, base, outDir, msgs }) => {
  globalThis.__outDir = outDir;
  const roomId = await joinAsGM(page, base);
  const out = {}, checks = [];
  const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); };
  const P = await joinAsPlayer(browser, base, roomId, 'Espiã', msgs);
  const ev = async (pg, code, t) => { const r = await mainEval(pg, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
  const PRE = `const app = window.vtt, st = app.store, s = app.socket; const wait = ms => new Promise(r => setTimeout(r, ms)); `;
  const gm = (code, t) => ev(page, PRE + code, t);
  const pl = (code, t) => ev(P.page, PRE + code, t);
  out.setup = await gm(`
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.role === 'player').id;
    const list = [
      createEntity('wall', { name: 'Parede', a: [-8, 0], b: [8, 0], height: 3, thickness: 0.2, material: 'brick' }),
      createEntity('wall', { name: 'Parede2', a: [-8, 0], b: [-8, 6], height: 3, thickness: 0.2, material: 'brick' }),
      createEntity('wall', { name: 'Parede3', a: [8, 0], b: [8, 6], height: 3, thickness: 0.2, material: 'brick' }),
      createEntity('wall', { name: 'Parede4', a: [-8, 6], b: [8, 6], height: 3, thickness: 0.2, material: 'brick' }),
      createEntity('door', { name: 'Porta de madeira', a: [-1, 0], b: [0, 0], height: 2.2, state: 'closed', doorType: 'wood' }),
      createEntity('door', { name: 'Porta de vidro', a: [2, 0], b: [3, 0], height: 2.2, state: 'closed', doorType: 'glass' }),
      createEntity('token', { name: 'Espiã', position: [-0.5, 0, 1.2], ownerIds: [pid], vision: { enabled: true, range: 40, mode: 'normal' } }),
      createEntity('token', { name: 'Vizinho', position: [-0.5, 0, -3], disposition: 'hostile' }),
      createEntity('token', { name: 'Longe', position: [-0.5, 0, -30], disposition: 'hostile' }),
    ];
    await st.createEntities(list);
    await wait(2500);
    const E = n => Object.values(st.scene.entities).find(e => e.name === n)?.id;
    return { wood: E('Porta de madeira'), glass: E('Porta de vidro'), tok: E('Espiã'), nei: E('Vizinho'), far: E('Longe') };`);
  const I = out.setup;
  await P.page.waitForTimeout(9000); // o passe do olho mágico é pré-compilado no ócio
  await pl(`const v = app.scenes.view('${I.tok}'); app.cameras.setMode('follow', { view: v }); await wait(1500); return 1;`);

  const snap = `
    const c = app.cameras, cam = app.engine.camera;
    return { mode: c.mode, fov: cam.fov, near: cam.near, pos: cam.position.toArray(), ctl: c.controls.enabled, peeking: c.peeking, progs: app.engine.renderer.info.programs.length, pipe: app.engine.postfx.composer.passes.filter(p => p !== app.engine.postfx.peepPass).map(p => app.engine.renderer.properties.get(p.material || p._fsQuad?.material || {})?.currentProgram?.id ?? null).join(','), keys: app.engine.renderer.info.programs.map(p => p.id + ':' + p.cacheKey.replace(/function[^]*$/, '').slice(0, 110)), tgt: c.controls.target.toArray() };`;
  const near3 = (a, b, e = 1e-3) => a.every((x, i) => Math.abs(x - b[i]) < e);

  // 0) ativar só a lente (sem mexer na câmera): nenhum programa novo, depois de pré-compilada no ócio
  out.ready = await pl(`for (let i = 0; i < 40 && !app.engine.postfx.peepPass?._ready; i++) await wait(500); return !!app.engine.postfx.peepPass?._ready;`, 40000);
  out.lens = await pl(`const f = app.engine.postfx, R = app.engine.renderer; const all0 = new Set(R.info.programs.map(x => x.id)); const mats = f.composer.passes.map(p => p.material || p._fsQuad?.material || null); const keys = () => mats.map(m => m ? (R.properties.get(m).currentProgram?.id) : null); const k0 = keys(); const n0 = R.info.programs.length; f.setPeephole(1); await wait(1500); const n1 = R.info.programs.length; const k1 = keys(); const nw = R.info.programs.filter(x => !all0.has(x.id)).map(x => x.id + ':' + x.cacheKey.slice(0, 60)); const fam = R.info.programs.filter(x => x.cacheKey.startsWith('44,45,')).map(x => x.id + ':' + x.cacheKey.replace(/function[^]*$/, '').split(',').map((t, i) => t + '').join(',').replace(/(false,)+/g, 'F,')); f.setPeephole(0); await wait(600); return { n0, n1, n2: R.info.programs.length, k0, k1, nw, fam };`, 20000);
  ck('lente pré-compilada no ócio', out.ready === true, out.ready);
  ck('ligar/desligar só a lente não cria programa novo', out.lens.n1 === out.lens.n0 && out.lens.n2 === out.lens.n0, out.lens);

  // 1) menu e eligibilidade
  out.menu = await pl(`const e = st.entity('${I.wood}'); return app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } }).filter(x => x.label).map(x => x.label);`);
  ck('menu da porta de madeira oferece o olho mágico', out.menu.some(l => /olho m/i.test(l)), out.menu);
  out.menuGlass = await pl(`const e = st.entity('${I.glass}'); return app.contextMenuProviders.flatMap(fn => { try { return fn({ entity: e }) || []; } catch { return []; } }).filter(x => x.label).map(x => x.label);`);
  ck('porta de vidro não tem olho mágico', !out.menuGlass.some(l => /olho m/i.test(l)), out.menuGlass);
  out.ring = await pl(`const v = app.scenes.view('${I.wood}'); return v.parts?.peep || null;`);
  ck('anel do olho mágico desenhado na folha', !!out.ring && out.ring.y > 1, out.ring);

  // 2) sem token perto: recusado (jogador longe)
  // 3) entrar: estado antes/depois, programas, fov
  out.before = await pl(snap);
  out.nei0 = await pl(`return app.scenes.view('${I.nei}')?.root.visible;`);
  out.far0 = await pl(`return app.scenes.view('${I.far}')?.root.visible;`);
  out.start = await pl(`return app.peephole.start(st.entity('${I.wood}'));`);
  await P.page.waitForTimeout(1800);
  out.during = await pl(snap);
  out.nei1 = await pl(`return app.scenes.view('${I.nei}')?.root.visible;`);
  out.far1 = await pl(`return app.scenes.view('${I.far}')?.root.visible;`);
  out.pass = await pl(`const p = app.engine.postfx.peepPass; return { enabled: p?.enabled, amount: p?.uniforms.amount.value, ready: p?._ready };`);
  out.newProgs = out.during.keys.filter(k => !out.before.keys.includes(k));
  ck('olho mágico abre (câmera em 1ª pessoa, lente larga)', out.start === true && out.during.peeking && out.during.fov > 90 && out.during.near < 0.05, out.during);
  ck('câmera fica no furo, na altura do olho mágico', Math.abs(out.during.pos[0] + 0.5) < 0.05 && Math.abs(out.during.pos[2]) < 0.2 && out.during.pos[1] > 1.2 && out.during.pos[1] < 1.9, out.during.pos);
  ck('passe da lente ligado e já pré-compilado', out.pass.enabled && out.pass.amount > 0.95 && out.pass.ready, out.pass);
  ck('os passes de pós-processo usam só programas JÁ compilados antes de espiar (nenhum compilado na ativação) (o total só cresce com material que aparece na vista, ex. o vizinho antes oculto pela névoa)', out.during.pipe.split(',').every(id => !id || out.before.keys.some(k => k.startsWith(id + ':'))), { antes: out.before.progs, durante: out.during.progs, pipeAntes: out.before.pipe, pipeDurante: out.during.pipe });
  ck('névoa: vê o vizinho do lado de fora só pelo olho mágico; o distante continua oculto', out.nei0 === false && out.nei1 === true && out.far1 === false, { nei0: out.nei0, nei1: out.nei1, far0: out.far0, far1: out.far1 });
  await P.page.screenshot({ path: `${outDir}/x5c2-peep-open.png` });

  // 4) mouse olha ±35°: o ângulo da câmera muda e é limitado
  out.dir0 = await pl(`const d = new (await import('three')).Vector3(); app.engine.camera.getWorldDirection(d); return d.toArray();`);
  await P.page.mouse.move(1290, 425);
  await P.page.waitForTimeout(300);
  out.dir1 = await pl(`const d = new (await import('three')).Vector3(); app.engine.camera.getWorldDirection(d); return d.toArray();`);
  const ang = Math.acos(Math.max(-1, Math.min(1, out.dir0[0] * out.dir1[0] + out.dir0[1] * out.dir1[1] + out.dir0[2] * out.dir1[2]))) * 180 / Math.PI;
  ck('mouse na borda gira o olhar até ~35° (limitado)', ang > 25 && ang <= 36.5, { ang, dir0: out.dir0, dir1: out.dir1 });
  await P.page.screenshot({ path: `${outDir}/x5c2-peep-look.png` });
  await P.page.mouse.move(650, 425);

  // 5) movimento do token travado
  out.pos0 = await pl(`return st.entity('${I.tok}').position.slice();`);
  out.gate = await pl(`return app.interaction.moveGate(st.entity('${I.tok}'));`);
  await P.page.keyboard.down('KeyW'); await P.page.waitForTimeout(700); await P.page.keyboard.up('KeyW');
  await P.page.waitForTimeout(500);
  out.pos1 = await pl(`return st.entity('${I.tok}').position.slice();`);
  ck('movimento travado (moveGate recusa e WASD não move)', out.gate?.ok === false && Math.hypot(out.pos1[0] - out.pos0[0], out.pos1[2] - out.pos0[2]) < 0.02, { gate: out.gate, p0: out.pos0, p1: out.pos1 });

  // 6) ESC sai e restaura tudo
  await P.page.keyboard.press('Escape');
  await P.page.waitForTimeout(900);
  out.afterEsc = await pl(snap);
  const same = (a, b) => a.mode === b.mode && Math.abs(a.fov - b.fov) < 1e-6 && Math.abs(a.near - b.near) < 1e-6 && near3(a.pos, b.pos, 0.2) && a.ctl === b.ctl;
  ck('ESC sai e restaura modo/fov/near/controles', !out.afterEsc.peeking && same(out.before, out.afterEsc) && out.afterEsc.pipe.split(',').every(id => !id || out.before.keys.some(k => k.startsWith(id + ':'))), { antes: out.before, depois: out.afterEsc });
  out.passOff = await pl(`const p = app.engine.postfx.peepPass; return { enabled: p?.enabled, amount: p?.uniforms.amount.value };`);
  ck('lente desligada depois de sair (nada desenhado)', out.passOff.enabled === false, out.passOff);
  out.nei2 = await pl(`return app.scenes.view('${I.nei}')?.root.visible;`);

  // 7) botão direito sai
  out.start2 = await pl(`return app.peephole.start(st.entity('${I.wood}'));`);
  await P.page.waitForTimeout(1200);
  out.during2 = await pl(snap);
  ck('2ª ativação: total de programas igual ao da 1ª (o aumento da 1ª foi conteúdo novo na vista, não a lente)', out.during2.progs === out.during.progs, { p1: out.during.progs, p2: out.during2.progs });
  await P.page.mouse.click(650, 425, { button: 'right' });
  await P.page.waitForTimeout(900);
  out.afterRight = await pl(snap);
  ck('botão direito sai e restaura', out.start2 === true && !out.afterRight.peeking && same(out.before, out.afterRight), { antes: out.before, depois: out.afterRight });
  await P.page.waitForTimeout(400);
  out.menuOpen = await P.page.evaluate(() => !!document.querySelector('.ctx-menu'));
  ck('botão direito ao sair NÃO abre o menu de contexto', out.menuOpen === false, out.menuOpen);

  // 8) longe da porta: recusa
  out.farTry = await gm(`const e = st.entity('${I.wood}'); return app.peephole.isPeepDoor(e);`);
  // porta aberta não serve (olho mágico só fechada)
  out.open = await gm(`await st.updateEntity('${I.wood}', { state: 'open' }).catch(e => e.message); await wait(600); return st.entity('${I.wood}').state;`).catch(e => String(e));
  // 9) o mestre também espia, de qualquer lado
  await gm(`await st.updateEntity('${I.wood}', { state: 'closed' }).catch(() => {}); await wait(500); return 1;`).catch(() => {});
  out.gmStart = await gm(`return app.peephole.start(st.entity('${I.wood}'));`);
  await page.waitForTimeout(800);
  out.gmPeek = await gm(snap);
  await page.screenshot({ path: `${outDir}/x5c2-peep-gm.png` });
  await gm(`app.peephole.stop(); await wait(600); return 1;`);
  out.gmAfter = await gm(snap);
  ck('mestre espia e sai restaurando', out.gmStart === true && out.gmPeek.peeking && !out.gmAfter.peeking && out.gmAfter.fov === out.before.fov, { gmStart: out.gmStart, peek: out.gmPeek.peeking, after: out.gmAfter });

  const pass = checks.every(c => c.ok);
  return { pass, checks, out, msgs: msgs.slice(0, 20) };
};
