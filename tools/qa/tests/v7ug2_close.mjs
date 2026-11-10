// V7 pacote U-gente (bloco 1): close da cabeça (altura 1400) para conferir olho-câmera, LED, androide, circuitos.
// node run.mjs http://localhost:3408 tests/v7ug2_close.mjs out/v7ug2_close
import { joinAsGM } from '../lib.mjs';
import { ev, sheet } from './v6b_lib.mjs';
export default async ({ page, browser, base, outDir }) => {
  await joinAsGM(page, base);
  const frames = await ev(page, `
    const C = window.vtt.characters;
    const mk = (seed, base, over) => {
      const r = JSON.parse(JSON.stringify(C.randomRecipe(seed, { era: 'cyberpunk', base })));
      r.name = ''; r.weapons = [];
      Object.assign(r, over(r)); return C.normalize(r);
    };
    const set = [
      ['olho-câmera', mk(11, 'masc', r => { r.acc.implant = { id: 'cam_eye', color: '#ff3b30' }; return r; })],
      ['olhos LED', mk(22, 'fem', r => { r.acc.implant = { id: 'led_eyes', color: '#39ff14' }; r.marks = ['circuit_temple', 'circuit_skin']; return r; })],
      ['androide', mk(33, 'andro', r => { r.acc.implant = { id: 'android', color: '#3fe0ff' }; r.marks = ['circuit_neck']; return r; })],
      ['antena + nuca', mk(44, 'fem', r => { r.acc.ears = { id: 'antenna', color: '#8a8f97' }; r.acc.implant = { id: 'neck_port', color: '#3fe0ff' }; return r; })],
    ];
    const out = [];
    for (const [label, rec] of set) {
      const cells = [];
      for (const [dir, nm] of [[0, 'frente'], [1, '3/4'], [2, 'perfil']]) {
        const cv = C.renderFrame(rec, { dir, anim: 'idle', height: 1400 });
        cells.push({ b64: cv.toDataURL('image/png').split(',')[1], label: nm });
      }
      out.push({ label, cells });
    }
    return out;
  `, 300000);
  const data = Array.isArray(frames) ? frames : (frames?.r || frames?.result || []); const rows = data.map(r => ({ label: r.label, cells: r.cells }));
  await sheet(browser, `${outDir}/sheet.png`, rows, { cw: 300, ch: 430 });
  return { pass: rows.length === 4, n: rows.length };
};
