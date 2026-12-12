// V8 (U-B, 6.2) — decoração EXTERNA dos estabelecimentos modernos grandes/institucionais: pórtico, escadaria e fonte da
// biblioteca; ofertas e bancas do mercadinho; pórtico, doca, letreiro, carrinhos e estacionamento do supermercado; pele de vidro,
// domo, ACM, letreiro e telões do shopping; área externa do restaurante. Cada função devolve um `decorate(B, {W, D, o, R})`
// no formato que assemble() já chama (plan.decorate); as peças são os objetos de places/assetsUB.js.
// Coordenadas locais: origem no centro da construção, +Z = rua. `o.place` (lote da cidade) limita o que sai do lote.
import { FLOOR_H } from '../engine/generators.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const r2 = v => Math.round(v * 100) / 100;

/** Portas/janelas do térreo na frente (+Z): [{ x0, x1, e }] em coordenadas locais. */
function frontOpenings(B, D, kind) {
  const c = B.c ?? 1, s = B.s ?? 0, ox = B.ox ?? 0, oz = B.oz ?? 0;
  const loc = p => { const dx = p[0] - ox, dz = p[1] - oz; return [dx * c - dz * s, dx * s + dz * c]; };
  const out = [];
  for (const e of B.ents || []) {
    if (e.kind !== kind || (e.level || 0) > 0 || !e.a || !e.b) continue;
    const a = loc(e.a), b = loc(e.b);
    if (Math.abs(a[1] - D / 2) > 0.4 || Math.abs(b[1] - D / 2) > 0.4) continue;
    out.push({ x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), e });
  }
  return out;
}
/** x (local) da porta principal da frente (ou 0). */
function mainDoorX(B, D) {
  const ds = frontOpenings(B, D, 'door');
  const m = ds.find(d => /entrada|portão|portal/i.test(d.e.name || '')) || ds.sort((p, q) => Math.abs(p.x0 + p.x1) - Math.abs(q.x0 + q.x1))[0];
  return m ? r2((m.x0 + m.x1) / 2) : 0;
}
/** Roof-flag: o objeto some junto com o telhado (vista de corte), sem footprint próprio. */
const roofExtra = { roof: true, roofHidden: false };
const tintWalls = (B, color) => { for (const e of B.ents) if (e.kind === 'wall' && e.name === 'Parede externa') e.color = color; };

/**
 * V8 (6.2/3, P6/P8): biblioteca sobre pódio de granito. O prédio sobe `h` (baseY + h); patamar na frente do pórtico, escadaria
 * monumental (n risers) até o chão. `lot` = lote avulso (calçada de 6 m); `city` = lote da cidade (pórtico mais raso; o city.js afasta
 * o prédio libFront(spec) m da calçada, então patamar e escadaria ficam DENTRO do lote, sem pisar na calçada nem na rua).
 */
export const LIB_PODIUM = { lot: { h: 0.9, n: 6, tread: 0.32, d: 2.8 }, city: { h: 0.9, n: 6, tread: 0.32, d: 2.0 } };
export const libLanding = s => s.d + 0.2;
export const libFront = s => libLanding(s) + (s.n - 1) * s.tread + 0.36; // fachada → ponta dos pedestais
export const LIB_CITY_EXTW = 6; // faixa lateral livre (3 m de cada lado) para a fonte
export const SUPER_CITY_EXTW = 3; // 1,5 m de cada lado: doca de carga (1,1 m)

