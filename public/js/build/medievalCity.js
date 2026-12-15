// V8 (D3b, 5.3) — CIDADE MEDIEVAL MONUMENTAL: parâmetros, relevo de 3 níveis, predefinições de luz e os distritos novos.
// O gerador continua sendo build/medieval.js (tipo 'medieval-city'); este módulo só traz as peças da versão monumental.
// Chave de segurança para A/B (lida na hora de gerar, sem recarregar): globalThis.__legacyMedCity = true → gerador antigo.
// Sem three.js (dados puros; roda também em Node). As malhas ficam em build/cityAssets.js (pack:city-*).
import { createEntity } from '../shared/entities.js';

export const monOn = () => !globalThis.__legacyMedCity;
const SI = { small: 0, medium: 1, large: 2 };
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lin = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const ease = (a, b, x) => { const t = lin(a, b, x); return t * 0.6 + sstep(0, 1, t) * 0.4; }; // quase linear: rampas sem pico de inclinação
const r3 = v => Math.round(v * 1000) / 1000;

/** Raio inscrito da muralha na versão monumental (a cidade precisa de espaço para 3 níveis + praça de 40 × 50 m). */
export const monRadius = size => [88, 104, 124][SI[size] ?? 1];

/** Dimensões da praça do mercado (m): x = ao longo da muralha, z = em direção ao centro. */
export const plazaDims = size => [[34, 30], [50, 40], [50, 40]][SI[size] ?? 1];

/**
 * Relevo de 3 níveis. Níveis (m): Cidadela HC (+20/+24/+28), Cidade Alta YU = HC − 4 (terraço de NO), Cidade Baixa HL (+5/+6/+6),
 * Porto 0 (margem do rio, a leste). Perfil em d∞ (distância "quadrada" ao centro, como o castelo): plano até `pad` (castelo + anel
 * de rua), rampa de ~0,5 de inclinação até a cidade baixa; no setor noroeste há um terraço plano (cidade alta) no meio da rampa.
 * → { macro(x, z), HC, YU, HL, pad, ramp, terraceEnd, theta }
 */
export function makeMacro(size, ri, ch) {
  const si = SI[size] ?? 1;
  const HC = [20, 24, 28][si], HL = [5, 6, 6][si], YU = HC - 4;
  const pad = ch + 8;                       // castelo + anel de rua em volta ficam na plataforma da cidadela
  const run = (HC - HL) / 0.62, runU = (YU - HL) / 0.62; // inclinação média da encosta ≈ 0,62 (32°): avenidas viram rampas pelo caminho suavizado
  const T = [24, 28, 32][si];               // largura do terraço da cidade alta
  const e1 = pad + 6, e2 = e1 + T;          // terraço entre e1 e e2 (no setor noroeste)
  const th = Math.atan2(-1, -1);            // direção do terraço (noroeste: x−, z−)
  const prof = (d, w) => {
    // sem terraço: rampa direta; com terraço: degrau até YU, plano, rampa até HL
    const a = HL + (HC - HL) * (1 - ease(pad, pad + run, d));
    const b = d <= e1 ? HC - (HC - YU) * ease(pad, e1, d) : d <= e2 ? YU : HL + (YU - HL) * (1 - ease(e2, e2 + runU, d));
    return a + (b - a) * w;
  };
  const macro = (x, z) => {
    const d2 = Math.hypot(x, z), d = Math.pow(Math.pow(Math.abs(x), 6) + Math.pow(Math.abs(z), 6), 1 / 6); // quase quadrado (o castelo é quadrado): a inclinação não dispara nas diagonais
    const w = sstep(-0.2, 0.7, (x * Math.cos(th) + z * Math.sin(th)) / (d2 || 1));
    // a cidade baixa desce para o rio (leste) e some fora da muralha (o porto fica a 0 m)
    const east = 1 - 0.8 * sstep(0.3 * ri, ri, x);
    const lowerK = (1 - sstep(ri - 6, ri + 14, d2)) * east;
    const base = HL * lowerK;
    const hill = prof(d, w);
    return base + (hill - HL) * (1 - sstep(ri * 0.88, ri * 1.05, d2)) * 1; // a colina nunca passa da muralha
  };
  return { macro, HC, YU, HL, pad, run, runU, e1, e2, theta: th };
}

/** Amplitude do ruído (m) sob o relevo de níveis (pequena: a forma geral vem do `macro`). */
export const MON_AMP = { plain: 0, soft: 0.7, hills: 1.4 };

/** Predefinições de luz: 'day' = Golden Hour (sol a 24°, 3200 K, céu #6e8bb5); 'night' = noite #0f192b com luzes de 2200 K. */
export function envPreset(preset) {
  if (preset === 'night') {
    return { vista: 'hills', sky: true, skyPreset: 'night', timeOfDay: 23, ambient: 0.9, skyColor: '#0f192b', fog: { enabled: true, color: '#0f192b', density: 0.006, height: 4, falloff: 0.5, noise: 0.3 } };
  }
  return { vista: 'hills', sky: true, skyPreset: 'day', timeOfDay: 12, sunElevationMax: 24, sunKelvin: 3200, skyColor: '#6e8bb5', ambient: 1, fog: { enabled: true, color: '#b9c6d6', density: 0.004, height: 3, falloff: 0.5, noise: 0.3 } };
}


// ======================================================================================================== distritos
// Cada função recebe X = contexto montado em medieval.js (genMedievalCity): { o, R, si, ents, ops, P, rel, mac, ri, ch, rc, rm, N, half, color,
// plaza, gates, roads, used, it(id, x, y, z, rot, opts), light, tree, obb, insideWall, hitsRoad, isFree, Builder, uid, makeRng }.
// Nada aqui usa three.js; as malhas vêm de build/cityAssets.js / cityBuildings.js / cityPort.js (pack:city-*).

/** Porto (leste, fora da muralha): cota da terra (PL), leito do rio, largura do rio, afastamento do eixo do rio, comprimento do cais. */
export const PORT = { PL: 0.9, bed: -1.0, width: 20, off: 40 };
export const portLen = size => [40, 66, 72][SI[size] ?? 1];
const PI = Math.PI;

