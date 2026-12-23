// V9 (3.3, pacote 4): os sete quadrúpedes NA MESA, pelos pixels da textura do token (roteiro de y9_f3c_nucleo): 4 vistas, parado vivo
// e fora de fase, mordida e segundo golpe com o contato no impacto, dano, andar, virar/andar/atacar/morrer nas 8 direções,
// altura e patas no chão, membros perdidos, sombra/seleção, morto. Depois a
// cena com todos juntos (ferimento, membro perdido, molhado, neve, seleção, mortos), 0 shader compilado no quadro e luzes iguais.
// OLD=1 serve os arquivos existentes do último commit (tem que FALHAR: não são criaturas e as vistas são iguais).
// Uso: GPU=1 node run.mjs http://localhost:3671 tests/y9_f3c_quadrupedes.mjs out/y9_f3c_quadrupedes   (ONLY=lobo,basilisco)
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

const OLD_FILES = ['mods/bestiary.js', 'dnd/monsterArt.js', 'characters/dollMedia.js', 'characters/catalog.js', 'characters/painter.js', 'characters/framing.js', 'characters/anims.js', 'engine/tokenAnimator.js'];
const IDS = ['cao-infernal', 'lobo', 'lobo-atroz', 'urso-pardo', 'urso-coruja', 'rato-gigante', 'basilisco'];

const HELPERS = `
  const app = window.vtt, st = app.store, sc = app.scenes;
  const { createEntity } = await import('/js/shared/entities.js');
  const { monsterById } = await import('/js/dnd/monsters.js');
  const { monsterTokenFields } = await import('/js/dnd/build.js');
  const { CONTACT } = await import('/js/engine/tokenAnimator.js');
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const raf = () => new Promise(r => requestAnimationFrame(r));
  const Y = window.__y = { wait, raf, CONTACT, monsterById };
  Y.cam = (ang = Math.PI / 2, dist = 9.5) => { app.cameras.setMode('orbit'); app.engine.camera.position.set(Math.cos(ang) * dist, 3.6, Math.sin(ang) * dist); app.cameras.controls.target.set(0, 1.5, 0); app.cameras.controls.update(); };
  Y.view = id => sc.view(id);
  Y.ctl = id => sc.view(id)?.custom?.controller || null;
  Y.img = id => sc.view(id)?.mesh?.material?.map?.image;
  Y.px = c => { const k = 128 / Math.max(c.width, c.height); const o = document.createElement('canvas'); o.width = o.height = 128; const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, (128 - c.width * k) / 2, 128 - c.height * k, c.width * k, c.height * k); return g.getImageData(0, 0, 128, 128).data; };
  Y.dif = (a, b) => { let u = 0, d = 0; for (let i = 0; i < a.length; i += 4) { const pa = a[i + 3] > 127, pb = b[i + 3] > 127; if (!pa && !pb) continue; u++; if (pa !== pb || Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) d++; } return u ? d / u : 0; };
  Y.hash = id => { const s = Y.img(id), c = document.createElement('canvas'); c.width = s.width; c.height = s.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(s, 0, 0); const d = g.getImageData(0, 0, c.width, c.height).data; let h = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 127) n++; h = (Math.imul(h, 31) + d[i] + (d[i + 1] << 8) + (d[i + 2] << 16) + (d[i + 3] << 24)) | 0; } return { h, n }; };
  // desenho pronto: quadro certo na direção pedida (ou a arte única pintada, na versão antiga)
  Y.ready = async (id, mon, dir) => {
    const t0 = performance.now();
    while (performance.now() - t0 < 12000) {
      await raf();
      const v = sc.view(id), c = Y.ctl(id);
      if (!v?.mesh || !v.custom) continue;
      if (c) { const k = c.drawnKey.split('|'), H = c._hf; if (c.drawnKey && H && +k[1] === H.dir && (dir == null || H.dir === dir || (H.flip && 8 - H.dir === dir))) return true; }
      else { await app.bestiary.ready(mon); await raf(); return true; }
    }
    return false;
  };
  Y.make = async (mon, extra = {}, pos = [0, 0, 0]) => {
    const f = monsterTokenFields(monsterById(mon), { position: pos });
    Object.assign(f, extra);
    const r = await st.createEntities([createEntity('token', f)]);
    const id = r.ids[0];
    for (let i = 0; i < 300 && !sc.view(id)?.mesh; i++) await raf();
    return id;
  };
  Y.del = async id => { await st.deleteEntities([id]); for (let i = 0; i < 100 && sc.view(id); i++) await raf(); };
  Y.shots = {};
  return true;
`;

