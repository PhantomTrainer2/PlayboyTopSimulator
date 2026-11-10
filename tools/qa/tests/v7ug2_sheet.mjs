// V7 pacote U-gente (bloco 1): folha de bonecos com as peças novas/maiores (olho-câmera, olhos LED, androide,
// antena, circuitos nas têmporas/pele/pescoço, tatuagem neon, nuca). node run.mjs http://localhost:3408 tests/v7ug2_sheet.mjs out/v7ug2_sheet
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
      ['olho-câmera', mk(11, 'masc', r => { r.acc.implant = { id: 'cam_eye', color: '#ff3b30' }; r.hair.style = 'mohawk'; r.hair.color = '#39ff14'; return r; })],
      ['olhos LED verdes', mk(22, 'fem', r => { r.acc.implant = { id: 'led_eyes', color: '#39ff14' }; r.marks = ['circuit_temple']; return r; })],
      ['androide + braço dir.', mk(33, 'andro', r => { r.acc.implant = { id: 'android', color: '#3fe0ff' }; r.acc.cyberarm = { id: 'right', color: '#8a8f97' }; return r; })],
      ['antena + perna esq.', mk(44, 'fem', r => { r.acc.ears = { id: 'antenna', color: '#8a8f97' }; r.acc.cyberleg = { id: 'left', color: '#8a8f97' }; return r; })],
      ['circuito pele + pescoço', mk(55, 'masc', r => { r.marks = ['circuit_neck', 'circuit_skin']; r.acc.implant = { id: 'led_eyes', color: '#3fe0ff' }; return r; })],
      ['tatuagem neon + nuca', mk(66, 'fem', r => { r.marks = ['tat_neon']; r.acc.implant = { id: 'neck_port', color: '#3fe0ff' }; return r; })],
      ['tudo junto', mk(77, 'masc', r => { r.acc.implant = { id: 'cam_eye', color: '#3fe0ff' }; r.acc.ears = { id: 'antenna', color: '#8a8f97' }; r.acc.cyberleg = { id: 'both', color: '#8a8f97' }; r.marks = ['circuit_neck', 'circuit_temple', 'tat_neon']; return r; })],
      ['androide + LED roxo', mk(88, 'andro', r => { r.acc.implant = { id: 'android', color: '#b026ff' }; r.marks = ['circuit_temple']; return r; })],
    ];
    const out = [];
    for (const [label, rec] of set) {
      const cells = [];
      for (const [dir, nm] of [[0, 'frente'], [1, '3/4'], [2, 'perfil']]) {
        const cv = C.renderFrame(rec, { dir, anim: 'idle', height: 700 });
        cells.push({ b64: cv.toDataURL('image/png').split(',')[1], label: nm });
      }
      out.push({ label, cells });
    }
    return out;
  `, 300000);
  const data = Array.isArray(frames) ? frames : (frames?.r || frames?.result || []); const rows = data.map(r => ({ label: r.label, cells: r.cells }));
  await sheet(browser, `${outDir}/sheet.png`, rows, { cw: 170, ch: 245 });
  return { pass: rows.length === 8, n: rows.length };
};
