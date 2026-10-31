// Raças jogáveis de D&D 5e (V5, pedido 63) — dados puros (cliente E servidor).
// Livro do Jogador (2014 e 2024) e suplementos (Volo, Mordenkainen, Tasha, Eberron, Ravnica, Theros, Elemental
// Evil, Spelljammer, Witchlight, Strixhaven, Van Richten, Fizban, Dragonlance, Wildemount, Locathah/Grung/Tortle,
// Acquisitions Inc. e Monstros do Multiverso). Nomes na tradução usual brasileira; traços resumidos.
//
// Raça = { id, name, src, size, speed:{andar,voo?,natacao?,escalada?}, dark (m), asi, choose?, flex?, langs, traits,
//          ac?, attacks?, hpPerLevel?, look, subs? }
//   asi    = bônus fixos (regra clássica) { for, des, con, int, sab, car }
//   choose = bônus "à escolha" que sempre valem (ex.: meio-elfo +1/+1, humano variante +1/+1)
//   flex   = a raça já é flexível (Monstros do Multiverso): +2 e +1 (ou +1/+1/+1) à escolha
//   look   = aparência no criador (paleta de pele/cabelo/olhos, orelhas, chifres, cauda, focinho, presas, padrão
//            de pele, pernas, costas, altura [min,max] em metros, músculo/peso, sem cabelo/barba)
// Sub-raça = mesmos campos (somados/mesclados à raça).

export const SIZES = ['Miúdo', 'Pequeno', 'Médio', 'Grande', 'Enorme', 'Imenso'];
export const ATTRS = [['for', 'Força'], ['des', 'Destreza'], ['con', 'Constituição'], ['int', 'Inteligência'], ['sab', 'Sabedoria'], ['car', 'Carisma']];
/** Regras de bônus de atributo da raça (o mestre escolhe em Ajustes → 🐉 D&D). */
export const ASI_RULES = [
  ['classico', 'Clássica (Livro do Jogador 2014): bônus fixos da raça'],
  ['flexivel', 'Flexível (Tasha): os mesmos bônus em atributos à escolha'],
  ['nenhum', 'D&D 2024: a raça não dá bônus (vêm do antecedente)'],
];

const HUMAN_SKIN = ['#fde3d0', '#f5d0b5', '#eebf9c', '#e2a982', '#d49a72', '#c58660', '#ad6e4a', '#93583a', '#7a452b', '#5f3420', '#4a2718', '#3a1e13'];
const NAT_HAIR = ['#0f0c0b', '#1f1712', '#2e2018', '#3e2a1c', '#553821', '#6e4a2a', '#8d6236', '#a87b45', '#c79e5f', '#dcc08a', '#efe0b8', '#9a3417', '#c2521f'];
const EYES = ['#2a1a10', '#4a2c18', '#6b4423', '#8a6232', '#5c6b2c', '#3f7a46', '#2f6f8f', '#3f62b0', '#6d8fb8', '#7b7f86'];

const T = (name, desc) => [name, desc];
const DARK = T('Visão no escuro', 'Enxerga na penumbra a até 18 m como se fosse luz plena e no escuro como penumbra (sem cores).');
const DARK2 = T('Visão no escuro superior', 'Visão no escuro até 36 m.');
const SUN = T('Sensibilidade à luz solar', 'Desvantagem em ataques e Percepção (visão) sob luz do sol direta.');
const PWR = T('Constituição poderosa', 'Conta como um tamanho maior para carga, empurrar, arrastar e erguer.');
const FEY = T('Ancestralidade feérica', 'Vantagem em salvaguardas contra ficar enfeitiçado; magia não o faz dormir.');
const TRANCE = T('Transe', 'Medita 4 horas em vez de dormir 8 e ganha os benefícios de um descanso longo.');
const FLEX_NOTE = T('Atributos à escolha', '+2 em um atributo e +1 em outro (ou +1 em três), à escolha.');
const LIVING_DEAD = T('Natureza sem vida', 'Não precisa respirar; resistência a veneno e vantagem contra ser envenenado.');

