// V7 (pacote W2f, item 30) — hospital de verdade: planta de vários andares (núcleo de escada e elevador à esquerda,
// corredor central com alas dos dois lados). Térreo: recepção com balcão e sala de espera (bancos e TV), pronto-socorro
// com boxes e cortinas (entrada da ambulância coberta), raio-X/tomografia, farmácia, laboratório, necrotério, banheiros.
// Andares de cima: UTI, enfermarias, quartos, posto de enfermagem, centro cirúrgico escuro (foco por cone, sem luz real),
// paramentação, consultórios, sala dos médicos, administração. Telhado: heliponto (moderno).
// Usado por establishments.js (genHospital, lote da cidade via assemblePlaced). Dados e mobília: sem THREE aqui.
import { registerRoomType, registerFootprints, stairCore, bySize, snapTo, r3, FLOOR_H, itemBox, SIGN_Y_WALL } from '../engine/generators.js';
import { hallLights, wallMany } from './establishments.js';
import { HOSP_FOOTPRINTS } from '../places/assetsHospital.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { uniqueName } from './npcNames.js'; // W5: nomes únicos por mapa
import { healthMedia } from '../characters/paint/health.js'; // V7 (W2j, 30): uniforme de saúde por papel

registerFootprints(HOSP_FOOTPRINTS);
const T = (type, def) => registerRoomType(type, def);
/** Cômodo de hospital: uma luz real por padrão (salas com lights próprio sobrepõem). */
/** Gente por tipo de cômodo (V7 W2j): preenchido no fim deste arquivo; roda depois da mobília do cômodo. */
const PEOPLE = {};
const H = (type, def) => T(type, { lights: fixture, ...def, furnish: ctx => { heliClear(ctx); def.furnish(ctx); PEOPLE[type]?.(ctx); } });

/**
 * V7 (Z, desempenho): luz de teto SEM luz real (só a lâmpada/lustre, que é desenho e brilha com o circuito). Cada luz
 * real custa no shader de todo pixel da cena; o hospital tinha uma por cômodo. Luz real só nas salas críticas (oneLight).
 */
const fixture = c => {
  const { B, rect: r, L, by, modern, circuit } = c;
  const x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2;
  if (modern) B.item('ceiling-lamp', x, by + 0.05, z, 0, { level: L, collider: 'none', circuit });
  else B.item('chandelier', x, by, z, 0, { level: L, collider: 'none', name: 'Lustre do hospital' });
};
/** Uma luz real por sala crítica (pronto-socorro, UTI): teto moderno; candelabro medieval. */
const oneLight = c => {
  const { B, rect: r, L, by, modern, circuit } = c;
  const x = (r.x0 + r.x1) / 2, z = (r.z0 + r.z1) / 2;
  if (modern) {
    B.light(x, by + 2.65, z, { kelvin: 5500, intensity: 4.5, distance: 9, level: L, name: 'Luz do teto', circuit });
    B.item('ceiling-lamp', x, by + 0.05, z, 0, { level: L, collider: 'none', circuit });
  } else {
    // V7-Y (6, QA v6d): a luz medieval agora tem fonte visível (lustre de velas no teto, como o ceiling-lamp do moderno);
    // antes era uma luz no ar ("luz sem fonte · Candelabro" na vila)
    B.item('chandelier', x, by, z, 0, { level: L, collider: 'none', name: 'Lustre do hospital' });
    B.light(x, by + 2.6, z, { kelvin: 1900, intensity: 4, distance: 8, level: L, name: 'Candelabro', animation: 'flicker' });
  }
};
/** V7 (Z): corredor sem luz real: painéis (moderno) ou lustres (medieval) a cada 4,5 m, sem luz própria. */
const corridorLights = c => {
  const { F, rect: r, modern, circuit } = c;
  const long = r.x1 - r.x0 >= r.z1 - r.z0;
  const len = long ? r.x1 - r.x0 : r.z1 - r.z0;
  const z = (r.z0 + r.z1) / 2, x = (r.x0 + r.x1) / 2;
  for (let k = 0; 2 + 4.5 * k < len - 1; k++) {
    const t = r.x0 + 2 + 4.5 * k, s = r.z0 + 2 + 4.5 * k;
    if (long) F.deco(modern ? 'ceiling-panel' : 'chandelier', t, z, 0, { circuit });
    else F.deco(modern ? 'ceiling-panel' : 'chandelier', x, s, Math.PI / 2, { circuit });
  }
};
/** Placa de letreiro na parede (o mesmo letreiro das lojas), à altura de 2,3 m. */
const sign = (F, x, z, rot, text, color, bg) => F.deco('store-sign', x, z, rot, { y: SIGN_Y_WALL, params: { text, color, bg } });
/** Camas em fila na parede do fundo (cabeceira junto à parede): devolve as posições. */
const bays = (F, id, n, z0Off = 0.2) => {
  const i = F.inner;
  return F.grid(id, { x0: i.x0 + 0.5, x1: i.x1 - 0.5, z0: i.z0 + z0Off, z1: i.z0 + 2.5, rot: 0, gapX: 1.4, gapZ: 0, max: n });
};

// ------------------------------------------------------------------ ajudantes de mobília (W5: salas grandes equipadas)
/** Heliponto do telhado (preenchido em hospitalPlan): nenhuma mobília entra na sombra do círculo do H, no último andar. */
let HELI = null;
function heliClear(ctx) {
  const h = HELI, F = ctx.F;
  if (!h || !ctx.modern || ctx.L !== h.L || !F) return;
  const i = F.inner;
  if (h.x + h.r < i.x0 || h.x - h.r > i.x1 || h.z + h.r < i.z0 || h.z - h.r > i.z1) return;
  // o círculo vira faixas horizontais de 0,6 m (largura da faixa = corda mais larga dentro dela)
  for (let z = h.z - h.r; z < h.z + h.r - 0.01; z += 0.6) {
    const zb = Math.min(z + 0.6, h.z + h.r);
    const dz = z <= h.z && zb >= h.z ? 0 : Math.min(Math.abs(z - h.z), Math.abs(zb - h.z));
    const hw = Math.sqrt(Math.max(0, h.r * h.r - dz * dz));
    F.reserve({ x0: h.x - hw, x1: h.x + hw, z0: z, z1: zb });
  }
}
/** Largura e profundidade (m) de um item pelo pacote de pegadas (mesma tabela do Furnisher). */
const dimOf = id => { const b = itemBox(id, 0, 0, 0); return [b.x1 - b.x0, b.z1 - b.z0]; };
/** Itens altos: não entram na frente de janela. */
const TALL = new Set(['medical-cabinet', 'filing-cabinet', 'bookshelf-modern', 'fridge', 'hosp-supply-cabinet', 'hosp-scrub-sink']);
const SIDE_ROT = { back: 0, front: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 };
const FAR_SIDE = { back: 'front', front: 'back', left: 'right', right: 'left' };
/** Lado da parede da porta do corredor: fileira da frente (z > 0) abre para o fundo (z0), fileira de trás abre para a frente (z1). */
const doorSide = F => { const r = F.room; if (r.face) return (r.openings || [])[0]?.side || r.face; /* V8 (P17): planta em L/H: lado da porta de verdade (ou o do plano) */ return r.z0 >= 1.4 ? 'back' : r.z1 <= -1.4 ? 'front' : (r.openings || [])[0]?.side || 'back'; };
/** Os dois lados perpendiculares à parede da porta. */
const sideWalls = ds => (ds === 'back' || ds === 'front' ? ['left', 'right'] : ['back', 'front']);
/**
 * Fila de itens colados a uma parede (encostados, virados para dentro), um depois do outro. dir 1 = do começo da parede;
 * dir -1 = do fim para trás. Pula trechos ocupados (porta, passagem reservada) em passos de 0,25 m e não passa de janela
 * com item alto. Devolve os registros colocados.
 */
function wallRow(F, side, ids, { dir = 1, gap = 0.08 } = {}) {
  const i = F.inner, horiz = side === 'back' || side === 'front';
  const lo = (horiz ? i.x0 : i.z0) + 0.3, hi = (horiz ? i.x1 : i.z1) - 0.3;
  const wins = (F.room.windows || []).filter(w => w.side === side);
  const out = [];
  let t = dir > 0 ? lo : hi;
  for (const id of ids) {
    const [w, d] = dimOf(id);
    let r = null;
    while (!r && (dir > 0 ? t + w <= hi + 0.01 : t - w >= lo - 0.01)) {
      const c = dir > 0 ? t + w / 2 : t - w / 2;
      if (!(TALL.has(id) && wins.some(wn => wn.t0 < c + w / 2 + 0.1 && wn.t1 > c - w / 2 - 0.1))) {
        const x = horiz ? c : side === 'left' ? i.x0 + d / 2 : i.x1 - d / 2;
        const z = horiz ? (side === 'back' ? i.z0 + d / 2 : i.z1 - d / 2) : c;
        r = F.place(id, x, z, SIDE_ROT[side], {});
      }
      if (!r) t += dir * 0.25;
    }
    if (!r) break;
    out.push(r);
    t += dir * (w + gap);
  }
  return out;
}
/** Reserva (só no chão, sem criar objeto) uma passagem de 1,4 m da porta até o centro: reto para dentro e depois até o meio. */
function keepPaths(F, w = 1.4) {
  const i = F.inner, cx = (i.x0 + i.x1) / 2, cz = (i.z0 + i.z1) / 2, h = w / 2;
  for (const op of F.room.openings || []) {
    const [px, pz] = F.doorPoint(op, 0.3);
    if (op.side === 'back' || op.side === 'front') {
      F.reserve({ x0: px - h, x1: px + h, z0: Math.min(pz, cz) - h, z1: Math.max(pz, cz) + h });
      F.reserve({ x0: Math.min(px, cx) - h, x1: Math.max(px, cx) + h, z0: cz - h, z1: cz + h });
    } else {
      F.reserve({ x0: Math.min(px, cx) - h, x1: Math.max(px, cx) + h, z0: pz - h, z1: pz + h });
      F.reserve({ x0: cx - h, x1: cx + h, z0: Math.min(pz, cz) - h, z1: Math.max(pz, cz) + h });
    }
  }
}
/** Primeiro ponto da lista onde o item cabe (pad = folga reservada em volta). */
const placeFirst = (F, id, rot, cands, o = {}) => { for (const [x, z] of cands) { const r = F.place(id, x, z, rot, o); if (r) return r; } return null; };

