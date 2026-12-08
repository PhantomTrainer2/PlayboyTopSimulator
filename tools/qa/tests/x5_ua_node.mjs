// V8 (U-A) — testes em Node da cidade moderna: (1) alturas 2–12 (histograma), alcance das escadas em prédios de 2/7/12 andares;
// (2) geometria: nada sobre faixa de pedestre / cruzamento / porta / caminho do quintal; bancos de frente para espaço livre;
// (3) determinismo (mesma semente = mesma cidade); (4) store24 ausente não quebra; (5) terror/temas intocados.
// Uso: node tests/x5_ua_node.mjs
const root = new URL('../../../public/js/', import.meta.url);
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/city.js', root));
const V = await import(new URL('build/validate.js', root));
const TC = await import(new URL('build/themeCity.js', root)).catch(() => null);
let fail = 0;
const ok = (c, msg) => { if (!c) { fail++; console.log('FALHOU:', msg); } return c; };
const overlapR = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;
const rect = (x, z, hw, hd) => ({ x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd });

// ---- (1) alturas
const hist = {}; let nApt = 0;
const heightsBySeed = [];
for (let seed = 1; seed <= 24; seed++) {
  const m = G.generateMap('city', { size: 'medium', seed, style: 'modern' });
  const apts = m.city.buildings.filter(b => b.kind === 'apartment');
  heightsBySeed.push(apts.map(a => a.floors));
  for (const a of apts) { hist[a.floors] = (hist[a.floors] || 0) + 1; nApt++; }
  ok(apts.length >= 1, `cidade média seed ${seed} sem prédio de apartamentos`);
  // alcance: andares altos têm escada até o topo e nenhum cômodo inalcançável
  for (const a of apts) {
    const ents = m.entities.filter(e => e.groupId === a.groupId);
    const r = V.checkReach(ents);
    const stairs = ents.filter(e => e.primitive === 'stairs').length;
    ok(!r.errors.length, `alcance ${a.floors} andares (seed ${seed}): ${r.errors.slice(0, 2).join(' | ')}`);
    ok(stairs >= a.floors - 1, `escadas ${stairs} < ${a.floors - 1} (seed ${seed})`);
  }
}
console.log('histograma de andares (24 cidades médias, %d prédios):', nApt);
for (let f = 2; f <= 12; f++) console.log(String(f).padStart(3), '#'.repeat(hist[f] || 0), hist[f] || 0);
ok(Object.keys(hist).every(f => +f >= 2 && +f <= 12), 'andares fora de 2–12');
ok(Math.min(...Object.keys(hist).map(Number)) <= 3 && Math.max(...Object.keys(hist).map(Number)) >= 10, 'sem variedade: alturas baixas e altas');
console.log('por cidade:', heightsBySeed.map(a => a.join('/')).join('  '));
for (const f of [2, 7, 12]) {
  const h = G.generateHouse({ style: 'modern', material: 'concrete', width: 12, depth: 10.5, floors: f, roof: 'flat', origin: [0, 0], rotation: 0, baseY: 0, seed: 'ua', furnish: true, interiorWalls: true, power: true });
  const r = V.checkReach(h.entities);
  console.log(`prédio de ${f} andares: ${h.entities.length} entidades, alcance ${r.errors.length ? 'ERROS ' + r.errors.slice(0, 2).join('|') : 'ok'}`);
  ok(!r.errors.length, `generateHouse ${f} andares`);
}