/** Lista completa de raças. */
export const RACES = [
  // ---------------------------------------------------------------- Livro do Jogador
  {
    id: 'humano', name: 'Humano', src: 'Livro do Jogador', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { for: 1, des: 1, con: 1, int: 1, sab: 1, car: 1 }, langs: ['Comum', '+1 à escolha'],
    traits: [T('Versátil', '+1 em todos os atributos.')],
    look: { skin: HUMAN_SKIN, hair: NAT_HAIR, eyes: EYES, ears: 'normal', height: [1.55, 1.95] },
    subs: [
      { id: 'padrao', name: 'Humano' },
      { id: 'variante', name: 'Humano variante', asi: { for: 0, des: 0, con: 0, int: 0, sab: 0, car: 0, reset: true }, choose: [1, 1], traits: [T('Perícia', 'Proficiência em uma perícia à escolha.'), T('Talento', 'Um talento à escolha no 1º nível.')] },
      { id: 'ldj24', name: 'Humano (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Engenhoso', 'Ganha Inspiração Heroica ao terminar um descanso longo.'), T('Habilidoso', 'Proficiência em uma perícia à escolha.'), T('Versátil', 'Um talento de Origem à escolha.')] },
    ],
  },
  {
    id: 'anao', name: 'Anão', src: 'Livro do Jogador', size: 'Médio', speed: { andar: 7.5 }, dark: 18,
    asi: { con: 2 }, langs: ['Comum', 'Anão'],
    traits: [DARK, T('Resiliência anã', 'Vantagem contra veneno e resistência a dano de veneno.'), T('Treinamento de combate anão', 'Machado de batalha, machadinha, martelo leve e martelo de guerra.'), T('Especialização em rochas', 'Dobro da proficiência em História sobre trabalhos em pedra.'), T('Pernas firmes', 'Armadura pesada não reduz o deslocamento.')],
    look: { skin: HUMAN_SKIN.slice(0, 10), hair: NAT_HAIR, eyes: EYES, ears: 'normal', height: [1.2, 1.5], muscle: 0.7, weight: 0.55, beard: true, faceShape: 'square' },
    subs: [
      { id: 'colina', name: 'Anão da Colina', asi: { sab: 1 }, hpPerLevel: 1, traits: [T('Robustez anã', '+1 PV máximo por nível.')] },
      { id: 'montanha', name: 'Anão da Montanha', asi: { for: 2 }, traits: [T('Treinamento em armadura anã', 'Proficiência em armaduras leves e médias.')], look: { height: [1.3, 1.55], muscle: 0.8 } },
      { id: 'duergar', name: 'Duergar (anão cinzento)', src: 'Mordenkainen', asi: { for: 1 }, dark: 36, traits: [DARK2, T('Resiliência duergar', 'Vantagem contra ilusões, enfeitiçado e paralisado.'), T('Magia duergar', 'Aumentar (3º nível) e Invisibilidade (5º), 1×/descanso longo.'), SUN], look: { skin: ['#9a9a98', '#8a8a88', '#7a7c7e', '#a8a4a0'], hair: ['#2e2e30', '#4a4a4c', '#8a8a8a', '#c9c9c9'], eyes: ['#14161c', '#3a3d44'] } },
    ],
  },
  {
    id: 'elfo', name: 'Elfo', src: 'Livro do Jogador', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { des: 2 }, langs: ['Comum', 'Élfico'],
    traits: [DARK, T('Sentidos aguçados', 'Proficiência em Percepção.'), FEY, TRANCE],
    look: { skin: HUMAN_SKIN.slice(0, 9), hair: NAT_HAIR.concat(['#f4efe6', '#c9c9c9']), eyes: EYES.concat(['#e0c040', '#8a3ad0']), ears: 'long', height: [1.5, 1.85], muscle: 0.25, weight: 0.1, noBeard: true },
    subs: [
      { id: 'alto', name: 'Alto Elfo', asi: { int: 1 }, langs: ['+1 à escolha'], traits: [T('Truque', 'Um truque de mago à escolha (Inteligência).'), T('Treinamento élfico com armas', 'Espada longa, espada curta, arco curto e arco longo.')] },
      { id: 'floresta', name: 'Elfo da Floresta', asi: { sab: 1 }, speed: { andar: 10.5 }, traits: [T('Pés ligeiros', 'Deslocamento 10,5 m.'), T('Máscara da natureza', 'Pode se esconder sob folhagem, chuva, neve ou névoa.'), T('Treinamento élfico com armas', 'Espada longa, espada curta, arco curto e arco longo.')], look: { skin: ['#c58660', '#ad6e4a', '#93583a', '#d49a72', '#7a452b'], hair: ['#2e2018', '#553821', '#6e4a2a', '#9a3417', '#3e2a1c'] } },
      { id: 'drow', name: 'Drow (Elfo Negro)', asi: { car: 1 }, dark: 36, traits: [DARK2, SUN, T('Magia drow', 'Globos de luz; Fogo das fadas (3º); Escuridão (5º).'), T('Treinamento drow com armas', 'Rapieira, espada curta e besta de mão.')], look: { skin: ['#3a3446', '#2e2a3a', '#4a4058', '#2a2630', '#5a4a6a'], hair: ['#f4efe6', '#d7d6cf', '#c9c9c9', '#efe0b8'], eyes: ['#b51e1e', '#e8e8e8', '#8a3ad0'] } },
      { id: 'eladrin', name: 'Eladrin', src: 'Mordenkainen', asi: { car: 1 }, traits: [T('Passo feérico', 'Ação bônus: teleporta 9 m (1×/descanso curto); efeito extra pela estação.')], look: { skin: ['#f5d0b5', '#d7d6cf', '#c9a98f', '#e2a982', '#b5a2cf'], hair: ['#c2521f', '#e0a32e', '#f4efe6', '#3f62b0', '#23845a', '#c1407e'] } },
      { id: 'mar', name: 'Elfo do Mar', src: 'Mordenkainen', asi: { con: 1 }, speed: { natacao: 9 }, langs: ['Aquan'], traits: [T('Filho do mar', 'Natação 9 m e respira ar e água.'), T('Amigo do mar', 'Comunica ideias simples a bestas que nadam.'), T('Treinamento do elfo do mar', 'Lança, tridente, besta leve e rede.')], look: { skin: ['#8fa6c9', '#a4c08f', '#6d8fb8', '#9ec8e0'], hair: ['#2b47a6', '#23845a', '#3f62b0', '#14161c'], ears: 'fin' } },
      { id: 'shadarkai', name: 'Shadar-kai', src: 'Mordenkainen', asi: { con: 1 }, traits: [T('Resistência necrótica', 'Resistência a dano necrótico.'), T('Bênção da Rainha Corvo', 'Ação bônus: teleporta 9 m (1×/descanso longo).')], look: { skin: ['#d7d6cf', '#bfc0c4', '#a8a8b0', '#9a9aa4'], hair: ['#0f0c0b', '#14161c', '#2e2e30', '#f4efe6'] } },
      { id: 'palido', name: 'Elfo Pálido', src: 'Wildemount', asi: { sab: 1 }, traits: [T('Clareza incisiva', 'Vantagem em Investigação e Intuição.'), T('Bênção do Guardião da Lua', 'Luz; Sono (3º); Invisibilidade (5º).')], look: { skin: ['#f4efe6', '#e8e8f0', '#dfe4ee'], hair: ['#f4efe6', '#c9c9c9', '#dfe4ee'], eyes: ['#e8e8e8', '#6d8fb8'] } },
      { id: 'astral', name: 'Elfo Astral', src: 'Spelljammer', asi: { reset: true }, flex: true, traits: [T('Fogo astral', 'Um truque: Luzes dançantes, Luz ou Chama sagrada.'), T('Passo estelar', 'Teleporte curto (prof. ×/descanso longo).'), T('Transe astral', 'Ganha 2 proficiências temporárias ao meditar.')], look: { skin: ['#e8e8f0', '#d7d6cf', '#b5a2cf', '#8fa6c9'], hair: ['#f4efe6', '#c9c9c9', '#7fd0ff'], eyes: ['#7fd0ff', '#e8e8e8'], glow: '#bfe8ff' } },
    ],
  },
  {
    id: 'halfling', name: 'Halfling', src: 'Livro do Jogador', size: 'Pequeno', speed: { andar: 7.5 }, dark: 0,
    asi: { des: 2 }, langs: ['Comum', 'Halfling'],
    traits: [T('Sortudo', 'Ao tirar 1 no d20 de ataque, teste ou salvaguarda, rola de novo.'), T('Bravo', 'Vantagem contra ficar amedrontado.'), T('Agilidade halfling', 'Atravessa o espaço de criaturas maiores.')],
    look: { skin: HUMAN_SKIN.slice(0, 9), hair: NAT_HAIR, eyes: EYES, ears: 'pointed', height: [0.85, 1.0], weight: 0.35, hair2: 'curly_short' },
    subs: [
      { id: 'pes-leves', name: 'Halfling Pés-Leves', asi: { car: 1 }, traits: [T('Furtividade natural', 'Pode se esconder atrás de criaturas maiores.')] },
      { id: 'robusto', name: 'Halfling Robusto', asi: { con: 1 }, traits: [T('Resiliência dos robustos', 'Vantagem contra veneno e resistência a dano de veneno.')], look: { weight: 0.5 } },
      { id: 'fantasmagorico', name: 'Halfling Fantasmagórico', src: 'Guia do Aventureiro da Costa da Espada', asi: { sab: 1 }, traits: [T('Telepatia silenciosa', 'Fala telepaticamente com uma criatura a até 9 m.')] },
      { id: 'lotusden', name: 'Halfling Lotusden', src: 'Wildemount', asi: { sab: 1 }, traits: [T('Filho da floresta', 'Druidismo; Enredar (3º); Passos sem pegadas (5º).'), T('Rastreador', 'Proficiência em Sobrevivência.')] },
      { id: 'ldj24', name: 'Halfling (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, speed: { andar: 9 }, traits: [T('Naturalmente furtivo', 'Pode se esconder atrás de criaturas maiores.')] },
    ],
  },
  {
    id: 'draconato', name: 'Draconato', src: 'Livro do Jogador', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { for: 2, car: 1 }, langs: ['Comum', 'Dracônico'],
    traits: [T('Ancestralidade dracônica', 'Sopro e resistência do tipo do dragão ancestral.'), T('Arma de sopro', 'Ação: 2d6 (sobe com o nível), salvaguarda CD 8 + Con + prof.; 1×/descanso curto.')],
    look: { skin: ['#9a3b38'], hair: null, eyes: ['#e0c040', '#b51e1e', '#e8e8e8'], ears: 'none', snout: 'dragon', horns: 'dragon', pattern: 'scales', height: [1.8, 2.1], muscle: 0.7, weight: 0.4, noBeard: true },
    subs: [
      { id: 'preto', name: 'Draconato Preto (ácido)', breath: ['ácido', 'linha de 1,5 × 9 m', 'Des'], look: { skin: ['#2a2a30'], hornColor: '#55575e' } },
      { id: 'azul', name: 'Draconato Azul (elétrico)', breath: ['elétrico', 'linha de 1,5 × 9 m', 'Des'], look: { skin: ['#2d5f8e'], hornColor: '#d8d6d0' } },
      { id: 'latao', name: 'Draconato de Latão (fogo)', breath: ['fogo', 'linha de 1,5 × 9 m', 'Des'], look: { skin: ['#b8862f'], hornColor: '#7a5233' } },
      { id: 'bronze', name: 'Draconato de Bronze (elétrico)', breath: ['elétrico', 'linha de 1,5 × 9 m', 'Des'], look: { skin: ['#8a5a2b'], hornColor: '#3a2418' } },
      { id: 'cobre', name: 'Draconato de Cobre (ácido)', breath: ['ácido', 'linha de 1,5 × 9 m', 'Des'], look: { skin: ['#b87333'], hornColor: '#5a3a22' } },
      { id: 'ouro', name: 'Draconato de Ouro (fogo)', breath: ['fogo', 'cone de 4,5 m', 'Des'], look: { skin: ['#d9b04a'], hornColor: '#7a5233' } },
      { id: 'verde', name: 'Draconato Verde (veneno)', breath: ['veneno', 'cone de 4,5 m', 'Con'], look: { skin: ['#3a6a2a'], hornColor: '#1d3a1a' } },
      { id: 'vermelho', name: 'Draconato Vermelho (fogo)', breath: ['fogo', 'cone de 4,5 m', 'Des'], look: { skin: ['#9a2a24'], hornColor: '#3a1a14' } },
      { id: 'prata', name: 'Draconato de Prata (frio)', breath: ['frio', 'cone de 4,5 m', 'Con'], look: { skin: ['#b8bec8'], hornColor: '#6d737c' } },
      { id: 'branco', name: 'Draconato Branco (frio)', breath: ['frio', 'cone de 4,5 m', 'Con'], look: { skin: ['#e8eef4'], hornColor: '#8a9aa8' } },
      { id: 'cromatico', name: 'Draconato Cromático', src: 'Tesouro dos Dragões de Fizban', asi: { reset: true }, flex: true, traits: [T('Proteção cromática', 'Imunidade ao tipo de dano por 1 minuto (1×/descanso longo, 5º nível).')], look: { skin: ['#9a2a24', '#2d5f8e', '#3a6a2a', '#2a2a30', '#e8eef4'] } },
      { id: 'metalico', name: 'Draconato Metálico', src: 'Tesouro dos Dragões de Fizban', asi: { reset: true }, flex: true, traits: [T('Sopro metálico', 'Segundo sopro: debilitante ou repulsor (5º nível).')], look: { skin: ['#d9b04a', '#b8bec8', '#b87333', '#8a5a2b', '#b8862f'] } },
      { id: 'gema', name: 'Draconato de Gema', src: 'Tesouro dos Dragões de Fizban', asi: { reset: true }, flex: true, traits: [T('Mente psiônica', 'Telepatia a 9 m.'), T('Voo de gema', 'Asas espectrais: voo por 1 minuto (5º nível).')], look: { skin: ['#8a3ad0', '#3fa0c0', '#2f9a6a', '#2b47a6', '#d9b04a'], glow: '#c8a0ff' } },
    ],
  },
  {
    id: 'gnomo', name: 'Gnomo', src: 'Livro do Jogador', size: 'Pequeno', speed: { andar: 7.5 }, dark: 18,
    asi: { int: 2 }, langs: ['Comum', 'Gnômico'],
    traits: [DARK, T('Esperteza gnômica', 'Vantagem em salvaguardas de Int, Sab e Car contra magia.')],
    look: { skin: HUMAN_SKIN.slice(0, 9), hair: NAT_HAIR.concat(['#f4efe6', '#c1407e', '#2b47a6']), eyes: EYES, ears: 'pointed', height: [0.9, 1.1], nose: 'aquiline', noseSize: 0.85 },
    subs: [
      { id: 'floresta', name: 'Gnomo da Floresta', asi: { des: 1 }, traits: [T('Ilusionista nato', 'Truque Ilusão menor.'), T('Falar com bestas pequenas', 'Comunica ideias simples a bestas Pequenas ou menores.')] },
      { id: 'rochas', name: 'Gnomo das Rochas', asi: { con: 1 }, traits: [T('Conhecimento de artífice', 'Dobro da proficiência em História sobre itens mágicos e engenhocas.'), T('Engenhoqueiro', 'Ferramentas de funileiro; cria pequenos mecanismos.')] },
      { id: 'profundezas', name: 'Gnomo das Profundezas (Svirfneblin)', src: 'Mordenkainen', asi: { des: 1 }, dark: 36, traits: [DARK2, T('Camuflagem rochosa', 'Vantagem em Furtividade em terreno rochoso.')], look: { skin: ['#8a8a88', '#7a7c7e', '#9a9a98'], hair: null, eyes: ['#14161c', '#3a3d44'] } },
    ],
  },
  {
    id: 'meio-elfo', name: 'Meio-elfo', src: 'Livro do Jogador', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { car: 2 }, choose: [1, 1], langs: ['Comum', 'Élfico', '+1 à escolha'],
    traits: [DARK, FEY, T('Versatilidade em perícias', 'Proficiência em duas perícias à escolha.')],
    look: { skin: HUMAN_SKIN, hair: NAT_HAIR, eyes: EYES, ears: 'pointed', height: [1.55, 1.85], muscle: 0.35 },
  },
  {
    id: 'meio-orc', name: 'Meio-orc', src: 'Livro do Jogador', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { for: 2, con: 1 }, langs: ['Comum', 'Orc'],
    traits: [DARK, T('Ameaçador', 'Proficiência em Intimidação.'), T('Resistência implacável', 'Ao cair a 0 PV, fica com 1 PV (1×/descanso longo).'), T('Ataques selvagens', 'Crítico corpo a corpo rola um dado de dano extra.')],
    look: { skin: ['#a4b08f', '#8a9a78', '#9aa08a', '#b0a890', '#7a8a6a', '#c9a98f'], hair: NAT_HAIR.slice(0, 6), eyes: EYES, ears: 'pointed', tusks: 'small', height: [1.7, 2.0], muscle: 0.75, weight: 0.4, faceShape: 'square' },
  },
  {
    id: 'tiferino', name: 'Tiferino (Tiefling)', src: 'Livro do Jogador', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { car: 2 }, langs: ['Comum', 'Infernal'],
    traits: [DARK, T('Resistência infernal', 'Resistência a dano de fogo.')],
    look: { skin: ['#9a3b38', '#b0423e', '#7a2a3a', '#6a3a6a', '#8a4a7a', '#c58660', '#d49a72', '#5a3a6a'], hair: ['#0f0c0b', '#1f1712', '#5a2f9a', '#7a1c1c', '#2b47a6'], eyes: ['#e0c040', '#b51e1e', '#e8e8e8', '#14161c'], ears: 'pointed', horns: 'tiefling', hornColor: '#2a1e1a', tail: 'devil', height: [1.6, 1.9] },
    subs: [
      { id: 'asmodeus', name: 'Tiferino de Asmodeus', asi: { int: 1 }, traits: [T('Legado infernal', 'Taumaturgia; Repreensão infernal (3º); Escuridão (5º).')] },
      { id: 'baalzebul', name: 'Tiferino de Baalzebul', src: 'Mordenkainen', asi: { int: 1 }, traits: [T('Legado de Maladomini', 'Taumaturgia; Raio nauseante (3º); Coroa da loucura (5º).')] },
      { id: 'dispater', name: 'Tiferino de Dispater', src: 'Mordenkainen', asi: { des: 1 }, traits: [T('Legado de Dis', 'Taumaturgia; Disfarçar-se (3º); Detectar pensamentos (5º).')] },
      { id: 'fierna', name: 'Tiferino de Fierna', src: 'Mordenkainen', asi: { sab: 1 }, traits: [T('Legado de Phlegethos', 'Amizade; Enfeitiçar pessoa (3º); Sugestão (5º).')] },
      { id: 'glasya', name: 'Tiferino de Glasya', src: 'Mordenkainen', asi: { des: 1 }, traits: [T('Legado de Malbolge', 'Ilusão menor; Disfarçar-se (3º); Invisibilidade (5º).')] },
      { id: 'levistus', name: 'Tiferino de Levistus', src: 'Mordenkainen', asi: { con: 1 }, traits: [T('Legado de Stygia', 'Raio de gelo; Armadura de Agathys (3º); Escuridão (5º).')], look: { skin: ['#6d8fb8', '#8fa6c9', '#5a6a8a'] } },
      { id: 'mammon', name: 'Tiferino de Mammon', src: 'Mordenkainen', asi: { int: 1 }, traits: [T('Legado de Minauros', 'Mão do mago; Disco flutuante (3º); Arcano de Leomund (5º).')] },
      { id: 'mefistofeles', name: 'Tiferino de Mefistófeles', src: 'Mordenkainen', asi: { int: 1 }, traits: [T('Legado de Cania', 'Mão do mago; Mãos flamejantes (3º); Lâmina flamejante (5º).')] },
      { id: 'zariel', name: 'Tiferino de Zariel', src: 'Mordenkainen', asi: { for: 1 }, traits: [T('Legado de Avernus', 'Taumaturgia; Destruição lancinante (3º); Destruição marcante (5º).')] },
      { id: 'abissal', name: 'Tiferino Abissal (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Legado abissal', 'Resistência a veneno; Spray venenoso; Raio nauseante (3º); Paralisar pessoa (5º).')], look: { skin: ['#5a6a3a', '#6a3a3a', '#4a3a5a'] } },
      { id: 'ctonico', name: 'Tiferino Ctônico (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Legado ctônico', 'Resistência necrótica; Toque arrepiante; Vitalidade falsa (3º); Raio do enfraquecimento (5º).')], look: { skin: ['#5a5a6a', '#3a3a4a', '#7a7a8a'] } },
      { id: 'infernal', name: 'Tiferino Infernal (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Legado infernal', 'Resistência a fogo; Raio de fogo; Repreensão infernal (3º); Escuridão (5º).')] },
    ],
  },
  // ---------------------------------------------------------------- Guia de Volo / Monstros do Multiverso
  {
    id: 'aasimar', name: 'Aasimar', src: 'Guia de Volo', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { car: 2 }, langs: ['Comum', 'Celestial'],
    traits: [DARK, T('Resistência celestial', 'Resistência a dano necrótico e radiante.'), T('Mãos curativas', 'Cura PV igual ao nível (1×/descanso longo).'), T('Portador da luz', 'Truque Luz.')],
    look: { skin: ['#fde3d0', '#f5d0b5', '#eebf9c', '#e2a982', '#d49a72', '#ad6e4a', '#7a452b'], hair: ['#efe0b8', '#dcc08a', '#f4efe6', '#c79e5f', '#2e2018'], eyes: ['#e0c040', '#e8e8e8', '#7fd0ff'], ears: 'normal', glow: '#fff2b0', height: [1.6, 1.9] },
    subs: [
      { id: 'protetor', name: 'Aasimar Protetor', asi: { sab: 1 }, traits: [T('Alma radiante', '3º nível: asas espectrais, voo 9 m e dano radiante extra por 1 minuto.')], look: { back: 'wings' } },
      { id: 'flagelo', name: 'Aasimar Flagelo', asi: { con: 1 }, traits: [T('Consumo radiante', '3º nível: aura de luz que queima inimigos próximos.')] },
      { id: 'caido', name: 'Aasimar Caído', asi: { for: 1 }, traits: [T('Mortalha necrótica', '3º nível: asas esqueléticas, criaturas próximas ficam amedrontadas.')], look: { glow: '#b04050', back: 'wings_demon', eyes: ['#14161c', '#b51e1e'] } },
    ],
  },
  {
    id: 'firbolg', name: 'Firbolg', src: 'Guia de Volo', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { sab: 2, for: 1 }, langs: ['Comum', 'Élfico', 'Gigante'],
    traits: [T('Magia firbolg', 'Detectar magia e Disfarçar-se (1×/descanso curto).'), T('Passo oculto', 'Ação bônus: fica invisível até o próximo turno (1×/descanso curto).'), PWR, T('Fala das bestas e das folhas', 'Comunica-se de forma simples com bestas e plantas.')],
    look: { skin: ['#8fa6c9', '#9ab0c8', '#c9a98f', '#d8b0a8', '#a8b8c0', '#b5a2cf'], hair: ['#c2521f', '#9a3417', '#dcc08a', '#8a8a8a', '#c9c9c9'], eyes: EYES, ears: 'cow', height: [2.1, 2.4], muscle: 0.6, weight: 0.55, beard: true, nose: 'broad', noseSize: 0.85 },
  },
  {
    id: 'golias', name: 'Golias', src: 'Guia de Volo / Elemental Evil', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { for: 2, con: 1 }, langs: ['Comum', 'Gigante'],
    traits: [T('Atleta natural', 'Proficiência em Atletismo.'), T('Resistência da pedra', 'Reação: reduz um dano em 1d12 + Con (1×/descanso curto).'), PWR, T('Nascido na montanha', 'Resistência a frio; adaptado a grandes altitudes.')],
    look: { skin: ['#a8a4a0', '#9a9a98', '#8a8478', '#b0a898', '#7a7c7e'], hair: null, eyes: ['#3f7a46', '#2f6f8f', '#6b4423', '#7b7f86'], ears: 'normal', pattern: 'stone', patternColor: '#5a5650', height: [2.1, 2.5], muscle: 0.9, weight: 0.4, faceShape: 'square' },
    subs: [
      { id: 'volo', name: 'Golias (clássico)' },
      { id: 'pedra', name: 'Golias — Gigante da Pedra (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Resistência da pedra', 'Reduz dano em 1d12 + Con (prof. ×/descanso longo).')] },
      { id: 'fogo', name: 'Golias — Gigante do Fogo (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Queimadura do fogo', 'Ao acertar, +1d10 de dano de fogo (prof. ×/descanso longo).')], look: { skin: ['#9a5a48', '#8a4a3a'], patternColor: '#3a1a14' } },
      { id: 'gelo', name: 'Golias — Gigante do Gelo (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Frio do gelo', '+1d6 de frio e −3 m de deslocamento no alvo.')], look: { skin: ['#b8c8d8', '#a8b8c8'], patternColor: '#5a6a7a' } },
      { id: 'colina', name: 'Golias — Gigante da Colina (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Tombo da colina', 'Ao acertar, derruba o alvo Grande ou menor.')] },
      { id: 'nuvem', name: 'Golias — Gigante das Nuvens (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Salto das nuvens', 'Ação bônus: teleporta 9 m.')], look: { skin: ['#c8d0dc', '#b8c0cc'] } },
      { id: 'tempestade', name: 'Golias — Gigante da Tempestade (2024)', src: 'Livro do Jogador 2024', asi: { reset: true }, traits: [T('Trovão da tempestade', 'Reação: 1d8 de trovão em quem o ferir.')], look: { skin: ['#7a8a9a', '#6a7a8a'] } },
    ],
  },
  {
    id: 'kenku', name: 'Kenku', src: 'Guia de Volo', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { des: 2, sab: 1 }, langs: ['Comum', 'Auran (só imita sons)'],
    traits: [T('Falsificação experiente', 'Vantagem para copiar escrita e objetos.'), T('Treinamento kenku', 'Duas perícias entre Acrobacia, Enganação, Furtividade e Prestidigitação.'), T('Mímica', 'Imita qualquer som ou voz que já ouviu.')],
    look: { skin: ['#14161c', '#1e1f24', '#2e3038', '#3a2a22'], hair: null, eyes: ['#14161c', '#e0c040'], ears: 'none', snout: 'beak', snoutColor: '#8a8478', pattern: 'feathers', height: [1.4, 1.6], muscle: 0.2, weight: 0.1, noBeard: true },
  },
  {
    id: 'povo-lagarto', name: 'Povo-lagarto (Homem-lagarto)', src: 'Guia de Volo', size: 'Médio', speed: { andar: 9, natacao: 9 }, dark: 0,
    asi: { con: 2, sab: 1 }, langs: ['Comum', 'Dracônico'], ac: { base: 13, dex: true, label: 'Armadura natural' },
    attacks: [['Mordida', '1d6', 'for', 'perfurante', '🦷']],
    traits: [T('Mordida', 'Ataque desarmado de 1d6 + For perfurante.'), T('Artesão astuto', 'Faz armas e escudos com restos de bestas.'), T('Prender a respiração', 'Até 15 minutos.'), T('Conhecimento de caçador', 'Duas perícias entre Adestrar Animais, Natureza, Percepção, Furtividade e Sobrevivência.'), T('Armadura natural', 'CA 13 + Des sem armadura.'), T('Mandíbulas famintas', 'Mordida que concede PV temporários (1×/descanso curto).')],
    look: { skin: ['#4a6a3a', '#5a7a4a', '#6a6a3a', '#3a5a4a', '#7a6a4a'], hair: null, eyes: ['#e0c040', '#b51e1e', '#e8e8e8'], ears: 'none', snout: 'reptile', pattern: 'scales', tail: 'reptile', height: [1.7, 2.0], muscle: 0.6, noBeard: true },
  },
  {
    id: 'tabaxi', name: 'Tabaxi', src: 'Guia de Volo', size: 'Médio', speed: { andar: 9, escalada: 6 }, dark: 18,
    asi: { des: 2, car: 1 }, langs: ['Comum', '+1 à escolha'], attacks: [['Garras felinas', '1d4', 'for', 'cortante', '🐾']],
    traits: [DARK, T('Agilidade felina', 'Dobra o deslocamento por um turno (recarrega ao ficar parado um turno).'), T('Garras felinas', 'Escalada 6 m; ataque desarmado 1d4 cortante.'), T('Talento felino', 'Proficiência em Percepção e Furtividade.')],
    look: { skin: ['#d9922b', '#c8a06a', '#7a5233', '#e0c080', '#4a3a2a', '#d8d6d0', '#8a8a8a'], hair: ['#2e2018', '#6e4a2a', '#c8a06a', '#14161c'], eyes: ['#e0c040', '#3f7a46', '#2f6f8f'], ears: 'none', topEars: 'cat', snout: 'cat', pattern: 'spots', patternColor: '#2a1a10', tail: 'cat', height: [1.6, 1.95], muscle: 0.4, weight: 0.15, noBeard: true },
  },
  {
    id: 'tritao', name: 'Tritão', src: 'Guia de Volo', size: 'Médio', speed: { andar: 9, natacao: 9 }, dark: 18,
    asi: { for: 1, con: 1, car: 1 }, langs: ['Comum', 'Primordial'],
    traits: [DARK, T('Anfíbio', 'Respira ar e água.'), T('Controle de ar e água', 'Névoa obscurecente; Lufada de vento (3º); Muralha de água (5º).'), T('Emissário do mar', 'Comunica ideias simples a bestas que nadam.'), T('Guardiões das profundezas', 'Resistência a frio.')],
    look: { skin: ['#5f8fc0', '#3f9a9a', '#6d8fb8', '#a4c0b8', '#8fa6c9'], hair: ['#2b47a6', '#23845a', '#3f9a9a', '#14161c', '#d4d8de'], eyes: EYES, ears: 'fin', pattern: 'scales', patternColor: '#2a4a6a', height: [1.5, 1.8] },
  },
  {
    id: 'bugbear', name: 'Bugbear', src: 'Guia de Volo', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { for: 2, des: 1 }, langs: ['Comum', 'Goblin'],
    traits: [DARK, T('Membros longos', 'Alcance +1,5 m nos ataques corpo a corpo no seu turno.'), PWR, T('Furtivo', 'Proficiência em Furtividade.'), T('Ataque surpresa', '+2d6 de dano contra quem ainda não agiu no combate.')],
    look: { skin: ['#a87b45', '#8d6236', '#c79e5f', '#9a7a4a', '#7a5a3a'], hair: ['#5a3a22', '#3e2a1c', '#8d6236'], eyes: ['#e0c040', '#b51e1e'], ears: 'pointed', pattern: 'fur', patternColor: '#5a3a22', height: [1.9, 2.25], muscle: 0.7, weight: 0.45, beard: true, nose: 'broad' },
  },
  {
    id: 'goblin', name: 'Goblin', src: 'Guia de Volo', size: 'Pequeno', speed: { andar: 9 }, dark: 18,
    asi: { des: 2, con: 1 }, langs: ['Comum', 'Goblin'],
    traits: [DARK, T('Fúria do pequeno', 'Dano extra igual ao nível contra criatura maior (1×/descanso curto).'), T('Fuga ágil', 'Ação bônus: Desengajar ou Esconder-se.')],
    look: { skin: ['#7b8a4a', '#8a9a3a', '#a8a83a', '#c08040', '#6a7a3a', '#9aa060'], hair: ['#0f0c0b', '#1f1712', '#3e2a1c'], eyes: ['#e0c040', '#b51e1e', '#e8e8e8'], ears: 'goblin', height: [0.95, 1.15], muscle: 0.25, weight: 0.15, nose: 'pointed', noseSize: 0.9, noBeard: true },
  },
  {
    id: 'hobgoblin', name: 'Hobgoblin', src: 'Guia de Volo', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { con: 2, int: 1 }, langs: ['Comum', 'Goblin'],
    traits: [DARK, T('Treinamento marcial', 'Proficiência com duas armas marciais e armadura leve.'), T('Salvar as aparências', 'Ao errar, +1 por aliado visível (até +5), 1×/descanso curto.')],
    look: { skin: ['#c0502a', '#b0602a', '#a0482a', '#c87040', '#8a5a3a'], hair: ['#0f0c0b', '#1f1712', '#3e2a1c', '#5a2a1a'], eyes: ['#e0c040', '#b51e1e'], ears: 'pointed', height: [1.7, 1.9], muscle: 0.6, noBeard: true },
  },
  {
    id: 'kobold', name: 'Kobold', src: 'Guia de Volo', size: 'Pequeno', speed: { andar: 9 }, dark: 18,
    asi: { des: 2, for: -2 }, langs: ['Comum', 'Dracônico'],
    traits: [DARK, T('Rastejar, encolher e implorar', 'Ação: aliados têm vantagem contra inimigos a 3 m (1×/descanso curto).'), T('Táticas de matilha', 'Vantagem no ataque se um aliado estiver a 1,5 m do alvo.'), SUN],
    look: { skin: ['#9a3a2a', '#7a4a2a', '#5a4a3a', '#8a6a3a', '#3a3a4a', '#b0602a'], hair: null, eyes: ['#e0c040', '#b51e1e'], ears: 'none', snout: 'reptile', pattern: 'scales', tail: 'reptile', horns: 'small', hornColor: '#e8e2d6', height: [0.75, 0.95], muscle: 0.3, weight: 0.1, noBeard: true },
  },
  {
    id: 'orc', name: 'Orc', src: 'Guia de Volo / Livro do Jogador 2024', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { for: 2, con: 1 }, langs: ['Comum', 'Orc'],
    traits: [DARK, T('Agressivo', 'Ação bônus: move até o deslocamento na direção de um inimigo.'), PWR, T('Ameaçador', 'Proficiência em Intimidação.')],
    look: { skin: ['#7b8a5a', '#6a7a5a', '#8a9a78', '#5a6a4a', '#7a7c7e', '#6a5a4a'], hair: NAT_HAIR.slice(0, 5), eyes: ['#b51e1e', '#e0c040', '#6b4423'], ears: 'pointed', tusks: 'big', height: [1.8, 2.05], muscle: 0.85, weight: 0.45, faceShape: 'square', nose: 'broad' },
  },
  {
    id: 'yuan-ti', name: 'Yuan-ti Puro-sangue', src: 'Guia de Volo', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { car: 2, int: 1 }, langs: ['Comum', 'Abissal', 'Dracônico'],
    traits: [DARK, T('Conjuração inata', 'Spray venenoso; Amizade animal com serpentes; Sugestão (3º).'), T('Resistência à magia', 'Vantagem em salvaguardas contra magia.'), T('Imunidade a veneno', 'Imune a dano e à condição envenenado.')],
    look: { skin: ['#a4b08f', '#8a9a6a', '#c9a98f', '#b0a870', '#7a8a5a'], hair: ['#0f0c0b', '#1f1712', '#2e3038'], eyes: ['#e0c040', '#3f7a46'], ears: 'small', pattern: 'scales', patternColor: '#3a5a2a', height: [1.6, 1.9], muscle: 0.3, weight: 0.1 },
  },
  {
    id: 'tortle', name: 'Tortle', src: 'Pacote Tortle', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { for: 2, sab: 1 }, langs: ['Comum', 'Aquan'], ac: { base: 17, dex: false, noArmor: true, label: 'Casco' },
    attacks: [['Garras', '1d4', 'for', 'cortante', '🐢']],
    traits: [T('Garras', 'Ataque desarmado 1d4 cortante.'), T('Prender a respiração', 'Até 1 hora.'), T('Armadura natural', 'CA 17 (não usa armadura; escudo vale).'), T('Defesa do casco', 'Recolhe-se no casco: +4 CA, velocidade 0.'), T('Instinto de sobrevivência', 'Proficiência em Sobrevivência.')],
    look: { skin: ['#5a7a3a', '#6a8a4a', '#4a6a3a', '#7a8a5a'], hair: null, eyes: ['#14161c', '#6b4423'], ears: 'none', snout: 'turtle', pattern: 'scales', patternColor: '#3a5a2a', shell: '#5a4a2a', height: [1.5, 1.8], muscle: 0.5, weight: 0.75, noBeard: true },
  },
  {
    id: 'aarakocra', name: 'Aarakocra', src: 'Elemental Evil', size: 'Médio', speed: { andar: 7.5, voo: 15 }, dark: 0,
    asi: { des: 2, sab: 1 }, langs: ['Comum', 'Aarakocra', 'Auran'], attacks: [['Garras', '1d4', 'for', 'cortante', '🦅']],
    traits: [T('Voo', 'Voo 15 m (sem armadura média ou pesada).'), T('Garras', 'Ataque desarmado 1d4 cortante.')],
    look: { skin: ['#c0352d', '#2d5f8e', '#7a5233', '#e0a32e', '#3a5a2a', '#d8d6d0'], hair: null, eyes: ['#14161c', '#e0c040'], ears: 'none', snout: 'beak', snoutColor: '#e0a32e', pattern: 'feathers', back: 'wings', height: [1.5, 1.7], muscle: 0.2, weight: 0, noBeard: true },
  },
  {
    id: 'genasi', name: 'Genasi', src: 'Elemental Evil', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { con: 2 }, langs: ['Comum', 'Primordial'],
    traits: [],
    look: { skin: ['#6d8fb8'], hair: NAT_HAIR, eyes: EYES, ears: 'normal', height: [1.6, 1.9] },
    subs: [
      { id: 'ar', name: 'Genasi do Ar', asi: { des: 1 }, traits: [T('Respiração infinita', 'Prende a respiração indefinidamente.'), T('Misturar-se ao vento', 'Levitação 1×/descanso longo.')], look: { skin: ['#c8dcf0', '#a8c8e8', '#dfe4ee'], hair: ['#f4efe6', '#c9d8e8', '#7fd0ff'], eyes: ['#7fd0ff', '#e8e8e8'], pattern: 'air', glow: '#cfe8ff' } },
      { id: 'terra', name: 'Genasi da Terra', asi: { for: 1 }, traits: [T('Andar na terra', 'Terreno difícil de pedra/terra não custa movimento extra.'), T('Fundir-se à pedra', 'Passos sem pegadas 1×/descanso longo.')], look: { skin: ['#7a6a5a', '#8a7a62', '#6a5a4a', '#9a8a72'], hair: ['#3e2a1c', '#2e2018', '#5a4a3a'], pattern: 'stone', patternColor: '#4a3a2a', muscle: 0.7 } },
      { id: 'fogo', name: 'Genasi do Fogo', asi: { int: 1 }, dark: 18, traits: [DARK, T('Resistência a fogo', 'Resistência a dano de fogo.'), T('Alcançar as chamas', 'Produzir chama; Mãos flamejantes (3º).')], look: { skin: ['#c0352d', '#d9622b', '#9a2a24', '#3a1e13'], hair: ['#ff8a2a', '#ffcf6a', '#d41c2c'], hairNeon: true, eyes: ['#ffcf6a', '#ff8a2a'], glow: '#ff9a40' } },
      { id: 'agua', name: 'Genasi da Água', asi: { sab: 1 }, speed: { natacao: 9 }, traits: [T('Resistência a ácido', 'Resistência a dano de ácido.'), T('Anfíbio', 'Respira ar e água; natação 9 m.'), T('Chamar as ondas', 'Moldar a água; Criar ou destruir água (3º).')], look: { skin: ['#3f9a9a', '#2d5f8e', '#5f8fc0', '#3f7a8a'], hair: ['#2b47a6', '#23845a', '#3fa0c0'], pattern: 'scales', patternColor: '#1f4a6a' } },
    ],
  },
  // ---------------------------------------------------------------- Theros
  {
    id: 'centauro', name: 'Centauro', src: 'Mitos de Theros', size: 'Médio', speed: { andar: 12 }, dark: 0,
    asi: { for: 2, sab: 1 }, langs: ['Comum', 'Silvestre'], attacks: [['Cascos', '1d4', 'for', 'contundente', '🐎']],
    traits: [T('Feérico', 'O tipo de criatura é feérico.'), T('Investida', 'Após mover 9 m em linha reta, ação bônus: ataque com cascos.'), T('Cascos', 'Ataque desarmado 1d4 contundente.'), T('Constituição equina', 'Conta como Grande para carga; escalar custa 4× movimento.'), T('Sobrevivente', 'Uma perícia: Adestrar Animais, Medicina, Natureza ou Sobrevivência.')],
    look: { skin: HUMAN_SKIN, hair: NAT_HAIR, eyes: EYES, ears: 'pointed', legs: 'horse', tail: 'horse', tailColor: '#6e4a2a', height: [1.9, 2.2], muscle: 0.6 },
  },
  {
    id: 'leonino', name: 'Leonino', src: 'Mitos de Theros', size: 'Médio', speed: { andar: 10.5 }, dark: 18,
    asi: { con: 2, for: 1 }, langs: ['Comum', 'Leonino'], attacks: [['Garras', '1d4', 'for', 'cortante', '🦁']],
    traits: [DARK, T('Garras', 'Ataque desarmado 1d4 cortante.'), T('Instinto de caçador', 'Uma perícia: Atletismo, Intimidação, Percepção ou Sobrevivência.'), T('Rugido intimidante', 'Ação bônus: criaturas a 3 m salvam (Sab) ou ficam amedrontadas (1×/descanso curto).')],
    look: { skin: ['#c8a06a', '#d9b878', '#a87b45', '#e0c080'], hair: ['#8d6236', '#6e4a2a', '#c2521f', '#3e2a1c', '#dcc08a'], eyes: ['#e0c040', '#a07a3a'], ears: 'none', topEars: 'round', snout: 'cat', pattern: 'fur', tail: 'lion', height: [1.8, 2.1], muscle: 0.7, hair2: 'afro', noBeard: true },
  },
  {
    id: 'minotauro', name: 'Minotauro', src: 'Mitos de Theros / Ravnica', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { for: 2, con: 1 }, langs: ['Comum', 'Minotauro'], attacks: [['Chifres', '1d6', 'for', 'perfurante', '🐂']],
    traits: [T('Chifres', 'Ataque desarmado 1d6 perfurante.'), T('Investida com chifres', 'Após Disparada e mover 6 m, ação bônus: chifrada.'), T('Golpe de martelo', 'Após acerto com Ataque, ação bônus: empurrar 3 m.'), T('Memória labiríntica', 'Sempre lembra o caminho percorrido.')],
    look: { skin: ['#5a3a22', '#3e2a1c', '#7a5233', '#2a1d16', '#8a6a4a', '#d8d6d0'], hair: ['#2e2018', '#14161c', '#5a3a22'], eyes: ['#14161c', '#b51e1e'], ears: 'cow', snout: 'bull', horns: 'bull', hornColor: '#e2d6bc', pattern: 'fur', tail: 'cow', height: [1.9, 2.25], muscle: 0.9, weight: 0.4, noBeard: true },
  },
  {
    id: 'satiro', name: 'Sátiro', src: 'Mitos de Theros', size: 'Médio', speed: { andar: 10.5 }, dark: 0,
    asi: { car: 2, des: 1 }, langs: ['Comum', 'Silvestre'], attacks: [['Ariete (cabeçada)', '1d4', 'for', 'contundente', '🐐']],
    traits: [T('Feérico', 'O tipo de criatura é feérico.'), T('Ariete', 'Cabeçada 1d4 contundente.'), T('Resistência à magia', 'Vantagem em salvaguardas contra magia.'), T('Salto alegre', 'Soma 1d8 à distância de salto.'), T('Talento revelador', 'Proficiência em Atuação, Persuasão e um instrumento.')],
    look: { skin: HUMAN_SKIN.slice(0, 10), hair: NAT_HAIR, eyes: EYES, ears: 'pointed', horns: 'goat', hornColor: '#5a4a3a', legs: 'goat', tail: 'goat', height: [1.5, 1.8], muscle: 0.35 },
  },
  // ---------------------------------------------------------------- Eberron
  {
    id: 'changeling', name: 'Changeling', src: 'Eberron', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { car: 2 }, choose: [1], langs: ['Comum', '+2 à escolha'],
    traits: [T('Metamorfo', 'Ação: muda aparência, voz e altura (Pequeno ou Médio).'), T('Instintos changeling', 'Duas perícias entre Enganação, Intuição, Intimidação e Persuasão.')],
    look: { skin: ['#d7d6cf', '#e8e8f0', '#c9c9c9', '#dfe4ee'], hair: ['#f4efe6', '#d7d6cf', '#c9c9c9'], eyes: ['#e8e8e8', '#c9c9c9', '#7b7f86'], ears: 'small', height: [1.55, 1.85], muscle: 0.25, noBeard: true, brows: 'thin' },
  },
  {
    id: 'kalashtar', name: 'Kalashtar', src: 'Eberron', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { sab: 2, car: 1 }, langs: ['Comum', 'Quori', '+1 à escolha'],
    traits: [T('Mente dupla', 'Vantagem em salvaguardas de Sabedoria.'), T('Disciplina mental', 'Resistência a dano psíquico.'), T('Ligação mental', 'Telepatia a 3 m × nível.'), T('Separado dos sonhos', 'Não sonha; imune a magia que exige sonhar.')],
    look: { skin: HUMAN_SKIN, hair: NAT_HAIR, eyes: ['#3f62b0', '#8a3ad0', '#6d8fb8', '#7fd0ff'], ears: 'normal', glow: '#c8b0ff', height: [1.6, 1.9], muscle: 0.3 },
  },
  {
    id: 'metamorfo', name: 'Metamorfo (Shifter)', src: 'Eberron', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: {}, langs: ['Comum'],
    traits: [DARK, T('Instintos aguçados', 'Uma perícia: Acrobacia, Atletismo, Intimidação ou Sobrevivência.'), T('Metamorfose', 'Ação bônus: assume aspectos de fera por 1 minuto, com PV temporários.')],
    look: { skin: HUMAN_SKIN.slice(2, 11), hair: NAT_HAIR, eyes: ['#e0c040', '#a07a3a', '#5c6b2c'], ears: 'pointed', beard: true, facial: 'muttonchops', pattern: 'fur', patternColor: '#5a3a22', height: [1.6, 1.9], muscle: 0.55 },
    subs: [
      { id: 'pele-de-fera', name: 'Pele de Fera', asi: { con: 2, for: 1 }, traits: [T('Metamorfose: pele de fera', '+1d6 PV temporários e +1 CA na metamorfose.')] },
      { id: 'dente-longo', name: 'Dente Longo', asi: { for: 2, des: 1 }, traits: [T('Metamorfose: presas', 'Ação bônus: mordida 1d6 + For.')], look: { tusks: 'small' } },
      { id: 'passo-veloz', name: 'Passo Veloz', asi: { des: 2, car: 1 }, traits: [T('Metamorfose: passo veloz', '+3 m de deslocamento; reação para se afastar.')] },
      { id: 'rastreador', name: 'Rastreador Selvagem', asi: { sab: 2, des: 1 }, traits: [T('Metamorfose: faro', 'Vantagem em testes de Sabedoria; nada tem vantagem contra você.')] },
    ],
  },
  {
    id: 'forjado', name: 'Forjado Bélico (Warforged)', src: 'Eberron', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { con: 2 }, choose: [1], langs: ['Comum', '+1 à escolha'], ac: { bonus: 1, label: 'Proteção integrada' },
    traits: [T('Resiliência construída', 'Vantagem contra veneno, resistência a veneno, imune a doença; não come, bebe nem respira.'), T('Descanso do sentinela', 'Descanso longo de 6 horas inativo, mas consciente.'), T('Proteção integrada', '+1 na CA.'), T('Design especializado', 'Uma perícia e uma ferramenta à escolha.')],
    look: { skin: ['#8a8f97', '#6d737c', '#a7adb6', '#7a5a3a', '#5a4a3a'], hair: null, eyes: ['#7fd0ff', '#ffcf6a', '#39ff14'], ears: 'none', pattern: 'plates', patternColor: '#3a3d44', glow: '#7fd0ff', height: [1.8, 2.0], muscle: 0.7, weight: 0.3, noBeard: true, brows: 'none' },
  },
  // ---------------------------------------------------------------- Mordenkainen
  {
    id: 'githyanki', name: 'Githyanki', src: 'Mordenkainen', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { for: 2, int: 1 }, langs: ['Comum', 'Gith', '+1 à escolha'],
    traits: [T('Decadência', 'Uma perícia ou ferramenta e um idioma à escolha.'), T('Treinamento marcial', 'Armaduras leves e médias; espada curta, longa e grande.'), T('Psiônica githyanki', 'Mão do mago; Salto (3º); Passo nebuloso (5º).')],
    look: { skin: ['#a4c08f', '#b0b878', '#98b080', '#c0c890'], hair: ['#0f0c0b', '#1f1712', '#5a2a1a'], eyes: ['#14161c', '#3a3d44'], ears: 'long', height: [1.7, 1.95], muscle: 0.4, weight: 0, noBeard: true, nose: 'snub', noseSize: 0.2, hair2: 'topknot' },
  },
  {
    id: 'githzerai', name: 'Githzerai', src: 'Mordenkainen', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { sab: 2, int: 1 }, langs: ['Comum', 'Gith'],
    traits: [T('Disciplina mental', 'Vantagem contra enfeitiçado e amedrontado.'), T('Psiônica githzerai', 'Mão do mago; Escudo arcano (3º); Detectar pensamentos (5º).')],
    look: { skin: ['#c0c890', '#b0b878', '#c8c0a0'], hair: null, eyes: ['#14161c', '#3a3d44'], ears: 'long', height: [1.65, 1.9], muscle: 0.3, weight: 0, nose: 'snub', noseSize: 0.2 },
  },
  // ---------------------------------------------------------------- Witchlight / Strixhaven / Van Richten (flexíveis)
  {
    id: 'fada', name: 'Fada', src: 'A Selvageria de Witchlight', size: 'Pequeno', speed: { andar: 9, voo: 9 }, dark: 0,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'],
    traits: [FLEX_NOTE, T('Feérico', 'O tipo de criatura é feérico.'), T('Magia feérica', 'Druidismo; Fogo das fadas (3º); Aumentar/Reduzir (5º).'), T('Voo', 'Voo igual ao deslocamento (sem armadura média ou pesada).')],
    look: { skin: ['#f5d0b5', '#d8a8b0', '#a4c08f', '#b5a2cf', '#8fa6c9', '#eebf9c'], hair: ['#c1407e', '#e0a32e', '#23845a', '#f4efe6', '#2b47a6', '#dcc08a'], eyes: ['#23845a', '#8a3ad0', '#3f62b0', '#e0c040'], ears: 'long', back: 'wings_fairy', height: [0.85, 1.1], muscle: 0.1, weight: 0, noBeard: true },
  },
  {
    id: 'lebrino', name: 'Lebrino (Harengon)', src: 'A Selvageria de Witchlight', size: 'Pequeno ou Médio', speed: { andar: 9 }, dark: 0,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'],
    traits: [FLEX_NOTE, T('Gatilho de lebre', 'Soma a proficiência à iniciativa.'), T('Sentidos de leporídeo', 'Proficiência em Percepção.'), T('Pés sortudos', 'Reação: +1d4 numa salvaguarda de Destreza.'), T('Salto de coelho', 'Ação bônus: salta 1,5 m × proficiência.')],
    look: { skin: ['#d8d6d0', '#a87b45', '#7a5233', '#c8b08a', '#5a4a3a', '#efe0b8'], hair: ['#d8d6d0', '#a87b45', '#5a3a22'], eyes: ['#14161c', '#6b4423', '#b51e1e'], ears: 'none', topEars: 'rabbit', snout: 'rabbit', pattern: 'fur', tail: 'rabbit', height: [1.2, 1.6], muscle: 0.2, weight: 0.15, noBeard: true },
  },
  {
    id: 'corujino', name: 'Corujino (Owlin)', src: 'Strixhaven', size: 'Pequeno ou Médio', speed: { andar: 9, voo: 9 }, dark: 36,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'],
    traits: [FLEX_NOTE, DARK2, T('Voo', 'Voo igual ao deslocamento (sem armadura média ou pesada).'), T('Silencioso', 'Proficiência em Furtividade.')],
    look: { skin: ['#a87b45', '#7a5233', '#c8b08a', '#d8d6d0', '#5a4a3a'], hair: null, eyes: ['#e0c040', '#ff9a2a', '#14161c'], ears: 'none', topEars: 'owl', snout: 'owl', snoutColor: '#3a3028', pattern: 'feathers', back: 'wings', height: [1.2, 1.7], muscle: 0.2, weight: 0.35, noBeard: true, eyes2: 'big' },
  },
  {
    id: 'dhampir', name: 'Dhampir', src: 'Van Richten', size: 'Médio', speed: { andar: 10.5, escalada: 10.5 }, dark: 18,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'], attacks: [['Mordida vampírica', '1d4', 'con', 'perfurante', '🦇']],
    traits: [FLEX_NOTE, DARK, LIVING_DEAD, T('Escalada de aranha', 'Escalada igual ao deslocamento; no 3º nível, anda em paredes e tetos.'), T('Mordida vampírica', '1d4 + Con; pode curar-se ou ganhar bônus.')],
    look: { skin: ['#e8e2d6', '#d7d6cf', '#c9c0b8', '#bfb7a0'], hair: ['#0f0c0b', '#f4efe6', '#7a1c1c', '#2e2018'], eyes: ['#b51e1e', '#d41c2c', '#14161c'], ears: 'pointed', height: [1.6, 1.9], muscle: 0.3 },
  },
  {
    id: 'sangue-bruxa', name: 'Sangue de Bruxa (Hexblood)', src: 'Van Richten', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'],
    traits: [FLEX_NOTE, DARK, T('Feérico', 'O tipo de criatura é feérico.'), T('Símbolo misterioso', 'Cria um sinal (unha/mecha) para mensagens e espiar.'), T('Magia de bruxa', 'Disfarçar-se e Maldição 1×/descanso longo.')],
    look: { skin: ['#a4c08f', '#b5a2cf', '#c9a98f', '#d8a8b0', '#9a8a7a'], hair: ['#23845a', '#5a2f9a', '#c1407e', '#14161c', '#f4efe6'], eyes: ['#3f7a46', '#8a3ad0', '#e0c040'], ears: 'pointed', height: [1.55, 1.85], nose: 'aquiline' },
  },
  {
    id: 'renascido', name: 'Renascido (Reborn)', src: 'Van Richten', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'],
    traits: [FLEX_NOTE, DARK, LIVING_DEAD, T('Conhecimento de vidas passadas', 'Soma 1d6 a um teste de habilidade (prof. ×/descanso longo).'), T('Sem sono', 'Não precisa dormir.')],
    look: { skin: ['#c9c0b8', '#a8a49a', '#b8b0a0', '#9aa09a'], hair: NAT_HAIR.slice(0, 6).concat(['#8a8a8a']), eyes: ['#e8e8e8', '#7b7f86', '#3f62b0'], ears: 'normal', marks: ['stitches', 'scar_cheek'], height: [1.55, 1.9] },
  },
  // ---------------------------------------------------------------- Spelljammer (flexíveis)
  {
    id: 'plasmoide', name: 'Plasmoide', src: 'Spelljammer', size: 'Pequeno ou Médio', speed: { andar: 9 }, dark: 18,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'],
    traits: [FLEX_NOTE, DARK, T('Amorfo', 'Passa por frestas de 2,5 cm sem equipamento.'), T('Prender a respiração', 'Até 1 hora.'), T('Resistência natural', 'Resistência a ácido e veneno.'), T('Metamorfose', 'Molda o corpo; pseudópode de até 3 m para manipular objetos.')],
    look: { skin: ['#7ac87a', '#6ab8c8', '#c87ab8', '#d8c86a', '#8a7ad8'], hair: null, eyes: ['#14161c', '#e8e8e8'], ears: 'none', pattern: 'slime', height: [1.0, 1.8], muscle: 0, weight: 0.5, noBeard: true, brows: 'none', nose: 'snub', noseSize: 0 },
  },
  {
    id: 'thri-kreen', name: 'Thri-kreen', src: 'Spelljammer', size: 'Pequeno ou Médio', speed: { andar: 9 }, dark: 18,
    asi: {}, flex: true, langs: ['Comum', 'Telepatia thri-kreen'], ac: { base: 13, dex: true, label: 'Armadura quitinosa' },
    traits: [FLEX_NOTE, DARK, T('Camuflagem quitinosa', 'Vantagem em Furtividade (muda a cor).'), T('Armadura quitinosa', 'CA 13 + Des sem armadura.'), T('Braços secundários', 'Dois braços menores para itens leves.'), T('Sem sono', 'Fica alerta durante o descanso longo.'), T('Telepatia thri-kreen', 'Fala telepaticamente a até 36 m.')],
    look: { skin: ['#9aa060', '#c8b070', '#7a8a4a', '#b0905a'], hair: null, eyes: ['#14161c', '#3a5a2a'], ears: 'none', topEars: 'antennae', snout: 'mandibles', pattern: 'chitin', height: [1.6, 2.1], muscle: 0.2, weight: 0, noBeard: true, brows: 'none' },
  },
  {
    id: 'giff', name: 'Giff', src: 'Spelljammer', size: 'Médio', speed: { andar: 9, natacao: 9 }, dark: 0,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'],
    traits: [FLEX_NOTE, T('Centelha astral', 'Dano extra de força com armas simples ou marciais (prof. ×/descanso longo).'), T('Domínio de armas de fogo', 'Proficiência com armas de fogo, sem desvantagem pela recarga.'), T('Constituição de hipopótamo', 'Vantagem em testes e salvaguardas de Força; conta como Grande para carga.'), T('Investida de cabeça', 'Após mover 9 m, +1d6 no próximo ataque.')],
    look: { skin: ['#7a7c8e', '#6a6a7a', '#8a7a8a', '#5a5a6a'], hair: null, eyes: ['#14161c', '#6b4423'], ears: 'small', snout: 'hippo', height: [2.0, 2.3], muscle: 0.8, weight: 0.85, noBeard: true },
  },
  {
    id: 'hadozee', name: 'Hadozee', src: 'Spelljammer', size: 'Pequeno ou Médio', speed: { andar: 9, escalada: 9 }, dark: 0,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'],
    traits: [FLEX_NOTE, T('Esquiva', 'Reação: reduz o dano em 1d6 + Des (prof. ×/descanso longo).'), T('Planar', 'Plana 1,5 m para cada 30 cm de queda; não sofre dano de queda.'), T('Pés hábeis', 'Manipula objetos com os pés; escalada igual ao deslocamento.')],
    look: { skin: ['#7a5233', '#5a3a22', '#a87b45', '#3e2a1c', '#c8b08a'], hair: ['#3e2a1c', '#5a3a22', '#2e2018'], eyes: ['#6b4423', '#14161c'], ears: 'big', pattern: 'fur', height: [1.4, 1.8], muscle: 0.4, weight: 0.1, noBeard: true },
  },
  {
    id: 'autognomo', name: 'Autognomo', src: 'Spelljammer', size: 'Pequeno', speed: { andar: 9 }, dark: 0,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'], ac: { base: 13, dex: true, label: 'Corpo blindado' },
    traits: [FLEX_NOTE, T('Constructo', 'O tipo de criatura é constructo.'), T('Corpo blindado', 'CA 13 + Des sem armadura.'), T('Sorte embutida', '+1d4 num d20 que falhou (prof. ×/descanso longo).'), T('Natureza mecânica', 'Resistência a veneno; não come, bebe nem respira; cura por Medicina ou Remendar.'), T('Sem sono', 'Descanso longo de 6 horas inativo.')],
    look: { skin: ['#b87333', '#8a8f97', '#d9b04a', '#6d737c'], hair: null, eyes: ['#7fd0ff', '#ffcf6a'], ears: 'none', pattern: 'plates', patternColor: '#5a3a22', glow: '#ffcf6a', height: [0.9, 1.1], muscle: 0.3, weight: 0.4, noBeard: true, brows: 'none' },
  },
  // ---------------------------------------------------------------- Ravnica
  {
    id: 'loxodonte', name: 'Loxodonte', src: 'Ravnica', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { con: 2, sab: 1 }, langs: ['Comum', 'Loxodonte'], ac: { base: 12, con: true, label: 'Armadura natural' },
    traits: [PWR, T('Serenidade loxodonte', 'Vantagem contra enfeitiçado e amedrontado.'), T('Armadura natural', 'CA 12 + Con sem armadura.'), T('Tromba', 'Agarra e ergue até 2,5 kg; respira submerso por ela.'), T('Faro aguçado', 'Vantagem em testes de Percepção, Sobrevivência e Investigação por cheiro.')],
    look: { skin: ['#8a8a88', '#7a7c7e', '#9a9a98', '#6a6a6a'], hair: null, eyes: ['#2a1a10', '#4a2c18'], ears: 'elephant', snout: 'trunk', tusks: 'big', pattern: 'wrinkles', height: [2.1, 2.4], muscle: 0.75, weight: 0.65, noBeard: true },
  },
  {
    id: 'vedalken', name: 'Vedalken', src: 'Ravnica', size: 'Médio', speed: { andar: 9 }, dark: 0,
    asi: { int: 2, sab: 1 }, langs: ['Comum', 'Vedalken', '+1 à escolha'],
    traits: [T('Desapaixonado', 'Vantagem em salvaguardas de Int, Sab e Car.'), T('Precisão incansável', 'Uma perícia e uma ferramenta; soma 1d4 nelas.'), T('Parcialmente anfíbio', 'Respira água por 1 hora.')],
    look: { skin: ['#5f8fc0', '#6d8fb8', '#3f62b0', '#8fa6c9'], hair: null, eyes: ['#14161c', '#3f62b0', '#e8e8e8'], ears: 'small', height: [1.8, 2.0], muscle: 0.15, weight: 0, noBeard: true },
  },
  {
    id: 'hibrido-simic', name: 'Híbrido Simic', src: 'Ravnica', size: 'Médio', speed: { andar: 9 }, dark: 18,
    asi: { con: 2 }, choose: [1], langs: ['Comum', '+1 à escolha'],
    traits: [DARK, T('Aprimoramento animal', '1º nível: membranas de planar, braços de escalador ou visão no escuro; 5º nível: carapaça (+1 CA), tentáculos, guelras…')],
    look: { skin: ['#7ab0a0', '#a4c08f', '#8fa6c9', '#c9a98f', '#9ac8c0'], hair: NAT_HAIR.slice(0, 6).concat(['#23845a', '#2b47a6']), eyes: EYES, ears: 'fin', pattern: 'spots', patternColor: '#2a6a6a', height: [1.6, 1.9] },
  },
  // ---------------------------------------------------------------- outros suplementos
  {
    id: 'verdan', name: 'Verdan', src: 'Acquisitions Incorporated', size: 'Pequeno ou Médio', speed: { andar: 9 }, dark: 0,
    asi: { con: 1, car: 2 }, langs: ['Comum', 'Goblin', '+1 à escolha'],
    traits: [T('Mutação dos negros', 'Cresce de Pequeno para Médio ao longo dos níveis.'), T('Persuasivo', 'Proficiência em Persuasão.'), T('Telepatia limitada', 'Telepatia a 9 m.'), T('Resiliência telepática', 'Vantagem contra telepatia e leitura de mente.')],
    look: { skin: ['#7ab05a', '#8ac06a', '#6aa04a', '#9ac87a'], hair: null, eyes: ['#e0c040', '#14161c'], ears: 'goblin', height: [1.0, 1.6], muscle: 0.2, weight: 0.1, noBeard: true },
  },
  {
    id: 'locathah', name: 'Locathah', src: 'Locathah Rising', size: 'Médio', speed: { andar: 9, natacao: 9 }, dark: 0,
    asi: { for: 2, des: 1 }, langs: ['Aquan', 'Comum'], ac: { base: 12, dex: true, label: 'Armadura natural' },
    traits: [T('Armadura natural', 'CA 12 + Des sem armadura.'), T('Observador e atlético', 'Proficiência em Atletismo e Percepção.'), T('Disciplina de leviatã', 'Vantagem contra enfeitiçado, amedrontado, paralisado, envenenado, atordoado e sono.'), T('Respiração limitada', 'Respira ar por 4 horas; depois precisa submergir.')],
    look: { skin: ['#5a8a7a', '#6a8a5a', '#4a7a8a', '#7a9a6a'], hair: null, eyes: ['#14161c', '#e0c040'], ears: 'fin', snout: 'fish', pattern: 'scales', height: [1.5, 1.8], muscle: 0.5, weight: 0.3, noBeard: true, brows: 'none' },
  },
  {
    id: 'grung', name: 'Grung', src: 'One Grung Above', size: 'Pequeno', speed: { andar: 7.5, escalada: 7.5 }, dark: 0,
    asi: { des: 2, con: 1 }, langs: ['Grung'],
    traits: [T('Arbóreo', 'Escalada 7,5 m.'), T('Pele venenosa', 'Quem o tocar salva (Con) ou fica envenenado.'), T('Dependência de água', 'Precisa se molhar 1 hora por dia.'), T('Salto em pé', 'Salta 7,5 m à distância e 4,5 m de altura.'), T('Imunidade a veneno', 'Imune a dano e à condição envenenado.')],
    look: { skin: ['#2d9a5a', '#d9b02a', '#c0352d', '#2d5f8e', '#d9622b', '#8a3ad0'], hair: null, eyes: ['#14161c', '#e0c040'], ears: 'none', pattern: 'slime', patternColor: '#14161c', height: [0.85, 1.0], muscle: 0.2, weight: 0.2, noBeard: true, brows: 'none' },
  },
  {
    id: 'kender', name: 'Kender', src: 'Dragonlance', size: 'Pequeno', speed: { andar: 9 }, dark: 0,
    asi: {}, flex: true, langs: ['Comum', '+1 à escolha'],
    traits: [FLEX_NOTE, T('Destemido', 'Vantagem contra amedrontado; se falhar, pode passar (1×/descanso longo).'), T('Curiosidade kender', 'Uma perícia: Intuição, Investigação, Prestidigitação, Furtividade ou Sobrevivência.'), T('Provocação', 'Ação bônus: insulto que impõe desvantagem ao alvo (prof. ×/descanso longo).')],
    look: { skin: HUMAN_SKIN.slice(0, 9), hair: NAT_HAIR, eyes: EYES, ears: 'pointed', height: [0.9, 1.15], muscle: 0.2, weight: 0.1, noBeard: true, hair2: 'topknot' },
  },
  {
    id: 'linhagem', name: 'Linhagem Personalizada', src: 'Caldeirão de Tasha', size: 'Pequeno ou Médio', speed: { andar: 9 }, dark: 0,
    asi: {}, choose: [2], langs: ['Comum', '+1 à escolha'],
    traits: [T('Atributo', '+2 em um atributo à escolha.'), T('Talento', 'Um talento à escolha.'), T('Visão no escuro ou perícia', 'Visão no escuro 18 m OU uma perícia.')],
    look: { skin: HUMAN_SKIN, hair: NAT_HAIR, eyes: EYES, ears: 'normal', height: [1.0, 1.95] },
  },
];

