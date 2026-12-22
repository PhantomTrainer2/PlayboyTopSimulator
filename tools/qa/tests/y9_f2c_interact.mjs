// V9 (2.3e) — interagir com objetos em 3ª pessoa e mirando (Y) DESARMADO.
// Jogadora com token desarmado a 1,3 m de uma porta fechada (e de frente para ela). O travamento do ponteiro é simulado
// (o Edge sem janela não trava o ponteiro de verdade): document.pointerLockElement passa a devolver o canvas.
//   E1) mira ligada (Y), ponteiro travado, clique ESQUERDO com a retícula na porta → a porta abre?
//   E2) mira ligada, tecla F → a porta muda?
//   E3) 3ª pessoa sem mira, clique num ponto LIVRE da porta → a porta muda?  E3c) clique na porta onde o PRÓPRIO token está na frente → muda?
//   E5b) mira armada, botões de verdade (mouse.down/up): direito apertado → esquerdo apertado → esquerdo solto → direito solto = 1 ataque
//        com aimed=true e os dois botões soltos no fim (medido por fora: câmera de mira volta a 0 e uma arma automática não dispara sozinha).
// Passa (depois da correção): E1, E2 e E3 mudam o estado da porta em ≤ 1,5 s; e na mira COM arma o clique continua atacando (não interage).
import { joinAsGM, joinAsPlayer, mainEval } from '../lib.mjs';
const ev = async (page, code, t = 90000) => { const r = await mainEval(page, code, t); if (!r.ok) throw new Error(r.e); return r.r; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
// o aviso 'Preparando gráficos' (.warm-overlay) cobre o canvas e engole o clique: espera sumir antes de clicar
let _P = null;
const click = async (x, y) => { for (let i = 0; i < 120 && await _P.page.evaluate(() => !!document.querySelector('.warm-overlay')); i++) await sleep(500); await _P.page.mouse.click(x, y); };
export default async ({ page, browser, base, msgs, outDir }) => {
  const roomId = await joinAsGM(page, base);
  const P = _P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs, () => {
    // ponteiro "travado" simulado (antes do app subir)
    window.__fakeLock = null;
    Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get() { return window.__fakeLock; } });
    Element.prototype.requestPointerLock = function () { window.__fakeLock = this; setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0); return Promise.resolve(); };
    Document.prototype.exitPointerLock = function () { window.__fakeLock = null; setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0); };
  });
  const S = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    const pid = Object.values(st.state.users).find(u => u.name === 'Jogadora').id;
    await st.createEntities([
      createEntity('door', { name: 'Porta QA', a: [1.3, -0.6], b: [1.3, 0.6], state: 'closed' }),
      createEntity('token', { name: 'Heroi', position: [0, 0, 0], facing: 0, ownerIds: [pid], collider: { radius: 0.25, height: 1.7 } }),
    ]);
    await new Promise(r => setTimeout(r, 3000));
    const id = n => Object.values(st.scene.entities).find(e => e.name === n).id;
    return { door: id('Porta QA'), H: id('Heroi') };`);
  const J = JSON.stringify;
  const doorState = () => ev(page, `return window.vtt.store.entity(${J(S.door)}).state;`);
  const closeDoor = async () => { await ev(page, `await window.vtt.store.updateEntity(${J(S.door)}, { state: 'closed' }); return true;`); await sleep(800); };
  // 3ª pessoa de frente para a porta
  const setup = await ev(P.page, `
    const app = window.vtt, cams = app.cameras;
    for (let i = 0; i < 40 && !app.scenes.view(${J(S.H)}); i++) await new Promise(r => setTimeout(r, 250));
    cams.setMode('follow', { view: app.scenes.view(${J(S.H)}) });
    cams.followYaw = -Math.PI / 2;
    await new Promise(r => setTimeout(r, 1200));
    return { mode: cams.mode, armed: !!app.store.entity(${J(S.H)}).equipped?.weaponId };`);
  const out = { setup };
  // E1) mira + clique esquerdo
  out.E1 = { aimOn: await ev(P.page, `const app = window.vtt; const r = app.aim.onKey(true); await new Promise(r => setTimeout(r, 900)); return { r, active: !!app.aim.active, aimCam: !!app.cameras.aimCamOn, locked: document.pointerLockElement === app.engine.canvas };`) };
  // diagnóstico: o que a retícula (centro da tela) atinge e por que a ação passaria ou não
  out.E1.dbg = await ev(P.page, `const app = window.vtt, THREE = await import('three'); const v = app.scenes.view(${J(S.H)});
    const hit = app.scenes.pick(new THREE.Vector2(0, 0), e => e.id !== ${J(S.H)}); const T = app.thirdPerson;
    return { hit: hit ? { name: hit.entity.name, kind: hit.entity.kind, pt: hit.point.toArray().map(n => +n.toFixed(2)) } : null, label: hit ? T.labelFor(hit.entity) : null,
      me: v.displayPos.toArray().map(n => +n.toFixed(2)), blocked: hit ? !!app.reach?.blocked?.(v.e, hit.entity) : null, locked: document.pointerLockElement === app.engine.canvas, canvasIsDom: document.pointerLockElement === app.interaction.dom };`);
  out.E1.before = await doorState();
  await click(650, 425);
  await sleep(1500);
  out.E1.after = await doorState();
  await closeDoor();
  // E2) mira + F
  out.E2 = { before: await doorState(), hint: await ev(P.page, `const el = document.querySelector('.tp-hint'); return el && el.style.display !== 'none' ? el.textContent : null;`) };
  await P.page.keyboard.press('KeyF');
  await sleep(1500);
  out.E2.after = await doorState();
  await closeDoor();
  // E3) sem mira: clique na porta na tela
  await ev(P.page, `window.vtt.aim.set(false); await new Promise(r => setTimeout(r, 900)); return true;`);
  // pontos da porta na tela: um LIVRE (canto de cima, longe do próprio boneco) e um COBERTO pelo próprio token (centro)
  const pt = await ev(P.page, `const app = window.vtt, THREE = await import('three'); const r = app.engine.canvas.getBoundingClientRect();
    const at = (x, y, z) => { const p = new THREE.Vector3(x, y, z).project(app.engine.camera); return { x: Math.round(r.left + (p.x * 0.5 + 0.5) * r.width), y: Math.round(r.top + (-p.y * 0.5 + 0.5) * r.height) }; };
    const pickAt = q => { const v = new THREE.Vector2(((q.x - r.left) / r.width) * 2 - 1, -((q.y - r.top) / r.height) * 2 + 1); const h = app.scenes.pick(v); return h ? (h.entity.name || h.entity.kind) : null; };
    const free = at(1.3, 1.95, 0.45), covered = at(1.3, 1.1, 0);
    return { free, covered, freeHit: pickAt(free), coveredHit: pickAt(covered), aim: !!app.aim.active, look: !!app.cameras.mouseLook };`);
  out.E3 = { pt, before: await doorState(), locked: await ev(P.page, `return { lock: document.pointerLockElement === window.vtt.engine.canvas, aim: !!window.vtt.aim.active, mode: window.vtt.cameras.mode, sel: window.vtt.interaction.tool };`) };
  await click(pt.free.x, pt.free.y);
  await sleep(1500);
  out.E3.after = await doorState();
  await closeDoor();
  out.E3c = { before: await doorState() };
  await click(pt.covered.x, pt.covered.y);
  await sleep(1500);
  out.E3c.after = await doorState();
  await closeDoor();
  // E4) mira desarmada apontando para o CHÃO/vazio (câmera virada para o lado oposto): nenhum menu abre e a porta não muda
  await ev(P.page, `const app = window.vtt; app.aim.set(true); await new Promise(r => setTimeout(r, 1200)); return true;`);
  // tira a porta da frente da retícula (vai para o lado): a mira fica no chão/vazio
  await ev(page, `await window.vtt.store.updateEntity(${J(S.door)}, { a: [1.3, 5], b: [1.3, 6.2], state: 'closed' }); await new Promise(r => setTimeout(r, 1200)); return true;`);
  await click(650, 425);
  await sleep(1200);
  out.E4 = { locked: await ev(P.page, `return document.pointerLockElement === window.vtt.engine.canvas;`), menu: await ev(P.page, `return !!document.querySelector('.ctx-menu');`), door: await doorState() };
  // E4w) (parede não é 'pickable' para o jogador: o pick devolve null — nenhum alvo, nenhum menu) mesma mira vazia, agora com uma PAREDE (x = -1,3) na frente da retícula: não abre menu nenhum e nada muda
  await ev(page, `const { createEntity } = await import('/js/shared/entities.js'); await window.vtt.store.createEntities([createEntity('wall', { a: [1.3, -2], b: [1.3, 2], height: 3, thickness: 0.2 })]); await new Promise(r => setTimeout(r, 1500)); return true;`);
  out.E4w = { hit: await ev(P.page, `const app = window.vtt, THREE = await import('three'); const h = app.scenes.pick(new THREE.Vector2(0, 0), e => e.id !== ${J(S.H)}); return h ? { kind: h.entity.kind, label: app.thirdPerson.labelFor(h.entity) } : null;`) };
  await click(650, 425);
  await sleep(1200);
  out.E4w.menu = await ev(P.page, `return !!document.querySelector('.ctx-menu');`);
  out.E4w.door = await doorState();
  // a porta volta para a frente da retícula e a parede sai
  await ev(page, `const st = window.vtt.store; await st.updateEntity(${J(S.door)}, { a: [1.3, -0.6], b: [1.3, 0.6], state: 'closed' }); const w = Object.values(st.scene.entities).find(e => e.kind === 'wall'); if (w) await st.deleteEntities?.([w.id]); await new Promise(r => setTimeout(r, 1200)); return true;`);
  // E5) mira ARMADA (adaga) apontando para a porta: o clique continua ATACANDO (attackWith) e a porta NÃO abre
  await ev(page, `await window.vtt.store.updateEntity(${J(S.H)}, { equipped: { weaponId: 'tpl:adaga' } }); return true;`);
  await ev(P.page, `const app = window.vtt; window.__atk = 0; const w = app.arms.action.attackWith.bind(app.arms.action); app.arms.action.attackWith = (...a) => { window.__atk++; return w(...a); };
    await new Promise(r => setTimeout(r, 1500)); return true;`);
  out.E5 = { armed: await ev(P.page, `return { w: !!window.vtt.arms.resolve(window.vtt.store.entity(${J(S.H)}).equipped?.weaponId) };`), before: await doorState() };
  await click(650, 425);
  await sleep(1200);
  out.E5.after = await doorState();
  out.E5.attacks = await ev(P.page, `return window.__atk;`);
  await P.page.screenshot({ path: `${outDir}/e3.png` }).catch(() => { });
  // E5b) segurar o direito e clicar o esquerdo (o 2º botão não gera pointerdown: só o mousedown)
  await ev(P.page, `const app = window.vtt; window.__shots = []; const w = app.arms.action.attackWith.bind(app.arms.action); app.arms.action.attackWith = (id, p, o) => { window.__shots.push({ aimed: !!o?.aimed }); return w(id, p, o); };
    window.__dom = []; for (const t of ['pointerdown', 'mousedown', 'mouseup']) window.addEventListener(t, e => window.__dom.push(t + ':' + e.button), true);
    await new Promise(r => setTimeout(r, 1500)); return true;`);
  await P.page.mouse.move(650, 425);
  await P.page.mouse.down({ button: 'right' }); await sleep(600);
  const aimHeld = await ev(P.page, `return +(window.vtt.cameras.aim || 0).toFixed(3);`);
  await P.page.mouse.down({ button: 'left' }); await sleep(120);
  await P.page.mouse.up({ button: 'left' }); await sleep(250);
  await P.page.mouse.up({ button: 'right' }); await sleep(1200);
  out.E5b = await ev(P.page, `return { shots: window.__shots.slice(), dom: window.__dom.slice(), aimAfter: +(window.vtt.cameras.aim || 0).toFixed(3), engaged: !!window.vtt.aim.engaged };`);
  out.E5b.aimHeld = aimHeld;
  // esquerdo solto de verdade? com arma automática na mão, um botão "preso" dispararia a cada quadro sem ninguém apertar
  await ev(page, `await window.vtt.store.updateEntity(${J(S.H)}, { equipped: { weaponId: 'tpl:fuzil' } }); return true;`);
  await sleep(2500);
  out.E5b.autoIdle = await ev(P.page, `const n = window.__shots.length; await new Promise(r => setTimeout(r, 1500)); return { antes: n, depois: window.__shots.length, automatic: !!window.vtt.arms.resolve(window.vtt.store.entity(${J(S.H)}).equipped?.weaponId)?.automatic };`);
  // controle positivo da medida: com o esquerdo SEGURADO o fuzil dispara repetido; solto, para
  await P.page.mouse.down({ button: 'left' }); await sleep(1500);
  const held = await ev(P.page, `return window.__shots.length;`);
  await P.page.mouse.up({ button: 'left' }); await sleep(600);
  const rel = await ev(P.page, `const n = window.__shots.length; await new Promise(r => setTimeout(r, 1500)); return { antes: n, depois: window.__shots.length };`);
  out.E5b.autoHeld = { antes: out.E5b.autoIdle.depois, segurando: held, solto: rel };
  const pass = { E1_click: out.E1.before === 'closed' && out.E1.after === 'open', E2_F: out.E2.before === 'closed' && out.E2.after === 'open', E3_click3p: out.E3.before === 'closed' && out.E3.after === 'open', E3c_clickThroughOwnToken: out.E3c.before === 'closed' && out.E3c.after === 'open',
    E4_aimGroundNoMenu: out.E4.locked && !out.E4.menu && out.E4.door === 'closed', E4w_aimWallNoMenu: (out.E4w.hit === null || out.E4w.hit.kind === 'wall') && !out.E4w.menu && out.E4w.door === 'closed', E5_armedStillAttacks: out.E5.armed.w && out.E5.before === 'closed' && out.E5.after === 'closed' && out.E5.attacks >= 1,
    E5b_rightThenLeft: out.E5b.engaged && out.E5b.shots.length === 1 && out.E5b.shots[0].aimed === true && out.E5b.aimHeld > 0.3 && out.E5b.aimAfter < 0.05 && out.E5b.autoIdle.automatic && out.E5b.autoIdle.depois === out.E5b.autoIdle.antes
      && out.E5b.autoHeld.segurando - out.E5b.autoHeld.antes >= 2 && out.E5b.autoHeld.solto.depois === out.E5b.autoHeld.solto.antes };
  return { S, out, pass, PASS: Object.values(pass).every(Boolean) };
};
