// V7 (pacote V4, bloco 1) — Tóquio vivo: becos estreitos (yokochō) entre os prédios de uma mesma quadra.
// Cada beco é uma lacuna entre dois retângulos construídos (mesmo bloco) com 1,3–6 m de largura: letreiros verticais
// nas duas paredes que dão para o beco, chōchin pendurados, fios cruzando o céu, uma estátua ou gato de pedra e, às
// vezes, um santuário pequeno escondido (torii + lanternas de pedra). Também põe poças na rua e semáforos nas esquinas.
// Tudo com primitivas que já existem (sem geometria nova por quadro) e com um teto por mapa (desempenho).
import { r3, overlap, makeRng } from '../engine/generators.js';
import { cityItem as item } from './city.js';
import { createEntity } from '../shared/entities.js';

// palavras curtas (2–3 caracteres) e cores vivas, parecidas com as de Shinjuku/Shibuya
const ALLEY_WORDS = ['酒場', '食堂', '喫茶', '寿司', '電器', '薬局', '書店', '古着', '焼鳥', '雀荘'];
const ALLEY_COLORS = ['#ff2fb0', '#2bffb8', '#ffd23f', '#0a84ff', '#ff3b30', '#b6ff00', '#bf5af2'];
const ALLEY_FACE = { E: Math.PI / 2, W: -Math.PI / 2, N: Math.PI, S: 0 };

/** Pares de prédios do mesmo bloco separados por um beco (largura 1,3–6 m, comprimento ≥ 5 m). */
function alleyPairs(built) {
  const out = [];
  for (let i = 0; i < built.length; i++) for (let j = i + 1; j < built.length; j++) {
    const a = built[i], b = built[j];
    if (!a.rect || !b.rect || a.blk !== b.blk) continue;
    const A = a.rect, B = b.rect;
    // lacuna em X (A à esquerda de B, ou o contrário) e sobreposição em Z
    const zl = Math.max(A.z0, B.z0), zh = Math.min(A.z1, B.z1);
    if (zh - zl >= 5) {
      const g1 = B.x0 - A.x1, g2 = A.x0 - B.x1;
      if (g1 >= 1.3 && g1 <= 6) out.push({ axis: 'x', L: A, R: B, gap: g1, c: [(A.x1 + B.x0) / 2, (zl + zh) / 2], len: zh - zl, a, b });
      else if (g2 >= 1.3 && g2 <= 6) out.push({ axis: 'x', L: B, R: A, gap: g2, c: [(B.x1 + A.x0) / 2, (zl + zh) / 2], len: zh - zl, a: b, b: a });
    }
    // lacuna em Z
    const xl = Math.max(A.x0, B.x0), xh = Math.min(A.x1, B.x1);
    if (xh - xl >= 5) {
      const g1 = B.z0 - A.z1, g2 = A.z0 - B.z1;
      if (g1 >= 1.3 && g1 <= 6) out.push({ axis: 'z', L: A, R: B, gap: g1, c: [(xl + xh) / 2, (A.z1 + B.z0) / 2], len: xh - xl, a, b });
      else if (g2 >= 1.3 && g2 <= 6) out.push({ axis: 'z', L: B, R: A, gap: g2, c: [(xl + xh) / 2, (B.z1 + A.z0) / 2], len: xh - xl, a: b, b: a });
    }
  }
  return out;
}

/**
 * Becos e extras de rua de Tóquio. ctx: o contexto do gerador (ents, R, built, segs, occ); put(ctx, id, x, y, z, rot, o, pad).
 * O teto de becos depende do tamanho (ctx.si: 0 pequeno, 1 médio, 2 grande).
 */
