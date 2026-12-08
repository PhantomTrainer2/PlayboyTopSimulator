// V8 (U-C, 6.2 itens 8, 11-18) — decoração EXTERNA e ajustes de fachada dos estabelecimentos pequenos/noturnos (loja 24h,
// sorveteria, cafeteria, padaria, pizzaria, lanchonete, boate, oficina). Só dados (sem THREE): cada função devolve um
// `decorate(B, { W, D, o, R })` no formato que assemble() chama (plan.decorate) e que os lotes da cidade chamam à mão.
// Coordenadas locais: origem no centro da construção, +Z = rua. `o.place` (lote da cidade) limita o que sai do lote.
// As peças são as de places/assetsUC.js. Também ajusta FACADES (build/facades.js) por tipo SEM editar aquele arquivo:
// toldo/placa próprios (noAwning/noSign) saem pelos decoradores daqui.
import { FACADES } from '../build/facades.js';
import { FLOOR_H } from '../engine/generators.js';

const r2 = v => Math.round(v * 100) / 100;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
/** z do plano externo da parede da frente (a parede tem 0,25–0,3 m: meia espessura + folga). */
export const frontZ = D => D / 2 + 0.16;

// ------------------------------------------------------------------ fachadas (dados) — V8 (U-C)
Object.assign(FACADES, {
  icecream: { material: 'plaster', sign: { bg: '#fff8f0', color: '#ff4f8b' }, awning: { colors: ['#ff4f8b', '#ffffff'], depth: 1.4, n: 12, span: 0.9 }, landmark: 'cone', noAwning: true, noSign: true }, // toldo ondulado e placa em decorIceCream
  cafe: { material: 'brick', sign: { bg: '#2a1a12', color: '#e8c66a' }, awning: { colors: ['#2b1d14', '#e8c66a'], depth: 1.5, n: 12, span: 0.9 }, landmark: 'bistro', noAwning: true, noSign: true }, // toldo minimalista (decorCafe)
  pizzeria: { material: 'plaster', sign: { bg: '#8c2f1a', color: '#ffd23f' }, awning: { colors: ['#5d6b2e', '#f4f1ea'], depth: 1.5, n: 10, span: 0.85 }, landmark: 'bistro' }, // cantina: reboco ocre + toldo verde-oliva
  fastfood: { material: 'plaster', sign: { bg: '#c0352d', color: '#ffd23f' }, awning: { colors: ['#c0352d', '#ffd23f'], depth: 1.6, n: 12, span: 0.9 }, noAwning: true, noSign: true }, // faixa de diner (decorDiner)
  nightclub: { material: 'concrete', sign: { bg: '#07030d', color: '#ff2fb0' }, awning: { colors: ['#07030d', '#ff2fb0'], depth: 1.8, n: 14, span: 0.6, y: 2.6 }, noAwning: true, noSign: true }, // fachada de neon (decorClub)
  garage: { material: 'concrete', sign: { bg: '#222831', color: '#ffd23f' }, awning: { colors: ['#ffd23f', '#222831'], depth: 1.5, n: 12, span: 0.9 }, noAwning: true, noSign: true }, // portões de enrolar + placa (decorGarage)
  store24: { material: 'concrete', sign: { bg: '#10141a', color: '#ffffff' }, awning: { colors: ['#e8312f', '#ffffff'], depth: 1.0, n: 8, span: 0.9 }, noAwning: true, noSign: true }, // vidro total (decorStore24)
});

