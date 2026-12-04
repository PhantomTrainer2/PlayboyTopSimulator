// V8 (D1, 5.1b) — CONSTRUTOR DE PUZZLES: definições puras (cliente e servidor).
// Paleta de elementos do mestre. Causas disparam, efeitos reagem; o "vínculo" é uma seta causa → efeito:
//   - alavanca / placa de pressão / baú:  interact.links [{ targetId, action, when }]  (V4 + rotina do servidor)
//   - gatilho (zona invisível):             trigger.effects [{ targetId, action }] (dispara quando um token entra)
//   - enigma (controlador):                 puzzle.effects [{ targetId, action }]  (ao resolver)
// make(type, o, nid) devolve { entities:[objetos crus], primary:id, meta } — o servidor cria pelo entity.create.
// Todos os objetos do construtor levam `pb: { type }` (o servidor lista/reseta/salva por modelo a partir disso).
const r3 = n => Math.round(n * 1000) / 1000;
const PI = Math.PI;

/** Ações possíveis por tipo de ALVO (o que o vínculo faz nele). */
export const PB_ACTIONS = {
  door: [['unlock', 'Destrancar'], ['open', 'Abrir'], ['toggle', 'Alternar'], ['lock', 'Trancar']],
  trapdoor: [['open', 'Abrir o alçapão'], ['close', 'Fechar'], ['toggle', 'Alternar']],
  light: [['on', 'Acender'], ['off', 'Apagar'], ['toggle', 'Alternar']],
  chest: [['open', 'Abrir'], ['close', 'Fechar'], ['reveal', 'Revelar']],
  wall: [['open', 'Abrir a parede secreta'], ['toggle', 'Alternar']],
  note: [['reveal', 'Revelar'], ['hide', 'Esconder']],
  lever: [['on', 'Ligar'], ['off', 'Desligar'], ['toggle', 'Alternar']],
  gate: [['reveal', 'Revelar']],
  any: [['reveal', 'Revelar'], ['hide', 'Esconder'], ['toggle', 'Alternar']],
};
/** Quando a causa dispara o vínculo. */
export const PB_WHEN = [['on', 'Ao ligar / pisar'], ['off', 'Ao desligar / sair'], ['press', 'Ao apertar'], ['open', 'Ao abrir'], ['any', 'Sempre']];

/** Classe de um objeto do construtor (a partir de pb.type ou do próprio objeto). */
export function pbRole(e) {
  const t = e?.pb?.type;
  if (!t) return null;
  return ['lever', 'plate', 'trigger', 'chest'].includes(t) ? 'cause' : ['door', 'trapdoor', 'light', 'wall', 'note', 'gate'].includes(t) ? 'effect' : 'decor';
}
export const targetKind = e => (e?.pb?.type === 'chest' ? 'chest' : e?.pb?.type && PB_ACTIONS[e.pb.type] ? e.pb.type : e?.kind === 'door' ? 'door' : e?.kind === 'light' ? 'light' : e?.kind === 'wall' ? 'wall' : e?.kind === 'note' ? 'note' : e?.kind === 'prop' && e.interact?.type === 'lever' ? 'lever' : 'any');
export const defaultAction = e => PB_ACTIONS[targetKind(e)]?.[0]?.[0] || 'toggle';
export const defaultWhen = e => (e?.pb?.type === 'plate' || e?.pb?.type === 'lever' ? 'on' : e?.pb?.type === 'chest' ? 'open' : 'any');

