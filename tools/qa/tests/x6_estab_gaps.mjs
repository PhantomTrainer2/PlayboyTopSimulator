// X6 (checklist V5, P6/P7/P8) — lacunas dos estabelecimentos em Node:
//  P6  biblioteca moderna: pódio de granito + escadaria monumental (>= 6 degraus, rise <= 0,2 m), caminhável (raycast na malha real
//      da escadaria e do pódio: alturas crescentes, sem salto > 0,2 m, topo = piso da porta) — avulsa E no lote da cidade;
//  P7  shopping: a fonte tem luz própria (entidade 'Luz da fonte' logo acima da água + emissivo HDR na malha da fonte);
//  P8  cidade moderna: doca do supermercado, fonte da biblioteca e jardim da igreja presentes no lote, sem sobrepor prédios,
//      calçada (>= 3 m da rua), rua, estacionamento nem mobiliário urbano; cidades de terror/urban:false não ganham nada disso.
// Uso: node tests/x6_estab_gaps.mjs   (saída 0 = tudo ok)
const root = new URL('../../../public/js/', import.meta.url);
const THREE = await import('three');
const G = await import(new URL('engine/generators.js', root));
await import(new URL('build/establishments.js', root)); await import(new URL('build/church.js', root));
await import(new URL('build/city.js', root));
const UB = await import(new URL('places/assetsUB.js', root));
const { LIB_PODIUM, libFront, libLanding, LIB_CITY_EXTW } = await import(new URL('build/ubDecor.js', root));
const PRIM = await import(new URL('engine/primitives.js', root));
const A2 = await import(new URL('engine/assetPack2.js', root)); A2.registerPack2();

let fail = 0, nOk = 0;
const ok = (c, msg) => { if (c) nOk++; else { fail++; console.log('FALHOU:', msg); } return !!c; };
const overlapR = (a, b, m = 0) => a.x0 < b.x1 - m && a.x1 > b.x0 + m && a.z0 < b.z1 - m && a.z1 > b.z0 + m;
const dist2R = (a, b) => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.z0 - b.z1, b.z0 - a.z1, 0)); // distância entre retângulos

// ------------------------------------------------------------------ utilidades
/** Constrói o objeto de uma peça UB (assetsUB) na posição/rotação da entidade, para raycast. */
function ubObject(e) {
  const id = e.primitive.replace('pack:', ''), d = UB.UB_DEFS[id];
  const obj = d.build({ ...(d.defaults || {}), ...(e.params || {}) });
  obj.position.set(...e.position); obj.rotation.set(0, e.rotation?.[1] || 0, 0); obj.updateMatrixWorld(true);
  return obj;
}
const ray = new THREE.Raycaster();
function heightAt(objs, x, z, fromY = 20) {
  ray.set(new THREE.Vector3(x, fromY, z), new THREE.Vector3(0, -1, 0));
  let y = null;
  for (const o of objs) for (const h of ray.intersectObject(o, true)) if (y === null || h.point.y > y) y = h.point.y;
  return y;
}
/** Anda pela linha de centro da escadaria (do chão ao patamar) e confere a subida. `front` = direção local +z em coordenadas de mundo. */
function checkWalk(tag, stairs, podium, door, doorBottomExpected) {
  const objs = [ubObject(stairs), ubObject(podium)];
  const th = stairs.rotation?.[1] || 0, fz = [Math.sin(th), Math.cos(th)]; // +z local → mundo
  const n = stairs.params.n, t = stairs.params.tread, H = stairs.params.h, run = (n - 1) * t;
  const at = s => [stairs.position[0] + fz[0] * s, stairs.position[2] + fz[1] * s]; // s = deslocamento local ao longo de +z a partir do centro
  const hs = [], ground = stairs.position[1] - H; // fora das malhas o chão é o terreno/calçada (y do pé da escada)
  for (let s = run / 2 + 0.3; s >= -run / 2 - libLanding({ d: 2 }) + 0.3; s -= 0.04) { const [x, z] = at(s); hs.push(heightAt(objs, x, z) ?? ground); }
  const maxStep = Math.max(...hs.slice(1).map((h, i) => Math.abs(h - hs[i])));
  ok(maxStep <= 0.2 + 1e-6, `${tag}: salto de ${maxStep.toFixed(3)} m na subida (máx 0,2)`);
  ok(hs.every((h, i) => i === 0 || h >= hs[i - 1] - 0.03), // (a soleira de 2 cm no pé da escada é o único "degrau para baixo")
     `${tag}: a altura não é crescente do chão ao patamar`);
  const base = ground, top = hs[hs.length - 1];
  ok(Math.abs(hs[0] - base) < 0.05, `${tag}: pé da escada (${hs[0]?.toFixed(3)}) fora do chão (${base.toFixed(3)})`);
  ok(Math.abs(top - doorBottomExpected) < 0.03, `${tag}: patamar em ${top.toFixed(3)}, porta em ${doorBottomExpected.toFixed(3)}`);
  const treads = new Set(hs.map(h => h.toFixed(2))).size;
  ok(treads >= n, `${tag}: só ${treads} patamares de altura distintos (esperado >= ${n})`);
  return { n, steps: treads, rise: H / n };
}

