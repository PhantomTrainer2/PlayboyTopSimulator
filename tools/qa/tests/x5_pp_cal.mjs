// V8 P-PIPE (4.1a) — Node puro (sem navegador): calibra a extensão analítica (characters/framing.js animExtent) contra a caixa REAL medida por
// x5_pp_probe (JSON em PROBE=<pasta>, receitas RECS). Lista as animações em que a análise ficou ABAIXO do desenho real (pad insuficiente)
// e mede o custo de frameSpec (ms por receita nova). Uso: node tests/x5_pp_cal.mjs  (PROBE=out/x5_pp_p1 RECS=hm,hf,cent EXCL=hx_ )
import { readFileSync, existsSync } from 'node:fs';
const J = '../../../public/js/';
const C = await import(J + 'characters/catalog.js'), DR = await import(J + 'dnd/races.js'), LK = await import(J + 'dnd/look.js');
const FR = await import(J + 'characters/warFactionRecipe.js'), PT = await import(J + 'characters/painter.js'), FM = await import(J + 'characters/framing.js');
export const mkRec = name => {
  let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  if (name === 'hm') { const r = C.randomRecipe(11, { base: 'masc' }); r.name = 'hm'; return C.normalize(r); }
  if (name === 'hf') { const r = C.randomRecipe(12, { base: 'fem' }); r.name = 'hf'; return C.normalize(r); }
  if (name === 'cent') { let r = JSON.parse(JSON.stringify(C.DEFAULT_RECIPE)); r.seed = 4242; r.name = 'c'; r = LK.applyRaceLook(r, DR.resolveRace('centauro', null), { rnd }); r.clothes.top = { id: 'tshirt', color: '#7a8fb0' }; return C.normalize(r); }
  const m = /^vg([0-9])/.exec(name);
  if (m) { const roles = ['assalto', 'escudeiro', 'martelo', 'plasma', 'capitao']; return FR.factionUnitRecipe('vanguarda', roles[+m[1]], { order: FR.VG_ORDERS[0].id, k: 0, seed: 9100 }); }
  if (name === 'sc') return FR.factionUnitRecipe('sucata', 'chefe', { k: 0, seed: 9100 });
  if (name === 'rn') return FR.factionUnitRecipe('renegados', 'profeta', { k: 0, seed: 9100 });
  throw new Error('receita ' + name);
};
const dirs = (process.env.PROBE || 'out/x5_pp_p1,out/x5_pp_p2').split(',');
const recs = (process.env.RECS || 'hm,hf,cent,vg0,vg1,vg2,vg3,vg4,sc,rn').split(',');
const excl = process.env.EXCL ?? 'hx_';
let bad = 0;
for (const name of recs) {
  const f = dirs.map(d => `${d}/probe-${name}.json`).find(existsSync);
  if (!f) continue;
  const meas = JSON.parse(readFileSync(f, 'utf8')).per;
  const P = PT.prepare(mkRec(name));
  const t0 = performance.now(); const sp = FM.frameSpec(P, 'idle'); const msBase = performance.now() - t0;
  const short = [], viol = [], sl = { half: [], top: [] };
  for (const [a, m] of Object.entries(meas)) {
    if (excl && a.startsWith(excl)) continue;
    const e = FM.animExtent(P, a);
    const TOL = +(process.env.TOL || 0.0005); const sh = Math.max(m.half - e.half, m.top - e.top, e.bot - m.bot); if (sh > 0.0005) short.push(sh);
    if (e.half < m.half - TOL || e.top < m.top - TOL || e.bot > m.bot + TOL) viol.push(`${a}: half ${e.half.toFixed(3)} / real ${m.half}; top ${e.top.toFixed(3)} / real ${m.top}`);
    sl.half.push(e.half - m.half); sl.top.push(e.top - m.top);
  }
  const q = (v, p) => { v = v.slice().sort((x, y) => x - y); return +v[Math.min(v.length - 1, Math.floor(v.length * p))].toFixed(3); };
  console.log(name, 'h=' + P.D.hm, 'spec base', sp.key, 'ms(1ª) ' + msBase.toFixed(1), '| violações', viol.length, '| folga half [min,med,max]', [q(sl.half, 0), q(sl.half, 0.5), q(sl.half, 1)], 'top', [q(sl.top, 0), q(sl.top, 0.5), q(sl.top, 1)]);
  console.log('    faltas>0:', short.length, '>0.02:', short.filter(v => v > 0.02).length, '>0.04:', short.filter(v => v > 0.04).length, 'max', Math.max(0, ...short).toFixed(3));
  for (const v of viol.slice(0, +(process.env.SHOW || 6))) console.log('   ', v);
  bad += viol.length;
}
console.log(bad ? 'FALHOU: ' + bad + ' violações' : 'pass');
process.exit(bad ? 1 : 0);