// ---- (2) geometria
const SEEDS = [1, 2, 3, 4, 5, 6], LAYOUTS = ['grid', 'avenue', 'river', 'cross', 'radial', 'organic', 'lshape'];
let cw = 0, furn = 0, cars = 0, benches = 0, facing = 0, bins = 0, bags = 0, hyd = 0, bus = 0, signs = 0, lots = 0, planters = 0;
for (const size of ['small', 'medium', 'large']) for (const seed of SEEDS) {
  const layout = LAYOUTS[(seed + (size === 'large' ? 3 : size === 'small' ? 1 : 0)) % LAYOUTS.length];
  const m = G.generateMap('city', { size, seed, style: 'modern', layout });
  const E = m.entities, U = m.city.urban;
  ok(U && U.crossings > 0, `${size} ${seed} ${layout}: sem urbanismo`);
  // faixas (mundo)
  const walks = [];
  for (const e of E) if (e.primitive === 'pack:crosswalk') for (const [x, z, ry, w, d] of e.params.list) {
    const X = e.position[0] + x, Z = e.position[2] + z, c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
    walks.push(rect(X, Z, (w * c + d * s) / 2, (w * s + d * c) / 2));
  }
  cw += walks.length;
  // cruzamentos (quadrados) a partir das ruas: usa os pontos das faixas + corners
  const corners = E.filter(e => e.primitive === 'pack:street-corner');
  signs += corners.filter(e => e.params.sign).length;
  // portas de fachada no térreo (mundo)
  const doors = [];
  for (const e of E) if (e.kind === 'door' && (e.level ?? 0) === 0 && e.a) doors.push(rect((e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2, 0.9, 0.9));
  const paths = E.filter(e => e.primitive === 'floor' && e.name === 'Caminho do quintal').map(e => rect(e.position[0], e.position[2], e.params.w / 2, e.params.d / 2));
  const FUR = /^pack:(fire-hydrant|bus-stop|trash-can|trash-bag|bench-park|street-sign)$/;
  const boxOf = e => { const id = String(e.primitive).replace(/^pack:/, ''), dims = G.PACK_FOOTPRINTS[id] || [0.8, 0.8]; const ry = e.rotation?.[1] || 0, c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry)); return rect(e.position[0], e.position[2], (dims[0] * c + dims[1] * s) / 2, (dims[0] * s + dims[1] * c) / 2); };
  // paredes (segmentos) para o teste de "banco virado para a parede"
  const wallsSeg = E.filter(e => e.kind === 'wall' && (e.level ?? 0) === 0 && e.a && e.b);
  const distToWall = (x, z) => { let best = 1e9; for (const w of wallsSeg) { const [ax, az] = w.a, [bx, bz] = w.b, dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2)); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return best; };
  for (const e of E) {
    if (e.kind !== 'prop' || !e.position || (e.level ?? 0) > 0 || e.position[1] > 1) continue;
    const pr = String(e.primitive);
    if (m.city.buildings.some(bd => bd.rect && e.position[0] > bd.rect.x0 && e.position[0] < bd.rect.x1 && e.position[2] > bd.rect.z0 && e.position[2] < bd.rect.z1)) continue; // mobiliário interno dos prédios não conta
    const isCar = pr.startsWith('veh:') && e.position[1] < 0.1;
    if (!FUR.test(pr) && !isCar && pr !== 'pack:street-corner') continue;
    const b = pr === 'pack:street-corner' ? null : boxOf(e);
    if (pr === 'pack:fire-hydrant') hyd++; if (pr === 'pack:bus-stop') bus++; if (pr === 'pack:trash-can') bins++; if (pr === 'pack:trash-bag') bags++;
    if (isCar) cars++; else if (b) furn++;
    if (b) {
      if (walks.some(w => overlapR(b, w))) ok(false, `${size} ${seed} ${layout}: ${pr} sobre faixa de pedestres em ${e.position[0].toFixed(1)},${e.position[2].toFixed(1)}`);
      if (!isCar && doors.some(d => overlapR(b, d))) ok(false, `${size} ${seed} ${layout}: ${pr} na porta em ${e.position[0].toFixed(1)},${e.position[2].toFixed(1)}`);
      if (!isCar && paths.some(d => overlapR(b, d))) ok(false, `${size} ${seed} ${layout}: ${pr} no caminho do quintal`);
    }
    if (pr === 'pack:bench-park') {
      benches++;
      const ry = e.rotation?.[1] || 0, fx = Math.sin(ry), fz = Math.cos(ry);
      // 1,0 m à frente não pode estar a menos de 0,35 m de uma parede (nem dentro de prédio)
      const px = e.position[0] + fx * 1.0, pz = e.position[2] + fz * 1.0;
      if (!ok(distToWall(px, pz) > 0.35, `${size} ${seed} ${layout}: banco virado para a parede em ${e.position[0].toFixed(1)},${e.position[2].toFixed(1)}`)) continue;
      facing++;
    }
  }
  // carros do meio-fio e dos pátios nunca dentro do quadrado do cruzamento
  for (const c of corners) { const [cx, , cz] = c.position; for (const e of E) if (String(e.primitive).startsWith('veh:') && e.position[1] < 0.1 && Math.hypot(e.position[0] - cx, e.position[2] - cz) < 4.5) ok(false, `${size} ${seed}: carro dentro do cruzamento ${cx.toFixed(0)},${cz.toFixed(0)}`); }
  lots += U.lots.length; planters += U.planters;
  // cada piso comercial coberto: soma das áreas dos pisos 'Calçada' de cada quadra comercial == área da quadra menos buracos
  // (checa só que existe piso 'Calçada' cobrindo o centro de cada prédio de quadra comercial)
  for (const b of m.city.buildings) {
    if (['apartment', 'house-small', 'house-large', 'mansion'].includes(b.kind)) continue;
    const slabs = E.filter(e => e.primitive === 'floor' && e.name === 'Calçada' && e.position[1] === 0.06);
    ok(slabs.some(s => Math.abs(b.x - s.position[0]) <= s.params.w / 2 && Math.abs(b.z - s.position[2]) <= s.params.d / 2), `${size} ${seed}: prédio ${b.kind} sem piso comercial embaixo`);
  }
  // asfalto/placas: nomes nos pisos de rua
  const roadNames = new Set(E.filter(e => e.primitive === 'floor' && /^(Rua|Avenida) /.test(e.name || '')).map(e => e.name));
  ok(roadNames.size >= 3, `${size} ${seed}: ruas sem nome (${roadNames.size})`);
  for (const c of corners) if (c.params.sign) ok(/^(Rua|Avenida) /.test(c.params.sign.a) && /^(Rua|Avenida) /.test(c.params.sign.b) && c.params.sign.a !== c.params.sign.b, `placa com nomes ruins ${JSON.stringify(c.params.sign)}`);
}
console.log(`geometria: faixas ${cw}, mobiliário ${furn} (hidrantes ${hyd}, pontos ${bus}, lixeiras ${bins}, sacolas ${bags}, bancos ${benches}/${facing} de frente livre), carros ${cars}, placas ${signs}, estacionamentos ${lots}, canteiros ${planters}`);
ok(bags >= 1 && bins >= 1 && hyd >= 1 && bus >= 1, 'faltou algum tipo de mobiliário');

