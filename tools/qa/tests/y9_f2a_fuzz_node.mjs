// V9 (2.1e) — Node, sem navegador: a colisão do token (engine/physics.js → shared/geometry.js sweepCapsule/resolveCircle) deixa
// atravessar parede? Passeio aleatório em salas de teste (cantos em L e T, ângulo agudo, porta fechada fina, vão estreito, caixa
// encostada na parede) com passos de 1/60 s até 0,1 s (teto do motor) correndo, e arrastos longos (mestre/jogador arrastando o
// mouse). Conta: (1) passos cuja linha de/até CRUZA o eixo de um segmento que bloqueia; (2) posições finais DENTRO da espessura
// de uma parede ou dentro de uma caixa; (3) passagens por vão mais estreito que o corpo (2 × raio); (4) saídas da sala fechada.
// (5) passos que terminam com o corpo sobreposto a uma parede (> 1 cm) partindo de posição livre.
// Cruzar o eixo a menos de 0,3 m de uma ponta/quina não conta como 'cruzou' (contornar); 'fugiu' conta a 1ª saída de cada passeio.
// Uso: node tests/y9_f2a_fuzz_node.mjs [N=semente]   → imprime JSON e PASS/FAIL (sai 1 se falhar). PROTO=1: com o protótipo da correção.
const root = new URL('../../../public/js/', import.meta.url);
// PROTO=1: o mesmo engine/physics.js, mas com o sweepCapsule do protótipo (tests/y9_f2a_proto_sweep.js) no lugar do de shared/geometry.js
let TokenPhysics;
if (process.env.PROTO === '1') {
  const fs = await import('node:fs'), os = await import('node:os'), path = await import('node:path');
  const here = new URL('.', import.meta.url);
  let src = fs.readFileSync(new URL('engine/physics.js', root), 'utf8');
  src = src.replace("import { sweepCapsule, resolveCircle } from '../shared/geometry.js';", `import { resolveCircle } from '${new URL('shared/geometry.js', root).href}';\nimport { sweepCapsule } from '${new URL('y9_f2a_proto_sweep.js', here).href}';`)
    .replace("from '../shared/segGrid.js'", `from '${new URL('shared/segGrid.js', root).href}'`);
  const tmp = path.join(os.tmpdir(), 'y9_f2a_physics_proto.mjs');
  fs.writeFileSync(tmp, src);
  ({ TokenPhysics } = await import(new URL('file:///' + tmp.replace(/\\/g, '/')).href + '?' + Date.now()));
} else ({ TokenPhysics } = await import(new URL('engine/physics.js', root)));
const G = await import(new URL('shared/geometry.js', root));

let seed = Number(process.argv[2] || 7) >>> 0;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

const W = (ax, az, bx, bz, th = 0.2, extra = {}) => ({ id: 'w' + Math.random().toString(36).slice(2, 7), a: [ax, az], b: [bx, bz], bottom: 0, top: 3, thickness: th, move: true, vision: true, ...extra });
const BOX = (cx, cz, hw, hd, rot = 0, top = 1.9) => G.rectSegments(cx, cz, hw, hd, rot, { id: 'p' + Math.random().toString(36).slice(2, 7), bottom: 0, top, move: true, box: [cx, cz, hw, hd, rot] });

// salas: cada uma com a lista de segmentos e "vãos proibidos" (linhas por onde o corpo NÃO cabe)
const ROOMS = {
  sala_L_T: { segs: [W(-6, -6, 6, -6), W(6, -6, 6, 6), W(6, 6, -6, 6), W(-6, 6, -6, -6), W(0, -6, 0, -1), W(0, -1, 4, -1), W(-6, 2, -2, 2)], gaps: [] },
  vao_30cm: { segs: [W(-6, -6, 6, -6), W(6, -6, 6, 6), W(6, 6, -6, 6), W(-6, 6, -6, -6), W(0, -6, 0, -0.15), W(0, 0.15, 0, 6)], gaps: [[0, -0.15, 0, 0.15]] },
  agudo_20: { segs: [W(-6, -6, 6, -6), W(6, -6, 6, 6), W(6, 6, -6, 6), W(-6, 6, -6, -6), W(-4, 0, 5, 1.6), W(-4, 0, 5, -1.6)], gaps: [] },
  porta_fechada: { segs: [W(-6, -6, 6, -6), W(6, -6, 6, 6), W(6, 6, -6, 6), W(-6, 6, -6, -6), W(-6, 0, -0.5, 0), W(0.5, 0, 6, 0), W(-0.5, 0, 0.5, 0, 0.08, { door: true })], gaps: [] },
  caixa_na_parede: { segs: [W(-6, -6, 6, -6), W(6, -6, 6, 6), W(6, 6, -6, 6), W(-6, 6, -6, -6), ...BOX(-2, -5.25, 0.4, 0.4), ...BOX(2.5, 1, 0.6, 0.3, 0.6), ...BOX(3.2, 1.75, 0.6, 0.3, 0.6)], gaps: [[-1.6, -5.9, -1.6, -5.65]] },
  parede_grossa: { segs: [W(-6, -6, 6, -6, 0.6), W(6, -6, 6, 6, 0.6), W(6, 6, -6, 6, 0.6), W(-6, 6, -6, -6, 0.6), W(-6, 0, 6, 0, 0.6)], gaps: [] },
};