const one = mon => `
  const app = window.vtt, st = app.store, Y = window.__y, { wait, raf } = Y;
  const mon = ${JSON.stringify(mon)}, out = {};
  Y.cam();
  const [id] = await app.bestiary.spawn(mon, { position: [0, 0, 0], select: false });
  for (let i = 0; i < 300 && !app.scenes.view(id)?.mesh; i++) await raf();
  const v = Y.view(id);
  const front = Math.PI / 2; // câmera em +z
  out.facingNascer = +v.e.facing.toFixed(2);
  await Y.ready(id, mon, 0); await wait(1500);
  const c = Y.ctl(id);
  out.criatura = !!c?.base?.creature; out.media = v.e.media; out.size = v.e.size;
  out.anim = c?.curAnim || null; out.isDoll = c ? c.isDoll : null; out.handLocal = c ? typeof c.handLocal : null;
  // 4 direções reais
  const views = [];
  for (const [off, dir] of [[0, 0], [Math.PI / 2, 2], [Math.PI, 4], [-Math.PI / 2, 6]]) {
    await st.updateEntity(id, { facing: front + off });
    await Y.ready(id, mon, dir); await wait(150);
    views.push(Y.px(Y.img(id)));
  }
  out.dif = {}; for (const [n, a, b] of [['frenteCostas', 0, 2], ['frenteLadoA', 0, 1], ['frenteLadoB', 0, 3], ['costasLadoA', 2, 1], ['costasLadoB', 2, 3], ['ladoLado', 1, 3]]) out.dif[n] = +Y.dif(views[a], views[b]).toFixed(3);
  // parado, de 3/4: respira e se mexe
  await st.updateEntity(id, { facing: front - 0.75 });
  await wait(1200);
  const idle = [], quadros = [];
  for (let i = 0; i < 6; i++) { idle.push(Y.px(Y.img(id))); quadros.push(Y.ctl(id)?._hf?.frame); await wait(330); }
  let soma = 0, max = 0, n = 0;
  for (let i = 0; i < idle.length; i++) for (let j = i + 1; j < idle.length; j++) { const d = Y.dif(idle[i], idle[j]); soma += d; n++; if (d > max) max = d; }
  out.idle = { media: +(soma / n).toFixed(3), max: +max.toFixed(3), quadros };
  { // cópias fora de fase (o quadro parado segue o relógio em 4 fases)
    const ids = [id];
    for (let i = 0; i < 3; i++) ids.push(await Y.make(mon, { facing: front }, [-6 + i * 4, 0, -5]));
    await wait(2500);
    const f = ids.map(x => Y.ctl(x)?._hf?.frame);
    out.fases = { quadros: f, distintos: new Set(f).size };
    for (const x of ids.slice(1)) await Y.del(x);
  }
  // golpes e dano pelo animador de combate (o do jogo): quadro desenhado no instante do impacto
  await st.updateEntity(id, { facing: front - 0.75 });
  await wait(600);
  const shot = async track => {
    for (let pass = 0; pass < 2; pass++) { // 1ª vez: cache frio
      app.arms.animator.play(id, track);
      const anims = new Set(), frames = new Set(); let impact = null, t0 = performance.now();
      while (performance.now() - t0 < 1400) {
        await raf();
        const k = Y.ctl(id), tr = app.arms.animator.state.get(id)?.tracks?.find(t => t.name === track);
        if (!k) continue;
        if (k.curAnim.startsWith('cr_attack') || k.curAnim.startsWith('cr_hurt')) { anims.add(k.curAnim); frames.add(k._hf.frame); }
        if (impact == null && tr && Y.CONTACT[track] && tr.t >= Y.CONTACT[track] * tr.dur) impact = { anim: k.curAnim, frame: k._hf.frame };
      }
      if (pass) return { anims: [...anims], quadros: frames.size, impacto: impact };
      await wait(600);
    }
  };
  out.mordida = await shot('attack-thrust');
  out.golpe2 = await shot('attack-overhead');
  out.dano = await shot('hit');
  // andar (só neste cliente)
  await st.updateEntity(id, { facing: 0 });
  await wait(400);
  {
    const anims = new Set(), frames = new Set(); const t0 = performance.now(); let last = t0;
    while (performance.now() - t0 < 3000) {
      await raf();
      const now = performance.now(), dt = (now - last) / 1000; last = now;
      v.targetPos.x += 1.4 * dt * (now - t0 < 1500 ? 1 : -1);
      const k = Y.ctl(id); if (k && k.curAnim === 'cr_walk' && now - t0 > 700) { anims.add(k.curAnim); frames.add(k._hf.frame); }
    }
    out.andar = { anims: [...anims], quadros: frames.size };
    v.targetPos.x = 0; await wait(900);
  }
  // virar, andar, atacar e morrer nas 8 direções (d = 0 é de frente para a câmera); vista espelhada vale pela par
  const igual = d => { const H = Y.ctl(id)?._hf; return !!H && (H.dir === d || (H.flip && 8 - H.dir === d)); };
  const ate = async (ms, ok) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { await raf(); if (ok()) return true; } return false; };
  // altura e patas pelo desenho: primeira e última linha opaca, levadas para o mundo pela malha
  const linhas = () => {
    const s = Y.img(id), c = document.createElement('canvas'); c.width = s.width; c.height = s.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(s, 0, 0);
    const a = g.getImageData(0, 0, c.width, c.height).data; let y0 = c.height, y1 = -1;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (a[(y * c.width + x) * 4 + 3] > 127) { if (y < y0) y0 = y; y1 = y; break; }
    const geo = v.mesh.geometry; geo.computeBoundingBox(); v.mesh.updateWorldMatrix(true, false);
    const bb = geo.boundingBox, mundo = r => v.mesh.localToWorld(bb.min.clone().set(0, bb.max.y - (bb.max.y - bb.min.y) * r / c.height, 0)).y;
    return { topo: mundo(y0), pe: mundo(y1 + 1) };
  };
  // corpo de pé: a queda do combate já saiu e a malha voltou à vertical NO MUNDO (levantar leva quase 1 s depois do reviver)
  const dePe = () => !app.arms.animator.state.get(id)?.down && v.mesh.up.clone().set(0, 1, 0).applyQuaternion(v.mesh.getWorldQuaternion(v.mesh.quaternion.clone())).y > 0.995;
  out.oito = [];
  for (let d = 0; d < 8 && out.criatura; d++) {
    const o = { d, dePe: dePe() };
    await st.updateEntity(id, { facing: front + d * Math.PI / 4 });
    o.vira = await ate(6000, () => Y.ctl(id)?.curAnim === 'cr_idle' && igual(d));
    await wait(120);
    const L = linhas(); o.pe = +(L.pe / v.e.size[1]).toFixed(3); o.topo = +(L.topo / v.e.size[1]).toFixed(3);
    { let last = performance.now(); const t0 = last, x0 = v.targetPos.x; const fr = new Set();
      while (performance.now() - t0 < 1100) {
        await raf(); const now = performance.now(); v.targetPos.x += 1.4 * (now - last) / 1000 * (d % 2 ? -1 : 1); last = now;
        if (Y.ctl(id)?.curAnim === 'cr_walk' && igual(d)) fr.add(Y.ctl(id)._hf.frame);
      }
      o.anda = fr.size; v.targetPos.x = x0; await wait(700); }
    app.arms.animator.play(id, 'attack-thrust');
    o.ataca = await ate(2500, () => Y.ctl(id)?.curAnim === 'cr_attack' && igual(d));
    await wait(1100);
    await st.updateEntity(id, { pose: 'dead' });
    o.morre = await ate(5000, () => Y.ctl(id)?.curAnim === 'cr_dead');
    await st.updateEntity(id, { pose: null, expression: null });
    o.levanta = await ate(8000, () => Y.ctl(id)?.curAnim === 'cr_idle' && dePe());
    out.oito.push(o);
  }
  // membros perdidos: o desenho muda e o recorte genérico fica desligado; ferimentos continuam no material
  await st.updateEntity(id, { facing: front });
  await wait(900);
  out.membros = {};
  const inteiro = Y.px(Y.img(id));
  for (const l of ['armL', 'legL', 'head']) {
    await st.updateEntity(id, { limbs: { [l]: true } });
    await wait(1500);
    const u = v.mesh.material.userData;
    out.membros[l] = { mudou: +Y.dif(inteiro, Y.px(Y.img(id))).toFixed(3), recorte: u.cutOnU?.value ?? 0, chave: Y.ctl(id)?.flags || null };
    if (l === 'head') app.__shot = true;
  }
  await st.updateEntity(id, { limbs: {} });
  await wait(1000);
  // sombra com o desenho certo e seleção
  out.sombra = v.mesh.customDepthMaterial?.map === v.mesh.material.map && v.mesh.castShadow === true && v.mesh.customDistanceMaterial?.map === v.mesh.material.map;
  app.interaction?.select?.([id]); await wait(400);
  out.anel = v.baseRing?.visible !== false;
  app.interaction?.select?.([]);
  out.plano = +((v.mesh.geometry.parameters.width) / v.mesh.geometry.parameters.height).toFixed(3);
  out.textura = +(Y.img(id).width / Y.img(id).height).toFixed(3);
  out.altura = +v.mesh.geometry.parameters.height.toFixed(3);
  // morto: chega ao quadro de morto, parado, e a vista não muda ao girar a câmera
  await st.updateEntity(id, { pose: 'dead' });
  await wait(3000);
  const a0 = Y.hash(id).h, d0 = Y.ctl(id)?._hf?.dir; await wait(1200);
  const a1 = Y.hash(id).h;
  Y.cam(0.2); await wait(900);
  out.morto = { anim: Y.ctl(id)?.curAnim || null, parado: a0 === a1, naoGira: Y.hash(id).h === a1, dir: [d0, Y.ctl(id)?._hf?.dir], deitado: +Math.acos(Math.max(-1, Math.min(1, v.mesh.up.clone().set(0, 1, 0).applyQuaternion(v.mesh.getWorldQuaternion(v.mesh.quaternion.clone())).y))).toFixed(2) }; // inclinação da malha NO MUNDO (quem deita é actions/poses.js, pelo grupo)
  Y.cam();
  await Y.del(id);
  return out;
`;