// ------------------------------------------------------------------ salas grandes (W5)
/** Consultório amplo: mesa com computador e cadeiras de visita, área de exame (maca e soro), armários e estantes nas paredes laterais. */
function doctorOffice(ctx) {
  const { F } = ctx, i = F.inner;
  const cx = (i.x0 + i.x1) / 2, cz = (i.z0 + i.z1) / 2, ds = doorSide(F), [s1, s2] = sideWalls(ds), far = FAR_SIDE[ds];
  keepPaths(F);
  // mesa de trabalho (o médico fica do lado -z, de frente para a mesa; computador virado para ele; visitas do lado +z)
  const dsk = placeFirst(F, 'desk-office', 0, [[cx - 3.0, cz - 2.2], [cx - 3.0, cz + 2.4], [cx + 3.0, cz - 2.2], [cx + 3.0, cz + 2.4], [cx - 2.2, cz - 3.6], [cx + 2.2, cz + 3.6]], { pad: 0.8 });
  if (dsk) {
    F.deco('computer', dsk.x - 0.25, dsk.z, Math.PI, { y: 0.76 });
    for (const dx of [-0.4, 0.4]) F.place('chair-modern', dsk.x + dx, dsk.z + 0.95, Math.PI, { force: true });
  }
  // área de exame: maca com soro ao lado
  const st = placeFirst(F, 'stretcher', Math.PI / 2, [[cx + 3.0, cz + 0.4], [cx + 3.0, cz - 2.6], [cx - 3.0, cz + 3.4], [cx + 3.0, cz + 3.4]], { pad: 0.9 });
  if (st) F.place('iv-stand', st.x - 1.2, st.z + 0.15, 0, { force: true });
  wallRow(F, s1, ['hosp-supply-cabinet', 'hosp-supply-cabinet', 'medical-cabinet', 'filing-cabinet', 'filing-cabinet']);
  wallRow(F, s2, ['bookshelf-modern', 'bookshelf-modern', 'commercial-sink', 'potted-plant']);
  wallRow(F, far, ['potted-plant'], { dir: -1 });
  const v = F.wallSpot(0.9, 0.08, false, [s1, s2]);
  if (v) F.deco('xray-viewer', v.x, v.z, v.rot, {});
}

/** Banco de sangue: espera com bancos e TV perto da porta; no fundo, poltronas de doação com soro; bancadas e geladeiras nas laterais. */
function bloodBank(ctx) {
  const { F } = ctx, i = F.inner;
  const cx = (i.x0 + i.x1) / 2, ds = doorSide(F) === 'front' ? 'front' : 'back', s1 = 'left', s2 = 'right';
  keepPaths(F);
  const zAt = d => (ds === 'back' ? i.z0 + d : i.z1 - d); // coordenada a d metros da parede da porta
  const toDoor = ds === 'back' ? Math.PI : 0;
  // espera: duas fileiras de bancos virados para a parede da porta (onde fica a TV)
  for (const d of [2.6, 4.2]) for (const dx of [-2.6, 0, 2.6]) F.place('waiting-chairs', cx + dx, zAt(d), toDoor, { pad: 0.1 });
  const tv = F.wallSpot(1.2, 0.12, false, [ds]);
  if (tv) F.deco('hosp-tv', tv.x, tv.z, tv.rot, {});
  // doação: 4 poltronas em linha ao fundo (viradas para a parede das bancadas), soro ao lado de cada uma
  for (let k = 0; k < 4; k++) {
    const x = i.x0 + 2.4 + k * 2.4;
    if (F.place('chair-modern', x, zAt(9.2), -Math.PI / 2, { pad: 0.35 })) F.place('iv-stand', x + 0.65, zAt(9.2), 0, { force: true });
  }
  wallRow(F, s1, ['hosp-lab-bench', 'hosp-lab-bench', 'hosp-supply-cabinet']);
  wallRow(F, s2, ['fridge', 'fridge', 'commercial-sink', 'hosp-supply-cabinet']);
  wallRow(F, FAR_SIDE[ds], ['potted-plant'], { dir: -1 });
  wallRow(F, FAR_SIDE[ds], ['potted-plant']);
}

// ------------------------------------------------------------------ cômodos
H('hosp-lobby', { label: 'Recepção e sala de espera', hub: true, floor: { modern: 'marble', medieval: 'stone' }, lights: c => hallLights(c, 1), furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  if (modern) {
    // balcão de atendimento de frente para a porta de entrada (atendente atrás dele, em tarefa: bloco 2)
    F.place('reception-desk', i.x0 + 2.6, i.z1 - 3.0, Math.PI, { pad: 0.2 });
    // TV na parede do fundo e fileiras de bancos de espera voltados para ela
    const tv = F.wallSpot(1.2, 0.12, false, ['back']);
    if (tv) F.deco('hosp-tv', tv.x, tv.z, tv.rot, {});
    F.grid('waiting-chairs', { x0: i.x0 + 5.0, x1: i.x1 - 0.8, z0: i.z0 + 1.6, z1: i.z0 + 4.6, rot: Math.PI, gapX: 0.6, gapZ: 1.0, max: 10 });
    wallMany(F, ['potted-plant', 'vending-machine', 'potted-plant', 'trash-can'], 3);
    sign(F, (i.x0 + i.x1) / 2, i.z0 + 0.04, 0, 'RECEPÇÃO', '#ffffff', '#c81d25');
  } else {
    F.place('table-long', i.x0 + 2.6, i.z1 - 3.0, Math.PI, { pad: 0.2 });
    F.grid('bench-wood', { x0: i.x0 + 5.0, x1: i.x1 - 0.8, z0: i.z0 + 1.6, z1: i.z0 + 4.6, rot: Math.PI, gapX: 0.6, gapZ: 1.0, max: 8 });
    wallMany(F, ['candelabra', 'shelf-potions', 'candelabra'], 2);
  }
} });

H('hosp-corridor', { label: 'Corredor do hospital', hub: true, windows: false, floor: { modern: 'tiles', medieval: 'stone' }, lights: corridorLights, furnish(ctx) {
  const { F, modern } = ctx;
  // cadeiras de rodas e macas estacionadas junto às paredes (ninguém andando sozinho: itens parados)
  if (modern) wallMany(F, ['wheelchair', 'potted-plant', 'stretcher', 'hosp-crash-cart', 'wheelchair', 'potted-plant'], 5);
  else wallMany(F, ['bench-wood', 'candelabra', 'banner'], 3);
} });

H('hosp-er', { label: 'Pronto-socorro', leaf: true, floor: { modern: 'tiles', medieval: 'stone' }, lights: oneLight, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  // boxes: maca, soro e monitor por leito; cortina separando um box do outro
  const beds = bays(F, modern ? 'hospital-bed' : 'bed-medieval', 3);
  beds.forEach((b, k) => {
    if (modern) {
      F.place('iv-stand', b.x + 0.7, b.z + 0.6, 0, {});
      F.place('heart-monitor', b.x - 0.1, i.z0 + 0.35, 0, {});
    }
    if (k < beds.length - 1) {
      const nx = beds[k + 1].x, mx = (b.x + nx) / 2;
      if (modern) F.place('privacy-curtain', mx, i.z0 + 1.4, Math.PI / 2, { pad: 0.05 });
    }
  });
  if (modern) {
    wallMany(F, ['medical-cabinet', 'hosp-crash-cart', 'stretcher', 'wheelchair', 'commercial-sink'], 4);
    sign(F, (i.x0 + i.x1) / 2, i.z0 + 0.04, 0, 'PRONTO-SOCORRO', '#ffffff', '#c81d25');
  } else wallMany(F, ['shelf-potions', 'cauldron', 'candelabra'], 2);
} });

H('hosp-imaging', { label: 'Raio-X e tomografia', leaf: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  if (modern) {
    // tomógrafo no centro, braço de raio-X junto a uma parede, negatoscópio e posto de comando
    F.centerItem('hosp-ct');
    keepPaths(F); // W5: passagem da porta até o tomógrafo
    F.wallItem('hosp-xray-arm', { sides: ['left', 'right'] });
    const v = F.wallSpot(0.9, 0.08, false, ['back', 'front']);
    if (v) F.deco('xray-viewer', v.x, v.z, v.rot, {});
    wallMany(F, ['desk-office', 'medical-cabinet', 'office-chair'], 2);
    // W5: armários clínicos, arara de aventais de chumbo, cadeiras de espera e plantas nos cantos
    const ds = doorSide(F), [s1, s2] = sideWalls(ds);
    wallRow(F, s1, ['hosp-supply-cabinet', 'clothes-rack', 'hosp-supply-cabinet']);
    wallRow(F, s2, ['waiting-chairs'], { dir: -1 });
    wallRow(F, FAR_SIDE[ds], ['potted-plant'], { dir: -1 });
    wallRow(F, FAR_SIDE[ds], ['potted-plant']);
    sign(F, (i.x0 + i.x1) / 2, i.z0 + 0.04, 0, 'RAIO-X', '#ffffff', '#1d4f7a');
  } else {
    F.centerItem('table-long');
    wallMany(F, ['shelf-potions', 'candelabra', 'bookshelf-old'], 2);
  }
} });