/** Paleta: tipo → { label, icon, desc, cause|effect } (a janela do mestre monta os botões daqui). */
export const PB_PALETTE = [
  { id: 'room', label: 'Sala abobadada', icon: '🏛️', desc: 'Piso + 4 paredes (com vão) + abóbada com teto real. 8×8 ou 10×12 m.' },
  { id: 'door', label: 'Porta trancada', icon: '🚪', desc: 'Porta (ou grade) trancada: abre com chave ou por um vínculo.', kind: 'effect' },
  { id: 'key', label: 'Chave', icon: '🗝️', desc: 'Chave ligada a uma porta (no chão ou dentro de um caixote).' },
  { id: 'plate', label: 'Placa de pressão', icon: '⬛', desc: 'Dispara ao ser pisada; ao sair desliga.', kind: 'cause' },
  { id: 'lever', label: 'Alavanca', icon: '🕹️', desc: 'Liga/desliga; os vínculos disparam ao ligar ou desligar.', kind: 'cause' },
  { id: 'trapdoor', label: 'Alçapão', icon: '🕳️', desc: 'Piso falso: aberto, quem pisa cai e leva dano.', kind: 'effect' },
  { id: 'trigger', label: 'Zona-gatilho', icon: '🎯', desc: 'Área invisível: dispara os efeitos quando um token entra.', kind: 'cause' },
  { id: 'light', label: 'Tocha / luz', icon: '🔥', desc: 'Luz que acende/apaga por vínculo.', kind: 'effect' },
  { id: 'chest', label: 'Baú', icon: '🧰', desc: 'Baú com itens; pode ser causa (ao abrir) ou efeito (destrancar).', kind: 'both' },
  { id: 'wall', label: 'Parede secreta', icon: '🧱', desc: 'Parede que abre por vínculo.', kind: 'effect' },
  { id: 'note', label: 'Inscrição', icon: '📜', desc: 'Nota legível no chão/parede; pode nascer oculta e ser revelada.', kind: 'effect' },
  { id: 'gate', label: 'Condição (E / OU)', icon: '🔀', desc: 'Controlador sem peças: resolve quando os enigmas ligados estiverem resolvidos.' },
];

const wallSeg = (nid, a, b, h, name, extra = {}) => ({ kind: 'wall', id: nid('e'), name, a: [r3(a[0]), r3(a[1])], b: [r3(b[0]), r3(b[1])], bottom: extra.bottom || 0, height: r3(h), thickness: 0.4, material: 'stone', color: '#a39f97', level: 0, climb: false, ...(extra.more || {}) });

