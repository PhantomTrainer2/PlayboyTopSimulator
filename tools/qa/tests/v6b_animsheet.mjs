// V6-B: folha de quadros de uma animação do boneco pintado em várias direções (ANIM=nome, FRAMES=0,8,16)
import { joinAsGM } from '../lib.mjs';
import { ev, sheet } from './v6b_lib.mjs';
export default async ({ page, browser, base, outDir }) => {
  await joinAsGM(page, base);
  const anim = process.env.ANIM || 'bath_tub', frames = (process.env.FRAMES || '0,8,16,24').split(',').map(Number);
  const rows = await ev(page, `const C = window.vtt.characters, out = [];
    for (const fr of ${JSON.stringify(frames)}) { const cells = [];
      for (const dir of [0, 1, 2, 3, 4, 6]) { const c = C.renderFrame(C.DEFAULT_RECIPE, { dir, anim: ${JSON.stringify(anim)}, frame: fr, height: 420 });
        const cc = document.createElement('canvas'); cc.width = c.width; cc.height = c.height; const g = cc.getContext('2d'); g.fillStyle = '#8a9aaa'; g.fillRect(0, 0, cc.width, cc.height);
        g.strokeStyle = '#c33'; g.beginPath(); g.moveTo(0, cc.height * (1 - 0.025 / 1.25)); g.lineTo(cc.width, cc.height * (1 - 0.025 / 1.25)); g.stroke(); g.drawImage(c, 0, 0);
        cells.push({ label: 'q' + fr + ' d' + dir, b64: cc.toDataURL('image/png').split(',')[1] }); }
      out.push({ label: ${JSON.stringify(anim)} + ' ' + fr, cells }); }
    return out;`);
  await sheet(browser, `${outDir}/${anim}.png`, rows, { cw: 170, ch: 240 });
  return { pass: true };
};
