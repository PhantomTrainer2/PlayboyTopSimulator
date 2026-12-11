// V8 (D3b, decisão do dono 2026-12-10): casas geminadas COM interior ("sobrados"). Cada pack:city-rowhouse vira
// casco aberto (térreo de pedra + 1º andar, sempre desenhado: lodKeep) + topo (andares 2..F-1 e empena: entidade `roof`)
// + interior (pisos, escada, porta, mobília fundida por andar, baú, assentos) no grupo 'casa-*' (o cityLod esconde de longe).
// Roda DEPOIS de fitMedievalRelief: tudo em y absoluto. Dados puros (sem three.js): Node e navegador.
import { Builder, r3, linkFire } from '../engine/generators.js';
import { fuseDecor } from './towers.js';

const PI = Math.PI;
export const ROW_STAIR = { w: 1.0, len: 4.2, h: 3.0, steps: 14 };

/** Altura (m, acima da base da peça) do piso do térreo para o terreno não furar o piso: emula a grade quantizada de reliefTiles. */
export function rowFloorLift(terr, rel, h, Y) {
  const step = terr.size / (terr.res - 1), minX = terr.center[0] - terr.size / 2, minZ = terr.center[1] - terr.size / 2;
  const mh = terr.maxHeight, hR = mh * 1.25, hO = -mh * 0.25 + 0.01;
  const memo = new Map(), node = (i, j) => { const k = i * 4096 + j; let v = memo.get(k); if (v === undefined) { v = Math.round(Math.min(1, Math.max(0, (rel.at(minX + i * step, minZ + j * step) - hO) / hR)) * 255) / 255 * hR + hO; memo.set(k, v); } return v; };
  const c = Math.cos(h.th), s = Math.sin(h.th);
  let poke = 0;
  for (let a = 0; a <= 12; a++) for (let b = 0; b <= 12; b++) {
    const lx = -h.W / 2 + 0.3 + (h.W - 0.6) * a / 12, lz = -h.D / 2 + 0.45 + (h.D - 0.9) * b / 12;
    const x = h.x + lx * c + lz * s, z = h.z - lx * s + lz * c;
    const fx = (x - minX) / step, fz = (z - minZ) / step, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const n00 = node(i, j), n10 = node(i + 1, j), n01 = node(i, j + 1), n11 = node(i + 1, j + 1);
    // as duas triangulações possíveis da célula (a malha usa uma delas): vale a mais alta
    const t1 = tx + tz <= 1 ? n00 + (n10 - n00) * tx + (n01 - n00) * tz : n11 + (n01 - n11) * (1 - tx) + (n10 - n11) * (1 - tz);
    const t2 = tx >= tz ? n00 + (n10 - n00) * tx + (n11 - n10) * tz : n00 + (n01 - n00) * tz + (n11 - n01) * tx;
    poke = Math.max(poke, t1 - Y, t2 - Y);
  }
  return r3(Math.max(0.05, Math.ceil((poke + 0.04) / 0.05) * 0.05));
}

/**
 * Converte h.e (pack:city-rowhouse já no relevo) em sobrado. g = altura do piso do térreo sobre a base da peça.
 * → { gid, ents (novas), rooms [{L,x0,x1,z0,z1,B,y}], obs [{L,x0,x1,z0,z1}], seats [prop], B }
 */
