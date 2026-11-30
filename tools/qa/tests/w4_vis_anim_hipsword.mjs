// W4 validação (item 44): arma montada no quadril/costas (como no catálogo) — ela aparece na MÃO durante os golpes?
// Compara os golpes (atk_*, attack_*, gk_*) no quadro de impacto, com weapons=[{type, mount:'hip'|'back'}] e armed=blade/pole (como o dollMedia passa).
//   node run.mjs http://localhost:3881 tests/w4_vis_anim_hipsword.mjs out/w4_vis_anim_hip > out/w4_vis_anim_hip.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

async function pageHip() {
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const A = await import('/js/characters/anims.js');
  const cases = [['attack_slash', 'sword', 'hip', 'blade'], ['attack_thrust', 'sword', 'hip', 'blade'], ['atk_sword', 'sword', 'hip', 'blade'], ['atk_dagger', 'dagger', 'hip', 'blade'], ['atk_heavy', 'greatsword', 'back', 'blade'],
    ['atk_blunt', 'mace', 'hip', 'blade'], ['atk_spear', 'spear', 'back', 'pole'], ['shoot_pistol', 'pistol', 'holster', 'gun'], ['shoot_rifle', 'rifle', 'back', 'gun2'], ['gk_stab_down', 'sword', 'hip', 'blade']];
  const H = 220, W = Math.round(H * 0.72), cols = 3;
  const cv = document.createElement('canvas'); cv.width = cols * 2 * W; cv.height = cases.length * (H + 14);
  const g = cv.getContext('2d'); g.fillStyle = '#7d8590'; g.fillRect(0, 0, cv.width, cv.height); g.font = '11px sans-serif';
  const info = [];
  cases.forEach(([name, type, mount, armed], i) => {
    const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
    rec.weapons = [{ type, mount, color: '#aab2bd' }];
    const d = A.ANIMS[name], f = Math.round((d.contact ?? 0.4) * (d.frames - 1));
    g.fillStyle = '#fff'; g.fillText(name + ' arma=' + type + '@' + mount + ' armed=' + armed + ' q' + f + ' (d2 | d0)', 3, i * (H + 14) + 11);
    [2, 0].forEach((dir, k) => {
      const c = I.renderFrame(rec, { dir, anim: name, frame: f, height: H, armed });
      g.drawImage(c, k * W, i * (H + 14) + 14);
    });
    // mesma coisa com a arma na mão (referência)
    const rec2 = JSON.parse(JSON.stringify(rec)); rec2.weapons[0].mount = 'hand';
    [2, 0].forEach((dir, k) => { const c = I.renderFrame(rec2, { dir, anim: name, frame: f, height: H, armed }); g.drawImage(c, (2 + k) * W, i * (H + 14) + 14); });
    info.push(name);
  });
  return { png: cv.toDataURL('image/png').split(',')[1], info };
}

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, 'return (' + pageHip.toString() + ')()', 120000);
  if (!r.ok) throw new Error(r.e);
  writeFileSync(outDir + '/hip.png', Buffer.from(r.r.png, 'base64'));
  return { pass: true, info: r.r.info };
};
