// V8 (P17): nada sob o círculo do heliponto (r<3.6) no último andar, em todos os tamanhos e sementes (mesmo critério de w5_hospital_valida, em Node)
const root = new URL('file:///C:/Users/gallo/Desktop/PUC/Tabletop2/public/js/');
const E = await import(new URL('build/establishments.js', root));
console.warn = () => {};
const HANG = new Set(['ceiling-lamp', 'ceiling-panel', 'chandelier', 'light-switch', 'ac-split', 'store-sign', 'surgical-lamp', 'hosp-spot-cone', 'xray-viewer', 'hosp-tv', 'breaker-panel', 'bld-fakeint', 'bld-rooftop']);
let bad = 0;
for (const size of ['small', 'medium', 'large']) for (let seed = 1; seed <= 6; seed++) {
  const r = E.generateEstablishment('hospital', { seed, style: 'modern', size });
  const nf = r.building.floors, heli = r.entities.find(e => e.primitive === 'pack:hosp-helipad');
  const under = r.entities.filter(e => e.kind === 'prop' && e.primitive?.startsWith('pack:') && (e.level || 0) === nf - 1 && !HANG.has(e.primitive.slice(5)) && Math.hypot(e.position[0] - heli.position[0], e.position[2] - heli.position[2]) < 3.6).map(e => e.primitive);
  if (under.length) { bad++; console.log(size, seed, under.join(',')); }
}
console.log(bad ? 'FAIL' : 'PASS');
process.exit(bad ? 1 : 0);
