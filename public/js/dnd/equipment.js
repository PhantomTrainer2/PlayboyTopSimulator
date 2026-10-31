// Equipamento de D&D 5e (V5, pedido 64) — Livro do Jogador: armaduras, escudo, armas simples e marciais (corpo a corpo
// e à distância), munição, elmos (visuais), equipamento de aventura, ferramentas, focos e pacotes. Dados puros
// (cliente E servidor). Preços em po (o pacote G converte para pc/pp/po: items/values.js); peso em kg (½ lb).
//
// Cada item: { id, name, cat, po, kg, ... }
//   armadura: { type:'leve'|'media'|'pesada', ac, dexMax (null = sem limite, 0 = sem Des), str, stealth, look }
//   escudo:   { ac: 2, look }
//   arma:     { group:'simples'|'marcial', range:'corpo'|'distancia', dmg, dtype, props:[…], vers, reach, thrown:[n,l],
//               ammo:[n,l], paint (tipo desenhado no boneco), tpl (modelo 3D do arsenal), icon }
//   elmo:     { look:{ hat, color } } — no Livro do Jogador o elmo faz parte da armadura (sem bônus de CA)
//   pacote:   { contents: [[id|nome, qtd]] }

export const CATS = [
  ['armadura', '🛡️ Armaduras'], ['escudo', '🛡️ Escudo'], ['elmo', '⛑️ Elmos e capacetes'],
  ['simples-corpo', '🗡️ Armas simples corpo a corpo'], ['simples-dist', '🏹 Armas simples à distância'],
  ['marcial-corpo', '⚔️ Armas marciais corpo a corpo'], ['marcial-dist', '🎯 Armas marciais à distância'],
  ['municao', '🧷 Munição'], ['pacote', '🎒 Pacotes de equipamento'], ['aventura', '🧰 Equipamento de aventura'],
  ['ferramenta', '🔧 Ferramentas e kits'], ['foco', '🔮 Focos de conjuração'],
];
export const DTYPES = { cortante: 'cortante', perfurante: 'perfurante', contundente: 'contundente' };
export const PROPS = {
  acuidade: 'Acuidade', leve: 'Leve', pesada: 'Pesada', 'duas-maos': 'Duas mãos', versatil: 'Versátil', alcance: 'Alcance',
  arremesso: 'Arremesso', municao: 'Munição', recarga: 'Recarga', especial: 'Especial',
};

const L = [];
const armor = (id, name, type, po, kg, ac, dexMax, o = {}) => L.push({ id, name, cat: 'armadura', type, po, kg, ac, dexMax, str: o.str || 0, stealth: !!o.stealth, look: o.look, icon: o.icon || '🛡️', desc: o.desc || '' });
const weapon = (id, name, group, range, po, kg, dmg, dtype, props, o = {}) => L.push({ id, name, cat: `${group}-${range === 'corpo' ? 'corpo' : 'dist'}`, group, range, po, kg, dmg, dtype, props, vers: o.vers || null, thrown: o.thrown || null, ammo: o.ammo || null, paint: o.paint || null, tpl: o.tpl || null, icon: o.icon || (range === 'corpo' ? '🗡️' : '🏹'), desc: o.desc || '' });
const gear = (cat, id, name, po, kg, o = {}) => L.push({ id, name, cat, po, kg, icon: o.icon || '🎒', desc: o.desc || '', qty: o.qty || 1, contents: o.contents || null, look: o.look || null, ammoFor: o.ammoFor || null });

