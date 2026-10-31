// V5-D (32 e 27): armas NA MÃO e sentar com as mãos apoiadas.
// Tokens lado a lado: boneco pintado com espada, boneco com pistola, imagem comum (PNG com transparência) com espada e
// personagem de PNG (puppet) com espada. Mede a distância entre a empunhadura da arma e a mão pintada no quadro atual
// (projetada na tela) e tira prints de frente, de lado e de costas. Depois senta um boneco numa cadeira e outro numa
// poltrona (mãos nas coxas / nos braços do assento).
// Prints: hands-front.png, hands-side.png, hands-back.png, hands-attack.png, sit.png
import { joinAsGM } from '../lib.mjs';
import { ev, look, sleep } from './v5d_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const ids = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    // imagem comum: silhueta de gente com os braços ao lado do corpo (fundo transparente)
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
    const g = cv.getContext('2d'); g.fillStyle = '#3b6fb0';
    g.beginPath(); g.arc(128, 70, 42, 0, Math.PI * 2); g.fill();
    g.fillRect(84, 115, 88, 170); g.fillStyle = '#e0b48a'; g.fillRect(56, 120, 26, 150); g.fillRect(174, 120, 26, 150);
    g.fillStyle = '#2d3b55'; g.fillRect(88, 285, 34, 210); g.fillRect(134, 285, 34, 210);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const up = await app.uploadFile(new File([blob], 'silhueta-qa.png', { type: 'image/png' }));
    // personagem de PNG (puppet): o próprio boneco pintado de frente vira o PNG
    const imp = await import('/js/characters/import/analyze.js');
    const wiz = await import('/js/characters/import/wizard.js');
    const mdl = await import('/js/characters/import/model.js');
    const fr = C.renderFrame(C.DEFAULT_RECIPE, { dir: 0, anim: 'idle', height: 700 });
    const id = fr.getContext('2d').getImageData(0, 0, fr.width, fr.height);
    const img = { w: id.width, h: id.height, data: id.data };
    const det = imp.detectSkeleton(img);
    let puppet = null;
    if (det) {
      const S = { img, joints: det.joints, hem: det.info?.hem ?? null, shape: { ...mdl.SHAPE_DEFAULTS }, adjust: { brightness: 0, contrast: 1, saturation: 1, hue: 0, tint: '#ffffff', tintAmount: 0 }, height: 1.75, name: 'PNG QA', back: null, backUrl: null, backFlip: true, side: null, sideUrl: null, sideFlip: false, acc: [], strokes: [], modelInfo: null };
      try { puppet = await wiz.buildMedia(app, S); } catch (err) { puppet = { error: String(err) }; }
    }
    const f = Math.PI / 2; // olhando para +Z (câmera de frente)
    const R = C.DEFAULT_RECIPE;
    const doll = (name, x) => createEntity('token', { name, position: [x, 0, 0], facing: f, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } });
    const list = [doll('Espada', -3), doll('Pistola', -1), createEntity('token', { name: 'Imagem', position: [1, 0, 0], facing: f, media: { type: 'image', url: up.url }, size: [0.85, 1.7] })];
    if (puppet && !puppet.error) list.push(createEntity('token', { name: 'PNG', position: [3, 0, 0], facing: f, media: puppet, size: app.charImport.tokenSize(puppet), collider: { radius: 0.25, height: 1.75 } }));
    await st.createEntities(list);
    await new Promise(r => setTimeout(r, 1500));
    const by = n => Object.values(st.scene.entities).find(e => e.kind === 'token' && e.name === n)?.id || null;
    const out = { espada: by('Espada'), pistola: by('Pistola'), imagem: by('Imagem'), png: by('PNG'), puppetErr: puppet?.error || (det ? null : 'sem esqueleto') };
    await app.arms.equip(out.espada, 'tpl:espada');
    await app.arms.equip(out.pistola, 'tpl:pistola');
    await app.arms.equip(out.imagem, 'tpl:espada');
    if (out.png) await app.arms.equip(out.png, 'tpl:espada');
    await new Promise(r => setTimeout(r, 2500));
    return out;
  `, 120000);
  out.ids = ids;
  // empunhadura × mão pintada, em pixels de tela
  const measure = async () => ev(page, `
    const app = window.vtt, THREE = await import('three');
    const { handAnchor } = await import('/js/engine/handAnchor.js');
    const cam = app.engine.camera, r = app.engine.renderer.domElement.getBoundingClientRect();
    const res = {}, _c = new THREE.Vector3();
    for (const [k, id] of Object.entries(${JSON.stringify(ids)})) {
      if (!id || k === 'puppetErr') continue;
      const v = app.scenes.view(id), it = app.arms.attachments.get(id);
      if (!v || !it?.holder) { res[k] = { missing: !it?.holder }; continue; }
      scene: { app.engine.scene.updateMatrixWorld(); }
      const grip = (it.holder.userData.grip || new THREE.Vector3()).clone().applyMatrix4(it.holder.matrixWorld);
      cam.getWorldPosition(_c); const tc = new THREE.Vector3(_c.x - v.displayPos.x, 0, _c.z - v.displayPos.z).normalize();
      const side = Math.cos(v.e.facing || 0) * tc.z + Math.sin(v.e.facing || 0) * -tc.x >= 0 ? 1 : -1;
      const A = handAnchor(v, side);
      const hand = A ? A.pos.clone().applyMatrix4(v.anim.matrixWorld) : null;
      const px = p => { const q = p.clone().project(cam); return [(q.x * 0.5 + 0.5) * r.width, (-q.y * 0.5 + 0.5) * r.height]; };
      const old = v.displayPos.clone().add(new THREE.Vector3(0, (v.e.size?.[1] || 1.6) * 0.46, 0)); // onde ficava antes (aprox.)
      const g2 = px(grip), h2 = hand ? px(hand) : null;
      res[k] = { grip: g2.map(Math.round), hand: h2 ? h2.map(Math.round) : null, dist: h2 ? Math.round(Math.hypot(g2[0] - h2[0], g2[1] - h2[1])) : null, rig: !!A?.rig, anim: v.custom?.controller?.curAnim || v.animState };
    }
    return res;`);
  await look(page, [0, 0, 0], { yaw: 0, dist: 7.5, height: 0.9, wait: 3500 });
  out.front = await measure();
  await page.screenshot({ path: `${outDir}/hands-front.png` });
  await look(page, [0, 0, 0], { yaw: 60, dist: 7.5, height: 0.9, wait: 3000 });
  out.side = await measure();
  await page.screenshot({ path: `${outDir}/hands-side.png` });
  await look(page, [0, 0, 0], { yaw: 180, dist: 7.5, height: 0.9, wait: 3000 });
  out.back = await measure();
  await page.screenshot({ path: `${outDir}/hands-back.png` });
  // ataque: a arma acompanha a mão durante a animação
  await look(page, [-2, 0, 0], { yaw: 25, dist: 4.5, height: 0.8, wait: 1500 });
  await ev(page, `const app = window.vtt; for (const id of [${JSON.stringify(ids.espada)}]) app.characters.playLocal(id, 'attack_slash'); return true;`);
  await sleep(350);
  out.attack = await measure();
  await page.screenshot({ path: `${outDir}/hands-attack.png` });
  await sleep(1500);
  await look(page, [-3, 0, 0], { yaw: 20, dist: 2.2, height: 0.3, wait: 2500 });
  await page.screenshot({ path: `${outDir}/hands-close-doll.png` });
  await look(page, [1, 0, 0], { yaw: -15, dist: 2.2, height: 0.3, wait: 2500 });
  await page.screenshot({ path: `${outDir}/hands-close-image.png` });
  // ---------------- 27: sentar (cadeira = mãos nas coxas; poltrona = antebraços nos braços do assento)
  const sit = await ev(page, `
    const app = window.vtt, st = app.store;
    const { createEntity } = await import('/js/shared/entities.js');
    await st.createEntities([createEntity('prop', { name: 'Cadeira', primitive: 'pack:chair-wood', position: [-2, 0, 4], rotation: [0, 0, 0] }), createEntity('prop', { name: 'Poltrona', primitive: 'pack:armchair', position: [1, 0, 4], rotation: [0, 0, 0] })]);
    await new Promise(r => setTimeout(r, 2500));
    const ch = Object.values(st.scene.entities).find(e => e.name === 'Cadeira'), ar = Object.values(st.scene.entities).find(e => e.name === 'Poltrona');
    await st.updateEntity(${JSON.stringify(ids.pistola)}, { equipped: null });
    await st.updateEntity(${JSON.stringify(ids.espada)}, { equipped: null });
    await st.updateEntity(${JSON.stringify(ids.espada)}, { position: [-2, 0, 3], facing: Math.PI / 2 });
    await st.updateEntity(${JSON.stringify(ids.pistola)}, { position: [1, 0, 3], facing: Math.PI / 2 });
    await new Promise(r => setTimeout(r, 800));
    const r1 = await app.actions.sit?.(${JSON.stringify(ids.espada)}, ch.id).catch?.(e => String(e));
    const r2 = await app.actions.sit?.(${JSON.stringify(ids.pistola)}, ar.id).catch?.(e => String(e));
    await new Promise(r => setTimeout(r, 2500));
    const a = app.scenes.view(${JSON.stringify(ids.espada)}), b = app.scenes.view(${JSON.stringify(ids.pistola)});
    return { hasSit: !!app.actions.sit, r1: r1 ?? null, r2: r2 ?? null, poseA: a.e.pose, poseB: b.e.pose, animA: a.custom?.controller?.curAnim, animB: b.custom?.controller?.curAnim };
  `);
  out.sit = sit;
  await look(page, [-0.5, 0, 4], { yaw: 0, dist: 4.5, height: 0.6, wait: 3000 });
  await page.screenshot({ path: `${outDir}/sit.png` });
  await look(page, [-0.5, 0, 4], { yaw: 70, dist: 4.5, height: 0.6, wait: 3000 });
  await page.screenshot({ path: `${outDir}/sit-side.png` });
  const ok = m => m && Object.entries(m).every(([k, x]) => x.dist != null && x.dist <= 6);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = ok(out.front) && ok(out.side) && ok(out.back) && sit.animA === 'sit' && sit.animB === 'sit_arms' && !out.errors.length;
  return out;
};
