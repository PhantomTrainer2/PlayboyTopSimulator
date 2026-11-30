// W4 validação visual (itens 14/44): TODOS os quadros dos golpes, com a arma na mão, em perfil (d2), de frente (d0) e de costas (d4).
// Uma folha por clipe em <outDir>/atk-<clipe>.png (10 quadros por linha). ONLY=a,b limita os clipes.
//   node run.mjs http://localhost:3881 tests/w4_vis_anim_attacks.mjs out/w4_vis_anim_atk > out/w4_vis_anim_atk.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

const CLIPS = [
  ['attack_slash', 'sword'], ['attack_thrust', 'sword'], ['attack_overhead', 'sword'], ['atk_dagger', 'dagger'], ['atk_sword', 'sword'],
  ['atk_heavy', 'greatsword'], ['atk_heavy_sweep', 'greatsword'], ['atk_blunt', 'mace'], ['atk_blunt_smash', 'hammer'], ['atk_spear', 'spear'],
  ['atk_jab_cross', null], ['atk_kick', null], ['punch', null], ['shoot', 'pistol'], ['shoot_pistol', 'pistol'], ['shoot_rifle', 'rifle'], ['cast', 'wand'], ['cast_big', 'staff'],
  ['gk_grab_stab', 'dagger'], ['gk_throat', 'dagger'], ['gk_impale', 'spear'], ['gk_spin_slash', 'sword'], ['gk_overhead_big', 'greatsword'], ['gk_uppercut', 'mace'], ['gk_lift', 'spear'], ['gk_stab_down', 'sword'], // W4 A2: finalizações
  ['hurt', null], ['hurt_l', null], ['stagger', null], ['dodge', null], ['throw', null], ['slap', null],
];

async function pageSheet(args) {
  const { name, weapon, dirs } = args;
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const A = await import('/js/characters/anims.js');
  const def = A.ANIMS[name], n = def.frames;
  const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
  if (weapon) rec.weapons = [{ type: weapon, mount: 'hand', color: '#aab2bd' }];
  const H = 200, W = Math.round(H * 0.72), cols = 10, per = Math.ceil(n / cols);
  const rowsN = dirs.length * per;
  const cv = document.createElement('canvas'); cv.width = cols * W; cv.height = rowsN * (H + 14);
  const g = cv.getContext('2d'); g.fillStyle = '#7d8590'; g.fillRect(0, 0, cv.width, cv.height); g.font = '11px sans-serif';
  const cf = def.contact != null ? Math.round(def.contact * (n - 1)) : -1;
  let r = 0;
  for (const d of dirs) for (let p = 0; p < per; p++, r++) {
    const y0 = r * (H + 14);
    for (let k = 0; k < cols; k++) {
      const f = p * cols + k; if (f >= n) break;
      const c = I.renderFrame(rec, { dir: d, anim: name, frame: f, height: H });
      g.drawImage(c, k * W, y0 + 14);
      g.fillStyle = f === cf ? '#ff5a4a' : '#fff'; g.fillText((k === 0 ? 'd' + d + ' ' : '') + 'q' + f + (f === cf ? '*' : ''), k * W + 3, y0 + 11);
    }
  }
  return { png: cv.toDataURL('image/png').split(',')[1], n, contact: def.contact ?? null, fps: def.fps };
}

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
  const out = {};
  for (const [name, weapon] of CLIPS) {
    if (only && !only.includes(name)) continue;
    const r = await mainEval(page, 'return (' + pageSheet.toString() + ')(' + JSON.stringify({ name, weapon, dirs: [2, 0, 4] }) + ')', 240000);
    if (!r.ok) { out[name] = { err: r.e.split('\n')[0] }; continue; }
    writeFileSync(outDir + '/atk-' + name + '.png', Buffer.from(r.r.png, 'base64'));
    out[name] = { n: r.r.n, contact: r.r.contact, fps: r.r.fps, weapon };
  }
  return { pass: !Object.values(out).some(v => v.err), out };
};