H('hosp-lab', { label: 'Laboratório', leaf: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) {
    wallMany(F, ['hosp-lab-bench', 'hosp-lab-bench', 'fridge', 'commercial-sink', 'bookshelf-modern'], 4);
    F.centerItem('hosp-lab-bench');
  } else { F.centerItem('table-long'); wallMany(F, ['shelf-potions', 'shelf-potions', 'cauldron'], 3); }
} });

H('hosp-morgue', { label: 'Necrotério', leaf: true, windows: false, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  if (modern) {
    wallMany(F, ['hosp-morgue-wall', 'hosp-morgue-wall', 'commercial-sink'], 3);
    F.grid('stretcher', { x0: i.x0 + 1.4, x1: i.x1 - 1.4, z0: i.z0 + 1.2, z1: i.z1 - 1.2, rot: 0, gapX: 1.4, gapZ: 1.0, max: 2 });
  } else wallMany(F, ['crate-wood', 'crate-wood', 'barrel-wine'], 3);
} });

H('hosp-icu', { label: 'UTI', leaf: true, floor: { modern: 'tiles', medieval: 'stone' }, lights: oneLight, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  if (modern) {
    // leitos junto às paredes, cada um com respirador ao lado e monitor cardíaco
    for (let k = 0; k < 4; k++) {
      const s = F.wallItem('hospital-bed', { sides: ['left', 'right', 'back'] });
      if (!s) break;
      F.place('hosp-ventilator', s.x + Math.cos(s.rot) * 0.85, s.z + Math.sin(s.rot) * 0.85, s.rot, {});
      F.place('iv-stand', s.x - Math.cos(s.rot) * 0.7, s.z - Math.sin(s.rot) * 0.7, 0, {});
    }
    F.wallItem('heart-monitor', { sides: ['left', 'right', 'back'] });
    F.centerItem('desk-office');
    wallMany(F, ['medical-cabinet', 'medical-cabinet', 'heart-monitor'], 3);
    sign(F, (i.x0 + i.x1) / 2, i.z0 + 0.04, 0, 'UTI', '#ffffff', '#1d4f7a');
  } else { wallMany(F, ['bed-medieval', 'bed-medieval', 'shelf-potions', 'candelabra'], 4); }
} });

H('hosp-room', { label: 'Quarto', leaf: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) {
    F.wallItem('hospital-bed', { sides: ['back'] });
    F.wallItem('nightstand');
    F.wallItem('armchair');
    wallMany(F, ['iv-stand', 'potted-plant', 'hosp-tv'], 2);
  } else wallMany(F, ['bed-medieval', 'chest-drawers-old', 'chair-wood'], 3);
} });

H('hosp-nurses', { label: 'Posto de enfermagem', leaf: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) {
    F.centerItem('reception-desk');
    wallMany(F, ['medical-cabinet', 'fridge', 'medical-cabinet', 'heart-monitor', 'hosp-crash-cart'], 3);
  } else wallMany(F, ['table-long', 'shelf-potions', 'candelabra'], 2);
} });

H('hosp-or', { label: 'Centro cirúrgico (escuro)', leaf: true, windows: false, lights: () => {}, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  // sala escura: sem luz real; o foco cirúrgico é a lâmpada de teto + um cone de luz sobre a mesa
  if (modern) {
    const t = F.centerItem('operating-table');
    if (t) {
      F.deco('surgical-lamp', t.x, t.z, 0, {});
      F.deco('hosp-spot-cone', t.x, t.z, 0, { y: 0.85 });
    }
    keepPaths(F); // W5: passagem da porta até a mesa (nada de equipamento no caminho)
    const ds = doorSide(F), [s1, s2] = sideWalls(ds), far = FAR_SIDE[ds];
    if (t) {
      // em volta da mesa (eixo local: x = direita da mesa, z = para os pés): anestesia e monitor na cabeceira, carrinhos de instrumentos aos pés
      // (se a passagem da porta passa por ali, o item vai para o próximo ponto da lista)
      const put = (id, spots, dr = 0) => { for (const [lx, lz] of spots) { const r = F.place(id, t.x + Math.cos(t.rot) * lx + Math.sin(t.rot) * lz, t.z - Math.sin(t.rot) * lx + Math.cos(t.rot) * lz, t.rot + dr, { pad: 0.05 }); if (r) return r; } return null; };
      put('hosp-anesthesia', [[-0.95, -1.55], [0.95, -1.55], [-1.9, -1.0], [1.9, -1.0]]);
      put('heart-monitor', [[0.95, -1.5], [-0.95, -1.5], [1.9, -0.5], [-1.9, -0.5]]);
      put('hosp-instr-cart', [[1.2, 1.45], [-1.2, 1.45], [1.9, 0.9]], Math.PI);
      put('hosp-instr-cart', [[-1.2, 1.3], [1.2, 1.3], [-1.9, 0.9]], Math.PI);
      put('iv-stand', [[1.75, -0.4], [-1.75, -0.4], [1.75, 0.5]]);
    }
    // paredes: armários clínicos e carrinho de emergência de um lado; pia de escovação, bancada e armários do outro
    wallRow(F, s1, ['hosp-supply-cabinet', 'hosp-supply-cabinet', 'medical-cabinet', 'hosp-supply-cabinet', 'hosp-crash-cart']);
    wallRow(F, s2, ['hosp-scrub-sink', 'prep-table', 'hosp-supply-cabinet', 'hosp-supply-cabinet']);
    wallRow(F, far, ['hosp-ventilator', 'hosp-crash-cart']);
    for (let k = 0; k < 2; k++) { const v = F.wallSpot(0.9, 0.08, false, [ds]); if (v) F.deco('xray-viewer', v.x, v.z, v.rot, {}); }
  } else {
    F.centerItem('table-long');
    wallMany(F, ['candelabra', 'shelf-potions', 'brazier'], 3);
  }
} });

H('hosp-prep', { label: 'Paramentação', leaf: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) wallMany(F, ['commercial-sink', 'commercial-sink', 'medical-cabinet', 'clothes-rack'], 3);
  else wallMany(F, ['table-long', 'barrel-wine'], 2);
} });

H('hosp-lounge', { label: 'Sala dos médicos', leaf: true, floor: { modern: 'carpet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) {
    F.tableSet('dining-table', 'chair-modern', 4, null, { food: ['food-coffee'] });
    wallMany(F, ['fridge', 'sofa', 'potted-plant', 'coffee-table'], 3);
  } else { F.tableSet('table-long', 'bench-wood', 4, null, {}); wallMany(F, ['barrel-wine', 'chest-drawers-old'], 2); }
} });

H('hosp-admin', { label: 'Administração', leaf: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  if (modern) {
    F.grid('desk-office', { x0: i.x0 + 0.8, x1: i.x1 - 0.8, z0: i.z0 + 0.8, z1: i.z0 + 2.4, rot: 0, gapX: 1.2, gapZ: 0.8, max: 3 });
    wallMany(F, ['filing-cabinet', 'filing-cabinet', 'bookshelf-modern', 'potted-plant'], 3);
  } else wallMany(F, ['bookshelf-old', 'chest-drawers-old', 'table-long'], 3);
} });

// enfermaria e consultório do hospital (V7 W2j): mesma mobília das versões gerais, mas tipo próprio (as pessoas são deste arquivo)
H('hosp-ward', { label: 'Enfermaria', leaf: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  for (let k = 0; k < 4; k++) {
    const s = F.wallItem(modern ? 'hospital-bed' : 'bed-medieval', { sides: ['back', 'front'] });
    if (!s) break;
    if (modern) { const off = (k % 2 ? -1 : 1) * 0.75; F.place('iv-stand', s.x + off * Math.cos(s.rot), s.z - off * Math.sin(s.rot), 0, {}); }
  }
  if (modern) wallMany(F, ['heart-monitor', 'medical-cabinet', 'privacy-curtain']); else wallMany(F, ['shelf-potions', 'cauldron', 'candelabra']);
} });
H('hosp-doctor', { label: 'Consultório', leaf: true, floor: { modern: 'parquet', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  if (modern) doctorOffice(ctx);
  else wallMany(F, ['table-long', 'bookshelf-old', 'shelf-potions', 'chair-wood']);
} });

// V8 (W2 D1): mais tipos de sala. Maternidade (leito de parto e berços), pediatria (berços e caixas de brinquedos) e
// banco de sangue (geladeiras, cadeiras de doação). Entram trocando um cômodo de cada andar (ROW), sem aumentar a conta.
H('hosp-maternity', { label: 'Maternidade', leaf: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  if (modern) {
    // dois leitos de parto (cada um com soro) e berços nas paredes laterais
    for (const b of bays(F, 'hospital-bed', 2)) F.place('iv-stand', b.x + 0.7, b.z + 0.6, 0, {});
    for (let k = 0; k < 2; k++) if (!F.wallItem('hosp-crib', { sides: ['left', 'right'] })) break;
    wallMany(F, ['medical-cabinet', 'potted-plant', 'heart-monitor'], 3);
    sign(F, (i.x0 + i.x1) / 2, i.z0 + 0.04, 0, 'MATERNIDADE', '#ffffff', '#d6497a');
  } else wallMany(F, ['bed-medieval', 'chest-drawers-old', 'candelabra'], 3);
} });

H('hosp-pediatric', { label: 'Pediatria', leaf: true, floor: { modern: 'tiles', medieval: 'planks' }, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  if (modern) {
    bays(F, 'hosp-crib', 2);
    bays(F, 'hospital-bed', 1); // leito de criança internada (o paciente deitado, como nas outras enfermarias)
    wallMany(F, ['hosp-toybox', 'hosp-toybox', 'potted-plant'], 3);
    F.wallItem('chair-modern', { sides: ['back', 'front'] });
    sign(F, (i.x0 + i.x1) / 2, i.z0 + 0.04, 0, 'PEDIATRIA', '#ffffff', '#2a9d8f');
  } else wallMany(F, ['bed-medieval', 'bench-wood', 'candelabra'], 3);
} });

