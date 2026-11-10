// V7 pacote U-gente: folha de bonecos cyberpunk (8 receitas x frente/¾/perfil) com as peças novas. Gera PNG em outDir.
// node run.mjs http://localhost:3392 tests/v7ug_sheet.mjs out/v7ug_sheet   (saída: sheet.png)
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
      ['camera + mohawk', mk(11, 'masc', r => { r.acc.implant = { id: 'cam_eye', color: '#ff3b30' }; r.hair.style = 'mohawk'; r.hair.color = '#39ff14'; return r; })],
      ['androide + braço dir.', mk(22, 'andro', r => { r.acc.implant = { id: 'android', color: '#3fe0ff' }; r.acc.cyberarm = { id: 'right', color: '#8a8f97' }; return r; })],
      ['antena + perna esq.', mk(33, 'fem', r => { r.acc.ears = { id: 'antenna', color: '#8a8f97' }; r.acc.cyberleg = { id: 'left', color: '#8a8f97' }; return r; })],
      ['duas pernas + circuito', mk(44, 'masc', r => { r.acc.cyberleg = { id: 'both', color: '#8a8f97' }; r.marks = ['circuit_neck']; return r; })],
      ['tatuagem neon', mk(55, 'fem', r => { r.marks = ['tat_neon']; r.acc.implant = { id: 'face_lines', color: '#ff2bd6' }; return r; })],
      ['androide + perna dir.', mk(66, 'andro', r => { r.acc.implant = { id: 'android', color: '#ff2bd6' }; r.acc.cyberleg = { id: 'right', color: '#3a3d44' }; return r; })],
      ['tudo junto', mk(77, 'masc', r => { r.acc.implant = { id: 'cam_eye', color: '#3fe0ff' }; r.acc.ears = { id: 'antenna', color: '#8a8f97' }; r.acc.cyberleg = { id: 'left', color: '#8a8f97' }; r.marks = ['circuit_neck', 'tat_neon']; return r; })],
      ['controle (sem peça nova)', mk(88, 'fem', r => { r.acc.implant = { id: 'jaw_plate', color: '#3fe0ff' }; return r; })],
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
