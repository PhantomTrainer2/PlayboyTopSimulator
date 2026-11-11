// Gerador de terror (Resident Evil / Silent Hill), moderno ou medieval:
//   - 'mansion' (mansão de 2–3 andares), 'house' (casa pequena) ou 'linear' (caminho em sequência de salas)
//   - mistério: bilhetes (notas legíveis) que contam a história e apontam onde está cada chave;
//     portas trancadas cuja chave (objeto clicável) destranca a porta por vínculo (interact.links)
//   - sangue, escombros, móveis quebrados, macabro; energia cortada (ache o quadro de disjuntores),
//     luzes piscando, névoa densa e noite.
import {
  generateHouse, buildFromPlan, registerMapType, makeRng, bySize, boundsOf, Builder, FLOOR_H, clamp, r3,
} from '../engine/generators.js';
import { createEntity } from '../shared/entities.js';
import { uid } from '../core/util.js';
import { findRooms, decorate, applyDecor } from './horrorDecor.js';
import { FUSE_ITEM } from './loot.js';
import { hangedToken, sceneTokens, corpseToken } from '../horror/acts.js'; // V7 (pacote T, 3/20/22)

const NAMES = ['Helena', 'Otávio', 'Lúcia', 'Bernardo', 'Clara', 'Afonso', 'Iolanda', 'Severino', 'Marta', 'Inácio'];
const PLACES = { modern: ['Mansão Ashford', 'Casa da Rua Toluca', 'Residência Spencer', 'Sobrado dos Valença'], medieval: ['Solar de Ravenmoor', 'Castelo de Blackwood', 'Casa do Alquimista', 'Mosteiro de Santa Ágata'] };

/** Monta o enredo: vítima, culpado, bilhetes. */
function story(R, style) {
  const [victim, culprit] = R.shuffle(NAMES).slice(0, 2);
  const place = R.pick(PLACES[style]);
  const notes = style === 'modern' ? [
    `Diário de ${victim}, dia 3: os sussurros vêm das paredes. ${culprit} diz que é o encanamento. Não é.`,
    `Se você está lendo isso, NÃO apague as luzes. Eles só aparecem no escuro.`,
    `${culprit} trancou o quarto com a chave antiga. Escondi a cópia onde ninguém procura.`,
    `Relatório policial (rasgado): "…desaparecida há 7 dias… vizinhos ouviram gritos às 3h…"`,
    `A energia caiu de novo. O quadro de disjuntores fica perto da entrada. Rápido.`,
  ] : [
    `Diário de ${victim}: o senhor ${culprit} desce à cripta toda lua nova. Ouço cânticos.`,
    `Não acenda as velas do salão. Elas chamam algo que não é deste mundo.`,
    `${culprit} guarda a chave de ferro longe dos olhos dos criados.`,
    `Pergaminho queimado: "…o sangue do inocente abrirá o portão…"`,
    `Os servos fugiram. Quem fica, não sai mais.`,
  ];
  return { victim, culprit, place, notes };
}