H('hosp-bloodbank', { label: 'Banco de sangue', leaf: true, floor: { modern: 'tiles', medieval: 'stone' }, furnish(ctx) {
  const { F, modern } = ctx;
  const i = F.inner;
  if (modern) {
    bloodBank(ctx);
    sign(F, (i.x0 + i.x1) / 2, i.z0 + 0.04, 0, 'BANCO DE SANGUE', '#ffffff', '#8e1d22');
  } else wallMany(F, ['barrel-wine', 'shelf-potions', 'candelabra'], 3);
} });

// ------------------------------------------------------------------ pessoas (V7 W2j, 30)
// Cada pessoa é um NPC (token) com o papel (npc.role), o uniforme do papel (healthMedia, só moderno) e um clip fixo
// (clinic.anim, lido por mods/clinicPeople.js). Deitados: pose 'lie' no leito (furniture.mode 'lie'); sentados: pose 'sit'
// na cadeira. Quem está em pé e parado não tem clip (idle). Nomes curtos, sorteados pela semente do cômodo.
const NAMES = ['Ana', 'Bia', 'Caio', 'Davi', 'Eva', 'Gil', 'Iara', 'Léo', 'Mara', 'Rui', 'Téo', 'Zeca', 'Lúcia', 'Marcos', 'Helena', 'Otávio', 'Renata', 'Sérgio', 'Vera', 'Júlio', 'Dona Cida', 'Seu Jorge', 'Tia Nair', 'Vovô Zé'];
const TITLE = { doctor: 'Dr(a).', surgeon: 'Dr(a).', anesthetist: 'Dr(a).', nurse: 'Enf.', receptionist: 'Atendente', security: 'Segurança', janitor: 'Faxina', lab: 'Lab.', xray: 'Técnico(a)', morgue: 'Legista', patient: 'Paciente', visitor: 'Visitante' };
const BEDS = ['hospital-bed', 'bed-medieval'];
const its = (F, id) => F.items.filter(r => r.id === id && r.ents && r.ents[0]);
const fid = rec => { const e = rec.ents[0]; e.id ||= uid('hfur'); return e.id; };
/** Ângulo (rot) para olhar de (x,z) para (tx,tz); convenção do npc(): dx = sin(rot), dz = cos(rot). */
const faceTo = (x, z, tx, tz) => Math.atan2(tx - x, tz - z);
/** Ponto à frente (d > 0) ou atrás (d < 0) de um item, pela direção em que ele está virado. */
const inFront = (rec, d) => ({ x: rec.x + Math.sin(rec.rot) * d, z: rec.z + Math.cos(rec.rot) * d });
/** Ponto ao lado de um item (d > 0 para a direita do item, d < 0 para a esquerda). */
const side = (rec, d) => ({ x: rec.x + Math.cos(rec.rot) * d, z: rec.z - Math.sin(rec.rot) * d });
/** V8 (W2 D6): posto de pé atrás de um item encostado na parede caía FORA da sala (sem piso: NPC no ar, queda de 6 m).
 *  Usa o lado preferido (d) se ficar dentro da sala (margem 0.3 m); senão o lado oposto. */
const roomSpot = (ctx, rec, d) => {
  const p = inFront(rec, d), i = ctx.F?.inner;
  if (!i || (p.x >= i.x0 + 0.3 && p.x <= i.x1 - 0.3 && p.z >= i.z0 + 0.3 && p.z <= i.z1 - 0.3)) return p;
  return inFront(rec, -d);
};
const pickN = (ctx, list) => list[Math.floor(ctx.R.next() * list.length)];
const nm = (ctx, role) => `${TITLE[role] || ''} ${pickN(ctx, NAMES)}`.trim();

/** NPC do hospital (mesma montagem do npc() de establishments.js, com pose, mobília e clip fixo). */
function clinicNpc(ctx, x, z, rot, role, { anim = null, pose = null, furniture = null, lift = 0 } = {}) {
  const { B, L, by, R } = ctx;
  // V8 (W2 D6): pé fora da sala = NPC sem piso (queda). Prende dentro da sala com 0,3 m de margem (sem sorteio extra)
  const i = ctx.F?.inner;
  if (i) { x = Math.min(Math.max(x, i.x0 + 0.3), i.x1 - 0.3); z = Math.min(Math.max(z, i.z0 + 0.3), i.z1 - 0.3); }
  const [X, Z] = B.P(x, z);
  const dx = Math.sin(rot), dz = Math.cos(rot);
  const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
  const cyber = B.theme === 'cyber';
  const seed = Math.floor(R.next() * 1e9);
  const name = uniqueName(B, nm(ctx, role)); // W5: nomes únicos por mapa (não consome R)
  const media = ctx.modern && !cyber ? healthMedia(role, seed, name) : null; // V7 (W2j): uniforme de saúde
  return B.push(createEntity('token', {
    name, position: [r3(X), r3(by + B.baseY + (L === 0 ? 0.02 : 0) + lift), r3(Z)], facing: r3(Math.atan2(wz, wx)), disposition: 'neutral', level: L, groupId: B.groupId,
    npc: { role, seed, ...(cyber ? { era: 'cyberpunk' } : {}) }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' },
    clinic: { anim }, ...(pose ? { pose } : {}), ...(furniture ? { furniture } : {}), ...(media ? { media } : {}),
  }));
}
/** Em pé (ou com clip, se anim). */
const standing = (ctx, x, z, rot, role, anim = null) => clinicNpc(ctx, x, z, rot, role, { anim });
/**
 * V7 (Z): gente FORA do prédio (paramédicos da ambulância, guarda do heliponto), montada no decorate da planta. Sem
 * ctx de sala: a semente vem do R da planta (ou da posição) e a altura é a do solo (ou `y`, no telhado, no andar `level`).
 */
function outdoorNpc(B, R, x, z, rot, role, anim = null, y = null, level = 0) {
  const [X, Z] = B.P(x, z);
  const dx = Math.sin(rot), dz = Math.cos(rot);
  const wx = dx * B.c + dz * B.s, wz = -dx * B.s + dz * B.c;
  const seed = R ? Math.floor(R.next() * 1e9) : Math.floor(Math.abs(x * 977 + z * 131)) + 1;
  const name = uniqueName(B, `${TITLE[role] || ''} ${NAMES[seed % NAMES.length]}`.trim()); // W5
  const media = healthMedia(role, seed, name);
  return B.push(createEntity('token', {
    name, position: [r3(X), r3(y ?? (B.baseY + 0.02)), r3(Z)], facing: r3(Math.atan2(wz, wx)), disposition: 'neutral', level, groupId: B.groupId,
    npc: { role, seed }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, clinic: { anim }, ...(media ? { media } : {}),
  }));
}
/** Deitado no leito/maca/mesa `rec` (h = altura da superfície), de cabeça para a cabeceira. */
function lyingOn(ctx, rec, role, h = 0.55, sheet = false) {
  const dir = [r3(-Math.sin(rec.rot)), r3(-Math.cos(rec.rot))];
  // V7 (W2j): a posição fica na BASE do móvel. O pacote B (actions/poses.js) já sobe o corpo deitado por furniture.h
  // (lift = fur.h); somar h aqui na posição deixava o paciente 0,6 m acima do colchão.
  // A altura h é o tampo real do móvel (mesma tabela de actions/furniture.js SPEC): abaixo dela o corpo fica dentro do colchão.
  const top = LIE_TOP[rec.id] ?? h;
  // V8 (W2 D1): o corpo deitado ficava com as costas dentro do colchão (QA: só as pernas e os braços apareciam);
  // nos leitos e macas ele sobe 0,1 m (o colchão tem espessura), e o lençol fica por cima do tronco
  const lift = top + (rec.id && rec.id !== 'operating-table' ? 0.1 : 0);
  // V8 (W2 D1): lençol branco cobrindo o paciente (do peito aos pés), só no moderno e só nos leitos marcados
  if (sheet && ctx.modern && rec.id) ctx.F.deco('hosp-sheet', rec.x + Math.sin(rec.rot) * 0.3, rec.z + Math.cos(rec.rot) * 0.3, rec.rot, { y: top + 0.02 });
  return clinicNpc(ctx, rec.x, rec.z, rec.rot, role, { pose: 'lie', lift: 0, furniture: { id: fid(rec), slot: 0, mode: 'lie', h: lift, dir, tilt: 0.12 } });
}
/** Altura do tampo (m) dos leitos, macas e mesas de cirurgia (= SPEC de actions/furniture.js). */
const LIE_TOP = { 'hospital-bed': 0.75, 'bed-medieval': 0.72, stretcher: 0.88, 'operating-table': 0.92 };
/** Sentado na cadeira/banco `rec`, virado para onde ele aponta; anim = clip sentado. */
function seatedOn(ctx, rec, role, anim = null) {
  return clinicNpc(ctx, rec.x, rec.z, rec.rot, role, { anim, pose: 'sit', furniture: { id: fid(rec), kind: 'chair', h: 0.48 } });
}
const PICK_WAIT = ['clin_wait', 'clin_wait', 'clin_tv', 'clin_tv', 'svc_read', 'clin_cough'];
/** Leitos da sala (camas de hospital ou medievais), em ordem de x. */
const beds = F => BEDS.flatMap(id => its(F, id)).sort((a, b) => a.x - b.x);

