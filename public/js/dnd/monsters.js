// Bestiário de D&D 5e (V5, pedido 65) — fichas básicas (SRD 5.1) em pt-BR para billboards de monstros, inimigos
// aleatórios por ND/ambiente e exércitos. Dados puros (cliente E servidor).
//
// Monstro = { id, name, nd, type, size, align, ac, acNote, hp:'NdM+K', speed:{andar,voo,natacao,escalada,escavacao},
//             at:{for,des,con,int,sab,car}, senses, langs, resist, traits:[[nome,desc]], attacks:[[nome, bônus, dano,
//             tipo, nota]], actions:[[nome,desc]], env:[ambientes], height (m, altura do billboard), art }
//   art.doll  = receita parcial do boneco 2.5D (humanoides — reaproveita o pintor do criador)
//   art.kind  = pintor próprio (monsters/art.js): canine, bear, owlbear, rat, spider, bat, dragon, wyvern, hydra,
//               lizard, eye, mimic, cube, elemental, skeleton

export const ENVIRONMENTS = [
  ['qualquer', 'Qualquer'], ['masmorra', 'Masmorra'], ['floresta', 'Floresta'], ['colina', 'Colinas e planícies'],
  ['montanha', 'Montanha'], ['pantano', 'Pântano'], ['subterraneo', 'Subterrâneo'], ['cidade', 'Cidade / estrada'],
  ['cemiterio', 'Cemitério / ruínas'], ['litoral', 'Litoral / água'], ['artico', 'Ártico'], ['planos', 'Planos (infernos, abismo, elementais)'],
];
export const ND_XP = { 0: 10, 0.125: 25, 0.25: 50, 0.5: 100, 1: 200, 2: 450, 3: 700, 4: 1100, 5: 1800, 6: 2300, 7: 2900, 8: 3900, 9: 5000, 10: 5900, 11: 7200, 12: 8400, 13: 10000, 14: 11500, 15: 13000, 16: 15000, 17: 18000, 18: 20000, 19: 22000, 20: 25000, 21: 33000 };
export const ndText = nd => (nd === 0.125 ? '1/8' : nd === 0.25 ? '1/4' : nd === 0.5 ? '1/2' : String(nd));
export const xpOf = nd => ND_XP[nd] ?? 0;
/** Bônus de proficiência pelo ND. */
export const profOf = nd => Math.max(2, Math.ceil(Math.max(1, nd) / 4) + 1);

// ---------------------------------------------------------------- aparência dos humanoides (receita do boneco)
const C = (top, bottom, shoes, o = {}) => ({ top, bottom, shoes, ...o });
const M = [];
const mon = (id, name, nd, o) => M.push({ id, name, nd, ...o });