// ---------------------------------------------------------------- armaduras (CA, Des máx., For mín., Furtividade)
// look: patch de roupa do boneco (catalog.js OUTFITS)
armor('acolchoada', 'Armadura acolchoada', 'leve', 5, 4, 11, null, { stealth: true, look: { armor: ['brigandine', '#c8b08a'] }, icon: '🦺' });
armor('couro', 'Armadura de couro', 'leve', 10, 5, 11, null, { look: { armor: ['leather_armor', '#6e4a2a'], gloves: ['bracers', '#6e4a2a'] }, icon: '🦺' });
armor('couro-batido', 'Armadura de couro batido', 'leve', 45, 6.5, 12, null, { look: { armor: ['leather_armor', '#3a2418'], shoulders: ['leather_pads', '#3a2418'], gloves: ['bracers', '#3a2418'] }, icon: '🦺' });
armor('peles', 'Gibão de peles', 'media', 10, 6, 12, 2, { look: { armor: ['leather_armor', '#7a5233'], shoulders: ['fur_mantle', '#7a5233'] }, icon: '🦺' });
armor('camisao-malha', 'Camisão de malha', 'media', 50, 10, 13, 2, { look: { armor: ['chainmail', '#8e959e'] }, icon: '⛓️' });
armor('brunea', 'Brunea (cota de escamas)', 'media', 50, 22.5, 14, 2, { stealth: true, look: { armor: ['chainmail', '#9a8a6a'], shoulders: ['leather_pads', '#8a7a5a'] } });
armor('peitoral', 'Peitoral', 'media', 400, 10, 14, 2, { look: { armor: ['breastplate', '#a7adb6'] } });
armor('meia-armadura', 'Meia-armadura', 'media', 750, 20, 15, 2, { stealth: true, look: { armor: ['breastplate', '#a7adb6'], shoulders: ['pauldrons', '#a7adb6'], gloves: ['gauntlets', '#a7adb6'] } });
armor('cota-aneis', 'Cota de anéis', 'pesada', 30, 20, 14, 0, { stealth: true, look: { armor: ['chainmail', '#6d737c'] }, icon: '⛓️' });
armor('cota-malha', 'Cota de malha', 'pesada', 75, 27.5, 16, 0, { str: 13, stealth: true, look: { armor: ['chainmail', '#8e959e'], gloves: ['gauntlets', '#8e959e'], shoes: ['sabatons', '#8e959e'] }, icon: '⛓️' });
armor('talas', 'Cota de talas', 'pesada', 200, 30, 17, 0, { str: 15, stealth: true, look: { armor: ['breastplate', '#8a8f97'], shoulders: ['pauldrons', '#8a8f97'], bottom: ['greaves_plate', '#8a8f97'], gloves: ['gauntlets', '#8a8f97'] } });
armor('placas', 'Armadura de placas', 'pesada', 1500, 32.5, 18, 0, { str: 15, stealth: true, look: { armor: ['breastplate', '#c9ced6'], shoulders: ['pauldrons_big', '#c9ced6'], bottom: ['greaves_plate', '#c9ced6'], shoes: ['sabatons', '#c9ced6'], gloves: ['gauntlets', '#c9ced6'] } });
gear('escudo', 'escudo', 'Escudo', 10, 3, { icon: '🛡️', desc: '+2 na CA.' });
L[L.length - 1].ac = 2;
// elmos (visuais)
gear('elmo', 'elmo-aberto', 'Elmo aberto', 10, 1.5, { icon: '⛑️', look: { hat: ['helmet_open', '#a7adb6'] }, desc: 'Visual — no Livro do Jogador o elmo faz parte da armadura (sem bônus de CA).' });
gear('elmo', 'elmo-fechado', 'Elmo fechado (grande elmo)', 25, 2.5, { icon: '⛑️', look: { hat: ['helmet_knight', '#c9ced6'] }, desc: 'Visual — sem bônus de CA.' });
gear('elmo', 'elmo-chifres', 'Elmo com chifres', 15, 2, { icon: '⛑️', look: { hat: ['helmet_viking', '#8e959e'] }, desc: 'Visual — sem bônus de CA.' });
gear('elmo', 'coifa', 'Coifa de malha', 8, 1.5, { icon: '⛑️', look: { hat: ['hood', '#8e959e'] }, desc: 'Visual — capuz de malha de aço.' });
gear('elmo', 'kabuto', 'Kabuto (elmo samurai)', 25, 2, { icon: '⛑️', look: { hat: ['kabuto', '#1a1416'] }, desc: 'Visual — sem bônus de CA.' });