/** Caixa alinhada aos eixos que cobre a caixa orientada o2 { cx, cz, hw, hd, ry }. */
export function obbAabb(o2) {
  const c = Math.cos(o2.ry), s = Math.sin(o2.ry), xs = [], zs = [];
  for (const [x, z] of [[-o2.hw, -o2.hd], [o2.hw, -o2.hd], [o2.hw, o2.hd], [-o2.hw, o2.hd]]) { xs.push(o2.cx + x * c + z * s); zs.push(o2.cz - x * s + z * c); }
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}
/** Caixa de o2 no referencial girado do relevo (mesma convenção de fitMedievalRelief). */
const localBox = (o2, m = 0) => { const c = Math.cos(o2.ry), s = Math.sin(o2.ry), lx = o2.cx * c - o2.cz * s, lz = o2.cx * s + o2.cz * c; return { x0: lx - o2.hw - m, x1: lx + o2.hw + m, z0: lz - o2.hd - m, z1: lz + o2.hd + m }; };
/** Desnível do chão sob a caixa orientada o2 (m): decide se cabe um prédio sem aterro grande. */
export const slopeOf = (rel, o2, m = 0.8) => { // 3 × 3 amostras (rel.at pesa com muitos platôs): suficiente para decidir se o lote é plano
  const b = localBox(o2, m), c = Math.cos(o2.ry), s = Math.sin(o2.ry);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const lx = b.x0 + (b.x1 - b.x0) * i / 2, lz = b.z0 + (b.z1 - b.z0) * j / 2, y = rel.at(lx * c + lz * s, -lx * s + lz * c); if (y < lo) lo = y; if (y > hi) hi = y; }
  return hi - lo;
};
/** Platô sólido sob uma peça solta (as peças pack:city-* não têm grupo, então fitMedievalRelief não cria o platô delas). → altura do platô */
export function padFor(rel, o2, margin = 0.8) {
  const inner = localBox(o2, 0), box = localBox(o2, margin), pr = rel.probe(box, o2.ry);
  rel.addPad(box, r3(pr.mean), Math.max(2.5, (pr.hi - pr.lo) * 1.2), true, o2.ry, inner);
  return r3(pr.mean);
}
const locOf = (cx, cz, th) => { const c = Math.cos(th), s = Math.sin(th); return (lx, lz) => [r3(cx + lx * c + lz * s), r3(cz - lx * s + lz * c)]; };

/** Praça do mercado monumental: Salão de Comércio com arcada, campanário, pelourinho e placas de orientação. */
export function monPlaza(X) {
  const { ents, it, plaza, si, P, R, used, obb, rel } = X;
  const hx = -17.7, hz = [-12.5, -16.5, -16.5][si], cx = [11, 19, 19][si], cz = [-11, -16, -16][si]; // o salão fica a oeste da avenida (que corta a praça no eixo x = 0)
  const hall = obb(plaza.x + hx, plaza.z + hz, 24.6, 11.6, 0), camp = obb(plaza.x + cx, plaza.z + cz, 6.2, 6.2, 0), pil = obb(plaza.x + plaza.w / 2 - 8, plaza.z + 6.5, 3.4, 3.4, 0.4);
  padFor(rel, hall, 1.0); padFor(rel, camp, 0.6); padFor(rel, pil, 0.6);
  it('city-tradehall', plaza.x + hx, 0, plaza.z + hz, 0, { name: 'Salão de Comércio', params: { w: 24, d: 11, seed: 7 }, collider: 'none' });
  it('city-campanile', plaza.x + cx, 0, plaza.z + cz, 0, { name: 'Torre do sino', params: { w: 5.2, h: [24, 28, 30][si] } });
  it('city-pillory', plaza.x + plaza.w / 2 - 8, 0, plaza.z + 6.5, 0.4, { name: 'Pelourinho' });
  used.push(hall, camp);
  // pregoeiro junto ao pelourinho e um par de burgueses diante do salão
  const crier = P.add(plaza.x + plaza.w / 2 - 8, 0, plaza.z + 9.5, { role: 'herald', name: 'Pregoeiro da cidade', show: true, facing: PI, force: true });
  const a = P.add(plaza.x + hx - 4, 0, plaza.z + hz + 8.5, { role: 'noble', dress: 'noble', name: 'Mercador da Liga' }), b = P.add(plaza.x + hx - 2.6, 0, plaza.z + hz + 8.9, { role: 'citizen', name: 'Tabelião' });
  P.talk([a, b], 'pleasant'); if (crier) crier.disposition = 'friendly';
  return { hall: true, rows: 0 };
}

/** Fileiras de casas geminadas (3–4 andares, peça pack:city-rowhouse) ao longo das ruas; paredes-meias, cada uma num platô próprio. */
export function monRows(X, want) {
  const { R, ents, it, roads, used, obb, rel, insideWall, hitsRoad, isFree } = X;
  let n = 0, rows = 0;
  const rej = {}, cand = [];
  for (const rd of R.shuffle(roads.slice())) for (const sd of [1, -1]) cand.push([rd, sd]);
  for (let pass = 0; pass < 3; pass++) for (const [rd, sd] of cand) {
    if (n >= want) break;
    for (let i = 1; i < rd.pts.length && n < want; i++) {
      const a = rd.pts[i - 1], b = rd.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 8) continue;
      const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, nx = -uz * sd, nz = ux * sd, th = Math.atan2(-nx, -nz);
      let t = R.range(0.5, 4 + pass * 2.5), run = 0;
      while (t < l - 6 && n < want) {
        if (run >= 7) { run = 0; t += 5.5; continue; } // viela entre dois quarteirões
        const W = R.pick([5.6, 6.5, 7.2, 7.8, 8.4]), D = R.pick([8, 8.5, 9, 9.5]), F = R.pick([3, 3, 4, 4, 3]);
        const off = rd.half + 0.9 + D / 2, px = a[0] + ux * (t + W / 2), pz = a[1] + uz * (t + W / 2);
        const o2 = obb(px + nx * off, pz + nz * off, W, D, th);
        const why = t + W > l - 1 ? 'end' : !insideWall(o2, 3.5) ? 'wall' : hitsRoad(o2, 0.25) ? 'road' : !isFree(o2, 0) ? 'used' : slopeOf(rel, o2, 0.3) > 2.8 ? 'slope' : null;
        if (why) { rej[why] = (rej[why] || 0) + 1; t += 2.5; run = 0; continue; }
        used.push(o2);
        padFor(rel, o2, 0.3);
        const re = it('city-rowhouse', o2.cx, 0, o2.cz, th, { name: 'Casa geminada', params: { w: W, d: D, floors: F, seed: 1 + R.int(0, 40), tone: R.int(0, 6), jet: R.pick([0.35, 0.5, 0.6]), pulley: R.chance(0.7) } });
        X.rowList.push({ x: o2.cx, z: o2.cz, th, W, D, F, e: re });
        n++; run++; t += W + 0.15;
        if (run === 1) rows++;
      }
    }
  }
  return { houses: n, rows, rej };
}

/** Placas de orientação (setas) nos cruzamentos das ruas principais com os anéis. */
export function monSigns(X) {
  const { R, it, roads, rc, rm, gates } = X;
  let n = 0;
  for (const g of gates) for (const rr of [rc + 5, rm - 4]) {
    const [ox, oz] = [g.out[0], g.out[1]], side = n % 2 ? 1 : -1, px = ox * rr - oz * side * 4.9, pz = oz * rr + ox * side * 4.9;
    it('city-signpost', px, 0, pz, Math.atan2(ox, oz) + R.range(-0.3, 0.3), { name: 'Placa de orientação', params: { n: 3, seed: n + 1, yaw: 0 } });
    n++;
  }
  return n;
}