/** Paredes invisíveis do pódio (colisão): a boca da escada fica livre e a lateral do pódio / muretas são seladas. */
const segX = (p, q, a, b) => { const d = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); return d(p, q, a) * d(p, q, b) < 0 && d(a, b, p) * d(a, b, q) < 0; };
function checkBarriers(tag, ents, st, pod) {
  const bw = ents.filter(e => e.kind === 'wall' && /^Colisão/.test(e.name || ''));
  ok(bw.length >= 7 && bw.every(e => e.render === false && e.blocksVision === false && e.blocksLight === false && e.blocksMove !== false), `${tag}: paredes de colisão do pódio ausentes ou visíveis (${bw.length})`);
  const th = st.rotation[1], f = [Math.sin(th), Math.cos(th)], lat = [f[1], -f[0]], run = (st.params.n - 1) * st.params.tread;
  const W2 = (a, b) => [st.position[0] + f[0] * a + lat[0] * b, st.position[2] + f[1] * a + lat[1] * b]; // a = rumo à rua (a partir do centro da escada), b = lateral
  const hits = (p, q) => bw.filter(e => segX(p, q, e.a, e.b)).length;
  ok(hits(W2(run / 2 + 1, 0), W2(-run / 2 - 1.6, 0)) === 0, `${tag}: parede de colisão na boca da escada (não dá para subir)`);
  for (const sx of [-1, 1]) {
    ok(hits(W2(0, sx * (st.params.w / 2 + 1.2)), W2(0, sx * (st.params.w / 2 - 1))) >= 1, `${tag}: mureta não barra a entrada lateral (lado ${sx})`);
    ok(hits(W2(-run / 2 - 1.5, sx * (pod.params.w / 2 + 1.5)), W2(-run / 2 - 1.5, sx * (pod.params.w / 2 - 1))) >= 1, `${tag}: lateral do pódio não barra a entrada (lado ${sx})`);
  }
}

// ------------------------------------------------------------------ P6: biblioteca avulsa
let sample = null;
for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2, 3]) {
  const m = G.generateMap('library', { size, seed, style: 'modern' });
  const ents = m.entities, tag = `biblioteca ${size}/${seed}`;
  const st = ents.find(e => e.primitive === 'pack:lib-grand-stairs'), pod = ents.find(e => e.primitive === 'pack:lib-podium'), door = ents.find(e => e.kind === 'door' && /entrada/i.test(e.name || ''));
  if (!ok(st && pod && door, `${tag}: falta escadaria/pódio/porta`)) continue;
  ok(st.params.n >= 6 && st.params.h / st.params.n <= 0.2 && st.params.tread >= 0.3, `${tag}: escadaria rasa (n=${st.params.n}, h=${st.params.h})`);
  ok(ents.some(e => e.primitive === 'pack:lib-portico') && ents.some(e => e.primitive === 'pack:lib-fountain'), `${tag}: pórtico/fonte sumiram`);
  ok(Math.abs(door.bottom - pod.params.h) < 1e-6 && Math.abs(pod.position[1] - door.bottom) < 1e-6, `${tag}: pódio (${pod.position[1]}) e porta (${door.bottom}) em alturas diferentes`);
  ok(!ents.some(e => e.primitive === 'pack:lib-stairs'), `${tag}: restou a escadaria rasa antiga`);
  const r = checkWalk(tag, st, pod, door, door.bottom);
  checkBarriers(tag, ents, st, pod);
  // mobiliário da calçada fora da escadaria
  const D = Math.max(...ents.filter(e => e.kind === 'wall' && e.a).map(e => Math.max(Math.abs(e.a[1]), Math.abs(e.b[1]))));
  const zEnd = st.position[2] + ((st.params.n - 1) * st.params.tread) / 2 + 0.45, xHalf = st.params.w / 2 + 0.7;
  for (const e of ents) if (/pack:(trash-can|bench-park|streetlight)$/.test(e.primitive || '') && e.position[2] > D - 1) ok(!(Math.abs(e.position[0] - st.position[0]) < xHalf && e.position[2] < zEnd + 0.3), `${tag}: ${e.primitive} em cima da escadaria`);
  if (size === 'medium' && seed === 1) sample = r;
}
console.log('P6 biblioteca avulsa: degraus', sample?.n, 'rise', sample?.rise?.toFixed(3));
// medieval: sem pódio nem escadaria nova
{ const m = G.generateMap('library', { size: 'medium', seed: 1, style: 'medieval' }); ok(!m.entities.some(e => /lib-podium|lib-grand-stairs/.test(e.primitive || '')), 'biblioteca medieval ganhou pódio'); }