export function tokyoAlleys(ctx, put) {
  const { ents, R, built, si = 1 } = ctx;
  const rr = R; // mesma semente do mapa
  const cap = [6, 12, 20][si] ?? 12;
  const pairs = alleyPairs(built);
  let n = 0, shrines = 0;
  for (const P of rr.shuffle(pairs)) {
    if (n >= cap) break;
    if (rr.chance(0.25)) continue; // nem todo beco é decorado
    n++;
    const alongZ = P.axis === 'x';            // a parede fica em X; o beco corre em Z
    const [cx, cz] = P.c;
    const baseY = Math.max(P.a.baseY || 0, P.b.baseY || 0);
    // letreiros verticais nas duas paredes que dão para o beco (duas alturas quando o prédio é alto)
    const colors = rr.shuffle(ALLEY_COLORS);
    for (const [wall, side] of [[P.L, 'R'], [P.R, 'L']]) {
      const x = alongZ ? (side === 'R' ? wall.x1 + 0.14 : wall.x0 - 0.14) : cx;
      const z = alongZ ? cz : (side === 'R' ? wall.z1 + 0.14 : wall.z0 - 0.14);
      const rot = alongZ ? (side === 'R' ? ALLEY_FACE.E : ALLEY_FACE.W) : (side === 'R' ? ALLEY_FACE.S : ALLEY_FACE.N);
      const spread = Math.min(P.len * 0.3, 2.2);
      const k = P.len > 9 && rr.chance(0.5) ? 2 : 1;
      for (let q = 0; q < k; q++) {
        const off = k === 1 ? rr.range(-spread / 2, spread / 2) : (q ? spread * 0.5 : -spread * 0.5);
        const sx = alongZ ? x : cx + off, sz = alongZ ? cz + off : z;
        const text = rr.pick(ALLEY_WORDS);
        item(ents, 'jp-sign', sx, baseY, sz, rot, { params: { text, color: colors[(n + q) % colors.length], y: 3.1 + (k === 2 ? 0.4 * q : 0) } });
      }
    }
    // chōchin suspensos no meio do beco e fios cruzando de parede a parede
    const nL = P.len > 8 ? 2 : 1;
    for (let q = 0; q < nL; q++) {
      const off = nL === 1 ? 0 : (q ? 1.4 : -1.4);
      const lx = alongZ ? cx : cx, lz = alongZ ? cz + off : cz;
      // V7 (V4, 3): sem chōchin em cima de outro (a lanterna da fachada do izakaya/lámen já pode estar ali)
      if (ents.some(e => e.primitive === 'pack:chochin' && Math.abs(e.position[0] - lx) < 0.6 && Math.abs(e.position[2] - lz) < 0.6)) continue;
      item(ents, 'chochin', lx, baseY, lz, 0, { params: { text: rr.pick(['酒', '灯', '祭', '麺']), y: 2.7 } });
    }
    if (alongZ) item(ents, 'power-wires', P.L.x1, 0.06, cz, Math.PI / 2, { params: { l: r3(P.gap), sag: 0.25, n: 2, y: 6.6 } });
    else item(ents, 'power-wires', cx, 0.06, P.L.z1, 0, { params: { l: r3(P.gap), sag: 0.25, n: 2, y: 6.6 } });
    // gato ou estátua de pedra na entrada do beco (no chão, junto de uma parede)
    if (rr.chance(0.5)) {
      const ox = alongZ ? cx : cx + P.len * 0.3 * (rr.chance(0.5) ? 1 : -1);
      const oz = alongZ ? cz + P.len * 0.3 * (rr.chance(0.5) ? 1 : -1) : cz;
      put(ctx, rr.chance(0.6) ? 'cat-jp' : rr.pick(['tanuki-stone', 'kitsune-stone']), ox, baseY, oz, rr.range(0, 6.28), { params: { seed: rr.int(0, 3) } }, 0.05);
    }
    // santuário escondido: raro, em becos compridos (duas lanternas de pedra e um torii pequeno)
    if (P.len >= 7 && shrines < 2 && rr.chance(0.18)) {
      shrines++;
      // torii atravessando o beco (o vão segue o caminho) e duas lanternas de pedra à frente e atrás
      const w = Math.min(2.2, Math.max(1.4, P.gap + 0.3));
      put(ctx, 'torii', cx, baseY, cz, alongZ ? 0 : Math.PI / 2, { collider: 'markers', params: { w: r3(w), h: 2.5 } }, 0.05);
      for (const s of [-1, 1]) {
        const lx = alongZ ? cx + s * 1.1 : cx, lz = alongZ ? cz : cz + s * 1.1;
        put(ctx, 'stone-lantern', lx, baseY, lz, 0, {}, 0.05);
      }
    }
  }
  return n;
}

