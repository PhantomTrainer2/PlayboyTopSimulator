// V5-N: folhas de quadros do boneco pintado com CONDIÇÕES (mancar, tremer, braço ferido, mão na barriga, frio, calor,
// tonto, fraco) compostas sobre andar/correr/estilos do pacote K e parado; animações de uma vez (espirrar, tossir…).
// GROUP=walk|idle|style|shots|all (ou ANIMS=a,b,c), DIRS=0,2, FRAMES=0,4,8,12, H=240. Saída: n_<grupo>.png.
// Também mede: a perna direita (ferida) fica mais esticada no andar mancando e o ciclo fica assimétrico.
import { mainEval } from '../lib.mjs';
import { writeFileSync } from 'node:fs';

const GROUPS = {
  walk: ['walk', 'walk~L___', 'walk~M___', 'walk~D___', 'walk~_W__', 'walk~___S', 'walk~__A_', 'walk~__C_'],
  idle: ['idle', 'idle~L___', 'idle~__A_', 'idle~__B_', 'idle~__CS', 'idle~__H_', 'idle~D___', 'idle~_W__'],
  style: ['walk_feminine', 'walk_feminine~L___', 'walk_brute~M___', 'walk_swagger~L__S', 'run~L___', 'run_upright~M___', 'sit~___S', 'sneak~L___'],
  shots: ['sneeze', 'cough', 'yawn', 'retch', 'wipe_brow', 'growl'],
};

export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1200);
  const groups = process.env.ANIMS ? { custom: process.env.ANIMS.split(',') } : (process.env.GROUP && process.env.GROUP !== 'all' ? { [process.env.GROUP]: GROUPS[process.env.GROUP] } : GROUPS);
  const dirs = (process.env.DIRS || '0,2').split(',').map(Number);
  const H = Number(process.env.H || 220);
  const out = { sheets: [] };
  for (const [g, anims] of Object.entries(groups)) {
    const frames = (process.env.FRAMES || (g === 'shots' ? '0,4,7,9,12' : '0,4,8,12')).split(',').map(Number);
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
      g.font = '11px sans-serif';
      const missing = [];
      anims.forEach((a, row) => {
        const n = A.resolveAnim(a);
        if (n !== a) missing.push(a + '→' + n);
        let col = 0;
        for (const d of dirs) for (const f0 of frames) {
          const def = A.ANIMS[n]; const f = def ? f0 % def.frames : 0;
          const c = C.renderFrame(recipe, { dir: d, anim: n, frame: f, height: H });
          g.fillStyle = (row + col) % 2 ? '#848b94' : '#8f969f'; g.fillRect(col * W, row * H, W, H);
          g.drawImage(c, col * W, row * H);
          g.fillStyle = '#fff'; g.fillText(a + ' d' + d + ' f' + f, col * W + 3, row * H + 12);
          col++;
        }
      });
      // medidas: joelho direito (ferido) × esquerdo ao longo do ciclo e quanto tempo cada pé fica apoiado
      const D = A.defaultD();
      const meas = {};
      for (const a of anims) {
        const n = A.resolveAnim(a), def = A.ANIMS[n];
        if (!def || !def.loop) continue;
        let kL = 0, kR = 0, ys = [];
        for (let i = 0; i < def.frames; i++) { const p = A.frameData(n, i, { D }).pose; kL += p.legL.knee; kR += p.legR.knee; ys.push(p.root.y || 0); }
        meas[a] = { kneeL: +(kL / def.frames).toFixed(3), kneeR: +(kR / def.frames).toFixed(3), yRange: +(Math.max(...ys) - Math.min(...ys)).toFixed(3) };
      }
      return { png: sheet.toDataURL('image/png'), meas, missing };
    `, 120000);
    if (!r.ok) { out[g] = { error: r.e }; continue; }
    writeFileSync(`${outDir}/n_${g}.png`, Buffer.from(r.r.png.split(',')[1], 'base64'));
    out.sheets.push(`n_${g}.png`);
    out[g] = { meas: r.r.meas, missing: r.r.missing };
  }
  const w = out.walk?.meas;
  out.checks = w ? { limpStiffKnee: w['walk~L___'].kneeR < w.walk.kneeR * 0.8, dragStiffer: w['walk~M___'].kneeR < w['walk~L___'].kneeR, limpBobs: w['walk~L___'].yRange > w.walk.yRange } : null;
  out.pass = Object.values(out).every(v => !v?.error) && (!out.checks || Object.values(out.checks).every(Boolean)) && Object.values(out).every(v => !(v?.missing?.length));
  return out;
};