// ------------------------------------------------------------------ P7: fonte do shopping
{
  const fo = PRIM.getPrimitive('pack:mall-fountain');
  ok(!!fo, 'pack:mall-fountain não registrada');
  if (fo) {
    const obj = fo.build({}); let hdr = 0;
    obj.traverse(o => { if (o.isMesh && o.material?.isMeshBasicMaterial && o.material.color.r > 1.5) hdr++; });
    ok(hdr >= 1, 'a fonte não tem malha emissiva HDR');
  }
  const lightOf = (ents, tag) => {
    const fs = ents.filter(e => e.primitive === 'pack:mall-fountain' && e.name === 'Fonte'), ls = ents.filter(e => e.kind === 'light' && e.name === 'Luz da fonte');
    ok(fs.length >= 1 && ls.length === fs.length, `${tag}: ${fs.length} fonte(s) do shopping para ${ls.length} luz(es)`);
    for (const f of fs) { const l = ls.find(q => Math.hypot(q.position[0] - f.position[0], q.position[2] - f.position[2]) < 0.05); ok(l && l.position[1] - f.position[1] > 0.8 && l.position[1] - f.position[1] < 2 && l.type === 'point' && l.intensity > 0, `${tag}: luz da fonte mal posicionada`); }
  };
  // shopping avulso (6.2.7): fonte luminosa no centro da praça do térreo, em todos os tamanhos, sem encostar em nada
  for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2, 3]) {
    const m = G.generateMap('mall', { size, seed, style: 'modern' }), ents = m.entities, tag = `shopping avulso ${size}/${seed}`;
    lightOf(ents, tag);
    const f = ents.find(e => e.primitive === 'pack:mall-fountain' && e.name === 'Fonte'); if (!f) continue;
    const bx = { x0: f.position[0] - 1.5, x1: f.position[0] + 1.5, z0: f.position[2] - 1.5, z1: f.position[2] + 1.5 };
    ok(f.position[1] < 0.2, `${tag}: fonte fora do térreo (y ${f.position[1]})`);
    ok(Math.abs(f.position[0]) < 0.5, `${tag}: fonte fora do eixo da praça (x ${f.position[0]})`);
    const dome = ents.find(e => e.primitive === 'pack:mall-dome');
    if (dome) ok(Math.abs(f.position[2] - dome.position[2]) < 5, `${tag}: fonte longe do átrio/domo (dz ${(f.position[2] - dome.position[2]).toFixed(1)})`);
    for (const e of ents) {
      if (e === f || e.kind === 'light' || !e.position || (e.level || 0) > 0 || e.position[1] > 2.5) continue;
      if (e.kind === 'wall' || e.kind === 'window') {
        if (e.kind === 'wall' && e.blocksMove !== false && (e.level || 0) === 0) { const [ax, az] = e.a, [cx, cz] = e.b; ok(!(Math.max(ax, cx) > bx.x0 && Math.min(ax, cx) < bx.x1 && Math.max(az, cz) > bx.z0 && Math.min(az, cz) < bx.z1), `${tag}: parede passa pela fonte`); }
        continue;
      }
      if (e.kind !== 'prop' && e.kind !== 'token') continue;
      ok(!(e.position[0] > bx.x0 - 0.25 && e.position[0] < bx.x1 + 0.25 && e.position[2] > bx.z0 - 0.25 && e.position[2] < bx.z1 + 0.25), `${tag}: ${e.name || e.primitive} (${e.position.map(v => +v.toFixed(2))}) sobre a fonte`);
    }
  }
  for (const [size, seed] of [['small', 1], ['medium', 1], ['medium', 3], ['large', 2]]) { const m = G.generateMap('city', { size, seed, style: 'modern' }); lightOf(m.entities.filter(e => e.groupId === m.city.buildings.find(b => b.kind === 'mall').groupId), `shopping na cidade ${size}/${seed}`); }
}