PEOPLE['hosp-lobby'] = ctx => {
  const { F, modern } = ctx;
  const i = F.inner, cx = (i.x0 + i.x1) / 2;
  const seats = its(F, modern ? 'waiting-chairs' : 'bench-wood');
  for (const s of seats) if (ctx.R.next() < 0.6) seatedOn(ctx, s, 'visitor', pickN(ctx, PICK_WAIT));
  if (modern) {
    const desk = its(F, 'reception-desk')[0];
    if (desk) {
      // atendente atrás do balcão (lado do fundo, de frente para a entrada); fila de pé do outro lado, de frente para o balcão
      standing(ctx, desk.x, desk.z - 0.8, 0, 'receptionist', 'clin_type');
      standing(ctx, desk.x - 0.5, desk.z + 1.1, Math.PI, 'visitor');
      standing(ctx, desk.x + 0.4, desk.z + 1.9, Math.PI, 'visitor');
    }
    standing(ctx, cx - 1.4, i.z1 - 0.9, 0, 'security'); // segurança na porta, virado para a entrada
    // V7 (Z): família em pé perto da porta, duas pessoas conversando (uma de frente para a outra)
    const fx = i.x0 + 7.2, fz = i.z1 - 2.6;
    standing(ctx, fx - 0.45, fz, Math.PI / 2, 'visitor');
    standing(ctx, fx + 0.45, fz, -Math.PI / 2, 'visitor');
  } else standing(ctx, cx + 1.2, i.z1 - 1.0, Math.PI, 'visitor');
};

PEOPLE['hosp-corridor'] = ctx => {
  const { F, modern } = ctx;
  if (!modern) return;
  const i = F.inner, cz = (i.z0 + i.z1) / 2;
  // faxineiro empurrando o carrinho de emergência (o carrinho fica ao lado, parado) e uma maca e uma cadeira de rodas com paciente
  standing(ctx, i.x0 + 2.2, cz, Math.PI / 2, 'janitor', 'clin_push');
  const st = its(F, 'stretcher')[0];
  if (st) lyingOn(ctx, st, 'patient', 0.6);
  const wc = its(F, 'wheelchair')[0];
  if (wc) seatedOn(ctx, wc, 'patient', 'clin_wheel');
};

PEOPLE['hosp-er'] = ctx => {
  const { F, modern } = ctx;
  const bs = beds(F);
  bs.forEach((b, k) => {
    lyingOn(ctx, b, 'patient', 0.6, true);
    if (!modern) return;
    if (k === 0) { const p = side(b, 0.85); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'doctor', 'clin_exam'); }
    if (k === 1) { const p = side(b, -0.85); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'nurse', 'clin_exam'); }
    if (k === 2) { const p = side(b, 0.85); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'visitor'); }
  });
};

PEOPLE['hosp-imaging'] = ctx => {
  const { F, modern } = ctx;
  if (!modern) return;
  // paciente deitado na mesa do tomógrafo (a mesa fica 0,95 m à frente do aparelho) e técnico no posto de comando
  const ct = its(F, 'hosp-ct')[0];
  if (ct) lyingOn(ctx, { x: ct.x + Math.sin(ct.rot) * 0.95, z: ct.z + Math.cos(ct.rot) * 0.95, rot: ct.rot, ents: ct.ents }, 'patient', 0.45);
  const desk = its(F, 'desk-office')[0];
  if (desk) standing(ctx, desk.x, desk.z - 0.8, 0, 'xray', 'clin_type');
};

PEOPLE['hosp-lab'] = ctx => {
  const { F, modern } = ctx;
  if (!modern) return;
  for (const b of its(F, 'hosp-lab-bench').slice(0, 2)) { const p = inFront(b, 0.95); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'lab', 'clin_write'); }
};

PEOPLE['hosp-morgue'] = ctx => {
  const { F, modern } = ctx;
  if (!modern) return;
  const w = its(F, 'hosp-morgue-wall')[0];
  if (w) { const p = inFront(w, 1.0); standing(ctx, p.x, p.z, w.rot + Math.PI, 'morgue', 'clin_write'); }
};

PEOPLE['hosp-icu'] = ctx => {
  const { F, modern } = ctx;
  beds(F).forEach((b, k) => {
    lyingOn(ctx, b, 'patient', 0.6, true);
    if (modern && k < 3) { const p = side(b, k % 2 ? 0.9 : -0.9); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'nurse', 'clin_exam'); }
  });
};

PEOPLE['hosp-ward'] = ctx => {
  const { F, modern } = ctx;
  beds(F).forEach((b, k) => {
    lyingOn(ctx, b, 'patient', 0.6);
    if (modern && k % 2 === 0) { const p = side(b, 0.9); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'nurse', 'clin_exam'); }
  });
};

PEOPLE['hosp-room'] = ctx => {
  const { F } = ctx;
  const b = beds(F)[0];
  if (b) lyingOn(ctx, b, 'patient', 0.6);
  const chair = its(F, 'armchair')[0];
  if (chair) seatedOn(ctx, chair, 'visitor', 'clin_tv');
};

PEOPLE['hosp-nurses'] = ctx => {
  const { F, modern } = ctx;
  if (!modern) return;
  const desk = its(F, 'reception-desk')[0];
  if (!desk) return;
  // posto: uma enfermeira digitando no computador e outra anotando (de frente para o balcão)
  const a = roomSpot(ctx, desk, -0.9), b = side(desk, 0.9);
  standing(ctx, a.x, a.z, faceTo(a.x, a.z, desk.x, desk.z), 'nurse', 'clin_type');
  standing(ctx, b.x, b.z, faceTo(b.x, b.z, desk.x, desk.z), 'nurse', 'clin_write');
};

PEOPLE['hosp-or'] = ctx => {
  const { F, modern } = ctx;
  if (!modern) return;
  // paciente sob anestesia na mesa; dois cirurgiões dos lados, anestesista na cabeceira, enfermeira de instrumentos
  const t = its(F, 'operating-table')[0];
  if (!t) return;
  lyingOn(ctx, t, 'patient', 0.9);
  for (const d of [0.85, -0.85]) { const p = side(t, d); standing(ctx, p.x, p.z, faceTo(p.x, p.z, t.x, t.z), 'surgeon', 'clin_operate'); }
  const h = roomSpot(ctx, t, -1.0); standing(ctx, h.x, h.z, faceTo(h.x, h.z, t.x, t.z), 'anesthetist', 'clin_exam');
  const f = inFront(t, 1.0); standing(ctx, f.x, f.z, faceTo(f.x, f.z, t.x, t.z), 'nurse', 'clin_write');
  // W5: enfermeira de escovação na pia e circulante atrás de um carrinho de instrumentos
  const sink = its(F, 'hosp-scrub-sink')[0];
  if (sink) { const p = inFront(sink, 0.85); standing(ctx, p.x, p.z, faceTo(p.x, p.z, sink.x, sink.z), 'nurse', 'svc_scrub'); }
  const cart = its(F, 'hosp-instr-cart')[1] || its(F, 'hosp-instr-cart')[0];
  if (cart) { const p = inFront(cart, -0.75); standing(ctx, p.x, p.z, faceTo(p.x, p.z, cart.x, cart.z), 'nurse', 'clin_write'); }
};

PEOPLE['hosp-prep'] = ctx => {
  const { F, modern } = ctx;
  if (!modern) return;
  const sink = its(F, 'commercial-sink')[0];
  if (sink) { const p = roomSpot(ctx, sink, -0.85); standing(ctx, p.x, p.z, faceTo(p.x, p.z, sink.x, sink.z), 'nurse', 'svc_scrub'); }
};

PEOPLE['hosp-lounge'] = ctx => {
  const { F, modern } = ctx;
  const seats = its(F, modern ? 'chair-modern' : 'bench-wood').slice(0, 3);
  seats.forEach((s, k) => seatedOn(ctx, s, 'doctor', ['svc_chat', 'svc_read', 'svc_chat'][k]));
};

PEOPLE['hosp-admin'] = ctx => {
  const { F, modern } = ctx;
  if (!modern) return;
  const desk = its(F, 'desk-office')[0];
  if (desk) { const p = roomSpot(ctx, desk, -0.8); standing(ctx, p.x, p.z, faceTo(p.x, p.z, desk.x, desk.z), 'receptionist', 'clin_type'); }
};

PEOPLE['hosp-doctor'] = ctx => {
  const { F, modern } = ctx;
  const desk = its(F, 'desk-office')[0];
  if (desk) { const p = roomSpot(ctx, desk, -0.8); standing(ctx, p.x, p.z, faceTo(p.x, p.z, desk.x, desk.z), 'doctor', 'clin_write'); }
  if (!modern) return;
  const st = its(F, 'stretcher')[0];
  if (st) {
    lyingOn(ctx, st, 'patient', 0.6);
    const p = side(st, 0.85); standing(ctx, p.x, p.z, faceTo(p.x, p.z, st.x, st.z), 'doctor', 'clin_exam');
  }
  const ch = its(F, 'chair-modern')[0]; // W5: paciente sentado na cadeira de visita
  if (ch) seatedOn(ctx, ch, 'visitor', 'clin_wait');
};

PEOPLE['hosp-maternity'] = ctx => {
  const { F, modern } = ctx;
  const bs = beds(F);
  bs.forEach(b => lyingOn(ctx, b, 'patient', 0.6));
  if (!modern) return;
  const c = its(F, 'hosp-crib')[0];
  if (c) { const p = inFront(c, 0.95); standing(ctx, p.x, p.z, faceTo(p.x, p.z, c.x, c.z), 'nurse', 'clin_exam'); }
  const b = bs[0];
  if (b) { const p = side(b, 0.9); standing(ctx, p.x, p.z, faceTo(p.x, p.z, b.x, b.z), 'nurse', 'clin_write'); }
};

PEOPLE['hosp-pediatric'] = ctx => {
  const { F, modern } = ctx;
  if (!modern) return;
  const bb = its(F, 'hospital-bed')[0];
  if (bb) lyingOn(ctx, bb, 'patient', 0.6);
  const c = its(F, 'hosp-crib')[0];
  if (c) { const p = inFront(c, 0.95); standing(ctx, p.x, p.z, faceTo(p.x, p.z, c.x, c.z), 'nurse', 'clin_exam'); }
  const ch = its(F, 'chair-modern')[0];
  if (ch) seatedOn(ctx, ch, 'visitor', 'clin_wait');
};