/** Poças (reflexo) em duas ou três faixas de rua e semáforos em alguns cruzamentos. */
export function tokyoRoadExtras(ctx, put) {
  const { ents, R, segs } = ctx;
  const roads = segs.filter(s => !s.river);
  let puddles = 0;
  for (const s of R.shuffle(roads)) {
    if (puddles >= 3) break;
    if (!R.chance(0.35)) continue;
    const u = R.range(0.25, 0.75), along = s.a + (s.b - s.a) * u;
    const x = s.axis === 'x' ? along : s.c + R.range(-s.w * 0.25, s.w * 0.25);
    const z = s.axis === 'x' ? s.c + R.range(-s.w * 0.25, s.w * 0.25) : along;
    if (put(ctx, 'puddle', x, 0.04, z, 0, { params: { s: r3(R.range(1.6, 2.6)) } }, 0.05)) puddles++;
  }
  return puddles;
}

/** Semáforo numa esquina de alguns cruzamentos (no lugar da estátua de canto, quando ela não coube). */
export function tokyoTrafficLights(ctx, put) {
  const { R, segs } = ctx;
  const xs = segs.filter(s => s.axis === 'x' && !s.river), zs = segs.filter(s => s.axis === 'z');
  let n = 0;
  for (const a of xs) for (const b of zs) {
    if (b.c < a.a - 0.1 || b.c > a.b + 0.1 || a.c < b.a - 0.1 || a.c > b.b + 0.1) continue;
    if (n >= 6 || !R.chance(0.4)) continue;
    const x = b.c + (b.w / 2 + 1.0), z = a.c - (a.w / 2 + 1.0);
    if (put(ctx, 'traffic-light', x, 0.06, z, Math.PI / 4 * 3, {}, 0.1)) n++;
  }
  return n;
}

/**
 * V8 (Tóquio vivo, passo 3): corvos nos fios dos postes, tampas de bueiro com vapor, santuário de beira de rua,
 * fileira de pachinko na frente de um arcade (com jogadores sentados) e um trem parado ao lado da estação.
 * Tudo com peças fundidas já existentes ou novas de assetsAsia.js; teto por tamanho de mapa (ctx.si).
 * facadeAt(p, u, off) e FACE vêm de themeCity.js. Devolve a contagem de cada coisa (para o teste).
 */
