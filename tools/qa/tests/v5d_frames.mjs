// V5-D: folha de quadros do boneco pintado (sem mesa): sentar, escalar, pendurar — de frente, 3/4, lado e costas.
// ANIMS=sit,climb (lista) e DIRS=0,1,2,4 mudam o que é pintado. Saída: frames.png. Também mede as mãos:
// sentado as mãos ficam perto das coxas (não esticadas para a frente); escalando as mãos ficam ABERTAS (mais
// afastadas que os ombros) e alternam — não cruzam.
import { mainEval } from '../lib.mjs';
import { writeFileSync } from 'node:fs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  const anims = (process.env.ANIMS || 'sit,sit_floor,drive,climb,climb_idle,hang').split(',');
  const dirs = (process.env.DIRS || '0,1,2,4').split(',').map(Number);
  const frames = (process.env.FRAMES || '0,4,8,12').split(',').map(Number);
  const r = await mainEval(page, `
    const C = await import('/js/characters/index.js');
    const cat = await import('/js/characters/catalog.js');
    const recipe = cat.DEFAULT_RECIPE;
    const anims = ${JSON.stringify(anims)}, dirs = ${JSON.stringify(dirs)}, frames = ${JSON.stringify(frames)};
    const H = 300, W = Math.round(H * 0.72);
    const cols = dirs.length * frames.length;
    const sheet = document.createElement('canvas'); sheet.width = W * cols; sheet.height = H * anims.length;
    const g = sheet.getContext('2d'); g.fillStyle = '#8a9099'; g.fillRect(0, 0, sheet.width, sheet.height);
    g.font = '14px sans-serif'; g.fillStyle = '#fff';
    anims.forEach((a, row) => {
      let col = 0;
      for (const d of dirs) for (const f of frames) {
        const c = C.renderFrame(recipe, { dir: d, anim: a, frame: f, height: H });
        g.drawImage(c, col * W, row * H);
        g.fillText(a + ' d' + d + ' f' + f, col * W + 4, row * H + 14);
        col++;
      }
    });
    // medidas das mãos (unidades de altura do corpo; +x = esquerda do personagem, +z = frente)
    const meas = {};
    for (const a of anims) {
      const list = [];
      for (let i = 0; i < 8; i++) {
        const J = C.sampleJoints(a, i / 8, {});
        list.push({ t: i / 8, hL: J.armL.hand, hR: J.armR.hand, sL: J.armL.shoulder, sR: J.armR.shoulder, hip: J.hip, kL: J.legL.knee, kR: J.legR.knee, aL: J.legL.ankle, aR: J.legR.ankle });
      }
      meas[a] = list;
    }
    return { png: sheet.toDataURL('image/png'), meas };
  `, 60000);
  if (!r.ok) return { pass: false, error: r.e };
  writeFileSync(`${outDir}/frames.png`, Buffer.from(r.r.png.split(',')[1], 'base64'));
  const M = r.r.meas, out = { anims };
  // sentado: mãos não muito à frente dos joelhos (z da mão ≤ z do joelho + 0,02) e abaixo do quadril + 0,1
  if (M.sit) {
    const s = M.sit[0];
    out.sit = { handZ: [s.hL[2], s.hR[2]], kneeZ: [s.kL[2], s.kR[2]], handY: [s.hL[1], s.hR[1]], hipY: s.hip[1] };
    out.sitOk = s.hL[2] <= s.kL[2] + 0.02 && s.hR[2] <= s.kR[2] + 0.02 && s.hL[1] < s.hip[1] + 0.12 && s.hR[1] < s.hip[1] + 0.12;
  }
  // escalada: mãos mais afastadas que os ombros (x da esquerda > x do ombro esq., x da direita < do ombro dir.),
  // sem cruzar, e alternando (uma sobe enquanto a outra desce)
  if (M.climb) {
    let open = true, crossed = false, alt = 0;
    for (const s of M.climb) {
      if (!(s.hL[0] > s.sL[0] + 0.01 && s.hR[0] < s.sR[0] - 0.01)) open = false;
      if (s.hL[0] < s.hR[0]) crossed = true;
      alt = Math.max(alt, Math.abs(s.hL[1] - s.hR[1]));
    }
    const kneesOut = M.climb.every(s => s.kL[0] > s.hip[0] + 0.06 && s.kR[0] < s.hip[0] - 0.06);
    out.climb = { open, crossed, alt: +alt.toFixed(3), kneesOut, sample: M.climb[0] };
    out.climbOk = open && !crossed && alt > 0.08 && kneesOut;
  }
  if (M.climb_idle) { const s = M.climb_idle[0]; out.climbIdleOk = s.hL[0] > s.sL[0] && s.hR[0] < s.sR[0]; }
  if (M.hang) { const s = M.hang[0]; out.hangOk = s.hL[0] > s.sL[0] - 0.01 && s.hR[0] < s.sR[0] + 0.01 && s.hL[0] > s.hR[0]; }
  out.pass = (out.sitOk ?? true) && (out.climbOk ?? true) && (out.climbIdleOk ?? true) && (out.hangOk ?? true);
  return out;
};
