// W4 validação (item 44, "direção"): para cada golpe, ângulo horizontal do braço/mão de ataque em relação à frente do boneco
// no quadro de impacto (contact) e a trajetória x/z da mão. +x = esquerda do boneco, +z = frente. Ângulo 0 = reto à frente.
//   node run.mjs http://localhost:3881 tests/w4_vis_anim_dir.mjs out/w4_vis_anim_dir > out/w4_vis_anim_dir.json
import { writeFileSync, mkdirSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

async function pageDir() {
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const A = await import('/js/characters/anims.js');
  const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
  const out = {};
  for (const [n, d] of Object.entries(A.ANIMS)) {
    if (d.contact == null) continue;
    const arm = /shoot|gk_aim|buttstroke/.test(n) ? 'gun' : null;
    const ang = (j, side) => { const s = j[side].shoulder, h = j[side].hand; const dx = h[0] - s[0], dz = h[2] - s[2]; return { deg: Math.round(Math.atan2(dx, dz) * 180 / Math.PI), reach: +Math.hypot(dx, dz).toFixed(2), y: +(h[1] - s[1]).toFixed(2) }; };
    const at = t => { const j = I.sampleJoints(n, t, { recipe: rec, armed: arm }); return { R: ang(j, 'armR'), L: ang(j, 'armL'), chestYaw: null, chest: j.chest, hip: j.hip }; };
    const c = at(d.contact);
    // guinada do tronco: direção ombro esquerdo -> ombro direito no impacto
    const j = I.sampleJoints(n, d.contact, { recipe: rec, armed: arm });
    const sl = j.armL.shoulder, sr = j.armR.shoulder;
    const torsoDeg = Math.round(Math.atan2(sl[2] - sr[2], sl[0] - sr[0]) * 180 / Math.PI); // 0 = ombros alinhados com o eixo x do boneco
    const j0 = I.sampleJoints(n, 0, { recipe: rec, armed: arm });
    const torso0 = Math.round(Math.atan2(j0.armL.shoulder[2] - j0.armR.shoulder[2], j0.armL.shoulder[0] - j0.armR.shoulder[0]) * 180 / Math.PI);
    out[n] = { contact: d.contact, R: c.R, L: c.L, torsoYawAtContact: torsoDeg, torsoYawAtStart: torso0 };
  }
  return out;
}

export default async ({ page, base, outDir }) => {
  mkdirSync(outDir, { recursive: true });
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, 'return (' + pageDir.toString() + ')()', 120000);
  if (!r.ok) throw new Error(r.e);
  writeFileSync(outDir + '/dir.json', JSON.stringify(r.r, null, 1));
  return { pass: true, n: Object.keys(r.r).length, out: r.r };
};