PEOPLE['hosp-bloodbank'] = ctx => {
  const { F, modern } = ctx;
  const seats = its(F, modern ? 'chair-modern' : 'bench-wood');
  seats.slice(0, 3).forEach((s, k) => seatedOn(ctx, s, 'patient', ['clin_wait', 'clin_tv', 'clin_wait'][k]));
  if (!modern) return;
  for (const s of its(F, 'waiting-chairs')) if (ctx.R.next() < 0.45) seatedOn(ctx, s, 'visitor', pickN(ctx, PICK_WAIT)); // W5: espera
  const bench = its(F, 'hosp-lab-bench')[0];
  if (bench) { const p = inFront(bench, 0.95); standing(ctx, p.x, p.z, faceTo(p.x, p.z, bench.x, bench.z), 'lab', 'clin_write'); }
};

// ------------------------------------------------------------------ andares e plantas
const ROW = {
  // térreo: recepção (hub) e pronto-socorro na ponta da ambulância (direita); fundos: farmácia, lab, necrotério, banheiro
  ground: { front: [['hosp-lobby', 1.45], ['hosp-imaging', 0.85], ['hosp-er', 1.0]], back: [['pharmacy', 1], ['hosp-lab', 1], ['hosp-morgue', 0.7], ['restroom', 0.45]] },
  icu: { front: [['hosp-icu', 1.1], ['hosp-ward', 1], ['hosp-ward', 1]], back: [['hosp-room', 1], ['hosp-pediatric', 1], ['hosp-nurses', 0.8], ['restroom', 0.45]] },
  surgery: { front: [['hosp-or', 1], ['hosp-or', 1], ['hosp-maternity', 0.6]], back: [['hosp-doctor', 1], ['hosp-doctor', 1], ['hosp-bloodbank', 1], ['restroom', 0.45]] },
  top: { front: [['hosp-imaging', 1.2], ['stockroom', 0.8], ['hosp-admin', 1]], back: [['hosp-admin', 1], ['hosp-doctor', 1], ['restroom', 0.45]] },
  smallTop: { front: [['hosp-or', 1], ['hosp-ward', 1], ['hosp-prep', 0.6]], back: [['hosp-doctor', 1], ['hosp-room', 1], ['restroom', 0.45]] },
  // V8 (P17): andares novos do hospital moderno em L/H (4 a 6 andares)
  surgerySmall: { front: [['hosp-or', 1], ['hosp-or', 1], ['hosp-maternity', 0.6]], back: [['hosp-doctor', 1], ['hosp-prep', 0.6], ['stockroom', 0.8], ['restroom', 0.45]] }, // fileira de 9,25 m: sem banco de sangue
  wards: { front: [['hosp-ward', 1], ['hosp-ward', 1], ['hosp-nurses', 0.6]], back: [['hosp-room', 1], ['hosp-room', 1], ['hosp-pediatric', 1], ['restroom', 0.45]] },
  maternity: { front: [['hosp-maternity', 1], ['hosp-nurses', 0.6], ['hosp-room', 1]], back: [['hosp-pediatric', 1], ['hosp-room', 1], ['hosp-doctor', 1], ['restroom', 0.45]] },
};
/** Perna da L (e colunas da ala esquerda da H) por tipo de andar: cômodos empilhados em z, todos com a porta para o hall/corredor à esquerda. */
const LEG = {
  ground: [['hosp-doctor', 1], ['stockroom', 0.8]], icu: [['hosp-ward', 1]], surgery: [['hosp-prep', 0.6], ['hosp-room', 1]], surgerySmall: [['hosp-prep', 0.6], ['hosp-room', 1]],
  wards: [['hosp-room', 1], ['hosp-room', 1]], maternity: [['hosp-maternity', 1]], top: [['hosp-admin', 1], ['stockroom', 0.8]],
};
const KINDS = { 4: ['ground', 'icu', 'surgerySmall', 'top'], 5: ['ground', 'icu', 'surgery', 'wards', 'top'], 6: ['ground', 'icu', 'surgery', 'wards', 'maternity', 'top'] };
/** Ala direita da H (coluna de 6 cômodos, z −24..24): térreo fixo; nos demais, os 6 primeiros de frente + fundo (o banco de sangue não cabe numa coluna de 9 m). */
const RIGHT_WING = {
  ground: [['stockroom', 0.8], ['hosp-room', 1], ['hosp-room', 1], ['hosp-nurses', 0.6], ['hosp-imaging', 1], ['hosp-er', 1.3]],
  surgery: [['hosp-or', 1], ['hosp-or', 1], ['hosp-maternity', 0.6], ['hosp-doctor', 1], ['hosp-doctor', 1], ['hosp-prep', 0.6]],
};

/** Fileira de cômodos entre xa..xb (x) e za..zb (z), com larguras proporcionais aos pesos (passo 0,25 m). */
function row(list, xa, xb, za, zb) {
  const tot = list.reduce((s, [, w]) => s + w, 0);
  const out = [];
  let acc = 0, x = xa;
  list.forEach(([type, w], k) => {
    acc += w;
    const xe = k === list.length - 1 ? xb : r3(snapTo(xa + (xb - xa) * acc / tot, 0.25));
    out.push({ x0: r3(x), x1: xe, z0: za, z1: zb, type });
    x = xe;
  });
  return out;
}

/** Coluna de cômodos entre xa..xb (x) e za..zb (z), de za para zb, com alturas proporcionais aos pesos (passo 0,25 m); o último encosta em zb. */
function col(list, xa, xb, za, zb) {
  const tot = list.reduce((s, [, w]) => s + w, 0);
  const out = [];
  let acc = 0, z = za;
  list.forEach(([type, w], k) => {
    acc += w;
    const ze = k === list.length - 1 ? zb : r3(snapTo(za + (zb - za) * acc / tot, 0.25));
    out.push({ x0: xa, x1: xb, z0: r3(z), z1: ze, type });
    z = ze;
  });
  return out;
}
const withFace = (list, face) => list.map(r => ({ ...r, face }));
const cycle = (list, n) => Array.from({ length: n }, (_, k) => list[k % list.length]);

/**
 * V8 (P17, 6.2.1): hospital moderno em L (pequeno 4 andares, médio 5) ou H (grande, 6 andares), contorno por `plan.shape`
 * (engine/generators.js buildFromPlan). Coordenadas locais (z1 = fachada da entrada). Pernas/alas em coluna: a porta abre para o hall
 * (L e ala esquerda da H) ou para o corredor direito (ala direita da H). Pátios (vazios do contorno) com piso, bancos e árvores.
 */
