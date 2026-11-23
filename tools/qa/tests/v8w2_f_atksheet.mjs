// V8-W2 pacote F: folha de quadros dos golpes atk_* (uma linha por animação, uma coluna por quadro).
// ANIMS=atk_sword,atk_heavy (lista separada por vírgula; padrão = todos os atk_* e shoot_pistol), DIR=2 (direção da câmera),
// FRAMES=0 (usa todos os quadros de cada animação). Saída: <outDir>/atk_sheet_<tag>.png
import { joinAsGM } from '../lib.mjs';
import { ev, sheet } from './v6b_lib.mjs';
const ALL = ['atk_dagger', 'atk_sword', 'atk_heavy', 'atk_heavy_sweep', 'atk_blunt', 'atk_blunt_smash', 'atk_spear', 'atk_jab_cross', 'atk_kick', 'shoot_pistol'];
export default async ({ page, browser, base, outDir }) => {
  await joinAsGM(page, base);
  const anims = (process.env.ANIMS || ALL.join(',')).split(',').filter(Boolean);
  const dir = +(process.env.DIR || 2), tag = process.env.TAG || ('d' + dir);
  const rows = await ev(page, `const C = window.vtt.characters, out = [];
    for (const anim of ${JSON.stringify(anims)}) {
      const AN = (await import('/js/characters/anims.js')).ANIMS; const n = AN[anim].frames; const cells = [];
      for (let fr = 0; fr < n; fr++) {
        const c = C.renderFrame(C.DEFAULT_RECIPE, { dir: ${dir}, anim, frame: fr, height: 300 });
        const cc = document.createElement('canvas'); cc.width = c.width; cc.height = c.height;
        const g = cc.getContext('2d'); g.fillStyle = '#8a9aaa'; g.fillRect(0, 0, cc.width, cc.height); g.drawImage(c, 0, 0);
        cells.push({ label: 'q' + fr, b64: cc.toDataURL('image/png').split(',')[1] });
      }
      out.push({ label: anim, cells });
    }
    return out;`);
  await sheet(browser, `${outDir}/atk_sheet_${tag}.png`, rows, { cw: 84, ch: 126 });
  return { pass: true, anims: anims.length, dir, file: `${outDir}/atk_sheet_${tag}.png` };
};