// ------------------------------------------------------------------ geometria da frente
/** Portas/janelas do térreo na frente (+Z): [{ x0, x1, e }] em coordenadas locais. */
export function frontOpenings(B, D, kind) {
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
/** [x0, x1] do vão da porta principal da frente (ou o centro, 1,4 m). */
export function mainDoorSpan(B, D) {
  const ds = frontOpenings(B, D, 'door');
  const m = ds.find(d => /entrada/i.test(d.e.name || '')) || ds.sort((p, q) => Math.abs(p.x0 + p.x1) - Math.abs(q.x0 + q.x1))[0];
  return m ? [m.x0, m.x1] : [-0.7, 0.7];
}
export const tintWalls = (B, color) => { for (const e of B.ents) if (e.kind === 'wall' && e.name === 'Parede externa') e.color = color; };
/** Desgaste: sujeira de base (engine/buildingDirt.js) mais forte nas paredes externas (0..1.5). */
export const dirtWalls = (B, k) => { for (const e of B.ents) if (e.kind === 'wall' && e.name === 'Parede externa') e.dirt = k; };
/** Trechos de parede da frente livres (sem porta nem janela), do mais largo para o mais estreito: [{ x0, x1, w, c }]. */
export function freeSegments(B, W, D, pad = 0.1) {
  const occ = [...frontOpenings(B, D, 'door'), ...frontOpenings(B, D, 'window')].sort((a, b) => a.x0 - b.x0);
  const out = [];
  let x = -W / 2 + 0.2;
  for (const o of occ) { if (o.x0 - pad - x > 0.5) out.push({ x0: x, x1: o.x0 - pad }); x = Math.max(x, o.x1 + pad); }
  if (W / 2 - 0.2 - x > 0.5) out.push({ x0: x, x1: W / 2 - 0.2 });
  return out.map(s => ({ ...s, w: s.x1 - s.x0, c: (s.x0 + s.x1) / 2 })).sort((a, b) => b.w - a.w);
}
/**
 * Troca as janelas/vitrines da frente (térreo) por janelas novas entre as bordas e a porta: vidro corrido (loja 24h: sill 0,12,
 * 2,1 m de altura) ou faixa horizontal (diner: sill 0,9, 1,0 m). Divide em peças de até `maxW` m; devolve as posições (x) dos
 * montantes (bordas e emendas) para a fachada desenhar os perfis.
 */
export function reglazeFront(B, W, D, { sill = 0.12, height = 2.1, marginL = 0.3, marginR = 0.3, maxW = 3.6, doorPad = 0.12, color = '#aeb7c0', name = 'Vitrine' } = {}) {
  const old = frontOpenings(B, D, 'window').map(w => w.e);
  for (const e of old) { const k = B.ents.indexOf(e); if (k >= 0) B.ents.splice(k, 1); } // no lugar: B.remove() troca o array e o assemble() devolve o antigo
  const [d0, d1] = mainDoorSpan(B, D);
  const posts = [];
  const span = (a, b) => {
    if (b - a < 0.8) return;
    const n = Math.max(1, Math.ceil((b - a) / maxW)), gap = 0.1, w = (b - a - gap * (n - 1)) / n;
    for (let k = 0; k < n; k++) {
      const x0 = a + k * (w + gap), x1 = x0 + w;
      B.window([r2(x0), D / 2], [r2(x1), D / 2], { level: 0, sill, height, color, name });
      if (k === 0) posts.push(r2(x0 - 0.04)); posts.push(r2(x1 + 0.04));
    }
  };
  span(-W / 2 + marginL, d0 - doorPad); span(d1 + doorPad, W / 2 - marginR);
  posts.push(r2(d0 - 0.04), r2(d1 + 0.04));
  return [...new Set(posts)].sort((a, b) => a - b);
}
const sign = (B, W, D, title, { y = 0.3, bg = '#1d1f22', color = '#ffd166' } = {}) =>
  B.item('store-sign', 0, y, frontZ(D) + 0.02, 0, { collider: 'none', params: { text: String(title).toUpperCase().slice(0, 18), color, bg } });
const roofExtra = { roof: true, roofHidden: false };
/** Zonas do teto que o equipamento (build/rooftops.js) não pode ocupar: plan.rooftop = { avoid }. */
export const roofAvoid = (cx, cz, hw = 0.8, hd = 0.8) => ({ x0: cx - hw, x1: cx + hw, z0: cz - hd, z1: cz + hd });

// ------------------------------------------------------------------ 8. loja 24h
export function decorStore24(title = 'LOJA 24H') {
  return (B, { W, D, o }) => {
    const placed = !!o.place, Z = frontZ(D);
    tintWalls(B, '#e4e9ee');
    const posts = reglazeFront(B, W, D, { sill: 0.12, height: 2.1, marginL: 0.3, marginR: 1.4 }); // 1,4 m de parede à direita para o ATM lateral
    B.item('uc-s24-front', 0, 0, Z, 0, { collider: 'none', name: 'Fachada da loja 24h', params: { w: r2(W), text: title, posts } });
    B.item('uc-atm', r2(W / 2 - 0.7), 0.006, r2(Z + 0.3), 0, { name: 'Caixa eletrônico (ATM)' });
    B.item('trash-can', r2(-W / 2 + 0.5), 0.006, r2(Z + 0.5), 0, {}); // lixeira interativa (guarda e entrega itens; às vezes ganha sacola)
    if (!placed) B.item('a-board', r2(-W / 2 + 2.4), 0.006, r2(Z + 1.0), 0, { collider: 'none', params: { text: 'ABERTO 24H', sub: 'Sempre aberto' } });
  };
}

// ------------------------------------------------------------------ 11. sorveteria
const PAIRS = [['#f8d7e4', '#ff4f8b'], ['#d8ecff', '#3a86ff'], ['#e1f5e6', '#2a9d8f'], ['#fff1c9', '#f4a261'], ['#ecdcf8', '#9b5cff']];
export function decorIceCream(title = 'Sorveteria') {
  return (B, { W, D, o, R }) => {
    const placed = !!o.place, Z = frontZ(D), [p1, p2] = R.pick(PAIRS);
    tintWalls(B, p1);
    B.item('uc-wavy-awning', 0, 2.1, Z, 0, { collider: 'none', params: { w: r2(Math.min(W - 0.4, 8.4)), d: placed ? 1.4 : 1.6, c1: p2, c2: '#ffffff' } });
    sign(B, W, D, title, { bg: '#fff8f0', color: p2 });
    const seg = freeSegments(B, W, D, 0.15)[0]; // janela de atendimento no trecho de parede mais largo
    if (seg && seg.w > 1.5) B.item('uc-service-window', r2(seg.c), 0, Z, 0, { collider: 'none', params: { w: r2(Math.min(1.1, seg.w - 0.6)), trim: p2 } });
    for (const sx of [-1, 1]) { // mesas de calçada com guarda-sol e cadeiras pastel
      const x = r2(sx * (W / 2 - 2.0)), z = r2(Z + (placed ? 1.7 : 2.4));
      B.item('uc-parasol-table', x, 0.006, z, 0, { params: { c1: p2, c2: '#ffffff' } });
      for (const dz of [-1, 1]) B.item('bistro-chair', x, 0.006, r2(z + dz * 0.62), dz > 0 ? Math.PI : 0, { collider: 'none', params: { color: p1 } });
    }
  };
}

// ------------------------------------------------------------------ 12. cafeteria
export function decorCafe(title = 'Café') {
  return (B, { W, D }) => {
    const Z = frontZ(D);
    const posts = [...new Set(frontOpenings(B, D, 'window').flatMap(w => [r2(w.x0 - 0.04), r2(w.x1 + 0.04)]))];
    B.item('uc-cafe-front', 0, 0, Z, 0, { collider: 'none', params: { w: r2(W - 0.4), posts, text: 'CAFÉ' } });
    sign(B, W, D, title, { bg: '#17181b', color: '#e8c66a' });
  };
}

// ------------------------------------------------------------------ 13. padaria
/** Chaminé discreta no canto do fundo do telhado (junto com a zona livre do equipamento do teto). */
export const bakeryChimneyAt = (W, D) => [r2(-W / 2 + 1.0), r2(-D / 2 + 1.0)];
export function decorBakery(title = 'Padaria') {
  return (B, { W, D }) => {
    tintWalls(B, '#7a3b2a'); // tijolo queimado
    B.item('uc-bakery-sign', r2(W / 2 - 0.7), 0, frontZ(D), 0, { collider: 'none', params: { text: 'PÃO QUENTE' } });
    const [cx, cz] = bakeryChimneyAt(W, D);
    B.prop('pack:uc-chimney', cx, FLOOR_H + 0.25, cz, 0, { name: 'Chaminé', collider: 'none', level: 1, extra: roofExtra });
  };
}

// ------------------------------------------------------------------ 14. pizzaria
export function decorPizzeria(title = 'Pizzaria') {
  return (B, { W, D, o, R }) => {
    const placed = !!o.place, Z = frontZ(D);
    tintWalls(B, R.pick(['#d9a441', '#c9733f', '#d8b36a'])); // ocre / terracota / areia
    for (const w of frontOpenings(B, D, 'window')) {
      const gw = w.x1 - w.x0;
      if (gw > 3.4 || gw < 0.8) continue;
      B.item('uc-shutters', r2((w.x0 + w.x1) / 2), 0, Z, 0, { collider: 'none', params: { gap: r2(gw), h: Math.min(2.0, r2((w.e.height ?? 1.5) + 0.2)), y: r2(Math.max(0.2, (w.e.sill ?? 0.8) - 0.1)) } });
    }
    B.item('uc-string-lights', 0, 2.72, r2(Z + (placed ? 1.2 : 1.4)), 0, { collider: 'none', params: { l: r2(W - 1.2), sag: 0.3 } });
  };
}

// ------------------------------------------------------------------ 15. lanchonete
export function decorDiner(title = 'Lanchonete') {
  return (B, { W, D }) => {
    const Z = frontZ(D);
    const posts = reglazeFront(B, W, D, { sill: 0.9, height: 1.0, marginL: 0.3, marginR: 0.3, maxW: 4.4, name: 'Janela' }); // janelas horizontais corridas
    B.item('uc-diner-band', 0, -0.05, Z, 0, { collider: 'none', params: { w: r2(W) } });
    sign(B, W, D, title, { y: 0.57, bg: '#c0352d', color: '#ffd23f' });
    void posts;
  };
}

// ------------------------------------------------------------------ 16. boate
/**
 * Fachada de neon + fila com cordões + holofotes no teto. floors = andares (a altura do teto); lane = x inicial da fila (esq.).
 * Devolve { decorate, avoid } — avoid vai em plan.rooftop.avoid para o equipamento do teto não ocupar os holofotes.
 */
export function decorClub({ W, D, floors = 1, doorW = 1.8, lane = -6.2 } = {}) {
  const hl = [r2(-W / 2 + 1.0), r2(W / 2 - 1.0)], hz = r2(D / 2 - 1.0);
  const avoid = hl.map(x => roofAvoid(x, hz, 0.9, 0.9));
  const decorate = B => {
    tintWalls(B, '#15151a'); // concreto preto fosco
    B.item('uc-club-front', 0, 0, frontZ(D), 0, { collider: 'none', name: 'Fachada da boate', params: { w: r2(W), doorW: r2(doorW + 0.2), doorX: 0 } });
    // fila: pedestais cromados com cordas vermelhas (a fila de clientes fica atrás)
    B.item('rope-stanchions', r2(lane), 0.006, r2(D / 2 + 1.55), 0, { collider: 'none', name: 'Fila (cordas)', params: { n: Math.max(3, Math.round((-1.2 - lane) / 1.0) + 1), gap: 1.0, rope: '#b3121a' } });
    B.item('rope-stanchions', r2(1.4), 0.006, r2(D / 2 + 1.55), 0, { collider: 'none', name: 'Fila (cordas)', params: { n: 3, gap: 1.0, rope: '#b3121a' } });
    // holofotes sobre a laje (somem junto com o telhado), varrendo o céu
    hl.forEach((x, i) => B.prop('pack:uc-searchlight', x, floors * FLOOR_H + 0.25, hz, 0, { name: 'Holofote', collider: 'none', level: floors, params: { color: i ? '#ffd0f4' : '#d6f8ff' }, extra: roofExtra }));
  };
  return { decorate, avoid };
}

// ------------------------------------------------------------------ 17. oficina
/** Portões de enrolar abertos (entrada + 2 laterais), capelas, placa e desgaste. Pós-processa as entidades de porta já geradas. */
export function decorGarage(title, { cyber = false, lite = false } = {}) {
  return (B, { W, D }) => {
    const Z = frontZ(D);
    for (const e of B.ents) {
      if (e.kind !== 'door' || (e.level || 0) > 0 || !e.a || !e.b) continue;
      const mine = /Portão|Porta de entrada|Entrada/i.test(e.name || '');
      if (!mine) continue;
      if (cyber && !/Portão/.test(e.name || '')) continue; // cyber: a entrada central segue com a porta automática
      e.height = 2.8; e.doorType = cyber ? 'metal' : 'rollup'; e.state = cyber ? 'closed' : 'open'; delete e.color;
    }
    for (const w of frontOpenings(B, D, 'door')) {
      if (cyber && !/Portão/.test(w.e.name || '')) continue;
      const ww = w.x1 - w.x0;
      if (cyber) B.item('uc-cy-doorframe', r2((w.x0 + w.x1) / 2), 0, Z, 0, { collider: 'none', params: { w: r2(ww), h: 2.8 } });
      else B.item('uc-rollup-hood', r2((w.x0 + w.x1) / 2), 0, Z, 0, { collider: 'none', params: { w: r2(ww), h: 2.8 } });
    }
    sign(B, W, D, title, { y: 0.98, bg: cyber ? '#0b0d14' : '#222831', color: cyber ? '#00e5ff' : '#ffd23f' });
    if (!cyber) { tintWalls(B, '#9c9b92'); dirtWalls(B, 1.5); } else dirtWalls(B, 1.2);
    void lite;
  };
}