const MODERN = {
  small: { kind: 'L', W: 30, D: 29.5, nf: 4, xl: -1.75, zl: -6.75, zb: 2.5, zt: 5.5, HP: [6.5, 4] },
  medium: { kind: 'L', W: 45, D: 38, nf: 5, xl: -6.75, zl: -9, zb: 3.5, zt: 6.5, HP: [7.75, 5] },
  large: { kind: 'H', W: 60, D: 48, nf: 6, HP: [0, 0] },
};
function hospitalPlanModern(o) {
  const M = MODERN[o.size] || MODERN.medium; // (bySize: tamanho desconhecido = médio)
  const { W, D, nf } = M;
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const core = stairCore(nf, D);
  const hx = x0 + core.hallW;
  const kinds = KINDS[nf];
  let roofs, voids;
  const floors = kinds.map((kind, L) => {
    const S = ROW[kind], rooms = [];
    let open = null;
    if (M.kind === 'L') {
      const { xl, zl, zb, zt } = M;
      rooms.push(...withFace(row(S.front, hx, x1, zt, z1), 'back'), ...withFace(row(S.back, hx, x1, zl, zb), 'front'));
      rooms.push(...withFace(col(LEG[kind], hx, xl, z0, zl), 'left'));
      rooms.push({ x0: hx, x1, z0: zb, z1: zt, type: 'hosp-corridor' });
    } else {
      const ground = L === 0;
      const lw = ground ? [['hosp-imaging', 0.85], ['pharmacy', 1], ['hosp-lobby', 1.45]] : cycle(LEG[kind], 3);
      const lb = ground ? [['hosp-morgue', 0.7], ['hosp-lab', 1], ['restroom', 0.45]] : cycle(LEG[kind], 3);
      const tf = ground ? [['hosp-doctor', 1], ['hosp-nurses', 0.6], ['hosp-room', 1], ['hosp-doctor', 1]] : S.front;
      const tb = ground ? [['stockroom', 0.8], ['hosp-lab', 1], ['hosp-room', 1], ['restroom', 0.45]] : S.back;
      const rw = RIGHT_WING[kind] || [...S.front, ...S.back].slice(0, 6);
      rooms.push(...withFace(col(lw, hx, -18, 1.5, z1), 'left'), ...withFace(col(lb, hx, -18, z0, -1.5), 'left'));
      rooms.push(...withFace(row(tf, -18, 18, 1.5, 12.5), 'back'), ...withFace(row(tb, -18, 18, -12.5, -1.5), 'front'));
      const iMain = rooms.length;
      rooms.push({ x0: hx, x1: 18, z0: -1.5, z1: 1.5, type: 'hosp-corridor' });
      const iRight = rooms.length;
      rooms.push({ x0: 18, x1: 21, z0, z1, type: 'hosp-corridor' });
      rooms.push(...withFace(col(rw, 21, x1, z0, z1), 'left'));
      open = [[iMain, iRight]];
    }
    const f = { rooms, ...(open ? { open } : {}) };
    if (L === 0) {
      // ambulância: porta na parede da direita do pronto-socorro (encosta em x1 e em z1), coberta lá fora
      const er = rooms.find(r => r.type === 'hosp-er');
      f.extraDoors = [{ axis: 'x', c: x1, t0: (er.z0 + er.z1) / 2 - 1.1, t1: (er.z0 + er.z1) / 2 + 1.1, name: 'Entrada da ambulância' }];
    }
    return f;
  });
  if (M.kind === 'L') {
    const { xl, zl } = M;
    roofs = [{ x0, x1: xl, z0, z1: zl }, { x0, x1: xl, z0: zl, z1 }, { x0: xl, x1, z0: zl, z1 }];
    voids = [{ x0: xl, x1, z0, z1: zl }];
  } else {
    roofs = [];
    for (const [a, b] of [[x0, -18], [18, x1]]) for (const [c, d] of [[z0, -12.5], [-12.5, 12.5], [12.5, z1]]) roofs.push({ x0: a, x1: b, z0: c, z1: d });
    roofs.splice(3, 0, { x0: -18, x1: 18, z0: -12.5, z1: 12.5 });
    voids = [{ x0: -18, x1: 18, z0: 12.5, z1 }, { x0: -18, x1: 18, z0, z1: -12.5 }];
  }
  // entrada principal: no meio da recepção
  const lobby = floors[0].rooms.find(r => r.type === 'hosp-lobby');
  const entrance = { x: (lobby.x0 + lobby.x1) / 2 - x0, width: 1.8, name: 'Entrada do hospital' };
  const er0 = floors[0].rooms.find(r => r.type === 'hosp-er');
  const zE = (er0.z0 + er0.z1) / 2;
  const ex = x0 + 1.25, ez = z1 - 0.94; // elevador: encostado na parede da frente, ao lado da escada (no hall)
  const [hpx, hpz] = M.HP;
  HELI = { x: hpx, z: hpz, r: 3.7, L: nf - 1 }; // W5: o círculo do H fica livre nos cômodos abaixo dele
  const xe = r3(lobby.x0 + (lobby.x1 - lobby.x0) / 2); // centro da recepção (entrada principal), coordenada local
  const decorate = (B, { R = null } = {}) => {
    // V8 (U-B, 6.2/1): vidro azul-esverdeado (e.glass: material compartilhado do WindowView), cruz emissiva sobre a entrada,
    // rampa de acesso, balizadores (bollards) flanqueando a calçada da entrada
    for (const e of B.ents) if (e.kind === 'window' && !/Vitrine/.test(e.name || '')) e.glass = '#6fcfc0';
    for (const e of B.ents) if (e.kind === 'window' && /Vitrine/.test(e.name || '')) e.glass = '#8fd6d0';
    if (M.kind === 'H') {
      // o toldo, o letreiro e as cadeiras de rodas da fachada (facades.js) nascem em x = 0 — na H isso é o pátio da frente: vão para a recepção
      const near = (e, prim, lx, lz) => { const [px, pz] = B.P(lx, lz); return e.kind === 'prop' && e.primitive === prim && Math.abs(e.position[0] - px) < 0.06 && Math.abs(e.position[2] - pz) < 0.06; };
      const move = (prim, lx, lz, nx, fn) => {
        const k = B.ents.findIndex(e => near(e, prim, lx, lz));
        if (k < 0) return;
        const e = B.ents.splice(k, 1)[0];
        B.item(prim.replace(/^pack:/, ''), nx, (e.position[1] ?? 0) - (B.baseY || 0), lz, lx === 0 && e.rotation ? 0 : (e.rotation?.[1] || 0), { collider: 'none', name: e.name, params: fn(e.params || {}) });
      };
      const lw = r3(lobby.x1 - lobby.x0);
      move('pack:awning-stripes', 0, D / 2 + 0.01, xe, p => ({ ...p, w: r3(lw - 0.6) }));
      move('pack:store-sign', 0, D / 2 + 0.17, xe, p => p);
      for (const dx of [-1.6, 1.6]) move('pack:wheelchair', dx, D / 2 + 1.0, r3(xe + dx), p => p);
    }
    B.item('hosp-cross', xe, 3.4, D / 2 + 0.06, 0, { level: 0, collider: 'none', params: { s: 1.8 } });
    B.item('hosp-ramp', r3(xe - 3.4), 0.006, D / 2 + 0.15, 0, { level: 0, collider: 'none' });
    B.item('bollard-row', r3(xe + 3.4), 0.006, D / 2 + 2.1, 0, { level: 0, collider: 'none', params: { n: 4, gap: 1.3 } });
    B.item('bollard-row', r3(xe - 8.6), 0.006, D / 2 + 2.1, 0, { level: 0, collider: 'none', params: { n: 4, gap: 1.3 } });
    B.item('bollard-row', r3(x1 + 0.6), 0.006, zE - 3.2, Math.PI / 2, { level: 0, collider: 'none', params: { n: 3, gap: 1.3 } });
    // V8 (P17): lodSpan 0 = só o andar de referência desenha móveis, paredes, portas e NPCs; lodSlabSpan 1 = as lajes (teto e chão)
    // dos vizinhos continuam. No V7 (Z) o lodSpan 0 custava 1,7–3,8 s de compilação na 1ª visita; hoje o aquecimento de shaders
    // deixa 0 programas novos na troca e o hospital grande novo (3x as entidades) precisa do corte curto (quadro ~25% menor).
    for (let L = 0; L < nf; L++) B.item('hosp-elevator', ex, L * FLOOR_H + (L === 0 ? 0.02 : 0), ez, Math.PI, { level: L, extra: { lodSpan: 0, lodSlabSpan: 1 } });
    B.prop('floor', x1 + 1.3, 0.005, zE, 0, { name: 'Pátio da ambulância', collider: 'none', surface: 'stone', params: { w: 2.8, d: 6, thickness: 0.05, material: 'asphalt' } });
    B.item('hosp-canopy', x1, 0, zE, 0, { level: 0 });
    B.vehicle('van', x1 + 1.3, 0.03, zE, 0, { name: 'Ambulância', color: '#f5f5f5' });
    // V7 (Z): paramédicos ao lado da van, de frente para a entrada da ambulância (pessoas fora do prédio: sem corte de LOD)
    // (van: 5,2 m no eixo de z e 1,98 m de largura, centro em x1 + 1,3 → ocupa x1 + 0,31 a x1 + 2,29: a gente fica do lado de fora)
    outdoorNpc(B, R, x1 + 3.4, zE - 1.2, -Math.PI / 2, 'paramedic', 'clin_exam');
    outdoorNpc(B, R, x1 + 3.4, zE + 1.2, -Math.PI / 2, 'paramedic', null);
    // V8 (W2 D1): maca fora da van, atrás da porta da ambulância, com paciente deitado e lençol (cabeça para a van)
    const stX = x1 + 1.3, stZ = zE + 3.9;
    const st = B.item('stretcher', stX, 0.03, stZ, 0, { level: 0, collider: 'none' });
    if (st) {
      st.id ||= uid('hfur');
      B.item('hosp-sheet', stX, 0.03 + 0.98 + 0.02, stZ + 0.3, 0, { level: 0, collider: 'none' });
      const seed = R ? Math.floor(R.next() * 1e9) : 4242;
      const name = uniqueName(B, 'Paciente ' + NAMES[seed % NAMES.length]); // W5
      const media = healthMedia('patient', seed, name);
      B.push(createEntity('token', {
        name, position: [r3(stX), r3(B.baseY + 0.02), r3(stZ)], facing: r3(Math.atan2(-B.c, -B.s)), disposition: 'neutral', level: 0, groupId: B.groupId,
        npc: { role: 'patient', seed }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, pose: 'lie',
        furniture: { id: st.id, slot: 0, mode: 'lie', h: 0.98, dir: [0, -1], tilt: 0.12 }, clinic: { anim: null }, ...(media ? { media } : {}),
      }));
    }
    // heliponto: um paramédico de guarda no telhado (nível do telhado, sem corte: está no último andar)
    const ry = nf * FLOOR_H + 0.77;
    B.item('hosp-helipad', hpx, ry, hpz, 0, { level: nf, collider: 'none' });
    outdoorNpc(B, R, hpx + 1.6, hpz, Math.PI / 2, 'paramedic', null, nf * FLOOR_H + 0.79, nf);
    // W5: equipamento de embarque nas bordas do heliponto (nada dentro do círculo): maca, carrinho de emergência e cadeira de rodas
    B.item('stretcher', hpx + 4.9, ry, hpz + 0.4, Math.PI / 2, { level: nf, collider: 'none' });
    B.item('hosp-crash-cart', hpx + 4.7, ry, hpz - 1.5, -Math.PI / 2, { level: nf, collider: 'none' });
    B.item('wheelchair', hpx - 4.7, ry, hpz + 0.9, Math.PI / 2, { level: nf, collider: 'none' });
    B.item('iv-stand', hpx + 4.9, ry, hpz + 1.6, 0, { level: nf, collider: 'none' });
    // V8 (P17): pátios (vazios do contorno): piso de concreto, 2 bancos e 2 árvores cada (lodKeep: ficam desenhados com o corte de andar do cityLod)
    voids.forEach((v, k) => {
      const w = r3(v.x1 - v.x0), d = r3(v.z1 - v.z0), cx = (v.x0 + v.x1) / 2, cz = (v.z0 + v.z1) / 2;
      B.prop('floor', r3(cx), 0.006, r3(cz), 0, { name: 'Pátio interno', collider: 'none', surface: 'stone', params: { w, d, thickness: 0.05, material: 'concrete' }, extra: { lodKeep: true, outdoor: true } }); // outdoor: o validador não trata o pátio como cômodo
      const bz = M.kind === 'H' ? (v.z0 < 0 ? v.z0 + 2.2 : v.z1 - 2.2) : cz;
      for (const sx of [-1, 1]) {
        B.item('bench-park', r3(cx + sx * w * 0.2), 0.006, r3(bz), 0, { level: 0, collider: 'none', extra: { lodKeep: true } });
        B.prop('tree', r3(cx + sx * w * 0.36), 0, r3(cz), 0.7 * (k + 1) * sx, { name: 'Árvore', collider: 'none', surface: 'grass', params: { species: sx < 0 ? 'oak' : 'birch', season: 'summer', height: 5.4 + 0.5 * k, seed: 4100 + k * 7 + (sx > 0 ? 3 : 0), wind: 0.6 }, extra: { lodKeep: true } });
      }
    });
  };
  // V8 (U-B): o equipamento do teto não pode cair no heliponto nem nas bordas de embarque (±6 m x, ±3 m z em volta do centro) nem sobre os pátios (+1 m)
  const rooftop = { avoid: [{ x0: hpx - 6.3, x1: hpx + 6.3, z0: hpz - 3.6, z1: hpz + 3.6 }, ...voids.map(v => ({ x0: v.x0 - 1, x1: v.x1 + 1, z0: v.z0 - 1, z1: v.z1 + 1 }))] };
  // preFurnish: o círculo do heliponto fica livre em TODO cômodo do último andar (stockroom, banheiro… não passam por H())
  return { W, D, floors, core, entrance, decorate, rooftop, shape: { kind: M.kind, roofs, voids }, detail: 'full', preFurnish: heliClear };
}