// ---------------------------------------------------------------- armas (Livro do Jogador)
// simples corpo a corpo
weapon('adaga', 'Adaga', 'simples', 'corpo', 2, 0.5, '1d4', 'perfurante', ['acuidade', 'leve', 'arremesso'], { thrown: [6, 18], paint: 'dagger', tpl: 'adaga', icon: '🗡️' });
weapon('azagaia', 'Azagaia', 'simples', 'corpo', 0.5, 1, '1d6', 'perfurante', ['arremesso'], { thrown: [9, 36], paint: 'javelin', tpl: 'lanca', icon: '🔱' });
weapon('bordao', 'Bordão', 'simples', 'corpo', 0.2, 2, '1d6', 'contundente', ['versatil'], { vers: '1d8', paint: 'quarterstaff', icon: '🦯' });
weapon('clava', 'Clava', 'simples', 'corpo', 0.1, 1, '1d4', 'contundente', ['leve'], { paint: 'club', tpl: 'martelo', icon: '🏏' });
weapon('clava-grande', 'Clava grande', 'simples', 'corpo', 0.2, 5, '1d8', 'contundente', ['pesada', 'duas-maos'], { paint: 'greatclub', tpl: 'martelo', icon: '🏏' });
weapon('foice-curta', 'Foice curta', 'simples', 'corpo', 1, 1, '1d4', 'cortante', ['leve'], { paint: 'sickle', icon: '🌙' });
weapon('lanca', 'Lança', 'simples', 'corpo', 1, 1.5, '1d6', 'perfurante', ['arremesso', 'versatil'], { thrown: [6, 18], vers: '1d8', paint: 'spear', tpl: 'lanca', icon: '🔱' });
weapon('maca', 'Maça', 'simples', 'corpo', 5, 2, '1d6', 'contundente', [], { paint: 'mace', tpl: 'martelo', icon: '🔨' });
weapon('machadinha', 'Machadinha', 'simples', 'corpo', 5, 1, '1d6', 'cortante', ['leve', 'arremesso'], { thrown: [6, 18], paint: 'handaxe', tpl: 'machado', icon: '🪓' });
weapon('martelo-leve', 'Martelo leve', 'simples', 'corpo', 2, 1, '1d4', 'contundente', ['leve', 'arremesso'], { thrown: [6, 18], paint: 'lighthammer', tpl: 'martelo', icon: '🔨' });
// simples à distância
weapon('arco-curto', 'Arco curto', 'simples', 'distancia', 25, 1, '1d6', 'perfurante', ['municao', 'duas-maos'], { ammo: [24, 96], paint: 'shortbow', tpl: 'arco', icon: '🏹' });
weapon('besta-leve', 'Besta leve', 'simples', 'distancia', 25, 2.5, '1d8', 'perfurante', ['municao', 'recarga', 'duas-maos'], { ammo: [24, 96], paint: 'crossbow', tpl: 'besta', icon: '🏹' });
weapon('dardo', 'Dardo', 'simples', 'distancia', 0.05, 0.125, '1d4', 'perfurante', ['acuidade', 'arremesso'], { thrown: [6, 18], paint: 'dart', icon: '🎯' });
weapon('funda', 'Funda', 'simples', 'distancia', 0.1, 0, '1d4', 'contundente', ['municao'], { ammo: [9, 36], paint: 'sling', icon: '🪨' });
// marciais corpo a corpo
weapon('alabarda', 'Alabarda', 'marcial', 'corpo', 20, 3, '1d10', 'cortante', ['pesada', 'alcance', 'duas-maos'], { paint: 'halberd', tpl: 'naginata', icon: '🪓' });
weapon('chicote', 'Chicote', 'marcial', 'corpo', 2, 1.5, '1d4', 'cortante', ['acuidade', 'alcance'], { paint: 'whip', icon: '➰' });
weapon('cimitarra', 'Cimitarra', 'marcial', 'corpo', 25, 1.5, '1d6', 'cortante', ['acuidade', 'leve'], { paint: 'scimitar', tpl: 'facao', icon: '🗡️' });
weapon('espada-curta', 'Espada curta', 'marcial', 'corpo', 10, 1, '1d6', 'perfurante', ['acuidade', 'leve'], { paint: 'shortsword', tpl: 'espada', icon: '🗡️' });
weapon('espada-grande', 'Espada grande (montante)', 'marcial', 'corpo', 50, 3, '2d6', 'cortante', ['pesada', 'duas-maos'], { paint: 'greatsword', tpl: 'montante', icon: '⚔️' });
weapon('espada-longa', 'Espada longa', 'marcial', 'corpo', 15, 1.5, '1d8', 'cortante', ['versatil'], { vers: '1d10', paint: 'sword', tpl: 'espada', icon: '⚔️' });
weapon('glaive', 'Glaive', 'marcial', 'corpo', 20, 3, '1d10', 'cortante', ['pesada', 'alcance', 'duas-maos'], { paint: 'glaive', tpl: 'naginata', icon: '🔪' });
weapon('lanca-montaria', 'Lança de montaria', 'marcial', 'corpo', 10, 3, '1d12', 'perfurante', ['alcance', 'especial'], { paint: 'lance', tpl: 'lanca', icon: '🔱', desc: 'Desvantagem contra alvo a 1,5 m; duas mãos se não estiver montado.' });
weapon('lanca-longa', 'Lança longa (pique)', 'marcial', 'corpo', 5, 9, '1d10', 'perfurante', ['pesada', 'alcance', 'duas-maos'], { paint: 'pike', tpl: 'lanca', icon: '🔱' });
weapon('maca-estrela', 'Maça estrela', 'marcial', 'corpo', 15, 2, '1d8', 'perfurante', [], { paint: 'morningstar', tpl: 'martelo', icon: '✴️' });
weapon('machado-batalha', 'Machado de batalha', 'marcial', 'corpo', 10, 2, '1d8', 'cortante', ['versatil'], { vers: '1d10', paint: 'axe', tpl: 'machado', icon: '🪓' });
weapon('machado-grande', 'Machado grande', 'marcial', 'corpo', 30, 3.5, '1d12', 'cortante', ['pesada', 'duas-maos'], { paint: 'greataxe', tpl: 'machado', icon: '🪓' });
weapon('malho', 'Malho', 'marcial', 'corpo', 10, 5, '2d6', 'contundente', ['pesada', 'duas-maos'], { paint: 'maul', tpl: 'martelo', icon: '🔨' });
weapon('mangual', 'Mangual', 'marcial', 'corpo', 10, 1, '1d8', 'contundente', [], { paint: 'flail', tpl: 'martelo', icon: '⛓️' });
weapon('martelo-guerra', 'Martelo de guerra', 'marcial', 'corpo', 15, 1, '1d8', 'contundente', ['versatil'], { vers: '1d10', paint: 'hammer', tpl: 'martelo', icon: '🔨' });
weapon('picareta-guerra', 'Picareta de guerra', 'marcial', 'corpo', 5, 1, '1d8', 'perfurante', [], { paint: 'warpick', tpl: 'machado', icon: '⛏️' });
weapon('rapieira', 'Rapieira', 'marcial', 'corpo', 25, 1, '1d8', 'perfurante', ['acuidade'], { paint: 'rapier', tpl: 'espada', icon: '🤺' });
weapon('tridente', 'Tridente', 'marcial', 'corpo', 5, 2, '1d6', 'perfurante', ['arremesso', 'versatil'], { thrown: [6, 18], vers: '1d8', paint: 'trident', tpl: 'lanca', icon: '🔱' });
// marciais à distância
weapon('arco-longo', 'Arco longo', 'marcial', 'distancia', 50, 1, '1d8', 'perfurante', ['municao', 'pesada', 'duas-maos'], { ammo: [45, 180], paint: 'longbow', tpl: 'arco', icon: '🏹' });
weapon('besta-mao', 'Besta de mão', 'marcial', 'distancia', 75, 1.5, '1d6', 'perfurante', ['municao', 'leve', 'recarga'], { ammo: [9, 36], paint: 'handcrossbow', tpl: 'besta', icon: '🏹' });
weapon('besta-pesada', 'Besta pesada', 'marcial', 'distancia', 50, 9, '1d10', 'perfurante', ['municao', 'pesada', 'recarga', 'duas-maos'], { ammo: [30, 120], paint: 'heavycrossbow', tpl: 'besta', icon: '🏹' });
weapon('rede', 'Rede', 'marcial', 'distancia', 1, 1.5, '—', 'contundente', ['especial', 'arremesso'], { thrown: [1.5, 4.5], paint: 'net', icon: '🕸️', desc: 'Contém uma criatura Grande ou menor (CD 10 de Força para se soltar).' });
weapon('zarabatana', 'Zarabatana', 'marcial', 'distancia', 10, 0.5, '1', 'perfurante', ['municao', 'recarga'], { ammo: [7.5, 30], paint: 'blowgun', icon: '🎋' });