function libraryPodium(B, { W, D, R, dx, pw, spec, placed, extW }) {
  const H = spec.h, dl = libLanding(spec), run = (spec.n - 1) * spec.tread, sw = clamp(W - 4, 6, 11), gy = r2(0.006 - H); // gy = chão (calçada) em y local
  B.item('lib-podium', 0, 0, 0, 0, { collider: 'none', params: { w: r2(W), d: r2(D), h: H, dl: r2(dl) } });
  B.item('lib-portico', dx, 0.006, D / 2, 0, { collider: 'none', params: { w: r2(pw), h: 3.6, d: spec.d, cols: 4 } }); // 4 colunas: o vão central deixa o letreiro e a porta à vista; assenta no patamar
  B.item('lib-grand-stairs', dx, 0, r2(D / 2 + dl + run / 2), 0, { collider: 'none', params: { w: r2(sw), n: spec.n, tread: spec.tread, h: H } });
  // colisão: as malhas são chão só por cima (raycast); quem entra pela lateral do pódio ou pela mureta começaria o raio DENTRO do bloco e
  // afundaria. Paredes invisíveis (só bloqueiam o movimento: sem visão/luz/som, fora do grupo do prédio) no perímetro exposto do pódio — a boca da
  // escada fica livre — e ao longo das muretas. O topo do pódio é y = 0, então quem está no patamar passa por cima.
  const hw = r2(W / 2 + 0.2), zb = r2(-(D / 2 + 0.2)), zf = r2(D / 2 + dl), mx0 = r2(dx - sw / 2), mx1 = r2(dx + sw / 2);
  const barrier = (a, b, top, nm) => { const e = B.wall(a, b, { name: nm, bottom: -H, height: r2(H + top), thickness: 0.1, render: false, extra: { blocksVision: false, blocksLight: false, blocksSound: false } }); delete e.groupId; return e; };
  barrier([-hw, zb], [-hw, zf], 0, 'Colisão do pódio'); barrier([hw, zb], [hw, zf], 0, 'Colisão do pódio'); barrier([-hw, zb], [hw, zb], 0, 'Colisão do pódio');
  barrier([-hw, zf], [mx0, zf], 0, 'Colisão do pódio'); barrier([mx1, zf], [hw, zf], 0, 'Colisão do pódio');
  for (const sx of [-1, 1]) { const x = r2(dx + sx * (sw / 2 + 0.28)); barrier([x, r2(zf - 0.2)], [x, r2(zf + run + 0.36)], 0.62, 'Colisão da mureta'); }
  if (!placed) B.item('lib-fountain', r2(W / 2 + 2.6), gy, r2(D / 2 + 2.6), 0, { params: { r: 1.3 } });
  else if (extW >= LIB_CITY_EXTW - 0.1) B.item('lib-fountain', r2((R.chance(0.5) ? 1 : -1) * (W / 2 + 1.65)), gy, r2(D / 2 + dl + 0.6), 0, { params: { r: 1.1 } }); // P8: na frente do prédio, junto ao patamar, dentro da faixa lateral do lote (3 m) e do adro (o city.js recua o prédio)
}

/** Biblioteca neoclássica: pórtico com frontão e colunas, escadaria de granito sobre pódio, fonte com estátua (avulsa e, na cidade, ao lado do prédio). */
export function decorLibrary() {
  return (B, { W, D, o, R }) => {
    const placed = !!o.place, dx = mainDoorX(B, D), pw = clamp(W - 3, 6, 9.4);
    const spec = placed ? (o.place.podium ? LIB_PODIUM.city : null) : LIB_PODIUM.lot; // lote da cidade sem pódio (outros mapas): composição antiga
    if (spec) return libraryPodium(B, { W, D, R, dx, pw, spec, placed, extW: o.place?.extW || 0 });
    B.item('lib-portico', dx, 0.006, D / 2, 0, { collider: 'none', params: { w: r2(pw), h: 3.6, d: placed ? 2.0 : 2.8, cols: 4 } }); // 4 colunas: o vão central deixa o letreiro e a porta à vista
    B.item('lib-stairs', dx, 0.006, D / 2 + 0.3, 0, { collider: 'none', params: { w: r2(pw - 1.2), n: 5 } });
    if (!placed) B.item('lib-fountain', r2(W / 2 + 2.6), 0.006, D / 2 + 2.6, 0, { params: { r: 1.3 } });
  };
}

