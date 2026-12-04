// V8 P-BODY: folha de contato do corpo. Linhas = variantes (env ROWS: "nome:sexo:top:bottom:shoes[:raça]" separadas por ';'),
// colunas = direções (ou quadros: FRAMES=0,4,8 com DIRS de 1 valor). Env: DIRS, ANIM, FRAME, FRAMES, CROP="x0,y0,x1,y1" (frações do quadro),
// H, Z, TAG, HAIR, BODY (json), GLOVES (id da luva), HAND (pose p/ aimPose não; só luva). ANTES=1 serve o snapshot de "antes" (pasta SNAP).
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const SNAP = process.env.SNAP || 'C:/Users/gallo/AppData/Local/Temp/claude/1743d0ecca51ceab/dc37b94c-5d9b-4402-a8b0-bcf08d8ae754/scratchpad/before';
const FILES = ['characters/rig.js', 'characters/painter.js', 'characters/paint/body.js', 'characters/paint/race.js', 'characters/paint/clothes.js', 'characters/paint/gear.js'];
const DIRS = (process.env.DIRS || '0,1,2,3,4,5,6,7').split(',').map(Number);
const FRAMES = process.env.FRAMES ? process.env.FRAMES.split(',').map(Number) : null;
const ROWS = (process.env.ROWS || 'm-nu:masc:none:none:barefoot;f-nu:fem:none:none:barefoot;m-vest:masc:tshirt:jeans:boots;f-vest:fem:tshirt:skirt_pleated:boots').split(';').map(s => s.split(':'));
const TAG = process.env.TAG || 'x', H = +(process.env.H || 448), Z = +(process.env.Z || 1);
const CROP = (process.env.CROP || '0.05,0.02,0.95,0.99').split(',').map(Number);
export default async ({ page, base, outDir }) => {
  if (process.env.ANTES) {
    await page.route('**/js/**', async route => {
      const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
      if (FILES.includes(rel) && existsSync(SNAP + '/' + rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: readFileSync(SNAP + '/' + rel, 'utf8') });
      return route.continue();
    });
  }
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const I = await import('/js/characters/index.js');
    const DR = await import('/js/dnd/races.js'); const LK = await import('/js/dnd/look.js');
    const DIRS = ${JSON.stringify(DIRS)}, FRAMES = ${JSON.stringify(FRAMES)}, ROWS = ${JSON.stringify(ROWS)}, H = ${H}, Z = ${Z}, CROP = ${JSON.stringify(CROP)};
    const ANIM = ${JSON.stringify(process.env.ANIM || 'idle')}, FRAME = ${+(process.env.FRAME || 0)}, HAIR = ${JSON.stringify(process.env.HAIR || 'short')};
    const BODY = ${process.env.BODY || '{}'}, GLOVES = ${JSON.stringify(process.env.GLOVES || '')}, LIMBS = ${JSON.stringify(process.env.LIMBS || '')}, ARMED = ${JSON.stringify(process.env.ARMED || '')};
    const mk = ([nm, sex, top, bottom, shoes, race]) => {
      let r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.base = sex; r.name = nm;
      Object.assign(r.body, C.BASE_PRESETS[sex].body); r.body.height = sex === 'fem' ? 1.64 : 1.76;
      r.hair.style = HAIR; r.hair.facial = 'none'; r.acc.hat = { id: 'none', color: '#1e1f24' }; r.clothes.outer = { id: 'none' };
      r.clothes.top = top === 'none' ? { id: 'none' } : { id: top, color: '#7a8fb0' }; r.clothes.bottom = bottom === 'none' ? { id: 'none' } : { id: bottom, color: '#44506a' };
      r.clothes.shoes = shoes === 'barefoot' ? { id: 'barefoot' } : { id: shoes, color: '#4a3a2a' };
      if (GLOVES) r.clothes.gloves = { id: GLOVES, color: '#5a3a22' };
      if (race) { let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; r = LK.applyRaceLook(r, DR.resolveRace(race, null), { rnd }); if (top !== 'none') r.clothes.top = { id: top, color: '#7a8fb0' }; }
      Object.assign(r.body, BODY);
      return C.normalize(r);
    };
    const rowsRec = ROWS.map(mk);
    const cols = FRAMES ? FRAMES.map(f => ({ d: DIRS[0], f })) : DIRS.map(d => ({ d, f: FRAME }));
    const x0 = Math.round(CROP[0] * H * 0.72), y0 = Math.round(CROP[1] * H), x1 = Math.round(CROP[2] * H * 0.72), y1 = Math.round(CROP[3] * H);
    const cw = (x1 - x0) * Z, ch = (y1 - y0) * Z, pad = 3;
    const sh = document.createElement('canvas'); sh.width = cols.length * (cw + pad); sh.height = rowsRec.length * (ch + pad);
    const g = sh.getContext('2d'); g.fillStyle = '#4a4660'; g.fillRect(0, 0, sh.width, sh.height); g.imageSmoothingEnabled = false;
    rowsRec.forEach((rec, i) => cols.forEach((c, j) => { const cv = I.renderFrame(rec, { dir: c.d, anim: ANIM, frame: c.f, height: H, limbs: LIMBS || undefined, armed: ARMED || undefined }); g.drawImage(cv, x0, y0, x1 - x0, y1 - y0, j * (cw + pad), i * (ch + pad), cw, ch); }));
    return sh.toDataURL('image/png').split(',')[1];
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const p = outDir + '/sheet-' + TAG + (process.env.ANTES ? '-antes' : '') + '.png';
  writeFileSync(p, Buffer.from(r.r, 'base64'));
  return { pass: true, file: p };
};
