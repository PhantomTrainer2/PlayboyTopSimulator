// V9 (3.2d) — o que se VÊ no hidrante (navegador, mestre).
// Uso: node run.mjs http://localhost:<porta> tests/y9_f3b_hidrante_vis.mjs out/y9_f3b_hidrante_vis
// "Antes": rodar contra um servidor subido de uma cópia do 126c3ed (ele serve o cliente antigo).
//  1) hidrante quebrado mostra o cano rasgado, o corpo some e a água nasce a ≤ 0,15 m da boca (medida pela geometria);
//  2) consertar devolve o corpo e tira o cano; 3) carregado, nasce o cano (primitiva própria) e a água sai dele, não do
//  hidrante levado; 4) arrastado pelo mestre com o mouse, o jorro acompanha o modelo; 5) nenhum shader novo em quadro.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, look } from './v5k_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

// gotas do emissor do banheiro (render.js lê app.bathroom.render.emit a cada chamada) e a boca medida nos vértices
const HELPERS = `
  const app = window.vtt, R = app.bathroom.render, emit0 = R.emit;
  window.__drops = null;
  R.emit = function (x, y, z, vx, vy, vz, ...a) { if (window.__drops && window.__drops.length < 6000) window.__drops.push([x, y, z, vx, vy, vz]); return emit0.call(this, x, y, z, vx, vy, vz, ...a); };
  const V3 = app.engine.camera.position.constructor;
  window.__h = {
    async record(ms) { window.__drops = []; await new Promise(r => setTimeout(r, ms)); const d = window.__drops; window.__drops = null; return d; },
    /** Boca: para cada um de 24 setores, o vértice mais alto a até 14 cm do eixo; a média deles. */
    mouth(obj, axis) {
      const top = new Array(24).fill(null), p = new V3();
      obj.updateWorldMatrix(true, true);
      obj.traverse(o => {
        if (!o.isMesh) return;
        const a = o.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) {
          p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld);
          const dx = p.x - axis.x, dz = p.z - axis.z;
          if (Math.hypot(dx, dz) > 0.14 || p.y - axis.y < 0.075) continue;
          const k = Math.floor((Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2) * 24) % 24;
          if (!top[k] || p.y > top[k][1]) top[k] = [p.x, p.y, p.z];
        }
      });
      const l = top.filter(Boolean);
      return l.length < 12 ? null : [0, 1, 2].map(j => l.reduce((s, v) => s + v[j], 0) / l.length);
    },
    stub(id) { return app.scenes.view(id)?.root?.children.find(c => c.name === 'hydrantPipe') || null; },
  };
  return true;`;

