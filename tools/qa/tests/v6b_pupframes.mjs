// V6-B (8): quadros do personagem de PNG direto do motor (sem cena): várias imagens de entrada × vistas θ.
// Folha em sheet.png (fundo xadrez para ver buracos/transparência). Uso rápido para iterar no model.js.
import { joinAsGM } from '../lib.mjs';
import { ev, sheet } from './v6b_lib.mjs';
import * as fs from 'node:fs';

const THETAS = [0, 22.5, 45, 67.5, 90, 135, 180, -135, -90, -67.5, -45, -22.5];
export default async ({ page, browser, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  const anim = process.env.ANIM || 'idle';
  const res = await ev(page, `
    const app = window.vtt, C = app.characters;
    const imp = await import('/js/characters/import/analyze.js');
    const { PuppetEngine } = await import('/js/characters/import/engine.js?v=' + Date.now());
    const { frameData } = await import('/js/characters/anims.js');
    const eng = new PuppetEngine();
    const flat = document.createElement('canvas'); flat.width = 300; flat.height = 700;
    { const g = flat.getContext('2d');
      g.fillStyle = '#f0c8a0'; g.beginPath(); g.ellipse(150, 80, 42, 52, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#5a3a1a'; g.beginPath(); g.ellipse(150, 55, 46, 34, 0, Math.PI, Math.PI * 2); g.fill();
      g.fillStyle = '#f0c8a0'; g.fillRect(138, 128, 24, 22);
      g.fillStyle = '#b03030'; g.fillRect(95, 148, 110, 190);
      g.fillStyle = '#b03030'; g.fillRect(62, 150, 32, 150); g.fillRect(206, 150, 32, 150);
      g.fillStyle = '#f0c8a0'; g.fillRect(64, 300, 28, 40); g.fillRect(208, 300, 28, 40);
      g.fillStyle = '#303860'; g.fillRect(98, 338, 48, 300); g.fillRect(154, 338, 48, 300);
      g.fillStyle = '#222'; g.fillRect(94, 638, 56, 26); g.fillRect(150, 638, 56, 26);
      g.fillStyle = '#fff'; g.fillRect(130, 72, 10, 8); g.fillRect(160, 72, 10, 8); g.fillStyle = '#000'; g.fillRect(133, 74, 5, 5); g.fillRect(163, 74, 5, 5); }
    const inputs = [['Doll', C.renderFrame(C.DEFAULT_RECIPE, { dir: 0, anim: 'idle', height: 760 })], ['Fem', C.renderFrame(C.randomRecipe(12345, { base: 'fem' }), { dir: 0, anim: 'idle', height: 760 })], ['Rnd', C.renderFrame(C.randomRecipe(777), { dir: 0, anim: 'idle', height: 760 })], ['Flat', flat]];
    const out = {};
    const pose = frameData(${JSON.stringify(anim)}, ${+(process.env.FRAME || 0)}, {}).pose;
    for (const [n, cv] of inputs) {
      const id = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
      const det = imp.detectSkeleton({ w: id.width, h: id.height, data: id.data });
      const J = {}; for (const [k, p] of Object.entries(det.joints)) J[k] = [p[0] / cv.width, p[1] / cv.height];
      const bmp = await createImageBitmap(cv);
      const r = await eng.load(n, { src: bmp, joints: J, hem: det.info?.hem != null ? det.info.hem / cv.height : null, shape: null, maxBodyPx: 900 });
      out[n] = { info: r.info, frames: [] };
      for (const th of ${JSON.stringify(THETAS)}) {
        const c = eng.frame(n, { theta: th * Math.PI / 180, pose, W: Math.round(560 * 0.72), H: 560 });
        const cc = document.createElement('canvas'); cc.width = c.width; cc.height = c.height;
        const g = cc.getContext('2d');
        for (let y = 0; y < cc.height; y += 16) for (let x = 0; x < cc.width; x += 16) { g.fillStyle = ((x + y) / 16) % 2 ? '#6a7a8a' : '#8a9aaa'; g.fillRect(x, y, 16, 16); }
        g.drawImage(c, 0, 0);
        out[n].frames.push(cc.toDataURL('image/png').split(',')[1]);
      }
    }
    return out;`, 240000);
  const rows = Object.entries(res).map(([n, o]) => ({ label: n, cells: o.frames.map((b64, i) => ({ label: THETAS[i] + '°', b64 })) }));
  await sheet(browser, `${outDir}/sheet.png`, rows, { cw: 126, ch: 175 });
  // grandes: 45 e -45 de cada
  for (const [n, o] of Object.entries(res)) for (const i of [2, 4, 10]) fs.writeFileSync(`${outDir}/${n}_${THETAS[i]}.png`, Buffer.from(o.frames[i], 'base64'));
  const info = Object.fromEntries(Object.entries(res).map(([n, o]) => [n, o.info]));
  return { info, pageErrors: msgs.filter(m => /pageerror/.test(m)), pass: true };
};