/** Mercadinho de esquina: cor pastel, ofertas nas vitrines, bancas de frutas na calçada. */
export function decorCornerStore() {
  return (B, { W, D, o, R }) => {
    const placed = !!o.place;
    tintWalls(B, R.pick(['#f6d9c6', '#d4ead9', '#f5e6a8', '#dcd3f0', '#c9785a']));
    for (const { x0, x1, e } of frontOpenings(B, D, 'window')) {
      const w = x1 - x0, sill = e.sill ?? 0.8, h = e.height ?? 1.5;
      if (w < 0.7) continue;
      B.item('window-offers', r2((x0 + x1) / 2), 0.006, D / 2 + 0.035, 0, { collider: 'none', params: { w: r2(Math.min(1.5, w - 0.2)), h: r2(Math.min(1.0, h - 0.25)), y: r2(sill + h / 2) } });
    }
    const door = mainDoorX(B, D);
    for (const sx of [-1, 1]) {
      const x = r2(clamp(door + sx * 2.4, -W / 2 + 1.2, W / 2 - 1.2));
      if (Math.abs(x - door) < 1.6) continue;
      B.item('produce-stand', x, 0.006, D / 2 + (placed ? 0.8 : 1.1), 0, { collider: 'none', params: { group: 'pantry' } });
    }
  };
}

/** Supermercado: pórtico de vidro, doca lateral, letreiro grande no teto, carrinhos aninhados, estacionamento marcado (avulso). */
export function decorSupermarket(floors = 1, title = '') {
  return (B, { W, D, o }) => {
    const placed = !!o.place, dx = mainDoorX(B, D), topY = floors * FLOOR_H + 0.25;
    B.item('super-portico', dx, 0.006, D / 2, 0, { collider: 'none', params: { w: r2(clamp(W * 0.22, 5, 8)), d: placed ? 2.0 : 3.2, h: 3.4 } });
    // letreiro grande em cima da platibanda (some junto com o telhado; sem footprint)
    B.prop('pack:bld-bigsign', 0, topY + 0.5, D / 2 - 0.4, 0, { name: 'Letreiro do supermercado', collider: 'none', level: floors, params: { text: String(title || 'SUPERMERCADO').toUpperCase().slice(0, 22), w: r2(clamp(W * 0.3, 6, 12)), h: 1.7, bg: '#0b3d91', color: '#ffd23f' }, extra: roofExtra });
    B.item('cart-nest', r2(-W / 2 + 4.5), 0.006, D / 2 + 1.0, 0, { collider: 'none' });
    // doca lateral: na cidade só se o lote reservou a faixa lateral (o.place.extW, build/city.js; P8)
    if (!placed || (o.place.extW || 0) >= SUPER_CITY_EXTW - 0.1) B.item('super-dock', r2(-W / 2), 0.006, r2(-D / 4), -Math.PI / 2, { collider: 'none', params: { w: 8 } });
    if (!placed) {
      // estacionamento marcado ao lado, junto da calçada (asfalto + vagas + PCD + calços) com alguns carros
      const lw = 14, lcx = r2(W / 2 + 4 + lw / 2), lcd = r2(D + 6);
      B.prop('pack:parking-lot', lcx, 0.004, r2(-D / 2 + lcd / 2), 0, { name: 'Estacionamento', collider: 'none', params: { w: lw, d: lcd, bays: 6 } });
    }
  };
}

