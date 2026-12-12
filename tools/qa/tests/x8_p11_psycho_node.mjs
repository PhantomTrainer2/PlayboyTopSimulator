// V8 (P11) — verificador em Node do terror psicológico: portas entreabertas (`ajar`), espelho refletivo + sonda por sala, porão enterrado (anel de terra) e
// água a 0,9 m. Sementes 1..6 x 3 tamanhos. O RNG não pode ter mudado: os retângulos psycho.upper/base são idênticos aos da linha de base
// (x8_p11_baseline.json, gerada a partir do HEAD antes do P11).
// Uso: node x8_p11_psycho_node.mjs
import { readFileSync } from 'node:fs';
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/horror.js', root));
await import(new URL('build/horrorPsycho.js', root));
const { validateMap } = await import(new URL('build/validate.js', root));
const base = JSON.parse(readFileSync(new URL('./x8_p11_baseline.json', import.meta.url), 'utf8'));
const quiet = fn => { const w = console.warn; console.warn = () => { }; try { return fn(); } finally { console.warn = w; } };
const near = (a, b, e = 0.011) => Math.abs(a - b) <= e;
let pass = true;
for (const size of ['small', 'medium', 'large']) for (let seed = 1; seed <= 6; seed++) {
  const m = quiet(() => G.generateMap('horror', { size, seed, layout: 'psycho' }));
  const E = m.entities, P = m.psycho, b = base[`${size}|${seed}`];
  const doors = E.filter(e => e.kind === 'door');
  const marked = doors.filter(d => d.gmNote);
  const ward = P.upper.filter(r => r.type === 'ward');
  const ajarDoors = doors.filter(d => d.ajar > 0);
  const mirrorRooms = [...P.upper, ...P.base].filter(r => r.type === 'mirror');
  const probes = E.filter(e => e.kind === 'probe');
  const mirrors = E.filter(e => e.kind === 'prop' && e.primitive === 'pack:psy-mirror');
  const ring = E.filter(e => e.kind === 'prop' && e.primitive === 'floor' && e.name === 'Terreno do pátio');
  const water = E.filter(e => e.kind === 'water');
  const isl = E.find(e => e.kind === 'prop' && e.primitive === 'floor' && e.name === 'Ilha de pedra');
  // portas da enfermaria: as que tocam o retângulo `ward` (a linha da porta cai sobre uma borda do retângulo)
  const touches = (d, r) => {
    const horizontal = Math.abs(d.a[1] - d.b[1]) < 1e-6, [x0, x1] = [Math.min(d.a[0], d.b[0]), Math.max(d.a[0], d.b[0])], [z0, z1] = [Math.min(d.a[1], d.b[1]), Math.max(d.a[1], d.b[1])];
    if (horizontal) return (near(d.a[1], r.z0) || near(d.a[1], r.z1)) && x0 >= r.x0 - 0.02 && x1 <= r.x1 + 0.02;
    return (near(d.a[0], r.x0) || near(d.a[0], r.x1)) && z0 >= r.z0 - 0.02 && z1 <= r.z1 + 0.02;
  };
  const wardDoors = doors.filter(d => d.level === 1 && !d.gmNote && ward.some(r => touches(d, r)));
  const v = validateMap(E);
  const checks = {
    rectsUpper: JSON.stringify(P.upper) === JSON.stringify(b.upper),
    rectsBase: JSON.stringify(P.base) === JSON.stringify(b.base),
    markedSame: P.doors.filter(d => d.marked).length === b.marked && P.doors.length === b.doors,
    ajarAny: ajarDoors.length >= 1,
    ajarOnClosed: ajarDoors.every(d => d.state === 'closed' && d.ajar >= 0.17 && d.ajar <= 0.5 && ['old', 'metal'].includes(d.doorType)),
    wardDoors: wardDoors.length >= 1 && wardDoors.every(d => d.state === 'closed' && near(d.ajar, 0.25, 1e-9)),
    markedNoAjar: marked.length >= 1 && marked.every(d => d.state === 'closed' && !d.ajar),
    psychoDoorsAjar: JSON.stringify(P.doors.map(d => d.ajar).filter(Boolean).sort()) === JSON.stringify(ajarDoors.map(d => d.ajar).sort()),
    probePerRoom: probes.length === mirrorRooms.length && mirrorRooms.length >= 1 && mirrorRooms.every(r => probes.some(p => p.position[0] >= r.x0 && p.position[0] <= r.x1 && p.position[2] >= r.z0 && p.position[2] <= r.z1)),
    mirrorsRefl: mirrors.length >= 1 && mirrors.every(e => e.params.refl),
    ring4: ring.length === 4 && ring.every(e => near(e.position[1], 3.0) && near(e.params.thickness, 3.0) && e.collider === 'none' && e.params.material === 'dirt'),
    ringFence: E.filter(e => e.kind === 'prop' && e.primitive === 'fence' && e.name === 'Grade do pátio').length >= 8,
    water09: water.length === 1 && near(water[0].position[1], 0.9, 1e-9) && P.water.y === 0.9 && water[0].depth === 0,
    islandTop: !isl || near(isl.position[1], 1.0, 1e-6),
    corpseDry: E.filter(e => e.kind === 'token' && e.corpse && e.level === 0).every(e => e.position[1] > 0.9),
    validate: v.errors.length === 0,
  };
  const ok = Object.values(checks).every(Boolean); if (!ok) pass = false;
  console.log(ok ? 'OK  ' : 'FAIL', size, seed, `ajar=${ajarDoors.length}/${doors.length} wardDoors=${wardDoors.length} probes=${probes.length} mirrors=${mirrors.length} ring=${ring.length}`, ok ? '' : JSON.stringify(Object.entries(checks).filter(([, x]) => !x).map(([k]) => k)), v.errors.slice(0, 3).join(' | '));
}
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