export function tokyoLife(ctx, put, facadeAt, FACE) {
  const { ents, R, segs, built, F } = ctx;
  const si = ctx.si ?? 1;
  const st = { crows: 0, manholes: 0, shrines: 0, pachinko: 0, players: 0, trains: 0 };
  // ponto livre de prédios (com folga de 0,6 m): gente nova não nasce dentro de loja
  const free = (x, z) => !built.some(q => q.rect && x > q.rect.x0 - 0.6 && x < q.rect.x1 + 0.6 && z > q.rect.z0 - 0.6 && z < q.rect.z1 + 0.6);
  // corvos: em cima da travessa dos postes (cada grupo de 3 a 5 pássaros é uma malha)
  const crowCap = [2, 4, 5][si] ?? 4;
  for (const e of R.shuffle(ents.filter(q => q.primitive === 'pack:utility-pole' && q.position))) {
    if (st.crows >= crowCap) break;
    if (!R.chance(0.35)) continue;
    item(ents, 'crows', e.position[0] + 0.2, 8.5, e.position[2], 0, { params: { n: R.int(3, 5) } });
    st.crows++;
  }
  // tampas de bueiro com vapor (emissor de fumaça leve; o teto é baixo porque o emissor pesa)
  const manCap = [1, 2, 2][si] ?? 2;
  for (let t = 0; st.manholes < manCap && t < 40; t++) {
    const s = R.pick(segs.filter(q => !q.river)); if (!s) break;
    const along = s.a + (s.b - s.a) * R.range(0.3, 0.7), off = R.range(-s.w * 0.2, s.w * 0.2);
    const x = s.axis === 'x' ? along : s.c + off, z = s.axis === 'x' ? s.c + off : along;
    if (!put(ctx, 'manhole', x, 0.02, z, 0, {}, 0.05)) continue;
    ents.push(createEntity('emitter', { name: 'Vapor do bueiro', effect: 'smoke', position: [r3(x), 0.1, r3(z)], size: [0.7, 2.2, 0.7], intensity: 0.3, color: '#c8c8d2', level: 0 }));
    st.manholes++;
  }
  // santuário de beira de rua (hokora) no passeio, entre os prédios
  const shrCap = [1, 2, 2][si] ?? 2;
  const shrinePos = [];
  for (let t = 0; st.shrines < shrCap && t < 60; t++) {
    const s = R.pick(segs.filter(q => q.axis === 'x' && !q.river)); if (!s) break;
    const sd = R.chance(0.5) ? 1 : -1, x = R.range(s.a + 8, s.b - 8), z = s.c + sd * (s.w / 2 + 2.6);
    if (put(ctx, 'hokora', x, 0.06, z, sd > 0 ? Math.PI : 0, {}, 0.1)) { st.shrines++; shrinePos.push({ x, z, sd }); }
  }
  // V8 (passo 4): gente parada no santuário — um idoso rezando e um turista de câmera, em frente ao hokora
  for (const sh of shrinePos.slice(0, 2)) {
    const zf = sh.z - sh.sd * 1.5;
    if (!free(sh.x - 0.5, zf) || !free(sh.x + 0.5, zf)) continue;
    if (F.add(sh.x - 0.55, 0.06, zf, { role: 'citizen', age: 'elder', facing: Math.PI / 2 + (sh.sd > 0 ? Math.PI : 0), name: `${F.first(true)} (idosa)` })) st.people = (st.people || 0) + 1;
    if (F.add(sh.x + 0.55, 0.06, zf, { role: 'tourist', facing: sh.sd > 0 ? Math.PI : 0 })) st.people = (st.people || 0) + 1;
  }
  // V8 (passo 4): harajuku parados na esquina de um cruzamento e um entregador junto da calçada (uma pessoa por esquina)
  for (const role of ['harajuku', 'delivery']) {
    for (let t = 0; t < 30; t++) {
      const s = R.pick(segs.filter(q => !q.river)); if (!s) break;
      const u = R.range(0.1, 0.9), along = s.a + (s.b - s.a) * u, side = R.chance(0.5) ? 1 : -1;
      const off = s.w / 2 + 1.0;
      const x = s.axis === 'x' ? along : s.c + side * off, z = s.axis === 'x' ? s.c + side * off : along;
      if (!free(x, z)) continue;
      if (F.add(x, 0.06, z, { role, facing: R.range(-Math.PI, Math.PI) })) st.people = (st.people || 0) + 1;
      break;
    }
  }
  // V8 (B, item 3): estudantes voltando da escola em duplas pela calçada e uma idosa com sacola (uma por quadra, poucos)
  for (let t = 0, nS = 0; nS < 2 && t < 40; t++) {
    const s = R.pick(segs.filter(q => !q.river && q.axis === 'x')); if (!s) break;
    const along = s.a + (s.b - s.a) * R.range(0.15, 0.85), side = R.chance(0.5) ? 1 : -1, x = along, z = s.c + side * (s.w / 2 + 1.1);
    if (!free(x, z) || !free(x + 0.5, z)) continue;
    if (F.add(x, 0.06, z, { role: 'student', name: 'Estudante ' + R.pick(['Haruto', 'Sakura', 'Yui', 'Riku']), facing: side > 0 ? Math.PI : 0 })) st.people = (st.people || 0) + 1;
    if (F.add(x + 0.5, 0.06, z + side * 0.2, { role: 'student', name: 'Estudante ' + R.pick(['Mei', 'Kaito', 'Aoi']), facing: side > 0 ? Math.PI : 0 })) st.people = (st.people || 0) + 1;
    nS++;
  }
  for (let t = 0, done = false; !done && t < 30; t++) {
    const s = R.pick(segs.filter(q => !q.river)); if (!s) break;
    const along = s.a + (s.b - s.a) * R.range(0.2, 0.8), side = R.chance(0.5) ? 1 : -1, x = s.axis === 'x' ? along : s.c + side * (s.w / 2 + 1.1), z = s.axis === 'x' ? s.c + side * (s.w / 2 + 1.1) : along;
    if (!free(x, z)) continue;
    if (F.add(x, 0.06, z, { role: 'citizen', age: 'elder', name: F.first(true) + ' (idosa, sacola)', facing: R.range(-Math.PI, Math.PI) })) st.people = (st.people || 0) + 1;
    done = true;
  }
  // V8 (B2) — stream próprio por layout (RZ, RD): o sorteio de R dos itens acima fica igual ao da base
  const sig = segs.reduce((h, q) => (h * 31 + Math.round(q.c * 10 + q.a)) | 0, 7);
  const RZ = makeRng(`izakaya-${sig}`), RD = makeRng(`cao-${sig}`);
  // V8 (B2, item 3): izakaya de rua — balcão na calçada, cozinheiro do lado de dentro, três banquetas do lado da rua
  // (dois clientes sentados bebendo e conversando), lanternas na própria malha do balcão. Ocupação pelas caixas de ctx.occ.
  const izCap = [1, 1, 2][si] ?? 1;
  for (let t = 0, nI = 0; nI < izCap && t < 60; t++) {
    const s = RZ.pick(segs.filter(q => q.axis === 'x' && !q.river)); if (!s) break;
    const x = s.a + (s.b - s.a) * RZ.range(0.25, 0.75), sd = RZ.chance(0.5) ? 1 : -1, z = s.c + sd * (s.w / 2 + 1.9);
    const box = { x0: x - 1.4, x1: x + 1.4, z0: z - 0.6, z1: z + 0.6 }; // só a bancada: as banquetas (1,15 m) ficam de fora
    if (!free(x, z) || ctx.occ.some(q => overlap(box, q))) continue;
    ctx.occ.push(box);
    item(ents, 'izakaya-bar', x, 0.06, z, sd > 0 ? Math.PI : 0, {}); // as lanternas vêm na própria malha do balcão
    F.add(x, 0.06, z + sd * 0.95, { role: 'cook', name: `${F.first(false)} (izakaya)`, show: true, facing: sd > 0 ? -Math.PI / 2 : Math.PI / 2 });
    const seated = [];
    for (const dx of [-0.6, 0.6]) { // um par de clientes: os dois sentados e conversando (menos desenhos que três)
      const st = put(ctx, 'stool', x + dx, 0.06, z - sd * 1.15, sd > 0 ? 0 : Math.PI, {}, 0.1);
      if (st && RZ.chance(0.9)) { const tk = F.sit(st, { role: 'customer', name: `${F.first(RZ.chance(0.5))} (bebendo)` }); if (tk) seated.push(tk); }
    }
    if (seated.length >= 2) F.talk(seated.slice(0, 2));
    nI++;
  }
  // V8 (B2, item 4): idoso passeando com um cachorro na calçada — parado, com a guia ao alcance (sem colisor no cachorro)
  for (let t = 0, nD = 0; nD < 1 && t < 40; t++) {
    const s = RD.pick(segs.filter(q => q.axis === 'x' && !q.river)); if (!s) break;
    const x = s.a + (s.b - s.a) * RD.range(0.2, 0.8), side = RD.chance(0.5) ? 1 : -1, z = s.c + side * (s.w / 2 + 1.1);
    if (!free(x, z) || !free(x + 0.85, z)) continue;
    const f = RD.chance(0.5) ? 0 : Math.PI; // anda ao longo da rua
    if (F.add(x, 0.06, z, { role: 'citizen', age: 'elder', facing: f, name: `${F.first(true)} (idoso, cachorro)` })) st.people = (st.people || 0) + 1;
    item(ents, 'dog-jp', x + Math.cos(f) * 0.85, 0.06, z, Math.PI / 2 - f, { params: { seed: RD.int(0, 2) } });
    nD++;
  }
  // pachinko: fileira de 6 máquinas no passeio, na frente de um arcade; jogadores sentados em banquetas do lado de fora
  // V8 (passo 4): o prédio de pachinko (jp-pachinko, com letreiro e salão próprios) ou o fliperama (jp-arcade)
  const pachCap = [1, 2, 3][si] ?? 2;
  for (const p of built) {
    if (st.pachinko >= pachCap) break;
    if ((p.it.kind !== 'jp-pachinko' && p.it.kind !== 'jp-arcade') || !p.rect) continue;
    const face = FACE[p.side], alongX = p.side === 'S' || p.side === 'N';
    const [px, pz] = facadeAt(p, 0.5, 1.6);
    if (!put(ctx, 'pachinko-row', px, p.baseY, pz, face, { params: { n: 6, c: '#e8e4dc', glow: '#ff4fd8' } }, 0.1)) continue;
    st.pachinko++;
    const [ox, oz] = facadeAt(p, 0.5, 2.7); // banquetas do lado de fora, viradas para as telas
    for (const t of [-1.8, 0, 1.8]) {
      const sx = alongX ? ox + t : ox, sz = alongX ? oz : oz + t;
      const stool = put(ctx, 'stool', sx, p.baseY, sz, face + Math.PI, {}, 0.1);
      if (stool && R.chance(0.7)) { const tk = F.sit(stool, { role: 'customer', name: `${F.first(R.chance(0.5))} (jogador)` }); if (tk) st.players++; }
    }
  }
  // estação: pátio com plataforma, guarda-corpo, trilho e um trem que anda de um lado ao outro (ver stationYard)
  for (const p of built) {
    if (st.trains >= 1) break;
    if (p.it.kind !== 'jp-station' || !p.rect) continue;
    const y = stationYard(p, ctx);
    if (!y) { st.yardMiss = (st.yardMiss || 0) + 1; continue; }
    st.trains++;
    st.yard = y.side;
    const rot = y.horiz ? 0 : Math.PI / 2;
    const at = s => [y.wx + y.ox * s, y.wz + y.oz * s];
    const [px, pz] = at(1.25), [gx, gz] = at(2.6), [tx, tz] = at(4.0);
    item(ents, 'platform-jp', px, p.baseY, pz, rot, { params: { l: y.len, w: 2.5 } });
    item(ents, 'guard-jp', gx, p.baseY, gz, rot, { params: { l: y.len } });
    item(ents, 'track-jp', tx, p.baseY, tz, rot, { params: { l: y.len } });
    const L = Math.min(12, y.len - 4), amp = Math.max(0, y.hl - L / 2 - 0.5);
    item(ents, 'train-jp', tx, p.baseY, tz, rot, { params: { l: L, amp: r3(amp) } });
    ctx.occ.push({ x0: y.x0, x1: y.x1, z0: y.z0, z1: y.z1 });
    // gente esperando na plataforma (de frente para a linha)
    const face = Math.atan2(y.oz, y.ox);
    for (const role of ['salaryman', 'salaryman', 'tourist']) {
      const s = R.range(-y.hl + 2.5, y.hl - 2.5), [wx, wz] = at(1.0);
      const x = y.horiz ? wx + s : wx, z = y.horiz ? wz : wz + s;
      if (F && F.add(x, p.baseY, z, { role, facing: face })) st.waiting = (st.waiting || 0) + 1;
    }
  }
  return st;
}

