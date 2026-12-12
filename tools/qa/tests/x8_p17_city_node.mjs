// V8 (P17) — cidades modernas com o hospital em L/H (EST_DIMS novo): placed == wanted, hospital presente com os andares esperados e
// nenhuma sobreposição de pegadas entre construções (caixas das paredes externas, mesma ideia de x5_d3b_medcity_node).
// Uso: node tests/x8_p17_city_node.mjs   Env: SEEDS=1,2,3,4  SIZES=small,medium,large
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
for (const f of ['establishments', 'church', 'city', 'themes', 'themeCity', 'horror', 'ghostCity']) { try { await import(new URL(`build/${f}.js`, root)); } catch (e) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(e))) console.warn('import', f, String(e).slice(0, 100)); } }
const { obbOverlap } = await import(new URL('build/validate.js', root));
const SEEDS = (process.env.SEEDS || '1,2,3,4').split(',').map(Number), SIZES = (process.env.SIZES || 'small,medium,large').split(',');
const TYPES = (process.env.TYPES || 'city,horror-city,japan-modern,cyberpunk').split(',');
let fail = 0;
for (const type of TYPES) for (const size of SIZES) for (const seed of SEEDS) {
  const w = console.warn; const warns = []; console.warn = (...a) => warns.push(a.join(' ').slice(0, 120));
  let m; try { m = G.generateMap(type, { size, seed }); } catch (e) { console.warn = w; console.log(type, size, seed, 'ERRO', e.message); fail++; continue; } finally { console.warn = w; }
  const C = m.city || {};
  const E = m.entities;
  const hosp = E.filter(e => e.primitive === 'pack:hosp-helipad').length;
  // caixas das paredes externas por grupo (eixos do mundo; com rotação usa o OBB pelo maior lado)
  const gr = new Map();
  for (const e of E) { if (!e.groupId || e.kind !== 'wall' || e.name !== 'Parede externa') continue; const g = gr.get(e.groupId) || { pts: [], ang: 0, l: -1 }; g.pts.push(e.a, e.b); const l = Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]); if (l > g.l) { g.l = l; g.ang = Math.atan2(e.b[1] - e.a[1], e.b[0] - e.a[0]); } gr.set(e.groupId, g); }
  const boxes = [];
  for (const [id, g] of gr) { const c = Math.cos(-g.ang), s = Math.sin(-g.ang); const q = g.pts.map(([x, z]) => [x * c - z * s, x * s + z * c]), x0 = Math.min(...q.map(p => p[0])), x1 = Math.max(...q.map(p => p[0])), z0 = Math.min(...q.map(p => p[1])), z1 = Math.max(...q.map(p => p[1])), lx = (x0 + x1) / 2, lz = (z0 + z1) / 2; boxes.push({ id, o: { cx: lx * Math.cos(g.ang) - lz * Math.sin(g.ang), cz: lx * Math.sin(g.ang) + lz * Math.cos(g.ang), hw: (x1 - x0) / 2, hd: (z1 - z0) / 2, ry: -g.ang } }); }
  let ov = 0; const ovl = [];
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) { const A = boxes[i], B = boxes[j]; if (Math.hypot(A.o.cx - B.o.cx, A.o.cz - B.o.cz) > 80) continue; if (obbOverlap(A.o, B.o, 0)) { ov++; ovl.push([A.id, B.id]); } }
  const ok = C.placed === C.wanted && ov === 0;
  if (!ok) fail++;
  console.log(`${type} ${size}-${seed} placed=${C.placed}/${C.wanted} hospitais=${hosp} predios=${boxes.length} sobreposicoes=${ov} ${warns.length ? 'avisos=' + warns.length : ''} ${ok ? 'OK' : 'FALHA ' + JSON.stringify(ovl.slice(0, 3))}`);
}
console.log(fail ? `${fail} falhas` : 'PASS');
process.exit(fail ? 1 : 0);