/** Porto monumental na margem oeste do rio (fora da muralha leste): cais de pedra, píeres, guindastes de roda de pisar, armazéns, barcos e a ponte habitada. */
export function monPort(X, { xr }) {
  const { ents, it, rel, ops, P, R, si, ri, size, outside, obb, used } = X;
  const { PL, width } = PORT, LP = portLen(X.o.size), half = width / 2, front = xr - half;   // front = face do cais (borda da água)
  // chão do porto: platô na cota PL (uma pista de 60 m de largura entre a muralha e o rio) e a margem leste da ponte
  rel.addPad({ x0: ri + 5, x1: front, z0: -LP / 2 - 5, z1: LP / 2 + 5 }, PL, 9, false);
  rel.addPad({ x0: xr + half, x1: xr + half + 12, z0: -12, z1: 12 }, PL, 6, false);
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[r3(ri + 8), -LP / 2 + 2], [r3(ri + 8), LP / 2 - 2]], radius: 3.2, strength: 1 });
  ops.push({ op: 'stroke', layer: 'stone', mode: 'paint', points: [[r3(front - 7), -LP / 2 + 2], [r3(front - 7), LP / 2 - 2]], radius: 6.5, strength: 1 }); // largo do cais
  ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: [[r3(ri + 8), -LP / 2], [r3(ri + 8), LP / 2]], radius: 4.5, strength: 1 });
  ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: [[r3(front - 7), -LP / 2], [r3(front - 7), LP / 2]], radius: 7.5, strength: 1 });
  // cais: trechos de até 38 m, eixo ao longo de Z (rot π/2: o lado da água, +Z local, aponta para +X)
  const nq = Math.ceil(LP / 38), ql = LP / nq;
  for (let k = 0; k < nq; k++) it('city-quay', front - 1.6, PL - 0.75, -LP / 2 + ql * (k + 0.5), PI / 2, { name: 'Cais de pedra', params: { length: r3(ql), depth: 3.2, h: 0.75 }, collider: 'none' });
  // píeres de madeira avançando sobre o rio (ponta para +X), com um barco atracado em cada lado
  const pierZ = [[-0.28, 0.28], [-0.32, 0.3], [-0.4, -0.22, 0.3]][si].map(f => r3(f * LP));   // longe do eixo da estrada (z = 0)
  pierZ.forEach((z, k) => {
    it('city-pier', front - 2 + 4.5, PL - 0.55, z, PI / 2, { name: 'Píer', params: { length: 9, width: 2.6, y: 0.55 }, collider: 'none' });
    for (const sd of [-1, 1]) if (R.chance(0.75)) it('city-boat', front + 5.2, 0.15, z + sd * 3.2, PI / 2, { name: 'Barco mercante', params: { len: R.pick([8, 9, 10]), seed: R.int(1, 99) }, collider: 'none' });
  });
  // barcos no meio do rio (proa para o norte/sul), um ancorado perto da ponte
  for (const [dz, rot] of [[-LP * 0.45, 0], [LP * 0.5, PI]]) it('city-boat', xr + 1.5, 0.15, dz, rot, { name: 'Barco mercante', params: { len: 11, seed: R.int(1, 99) }, collider: 'none' });
  // guindastes de roda de pisar na beira do cais e armazéns de 3 andares de frente para o cais
  const cranes = [-LP * 0.18, LP * 0.18].slice(0, si === 0 ? 1 : 2);
  for (const z of cranes) it('city-crane', front - 4.4, 0, z, PI / 2, { name: 'Guindaste de roda de pisar', params: { h: 9, seed: R.int(1, 9) } });
  const nW = [1, 2, 2][si]; // (cada lado do eixo da estrada)
  for (const sd of [-1, 1]) for (let k = 0; k < nW; k++) {
    const z = sd * (12 + k * 14), w = R.pick([11, 12, 13]), d = R.pick([8.5, 9]);
    const o2 = obb(front - 15, z, w, d, PI / 2);
    padFor(rel, o2, 0.6);
    it('city-warehouse', o2.cx, 0, o2.cz, PI / 2, { name: 'Armazém', params: { w, d, floors: 3, seed: R.int(1, 40) } });
    used.push(o2);
  }
  // sacas, barris e caixas no largo do cais; estivadores, mercadores e guardas do porto
  for (const z of [-LP * 0.35, LP * 0.05, LP * 0.33]) it(R.pick(['barrel-wine', 'crate-wood', 'sack', 'hay-bale']), front - 8.5, 0, z + R.range(-1, 1), R.range(0, 6), {});
  const lanternZ = [-LP * 0.4, LP * 0.4];
  for (const z of lanternZ) { it('brazier', front - 3.5, 0, z, 0, { name: 'Braseiro do cais' }); X.light(front - 3.5, 1.3, z, { name: 'Braseiro do cais', intensity: 3.5, distance: 9, kelvin: 2200 }); }
  for (let k = 0; k < [2, 4, 5][si]; k++) P.add(front - 6 + R.range(-1.5, 1.5), 0, R.range(-LP * 0.4, LP * 0.4), { role: 'dockworker', name: `${P.first(false)} (estivador)`, show: k < 2, fem: false });
  P.add(front - 6, 0, 4.5, { role: 'guard', dress: 'guard', name: 'Guarda do porto', show: true, facing: PI, force: true });
  // nada nasce (árvores, fazenda, acampamento) em cima do porto
  for (let z = -LP / 2 - 6; z <= LP / 2 + 6; z += 12) outside.discs.push({ x: front - 10, z, r: 20 });
  outside.discs.push({ x: xr + 12, z: 0, r: 14 });
  return { front, LP, piers: pierZ.length, cranes: cranes.length, warehouses: nW * 2, quays: nq };
}

/** Ponte de pedra habitada (arcos, quebra-mar nos pilares, lojas nos dois lados) no cruzamento da estrada leste com o rio. */
export function monBridgeEntity(x, z, ang = 0) {
  const L = PORT.width + 14;
  return createEntity('prop', { name: 'Ponte habitada', primitive: 'pack:city-bridge', position: [r3(x), r3(PORT.PL - 0.4), r3(z)], rotation: [0, r3(-ang), 0], params: { L, W: 8.6, seed: 5, shops: true }, collider: 'none', surface: 'stone', locked: true, noCompanions: true });
}

// ---------------------------------------------------------------------------------------------------- cidade alta
/** Medidas da catedral em cruz latina por porte (locais: +Z = fachada, nave ao longo de Z, abside em −Z). */
const cathSpec = si => (si === 0
  ? { W: 11, z0: -9, z1: 10.5, tw: 4.4, th: 27, wh: 11, tx: 8, tz0: -5, tz1: 0.5, ad: 4, aw: 8 }
  : { W: 13, z0: -11, z1: 13, tw: 4.8, th: 31, wh: 12, tx: 11, tz0: -6, tz1: 0.5, ad: 5, aw: 9 });

