// V7-S (item 44): folhas de revisão das animações novas (ataques por arma, reações, finalizações) — 6 quadros por linha,
// vista 3/4 (dir 1) e de lado (dir 2). Confere que todo quadro pinta sem erro. Prints: s-anims-1..4.png
import { writeFileSync } from 'node:fs';
import { joinAsGM } from '../lib.mjs';
import { ev } from './v5r_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  const groups = [
    ['atk_dagger', 'atk_sword', 'atk_heavy', 'atk_heavy_sweep', 'atk_blunt', 'atk_blunt_smash', 'atk_spear', 'atk_jab_cross', 'atk_kick'],
    ['shoot_pistol', 'shoot_rifle', 'hurt_back', 'hurt_l', 'hurt_r', 'stagger', 'gkv_kneel', 'gkv_gut', 'gkv_throat'],
    ['gk_grab_stab', 'gk_throat', 'gk_impale', 'gk_spin_slash', 'gk_overhead_big', 'gk_uppercut', 'gk_uppercut_fist', 'gk_lift'],
    ['gk_stab_down', 'gk_aim_down', 'gk_buttstroke', 'gk_stomp', 'gk_neck_snap', 'gkv_impaled', 'gkv_headshot', 'gkv_lifted', 'gkv_neck'],
  ];
  out.sheets = [];
  for (let gi = 0; gi < groups.length; gi++) {
    const r = await ev(page, `
      const app = window.vtt, C = app.characters, { ANIMS } = await import('/js/characters/anims.js');
      const names = ${JSON.stringify(groups[gi])}, cols = 6, H = 200, W = Math.round(H * 0.72), dirs = [1, 2];
      const cv = document.createElement('canvas'); cv.width = 120 + cols * W * 2; cv.height = names.length * H; const g = cv.getContext('2d');
      g.fillStyle = '#c9ccd2'; g.fillRect(0, 0, cv.width, cv.height); g.font = '13px sans-serif'; g.fillStyle = '#111';
      const errs = [];
      names.forEach((n, i) => {
        const d = ANIMS[n]; if (!d) { errs.push(n + ': ausente'); return; }
        g.fillText(n, 4, i * H + 18);
        for (let k = 0; k < cols; k++) for (let j = 0; j < 2; j++) {
          const f = Math.round(k / (cols - 1) * (d.frames - 1));
          try { const fr = C.renderFrame(C.DEFAULT_RECIPE, { dir: dirs[j], anim: n, frame: f, height: H, armed: /shoot|gk_aim|buttstroke/.test(n) ? 'gun' : 'blade' }); g.drawImage(fr, 120 + (k * 2 + j) * W, i * H); }
          catch (e) { errs.push(n + ':' + f + ' ' + e.message); }
        }
      });
      return { url: cv.toDataURL('image/png'), errs };`, 120000);
    const file = `${outDir}/s-anims-${gi + 1}.png`;
    writeFileSync(file, Buffer.from(r.url.split(',')[1], 'base64'));
    out.sheets.push({ file, errs: r.errs });
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = out.sheets.every(s => !s.errs.length) && !out.errors.length;
  return out;
};
