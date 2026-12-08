// V8 P-PIPE (4.1a) — tabela de extensão por peça: quanto cada cabelo/chapéu/item de costas/ombreira/pescoço passa do corpo nu (idle, 8 direções).
// Saída: <out>/items.json = { hair:{id:[dTop,dHalf]}, hat:{...}, back:{...}, shoulders:{...}, neck:{...} } (unidades do corpo; usado em characters/framing.js).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';
import { PAGE_LIB } from './x5_pp_lib.mjs';
export default async ({ page, base, outDir }) => {
  await page.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const r = await mainEval(page, PAGE_LIB + `
    const mk = (mut, base) => { const r = JSON.parse(JSON.stringify(mkRec(base))); mut(r); return C.normalize(r); };
    const ext = (rec, band) => { let half = 0, top = 0; for (let d = 0; d < 8; d++) { const b = bigBox(rec, d, 'idle', 0, 100, {}, band); if (!b) continue; half = Math.max(half, Math.max(-b.bl, b.br)); top = Math.max(top, b.top); } return [top, half]; };
    const BH = [0.8, 2], BS = [0.68, 0.86], BT = [0.3, 0.9];
    const out = { hair: {}, hat: {}, back: {}, shoulders: {}, neck: {}, base: {} };
    const bare = r => { r.hair.style = 'bald'; for (const k of Object.keys(r.acc)) r.acc[k] = { id: 'none' }; r.clothes.shoulders = { id: 'none' }; r.weapons = []; };
    const put = (tbl, id, e, b0, h0) => { const o = tbl[id] || (tbl[id] = [0, 0]); o[0] = Math.max(o[0], +(e[0] - b0[0]).toFixed(3)); o[1] = Math.max(o[1], +Math.max(0, e[1] - h0).toFixed(3)); };
    for (const sex of ['hm', 'hf']) {
      const naked = mk(bare, sex);
      const b0 = ext(naked, BT), hh = ext(naked, BH), ss = ext(naked, BS); out.base[sex] = { torso: b0, head: hh, shoulder: ss };
      for (const h of C.HAIRSTYLES) put(out.hair, h.id, ext(mk(r => { bare(r); r.hair.style = h.id; }, sex), BH), hh, hh[1]);
      for (const a of C.ACCESSORIES.filter(a => a.slot === 'hat' && a.id !== 'none')) put(out.hat, a.id, ext(mk(r => { bare(r); r.acc.hat = { id: a.id, color: a.color }; }, sex), BH), hh, hh[1]);
      for (const slot of ['back', 'neck']) for (const a of C.ACCESSORIES.filter(a => a.slot === slot && a.id !== 'none')) put(out[slot], a.id, ext(mk(r => { bare(r); r.acc[slot] = { id: a.id, color: a.color }; }, sex), BT), b0, b0[1]);
      for (const s of C.OUTFITS.filter(s => s.slot === 'shoulders' && s.id !== 'none')) put(out.shoulders, s.id, ext(mk(r => { bare(r); r.clothes.shoulders = { id: s.id, color: s.color }; }, sex), BS), ss, ss[1]);
    }
    return out;`, 900000);
  if (!r.ok) throw new Error(r.e);
  writeFileSync(`${outDir}/items.json`, JSON.stringify(r.r, null, 1));
  const top = (o, i) => Object.entries(o).sort((a, b) => b[1][i] - a[1][i]).slice(0, 6).map(([k, v]) => k + ':' + v[i]).join(' ');
  console.log('base', JSON.stringify(r.r.base));
  for (const s of ['hair', 'hat', 'back', 'shoulders', 'neck']) console.log(s, 'top>', top(r.r[s], 0), '| half>', top(r.r[s], 1));
  return { pass: true };
};