// ---------------------------------------------------------------- munição
gear('municao', 'flechas', 'Flechas (20)', 1, 0.5, { icon: '🏹', qty: 20, ammoFor: ['arco-curto', 'arco-longo'] });
gear('municao', 'virotes', 'Virotes de besta (20)', 1, 0.75, { icon: '🎯', qty: 20, ammoFor: ['besta-leve', 'besta-mao', 'besta-pesada'] });
gear('municao', 'balas-funda', 'Balas de funda (20)', 0.04, 0.75, { icon: '🪨', qty: 20, ammoFor: ['funda'] });
gear('municao', 'agulhas', 'Agulhas de zarabatana (50)', 1, 0.5, { icon: '📍', qty: 50, ammoFor: ['zarabatana'] });
gear('municao', 'aljava', 'Aljava (20 flechas)', 1, 0.5, { icon: '🏹', look: { back: ['quiver', '#5a3a22'] } });
gear('municao', 'estojo-virotes', 'Estojo para virotes', 1, 0.5, { icon: '🧰' });

// ---------------------------------------------------------------- equipamento de aventura
const AV = 'aventura';
gear(AV, 'mochila', 'Mochila', 2, 2.5, { icon: '🎒', look: { back: ['backpack', '#5a3a22'] } });
gear(AV, 'saco-dormir', 'Saco de dormir', 1, 3.5, { icon: '🛏️' });
gear(AV, 'cobertor', 'Cobertor', 0.5, 1.5, { icon: '🧣' });
gear(AV, 'kit-refeicao', 'Kit de refeição', 0.2, 0.5, { icon: '🍽️' });
gear(AV, 'pederneira', 'Pederneira', 0.5, 0.5, { icon: '🔥' });
gear(AV, 'tocha', 'Tocha', 0.01, 0.5, { icon: '🔥', desc: 'Queima 1 hora: luz plena 6 m e penumbra mais 6 m.' });
gear(AV, 'racoes', 'Rações (1 dia)', 0.5, 1, { icon: '🍖' });
gear(AV, 'odre', 'Odre', 0.2, 2.5, { icon: '💧', desc: 'Cheio: 2 litros.' });
gear(AV, 'corda-canhamo', 'Corda de cânhamo (15 m)', 1, 5, { icon: '🪢' });
gear(AV, 'corda-seda', 'Corda de seda (15 m)', 10, 2.5, { icon: '🪢' });
gear(AV, 'pe-cabra', 'Pé de cabra', 2, 2.5, { icon: '🪛', desc: 'Vantagem em testes de Força para forçar.' });
gear(AV, 'martelo', 'Martelo', 1, 1.5, { icon: '🔨' });
gear(AV, 'pitoes', 'Pitões (10)', 0.5, 2.5, { icon: '📌' });
gear(AV, 'gancho', 'Gancho de escalada', 2, 2, { icon: '🪝' });
gear(AV, 'lanterna-furta-fogo', 'Lanterna furta-fogo', 10, 1, { icon: '🏮', desc: 'Cone de luz plena 18 m.' });
gear(AV, 'lanterna-coberta', 'Lanterna coberta', 5, 1, { icon: '🏮' });
gear(AV, 'oleo', 'Óleo (frasco)', 0.1, 0.5, { icon: '🫙' });
gear(AV, 'vela', 'Vela', 0.01, 0, { icon: '🕯️' });
gear(AV, 'giz', 'Giz (1 pedaço)', 0.01, 0, { icon: '🖍️' });
gear(AV, 'algibeira', 'Algibeira', 0.5, 0.5, { icon: '👝', look: { belt: ['pouches', '#5a3a22'] } });
gear(AV, 'cantil', 'Cantil', 0.2, 0.5, { icon: '🧴' });
gear(AV, 'pa', 'Pá', 2, 2.5, { icon: '⛏️' });
gear(AV, 'picareta-mineiro', 'Picareta de minerador', 2, 5, { icon: '⛏️' });
gear(AV, 'vara', 'Vara de 3 m', 0.05, 3.5, { icon: '🦯' });
gear(AV, 'escada', 'Escada de mão (3 m)', 0.1, 12.5, { icon: '🪜' });
gear(AV, 'barraca', 'Barraca (2 pessoas)', 2, 10, { icon: '⛺' });
gear(AV, 'algemas', 'Algemas', 2, 3, { icon: '⛓️' });
gear(AV, 'corrente', 'Corrente (3 m)', 5, 5, { icon: '⛓️' });
gear(AV, 'cadeado', 'Cadeado', 10, 0.5, { icon: '🔒' });
gear(AV, 'espelho', 'Espelho de aço', 5, 0.25, { icon: '🪞' });
gear(AV, 'luneta', 'Luneta', 1000, 0.5, { icon: '🔭' });
gear(AV, 'lupa', 'Lupa', 100, 0, { icon: '🔍' });
gear(AV, 'ampulheta', 'Ampulheta', 25, 0.5, { icon: '⏳' });
gear(AV, 'apito', 'Apito de sinalização', 0.05, 0, { icon: '📯' });
gear(AV, 'sino', 'Sino', 1, 0, { icon: '🔔' });
gear(AV, 'esferas', 'Esferas de metal (1.000)', 1, 1, { icon: '⚪' });
gear(AV, 'estrepes', 'Estrepes (20)', 1, 1, { icon: '✴️' });
gear(AV, 'armadilha-caca', 'Armadilha de caça', 5, 12.5, { icon: '🪤' });
gear(AV, 'kit-escalada', 'Kit de escalada', 25, 6, { icon: '🧗' });
gear(AV, 'kit-curandeiro', 'Kit de curandeiro (10 usos)', 5, 1.5, { icon: '🩹', desc: 'Estabiliza uma criatura com 0 PV sem teste.' });
gear(AV, 'pocao-cura', 'Poção de cura', 50, 0.25, { icon: '🧪', desc: 'Recupera 2d4 + 2 PV.' });
gear(AV, 'antitoxina', 'Antitoxina', 50, 0, { icon: '🧪', desc: 'Vantagem contra veneno por 1 hora.' });
gear(AV, 'agua-benta', 'Água benta (frasco)', 25, 0.5, { icon: '💧', desc: '2d6 radiante em corruptor ou morto-vivo.' });
gear(AV, 'fogo-alquimico', 'Fogo alquímico (frasco)', 50, 0.5, { icon: '🔥', desc: '1d4 de fogo por turno até apagar.' });
gear(AV, 'acido', 'Ácido (frasco)', 25, 0.5, { icon: '🧪', desc: '2d6 de ácido.' });
gear(AV, 'livro', 'Livro', 25, 2.5, { icon: '📕' });
gear(AV, 'pergaminho', 'Pergaminho (1 folha)', 0.1, 0, { icon: '📜' });
gear(AV, 'tinta', 'Tinta (frasco de 30 ml)', 10, 0, { icon: '🖋️' });
gear(AV, 'pena', 'Pena de escrever', 0.02, 0, { icon: '🪶' });
gear(AV, 'roupas-comuns', 'Roupas comuns', 0.5, 1.5, { icon: '👕' });
gear(AV, 'roupas-viajante', 'Roupas de viajante', 2, 2, { icon: '🧥' });
gear(AV, 'roupas-finas', 'Roupas finas', 15, 3, { icon: '🤵' });
gear(AV, 'traje-fantasia', 'Traje de fantasia', 5, 2, { icon: '🎭' });
gear(AV, 'manto', 'Manto', 1, 2, { icon: '🥻', look: { back: ['cloak_hood', '#3a3d44'] } });
gear(AV, 'capa', 'Capa', 1, 1, { icon: '🧣', look: { back: ['cape', '#5c1418'] } });
gear(AV, 'perfume', 'Perfume (frasco)', 5, 0, { icon: '🧴' });
gear(AV, 'sabao', 'Sabão', 0.02, 0, { icon: '🧼' });
// ferramentas e kits
const FE = 'ferramenta';
gear(FE, 'ferramentas-ladrao', 'Ferramentas de ladrão', 25, 0.5, { icon: '🗝️' });
gear(FE, 'kit-disfarce', 'Kit de disfarce', 25, 1.5, { icon: '🎭' });
gear(FE, 'kit-falsificacao', 'Kit de falsificação', 15, 2.5, { icon: '🖋️' });
gear(FE, 'kit-herbalismo', 'Kit de herbalismo', 5, 1.5, { icon: '🌿' });
gear(FE, 'kit-venenos', 'Kit de venenos', 50, 1, { icon: '☠️' });
gear(FE, 'ferramentas-ferreiro', 'Ferramentas de ferreiro', 20, 4, { icon: '⚒️' });
gear(FE, 'ferramentas-funileiro', 'Ferramentas de funileiro', 50, 5, { icon: '🔧' });
gear(FE, 'suprimentos-alquimista', 'Suprimentos de alquimista', 50, 4, { icon: '⚗️' });
gear(FE, 'utensilios-cozinheiro', 'Utensílios de cozinheiro', 1, 4, { icon: '🍳' });
gear(FE, 'ferramentas-carpinteiro', 'Ferramentas de carpinteiro', 8, 3, { icon: '🪚' });
gear(FE, 'ferramentas-cartografo', 'Ferramentas de cartógrafo', 15, 3, { icon: '🗺️' });
gear(FE, 'instrumentos-navegador', 'Instrumentos de navegador', 25, 1, { icon: '🧭' });
gear(FE, 'jogo-dados', 'Jogo de dados', 0.1, 0, { icon: '🎲' });
gear(FE, 'jogo-cartas', 'Baralho', 0.5, 0, { icon: '🃏' });
gear(FE, 'alaude', 'Alaúde', 35, 1, { icon: '🪕' });
gear(FE, 'flauta', 'Flauta', 2, 0.5, { icon: '🪈' });
gear(FE, 'lira', 'Lira', 30, 1, { icon: '🎼' });
gear(FE, 'tambor', 'Tambor', 6, 1.5, { icon: '🥁' });
gear(FE, 'gaita-foles', 'Gaita de foles', 30, 3, { icon: '🎶' });
// focos de conjuração
const FO = 'foco';
gear(FO, 'bolsa-componentes', 'Bolsa de componentes', 25, 1, { icon: '👝' });
gear(FO, 'cristal', 'Foco arcano: cristal', 10, 0.5, { icon: '💎' });
gear(FO, 'orbe', 'Foco arcano: orbe', 20, 1.5, { icon: '🔮' });
gear(FO, 'bastao', 'Foco arcano: bastão', 10, 1, { icon: '🪄' });
gear(FO, 'cajado-arcano', 'Foco arcano: cajado', 5, 2, { icon: '🦯', look: { weapon: 'staff' } });
gear(FO, 'varinha', 'Foco arcano: varinha', 10, 0.5, { icon: '🪄', look: { weapon: 'wand' } });
gear(FO, 'amuleto', 'Símbolo sagrado: amuleto', 5, 0.5, { icon: '📿', look: { neck: ['amulet', '#d9b04a'] } });
gear(FO, 'emblema', 'Símbolo sagrado: emblema', 5, 0, { icon: '✝️' });
gear(FO, 'relicario', 'Símbolo sagrado: relicário', 5, 1, { icon: '⚱️' });
gear(FO, 'ramo-visco', 'Foco druídico: ramo de visco', 1, 0, { icon: '🌿' });
gear(FO, 'totem', 'Foco druídico: totem', 1, 0, { icon: '🪶' });
gear(FO, 'cajado-madeira', 'Foco druídico: cajado de madeira', 5, 2, { icon: '🦯', look: { weapon: 'quarterstaff' } });
gear(FO, 'livro-magias', 'Grimório (livro de magias)', 50, 1.5, { icon: '📖' });
// pacotes (o conteúdo vai para a ficha item por item)
const PK = 'pacote';
gear(PK, 'pacote-explorador', 'Pacote de explorador', 10, 29.5, { icon: '🎒', look: { back: ['backpack', '#5a3a22'] }, contents: [['mochila', 1], ['saco-dormir', 1], ['kit-refeicao', 1], ['pederneira', 1], ['tocha', 10], ['racoes', 10], ['odre', 1], ['corda-canhamo', 1]] });
gear(PK, 'pacote-aventureiro', 'Pacote de aventureiro (masmorra)', 12, 30.5, { icon: '🎒', look: { back: ['backpack', '#5a3a22'] }, contents: [['mochila', 1], ['pe-cabra', 1], ['martelo', 1], ['pitoes', 1], ['tocha', 10], ['pederneira', 1], ['racoes', 10], ['odre', 1], ['corda-canhamo', 1]] });
gear(PK, 'pacote-assaltante', 'Pacote de assaltante', 16, 22.25, { icon: '🎒', look: { back: ['backpack', '#3a3d44'] }, contents: [['mochila', 1], ['esferas', 1], ['sino', 1], ['vela', 5], ['pe-cabra', 1], ['martelo', 1], ['pitoes', 1], ['lanterna-coberta', 1], ['oleo', 2], ['racoes', 5], ['pederneira', 1], ['odre', 1], ['corda-canhamo', 1]] });
gear(PK, 'pacote-artista', 'Pacote de artista', 40, 19, { icon: '🎒', contents: [['mochila', 1], ['saco-dormir', 1], ['traje-fantasia', 2], ['vela', 5], ['racoes', 5], ['odre', 1], ['kit-disfarce', 1]] });
gear(PK, 'pacote-diplomata', 'Pacote de diplomata', 39, 18, { icon: '🎒', contents: [['roupas-finas', 1], ['tinta', 1], ['pena', 1], ['lanterna-coberta', 1], ['oleo', 2], ['pergaminho', 5], ['perfume', 1], ['sabao', 1]] });
gear(PK, 'pacote-sacerdote', 'Pacote de sacerdote', 19, 12, { icon: '🎒', contents: [['mochila', 1], ['cobertor', 1], ['vela', 10], ['pederneira', 1], ['racoes', 2], ['odre', 1]] });
gear(PK, 'pacote-estudioso', 'Pacote de estudioso', 40, 5, { icon: '🎒', contents: [['mochila', 1], ['livro', 1], ['tinta', 1], ['pena', 1], ['pergaminho', 10]] });