/**
 * Pátio da estação (V8, passo 4): faixa de 6,6 m encostada numa parede da estação (a de trás, ou uma lateral), dentro
 * do bloco e fora dos prédios e da rua. Dentro: plataforma (0–2,5 m da parede), guarda-corpo (2,6 m), trilho (3–5 m) e
 * o trem (2,7–5,3 m). Devolve a geometria (wx/wz = centro da parede, ox/oz = direção para fora, hl = meia-largura,
 * horiz) ou null se nenhuma das três faixas couber.
 */
export function stationYard(p, ctx) {
  const r = p.rect, I = p.blk?.inner;
  if (!I) return null;
  const DEP = 6.6, OUT = { S: [0, 1], N: [0, -1], E: [1, 0], W: [-1, 0] }, OPP = { S: 'N', N: 'S', E: 'W', W: 'E' };
  const cands = [OPP[p.side], ...(p.side === 'S' || p.side === 'N' ? ['E', 'W'] : ['S', 'N'])];
  const used = (p.blk.used || []).filter(u => u !== r);
  for (const side of cands) {
    const [ox, oz] = OUT[side], horiz = side === 'S' || side === 'N';
    let cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    const hl = (horiz ? r.x1 - r.x0 : r.z1 - r.z0) / 2 + 2;
    // a faixa só precisa encostar na parede: desliza ao longo dela para caber dentro do bloco
    if (horiz) { if (I.x1 - I.x0 < 2 * hl) continue; cx = Math.min(Math.max(cx, I.x0 + hl), I.x1 - hl); }
    else { if (I.z1 - I.z0 < 2 * hl) continue; cz = Math.min(Math.max(cz, I.z0 + hl), I.z1 - hl); }
    // parede e faixa (x0..x1, z0..z1)
    const wx = side === 'E' ? r.x1 : side === 'W' ? r.x0 : cx, wz = side === 'S' ? r.z1 : side === 'N' ? r.z0 : cz;
    const e0 = 0, e1 = DEP;
    const b = horiz
      ? { x0: cx - hl, x1: cx + hl, z0: side === 'S' ? r.z1 + e0 : r.z0 - e1, z1: side === 'S' ? r.z1 + e1 : r.z0 - e0 }
      : { x0: side === 'E' ? r.x1 + e0 : r.x0 - e1, x1: side === 'E' ? r.x1 + e1 : r.x0 - e0, z0: cz - hl, z1: cz + hl };
    if (b.x0 < I.x0 - 1e-6 || b.x1 > I.x1 + 1e-6 || b.z0 < I.z0 - 1e-6 || b.z1 > I.z1 + 1e-6) continue;
    const g = { x0: b.x0 - 0.2, x1: b.x1 + 0.2, z0: b.z0 - 0.2, z1: b.z1 + 0.2 };
    if (used.some(u => overlap(g, u))) continue;
    // caixas de objetos do próprio prédio (encostados na parede de trás) não vetam o pátio
    const own = q => q.x0 > r.x0 - 1.2 && q.x1 < r.x1 + 1.2 && q.z0 > r.z0 - 1.2 && q.z1 < r.z1 + 1.2;
    if (ctx.occ.some(q => overlap(g, q) && !own(q))) continue;
    if (ctx.built.some(q => q !== p && q.rect && overlap(g, q.rect))) continue;
    return { side, horiz, wx, wz, ox, oz, hl, len: r3(2 * hl), x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1 };
  }
  return null;
}

