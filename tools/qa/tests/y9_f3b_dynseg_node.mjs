// V9 (3.2f, P0) — colisão com o que se move (engine/physics.js near): veículo e porta de metrô mudam de lugar sem refazer a lista de
// segmentos. SegGrid e TokenPhysics reais, sem navegador.
// Uso (em tools/qa): node tests/y9_f3b_dynseg_node.mjs [raiz]   (raiz = árvore a testar; para o antigo, uma cópia do 126c3ed fora do repo)
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../../..'));
const { TokenPhysics } = await import(pathToFileURL(path.join(root, 'public/js/engine/physics.js')).href);

const checks = [];
const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); console.log(ok ? 'ok  ' : 'FAIL', n, d === undefined ? '' : JSON.stringify(d)); };

const seg = (ax, az, bx, bz, extra = {}) => ({ a: [ax, az], b: [bx, bz], bottom: 0, top: 1.5, move: true, ...extra });
/** Caixa de 4 segmentos como a de vehicles/manager.js, movida NO LUGAR (mesmos objetos). */
function car(x, z, hx = 1, hz = 2) {
  const s = [0, 1, 2, 3].map(() => seg(0, 0, 0, 0, { vehicle: true }));
  const place = (cx, cz) => {
    const P = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
    s.forEach((g, k) => { g.a[0] = cx + P[k][0]; g.a[1] = cz + P[k][1]; g.b[0] = cx + P[(k + 1) % 4][0]; g.b[1] = cz + P[(k + 1) % 4][1]; });
  };
  place(x, z);
  return { segs: s, place };
}
const scenes = { segments: [], viewsOf: () => [] };
const store = { scene: { bounds: { minX: -500, minZ: -500, size: 1000 }, physics: {} } };
const ph = new TokenPhysics(scenes, store);
const tok = { id: 't', kind: 'token', collider: { radius: 0.25, height: 1.7 } };
/** Anda em +x de x0 até x1 (z fixo) em passos de 0,2 m; devolve onde parou. */
function walk(x0, x1, z = 0) {
  let p = [x0, 0, z];
  while (p[0] < x1 - 1e-9) {
    const r = ph.constrain(tok, p, [Math.min(x1, p[0] + 0.2), 0, z]);
    if (r.pos[0] - p[0] < 1e-4) break;
    p = r.pos;
  }
  return +p[0].toFixed(3);
}
// paredes paradas longe (a grade precisa existir e continuar funcionando)
const walls = [];
for (let i = 0; i < 5000; i++) { const x = 100 + (i % 100) * 3, z = 100 + Math.floor(i / 100) * 3; walls.push(seg(x, z, x + 2, z, { top: 3, thickness: 0.2 })); }
walls.push(seg(-10, -6, -10, 6, { top: 3, thickness: 0.2 }));

const c = car(10, 0);
scenes.segments = [...walls, ...c.segs];
const stop = walk(0, 14);
ck('D1 carro parado bloqueia o token (controle)', stop > 8.4 && stop < 8.9, stop);
c.place(30, 0); // o carro andou 20 m; a lista é a MESMA
const moved = walk(20, 34);
ck('D2 depois de o carro andar 20 m, bloqueia no lugar NOVO', moved > 28.4 && moved < 28.9, moved);
ck('D3 o lugar antigo fica livre', walk(0, 14) === 14, walk(0, 14));
c.place(60, 40);
ck('D4 outro lugar, longe das células originais', (() => { const s = walk(50, 64, 40); return s > 58.4 && s < 58.9; })(), walk(50, 64, 40));
ck('D5 parede parada continua bloqueando', walk(-20, 0) < -10.2, walk(-20, 0));

// porta de plataforma (dyn, sem vehicle): muda de lugar e de altura no lugar
const gate = seg(40, -1, 40, 1, { dyn: true, top: 1.2 });
scenes.segments = [...walls, gate];
ck('G1 portão fechado bloqueia', walk(36, 44) < 39.8, walk(36, 44));
gate.a[0] = gate.b[0] = 70;
ck('G2 portão movido bloqueia no lugar novo', walk(66, 74) < 69.8, walk(66, 74));
gate.top = -1;
ck('G3 portão baixado (top alterado no lugar) deixa passar', walk(66, 74) === 74, walk(66, 74));

// segmento sem colisão de movimento e lista própria do 4º parâmetro
const ghost = seg(5, -1, 5, 1, { vehicle: true, move: false });
const c2 = car(10, 0);
scenes.segments = [...walls, ghost, ...c2.segs];
const all = ph.near(10, 0, 3);
ck('N1 segmento com move:false fica de fora', !all.includes(ghost), all.length);
ck('N2 cada segmento do carro vem uma vez só', c2.segs.every(s => all.filter(x => x === s).length === 1), all.length);
const own = [];
const r1 = ph.near(10, 0, 3, own);
const n1 = own.length;
ph.near(-10, 0, 1); // consulta aninhada na lista padrão
ck('N3 a lista própria (4º parâmetro) é devolvida e não é pisada por outra consulta', r1 === own && own.length === n1 && c2.segs.every(s => own.includes(s)), { n1, depois: own.length });
// área travada do mestre (mods/gmAreas.js): troca a lista durante a chamada e devolve depois
const saved = scenes.segments, edge = seg(20, -5, 20, 5, { top: 99 });
scenes.segments = saved.concat([edge]);
c2.place(16, 0);
const viaArea = walk(12, 24);
ck('A1 lista trocada (área travada): o carro movido também vale', viaArea > 14.4 && viaArea < 14.9, viaArea);
scenes.segments = saved;

// borda do mapa: quem viaja no vagão não é puxado (P0.5)
store.scene = { bounds: { minX: -15, minZ: -15, size: 30 }, physics: {} };
const out = [40, 7, 0];
ck('R1 token com `ride` não é preso à borda do mapa', ph.edge({ ...tok, ride: { line: 'l' } }, [39, 7, 0], out) === out, ph.edge({ ...tok, ride: { line: 'l' } }, [39, 7, 0], out));
ck('R2 sem `ride` a borda continua valendo (controle)', ph.edge(tok, [0, 0, 0], [40, 0, 0])[0] < 15, ph.edge(tok, [0, 0, 0], [40, 0, 0]));

// custo: 160 segmentos móveis (40 carros) + 5.000 paredes
store.scene = { bounds: { minX: -500, minZ: -500, size: 1000 }, physics: {} };
const fleet = Array.from({ length: 40 }, (_, i) => car(120 + i * 7, 120));
scenes.segments = [...walls, ...fleet.flatMap(f => f.segs)];
const buf = [];
ph.near(150, 150, 1, buf);
const t0 = performance.now();
const N = 100000;
for (let i = 0; i < N; i++) ph.near(120 + (i % 280), 120 + (i % 90), 0.6, buf);
const us = (performance.now() - t0) * 1000 / N;
ck('C1 custo por consulta (160 móveis + 5.000 paredes) < 10 µs', us < 10, +us.toFixed(3));

const failed = checks.filter(x => !x.ok).map(x => x.n);
console.log(JSON.stringify({ pass: !failed.length, total: checks.length, failed }));
process.exit(failed.length ? 1 : 0);