const group = `
  const app = window.vtt, st = app.store, Y = window.__y, { wait, raf } = Y, ids = [];
  app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 4.6, 10.5); app.cameras.controls.target.set(0, 0.7, -0.4); app.cameras.controls.update();
  const list = [['lobo', -5, 0.6, -0.7], ['lobo-atroz', -2.4, -0.6, 0.6], ['cao-infernal', 0.2, 0.9, -1.2], ['urso-pardo', 2.8, -0.8, 0.8], ['urso-coruja', 5.2, 0.6, -0.4], ['rato-gigante', -3.4, 2.8, 1.4], ['basilisco', 2.4, 2.8, -1.5]];
  for (const [mon, x, z, off] of list) ids.push(await Y.make(mon, { facing: Math.atan2(10.5 - z, -x) + off }, [x, 0, z]));
  window.__ids = ids;
  await wait(7000);
  return ids.map(id => ({ id: Y.view(id).e.media.id, anim: Y.ctl(id)?.curAnim || null, lod: Y.ctl(id)?.lod || 0 }));
`;

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  const OLD = process.env.OLD === '1', tag = OLD ? 'antes_' : '';
  if (OLD) await routeSwap(page, {}, OLD_FILES);
  await joinAsGM(page, base);
  const only = (process.env.ONLY || '').split(',').filter(Boolean), list = IDS.filter(i => !only.length || only.includes(i));
  const run = async (code, ms = 90000) => { const r = await mainEval(page, code, ms); if (!r.ok) throw new Error(r.e); return r.r; };
  await run(HELPERS, 60000);
  const out = { old: OLD, criaturas: {}, falhas: [] };
  // o mesmo roteiro num boneco antes: os programas de seleção, membros, morto e câmera dele não contam para as criaturas
  await run(one('goblin'), 400000);
  await run(`const P = () => window.vtt.engine.renderer.info.programs.length; let n = P(), t = performance.now(); const t0 = t; while (performance.now() - t0 < 40000 && performance.now() - t < 6000) { await new Promise(r => setTimeout(r, 500)); if (P() !== n) { n = P(); t = performance.now(); } }`, 90000);
  await run(PD);
  const lights = () => run(`let n = 0; window.vtt.engine.scene.traverse(o => { if (o.isLight) n++; }); return n;`);
  const l0 = await lights(), i0 = await run(`return window.__pdLog.length;`);
  for (const mon of list) {
    const r = await mainEval(page, one(mon), 400000);
    if (!r.ok) { out.falhas.push(mon + ': erro ' + r.e.slice(0, 500)); continue; }
    const x = out.criaturas[mon] = r.r, f = m => out.falhas.push(mon + ': ' + m);
    if (!x.criatura) f('não é criatura');
    const fracas = Object.entries(x.dif).filter(([k, d]) => k !== 'ladoLado' && d < 0.2);
    if (fracas.length) f('vistas iguais: ' + fracas.map(([k, d]) => k + '=' + d).join(' '));
    if (x.idle.media < 0.05 || x.idle.max < 0.1) f('parado sem vida ' + JSON.stringify(x.idle));
    if (x.fases.distintos < 2) f('cópias em uníssono ' + JSON.stringify(x.fases));
    for (const [k, anim, c] of [['mordida', 'cr_attack', 0.45], ['golpe2', 'cr_attack2', 0.5]]) {
      const s = x[k];
      if (!s.anims.includes(anim) || s.quadros < 4) f(k + ' sem animação ' + JSON.stringify(s));
      else if (!s.impacto || s.impacto.anim !== anim || Math.abs(s.impacto.frame - Math.round(c * (anim === 'cr_attack' ? 13 : 15))) > 1) f(k + ': contato fora do impacto ' + JSON.stringify(s.impacto));
    }
    if (!x.dano.anims.includes('cr_hurt')) f('dano sem animação ' + JSON.stringify(x.dano));
    if (!x.andar.anims.includes('cr_walk') || x.andar.quadros < 6) f('andar ' + JSON.stringify(x.andar));
    for (const o of x.oito) {
      const falta = ['dePe', 'vira', 'ataca', 'morre', 'levanta'].filter(k => !o[k]);
      if (o.anda < 4) falta.push('anda=' + o.anda);
      if (falta.length) f('direção ' + o.d + ': ' + falta.join(' '));
      if (Math.abs(o.pe) > 0.07) f('direção ' + o.d + ': patas fora do chão (' + o.pe + ' da altura)');
      if (o.topo < 0.6 || o.topo > 1.1) f('direção ' + o.d + ': altura visível ' + o.topo);
    }
    for (const [l, m] of Object.entries(x.membros)) if (m.mudou < 0.02 || m.recorte) f('membro ' + l + ' ' + JSON.stringify(m));
    if (!x.sombra) f('sombra sem o desenho do token');
    if (Math.abs(x.plano - x.textura) / x.textura > 0.03) f('proporção do plano ' + x.plano + ' × textura ' + x.textura);
    if (x.morto.anim !== 'cr_dead' || !x.morto.parado || !x.morto.naoGira || x.morto.deitado < 1.2) f('morto ' + JSON.stringify(x.morto));
  }
  const shot = name => page.screenshot({ path: path.join(outDir, `cena_${tag}${name}.png`), clip: { x: 62, y: 90, width: 1168, height: 640 } });
  if (!only.length) try {
    out.cena = await run(group, 90000);
    await shot('normal');
    await run(`const app = window.vtt, st = app.store, ids = window.__ids;
      await st.updateEntity(ids[0], { wounds: [{ u: 0.5, v: 0.55, t: 'cut', s: 1.4 }, { u: 0.42, v: 0.45, t: 'bullet', s: 1.2 }] });
      await st.updateEntity(ids[1], { limbs: { head: true } }); await st.updateEntity(ids[3], { limbs: { armL: true } });
      app.interaction?.select?.([ids[2]]); await new Promise(r => setTimeout(r, 4000));`);
    await shot('ferida_selecao');
    out.molhadoNeve = await run(`const app = window.vtt, st = app.store, ids = window.__ids; app.interaction?.select?.([]);
      for (const id of ids) await st.updateEntity(id, { wounds: [], limbs: {} });
      for (const k of [0, 2, 4, 6]) await st.updateEntity(ids[k], { wet: 1 });
      for (const k of [1, 3, 5]) await st.updateEntity(ids[k], { snowy: 1 });
      await new Promise(r => setTimeout(r, 3000));
      return ids.map(id => { const v = app.scenes.view(id), u = v.mesh.material.userData.wsU; return { id: v.e.media.id, molhado: +(u?.wet.value ?? 0).toFixed(2), neve: +(u?.snow.value ?? 0).toFixed(2) }; });`);
    await shot('molhado_neve');
    if (out.molhadoNeve.some(x => x.molhado + x.neve < 0.3)) out.falhas.push('molhado/neve sem efeito ' + JSON.stringify(out.molhadoNeve));
    out.mortos = await run(`const app = window.vtt, st = app.store, ids = window.__ids;
      for (const id of ids) await st.updateEntity(id, { wet: 0, snowy: 0, pose: 'dead' });
      app.engine.camera.position.set(0, 9, 9); app.cameras.controls.target.set(0, 0, 0.5); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 4500));
      return ids.map(id => ({ id: app.scenes.view(id).e.media.id, anim: app.scenes.view(id).custom.controller?.curAnim || null }));`);
    await shot('mortos');
    if (out.mortos.some(x => x.anim !== 'cr_dead')) out.falhas.push('morto de pé ' + JSON.stringify(out.mortos));
    await run(`for (const id of window.__ids) await window.__y.del(id);`); // deixa a mesa limpa para o próximo teste
  } catch (e) { out.falhas.push('cena: ' + String(e.message).slice(0, 400)); }
  const dentro = (await run(`return window.__pdLog.slice(${i0}).filter(x => x.via === 'RENDER').map(x => ({ n: x.pname || x.name, obj: x.obj, mat: x.mat }));`));
  out.shadersNoQuadro = dentro.length; out.quais = dentro.slice(0, 10);
  out.luzes = [l0, await lights()];
  if (dentro.length) out.falhas.push('shader compilado no quadro: ' + dentro.length);
  if (out.luzes[0] !== out.luzes[1]) out.falhas.push('luzes mudaram ' + out.luzes);
  out.pass = out.falhas.length === 0;
  return out;
};