/**
 * Cidade alta (terraço noroeste): catedral gótica em cruz latina (paredes de pedra de 12 m reais + torres gêmeas, rosácea emissiva,
 * arcobotantes e gárgulas da peça pack:city-cathedral-deco, telhado de cobre oxidado = entidade `roof`) e mansões de pedra aparelhada com jardim.
 */
export function monUpper(X) {
  const { R, ents, it, rel, mac, si, ri, ch, P, obb, used, insideWall, hitsRoad, isFree, Builder, uid, tree } = X;
  const out = { cathedral: null, mansions: 0, gardens: 0 };
  const dir = [Math.cos(mac.theta), Math.sin(mac.theta)];               // direção do terraço (noroeste)
  const side = [-dir[1], dir[0]];
  const pos = (r, u) => [dir[0] * r + side[0] * u, dir[1] * r + side[1] * u];   // r = ao longo da diagonal, u = lateral
  const dOf = (x, z) => Math.pow(Math.pow(Math.abs(x), 6) + Math.pow(Math.abs(z), 6), 1 / 6);
  // ---- catedral
  const S = cathSpec(si), hw = S.W / 2 + S.tx + 0.6, zA = S.z0 - S.ad - 0.5, zB = S.z1 + 0.9, hd = (zB - zA) / 2, zmid = (zA + zB) / 2;
  let best = null;
  for (let r = 54; r <= ri * 0.8; r += 2) for (const u of [0, -3, 3, -6, 6, -9, 9]) {
    const [cx, cz] = pos(r, u), th = Math.atan2(-cx, -cz);                // fachada (+Z local) voltada para o castelo
    const o2 = obb(cx, cz, hw * 2, hd * 2, th);
    if (!insideWall(o2, 8) || hitsRoad(o2, 1.5) || !isFree(o2, 2.5)) continue;
    const sl = slopeOf(rel, o2, 0.8);
    if (!best || sl < best.sl - 1e-6) best = { o2, sl, cx, cz, th };
    if (sl < 0.45) break;
  }
  if (!best || best.sl > 2.4) {
    // P5 (5.4): catedral garantida. 2ª busca, mais larga (começa mais perto do castelo, folgas menores, aceita declive até 3,6 m); o platô do grupo
    // já nasce do `padY` da pegada do telhado (fitMedievalRelief), então o aterro maior não pede código novo.
    let b2 = null;
    for (let r = 46; r <= ri * 0.85; r += 2) for (const u of [0, 3, -3, 6, -6, 9, -9, 12, -12, 15, -15]) {
      const [cx, cz] = pos(r, u), th = Math.atan2(-cx, -cz);
      const o2 = obb(cx, cz, hw * 2, hd * 2, th);
      if (!insideWall(o2, 8) || hitsRoad(o2, 1.2) || !isFree(o2, 2.0)) continue;
      const sl = slopeOf(rel, o2, 0.8);
      if (sl <= 3.6 && (!b2 || sl < b2.sl - 1e-6)) b2 = { o2, sl, cx, cz, th };
    }
    if (b2 && (!best || b2.sl < best.sl)) best = b2;
  }
  if (best && best.sl <= 3.6) {
    const { o2, th } = best, loc = locOf(o2.cx, o2.cz, th);
    const [ox, oz] = loc(0, -zmid);
    const B = new Builder({ groupId: uid('catedral-'), origin: [ox, oz], rotation: th * 180 / PI });
    B.ents = ents;
    const wh = S.wh, W = S.W, tz0 = S.tz0, tz1 = S.tz1;
    const wall = (a, b) => B.wall(a, b, { height: wh, thickness: 1.0, material: 'stone', name: 'Parede da catedral', extra: { indestructible: true } });
    for (const s of [-1, 1]) {
      wall([s * W / 2, S.z0], [s * W / 2, tz0]); wall([s * W / 2, tz1], [s * W / 2, S.z1]);                    // nave (lados)
      wall([s * W / 2, S.z0], [s * S.aw / 2, S.z0]);                                                           // fecho do coro
      wall([s * S.aw / 2, S.z0], [s * S.aw / 2, S.z0 - S.ad]);                                                 // coro (lados)
      wall([s * W / 2, tz0], [s * (W / 2 + S.tx), tz0]); wall([s * W / 2, tz1], [s * (W / 2 + S.tx), tz1]);    // transepto
      wall([s * (W / 2 + S.tx), tz0], [s * (W / 2 + S.tx), tz1]);
    }
    wall([-S.aw / 2, S.z0 - S.ad], [S.aw / 2, S.z0 - S.ad]);                                                   // fundo do coro
    // fachada com 3 portais (porta dupla de carvalho, verga de pedra por cima)
    const ports = [[-3.6, 2.3], [0, 3.4], [3.6, 2.3]];
    let xcur = -W / 2;
    for (const [px, pw] of ports) { if (px - pw / 2 > xcur + 0.05) wall([xcur, S.z1], [px - pw / 2, S.z1]); xcur = px + pw / 2; }
    if (W / 2 > xcur + 0.05) wall([xcur, S.z1], [W / 2, S.z1]);
    for (const [px, pw] of ports) {
      B.door([px - pw / 2, S.z1], [px + pw / 2, S.z1], { height: 3.6, doorType: 'double', name: 'Portal da catedral', state: 'open', extra: { indestructible: true } });
      B.wall([px - pw / 2, S.z1], [px + pw / 2, S.z1], { bottom: 4.3, height: wh - 4.3, thickness: 1.0, material: 'stone', name: 'Verga do portal', extra: { indestructible: true } });
    }
    // peças: torres/fachada/arcobotantes e telhado (entidade roof com pegada → some ao entrar, entra no LOD de interiores)
    B.prop('pack:city-cathedral-deco', 0, 0, 0, 0, { name: 'Catedral: torres e fachada', collider: 'none', surface: 'stone', params: { W, z0: S.z0, z1: S.z1, tw: S.tw, th: S.th, wallH: wh }, extra: { noCompanions: true } });
    const roof = B.prop('pack:city-cathedral-roof', 0, 0, 0, 0, { name: 'Telhado da catedral', collider: 'none', surface: 'tile', level: Math.round(wh / 3), params: { W, z0: S.z0, z1: S.z1, tx: S.tx, tz0, tz1, wallH: wh, apseD: S.ad, apseW: S.aw }, extra: { roof: true, roofHidden: false, noCompanions: true } });
    const pts = [[-hw, zA], [hw, zA], [hw, zB], [-hw, zB]].map(([x, z]) => B.P(x, z));
    roof.footprint = { minX: r3(Math.min(...pts.map(p => p[0]))), maxX: r3(Math.max(...pts.map(p => p[0]))), minZ: r3(Math.min(...pts.map(p => p[1]))), maxZ: r3(Math.max(...pts.map(p => p[1]))), bottom: 0, top: r3(wh + W * 0.5 + 8) };
    // interior: bancos dos dois lados do corredor, altar e candelabros no coro, três luzes de vela (2200 K), padre e fiéis
    const pews = [];
    for (let z = S.z0 + 3.2; z < S.z1 - 4.2; z += 2.3) for (const s of [-1, 1]) { if (Math.abs(z - (tz0 + tz1) / 2) < 3.5) continue; pews.push(B.item('pew', s * 3.4, 0, z, PI, { name: 'Banco de igreja' })); }
    B.item('church-altar', 0, 0, S.z0 - 1.3, 0, { name: 'Altar-mor', params: { style: 'medieval' } });
    for (const s of [-1, 1]) B.item('candelabra', s * 2.3, 0, S.z0 - 1.3, 0, {});
    B.item('pulpit', -W / 2 + 1.2, 0, S.z0 + 5.5, PI / 2, {});
    B.item('baptismal-font', W / 2 - 2.0, 0, S.z1 - 3.0, 0, {});
    for (const [lx, lz] of [[0, S.z0 + 1.0], [0, (tz0 + tz1) / 2], [0, S.z1 - 5.5]]) { const [lX, lZ] = B.P(lx, lz); X.light(lX, 6.5, lZ, { name: 'Luz da catedral', intensity: 6, distance: 16, kelvin: 2200 }); }
    const [px, pz] = B.P(0, S.z0 + 0.4);
    P.add(px, 0, pz, { role: 'priest', dress: 'monk', name: `Bispo ${P.first(false)}`, show: true, fem: false, force: true, facing: th + PI, groupId: B.groupId });
    for (const pw of R.shuffle(pews).slice(0, 4)) P.sit(pw, { role: 'faithful', name: `${P.first(R.chance(0.5))} (fiel)`, groupId: B.groupId });
    used.push(o2);
    out.cathedral = { x: r3(o2.cx), z: r3(o2.cz), rot: r3(th), slope: r3(best.sl), wallH: wh, groupId: B.groupId, size: [r3(hw * 2), r3(hd * 2)] };
    X.cathObb = o2;
    // avenida de granito do canto do anel do castelo até o adro da catedral
    if (X.road) { const [fx, fz] = loc(0, zB + 4.5), r0 = X.rc; X.road([[-r0, -r0], [r3(fx), r3(fz)]], 'main'); }
  }
  // ---- mansões de pedra aparelhada com jardim atrás (para a muralha), no terraço
  const nM = [2, 3, 4][si];
  // P5 (5.3): a emissão virou função (RR = gerador de números: o do laço original é R, o do complemento é RM); as chamadas ao RNG ficam na mesma ordem
  const placeMansion = (cx, cz, W, D, GD, RR) => {
    const th = Math.atan2(-cx, -cz), loc = locOf(cx, cz, th);
    const house = obb(cx, cz, W, D, th), [gx, gz] = loc(0, -(D / 2 + GD / 2)), all = obb(...loc(0, -GD / 2), W + 2, D + GD, th);
    used.push(all);
    padFor(rel, house, 0.8);
    it('city-mansion', cx, 0, cz, th, { name: 'Mansão', params: { w: W, d: D, floors: RR.chance(0.5) ? 3 : 2, seed: RR.int(1, 60) } });
    // jardim: sebes em U, canteiros, árvores frutíferas e chafariz
    const hedge = (lx, lz, len, rot) => { const [X0, Z0] = loc(lx, lz); it('hedge', X0, 0, Z0, th + rot, { params: { length: r3(len) } }); };
    hedge(0, -(D / 2 + GD - 0.4), W, 0); hedge(-(W / 2 + 0.2), -(D / 2 + GD / 2), GD - 1, PI / 2); hedge(W / 2 + 0.2, -(D / 2 + GD / 2), GD - 1, PI / 2);
    for (const [lx, lz] of [[-W * 0.28, -(D / 2 + 2.4)], [W * 0.28, -(D / 2 + 2.4)], [-W * 0.28, -(D / 2 + GD - 0.8)], [W * 0.28, -(D / 2 + GD - 0.8)]]) { const [X0, Z0] = loc(lx, lz); it('flower-bed', X0, 0, Z0, th, { params: { seed: RR.int(0, 3) } }); }
    if (RR.chance(0.6)) it('garden-fountain', gx, 0, gz, th, { name: 'Chafariz do jardim' });
    for (const lx of [-W / 2 + 1.3, W / 2 - 1.3]) { const [X0, Z0] = loc(lx, -(D / 2 + GD - 1.8)); tree(ents, RR, X0, Z0, RR.pick(['oak', 'birch', 'sakura']), { fruit: RR.chance(0.5) ? 'apple' : undefined, h: RR.range(4.5, 6) }); }
    const [nx, nz] = loc(RR.range(-2, 2), D / 2 + 1.6);
    P.add(nx, 0, nz, { role: 'noble', dress: 'noble', name: `${RR.chance(0.5) ? 'Lady' : 'Lorde'} ${P.first(RR.chance(0.5))}`, show: false });
    out.mansions++; out.gardens++;
  };
  for (let k = 0, tries = 0; k < nM && tries < 1200; tries++) {
    const ang = mac.theta + (R.chance(0.5) ? 1 : -1) * R.range(0.12, 0.62), dT = R.range(mac.e1 + 5, mac.e2 + 6), sc = dT / dOf(Math.cos(ang), Math.sin(ang)), cx = Math.cos(ang) * sc, cz = Math.sin(ang) * sc;   // amostra a faixa do terraço (superelipse) no setor noroeste
    if (Math.hypot(cx, cz) < ch + 14) continue;
    const dd = dOf(cx, cz);
    if (dd < mac.e1 + 2 || dd > mac.e2 + 8) continue;
    const W = R.pick([12, 13, 14]), D = R.pick([9.5, 10]), GD = 7, th = Math.atan2(-cx, -cz), loc = locOf(cx, cz, th);
    const all = obb(...loc(0, -GD / 2), W + 2, D + GD, th);
    if (!insideWall(all, 6) || hitsRoad(all, 0.1) || !isFree(all, 1.5) || slopeOf(rel, all, 0.6) > 2.6) continue;
    placeMansion(cx, cz, W, D, GD, R);
    k++;
  }
  // P5 (5.3): complemento determinístico (o sorteio quase nunca atinge o alvo): grade de ângulos (do eixo do terraço para fora) × distâncias, mansão de 11 × 9,5 m
  // com jardim de 5,5 m e RNG próprio (`seed-mansoes`); declive até 3,2 m. Só roda se o laço acima ficou abaixo do alvo.
  if (out.mansions < nM) {
    const RM = X.makeRng(`${X.o.seed}-mansoes`), W = 11, D = 9.5, GD = 5.5;
    const angs = []; for (let i = -33; i <= 33; i++) angs.push(i * 0.03); angs.sort((p, q) => Math.abs(p) - Math.abs(q));
    for (const a of angs) {
      if (out.mansions >= nM) break;
      for (let dT = mac.e1; dT <= mac.e2 + 16 && out.mansions < nM; dT += 1) {
        const ang = mac.theta + a, sc = dT / dOf(Math.cos(ang), Math.sin(ang)), cx = Math.cos(ang) * sc, cz = Math.sin(ang) * sc;
        if (Math.hypot(cx, cz) < ch + 12) continue;
        const th = Math.atan2(-cx, -cz), loc = locOf(cx, cz, th), all = obb(...loc(0, -GD / 2), W + 2, D + GD, th);
        if (!insideWall(all, 6) || hitsRoad(all, 0.1) || !isFree(all, 1.5) || slopeOf(rel, all, 0.6) > 3.2) continue;
        placeMansion(cx, cz, W, D, GD, RM);
        break;
      }
    }
  }
  return out;
}