const tok = { kind: 'token', id: 't1', collider: { radius: 0.25, height: 1.7 } };
const insideBox = (x, z, b) => { const [cx, cz, hw, hd, rot] = b, c = Math.cos(rot), s = Math.sin(rot), dx = x - cx, dz = z - cz; const lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) < hw - 1e-3 && Math.abs(lz) < hd - 1e-3; };

function run(name, room, mode) {
  const scenes = { segments: room.segs, surfaceHeightAt: () => 0 };
  const P = new TokenPhysics(scenes, { scene: {} });
  const boxes = [...new Map(room.segs.filter(s => s.box).map(s => [s.id, s.box])).values()];
  const st = { passos: 0, cruzou: 0, fugiu: 0, dentro: 0, vao: 0, sobreposto: 0, exemplos: [] };
  // corpo sobreposto a parede (> 1 cm além do raio) depois do passo, partindo de posição sem sobreposição
  // distância do centro à CAIXA real da parede (eixo a–b × espessura), não à cápsula de pontas redondas
  const boxDist = (x, z, s) => { const L = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]), ux = (s.b[0] - s.a[0]) / L, uz = (s.b[1] - s.a[1]) / L; const pu = (x - s.a[0]) * ux + (z - s.a[1]) * uz, ph = -(x - s.a[0]) * uz + (z - s.a[1]) * ux; const qx = Math.abs(pu - L / 2) - L / 2, qy = Math.abs(ph) - (s.thickness || 0) / 2; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0); };
  const overl = q => room.segs.some(s => (s.thickness || 0) > 0 && boxDist(q[0], q[2], s) < 0.25 - 0.01);
  // "atravessou o MEIO da parede": a linha entre dois passos cruza o eixo a ≥ 0,3 m de QUALQUER ponta de segmento (contornar ponta/quina não conta)
  const ends = room.segs.flatMap(s => [s.a, s.b]);
  const realCross = (s, p, r) => {
    if (!G.segmentsIntersect(p[0], p[2], r[0], r[2], s.a[0], s.a[1], s.b[0], s.b[1])) return false;
    const dx = r[0] - p[0], dz = r[2] - p[2], sx = s.b[0] - s.a[0], sz = s.b[1] - s.a[1], den = dx * sz - dz * sx;
    const t = ((s.a[0] - p[0]) * sz - (s.a[1] - p[2]) * sx) / den, cx = p[0] + dx * t, cz = p[2] + dz * t;
    return ends.every(e => Math.hypot(e[0] - cx, e[1] - cz) >= 0.3);
  };
  const DT = [1 / 60, 1 / 30, 0.1];
  for (let k = 0; k < 120; k++) {
    // ponto inicial livre
    let p;
    for (let tries = 0; tries < 200; tries++) {
      const x = -5.5 + rnd() * 11, z = -5.5 + rnd() * 11;
      if (room.segs.some(s => G.distPointSegment(x, z, s.a[0], s.a[1], s.b[0], s.b[1]).d < 0.4 + (s.thickness || 0) / 2) || boxes.some(b => insideBox(x, z, b))) continue;
      p = [x, 0, z]; break;
    }
    if (!p) continue;
    let ang = rnd() * Math.PI * 2, fora = false;
    for (let i = 0; i < 400; i++) {
      if (i % 15 === 0) ang += (rnd() - 0.5) * 2.4;
      const step = mode === 'andar' ? 5.76 * DT[Math.floor(rnd() * 3)] : 0.5 + rnd() * 3.5; // arrasto: 0,5 a 4 m por evento
      const to = [p[0] + Math.cos(ang) * step, 0, p[2] + Math.sin(ang) * step];
      const r = P.constrain(tok, p, to).pos;
      st.passos++;
      if (!fora && (Math.abs(r[0]) > 5.95 || Math.abs(r[2]) > 5.95)) { fora = true; st.fugiu++; if (st.exemplos.length < 4) st.exemplos.push({ tipo: 'fugiu', de: p.map(n => +n.toFixed(3)), ate: r.map(n => +n.toFixed(3)) }); }
      for (const s of room.segs) {
        if (realCross(s, p, r)) { st.cruzou++; if (st.exemplos.length < 4) st.exemplos.push({ tipo: 'cruzou', de: p.map(n => +n.toFixed(3)), ate: r.map(n => +n.toFixed(3)), seg: [s.a, s.b], th: s.thickness ?? 0 }); break; }
      }
      for (const g of room.gaps) if (G.segmentsIntersect(p[0], p[2], r[0], r[2], g[0], g[1], g[2], g[3])) { st.vao++; if (st.exemplos.length < 4) st.exemplos.push({ tipo: 'vao', de: p.map(n => +n.toFixed(3)), ate: r.map(n => +n.toFixed(3)) }); }
      const inWall = room.segs.some(s => (s.thickness || 0) > 0 && G.distPointSegment(r[0], r[2], s.a[0], s.a[1], s.b[0], s.b[1]).d < (s.thickness / 2) - 1e-3);
      if (inWall || boxes.some(b => insideBox(r[0], r[2], b))) { st.dentro++; if (st.exemplos.length < 4) st.exemplos.push({ tipo: 'dentro', em: r.map(n => +n.toFixed(3)) }); }
      if (!overl(p) && overl(r)) { st.sobreposto++; if (st.exemplos.length < 4) st.exemplos.push({ tipo: 'sobreposto', de: p.map(n => +n.toFixed(3)), ate: r.map(n => +n.toFixed(3)) }); }
      p = r;
    }
  }
  return st;
}