// ================================================================ humanoides e goblinoides
mon('goblin', 'Goblin', 0.25, {
  type: 'Humanoide (goblinoide)', size: 'Pequeno', align: 'Neutro e Mau', ac: 15, acNote: 'armadura de couro, escudo', hp: '2d6', speed: { andar: 9 },
  at: { for: 8, des: 14, con: 10, int: 10, sab: 8, car: 8 }, senses: 'Visão no escuro 18 m, Percepção passiva 9', langs: 'Comum, Goblin',
  traits: [['Fuga Ágil', 'Ação bônus: Desengajar ou Esconder-se.']],
  attacks: [['Cimitarra', 4, '1d6 + 2', 'cortante', 'corpo a corpo, 1,5 m'], ['Arco curto', 4, '1d6 + 2', 'perfurante', 'à distância 24/96 m']],
  env: ['floresta', 'colina', 'masmorra', 'subterraneo', 'montanha'], height: 1.05,
  art: { look: { ears: { len: 1.5, up: 0.34, back: 1.7, wide: 0.46 }, nose: { len: 0.85, droop: 0.09, w: 0.18, red: 0.04 }, brow: 0.6, jaw: { tusk: 0.09 }, tufts: { color: '#2a1e14' }, claws: '#d8cfa8' }, doll: { base: 'masc', body: { skin: '#728c36', height: 1.05, muscle: 0.3, weight: 0.12, age: 0.93 }, face: { nose: 'pointed', eyeColor: '#ffd21a', eyeSize: 0.75, expression: 'angry', brows: 'none' }, hair: { style: 'shaved', color: '#728c36', facial: 'none' }, clothes: C(['peasant', '#5a4a3a'], ['shorts', '#3a2a1a'], ['barefoot'], { armor: ['leather_armor', '#5a3a22'] }), weapons: [['scimitar', 'hand'], ['shield_round', 'offhand']] } },
});
mon('hobgoblin', 'Hobgoblin', 0.5, {
  type: 'Humanoide (goblinoide)', size: 'Médio', align: 'Leal e Mau', ac: 18, acNote: 'cota de malha, escudo', hp: '2d8 + 2', speed: { andar: 9 },
  at: { for: 13, des: 12, con: 12, int: 10, sab: 10, car: 9 }, senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: 'Comum, Goblin',
  traits: [['Vantagem Marcial', '1×/turno: +2d6 de dano se um aliado estiver a 1,5 m do alvo.']],
  attacks: [['Espada longa', 3, '1d8 + 1', 'cortante', '1d10 + 1 com duas mãos'], ['Arco longo', 3, '1d8 + 1', 'perfurante', 'à distância 45/180 m']],
  env: ['floresta', 'colina', 'masmorra', 'subterraneo', 'montanha', 'cidade'], height: 1.8,
  art: { look: { ears: { len: 1.05, up: 0.5, back: 1.35, wide: 0.32 }, nose: { len: 0.45, droop: 0.08, w: 0.25, red: 0.3 }, brow: 1.5, jaw: { tusk: 0.15 } }, doll: { base: 'masc', body: { skin: '#c0502a', height: 1.8, muscle: 0.6, weight: 0.2 }, face: { ears: 'pointed', eyeColor: '#e0c040', expression: 'angry', brows: 'none' }, hair: { style: 'topknot', color: '#14161c', facial: 'none' }, clothes: C(['tunic', '#5c1418'], ['trousers_med', '#2e3038'], ['med_boots', '#2a1d16'], { armor: ['chainmail', '#6d737c'], gloves: ['bracers', '#3a2418'] }), weapons: [['sword', 'hand'], ['shield_heater', 'offhand']] } },
});
mon('bugbear', 'Bugbear', 1, {
  type: 'Humanoide (goblinoide)', size: 'Médio', align: 'Caótico e Mau', ac: 16, acNote: 'armadura de peles, escudo', hp: '5d8 + 5', speed: { andar: 9 },
  at: { for: 15, des: 14, con: 13, int: 8, sab: 11, car: 9 }, senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: 'Comum, Goblin',
  traits: [['Bruto', 'Arma corpo a corpo causa um dado extra de dano (incluído).'], ['Ataque Surpresa', '+2d6 contra criatura surpresa na 1ª rodada.']],
  attacks: [['Maça estrela', 4, '2d8 + 2', 'perfurante', 'corpo a corpo, 1,5 m'], ['Azagaia', 4, '2d6 + 2', 'perfurante', 'arremesso 9/36 m']],
  env: ['floresta', 'masmorra', 'subterraneo', 'montanha'], height: 2.1,
  art: { look: { ears: { len: 0.8, up: 0.3, back: 1.0, wide: 0.52 }, muzzle: { len: 1.3, w0: 0.46, w1: 0.25, h0: 0.2, h1: 0.13, color: '#8c6236', nose: '#1a1010', teeth: true }, ruff: { color: '#4a2c18', len: 0.4 }, brow: 1, claws: '#2a1e14' }, doll: { base: 'masc', body: { skin: '#a87b45', height: 2.1, muscle: 0.75, weight: 0.45 }, face: { ears: 'pointed', nose: 'broad', noseSize: 0.85, eyeColor: '#e0c040', expression: 'angry', brows: 'none' }, hair: { style: 'shaved', color: '#a87b45', facial: 'none' }, feat: { pattern: 'fur', patternColor: '#5a3a22' }, clothes: C(['none'], ['trousers_med', '#3a2a1a'], ['barefoot'], { armor: ['leather_armor', '#7a5233'], shoulders: ['fur_mantle', '#5a3a22'] }), weapons: [['morningstar', 'hand']] } },
});
mon('kobold', 'Kobold', 0.125, {
  type: 'Humanoide (kobold)', size: 'Pequeno', align: 'Leal e Mau', ac: 12, hp: '2d6 - 2', speed: { andar: 9 },
  at: { for: 7, des: 15, con: 9, int: 8, sab: 7, car: 8 }, senses: 'Visão no escuro 18 m, Percepção passiva 8', langs: 'Comum, Dracônico',
  traits: [['Sensibilidade à Luz Solar', 'Desvantagem em ataques e Percepção sob o sol.'], ['Táticas de Matilha', 'Vantagem no ataque se um aliado estiver a 1,5 m do alvo.']],
  attacks: [['Adaga', 4, '1d4 + 2', 'perfurante', 'corpo a corpo, 1,5 m'], ['Funda', 4, '1d4 + 2', 'contundente', 'à distância 9/36 m']],
  env: ['masmorra', 'subterraneo', 'montanha', 'floresta'], height: 0.85,
  art: { look: { muzzle: { len: 1.62, w0: 0.46, w1: 0.23, h0: 0.2, h1: 0.11, color: '#b2503a', teeth: true }, ears: { len: 0.55, up: 0.35, back: 1.2, wide: 0.3 }, brow: 0.6, loin: '#4a3222', claws: '#f0e4c8', tail: 0.9 }, doll: { base: 'andro', body: { skin: '#9a3a2a', height: 0.85, muscle: 0.3, weight: 0.1 }, face: { ears: 'normal', eyeColor: '#ffd21a', eyeSize: 0.75, expression: 'angry', brows: 'none' }, hair: { style: 'bald', facial: 'none' }, feat: { snout: 'reptile', pattern: 'scales', tail: 'reptile', horns: 'small', hornColor: '#e8e2d6', ears: 'none' }, clothes: C(['none'], ['none'], ['barefoot'], { armor: ['harness', '#3a2418'] }), weapons: [['dagger', 'hand']] } },
});
mon('orc', 'Orc', 0.5, {
  type: 'Humanoide (orc)', size: 'Médio', align: 'Caótico e Mau', ac: 13, acNote: 'armadura de peles', hp: '2d8 + 6', speed: { andar: 9 },
  at: { for: 16, des: 12, con: 16, int: 7, sab: 11, car: 10 }, senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: 'Comum, Orc',
  traits: [['Agressivo', 'Ação bônus: move até o deslocamento na direção de um inimigo que possa ver.']],
  attacks: [['Machado grande', 5, '1d12 + 3', 'cortante', 'corpo a corpo, 1,5 m'], ['Azagaia', 5, '1d6 + 3', 'perfurante', 'arremesso 9/36 m']],
  env: ['colina', 'montanha', 'floresta', 'masmorra', 'subterraneo', 'artico'], height: 1.95,
  art: { look: { ears: { len: 0.85, up: 0.4, back: 1.3, wide: 0.32 }, nose: { len: 0.3, droop: 0.05, w: 0.29, y: -0.08 }, brow: 1.5, jaw: { big: true, tusk: 0.21 } }, doll: { base: 'masc', body: { skin: '#7b8a5a', height: 1.95, muscle: 0.85, weight: 0.4 }, face: { ears: 'pointed', shape: 'square', jaw: 0.85, nose: 'broad', eyeColor: '#b51e1e', expression: 'angry', brows: 'none' }, hair: { style: 'mohawk', color: '#14161c', facial: 'none' }, feat: {}, clothes: C(['none'], ['trousers_med', '#3a2a1a'], ['med_boots', '#2a1d16'], { armor: ['harness', '#3a2418'], shoulders: ['fur_mantle', '#5a4a3a'], gloves: ['bracers', '#3a2418'] }), weapons: [['greataxe', 'hand']] } },
});
mon('gnoll', 'Gnoll', 0.5, {
  type: 'Humanoide (gnoll)', size: 'Médio', align: 'Caótico e Mau', ac: 15, acNote: 'armadura de peles, escudo', hp: '5d8', speed: { andar: 9 },
  at: { for: 14, des: 12, con: 11, int: 6, sab: 10, car: 7 }, senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: 'Gnoll',
  traits: [['Frenesi', 'Ao reduzir uma criatura a 0 PV, ação bônus: move metade e ataca com mordida.']],
  attacks: [['Mordida', 4, '1d4 + 2', 'perfurante', 'corpo a corpo, 1,5 m'], ['Lança', 4, '1d6 + 2', 'perfurante', '1d8 + 2 com duas mãos'], ['Arco longo', 3, '1d8 + 1', 'perfurante', 'à distância 45/180 m']],
  env: ['colina', 'floresta', 'planicie', 'deserto'], height: 2.1,
  art: { look: { muzzle: { len: 1.72, w0: 0.48, w1: 0.25, h0: 0.21, h1: 0.13, color: '#7a5c3a', nose: '#14100c', teeth: true }, topEars: { h: 0.44, lean: 0.2, round: true, color: '#8a6a44' }, ruff: { color: '#3e2a1c', len: 0.16 }, claws: '#2a1e14' }, doll: { base: 'masc', body: { skin: '#b09060', height: 2.1, muscle: 0.5, weight: 0.05 }, face: { ears: 'normal', eyeColor: '#e0c040', expression: 'angry', brows: 'none' }, hair: { style: 'mohawk', color: '#2e2018', facial: 'none' }, feat: { snout: 'canine', topEars: 'round', pattern: 'spots', patternColor: '#3e2a1c', ears: 'none' }, clothes: C(['none'], ['trousers_med', '#5a4a3a'], ['barefoot'], { armor: ['leather_armor', '#5a3a22'], shoulders: ['fur_mantle', '#7a6a4a'] }), weapons: [['spear', 'hand'], ['shield_round', 'offhand']] } },
});
mon('bandido', 'Bandido', 0.125, {
  type: 'Humanoide (qualquer raça)', size: 'Médio', align: 'Qualquer não leal', ac: 12, acNote: 'armadura de couro', hp: '2d8 + 2', speed: { andar: 9 },
  at: { for: 11, des: 12, con: 12, int: 10, sab: 10, car: 10 }, senses: 'Percepção passiva 10', langs: 'Comum',
  traits: [], attacks: [['Cimitarra', 3, '1d6 + 1', 'cortante', 'corpo a corpo, 1,5 m'], ['Besta leve', 3, '1d8 + 1', 'perfurante', 'à distância 24/96 m']],
  env: ['cidade', 'floresta', 'colina', 'litoral'], height: 1.75,
  art: { doll: { base: 'masc', body: { skin: '#c58660', height: 1.75, muscle: 0.5 }, face: { expression: 'angry', brows: 'angled' }, hair: { style: 'messy', color: '#2e2018', facial: 'stubble' }, clothes: C(['peasant', '#3a3d44'], ['trousers_med', '#1e1f24'], ['tall_boots', '#1e1f24'], { armor: ['leather_armor', '#3a2418'] }), acc: { mask: ['bandana', '#5c1418'], back: ['cloak_hood', '#2e3038'] }, weapons: [['scimitar', 'hand']] } },
});
mon('cultista', 'Cultista', 0.125, {
  type: 'Humanoide (qualquer raça)', size: 'Médio', align: 'Qualquer não bom', ac: 12, acNote: 'armadura de couro', hp: '2d8', speed: { andar: 9 },
  at: { for: 11, des: 12, con: 10, int: 10, sab: 11, car: 10 }, senses: 'Percepção passiva 10', langs: 'Comum',
  traits: [['Devoção Sombria', 'Vantagem contra enfeitiçado e amedrontado.']], attacks: [['Cimitarra', 3, '1d6 + 1', 'cortante', 'corpo a corpo, 1,5 m']],
  env: ['cidade', 'masmorra', 'cemiterio', 'subterraneo'], height: 1.72,
  art: { look: {}, doll: { base: 'andro', body: { skin: '#e2a982', height: 1.72 }, face: { expression: 'serene' }, hair: { style: 'bald', facial: 'none' }, clothes: C(['robe_cult', '#14161c', '#8e1d22'], ['none'], ['barefoot']), acc: { neck: ['amulet', '#d9b04a'], hat: ['hood', '#14161c'] }, weapons: [['sickle', 'hand']] } },
});
mon('homem-lagarto', 'Homem-lagarto', 0.5, {
  type: 'Humanoide (povo-lagarto)', size: 'Médio', align: 'Neutro', ac: 15, acNote: 'armadura natural, escudo', hp: '4d8 + 4', speed: { andar: 9, natacao: 9 },
  at: { for: 15, des: 10, con: 13, int: 7, sab: 12, car: 7 }, senses: 'Percepção passiva 13', langs: 'Dracônico',
  traits: [['Prender a Respiração', 'Até 15 minutos.']], attacks: [['Mordida', 4, '1d6 + 2', 'perfurante', 'corpo a corpo, 1,5 m'], ['Clava pesada', 4, '1d6 + 2', 'contundente', 'corpo a corpo, 1,5 m'], ['Azagaia', 4, '1d6 + 2', 'perfurante', 'arremesso 9/36 m']],
  env: ['pantano', 'litoral', 'floresta'], height: 1.85,
  art: { look: { muzzle: { len: 1.85, w0: 0.46, w1: 0.25, h0: 0.19, h1: 0.11, color: '#5f8446', teeth: true }, tufts: { kind: 'crest', color: '#2c4a22' }, brow: 0.9, loin: '#5a4128', claws: '#e8dfc0' }, doll: { base: 'masc', body: { skin: '#4a6a3a', height: 1.85, muscle: 0.6 }, face: { eyeColor: '#e0c040', expression: 'neutral', brows: 'none' }, hair: { style: 'bald', facial: 'none' }, feat: { snout: 'reptile', pattern: 'scales', tail: 'reptile', ears: 'none' }, clothes: C(['none'], ['none'], ['barefoot'], { armor: ['harness', '#5a3a22'] }), weapons: [['club', 'hand'], ['shield_round', 'offhand']] } },
});
mon('drow', 'Guerreiro drow', 0.25, {
  type: 'Humanoide (elfo)', size: 'Médio', align: 'Neutro e Mau', ac: 15, acNote: 'camisão de malha', hp: '3d8', speed: { andar: 9 },
  at: { for: 10, des: 14, con: 10, int: 11, sab: 11, car: 12 }, senses: 'Visão no escuro 36 m, Percepção passiva 12', langs: 'Élfico, Subcomum',
  traits: [['Ancestralidade Feérica', 'Vantagem contra enfeitiçado; não dorme por magia.'], ['Sensibilidade à Luz Solar', 'Desvantagem sob o sol.']],
  attacks: [['Espada curta', 4, '1d6 + 2', 'perfurante', 'corpo a corpo, 1,5 m'], ['Besta de mão', 4, '1d6 + 2', 'perfurante', 'veneno: CD 13 Con ou envenenado 1 hora']],
  env: ['subterraneo', 'masmorra'], height: 1.65,
  art: { doll: { base: 'fem', body: { skin: '#3a3446', height: 1.65, muscle: 0.3, weight: 0.05 }, face: { ears: 'long', eyeColor: '#b51e1e', expression: 'angry' }, hair: { style: 'long', color: '#f4efe6' }, clothes: C(['longsleeve', '#14161c'], ['leggings', '#14161c'], ['tall_boots', '#14161c'], { armor: ['chainmail', '#3a3d44'] }), acc: { back: ['cape', '#3a2a5a'] }, weapons: [['shortsword', 'hand'], ['handcrossbow', 'hip']] } },
});
mon('cavaleiro', 'Cavaleiro', 3, {
  type: 'Humanoide (qualquer raça)', size: 'Médio', align: 'Qualquer', ac: 18, acNote: 'armadura de placas', hp: '8d8 + 16', speed: { andar: 9 },
  at: { for: 16, des: 11, con: 14, int: 11, sab: 11, car: 15 }, senses: 'Percepção passiva 10', langs: 'Comum',
  traits: [['Bravo', 'Vantagem contra amedrontado.'], ['Ataques Múltiplos', 'Dois ataques corpo a corpo.']],
  attacks: [['Espada grande', 5, '2d6 + 3', 'cortante', 'corpo a corpo, 1,5 m'], ['Besta pesada', 2, '1d10', 'perfurante', 'à distância 30/120 m']],
  env: ['cidade', 'colina'], height: 1.85,
  art: { doll: { base: 'masc', body: { skin: '#d49a72', height: 1.85, muscle: 0.7 }, hair: { style: 'crew', color: '#3e2a1c', facial: 'short' }, clothes: C(['tunic', '#2d5f8e'], ['greaves_plate', '#c9ced6'], ['sabatons', '#c9ced6'], { armor: ['breastplate', '#c9ced6'], shoulders: ['pauldrons_big', '#c9ced6'], gloves: ['gauntlets', '#c9ced6'] }), acc: { hat: ['helmet_knight', '#c9ced6'], back: ['cape', '#2d5f8e'] }, weapons: [['greatsword', 'hand']] } },
});
// ================================================================ mortos-vivos
mon('esqueleto', 'Esqueleto', 0.25, {
  type: 'Morto-vivo', size: 'Médio', align: 'Leal e Mau', ac: 13, acNote: 'restos de armadura', hp: '2d8 + 4', speed: { andar: 9 },
  at: { for: 10, des: 14, con: 15, int: 6, sab: 8, car: 5 }, senses: 'Visão no escuro 18 m, Percepção passiva 9', langs: 'Entende os idiomas que sabia em vida',
  resist: 'Vulnerável a contundente; imune a veneno, exaustão, envenenado',
  traits: [], attacks: [['Espada curta', 4, '1d6 + 2', 'perfurante', 'corpo a corpo, 1,5 m'], ['Arco curto', 4, '1d6 + 2', 'perfurante', 'à distância 24/96 m']],
  env: ['masmorra', 'cemiterio', 'subterraneo'], height: 1.75, art: { kind: 'skeleton', color: '#e8e0c8', weapon: 'sword', shield: true },
});
mon('zumbi', 'Zumbi', 0.25, {
  type: 'Morto-vivo', size: 'Médio', align: 'Neutro e Mau', ac: 8, hp: '3d8 + 9', speed: { andar: 6 },
  at: { for: 13, des: 6, con: 16, int: 3, sab: 6, car: 5 }, senses: 'Visão no escuro 18 m, Percepção passiva 8', langs: 'Entende os idiomas que sabia em vida', resist: 'Imune a veneno, envenenado',
  traits: [['Fortitude de Morto-vivo', 'Ao cair a 0 PV (sem ser radiante/crítico), salvaguarda de Con CD 5 + dano para ficar com 1 PV.']],
  attacks: [['Pancada', 3, '1d6 + 1', 'contundente', 'corpo a corpo, 1,5 m']],
  env: ['cemiterio', 'masmorra', 'pantano', 'cidade'], height: 1.75,
  art: { look: { face: 'zombie', tears: true, tufts: { color: '#3e3a30' } }, doll: { base: 'masc', body: { skin: '#8a9a78', height: 1.75, muscle: 0.3, weight: 0.05, age: 0.6 }, face: { eyeColor: '#e8e8e8', expression: 'pain', brows: 'none' }, hair: { style: 'shaved', color: '#8a9a78', facial: 'none' }, marks: ['stitches', 'scar_cheek', 'bags', 'burn'], feat: { pattern: 'rot', patternColor: '#4a5a3a' }, clothes: C(['peasant', '#6a6458'], ['trousers_med', '#4a4438'], ['barefoot']) } },
});
mon('carnical', 'Carniçal', 1, {
  type: 'Morto-vivo', size: 'Médio', align: 'Caótico e Mau', ac: 12, hp: '5d8', speed: { andar: 9 },
  at: { for: 13, des: 15, con: 10, int: 7, sab: 10, car: 6 }, senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: 'Comum', resist: 'Imune a veneno, enfeitiçado, exaustão, envenenado',
  traits: [], attacks: [['Mordida', 2, '2d6 + 2', 'perfurante', 'corpo a corpo, 1,5 m'], ['Garras', 4, '2d4 + 2', 'cortante', 'CD 10 Con ou paralisado 1 minuto (não-elfo)']],
  env: ['cemiterio', 'masmorra', 'subterraneo'], height: 1.6,
  art: { look: { face: 'ghoul', ribs: true, loin: '#4a4438', claws: '#3a3226', brow: 0.4 }, doll: { base: 'andro', body: { skin: '#9aa08a', height: 1.6, muscle: 0.2, weight: 0, age: 0.7 }, face: { eyeColor: '#e0c040', expression: 'rage', brows: 'none' }, hair: { style: 'bald', facial: 'none' }, feat: { ears: 'pointed', pattern: 'rot', patternColor: '#5a5a40', tusks: 'none' }, clothes: C(['none'], ['none'], ['barefoot']) } },
});
mon('mumia', 'Múmia', 3, {
  type: 'Morto-vivo', size: 'Médio', align: 'Leal e Mau', ac: 11, acNote: 'armadura natural', hp: '9d8 + 18', speed: { andar: 6 },
  at: { for: 16, des: 8, con: 15, int: 6, sab: 10, car: 12 }, senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: 'Os idiomas que sabia em vida', resist: 'Vulnerável a fogo; imune a necrótico, veneno',
  traits: [['Olhar Pavoroso', 'CD 11 Sab ou amedrontado até o fim do próximo turno.']], attacks: [['Punho Podre', 5, '2d6 + 3', 'contundente', '+3d6 necrótico; CD 12 Con ou podridão de múmia']],
  env: ['masmorra', 'cemiterio', 'deserto'], height: 1.75,
  art: { look: { face: 'mummy', wraps: true }, doll: { base: 'andro', body: { skin: '#8d7a58', height: 1.75, muscle: 0.2, weight: 0 }, face: { eyeColor: '#39ff14', expression: 'angry', brows: 'none' }, hair: { style: 'bald', facial: 'none' }, feat: { pattern: 'wraps', patternColor: '#4a3a24' }, clothes: C(['none'], ['none'], ['barefoot']), acc: { neck: ['amulet', '#d9b04a'] } } },
});
mon('espectro', 'Espectro', 1, {
  type: 'Morto-vivo', size: 'Médio', align: 'Caótico e Mau', ac: 12, hp: '5d8', speed: { andar: 0, voo: 15 },
  at: { for: 1, des: 14, con: 11, int: 10, sab: 10, car: 11 }, senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: 'Entende os idiomas que sabia em vida', resist: 'Resistência a ácido, frio, fogo, elétrico, trovão; contundente/cortante/perfurante não mágico',
  traits: [['Movimento Incorpóreo', 'Atravessa criaturas e objetos (1d10 de força se terminar dentro).'], ['Sensibilidade à Luz Solar', 'Desvantagem sob o sol.']], attacks: [['Drenar Vida', 4, '3d6', 'necrótico', 'CD 10 Con ou o PV máximo diminui']],
  env: ['cemiterio', 'masmorra'], height: 1.8, float: true,
  art: { look: {}, doll: { base: 'andro', body: { skin: '#a8b8c8', height: 1.8, muscle: 0, weight: 0 }, face: { eyeColor: '#e8f4ff', expression: 'scared', brows: 'none' }, hair: { style: 'very_long', color: '#c9d8e8' }, style: { light: 'cold' }, clothes: C(['robe_cult', '#5a6a7a', '#3a4a5a'], ['none'], ['barefoot']), acc: { hat: ['hood', '#3a4a5a'] } } },
});
mon('fantasma', 'Fantasma', 4, {
  type: 'Morto-vivo', size: 'Médio', align: 'Qualquer', ac: 11, hp: '10d8', speed: { andar: 0, voo: 12 },
  at: { for: 7, des: 13, con: 10, int: 10, sab: 12, car: 17 }, senses: 'Visão no escuro 18 m, Percepção passiva 11', langs: 'Os idiomas que sabia em vida', resist: 'Resistência a ácido, fogo, elétrico, trovão; imune a frio, necrótico, veneno',
  traits: [['Visão Etérea', 'Enxerga 18 m no Plano Etéreo.'], ['Movimento Incorpóreo', 'Atravessa criaturas e objetos.']], attacks: [['Toque Murchante', 5, '4d6 + 3', 'necrótico', 'corpo a corpo, 1,5 m']],
  actions: [['Semblante Horripilante', 'CD 13 Sab ou amedrontado e envelhece 1d4 × 10 anos.'], ['Possessão (Recarga 6)', 'CD 13 Car ou é possuído.']],
  env: ['cemiterio', 'cidade', 'masmorra'], height: 1.75, float: true,
  art: { doll: { base: 'fem', body: { skin: '#c8dcf0', height: 1.75, muscle: 0, weight: 0 }, face: { eyeColor: '#e8f4ff', expression: 'sad', brows: 'thin' }, hair: { style: 'very_long', color: '#dfe4ee' }, style: { light: 'cold' }, clothes: C(['dress_medieval', '#a8c0d8', '#dfe4ee'], ['none'], ['barefoot']) } },
});
mon('vampiro', 'Vampiro', 13, {
  type: 'Morto-vivo (metamorfo)', size: 'Médio', align: 'Leal e Mau', ac: 16, acNote: 'armadura natural', hp: '17d8 + 68', speed: { andar: 9 },
  at: { for: 18, des: 18, con: 18, int: 17, sab: 15, car: 18 }, senses: 'Visão no escuro 36 m, Percepção passiva 17', langs: 'Os idiomas que sabia em vida', resist: 'Resistência a necrótico; contundente/cortante/perfurante não mágico',
  traits: [['Metamorfo', 'Vira morcego, névoa ou volta à forma verdadeira.'], ['Resistência Lendária (3/dia)', 'Escolhe passar numa salvaguarda que falhou.'], ['Regeneração', 'Recupera 20 PV por turno se tiver ao menos 1 PV (não sob sol/água corrente).'], ['Escalada Aracnídea', 'Escala superfícies difíceis e tetos.'], ['Fraquezas', 'Não entra sem convite; água corrente e sol ferem; estaca no coração paralisa.']],
  attacks: [['Ataque desarmado', 9, '1d8 + 4', 'contundente', 'ou agarra (CD 18)'], ['Mordida', 9, '1d6 + 4', 'perfurante', '+3d6 necrótico; reduz o PV máximo e cura o vampiro']],
  actions: [['Ataques Múltiplos', 'Dois ataques (só um pode ser mordida).'], ['Enfeitiçar', 'CD 17 Sab ou fica enfeitiçado.'], ['Filhos da Noite (1/dia)', 'Chama 2d4 enxames de morcegos/ratos ou 3d6 lobos.']],
  env: ['cidade', 'cemiterio', 'masmorra'], height: 1.85,
  art: { doll: { base: 'masc', body: { skin: '#e8e2d6', height: 1.85, muscle: 0.4 }, face: { eyeColor: '#d41c2c', expression: 'flirty', brows: 'arched', ears: 'pointed' }, hair: { style: 'slick', color: '#0f0c0b', facial: 'none' }, feat: { tusks: 'fangs' }, clothes: C(['shirt', '#f1efe9'], ['pants', '#14161c'], ['tall_boots', '#14161c'], { outer: ['doublet', '#14161c', '#8e1d22'] }), acc: { back: ['cape', '#5c1418'], neck: ['pendant', '#b3121b'] } } },
});
mon('lich', 'Lich', 21, {
  type: 'Morto-vivo', size: 'Médio', align: 'Qualquer mau', ac: 17, acNote: 'armadura natural', hp: '18d8 + 54', speed: { andar: 9 },
  at: { for: 11, des: 16, con: 16, int: 20, sab: 14, car: 16 }, senses: 'Visão verdadeira 36 m, Percepção passiva 19', langs: 'Comum + 5', resist: 'Resistência a frio, elétrico, necrótico; imune a veneno e não mágico',
  traits: [['Resistência Lendária (3/dia)', 'Escolhe passar numa salvaguarda.'], ['Rejuvenescimento', 'Volta em 1d10 dias se o filactério existir.'], ['Conjuração', 'Mago de 18º nível (CD 20, +12): bola de fogo, contramágica, dedo da morte, palavra de poder matar…'], ['Resistência a Expulsão', 'Vantagem contra efeitos que expulsam mortos-vivos.']],
  attacks: [['Toque Paralisante', 12, '3d6', 'frio', 'CD 18 Con ou paralisado 1 minuto']],
  actions: [['Ações Lendárias (3)', 'Truque, Toque Paralisante, Olhar Aterrorizante, Romper a Vida (3d6 necrótico em área).']],
  env: ['masmorra', 'cemiterio'], height: 1.85,
  art: { look: { face: 'skull' }, doll: { base: 'masc', body: { skin: '#bfb7a0', height: 1.85, muscle: 0, weight: 0, age: 1 }, face: { eyeColor: '#39ff14', expression: 'angry', brows: 'none', nose: 'snub', noseSize: 0.05 }, hair: { style: 'bald', facial: 'none' }, feat: { pattern: 'bone', patternColor: '#7a7060', glow: '#39ff14' }, clothes: C(['robe_mage', '#3a2a5a', '#e0a32e'], ['none'], ['med_boots', '#14161c']), acc: { hat: ['crown', '#d9b04a'], back: ['cape', '#14161c'], neck: ['amulet', '#39ff14'] }, weapons: [['staff', 'hand', '#39ff14']] } },
});
mon('lobisomem', 'Lobisomem', 3, {
  type: 'Humanoide (humano, metamorfo)', size: 'Médio', align: 'Caótico e Mau', ac: 12, acNote: 'armadura natural (forma híbrida)', hp: '9d8 + 18', speed: { andar: 9 },
  at: { for: 15, des: 13, con: 14, int: 10, sab: 11, car: 10 }, senses: 'Percepção passiva 14', langs: 'Comum (não fala como lobo)', resist: 'Imune a contundente/cortante/perfurante não mágico e não prateado',
  traits: [['Metamorfo', 'Vira lobo ou híbrido lobo-humano.'], ['Audição e Faro Aguçados', 'Vantagem em Percepção por audição ou cheiro.']],
  attacks: [['Mordida', 4, '1d8 + 2', 'perfurante', 'CD 12 Con ou licantropia'], ['Garras', 4, '2d4 + 2', 'cortante', 'corpo a corpo, 1,5 m']],
  actions: [['Ataques Múltiplos', 'Dois ataques: mordida e garras.']],
  env: ['floresta', 'colina', 'cidade'], height: 2.05,
  art: { look: { muzzle: { len: 1.8, w0: 0.5, w1: 0.25, h0: 0.22, h1: 0.13, color: '#6a5238', nose: '#100c0a', teeth: true }, topEars: { h: 0.46, lean: 0.2, color: '#4e3826' }, ruff: { color: '#3e2a1c', len: 0.28 }, brow: 0.9, claws: '#efe6d0' }, doll: { base: 'masc', body: { skin: '#5a4a3a', height: 2.05, muscle: 0.85, weight: 0.3 }, face: { eyeColor: '#e0c040', expression: 'rage', brows: 'none' }, hair: { style: 'shaved', color: '#5a4a3a', facial: 'none' }, feat: { snout: 'canine', topEars: 'wolf', pattern: 'fur', patternColor: '#3e2a1c', tail: 'wolf', ears: 'none' }, clothes: C(['none'], ['shorts', '#3a3d44'], ['barefoot']) } },
});
// ================================================================ gigantes e afins
mon('ogro', 'Ogro', 2, {
  type: 'Gigante', size: 'Grande', align: 'Caótico e Mau', ac: 11, acNote: 'armadura de peles', hp: '7d10 + 21', speed: { andar: 12 },
  at: { for: 19, des: 8, con: 16, int: 5, sab: 7, car: 7 }, senses: 'Visão no escuro 18 m, Percepção passiva 8', langs: 'Comum, Gigante',
  traits: [], attacks: [['Clava grande', 6, '2d8 + 4', 'contundente', 'corpo a corpo, 1,5 m'], ['Azagaia', 6, '2d6 + 4', 'perfurante', 'arremesso 9/36 m']],
  env: ['colina', 'floresta', 'montanha', 'pantano', 'masmorra'], height: 2.9,
  art: { doll: { base: 'masc', body: { skin: '#a89a6a', height: 2.9, muscle: 0.6, weight: 0.95, age: 0.4 }, face: { shape: 'round', jaw: 0.9, nose: 'broad', noseSize: 0.95, eyeColor: '#6b4423', expression: 'angry', brows: 'bushy', ears: 'big' }, hair: { style: 'messy', color: '#2e2018', facial: 'stubble' }, feat: { tusks: 'small' }, clothes: C(['none'], ['shorts', '#5a4a3a'], ['barefoot'], { armor: ['harness', '#3a2418'], shoulders: ['fur_mantle', '#6e4a2a'] }), weapons: [['greatclub', 'hand']] } },
});
mon('troll', 'Troll', 5, {
  type: 'Gigante', size: 'Grande', align: 'Caótico e Mau', ac: 15, acNote: 'armadura natural', hp: '8d10 + 40', speed: { andar: 9 },
  at: { for: 18, des: 13, con: 20, int: 7, sab: 9, car: 7 }, senses: 'Visão no escuro 18 m, Percepção passiva 12', langs: 'Gigante',
  traits: [['Faro Aguçado', 'Vantagem em Percepção pelo cheiro.'], ['Regeneração', 'Recupera 10 PV por turno; fogo ou ácido impedem por um turno.']],
  attacks: [['Mordida', 7, '1d6 + 4', 'perfurante', 'corpo a corpo, 1,5 m'], ['Garra', 7, '2d6 + 4', 'cortante', 'corpo a corpo, 1,5 m (×2)']],
  actions: [['Ataques Múltiplos', 'Três ataques: mordida e duas garras.']],
  env: ['floresta', 'pantano', 'montanha', 'colina', 'masmorra', 'artico'], height: 2.75,
  art: { doll: { base: 'masc', body: { skin: '#5a7a4a', height: 2.75, muscle: 0.55, weight: 0.05, legs: 0.8, age: 0.5 }, face: { shape: 'long', nose: 'aquiline', noseSize: 1, eyeColor: '#e0c040', expression: 'rage', brows: 'bushy', ears: 'goblin' }, hair: { style: 'dreads', color: '#2e3a22', facial: 'none' }, feat: { pattern: 'spots', patternColor: '#3a5a2a', tusks: 'small' }, clothes: C(['none'], ['shorts', '#3a3020'], ['barefoot']) } },
});
mon('gigante-colina', 'Gigante da colina', 5, {
  type: 'Gigante', size: 'Enorme', align: 'Caótico e Mau', ac: 13, acNote: 'armadura natural', hp: '10d12 + 40', speed: { andar: 12 },
  at: { for: 21, des: 8, con: 19, int: 5, sab: 9, car: 6 }, senses: 'Percepção passiva 12', langs: 'Gigante',
  traits: [], attacks: [['Clava grande', 8, '3d8 + 5', 'contundente', 'alcance 3 m'], ['Pedra', 8, '3d10 + 5', 'contundente', 'arremesso 18/72 m']],
  actions: [['Ataques Múltiplos', 'Dois ataques com a clava grande.']],
  env: ['colina', 'montanha', 'floresta'], height: 4.8,
  art: { doll: { base: 'masc', body: { skin: '#d49a72', height: 3.2, muscle: 0.5, weight: 0.9, age: 0.45 }, face: { shape: 'round', nose: 'broad', noseSize: 0.9, expression: 'angry', brows: 'bushy', ears: 'big' }, hair: { style: 'messy', color: '#553821', facial: 'full' }, clothes: C(['peasant', '#7a6a4a'], ['shorts', '#5a4a3a'], ['barefoot'], { shoulders: ['fur_mantle', '#6e4a2a'] }), weapons: [['greatclub', 'hand']] } },
});
mon('minotauro', 'Minotauro', 3, {
  type: 'Monstruosidade', size: 'Grande', align: 'Caótico e Mau', ac: 14, acNote: 'armadura natural', hp: '9d10 + 27', speed: { andar: 12 },
  at: { for: 18, des: 11, con: 16, int: 6, sab: 16, car: 9 }, senses: 'Visão no escuro 18 m, Percepção passiva 17', langs: 'Abissal',
  traits: [['Investida', 'Após mover 3 m em linha reta, chifrada +2d8 e empurra 3 m (CD 14 For ou derrubado).'], ['Memória Labiríntica', 'Lembra todo caminho percorrido.'], ['Imprudente', 'Vantagem nos ataques; ataques contra ele também têm vantagem.']],
  attacks: [['Machado grande', 6, '2d12 + 4', 'cortante', 'corpo a corpo, 1,5 m'], ['Chifrada', 6, '2d8 + 4', 'perfurante', 'corpo a corpo, 1,5 m']],
  env: ['masmorra', 'subterraneo', 'colina'], height: 2.6,
  art: { look: { muzzle: { len: 1.52, w0: 0.58, w1: 0.46, h0: 0.22, h1: 0.17, y0: -0.18, y1: -0.24, color: '#8a5e4c', nostril: 0.07, ring: true }, brow: 1.2 }, doll: { base: 'masc', body: { skin: '#5a3a22', height: 2.6, muscle: 0.95, weight: 0.4 }, face: { eyeColor: '#b51e1e', expression: 'rage', brows: 'none', ears: 'normal' }, hair: { style: 'bald', facial: 'none' }, feat: { snout: 'bull', horns: 'bull', hornColor: '#e2d6bc', pattern: 'fur', patternColor: '#3e2a1c', tail: 'cow', ears: 'cow', legs: 'goat' }, clothes: C(['none'], ['kilt', '#5c1418', '#1e1f24'], ['barefoot'], { armor: ['harness', '#3a2418'], gloves: ['bracers', '#3a2418'] }), weapons: [['greataxe', 'hand']] } },
});
mon('harpia', 'Harpia', 1, {
  type: 'Monstruosidade', size: 'Médio', align: 'Caótico e Mau', ac: 11, hp: '7d8 + 7', speed: { andar: 6, voo: 12 },
  at: { for: 12, des: 13, con: 12, int: 7, sab: 10, car: 13 }, senses: 'Percepção passiva 10', langs: 'Comum',
  traits: [], attacks: [['Garras', 3, '2d4 + 1', 'cortante', 'corpo a corpo, 1,5 m'], ['Clava', 3, '1d4 + 1', 'contundente', 'corpo a corpo, 1,5 m']],
  actions: [['Canção Sedutora', 'Criaturas a 90 m: CD 11 Sab ou enfeitiçadas e atraídas.']],
  env: ['montanha', 'litoral', 'floresta'], height: 1.6,
  art: { look: { loin: '#5a3a22', claws: '#2a1a10' }, doll: { base: 'fem', body: { skin: '#c8a888', height: 1.6, muscle: 0.2, weight: 0 }, face: { eyeColor: '#e0c040', expression: 'flirty', ears: 'pointed' }, hair: { style: 'long_wavy', color: '#3e2a1c' }, feat: { pattern: 'feathers', patternColor: '#5a3a22', legs: 'bird' }, clothes: C(['none'], ['none'], ['barefoot']), acc: { back: ['wings', '#6e4a2a'] } } },
});
mon('gargula', 'Gárgula', 2, {
  type: 'Elemental', size: 'Médio', align: 'Caótico e Mau', ac: 15, acNote: 'armadura natural', hp: '7d8 + 21', speed: { andar: 9, voo: 18 },
  at: { for: 15, des: 11, con: 16, int: 6, sab: 11, car: 7 }, senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: 'Terran', resist: 'Contundente/cortante/perfurante não mágico (exceto adamante); imune a veneno',
  traits: [['Aparência Falsa', 'Imóvel, é indistinguível de uma estátua.']], attacks: [['Mordida', 4, '1d6 + 2', 'perfurante', 'corpo a corpo, 1,5 m'], ['Garras', 4, '1d6 + 2', 'cortante', 'corpo a corpo, 1,5 m']],
  env: ['cidade', 'masmorra', 'montanha', 'cemiterio'], height: 1.8,
  art: { look: { muzzle: { len: 1.36, w0: 0.46, w1: 0.27, h0: 0.18, h1: 0.12, color: '#8c8e90', nose: '#3a3c3e', teeth: true }, brow: 1.3, loin: '#55575a', claws: '#2a2c2e' }, doll: { base: 'masc', body: { skin: '#7a7c7e', height: 1.8, muscle: 0.7, weight: 0.1 }, face: { eyeColor: '#d41c2c', expression: 'rage', brows: 'none', ears: 'pointed' }, hair: { style: 'bald', facial: 'none' }, feat: { pattern: 'stone', patternColor: '#4a4c4e', horns: 'ram', hornColor: '#5a5c5e', tail: 'devil', tailColor: '#6a6c6e', snout: 'canine' }, clothes: C(['none'], ['none'], ['barefoot']), acc: { back: ['wings_demon', '#5a5c5e'] } } },
});
// ================================================================ infernais e abissais
mon('diabrete', 'Diabrete', 1, {
  type: 'Corruptor (diabo, metamorfo)', size: 'Miúdo', align: 'Leal e Mau', ac: 13, hp: '3d4 + 3', speed: { andar: 6, voo: 12 },
  at: { for: 6, des: 17, con: 13, int: 11, sab: 12, car: 14 }, senses: 'Visão no escuro 36 m, Percepção passiva 11', langs: 'Infernal, Comum', resist: 'Resistência a frio e não mágico; imune a fogo e veneno',
  traits: [['Metamorfo', 'Vira rato, corvo ou aranha.'], ['Visão do Diabo', 'Escuridão mágica não atrapalha.'], ['Resistência à Magia', 'Vantagem contra magia.']],
  attacks: [['Ferrão', 5, '1d4 + 3', 'perfurante', '+3d6 veneno (CD 11 Con, metade)']], actions: [['Invisibilidade', 'Fica invisível até atacar.']],
  env: ['planos', 'cidade', 'masmorra'], height: 0.7,
  art: { look: { ears: { len: 0.7, up: 0.45, back: 1.1, wide: 0.26 }, jaw: { tusk: 0.07 }, brow: 0.6, loin: '#3a1410', claws: '#1a0e0a' }, doll: { base: 'andro', body: { skin: '#9a2a24', height: 0.7, muscle: 0.3, weight: 0 }, face: { eyeColor: '#e0c040', expression: 'flirty', ears: 'pointed' }, hair: { style: 'bald', facial: 'none' }, feat: { horns: 'tiefling', hornColor: '#2a1e1a', tail: 'devil' }, clothes: C(['none'], ['none'], ['barefoot']), acc: { back: ['wings_demon', '#5a1a14'] } } },
});
mon('diabo-barbado', 'Diabo Barbado', 3, {
  type: 'Corruptor (diabo)', size: 'Médio', align: 'Leal e Mau', ac: 13, acNote: 'armadura natural', hp: '8d8 + 16', speed: { andar: 9 },
  at: { for: 16, des: 15, con: 15, int: 9, sab: 11, car: 11 }, senses: 'Visão no escuro 36 m, Percepção passiva 10', langs: 'Infernal, telepatia 36 m', resist: 'Resistência a frio e não mágico; imune a fogo e veneno',
  traits: [['Visão do Diabo', 'Escuridão mágica não atrapalha.'], ['Resistência à Magia', 'Vantagem contra magia.'], ['Firmeza', 'Não pode ser amedrontado enquanto vê um aliado a 9 m.']],
  attacks: [['Barba', 5, '1d8 + 2', 'perfurante', 'CD 12 Con ou envenenado (sem recuperar PV)'], ['Glaive', 5, '1d10 + 3', 'cortante', 'alcance 3 m; ferida infernal']],
  actions: [['Ataques Múltiplos', 'Dois ataques: barba e glaive.']],
  env: ['planos', 'masmorra'], height: 1.85,
  art: { look: { brow: 1, claws: '#1a0e0a' }, doll: { base: 'masc', body: { skin: '#b0423e', height: 1.85, muscle: 0.75 }, face: { eyeColor: '#e0c040', expression: 'rage', ears: 'pointed', brows: 'angled' }, hair: { style: 'bald', facial: 'long', facialColor: '#3a1414' }, feat: { horns: 'tiefling', hornColor: '#1a1414', tail: 'devil', legs: 'goat' }, clothes: C(['none'], ['kilt', '#3a1414', '#14161c'], ['barefoot'], { armor: ['harness', '#1a1414'], shoulders: ['pauldrons', '#3a3d44'] }), weapons: [['glaive', 'hand']] } },
});
mon('quasit', 'Quasit', 1, {
  type: 'Corruptor (demônio, metamorfo)', size: 'Miúdo', align: 'Caótico e Mau', ac: 13, hp: '3d4', speed: { andar: 12 },
  at: { for: 5, des: 17, con: 10, int: 7, sab: 10, car: 10 }, senses: 'Visão no escuro 36 m, Percepção passiva 10', langs: 'Abissal, Comum', resist: 'Resistência a frio, fogo, elétrico e não mágico; imune a veneno',
  traits: [['Metamorfo', 'Vira morcego, centopeia ou sapo.'], ['Resistência à Magia', 'Vantagem contra magia.']], attacks: [['Garras', 4, '1d4 + 3', 'perfurante', 'CD 10 Con ou 2d4 veneno e envenenado']],
  actions: [['Assustar (1/dia)', 'CD 10 Sab ou amedrontado.'], ['Invisibilidade', 'Fica invisível até atacar.']],
  env: ['planos', 'masmorra'], height: 0.7,
  art: { look: { ears: { len: 1.15, up: 0.5, back: 1.4, wide: 0.34 }, jaw: { tusk: 0.08 }, brow: 0.8, loin: '#2a3018', claws: '#e0d8b0' }, doll: { base: 'andro', body: { skin: '#5a7a3a', height: 0.7, muscle: 0.2, weight: 0.3 }, face: { eyeColor: '#d41c2c', expression: 'angry', brows: 'none' }, hair: { style: 'bald', facial: 'none' }, feat: { horns: 'small', hornColor: '#2a2a20', tail: 'devil', pattern: 'spots', patternColor: '#3a5a2a' }, clothes: C(['none'], ['none'], ['barefoot']) } },
});
mon('vrock', 'Vrock (demônio)', 6, {
  type: 'Corruptor (demônio)', size: 'Grande', align: 'Caótico e Mau', ac: 15, acNote: 'armadura natural', hp: '11d10 + 44', speed: { andar: 12, voo: 18 },
  at: { for: 17, des: 15, con: 18, int: 8, sab: 13, car: 8 }, senses: 'Visão no escuro 36 m, Percepção passiva 11', langs: 'Abissal, telepatia 36 m', resist: 'Resistência a frio, fogo, elétrico e não mágico; imune a veneno',
  traits: [['Resistência à Magia', 'Vantagem contra magia.']], attacks: [['Bico', 6, '2d6 + 3', 'perfurante', 'corpo a corpo, 1,5 m'], ['Garras', 6, '2d10 + 3', 'cortante', 'corpo a corpo, 1,5 m']],
  actions: [['Esporos (Recarga 6)', '3d10 veneno por turno a 4,5 m (CD 14 Con).'], ['Grito Atordoante (1/dia)', 'CD 14 Con ou atordoado.']],
  env: ['planos'], height: 2.6,
  art: { look: { ruff: { color: '#27351c', len: 0.2 }, loin: '#2a2a1a', claws: '#e0d8b0' }, doll: { base: 'masc', body: { skin: '#5a6a4a', height: 2.6, muscle: 0.5, weight: 0, legs: 0.8 }, face: { eyeColor: '#d41c2c', expression: 'rage', brows: 'none' }, hair: { style: 'bald', facial: 'none' }, feat: { snout: 'vulture', snoutColor: '#3a3028', pattern: 'feathers', patternColor: '#3a4a2a', ears: 'none', legs: 'bird' }, clothes: C(['none'], ['none'], ['barefoot']), acc: { back: ['wings_demon', '#3a3a2a'] } } },
});
mon('cao-infernal', 'Cão infernal', 3, {
  type: 'Corruptor', size: 'Médio', align: 'Leal e Mau', ac: 15, acNote: 'armadura natural', hp: '7d8 + 14', speed: { andar: 15 },
  at: { for: 17, des: 12, con: 14, int: 6, sab: 13, car: 6 }, senses: 'Visão no escuro 18 m, Percepção passiva 15', langs: 'Entende Infernal', resist: 'Imune a fogo',
  traits: [['Audição e Faro Aguçados', 'Vantagem em Percepção.'], ['Táticas de Matilha', 'Vantagem com aliado a 1,5 m do alvo.']],
  attacks: [['Mordida', 5, '1d8 + 3', 'perfurante', '+2d6 de fogo']], actions: [['Sopro de Fogo (Recarga 5–6)', 'Cone de 4,5 m, 6d6 fogo (CD 12 Des, metade).']],
  env: ['planos', 'masmorra', 'montanha'], height: 1.1, art: { kind: 'canine', color: '#1e1a1a', belly: '#3a2a2a', eye: '#ff8a2a', fire: true, size: 1.05 },
});
// ================================================================ feras
mon('lobo', 'Lobo', 0.25, {
  type: 'Fera', size: 'Médio', align: 'Sem alinhamento', ac: 13, acNote: 'armadura natural', hp: '2d8 + 2', speed: { andar: 12 },
  at: { for: 12, des: 15, con: 12, int: 3, sab: 12, car: 6 }, senses: 'Percepção passiva 13', langs: '—',
  traits: [['Audição e Faro Aguçados', 'Vantagem em Percepção por audição ou cheiro.'], ['Táticas de Matilha', 'Vantagem com aliado a 1,5 m do alvo.']],
  attacks: [['Mordida', 4, '2d4 + 2', 'perfurante', 'CD 11 For ou derrubado']],
  env: ['floresta', 'colina', 'montanha', 'artico'], height: 0.95, art: { kind: 'canine', color: '#7a7a78', belly: '#c9c4b8', eye: '#e0c040', size: 1 },
});
mon('lobo-atroz', 'Lobo atroz', 1, {
  type: 'Fera', size: 'Grande', align: 'Sem alinhamento', ac: 14, acNote: 'armadura natural', hp: '5d10 + 10', speed: { andar: 15 },
  at: { for: 17, des: 15, con: 15, int: 3, sab: 12, car: 7 }, senses: 'Percepção passiva 13', langs: '—',
  traits: [['Audição e Faro Aguçados', 'Vantagem em Percepção.'], ['Táticas de Matilha', 'Vantagem com aliado a 1,5 m do alvo.']],
  attacks: [['Mordida', 5, '2d6 + 3', 'perfurante', 'CD 13 For ou derrubado']],
  env: ['floresta', 'colina', 'montanha', 'artico'], height: 1.5, art: { kind: 'canine', color: '#3e3a36', belly: '#7a746a', eye: '#e0c040', size: 1.45 },
});
mon('urso-pardo', 'Urso-pardo', 1, {
  type: 'Fera', size: 'Grande', align: 'Sem alinhamento', ac: 11, acNote: 'armadura natural', hp: '4d10 + 12', speed: { andar: 12, escalada: 9 },
  at: { for: 19, des: 10, con: 16, int: 2, sab: 13, car: 7 }, senses: 'Percepção passiva 13', langs: '—',
  traits: [['Faro Aguçado', 'Vantagem em Percepção pelo cheiro.']], attacks: [['Mordida', 6, '1d8 + 4', 'perfurante', 'corpo a corpo, 1,5 m'], ['Garras', 6, '2d6 + 4', 'cortante', 'corpo a corpo, 1,5 m']],
  actions: [['Ataques Múltiplos', 'Dois ataques: mordida e garras.']],
  env: ['floresta', 'colina', 'montanha'], height: 1.6, art: { kind: 'bear', color: '#5a3a22', belly: '#7a5233', eye: '#14161c', size: 1.4 },
});
mon('urso-coruja', 'Urso-coruja', 3, {
  type: 'Monstruosidade', size: 'Grande', align: 'Sem alinhamento', ac: 13, acNote: 'armadura natural', hp: '7d10 + 21', speed: { andar: 12 },
  at: { for: 20, des: 12, con: 17, int: 3, sab: 12, car: 7 }, senses: 'Visão no escuro 18 m, Percepção passiva 13', langs: '—',
  traits: [['Visão e Faro Aguçados', 'Vantagem em Percepção.']], attacks: [['Bico', 7, '1d10 + 5', 'perfurante', 'corpo a corpo, 1,5 m'], ['Garras', 7, '2d8 + 5', 'cortante', 'corpo a corpo, 1,5 m']],
  actions: [['Ataques Múltiplos', 'Dois ataques: bico e garras.']],
  env: ['floresta'], height: 1.9, art: { kind: 'owlbear', color: '#6e4a2a', belly: '#c8b08a', eye: '#e0c040', size: 1.5 },
});
mon('rato-gigante', 'Rato gigante', 0.125, {
  type: 'Fera', size: 'Pequeno', align: 'Sem alinhamento', ac: 12, hp: '2d6', speed: { andar: 9 },
  at: { for: 7, des: 15, con: 11, int: 2, sab: 10, car: 4 }, senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: '—',
  traits: [['Faro Aguçado', 'Vantagem em Percepção pelo cheiro.'], ['Táticas de Matilha', 'Vantagem com aliado a 1,5 m do alvo.']], attacks: [['Mordida', 4, '1d4 + 2', 'perfurante', 'corpo a corpo, 1,5 m']],
  env: ['masmorra', 'cidade', 'subterraneo', 'pantano'], height: 0.55, art: { kind: 'rat', color: '#5a4a42', belly: '#8a7a6a', eye: '#d41c2c', size: 0.6 },
});
mon('morcego-gigante', 'Morcego gigante', 0.25, {
  type: 'Fera', size: 'Grande', align: 'Sem alinhamento', ac: 13, hp: '4d10', speed: { andar: 3, voo: 18 },
  at: { for: 15, des: 16, con: 11, int: 2, sab: 12, car: 6 }, senses: 'Percepção às cegas 18 m, Percepção passiva 11', langs: '—',
  traits: [['Ecolocalização', 'Sem percepção às cegas se surdo.'], ['Audição Aguçada', 'Vantagem em Percepção pela audição.']], attacks: [['Mordida', 4, '1d6 + 2', 'perfurante', 'corpo a corpo, 1,5 m']],
  env: ['subterraneo', 'masmorra', 'floresta'], height: 1.2, float: true, art: { kind: 'bat', color: '#3a2e2a', wing: '#5a4038', eye: '#e0c040', size: 1.3 },
});
mon('aranha-gigante', 'Aranha gigante', 1, {
  type: 'Fera', size: 'Grande', align: 'Sem alinhamento', ac: 14, acNote: 'armadura natural', hp: '4d10 + 4', speed: { andar: 9, escalada: 9 },
  at: { for: 14, des: 16, con: 12, int: 2, sab: 11, car: 4 }, senses: 'Percepção às cegas 3 m, visão no escuro 18 m, Percepção passiva 10', langs: '—',
  traits: [['Escalada Aracnídea', 'Escala superfícies difíceis e tetos.'], ['Sentido de Teia', 'Sabe onde está quem toca sua teia.'], ['Andar na Teia', 'Ignora restrições de teias.']],
  attacks: [['Mordida', 5, '1d8 + 3', 'perfurante', '+2d8 veneno (CD 11 Con, metade)']], actions: [['Teia (Recarga 5–6)', '+5 à distância 9/18 m: impedido (CD 12 For; CA 10, 5 PV, fogo).']],
  env: ['floresta', 'subterraneo', 'masmorra', 'pantano'], height: 1.1, art: { kind: 'spider', color: '#2a2420', mark: '#b3121b', eye: '#d41c2c', size: 1.5 },
});
mon('basilisco', 'Basilisco', 3, {
  type: 'Monstruosidade', size: 'Médio', align: 'Sem alinhamento', ac: 15, acNote: 'armadura natural', hp: '8d8 + 16', speed: { andar: 6 },
  at: { for: 16, des: 8, con: 15, int: 2, sab: 8, car: 7 }, senses: 'Visão no escuro 18 m, Percepção passiva 9', langs: '—',
  traits: [['Olhar Petrificante', 'Quem começa o turno a 9 m e o vê: CD 12 Con ou começa a virar pedra.']], attacks: [['Mordida', 5, '2d6 + 3', 'perfurante', '+2d6 veneno']],
  env: ['montanha', 'subterraneo', 'masmorra', 'deserto'], height: 0.9, art: { kind: 'lizard', color: '#5a6a3a', belly: '#a8a070', eye: '#39ff14', spikes: '#3a4a2a', size: 1.3 },
});
// ================================================================ dragões
mon('filhote-dragao-vermelho', 'Filhote de dragão vermelho', 4, {
  type: 'Dragão', size: 'Médio', align: 'Caótico e Mau', ac: 17, acNote: 'armadura natural', hp: '10d8 + 30', speed: { andar: 9, escalada: 9, voo: 18 },
  at: { for: 19, des: 10, con: 17, int: 12, sab: 11, car: 15 }, senses: 'Percepção às cegas 3 m, visão no escuro 18 m, Percepção passiva 14', langs: 'Dracônico', resist: 'Imune a fogo',
  traits: [], attacks: [['Mordida', 6, '1d10 + 4', 'perfurante', '+1d6 de fogo']], actions: [['Sopro de Fogo (Recarga 5–6)', 'Cone de 4,5 m, 7d6 fogo (CD 13 Des, metade).']],
  env: ['montanha', 'colina', 'masmorra'], height: 1.3, art: { kind: 'dragon', color: '#9a2a24', belly: '#d9a040', wing: '#6a1a14', horn: '#e2d6bc', eye: '#ffcf6a', size: 1.2 },
});
mon('dragao-vermelho-jovem', 'Dragão vermelho jovem', 10, {
  type: 'Dragão', size: 'Grande', align: 'Caótico e Mau', ac: 18, acNote: 'armadura natural', hp: '17d10 + 85', speed: { andar: 12, escalada: 12, voo: 24 },
  at: { for: 23, des: 10, con: 21, int: 14, sab: 11, car: 19 }, senses: 'Percepção às cegas 9 m, visão no escuro 36 m, Percepção passiva 18', langs: 'Comum, Dracônico', resist: 'Imune a fogo',
  traits: [], attacks: [['Mordida', 10, '2d10 + 6', 'perfurante', '+1d6 de fogo; alcance 3 m'], ['Garra', 10, '2d6 + 6', 'cortante', 'corpo a corpo, 1,5 m (×2)']],
  actions: [['Ataques Múltiplos', 'Três ataques: mordida e duas garras.'], ['Sopro de Fogo (Recarga 5–6)', 'Cone de 9 m, 16d6 fogo (CD 17 Des, metade).']],
  env: ['montanha', 'colina'], height: 3.0, art: { kind: 'dragon', color: '#a8261e', belly: '#e0a040', wing: '#7a1a14', horn: '#e2d6bc', eye: '#ffcf6a', size: 2.6 },
});
mon('serpe', 'Serpe (wyvern)', 6, {
  type: 'Dragão', size: 'Grande', align: 'Sem alinhamento', ac: 13, acNote: 'armadura natural', hp: '13d10 + 39', speed: { andar: 6, voo: 24 },
  at: { for: 19, des: 10, con: 16, int: 5, sab: 12, car: 6 }, senses: 'Visão no escuro 18 m, Percepção passiva 14', langs: '—',
  traits: [], attacks: [['Mordida', 7, '2d6 + 4', 'perfurante', 'alcance 3 m'], ['Garras', 7, '2d8 + 4', 'cortante', 'corpo a corpo, 1,5 m'], ['Ferrão', 7, '2d6 + 4', 'perfurante', '+7d6 veneno (CD 15 Con, metade); alcance 3 m']],
  actions: [['Ataques Múltiplos', 'Dois ataques: mordida e ferrão (garras se voando).']],
  env: ['montanha', 'colina', 'floresta'], height: 2.6, art: { kind: 'wyvern', color: '#4a5a3a', belly: '#a89a6a', wing: '#3a4a2a', horn: '#d8d0b8', eye: '#e0c040', size: 2.2 },
});
mon('hidra', 'Hidra', 8, {
  type: 'Monstruosidade', size: 'Enorme', align: 'Sem alinhamento', ac: 15, acNote: 'armadura natural', hp: '15d12 + 75', speed: { andar: 9, natacao: 9 },
  at: { for: 20, des: 12, con: 20, int: 2, sab: 10, car: 7 }, senses: 'Visão no escuro 18 m, Percepção passiva 16', langs: '—',
  traits: [['Várias Cabeças', 'Cinco cabeças; 25+ de dano num turno corta uma, e crescem duas (exceto com fogo).'], ['Vigilante', 'Uma cabeça sempre acordada.']],
  attacks: [['Mordida', 8, '1d10 + 5', 'perfurante', 'alcance 3 m (uma por cabeça)']], actions: [['Ataques Múltiplos', 'Uma mordida por cabeça.']],
  env: ['pantano', 'litoral'], height: 3.6, art: { kind: 'hydra', color: '#3a6a5a', belly: '#a8b080', eye: '#e0c040', heads: 5, size: 3 },
});
// ================================================================ aberrações, gosmas e outros
mon('olho-flutuante', 'Olho Tirano (paródia de “contemplador”)', 5, {
  type: 'Aberração', size: 'Médio', align: 'Leal e Mau', ac: 15, acNote: 'armadura natural', hp: '10d8 + 30', speed: { andar: 0, voo: 9 },
  at: { for: 8, des: 14, con: 16, int: 17, sab: 15, car: 13 }, senses: 'Visão no escuro 36 m, Percepção passiva 16', langs: 'Subcomum, telepatia 36 m', resist: 'Imune a caído',
  traits: [['Flutuar', 'Paira no ar; não cai.'], ['Cone Antimágico Mirim', 'O olho central desliga magias num cone de 9 m (1×/rodada).'], ['Paranoia Cômica', 'Tem certeza de que é o único olho bonito do mundo.']],
  attacks: [['Mordida', 5, '2d6', 'perfurante', 'corpo a corpo, 1,5 m']],
  actions: [['Raios Oculares (3 aleatórios)', '1d6: 1 lentidão, 2 medo (CD 14 Sab), 3 sono, 4 telecinese, 5 raio gélido 4d8, 6 raio desintegrador de meias 3d8 (CD 14 Des).']],
  env: ['subterraneo', 'masmorra'], height: 1.5, float: true, art: { kind: 'eye', color: '#7a4a7a', iris: '#39c050', eye: '#ffffff', size: 1.2 },
});
mon('mimico', 'Mímico', 2, {
  type: 'Monstruosidade (metamorfo)', size: 'Médio', align: 'Neutro', ac: 12, acNote: 'armadura natural', hp: '9d8 + 18', speed: { andar: 4.5 },
  at: { for: 17, des: 12, con: 15, int: 5, sab: 13, car: 8 }, senses: 'Visão no escuro 18 m, Percepção passiva 11', langs: '—', resist: 'Imune a ácido, caído',
  traits: [['Metamorfo', 'Vira um objeto ou volta à forma amorfa.'], ['Aderente', 'Gruda em quem toca (agarrado, CD 13).'], ['Aparência Falsa', 'Como objeto, é indistinguível do comum.'], ['Agarrador', 'Vantagem contra quem está agarrado.']],
  attacks: [['Pseudópode', 5, '1d8 + 3', 'contundente', 'agarra se estiver na forma de objeto'], ['Mordida', 5, '1d8 + 3', 'perfurante', '+1d8 ácido']],
  env: ['masmorra', 'cidade', 'subterraneo'], height: 1.0, art: { kind: 'mimic', color: '#7a5233', metal: '#b08d3c', tongue: '#c0405a', size: 1 },
});
mon('cubo-gelatinoso', 'Cubo gelatinoso', 2, {
  type: 'Gosma', size: 'Grande', align: 'Sem alinhamento', ac: 6, hp: '8d10 + 40', speed: { andar: 4.5 },
  at: { for: 14, des: 3, con: 20, int: 1, sab: 6, car: 1 }, senses: 'Percepção às cegas 18 m (cego além), Percepção passiva 8', langs: '—', resist: 'Imune a cego, enfeitiçado, surdo, exaustão, amedrontado, caído',
  traits: [['Cubo de Gosma', 'Ocupa todo o espaço; criaturas dentro ficam engolfadas.'], ['Transparente', 'CD 15 Percepção para notá-lo parado.']],
  attacks: [['Pseudópode', 4, '3d6', 'ácido', 'corpo a corpo, 1,5 m']], actions: [['Engolfar', 'Entra no espaço das criaturas: CD 12 Des ou engolfadas (3d6 ácido; 6d6 por turno dentro).']],
  env: ['masmorra', 'subterraneo'], height: 2.6, art: { kind: 'cube', color: '#5ac8a0', size: 2.4 },
});
// ================================================================ elementais
const elemental = (id, name, kind, color, o) => mon(id, name, 5, {
  type: 'Elemental', size: 'Grande', align: 'Neutro', senses: 'Visão no escuro 18 m, Percepção passiva 10', langs: o.langs, height: 2.6,
  env: ['planos', ...(o.env || [])], art: { kind: 'elemental', element: kind, color, size: 2.2 }, ...o,
});
elemental('elemental-fogo', 'Elemental do fogo', 'fogo', '#ff7a1a', {
  ac: 13, hp: '12d10 + 36', speed: { andar: 15 }, at: { for: 10, des: 17, con: 16, int: 6, sab: 10, car: 7 }, langs: 'Ignan', resist: 'Resistência a não mágico; imune a fogo e veneno',
  traits: [['Forma de Fogo', 'Atravessa espaços de 2,5 cm; quem o toca sofre 1d10 de fogo e pega fogo.'], ['Iluminação', 'Luz plena 9 m.'], ['Suscetível à Água', '1 de frio por 1,5 L de água.']],
  attacks: [['Toque', 6, '2d6 + 3', 'fogo', 'o alvo pega fogo (1d10 por turno)']], actions: [['Ataques Múltiplos', 'Dois toques.']], env: ['montanha'],
});
elemental('elemental-agua', 'Elemental da água', 'agua', '#3a8ac8', {
  ac: 14, acNote: 'armadura natural', hp: '12d10 + 48', speed: { andar: 9, natacao: 27 }, at: { for: 18, des: 14, con: 18, int: 5, sab: 10, car: 8 }, langs: 'Aquan', resist: 'Resistência a ácido e não mágico; imune a veneno',
  traits: [['Forma de Água', 'Entra no espaço de criaturas e passa por frestas.'], ['Congelar', 'Frio deixa o deslocamento mais lento.']],
  attacks: [['Pancada', 7, '2d8 + 4', 'contundente', 'corpo a corpo, 1,5 m']], actions: [['Ataques Múltiplos', 'Duas pancadas.'], ['Engolfar (Recarga 4–6)', 'CD 15 For ou 2d8 + 4 e preso dentro.']], env: ['litoral', 'pantano'],
});
elemental('elemental-terra', 'Elemental da terra', 'terra', '#7a6a52', {
  ac: 17, acNote: 'armadura natural', hp: '12d10 + 60', speed: { andar: 9, escavacao: 9 }, at: { for: 20, des: 8, con: 20, int: 5, sab: 10, car: 5 }, langs: 'Terran', resist: 'Vulnerável a trovão; resistência a não mágico; imune a veneno',
  traits: [['Deslizar pela Terra', 'Escava terra e pedra sem deixar túnel.'], ['Monstro de Cerco', 'Dano dobrado em objetos e estruturas.']],
  attacks: [['Pancada', 8, '2d8 + 5', 'contundente', 'alcance 3 m']], actions: [['Ataques Múltiplos', 'Duas pancadas.']], env: ['montanha', 'subterraneo'],
});
elemental('elemental-ar', 'Elemental do ar', 'ar', '#b8d8f0', {
  ac: 15, hp: '12d10 + 24', speed: { andar: 0, voo: 27 }, at: { for: 14, des: 20, con: 14, int: 6, sab: 10, car: 6 }, langs: 'Auran', resist: 'Resistência a elétrico, trovão e não mágico; imune a veneno',
  traits: [['Forma de Ar', 'Entra no espaço de criaturas e passa por frestas.'], ['Flutuar', 'Paira no ar.']],
  attacks: [['Pancada', 8, '2d8 + 5', 'contundente', 'corpo a corpo, 1,5 m']], actions: [['Ataques Múltiplos', 'Duas pancadas.'], ['Redemoinho (Recarga 4–6)', 'CD 13 For ou 3d8 + 2 e arremessado 6 m.']], env: ['montanha'], float: true,
});