export function buildRowInterior(h, { g, lit, candles = lit, uid, itemBox }) {
  const e = h.e, p = e.params, W = +p.w, D = +p.d, F = p.floors | 0, jet = +p.jet, seed = p.seed | 0;
  const Y = e.position[1], sg = seed % 2 ? 1 : -1, dx = -sg * W * 0.22;   // porta do lado oposto à escada (a vitrine fica do lado da escada)
  const gid = uid('casa-');
  Object.assign(e, { name: 'Casa geminada (sobrado)', groupId: gid, level: 0, collider: 'none', lodKeep: true });
  e.params = { ...p, open: 1, g };
  const B = new Builder({ groupId: gid, origin: [e.position[0], e.position[2]], rotation: e.rotation[1] * 180 / PI, baseY: Y + g, theme: 'medieval' });
  const ST = ROW_STAIR, sx = sg * (W / 2 - 0.8), zb = D / 2 - 1.25;
  // topo: andares 2..F-1 + empena (entidade `roof`: some ao entrar / no corte de andar); base no teto do 1º andar
  const top = B.prop('pack:city-rowhouse-top', 0, 6, 0, 0, { name: 'Andares de cima e telhado', collider: 'none', level: 2, surface: 'tile', params: { w: W, d: D, floors: F, seed, tone: p.tone, jet, pulley: p.pulley }, extra: { roof: true, roofHidden: false } });
  const cs = [[-W / 2, -D / 2], [W / 2, -D / 2], [W / 2, D / 2 + jet * (F - 1)], [-W / 2, D / 2 + jet * (F - 1)]].map(([x, z]) => B.P(x, z));
  top.footprint = { minX: r3(Math.min(...cs.map(q => q[0])) - 0.4), maxX: r3(Math.max(...cs.map(q => q[0])) + 0.4), minZ: r3(Math.min(...cs.map(q => q[1])) - 0.4), maxZ: r3(Math.max(...cs.map(q => q[1])) + 0.4), bottom: r3(Y), top: r3(Y + g + 3 * F + Math.min(W * 0.78, 6.4)) };
  // pisos (peça da cidade: material compartilhado) e escada (peça com extra.stairs)
  B.prop('pack:city-rowhouse-floor', 0, 0, 0, 0, { name: 'Piso do térreo', collider: 'none', level: 0, surface: 'wood', params: { w: W, d: D, jet, lv: 0, sg } });
  B.prop('pack:city-rowhouse-floor', 0, 3, 0, 0, { name: 'Piso do sobrado', collider: 'none', level: 1, surface: 'wood', params: { w: W, d: D, jet, lv: 1, sg } });
  B.prop('pack:city-rowhouse-stairs', sx, 0, zb, PI, { name: 'Escada do sobrado', collider: 'box', level: 0, surface: 'wood', params: { w: ST.w, length: ST.len, height: ST.h, steps: ST.steps }, extra: { stairs: { fromLevel: 0, toLevel: 1, bottom: B.V(sx, 0, zb + 0.55), top: B.V(sx, ST.h, zb - ST.len - 0.55) } } });
  const door = B.door([dx - 0.7, D / 2 - 0.225], [dx + 0.7, D / 2 - 0.225], { name: 'Porta da casa', height: 2.2, color: '#5e3c22' });
  door.lodKeep = true; door.hostProp = true;   // fachada: portas de fora ficam (o LOD as tiraria de longe); o vão é do casco (peça): validate.js não acusa 'porta fora de parede'
  // mobília (local; y = altura sobre o piso do térreo)
  const xi = W / 2 - 0.3, zi = D / 2 - 0.45, layout = [], furn = [];
  const put = (id, L, x, z, rot = 0, o = {}) => { const m = B.item(id, x, L * 3 + 0.02, z, rot, { level: L, ...o }); layout.push({ id, L, x, z, rot }); return m; };
  const mark = () => B.ents.length;
  const f0 = mark();
  const fh = put('fireplace', 0, -sg * (xi - 1.1), -zi + 0.5, 0, { name: 'Lareira' });
  put('table-long', 0, -sg * (xi - 1.5), -0.6, 0, { name: 'Mesa da família' });
  put('cupboard-old', 0, -sg * (xi - 0.25), D / 2 - 2.2, sg * PI / 2);
  put('barrel-wine', 0, sg * (xi - 0.4), -zi + 0.4, 0);
  put('sack', 0, sg * (xi - 0.35), -zi + 1.15, 0.3);
  put('bed-medieval', 1, -sg * (W / 2 - 1.0), -D / 2 + 1.3, 0);
  if (W >= 7.2) put('bed-medieval', 1, -sg * (W / 2 - 2.75), -D / 2 + 1.3, 0);
  put('wardrobe-old', 1, sg * (W / 2 - 0.9), -D / 2 + 0.55, 0);
  put('rug', 1, -sg * (W / 2 - 1.4), 0.9, 0, { collider: 'none' });
  put('candelabra', 1, -sg * (W / 2 - 0.45), -D / 2 + 2.75, 0);
  // V8 (dono 2026-12-10: 'clarear o andar de cima'): velas do candelabro acesas em toda casa (luz curta e quente; o orçamento de
  // luzes do motor fica fixo: só as mais próximas acendem, então longe não custa nada e nenhum programa novo)
  if (candles) B.light(-sg * (W / 2 - 1.1), 3 + 1.9, -D / 2 + 2.75, { kelvin: 2200, intensity: 5.5, distance: 10, animation: 'flicker', name: 'Velas do sobrado' });
  furn.push(...B.ents.splice(f0));
  if (lit) {   // casas com fumaça na chaminé (monDetails): lareira acesa (luz curta + fogo; 'fire' já existe no mapa: nenhum programa novo)
    const lt = B.light(-sg * (xi - 1.1), 0.75, -zi + 1.1, { kelvin: 1900, intensity: 3, distance: 5, animation: 'flicker', name: 'Lareira acesa' });
    const em = B.emitter(-sg * (xi - 1.1), 0.2, -zi + 0.5, { size: [0.5, 0.7, 0.5], intensity: 0.6, name: 'Fogo da lareira' });
    linkFire(fh, lt, em);
  }
  // assentos e baú soltos (sentar / saquear); a mobília restante vira 1 entidade por andar (pack:tower-decor)
  const seats = [
    put('bench-wood', 0, -sg * (xi - 1.5), 0.15, PI),
    put('stool', 0, -sg * (xi - 1.5), -1.35, 0),
    put('chair-wood', 1, -sg * (W / 2 - 1.6), D / 2 + jet - 1.1, PI),
  ];
  put('chest-drawers-old', 1, -sg * (W / 2 - 0.45), 0.9, sg * PI / 2, { name: 'Cômoda' });
  const fused = fuseDecor(furn, gid).map(f => { if (f.primitive === 'pack:tower-decor') f.name = f.level ? 'Mobília do sobrado' : 'Mobília do térreo'; return f; });
  // cômodos (sem a coluna da escada) e obstáculos para pôr os moradores (freeIn)
  const xa = sg > 0 ? -xi : -(W / 2 - 1.45), xb = sg > 0 ? W / 2 - 1.45 : xi;
  const rooms = [
    { L: 0, type: 'hall', x0: xa, x1: xb, z0: -zi, z1: zi, B, y: r3(Y + g) },
    { L: 1, type: 'bedroom', x0: sg > 0 ? -(W / 2 - 0.2) : xa, x1: sg > 0 ? xb : W / 2 - 0.2, z0: -D / 2 + 0.2, z1: D / 2 + jet - 0.2, B, y: r3(Y + g + 3) },
  ];
  const obs = layout.map(it => ({ L: it.L, ...itemBox(it.id, it.x, it.z, it.rot, 0.25) }));
  for (const L of [0, 1]) obs.push({ L, x0: sg * (W / 2 - 1.45) - (sg > 0 ? 0 : 1.2), x1: sg * (W / 2 - 1.45) + (sg > 0 ? 1.2 : 0), z0: zb - ST.len - 0.8, z1: zb + 0.8 });
  obs.push({ L: 0, x0: dx - 1, x1: dx + 1, z0: D / 2 - 1.6, z1: D / 2 });
  return { gid, B, ents: [...B.ents, ...fused], fh, rooms, obs, seats, top };
}
