// V5-K: folhas de quadros do boneco pintado (sem mesa) das animações sociais/de postura — de frente, 3/4 e de lado.
// GROUP=dance|gait|floor|seat|lean|talk|all (ou ANIMS=a,b,c), DIRS=0,1,2, FRAMES=0,4,8,12, H=260.
// Saída: k_<grupo>.png (uma por grupo). Também mede, para calibrar o encaixe: ponto mais baixo do corpo nas poses de
// chão (quadril → chão) e o quanto as costas ficam atrás do token nas poses encostadas.
import { mainEval } from '../lib.mjs';
import { writeFileSync } from 'node:fs';

const GROUPS = {
  dance: ['dance_groove', 'dance_disco', 'dance_samba', 'dance_robot', 'dance_club', 'dance_ballet', 'dance_macarena', 'dance_slow'],
  gait: ['walk', 'walk_delicate', 'walk_feminine', 'walk_swagger', 'walk_brute', 'walk_clumsy', 'walk_elegant', 'walk_upright', 'walk_tired', 'walk_cool'],
  run: ['run', 'run_delicate', 'run_feminine', 'run_swagger', 'run_brute', 'run_clumsy', 'run_elegant', 'run_upright', 'run_tired', 'run_cool'],
  floor: ['sit_floor', 'sitf_cross', 'sitf_lotus', 'sitf_seiza', 'sitf_knee', 'sitf_hug', 'sitf_side', 'sitf_sprawl', 'sitf_squat', 'sitf_kneel'],
  seat: ['sit', 'sit_arms', 'sit_cross', 'sit_slouch', 'sit_lean', 'sit_back'],
  lean: ['lean_wall', 'lean_wall_foot', 'sit_tree', 'sit_tree_rest'],
  talk: ['talk_happy', 'talk_tense', 'talk_angry', 'listen', 'listen_tense', 'nod', 'laugh', 'think', 'shrug', 'cross_arms', 'cross_arms_angry', 'hands_hips', 'hands_hips_angry', 'scratch_head', 'shake_head', 'point', 'facepalm'],
};

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const groups = process.env.ANIMS ? { custom: process.env.ANIMS.split(',') } : (process.env.GROUP && process.env.GROUP !== 'all' ? { [process.env.GROUP]: GROUPS[process.env.GROUP] } : GROUPS);
  const dirs = (process.env.DIRS || '0,1,2').split(',').map(Number);
  const frames = (process.env.FRAMES || '0,6').split(',').map(Number);
  const H = Number(process.env.H || 240);
  const out = { sheets: [] };
  for (const [g, anims] of Object.entries(groups)) {
    const r = await mainEval(page, `
      const C = await import('/js/characters/index.js');
      const A = await import('/js/characters/anims.js');
      const rig = await import('/js/characters/rig.js');
      const cat = await import('/js/characters/catalog.js');
      const recipe = cat.DEFAULT_RECIPE;
      const anims = ${JSON.stringify(anims)}, dirs = ${JSON.stringify(dirs)}, frames = ${JSON.stringify(frames)};
      const H = ${H}, W = Math.round(H * 0.72);
      const cols = dirs.length * frames.length;
      const sheet = document.createElement('canvas'); sheet.width = W * cols; sheet.height = H * anims.length;
      const g = sheet.getContext('2d'); g.fillStyle = '#8a9099'; g.fillRect(0, 0, sheet.width, sheet.height);
      g.font = '12px sans-serif';
      anims.forEach((a, row) => {
        let col = 0;
        for (const d of dirs) for (const f0 of frames) {
          const def = A.ANIMS[a]; const f = def ? f0 % def.frames : 0;
          const c = C.renderFrame(recipe, { dir: d, anim: a, frame: f, height: H });
          g.fillStyle = (row + col) % 2 ? '#848b94' : '#8f969f'; g.fillRect(col * W, row * H, W, H);
          g.strokeStyle = '#5a606a'; g.beginPath(); g.moveTo(col * W, row * H + H - 0.025 / 1.25 * H); g.lineTo(col * W + W, row * H + H - 0.025 / 1.25 * H); g.stroke();
          g.drawImage(c, col * W, row * H);
          g.fillStyle = '#fff'; g.fillText(a + ' d' + d + ' f' + f, col * W + 3, row * H + 12);
          col++;
        }
      });
      // medidas (unidades de altura do corpo, padrão): quadril, ponto mais baixo (joelhos/tornozelos/pés), costas
      const D = A.defaultD();
      const meas = {};
      for (const a of anims) {
        const def = A.ANIMS[a]; if (!def) { meas[a] = 'faltando'; continue; }
        const fd = A.frameData(a, 0, { D });
        const J = rig.solve(D, fd.pose);
        let low = Infinity;
        for (const k of ['legL', 'legR']) for (const p of ['K', 'A', 'heel', 'toe', 'ball']) low = Math.min(low, J[k][p][1]);
        let back = Infinity;
        for (const L of J.levels) back = Math.min(back, L.c[2] - (L.zb || 0.06));
        meas[a] = { hipY: +J.P0[1].toFixed(3), low: +low.toFixed(3), hipAboveLow: +(J.P0[1] - low).toFixed(3), back: +back.toFixed(3), head: +J.head[1].toFixed(3), seat: def.seat || null, seatH: def.seatH ?? null };
      }
      return { png: sheet.toDataURL('image/png'), meas };
    `, 120000);
    if (!r.ok) { out[g] = { error: r.e }; continue; }
    writeFileSync(`${outDir}/k_${g}.png`, Buffer.from(r.r.png.split(',')[1], 'base64'));
    out.sheets.push(`k_${g}.png`);
    out[g] = r.r.meas;
  }
  out.pass = Object.values(out).every(v => !v?.error);
  return out;
};