export const EQUIPMENT = L;
const BY_ID = new Map(L.map(x => [x.id, x]));
export const equipById = id => BY_ID.get(id) || null;
export const equipByCat = cat => L.filter(x => x.cat === cat);
export const isWeapon = x => !!x?.dmg;

const ABBR = { for: 'For', des: 'Des' };
/** Texto curto da arma: "1d8 cortante · Versátil (1d10)". */
export function weaponLine(w) {
  const props = (w.props || []).map(p => {
    if (p === 'versatil' && w.vers) return `Versátil (${w.vers})`;
    if (p === 'arremesso' && w.thrown) return `Arremesso (${w.thrown[0]}/${w.thrown[1]} m)`;
    if (p === 'municao' && w.ammo) return `Munição (${w.ammo[0]}/${w.ammo[1]} m)`;
    return PROPS[p] || p;
  });
  return `${w.dmg} ${w.dtype}${props.length ? ' · ' + props.join(', ') : ''}`;
}
/** Texto da armadura: "CA 14 + Des (máx. 2) · For 15 · desvantagem em Furtividade". */
export function armorLine(a) {
  if (a.cat === 'escudo') return '+2 na CA';
  const dex = a.dexMax === 0 ? '' : a.dexMax ? ` + Des (máx. ${a.dexMax})` : ' + Des';
  return `${{ leve: 'Leve', media: 'Média', pesada: 'Pesada' }[a.type]} · CA ${a.ac}${dex}${a.str ? ` · For ${a.str}` : ''}${a.stealth ? ' · desvantagem em Furtividade' : ''}`;
}