export default async ({ page, base, outDir, msgs }) => {
  const S = {}, checks = {};
  const check = (n, v) => { checks[n] = !!v; };
  await joinAsGM(page, base);
  const waitFor = async (code, ms = 20000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(page, code)) return true; await sleep(250); } return false; };
  const req = (t, p) => ev(page, `try { const r = await window.vtt.socket.request('${t}', { sceneId: window.vtt.store.viewSceneId, ...${JSON.stringify(p)} }); return { ok: true, r }; } catch (e) { return { ok: false, e: e.message }; }`);

  // botão direito de verdade sobre um ponto do mundo → rótulos do menu que abriu
  const menuAt = async (x, y, z) => {
    const at = await ev(page, `const app = window.vtt, cam = app.engine.camera, r = app.engine.canvas.getBoundingClientRect(); cam.updateMatrixWorld();
      const p = new cam.position.constructor(${x}, ${y}, ${z}).project(cam); return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height];`);
    await page.mouse.move(at[0], at[1]);
    await sleep(200);
    await page.mouse.click(at[0], at[1], { button: 'right' });
    await sleep(600);
    const read = () => ev(page, `return [...document.querySelectorAll('.ctx-menu .ctx-header, .ctx-menu .ctx-item')].map(b => b.textContent.trim());`);
    const labels = await read();
    // as ações do mestre ficam no submenu "Hidrante (mestre)": abre e junta os rótulos
    if (await ev(page, `const b = [...document.querySelectorAll('.ctx-menu .ctx-item')].find(b => b.textContent.includes('Hidrante (mestre)')); b?.click(); return !!b;`)) { await sleep(400); labels.push(...await read()); }
    await ev(page, `document.querySelectorAll('.ctx-menu').forEach(m => m.remove()); return 1;`);
    return labels;
  };
  const has = (l, rx) => l.some(t => rx.test(t));

  await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.updateScene(st.viewSceneId, { 'environment.timeSpeed': 0, 'environment.timeOfDay': 11, 'vision.fogOfWar': false, weather: { type: 'none', intensity: 0 } });
    const h = (id, x, ry) => createEntity('prop', { id, name: id, primitive: 'pack:fire-hydrant', position: [x, 0, 0], rotation: [0, ry, 0], collider: 'box' });
    await st.createEntities([h('qaA', 0, 0.7), h('qaB', 14, 0), h('qaC', -14, 0),
      createEntity('token', { id: 'qaT', name: 'Carregador', position: [15.4, 0, 0], collider: { radius: 0.25, height: 1.7 } })]);
    return true;`);
  check('views', await waitFor(`const s = window.vtt.scenes; return ['qaA', 'qaB', 'qaC'].every(i => s.view(i)?.content);`, 60000));
  await sleep(6000); // aquecimentos de instalação (mangueiras, poças, cano) terminam
  await waitFor(`return window.vtt.scenes.progressive?.isSettled?.() !== false;`, 60000);
  await ev(page, HELPERS);
  await look(page, [0, -0.5, 0], { yaw: 30, dist: 2.6, height: 1.6, wait: 2500 });
  await ev(page, PD + '; return 1;');
  await ev(page, `window.__pd.mark('h'); return 1;`);

  // ---------------- 1) quebrado
  S.damage = await req('interact', { entityId: 'qaA', action: 'damage', value: 200 });
  await waitFor(`return window.vtt.store.entity('qaA')?.wreck?.s === 'broken';`);
  await waitFor(`return !!window.__h.stub('qaA')?.visible;`, 8000);
  await sleep(1500);
  S.broken = await ev(page, `
    const app = window.vtt, v = app.scenes.view('qaA'), pipe = window.__h.stub('qaA');
    const mouth = pipe ? window.__h.mouth(pipe, v.root.position) : null;
    const drops = (await window.__h.record(900)).filter(d => d[4] > 4 && Math.hypot(d[0] - v.root.position.x, d[2] - v.root.position.z) < 2);
    const ref = mouth || [v.root.position.x, v.root.position.y + 0.16, v.root.position.z];
    let worst = 0; for (const d of drops) worst = Math.max(worst, Math.hypot(d[0] - ref[0], d[1] - ref[1], d[2] - ref[2]));
    return { pipe: !!pipe, meshes: pipe?.children.length || 0, mouth, bodyVisible: v.content.visible, drops: drops.length, worst, ownsLook: app.firewater.ownsLook?.(app.store.entity('qaA')) === true };`);
  check('b_pipe', S.broken.pipe && S.broken.meshes === 4);
  check('b_body_hidden', S.broken.bodyVisible === false);
  check('b_water_from_mouth', S.broken.mouth && S.broken.drops > 20 && S.broken.worst <= 0.15);
  check('b_ownsLook', S.broken.ownsLook);
  await look(page, [0, -0.6, 0], { yaw: 25, dist: 2.4, height: 1.5, wait: 1200 });
  await page.screenshot({ path: `${outDir}/hid-quebrado-jorrando.png` });
  S.menuBroken = await menuAt(0, 0.1, 0);
  check('b_menu', has(S.menuBroken, /Hidrante quebrado/) && has(S.menuBroken, /Fechar o registro geral/) && has(S.menuBroken, /Consertar o hidrante/) && !has(S.menuBroken, /Abrir o registro do hidrante/));
  // o corpo arrancado continua escondido pelo cano mesmo que outro módulo o mostre (app.firewater.ownsLook)
  S.rehidden = await ev(page, `const v = window.vtt.scenes.view('qaA'); v.content.visible = true;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); return v.content.visible === false;`);
  check('b_body_rehidden', S.rehidden);
  await req('fw.hydrant', { id: 'qaA', op: 'shut' });
  await req('fw.hydrant', { id: 'qaA', op: 'dry' });
  await sleep(2500);
  await look(page, [0, -0.72, 0], { yaw: 20, dist: 0.85, height: 0.95, wait: 1500 });
  await page.screenshot({ path: `${outDir}/hid-cano-perto.png` });
  await look(page, [0, -0.75, 0], { yaw: 150, dist: 0.5, height: 1.15, wait: 1200 });
  await page.screenshot({ path: `${outDir}/hid-cano-cima.png` });

  // ---------------- 2) consertar
  S.repair = await req('fw.hydrant', { id: 'qaA', op: 'repair' });
  await sleep(1800);
  S.repaired = await ev(page, `const v = window.vtt.scenes.view('qaA'); const d = (await window.__h.record(700)).filter(d => d[4] > 4);
    return { pipe: !!window.__h.stub('qaA'), bodyVisible: v.content.visible, drops: d.length };`);
  check('r_restored', !S.repaired.pipe && S.repaired.bodyVisible === true && S.repaired.drops === 0);

  // ---------------- 3) carregado
  await look(page, [14, -0.5, 0], { yaw: 30, dist: 2.8, height: 1.7, wait: 1500 });
  S.open = await req('fw.hydrant', { id: 'qaB', op: 'open' });
  S.carry = await req('actions.carry', { carrierId: 'qaT', targetId: 'qaB' });
  await waitFor(`return Object.values(window.vtt.store.scene.entities).some(e => e.primitive === 'pack:hydrant-pipe' && window.vtt.scenes.view(e.id)?.content);`, 8000);
  await sleep(1200);
  S.move = await req('token.move', { id: 'qaT', position: [15.6, 0, 0] });
  await sleep(1500);
  S.carried = await ev(page, `
    const app = window.vtt, p = Object.values(app.store.scene.entities).find(e => e.primitive === 'pack:hydrant-pipe');
    const v = p && app.scenes.view(p.id);
    let meshes = 0; v?.content?.traverse(o => { if (o.isMesh && /^pipe-/.test(o.name)) meshes++; });
    const mouth = v ? window.__h.mouth(v.content, v.root.position) : null;
    const all = (await window.__h.record(900)).filter(d => Math.hypot(d[0] - 14, d[2]) < 8);
    const col = all.filter(d => d[4] > 4);
    let worst = 0; for (const d of col) if (mouth) worst = Math.max(worst, Math.hypot(d[0] - mouth[0], d[1] - mouth[1], d[2] - mouth[2]));
    const other = all.filter(d => Math.hypot(d[0] - 14, d[2]) > 1.2).length;
    return { pipe: !!p, meshes, mouth, drops: col.length, worst, fromElsewhere: other };`);
  check('c_pipe_view', S.carried.pipe && S.carried.meshes === 4);
  check('c_water_from_pipe', S.carried.mouth && S.carried.drops > 20 && S.carried.worst <= 0.15);
  check('c_nothing_from_carried', S.carried.fromElsewhere === 0);
  await page.screenshot({ path: `${outDir}/hid-levado.png` });
  S.cantil = await req('inv.add', { entityId: 'qaT', item: { kind: 'vessel', name: 'Cantil', qty: 1, data: { cap: 1, water: 0 } } });
  await ev(page, `window.vtt.interaction.select(['qaT']); return 1;`);
  await look(page, [14, -0.6, 0], { yaw: 20, dist: 2.2, height: 1.6, wait: 1500 });
  S.menuPipe = await menuAt(14, 0.1, 0);
  await ev(page, `window.vtt.interaction.select([]); return 1;`);
  check('c_menu', has(S.menuPipe, /Cano quebrado/) && has(S.menuPipe, /Fechar o registro geral/) && has(S.menuPipe, /Consertar o hidrante/) && has(S.menuPipe, /Encher Cantil/) && !has(S.menuPipe, /Abrir o registro do hidrante|Ligar .* hidrante|Acoplar/));
  // o cano sozinho e seco (sem os destroços da explosão), para conferir o modelo
  const pid = await ev(page, `return Object.values(window.vtt.store.scene.entities).find(e => e.primitive === 'pack:hydrant-pipe')?.id || null;`);
  await req('fw.hydrant', { id: pid, op: 'shut' });
  await sleep(2500);
  await look(page, [14, -0.75, 0], { yaw: 35, dist: 0.95, height: 0.85, wait: 1500 });
  await page.screenshot({ path: `${outDir}/hid-cano-levado-perto.png` });
  await req('fw.hydrant', { id: pid, op: 'unshut' });

  // ---------------- 4) arrasto do mestre com o mouse
  await req('fw.hydrant', { id: 'qaC', op: 'open' });
  await look(page, [-14, -0.4, 0], { yaw: 0, dist: 7, height: 4, wait: 1800 });
  const at = await ev(page, `const app = window.vtt, cam = app.engine.camera, r = app.engine.canvas.getBoundingClientRect();
    const V3 = cam.position.constructor; const p = new V3(-14, 0.4, 0).project(cam);
    return [r.left + (p.x + 1) / 2 * r.width, r.top + (1 - p.y) / 2 * r.height];`);
  await page.mouse.move(at[0], at[1]);
  await page.keyboard.down('Control'); // o mestre arrasta objetos com Ctrl (interaction.js)
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(at[0] + i * 18, at[1]); await sleep(60); }
  await sleep(500);
  S.drag = await ev(page, `const app = window.vtt, v = app.scenes.view('qaC'), e = app.store.entity('qaC'), r = v.root.position;
    const d = (await window.__h.record(700)).filter(d => Math.abs(d[2]) < 6 && d[0] < -5);
    let worst = 0; for (const x of d) worst = Math.max(worst, Math.hypot(x[0] - r.x, x[2] - r.z));
    return { moved: Math.hypot(r.x - e.position[0], r.z - e.position[2]), drops: d.length, worst };`);
  await page.screenshot({ path: `${outDir}/hid-arrasto.png` });
  await page.mouse.up();
  await page.keyboard.up('Control');
  check('d_drag_engaged', S.drag.moved > 0.8);
  check('d_jet_follows', S.drag.drops > 20 && S.drag.worst <= 0.45);

  // ---------------- 5) shaders
  await sleep(1500);
  const rep = await ev(page, `return window.__pd.report('h', { full: false });`);
  const log = await ev(page, `return (window.__pdLog || []).map(r => ({ name: r.name, via: r.via, recreated: r.recreated, obj: r.obj || r.what?.kids?.[0]?.obj || null }));`);
  // recompilar um programa já visto dentro de um quadro também é compilação no quadro: nenhuma entrada RENDER
  S.programs = { before: rep.before, after: rep.after, byVia: rep.byVia, recreated: rep.recreated, inFrame: log.filter(r => r.via === 'RENDER') };
  check('e_no_frame_shader', S.programs.inFrame.length === 0);
  S.errors = msgs.filter(m => /pageerror|\[bombeiros\]|\[error\]/.test(m)).slice(0, 8);
  check('f_no_errors', !S.errors.some(m => /pageerror|\[bombeiros\]|hydrant|pipe\.js/.test(m)));
  const failed = Object.keys(checks).filter(k => !checks[k]);
  return { pass: !failed.length, failed, passed: Object.keys(checks).length - failed.length, total: Object.keys(checks).length, S };
};