export const MONSTERS = M;
export const monsterById = id => M.find(m => m.id === id) || null;

/** Média de uma expressão de dados ("2d8 + 4" → 13). */
export function diceAvg(expr) {
  let t = 0;
  const s = String(expr || '').replace(/\s+/g, '');
  for (const m of s.matchAll(/([+-]?)(\d*)d(\d+)/g)) t += (m[1] === '-' ? -1 : 1) * (Number(m[2]) || 1) * (Number(m[3]) + 1) / 2;
  const rest = s.replace(/[+-]?\d*d\d+/g, '');
  for (const m of rest.matchAll(/([+-]?\d+)/g)) t += Number(m[1]);
  return Math.max(1, Math.floor(t));
}
/** Rola uma expressão de dados com rnd(). */
export function diceRoll(expr, rnd = Math.random) {
  let t = 0;
  const s = String(expr || '').replace(/\s+/g, '');
  for (const m of s.matchAll(/([+-]?)(\d*)d(\d+)/g)) { const n = Number(m[2]) || 1, f = Number(m[3]); let r = 0; for (let i = 0; i < n; i++) r += 1 + Math.floor(rnd() * f); t += (m[1] === '-' ? -1 : 1) * r; }
  const rest = s.replace(/[+-]?\d*d\d+/g, '');
  for (const m of rest.matchAll(/([+-]?\d+)/g)) t += Number(m[1]);
  return Math.max(1, t);
}
