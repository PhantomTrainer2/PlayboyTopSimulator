// V9 F3A (3.1): validador de nascimento em TODOS os mapas, estilos, formatos e tamanhos, com a malha real dos objetos. Node puro.
//   node tests/y9_f3a_spawn_node.mjs [sementes=1,2] [regex de tipos]        OLD=1 → código de 126c3ed (tem que FALHAR)
// A3 paciente só em quarto/recepção (piso interno do próprio prédio) e equipe fora de cima dos leitos · A4 um NPC por lugar ·
// A5 comida e mesa posta sobre o tampo · A6 soldado em pé no chão (±12 cm).
import { loadGen, loadPrims, gen, meshes, terrainAt, imp } from './y9_f3a_lib.mjs';
const seeds = (process.argv[2] || '1,2').split(',').map(Number), only = process.argv[3] && new RegExp(process.argv[3]);
const M = meshes(await loadPrims()), G = await loadGen(), T0 = Date.now();
const N = { mapas: 0, erros: 0, pacientes: 0, equipe: 0, sentados: 0, loucas: 0, soldados: 0 }, F = {};
const bad = (k, ex) => { const f = F[k] ??= { n: 0, ex }; f.n++; };
const inBox = (p, x, z, hw, hd) => { const r = p.rotation?.[1] || 0, c = Math.cos(r), s = Math.sin(r), dx = x - p.position[0], dz = z - p.position[2]; return Math.abs(dx * c - dz * s) <= hw && Math.abs(dx * s + dz * c) <= hd; };
const OUT = /Calçada|Rua|Pátio|Praça|Estacion|Laje|Telhado|Terraço/i;
const BED = { 'pack:hospital-bed': [0.42, 0.95], 'pack:bed-medieval': [0.6, 0.95], 'pack:stretcher': [0.28, 0.9], 'pack:operating-table': [0.28, 0.9] };
const GUARD = /guarda|vigia|arqueiro|sentinela|sir |cavaleir|soldad|escudeir|sargento|cabo/i;
const TW = /^pack:(food-|table-setting)/;

// corredor = vão de 3 m entre paredes (medido em 'hospital', onde a planta diz o tipo da sala: todo corredor tem 3,0 m; nenhum quarto tem menos de 3,5). Vale em cidade, onde a planta não vem junto.
const cache = new WeakMap();
const barrier = (E, t) => { let m = cache.get(E); if (!m) { m = new Map(); for (const e of E) if (e.a && e.b && /^(wall|door|window)$/.test(e.kind)) { const l = m.get(e.groupId) || m.set(e.groupId, []).get(e.groupId); l.push(e); } cache.set(E, m); } const y = t.position[1]; return (m.get(t.groupId) || []).filter(e => { const b = e.bottom ?? 0; return b < y + 1.6 && b + (e.kind === 'wall' ? e.height ?? 3 : 2) > y + 0.2; }); };
const span = (E, t) => { const [x, , z] = t.position, B = barrier(E, t); let n = null, nd = 1e9; for (const s of B) { const dx = s.b[0] - s.a[0], dz = s.b[1] - s.a[1], l2 = dx * dx + dz * dz || 1e-9, k = Math.min(1, Math.max(0, ((x - s.a[0]) * dx + (z - s.a[1]) * dz) / l2)), d = Math.hypot(s.a[0] + dx * k - x, s.a[1] + dz * k - z); if (d < nd) { nd = d; n = [dx / Math.sqrt(l2), dz / Math.sqrt(l2)]; } } if (!n) return [99, 99];
  const ray = (ux, uz) => { let m = 60; for (const s of B) { const ex = s.b[0] - s.a[0], ez = s.b[1] - s.a[1], D = ux * ez - uz * ex; if (Math.abs(D) < 1e-9) continue; const qx = s.a[0] - x, qz = s.a[1] - z, r = (qx * ez - qz * ex) / D, u = (qx * uz - qz * ux) / D; if (r > 0 && r < m && u > -0.05 && u < 1.05) m = r; } return m; };
  return [ray(n[0], n[1]) + ray(-n[0], -n[1]), ray(-n[1], n[0]) + ray(n[1], -n[0])].sort((a, b) => a - b); };
