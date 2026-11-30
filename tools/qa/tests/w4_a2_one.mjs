// W4 A2 — quadro único ampliado (contato) de alguns golpes, perfil (d2) e 3/4 (d1). Uso: node run.mjs http://localhost:3881 tests/w4_a2_one.mjs out/w4_a2/one
import { writeFileSync, mkdirSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
async function pageOne(args) {
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const A = await import('/js/characters/anims.js');
  const out = {};
  const H = 420, W = Math.round(H * 0.72);
  const cv = document.createElement('canvas'); cv.width = W * args.list.length * 2; cv.height = H;
  const g = cv.getContext('2d'); g.fillStyle = '#7d8590'; g.fillRect(0, 0, cv.width, cv.height);
  let x = 0;
  for (const [name, weapon, frame] of args.list) {
    const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); rec.weapons = [{ type: weapon, mount: 'hand', color: '#aab2bd' }];
    for (const d of [2, 1]) { g.drawImage(I.renderFrame(rec, { dir: d, anim: name, frame, height: H }), x, 0); x += W; }
  }
  return { png: cv.toDataURL('image/png').split(',')[1] };
}
export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const list = [['attack_thrust', 'sword', 4], ['atk_sword', 'sword', 5], ['atk_heavy', 'greatsword', 7], ['gk_throat', 'dagger', 12]];
  const r = await mainEval(page, 'return (' + pageOne.toString() + ')(' + JSON.stringify({ list }) + ')', 120000);
  if (!r.ok) return { pass: false, err: r.e };
  writeFileSync(outDir + '/one.png', Buffer.from(r.r.png, 'base64'));
  return { pass: true };
};