// ---- (3) determinismo
const sig = m => m.entities.map(e => `${e.kind}|${e.primitive || ''}|${e.name || ''}|${(e.position || e.a || []).join(',')}|${JSON.stringify(e.params || {})}`).join('\n');
const a = sig(G.generateMap('city', { size: 'medium', seed: 7, style: 'modern' })), b = sig(G.generateMap('city', { size: 'medium', seed: 7, style: 'modern' }));
ok(a === b, 'cidade não determinística pela semente');
const c2 = sig(G.generateMap('city', { size: 'medium', seed: 8, style: 'modern' }));
ok(a !== c2, 'sementes diferentes deram a mesma cidade');
// ---- (4) Loja 24h: sem gerador não quebra e não reserva lote; com gerador entra
const m24 = G.generateMap('city', { size: 'medium', seed: 2, style: 'modern', counts: { store24: 2 } });
console.log('store24 sem gerador: contador', m24.city.counts.store24, 'prédios', m24.city.buildings.filter(x => x.kind === 'store24').length);
ok(m24.city.counts.store24 === 0 || G.EXTRA_BUILDINGS.store24, 'store24 deveria ser zerada sem gerador');
const K = (await import(new URL('build/city.js', root))).CITY_KINDS;
ok(K.store24 && K.store24.extra === 'store24', 'CITY_KINDS.store24');
// ---- (5) terror e temas continuam
for (const type of ['horror-city', 'japan-modern', 'cyberpunk']) { try { const m = G.generateMap(type, { size: 'small', seed: 1, style: 'modern' }); ok(m.entities.length > 100 && !m.city?.urban, `${type} mudou`); } catch (e) { console.log(type, 'indisponível:', e.message.slice(0, 80)); } }
console.log(fail ? `${fail} FALHAS` : 'tudo ok');
process.exit(fail ? 1 : 0);
