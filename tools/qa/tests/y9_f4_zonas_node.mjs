// V9 (4.2): zonas de cor sem navegador: shared/floraSpec.js (normalização, distâncias, divisão) e engine/floraZones.js
// (textura assada, borda, flores, mudanças e custo por quadro). No código do último commit reprova (os módulos não existem).
// Uso: node tools/qa/tests/y9_f4_zonas_node.mjs
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
const root = new URL('../../../', import.meta.url);
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(spec, ctx, next) {
    if (spec === 'three') return { url: ${JSON.stringify(new URL('node_modules/three/build/three.module.js', root).href)}, shortCircuit: true };
    return next(spec, ctx);
  }`), pathToFileURL('./'));

const out = { pass: false, falhas: [], medidas: {} };
const ok = (cond, nome, extra) => { if (!cond) out.falhas.push(extra === undefined ? nome : nome + ': ' + JSON.stringify(extra)); };
const done = () => { out.pass = !out.falhas.length; console.log(JSON.stringify(out, null, 1)); process.exit(out.pass ? 0 : 1); };

let S, Z, THREE;
try {
  S = await import(new URL('public/js/shared/floraSpec.js', root).href);
  Z = await import(new URL('public/js/engine/floraZones.js', root).href);
  THREE = await import('three');
} catch (e) { out.falhas.push('módulos ausentes: ' + e.message); done(); }

// ---------------------------------------------------------------- floraSpec
ok(S.FLORA_PRESETS.length === 10 && S.FLORA_PRESETS.every(p => p.id && p.label && /^#/.test(p.c1) && /^#/.test(p.c2)), '10 modelos');
ok(S.normZone(null) === null && S.normZone({}) === null && S.normZone({ s: 'blob' }) === null, 'zona sem forma = null');
ok(S.normZone({ s: 'circle', p: [] }) === null && S.normZone({ s: 'poly', p: [[0, 0], [1, 0]] }) === null, 'zona sem pontos = null');
const d = S.normZone({ s: 'all' });
ok(d && d.f === 3 && d.m === 0.35 && d.sc === 9 && d.k === 1 && d.fl === null && d.c1 === '#4c7a31' && d.c2 === d.c1, 'padrões', d);
const bad = S.normZone({ s: 'circle', p: [[1.23456, 2], [9, 9]], r: -5, f: 99, m: 'x', k: 7, c1: 'red', c2: '#ABCDEF', n: 'a'.repeat(99), o: NaN });
ok(bad.r === 0.25 && bad.f === 20 && bad.m === 0.35 && bad.k === 1 && bad.c1 === '#4c7a31' && bad.c2 === '#abcdef' && bad.n.length === 40 && bad.o === 0 && bad.p.length === 1 && bad.p[0][0] === 1.23, 'limites', bad);
ok(S.normZone({ s: 'poly', p: Array.from({ length: 90 }, (_, i) => [i, i % 2]) }).p.length === 64, 'contorno até 64');
ok(S.normZone({ s: 'stroke', p: Array.from({ length: 300 }, (_, i) => [i, 0]) }).p.length === 200, 'pincel até 200');
ok(S.normMix(null) === null && S.normMix('x') === null, 'mistura inválida = null');
const mx = S.normMix({ mode: 'zzz', sp: ['poppy', 'poppy', 3, 'a b'], cols: ['#D9241A', 'red'], dens: 99, spread: 'x' });
ok(mx.mode === 'auto' && mx.sp.join() === 'poppy' && mx.cols.join() === '#d9241a' && mx.dens === 6 && mx.spread === 'even', 'mistura normalizada', mx);

const near = (a, b, e = 0.02) => Math.abs(a - b) <= e;
const circle = S.normZone({ s: 'circle', p: [[2, 3]], r: 4 });
ok(near(S.zoneSDF(circle, 2, 3), -4) && near(S.zoneSDF(circle, 8, 3), 2), 'sdf círculo');
const rect = S.normZone({ s: 'rect', p: [[0, 0]], w: 10, d: 4 });
ok(near(S.zoneSDF(rect, 0, 0), -2) && near(S.zoneSDF(rect, 6, 0), 1) && near(S.zoneSDF(rect, 0, 3), 1), 'sdf retângulo');
const rot = S.normZone({ s: 'rect', p: [[0, 0]], w: 10, d: 2, a: 90 });
ok(S.zoneSDF(rot, 0, 4) < 0 && S.zoneSDF(rot, 4, 0) > 0, 'retângulo girado 90°');
const poly = S.normZone({ s: 'poly', p: [[0, 0], [10, 0], [10, 10], [0, 10]] });
ok(near(S.zoneSDF(poly, 5, 5), -5) && near(S.zoneSDF(poly, 12, 5), 2), 'sdf contorno');
const stroke = S.normZone({ s: 'stroke', p: [[0, 0], [10, 0]], r: 2 });
ok(near(S.zoneSDF(stroke, 5, 0), -2) && near(S.zoneSDF(stroke, 5, 3), 1) && near(S.zoneSDF(stroke, 13, 0), 1), 'sdf pincel');
ok(S.zoneRect(S.normZone({ s: 'circle', p: [[1, 1]], r: 2 })).join() === '-1,-1,3,3' && S.zoneRect(d)[0] === -Infinity && S.zoneRect(null) === null, 'zoneRect');

// divisão: a união das duas metades é a forma original (amostra longe das bordas e do corte)
for (const [nome, z, A, B] of [['mapa', d, [1, -5], [1.5, 5]], ['círculo', circle, [2, -10], [3, 10]], ['retângulo', rect, [-1, -5], [1, 5]], ['contorno', poly, [0, 5], [10, 6]], ['pincel', stroke, [4, -3], [4, 3]]]) {
  const [a, b] = S.splitZone(z, A, B);
  ok(!!a && !!b, 'divide ' + nome);
  if (!a || !b) continue;
  const na = S.normZone(a), nb = S.normZone(b);
  ok(na && nb && na.c1 === z.c1 && nb.c2 === z.c2, 'metades mantêm as cores ' + nome);
  let diff = 0, n = 0, both = 0;
  for (let x = -12; x <= 14; x += 0.37) for (let y = -12; y <= 14; y += 0.41) {
    const s0 = S.zoneSDF(z, x, y);
    if (Math.abs(s0) < 0.15) continue;
    n++;
    if ((s0 < 0) !== (Math.min(S.zoneSDF(na, x, y), S.zoneSDF(nb, x, y)) < 0)) diff++;
    if (nome !== 'pincel' && S.zoneSDF(na, x, y) < -0.15 && S.zoneSDF(nb, x, y) < -0.15) both++;
  }
  ok(diff / n < 0.004 && both === 0, 'união = original ' + nome, { diff, n, both });
}
ok(S.splitZone(circle, [50, 0], [50, 1])[1] === null && S.splitZone(stroke, [0, 8], [10, 8])[1] === null, 'reta que não divide');

// ---------------------------------------------------------------- floraZones
/** Terreno de mentira: o mesmo espaço de textura do TerrainView. */
const view = (size, res = Math.min(2049, size * 2 + 1)) => { const step = size / (res - 1), minX = -size / 2; return { size, res, step, minX, minZ: minX, tMin: new THREE.Vector2(minX - step / 2, minX - step / 2), tSize: step * res }; };
const at = (m, v, x, z) => { const i = Math.floor((x - v.tMin.x) / m.cell), j = Math.floor((z - v.tMin.y) / m.cell), o = (j * m.n + i) * 4; return [...m.data.slice(o, o + 4)]; };

const v = view(32);
const m = new Z.ZoneMap(v);
ok(m.tex.image.width === 64 && m.tex.colorSpace === THREE.SRGBColorSpace && m.tex.generateMipmaps === false, 'textura 64², sRGB, sem mipmap', m.tex.image.width);
ok(new Z.ZoneMap(view(400)).n === 512, 'lado máximo 512');
let r = m.set(undefined, '#4c7a31');
ok(!r.cor && !r.flor.length && !m.pending && m.data.every(b => b === 0) && m.flowerAt(0, 0) === null, 'sem zonas: textura de peso 0');

const gold = { o: 1, s: 'circle', p: [[2, 1]], r: 6, f: 3, c1: '#b9963a', c2: '#b9963a', m: 0, k: 1 };
const zones = { zgold: gold };
r = m.set(zones, '#4c7a31');
ok(r.cor && r.flor.length === 1 && m.pending, 'zona nova: assa e refaz a flora dela', r);
m.step(Infinity);
ok(!m.pending && at(m, v, 2, 1).join() === '185,150,58,255', 'centro = cor da zona', at(m, v, 2, 1));
let maxOut = 0, fringe = 0, checked = 0;
for (let j = 0; j < m.n; j++) for (let i = 0; i < m.n; i++) {
  const o = (j * m.n + i) * 4, a = m.data[o + 3];
  const x = v.tMin.x + (i + 0.5) * m.cell, z = v.tMin.y + (j + 0.5) * m.cell, dist = Math.hypot(x - 2, z - 1) - 6;
  if (a > 0) {
    maxOut = Math.max(maxOut, dist);
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) {   // vizinhos que a interpolação alcança: sem preto/verde de fundo
      const q = ((j + dj) * m.n + i + di) * 4;
      if (i + di < 0 || j + dj < 0 || i + di >= m.n || j + dj >= m.n) continue;
      checked++;
      if (Math.abs(m.data[q] - 185) > 2 || Math.abs(m.data[q + 1] - 150) > 2) fringe++;
    }
  }
}
out.medidas.alcanceFora = +maxOut.toFixed(2);
ok(maxOut <= 3, 'nada a mais de f metros da forma', maxOut);
ok(fringe === 0 && checked > 1000, 'rgb da zona também onde o peso é 0 (sem contorno escuro)', { fringe, checked });

r = m.set(zones, '#4c7a31');
ok(!r.cor && !r.flor.length, 'nada mudou: nada a fazer');
gold.c1 = '#3f8f2e'; gold.c2 = '#3f8f2e';        // o store altera o objeto no lugar
r = m.set(zones, '#4c7a31');
ok(r.cor && r.flor.length === 0, 'trocar cor: assa sem refazer a flora', r);
m.step(Infinity);
ok(at(m, v, 2, 1).join() === '63,143,46,255', 'cor nova assada', at(m, v, 2, 1));
gold.n = 'Pradaria';
r = m.set(zones, '#4c7a31');
ok(!r.cor && !r.flor.length, 'trocar nome: nada', r);
gold.p = [[-6, 1]];
r = m.set(zones, '#4c7a31');
ok(r.cor && r.flor.length === 2 && r.flor[0][2] > 8 && r.flor[1][0] < -12, 'mover: retângulo antigo e novo', r.flor);
m.step(Infinity);
ok(at(m, v, 7, 1)[3] === 0 && at(m, v, -6, 1)[3] === 255, 'o lugar antigo é limpo', [at(m, v, 7, 1), at(m, v, -6, 1)]);
gold.k = 0.5; m.set(zones, '#4c7a31'); m.step(Infinity);
ok(Math.abs(at(m, v, -6, 1)[3] - 128) <= 1, 'força 50%', at(m, v, -6, 1));
gold.off = true; r = m.set(zones, '#4c7a31'); m.step(Infinity);
ok(at(m, v, -6, 1)[3] === 0 && r.flor.length === 1, 'zona desligada some', r);
r = m.set({}, '#4c7a31'); m.step(Infinity);
ok(m.zones.length === 0 && m.data.every((b, i) => (i % 4 !== 3 || b === 0)), 'zona removida');

// ordem, 2ª cor e flores
const two = {
  za: { o: 1, s: 'circle', p: [[0, 0]], r: 6, f: 0, c1: '#ff0000', c2: '#0000ff', m: 1, sc: 3, fl: { mode: 'mono', sp: ['poppy'], cols: ['#d9241a'], dens: 2 } },
  zb: { o: 2, s: 'circle', p: [[0, 0]], r: 2, f: 0, c1: '#00ff00', c2: '#00ff00', m: 0 },
};
m.set(two, '#4c7a31'); m.step(Infinity);
ok(at(m, v, 0, 0).join() === '0,255,0,255', 'ordem: a de cima vence', at(m, v, 0, 0));
const tons = new Set();
for (let x = 2.6; x < 5.5; x += 0.5) for (let y = -3; y < 3; y += 0.5) tons.add(at(m, v, x, y).slice(0, 3).join());
ok(tons.size > 3, 'manchas com a 2ª cor', tons.size);
ok(m.flowerAt(4, 0)?.mode === 'mono' && m.flowerAt(4, 0).sp[0] === 'poppy' && m.flowerAt(9, 0) === null, 'flores da zona');
ok(m.flowerAt(0, 0) === null, 'zona de cima sem flores manda seguir o mapa');
two.zb.fl = { mode: 'none' };
m.set(two, '#4c7a31');
ok(m.flowerAt(0, 0)?.mode === 'none', 'sem flores', m.flowerAt(0, 0));
two.zb.fl = { mode: 'auto' };
m.set(two, '#4c7a31');
ok(m.flowerAt(0, 0) === null, 'mode auto = regra do mapa');
two.za.k = 0.2; m.set(two, '#4c7a31');
ok(m.flowerAt(4, 0)?.mode === 'mono', 'a força da cor não tira as flores');
m.set({ zs: { s: 'all', c1: '#112233', fl: { mode: 'mix' } } }, '#4c7a31');
ok(m.flowerAt(0, 0)?.mode === 'mix', 'mapa inteiro');
two.za.f = 4; two.za.k = 1; delete two.zb; m.set(two, '#4c7a31');
let inside = 0;
for (let i = 0; i < 400; i++) { const a = i / 400 * Math.PI * 2; if (m.flowerAt(6 * Math.cos(a), 6 * Math.sin(a))) inside++; }
ok(inside > 100 && inside < 300, 'borda suave das flores: sorteio ~50% em cima da borda', inside);

const many = {};
for (let i = 0; i < 30; i++) many['z' + String(i).padStart(3, '0')] = { o: i, s: 'circle', p: [[0, 0]], r: 3 };
m.set(many, '#4c7a31');
ok(m.zones.length === 24, 'no máximo 24 zonas', m.zones.length);

// ---------------------------------------------------------------- custo: 24 zonas em terreno de 200 m, step(1.5) por quadro
const big = view(200);
const cost = (nome, list, ms = 1.5) => {
  const zm = new Z.ZoneMap(big);
  const t0 = performance.now();
  zm.set(list, '#4c7a31');
  const setMs = performance.now() - t0, times = [];
  let more = true;
  while (more) { const a = performance.now(); more = zm.step(ms); times.push(performance.now() - a); }
  times.sort((a, b) => a - b);
  const r2 = x => +x.toFixed(2);
  return out.medidas[nome] = { setMs: r2(setMs), quadros: times.length, p50: r2(times[times.length >> 1]), p99: r2(times[Math.floor(times.length * 0.99)]), pior: r2(times[times.length - 1]), totalMs: Math.round(times.reduce((a, b) => a + b, 0)) };
};
const rnd = (i, k) => ((Math.sin(i * 91.7 + k * 13.3) * 43758.5453) % 1 + 1) % 1;
const tipico = {}, pesado = {};
for (let i = 0; i < 24; i++) {
  const x = rnd(i, 1) * 160 - 80, z = rnd(i, 2) * 160 - 80;
  const s = ['circle', 'rect', 'poly', 'stroke'][i % 4];
  tipico['z' + i] = { o: i, s, p: s === 'poly' ? Array.from({ length: 8 }, (_, k) => [x + 12 * Math.cos(k / 8 * 6.283), z + 12 * Math.sin(k / 8 * 6.283)]) : s === 'stroke' ? Array.from({ length: 20 }, (_, k) => [x + k * 1.5, z + Math.sin(k) * 3]) : [[x, z]], r: s === 'stroke' ? 3 : 14, w: 26, d: 18, a: 30, f: 3, c1: '#b9963a', c2: '#8f8a35', fl: null };
  pesado['z' + i] = { o: i, s: 'stroke', p: Array.from({ length: 200 }, (_, k) => [-95 + k * 0.95, -90 + i * 7.5 + Math.sin(k * 0.3) * 12]), r: 20, f: 6, c1: '#b9963a', c2: '#8f8a35' };
}
pesado.z0 = { o: 0, s: 'all', c1: '#3f8f2e', c2: '#5fae3a' };
const a = cost('tipico24', tipico), b = cost('pesado24', pesado);
ok(a.p99 <= 1.5 && b.p99 <= 1.5, 'assar 24 zonas em 200 m: p99 ≤ 1,5 ms por quadro', { a, b });

done();