const mod = v => Math.floor(((Number(v) || 10) - 10) / 2);
/**
 * Classe de Armadura. at = atributos {for,des,con,...}; armorId/shield; natural = ac da raça ({base,dex,con,bonus,noArmor}).
 * Devolve { ac, parts:[texto], warn:[texto] }.
 */
export function computeAC(at = {}, { armorId = null, shield = false, natural = null } = {}) {
  const dm = mod(at.des), cm = mod(at.con);
  const a = armorId ? equipById(armorId) : null;
  const opts = [];
  const warn = [];
  if (a && !natural?.noArmor) {
    const dexPart = a.dexMax === 0 ? 0 : a.dexMax ? Math.min(a.dexMax, dm) : dm;
    opts.push({ ac: a.ac + dexPart, txt: `${a.name} ${a.ac}${a.dexMax === 0 ? '' : ` + Des ${dexPart >= 0 ? '+' : ''}${dexPart}`}` });
    if (a.str && (Number(at.for) || 10) < a.str) warn.push(`${a.name} pede Força ${a.str}: −3 m de deslocamento.`);
    if (a.stealth) warn.push('Desvantagem em Furtividade (armadura).');
  } else {
    opts.push({ ac: 10 + dm, txt: `Sem armadura 10 + Des ${dm >= 0 ? '+' : ''}${dm}` });
    if (a && natural?.noArmor) warn.push(`${natural.label || 'Armadura natural'}: não usa armadura.`);
  }
  if (natural && natural.base) {
    const v = natural.base + (natural.dex ? dm : 0) + (natural.con ? cm : 0);
    opts.push({ ac: v, txt: `${natural.label || 'Armadura natural'} ${natural.base}${natural.dex ? ` + Des ${dm >= 0 ? '+' : ''}${dm}` : ''}${natural.con ? ` + Con ${cm >= 0 ? '+' : ''}${cm}` : ''}` });
  }
  opts.sort((x, y) => y.ac - x.ac);
  let ac = opts[0].ac;
  const parts = [opts[0].txt];
  if (shield) { ac += 2; parts.push('Escudo +2'); }
  if (natural?.bonus) { ac += natural.bonus; parts.push(`${natural.label || 'Bônus'} +${natural.bonus}`); }
  return { ac, parts, warn };
}