/** Decoração macabra e o mistério sobre uma construção pronta (coordenadas locais do Builder). */
function haunt(res, o, R, { style, finalRoom = null }) {
  const B = res.builder;
  const st = story(R, style);
  const rooms = res.rooms;
  const modern = style === 'modern';
  // pontos de luz que não dependem da energia (velas / luz de emergência): poças de luz no breu
  for (const r of rooms) {
    if (!R.chance(0.5)) continue;
    const [x, z] = [R.range(r.x0 + 0.7, r.x1 - 0.7), R.range(r.z0 + 0.7, r.z1 - 0.7)];
    const y0 = r.L * FLOOR_H + (r.L === 0 ? 0.02 : 0);
    // V6 (2): a luz de emergência ficava no centro do cômodo, 13 cm abaixo da luz do teto (duas luzes no mesmo ponto)
    // → encostada na parede do fundo, no alto
    if (modern && R.chance(0.5)) res.builder.light((r.x0 + r.x1) / 2, y0 + 2.45, r.z0 + 0.3, { color: '#ff3a26', intensity: 4, distance: 7, animation: 'pulse', animSpeed: 0.5, animStrength: 0.6, level: r.L, name: 'Luz de emergência' }).keepLit = true;
    else { res.builder.item('candles-ritual', x, y0, z, R.range(0, 6.28), { level: r.L, collider: 'none' }); res.builder.light(x, y0 + 0.5, z, { kelvin: 1800, intensity: 4, distance: 6, animation: 'flicker', animStrength: 0.5, level: r.L, name: 'Velas' }).keepLit = true; }
  }
  const by = r => r.L * FLOOR_H + (r.L === 0 ? 0.02 : 0);
  const spot = (r, m = 0.8) => [R.range(r.x0 + m, r.x1 - m), R.range(r.z0 + m, r.z1 - m)];
  const deco = (id, r, x, z, rot = R.range(0, 6.28), extra = {}) => B.item(id, x, by(r) + (extra.y || 0), z, rot, { level: r.L, collider: 'none', ...extra });
  // portas: algumas entreabertas ou arrombadas
  for (const d of res.doors || []) {
    const k = R.next();
    if (k < 0.25) d.ent.state = 'open';
    else if (k < 0.32) d.ent.state = 'destroyed';
  }
  // trancas + chaves: só cômodos-folha (sem filhos), chave num cômodo alcançável sem passar por eles
  const children = new Map();
  for (const d of res.doors || []) if (d.from >= 0) children.set(d.from, (children.get(d.from) || 0) + 1);
  const leafDoors = R.shuffle((res.doors || []).filter(d => d.to >= 0 && !children.get(d.to) && d.ent.state !== 'destroyed'));
  const locked = new Set();
  const keys = [];
  for (const d of leafDoors.slice(0, bySize(o, [1, 2, 3]))) {
    const candidates = rooms.map((r, i) => i).filter(i => i !== d.to && !locked.has(i) && rooms[i].L <= rooms[d.to].L);
    if (!candidates.length) continue;
    const keyRoom = rooms[R.pick(candidates)];
    d.ent.id = uid('porta');
    d.ent.state = 'locked';
    d.ent.name = `Porta trancada (${rooms[d.to].label})`;
    locked.add(d.to);
    const [kx, kz] = spot(keyRoom, 0.9);
    const keyName = modern ? R.pick(['Chave enferrujada', 'Chave com etiqueta', 'Chave de latão']) : R.pick(['Chave de ferro', 'Chave de osso', 'Chave do brasão']);
    B.item('key-item', kx, by(keyRoom) + 0.01, kz, R.range(0, 6.28), { level: keyRoom.L, name: keyName, collider: 'none', extra: { interact: { type: 'button', state: 'off', links: [{ targetId: d.ent.id, action: 'unlock', when: 'any', message: `🗝️ A ${keyName.toLowerCase()} destrancou: ${rooms[d.to].label} (${keyRoom.L === rooms[d.to].L ? 'neste andar' : 'em outro andar'}).` }] } } });
    keys.push({ keyRoom, door: d, keyName });
  }
  // bilhetes (notas legíveis) + papel no chão
  const noteRooms = R.shuffle(rooms.map((r, i) => i)).slice(0, Math.min(rooms.length, bySize(o, [3, 4, 5])));
  noteRooms.forEach((ri, k) => {
    const r = rooms[ri];
    const [x, z] = spot(r, 0.7);
    let text = st.notes[k % st.notes.length];
    const kk = keys[k];
    if (kk) text += `\n\n(Rabisco na margem: "${kk.keyName} — procure em ${kk.keyRoom.label.toLowerCase()}${kk.keyRoom.L ? ', ' + kk.keyRoom.L + 'º andar' : ''}.")`;
    deco('note-paper', r, x, z);
    B.note(x, z, { name: 'Bilhete', title: k === 0 ? `Diário de ${st.victim}` : 'Bilhete manchado', text, icon: '📃', hidden: false, level: r.L, y: by(r) });
  });
  // sangue, escombros, quebrados, macabro
  rooms.forEach((r, i) => {
    if (R.chance(0.65)) { const [x, z] = spot(r); deco(R.pick(['blood-pool', 'blood-splatter', 'blood-splatter']), r, x, z); }
    if (R.chance(0.35)) { const [x, z] = spot(r); deco('debris', r, x, z); }
    if (R.chance(0.25)) { const [x, z] = spot(r, 1.1); deco('broken-furniture', r, x, z); }
    if (R.chance(0.2)) { const [x, z] = spot(r); deco(R.pick(modern ? ['creepy-doll', 'body-bag', 'bones'] : ['bones', 'skull-pile', 'creepy-doll']), r, x, z); }
    if (modern && R.chance(0.15)) { const [x, z] = spot(r, 1); B.item('old-tv-static', x, by(r), z, R.range(0, 6.28), { level: r.L, collider: 'none', circuit: r.circuit }); }
  });
  // escrita de sangue nas paredes (algumas)
  for (const r of R.shuffle(rooms).slice(0, bySize(o, [1, 2, 3]))) {
    const side = R.pick(['back', 'left', 'right']);
    const x = side === 'back' ? (r.x0 + r.x1) / 2 : side === 'left' ? r.x0 + 0.09 : r.x1 - 0.09;
    const z = side === 'back' ? r.z0 + 0.09 : (r.z0 + r.z1) / 2;
    deco('wall-writing', r, x, z, { back: 0, left: Math.PI / 2, right: -Math.PI / 2 }[side], { params: { text: R.pick(['SAIA', 'ELE ESTÁ AQUI', 'NÃO OLHE', 'SOCORRO', 'FUJA', 'ELA VÊ VOCÊ', '7 7 7']) } });
  }
  // sala do ritual / final
  const fin = finalRoom != null ? rooms[finalRoom] : rooms.reduce((a, r) => ((r.x1 - r.x0) * (r.z1 - r.z0) > (a.x1 - a.x0) * (a.z1 - a.z0) && r.L === rooms[rooms.length - 1].L ? r : a), rooms[rooms.length - 1]);
  const cx = (fin.x0 + fin.x1) / 2, cz = (fin.z0 + fin.z1) / 2;
  deco('occult-symbol', fin, cx, cz, 0);
  deco('candles-ritual', fin, cx + 0.9, cz + 0.4);
  // V7 (T, 3): o boneco enforcado virou um corpo de verdade (token com física, pendurado no teto); no centro, a
  // criatura invocada devora a vítima (cena em loop com um monstro aleatório do criador de terror)
  // V7 (fechamento): o cômodo final pode ser estreito (layout em cruz) e a vila ficava sem enforcado; então o
  // enforcado vai para o próprio final se couber, senão para o primeiro cômodo com 2,6 m de lado (sempre há um)
  const hangRoom = fin.x1 - fin.x0 > 3.5 ? fin : [fin, ...rooms].find(r => r !== fin && Math.min(r.x1 - r.x0, r.z1 - r.z0) >= 2.6);
  if (hangRoom) { const [hx, hy, hz] = B.V(hangRoom.x0 + 0.9, by(hangRoom), hangRoom.z0 + 0.9); B.push(hangedToken(hx, hy, hz, hy + 2.95, R, { level: hangRoom.L, groupId: B.groupId, name: st.victim + ' (enforcado)' })); }
  if (Math.min(fin.x1 - fin.x0, fin.z1 - fin.z0) > 3.2) {
    const [sx, sy, sz] = B.V(cx - 0.9, by(fin), cz + 0.6);
    for (const e of sceneTokens(R.chance(0.6) ? 'feed' : 'stab', sx, sy, sz, R.range(-Math.PI, Math.PI), R, { level: fin.L, groupId: B.groupId })) { if (e.corpse) e.name = st.victim; B.push(e); }
  }
  // V7 (T, 22): um sobrevivente perturbado num cômodo qualquer (encolhido, rezando, tentando reanimar alguém…)
  const sr = R.shuffle(rooms.filter(r => r !== fin && Math.min(r.x1 - r.x0, r.z1 - r.z0) >= 2.6))[0];
  if (sr) {
    const k = R.pick(['cower', 'sob', 'pray', 'cpr', 'rock', 'scratch']);
    const [x, y, z] = B.V(R.range(sr.x0 + 0.9, sr.x1 - 0.9), by(sr), R.range(sr.z0 + 0.9, sr.z1 - 0.9));
    const f = R.range(-Math.PI, Math.PI);
    const who = createEntity('token', { name: R.pick(['Sobrevivente', 'Empregada', 'Vizinho', st.culprit + '?']), position: [x, r3(y + 0.02), z], facing: r3(f), disposition: 'neutral', level: sr.L, groupId: B.groupId, npc: { role: 'citizen', seed: R.int(1, 1e9), mood: 'haunted', ...(modern ? {} : { era: 'medieval' }) }, showName: false, vision: { enabled: false, range: 10, mode: 'normal' } });
    who.hact = { k: k === 'scratch' ? 'mutter' : k, t: 0, p: who.position.slice() };
    B.push(who);
    if (k === 'cpr') B.push(corpseToken(x + Math.cos(f) * 0.6, y, z + Math.sin(f) * 0.6, R, { level: sr.L, groupId: B.groupId, style: 'back', decap: false, facing: f + Math.PI / 2 }));
  }
  B.light(cx, by(fin) + 0.6, cz, { color: '#ff3b2f', intensity: 2.5, distance: 6, animation: 'pulse', animSpeed: 0.6, level: fin.L, name: 'Brilho do ritual' });
  B.note(cx, cz, { name: 'Segredo do mestre', title: 'O que aconteceu aqui', text: `${st.culprit} sacrificou ${st.victim} neste cômodo. O que foi invocado ainda está na casa. (Nota só do mestre.)`, icon: '💀', hidden: true, level: fin.L, y: by(fin) });
  // luzes: piscando e mais fracas
  for (const e of B.ents) if (e.kind === 'light' && e.name !== 'Brilho do ritual' && !e.keepLit) { e.intensity = r3((e.intensity || 4) * 0.75); if (R.chance(0.6)) { e.animation = R.chance(0.75) ? 'flicker' : 'strobe'; e.animStrength = 0.7; } }
  // v4: paredes encardidas, sujeira, destruição, sangue e monstros em TODOS os cômodos (mais macabro)
  const I = bySize(o, [0.7, 0.8, 0.9]);
  for (const e of B.ents) if (e.kind === 'wall') e.color = R.pick(modern ? ['#8f877a', '#9a9184', '#857d70', '#7d7466'] : ['#7a7368', '#857d70', '#6f685e']);
  const roomsW = findRooms(B.ents);
  applyDecor(B.ents, decorate(B.ents, roomsW, { dirt: true, destruction: true, blood: true, monsters: true, darker: false, intensity: I, seed: `${o.seed}-macabro`, monsterChance: 0.4 }));
  return st;
}