/** Cria os objetos do elemento. o: { x, z, y?, rot?, ... } (coordenadas de mundo). */
export function make(type, o = {}, nid = p => p + Math.random().toString(36).slice(2, 10)) {
  const x = Number(o.x) || 0, z = Number(o.z) || 0, y = Number(o.y) || 0, rot = Number(o.rot) || 0;
  const pb = extra => ({ type, ...(extra || {}) });
  const ents = [];
  const meta = {};
  let primary = null;
  const push = e => { ents.push(e); return e; };
  switch (type) {
    case 'room': {
      const w = [8, 10].includes(+o.w) ? +o.w : 8, d = [8, 12].includes(+o.d) ? +o.d : (w === 10 ? 12 : 8), h = Math.min(5, Math.max(4.5, Number(o.h) || (w === 10 ? 5 : 4.5)));
      const side = ['N', 'S', 'E', 'W'].includes(o.doorSide) ? o.doorSide : 'S', hw = w / 2, hd = d / 2, gap = 0.8, doorH = 2.4;
      const fl = push({ kind: 'prop', id: nid('e'), name: 'Piso (sala do construtor)', primitive: 'floor', params: { w, d, thickness: 0.1, material: 'cobblestone' }, position: [r3(x), r3(y + 0.02), r3(z)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', surface: 'stone', noCompanions: true, level: 0, pb: pb() });
      primary = fl.id;
      push({ kind: 'prop', id: nid('e'), name: 'Abóbada (teto)', primitive: 'dng-chamber-vault', params: { w, d, rise: 0.7, h, step: 4 }, position: [r3(x), r3(y), r3(z)], rotation: [0, 0, 0], scale: [1, 1, 1], collider: 'none', surface: 'stone', noCompanions: true, climb: false, castShadow: false, level: 0, pb: pb() });
      const lines = [
        { o: 'h', c: z - hd - 0.2, lo: x - hw - 0.4, hi: x + hw + 0.4, s: 'N', mid: x }, { o: 'h', c: z + hd + 0.2, lo: x - hw - 0.4, hi: x + hw + 0.4, s: 'S', mid: x },
        { o: 'v', c: x - hw - 0.2, lo: z - hd, hi: z + hd, s: 'W', mid: z }, { o: 'v', c: x + hw + 0.2, lo: z - hd, hi: z + hd, s: 'E', mid: z },
      ];
      for (const L of lines) {
        const segs = L.s === side ? [[L.lo, L.mid - gap], [L.mid + gap, L.hi]] : [[L.lo, L.hi]];
        for (const [lo, hi] of segs) if (hi - lo > 0.02) push(wallSeg(nid, L.o === 'h' ? [lo, L.c] : [L.c, lo], L.o === 'h' ? [hi, L.c] : [L.c, hi], h, 'Parede da masmorra', { more: { pb: pb() } }));
        if (L.s === side) push(wallSeg(nid, L.o === 'h' ? [L.mid - gap, L.c] : [L.c, L.mid - gap], L.o === 'h' ? [L.mid + gap, L.c] : [L.c, L.mid + gap], h - doorH, 'Verga da masmorra', { bottom: doorH, more: { pb: pb() } }));
        if (L.s === side) meta.doorAt = L.o === 'h' ? { x: r3(L.mid), z: r3(L.c), axis: 'x' } : { x: r3(L.c), z: r3(L.mid), axis: 'z' };
      }
      if (o.torch !== false) push({ kind: 'light', id: nid('e'), name: 'Tocha (sala do construtor)', type: 'point', position: [r3(x), r3(y + 2.4), r3(z - (side === 'N' ? -hd + 1 : hd - 1))], useKelvin: true, kelvin: 1900, color: '#ffcc88', intensity: 4, distance: 11, decay: 2, animation: 'flicker', animSpeed: 1, animStrength: 0.5, castShadow: false, shadowRes: 512, level: 0, pb: pb() });
      meta.bounds = { x0: x - hw, x1: x + hw, z0: z - hd, z1: z + hd, h };
      break;
    }
    case 'door': {
      const hw = Math.min(1.2, Math.max(0.5, Number(o.width) / 2 || 0.8)), axis = o.axis === 'z' ? 'z' : 'x';
      const a = axis === 'x' ? [x - hw, z] : [x, z - hw], b = axis === 'x' ? [x + hw, z] : [x, z + hw];
      const st = ['locked', 'closed', 'open'].includes(o.state) ? o.state : 'locked';
      const e = push({ kind: 'door', id: nid('e'), name: String(o.name || 'Porta trancada').slice(0, 60), a: a.map(r3), b: b.map(r3), height: 2.4, thickness: 0.08, state: st, swing: 1, color: '#4a3320', level: 0, bottom: r3(y), ...(o.gate ? { doorType: 'gate' } : {}), ...(o.sealed ? { noPick: true, indestructible: true } : {}), pb: pb({ init: { state: st } }) });
      primary = e.id;
      break;
    }
    case 'key': {
      const doorId = typeof o.doorId === 'string' ? o.doorId : null;
      const item = { id: nid('it'), kind: 'key', name: String(o.name || 'Chave de ferro').slice(0, 60), icon: '🗝️', qty: 1, weight: 0.05, desc: 'Uma chave antiga.', data: { doorIds: doorId ? [doorId] : [] } };
      if (o.inCrate) {
        const e = push({ kind: 'prop', id: nid('e'), name: 'Caixote com a chave', primitive: 'pack:crate-wood', params: {}, position: [r3(x), r3(y), r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: 'box', noCompanions: true, level: 0, interact: { type: 'storage', state: 'closed', furniture: 'crate' }, inventory: { slots: 6, items: [item] }, pb: pb({ doorId }) });
        primary = e.id;
      } else {
        const e = push({ kind: 'prop', id: nid('e'), name: `🗝️ ${item.name}`, primitive: 'key:drop', params: { color: '#c9a24a' }, position: [r3(x), r3(y + 0.02), r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, level: 0, inventory: { slots: 4, items: [item], dropped: true }, pb: pb({ doorId }) });
        primary = e.id;
      }
      meta.itemId = item.id;
      break;
    }
    case 'plate': {
      const e = push({ kind: 'prop', id: nid('e'), name: 'Placa de pressão', primitive: 'pack:pressure-plate', params: { sym: Number(o.sym) | 0 }, position: [r3(x), r3(y + 0.02), r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, level: 0, interact: { type: 'plate', state: 'up', sound: 'trap', links: [] }, pb: pb({ init: { state: 'up' } }) });
      primary = e.id;
      break;
    }
    case 'lever': {
      const e = push({ kind: 'prop', id: nid('e'), name: 'Alavanca', primitive: 'lever', params: {}, position: [r3(x), r3(y + 0.02), r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: 'box', noCompanions: true, level: 0, interact: { type: 'lever', state: 'off', sound: 'lever', links: [] }, pb: pb({ init: { state: 'off' } }) });
      primary = e.id;
      break;
    }
    case 'trapdoor': {
      const dmg = typeof o.damage === 'string' && /^[0-9dD+\- ]{1,20}$/.test(o.damage) ? o.damage.replace(/\s+/g, '') : '3d6';
      const e = push({ kind: 'prop', id: nid('e'), name: 'Alçapão', primitive: 'pack:puzzle-trapdoor', params: { w: 1.6, d: 1.6 }, position: [r3(x), r3(y + 0.02), r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: 'none', noCompanions: true, level: 0, interact: { type: 'trapdoor', state: 'closed', damage: dmg, w: 1.6, d: 1.6, message: 'O alçapão cede!' }, pb: pb({ init: { state: 'closed' } }) });
      primary = e.id;
      break;
    }
    case 'trigger': {
      const w = Math.min(20, Math.max(0.8, Number(o.w) || 3)), d = Math.min(20, Math.max(0.8, Number(o.d) || 3));
      const e = push({ kind: 'zone', id: nid('e'), name: 'Gatilho', position: [r3(x), r3(y), r3(z)], rotation: [0, r3(rot), 0], size: [w, 2.5, d], hidden: true, level: 0, trigger: { enabled: true, once: o.once !== false, fired: false, effects: [] }, pb: pb({ init: { fired: false } }) });
      primary = e.id;
      break;
    }
    case 'light': {
      const e = push({ kind: 'light', id: nid('e'), name: String(o.name || 'Tocha do mecanismo').slice(0, 60), type: 'point', position: [r3(x), r3(y + 1.8), r3(z)], useKelvin: true, kelvin: 1900, color: '#ffcc88', intensity: 4, distance: 9, decay: 2, animation: 'flicker', animSpeed: 1, animStrength: 0.5, castShadow: false, shadowRes: 512, level: 0, off: o.off !== false, pb: pb({ init: { off: o.off !== false } }) });
      primary = e.id;
      break;
    }
    case 'chest': {
      const items = Array.isArray(o.items) && o.items.length ? o.items.slice(0, 12).map(it => ({ id: nid('it'), name: String(it.name || 'Item').slice(0, 60), icon: String(it.icon || '🎁').slice(0, 4), qty: Math.max(1, Math.min(9999, it.qty | 0 || 1)), description: String(it.description || '').slice(0, 200) })) : [{ id: nid('it'), name: 'Moedas de ouro', icon: '🪙', qty: 120, description: '' }];
      const e = push({ kind: 'prop', id: nid('e'), name: String(o.name || 'Baú do mecanismo').slice(0, 60), primitive: 'chest', params: {}, position: [r3(x), r3(y + 0.02), r3(z)], rotation: [0, r3(rot), 0], scale: [1, 1, 1], collider: 'box', noCompanions: true, level: 0, hidden: !!o.hidden, interact: { type: 'chest', state: 'closed', locked: !!o.locked, items, links: [] }, pb: pb({ init: { state: 'closed', locked: !!o.locked, hidden: !!o.hidden } }) });
      primary = e.id;
      break;
    }
    case 'wall': {
      const len = Math.min(8, Math.max(0.8, Number(o.len) || 1.6)), axis = o.axis === 'z' ? 'z' : 'x';
      const a = axis === 'x' ? [x - len / 2, z] : [x, z - len / 2], b = axis === 'x' ? [x + len / 2, z] : [x, z + len / 2];
      const e = push(wallSeg(nid, a, b, Math.min(5, Number(o.h) || 3.5), 'Parede secreta', { more: { state: 'intact', pb: pb({ init: { state: 'intact' } }) } }));
      primary = e.id;
      break;
    }
    case 'note': {
      const e = push({ kind: 'note', id: nid('e'), name: String(o.title || 'Inscrição').slice(0, 60), title: String(o.title || 'Inscrição').slice(0, 60), text: String(o.text || '').slice(0, 1500), icon: '📜', position: [r3(x), r3(y), r3(z)], hidden: !!o.hidden, level: 0, pb: pb({ init: { hidden: !!o.hidden } }) });
      primary = e.id;
      break;
    }
    case 'gate': {
      const e = push({ kind: 'note', id: nid('e'), name: '🔀 Condição', title: '🔀 Condição', icon: '🔀', hidden: true, position: [r3(x), r3(y + 0.05), r3(z)], text: 'Condição composta (E / OU) do construtor. Abra o menu desta nota → "Enigma…" para escolher os enigmas ligados e o modo.', level: 0, puzzle: { kind: 'gate', title: String(o.title || 'Condição composta').slice(0, 60), hint: '', mode: o.mode === 'or' ? 'or' : 'and', requires: [], solved: false, progress: 0, attempts: 0, effects: [], undo: [], onFail: 'reset', locked: true, pieces: [] }, pb: pb() });
      primary = e.id;
      break;
    }
    default: throw new Error('Elemento desconhecido: ' + type);
  }
  return { entities: ents, primary, meta };
}

/** Troca todos os ids (strings iguais a um id antigo) numa estrutura JSON — usado ao instanciar um modelo salvo. */
export function remapIds(value, map) {
  if (typeof value === 'string') return map.get(value) ?? value;
  if (Array.isArray(value)) return value.map(v => remapIds(v, map));
  if (value && typeof value === 'object') { const out = {}; for (const [k, v] of Object.entries(value)) out[k] = remapIds(v, map); return out; }
  return value;
}
/** Posições de uma entidade (para recentralizar um modelo): lista de [x, z] relevantes. */
export function entityXZ(e) {
  if (Array.isArray(e.position)) return [[e.position[0], e.position[2]]];
  if (Array.isArray(e.a) && Array.isArray(e.b)) return [e.a, e.b];
  return [];
}
/** Desloca/gira uma entidade em torno da origem do modelo: (x,z) → origem + R(rot)·(x,z). rot em rad (gira em Y). */
export function placeEntity(e, ox, oz, rot) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const T = ([px, pz]) => [r3(ox + px * c + pz * s), r3(oz - px * s + pz * c)];
  const out = JSON.parse(JSON.stringify(e));
  if (Array.isArray(out.position)) { const [nx, nz] = T([out.position[0], out.position[2]]); out.position = [nx, out.position[1], nz]; if (Array.isArray(out.rotation)) out.rotation = [out.rotation[0], r3((out.rotation[1] || 0) + rot), out.rotation[2]]; }
  if (Array.isArray(out.a) && Array.isArray(out.b)) { out.a = T(out.a); out.b = T(out.b); }
  return out;
}