/** Pomares e sebes em terraços na encosta da colina da cidadela (a inclinação média passa de 0,6: casas não cabem; jardins sim). */
export function monSlope(X) {
  const { R, ents, it, mac, si, ri, obb, used, hitsRoad, isFree, tree } = X;
  const nT = [26, 44, 62][si], nH = [14, 24, 34][si];
  let trees = 0, hedges = 0;
  const dOf = (x, z) => Math.pow(Math.pow(Math.abs(x), 6) + Math.pow(Math.abs(z), 6), 1 / 6);
  for (let k = 0; k < (nT + nH) * 14 && (trees < nT || hedges < nH); k++) {
    const a = R.range(0, 2 * PI), r = R.range(mac.pad + 6, mac.pad + mac.run * 1.1), x = Math.cos(a) * r, z = Math.sin(a) * r, d = dOf(x, z);
    if (d < mac.pad + 3 || d > mac.pad + mac.run - 3 || Math.hypot(x, z) > ri - 12) continue;
    const hedge = hedges < nH && (trees >= nT || R.chance(0.35));
    const ry = Math.atan2(-x, -z), o2 = hedge ? obb(x, z, 6, 0.9, ry) : obb(x, z, 3, 3, 0); // a sebe segue a curva de nível (tangente ao círculo)
    if (hitsRoad(o2, 0.8) || !isFree(o2, 0.6)) continue;
    if (hedge) { it('hedge', x, 0, z, ry, { params: { length: 6 } }); hedges++; }
    else { tree(ents, R, x, z, R.pick(['oak', 'birch', 'sakura']), { fruit: R.chance(0.6) ? 'apple' : undefined, h: R.range(3.6, 5.2) }); trees++; }
    used.push(o2);
  }
  return { trees, hedges };
}

