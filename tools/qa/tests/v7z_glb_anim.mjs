// V7 (item 46, pedido Z, itens 2/3): clipes de animação e pose do modelo 3D, e o seletor do criador.
//  - mapeamento por nome (mapModelClips): 'Death' não vira 'eat'; 'Position' não vira 'sit'; 'Crouch_Walk' não vira 'walk';
//  - figure.glb (Idle, Walk, Death): morrer toca o clipe de morte (o boneco deita pelo próprio clipe);
//  - figure_noclip.glb (sem clipe): morrer tomba o boneco por rotação suave até ficar deitado, sem afundar no chão;
//  - sem clipe de andar: balanço ao andar; escala pela estatura do token; sombras nas malhas;
//  - criador de personagem: seletor "Aparência: Procedural | Modelo 3D pronto" com a lista de modelos da mesa.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5k_lib.mjs';

const FX = fileURLToPath(new URL('../fixtures/', import.meta.url));

export default async ({ page, base, msgs, outDir }) => {
  const out = {};
  await joinAsGM(page, base);
  await ev(page, `window.vtt.glbImport.open({}); await new Promise(r => setTimeout(r, 400)); return 1;`);
  const importFile = async (name) => {
    await page.setInputFiles('input[type=file][accept*="glb"]', path.join(FX, name));
    await ev(page, `for (let i = 0; i < 200; i++) { if (window.vtt.store.state.assets.some(x => x.folder === 'Modelos 3D' && x.name === ${JSON.stringify(name)})) return 1; await new Promise(r => setTimeout(r, 250)); } return 0;`, 120000);
  };
  await importFile('figure.glb');
  await importFile('figure_noclip.glb');
  const urlOf = name => ev(page, `return window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D' && x.name === ${JSON.stringify(name)}).url;`);
  const aUrl = await urlOf('figure.glb'), bUrl = await urlOf('figure_noclip.glb');
  // 2 tokens: A com clipes, B sem clipes (criados pelo mesmo caminho do botão "Usar")
  for (const [name, x] of [['figure.glb', -3], ['figure_noclip.glb', 3]]) {
    await ev(page, `const a = window.vtt.store.state.assets.find(x => x.folder === 'Modelos 3D' && x.name === ${JSON.stringify(name)}); await window.vtt.glbImport.apply(a, { position: [${x}, 0, 0] }); return 1;`);
  }
  const tokOf = url => ev(page, `for (let i = 0; i < 120; i++) { const sc = window.vtt.store.state.scenes[window.vtt.store.viewSceneId]; const e = Object.values(sc?.entities || {}).find(x => x.media?.url === ${JSON.stringify(url)}); if (e) return e.id; await new Promise(r => setTimeout(r, 200)); } return null;`);
  const tA = await tokOf(aUrl), tB = await tokOf(bUrl);
  out.tA = tA; out.tB = tB;
  const viewReady = id => ev(page, `for (let i = 0; i < 300; i++) { const v = window.vtt.scenes.views.get(${JSON.stringify(id)}); if (v?.model) return true; await new Promise(r => setTimeout(r, 150)); } return false;`, 90000);
  out.viewA = await viewReady(tA);
  out.viewB = await viewReady(tB);
  await sleep(1500);

  // (a) mapeamento por nome (função pura, com nomes difíceis)
  out.map = await ev(page, `const m = await import('/js/engine/entities/tokenView.js'); return Object.keys(m.mapModelClips([{ name: 'Armature|Death' }, { name: 'Idle_01' }, { name: 'Walk' }, { name: 'Crouch_Walk' }, { name: 'Position' }, { name: 'Fall' }, { name: 'Talk' }, { name: 'Attack_Slash' }])).sort();`);
  out.mapHasWrong = out.map.some(k => ['eat', 'sit', 'walk_x'].includes(k)) || out.map.length !== 7;
  out.mapOk = ['attack_slash', 'crouch_walk', 'death', 'fall', 'idle', 'talk', 'walk'].every(k => out.map.includes(k));

  // (b) figure.glb: clipes ligados e morte pelo clipe (rotação do Raiz, o modelo continua reto)
  out.actionsA = await ev(page, `const v = window.vtt.scenes.views.get(${JSON.stringify(tA)}); return Object.keys(v?.actions || {}).sort();`);
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(tA)}, { pose: 'dead' }); await new Promise(r => setTimeout(r, 1600)); return 1;`);
  out.deadA = await ev(page, `const v = window.vtt.scenes.views.get(${JSON.stringify(tA)}); const r = v.model.getObjectByName('Raiz'); return { modelRotX: +v.model.rotation.x.toFixed(3), raizQx: +r.quaternion.x.toFixed(3), death: !!v.actions.death, time: +(v.actions.death?.time || 0).toFixed(2) };`);
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(tA)}, { pose: null }); await new Promise(r => setTimeout(r, 900)); return 1;`);

  // (c) figure_noclip.glb: sem clipe de morte → tomba por rotação suave, sem afundar
  const sampleB = await ev(page, `const id = ${JSON.stringify(tB)}; const v = window.vtt.scenes.views.get(id); const s = []; await window.vtt.store.updateEntity(id, { pose: 'dead' });
    for (let i = 0; i < 14; i++) { await new Promise(r => setTimeout(r, 150)); s.push(+v.model.rotation.x.toFixed(3)); }
    return { samples: s, y: +v.model.position.y.toFixed(3), lift: +(v._tiltLift || 0).toFixed(3), y0: +(v._modelY0 || 0).toFixed(3) };`, 60000);
  out.tiltB = sampleB;
  out.tiltSmooth = sampleB.samples.some(x => x < -0.1 && x > -1.5) && sampleB.samples[sampleB.samples.length - 1] <= -1.5;
  out.tiltLiftOk = sampleB.y >= sampleB.y0 - 0.01;
  await ev(page, `await window.vtt.store.updateEntity(${JSON.stringify(tB)}, { pose: null }); await new Promise(r => setTimeout(r, 1200)); return 1;`);
  out.reviveB = await ev(page, `return +window.vtt.scenes.views.get(${JSON.stringify(tB)}).model.rotation.x.toFixed(3);`);

  // (d) balanço ao andar sem clipe de andar (B), e escala pela estatura + sombras (A e B)
  const bob = await ev(page, `const id = ${JSON.stringify(tB)}; const v = window.vtt.scenes.views.get(id); const ys = [];
    const p = window.vtt.store.moveToken(id, [3, 0, 2], 1.2);
    for (let i = 0; i < 14; i++) { await new Promise(r => setTimeout(r, 90)); ys.push(v.model.position.y); }
    await p; return { range: +(Math.max(...ys) - Math.min(...ys)).toFixed(4) };`, 60000);
  out.bobRange = bob.range;
  out.bobOk = bob.range > 0.01;
  out.scale = await ev(page, `const { Box3 } = await import('three'); const res = {};
    for (const [k, id] of [['A', ${JSON.stringify(tA)}], ['B', ${JSON.stringify(tB)}]]) { const v = window.vtt.scenes.views.get(id); const b = new Box3().setFromObject(v.model); const sz = { y: b.max.y - b.min.y };
      let shadows = 0, meshes = 0; v.model.traverse(o => { if (o.isMesh) { meshes++; if (o.castShadow) shadows++; } });
      res[k] = { tokenH: window.vtt.store.state.scenes[window.vtt.store.viewSceneId].entities[id].size[1], boxH: +sz.y.toFixed(3), meshes, shadows }; }
    return res;`);
  out.scaleOk = [out.scale.A, out.scale.B].every(s => Math.abs(s.boxH - s.tokenH) < 0.1 * s.tokenH + 0.02 && s.meshes > 0 && s.shadows === s.meshes);

  // (e) seletor do criador: "Aparência: Procedural | Modelo 3D pronto" com os modelos da mesa
  await ev(page, `window.vtt.openCharacterCreator({ tokenId: ${JSON.stringify(tA)} }); await new Promise(r => setTimeout(r, 900)); return 1;`);
  out.picker = await ev(page, `const box = document.querySelector('.glb-pick'); if (!box) return null; const btns = [...box.querySelectorAll('button')].map(b => ({ t: b.textContent.trim(), on: b.classList.contains('primary') })); const opts = [...box.querySelectorAll('select option')].map(o => o.textContent.trim()); return { btns, opts };`);
  out.pickerOk = !!out.picker && out.picker.btns.some(b => /Procedural/.test(b.t))
    && out.picker.btns.some(b => /Modelo 3D pronto/.test(b.t) && b.on) && out.picker.opts.some(o => /figure/.test(o));
  await ev(page, `document.querySelector('.glb-pick')?.scrollIntoView({ block: 'center' }); return 1;`).catch(() => { });
  await page.screenshot({ path: `${outDir}/z-anim-criador.png` }).catch(() => { });

  out.errors = msgs.filter(m => /pageerror/i.test(m) && !/AudioContext/i.test(m)).slice(0, 6);
  out.pass = out.viewA && out.viewB && out.mapOk && !out.mapHasWrong
    && out.actionsA.includes('death') && out.actionsA.includes('walk') && out.actionsA.includes('idle')
    && out.deadA.death && Math.abs(out.deadA.modelRotX) < 0.01 && Math.abs(out.deadA.raizQx) > 0.1
    && out.tiltSmooth && out.tiltLiftOk && Math.abs(out.reviveB) < 0.01
    && out.bobOk && out.scaleOk && out.pickerOk && !out.errors.length;
  return out;
};