/** Atributo de ataque da arma (acuidade/distância → o melhor entre For e Des; distância pura → Des). */
export function attackAttr(w, at = {}) {
  if (w.range === 'distancia' && !(w.props || []).includes('arremesso')) return 'des';
  if ((w.props || []).includes('acuidade')) return mod(at.des) > mod(at.for) ? 'des' : 'for';
  return 'for';
}
/** Cartões de ataque/dano da ficha D&D para uma arma (formato dos ataques do sistema dnd5e). */
export function attackCards(w, at = {}, { proficient = true, idp = '' } = {}) {
  const k = attackAttr(w, at);
  const prof = proficient ? ' + @proficiencia' : '';
  const range = w.range === 'corpo' ? `corpo a corpo${(w.props || []).includes('alcance') ? ', alcance 3 m' : ', 1,5 m'}` : `à distância ${w.ammo ? `${w.ammo[0]}/${w.ammo[1]} m` : ''}`;
  const out = [{ id: `dnd-atk-${w.id}${idp}`, name: w.name, icon: w.icon || '⚔️', formula: `1d20 + @mod.${k}${prof}`, actionLabel: 'Atacar', description: `${range}${w.thrown ? ` · arremesso ${w.thrown[0]}/${w.thrown[1]} m` : ''} · ${weaponLine(w)}` }];
  if (w.dmg && w.dmg !== '—') out.push({ id: `dnd-dmg-${w.id}${idp}`, name: `${w.name} (dano)`, icon: '🩸', formula: /d/.test(w.dmg) ? `${w.dmg} + @mod.${k}` : `${w.dmg}`, damage: true, actionLabel: 'Dano', description: `Dano ${w.dtype}${w.vers ? ` (${w.vers} com duas mãos)` : ''}.` });
  return out;
}
export const ATTR_ABBR = ABBR;