/** Shopping: pele de vidro curva na entrada, ACM nas laterais da fachada, letreiro 3D e domo skylight sobre o átrio. */
export function decorMall(floors = 2, geom = {}, title = '') {
  return (B, { W, D }) => {
    const dx = mainDoorX(B, D), topY = floors * FLOOR_H;
    B.item('mall-glass-skin', dx, 0.006, D / 2, 0, { collider: 'none', params: { w: r2(clamp(W * 0.3, 10, 16)), h: 6.2, bulge: 1.8 } });
    for (const sx of [-1, 1]) B.item('mall-acm', r2(sx * (W / 2 - clamp(W * 0.12, 3, 6))), 3.2, D / 2 + 0.17, 0, { collider: 'none', params: { w: r2(clamp(W * 0.2, 5, 10)), h: 1.6 } });
    B.prop('pack:bld-bigsign', 0, topY + 0.55, D / 2 - 0.4, 0, { name: 'Letreiro do shopping', collider: 'none', level: floors, params: { text: String(title || 'SHOPPING').toUpperCase().slice(0, 22), w: r2(clamp(W * 0.3, 8, 14)), h: 1.9, bg: '#1d1f22', color: '#ff2fa0' }, extra: roofExtra });
    // domo de vidro sobre o átrio (centro do átrio; no telhado)
    if (geom.vz0 !== undefined) {
      const r = clamp(Math.min(geom.vx1 - geom.vx0, geom.vz1 - geom.vz0) / 2 - 0.2, 3, 7);
      B.prop('pack:mall-dome', 0, topY + 0.3, r2((geom.vz0 + geom.vz1) / 2), 0, { name: 'Domo de vidro do átrio', collider: 'none', level: floors, params: { r: r2(r), h: 2.6 }, extra: roofExtra });
    }
    // telões digitais ao lado da entrada (parede da frente, acima da calçada)
    for (const [k, sx] of [[0, -1], [1, 1]]) B.item('mall-screen', r2(dx + sx * (clamp(W * 0.3, 10, 16) / 2 + 4)), 1.6, D / 2 + 0.1, 0, { collider: 'none', params: { w: 4, h: 2.2, variant: k } });
  };
}

/** Restaurante: calçada com jardineiras, cordões, lousa do prato do dia e mesinhas na área externa. */
export function decorRestaurant() {
  return (B, { W, D, o, R }) => {
    const placed = !!o.place, dx = mainDoorX(B, D), zr = D / 2 + (placed ? 1.8 : 3.6);
    B.item('a-board', r2(dx + 1.9), 0.006, D / 2 + 1.0, 0, { collider: 'none', params: { text: R.pick(['PRATO DO DIA', 'MENU EXECUTIVO', 'HAPPY HOUR']), sub: R.pick(['R$ 39,90', 'R$ 49,90', 'R$ 29,90']) } });
    if (placed) { for (const sx of [-1, 1]) B.item('planter-box', r2(dx + sx * 3.0), 0.006, D / 2 + 0.7, 0, { collider: 'none', params: { w: 1.6 } }); return; }
    const hw = clamp(W / 2 - 1.2, 2.5, 4.5);
    B.item('rope-stanchions', r2(dx - hw), 0.006, zr, 0, { collider: 'none', params: { n: Math.max(3, Math.round(hw * 2 / 1.5) + 1), gap: 1.5 } });
    for (const sx of [-1, 1]) {
      B.item('rope-stanchions', r2(dx + sx * hw), 0.006, zr, Math.PI / 2, { collider: 'none', params: { n: 3, gap: 1.0 } });
      B.item('planter-box', r2(dx + sx * (hw + 0.7)), 0.006, D / 2 + 0.6, 0, { collider: 'none', params: { w: 1.4 } });
    }
    for (const sx of [-1, 1]) {
      const x = r2(dx + sx * hw * 0.5);
      B.item('bistro-table', x, 0.006, D / 2 + 2.2, 0, { collider: 'none', params: { color: '#2b1d14' } });
      B.item('bistro-chair', r2(x + 0.55), 0.006, D / 2 + 2.2, -Math.PI / 2, { collider: 'none', params: { color: '#2b2b2b' } });
      B.item('bistro-chair', r2(x - 0.55), 0.006, D / 2 + 2.2, Math.PI / 2, { collider: 'none', params: { color: '#2b2b2b' } });
    }
  };
}
