// Ajudantes dos testes do pacote K (V5): cena com bonecos pintados, personagem de PNG, imagem comum, parede, árvore
// e cadeira; câmera; leitura da animação atual.
import { mainEval } from '../lib.mjs';

export const sleep = ms => new Promise(r => setTimeout(r, ms));
export async function ev(page, code, timeout = 60000) {
  const r = await mainEval(page, code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}

/**
 * Cria a cena de teste. tokens: [{ name, kind: 'doll'|'png'|'image', at:[x,y,z], facing, cls?, owner? }]
 * Também: parede de 8 m em z = wallZ, árvore (carvalho 6 m) em `tree`, cadeira em `chair`. Devolve { ids, wall, tree, chair }.
 */
export async function setup(page, { tokens = [], wallZ = -3, tree = [9, 0, 0], chair = null, sofa = null } = {}) {
  return ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const specs = ${JSON.stringify(tokens)};
    let puppet = null, imgUrl = null;
    if (specs.some(s => s.kind === 'png')) {
      const imp = await import('/js/characters/import/analyze.js');
      const wiz = await import('/js/characters/import/wizard.js');
      const mdl = await import('/js/characters/import/model.js');
      const fr = C.renderFrame(C.DEFAULT_RECIPE, { dir: 0, anim: 'idle', height: 700 });
      const id = fr.getContext('2d').getImageData(0, 0, fr.width, fr.height);
      const img = { w: id.width, h: id.height, data: id.data };
      const det = imp.detectSkeleton(img);
      if (det) {
        const S = { img, joints: det.joints, hem: det.info?.hem ?? null, shape: { ...mdl.SHAPE_DEFAULTS }, adjust: { brightness: 0, contrast: 1, saturation: 1, hue: 0, tint: '#ffffff', tintAmount: 0 }, height: 1.75, name: 'PNG QA', back: null, backUrl: null, backFlip: true, side: null, sideUrl: null, sideFlip: false, acc: [], strokes: [], modelInfo: null };
        puppet = await wiz.buildMedia(app, S);
      }
    }
    if (specs.some(s => s.kind === 'image')) {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512;
      const g = cv.getContext('2d'); g.fillStyle = '#3b6fb0';
      g.beginPath(); g.arc(128, 70, 42, 0, Math.PI * 2); g.fill();
      g.fillRect(84, 115, 88, 170); g.fillStyle = '#e0b48a'; g.fillRect(56, 120, 26, 150); g.fillRect(174, 120, 26, 150);
      g.fillStyle = '#2d3b55'; g.fillRect(88, 285, 34, 210); g.fillRect(134, 285, 34, 210);
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      imgUrl = (await app.uploadFile(new File([blob], 'silhueta-k.png', { type: 'image/png' }))).url;
    }
    const R = C.DEFAULT_RECIPE;
    const list = [];
    for (const s of specs) {
      const base = { name: s.name, position: s.at, facing: s.facing ?? Math.PI / 2, ownerIds: s.owner ? [s.owner] : [] };
      if (s.cls) base.class = { id: s.cls, level: 1, resources: {}, active: {} };
      if (s.kind === 'png' && puppet) list.push(createEntity('token', { ...base, media: puppet, size: app.charImport.tokenSize(puppet), collider: { radius: 0.25, height: 1.75 } }));
      else if (s.kind === 'image') list.push(createEntity('token', { ...base, media: { type: 'image', url: imgUrl }, size: [0.85, 1.7] }));
      else list.push(createEntity('token', { ...base, media: C.media(R), size: C.tokenSize(R), collider: { radius: 0.25, height: 1.7 } }));
    }
    const extra = [createEntity('wall', { name: 'Parede QA', a: [-6, ${wallZ}], b: [6, ${wallZ}], height: 3, thickness: 0.2 })];
    ${tree ? `extra.push(createEntity('prop', { name: 'Árvore QA', primitive: 'tree', params: { species: 'oak', height: 6, seed: 3 }, position: ${JSON.stringify(tree)}, collider: 'markers' }));` : ''}
    ${chair ? `extra.push(createEntity('prop', { name: 'Cadeira QA', primitive: 'pack:chair-wood', position: ${JSON.stringify(chair)}, rotation: [0, 0, 0] }));` : ''}
    ${sofa ? `extra.push(createEntity('prop', { name: 'Sofá QA', primitive: 'pack:sofa', position: ${JSON.stringify(sofa)}, rotation: [0, 0, 0] }));` : ''}
    await st.createEntities([...list, ...extra]);
    await new Promise(r => setTimeout(r, 2500));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
    const ids = {};
    for (const s of specs) ids[s.name] = by(s.name);
    return { ids, wall: by('Parede QA'), tree: by('Árvore QA'), chair: by('Cadeira QA'), sofa: by('Sofá QA'), puppetOk: !!puppet };
  `, 180000);
}

/** Câmera orbital olhando para um ponto (yaw em graus, 0 = +Z). */
export async function look(page, target, { yaw = 0, dist = 6, height = 1.4, wait = 1500 } = {}) {
  return ev(page, `
    const app = window.vtt, T = ${JSON.stringify(target)};
    app.cameras.setMode('orbit');
    const a = ${yaw} * Math.PI / 180;
    app.cameras.flight = null;
    app.engine.camera.position.set(T[0] + Math.sin(a) * ${dist}, T[1] + ${height}, T[2] + Math.cos(a) * ${dist});
    app.cameras.controls.target.set(T[0], T[1] + 0.8, T[2]);
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, ${wait}));
    return true;`);
}

/** Animação atual dos tokens (boneco/PNG: quadro pintado; outros: animState). */
export async function anims(page, ids) {
  return ev(page, `const app = window.vtt; const out = {};
    for (const [k, id] of Object.entries(${JSON.stringify(ids)})) { const v = id && app.scenes.view(id); out[k] = v ? (v.custom?.controller?.curAnim || v.animState) : null; }
    return out;`);
}
