// V8 H2 — teste em Node dos dois geradores novos (vila assombrada e cidade Pripyat): sem erros, mesma semente = mesmo mapa, contagens,
// portas marcadas (porta de madeira/antiga + monstro hostil a menos de 2 m), colinas/cemitério, tempo de geração.
//   node tests/x5_h2_horror_node.mjs
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/monsterCamp.js', root));
try { await import(new URL('build/dungeonPuzzles.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('dungeonPuzzles', err); }
await import(new URL('build/city.js', root));
await import(new URL('build/medievalVillage.js', root));
await import(new URL('mods/horrorV8.js', root));
const r1 = v => (typeof v === 'number' ? Math.round(v * 10) / 10 : v);
const sig = m => m.entities.map(e => [e.kind, e.primitive || '', e.name || '', (e.position || []).map(r1).join(','), (e.a || []).map(r1).join(','), (e.b || []).map(r1).join(','), e.params ? JSON.stringify(e.params).slice(0, 80) : '', e.state || ''].join('|')).join('\n');
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(16); };
const errs = []; const w0 = console.warn; console.warn = (...a) => { errs.push(a.join(' ')); };
let fail = 0; const ok = (c, msg) => { if (!c) { fail++; console.log('FALHA', msg); } };
for (const type of ['horror-village', 'horror-city']) for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2]) {
  const t0 = performance.now();
  let m, m2;
  try { m = G.generateMap(type, { size, seed, relief: 'hills' }); m2 = G.generateMap(type, { size, seed, relief: 'hills' }); } catch (e) { fail++; console.log('ERRO', type, size, seed, e.stack); continue; }
  const dt = Math.round(performance.now() - t0) / 2;
  ok(hash(sig(m)) === hash(sig(m2)), `${type} ${size} ${seed}: não determinístico`);
  const c = m.city || {}, md = c.monsterDoors || c.pripyat?.monsterDoors || [];
  const doorsM = m.entities.filter(e => e.kind === 'door' && e.gmNote), monM = m.entities.filter(e => e.kind === 'token' && e.gmNote && e.disposition === 'hostile');
  ok(md.length >= 1 && md.length <= 3, `${type} ${size} ${seed}: portas marcadas = ${md.length}`);
  ok(doorsM.length === md.length && monM.length === md.length, `${type} ${size} ${seed}: portas/monstros ${doorsM.length}/${monM.length} vs ${md.length}`);
  for (const d of doorsM) {
    const mx = (d.a[0] + d.b[0]) / 2, mz = (d.a[1] + d.b[1]) / 2, mo = monM.find(t => t.groupId === d.groupId);
    ok(mo, `${type}: monstro do grupo ${d.groupId} some`);
    if (!mo) continue;
    const dist = Math.hypot(mo.position[0] - mx, mo.position[2] - mz);
    ok(d.state === 'closed' && (!d.doorType || ['wood', 'old', 'metal'].includes(d.doorType)) && dist <= 2, `${type} ${size} ${seed}: porta ${d.state}/${d.doorType}/${dist.toFixed(2)}`);
  }
  const prims = {}, bump = (id, n = 1) => { if (id?.startsWith('pack:h3-')) prims[id.slice(8)] = (prims[id.slice(8)] || 0) + n; };
  for (const e of m.entities) { bump(e.primitive); if (e.primitive === 'pack:tower-decor') for (const it of e.params.items || []) bump(it.id); }
  if (type === 'horror-village') {
    ok(c.placed >= Math.min(c.wanted, 3), `vila ${size} ${seed}: casas ${c.placed}/${c.wanted}`);
    ok(m.scene.environment.skyPreset === 'fullmoon' && m.scene.environment.fog.height <= 1.6, 'vila: céu/neblina');
    ok((c.glow || []).length > 0 && prims.gwin > 0, 'vila: janelas com brilho');
    ok(prims.railing >= 4 && prims.gate >= 2 && prims.well === 1, `vila: grades/portões/poço ${JSON.stringify(prims)}`);
    // conteúdo da vila antiga que a nova mantém (mesmas checagens do v5t_city / v7q_horror)
    const has = re => m.entities.filter(e => re.test(e.primitive || '')).length;
    ok(has(/tombstone|cross-wood|h3-tomb/) >= 10 && has(/sarcophagus/) && has(/church-altar/), `vila: lápides ${has(/tombstone|cross-wood|h3-tomb/)} sarcófago ${has(/sarcophagus/)} altar ${has(/church-altar/)}`);
    ok(m.entities.some(e => e.kind === 'note' && /Catacumbas/.test(e.title || e.name)) && has(/ritual-circle/) && has(/grave-dirt/), 'vila: catacumbas/círculo ritual/cova');
    ok(has(/hanging-body|cage-hanging/) + m.entities.filter(e => e.kind === 'token' && /enforcad/i.test(e.name || '')).length > 0, 'vila: enforcados');
    ok(m.entities.filter(e => e.horrorDecor).length > 20 && c.placed === c.wanted, `vila: decoração ${m.entities.filter(e => e.horrorDecor).length}, casas ${c.placed}/${c.wanted}`);
    const roofs = m.entities.filter(e => e.roof && e.footprint && e.groupId), inRoof = m.entities.filter(e => e.kind === 'token' && e.npc && roofs.some(r => e.position[0] > r.footprint.minX + 0.6 && e.position[0] < r.footprint.maxX - 0.6 && e.position[2] > r.footprint.minZ + 0.6 && e.position[2] < r.footprint.maxZ - 0.6));
    ok(inRoof.length > 0, `vila: NPCs dentro de casas ${inRoof.length} (telhados com footprint ${roofs.length})`);
  } else {
    ok(m.scene.environment.skyPreset === 'pripyat' && m.scene.background.color === '#6e7b8b', 'cidade: céu');
    ok(prims.car > 4 && prims.decals > 3, `cidade: carros/decalques ${JSON.stringify(prims)}`);
    ok(!m.entities.some(e => e.kind === 'token' && e.npc && !e.groupId) && !m.entities.some(e => e.kind === 'token' && e.corpse), 'cidade: avenidas vazias (só moradores dentro de casas, sem corpos)');
    console.log('   pripyat', JSON.stringify({ park: !!c.pripyat.park, gas: !!c.pripyat.gas, lots: c.pripyat.lots, facades: c.pripyat.facades }));
  }
  console.log(type, size, seed, 'ents', m.entities.length, dt + 'ms', JSON.stringify(prims));
}
console.warn = w0;
if (errs.length) console.log('warns:', [...new Set(errs)].slice(0, 8));
console.log('FALHAS =', fail);
process.exit(fail ? 1 : 0);
