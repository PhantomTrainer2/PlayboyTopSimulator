// V7 (Z, item 2 moradores): verificação em Node dos moradores do cyberpunk (sem navegador).
//  A) moradores (role resident/child) existem DENTRO de prédios com telhado (groupId com entidade roof + footprint,
//     posição dentro do footprint), para o cityLod esconder o interior longe e mostrar perto;
//  B) número de moradores dentro dos prédios ≤ 100 (teto do item 2);
//  C) todo NPC com groupId aponta para um grupo com telhado (sem morador "solto" em grupo sem telhado);
//  D) (informativo) quantos NPCs de rua (sem groupId) há e quantos são vendedores/fregueses de barraca.
// node tools/qa/tests/v7z_cyber_people.mjs [semente] [tamanho]
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root));
await import(new URL('build/city.js', root));
await import(new URL('build/themes.js', root));
await import(new URL('build/themeCity.js', root));
const seed = +(process.argv[2] || 4), size = process.argv[3] || 'large';
const E = G.generateMap('cyberpunk', { size, seed, night: true }).entities;
const roofs = new Map(E.filter(e => e.groupId && e.roof && e.footprint).map(e => [e.groupId, e.footprint]));
const npcs = E.filter(e => e.kind === 'token' && e.npc && e.position);
const inside = e => { const f = e.groupId && roofs.get(e.groupId); return !!f && e.position[0] >= f.minX && e.position[0] <= f.maxX && e.position[2] >= f.minZ && e.position[2] <= f.maxZ; };
const residents = npcs.filter(e => ['resident', 'child'].includes(e.npc.role));
const residentsIn = residents.filter(inside);
const grouped = npcs.filter(e => e.groupId);
const orphan = grouped.filter(e => !roofs.has(e.groupId));
const street = npcs.filter(e => !e.groupId);
const stall = street.filter(e => ['vendor', 'customer'].includes(e.npc.role));
const A = residentsIn.length > 0;
const B = residentsIn.length <= 100;
const C = orphan.length === 0;
const out = { seed, size, n: E.length, npcs: npcs.length, residentsInside: residentsIn.length, residentsTotal: residents.length, streetNpcs: street.length, streetStallPeople: stall.length, groupedNotRoofed: orphan.length, checks: { A, B, C } };
out.pass = A && B && C;
console.log(JSON.stringify(out, null, 1));
