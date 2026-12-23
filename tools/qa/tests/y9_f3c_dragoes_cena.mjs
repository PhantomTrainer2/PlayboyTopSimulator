// V9 (3.3, pacote 3): filhote, dragão jovem, serpe, hidra, troll, ogro e gigante NA MESA, pelos pixels da textura do token: criatura
// ligada, 4 vistas diferentes, parado vivo, andar, golpe, dano, sombra e seleção no mesmo desenho, ferimento, membro perdido, molhado,
// neve, mortos (deitados e parados ao girar a câmera), nenhum shader novo e mesma contagem de luzes. Fotos em <out>/cena_*.png.
// Uso: GPU=1 node run.mjs http://localhost:3661 tests/y9_f3c_dragoes_cena.mjs out/y9_f3c_dragoes   (ONLY=ogro,hidra)
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { mainEval, joinAsGM } from '../lib.mjs';

const IDS = ['filhote-dragao-vermelho', 'dragao-vermelho-jovem', 'serpe', 'hidra', 'troll', 'ogro', 'gigante-colina'];

const HELPERS = `
  const app = window.vtt, st = app.store, sc = app.scenes;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));
  const Y = window.__y = { wait, raf };
  Y.cam = (ang = Math.PI / 2, dist = 9.5, h = 3.6) => { app.cameras.setMode('orbit'); app.engine.camera.position.set(Math.cos(ang) * dist, h, Math.sin(ang) * dist); app.cameras.controls.target.set(0, 1.5, 0); app.cameras.controls.update(); };
  Y.ctl = id => sc.view(id)?.custom?.controller || null;
  Y.img = id => sc.view(id)?.mesh?.material?.map?.image;
  Y.px = c => { const k = 128 / Math.max(c.width, c.height); const o = document.createElement('canvas'); o.width = o.height = 128; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, (128 - c.width * k) / 2, 128 - c.height * k, c.width * k, c.height * k); return g.getImageData(0, 0, 128, 128).data; };
  Y.dif = (a, b) => { let u = 0, d = 0; for (let i = 0; i < a.length; i += 4) { const pa = a[i + 3] > 127, pb = b[i + 3] > 127; if (!pa && !pb) continue; u++; if (pa !== pb || Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) d++; } return u ? d / u : 0; };
  Y.ready = async (id, dir) => {
    const t0 = performance.now();
    while (performance.now() - t0 < 12000) {
      await raf();
      const v = sc.view(id), c = Y.ctl(id);
      if (!v?.mesh || !c) continue;
      const k = c.drawnKey.split('|'), H = c._hf;
      if (c.drawnKey && H && +k[1] === H.dir && (dir == null || H.dir === dir || (H.flip && 8 - H.dir === dir))) return true;
    }
    return false;
  };
  Y.spawn = async (mon, pos, facing) => {
    const [id] = await app.bestiary.spawn(mon, { position: pos, select: false });
    for (let i = 0; i < 300 && !sc.view(id)?.mesh; i++) await raf();
    if (facing != null) await st.updateEntity(id, { facing });
    return id;
  };
  Y.del = async id => { await st.deleteEntities([id]); for (let i = 0; i < 100 && sc.view(id); i++) await raf(); };
  Y.lights = () => { let n = 0; window.vtt.engine.scene.traverse(o => { if (o.isLight) n++; }); return n; };
  return true;
`;

