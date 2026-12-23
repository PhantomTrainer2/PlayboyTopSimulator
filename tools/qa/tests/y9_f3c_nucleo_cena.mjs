// V9 (3.3, pacote 2): fotos e medidas das criaturas NA MESA: LOD (no máximo 4 em 768, nenhuma em 1152), ferimento e membro perdido,
// molhado, neve e mortos (deitados por actions/poses.js). FIX=1 serve destruction/wounds.js com a correção PROPOSTA (o arquivo é de
// outro pacote e não é alterado): a camada fixa de toco não vai por cima da criatura, que já desenha o próprio toco.
// Uso: GPU=1 node run.mjs http://localhost:3611 tests/y9_f3c_nucleo_cena.mjs out/y9_f3c_nucleo
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  const FIX = process.env.FIX === '1', tag = FIX ? 'fix' : 'atual';
  if (FIX) await routeSwap(page, { 'destruction/wounds.js': [['|| !!view.custom?.controller?.isDoll;', '|| !!view.custom?.controller?.isDoll || !!view.custom?.controller?.paintedBody;']] });
  await joinAsGM(page, base);
  const out = { fix: FIX, falhas: [] };
  const shot = name => page.screenshot({ path: path.join(outDir, `cena_${tag}_${name}.png`), clip: { x: 62, y: 90, width: 1168, height: 640 } });
  const run = async (code, ms = 90000) => { const r = await mainEval(page, code, ms); if (!r.ok) throw new Error(r.e); return r.r; };
  await run(`
    const app = window.vtt, st = app.store, wait = ms => new Promise(r => setTimeout(r, ms));
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 3.6, 10.5); app.cameras.controls.target.set(0, 1.4, 0); app.cameras.controls.update();
    const list = [['troll', -4.4, 0.8, -0.6], ['dragao-vermelho-jovem', -0.8, 0, -0.9], ['dragao-vermelho-jovem', 3.6, 0, 0.9], ['troll', 1.2, 3, 0.7], ['troll', 6, -4, 0], ['dragao-vermelho-jovem', -6, -4, 0]];
    const ids = [];
    for (const [mon, x, z, off] of list) {
      const [id] = await app.bestiary.spawn(mon, { position: [x, 0, z], select: false });
      for (let i = 0; i < 300 && !app.scenes.view(id)?.mesh; i++) await new Promise(r => requestAnimationFrame(r));
      await st.updateEntity(id, { facing: Math.atan2(10.5 - z, -x) + off });
      ids.push(id);
    }
    window.__ids = ids;
    await wait(7000);
  `);
  out.lod = await run(`return window.__ids.map(id => window.vtt.scenes.view(id).custom.controller.lod);`);
  if (out.lod.filter(l => l >= 768).length > 4 || out.lod.some(l => l >= 1152)) out.falhas.push('LOD ' + out.lod.join(','));
  await shot('normal');
  await run(`
    const st = window.vtt.store, ids = window.__ids;
    await st.updateEntity(ids[0], { wounds: [{ u: 0.5, v: 0.6, t: 'cut', s: 1.4 }, { u: 0.42, v: 0.45, t: 'bullet', s: 1.2 }] });
    await st.updateEntity(ids[1], { limbs: { head: true } });
    await st.updateEntity(ids[3], { limbs: { armL: true } });
    await new Promise(r => setTimeout(r, 4000));
  `);
  await shot('ferida');
  out.molhadoNeve = await run(`
    const app = window.vtt, st = app.store, ids = window.__ids;
    for (const id of ids) await st.updateEntity(id, { wounds: [], limbs: {} });
    for (const k of [1, 2]) await st.updateEntity(ids[k], { wet: 1 });
    for (const k of [0, 3]) await st.updateEntity(ids[k], { snowy: 1 });
    await new Promise(r => setTimeout(r, 2500));
    return ids.slice(0, 4).map(id => { const v = app.scenes.view(id), u = v.mesh.material.userData.wsU; return { id: v.e.media.id, patch: !!u, molhado: +(u?.wet.value ?? 0).toFixed(2), neve: +(u?.snow.value ?? 0).toFixed(2) }; });
  `);
  await shot('molhado_neve');
  if (out.molhadoNeve.some(x => !x.patch || x.molhado + x.neve < 0.3)) out.falhas.push('molhado/neve sem efeito ' + JSON.stringify(out.molhadoNeve));
  // as seis juntas e perto: todas pedem 768 e só 4 levam (as demais ficam em 448)
  out.lodPerto = await run(`
    const app = window.vtt, st = app.store, ids = window.__ids;
    for (const id of ids) await st.updateEntity(id, { wet: 0, snowy: 0 });
    const pos = [[-2.6, 0, 0.4], [-0.9, 0, 0.8], [0.9, 0, 0.8], [2.6, 0, 0.4], [-1.4, 0, -1.2], [1.4, 0, -1.2]];
    for (let i = 0; i < ids.length; i++) await st.updateEntity(ids[i], { position: pos[i], facing: Math.PI / 2 });
    app.cameras.controls.target.set(0, 1.4, 0); app.engine.camera.position.set(0, 2.6, 6); app.cameras.controls.update();
    await new Promise(r => setTimeout(r, 6000));
    return ids.map(id => app.scenes.view(id).custom.controller.lod);
  `);
  const altos = out.lodPerto.filter(l => l === 768).length;
  if (altos !== 4 || out.lodPerto.some(l => l !== 768 && l > 448)) out.falhas.push('LOD perto (esperado 4 em 768, resto <= 448): ' + out.lodPerto.join(','));
  await shot('perto');
  out.mortos = await run(`
    const app = window.vtt, st = app.store, ids = window.__ids;
    for (const id of ids) await st.updateEntity(id, { wet: 0, snowy: 0, pose: 'dead' });
    await new Promise(r => setTimeout(r, 4500));
    return ids.map(id => { const v = app.scenes.view(id), c = v.custom.controller;
      // inclinação da malha NO MUNDO: quem deita o morto é actions/poses.js (pelo grupo), igual aos bonecos
      const up = v.mesh.up.clone().set(0, 1, 0).applyQuaternion(v.mesh.getWorldQuaternion(v.mesh.quaternion.clone()));
      return { id: v.e.media.id, anim: c.curAnim, inclinacao: +Math.acos(Math.max(-1, Math.min(1, up.y))).toFixed(2) }; });
  `);
  await shot('mortos');
  if (out.mortos.some(x => x.anim !== 'cr_dead' || x.inclinacao < 1.2)) out.falhas.push('morto de pé ' + JSON.stringify(out.mortos));
  out.pass = out.falhas.length === 0;
  return out;
};