// V8 (B, item 4): objetos pequenos sem colisor de Tóquio (sacos de lixo, fios entre postes) viram UM conjunto
// fundido por célula de 40 m (pack:jp-set). Corta o número de entidades e de malhas (desenhos) da cidade. Não muda
// posição nem aparência; desligável por globalThis.__jpNoMerge (teste A/B). Entidades com grupo, escala ou inclinação ficam.
const JP_FUSE = new Set(['trash-bags', 'power-wires']); // gatos ficam de fora: têm colisor de caixa (bloqueio de passagem)
export function mergeTokyoProps(ents, cell = 40) {
  if (globalThis.__jpNoMerge) return ents;
  const out = [], cells = new Map();
  for (const e of ents) {
    const id = String(e.primitive || '').replace(/^pack:/, '');
    const ok = e.kind === 'prop' && JP_FUSE.has(id) && !e.groupId && Array.isArray(e.position)
      && (e.scale ? e.scale.every(v => v === 1) : true) && !(e.rotation?.[0]) && !(e.rotation?.[2]);
    if (!ok) { out.push(e); continue; }
    const kx = Math.floor(e.position[0] / cell), kz = Math.floor(e.position[2] / cell), k = kx + ',' + kz;
    if (!cells.has(k)) cells.set(k, { kx, kz, items: [] });
    const p = e.params || {};
    cells.get(k).items.push([id, r3(e.position[0] - (kx + 0.5) * cell), r3(e.position[1]), r3(e.position[2] - (kz + 0.5) * cell), r3(e.rotation?.[1] || 0), p]);
  }
  for (const c of cells.values()) {
    const ox = (c.kx + 0.5) * cell, oz = (c.kz + 0.5) * cell;
    out.push(createEntity('prop', { name: 'Conjunto de Tóquio', primitive: 'pack:jp-set', params: { items: c.items }, position: [r3(ox), 0, r3(oz)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', noCompanions: true }));
  }
  return out;
}

// V8 (P10): placas de rua com nome japonês (kanji + romaji) nas esquinas dos cruzamentos de Tóquio. Reaproveita a peça
// 'street-sign' (poste + 2 placas cruzadas, texto no atlas de canvas de streetFurniture.js: 1 textura por ~24 nomes, em cache),
// então não cria material, textura nem programa novo. Nomes inventados e plausíveis: bairro + sufixo (通り dōri; avenida = 大通り ōdōri).
const JP_PLACES = [['新宿', 'Shinjuku'], ['渋谷', 'Shibuya'], ['浅草', 'Asakusa'], ['上野', 'Ueno'], ['銀座', 'Ginza'], ['原宿', 'Harajuku'], ['秋葉原', 'Akihabara'],
  ['池袋', 'Ikebukuro'], ['下北沢', 'Shimokitazawa'], ['高円寺', 'Kōenji'], ['中野', 'Nakano'], ['谷中', 'Yanaka'], ['三軒茶屋', 'Sangenjaya'], ['恵比寿', 'Ebisu'],
  ['六本木', 'Roppongi'], ['桜', 'Sakura'], ['朝日', 'Asahi'], ['青葉', 'Aoba'], ['月見', 'Tsukimi'], ['松原', 'Matsubara'], ['鶴見', 'Tsurumi'], ['梅ヶ丘', 'Umegaoka'],
  ['神田', 'Kanda'], ['目黒', 'Meguro'], ['代官山', 'Daikanyama'], ['吉祥寺', 'Kichijōji'], ['荻窪', 'Ogikubo'], ['千駄木', 'Sendagi']];

/**
 * Placas de rua de Tóquio: um poste com duas placas (rua em X e rua em Z, "新宿通り Shinjuku-dōri") num canto da calçada de
 * alguns cruzamentos. Usa RNG próprio (o sorteio do resto do mapa não muda) e a ocupação ctx.occ (via put). Devolve a lista
 * das placas postas ({ x, z, a, b, cx, cz }) para o teste. Teto por tamanho de mapa (ctx.si).
 */
export function tokyoStreetSigns(ctx, put) {
  const { segs, built, blocks = [] } = ctx;
  const si = ctx.si ?? 1, cap = [4, 8, 12][si] ?? 8;
  const roads = segs.filter(s => !s.river);
  const sig = segs.reduce((h, q) => (h * 31 + Math.round(q.c * 10 + q.a)) | 0, 11);
  const RS = makeRng(`jp-placas-${sig}`);
  const places = RS.shuffle(JP_PLACES.slice());
  // um nome por rua (eixo + posição); avenida (larga) = ōdōri
  const names = new Map();
  const nameOf = s => {
    const k = s.axis + Math.round(s.c * 2);
    if (!names.has(k)) {
      const [kj, rj] = places.length ? places.shift() : JP_PLACES[names.size % JP_PLACES.length];
      names.set(k, s.w >= 9 ? `${kj}大通り ${rj}-ōdōri` : `${kj}通り ${rj}-dōri`);
    }
    return names.get(k);
  };
  // só em calçada de quadra (os cantos de fora da malha de quadras, na borda do mapa, são terreno solto) e fora de prédios (folga de 0,5 m)
  const onBlock = (x, z) => blocks.some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
  const free = (x, z) => onBlock(x, z) && !built.some(q => q.rect && x > q.rect.x0 - 0.5 && x < q.rect.x1 + 0.5 && z > q.rect.z0 - 0.5 && z < q.rect.z1 + 0.5);
  const xs = roads.filter(s => s.axis === 'x'), zs = roads.filter(s => s.axis === 'z');
  const cross = [];
  for (const a of xs) for (const b of zs) {
    if (b.c < a.a - 0.1 || b.c > a.b + 0.1 || a.c < b.a - 0.1 || a.c > b.b + 0.1) continue;
    cross.push({ a, b });
  }
  const out = [];
  for (const { a, b } of RS.shuffle(cross)) {
    if (out.length >= cap) break;
    const A = nameOf(a), B = nameOf(b);
    for (const [sx, sz] of RS.shuffle([[1, 1], [-1, 1], [1, -1], [-1, -1]])) {
      const x = b.c + sx * (b.w / 2 + 1.0), z = a.c + sz * (a.w / 2 + 1.0);
      if (!free(x, z)) continue;
      if (!put(ctx, 'street-sign', x, 0.06, z, 0, { name: 'Placa de rua', params: { a: A, b: B } }, 0.1)) continue;
      out.push({ x: r3(x), z: r3(z), a: A, b: B, cx: r3(b.c), cz: r3(a.c) });
      break;
    }
  }
  return out;
}