/** Cilindros do quadro: faltam (escondidos num móvel e largados num cômodo) — e o gerador lá fora. */
function hideFuses(res, o, R, { style, powerOff }) {
  const B = res.builder;
  const br = B.ents.find(e => e.interact?.type === 'breaker');
  if (!br) return;
  br.id ||= uid('quadro');
  const need = br.interact.fuses || 2;
  const have = (br.inventory?.items || []).filter(i => i.kind === 'fuse').length;
  const missing = need - have;
  const storages = R.shuffle(B.ents.filter(e => e.inventory && e.interact?.type === 'storage'));
  for (let k = 0; k < missing; k++) {
    const item = { ...FUSE_ITEM, id: uid('it'), qty: 1 };
    if (k % 2 === 0 && storages[k]) { storages[k].inventory.items.push(item); continue; }
    const r = R.pick(res.rooms);
    B.item('fuse-cylinder', R.range(r.x0 + 0.8, r.x1 - 0.8), r.L * FLOOR_H + (r.L === 0 ? 0.02 : 0), R.range(r.z0 + 0.8, r.z1 - 0.8), R.range(0, 6.28), { level: r.L, name: 'Cilindro de energia', collider: 'none', extra: { interact: { type: 'pickup', state: 'idle', item: 'fuse' } } });
  }
  // gerador a diesel encostado na parede dos fundos (o ronco sai dele)
  const [W, D] = res.size;
  B.item('generator', -W / 2 + 1.6, 0.006, -D / 2 - 1.3, Math.PI, { name: 'Gerador', extra: { interact: { type: 'generator', state: 'idle' }, generatorFor: br.id, powered: !powerOff && missing <= 0 && br.interact.state === 'on' } });
  B.note(-W / 2 + 1.6, -D / 2 - 2.6, { name: 'Gerador', title: 'Gerador', text: `O gerador precisa de ${need} cilindros de energia no quadro de luz para pegar. ${missing > 0 ? `Faltam ${missing}: procure nos móveis e pelos cômodos.` : ''}`, icon: '⛽', hidden: false });
}