function check(m, tag) {
  const E = m.entities, by = new Map(E.map(e => [e.id, e])), props = E.filter(e => e.kind === 'prop' && e.primitive && e.position), toks = E.filter(e => e.kind === 'token' && e.position);
  // A3
  const floors = new Map(); for (const f of props) if (f.primitive === 'floor') (floors.get(f.groupId) || floors.set(f.groupId, []).get(f.groupId)).push(f);
  const beds = props.filter(p => BED[p.primitive]);
  for (const t of toks) {
    const [x, y, z] = t.position;
    if (t.npc?.role === 'patient') { N.pacientes++; const inn = (floors.get(t.groupId) || []).filter(f => Math.abs(f.position[1] - y) < 0.35 && inBox(f, x, z, (f.params.w || 1) / 2, (f.params.d || 1) / 2)); const rm = (m.building?.rooms || []).filter(r => (r.L ?? 0) === (t.level ?? 0) && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1); if (!inn.some(f => !OUT.test(f.name || '') && !/corredor/i.test(f.name || '') && !f.outdoor) || span(E, t)[0] < 3.2 || (rm.length && rm.every(r => /corridor|stock|admin|stairs/.test(r.type)))) bad('A3 paciente fora de quarto/recepção', `${tag} ${t.name} (${t.position}) piso: ${inn.map(f => f.name).join('+') || 'nenhum'} ${rm.map(r => r.type)} vão ${span(E, t)[0].toFixed(1)} m`); }
    if (t.clinic && !t.furniture && !/^horror/.test(tag)) { // cidade de terror entorta os móveis depois, de propósito
      N.equipe++; if (beds.some(b => Math.abs(b.position[1] - y) < 1 && inBox(b, x, z, ...BED[b.primitive]))) bad('A3 equipe em pé dentro do leito', `${tag} ${t.npc?.role} (${t.position})`); }
  }
  // A4
  const S = toks.filter(t => t.furniture || t.pose === 'sit'), used = new Map(), cell = new Map(); N.sentados += S.length;
  for (const t of S) {
    const f = t.furniture; if (f && !f.id) bad('A4 móvel sem id', `${tag} ${t.name}`); if (f?.id && !by.has(f.id)) bad('A4 móvel não existe', `${tag} ${t.name}`);
    if (f?.id && f.slot != null) { const k = f.id + '|' + f.slot; if (used.has(k)) bad('A4 mesmo lugar (id+slot)', `${tag} ${used.get(k)} + ${t.name}`); used.set(k, t.name); }
    const cx = Math.floor(t.position[0]), cz = Math.floor(t.position[2]);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const o of cell.get((cx + i) + ',' + (cz + j)) || []) if (Math.abs(o.position[1] - t.position[1]) < 1 && Math.hypot(o.position[0] - t.position[0], o.position[2] - t.position[2]) < 0.35) bad('A4 dois sentados a menos de 0,35 m', `${tag} ${o.name} + ${t.name} em ${by.get(f?.id)?.primitive}`);
    const k = cx + ',' + cz; (cell.get(k) || cell.set(k, []).get(k)).push(t);
  }
  // A5
  const tw = props.filter(e => TW.test(e.primitive)); N.loucas += tw.length;
  if (tw.length) {
    const near = M.grid(props.filter(e => !TW.test(e.primitive)), 2, 30);
    for (const e of tw) { const [x, y0, z] = e.position, y = y0 + (e.primitive === 'pack:table-setting' ? 0 : M.of(e)?.b.min.y || 0); let top = null, q0 = null; for (const q of near(x, z)) for (const h of M.down(q, x, z, y + 0.35, 2)) if (top === null || h > top) { top = h; q0 = q; } if (top === null) continue; /* ensopado no chão do acampamento */ if (y - top < -0.012) bad('A5 louça dentro da mesa', `${tag} ${e.primitive} em ${q0.primitive}: ${((y - top) * 100).toFixed(0)} cm`); else if (y - top > 0.02) bad('A5 louça flutuando', `${tag} ${e.primitive} em ${q0.primitive}: ${((y - top) * 100).toFixed(0)} cm`); }
  }
  // A6
  const sol = toks.filter(t => (GUARD.test(t.name || '') || /guard|soldier|knight|sergeant|officer|sniper|heavy|medic$/.test(t.npc?.role || '')) && !t.furniture && !t.vehicleId && !t.mountId && !['sit', 'lie', 'sleep', 'ride', 'drive', 'swim', 'fly'].includes(t.pose)); N.soldados += sol.length;
  if (sol.length) { const near = M.grid(props.filter(e => !TW.test(e.primitive)), 4, 400), gy = terrainAt(E); for (const t of sol) { const [x, y, z] = t.position; let s = gy(x, z); for (const q of near(x, z)) for (const h of M.down(q, x, z, y + 0.6)) if (h > s) s = h; if (y - s > 0.12) bad('A6 soldado flutuando', `${tag} ${t.name} (${t.position}) a ${(y - s).toFixed(2)} m do apoio`); } }
}
for (const T of G.MAP_TYPES) {
  if (only && !only.test(T.id)) continue;
  const V = [{}, ...(T.styles || []).map(s => ({ style: s.id || s })), ...(T.layouts || []).map(l => ({ layout: Array.isArray(l) ? l[0] : l.id || l })), ...(T.id === 'restaurant' ? ['italian', 'japanese', 'chinese', 'mexican', 'brazilian', 'arab', 'modern'].map(culture => ({ culture })) : []), ...(T.id === 'hospital' ? [{ style: 'medieval' }] : []), ...(/village|medieval/.test(T.id) ? [{ relief: 'hills' }, { relief: 'plain' }] : [])];
  for (const size of ['small', 'medium', 'large']) for (const seed of seeds) for (const v of V) { if (Object.keys(v).length && seed !== seeds[0]) continue; const tag = `${T.id}/${size}/${seed}${Object.keys(v).length ? '/' + Object.values(v)[0] : ''}`; let m; try { m = gen(G, T.id, size, seed, v); } catch (e) { N.erros++; bad('mapa não gerou', `${tag}: ${e.message}`); continue; } N.mapas++; check(m, tag); }
}
// A5: a louça que já vem no modelo da mesa também fica sobre o tampo
for (const id of ['restaurant-table', 'round-table', 'low-table']) for (const style of ['modern', 'arab', 'japanese', 'chinese']) {
  const no = M.down({ primitive: 'pack:' + id, params: { style, set: false }, position: [0, 0, 0] }, 0.3, 0.25, 2), top = Math.max(...no), g = M.of({ primitive: 'pack:' + id, params: { style } }); let low = 9;
  g.o.traverse(q => { if (q.isMesh) { q.geometry.computeBoundingBox(); const b = q.geometry.boundingBox.clone().applyMatrix4(q.matrixWorld), wide = b.max.x - b.min.x > 1.05; if (b.min.y > top - 0.05 && !wide) low = Math.min(low, b.min.y); } });
  if (low < top - 0.003) bad('A5 louça do modelo da mesa afundada', `${id} (${style}): ${((low - top) * 100).toFixed(1)} cm`);
}
console.log(JSON.stringify(N), `${((Date.now() - T0) / 1000).toFixed(0)} s`);
for (const [k, f] of Object.entries(F).sort()) console.log('FALHA', k, f.n, '| ex.:', f.ex);
const ok = !Object.keys(F).length && N.mapas > 0; console.log(ok ? 'OK' : 'REPROVADO'); process.exit(ok ? 0 : 1);