// ---------------------------------------------------------------------------------------------------- portão, cidadela e detalhes
/** Procura um lote junto a uma rua (sorteio com o RNG do gerador); devolve { o2, th } ou null. Já respeita muralha, ruas, outros prédios e o desnível. */
export function findSlot(X, W, D, { tries = 220, tol = 1.3, gap = 1.0, margin = 0.6 } = {}) {
  const { R, roads, obb, insideWall, hitsRoad, isFree, rel } = X;
  for (let k = 0; k < tries; k++) {
    const rd = R.pick(roads), i = R.int(1, rd.pts.length - 1), a = rd.pts[i - 1], b = rd.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < W + 2) continue;
    const ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, sd = R.chance(0.5) ? 1 : -1, nx = -uz * sd, nz = ux * sd, t = R.range(W / 2 + 0.5, l - W / 2 - 0.5), off = rd.half + 0.9 + D / 2;
    const th = Math.atan2(-nx, -nz), o2 = obb(a[0] + ux * t + nx * off, a[1] + uz * t + nz * off, W, D, th);
    if (!insideWall(o2, 6) || hitsRoad(o2, 0.3) || !isFree(o2, gap) || slopeOf(rel, o2, margin) > tol) continue;
    return { o2, th };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------------- adarve (P5, 5.6)
/**
 * Escolhe, antes de qualquer prédio, onde encostar a escada do adarve em cada portão (4 no total): um lanço sem portão com >= 12,7 m, o mais próximo do
 * portão em ângulo, tentando a ponta B (fim) e depois a A (início), com o topo recuado 0,6 .. 3,6 m. Sem RNG. A escada ocupa 11,6 × 2,1 m ao lado de dentro da
 * muralha: entra em `used` (nada nasce sobre ela). Abre o gap da ameia (3 m de cima) e troca o talude do lanço por até 2 pedaços fora da escada.
 * segs = lanços de medieval.js ({ k, sideAng, ux, uz, A, nIn, len, gateSeg, batt, talus }). → spots para monAdarve (depois do relevo).
 */
export function monAdarvePick(X, segs, WT) {
  const { gates, ents, it, used, obb, hitsRoad, isFree } = X;
  const spots = [], usedSeg = new Set(), LEN = 11.6, OFF = WT / 2 + 0.78;
  const angD = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (const g of gates) {
    const cands = segs.map((sg, i) => ({ sg, i, d: angD(sg.sideAng, g.ang) })).filter(c => c.sg.batt && !c.sg.gateSeg && c.sg.len >= 12.7 && !usedSeg.has(c.sg)).sort((p, q) => p.d - q.d || p.i - q.i).map(c => c.sg);
    let placed = false;
    for (const sg of cands) {
      if (placed) break;
      for (const end of ['B', 'A']) {
        if (placed) break;
        for (let kb = 0; kb < 7 && !placed; kb++) {
          const back = 0.6 + kb * 0.5, Lw = sg.len, tHi = end === 'B' ? Lw - back : back + LEN, tLo = tHi - LEN;
          if (tLo < 0.5 || tHi > Lw - 0.5) continue;
          const tc = (tLo + tHi) / 2, o2 = obb(sg.A[0] + sg.ux * tc + sg.nIn[0] * OFF, sg.A[1] + sg.uz * tc + sg.nIn[1] * OFF, 2.1, LEN, Math.atan2(sg.ux, sg.uz));
          if (hitsRoad(o2, 0.3) || !isFree(o2, 0)) continue;
          used.push(o2); usedSeg.add(sg); placed = true;
          // o gap passa 0,5 m do topo da escada para fora: o token encostado na tampa (raio 0,25 + meia espessura do parapeito 0,2) nao pode bater na ponta do parapeito
          const gx = end === 'B' ? [tHi - 3 - Lw / 2, tHi + 0.5 - Lw / 2] : [tLo - 0.5 - Lw / 2, tLo + 3 - Lw / 2];
          sg.batt.params.gap = [r3(gx[0]), r3(gx[1])];
          const rot = sg.talus.rotation[1], mid = [sg.batt.position[0], sg.batt.position[2]];
          ents.splice(ents.indexOf(sg.talus), 1);
          for (const [a, b] of [[0, tLo - 0.3], [tHi + 0.3, Lw]]) {
            if (b - a < 2) continue;
            const tm = (a + b) / 2;
            it('city-talus', sg.A[0] + sg.ux * tm, 0, sg.A[1] + sg.uz * tm, rot, { params: { length: r3(Math.min(40, b - a)), thick: WT, h: 2.6 }, collider: 'none', extra: { wallMid: [r3(mid[0]), r3(mid[1])] } });
          }
          spots.push({ batt: sg.batt, A: sg.A, u: [sg.ux, sg.uz], nIn: sg.nIn, t0: tLo, t1: tHi, end, WT });
        }
      }
    }
  }
  return spots;
}

/**
 * P5 (5.7): depois do relevo, a grade levadiça fecha a passagem até a verga da barbacã: a base é o chão mais baixo da fenda (colocada pelo relevo) e o topo
 * entra 0,2 m na verga de pedra (verga = y local 5,2 da barbacã). Sem isso sobrava um vão de ~0,8 m acima da grade fechada, porque o chão da fenda fica
 * 0,6 a 1,1 m abaixo da origem da barbacã. A barbacã não muda.
 */
export function monGateGrade(ents) {
  const barb = ents.find(e => e.primitive === 'pack:city-barbican');
  let n = 0;
  if (!barb) return n;
  for (const d of ents) {
    if (d.kind !== 'door' || d.doorType !== 'portcullis') continue;
    const h = r3(barb.position[1] + 5.2 + 0.2 - d.bottom);
    if (h >= 4 && h <= 8) { d.height = h; n++; }
  }
  return n;
}

/**
 * Cria as escadas de pedra do adarve DEPOIS do relevo (y absoluto): degraus de ~0,3 m (o token sobe andando), o topo na laje da ameia (batt.y + 0,18) e o pé no
 * menor chão sob a escada (nenhum degrau flutua). Fora da faixa de altura [3, 12,6] m o ponto é pulado (`skipped`). Sem groupId (o validateMap não cobra patamar).
 */
export function monAdarve(spots, ents, rel) {
  const out = { stairs: 0, skipped: 0 };
  for (const sp of spots) {
    const { batt, A, u, nIn, t0, t1, end, WT } = sp, top = r3(batt.position[1] + 0.18);
    const dir = end === 'B' ? u : [-u[0], -u[1]], tTop = end === 'B' ? t1 : t0, off = WT / 2 + 0.75 + 0.03;
    const tp = [A[0] + u[0] * tTop + nIn[0] * off, A[1] + u[1] * tTop + nIn[1] * off], pr = [-dir[1], dir[0]];
    let len = 11, y0 = 0, steps = 0;
    for (let k = 0; k < 2; k++) {
      let lo = Infinity;
      for (const f of [0, 0.5, 1]) for (const sd of [-0.75, 0.75]) lo = Math.min(lo, rel.at(tp[0] - dir[0] * len * (1 - f) + pr[0] * sd, tp[1] - dir[1] * len * (1 - f) + pr[1] * sd));
      y0 = lo; steps = Math.max(2, Math.round((top - y0) / 0.3)); len = steps * 0.27;
    }
    y0 = r3(y0);
    if (top - y0 < 3 || top - y0 > 12.6) { out.skipped++; continue; }
    const foot = [r3(tp[0] - dir[0] * len), r3(tp[1] - dir[1] * len)], psi = Math.atan2(dir[0], dir[1]);
    const openSide = Math.cos(psi) * -nIn[0] + -Math.sin(psi) * -nIn[1] > 0 ? 'right' : 'left';   // lado encostado na muralha (a muralha já é o corrimão)
    ents.push(createEntity('prop', {
      name: 'Escada da muralha', primitive: 'stairs', position: [foot[0], y0, foot[1]], rotation: [0, r3(psi), 0],
      params: { w: 1.5, length: r3(len), height: r3(top - y0), steps, material: 'stone', rail: false },
      collider: 'box', surface: 'stone', noCompanions: true,
      stairs: { fromLevel: Math.floor(y0 / 3), toLevel: Math.floor(top / 3), bottom: [foot[0], y0, foot[1]], top: [r3(tp[0]), top, r3(tp[1])], openSide, closedTop: true },
    }));
    out.stairs++;
  }
  return out;
}

/** Barbacã de 9 m no portão sul (o do mercado), com fosso curto e ponte levadiça quando o anel de fosso não está ligado. */
export function monGateworks(X) {
  const { ents, it, gates, ri, ops, rel, moatOn, drawbridgeEntity, mkWater, color, lights, used, obb } = X;
  const g = gates.find(q => Math.abs(q.out[0]) < 0.05 && q.out[1] > 0);
  if (!g) return null;
  const [ox, oz] = g.out, rot = Math.atan2(ox, oz), MR = 8.5, MW = 3.2;
  it('city-barbican', g.x + ox * 1.2, 0, g.z + oz * 1.2, rot, { name: 'Barbacã', params: { w: 27, d: 5.2, gate: 4.6, h: 9, color, grate: false }, collider: 'none' });
  used.push(obb(g.x + ox * 4, g.z + oz * 4, 28, 7.5, rot));
  // P5 (5.7): a grade levadiça é uma porta do motor de portas (doorType 'portcullis'): abre/fecha, o mestre tranca, colisão fechada, vê através, persiste.
  // Fica na fenda da barbacã (z local = D − 0,55 → 1,2 + 4,65 = 5,85 m do portão); a barbacã deixa de desenhar a grade fixa (grate: false).
  { const cx = g.x + ox * 5.85, cz = g.z + oz * 5.85;
    ents.push(createEntity('door', { name: 'Grade levadiça', a: [r3(cx - oz * 2.3), r3(cz + ox * 2.3)], b: [r3(cx + oz * 2.3), r3(cz - ox * 2.3)], bottom: 0, height: 5.4, thickness: 0.12, state: 'open', swing: 1, level: 0, doorType: 'portcullis', color: '#2b2d31', indestructible: true, hostProp: true })); }   // hostProp: o vão é da barbacã (peça): validate.js não acusa 'porta fora de parede'
  let moat = null;
  if (!moatOn) {
    const tx = -oz, tz = ox, pts = [];
    for (let i = -4; i <= 4; i++) { const lat = i * 5.5, back = 0.0045 * lat * lat; pts.push([r3(g.x + ox * (MR + 1.2 + back) + tx * lat), r3(g.z + oz * (MR + 1.2 + back) + tz * lat)]); }
    ops.push({ op: 'stroke', layer: 'sand', mode: 'paint', points: pts, radius: MW / 2 + 1.2, strength: 1 });
    ops.push({ op: 'stroke', mode: 'cut', layer: 'grass', points: pts, radius: MW / 2 + 0.6, strength: 1 });
    ents.push(mkWater({ name: 'Fosso do portão', position: [0, 0.15, 0], size: [0, 0], path: pts, width: MW, depth: 1.6, flowSpeed: 0.05, waterKind: 'river', fish: 0, shallowColor: '#2d4a40', deepColor: '#1d2e28', floorColor: '#2a2a22', waveHeight: 0.02, waveSpeed: 0.6, foam: false, opacity: 0.92 }));
    X.moatPath = pts;
    moat = { points: pts.length, local: true };
  }
  const cx = g.x + ox * (MR + 1.2), cz = g.z + oz * (MR + 1.2);
  ents.push(drawbridgeEntity({ x: cx, z: cz, inward: [-ox, -oz], gap: MW, inner: MR + 1.2, width: 4.2, name: 'Ponte levadiça do portão' }));
  return { gate: [r3(g.x), r3(g.z)], moat, drawbridge: true };
}

/** Cidadela (colina alta): estandartes no torreão e nas torres do portão. */
export function monCitadel(X) {
  const { it, si, ch, color } = X;
  const KW = [21, 24, 27][si], KD = [16.5, 18, 19.5][si], kz = -ch + KD / 2 + 4;
  let n = 0;
  for (const [x, z] of [[-KW / 2 + 1.2, kz + KD / 2 + 1.4], [KW / 2 - 1.2, kz + KD / 2 + 1.4], [-5.5, ch - 3.2], [5.5, ch - 3.2]]) { it('city-banner', x, 0, z, 0, { name: 'Estandarte da cidadela', params: { color, h: 5.4, long: 2.6 }, collider: 'none' }); n++; }
  return { banners: n };
}

/** Casa em obra (andaime + 2 pedreiros) num lote já escolhido por findSlot. */
function placeScaffold(X, sc) {
  const { it, used, rel, P } = X;
  used.push(sc.o2); padFor(rel, sc.o2, 0.5);
  it('city-scaffold', sc.o2.cx, 0, sc.o2.cz, sc.th, { name: 'Casa em obra', params: { w: 8, d: 7, seed: 3 } });
  const loc = locOf(sc.o2.cx, sc.o2.cz, sc.th);
  for (let m = 0; m < 2; m++) { const [x, z] = loc(-1.5 + m * 3, 6); P.add(x, 0, z, { role: 'mason', name: `${P.first(false)} (pedreiro)`, show: m === 0, fem: false, facing: sc.th }); }
}

/**
 * P5 (5.2): reserva a casa em obra ANTES das fileiras de casas (monRows), quando ainda há lotes livres. RNG próprio (`seed-obra`): o resto do mapa
 * não muda por causa do sorteio do lote. Tolerância de declive maior (2,6 m; o platô absorve) e, se falhar, uma 2ª tentativa com lote menor.
 */
export function monWorks(X) {
  const RW = X.makeRng(`${X.o.seed}-obra`);
  const sc = findSlot({ ...X, R: RW }, 9.5, 8.5, { tol: 2.6, tries: 800 }) || findSlot({ ...X, R: RW }, 8.5, 7.5, { tol: 3.5, tries: 1500, gap: 0.6 });
  if (!sc) return { placed: false };
  placeScaffold(X, sc);
  return { placed: true };
}

/** Detalhes de vida: varais nas vielas, casa em obra com andaime, bandos de aves, poeira dourada, fumaça de chaminé e braseiros (2200 K). */
export function monDetails(X) {
  const { R, ents, it, roads, rowList, plaza, si, ch, mac, rel, P, lights, color, createEntity, used, half } = X;
  const out = { clotheslines: 0, scaffold: false, flocks: 0, dust: 0, smoke: 0, braziers: 0 };
  const lanes = roads.filter(r => r.kind === 'lane');
  for (let k = 0, tries = 0; k < [3, 5, 7][si] && lanes.length && tries < 40; tries++) {
    const rd = R.pick(lanes), i = R.int(1, rd.pts.length - 1), a = rd.pts[i - 1], b = rd.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t = R.range(0.2, 0.8), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
    if (Math.hypot(x, z) < mac.pad + 6 || !rowList.some(h => Math.hypot(h.x - x, h.z - z) < 9)) continue; // só onde há casas dos dois lados
    if (ents.some(e => e.primitive === 'pack:city-clothesline' && Math.hypot(e.position[0] - x, e.position[2] - z) < 1.5)) continue; // P5: o validateMap acusa varais duplicados no mesmo ponto
    it('city-clothesline', x, 0, z, Math.atan2(-ux, -uz), { name: 'Varal', params: { length: r3(rd.half * 2 + 2.2), h: 3.4, seed: k + 1 }, collider: 'none' });
    out.clotheslines++; k++;
  }
  // P5 (5.2): a casa em obra já foi reservada antes das fileiras (monWorks); este ramo é só a reserva de segurança
  const sc = X.works?.placed ? null : findSlot(X, 9.5, 8.5, { tol: 1.2 });
  if (sc) placeScaffold(X, sc);
  out.scaffold = !!X.works?.placed || !!sc;
  // aves: um bando sobre a praça e outro sobre a cidadela (InstancedMesh, só asas batendo no tick)
  it('city-flock', plaza.x, 0, plaza.z, 0, { name: 'Bando de aves', params: { n: [7, 9, 12][si], r: 26, h: 26, seed: 3 }, collider: 'none' }); out.flocks++;
  it('city-flock', 0, 0, 0, 0, { name: 'Bando de aves', params: { n: [5, 7, 9][si], r: 20, h: 16, seed: 11 }, collider: 'none' }); out.flocks++;
  // poeira dourada na luz baixa (praça, cidade alta, cidadela e porto) e fumaça nas chaminés de algumas casas
  const dust = [[plaza.x, 3.5, plaza.z], [0, 3.5, 0]];
  if (X.cathObb) dust.push([X.cathObb.cx, 5, X.cathObb.cz]);
  if (X.portFront) dust.push([X.portFront - 8, 3, 0]);
  for (const [x, y, z] of dust) { ents.push(createEntity('emitter', { name: 'Poeira dourada', effect: 'dust', position: [r3(x), y, r3(z)], size: [30, 9, 30], intensity: 0.22, color: '#f0cf7a' })); out.dust++; }
  for (const h of rowList.filter((_, i) => i % 5 === 2).slice(0, [4, 6, 8][si])) {
    ents.push(createEntity('emitter', { name: 'Fumaça de chaminé', effect: 'smoke', position: [r3(h.x), r3(3.3 + (h.F - 1) * 2.9 + 3.2), r3(h.z)], size: [0.8, 1.8, 0.8], intensity: 0.3, color: '#6a6a70' }));
    out.smoke++;
  }
  // braseiros da praça e do portão da cidadela (luz de 2200 K; poucas luzes de verdade)
  if (lights) for (const [x, z] of [[plaza.x - plaza.w / 2 + 3, plaza.z + plaza.d / 2 - 3], [plaza.x + plaza.w / 2 - 3, plaza.z + plaza.d / 2 - 3], [-7, ch + 2.5], [7, ch + 2.5]]) {
    it('brazier', x, 0, z, 0, { name: 'Braseiro' }); X.light(x, 1.3, z, { name: 'Braseiro', intensity: 3.5, distance: 9, kelvin: 2200 }); out.braziers++;
  }
  return out;
}

export { r3, sstep, ease, lin };
