// V6-B (8): personagem de PNG (puppet) de perto, 8 ângulos, para 3 imagens de entrada: boneco pintado, boneca com
// vestido (receita aleatória feminina) e um desenho chapado simples (formas). Folha de contato em sheet.png.
import { joinAsGM } from '../lib.mjs';
import * as fs from 'node:fs';
const require_ = () => fs;
import { ev, sleep, cam, grab, sheet } from './v6b_lib.mjs';

export default async ({ page, browser, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  out.setup = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters;
    const { createEntity } = await import('/js/shared/entities.js');
    const imp = await import('/js/characters/import/analyze.js');
    const wiz = await import('/js/characters/import/wizard.js');
    const mdl = await import('/js/characters/import/model.js');
    const mkMedia = async (cv, name) => {
      const id = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
      const img = { w: id.width, h: id.height, data: id.data };
      const det = imp.detectSkeleton(img);
      if (!det) return null;
      return wiz.buildMedia(app, { img, joints: det.joints, hem: det.info?.hem ?? null, shape: { ...mdl.SHAPE_DEFAULTS }, adjust: { brightness: 0, contrast: 1, saturation: 1, hue: 0, tint: '#ffffff', tintAmount: 0 }, height: 1.75, name, back: null, backUrl: null, backFlip: true, side: null, sideUrl: null, sideFlip: false, acc: [], strokes: [], modelInfo: null });
    };
    const r2 = C.randomRecipe(12345, { base: 'fem' });
    const flat = document.createElement('canvas'); flat.width = 300; flat.height = 700;
    { const g = flat.getContext('2d');
      g.fillStyle = '#f0c8a0'; g.beginPath(); g.ellipse(150, 80, 42, 52, 0, 0, Math.PI * 2); g.fill(); // cabeça
      g.fillStyle = '#5a3a1a'; g.beginPath(); g.ellipse(150, 55, 46, 34, 0, Math.PI, Math.PI * 2); g.fill(); // cabelo
      g.fillStyle = '#f0c8a0'; g.fillRect(138, 128, 24, 22); // pescoço
      g.fillStyle = '#b03030'; g.fillRect(95, 148, 110, 190); // tronco
      g.fillStyle = '#b03030'; g.fillRect(62, 150, 32, 150); g.fillRect(206, 150, 32, 150); // braços
      g.fillStyle = '#f0c8a0'; g.fillRect(64, 300, 28, 40); g.fillRect(208, 300, 28, 40); // mãos
      g.fillStyle = '#303860'; g.fillRect(98, 338, 48, 300); g.fillRect(154, 338, 48, 300); // pernas
      g.fillStyle = '#222'; g.fillRect(94, 638, 56, 26); g.fillRect(150, 638, 56, 26); // pés
      g.fillStyle = '#fff'; g.fillRect(130, 72, 10, 8); g.fillRect(160, 72, 10, 8); g.fillStyle = '#000'; g.fillRect(133, 74, 5, 5); g.fillRect(163, 74, 5, 5); }
    const inputs = [
      ['Doll', C.renderFrame(C.DEFAULT_RECIPE, { dir: 0, anim: 'idle', height: 760 })],
      ['Fem', C.renderFrame(r2, { dir: 0, anim: 'idle', height: 760 })],
      ['Flat', flat],
    ];
    const ids = {}, ok = {};
    const fac = Math.PI / 2;
    let x = -8;
    for (const [n, cv] of inputs) {
      const m = await mkMedia(cv, n);
      ok[n] = !!m;
      if (!m) continue;
      await st.createEntities([createEntity('token', { name: n, position: [x, 0, 0], facing: fac, media: m, size: app.charImport.tokenSize(m) })]);
      x += 8;
    }
    await new Promise(r => setTimeout(r, 4000));
    for (const [n] of inputs) { const e = Object.values(st.scene.entities).find(e => e.name === n); if (e) ids[n] = { id: e.id, at: e.position }; }
    window.__v6bP = ids;
    return { ids, ok };`, 240000);
  const rows = [];
  for (const [name, o] of Object.entries(out.setup.ids)) {
    const cells = [];
    for (const yaw of [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330]) {
      await cam(page, o.at, { yaw, dist: 2.9, height: 0.15, tY: 0.85, wait: 1500 });
      const b64 = await grab(page, { w: 420, h: 760 });
      cells.push({ label: `${yaw}°`, b64 });
      if ([30, 90, 330].includes(yaw)) require_('fs').writeFileSync(`${outDir}/${name}-${yaw}.png`, Buffer.from(b64, 'base64'));
    }
    rows.push({ label: name, cells });
  }
  await sheet(browser, `${outDir}/sheet.png`, rows, { cw: 125, ch: 190 });
  out.pageErrors = msgs.filter(m => /pageerror/.test(m));
  out.pass = !out.pageErrors.length && Object.values(out.setup.ok).every(Boolean);
  return out;
};