/** Itens da biblioteca do mestre (pacote G): armas e equipamento de aventura de D&D. */
export function libraryEntries() {
  const out = [];
  for (const x of L) {
    if (x.cat === 'armadura' || x.cat === 'escudo') continue; // o pacote G já tem as armaduras do Livro do Jogador
    const cat = x.dmg ? 'Armas' : x.cat === 'municao' ? 'Munição e explosivos' : x.cat === 'elmo' ? 'Armaduras' : x.cat === 'foco' ? 'Ferramentas e utilidades' : 'Ferramentas e utilidades';
    const item = x.dmg
      ? { kind: x.tpl ? 'weapon' : 'generic', name: x.name, icon: x.icon, weight: x.kg, desc: `${weaponLine(x)}${x.desc ? ' — ' + x.desc : ''}`, data: { ...(x.tpl ? { weaponId: 'tpl:' + x.tpl, weaponBase: x.tpl } : {}), preset: 'dnd-' + x.id, dnd: x.id, dmg: x.dmg, dtype: x.dtype } }
      : { kind: x.cat === 'municao' && x.ammoFor ? 'ammo' : 'generic', name: x.name, icon: x.icon, weight: x.kg, ...(x.desc ? { desc: x.desc } : {}), ...(x.qty > 1 ? { qty: 1 } : {}), data: { preset: 'dnd-' + x.id, dnd: x.id, ...(x.cat === 'municao' && x.ammoFor ? { caliber: /virote/i.test(x.name) ? 'virote' : /flecha/i.test(x.name) ? 'flecha' : x.id, rounds: x.qty } : {}) } };
    out.push({ id: 'dnd-' + x.id, cat, item, price: [x.po, null] });
  }
  return out;
}