// uma criatura de cada vez: vistas, parado, golpes, dano, andar, membro, sombra/seleção e morto
const one = mon => `
  const app = window.vtt, st = app.store, Y = window.__y, { wait, raf } = Y;
  const out = {}, front = Math.PI / 2;
  Y.cam();
  const id = await Y.spawn(${JSON.stringify(mon)}, [0, 0, 0], front);
  await Y.ready(id, 0); await wait(1200);
  const v = app.scenes.view(id), c = Y.ctl(id);
  out.criatura = !!c?.base?.creature; out.size = v.e.size;
  const views = [];
  for (const [off, dir] of [[0, 0], [Math.PI / 2, 2], [Math.PI, 4], [-Math.PI / 2, 6]]) {
    await st.updateEntity(id, { facing: front + off });
    await Y.ready(id, dir); await wait(120);
    views.push(Y.px(Y.img(id)));
  }
  out.dif = +Math.min(Y.dif(views[0], views[2]), Y.dif(views[0], views[1]), Y.dif(views[0], views[3]), Y.dif(views[2], views[1]), Y.dif(views[2], views[3])).toFixed(3);
  await st.updateEntity(id, { facing: front - 0.75 });
  await wait(1000);
  const idle = [];
  for (let i = 0; i < 6; i++) { idle.push(Y.px(Y.img(id))); await wait(330); }
  let max = 0; for (let i = 1; i < idle.length; i++) max = Math.max(max, Y.dif(idle[0], idle[i]));
  out.idle = +max.toFixed(3);
  const shot = async track => {
    const anims = new Set(), frames = new Set();
    for (let pass = 0; pass < 2; pass++) {
      anims.clear(); frames.clear();
      app.arms.animator.play(id, track);
      const t0 = performance.now();
      while (performance.now() - t0 < 1300) { await raf(); const k = Y.ctl(id); if (k && (k.curAnim.startsWith('cr_attack') || k.curAnim === 'cr_hurt')) { anims.add(k.curAnim); frames.add(k._hf.frame); } }
      if (!pass) await wait(500);
    }
    return { anims: [...anims], quadros: frames.size };
  };
  out.golpe = await shot('attack-thrust');
  out.golpe2 = await shot('attack-overhead');
  out.dano = await shot('hit');
  await st.updateEntity(id, { facing: 0 });
  await wait(300);
  {
    const anims = new Set(), frames = new Set(); const t0 = performance.now(); let last = t0;
    while (performance.now() - t0 < 2800) {
      await raf();
      const now = performance.now(), dt = (now - last) / 1000; last = now;
      v.targetPos.x += 1.4 * dt * (now - t0 < 1400 ? 1 : -1);
      const k = Y.ctl(id); if (k && k.curAnim === 'cr_walk' && now - t0 > 700) { anims.add(k.curAnim); frames.add(k._hf.frame); }
    }
    out.andar = { anims: [...anims], quadros: frames.size };
    v.targetPos.x = 0; await wait(700);
  }
  // membro perdido: a maior diferença entre a vista de frente e as duas de lado
  const lados = [[0, 0], [Math.PI / 2, 2], [-Math.PI / 2, 6]];
  const look = async ([off, dir]) => { await st.updateEntity(id, { facing: front + off }); await Y.ready(id, dir); await wait(1100); return Y.px(Y.img(id)); };
  const inteiro = [];
  for (const l of lados) inteiro.push(await look(l));
  out.membros = {};
  for (const l of ['armL', 'legL', 'head']) {
    await st.updateEntity(id, { limbs: { [l]: true } });
    let mudou = 0;
    for (const [i, v2] of lados.entries()) mudou = Math.max(mudou, Y.dif(inteiro[i], await look(v2)));
    out.membros[l] = { mudou: +mudou.toFixed(3), recorte: v.mesh.material.userData.cutOnU?.value ?? 0 };
  }
  await st.updateEntity(id, { limbs: {} });
  await wait(800);
  out.sombra = v.mesh.customDepthMaterial?.map === v.mesh.material.map && v.mesh.castShadow === true && v.mesh.customDistanceMaterial?.map === v.mesh.material.map;
  app.interaction?.select?.([id]); await wait(400);
  out.anel = v.baseRing?.visible !== false;
  app.interaction?.select?.([]);
  const g = v.mesh.geometry.parameters, img = Y.img(id);
  out.proporcao = +((g.width / g.height) / (img.width / img.height)).toFixed(3);
  await st.updateEntity(id, { pose: 'dead' });
  await wait(2800);
  const a0 = Y.px(Y.img(id)); await wait(900);
  const a1 = Y.px(Y.img(id));
  Y.cam(0.2); await wait(800);
  out.morto = { anim: Y.ctl(id)?.curAnim || null, parado: Y.dif(a0, a1) === 0, naoGira: Y.dif(a1, Y.px(Y.img(id))) === 0 };
  Y.cam();
  await Y.del(id);
  return out;
`;

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  const only = (process.env.ONLY || '').split(',').filter(Boolean);
  const ids = only.length ? only : IDS;
  await joinAsGM(page, base);
  const out = { falhas: [], criaturas: {} };
  const run = async (code, ms = 120000) => { const r = await mainEval(page, code, ms); if (!r.ok) throw new Error(r.e); return r.r; };
  await run(HELPERS);
  const progs = () => run('return window.vtt.engine.renderer.info.programs.length;');
  // o mesmo roteiro num boneco antes: seleção, membros, morto e câmera criam os programas deles; a contagem mede só as criaturas
  try { await run(one('goblin'), 150000); } catch (e) { out.falhas.push('aquecimento: ' + e.message.slice(0, 300)); }
  const p0 = await progs(), l0 = await run('return window.__y.lights();');
  for (const mon of ids) {
    let x;
    try { x = out.criaturas[mon] = await run(one(mon), 150000); } catch (e) { out.falhas.push(mon + ': erro ' + e.message.slice(0, 400)); continue; }
    const f = m => out.falhas.push(mon + ': ' + m);
    if (!x.criatura) f('não é criatura');
    if (x.dif < 0.2) f('vistas iguais ' + x.dif);
    if (x.idle < 0.05) f('parado sem vida ' + x.idle);
    if (!x.golpe.anims.includes('cr_attack') || x.golpe.quadros < 4) f('golpe ' + JSON.stringify(x.golpe));
    if (!x.golpe2.anims.includes('cr_attack2') || x.golpe2.quadros < 4) f('golpe 2 ' + JSON.stringify(x.golpe2));
    if (!x.dano.anims.includes('cr_hurt')) f('dano ' + JSON.stringify(x.dano));
    if (!x.andar.anims.includes('cr_walk') || x.andar.quadros < 6) f('andar ' + JSON.stringify(x.andar));
    for (const [l, m] of Object.entries(x.membros)) if (m.mudou < 0.02 || m.recorte) f('membro ' + l + ' ' + JSON.stringify(m));
    if (!x.sombra) f('sombra');
    if (Math.abs(x.proporcao - 1) > 0.03) f('proporção ' + x.proporcao);
    if (x.morto.anim !== 'cr_dead' || !x.morto.parado || !x.morto.naoGira) f('morto ' + JSON.stringify(x.morto));
  }
  // todas juntas: fotos, ferimento, membro perdido, molhado, neve e mortos
  const shot = name => page.screenshot({ path: path.join(outDir, `cena_${name}.png`), clip: { x: 62, y: 90, width: 1476, height: 720 } });
  await run(`
    const app = window.vtt, Y = window.__y, { wait } = Y;
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 6.2, 15); app.cameras.controls.target.set(0, 1.4, 0); app.cameras.controls.update();
    const pos = [[-6.4, 0, 2.2], [-2.2, 0, -2.4], [3.4, 0, -2.6], [-2.2, 0, 2.6], [1.4, 0, 2.6], [4.8, 0, 2.2], [8, 0, -0.6]];
    const ids = [];
    for (const [i, mon] of ${JSON.stringify(IDS)}.entries()) {
      const [x, y, z] = pos[i];
      ids.push(await Y.spawn(mon, [x, y, z], Math.atan2(15 - z, -x) + (i % 2 ? 0.55 : -0.55)));
    }
    window.__ids = ids;
    await wait(8000);
  `);
  await shot('normal');
  await run(`
    const st = window.vtt.store, ids = window.__ids;
    for (const id of ids) await st.updateEntity(id, { wounds: [{ u: 0.5, v: 0.55, t: 'cut', s: 1.4 }, { u: 0.44, v: 0.4, t: 'bullet', s: 1.2 }] });
    await st.updateEntity(ids[2], { limbs: { armL: true } });
    await st.updateEntity(ids[3], { limbs: { head: true } });
    await st.updateEntity(ids[5], { limbs: { armL: true } });
    await new Promise(r => setTimeout(r, 4500));
  `);
  await shot('ferida');
  out.molhadoNeve = await run(`
    const app = window.vtt, st = app.store, ids = window.__ids;
    for (const id of ids) await st.updateEntity(id, { wounds: [], limbs: {} });
    for (let i = 0; i < ids.length; i++) await st.updateEntity(ids[i], i % 2 ? { wet: 1 } : { snowy: 1 });
    await new Promise(r => setTimeout(r, 2600));
    return ids.map(id => { const v = app.scenes.view(id), u = v.mesh.material.userData.wsU; return { id: v.e.media.id, patch: !!u, molhado: +(u?.wet.value ?? 0).toFixed(2), neve: +(u?.snow.value ?? 0).toFixed(2), lod: v.custom.controller.lod }; });
  `);
  await shot('molhado_neve');
  if (out.molhadoNeve.some(x => !x.patch || x.molhado + x.neve < 0.3)) out.falhas.push('molhado/neve sem efeito ' + JSON.stringify(out.molhadoNeve));
  if (out.molhadoNeve.filter(x => x.lod >= 768).length > 4 || out.molhadoNeve.some(x => x.lod >= 1152)) out.falhas.push('LOD ' + out.molhadoNeve.map(x => x.lod));
  out.mortos = await run(`
    const app = window.vtt, st = app.store, ids = window.__ids;
    for (const id of ids) await st.updateEntity(id, { wet: 0, snowy: 0, pose: 'dead' });
    await new Promise(r => setTimeout(r, 4500));
    return ids.map(id => { const v = app.scenes.view(id), c = v.custom.controller;
      const up = v.mesh.up.clone().set(0, 1, 0).applyQuaternion(v.mesh.getWorldQuaternion(v.mesh.quaternion.clone()));
      return { id: v.e.media.id, anim: c.curAnim, inclinacao: +Math.acos(Math.max(-1, Math.min(1, up.y))).toFixed(2) }; });
  `);
  await shot('mortos');
  if (out.mortos.some(x => x.anim !== 'cr_dead' || x.inclinacao < 1.2)) out.falhas.push('morto de pé ' + JSON.stringify(out.mortos));
  const p1 = await progs(), l1 = await run('return window.__y.lights();');
  out.programas = { antes: p0, depois: p1 }; out.luzes = { antes: l0, depois: l1 };
  if (p1 > p0) out.falhas.push('shaders novos: ' + (p1 - p0));
  if (l1 !== l0) out.falhas.push('luzes: ' + l0 + ' -> ' + l1);
  out.pass = out.falhas.length === 0;
  writeFileSync(path.join(outDir, 'cena.json'), JSON.stringify(out, null, 1));
  return out;
};
