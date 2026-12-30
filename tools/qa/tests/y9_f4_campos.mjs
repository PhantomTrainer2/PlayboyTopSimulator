// V9 (4.2, P2b): anel da flora com zonas, mistura do mapa e campos de flores.
//   node tools/qa/tests/y9_f4_campos.mjs        parte sem navegador: compara o anel planta a planta com o commit REF
// REF = 096a55f (último commit antes do P2b). No código de REF reprova (não há catálogo, densLimit nem flores de zona).
import { register } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const REF = process.env.REF || '096a55f';

async function nodeChecks() {
  register('data:text/javascript,' + encodeURIComponent(`
    export function resolve(spec, ctx, next) {
      if (spec === 'three') return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'node_modules/three/build/three.module.js')).href)}, shortCircuit: true };
      if (spec.startsWith('three/addons/')) return { url: ${JSON.stringify(pathToFileURL(path.join(ROOT, 'node_modules/three/examples/jsm/')).href)} + spec.slice(13), shortCircuit: true };
      return next(spec, ctx);
    }`), pathToFileURL('./'));

  const out = { pass: false, falhas: [], medidas: {} };
  const ok = (cond, nome, extra) => { if (!cond) out.falhas.push(extra === undefined ? nome : nome + ': ' + JSON.stringify(extra)); };

  // cópia do anel de REF numa pasta temporária (os imports relativos se resolvem lá dentro)
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'vtt-ref-'));
  const files = execFileSync('git', ['ls-tree', '-r', '--name-only', REF, 'public/js'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\n').filter(f => f.endsWith('.js'));
  for (const f of files) {
    const dst = path.join(tmp, f);
    mkdirSync(path.dirname(dst), { recursive: true });
    writeFileSync(dst, execFileSync('git', ['show', REF + ':' + f], { cwd: ROOT, maxBuffer: 64 << 20 }));
  }
  writeFileSync(path.join(tmp, 'package.json'), '{"type":"module"}');

  const cur = rel => import(pathToFileURL(path.join(ROOT, 'public/js', rel)).href);
  const THREE = await import('three');
  const R = await cur('engine/floraRing.js'), A = await cur('build/floraArchetypes.js'), Z = await cur('engine/floraZones.js');
  const R0 = await import(pathToFileURL(path.join(tmp, 'public/js/engine/floraRing.js')).href);

  /** Terreno plano de 128 m, todo de grama. */
  function makeView(zones = null, flowerMix = null) {
    const size = 128, res = 129, minX = -64, minZ = -64;
    const v = {
      size, res, step: 1, minX, minZ, e: { id: 'terreno-qa' }, gmask: new Uint8Array(res * res).fill(255), gtall: new Uint8Array(res * res).fill(128),
      _ng: null, wallsIn: () => null, surfaceHeightAt: () => 0, _layerWeightAt: () => 1,
      heightTex: new THREE.Texture(), splatTex: new THREE.Texture(), tMin: new THREE.Vector2(-64.5, -64.5), tSize: 129, hRange: 1, hOffset: 0,
    };
    if (zones || flowerMix) {
      v.zoneMap = new Z.ZoneMap(v);
      v.zoneMap.set(zones || {}, '#4c7a31'); v.zoneMap.step(Infinity);
      v.flowerMixAt = (x, z) => v.zoneMap.flowerAt(x, z) || flowerMix;
    }
    return v;
  }
  const CFG = { density: 22, flowers: 0.05, color: '#4c7a31', height: 0.35, wind: 0.6, colorVariance: 0.25, width: 1 };
  function build(mod, view, { d = 1, r = 110, fields = [], cfg = CFG } = {}) {
    const ring = new mod.FloraRing(view, cfg, { density: d, radius: r, biome: 'medieval' });
    for (const [i, f] of fields.entries()) ring.addField('f' + i, f);
    ring.update(0, 0, 0, 1, 1e9, 0);
    return ring;
  }
  /** Instâncias de cada célula/camada como texto (posição + sorteio + cor). */
  function snapshot(ring) {
    const m = new Map();
    for (const c of ring.cells.values()) for (let li = 0; li < A.LAYERS.length; li++) {
      const pg = c.pages[li]; if (!pg) continue;
      const L = ring.layers[li], rows = [];
      for (const p of pg) for (let i = 0; i < 32; i++) {
        const o = (p * 32 + i) * 4;
        if (L.off.array[o] > 1e6) continue;
        rows.push([L.off.array[o], L.off.array[o + 1], L.off.array[o + 2], L.off.array[o + 3], ...L.rnd.array.subarray(o, o + 4), ...L.tin.array.subarray(o, o + 4)]);
      }
      if (rows.length) m.set(c.cx + ',' + c.cz + ',' + A.LAYERS[li], rows);
    }
    return m;
  }
  const FLOWER = new Set(['cup', 'spike', 'bouquet', 'jp', 'small']);
  const differs = (a, b, filter) => {
    const bad = [];
    for (const k of new Set([...a.keys(), ...b.keys()])) if (filter(k) && JSON.stringify(a.get(k)) !== JSON.stringify(b.get(k))) bad.push(k);
    return bad;
  };
  const flowersIn = (snap, inside) => {
    const out = [];
    for (const [k, rows] of snap) { const layer = k.split(',')[2]; if (!FLOWER.has(layer)) continue; for (const r of rows) if (inside(r[0], r[1])) out.push({ layer, x: r[0], z: r[1], spec: r[11], rgb: [r[8], r[9], r[10]] }); }
    return out;
  };

  // ---- catálogo
  const flores = A.FLORA_CATALOG.filter(e => !e.leaf), folhas = A.FLORA_CATALOG.filter(e => e.leaf);
  out.medidas.catalogo = { flores: flores.length, folhagens: folhas.length };
  ok(flores.length === A.SPECIES.length && folhas.length === 4 && A.FLORA_CATALOG.every(e => e.id && e.label && A.LAYER_INDEX[e.arch] !== undefined && e.colors.length && e.h.length === 2), 'catálogo');
  ok(typeof A.drawSpeciesIcon === 'function', 'drawSpeciesIcon');
  if (A.drawSpeciesIcon) {
    for (const e of A.FLORA_CATALOG) {
      let n = 0, dentro = 0, nan = false;
      const pt = (x, y) => { n++; if (Number.isNaN(x + y)) nan = true; if (x >= 0 && y >= 0 && x <= 64 && y <= 64) dentro++; };
      const ctx = { save() { }, restore() { }, beginPath() { }, rect() { }, clip() { }, clearRect() { }, closePath() { }, fill() { }, stroke() { }, moveTo: pt, lineTo: pt };
      A.drawSpeciesIcon(ctx, e.id, 64);
      ok(n >= 3 && !nan && dentro / n > 0.3, 'ícone ' + e.id, { n, dentro });
    }
  }

  // ---- sem zona: mesma flora de REF, planta a planta
  // o mundo de teste é 100% grama: a camada 'cover' já estoura o pool em REF; a perda cobrada é a das outras camadas
  const perda = ring => { const s = ring.stats(); return s.lost - s.lostLayer.cover; };
  const patches = [{ x: 6, z: 6, r: 5, colors: ['#ff2a1a'] }];
  const cfg = { ...CFG, flowerPatches: patches };
  const ref = snapshot(build(R0, makeView(), { cfg }));
  const semZona = snapshot(build(R, makeView(), { cfg }));
  // a menos de 42% do raio antigo: além disso a grama agora vai mais longe e gasta o mesmo sorteio em mais células
  const perto = k => { const [cx, cz] = k.split(',').map(Number); return Math.hypot((cx + 0.5) * 8, (cz + 0.5) * 8) < 0.42 * 110; };
  const d0 = differs(ref, semZona, perto), nPerto = [...ref.keys()].filter(perto).length;
  out.medidas.semZona = { celulasCamadaPerto: nPerto, diferentes: d0.length };
  ok(nPerto > 100 && d0.length === 0, 'sem zona deveria ser idêntico a REF', d0.slice(0, 5));

  // ---- zona sem flores: nada de flor natural dentro; fora e todas as outras camadas iguais
  const inRect = (x, z, m = 0) => Math.abs(x) <= 12 - m && Math.abs(z) <= 10 - m;
  const zona = fl => ({ zaaaaaa: { o: 1, s: 'rect', p: [[0, 0]], w: 24, d: 20, f: 0, c1: '#b9963a', fl } });
  const touches = k => { const [cx, cz] = k.split(',').map(Number); return (cx + 1) * 8 > -12 && cx * 8 < 12 && (cz + 1) * 8 > -10 && cz * 8 < 10; };
  const none = snapshot(build(R, makeView(zona({ mode: 'none' })), { cfg }));
  const semZonaDentro = flowersIn(semZona, (x, z) => inRect(x, z, 2)).length, noneDentro = flowersIn(none, (x, z) => inRect(x, z, 2)).length;
  out.medidas.zonaNone = { antes: semZonaDentro, depois: noneDentro };
  ok(semZonaDentro > 30 && noneDentro === 0, 'zona none', out.medidas.zonaNone);
  ok(differs(semZona, none, k => !FLOWER.has(k.split(',')[2])).length === 0, 'zona none mexeu em grama/cobertura');
  ok(differs(semZona, none, k => !touches(k)).length === 0, 'zona none mexeu fora da zona');

  // ---- cor única: só a espécie e a cor pedidas, na densidade pedida
  const mono = build(R, makeView(zona({ mode: 'mono', sp: ['poppy'], cols: ['#2244ff'], dens: 2, spread: 'even' })), { cfg: { ...CFG } });
  const ms = snapshot(mono), dentro = flowersIn(ms, (x, z) => inRect(x, z, 2));
  const dens = dentro.length / (20 * 16), azul = dentro.filter(f => f.rgb[2] > f.rgb[0] * 3).length;
  out.medidas.mono = { porM2: +dens.toFixed(2), azuis: azul, total: dentro.length, lost: perda(mono) };
  ok(dens > 1.6 && dens < 2.4 && azul === dentro.length && dentro.every(f => f.layer === 'cup' && f.spec === 1) && perda(mono) === 0, 'mono', out.medidas.mono);
  const base = snapshot(build(R, makeView(), { cfg: { ...CFG } }));
  ok(differs(base, ms, k => !FLOWER.has(k.split(',')[2])).length === 0, 'mono mexeu em grama/cobertura');
  ok(differs(base, ms, k => !touches(k)).length === 0, 'mono mexeu fora da zona');

  // ---- espécies (com folhagem) e mistura no mapa inteiro, lista vazia = espécies do bioma
  const sp = build(R, makeView(null, { mode: 'species', sp: ['clover', 'fern', 'daisy', 'lotus'], cols: [], dens: 1, spread: 'bands' }), { cfg: { ...CFG, flowers: 0 } });
  const vazia = build(R, makeView(null, { mode: 'mix', sp: [], cols: [], dens: 1.5, spread: 'carpet' }), { cfg: { ...CFG, flowers: 0 } });
  const s0 = build(R, makeView(), { cfg: { ...CFG, flowers: 0 } }).stats(), s1 = sp.stats(), s2 = vazia.stats();
  out.medidas.especies = { fern: [s0.perLayer.fern, s1.perLayer.fern], cover: [s0.perLayer.cover, s1.perLayer.cover], cup: s1.perLayer.cup, jp: s1.perLayer.jp, lost: perda(sp) };
  out.medidas.listaVazia = { cup: s2.perLayer.cup, spike: s2.perLayer.spike, lost: perda(vazia) };
  ok(s1.perLayer.fern > s0.perLayer.fern && s1.perLayer.cover > s0.perLayer.cover && s1.perLayer.cup > 100 && s1.perLayer.jp === 0 && perda(sp) === 0, 'species', out.medidas.especies);
  ok(s2.perLayer.cup > 100 && s2.perLayer.spike > 50 && perda(vazia) === 0, 'lista vazia', out.medidas.listaVazia);

  // ---- tetos de densidade
  const lim = {};
  for (const n of A.LAYERS) lim[n] = mono.densLimit(n);
  out.medidas.densLimitAlta = lim;
  ok(['cup', 'spike', 'jp', 'bouquet', 'small', 'fern', 'weed', 'cover'].every(n => lim[n] > 0.5), 'densLimit', lim);

  // ==================================================================== zona pequena: nenhuma fica sem flor
  // ultra (o preset com menos flores/m² nas zonas), 5 posições diferentes dentro da grade de 2 m
  const pos = [[-20, 0], [-9, 1], [2.5, 1.5], [12, 0], [21.3, 0.4]];
  out.medidas.zonaPequena = {};
  for (const sp of ['lily', 'higanbana', 'poppy']) for (const r of [0.6, 1, 1.6]) {
    const zones = {};
    pos.forEach(([x, z], i) => { zones['z' + (100000 + i)] = { o: i, s: 'circle', p: [[x, z]], r, f: 0, k: 0, c1: '#4c7a31', fl: { mode: 'species', sp: [sp], dens: 4, spread: 'even' } }; });
    const ring = build(R, makeView(zones), { d: 1.6, r: 130, cfg: { ...CFG, flowers: 0 } }), e = A.CATALOG_BY_ID[sp];
    const all = flowersIn(snapshot(ring), () => true).filter(f => f.layer === e.arch && f.spec === e.variant);
    const n = pos.map(([x, z]) => all.filter(f => Math.hypot(f.x - x, f.z - z) <= r + 0.3).length);
    out.medidas.zonaPequena[sp + ' r' + r] = { porZona: n, fora: all.length - n.reduce((a, b) => a + b, 0) };
    ok(out.medidas.zonaPequena[sp + ' r' + r].fora === 0 && (r < 1 || n.every(v => v > 0)), 'zona pequena ' + sp + ' r' + r, out.medidas.zonaPequena[sp + ' r' + r]);
  }

  // ==================================================================== campos (passo 4)
  const C0 = { ...CFG, flowers: 0 };
  const zera = ring => { ring._lost = 0; ring._lostL.fill(0); };
  const fieldA = { shape: 'rect', w: 10, d: 8, density: 3, palette: 'mix', seed: 5, x: -20, z: 10, yaw: 0 };
  // miolo (além do que a borda suave alcança): mesmas flores de REF, uma a uma
  const miolo = snap => flowersIn(snap, (x, z) => Math.abs(x + 20) < 3.4 && Math.abs(z - 10) < 2.4).map(f => [f.x, f.z, f.spec, ...f.rgb].join()).sort();
  const m0 = miolo(snapshot(build(R0, makeView(), { cfg: C0, fields: [fieldA] }))), m1 = miolo(snapshot(build(R, makeView(), { cfg: C0, fields: [fieldA] })));
  out.medidas.miolo = { ref: m0.length, novo: m1.length, iguais: JSON.stringify(m0) === JSON.stringify(m1) };
  ok(m0.length > 60 && out.medidas.miolo.iguais, 'miolo do campo mudou', out.medidas.miolo);

  // borda suave: rala perto da borda, cheia no miolo
  const beira = flowersIn(snapshot(build(R, makeView(), { cfg: C0, fields: [{ ...fieldA, w: 20, d: 20, density: 6, x: 0, z: 0, soft: 2 }] })), () => true);
  const faixa = (a, b) => beira.filter(f => { const d = 10 - Math.max(Math.abs(f.x), Math.abs(f.z)); return d >= a && d < b; }).length / (4 * (20 - a - b) * (b - a));
  out.medidas.borda = { fora: beira.filter(f => Math.max(Math.abs(f.x), Math.abs(f.z)) > 10.01).length, na_beira: +faixa(0, 0.6).toFixed(2), miolo: +faixa(3, 5).toFixed(2) };
  ok(out.medidas.borda.fora === 0 && out.medidas.borda.na_beira < 0.5 * out.medidas.borda.miolo, 'borda suave', out.medidas.borda);

  // 60 × 10 girado 90°: sem buracos ao longo dos 60 m
  const comprido = mod => {
    const fl = flowersIn(snapshot(build(mod, makeView(), { cfg: C0, fields: [{ shape: 'rect', w: 60, d: 10, density: 3, palette: 'mix', seed: 4, x: 0, z: 0, yaw: Math.PI / 2 }] })), (x, z) => Math.abs(x) <= 5 && Math.abs(z) <= 30);
    const faixas = new Array(12).fill(0); for (const f of fl) faixas[Math.min(11, Math.floor((f.z + 30) / 5))]++;
    return faixas;
  };
  out.medidas.girado = { ref: comprido(R0), novo: comprido(R) };
  ok(out.medidas.girado.novo.every(n => n > 40), 'campo girado com falhas', out.medidas.girado);

  // papoulas 200 × 200 em alta: densidade, perda, desenhos e estabilidade (parado e andando)
  const grande = { shape: 'rect', w: 200, d: 200, density: 5, palette: 'vermelho', seed: 3, x: 0, z: 0, yaw: 0, mix: { mode: 'species', sp: ['poppy'], cols: [], spread: 'even' } };
  const g = build(R, makeView(), { cfg: C0, fields: [grande] });
  const gs = g.stats(), pertoN = flowersIn(snapshot(g), (x, z) => Math.hypot(x, z) < 10).filter(f => f.spec === 1 && f.layer === 'cup').length;
  // a camada 'cover' (trevo/folhas) estoura o pool neste mundo 100% grama já no commit REF, sem campo nenhum, e refaz células
  // sem parar: ela fica desligada aqui para medir só o que o campo causa
  g.coverK = 0; g.invalidateAll(); for (let i = 0; i < 3; i++) g.update(0, 0, 0, 1, 1e9, 0);
  zera(g);
  const gen0 = g.stat.gen;
  for (let i = 0; i < 200; i++) g.update(0, 0, 0, 1, 1e9, 0);
  const parado = g.stat.gen - gen0;
  for (let i = 1; i <= 60; i++) g.update(i, 0, 1, 0, 1e9, 0);
  const s3 = g.stats();
  out.medidas.papoulas = { efetiva: g._fieldPlan('f0', g.fields.get('f0')).dens * g._fieldPlan('f0', g.fields.get('f0')).k, porM2Perto: +(pertoN / (Math.PI * 100)).toFixed(2), desenhos: gs.drawCalls, geradasParado: parado, perdaAndando: s3.lost };
  ok(out.medidas.papoulas.porM2Perto >= 2 && gs.drawCalls <= 14 && parado === 0 && out.medidas.papoulas.perdaAndando === 0, 'papoulas 200x200', out.medidas.papoulas);

  // campos pequenos mantêm a densidade pedida; 40 canteiros juntos também
  const pequeno = { shape: 'round', w: 10, d: 10, density: 4.4, palette: 'mix', seed: 2, x: 0, z: 0, yaw: 0, mix: { mode: 'species', sp: ['higanbana'], cols: [], spread: 'even' } };
  const canteiros = Array.from({ length: 40 }, (_, i) => ({ shape: 'rect', w: 3, d: 2, density: 5, palette: 'rosa', seed: i + 1, x: (i % 8 - 4) * 5, z: (Math.floor(i / 8) - 2) * 5, yaw: 0 }));
  const c = build(R, makeView(), { cfg: C0, fields: canteiros }), cs = c.stats();
  out.medidas.pequenos = { higanbana: c.fieldDensity(pequeno), canteiro: c.fieldDensity(canteiros[0]), k: [...c._fplans.values()].map(q => q.k).reduce((a, b) => Math.min(a, b), 1), perdaFlor: cs.lost - cs.lostLayer.cover };
  ok(out.medidas.pequenos.higanbana === 4.4 && out.medidas.pequenos.canteiro === 5 && out.medidas.pequenos.k === 1 && out.medidas.pequenos.perdaFlor === 0, 'campos pequenos', out.medidas.pequenos);

  // ==================================================================== sem anel (passos 5 e 6)
  const FF = await cur('build/flowerField.js'), { getPrimitive } = await cur('engine/primitives.js');
  const prim = getPrimitive('flowerfield');
  const ent = (params, position = [3, 2, -4], extra = {}) => ({ id: 'c' + Math.round(params.w || params.r || 1), params, position, rotation: [0, 0.5, 0], scale: [1, 1, 1], ...extra });
  const meshes = o => { const a = []; o.traverse(x => { if (x.isMesh) a.push(x); }); return a; };
  const plantas = o => meshes(o).reduce((n, m) => n + m.geometry.instanceCount, 0);
  A.FIELD_REG.fields.clear();
  const big = prim.build({ shape: 'rect', w: 400, d: 400, density: 5, palette: 'mix', seed: 1 }, { entity: ent({ w: 400 }) });
  out.medidas.semAnel = { malhas: meshes(big.object).length, plantas: plantas(big.object), registrados: A.FIELD_REG.fields.size };
  ok(meshes(big.object).length >= 1 && meshes(big.object).length <= 14 && plantas(big.object) <= 6000 && plantas(big.object) > 3000 && A.FIELD_REG.fields.size === 0
    && meshes(big.object).every(m => m.userData.noMerge && m.userData.noDepth && m.userData.noAO && m.material === FF.bareMaterial() && m.geometry.boundingSphere.radius > 200), 'sem anel', out.medidas.semAnel);
  big.dispose();
  const cloned = FF.bareMaterial().clone();
  ok(cloned !== FF.bareMaterial() && typeof cloned.onBeforeCompile === 'function' && cloned.userData.u && !cloned.userData.shared && cloned.customProgramCacheKey() === FF.bareMaterial().customProgramCacheKey(), 'clone do material sem shader');

  // campo japonês: no chão gramado entra no anel; sobre piso/terra nua ou acima do chão fica com malha própria
  FF.setFlowerHeightSource(() => 0);
  let cover = 1; FF.setFlowerCoverSource(() => cover);
  const ring = build(R, makeView(), { cfg: C0 });
  A.FIELD_REG.attach(ring);
  const kinds = { cosmos: ['#ff5fa2', '#ffffff'], higanbana: ['#ff2a1a'], lavanda: ['#8f5cff'], nanohana: ['#ffe000'], ajisai: ['#3f5bff'], yuri: ['#ffc2d1'], hortensia: ['#ff9fd0'] };
  const chao = prim.buildPack({ seed: 3, r: 5 }, { entity: ent({ r: 5 }, [0, 0, 0]) }, kinds);
  const alto = prim.buildPack({ seed: 3, r: 5, kind: 'higanbana' }, { entity: { ...ent({ r: 6 }, [8, 3, 0]), id: 'alto' } }, kinds);
  const noAnel = [...A.FIELD_REG.fields.values()][0];
  out.medidas.japones = { registrados: A.FIELD_REG.fields.size, plantasNoChao: plantas(chao.object), plantasNoAlto: plantas(alto.object), mix: noAnel?.mix?.sp, soft: noAnel?.soft, w: noAnel?.w };
  ok(A.FIELD_REG.fields.size === 1 && plantas(chao.object) === 0 && plantas(alto.object) > 100 && noAnel.mix.mode === 'species' && noAnel.mix.sp.includes('lily') && noAnel.soft === 1.25 && noAnel.w === 10, 'campo japonês', out.medidas.japones);
  cover = 0; FF.flushPendingFlowerFields();
  const depois = { registrados: A.FIELD_REG.fields.size, plantas: plantas(chao.object) };
  cover = 1; FF.flushPendingFlowerFields();
  out.medidas.trocaDeChao = { semGrama: depois, comGrama: { registrados: A.FIELD_REG.fields.size, plantas: plantas(chao.object) } };
  ok(depois.registrados === 0 && depois.plantas > 100 && A.FIELD_REG.fields.size === 1 && plantas(chao.object) === 0, 'troca de chão', out.medidas.trocaDeChao);
  chao.dispose(); alto.dispose();
  ok(A.FIELD_REG.fields.size === 0, 'dispose deixou campo no registro');
  A.FIELD_REG.detach(ring);

  rmSync(tmp, { recursive: true, force: true });
  out.pass = !out.falhas.length;
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = await nodeChecks();
  console.log(JSON.stringify(out, null, 1));
  process.exit(out.pass ? 0 : 1);
}

// ======================================================================== navegador
// Uso (em tools/qa): Q=alta GPU=1 node run.mjs http://localhost:<porta> tests/y9_f4_campos.mjs out/y9_f4_campos
export default async ({ page, base, outDir, msgs }) => {
  const { mainEval, joinAsGM } = await import('../lib.mjs');
  const { settleWarm } = await import('./warm_lib.mjs');
  const { PD } = await import('./x5_diag_progs_lib.mjs');
  mkdirSync(outDir, { recursive: true });
  const out = { falhas: [] };
  const ok = (cond, nome, extra) => { if (!cond) out.falhas.push(extra === undefined ? nome : nome + ': ' + JSON.stringify(extra)); };
  const run = async (code, timeout = 240000) => {
    const r = await mainEval(page, `const app = window.vtt, st = app.store, sc = app.scenes, wait = ms => new Promise(r => setTimeout(r, ms)), frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
const { createScene, createEntity } = await import('/js/shared/entities.js');
const A = await import('/js/build/floraArchetypes.js');
const TV = () => sc.viewsOf('terrain')[0];
const until = async (fn, ms = 30000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await wait(100); } return false; };
const settle = async () => { let last = -1, still = 0; for (let i = 0; i < 150 && still < 4; i++) { await wait(200); const r = TV()?.flora, g = (r ? r.stat.gen : 0) + sc.views.size * 1e7; still = g === last && (!r || r.qi >= r.queue.length) ? still + 1 : 0; last = g; } await frames(6); };
const cam = (p, t) => { app.cameras.setMode('orbit'); app.engine.camera.position.set(...p); app.cameras.controls.target.set(...t); app.cameras.controls.update(); };
const bare = () => { const a = []; app.engine.scene.traverse(x => { if (x.isMesh && x.name === 'flowerFieldBare') a.push(x); }); return a; };
const newScene = async name => { const s = await app.socket.request('scene.create', { scene: createScene({ name }) }); st.viewScene(s.id); await wait(800);
  await st.updateScene(s.id, { 'environment.timeOfDay': 10.5, 'environment.timeSpeed': 0, 'vision.fogOfWar': false, 'vision.globalLight': true, 'grid.show': false, 'weather.type': 'none', 'weather.wind': [0.8, 0.2], 'weather.gust': 0.4, 'weather.windRandom': 0 });
  await app.socket.request('scene.activate', { id: s.id }, 30000); await wait(800); return s.id; };
const field = (params, position, rotation = [0, 0, 0], primitive = 'flowerfield') => createEntity('prop', { name: 'Campo (teste)', primitive, params, position, rotation, collider: 'none', castShadow: false, noCompanions: true });
const lum = () => { const g = app.engine.renderer.domElement.getBoundingClientRect(); return [g.left + g.width / 2, g.top + g.height / 2]; };
` + code, timeout);
    if (!r.ok) throw new Error(r.e);
    return r.r;
  };
  const clipAt = async (w, h) => { const c = await run(`return lum();`); return { x: Math.round(c[0] - w / 2), y: Math.round(c[1] - h / 2), width: w, height: h }; };
  /** % de pixels que mudaram (> 24 na soma dos canais) e luminância média das duas fotos. */
  const compare = (a, b) => page.evaluate(async ([a, b]) => {
    const load = s => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.src = 'data:image/png;base64,' + s; });
    const px = async s => { const i = await load(s), c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
    const A = await px(a), B = await px(b); let n = 0, la = 0, lb = 0;
    for (let i = 0; i < A.length; i += 4) { if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 24) n++; la += 0.2126 * A[i] + 0.7152 * A[i + 1] + 0.0722 * A[i + 2]; lb += 0.2126 * B[i] + 0.7152 * B[i + 1] + 0.0722 * B[i + 2]; }
    const t = A.length / 4;
    return { mudou: +(100 * n / t).toFixed(2), lumA: +(la / t).toFixed(2), lumB: +(lb / t).toFixed(2) };
  }, [a, b]);
  const shot = async clip => (await page.screenshot({ clip })).toString('base64');
  const save = name => page.screenshot({ path: path.join(outDir, name + '.png') });

  await joinAsGM(page, base);

  // 1) sem terreno: o 1º campo criado no meio da partida não compila programa em quadro de jogo, e balança
  await run(`await newScene('campos-sem-terreno'); cam([0, 7, 9], [0, 0, 0]); return 1;`);
  out.warm = await settleWarm(page, 150000);
  await mainEval(page, PD + '; return 1;', 60000);
  const progs0 = await run(`window.__pd.mark('f'); return app.engine.renderer.info.programs.length;`);
  out.semTerreno = await run(`await st.createEntities([field({ shape: 'rect', w: 12, d: 8, density: 4, palette: 'mix', seed: 5 }, [0, 0, 0])]); await until(() => bare().length); await wait(2500); await frames(30);
    const m = bare(); return { malhas: m.length, plantas: m.reduce((a, x) => a + x.geometry.instanceCount, 0), registrados: A.FIELD_REG.fields.size };`);
  out.semTerreno.programas = await run(`const r = window.__pd.report('f'); return { antes: ${progs0}, depois: app.engine.renderer.info.programs.length, emQuadro: r.byVia?.RENDER || 0 };`);
  const c1 = await clipAt(500, 360), a1 = await shot(c1); await page.waitForTimeout(700);
  out.semTerreno.balanca = await compare(a1, await shot(c1));
  await save('sem_terreno');
  ok(out.semTerreno.malhas > 0 && out.semTerreno.plantas > 250 && out.semTerreno.programas.emQuadro === 0 && out.semTerreno.balanca.mudou > 0.3, 'campo sem terreno', out.semTerreno);

  // 2) papoulas 200 × 200 em terreno de 256 m
  await run(`await newScene('campos-grandes'); await st.createEntities([createEntity('terrain', { size: 256, res: 257 })]); await until(() => TV()?.flora, 60000); await st.updateEntity(TV().e.id, { 'grass.flowers': 0 }); cam([0, 6, 10], [0, 0, 0]); await settle(); return 1;`);
  await settleWarm(page, 150000);
  const medir = `const r = TV().flora; r._lost = 0; r._lostL.fill(0); const g0 = r.stat.gen; await wait(10000);
    const s = r.stats(); return { perda: s.lost, perdaPorCamada: Object.fromEntries(Object.entries(s.lostLayer).filter(x => x[1])), geradas: r.stat.gen - g0, desenhos: s.drawCalls };`;
  out.papoulas = { semCampo: await run(medir) };
  out.papoulas.comCampo = await run(`await st.createEntities([field({ shape: 'rect', w: 200, d: 200, density: 5, palette: 'vermelho', seed: 3, mix: { mode: 'species', sp: ['poppy'], cols: [], spread: 'even' } }, [0, 0, 0])]); await wait(1500); await settle(); ` + medir);
  out.papoulas.semCover = await run(`const r = TV().flora; r.coverK = 0; r.invalidateAll(); await wait(500); await settle(); ` + medir);
  out.papoulas.perto = await run(`const r = TV().flora, L = r.layers[A.LAYERS.indexOf('cup')], O = L.off.array, T = L.tin.array, v = A.CATALOG_BY_ID.poppy.variant; let n = 0;
    for (let o = 0; o < L.hwm * 32 * 4; o += 4) if (T[o + 3] === v && Math.hypot(O[o] - r.cx, O[o + 1] - r.cz) < 8) n++;
    const id = [...A.FIELD_REG.fields.keys()][0]; return { porM2: +(n / (Math.PI * 64)).toFixed(2), densidade: r.fieldDensity(A.FIELD_REG.fields.get(id)) };`);
  await save('papoulas_200');
  await run(`cam([0, 45, 60], [0, 0, 0]); await settle(); return 1;`);
  await save('papoulas_200_longe');
  {
    const p = out.papoulas;
    ok(p.comCampo.desenhos <= 14 && p.semCover.perda === 0 && p.semCover.geradas === 0 && p.perto.porM2 >= 2, 'papoulas 200x200', p);
    ok(p.comCampo.geradas <= p.semCampo.geradas * 1.1 + 5, 'o campo aumentou a regeneração', p);
  }

  // 3) 60 × 10 girado 90°: sem falhas nos 60 m
  out.girado = await run(`const r = TV().flora; r.coverK = 1; r.invalidateAll();
    await st.deleteEntities(Object.values(st.scene.entities).filter(e => e.primitive === 'flowerfield').map(e => e.id));
    await st.createEntities([field({ shape: 'rect', w: 60, d: 10, density: 3, palette: 'mix', seed: 4 }, [0, 0, 0], [0, Math.PI / 2, 0])]); await wait(1200);
    cam([0.1, 62, 0.1], [0, 0, 0]); await settle();
    const faixas = new Array(12).fill(0);
    for (const name of ['cup', 'spike', 'bouquet', 'jp', 'small']) { const L = r.layers[A.LAYERS.indexOf(name)], O = L.off.array; for (let o = 0; o < L.hwm * 32 * 4; o += 4) if (O[o] < 1e6 && Math.abs(O[o]) <= 5 && Math.abs(O[o + 1]) <= 30) faixas[Math.min(11, Math.floor((O[o + 1] + 30) / 5))]++; }
    return faixas;`);
  await save('girado_60x10');
  ok(out.girado.every(n => n > 20), 'campo girado com falhas', out.girado);

  // 4) campo japonês: no chão gramado (anel), no terraço (3 m acima) e em terra nua (malha própria); o chão não muda
  await run(`await st.deleteEntities(Object.values(st.scene.entities).filter(e => e.primitive === 'flowerfield').map(e => e.id));
    const v = TV(); let keys; for (let i = 0; i < 4; i++) keys = v.applyBrush({ x: -16, z: 0, radius: 9, strength: 1, mode: 'paint', layer: 'dirt', relief: false }); app.terrain.tool._sendAll(keys);
    cam([0.1, 26, 0.1], [0, 0, 0]); await settle(); TV().flora.group.visible = false; await frames(10); return 1;`);
  const c4 = await clipAt(300, 300), antes = await shot(c4);
  out.japones = await run(`await st.createEntities([field({ seed: 3, r: 5 }, [0, 0, 0], [0, 0, 0], 'pack:flower-field'), field({ seed: 4, r: 5 }, [16, 3, 0], [0, 0, 0], 'pack:flower-field'), field({ seed: 5, r: 5 }, [-16, 0, 0], [0, 0, 0], 'pack:flower-field')]); await wait(2500); await settle();
    const own = new Set(bare().map(m => m.userData.entityId)), es = Object.values(st.scene.entities).filter(e => e.primitive === 'pack:flower-field');
    return es.map(e => ({ x: e.position[0], anel: A.FIELD_REG.fields.has(e.id), malhaPropria: own.has(e.id) })).sort((a, b) => a.x - b.x);`);
  out.luminancia = await compare(antes, await shot(c4));
  await run(`TV().flora.group.visible = true; cam([0, 18, 24], [0, 0, 0]); await settle(); return 1;`);
  await save('japones');
  {
    const [terra, chao, terraco] = out.japones;
    ok(!!chao && chao.anel && !chao.malhaPropria && terra.malhaPropria && !terra.anel && terraco.malhaPropria && !terraco.anel, 'campo japonês: anel x malha própria', out.japones);
    ok(Math.abs(out.luminancia.lumA - out.luminancia.lumB) <= 0.05 * out.luminancia.lumA, 'o campo mudou a cor do chão', out.luminancia);
  }

  // 5) mapas: Japão feudal e onsen sem a antiga base verde dos campos (#74893a)
  out.mapas = {};
  for (const [nome, tipo, opts] of [['feudal', 'japan-feudal', {}], ['onsen', 'onsen', { layout: 'feudal' }]]) {
    out.mapas[nome] = await run(`await import('/js/build/themeCity.js'); await import('/js/places/onsenMap.js');
      const { generateMap } = await import('/js/engine/generators.js');
      await newScene('mapa-${nome}'); const m = generateMap(${JSON.stringify(tipo)}, { size: 'small', seed: 7, ...${JSON.stringify(opts)} });
      for (let i = 0; i < m.entities.length; i += 400) await st.createEntities(m.entities.slice(i, i + 400)).catch(() => 0);
      let last = -1, still = 0; for (let i = 0; i < 120 && still < 6; i++) { await wait(1000); const n = app.engine.renderer.info.programs.length + sc.views.size; still = n === last ? still + 1 : 0; last = n; }
      let verdes = 0; app.engine.scene.traverse(x => { if (x.isMesh && !Array.isArray(x.material) && x.material?.color?.getHexString() === '74893a') verdes++; });
      return { campos: Object.values(st.scene.entities).filter(e => e.primitive === 'pack:flower-field').length, noAnel: A.FIELD_REG.fields.size, malhasProprias: bare().length, verdes };`, 600000);
    await save('mapa_' + nome);
    ok(out.mapas[nome].campos > 0 && out.mapas[nome].verdes === 0, 'mapa ' + nome, out.mapas[nome]);
  }

  out.erros = msgs.filter(m => /pageerror|\[error\]|texture units|Shader Error/i.test(m)).slice(0, 12);
  out.pass = !out.falhas.length && !out.erros.length;
  return out;
};
