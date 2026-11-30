// W4 validação: sonda de pés (voo/afundar) e ponta da lâmina x impacto. Só leitura.
//   node run.mjs http://localhost:3881 tests/w4_vis_anim_probe.mjs out/w4_vis_anim_probe > out/w4_vis_anim_probe.json
import { mainEval } from '../lib.mjs';

async function pageProbe() {
  const C = await import('/js/characters/catalog.js');
  const I = await import('/js/characters/index.js');
  const A = await import('/js/characters/anims.js');
  const rec = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE));
  const out = { feet: {}, blade: {} };
  for (const n of ['walk', 'walk~L___', 'walk~M_A_', 'run', 'run~L___', 'sneak']) {
    A.resolveAnim(n);
    const N = 48; let mnL = 9, mnR = 9, both = 0, hipMin = 9, hipMax = -9, ankMin = 9;
    const ys = [];
    for (let i = 0; i < N; i++) {
      const j = I.sampleJoints(n, i / N, { recipe: rec });
      ys.push([j.legL.ankle[1], j.legR.ankle[1], j.hip[1]]);
    }
    const base = Math.min(...ys.map(y => Math.min(y[0], y[1])));
    for (const y of ys) { if (y[0] > base + 0.02 && y[1] > base + 0.02) both++; hipMin = Math.min(hipMin, y[2]); hipMax = Math.max(hipMax, y[2]); }
    out.feet[n] = { minAnkleY: +base.toFixed(3), bothAirFrac: +(both / N).toFixed(2), hipRange: [+hipMin.toFixed(3), +hipMax.toFixed(3)] };
  }
  // direção da lâmina (grip -> ponta) em unidades do boneco: ângulo vertical (+ = para cima) e horizontal (0 = frente) ao longo do golpe
  const W = { attack_slash: 'sword', attack_thrust: 'sword', atk_sword: 'sword', atk_heavy: 'greatsword', atk_blunt: 'mace', atk_spear: 'spear' };
  for (const [n, type] of Object.entries(W)) {
    const d = A.ANIMS[n]; const rows = [];
    for (let i = 0; i <= 14; i++) {
      const t = i / 14; const j = I.sampleJoints(n, t, { recipe: rec, armed: type === 'spear' ? 'pole' : 'blade' });
      // direção da mão: pulso -> ponta dos dedos (aproxima o eixo z local da mão = direção da lâmina)
      const w = j.armR.wrist, h = j.armR.hand; const dx = h[0] - w[0], dy = h[1] - w[1], dz = h[2] - w[2];
      const L = Math.hypot(dx, dy, dz) || 1;
      rows.push({ t: +t.toFixed(2), elev: Math.round(Math.asin(dy / L) * 180 / Math.PI), yaw: Math.round(Math.atan2(dx, dz) * 180 / Math.PI), handZ: +h[2].toFixed(2), handX: +h[0].toFixed(2), handY: +h[1].toFixed(2) });
    }
    out.blade[n] = { contact: d.contact, rows };
  }
  return out;
}

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, 'return (' + pageProbe.toString() + ')()', 120000);
  if (!r.ok) throw new Error(r.e);
  return { pass: true, out: r.r };
};