/**
 * Planta do hospital: { W, D, floors, core, entrance, decorate }. Moderno: L (pequeno 4 andares, médio 5) ou H (grande, 6 andares);
 * ver hospitalPlanModern. Medieval: retangular, pequeno = 2 andares (30×24), médio = 3 (45×32), grande = 4 (60×40);
 * só o moderno tem elevador, ambulância coberta e heliponto (o medieval segue com escada).
 */
export function hospitalPlan(o) {
  const modern = o.style !== 'medieval';
  if (modern) return hospitalPlanModern(o);
  const [W, D, nf] = bySize(o, [[30, 24, 2], [45, 32, 3], [60, 40, 4]]);
  const x0 = -W / 2, x1 = W / 2, z0 = -D / 2, z1 = D / 2;
  const core = stairCore(nf, D);
  const hx = x0 + core.hallW;
  const zt = 1.5, zb = -1.5; // corredor central: 3 m, de z −1,5 a +1,5
  const specs = nf === 2 ? [ROW.ground, ROW.smallTop] : nf === 3 ? [ROW.ground, ROW.icu, ROW.surgery] : [ROW.ground, ROW.icu, ROW.surgery, ROW.top];
  const floors = specs.map((S, L) => {
    const front = row(S.front, hx, x1, zt, z1), back = row(S.back, hx, x1, z0, zb);
    const rooms = [...front, ...back, { x0: hx, x1, z0: zb, z1: zt, type: 'hosp-corridor' }];
    const f = { rooms };
    if (L === 0) {
      // ambulância: porta na parede da direita do pronto-socorro (a última da fila da frente), coberta lá fora
      const er = front[front.length - 1];
      f.extraDoors = modern ? [{ axis: 'x', c: x1, t0: (er.z0 + er.z1) / 2 - 1.1, t1: (er.z0 + er.z1) / 2 + 1.1, name: 'Entrada da ambulância' }] : [];
    }
    return f;
  });
  // entrada principal: no meio da recepção (primeira sala da fila da frente)
  const lobby = floors[0].rooms[0];
  const entrance = { x: (lobby.x0 + lobby.x1) / 2 - x0, width: 1.8, name: 'Entrada do hospital' };
  const zE = (floors[0].rooms.find(r => r.type === 'hosp-er')?.z0 + z1) / 2;
  const ex = x0 + 1.25, ez = z1 - 0.94; // elevador: encostado na parede da frente, ao lado da escada
  HELI = modern ? { x: (hx + x1) / 2, z: z0 + D * 0.25, r: 3.7, L: nf - 1 } : null; // W5: o círculo do H fica livre nos cômodos abaixo dele
  const xe = r3(lobby.x0 + (lobby.x1 - lobby.x0) / 2); // centro da recepção (entrada principal), coordenada local
  const decorate = (B, { R = null, W: bw = W, D: bd = D } = {}) => {
    if (!modern) return;
    // V8 (U-B, 6.2/1): vidro azul-esverdeado (e.glass: material compartilhado do WindowView), cruz emissiva sobre a entrada,
    // rampa de acesso, balizadores (bollards) flanqueando a calçada da entrada
    for (const e of B.ents) if (e.kind === 'window' && !/Vitrine/.test(e.name || '')) e.glass = '#6fcfc0';
    for (const e of B.ents) if (e.kind === 'window' && /Vitrine/.test(e.name || '')) e.glass = '#8fd6d0';
    B.item('hosp-cross', xe, 3.4, D / 2 + 0.06, 0, { level: 0, collider: 'none', params: { s: 1.8 } });
    B.item('hosp-ramp', r3(xe - 3.4), 0.006, D / 2 + 0.15, 0, { level: 0, collider: 'none' });
    B.item('bollard-row', r3(xe + 3.4), 0.006, D / 2 + 2.1, 0, { level: 0, collider: 'none', params: { n: 4, gap: 1.3 } });
    B.item('bollard-row', r3(xe - 8.6), 0.006, D / 2 + 2.1, 0, { level: 0, collider: 'none', params: { n: 4, gap: 1.3 } });
    B.item('bollard-row', r3(x1 + 0.6), 0.006, zE - 3.2, Math.PI / 2, { level: 0, collider: 'none', params: { n: 3, gap: 1.3 } });
    // V8 (P17): lodSpan 0 = só o andar de referência desenha móveis, paredes, portas e NPCs; lodSlabSpan 1 = as lajes (teto e chão)
    // dos vizinhos continuam. No V7 (Z) o lodSpan 0 custava 1,7–3,8 s de compilação na 1ª visita; hoje o aquecimento de shaders
    // deixa 0 programas novos na troca e o hospital grande novo (3x as entidades) precisa do corte curto (quadro ~25% menor).
    for (let L = 0; L < nf; L++) B.item('hosp-elevator', ex, L * FLOOR_H + (L === 0 ? 0.02 : 0), ez, Math.PI, { level: L, extra: { lodSpan: 0, lodSlabSpan: 1 } });
    B.prop('floor', x1 + 1.3, 0.005, zE, 0, { name: 'Pátio da ambulância', collider: 'none', surface: 'stone', params: { w: 2.8, d: 6, thickness: 0.05, material: 'asphalt' } });
    B.item('hosp-canopy', x1, 0, zE, 0, { level: 0 });
    B.vehicle('van', x1 + 1.3, 0.03, zE, 0, { name: 'Ambulância', color: '#f5f5f5' });
    // V7 (Z): paramédicos ao lado da van, de frente para a entrada da ambulância (pessoas fora do prédio: sem corte de LOD)
    // (van: 5,2 m no eixo de z e 1,98 m de largura, centro em x1 + 1,3 → ocupa x1 + 0,31 a x1 + 2,29: a gente fica do lado de fora)
    outdoorNpc(B, R, x1 + 3.4, zE - 1.2, -Math.PI / 2, 'paramedic', 'clin_exam');
    outdoorNpc(B, R, x1 + 3.4, zE + 1.2, -Math.PI / 2, 'paramedic', null);
    // V8 (W2 D1): maca fora da van, atrás da porta da ambulância, com paciente deitado e lençol (cabeça para a van)
    const stX = x1 + 1.3, stZ = zE + 3.9;
    const st = B.item('stretcher', stX, 0.03, stZ, 0, { level: 0, collider: 'none' });
    if (st) {
      st.id ||= uid('hfur');
      B.item('hosp-sheet', stX, 0.03 + 0.98 + 0.02, stZ + 0.3, 0, { level: 0, collider: 'none' });
      const seed = R ? Math.floor(R.next() * 1e9) : 4242;
      const name = uniqueName(B, 'Paciente ' + NAMES[seed % NAMES.length]); // W5
      const media = healthMedia('patient', seed, name);
      B.push(createEntity('token', {
        name, position: [r3(stX), r3(B.baseY + 0.02), r3(stZ)], facing: r3(Math.atan2(-B.c, -B.s)), disposition: 'neutral', level: 0, groupId: B.groupId,
        npc: { role: 'patient', seed }, showName: true, vision: { enabled: false, range: 10, mode: 'normal' }, pose: 'lie',
        furniture: { id: st.id, slot: 0, mode: 'lie', h: 0.98, dir: [0, -1], tilt: 0.12 }, clinic: { anim: null }, ...(media ? { media } : {}),
      }));
    }
    // heliponto: um paramédico de guarda no telhado (nível do telhado, sem corte: está no último andar)
    B.item('hosp-helipad', (hx + x1) / 2, nf * FLOOR_H + 0.77, z0 + D * 0.25, 0, { level: nf, collider: 'none' });
    outdoorNpc(B, R, (hx + x1) / 2 + 1.6, z0 + D * 0.25, Math.PI / 2, 'paramedic', null, nf * FLOOR_H + 0.79, nf);
    // W5: equipamento de embarque nas bordas do heliponto (nada dentro do círculo): maca, carrinho de emergência e cadeira de rodas
    const hxm = (hx + x1) / 2, hz = z0 + D * 0.25, ry = nf * FLOOR_H + 0.77;
    B.item('stretcher', hxm + 4.9, ry, hz + 0.4, Math.PI / 2, { level: nf, collider: 'none' });
    B.item('hosp-crash-cart', hxm + 4.7, ry, hz - 1.5, -Math.PI / 2, { level: nf, collider: 'none' });
    B.item('wheelchair', hxm - 4.7, ry, hz + 0.9, Math.PI / 2, { level: nf, collider: 'none' });
    B.item('iv-stand', hxm + 4.9, ry, hz + 1.6, 0, { level: nf, collider: 'none' });
  };
  // V8 (U-B): o equipamento do teto não pode cair no heliponto nem nas bordas de embarque (±6 m x, ±3 m z em volta do centro)
  const rooftop = modern ? { avoid: [{ x0: (hx + x1) / 2 - 6.3, x1: (hx + x1) / 2 + 6.3, z0: z0 + D * 0.25 - 3.6, z1: z0 + D * 0.25 + 3.6 }] } : false;
  return { W, D, floors, core, entrance, decorate, rooftop };
}
