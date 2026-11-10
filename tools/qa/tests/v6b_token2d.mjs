// V6-B (8): token 2D importado visto de 8 ângulos. Cria (1) billboard de 4 lados com letras/cores por lado (F vermelho,
// B azul, S verde com seta apontando para onde o perfil olha), (2) billboard de 2 lados, (3) personagem de PNG (puppet)
// sem imagem de lado e (4) com imagem de lado; gira a câmera em volta e registra qual textura/direção cada um mostra.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, cam, grab, sheet } from './v6b_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const up = async (cv, n) => { const b = await new Promise(r => cv.toBlob(r, 'image/png')); return (await app.uploadFile(new File([b], n, { type: 'image/png' }))).url; };
    const card = async (txt, col, arrow) => {
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const g = cv.getContext('2d');
      g.fillStyle = col; g.fillRect(40, 20, 176, 470);
      g.fillStyle = '#fff'; g.font = 'bold 150px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 128, 200);
      if (arrow) { g.beginPath(); g.moveTo(60, 380); g.lineTo(190, 380); g.lineTo(150, 340); g.moveTo(190, 380); g.lineTo(150, 420); g.lineWidth = 18; g.strokeStyle = '#ff0'; g.stroke(); }
      return up(cv, txt + '-v6b.png');
    };
    const F = await card('F', '#c0392b'), B = await card('B', '#2c5aa0'), S = await card('S', '#2e8b57', true);
    window.__v6b = { F, B, S };
    // personagem de PNG a partir do boneco pintado (frente) e, num segundo, com imagem de lado (o próprio boneco de perfil)
    const imp = await import('/js/characters/import/analyze.js');
    const wiz = await import('/js/characters/import/wizard.js');
    const mdl = await import('/js/characters/import/model.js');
    const fr = C.renderFrame(C.DEFAULT_RECIPE, { dir: 0, anim: 'idle', height: 700 });
    const id = fr.getContext('2d').getImageData(0, 0, fr.width, fr.height);
    const img = { w: id.width, h: id.height, data: id.data };
    const det = imp.detectSkeleton(img);
    const base = { img, joints: det.joints, hem: det.info?.hem ?? null, shape: { ...mdl.SHAPE_DEFAULTS }, adjust: { brightness: 0, contrast: 1, saturation: 1, hue: 0, tint: '#ffffff', tintAmount: 0 }, height: 1.75, name: 'PNG QA', back: null, backUrl: null, backFlip: true, side: null, sideUrl: null, sideFlip: false, acc: [], strokes: [], modelInfo: null };
    const p1 = await wiz.buildMedia(app, base);
    const sideCv = C.renderFrame(C.DEFAULT_RECIPE, { dir: 6, anim: 'idle', height: 700 });
    const p2 = await wiz.buildMedia(app, { ...base, name: 'PNG QA lado', side: sideCv, sideFlip: false });
    const fac = Math.PI / 2; // olhando para +Z (câmera yaw 0 = de frente)
    const list = [
      createEntity('token', { name: 'Bill4', position: [-10, 0, 0], facing: fac, media: { type: 'image', url: F, sides: 4, backUrl: B, sideUrl: S }, size: [0.85, 1.7] }),
      createEntity('token', { name: 'Bill2', position: [-5, 0, 0], facing: fac, media: { type: 'image', url: F, sides: 2, backUrl: B }, size: [0.85, 1.7] }),
      createEntity('token', { name: 'Png', position: [0, 0, 0], facing: fac, media: p1, size: app.charImport.tokenSize(p1) }),
      createEntity('token', { name: 'PngLado', position: [10, 0, 0], facing: fac, media: p2, size: app.charImport.tokenSize(p2) }),
      createEntity('token', { name: 'Boneco', position: [5, 0, 0], facing: fac, media: C.media(C.DEFAULT_RECIPE), size: C.tokenSize(C.DEFAULT_RECIPE) }),
    ];
    await st.createEntities(list);
    await new Promise(r => setTimeout(r, 4000));
    const by = n => Object.values(st.scene.entities).find(e => e.name === n)?.id || null;
    window.__v6bIds = { Bill4: by('Bill4'), Bill2: by('Bill2'), Png: by('Png'), PngLado: by('PngLado'), Boneco: by('Boneco') };
    return window.__v6bIds;`, 240000);
  const shots = [];
  const POS = { Bill4: [-10, 0, 0], Bill2: [-5, 0, 0], Png: [0, 0, 0], PngLado: [5, 0, 0], Boneco: [10, 0, 0] };
  const YAWS = [0, 45, 90, 135, 180, 225, 270, 315];
  const rows = [];
  for (const [name, P] of Object.entries(POS)) {
    const cells = [];
    for (const yaw of YAWS) {
      await cam(page, P, { yaw, dist: 3.6, height: 1.0, wait: name.startsWith('Png') || name === 'Boneco' ? 1600 : 700 });
      const info = await ev(page, `const app = window.vtt, U = window.__v6b, v = app.scenes.view(window.__v6bIds[${JSON.stringify(name)}]);
        const map = v?.mesh?.material?.map; const src = map?.image?.currentSrc || map?.image?.src || '';
        return { view: v?._view || null, sx: v?.mesh?.scale?.x, img: src.includes(U.F) ? 'F' : src.includes(U.B) ? 'B' : src.includes(U.S) ? 'S' : '-', dir: v?.custom?.controller?._hf?.dir ?? null };`);
      shots.push({ name, yaw, info });
      cells.push({ label: `${yaw}° ${info.view || ''} ${info.dir ?? ''}`, b64: await grab(page) });
    }
    rows.push({ label: name, cells });
  }
  await sheet(browser, `${outDir}/sheet.png`, rows, { cw: 170, ch: 245 });
  out.shots = shots;
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  // billboard de 4 lados: frente, perfil espelhado (seta para o lado certo), costas, perfil; PNG: direção = ângulo/45°
  const at = (n, y) => shots.find(x => x.name === n && x.yaw === y)?.info || {};
  out.checks = {
    bill4: at('Bill4', 0).img === 'F' && at('Bill4', 90).img === 'S' && at('Bill4', 90).sx === -1 && at('Bill4', 180).img === 'B' && at('Bill4', 270).img === 'S' && at('Bill4', 270).sx === 1,
    bill2: at('Bill2', 0).img === 'F' && at('Bill2', 180).img === 'B',
    pngDirs: [0, 45, 90, 135, 180, 225, 270, 315].every((y, i) => at('Png', y).dir === i),
  };
  out.pass = !out.pageErrors.length && Object.values(out.checks).every(Boolean);
  return out;
};