// ------------------------------------------------------------------ P8: cidade
const stats = { lib: 0, sup: 0, church: 0 };
for (const size of ['small', 'medium', 'large']) for (const seed of [1, 2, 3, 4, 5, 6]) {
  const m = G.generateMap('city', { size, seed, style: 'modern' }), ents = m.entities, C = m.city;
  ok(C.placed === C.wanted, `cidade ${size}/${seed}: ${C.placed}/${C.wanted} prédios (extW tirou algum do mapa)`);
  const B = C.buildings, rects = B.filter(b => b.rect).map(b => ({ b, r: b.rect }));
  const asphalt = ents.filter(e => e.kind === 'prop' && e.primitive === 'floor' && e.params?.material === 'asphalt' && !/^Estacionamento/.test(e.name || '')).map(e => ({ x0: e.position[0] - e.params.w / 2, x1: e.position[0] + e.params.w / 2, z0: e.position[2] - e.params.d / 2, z1: e.position[2] + e.params.d / 2 }));
  const lots = ents.filter(e => e.kind === 'prop' && e.primitive === 'floor' && /^Estacionamento/.test(e.name || '')).map(e => ({ x0: e.position[0] - e.params.w / 2, x1: e.position[0] + e.params.w / 2, z0: e.position[2] - e.params.d / 2, z1: e.position[2] + e.params.d / 2 }));
  const furn = ents.filter(e => e.kind === 'prop' && /^pack:(fire-hydrant|trash-can|bench-park|bus-stop|streetlight)$/.test(e.primitive || '') && !e.groupId).map(e => ({ x: e.position[0], z: e.position[2] }));
  const local = (e, x, z) => { const th = e.rotation?.[1] || 0, dx = x - e.position[0], dz = z - e.position[2]; return [dx * Math.cos(th) - dz * Math.sin(th), dx * Math.sin(th) + dz * Math.cos(th)]; };
  const aabb = (cx, cz, hx, hz, th) => { const c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th)); const wx = hx * c + hz * s, wz = hx * s + hz * c; return { x0: cx - wx, x1: cx + wx, z0: cz - wz, z1: cz + wz }; };

  // ---- biblioteca
  const lib = B.find(b => b.kind === 'library');
  if (lib) {
    stats.lib++;
    const g = ents.filter(e => e.groupId === lib.groupId), tag = `biblioteca ${size}/${seed}`;
    const st = g.find(e => e.primitive === 'pack:lib-grand-stairs'), pod = g.find(e => e.primitive === 'pack:lib-podium'), door = g.find(e => e.kind === 'door' && /entrada/i.test(e.name || '')), fo = g.find(e => e.primitive === 'pack:lib-fountain');
    if (ok(st && pod && door && fo, `${tag}: falta escadaria/pódio/porta/fonte no lote`)) {
      ok(st.params.n >= 6, `${tag}: só ${st.params.n} degraus`);
      checkWalk(tag, st, pod, door, door.bottom);
      checkBarriers(tag, ents, st, pod);
      // zona da escadaria + patamar (mundo)
      const th = st.rotation[1], run = (st.params.n - 1) * st.params.tread, c = [Math.sin(th), Math.cos(th)];
      const zone = aabb(st.position[0], st.position[2], st.params.w / 2 + 0.7, run / 2 + 0.5, th);
      const landing = aabb(pod.position[0] + c[0] * (pod.params.d / 2 + pod.params.dl / 2), pod.position[2] + c[1] * (pod.params.d / 2 + pod.params.dl / 2), pod.params.w / 2 + 0.35, pod.params.dl / 2, th);
      for (const [nm, z] of [['escadaria', zone], ['patamar', landing]]) {
        for (const o of rects) if (o.b !== lib) ok(!overlapR(z, o.r), `${tag}: ${nm} sobrepõe o prédio ${o.b.kind}`);
        for (const a of asphalt) { if (nm === 'escadaria') stats.minRoad = Math.min(stats.minRoad ?? 99, dist2R(z, a)); }
        for (const a of asphalt) ok(dist2R(z, a) >= 3 - 1e-6, `${tag}: ${nm} a ${dist2R(z, a).toFixed(2)} m da rua (< 3 m: pisa na calçada/rua)`);
        for (const l of lots) ok(!overlapR(z, l), `${tag}: ${nm} sobre o estacionamento`);
        for (const f of furn) ok(!(f.x > z.x0 - 0.3 && f.x < z.x1 + 0.3 && f.z > z.z0 - 0.3 && f.z < z.z1 + 0.3), `${tag}: mobiliário urbano em cima da ${nm}`);
      }
      // fonte: dentro do lote, fora do pódio, sem tocar vizinhos/rua
      const R = fo.params.r + 0.25, fr = { x0: fo.position[0] - R, x1: fo.position[0] + R, z0: fo.position[2] - R, z1: fo.position[2] + R };
      const [lx, lz] = local(pod, fo.position[0], fo.position[2]);
      // fonte "frontal": na frente da fachada (z local > D/2), dentro da faixa lateral do lote em x e do adro em z (o prédio foi recuado)
      const halfLot = (lib.rect.x1 - lib.rect.x0 > lib.rect.z1 - lib.rect.z0 ? lib.rect.x1 - lib.rect.x0 : lib.rect.z1 - lib.rect.z0) / 2; // meia largura do lote ao longo da fachada
      ok(lz > pod.params.d / 2, `${tag}: fonte não está na frente da fachada (z local ${lz.toFixed(2)})`);
      ok(Math.abs(lx) + R <= halfLot + 0.03, `${tag}: fonte passa da faixa lateral do lote (|x| ${Math.abs(lx).toFixed(2)} + ${R} > ${halfLot})`);
      ok(lz + R <= pod.params.d / 2 + (LIB_PODIUM.city.d + 0.2) + 0.1 + (LIB_PODIUM.city.n - 1) * LIB_PODIUM.city.tread + 0.36 + 0.5 + 0.2, `${tag}: fonte avança além do adro`);
      ok(Math.abs(lx) - R >= pod.params.w / 2 + 0.2, `${tag}: fonte encosta no pódio (x local ${lx.toFixed(2)}, raio ${R})`);
      for (const o of rects) if (o.b !== lib) ok(!overlapR(fr, o.r), `${tag}: fonte sobrepõe ${o.b.kind}`);
      for (const a of asphalt) ok(dist2R(fr, a) >= 3, `${tag}: fonte na calçada/rua`);
      // nada do lote vira o pódio: o prédio inteiro (paredes) fica sobre o pódio
      ok(Math.abs(pod.position[1] - (door.bottom)) < 1e-6, `${tag}: pódio e porta em níveis diferentes`);
    }
  }
  // ---- supermercado
  const sup = B.find(b => b.kind === 'supermarket');
  if (sup) {
    stats.sup++;
    const dock = ents.find(e => e.groupId === sup.groupId && e.primitive === 'pack:super-dock'), tag = `supermercado ${size}/${seed}`;
    if (ok(dock, `${tag}: sem doca lateral`)) {
      const th = dock.rotation[1], hw = dock.params.w / 2, depth = 1.2; // origem na parede, projeta-se 1,1 m para fora (frente local +z)
      const out = [Math.sin(th), Math.cos(th)];
      const bx = dock.position[0] + out[0] * depth / 2, bz = dock.position[2] + out[1] * depth / 2, c = Math.abs(Math.cos(th)), s = Math.abs(Math.sin(th));
      const box = { x0: bx - (hw * c + depth / 2 * s), x1: bx + (hw * c + depth / 2 * s), z0: bz - (hw * s + depth / 2 * c), z1: bz + (hw * s + depth / 2 * c) };
      ok(box.x0 >= sup.rect.x0 - 0.05 && box.x1 <= sup.rect.x1 + 0.05 && box.z0 >= sup.rect.z0 - 0.05 && box.z1 <= sup.rect.z1 + 0.05, `${tag}: doca fora do lote`);
      for (const o of rects) if (o.b !== sup) ok(!overlapR(box, o.r), `${tag}: doca sobrepõe ${o.b.kind}`);
      for (const a of asphalt) ok(dist2R(box, a) >= 3, `${tag}: doca na calçada/rua`);
      for (const l of lots) ok(!overlapR(box, l), `${tag}: doca sobre o estacionamento`);
    }
  }
  // ---- igreja
  const ch = B.find(b => b.kind === 'church');
  if (ch) {
    stats.church++;
    const tag = `igreja ${size}/${seed}`, g = ents.filter(e => e.groupId === ch.groupId), tw = g.find(e => e.primitive === 'pack:bell-tower');
    const Wc0 = ch.rect.x1 - ch.rect.x0 - 7, th0 = tw ? tw.rotation[1] : 0, outside = e => Math.abs(local({ position: [ch.x, 0, ch.z], rotation: [0, th0, 0] }, e.position[0], e.position[2])[0]) > Wc0 / 2 + 0.5; // só o jardim (fora das paredes)
    const pl = g.filter(e => e.primitive === 'pack:planter-box' && outside(e)), bn = g.filter(e => e.primitive === 'pack:bench-park' && outside(e)), pp = g.filter(e => e.primitive === 'pack:potted-plant' && outside(e));
    if (ok(pl.length === 3 && bn.length === 1 && pp.length >= 2 && tw, `${tag}: jardim incompleto (jardineiras ${pl.length}, banco ${bn.length}, vasos ${pp.length})`)) {
      const wl = g.filter(e => e.kind === 'wall' && e.a), cx = ch.x, cz = ch.z;
      const th = tw.rotation[1];
      const Wc = ch.rect.x1 - ch.rect.x0 - 7; // largura do prédio (lote - extW)
      const towerSide = Math.sign(local({ position: [cx, 0, cz], rotation: [0, th, 0] }, tw.position[0], tw.position[2])[0]);
      for (const e of [...pl, ...bn, ...pp]) {
        const [lx] = local({ position: [cx, 0, cz], rotation: [0, th, 0] }, e.position[0], e.position[2]);
        ok(Math.sign(lx) === -towerSide && Math.abs(lx) >= Wc / 2 + 0.8 && Math.abs(lx) <= Wc / 2 + 3.5, `${tag}: ${e.primitive} fora da faixa lateral (x local ${lx.toFixed(2)}, W ${Wc})`);
        const box = { x0: e.position[0] - 0.8, x1: e.position[0] + 0.8, z0: e.position[2] - 0.8, z1: e.position[2] + 0.8 };
        ok(box.x0 > ch.rect.x0 - 0.3 && box.x1 < ch.rect.x1 + 0.3 && box.z0 > ch.rect.z0 - 0.3 && box.z1 < ch.rect.z1 + 0.3, `${tag}: ${e.primitive} fora do lote`);
        for (const o of rects) if (o.b !== ch) ok(!overlapR({ x0: e.position[0] - 0.5, x1: e.position[0] + 0.5, z0: e.position[2] - 0.5, z1: e.position[2] + 0.5 }, o.r), `${tag}: ${e.primitive} sobrepõe ${o.b.kind}`);
        for (const a of asphalt) ok(dist2R(box, a) >= 2.5, `${tag}: ${e.primitive} na rua/calçada`);
      }
      ok(wl.length > 0, `${tag}: igreja sem paredes?`);
    }
  }
}
console.log(`P8 cidade: ${stats.lib} bibliotecas, ${stats.sup} supermercados, ${stats.church} igrejas verificados; menor distância escadaria→rua ${stats.minRoad?.toFixed(2)} m (>= 3 = fora da calçada)`);
ok(stats.lib >= 12 && stats.sup >= 12 && stats.church >= 10, 'poucas amostras verificadas');

// ---- cidades que NÃO devem mudar: terror e urban:false
{
  const h = G.generateMap('city', { size: 'medium', seed: 2, style: 'modern', horror: true });
  ok(!h.entities.some(e => /lib-podium|lib-grand-stairs/.test(e.primitive || '')) && !h.entities.some(e => e.primitive === 'pack:planter-box' && /igreja/.test(e.groupId || '')), 'cidade de terror ganhou pódio/jardim');
  const u = G.generateMap('city', { size: 'medium', seed: 2, style: 'modern', urban: false });
  ok(!u.entities.some(e => /lib-podium|lib-grand-stairs/.test(e.primitive || '')), 'cidade urban:false ganhou pódio');
  ok(u.city.placed === u.city.wanted, 'urban:false perdeu prédios');
}
console.log(fail ? `${fail} FALHAS (${nOk} ok)` : `x6_estab_gaps: tudo ok (${nOk} verificações)`);
process.exit(fail ? 1 : 0);
