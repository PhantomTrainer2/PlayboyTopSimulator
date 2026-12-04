// V8 P-FACE (A1): razão largura/altura do crânio de TODOS os presets (fv 2 e fv 3) × sexo × corpos extremos.
// Mede sem guarda (como a geometria sai das tabelas) e com guarda (o que é pintado). Pass: tudo com guarda em 0,76-0,94
// e normalize idempotente. Env: TAG (antes|depois).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
const TAG = process.env.TAG || 'x';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, `
    const C = await import('/js/characters/catalog.js'); const R = await import('/js/characters/rig.js'); const Hd = await import('/js/characters/paint/head.js');
    const out = { rows: [], idem: [], hwfh: [], tri: [] };
    // largura relativa à maior: têmpora (20% abaixo da coroa) e queixo (88% abaixo da coroa) — formato triangular/cone = valores baixos
    const widthAt = (lv, frac) => { const y = lv[0][0] - frac * (lv[0][0] - lv[lv.length - 1][0]); for (let i = 0; i < lv.length - 1; i++) { const a = lv[i], b = lv[i + 1]; if (y <= a[0] && y >= b[0]) { const t = (a[0] - y) / (a[0] - b[0] || 1); return a[1] + (b[1] - a[1]) * t; } } return lv[lv.length - 1][1]; };
    const tri = lv => { const wm = Math.max(...lv.map(r => r[1])); return [widthAt(lv, 0.2) / wm, widthAt(lv, 0.88) / wm]; };
    const bodies = [['padrao', {}], ['magro', { weight: 0, muscle: 0.1 }], ['gordo', { weight: 1, muscle: 0.3 }], ['forte', { weight: 0.4, muscle: 1 }]];
    for (const kind of ['v2', 'v3']) {
      const list = kind === 'v3' ? C.FACE_PRESETS_V3 : C.FACE_PRESETS;
      for (const p of list) for (const sex of ['masc', 'fem']) {
        if (p.sex !== 'any' && p.sex !== sex) continue;
        for (const [bn, bo] of bodies) {
          const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.base = sex; Object.assign(r.body, bo);
          if (kind === 'v3') C.faceV3(r, 4242, null, { presetId: p.id }); else C.faceV2(r, 4242, null, { presetId: p.id });
          const rec = C.normalize(r);
          const D = R.measure(rec);
          const raw = Hd.skullRatio(Hd.headLevelsFinal(D, rec.face, D.toon, false), D);
          const fin = Hd.skullRatio(Hd.headLevelsFinal(D, rec.face, D.toon, true), D);
          const tt = tri(Hd.headLevelsFinal(D, rec.face, D.toon, true));
          out.rows.push({ kind, id: p.id, sex, body: bn, raw: +raw.toFixed(3), fin: +fin.toFixed(3), hw: rec.face.hw, fh: rec.face.fh, temple: +tt[0].toFixed(3), chin: +tt[1].toFixed(3) });
        }
        const r2 = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r2.seed = 4242; r2.base = sex;
        if (kind === 'v3') C.faceV3(r2, 4242, null, { presetId: p.id }); else C.faceV2(r2, 4242, null, { presetId: p.id });
        const a = C.normalize(r2), b = C.normalize(a), c = C.normalize(b);
        out.idem.push(JSON.stringify(a) === JSON.stringify(c) && JSON.stringify(a) === JSON.stringify(b));
      }
    }
    // extremos de slider (jaw 0, chin 0) e receita salva com jaw 0: temple/queixo relativos
    for (const kind of ['v2', 'v3']) for (const [jw, ch] of [[0, 0], [0, 1], [1, 0], [1, 1]]) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.base = 'masc';
      if (kind === 'v3') C.faceV3(r, 4242, null, { presetId: 'oval_comum' }); else C.faceV2(r, 4242, null, { presetId: 'oval_comum' });
      r.face.jaw = jw; r.face.chin = ch; const rec = C.normalize(r); const D = R.measure(rec);
      const lvf = Hd.headLevelsFinal(D, rec.face, D.toon, true); const tt = tri(lvf);
      out.tri.push({ kind, jaw: jw, chin: ch, ratio: +Hd.skullRatio(lvf, D).toFixed(3), temple: +tt[0].toFixed(3), chinW: +tt[1].toFixed(3) });
    }
    // receita salva "velha" (valores extremos antigos): hw/fh devem ser limitados e normalize idempotente
    for (const [hw, fh, fv] of [[0.84, 1.2, 2], [1.2, 0.84, 2], [0.8, 1.2, 3], [1.2, 0.86, 3], [1, 1, 2]]) {
      const r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.face.fv = fv; r.face.hw = hw; r.face.fh = fh; r.face.preset = 'magro';
      const a = C.normalize(r), b = C.normalize(a);
      out.hwfh.push({ fv, in: [hw, fh], out: [a.face.hw, a.face.fh], idem: JSON.stringify(a) === JSON.stringify(b) });
    }
    return out;
  `, 300000);
  if (!r.ok) throw new Error(r.e);
  const o = r.r;
  writeFileSync(outDir + '/ratio-' + TAG + '.json', JSON.stringify(o, null, 1));
  const MIN = 0.76, MAX = 0.94;
  const bad = o.rows.filter(x => x.fin < MIN - 1e-3 || x.fin > MAX + 1e-3);
  const rawOut = o.rows.filter(x => x.raw < MIN || x.raw > MAX);
  const mm = a => [Math.min(...a), Math.max(...a)];
  console.log('linhas', o.rows.length, 'raw fora da faixa', rawOut.length, 'final fora da faixa', bad.length);
  console.log('raw min/max', mm(o.rows.map(x => x.raw)), 'final min/max', mm(o.rows.map(x => x.fin)));
  const byId = {};
  for (const x of o.rows) { const k = x.kind + ':' + x.id; (byId[k] ||= []).push(x.raw); }
  console.log(Object.entries(byId).map(([k, a]) => k + ' ' + mm(a).join('..')).join('\n'));
  console.log('hw/fh salvos', JSON.stringify(o.hwfh));
  const hwOK = o.hwfh.every(x => x.idem && x.out.every(v => v >= 0.93 - 1e-9 && v <= 1.07 + 1e-9));
  const tm = o.rows.map(x => x.temple), cm = o.rows.map(x => x.chin);
  console.log('temple/max min..max', mm(tm).join('..'), ' queixo/max min..max', mm(cm).join('..'));
  console.log('sliders extremos', JSON.stringify(o.tri));
  const pass = bad.length === 0 && o.idem.every(Boolean) && hwOK;
  console.log('idem presets', o.idem.every(Boolean), 'hwfh ok', hwOK);
  return { pass, bad: bad.slice(0, 10), rawOut: rawOut.length };
};