function horrorScene(name, style, ents) {
  return {
    name,
    grade: { filter: 'horror' },
    mood: 'horror',
    environment: { sky: true, skyPreset: 'night', timeOfDay: 2.5, ambient: 0.6, moonIntensity: 0.25, fog: { enabled: true, color: style === 'modern' ? '#5d6066' : '#3b4038', density: 0.028, height: 3, falloff: 0.5, noise: 0.8 } },
    vision: { fogOfWar: true, globalLight: false },
    weather: { type: style === 'modern' ? 'dust' : 'groundfog', intensity: 0.55 },
    background: { color: '#151618' },
    grid: { size: 1.5, unit: 'm', type: 'square' },
    bounds: boundsOf(ents, 10),
  };
}

function genHorror(o, R) {
  const style = o.style === 'medieval' ? 'medieval' : 'modern';
  const layout = o.layout || R.pick(['mansion', 'house', 'linear']);
  const powerOff = style === 'modern' && R.chance(0.75);
  let res, finalRoom = null;
  if (layout === 'linear') {
    // corredor de salas em "S": cada sala leva só à próxima (caminho linear com portas trancadas)
    const n = bySize(o, [4, 5, 6]);
    const rw = 4.5, rd = 6;
    const W = n * rw, D = 2 * rd;
    const x0 = -W / 2, z0 = -D / 2;
    const pool = style === 'modern' ? ['living', 'kitchen', 'office', 'bedroom', 'storage', 'bathroom', 'lobby'] : ['hall', 'kitchen', 'storage', 'bedroom'];
    const rooms = [];
    for (let k = 0; k < n; k++) rooms.push({ x0: x0 + k * rw, x1: x0 + (k + 1) * rw, z0: z0 + rd, z1: z0 + 2 * rd, type: R.pick(pool) });
    for (let k = n - 1; k >= 0; k--) rooms.push({ x0: x0 + k * rw, x1: x0 + (k + 1) * rw, z0, z1: z0 + rd, type: R.pick(pool) });
    finalRoom = rooms.length - 1;
    res = buildFromPlan({ style, material: style === 'modern' ? 'plaster' : 'stone', seed: o.seed, furnish: o.furnish !== false, detail: 'light', roof: style === 'modern' ? 'flat' : 'gable', origin: [0, 0], rotation: 0, power: true, powerOff, theme: 'horror', doorType: 'old', fusesInside: powerOff ? 0 : 2 },
      { W, D, prefix: 'terror-', floors: [{ rooms, pref: (a, b) => (b === a + 1 ? 50 : 0), leaf: () => false }], entrance: { x: rw / 2, width: 1.1, name: 'Porta de entrada' } });
    // trava portas da sequência (a chave fica numa sala anterior)
    const chain = res.doors.filter(d => d.to === d.from + 1).sort((a, b) => a.from - b.from);
    const B = res.builder;
    for (const [k, d] of chain.entries()) {
      if (k === 0 || k % 3 !== 2 || !R.chance(0.85)) continue;
      const keyRoom = res.rooms[R.int(Math.max(0, d.from - 1), d.from)];
      d.ent.id = uid('porta'); d.ent.state = 'locked'; d.ent.name = 'Porta trancada';
      const by = keyRoom.L * FLOOR_H + 0.02;
      B.item('key-item', R.range(keyRoom.x0 + 0.8, keyRoom.x1 - 0.8), by + 0.01, R.range(keyRoom.z0 + 0.8, keyRoom.z1 - 0.8), 0, { level: keyRoom.L, name: 'Chave', collider: 'none', extra: { interact: { type: 'button', state: 'off', links: [{ targetId: d.ent.id, action: 'unlock', when: 'any', message: '🗝️ Um clique metálico… a próxima porta destrancou.' }] } } });
    }
    res.doors = res.doors.filter(d => d.ent.state !== 'locked'); // haunt não mexe nas trancas do caminho
  } else {
    const big = layout === 'mansion';
    res = generateHouse({
      style, material: style === 'modern' ? (big ? 'brick' : 'plaster') : 'stone', width: big ? bySize(o, [13.5, 16.5, 19.5]) : bySize(o, [9, 10.5, 12]), depth: big ? bySize(o, [10.5, 12, 13.5]) : bySize(o, [7.5, 9, 9]),
      floors: big ? (o.size === 'large' ? 3 : 2) : (o.size === 'small' ? 1 : 2), roof: big ? 'hip' : 'gable', seed: o.seed, furnish: o.furnish !== false, detail: 'full', power: true, powerOff,
      theme: 'horror', doorType: 'old', fusesInside: powerOff ? R.int(0, 1) : 2,
    });
  }
  if (style === 'modern') hideFuses(res, o, R, { style, powerOff });
  const st = haunt(res, o, R, { style, finalRoom });
  const ents = res.entities;
  if (style !== 'modern') for (const e of ents) if (e.kind === 'token' && e.npc && !e.npc.era) e.npc.era = 'medieval'; // V7 (T): roupa de época
  const B = new Builder({ groupId: res.groupId });
  B.ents = ents;
  const [W, D] = res.size;
  // entorno: terreno morto, árvores secas, carro abandonado (moderno) ou carroça quebrada
  const big = Math.max(W, D) + 16;
  B.prop('floor', 0, 0.006, 0, 0, { name: 'Terreno', collider: 'none', surface: 'dirt', params: { w: big, d: big, thickness: 0.05, material: style === 'modern' ? 'gravel' : 'dirt' } });
  // V5 (56): veículo de verdade — sem gasolina e com um vidro trincado (abasteça com um galão para fugir)
  if (style === 'modern') B.vehicle(R.pick(['sedan', 'hatch', 'pickup']), -W / 2 - 3.5, 0.006, D / 2 + 4, 0.6, { name: 'Carro abandonado', color: R.pick(['#5b5148', '#4a4f55', '#6b3a2a']), vehicle: { fuel: 0, fuelCap: 50, glass: { 1: 1 } } });
  else B.vehicle('cart', -W / 2 - 3.5, 0.006, D / 2 + 4, 0.6, { name: 'Carroça abandonada' });
  for (const [x, z] of [[W / 2 + 3, -D / 2], [-W / 2 - 3, -D / 2 + 1], [W / 2 + 4, D / 2 + 3]]) B.prop('tree', x, 0, z, R.range(0, 6.28), { name: 'Árvore seca', collider: 'none', surface: 'grass', params: { species: 'dead', season: 'autumn', height: r3(R.range(5, 8)), seed: R.int(1, 99999), wind: 0.4 } });
  B.note(0, D / 2 + 2, { name: 'Entrada', title: st.place, text: `${st.place}. Ninguém vê ${st.victim} há dias. A porta range ao vento.`, icon: '🚩', hidden: false });
  if (o.lights !== false) B.light(0, 2.6, D / 2 + 1, { kelvin: 2200, intensity: 2, distance: 6, animation: 'flicker', animStrength: 0.9, name: 'Lâmpada da varanda' });
  return { entities: ents, scene: horrorScene(st.place, style, ents) };
}

registerMapType({ id: 'horror', label: 'Terror', icon: '🩸', desc: 'Mansão, casa ou caminho linear com mistérios, chaves, sangue e névoa (Resident Evil / Silent Hill)', cat: 'terror', styles: [['modern', 'Moderno'], ['medieval', 'Medieval']], layouts: [['mansion', 'Mansão'], ['house', 'Casa pequena'], ['linear', 'Caminho linear']] }, genHorror);
export { genHorror };