const out = {};
let bad = 0;
for (const [name, room] of Object.entries(ROOMS)) for (const mode of ['andar', 'arrastar']) {
  const r = run(name, room, mode);
  out[name + '/' + mode] = r;
  if (r.cruzou || r.fugiu || r.dentro || r.vao || r.sobreposto) bad++;
}
// mobilidade (só informativo, para comparar com PROTO=1): passar por um vão de porta aberta de 1,0 m e de 0,8 m andando reto
// com o centro desalinhado de -0,4 a +0,4 m; e o avanço médio (andado ÷ pedido) no passeio da sala_L_T
const mob = {};
for (const gapW of [1.0, 0.8]) {
  const h = gapW / 2, segs = [W(-6, 0, -h, 0), W(h, 0, 6, 0)];
  const P = new TokenPhysics({ segments: segs }, { scene: {} });
  let ok = 0, n = 0;
  for (let x0 = -0.437; x0 <= 0.44; x0 += 0.046) {
    let p = [x0, 0, -2];
    for (let i = 0; i < 240; i++) { const to = [p[0], 0, p[2] + 5.76 / 60]; p = P.constrain(tok, p, to).pos; }
    n++; if (p[2] > 1) ok++;
  }
  mob['porta_' + gapW + 'm'] = `${ok}/${n}`;
}
{
  const room = ROOMS.sala_L_T, P = new TokenPhysics({ segments: room.segs }, { scene: {} });
  let want = 0, got = 0, t0 = performance.now(), calls = 0;
  let p = [-3, 0, -3], ang = 0.3;
  for (let i = 0; i < 20000; i++) { if (i % 15 === 0) ang += (rnd() - 0.5) * 2.4; const st = 5.76 / 30, to = [p[0] + Math.cos(ang) * st, 0, p[2] + Math.sin(ang) * st]; const r = P.constrain(tok, p, to).pos; calls++; want += st; got += Math.hypot(r[0] - p[0], r[2] - p[2]); p = r; }
  mob.avancoMedio = +(got / want).toFixed(3); mob.usPorChamada = +((performance.now() - t0) * 1000 / calls).toFixed(2);
}
out.mobilidade = mob;
// caso mínimo determinístico: token parado no canto de uma sala (L de duas paredes de 20 cm), corre na diagonal para o canto com o
// passo do teto do motor (0,1 s × 5,76 m/s = 0,576 m): sai da sala pela quina (o teste estrito de cruzamento ignora a ponta comum)
{
  const segs = [W(-6, -6, 6, -6), W(-6, 6, -6, -6)];
  const P = new TokenPhysics({ segments: segs }, { scene: {} });
  const rest = -6 + 0.25 + 0.1, k = 0.576 / Math.SQRT2;
  const r = P.constrain(tok, [rest, 0, rest], [rest - k, 0, rest - k]).pos;
  out.quina45 = { de: [rest, rest], ate: [+r[0].toFixed(3), +r[2].toFixed(3)], saiu: r[0] < -6 || r[2] < -6 };
  if (out.quina45.saiu) bad++;
}
console.log(JSON.stringify(out, null, 1));
console.log(bad ? `FAIL (${bad} combinações com travessia)` : 'PASS');
process.exit(bad ? 1 : 0);