export const raceById = id => RACES.find(r => r.id === id) || null;
export function subOf(race, subId) { return race?.subs?.find(s => s.id === subId) || null; }

const mergeLook = (a, b) => ({ ...(a || {}), ...(b || {}) });

/**
 * Raça + sub-raça resolvidas. rule = 'classico' | 'flexivel' | 'nenhum'.
 * Devolve { id, sub, name, fullName, size, speed, dark, asi:{fixos}, choose:[…], flex, langs, traits, ac, attacks,
 *           hpPerLevel, look, breath, src }.
 */
export function resolveRace(raceId, subId, rule = 'classico') {
  const race = raceById(raceId) || RACES[0];
  let sub = subOf(race, subId);
  if (!sub && race.subs?.length) sub = race.subs[0];
  const base = race.asi || {};
  let asi = {};
  if (!sub?.asi?.reset) for (const [k, v] of Object.entries(base)) asi[k] = (asi[k] || 0) + v;
  for (const [k, v] of Object.entries(sub?.asi || {})) if (k !== 'reset') asi[k] = (asi[k] || 0) + v;
  for (const k of Object.keys(asi)) if (!asi[k]) delete asi[k];
  let choose = [...(sub?.choose || race.choose || [])];
  let flex = !!(sub?.flex ?? race.flex);
  // regra da mesa
  if (rule === 'nenhum') { asi = {}; choose = []; flex = false; }
  else if (rule === 'flexivel' && !flex) {
    const vals = Object.values(asi).filter(v => v > 0).sort((a, b) => b - a);
    const neg = Object.fromEntries(Object.entries(asi).filter(([, v]) => v < 0));
    if (vals.length && vals.length < 6) { choose = [...vals, ...choose]; asi = neg; }
  }
  if (flex && rule !== 'nenhum') { asi = {}; choose = [2, 1]; }
  const speed = { ...(race.speed || {}), ...(sub?.speed || {}) };
  const traits = [...(race.traits || []), ...(sub?.traits || [])];
  const breath = sub?.breath || null;
  if (breath) traits.unshift(T(`Sopro (${breath[0]})`, `${breath[1]}, salvaguarda de ${breath[2]}; resistência a dano de ${breath[0]}.`));
  const name = sub && sub.name && sub.id !== 'padrao' ? sub.name : race.name;
  return {
    id: race.id, sub: sub?.id || null, name: race.name, fullName: name, src: sub?.src || race.src,
    size: sub?.size || race.size, speed, dark: Math.max(race.dark || 0, sub?.dark || 0),
    asi, choose, flex, langs: [...(race.langs || []), ...(sub?.langs || [])],
    traits, ac: sub?.ac || race.ac || null, attacks: [...(race.attacks || []), ...(sub?.attacks || [])],
    hpPerLevel: (race.hpPerLevel || 0) + (sub?.hpPerLevel || 0), look: mergeLook(race.look, sub?.look), breath,
  };
}

/** Texto curto do deslocamento ("9 m, voo 15 m"). */
export function speedText(sp) {
  const f = n => String(n).replace('.', ',') + ' m';
  const parts = [f(sp.andar ?? 9)];
  if (sp.voo) parts.push('voo ' + f(sp.voo));
  if (sp.natacao) parts.push('natação ' + f(sp.natacao));
  if (sp.escalada) parts.push('escalada ' + f(sp.escalada));
  return parts.join(', ');
}
/** "+2 Des, +1 Car" */
export function asiText(asi, choose = []) {
  const lab = Object.fromEntries(ATTRS.map(([k]) => [k, k.charAt(0).toUpperCase() + k.slice(1)]));
  const parts = Object.entries(asi || {}).map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${lab[k] || k}`);
  for (const v of choose) parts.push(`+${v} à escolha`);
  return parts.join(', ') || '—';
}
/** Quantidade total de opções (raças + sub-raças) — para o relatório/testes. */
export const raceOptionCount = () => RACES.reduce((n, r) => n + Math.max(1, r.subs?.length || 0), 0);
