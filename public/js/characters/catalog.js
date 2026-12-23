// Catálogo do personagem 2.5D: receita (formato v2), opções da interface, roupas, cabelos,
// acessórios, marcas e armas. Usado pelo criador, pelo guarda-roupa (pacote B) e pelas lojas (G).
//
// Receita v2:
// { v:2, name, seed, base:'masc'|'fem'|'andro',
//   body:{ skin, height(m), muscle, weight, shoulders, hips, waist, breasts, butt, legs, age, neck }  (0..1 salvo altura)
//   face:{ shape, jaw, chin, cheekbones, eyes, eyeSize, eyeColor, eyeSpacing, brows, browThick, nose, noseSize,
//          noseWidth, mouth, lips, mouthWidth, lipColor, ears, freckles, makeup:{eyeliner,lipstick,blush,shadow}, expression }
//   hair:{ style, color, highlight, facial, facialColor, browColor }
//   marks:[id…], markColor
//   clothes:{ top, outer, armor, shoulders, bottom, shoes, gloves }  (cada um { id, color, color2 })
//   acc:{ hat, glasses, mask, neck, ears, back, belt, wrist }        (cada um { id, color })
//   weapons:[{ type, mount:'hand'|'back'|'hip'|'holster', color }]
//   style:{ light:'neutral'|'paranormal'|'warm'|'cold'|'soft', outline, art:'toon'|'classic' } }
// V7 (46): style.art — 'toon' (Anime/Toon: cabeça maior, olhos grandes, sombra em 2 tons, contorno limpo; PADRÃO,
// inclusive para receitas antigas sem o campo) ou 'classic' (o boneco pintado realista da V4–V6).
import { normalizeHorror } from '../horror/spec.js'; // V5 (W, 115): monstros de terror
import { normalizeCreature } from './creatures/spec.js'; // V9 (3.3): criaturas pintadas
import { WAR_ORDER_SETS } from './warOrders.js'; // V8 W2 (H, 45): ordens e variantes de guerra genérica
import { WAR_FACTION_SETS, WAR_FACTION_OUTFITS, WAR_FACTION_ACCESSORIES, WAR_FACTION_WEAPONS, WAR_FACTION_WEAPON_INFO } from './warFactions.js'; // V8 P-WAR (4.2): 5 facções de guerra

// ---------------------------------------------------------------- paletas
export const PALETTES = {
  skin: ['#fde3d0', '#f5d0b5', '#eebf9c', '#e2a982', '#d49a72', '#c58660', '#ad6e4a', '#93583a', '#7a452b', '#5f3420', '#4a2718', '#3a1e13', '#c9a98f', '#a4c08f', '#8fa6c9', '#b5a2cf', '#d7d6cf', '#9a3b38'],
  hair: ['#0f0c0b', '#1f1712', '#2e2018', '#3e2a1c', '#553821', '#6e4a2a', '#8d6236', '#a87b45', '#c79e5f', '#dcc08a', '#efe0b8', '#f4efe6', '#9a3417', '#c2521f', '#7a1c1c', '#8a8a8a', '#c9c9c9', '#2b47a6', '#5a2f9a', '#c1407e', '#23845a', '#d41c2c', '#3fe0ff', '#ff2bd6', '#39ff14', '#ffea00', '#b026ff'],
  neon: ['#3fe0ff', '#ff2bd6', '#39ff14', '#ffea00', '#b026ff', '#ff3b30', '#f1efe9'],
  eyes: ['#2a1a10', '#4a2c18', '#6b4423', '#8a6232', '#a07a3a', '#5c6b2c', '#3f7a46', '#2f6f8f', '#3f62b0', '#6d8fb8', '#7b7f86', '#b51e1e', '#e0c040', '#8a3ad0', '#e8e8e8'],
  cloth: ['#0f0f12', '#1e1f24', '#2e3038', '#474b55', '#6a6f7a', '#9aa0aa', '#d8d6d0', '#f1efe9', '#5c1418', '#8e1d22', '#c0352d', '#d9622b', '#e0a32e', '#e7d36a', '#3a5a2a', '#55743a', '#7b8a4a', '#1d3a5f', '#2d5f8e', '#5f8fc0', '#1f2c4a', '#3a2a5a', '#6b3f8a', '#a8508e', '#5a3a22', '#7a5233', '#a07850', '#c8b08a', '#3c4a3a', '#2a4848', '#4a2a2a', '#d8a8b0'],
  metal: ['#d4d8de', '#a7adb6', '#6d737c', '#3a3d44', '#d9b04a', '#b8862f', '#b87333', '#8a5a2b', '#e6e6f0', '#7fd0ff', '#c0384a', '#1a1a1e'],
  lips: ['', '#b0524a', '#c2414e', '#8e1d2e', '#5a1a24', '#d8786e', '#e05a8a', '#7a3a5a', '#2a1a1e', '#a86a5a'],
  ink: ['#1e2a3c', '#14161c', '#3a1a1a', '#1d3a2a', '#5a1a5a', '#b3121b'],
};

// ---------------------------------------------------------------- opções simples [id, rótulo]
export const OPTIONS = {
  base: [['masc', 'Masculino'], ['fem', 'Feminino'], ['andro', 'Andrógino']],
  faceShape: [['oval', 'Oval'], ['round', 'Redondo'], ['square', 'Quadrado'], ['heart', 'Coração'], ['long', 'Alongado'], ['diamond', 'Diamante'], ['triangle', 'Mandíbula larga'], ['pear', 'Pera (maxilar largo)'], ['vshape', 'Em V (queixo fino)']], // V7 Z: 2 formatos novos
  eyes: [['almond', 'Amendoados'], ['round', 'Redondos'], ['hooded', 'Encapuzados'], ['monolid', 'Monopálpebra'], ['upturned', 'Puxados p/ cima'], ['downturned', 'Caídos'], ['narrow', 'Estreitos'], ['big', 'Grandes'], ['deep', 'Fundos'], ['tired', 'Cansados']],
  brows: [['natural', 'Naturais'], ['thick', 'Grossas'], ['thin', 'Finas'], ['arched', 'Arqueadas'], ['straight', 'Retas'], ['angled', 'Anguladas'], ['bushy', 'Cerradas'], ['scarred', 'Com falha'], ['none', 'Nenhuma'], ['worried', 'Preocupadas'], ['sharp', 'Afiadas (raiva)'], ['bold', 'Marcantes']], // V7 Z: 3 estilos novos (12 no total)
  nose: [['straight', 'Reto'], ['button', 'Arrebitado'], ['wide', 'Largo'], ['aquiline', 'Aquilino'], ['snub', 'Pequeno'], ['broad', 'Achatado'], ['pointed', 'Fino'], ['crooked', 'Torto (quebrado)']],
  mouth: [['medium', 'Médios'], ['full', 'Carnudos'], ['thin', 'Finos'], ['wide', 'Largos'], ['small', 'Pequenos'], ['heart', 'Coração'], ['pout', 'Beicinho'], ['grin', 'Sorriso largo (dentes)']], // V7 Z: 2 bocas novas
  ears: [['normal', 'Normais'], ['small', 'Pequenas'], ['big', 'Grandes'], ['pointed', 'Pontudas (elfo)'], ['long', 'Longas (élficas)'], ['goblin', 'Enormes (goblin)'], ['fin', 'Barbatanas (tritão)'], ['cow', 'Caídas (firbolg/touro)'], ['elephant', 'De elefante'], ['none', 'Sem orelhas']],
  facialHair: [['none', 'Nenhuma'], ['stubble_light', 'Por fazer (leve)'], ['stubble', 'Por fazer'], ['mustache', 'Bigode'], ['handlebar', 'Bigode guidão'], ['goatee', 'Cavanhaque'], ['circle', 'Cavanhaque fechado (bigode + queixo)'], ['soulpatch', 'Mosca (abaixo do lábio)'], ['chinstrap', 'Barba de contorno'], ['beard_trim', 'Barba rente'], ['short', 'Barba curta'], ['full', 'Barba cheia'], ['long', 'Barba longa'], ['muttonchops', 'Costeletas'], ['vandyke', 'Van Dyke']],
  light: [['neutral', 'Neutra'], ['paranormal', 'Paranormal (vermelha)'], ['warm', 'Quente'], ['cold', 'Fria'], ['soft', 'Suave']],
  art: [['toon', 'Anime / Toon'], ['classic', 'Clássico (pintado)']], // V7 (46)
  mount: [['hand', 'Na mão'], ['offhand', 'Na outra mão (esq.)'], ['hip', 'Cintura / bainha'], ['holster', 'Coldre'], ['back', 'Costas']],
};

// ---------------------------------------------------------------- traços de raça (V5, pedido 63) — pintados por paint/race.js
// feat: { horns, hornColor, tail, tailColor, snout, snoutColor, tusks, topEars, pattern, patternColor, legs, shell, glow }
export const FEATURES = {
  horns: [['none', 'Nenhum'], ['tiefling', 'Curvos (tiferino)'], ['ram', 'Carneiro'], ['goat', 'Bode (sátiro)'], ['bull', 'Touro'], ['dragon', 'Espinhos dracônicos'], ['small', 'Pequenos']],
  tail: [['none', 'Nenhuma'], ['devil', 'Diabólica'], ['reptile', 'Réptil'], ['cat', 'Felina'], ['lion', 'Leão'], ['wolf', 'Lobo'], ['cow', 'Touro'], ['horse', 'Cavalo'], ['rabbit', 'Coelho'], ['goat', 'Bode']],
  snout: [['none', 'Nenhum (rosto humano)'], ['dragon', 'Focinho de dragão'], ['reptile', 'Focinho de réptil'], ['canine', 'Focinho canino'], ['cat', 'Focinho felino'], ['bull', 'Focinho de touro'], ['rabbit', 'Nariz de coelho'], ['beak', 'Bico (corvo)'], ['owl', 'Bico de coruja'], ['vulture', 'Bico de abutre'], ['turtle', 'Bico de tartaruga'], ['fish', 'Boca de peixe'], ['hippo', 'Focinho de hipopótamo'], ['trunk', 'Tromba'], ['mandibles', 'Mandíbulas de inseto']],
  tusks: [['none', 'Nenhuma'], ['small', 'Presas pequenas'], ['big', 'Presas grandes'], ['fangs', 'Caninos (vampiro)']],
  topEars: [['none', 'Nenhuma'], ['cat', 'De gato'], ['wolf', 'De lobo'], ['round', 'Redondas (leão/urso)'], ['rabbit', 'De coelho'], ['owl', 'Tufos de coruja'], ['antennae', 'Antenas']],
  pattern: [['none', 'Pele lisa'], ['scales', 'Escamas'], ['feathers', 'Penas'], ['fur', 'Pelo'], ['spots', 'Manchas'], ['stone', 'Pedra / marcas de golias'], ['plates', 'Placas (forjado)'], ['chitin', 'Quitina'], ['slime', 'Gosma'], ['air', 'Redemoinhos de ar'], ['wrinkles', 'Rugas grossas'], ['rot', 'Podridão'], ['wraps', 'Faixas de múmia'], ['bone', 'Ossos à mostra']],
  legs: [['human', 'Humanas'], ['goat', 'De bode (cascos)'], ['horse', 'Corpo de cavalo (centauro)'], ['bird', 'Garras de ave']],
};
const FEAT_DEFAULT = { horns: 'none', hornColor: '', tail: 'none', tailColor: '', snout: 'none', snoutColor: '', tusks: 'none', topEars: 'none', pattern: 'none', patternColor: '', legs: 'human', shell: '', glow: '' };

// ---------------------------------------------------------------- expressões e animações (nomes do contrato)
export const EXPRESSIONS = [
  ['neutral', 'Neutra', '😐'], ['happy', 'Feliz', '😄'], ['sad', 'Triste', '😢'], ['angry', 'Com raiva', '😠'], ['scared', 'Assustada', '😱'],
  ['disgusted', 'Nojo', '🤢'], ['serene', 'Serena', '😌'], ['surprised', 'Surpresa', '😮'], ['pain', 'Dor', '😣'], ['sleep', 'Dormindo', '😴'],
  ['dead', 'Morta', '💀'], ['flirty', 'Sedutora', '😘'], ['smirk', 'Deboche (sorriso torto)', '😏'], ['rage', 'Fúria', '🤬'], ['dizzy', 'Tonta', '😵‍💫'], ['drunk', 'Bêbada', '🥴'], // V7 Z: 'smirk' é nova
];
export const ANIM_LIST = [
  ['idle', 'Parado'], ['walk', 'Andar'], ['run', 'Correr'], ['sneak', 'Andar com cuidado (ponta dos pés)'], ['crouch', 'Agachado'], ['crouch_walk', 'Andar agachado'], ['jump', 'Pular'], ['fall', 'Caindo'], ['land', 'Aterrissar'],
  ['sit', 'Sentar'], ['sit_floor', 'Sentar no chão'], ['lie', 'Deitar'], ['sleep', 'Dormir'], ['death', 'Morrer'], ['dead', 'Morto'], ['get_up', 'Levantar do chão'],
  ['attack', 'Ataque'], ['attack_slash', 'Golpe lateral'], ['attack_thrust', 'Estocada'], ['attack_overhead', 'Golpe de cima'], ['shoot', 'Atirar'], ['cast', 'Conjurar'], ['cast_big', 'Magia poderosa'],
  ['punch', 'Soco'], ['slap', 'Tapa'], ['grab', 'Agarrar'], ['throw', 'Arremessar'], ['throw_grenade', 'Lançar granada'], ['hold', 'Segurar'], ['carry', 'Carregar nos braços'], ['carry_shoulder', 'Carregar no ombro'], ['carry_back', 'Carregar de cavalinho'],
  ['drink', 'Beber'], ['eat', 'Comer'], ['swim', 'Nadar'], ['ride', 'Montar'], ['drive', 'Dirigir'], ['hurt', 'Ferido'], ['dodge', 'Esquivar'], ['cheer', 'Comemorar'], ['talk', 'Falar'], ['wave', 'Acenar'],
  ['drunk', 'Andar bêbado'], ['drunk_idle', 'Bêbado parado'], ['drunk_fall', 'Cair bêbado'], ['rage', 'Fúria (grito)'], ['flip_table', 'Virar a mesa'],
  ['climb', 'Escalar'], ['climb_idle', 'Agarrado na parede'], ['hang', 'Pendurado'], ['mount_up', 'Subir na montaria'], ['dismount', 'Descer da montaria'], ['enter_car', 'Entrar no carro'], ['exit_car', 'Sair do carro'],
  ['skate', 'Andar de skate'], ['fish_cast', 'Lançar a linha (pesca)'], ['fish_reel', 'Recolher a linha (pesca)'],
];
/** Épocas (criador, aleatório, lojas). */
export const ERAS = [['', 'Todas'], ['moderno', 'Moderno'], ['medieval', 'Medieval'], ['fantasia', 'Fantasia'], ['feudal', 'Japão feudal'], ['cyberpunk', 'Cyberpunk'], ['guerra', 'Guerra futurista']]; // V7 (45): conjuntos de guerra genérica (paint/war.js)

// ---------------------------------------------------------------- roupas
// g: parâmetros de desenho (ver paint/clothes.js). era: moderno | medieval | fantasia | todos
const T = (id, label, g, o = {}) => ({ id, slot: 'top', label, g, era: 'moderno', color: '#d8d6d0', ...o });
const OU = (id, label, g, o = {}) => ({ id, slot: 'outer', label, g, era: 'moderno', color: '#2e3038', ...o });
const AR = (id, label, g, o = {}) => ({ id, slot: 'armor', label, g, era: 'medieval', color: '#a7adb6', ...o });
const B = (id, label, g, o = {}) => ({ id, slot: 'bottom', label, g, era: 'moderno', color: '#1f2c4a', ...o });
const SH = (id, label, g, o = {}) => ({ id, slot: 'shoes', label, g, era: 'moderno', color: '#2a1d16', ...o });
const GL = (id, label, g, o = {}) => ({ id, slot: 'gloves', label, g, era: 'todos', color: '#1e1f24', ...o });
const SP = (id, label, g, o = {}) => ({ id, slot: 'shoulders', label, g, era: 'medieval', color: '#a7adb6', ...o });

export const OUTFITS = [
  // parte de cima (camada de baixo)
  T('none', 'Sem camisa', null, { era: 'todos' }),
  T('tshirt', 'Camiseta', { neck: 'crew', sleeve: 0.34, len: 'hip', loose: 0.25, mat: 'cotton' }),
  T('vneck', 'Camiseta gola V', { neck: 'v', sleeve: 0.32, len: 'hip', loose: 0.2, mat: 'cotton' }),
  T('tank', 'Regata', { neck: 'tank', sleeve: 0, len: 'hip', loose: 0.15, mat: 'cotton' }, { color: '#f1efe9' }),
  T('longsleeve', 'Manga longa', { neck: 'crew', sleeve: 1, len: 'hip', loose: 0.2, mat: 'cotton' }),
  T('shirt', 'Camisa social', { neck: 'collar', sleeve: 1, len: 'hip', loose: 0.25, mat: 'cotton', det: ['buttons', 'cuffs'] }, { color: '#f1efe9' }),
  T('shirt_rolled', 'Camisa arregaçada', { neck: 'collar_open', sleeve: 0.62, len: 'hip', loose: 0.3, mat: 'cotton', det: ['buttons', 'rolled'] }, { color: '#e8e2d6' }),
  T('flannel', 'Camisa xadrez', { neck: 'collar_open', sleeve: 1, len: 'hip', loose: 0.35, mat: 'flannel', det: ['buttons', 'pocket'] }, { color: '#8e1d22', color2: '#1e1f24' }),
  T('polo', 'Polo', { neck: 'polo', sleeve: 0.32, len: 'hip', loose: 0.2, mat: 'cotton' }, { color: '#2d5f8e' }),
  T('blouse', 'Blusa', { neck: 'scoop', sleeve: 0.7, len: 'waist', loose: 0.35, mat: 'silk' }, { color: '#d8a8b0' }),
  T('croptop', 'Top cropped', { neck: 'scoop', sleeve: 0.2, len: 'crop', loose: 0.05, mat: 'cotton' }, { color: '#1e1f24' }),
  T('sportsbra', 'Top esportivo', { neck: 'tank', sleeve: 0, len: 'bra', loose: 0, mat: 'latex' }, { color: '#1e1f24' }),
  T('sweater', 'Suéter', { neck: 'crew', sleeve: 1, len: 'hip', loose: 0.45, mat: 'knit' }, { color: '#7b8a4a' }),
  T('turtleneck', 'Gola alta', { neck: 'turtle', sleeve: 1, len: 'hip', loose: 0.15, mat: 'knit' }, { color: '#14161c' }),
  T('hoodie', 'Moletom com capuz', { neck: 'hood', sleeve: 1, len: 'hip', loose: 0.5, mat: 'fleece', det: ['pouch', 'strings'] }, { color: '#474b55' }),
  T('tunic', 'Túnica', { neck: 'v_lace', sleeve: 1, len: 'thigh', loose: 0.4, mat: 'linen', det: ['belt'], flare: 0.3 }, { era: 'medieval', color: '#a07850' }),
  T('peasant', 'Camisa de camponês', { neck: 'scoop', sleeve: 0.85, len: 'hip', loose: 0.55, mat: 'linen' }, { era: 'medieval', color: '#e2d6bc' }),
  T('corset', 'Espartilho', { neck: 'sweetheart', sleeve: 0, len: 'waist', loose: 0, mat: 'leather', det: ['laces'] }, { era: 'medieval', color: '#4a2a2a' }),
  T('scrubs', 'Jaleco hospitalar (pijama)', { neck: 'v', sleeve: 0.34, len: 'hip', loose: 0.4, mat: 'cotton', det: ['pocket'] }, { color: '#3f9a9a' }),
  T('uniform_police', 'Camisa de polícia', { neck: 'collar', sleeve: 0.34, len: 'hip', loose: 0.25, mat: 'cotton', det: ['buttons', 'badge', 'pockets2'] }, { color: '#1d3a5f' }),
  T('dress_casual', 'Vestido casual', { neck: 'scoop', sleeve: 0.12, len: 'knee', loose: 0.2, mat: 'cotton', flare: 0.55, dress: true }, { color: '#c0352d' }),
  T('dress_gown', 'Vestido de gala', { neck: 'strap', sleeve: 0, len: 'ankle', loose: 0.05, mat: 'silk', flare: 0.8, dress: true, det: ['waistband'] }, { color: '#5c1418', era: 'todos' }),
  T('dress_medieval', 'Vestido medieval', { neck: 'square', sleeve: 1, len: 'ankle', loose: 0.2, mat: 'linen', flare: 0.85, dress: true, det: ['laces', 'trim'] }, { era: 'medieval', color: '#2d5f8e', color2: '#e0a32e' }),
  T('robe_mage', 'Túnica de mago', { neck: 'v', sleeve: 1, len: 'ankle', loose: 0.5, mat: 'wool', flare: 0.7, dress: true, det: ['trim', 'belt', 'wide_sleeves'] }, { era: 'fantasia', color: '#3a2a5a', color2: '#e0a32e' }),
  T('robe_cult', 'Manto de cultista', { neck: 'hood', sleeve: 1, len: 'ankle', loose: 0.6, mat: 'wool', flare: 0.6, dress: true, det: ['wide_sleeves', 'cord'] }, { era: 'todos', color: '#14161c', color2: '#8e1d22' }),
  T('monk', 'Hábito de monge', { neck: 'hood', sleeve: 1, len: 'ankle', loose: 0.6, mat: 'wool', flare: 0.5, dress: true, det: ['cord', 'wide_sleeves'] }, { era: 'medieval', color: '#5a3a22' }),
  T('kimono', 'Quimono', { neck: 'wrap', sleeve: 1, len: 'ankle', loose: 0.35, mat: 'silk', flare: 0.3, dress: true, det: ['obi', 'wide_sleeves'] }, { era: 'todos', color: '#8e1d22', color2: '#e7d36a' }),
  T('henley', 'Camiseta henley (botões)', { neck: 'crew', sleeve: 1, len: 'hip', loose: 0.25, mat: 'cotton', det: ['buttons'] }, { color: '#c8b08a' }), // V7 (46)
  T('dress_sun', 'Vestido leve (alcinha)', { neck: 'square', sleeve: 0, len: 'knee', loose: 0.2, mat: 'linen', flare: 0.7, dress: true }, { color: '#e7d36a' }),
  T('dress_office', 'Vestido social (tubinho)', { neck: 'crew', sleeve: 0.34, len: 'knee', loose: 0.1, mat: 'wool', flare: 0.15, dress: true }, { color: '#1f2c4a' }),
  T('jumpsuit', 'Macacão', { neck: 'collar', sleeve: 1, len: 'hip', loose: 0.35, mat: 'canvas', det: ['zip', 'pockets2'], suit: true }, { color: '#d9622b' }),
  // V7 (C2, item 46): peças com estampa (g.pat = xadrez, listras, bolinhas, camuflagem, tie-dye, florido, tweed)
  // — mesma geometria das peças lisas, cores vivas; desenhadas em paint/clothes.js (patternFill)
  T('shirt_check', 'Camisa xadrez', { neck: 'collar', sleeve: 1, len: 'hip', loose: 0.25, mat: 'cotton', det: ['buttons', 'cuffs'], pat: 'check' }, { color: '#2d5f8e', color2: '#f1efe9' }),
  T('shirt_stripe', 'Camisa listrada', { neck: 'collar', sleeve: 1, len: 'hip', loose: 0.25, mat: 'cotton', det: ['buttons', 'cuffs'], pat: 'stripe' }, { color: '#f1efe9', color2: '#2d5f8e' }),
  T('tshirt_dots', 'Camiseta de bolinhas', { neck: 'crew', sleeve: 0.34, len: 'hip', loose: 0.25, mat: 'cotton', pat: 'dots' }, { color: '#e0a32e', color2: '#8e1d22' }),
  T('tshirt_camo', 'Camiseta camuflada', { neck: 'crew', sleeve: 0.34, len: 'hip', loose: 0.25, mat: 'cotton', pat: 'camo' }, { color: '#55743a', color2: '#7b8a4a' }),
  T('tshirt_tiedye', 'Camiseta tie-dye', { neck: 'crew', sleeve: 0.34, len: 'hip', loose: 0.3, mat: 'cotton', pat: 'tiedye' }, { color: '#f1efe9', color2: '#ff2bd6' }),
  T('blouse_floral', 'Blusa florida', { neck: 'scoop', sleeve: 0.7, len: 'waist', loose: 0.35, mat: 'silk', pat: 'floral' }, { color: '#f4f1ea', color2: '#c0352d' }),
  T('sweater_tweed', 'Suéter de tweed', { neck: 'crew', sleeve: 1, len: 'hip', loose: 0.45, mat: 'knit', pat: 'tweed' }, { color: '#8a7a62', color2: '#c8b08a' }),
  // V7 (W2i, 38): roupas de balada (dançarinos, DJ, seguranças e convidados do camarote); só peças que já têm pintura
  T('club_sequin', 'Top de paetê', { neck: 'scoop', sleeve: 0.1, len: 'crop', loose: 0.05, mat: 'silk', pat: 'dots' }, { color: '#c9a6ff', color2: '#f1efe9' }),
  T('club_neon_tank', 'Regata neon', { neck: 'tank', sleeve: 0, len: 'hip', loose: 0.1, mat: 'latex' }, { color: '#b6ff00' }),
  T('club_mesh', 'Camiseta de rede', { neck: 'crew', sleeve: 0.34, len: 'hip', loose: 0.2, mat: 'cotton', pat: 'stripe' }, { color: '#14161c', color2: '#ff2fb0' }),
  // camada de fora
  OU('none', 'Nenhuma', null, { era: 'todos' }),
  OU('jacket_leather', 'Jaqueta de couro', { neck: 'collar_big', sleeve: 1, len: 'hip', loose: 0.35, mat: 'leather', open: 0.55, det: ['zip_open', 'pockets'] }, { color: '#1a1416' }),
  OU('jacket_bomber', 'Jaqueta bomber', { neck: 'rib', sleeve: 1, len: 'waist', loose: 0.55, mat: 'nylon', open: 0.45, det: ['zip_open', 'cuffs'] }, { color: '#3c4a3a' }),
  OU('jacket_denim', 'Jaqueta jeans', { neck: 'collar_big', sleeve: 1, len: 'waist', loose: 0.35, mat: 'denim', open: 0.5, det: ['buttons_open', 'pockets'] }, { color: '#3f62b0' }),
  OU('blazer', 'Paletó', { neck: 'lapels', sleeve: 1, len: 'hip', loose: 0.3, mat: 'wool', open: 0.38, det: ['buttons1', 'pocket_square'] }, { color: '#1f2c4a' }),
  OU('suit_tie', 'Terno com gravata', { neck: 'lapels', sleeve: 1, len: 'hip', loose: 0.3, mat: 'wool', open: 0.32, det: ['buttons1', 'tie', 'pocket_square'] }, { color: '#14161c', color2: '#8e1d22' }),
  OU('coat', 'Casaco', { neck: 'collar_big', sleeve: 1, len: 'knee', loose: 0.45, mat: 'wool', open: 0.2, det: ['buttons2', 'belt_coat'], flare: 0.35 }, { color: '#4a3a2a' }),
  OU('trench', 'Sobretudo (trench coat)', { neck: 'lapels_big', sleeve: 1, len: 'calf', loose: 0.5, mat: 'canvas', open: 0.6, det: ['belt_coat', 'pockets'], flare: 0.45 }, { color: '#a07850' }),
  OU('parka', 'Parka com pelo', { neck: 'hood_fur', sleeve: 1, len: 'thigh', loose: 0.7, mat: 'nylon', open: 0.25, det: ['zip_open', 'pockets'] }, { color: '#55743a' }),
  OU('labcoat', 'Jaleco', { neck: 'lapels', sleeve: 1, len: 'knee', loose: 0.4, mat: 'cotton', open: 0.55, det: ['pockets', 'pen'], flare: 0.3 }, { color: '#f1efe9' }),
  OU('vest', 'Colete', { neck: 'v', sleeve: 0, len: 'waist', loose: 0.2, mat: 'wool', open: 0.15, det: ['buttons1'] }, { color: '#2e3038' }),
  OU('cardigan', 'Cardigã', { neck: 'v', sleeve: 1, len: 'hip', loose: 0.5, mat: 'knit', open: 0.5, det: ['buttons_open'] }, { color: '#c8b08a' }),
  OU('cloak_short', 'Gibão', { neck: 'collar', sleeve: 1, len: 'thigh', loose: 0.35, mat: 'leather', open: 0.1, det: ['laces', 'belt'] }, { era: 'medieval', color: '#5a3a22' }),
  OU('doublet', 'Gibão nobre', { neck: 'high', sleeve: 1, len: 'hip', loose: 0.25, mat: 'velvet', open: 0, det: ['buttons', 'trim', 'puffs'] }, { era: 'medieval', color: '#5c1418', color2: '#e0a32e' }),
  OU('overcoat', 'Sobretudo longo (gola levantada)', { neck: 'collar_big', sleeve: 1, len: 'calf', loose: 0.45, mat: 'wool', open: 0.32, det: ['buttons2'], flare: 0.4 }, { era: 'todos', color: '#1e1f24' }), // V7 (46)
  OU('frock', 'Sobrecasaca (assassino)', { neck: 'collar', sleeve: 1, len: 'knee', loose: 0.4, mat: 'wool', open: 0.28, det: ['trim'], flare: 0.55 }, { era: 'medieval', color: '#ece8de', color2: '#8e1d22' }),
  OU('jacket_suede', 'Jaqueta de camurça', { neck: 'collar', sleeve: 1, len: 'hip', loose: 0.35, mat: 'suede', open: 0.3, det: ['zip_open'] }, { color: '#8a5a36' }),
  OU('poncho', 'Poncho', { neck: 'crew', sleeve: 0.55, len: 'thigh', loose: 1, mat: 'wool', det: ['stripes'], cape: true }, { era: 'todos', color: '#a8508e', color2: '#e0a32e' }),
  // V7 (C2, item 46): ternos e jaquetas em cores diferentes (antes eram todos pretos) e com estampa
  OU('suit_grey', 'Terno cinza (gravata azul)', { neck: 'lapels', sleeve: 1, len: 'hip', loose: 0.3, mat: 'wool', open: 0.32, det: ['buttons1', 'tie'] }, { color: '#6a6f7a', color2: '#2d5f8e' }),
  OU('suit_brown', 'Terno marrom (gravata creme)', { neck: 'lapels', sleeve: 1, len: 'hip', loose: 0.3, mat: 'wool', open: 0.32, det: ['buttons1', 'tie'] }, { color: '#7a5233', color2: '#e8e2d6' }),
  OU('suit_burgundy', 'Terno bordô (gravata dourada)', { neck: 'lapels', sleeve: 1, len: 'hip', loose: 0.3, mat: 'wool', open: 0.32, det: ['buttons1', 'tie'] }, { color: '#5c1418', color2: '#e0a32e' }),
  OU('suit_cream', 'Terno de linho creme', { neck: 'lapels', sleeve: 1, len: 'hip', loose: 0.35, mat: 'linen', open: 0.32, det: ['buttons1'] }, { color: '#e6dcc4' }),
  OU('suit_check', 'Terno xadrez', { neck: 'lapels', sleeve: 1, len: 'hip', loose: 0.3, mat: 'wool', open: 0.32, det: ['buttons1'], pat: 'check' }, { color: '#6b5a48', color2: '#c8b08a' }),
  OU('suit_chalk', 'Terno de risca de giz', { neck: 'lapels', sleeve: 1, len: 'hip', loose: 0.3, mat: 'wool', open: 0.32, det: ['buttons1'], pat: 'chalk' }, { color: '#3a4a66', color2: '#c8ccd6' }),
  OU('club_metal', 'Jaqueta metálica de balada', { neck: 'collar_big', sleeve: 1, len: 'hip', loose: 0.3, mat: 'nylon', open: 0.6, det: ['zip_open'] }, { color: '#c0c6d0', color2: '#14161c' }), // V7 (W2i, 38)
  OU('varsity','Jaqueta universitária', { neck: 'rib', sleeve: 1, len: 'waist', loose: 0.35, mat: 'wool', open: 0.5, det: ['zip_open', 'cuffs', 'trim'] }, { color: '#1d3a5f', color2: '#e0a32e' }),
  OU('jacket_check', 'Jaqueta xadrez (escocesa)', { neck: 'collar_big', sleeve: 1, len: 'hip', loose: 0.35, mat: 'wool', open: 0.5, det: ['buttons_open', 'pockets'], pat: 'check' }, { color: '#3a5a2a', color2: '#c8b08a' }),
  // armaduras
  AR('none', 'Nenhuma', null, { era: 'todos' }),
  AR('breastplate', 'Peitoral de aço', { neck: 'plate', sleeve: 0, len: 'hip', loose: 0.5, mat: 'metal', det: ['rivets', 'plates'] }),
  AR('chainmail', 'Cota de malha', { neck: 'crew', sleeve: 0.7, len: 'thigh', loose: 0.45, mat: 'chain', flare: 0.25 }, { color: '#8e959e' }),
  AR('leather_armor', 'Armadura de couro', { neck: 'crew', sleeve: 0, len: 'hip', loose: 0.4, mat: 'leather_hard', det: ['straps', 'rivets'] }, { color: '#6e4a2a' }),
  AR('brigandine', 'Brigantina', { neck: 'crew', sleeve: 0, len: 'thigh', loose: 0.45, mat: 'velvet', det: ['rivets'], flare: 0.2 }, { color: '#5c1418' }),
  AR('tactical', 'Colete tático', { neck: 'tactical', sleeve: 0, len: 'waist', loose: 0.55, mat: 'canvas', det: ['pouches', 'straps'] }, { era: 'moderno', color: '#2e3038' }),
  AR('police_vest', 'Colete à prova de balas', { neck: 'tactical', sleeve: 0, len: 'waist', loose: 0.5, mat: 'canvas', det: ['label_police'] }, { era: 'moderno', color: '#14161c' }),
  AR('waistcoat', 'Colete social (terno de 3 peças)', { neck: 'v', sleeve: 0, len: 'waist', loose: 0.12, mat: 'wool', open: 0.1, det: ['buttons1', 'pocket'] }, { era: 'todos', color: '#4a4038' }), // V7 (46): vai por baixo do paletó
  AR('harness', 'Arreio de couro', { neck: 'none', sleeve: 0, len: 'waist', loose: 0.05, mat: 'leather', det: ['harness'] }, { era: 'todos', color: '#3a2418' }),
  // V7 (W1d): aventais de estabelecimento (cozinha, padaria, açougue) — peça de tronco comum
  AR('apron', 'Avental de cozinha', { neck: 'v', sleeve: 0, len: 'knee', loose: 0.08, mat: 'cotton', det: ['pockets', 'straps'] }, { era: 'todos', color: '#f4f1ea', color2: '#2b2f36' }),
  // V7 (W2j, 30): peças de saúde (jaleco, avental de paciente, jaqueta de paramédico; pintura em paint/health.js)
  AR('lab_coat', 'Jaleco', { neck: 'v', sleeve: 0.7, len: 'knee', loose: 0.1, mat: 'cotton', open: 0.12, det: ['pockets', 'pocket'] }, { era: 'moderno', color: '#f4f6f8' }),
  AR('hospital_gown', 'Avental de paciente', { neck: 'v', sleeve: 0.45, len: 'knee', loose: 0.2, mat: 'cotton', det: [] }, { era: 'moderno', color: '#9ecbe6' }),
  AR('paramedic_jacket', 'Jaqueta de paramédico', { neck: 'v', sleeve: 0.6, len: 'hip', loose: 0.12, mat: 'canvas', det: ['pockets', 'label_police'] }, { era: 'moderno', color: '#e8702a' }),
  AR('butcher_vest', 'Colete de açougueiro', { neck: 'v', sleeve: 0, len: 'hip', loose: 0.12, mat: 'canvas', det: ['pockets'] }, { era: 'todos', color: '#e8e6df' }),
  // ombreiras
  SP('none', 'Nenhuma', null, { era: 'todos' }),
  SP('pauldrons', 'Ombreiras de aço', { mat: 'metal', size: 1 }),
  SP('pauldrons_big', 'Ombreiras grandes', { mat: 'metal', size: 1.45 }),
  SP('leather_pads', 'Ombreiras de couro', { mat: 'leather_hard', size: 0.9 }, { color: '#6e4a2a' }),
  // V7 (45): peças de guerra futurista genérica (armadura volumosa, ombreiras grandes, colete de campo)
  AR('war_plate', 'Armadura de placas (guerra)', { neck: 'plate', sleeve: 0, len: 'hip', loose: 0.5, mat: 'metal', det: ['plates', 'rivets'] }, { era: 'guerra', color: '#4b5563', color2: '#e0a32e' }),
  AR('war_vest', 'Colete de campo (guerra)', { neck: 'tactical', sleeve: 0, len: 'waist', loose: 0.5, mat: 'canvas', det: ['pouches', 'straps'] }, { era: 'guerra', color: '#3b4534' }),
  SP('war_pauldrons', 'Ombreiras de placas (guerra)', { mat: 'metal', size: 1.6 }, { era: 'guerra', color: '#4b5563' }),
  SP('fur_mantle', 'Manto de pele', { mat: 'fur', size: 1.25, mantle: true }, { color: '#7a5233', era: 'medieval' }),
  // parte de baixo
  B('none', 'Nenhuma (roupa de baixo)', null, { era: 'todos' }),
  B('jeans', 'Calça jeans', { kind: 'pants', len: 1, fit: 0.3, mat: 'denim', det: ['pockets', 'seams'] }, { color: '#2d4f8a' }),
  B('jeans_ripped', 'Jeans rasgado', { kind: 'pants', len: 1, fit: 0.25, mat: 'denim', det: ['pockets', 'rips'] }, { color: '#5f8fc0' }),
  B('pants', 'Calça social', { kind: 'pants', len: 1, fit: 0.35, mat: 'wool', det: ['crease'] }, { color: '#1e1f24' }),
  B('chinos', 'Calça chino', { kind: 'pants', len: 1, fit: 0.35, mat: 'cotton', det: ['patch'] }, { color: '#c8b08a' }),
  B('cargo', 'Calça cargo', { kind: 'pants', len: 1, fit: 0.6, mat: 'canvas', det: ['cargo', 'pockets'] }, { color: '#3c4a3a' }),
  B('sweatpants', 'Calça de moletom', { kind: 'pants', len: 1, fit: 0.6, mat: 'fleece', det: ['cuffs', 'stripe'] }, { color: '#474b55' }),
  B('leggings', 'Legging', { kind: 'pants', len: 1, fit: 0, mat: 'latex' }, { color: '#14161c' }),
  B('shorts', 'Bermuda', { kind: 'pants', len: 0.42, fit: 0.55, mat: 'cotton', det: ['pockets', 'patch'] }, { color: '#7a5233' }),
  B('shorts_short', 'Short', { kind: 'pants', len: 0.2, fit: 0.3, mat: 'denim' }, { color: '#5f8fc0' }),
  B('skirt_mini', 'Minissaia', { kind: 'skirt', len: 0.3, flare: 0.3, mat: 'cotton' }, { color: '#14161c' }),
  B('skirt_pleated', 'Saia pregueada', { kind: 'skirt', len: 0.48, flare: 0.5, mat: 'wool', det: ['pleats'] }, { color: '#1f2c4a' }),
  B('skirt_long', 'Saia longa', { kind: 'skirt', len: 1, flare: 0.6, mat: 'linen' }, { color: '#5a3a22' }),
  B('kilt', 'Kilt', { kind: 'skirt', len: 0.5, flare: 0.35, mat: 'flannel', det: ['pleats'] }, { color: '#1d3a2a', color2: '#8e1d22', era: 'medieval' }),
  B('trousers_med', 'Calça medieval', { kind: 'pants', len: 1, fit: 0.45, mat: 'linen', det: ['wraps'] }, { color: '#5a4a3a', era: 'medieval' }),
  B('greaves_plate', 'Perneiras de placas', { kind: 'pants', len: 1, fit: 0.4, mat: 'metal', det: ['plates', 'kneecops'] }, { color: '#a7adb6', era: 'medieval' }),
  B('scrub_pants', 'Calça hospitalar', { kind: 'pants', len: 1, fit: 0.55, mat: 'cotton' }, { color: '#3f9a9a' }),
  // V7 (C2, item 46): calças e saias com estampa e cores de jeans
  B('pants_check', 'Calça xadrez', { kind: 'pants', len: 1, fit: 0.3, mat: 'cotton', det: ['crease'], pat: 'check' }, { color: '#3a3d44', color2: '#8e1d22' }),
  B('club_leather', 'Calça de couro', { kind: 'pants', len: 1, fit: 0.25, mat: 'leather', det: ['pockets'] }, { color: '#14161c' }), // V7 (W2i, 38)
  B('club_skirt_sequin', 'Saia de paetê', { kind: 'skirt', len: 0.4, flare: 0.4, mat: 'silk', pat: 'dots' }, { color: '#c9a6ff', color2: '#f1efe9' }),
  B('pants_chalk','Calça de risca de giz', { kind: 'pants', len: 1, fit: 0.35, mat: 'wool', det: ['crease'], pat: 'chalk' }, { color: '#3a4a66', color2: '#c8ccd6' }),
  B('jeans_light', 'Jeans claro', { kind: 'pants', len: 1, fit: 0.3, mat: 'denim', det: ['pockets', 'seams'] }, { color: '#8fb4d9' }),
  B('jeans_white', 'Jeans branco', { kind: 'pants', len: 1, fit: 0.3, mat: 'denim', det: ['pockets', 'seams'] }, { color: '#e8e6e0' }),
  B('skirt_check', 'Saia xadrez (escocesa)', { kind: 'skirt', len: 0.55, flare: 0.4, mat: 'cotton', det: ['pleats'], pat: 'check' }, { color: '#2d5f8e', color2: '#8e1d22' }),
  B('skirt_floral', 'Saia florida', { kind: 'skirt', len: 0.8, flare: 0.6, mat: 'linen', pat: 'floral' }, { color: '#f4f1ea', color2: '#2d5f8e' }),
  B('shorts_camo', 'Bermuda camuflada', { kind: 'pants', len: 0.42, fit: 0.55, mat: 'canvas', det: ['cargo', 'pockets'], pat: 'camo' }, { color: '#55743a', color2: '#7b8a4a' }),
  // calçados
  SH('barefoot', 'Descalço', null, { era: 'todos' }),
  SH('sneakers', 'Tênis', { h: 0.05, mat: 'canvas', sole: '#f1efe9', det: ['laces', 'stripe'] }, { color: '#f1efe9' }),
  SH('boots', 'Botas', { h: 0.28, mat: 'leather', sole: '#1a1210', det: ['laces'] }),
  SH('combat_boots', 'Coturno', { h: 0.36, mat: 'leather', sole: '#111', det: ['laces'] }, { color: '#14161c' }),
  SH('tall_boots', 'Botas de cano alto', { h: 0.85, mat: 'leather', sole: '#1a1210', det: ['cuff'] }, { color: '#3a2418' }),
  SH('dress_shoes', 'Sapato social', { h: 0, mat: 'leather_shiny', sole: '#111' }, { color: '#14161c' }),
  SH('heels', 'Salto alto', { h: 0, mat: 'leather_shiny', sole: '#111', heel: 1, toe: 'pointed' }, { color: '#8e1d22' }),
  SH('sandals', 'Sandálias', { h: 0, mat: 'leather', sole: '#5a3a22', straps: true }, { color: '#7a5233' }),
  SH('med_boots', 'Botas medievais', { h: 0.42, mat: 'suede', sole: '#2a1a10', det: ['wraps'] }, { color: '#6e4a2a', era: 'medieval' }),
  // V7 (C2, item 46): calçados com cor e cano diferentes (tênis de cano alto, mocassim, botina, chinelo)
  SH('high_tops', 'Tênis de cano alto', { h: 0.14, mat: 'canvas', sole: '#f1efe9', det: ['laces', 'stripe'] }, { color: '#8e1d22' }),
  SH('club_platform', 'Plataforma', { h: 0.2, mat: 'leather', sole: '#f1efe9', det: [] }, { color: '#14161c' }), // V7 (W2i, 38)
  SH('sneakers_blue','Tênis azul', { h: 0.05, mat: 'canvas', sole: '#f1efe9', det: ['laces'] }, { color: '#2d5f8e' }),
  SH('loafers', 'Mocassim de couro', { h: 0, mat: 'leather_shiny', sole: '#14110f' }, { color: '#5a3a22' }),
  SH('oxford_brown', 'Sapato social marrom', { h: 0, mat: 'leather_shiny', sole: '#2a1d16', det: ['laces'] }, { color: '#7a5233' }),
  SH('chelsea', 'Botina Chelsea', { h: 0.2, mat: 'leather', sole: '#1a1210' }, { color: '#2a1d16' }),
  SH('slides', 'Chinelo', { h: 0, mat: 'canvas', sole: '#f1efe9', straps: true }, { color: '#2d5f8e' }),
  SH('sabatons', 'Grevas de aço', { h: 0.75, mat: 'metal', sole: '#333', det: ['plates'] }, { color: '#a7adb6', era: 'medieval' }),
  // luvas
  GL('none', 'Nenhuma'),
  GL('gloves', 'Luvas', { len: 0.05, mat: 'leather' }),
  GL('fingerless', 'Luvas sem dedos', { len: 0.05, mat: 'leather', fingerless: true }),
  GL('gauntlets', 'Manoplas', { len: 0.45, mat: 'metal' }, { color: '#a7adb6', era: 'medieval' }),
  GL('bracers', 'Braçadeiras', { len: 0.5, mat: 'leather_hard', bracer: true }, { color: '#6e4a2a', era: 'medieval' }),
  GL('wraps', 'Faixas nas mãos', { len: 0.15, mat: 'linen', wraps: true }, { color: '#e2d6bc' }),
  // ---- Japão feudal (samurai, ronin, ninja)
  T('kosode', 'Kosode (quimono curto)', { neck: 'wrap', sleeve: 1, len: 'hip', loose: 0.35, mat: 'linen', det: ['wide_sleeves'] }, { era: 'feudal', color: '#e2d6bc' }),
  T('kosode_silk', 'Kosode de seda', { neck: 'wrap', sleeve: 1, len: 'hip', loose: 0.3, mat: 'silk', det: ['wide_sleeves', 'trim'] }, { era: 'feudal', color: '#2d5f8e', color2: '#e0a32e' }),
  T('shinobi', 'Shinobi shozoku (ninja)', { neck: 'wrap', sleeve: 1, len: 'hip', loose: 0.3, mat: 'cotton' }, { era: 'feudal', color: '#14161c' }),
  OU('haori', 'Haori', { neck: 'wrap', sleeve: 1, len: 'thigh', loose: 0.5, mat: 'silk', open: 0.6, det: ['wide_sleeves', 'mon'], flare: 0.2 }, { era: 'feudal', color: '#1f2c4a', color2: '#f1efe9' }),
  OU('jinbaori', 'Jinbaori (sobreveste sem mangas)', { neck: 'v', sleeve: 0, len: 'thigh', loose: 0.5, mat: 'velvet', open: 0.5, det: ['mon', 'trim'], flare: 0.25 }, { era: 'feudal', color: '#8e1d22', color2: '#e0a32e' }),
  AR('do', 'Dō (armadura samurai)', { neck: 'plate', sleeve: 0, len: 'thigh', loose: 0.5, mat: 'lacquer', flare: 0.5, det: ['lamellar'] }, { era: 'feudal', color: '#1a1416', color2: '#8e1d22' }),
  AR('haramaki', 'Haramaki (armadura leve)', { neck: 'crew', sleeve: 0, len: 'hip', loose: 0.45, mat: 'lacquer', det: ['lamellar'] }, { era: 'feudal', color: '#5c1418', color2: '#e0a32e' }),
  SP('sode', 'Sode (ombreiras samurai)', { mat: 'lacquer', size: 1.5, sode: true }, { era: 'feudal', color: '#1a1416', color2: '#8e1d22' }),
  B('hakama', 'Hakama', { kind: 'skirt', len: 0.97, flare: 0.6, mat: 'linen', det: ['pleats'] }, { era: 'feudal', color: '#1e1f24' }),
  B('tattsuke', 'Calça ninja (tattsuke)', { kind: 'pants', len: 1, fit: 0.45, mat: 'cotton', det: ['wraps'] }, { era: 'feudal', color: '#14161c' }),
  SH('waraji', 'Waraji + tabi', { h: 0.06, mat: 'cotton', sole: '#c8a868', straps: true, tabi: true }, { era: 'feudal', color: '#f1efe9' }),
  SH('geta', 'Geta (tamanco)', { h: 0, mat: 'canvas', sole: '#6a4325', straps: true, geta: true }, { era: 'feudal', color: '#8e1d22' }),
  SH('suneate', 'Suneate (caneleiras)', { h: 0.62, mat: 'lacquer', sole: '#1a1210', det: ['plates'] }, { era: 'feudal', color: '#1a1416' }),
  SH('jika_tabi', 'Jika-tabi (botas ninja)', { h: 0.24, mat: 'canvas', sole: '#14161c', det: ['split'] }, { era: 'feudal', color: '#14161c' }),
  GL('kote', 'Kote (manoplas samurai)', { len: 0.62, mat: 'lacquer', bracer: true }, { color: '#1a1416', era: 'feudal' }),
  // V7 (V2): roupas japonesas que faltavam — yukata de verão, uniforme escolar (marinheiro e gakuran) e saia plissada
  T('yukata', 'Yukata (quimono de verão)', { neck: 'wrap', sleeve: 1, len: 'ankle', loose: 0.3, mat: 'cotton', dress: true, det: ['obi', 'wide_sleeves'] }, { era: 'feudal', color: '#2d5f8e', color2: '#e7d36a' }),
  T('seifuku', 'Uniforme escolar (marinheiro)', { neck: 'crew', sleeve: 1, len: 'hip', loose: 0.15, mat: 'cotton', det: ['trim'] }, { era: 'escola', color: '#1f2c4a', color2: '#f1efe9' }),
  B('school_skirt', 'Saia plissada de escola', { kind: 'skirt', len: 0.6, flare: 0.3, mat: 'flannel', det: ['pleats'] }, { color: '#1f2c4a', era: 'escola' }),
  OU('gakuran', 'Gakuran (uniforme escolar masculino)', { neck: 'high', sleeve: 1, len: 'hip', loose: 0.2, mat: 'wool', det: ['buttons1'] }, { era: 'escola', color: '#1f2c4a', color2: '#e0a32e' }),
  // ---- Cyberpunk
  T('bodysuit_neon', 'Macacão justo com neon', { neck: 'high', sleeve: 1, len: 'hip', loose: 0, mat: 'latex', det: ['neon', 'neon_lines'] }, { era: 'cyberpunk', color: '#14161c', color2: '#3fe0ff' }),
  T('mesh_top', 'Blusa de tela (mesh)', { neck: 'crew', sleeve: 1, len: 'waist', loose: 0.05, mat: 'mesh' }, { era: 'cyberpunk', color: '#14161c' }),
  T('crop_neon', 'Cropped com neon', { neck: 'scoop', sleeve: 0, len: 'crop', loose: 0.05, mat: 'latex', det: ['neon'] }, { era: 'cyberpunk', color: '#2e3038', color2: '#ff2bd6' }),
  OU('jacket_neon', 'Jaqueta neon', { neck: 'collar_big', sleeve: 1, len: 'waist', loose: 0.35, mat: 'leather_shiny', open: 0.55, det: ['zip_open', 'neon'] }, { era: 'cyberpunk', color: '#1a1416', color2: '#ff2bd6' }),
  OU('trench_cyber', 'Sobretudo cyber', { neck: 'collar_big', sleeve: 1, len: 'calf', loose: 0.45, mat: 'leather_shiny', open: 0.6, det: ['neon', 'belt_coat'], flare: 0.4 }, { era: 'cyberpunk', color: '#14161c', color2: '#3fe0ff' }),
  OU('hoodie_tech', 'Moletom techwear', { neck: 'hood', sleeve: 1, len: 'hip', loose: 0.45, mat: 'nylon', open: 0, det: ['straps', 'neon'] }, { era: 'cyberpunk', color: '#2e3038', color2: '#39ff14' }),
  OU('bomber_holo', 'Bomber holográfica', { neck: 'rib', sleeve: 1, len: 'waist', loose: 0.55, mat: 'holo', open: 0.45, det: ['zip_open', 'cuffs'] }, { era: 'cyberpunk', color: '#7a6ab8' }),
  AR('cyber_vest', 'Colete de placas cyber', { neck: 'tactical', sleeve: 0, len: 'waist', loose: 0.5, mat: 'metal', det: ['plates', 'neon'] }, { era: 'cyberpunk', color: '#3a3d44', color2: '#3fe0ff' }),
  SP('cyber_pads', 'Ombreiras cyber', { mat: 'metal', size: 1.1, neon: true }, { era: 'cyberpunk', color: '#3a3d44', color2: '#ff2bd6' }),
  B('pants_tech', 'Calça techwear', { kind: 'pants', len: 1, fit: 0.5, mat: 'nylon', det: ['cargo', 'neon_side'] }, { era: 'cyberpunk', color: '#14161c', color2: '#3fe0ff' }),
  B('leggings_neon', 'Legging neon', { kind: 'pants', len: 1, fit: 0, mat: 'latex', det: ['neon_side'] }, { era: 'cyberpunk', color: '#14161c', color2: '#ff2bd6' }),
  SH('boots_platform', 'Botas plataforma', { h: 0.45, mat: 'leather_shiny', sole: '#111', platform: 1, det: ['laces', 'neon_sole'] }, { era: 'cyberpunk', color: '#14161c', color2: '#ff2bd6' }),
  SH('sneakers_neon', 'Tênis neon', { h: 0.06, mat: 'nylon', sole: '#f1efe9', det: ['laces', 'neon_sole'] }, { era: 'cyberpunk', color: '#2e3038', color2: '#3fe0ff' }),
  GL('cyber_gloves', 'Luvas táticas neon', { len: 0.12, mat: 'leather', fingerless: true, neon: true }, { color: '#14161c', color2: '#3fe0ff', era: 'cyberpunk' }),
];
export const OUTFIT_SLOTS = [['top', 'Parte de cima'], ['outer', 'Por cima (jaqueta/casaco)'], ['armor', 'Armadura / colete'], ['shoulders', 'Ombreiras'], ['bottom', 'Parte de baixo'], ['shoes', 'Calçados'], ['gloves', 'Luvas']];
// V7 (C2b): estampas escolhíveis no criador (desenho em paint/clothes.js); clothes[slot].pat guarda a escolha ('none' = liso)
export const CLOTH_PATTERNS = [['none', 'Liso'], ['check', 'Xadrez'], ['stripe', 'Listras'], ['dots', 'Bolinhas'], ['floral', 'Florido'], ['tweed', 'Tweed'], ['chalk', 'Risca de giz'], ['camo', 'Camuflagem'], ['tiedye', 'Tie-dye']];
const PAT_IDS = new Set(CLOTH_PATTERNS.map(p => p[0]));
export const outfitById = (slot, id) => OUTFITS.find(o => o.slot === slot && o.id === id) || null;

/** Conjuntos prontos (guarda-roupa / lojas / aleatório). Cada um é um patch de clothes (+acc). */
export const OUTFIT_SETS = [
  { id: 'casual', label: 'Casual', era: 'moderno', clothes: { top: ['tshirt', '#d8d6d0'], outer: ['none'], bottom: ['jeans', '#2d4f8a'], shoes: ['sneakers', '#f1efe9'] } },
  { id: 'agente', label: 'Agente da Ordem', era: 'moderno', clothes: { top: ['turtleneck', '#14161c'], outer: ['trench', '#1e1f24'], bottom: ['pants', '#14161c'], shoes: ['combat_boots', '#14161c'], gloves: ['gloves', '#14161c'] } },
  { id: 'detetive', label: 'Detetive', era: 'moderno', clothes: { top: ['shirt', '#e8e2d6'], outer: ['trench', '#a07850'], bottom: ['pants', '#3a3d44'], shoes: ['dress_shoes', '#3a2418'] }, acc: { hat: ['fedora', '#3a2a22'] } },
  { id: 'executivo', label: 'Executivo', era: 'moderno', clothes: { top: ['shirt', '#f1efe9'], outer: ['suit_tie', '#14161c', '#8e1d22'], bottom: ['pants', '#14161c'], shoes: ['dress_shoes', '#14161c'] } },
  { id: 'motoqueiro', label: 'Motoqueiro', era: 'moderno', clothes: { top: ['tank', '#f1efe9'], outer: ['jacket_leather', '#1a1416'], bottom: ['jeans', '#1e1f24'], shoes: ['combat_boots', '#14161c'], gloves: ['fingerless', '#14161c'] } },
  { id: 'policial', label: 'Policial', era: 'moderno', clothes: { top: ['uniform_police', '#1d3a5f'], armor: ['police_vest', '#14161c'], bottom: ['cargo', '#1f2c4a'], shoes: ['combat_boots', '#14161c'] }, acc: { belt: ['utility', '#14161c'] } },
  { id: 'militar', label: 'Militar', era: 'moderno', clothes: { top: ['longsleeve', '#55743a'], armor: ['tactical', '#3c4a3a'], bottom: ['cargo', '#55743a'], shoes: ['combat_boots', '#2a1d16'], gloves: ['fingerless', '#1e1f24'] }, acc: { hat: ['helmet_tactical', '#3c4a3a'] } },
  { id: 'medico', label: 'Médico(a)', era: 'moderno', clothes: { top: ['scrubs', '#3f9a9a'], outer: ['labcoat', '#f1efe9'], bottom: ['scrub_pants', '#3f9a9a'], shoes: ['sneakers', '#f1efe9'] } },
  { id: 'cientista', label: 'Cientista', era: 'moderno', clothes: { top: ['shirt', '#d8d6d0'], outer: ['labcoat', '#f1efe9'], bottom: ['chinos', '#474b55'], shoes: ['dress_shoes', '#3a2418'] }, acc: { glasses: ['rect', '#14161c'] } },
  { id: 'esportivo', label: 'Esportivo', era: 'moderno', clothes: { top: ['hoodie', '#8e1d22'], outer: ['none'], bottom: ['sweatpants', '#1e1f24'], shoes: ['sneakers', '#f1efe9'] } },
  { id: 'punk', label: 'Punk', era: 'moderno', clothes: { top: ['tank', '#14161c'], outer: ['jacket_leather', '#14161c'], bottom: ['jeans_ripped', '#14161c'], shoes: ['combat_boots', '#14161c'] }, acc: { neck: ['choker', '#14161c'], ears: ['hoops', '#c9ced6'] } },
  { id: 'gala', label: 'Vestido de gala', era: 'todos', clothes: { top: ['dress_gown', '#5c1418'], outer: ['none'], bottom: ['none'], shoes: ['heels', '#14161c'] }, acc: { neck: ['pearls', '#f1efe9'], ears: ['dangles', '#d9b04a'] } },
  { id: 'cavaleiro', label: 'Cavaleiro', era: 'medieval', clothes: { top: ['tunic', '#2d5f8e'], armor: ['breastplate', '#a7adb6'], shoulders: ['pauldrons', '#a7adb6'], bottom: ['greaves_plate', '#a7adb6'], shoes: ['sabatons', '#a7adb6'], gloves: ['gauntlets', '#a7adb6'] } },
  { id: 'guarda', label: 'Guarda da cidade', era: 'medieval', clothes: { top: ['tunic', '#8e1d22'], armor: ['chainmail', '#8e959e'], bottom: ['trousers_med', '#3a3d44'], shoes: ['med_boots', '#3a2418'] }, acc: { hat: ['helmet_knight', '#a7adb6'] } },
  // V7 (45): guarnições de guerra genérica (papéis; receitas em build/themeWar.js). Era 'guerra' entra no sorteio;
  // 'inimigo' é só para o inimigo bestial (fora do sorteio comum).
  { id: 'soldado_guerra', label: 'Soldado da Guarda Estelar', era: 'guerra', clothes: { top: ['longsleeve', '#4f5a48'], armor: ['war_vest', '#3b4534'], bottom: ['cargo', '#3b4534'], shoes: ['combat_boots', '#1e1f24'], gloves: ['fingerless', '#1e1f24'] }, acc: { hat: ['war_helmet', '#5b6470'], back: ['power_pack', '#2e3440'] }, weapons: [['plasma_rifle', 'back']] },
  { id: 'sargento_guerra', label: 'Sargento da Legião de Ferro', era: 'guerra', clothes: { top: ['longsleeve', '#2f3a2c'], armor: ['war_plate', '#4b5563'], shoulders: ['war_pauldrons', '#4b5563'], bottom: ['cargo', '#2f3a2c'], shoes: ['combat_boots', '#14161c'], gloves: ['gauntlets', '#a7adb6'] }, acc: { hat: ['war_helmet', '#4b5563'], back: ['cape', '#5c1418'] }, weapons: [['plasma_rifle', 'back']] },
  { id: 'atirador_guerra', label: 'Atirador de elite', era: 'guerra', clothes: { top: ['longsleeve', '#3b4534'], armor: ['war_vest', '#2e3626'], bottom: ['cargo', '#2e3626'], shoes: ['combat_boots', '#14161c'], gloves: ['fingerless', '#14161c'] }, acc: { hat: ['war_helmet', '#2e3626'], back: ['cape', '#2e3626'] }, weapons: [['rifle', 'back']] },
  { id: 'pesado_guerra', label: 'Pesado (suporte)', era: 'guerra', clothes: { top: ['tshirt', '#4f5a48'], armor: ['war_plate', '#5b6470'], shoulders: ['war_pauldrons', '#5b6470'], bottom: ['cargo', '#3b4534'], shoes: ['combat_boots', '#14161c'], gloves: ['gauntlets', '#a7adb6'] }, acc: { hat: ['war_helmet', '#5b6470'], back: ['power_pack', '#3a2418'] }, weapons: [['grenade_launcher', 'back']] },
  { id: 'medico_guerra', label: 'Médico de campo', era: 'guerra', clothes: { top: ['shirt', '#e8ecef'], armor: ['paramedic_jacket', '#dfe6e0'], bottom: ['pants', '#5a6470'], shoes: ['sneakers', '#f1efe9'], gloves: ['gloves', '#f1efe9'] }, acc: { hat: ['war_helmet', '#f1efe9'], back: ['power_pack', '#dfe6e0'] } },
  { id: 'oficial_guerra', label: 'Oficial de campo', era: 'guerra', clothes: { top: ['shirt', '#3b4534'], armor: ['war_plate', '#2e3626'], shoulders: ['war_pauldrons', '#2e3626'], bottom: ['pants', '#14161c'], shoes: ['dress_shoes', '#14161c'], gloves: ['gauntlets', '#a7adb6'] }, acc: { hat: ['war_helmet_officer', '#2e3626'], back: ['cape', '#14161c'] }, weapons: [['power_sword', 'hip']] },
  { id: 'inimigo_bestial', label: 'Inimigo bestial', era: 'inimigo', clothes: { top: ['none'], armor: ['leather_armor', '#3a2418'], shoulders: ['leather_pads', '#3a2418'], bottom: ['cargo', '#2a2420'], shoes: ['barefoot'], gloves: ['none'] }, acc: { hat: ['none'] }, weapons: [['axe', 'back']] },
  { id: 'mago', label: 'Mago', era: 'fantasia', clothes: { top: ['robe_mage', '#3a2a5a', '#e0a32e'], outer: ['none'], bottom: ['none'], shoes: ['med_boots', '#3a2418'] }, acc: { hat: ['wizard', '#3a2a5a'], back: ['cape', '#1f2c4a'] } },
  { id: 'cultista', label: 'Cultista', era: 'todos', clothes: { top: ['robe_cult', '#14161c', '#8e1d22'], bottom: ['none'], shoes: ['barefoot'] }, acc: { neck: ['amulet', '#d9b04a'] } },
  { id: 'ladino', label: 'Ladino', era: 'medieval', clothes: { top: ['peasant', '#3a3d44'], armor: ['leather_armor', '#3a2418'], bottom: ['trousers_med', '#1e1f24'], shoes: ['tall_boots', '#1e1f24'], gloves: ['bracers', '#3a2418'] }, acc: { back: ['cloak_hood', '#1e1f24'], mask: ['bandana', '#1e1f24'] } },
  { id: 'camponesa', label: 'Camponês(a)', era: 'medieval', clothes: { top: ['peasant', '#e2d6bc'], outer: ['none'], bottom: ['trousers_med', '#7a5233'], shoes: ['med_boots', '#5a3a22'] }, acc: { belt: ['belt', '#3a2418'] } },
  { id: 'nobre', label: 'Nobre', era: 'medieval', clothes: { top: ['shirt', '#f1efe9'], outer: ['doublet', '#5c1418', '#e0a32e'], bottom: ['pants', '#14161c'], shoes: ['tall_boots', '#14161c'] }, acc: { back: ['cape', '#5c1418'], neck: ['chain', '#d9b04a'] } },
  { id: 'barbaro', label: 'Bárbaro', era: 'medieval', clothes: { top: ['none'], armor: ['harness', '#3a2418'], shoulders: ['fur_mantle', '#7a5233'], bottom: ['trousers_med', '#5a3a22'], shoes: ['med_boots', '#5a3a22'], gloves: ['bracers', '#3a2418'] } },
  { id: 'monge', label: 'Monge', era: 'medieval', clothes: { top: ['monk', '#5a3a22'], bottom: ['none'], shoes: ['sandals', '#7a5233'] } },
  { id: 'samurai', label: 'Quimono', era: 'todos', clothes: { top: ['kimono', '#14161c', '#8e1d22'], bottom: ['none'], shoes: ['sandals', '#3a2418'] } },
  { id: 'sobrevivente', label: 'Sobrevivente', era: 'moderno', clothes: { top: ['flannel', '#8e1d22', '#1e1f24'], outer: ['none'], armor: ['none'], bottom: ['cargo', '#3c4a3a'], shoes: ['boots', '#2a1d16'] }, acc: { back: ['backpack', '#3c4a3a'] } },
  // ---- Japão feudal
  { id: 'samurai_armadura', label: 'Samurai de armadura', era: 'feudal', clothes: { top: ['kosode', '#1f2c4a'], outer: ['none'], armor: ['do', '#1a1416', '#8e1d22'], shoulders: ['sode', '#1a1416', '#8e1d22'], bottom: ['hakama', '#14161c'], shoes: ['suneate', '#1a1416'], gloves: ['kote', '#1a1416'] }, acc: { hat: ['kabuto', '#1a1416'], mask: ['menpo', '#1a1416'], back: ['sashimono', '#e0a32e'] }, weapons: [['katana', 'hip'], ['wakizashi', 'hip']], hair: { style: 'chonmage' } },
  { id: 'samurai_daimyo', label: 'Daimyō (senhor samurai)', era: 'feudal', clothes: { top: ['kosode_silk', '#5c1418', '#e0a32e'], outer: ['jinbaori', '#14161c', '#e0a32e'], armor: ['do', '#8e1d22', '#e0a32e'], shoulders: ['sode', '#8e1d22', '#e0a32e'], bottom: ['hakama', '#3a2a5a'], shoes: ['suneate', '#14161c'], gloves: ['kote', '#14161c'] }, acc: { hat: ['kabuto', '#14161c'] }, weapons: [['katana', 'hip'], ['wakizashi', 'hip']], hair: { style: 'chonmage' } },
  { id: 'ronin', label: 'Ronin', era: 'feudal', clothes: { top: ['kosode', '#5a4a3a'], outer: ['haori', '#2e3038', '#e2d6bc'], armor: ['none'], shoulders: ['none'], bottom: ['hakama', '#3a3d44'], shoes: ['waraji', '#f1efe9'], gloves: ['none'] }, acc: { hat: ['jingasa', '#c8a868'] }, weapons: [['katana', 'hip']], hair: { style: 'samurai_long' } },
  { id: 'oni_guerreiro', label: 'Guerreiro oni', era: 'feudal', clothes: { top: ['kosode', '#14161c'], armor: ['haramaki', '#5c1418', '#e0a32e'], shoulders: ['sode', '#5c1418', '#e0a32e'], bottom: ['hakama', '#14161c'], shoes: ['suneate', '#14161c'], gloves: ['kote', '#14161c'] }, acc: { mask: ['oni', '#b3121b'], hat: ['hachimaki', '#f1efe9'] }, weapons: [['kanabo', 'hand']] },
  { id: 'ninja', label: 'Ninja (shinobi)', era: 'feudal', clothes: { top: ['shinobi', '#14161c'], outer: ['none'], armor: ['none'], bottom: ['tattsuke', '#14161c'], shoes: ['jika_tabi', '#14161c'], gloves: ['wraps', '#2e3038'] }, acc: { mask: ['ninja', '#14161c'], hat: ['hood', '#14161c'] }, weapons: [['katana', 'back'], ['tanto', 'hip']] },
  { id: 'onna_musha', label: 'Onna-musha (guerreira)', era: 'feudal', clothes: { top: ['kosode_silk', '#f1efe9', '#8e1d22'], armor: ['haramaki', '#1a1416', '#8e1d22'], bottom: ['hakama', '#8e1d22'], shoes: ['waraji', '#f1efe9'], gloves: ['kote', '#1a1416'] }, acc: { hat: ['hachimaki', '#f1efe9'] }, weapons: [['naginata', 'hand']] },
  { id: 'kimono_nobre', label: 'Nobre de quimono', era: 'feudal', clothes: { top: ['kimono', '#3a2a5a', '#e7d36a'], outer: ['none'], bottom: ['none'], shoes: ['geta', '#8e1d22'] }, acc: { hat: ['none'] } },
  // V7 (V2): conjuntos novos — yukata (verão, feudal), gueixa (chaya, só mulheres) e uniformes de escola (Tóquio)
  { id: 'yukata_verao', label: 'Yukata de verão', era: 'feudal', clothes: { top: ['yukata', '#2d5f8e', '#e7d36a'], outer: ['none'], bottom: ['none'], shoes: ['geta', '#8e1d22'] } },
  { id: 'gueixa', label: 'Gueixa (chaya)', era: 'feudal', clothes: { top: ['kimono', '#f4f1ea', '#8e1d22'], outer: ['none'], bottom: ['none'], shoes: ['geta', '#14161c'] } },
  { id: 'estudante_marinheiro', label: 'Estudante (marinheiro)', era: 'escola', clothes: { top: ['seifuku', '#1f2c4a', '#f1efe9'], outer: ['none'], bottom: ['school_skirt', '#1f2c4a'], shoes: ['sneakers', '#f1efe9'] } },
  { id: 'estudante_gakuran', label: 'Estudante (gakuran)', era: 'escola', clothes: { top: ['shirt', '#f4f1ea'], outer: ['gakuran', '#1f2c4a', '#e0a32e'], bottom: ['pants', '#1f2c4a'], shoes: ['sneakers', '#14161c'] } },
  { id: 'kitsune', label: 'Mascarado kitsune', era: 'feudal', clothes: { top: ['kosode', '#f1efe9'], outer: ['haori', '#8e1d22', '#f1efe9'], bottom: ['hakama', '#14161c'], shoes: ['geta', '#14161c'] }, acc: { mask: ['kitsune', '#f1efe9'] }, weapons: [['wakizashi', 'hip']] },
  // ---- Cyberpunk
  { id: 'netrunner', label: 'Netrunner', era: 'cyberpunk', clothes: { top: ['bodysuit_neon', '#14161c', '#3fe0ff'], outer: ['none'], armor: ['none'], bottom: ['leggings_neon', '#14161c', '#3fe0ff'], shoes: ['sneakers_neon', '#2e3038', '#3fe0ff'], gloves: ['cyber_gloves', '#14161c', '#3fe0ff'] }, acc: { glasses: ['cyber_visor', '#3fe0ff'], implant: ['face_lines', '#3fe0ff'], ears: ['headphones', '#14161c'] } },
  { id: 'samurai_rua', label: 'Samurai de rua', era: 'cyberpunk', clothes: { top: ['tank', '#14161c'], outer: ['jacket_neon', '#1a1416', '#ff2bd6'], armor: ['none'], bottom: ['pants_tech', '#14161c', '#ff2bd6'], shoes: ['boots_platform', '#14161c', '#ff2bd6'] }, acc: { implant: ['cyber_eye', '#ff2bd6'], cyberarm: ['right', '#a7adb6'] }, weapons: [['mono_katana', 'hip']] },
  { id: 'corpo', label: 'Executivo corporativo', era: 'cyberpunk', clothes: { top: ['shirt', '#14161c'], outer: ['trench_cyber', '#14161c', '#3fe0ff'], bottom: ['pants', '#14161c'], shoes: ['dress_shoes', '#14161c'] }, acc: { glasses: ['hud_monocle', '#3fe0ff'], implant: ['neck_port', '#3fe0ff'] } },
  { id: 'punk_neon', label: 'Punk neon', era: 'cyberpunk', clothes: { top: ['mesh_top', '#14161c'], outer: ['jacket_neon', '#14161c', '#39ff14'], armor: ['none'], bottom: ['jeans_ripped', '#14161c'], shoes: ['boots_platform', '#14161c', '#39ff14'] }, acc: { mask: ['respirator', '#2e3038'], ears: ['piercings', '#d4d8de'], implant: ['jaw_plate', '#39ff14'] }, hair: { style: 'mohawk', color: '#39ff14', neon: true } },
  { id: 'mercenario_cyber', label: 'Mercenário cyber', era: 'cyberpunk', clothes: { top: ['longsleeve', '#2e3038'], outer: ['hoodie_tech', '#2e3038', '#ff3b30'], armor: ['cyber_vest', '#3a3d44', '#ff3b30'], shoulders: ['cyber_pads', '#3a3d44', '#ff3b30'], bottom: ['pants_tech', '#14161c', '#ff3b30'], shoes: ['combat_boots', '#14161c'] }, acc: { mask: ['respirator', '#2e3038'], cyberarm: ['left', '#6d737c'], implant: ['spine', '#ff3b30'] }, weapons: [['smg', 'back']] },
  { id: 'idol_holo', label: 'Ídolo holográfico', era: 'cyberpunk', clothes: { top: ['crop_neon', '#2e3038', '#ff2bd6'], outer: ['bomber_holo', '#7a6ab8'], bottom: ['skirt_mini', '#14161c'], shoes: ['boots_platform', '#f1efe9', '#3fe0ff'] }, acc: { glasses: ['cyber_visor', '#ff2bd6'], ears: ['headphones', '#f1efe9'] }, hair: { style: 'twinbuns', color: '#ff2bd6', neon: true } },
  // V7 (46): conjuntos novos (terno de 3 peças, sobretudo, casual de camurça, vestidos, assassino)
  { id: 'terno_3pecas', label: 'Terno de três peças', era: 'moderno', clothes: { top: ['shirt', '#eef2f6'], armor: ['waistcoat', '#4e4740'], outer: ['blazer', '#4e4740'], bottom: ['pants', '#4e4740'], shoes: ['dress_shoes', '#3a2418'] } },
  { id: 'sobretudo', label: 'Sobretudo e cachecol', era: 'moderno', clothes: { top: ['shirt', '#3a2a5a'], outer: ['overcoat', '#1e1f24'], bottom: ['pants', '#14161c'], shoes: ['dress_shoes', '#14161c'] }, acc: { neck: ['scarf', '#1d3a5f'] } },
  // V7 (C2, item 46): conjuntos com estampa e ternos de cores diferentes (cada um com cor própria)
  { id: 'xadrez_social', label: 'Xadrez social', era: 'moderno', clothes: { top: ['shirt_check', '#2d5f8e', '#f1efe9'], outer: ['none'], bottom: ['pants_check', '#3a3d44', '#8e1d22'], shoes: ['oxford_brown', '#7a5233'] } },
  { id: 'listrado', label: 'Listrado e jeans claro', era: 'moderno', clothes: { top: ['shirt_stripe', '#f1efe9', '#2d5f8e'], outer: ['none'], bottom: ['jeans_light', '#8fb4d9'], shoes: ['sneakers', '#f1efe9'] } },
  { id: 'bolinhas', label: 'Bolinhas e tênis', era: 'moderno', clothes: { top: ['tshirt_dots', '#e0a32e', '#8e1d22'], outer: ['none'], bottom: ['jeans', '#2d4f8a'], shoes: ['high_tops', '#8e1d22'] } },
  { id: 'florido', label: 'Florido de verão', era: 'moderno', clothes: { top: ['blouse_floral', '#f4f1ea', '#c0352d'], outer: ['none'], bottom: ['skirt_floral', '#f4f1ea', '#2d5f8e'], shoes: ['sandals', '#a07850'] } },
  { id: 'tweed_outono', label: 'Tweed de outono', era: 'moderno', clothes: { top: ['sweater_tweed', '#8a7a62', '#c8b08a'], bottom: ['pants', '#3a3d44'], shoes: ['boots', '#3a2418'] } },
  { id: 'camuflado', label: 'Camuflado', era: 'moderno', clothes: { top: ['tshirt_camo', '#55743a', '#7b8a4a'], outer: ['none'], bottom: ['cargo', '#55743a'], shoes: ['combat_boots', '#2a1d16'] }, acc: { hat: ['cap', '#55743a'] } },
  { id: 'tie_dye', label: 'Tie-dye', era: 'moderno', clothes: { top: ['tshirt_tiedye', '#f1efe9', '#ff2bd6'], outer: ['none'], bottom: ['jeans_light', '#8fb4d9'], shoes: ['high_tops', '#f1efe9'] } },
  { id: 'terno_xadrez', label: 'Terno xadrez', era: 'moderno', clothes: { top: ['shirt', '#f4f1ea'], outer: ['suit_check', '#6b5a48', '#c8b08a'], bottom: ['pants', '#6b5a48'], shoes: ['oxford_brown', '#7a5233'] } },
  { id: 'terno_risca_giz', label: 'Terno de risca de giz', era: 'moderno', clothes: { top: ['shirt', '#f1efe9'], outer: ['suit_chalk', '#3a4a66', '#c8ccd6'], bottom: ['pants', '#3a4a66'], shoes: ['dress_shoes', '#14161c'] } },
  { id: 'terno_cinza', label: 'Terno cinza', era: 'moderno', clothes: { top: ['shirt', '#f1efe9'], outer: ['suit_grey', '#6a6f7a', '#2d5f8e'], bottom: ['pants', '#6a6f7a'], shoes: ['dress_shoes', '#14161c'] } },
  { id: 'terno_marrom', label: 'Terno marrom', era: 'moderno', clothes: { top: ['shirt', '#f4f1ea'], outer: ['suit_brown', '#7a5233', '#e8e2d6'], bottom: ['pants', '#7a5233'], shoes: ['loafers', '#5a3a22'] } },
  { id: 'terno_bordo', label: 'Terno bordô', era: 'moderno', clothes: { top: ['shirt', '#f1efe9'], outer: ['suit_burgundy', '#5c1418', '#e0a32e'], bottom: ['pants', '#14161c'], shoes: ['dress_shoes', '#14161c'] } },
  { id: 'terno_creme', label: 'Terno de linho creme', era: 'moderno', clothes: { top: ['shirt', '#f1efe9'], outer: ['suit_cream', '#e6dcc4'], bottom: ['pants', '#e6dcc4'], shoes: ['loafers', '#7a5233'] } },
  { id: 'universitario', label: 'Universitário', era: 'moderno', clothes: { top: ['tshirt', '#f1efe9'], outer: ['varsity', '#1d3a5f', '#e0a32e'], bottom: ['jeans', '#2d4f8a'], shoes: ['high_tops', '#f1efe9'] } },
  { id: 'escocesa', label: 'Escocesa', era: 'moderno', clothes: { top: ['shirt', '#f1efe9'], outer: ['jacket_check', '#3a5a2a', '#c8b08a'], bottom: ['jeans', '#2d4f8a'], shoes: ['chelsea', '#2a1d16'] } },
  { id: 'camurca', label: 'Henley e jaqueta de camurça', era: 'moderno', clothes: { top: ['henley', '#c8b08a'], outer: ['jacket_suede', '#8a5a36'], bottom: ['jeans', '#2d4f8a'], shoes: ['boots', '#3a2418'] } },
  { id: 'vestido_leve', label: 'Vestido leve', era: 'moderno', clothes: { top: ['dress_sun', '#e7d36a'], outer: ['none'], bottom: ['none'], shoes: ['sandals', '#a07850'] } },
  { id: 'social_fem', label: 'Vestido social', era: 'moderno', clothes: { top: ['dress_office', '#1f2c4a'], outer: ['none'], bottom: ['none'], shoes: ['heels', '#14161c'] }, acc: { neck: ['pearls', '#f1efe9'] } },
  { id: 'assassino', label: 'Assassino (capuz com bico)', era: 'medieval', clothes: { top: ['tunic', '#ece8de'], outer: ['frock', '#ece8de', '#8e1d22'], bottom: ['trousers_med', '#4a4f55'], shoes: ['med_boots', '#3a2418'], gloves: ['bracers', '#5a3a22'] }, acc: { hat: ['hood_beak', '#ece8de'], belt: ['sash', '#8e1d22'] }, weapons: [['sword', 'hip']] },
];

// ---------------------------------------------------------------- cabelos
// p: { vol (volume), line ('normal'|'high'|'low'|'receding'|'bald'), fringe, sides, back (comprimentos),
//      extra, tex ('straight'|'wavy'|'curly'|'coily'|'locs'), part ('center'|'side'|'none') }
const HS = (id, label, p, o = {}) => ({ id, label, p: { vol: 0.06, line: 'normal', fringe: 'none', sides: 'none', back: 'none', extra: null, tex: 'straight', part: 'none', ...p }, ...o });
export const HAIRSTYLES = [
  HS('bald', 'Careca', { line: 'bald', vol: 0 }, { len: 0 }),
  HS('shaved', 'Raspado (máquina zero)', { extra: 'buzz', vol: 0.006 }, { len: 0 }),
  HS('buzz', 'Máquina (militar)', { extra: 'buzz', vol: 0.016 }, { len: 0 }),
  HS('crew', 'Curto social', { vol: 0.035, fringe: 'short', part: 'side' }, { len: 1 }),
  HS('messy', 'Curto bagunçado', { vol: 0.06, fringe: 'messy', tex: 'wavy' }, { len: 1 }),
  HS('sidepart', 'Repartido de lado', { vol: 0.05, fringe: 'side', part: 'side' }, { len: 1 }),
  HS('slick', 'Penteado para trás', { vol: 0.045, fringe: 'slick', line: 'high' }, { len: 1 }),
  HS('undercut', 'Undercut', { vol: 0.07, fringe: 'swoop', extra: 'undercut' }, { len: 1 }),
  HS('spiky', 'Espetado', { vol: 0.06, fringe: 'spiky', extra: 'spikes' }, { len: 1 }),
  HS('mohawk', 'Moicano', { vol: 0.01, extra: 'mohawk' }, { len: 1 }),
  HS('fauxhawk', 'Topete', { vol: 0.05, fringe: 'swoop', extra: 'quiff' }, { len: 1 }),
  HS('curly_short', 'Cacheado curto', { vol: 0.09, fringe: 'curls', tex: 'curly' }, { len: 1 }),
  HS('afro', 'Black power', { vol: 0.3, tex: 'coily', extra: 'afro', line: 'low' }, { len: 2 }),
  HS('afro_puff', 'Afro puff (coque)', { vol: 0.02, tex: 'coily', extra: 'puff', fringe: 'none', line: 'normal' }, { len: 2 }),
  HS('cornrows', 'Trancinhas nagô', { vol: 0.012, extra: 'cornrows' }, { len: 1 }),
  HS('pixie', 'Pixie', { vol: 0.05, fringe: 'side_long', part: 'side' }, { len: 1 }),
  HS('mullet', 'Mullet', { vol: 0.06, fringe: 'messy', back: 'shoulder', tex: 'wavy' }, { len: 2 }),
  HS('bob', 'Chanel', { vol: 0.07, fringe: 'straight', sides: 'chin', back: 'chin' }, { len: 2 }),
  HS('bob_side', 'Chanel repartido', { vol: 0.07, fringe: 'side', sides: 'jaw', back: 'jaw', part: 'side' }, { len: 2 }),
  HS('shoulder', 'Na altura dos ombros', { vol: 0.07, fringe: 'curtain', sides: 'shoulder', back: 'shoulder', part: 'center' }, { len: 2 }),
  HS('long', 'Longo liso', { vol: 0.06, fringe: 'curtain', sides: 'chest', back: 'midback', part: 'center' }, { len: 3 }),
  HS('long_bangs', 'Longo com franja', { vol: 0.07, fringe: 'straight', sides: 'chest', back: 'midback' }, { len: 3 }),
  HS('long_wavy', 'Longo ondulado', { vol: 0.1, fringe: 'curtain', sides: 'chest', back: 'midback', tex: 'wavy', part: 'side' }, { len: 3 }),
  HS('long_curly', 'Longo cacheado', { vol: 0.16, fringe: 'curls', sides: 'chest', back: 'midback', tex: 'curly' }, { len: 3 }),
  HS('very_long', 'Muito longo', { vol: 0.06, fringe: 'curtain', sides: 'waist', back: 'waist', part: 'center' }, { len: 4 }),
  // V7 (W2i, 38): cabelos de balada (mesmos campos de pintura dos outros cabelos)
  HS('club_spiky', 'Espetado de balada', { vol: 0.09, fringe: 'spiky', extra: 'spikes' }, { len: 1 }),
  HS('club_curtain', 'Cortina de balada', { vol: 0.08, fringe: 'curtain', sides: 'jaw', back: 'jaw', part: 'center' }, { len: 2 }),
  HS('club_wolf', 'Wolf cut', { vol: 0.09, fringe: 'swoop', back: 'shoulder', tex: 'wavy', extra: 'undercut' }, { len: 2 }),
  HS('emo','Franja no olho', { vol: 0.07, fringe: 'eye', sides: 'jaw', back: 'neck', part: 'side' }, { len: 2 }),
  HS('ponytail', 'Rabo de cavalo', { vol: 0.04, fringe: 'none', line: 'high', extra: 'ponytail' }, { len: 3 }),
  HS('ponytail_bangs', 'Rabo de cavalo com franja', { vol: 0.04, fringe: 'curtain', extra: 'ponytail' }, { len: 3 }),
  HS('high_ponytail', 'Rabo alto', { vol: 0.04, fringe: 'none', line: 'high', extra: 'highpony' }, { len: 3 }),
  HS('bun', 'Coque', { vol: 0.04, fringe: 'none', extra: 'bun' }, { len: 2 }),
  HS('topknot', 'Coque samurai', { vol: 0.035, fringe: 'slick', line: 'high', extra: 'topknot' }, { len: 2 }),
  HS('manbun', 'Coque masculino', { vol: 0.04, fringe: 'messy', extra: 'manbun', tex: 'wavy' }, { len: 2 }),
  HS('twinbuns', 'Dois coques', { vol: 0.04, fringe: 'straight', extra: 'twinbuns' }, { len: 2 }),
  HS('pigtails', 'Maria-chiquinha', { vol: 0.04, fringe: 'straight', extra: 'pigtails', part: 'center' }, { len: 3 }),
  HS('braid', 'Trança única', { vol: 0.04, fringe: 'curtain', extra: 'braid', part: 'center' }, { len: 3 }),
  HS('twinbraids', 'Duas tranças', { vol: 0.04, fringe: 'none', extra: 'twinbraids', part: 'center' }, { len: 3 }),
  HS('boxbraids', 'Box braids', { vol: 0.05, fringe: 'none', extra: 'boxbraids', tex: 'braided', sides: 'chest', back: 'midback' }, { len: 3 }),
  HS('dreads_short', 'Dreadlocks curtos', { vol: 0.07, extra: 'dreads', tex: 'locs', sides: 'chin', back: 'neck' }, { len: 2 }),
  HS('dreads', 'Dreadlocks longos', { vol: 0.08, extra: 'dreads', tex: 'locs', sides: 'chest', back: 'midback' }, { len: 3 }),
  HS('dreads_tied', 'Dreadlocks presos', { vol: 0.07, extra: 'dreads_tied', tex: 'locs', line: 'high' }, { len: 3 }),
  HS('hime', 'Corte hime', { vol: 0.06, fringe: 'straight', sides: 'chin', back: 'midback' }, { len: 3 }),
  HS('chonmage', 'Chonmage (samurai)', { vol: 0.03, fringe: 'slick', line: 'receding', extra: 'topknot' }, { len: 2, era: 'feudal' }),
  HS('samurai_long', 'Longo preso (ronin)', { vol: 0.05, fringe: 'curtain', line: 'high', extra: 'ponytail', sides: 'jaw', part: 'center' }, { len: 3, era: 'feudal' }),
  HS('cyber_undercut', 'Undercut com franja longa', { vol: 0.07, fringe: 'side_long', extra: 'undercut', part: 'side' }, { len: 2 }),
  // V7 (46): mais cortes (masculinos e femininos, calvície, médios) — combináveis com cor, mechas e barba
  HS('textured', 'Curto texturizado', { vol: 0.07, fringe: 'messy', part: 'none' }, { len: 1 }),
  HS('side_swept', 'Médio liso com franja de lado', { vol: 0.07, fringe: 'side_long', sides: 'ear', back: 'neck', part: 'side' }, { len: 2 }),
  HS('medium_wavy', 'Médio ondulado (bagunçado)', { vol: 0.09, fringe: 'messy', sides: 'ear', back: 'neck', tex: 'wavy', part: 'side' }, { len: 2 }),
  HS('curly_medium', 'Cacheado médio (volume no alto)', { vol: 0.13, fringe: 'curls', sides: 'ear', back: 'neck', tex: 'curly' }, { len: 2 }),
  HS('pompadour', 'Topete penteado (pompadour)', { vol: 0.045, fringe: 'swoop', extra: 'quiff', line: 'high', part: 'side' }, { len: 1 }),
  HS('receding_short', 'Curto com entradas', { vol: 0.035, line: 'receding', fringe: 'none', part: 'side' }, { len: 1 }),
  HS('balding', 'Calvície (coroa careca)', { vol: 0.03, line: 'receding', extra: 'horseshoe' }, { len: 1 }),
  HS('afro_short', 'Afro curto', { vol: 0.13, tex: 'coily', fringe: 'curls', line: 'normal' }, { len: 1 }),
  HS('ponytail_low', 'Preso baixo (rabinho)', { vol: 0.045, fringe: 'side', extra: 'ponytail', part: 'side', sides: 'ear' }, { len: 2 }),
  HS('half_up', 'Longo meio preso', { vol: 0.07, fringe: 'curtain', sides: 'chest', back: 'midback', extra: 'bun', part: 'center' }, { len: 3 }),
  HS('long_layered', 'Longo repicado de lado', { vol: 0.09, fringe: 'side_long', sides: 'chest', back: 'midback', tex: 'wavy', part: 'side' }, { len: 3 }),
  HS('bob_wavy', 'Chanel ondulado', { vol: 0.1, fringe: 'side', sides: 'chin', back: 'chin', tex: 'wavy', part: 'side' }, { len: 2 }),
  HS('wolf', 'Repicado (wolf cut)', { vol: 0.09, fringe: 'messy', sides: 'jaw', back: 'shoulder', tex: 'wavy' }, { len: 2 }),
  HS('bun_messy', 'Coque bagunçado', { vol: 0.05, fringe: 'curtain', extra: 'bun', tex: 'wavy', part: 'center' }, { len: 2 }),
  HS('curtain_short', 'Curto repartido no meio', { vol: 0.06, fringe: 'curtain', sides: 'ear', part: 'center' }, { len: 1 }),
  // V7 (C1): coque baixo na nuca, corte infantil (tigela) e trança lateral (sem era: entram no sorteio comum)
  HS('low_bun', 'Coque baixo na nuca', { vol: 0.04, fringe: 'side', extra: 'lowbun', part: 'side', sides: 'ear' }, { len: 2 }),
  HS('kid_bowl', 'Infantil (tigela)', { vol: 0.05, fringe: 'straight', sides: 'ear', back: 'neck', part: 'none' }, { len: 1 }),
  HS('side_braid', 'Trança lateral', { vol: 0.05, fringe: 'side', extra: 'sidebraid', part: 'side' }, { len: 2 }),
];
export const hairById = id => HAIRSTYLES.find(h => h.id === id) || HAIRSTYLES[3];

// ---------------------------------------------------------------- acessórios
const A = (slot, id, label, o = {}) => ({ slot, id, label, color: '#1e1f24', era: 'todos', ...o });
export const ACCESSORIES = [
  A('hat', 'none', 'Nenhum'),
  A('hat', 'cap', 'Boné', { color: '#8e1d22', era: 'moderno' }), A('hat', 'cap_back', 'Boné para trás', { color: '#14161c', era: 'moderno' }),
  A('hat', 'beanie', 'Gorro', { color: '#474b55', era: 'moderno' }), A('hat', 'fedora', 'Chapéu fedora', { color: '#3a2a22' }),
  A('hat', 'cowboy', 'Chapéu de cowboy', { color: '#7a5233' }), A('hat', 'tophat', 'Cartola', { color: '#14161c' }),
  A('hat', 'beret', 'Boina', { color: '#8e1d22' }), A('hat', 'bucket', 'Chapéu bucket', { color: '#c8b08a', era: 'moderno' }),
  A('hat', 'straw', 'Chapéu de palha', { color: '#d9b878' }), A('hat', 'police_cap', 'Quepe', { color: '#1d3a5f', era: 'moderno' }),
  A('hat', 'wizard', 'Chapéu de mago', { color: '#3a2a5a', era: 'fantasia' }), A('hat', 'witch', 'Chapéu de bruxa', { color: '#14161c', era: 'fantasia' }),
  A('hat', 'hood', 'Capuz', { color: '#2e3038' }), A('hat', 'bandana', 'Bandana na cabeça', { color: '#8e1d22' }),
  A('hat', 'headband', 'Faixa de cabeça', { color: '#c0352d' }), A('hat', 'helmet_knight', 'Elmo de cavaleiro', { color: '#a7adb6', era: 'medieval' }),
  A('hat', 'helmet_open', 'Elmo aberto', { color: '#a7adb6', era: 'medieval' }), A('hat', 'helmet_viking', 'Elmo com chifres', { color: '#8e959e', era: 'medieval' }),
  A('hat', 'helmet_tactical', 'Capacete tático', { color: '#3c4a3a', era: 'moderno' }), A('hat', 'crown', 'Coroa', { color: '#d9b04a' }),
  A('hat', 'tiara', 'Tiara', { color: '#d4d8de' }), A('hat', 'hijab', 'Hijab', { color: '#1f2c4a' }), A('hat', 'turban', 'Turbante', { color: '#e0a32e' }),
  A('hat', 'hood_beak', 'Capuz com bico (assassino)', { color: '#ece8de' }), // V7 (46)
  A('hat', 'war_helmet', 'Capacete de viseira (guerra)', { color: '#5b6470', era: 'guerra' }), A('hat', 'war_helmet_officer', 'Capacete de oficial (guerra)', { color: '#2e3626', era: 'guerra' }), // V7 (45): paint/war.js
  A('hat', 'panama', 'Chapéu panamá', { color: '#e8dcc0', era: 'todos' }), A('hat', 'touca', 'Touca de lã', { color: '#8e1d22', era: 'moderno' }), // V7 (C2b)
  A('hat', 'led_headband', 'Faixa de LED (balada)', { color: '#ff2fb0', era: 'moderno' }), // V7 (W2i, 38): pintada em paint/club.js
  A('hat', 'chef_hat','Gorro de cozinheiro (toque)', { color: '#f8f8f6', era: 'moderno' }), A('hat', 'baker_hat', 'Gorro de padeiro', { color: '#f4f1ea', era: 'moderno' }), // V7 (W1d)
  A('glasses', 'none', 'Nenhum'), A('glasses', 'round', 'Redondos', { color: '#2a1a10' }), A('glasses', 'rect', 'Retangulares', { color: '#14161c' }),
  A('glasses', 'cateye', 'Gatinho', { color: '#5c1418' }), A('glasses', 'aviator', 'Aviador (escuros)', { color: '#b8862f' }),
  A('glasses', 'sunglasses', 'Óculos escuros', { color: '#14161c' }), A('glasses', 'monocle', 'Monóculo', { color: '#d9b04a' }),
  A('glasses', 'goggles', 'Óculos de proteção', { color: '#5a3a22' }), A('glasses', 'visor', 'Visor', { color: '#d41c2c', era: 'moderno' }),
  A('mask', 'none', 'Nenhuma'), A('mask', 'bandana', 'Bandana no rosto', { color: '#1e1f24' }), A('mask', 'medical', 'Máscara cirúrgica', { color: '#9ec8e0', era: 'moderno' }),
  A('mask', 'gas', 'Máscara de gás', { color: '#2e3038', era: 'moderno' }), A('mask', 'skull', 'Máscara de caveira', { color: '#e8e2d6' }),
  A('mask', 'plague', 'Médico da peste', { color: '#14161c', era: 'medieval' }), A('mask', 'hockey', 'Máscara de hóquei', { color: '#e8e2d6', era: 'moderno' }),
  A('mask', 'eyepatch_r', 'Tapa-olho (direito)', { color: '#14161c' }), A('mask', 'eyepatch_l', 'Tapa-olho (esquerdo)', { color: '#14161c' }),
  A('mask', 'domino', 'Máscara de baile', { color: '#14161c' }), A('mask', 'ninja', 'Máscara ninja', { color: '#14161c' }),
  A('hat', 'surgical_cap', 'Touca cirúrgica', { color: '#3aa6a0', era: 'moderno' }), A('hat', 'head_bandage', 'Curativo na cabeça', { color: '#f1efe9', era: 'todos' }), // V7 (W2j, 30)
  A('neck', 'stethoscope', 'Estetoscópio', { color: '#2a2e35', era: 'moderno' }), // V7 (W2j, 30)
  A('neck', 'arm_sling', 'Tipoia (braço esquerdo)', { color: '#f1efe9', era: 'todos' }), // W4 (hospital, item 30): paint/health.js
  A('neck', 'none', 'Nenhum'), A('neck', 'pendant', 'Pingente', { color: '#d9b04a' }), A('neck', 'chain', 'Corrente', { color: '#d9b04a' }),
  A('neck', 'amulet', 'Amuleto', { color: '#d9b04a' }), A('neck', 'choker', 'Gargantilha', { color: '#14161c' }), A('neck', 'pearls', 'Colar de pérolas', { color: '#f1efe9' }),
  A('neck', 'dogtags', 'Plaquinhas militares', { color: '#a7adb6', era: 'moderno' }), A('neck', 'cross', 'Crucifixo', { color: '#d4d8de' }),
  A('neck', 'scarf', 'Cachecol', { color: '#8e1d22' }), A('neck', 'bowtie', 'Gravata-borboleta', { color: '#14161c' }), A('neck', 'tie', 'Gravata', { color: '#8e1d22', era: 'moderno' }), A('neck', 'neckerchief', 'Lenço no pescoço', { color: '#c0352d', era: 'moderno' }), // V7 (W1d)
  A('ears', 'none', 'Nenhum'), A('ears', 'studs', 'Brincos pequenos', { color: '#d4d8de' }), A('ears', 'hoops', 'Argolas', { color: '#d9b04a' }),
  A('ears', 'dangles', 'Brincos pendentes', { color: '#d9b04a' }), A('ears', 'piercings', 'Vários piercings', { color: '#d4d8de' }),
  A('back', 'none', 'Nada'), A('back', 'cape', 'Capa', { color: '#5c1418' }), A('back', 'cloak_hood', 'Manto com capuz (abaixado)', { color: '#2e3038' }),
  A('back', 'backpack', 'Mochila', { color: '#3c4a3a' }), A('back', 'quiver', 'Aljava', { color: '#5a3a22', era: 'medieval' }),
  A('back', 'wings', 'Asas', { color: '#f1efe9', era: 'fantasia' }), A('back', 'wings_demon', 'Asas demoníacas', { color: '#2a1416', era: 'fantasia' }),
  A('back', 'wings_fairy', 'Asas de fada', { color: '#bfe8ff', era: 'fantasia' }),
  A('back', 'power_pack', 'Mochila de energia (guerra)', { color: '#2e3440', era: 'guerra' }), // V7 (45): paint/war.js
  A('belt', 'none', 'Nenhum'), A('belt', 'belt', 'Cinto', { color: '#3a2418' }), A('belt', 'utility', 'Cinto de utilidades', { color: '#14161c' }),
  A('belt', 'pouches', 'Bolsas no cinto', { color: '#5a3a22', era: 'medieval' }), A('belt', 'sash', 'Faixa', { color: '#8e1d22' }),
  A('bag', 'none', 'Nenhuma'), A('bag', 'shoulder', 'Bolsa transversal', { color: '#5a3a22', era: 'moderno' }), A('bag', 'messenger', 'Bolsa carteiro', { color: '#14161c', era: 'moderno' }), A('bag', 'fanny', 'Pochete', { color: '#3c4a3a', era: 'moderno' }), // V7 (C2b)
  A('wrist', 'none', 'Nenhum'), A('wrist', 'watch', 'Relógio', { color: '#d4d8de', era: 'moderno' }), A('wrist', 'bracelets', 'Pulseiras', { color: '#d9b04a' }), A('wrist', 'cane', 'Bengala (mão esquerda)', { color: '#3a2418' }), // V7 (46)
  A('wrist', 'arm_cast', 'Gesso no antebraço (esquerdo)', { color: '#f1efe9', era: 'todos' }), A('wrist', 'leg_cast', 'Gesso na perna (esquerda)', { color: '#f1efe9', era: 'todos' }), // W4 (hospital, item 30): paint/health.js
  // Japão feudal
  A('hat', 'kabuto', 'Kabuto (elmo samurai)', { color: '#1a1416', era: 'feudal' }), A('hat', 'jingasa', 'Jingasa (chapéu cônico)', { color: '#c8a868', era: 'feudal' }), A('hat', 'hachimaki', 'Hachimaki (faixa)', { color: '#f1efe9', era: 'feudal' }),
  A('mask', 'oni', 'Máscara oni', { color: '#b3121b', era: 'feudal' }), A('mask', 'menpo', 'Menpō (meia-máscara samurai)', { color: '#1a1416', era: 'feudal' }), A('mask', 'kitsune', 'Máscara kitsune', { color: '#f1efe9', era: 'feudal' }),
  A('back', 'sashimono', 'Sashimono (bandeira nas costas)', { color: '#e0a32e', era: 'feudal' }),
  // Cyberpunk
  A('glasses', 'cyber_visor', 'Visor neon envolvente', { color: '#3fe0ff', era: 'cyberpunk' }), A('glasses', 'hud_monocle', 'Monóculo HUD', { color: '#ff2bd6', era: 'cyberpunk' }),
  A('mask', 'respirator', 'Respirador cyber', { color: '#2e3038', era: 'cyberpunk' }), A('mask', 'led_mask', 'Máscara de LED', { color: '#14161c', era: 'cyberpunk' }),
  A('ears', 'headphones', 'Fones (cyber)', { color: '#14161c', era: 'cyberpunk' }), A('ears', 'antenna', 'Orelha-antena', { color: '#8a8f97', era: 'cyberpunk' }),
  A('implant', 'none', 'Nenhum'), A('implant', 'cam_eye', 'Olho-câmera (lente vermelha)', { color: '#ff3b30', era: 'cyberpunk' }), A('implant', 'android', 'Androide (juntas e placas)', { color: '#3fe0ff', era: 'cyberpunk' }), A('implant', 'face_lines', 'Circuitos no rosto (brilham)', { color: '#3fe0ff', era: 'cyberpunk' }), A('implant', 'cyber_eye', 'Olho cibernético', { color: '#ff3b30', era: 'cyberpunk' }), A('implant', 'led_eyes', 'Olhos de LED (brilham)', { color: '#39ff14', era: 'cyberpunk' }), // V7 (U-gente): olhos luminosos,
  A('implant', 'jaw_plate', 'Placa na mandíbula', { color: '#3fe0ff', era: 'cyberpunk' }), A('implant', 'neck_port', 'Conectores na nuca', { color: '#3fe0ff', era: 'cyberpunk' }), A('implant', 'spine', 'Coluna cibernética (costas)', { color: '#3fe0ff', era: 'cyberpunk' }),
  A('cyberleg', 'none', 'Nenhuma'), A('cyberleg', 'left', 'Perna cibernética (esquerda)', { color: '#8a8f97', era: 'cyberpunk' }), A('cyberleg', 'right', 'Perna cibernética (direita)', { color: '#8a8f97', era: 'cyberpunk' }), A('cyberleg', 'both', 'Duas pernas cibernéticas', { color: '#8a8f97', era: 'cyberpunk' }), A('cyberarm', 'none', 'Nenhum'), A('cyberarm', 'left', 'Braço mecânico (esquerdo)', { color: '#8a8f97', era: 'cyberpunk' }), A('cyberarm', 'right', 'Braço mecânico (direito)', { color: '#8a8f97', era: 'cyberpunk' }), A('cyberarm', 'both', 'Dois braços mecânicos', { color: '#8a8f97', era: 'cyberpunk' }),
];
export const ACC_SLOTS = [['hat', 'Chapéu / capacete'], ['glasses', 'Óculos'], ['mask', 'Máscara'], ['neck', 'Pescoço'], ['ears', 'Orelhas'], ['back', 'Costas'], ['belt', 'Cintura'], ['wrist', 'Pulso'], ['bag', 'Bolsa (transversal, mochila de mão ou pochete)'], ['implant', 'Implante cibernético (a cor é a do brilho)'], ['cyberarm', 'Braço mecânico'], ['cyberleg', 'Perna cibernética']]; // V7 (U-gente)
export const accById = (slot, id) => ACCESSORIES.find(a => a.slot === slot && a.id === id) || null;

// ---------------------------------------------------------------- marcas (cicatrizes, tatuagens…)
export const MARKS = [
  ['scar_eye_r', 'Cicatriz no olho (dir.)'], ['scar_eye_l', 'Cicatriz no olho (esq.)'], ['scar_cheek', 'Cicatriz na bochecha'], ['scar_lip', 'Cicatriz no lábio'],
  ['scar_nose', 'Cicatriz no nariz'], ['scar_forehead', 'Cicatriz na testa'], ['scar_chest', 'Cicatriz no peito'], ['scar_arm', 'Cicatriz no braço'], ['stitches', 'Pontos (sutura) no rosto'],
  ['burn', 'Queimadura'], ['tat_face', 'Tatuagem no rosto'], ['tat_neck', 'Tatuagem no pescoço'], ['tat_sleeve_r', 'Braço tatuado (dir.)'], ['tat_sleeve_l', 'Braço tatuado (esq.)'],
  ['tat_chest', 'Tatuagem no peito'], ['tat_hands', 'Mãos tatuadas'], ['sigil', 'Sigilo paranormal (brilha)'], ['mole', 'Pinta'], ['bags', 'Olheiras'], ['vitiligo', 'Vitiligo'],
  ['wrinkles', 'Rugas (expressão marcada)'], ['cleft', 'Queixo furado'], ['dimples', 'Covinhas'], // V7 (46)
  ['circuit_neck', 'Circuitos brilhantes no pescoço'], ['tat_neon', 'Tatuagem neon (peito)'], ['circuit_temple', 'Circuitos nas têmporas (brilham)'], ['circuit_skin', 'Circuitos na pele do rosto (brilham)'], // V7 (U-gente)
];

// ---------------------------------------------------------------- armas desenhadas no boneco
export const WEAPONS = [
  ['none', 'Nenhuma'], ['sword', 'Espada'], ['katana', 'Katana'], ['greatsword', 'Montante'], ['dagger', 'Adaga'], ['knife', 'Faca'], ['machete', 'Facão'], ['axe', 'Machado'],
  ['hammer', 'Martelo'], ['mace', 'Maça'], ['spear', 'Lança'], ['staff', 'Cajado'], ['wand', 'Varinha'], ['bow', 'Arco'], ['crossbow', 'Besta'], ['bat', 'Taco'],
  ['pistol', 'Pistola'], ['revolver', 'Revólver'], ['smg', 'Submetralhadora'], ['rifle', 'Fuzil'], ['shotgun', 'Escopeta'], ['shield', 'Escudo'],
  ['wakizashi', 'Wakizashi'], ['tanto', 'Tantō'], ['naginata', 'Naginata'], ['yumi', 'Yumi (arco longo)'], ['kanabo', 'Kanabō (clava oni)'], ['mono_katana', 'Katana monomolecular (neon)'],
  // V5 (pedido 64): armas do Livro do Jogador de D&D
  ['shortsword', 'Espada curta'], ['scimitar', 'Cimitarra'], ['rapier', 'Rapieira'], ['sickle', 'Foice curta'], ['handaxe', 'Machadinha'], ['greataxe', 'Machado grande'],
  ['warpick', 'Picareta de guerra'], ['club', 'Clava'], ['greatclub', 'Clava grande'], ['lighthammer', 'Martelo leve'], ['maul', 'Malho'], ['flail', 'Mangual'], ['morningstar', 'Maça estrela'],
  ['quarterstaff', 'Bordão'], ['javelin', 'Azagaia'], ['trident', 'Tridente'], ['halberd', 'Alabarda'], ['glaive', 'Glaive'], ['pike', 'Lança longa (pique)'], ['lance', 'Lança de montaria'],
  ['whip', 'Chicote'], ['sling', 'Funda'], ['dart', 'Dardo'], ['blowgun', 'Zarabatana'], ['net', 'Rede'], ['shortbow', 'Arco curto'], ['longbow', 'Arco longo'],
  ['handcrossbow', 'Besta de mão'], ['heavycrossbow', 'Besta pesada'], ['shield_round', 'Escudo redondo'], ['shield_heater', 'Escudo heráldico'], ['shield_tower', 'Escudo torre'],
  // V7 (45): armas de guerra futurista genérica (gear.js/weaponShape desenha; kinds gun/blade para as poses existentes)
  ['plasma_rifle', 'Fuzil de plasma'], ['power_sword', 'Espada de energia'], ['grenade_launcher', 'Lança-granadas'],
  // V8 W2 (H): mais armas genéricas (paint/war.js desenha os tipos 'gun'; a lança de energia usa a haste 'pole')
  ['fuzil_projeteis', 'Fuzil de projéteis explosivos'], ['plasma_pesado', 'Canhão de plasma pesado'], ['lanca_chamas', 'Lança-chamas'], ['rifle_longo', 'Rifle de longo alcance'], ['lanca_energia', 'Lança de energia'],
];
export const WEAPON_INFO = {
  sword: { len: 0.55, kind: 'blade', mount: 'hip' }, katana: { len: 0.57, kind: 'blade', mount: 'hip' }, greatsword: { len: 0.78, kind: 'blade', mount: 'back' },
  dagger: { len: 0.2, kind: 'blade', mount: 'hip' }, knife: { len: 0.16, kind: 'blade', mount: 'hip' }, machete: { len: 0.32, kind: 'blade', mount: 'hip' },
  axe: { len: 0.42, kind: 'axe', mount: 'back' }, hammer: { len: 0.45, kind: 'blunt', mount: 'back' }, mace: { len: 0.36, kind: 'blunt', mount: 'hip' },
  spear: { len: 0.92, kind: 'pole', mount: 'back' }, staff: { len: 0.88, kind: 'pole', mount: 'back' }, wand: { len: 0.18, kind: 'wand', mount: 'hip' },
  bow: { len: 0.7, kind: 'bow', mount: 'back' }, crossbow: { len: 0.4, kind: 'gun', mount: 'back' }, bat: { len: 0.45, kind: 'blunt', mount: 'back' },
  pistol: { len: 0.11, kind: 'gun', mount: 'holster' }, revolver: { len: 0.14, kind: 'gun', mount: 'holster' }, smg: { len: 0.3, kind: 'gun', mount: 'back' },
  rifle: { len: 0.5, kind: 'gun', mount: 'back' }, shotgun: { len: 0.5, kind: 'gun', mount: 'back' }, shield: { len: 0.32, kind: 'shield', mount: 'back' },
  wakizashi: { len: 0.4, kind: 'blade', mount: 'hip' }, tanto: { len: 0.2, kind: 'blade', mount: 'hip' }, naginata: { len: 0.95, kind: 'pole', mount: 'back' },
  yumi: { len: 1.05, kind: 'bow', mount: 'back' }, kanabo: { len: 0.7, kind: 'blunt', mount: 'back' }, mono_katana: { len: 0.57, kind: 'blade', mount: 'hip' },
  shortsword: { len: 0.4, kind: 'blade', mount: 'hip' }, scimitar: { len: 0.5, kind: 'blade', mount: 'hip' }, rapier: { len: 0.6, kind: 'blade', mount: 'hip' }, sickle: { len: 0.28, kind: 'blade', mount: 'hip' },
  handaxe: { len: 0.3, kind: 'axe', mount: 'hip' }, greataxe: { len: 0.78, kind: 'axe', mount: 'back' }, warpick: { len: 0.45, kind: 'axe', mount: 'hip' },
  club: { len: 0.42, kind: 'blunt', mount: 'hip' }, greatclub: { len: 0.72, kind: 'blunt', mount: 'back' }, lighthammer: { len: 0.3, kind: 'blunt', mount: 'hip' }, maul: { len: 0.82, kind: 'blunt', mount: 'back' },
  flail: { len: 0.42, kind: 'blunt', mount: 'hip' }, morningstar: { len: 0.5, kind: 'blunt', mount: 'hip' },
  quarterstaff: { len: 0.9, kind: 'pole', mount: 'back' }, javelin: { len: 0.72, kind: 'pole', mount: 'back' }, trident: { len: 0.9, kind: 'pole', mount: 'back' }, halberd: { len: 0.95, kind: 'pole', mount: 'back' },
  glaive: { len: 0.95, kind: 'pole', mount: 'back' }, pike: { len: 1.2, kind: 'pole', mount: 'back' }, lance: { len: 1.2, kind: 'pole', mount: 'back' }, // V7 (46 C3): hastes encurtadas para caber no quadro na pose de ataque
  whip: { len: 0.6, kind: 'whip', mount: 'hip' }, sling: { len: 0.3, kind: 'whip', mount: 'hip' }, dart: { len: 0.14, kind: 'wand', mount: 'hip' }, blowgun: { len: 0.5, kind: 'wand', mount: 'back' }, net: { len: 0.3, kind: 'whip', mount: 'hip' },
  shortbow: { len: 0.55, kind: 'bow', mount: 'back' }, longbow: { len: 0.95, kind: 'bow', mount: 'back' }, handcrossbow: { len: 0.2, kind: 'gun', mount: 'hip' }, heavycrossbow: { len: 0.55, kind: 'gun', mount: 'back' },
  shield_round: { len: 0.3, kind: 'shield', mount: 'back', shape: 'round' }, shield_heater: { len: 0.34, kind: 'shield', mount: 'back', shape: 'heater' }, shield_tower: { len: 0.5, kind: 'shield', mount: 'back', shape: 'tower' },
  plasma_rifle: { len: 0.55, kind: 'gun', mount: 'back' }, power_sword: { len: 0.66, kind: 'blade', mount: 'hip' }, grenade_launcher: { len: 0.6, kind: 'gun', mount: 'back' }, // V7 (45)
  fuzil_projeteis: { len: 0.55, kind: 'gun', mount: 'back' }, plasma_pesado: { len: 0.6, kind: 'gun', mount: 'back' }, lanca_chamas: { len: 0.6, kind: 'gun', mount: 'back' }, // V8 W2 (H)
  rifle_longo: { len: 0.7, kind: 'gun', mount: 'back' }, lanca_energia: { len: 1.0, kind: 'pole', mount: 'back' },
};

// ---------------------------------------------------------------- receita padrão
export const DEFAULT_RECIPE = {
  v: 2, name: 'Personagem', seed: 7,
  base: 'masc',
  body: { skin: '#c58660', height: 1.76, muscle: 0.45, weight: 0.3, shoulders: 0.55, hips: 0.35, waist: 0.4, breasts: 0, butt: 0.3, legs: 0.5, age: 0.3, neck: 0.5 },
  face: {
    shape: 'oval', jaw: 0.55, chin: 0.5, cheekbones: 0.5, eyes: 'almond', eyeSize: 0.5, eyeColor: '#4a2c18', eyeSpacing: 0.5,
    brows: 'natural', browThick: 0.55, nose: 'straight', noseSize: 0.5, noseWidth: 0.5, mouth: 'medium', lips: 0.45, mouthWidth: 0.5, lipColor: '',
    ears: 'normal', freckles: 0, makeup: { eyeliner: 0, lipstick: '', blush: 0, shadow: '' }, expression: 'neutral', fv: 1, // V7 Z: fv 1 = receita antiga (rosto como era); 2 = traços novos
  },
  hair: { style: 'messy', color: '#2e2018', highlight: '', facial: 'stubble', facialColor: '', browColor: '', neon: false, salt: 0 }, // V7 (C1): grisalho 0..1 (fios brancos misturados)
  marks: [], markColor: '#1e2a3c',
  clothes: {
    top: { id: 'tshirt', color: '#d8d6d0' }, outer: { id: 'jacket_leather', color: '#2a1d18' }, armor: { id: 'none' }, shoulders: { id: 'none' },
    bottom: { id: 'jeans', color: '#2d4f8a' }, shoes: { id: 'boots', color: '#3a2418' }, gloves: { id: 'none' },
  },
  acc: { hat: { id: 'none' }, glasses: { id: 'none' }, mask: { id: 'none' }, neck: { id: 'pendant', color: '#d9b04a' }, ears: { id: 'none' }, back: { id: 'none' }, belt: { id: 'none' }, wrist: { id: 'none' }, bag: { id: 'none' }, implant: { id: 'none' }, cyberarm: { id: 'none' }, cyberleg: { id: 'none' } },
  weapons: [],
  style: { light: 'neutral', outline: 0.6, art: 'toon' },
  feat: { ...FEAT_DEFAULT },
  race: null,
};

/** Valores-base por "base" (masculino/feminino/andrógino) para os controles do corpo e do rosto. */
export const BASE_PRESETS = {
  masc: { body: { shoulders: 0.6, hips: 0.32, waist: 0.42, breasts: 0, butt: 0.3, muscle: 0.45 }, face: { jaw: 0.62, chin: 0.55, lips: 0.4 } },
  fem: { body: { shoulders: 0.35, hips: 0.66, waist: 0.3, breasts: 0.45, butt: 0.5, muscle: 0.28 }, face: { jaw: 0.35, chin: 0.42, lips: 0.6 } },
  andro: { body: { shoulders: 0.45, hips: 0.48, waist: 0.38, breasts: 0.12, butt: 0.38, muscle: 0.35 }, face: { jaw: 0.48, chin: 0.48, lips: 0.5 } },
};

// V7 (46, C3c): tipos de corpo — só escrevem campos que já existem em body (nada novo na receita).
// h = multiplicador da altura da base (masc 1,76 · andro 1,70 · fem 1,64). Mama/bunda só no curvilíneo.
export const BASE_HEIGHT = { masc: 1.76, andro: 1.7, fem: 1.64 };
export const BODY_TYPES = {
  medio: { label: 'Médio', h: 1, body: { muscle: 0.4, weight: 0.3, shoulders: 0.55, hips: 0.4, waist: 0.4, legs: 0.5, neck: 0.5 } },
  magro: { label: 'Magro', h: 1.03, body: { muscle: 0.05, weight: 0.02, shoulders: 0.3, hips: 0.35, waist: 0.2, legs: 0.6, neck: 0.42 } },
  atletico: { label: 'Atlético', h: 1.03, body: { muscle: 0.95, weight: 0.12, shoulders: 0.95, hips: 0.32, waist: 0.22, legs: 0.55, neck: 0.65 } },
  robusto: { label: 'Robusto', h: 0.98, body: { muscle: 0.7, weight: 0.75, shoulders: 0.75, hips: 0.62, waist: 0.75, legs: 0.42, neck: 0.72 } },
  curvilineo: { label: 'Curvilíneo', h: 0.95, body: { muscle: 0.25, weight: 0.45, shoulders: 0.3, hips: 0.85, waist: 0.1, breasts: 0.75, butt: 0.75, legs: 0.5, neck: 0.4 } },
  baixo: { label: 'Baixo', h: 0.88, body: { muscle: 0.4, weight: 0.35, shoulders: 0.5, hips: 0.45, waist: 0.4, legs: 0.35, neck: 0.5 } },
  alto: { label: 'Alto', h: 1.1, body: { muscle: 0.4, weight: 0.2, shoulders: 0.62, hips: 0.38, waist: 0.4, legs: 0.72, neck: 0.56 } },
  // W2 G3: idoso (age 1 = curvatura da coluna em rig.js) e criança (altura ~1,2 m: cabeça maior pela regra de measure, pernas curtas)
  idoso: { label: 'Idoso', h: 0.96, body: { age: 1, muscle: 0.2, weight: 0.25, shoulders: 0.38, hips: 0.42, waist: 0.45, legs: 0.42, neck: 0.36 } },
  crianca: { label: 'Criança', h: 0.7, body: { age: 0, muscle: 0.15, weight: 0.3, shoulders: 0.4, hips: 0.42, waist: 0.4, legs: 0.05, neck: 0.4 } },
};
/** Aplica um tipo de corpo à receita (altura pela base). Devolve a própria receita. */
export function applyBodyType(r, id) {
  const t = BODY_TYPES[id];
  if (!t) return r;
  Object.assign(r.body, t.body);
  r.body.height = +((BASE_HEIGHT[r.base] || 1.76) * t.h).toFixed(2);
  return r;
}
// Pesos por base (somam 100). Escolha por hash da semente, SEM consumir o rnd() da receita (fichas antigas não mudam).
const BODY_WEIGHTS = {
  masc: [['medio', 30], ['magro', 14], ['atletico', 18], ['robusto', 16], ['baixo', 10], ['alto', 12]],
  fem: [['medio', 20], ['magro', 16], ['curvilineo', 28], ['atletico', 10], ['robusto', 8], ['baixo', 12], ['alto', 6]],
  andro: [['medio', 22], ['magro', 14], ['atletico', 14], ['robusto', 14], ['curvilineo', 12], ['baixo', 12], ['alto', 12]],
};
export function bodyTypeFor(seed, base = 'masc') {
  const v = (Math.imul((seed >>> 0) || 1, 2654435761) >>> 0) % 100;
  let acc = 0;
  for (const [id, w] of BODY_WEIGHTS[base] || BODY_WEIGHTS.masc) { acc += w; if (v < acc) return id; }
  return 'medio';
}

// ---------------------------------------------------------------- normalização
const clamp01 = v => (Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : null);
const isColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const clone = o => JSON.parse(JSON.stringify(o));
// V8 P-WAR (4.2): peças das facções entram ANTES dos conjuntos de ids aceitos pelo normalize (senão seriam descartadas)
OUTFITS.push(...WAR_FACTION_OUTFITS); ACCESSORIES.push(...WAR_FACTION_ACCESSORIES.map(a => ({ color: '#1e1f24', ...a }))); WEAPONS.push(...WAR_FACTION_WEAPONS); Object.assign(WEAPON_INFO, WAR_FACTION_WEAPON_INFO);
const SLOT_IDS = {};
for (const o of OUTFITS) (SLOT_IDS[o.slot] ||= new Set()).add(o.id);
const ACC_IDS = {};
for (const a of ACCESSORIES) (ACC_IDS[a.slot] ||= new Set()).add(a.id);
const ids = list => new Set(list.map(x => x[0]));
const SETS = {
  faceShape: ids(OPTIONS.faceShape), eyes: ids(OPTIONS.eyes), brows: ids(OPTIONS.brows), nose: ids(OPTIONS.nose), mouth: ids(OPTIONS.mouth),
  ears: ids(OPTIONS.ears), facialHair: ids(OPTIONS.facialHair), light: ids(OPTIONS.light), mount: ids(OPTIONS.mount), weapons: ids(WEAPONS),
  marks: ids(MARKS), expr: new Set(EXPRESSIONS.map(e => e[0])), hair: new Set(HAIRSTYLES.map(h => h.id)),
};

/** Converte a receita do boneco antigo (paperDoll v1) para a v2. */
export function fromLegacy(o) {
  const r = clone(DEFAULT_RECIPE);
  r.name = o.name || r.name;
  r.seed = (Math.abs(String(o.name || 'x').split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7)) % 100000) + 1;
  const b = o.body || {};
  if (isColor(b.skin)) r.body.skin = b.skin;
  r.body.height = +(1.76 * Math.max(0.85, Math.min(1.15, b.height || 1))).toFixed(2);
  const fig = b.figure || 'neutral';
  r.base = fig === 'fem' ? 'fem' : fig === 'masc' ? 'masc' : 'andro';
  Object.assign(r.body, BASE_PRESETS[r.base].body);
  Object.assign(r.face, BASE_PRESETS[r.base].face);
  const build = { slim: [0.2, 0.08], average: [0.4, 0.3], strong: [0.82, 0.32], heavy: [0.6, 0.82] }[b.build] || [0.4, 0.3];
  r.body.muscle = build[0]; r.body.weight = build[1];
  r.face.shape = { oval: 'oval', round: 'round', square: 'square', long: 'long' }[o.head?.shape] || 'oval';
  r.face.eyes = { round: 'round', almond: 'almond', narrow: 'narrow', big: 'big', tired: 'tired' }[o.eyes?.style] || 'almond';
  if (isColor(o.eyes?.color)) r.face.eyeColor = o.eyes.color;
  r.face.brows = { normal: 'natural', thick: 'thick', thin: 'thin', angry: 'angled', raised: 'arched', none: 'none' }[o.brows] || 'natural';
  r.face.nose = { button: 'button', straight: 'straight', wide: 'wide', pointed: 'pointed' }[o.nose] || 'straight';
  const mouth = o.mouth || 'neutral';
  r.face.expression = { smile: 'happy', grin: 'happy', frown: 'sad', serious: 'neutral', open: 'surprised' }[mouth] || 'neutral';
  if (mouth === 'scar') r.marks.push('scar_lip');
  r.hair.facial = { none: 'none', stubble: 'stubble', mustache: 'mustache', goatee: 'goatee', beard: 'short', full: 'full' }[o.facialHair] || 'none';
  const hs = o.hair?.style || 'short';
  r.hair.style = { bald: 'bald', buzz: 'buzz', short: 'crew', sidepart: 'sidepart', spiky: 'spiky', bob: 'bob', long: 'long', ponytail: 'ponytail', bun: 'bun', mohawk: 'mohawk', curly: 'curly_short', afro: 'afro', braids: 'twinbraids', hood: 'messy', cap: 'crew' }[hs] || 'messy';
  if (isColor(o.hair?.color)) r.hair.color = o.hair.color;
  const of = o.outfit || {};
  const topMap = { tshirt: ['tshirt'], shirt: ['shirt'], jacket: ['tshirt', 'jacket_bomber'], hoodie: ['hoodie'], suit: ['shirt', 'suit_tie'], coat: ['shirt', 'coat'], tunic: ['tunic'], robe: ['robe_mage'], leather: ['tshirt', 'jacket_leather'], armor: ['tunic', 'none', 'breastplate'], tactical: ['longsleeve', 'none', 'tactical'], dress: ['dress_casual'] };
  const tm = topMap[of.top] || ['tshirt'];
  const tc = isColor(of.topColor) ? of.topColor : '#7a1f24';
  r.clothes.top = { id: tm[0], color: tm[1] && tm[1] !== 'none' ? '#d8d6d0' : tc };
  r.clothes.outer = tm[1] && tm[1] !== 'none' ? { id: tm[1], color: tc } : { id: 'none' };
  r.clothes.armor = tm[2] ? { id: tm[2], color: tm[2] === 'breastplate' ? '#a7adb6' : tc } : { id: 'none' };
  const bm = { pants: 'pants', jeans: 'jeans', cargo: 'cargo', shorts: 'shorts', skirt: 'skirt_pleated', armored: 'greaves_plate' }[of.bottom] || 'jeans';
  r.clothes.bottom = { id: tm[0].startsWith('dress') || tm[0].startsWith('robe') ? 'none' : bm, color: isColor(of.bottomColor) ? of.bottomColor : '#203a66' };
  const sm = { boots: 'boots', sneakers: 'sneakers', shoes: 'dress_shoes', sandals: 'sandals', armored: 'sabatons', barefoot: 'barefoot' }[of.shoes] || 'boots';
  r.clothes.shoes = { id: sm, color: isColor(of.shoesColor) ? of.shoesColor : '#4a3a2a' };
  const ac = o.accessories || {};
  r.acc.glasses = { id: { round: 'round', square: 'rect', sunglasses: 'sunglasses' }[ac.glasses] || 'none', color: '#14161c' };
  const hat = { wizard: 'wizard', cowboy: 'cowboy', tophat: 'tophat', beanie: 'beanie', helmet: 'helmet_knight', crown: 'crown', beret: 'beret' }[ac.hat] || (hs === 'hood' ? 'hood' : hs === 'cap' ? 'cap' : 'none');
  r.acc.hat = { id: hat, color: hat === 'wizard' && isColor(ac.capeColor) ? ac.capeColor : accById('hat', hat)?.color || '#1e1f24' };
  const mask = { bandana: 'bandana', medical: 'medical', skull: 'skull', plague: 'plague', eyepatch: 'eyepatch_r' }[ac.mask] || 'none';
  r.acc.mask = { id: mask, color: accById('mask', mask)?.color || '#14161c' };
  r.acc.back = ac.cape ? { id: 'cape', color: isColor(ac.capeColor) ? ac.capeColor : '#5a3a7a' } : { id: 'none' };
  r.acc.neck = ac.scarf ? { id: 'scarf', color: isColor(ac.scarfColor) ? ac.scarfColor : '#b8322a' } : { id: 'none' };
  r.acc.ears = ac.earrings ? { id: 'studs', color: '#d4d8de' } : { id: 'none' };
  const w = o.weapon || {};
  if (w.type && w.type !== 'none') r.weapons = [{ type: SETS.weapons.has(w.type) ? w.type : 'sword', mount: w.mount === 'sheath' ? 'hip' : (SETS.mount.has(w.mount) ? w.mount : 'hip'), color: isColor(w.color) ? w.color : '#c9ced6' }];
  r.style = { light: 'neutral', outline: 0.6, art: 'toon' };
  return r;
}

export const isLegacyRecipe = o => !!o && typeof o === 'object' && o.v !== 2 && (!!o.outfit || !!o.accessories || typeof o.brows === 'string' || !!o.body?.build);

// V8 P-FACE (A1): faixa da escala do contorno do rosto (hw largura da cabeça, fh altura do rosto); as tabelas de presets já vêm a ~30% do desvio antigo
const FACE_SCALE_MIN = 0.93, FACE_SCALE_MAX = 1.07;
/** Completa/valida uma receita (aceita v1, v2 ou parcial). Nunca lança. */
export function normalize(input) {
  if (input?.creature) return normalizeCreature(input); // V9 (3.3): receita de criatura não é de gente
  let o = input && typeof input === 'object' ? input : {};
  if (isLegacyRecipe(o)) o = fromLegacy(o);
  const r = clone(DEFAULT_RECIPE);
  r.name = typeof o.name === 'string' && o.name.trim() ? o.name.slice(0, 60) : r.name;
  r.seed = Number.isFinite(+o.seed) ? (Math.abs(Math.floor(+o.seed)) % 1e9) || 1 : r.seed;
  r.base = ['masc', 'fem', 'andro'].includes(o.base) ? o.base : r.base;
  const b = o.body || {};
  if (isColor(b.skin)) r.body.skin = b.skin;
  if (Number.isFinite(+b.height)) r.body.height = Math.max(0.6, Math.min(o.horror ? 6 : 3.5, +b.height)); // V5: halflings 0,9 m … gigantes (monstros de terror: até 5 m, pintados a 88%)
  for (const k of ['muscle', 'weight', 'shoulders', 'hips', 'waist', 'breasts', 'butt', 'legs', 'age', 'neck']) {
    const v = clamp01(b[k]);
    if (v !== null) r.body[k] = v;
    else if (b[k] === undefined && o.base && BASE_PRESETS[r.base].body[k] !== undefined && !o.body) r.body[k] = BASE_PRESETS[r.base].body[k];
  }
  const f = o.face || {};
  const pick = (v, set, d) => (set.has(v) ? v : d);
  r.face.shape = pick(f.shape, SETS.faceShape, r.face.shape);
  r.face.eyes = pick(f.eyes, SETS.eyes, r.face.eyes);
  r.face.brows = pick(f.brows, SETS.brows, r.face.brows);
  r.face.nose = pick(f.nose, SETS.nose, r.face.nose);
  r.face.mouth = pick(f.mouth, SETS.mouth, r.face.mouth);
  r.face.ears = pick(f.ears, SETS.ears, r.face.ears);
  r.face.expression = pick(f.expression, SETS.expr, 'neutral');
  r.face.fv = f.fv === 2 ? 2 : f.fv === 3 ? 3 : 1; // V7 Z: receita sem fv continua igual (migração); V8 fv 3: rosto anime
  if (r.face.fv === 3) { // V8 fv 3: preset próprio (FACE_PRESETS_V3), contorno e olhar/sobrancelha (eyeTilt, browAngle)
    if (PRESET_V3_BY_ID[f.preset]) r.face.preset = f.preset;
    // V8 P-FACE (A1): hw/fh presos a 0,93-1,07 (idempotente; receitas salvas com os extremos antigos 0,84-1,2 também caem aqui)
    const sc3 = v => (typeof v === 'number' && v > 0.5 && v < 1.5 ? Math.min(FACE_SCALE_MAX, Math.max(FACE_SCALE_MIN, v)) : 1);
    r.face.hw = sc3(f.hw); r.face.fh = sc3(f.fh);
    r.face.eyeTilt = clamp01(f.eyeTilt) ?? 0.5; r.face.browAngle = clamp01(f.browAngle) ?? 0.5;
  }
  if (r.face.fv === 2) { // V7 face4: preset de rosto + contorno (largura da cabeça, altura do rosto)
    if (PRESET_BY_ID[f.preset]) r.face.preset = f.preset;
    // V8 G8: parâmetros de silhueta vêm do preset (normalize só mantém campos da lista)
    const PP = PRESET_BY_ID[f.preset];
    if (PP) { r.face.apple = PP.apple ?? 1; r.face.jawAng = PP.jawAng ?? null; r.face.chinW = PP.chinW ?? null; r.face.silhouette = PP.jawAng != null; }
    const sc = v => (typeof v === 'number' && v > 0.5 && v < 1.5 ? Math.min(FACE_SCALE_MAX, Math.max(FACE_SCALE_MIN, v)) : 1); // escala do contorno (1 = normal); V8 P-FACE (A1): presa a 0,93-1,07
    r.face.hw = sc(f.hw); r.face.fh = sc(f.fh);
  }
  for (const k of ['jaw', 'chin', 'cheekbones', 'eyeSize', 'eyeSpacing', 'browThick', 'noseSize', 'noseWidth', 'lips', 'mouthWidth', 'freckles']) {
    const v = clamp01(f[k]);
    if (v !== null) r.face[k] = v;
    else if (f[k] === undefined && !o.face && BASE_PRESETS[r.base].face[k] !== undefined) r.face[k] = BASE_PRESETS[r.base].face[k];
  }
  if (isColor(f.eyeColor)) r.face.eyeColor = f.eyeColor;
  r.face.lipColor = isColor(f.lipColor) ? f.lipColor : '';
  const mk = f.makeup || {};
  r.face.makeup = { eyeliner: clamp01(mk.eyeliner) ?? 0, blush: clamp01(mk.blush) ?? 0, lipstick: isColor(mk.lipstick) ? mk.lipstick : '', shadow: isColor(mk.shadow) ? mk.shadow : '' };
  const h = o.hair || {};
  r.hair.style = pick(h.style, SETS.hair, r.hair.style);
  if (isColor(h.color)) r.hair.color = h.color;
  r.hair.highlight = isColor(h.highlight) ? h.highlight : '';
  r.hair.facial = pick(h.facial, SETS.facialHair, o.hair ? 'none' : r.hair.facial);
  r.hair.facialColor = isColor(h.facialColor) ? h.facialColor : '';
  r.hair.browColor = isColor(h.browColor) ? h.browColor : '';
  r.hair.neon = !!h.neon;
  { const sv = clamp01(h.salt); r.hair.salt = sv === null ? 0 : sv; } // V7 (C1)
  r.marks = Array.isArray(o.marks) ? [...new Set(o.marks.filter(m => SETS.marks.has(m)))].slice(0, 12) : [];
  if (isColor(o.markColor)) r.markColor = o.markColor;
  const c = o.clothes || {};
  for (const slot of Object.keys(r.clothes)) {
    const it = c[slot];
    if (it === undefined) { if (o.clothes) r.clothes[slot] = { id: slot === 'shoes' ? 'barefoot' : 'none' }; continue; }
    const id = typeof it === 'string' ? it : it?.id;
    if (!SLOT_IDS[slot]?.has(id)) continue;
    const def = outfitById(slot, id);
    r.clothes[slot] = { id, color: isColor(it?.color) ? it.color : (def?.color || '#888888') };
    if (typeof it === 'object' && PAT_IDS.has(it?.pat)) r.clothes[slot].pat = it.pat; // V7 (C2b): estampa escolhida no criador
    if (isColor(it?.color2) || def?.color2) r.clothes[slot].color2 = isColor(it?.color2) ? it.color2 : def.color2;
  }
  const a = o.acc || {};
  for (const slot of Object.keys(r.acc)) {
    const it = a[slot];
    if (it === undefined) { if (o.acc) r.acc[slot] = { id: 'none' }; continue; }
    const id = typeof it === 'string' ? it : it?.id;
    if (!ACC_IDS[slot]?.has(id)) continue;
    r.acc[slot] = { id, color: isColor(it?.color) ? it.color : (accById(slot, id)?.color || '#1e1f24') };
  }
  const ws = Array.isArray(o.weapons) ? o.weapons : (o.weapon ? [o.weapon] : null);
  if (ws) r.weapons = ws.filter(w => w && SETS.weapons.has(w.type) && w.type !== 'none').slice(0, 3).map(w => ({ type: w.type, mount: SETS.mount.has(w.mount) ? w.mount : (WEAPON_INFO[w.type]?.mount || 'hip'), color: isColor(w.color) ? w.color : '#c9ced6' }));
  const s = o.style || {};
  r.style = { light: pick(s.light, SETS.light, 'neutral'), outline: clamp01(s.outline) ?? 0.6, art: s.art === 'classic' ? 'classic' : 'toon' }; // V7 (46): sem o campo = Anime/Toon
  // V5 (63): traços de raça e a raça de D&D escolhida no criador
  const ft = o.feat || {};
  r.feat = { ...FEAT_DEFAULT };
  for (const k of ['horns', 'tail', 'snout', 'tusks', 'topEars', 'pattern', 'legs']) r.feat[k] = pick(ft[k], FEAT_SETS[k], FEAT_DEFAULT[k]);
  for (const k of ['hornColor', 'tailColor', 'snoutColor', 'patternColor', 'shell', 'glow']) r.feat[k] = isColor(ft[k]) ? ft[k] : '';
  const hz = normalizeHorror(o.horror); if (hz) r.horror = hz; // V5 (W, 115): partes/animações do monstro de terror (characters/paint/horror.js)
  r.race = o.race && typeof o.race === 'object' && typeof o.race.id === 'string' ? { id: o.race.id.slice(0, 40), sub: typeof o.race.sub === 'string' ? o.race.sub.slice(0, 40) : null } : null;
  return r;
}
const FEAT_SETS = Object.fromEntries(Object.entries(FEATURES).map(([k, l]) => [k, new Set(l.map(x => x[0]))]));

// V8 W2 (H): conjuntos das ordens de guerra (warOrders.js); entram no sorteio e no guarda-roupa como os demais
OUTFIT_SETS.push(...WAR_ORDER_SETS);
OUTFIT_SETS.push(...WAR_FACTION_SETS); // V8 P-WAR (4.2)

/**
 * Aplica um conjunto (OUTFIT_SETS) ou patch de roupa a uma receita (guarda-roupa).
 * opts.extras: também aplica armas e cabelo do conjunto (criador/aleatório; o guarda-roupa troca só a roupa).
 */
export function applyOutfit(recipe, outfit, opts = {}) {
  if (!outfit) return recipe;
  const r = clone(recipe);
  let patch = outfit;
  if (typeof outfit === 'string') {
    const set = OUTFIT_SETS.find(s => s.id === outfit);
    if (!set) return recipe;
    patch = { clothes: {}, acc: {} };
    // preset completo (criador/aleatório): começa do zero nas peças que o conjunto não cita
    if (opts.extras) {
      for (const slot of OUTFIT_SLOTS.map(s => s[0])) patch.clothes[slot] = { id: slot === 'shoes' ? 'barefoot' : 'none' };
      for (const slot of ['hat', 'glasses', 'mask', 'back', 'implant', 'cyberarm']) patch.acc[slot] = { id: 'none' };
    }
    for (const [slot, v] of Object.entries(set.clothes || {})) patch.clothes[slot] = { id: v[0], color: v[1], color2: v[2] };
    for (const [slot, v] of Object.entries(set.acc || {})) patch.acc[slot] = { id: v[0], color: v[1] };
    if (opts.extras) {
      if (set.weapons) patch.weapons = set.weapons.map(([type, mount]) => ({ type, mount, color: type === 'mono_katana' || type === 'power_sword' || type === 'lanca_energia' ? '#7fd0ff' : '#c9ced6' })); // V7 (45): espada de energia em azul
      if (set.hair) patch.hair = { ...set.hair };
    }
  }
  if (patch.clothes) for (const [slot, v] of Object.entries(patch.clothes)) if (r.clothes[slot] !== undefined || SLOT_IDS[slot]) r.clothes[slot] = typeof v === 'string' ? { id: v } : { ...v };
  if (patch.acc) for (const [slot, v] of Object.entries(patch.acc)) r.acc[slot] = typeof v === 'string' ? { id: v } : { ...v };
  if (patch.hair) r.hair = { ...r.hair, ...patch.hair };
  if (patch.weapons) r.weapons = patch.weapons;
  return normalize(r);
}

/** Personagem aleatório coerente (seed opcional). opts: { base, era } */
// ---------------------------------------------------------------- rosto V7 Z (fv 2)
// Receitas antigas não têm face.fv (ou têm 1): o rosto continua o mesmo. Receitas novas e "Sortear rosto" sorteiam
// os traços com um hash próprio da semente, SEM consumir rnd() (roupas, cores e cabelo das NPCs não mudam).
const FACE_HASH = s => { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
/** Preferências por raça (dnd/races.js): usadas com 70% de chance; o resto vem do pool do sexo. */
const RACE_FACE = {
  elfo: { shape: ['vshape', 'heart', 'long'], eyes: ['upturned', 'almond', 'narrow'], nose: ['pointed', 'straight'], brows: ['thin', 'arched'], mouth: ['thin', 'medium'], ears: 'pointed' },
  anao: { shape: ['square', 'triangle'], eyes: ['deep', 'narrow', 'hooded'], nose: ['broad', 'wide'], brows: ['bushy', 'thick', 'bold'], mouth: ['medium', 'thin'] },
  halfling: { shape: ['round', 'oval'], eyes: ['big', 'round'], nose: ['button', 'snub'], brows: ['natural', 'thin'], mouth: ['full', 'small', 'grin'] },
  draconato: { shape: ['long', 'square'], eyes: ['narrow', 'downturned'], nose: ['aquiline', 'straight'], brows: ['sharp', 'angled'], mouth: ['wide', 'medium'] },
  tiferino: { shape: ['heart', 'vshape'], eyes: ['downturned', 'narrow', 'tired'], nose: ['pointed', 'aquiline'], brows: ['sharp', 'angled'], mouth: ['thin', 'pout'] },
};
RACE_FACE.tiefling = RACE_FACE.tiferino;
const FACE_POOL = {
  fem: { shape: ['oval', 'heart', 'diamond', 'round', 'pear', 'vshape'], eyes: ['almond', 'big', 'upturned', 'round', 'deep', 'downturned'], brows: ['thin', 'arched', 'natural', 'angled', 'worried'], mouth: ['full', 'heart', 'pout', 'medium', 'small'] },
  masc: { shape: ['square', 'oval', 'triangle', 'long', 'round'], eyes: ['almond', 'narrow', 'hooded', 'tired', 'monolid', 'downturned', 'deep'], brows: ['thick', 'natural', 'straight', 'bushy', 'sharp', 'bold', 'angled', 'worried'], mouth: ['thin', 'medium', 'wide', 'grin'] },
};
const FACE_NOSES = ['straight', 'button', 'wide', 'aquiline', 'snub', 'broad', 'pointed'];
const FACE_MARKS = ['dimples', 'cleft', 'mole', 'scar_cheek', 'scar_lip', 'scar_eye_r', 'scar_forehead', 'tat_face'];
/**
 * V7 (face4): presets de rosto (fv 2). Cada um define JUNTOS contorno (jaw, chin, cheekbones, hw = largura da
 * cabeça, fh = altura do rosto), olhos, sobrancelhas, nariz, boca e marcas. Amplitudes bem diferentes entre
 * presets; dentro do preset a semente só mexe pouco (PRESET_JIT). sex: fem | masc | any; old: idade alta.
 */
export const FACE_PRESETS = [
  { id: 'doce', label: 'Doce', sex: 'fem', shape: 'heart', jaw: 0.395, chin: 0.425, cheekbones: 0.6, hw: 0.97, fh: 0.982, eyes: 'big', eyeSize: 0.92, eyeSpacing: 0.62, brows: 'arched', browThick: 0.25, nose: 'button', noseSize: 0.25, noseWidth: 0.3, mouth: 'heart', mouthWidth: 0.4, lips: 0.85, marks: ['dimples'] },
  { id: 'cansado', label: 'Cansado', sex: 'any', old: true, shape: 'long', jaw: 0.53, chin: 0.56, cheekbones: 0.15, hw: 1, fh: 1.042, eyes: 'tired', eyeSize: 0.28, eyeSpacing: 0.5, brows: 'worried', browThick: 0.35, nose: 'aquiline', noseSize: 0.85, noseWidth: 0.6, mouth: 'thin', mouthWidth: 0.3, lips: 0.15, marks: ['wrinkles'] },
  { id: 'durao', label: 'Durão', sex: 'masc', shape: 'square', jaw: 0.641, chin: 0.605, apple: 1, jawAng: 0.47, chinW: 0.44, cheekbones: 0.6, hw: 1.03, fh: 0.982, eyes: 'narrow', eyeSize: 0.28, eyeSpacing: 0.38, brows: 'thick', browThick: 0.97, nose: 'broad', noseSize: 0.6, noseWidth: 0.92, mouth: 'thin', mouthWidth: 0.5, lips: 0.18, marks: ['scar_cheek'] },
  { id: 'delicado', label: 'Delicado', sex: 'fem', shape: 'vshape', jaw: 0.374, chin: 0.386, cheekbones: 0.4, hw: 0.958, fh: 1, eyes: 'almond', eyeSize: 0.6, eyeSpacing: 0.5, brows: 'thin', browThick: 0.08, nose: 'pointed', noseSize: 0.4, noseWidth: 0.08, mouth: 'small', mouthWidth: 0.18, lips: 0.7 },
  { id: 'redondo', label: 'Redondo', sex: 'any', shape: 'round', jaw: 0.53, chin: 0.41, cheekbones: 0.98, hw: 1.042, fh: 0.964, eyes: 'round', eyeSize: 0.88, eyeSpacing: 0.72, brows: 'natural', browThick: 0.5, nose: 'snub', noseSize: 0.2, noseWidth: 0.62, mouth: 'full', mouthWidth: 0.82, lips: 0.8, freckles: 0.8 },
  { id: 'anguloso', label: 'Anguloso', sex: 'masc', shape: 'diamond', jaw: 0.605, chin: 0.626, cheekbones: 0.92, hw: 0.985, fh: 1.018, eyes: 'downturned', eyeSize: 0.5, eyeSpacing: 0.25, brows: 'sharp', browThick: 0.8, nose: 'straight', noseSize: 0.8, noseWidth: 0.25, mouth: 'wide', mouthWidth: 0.9, lips: 0.3 },
  { id: 'queixo_duplo', label: 'Queixo duplo', sex: 'any', old: true, shape: 'pear', jaw: 0.626, chin: 0.365, cheekbones: 0.7, hw: 1.042, fh: 0.97, eyes: 'hooded', eyeSize: 0.4, eyeSpacing: 0.6, brows: 'straight', browThick: 0.6, nose: 'button', noseSize: 0.4, noseWidth: 0.72, mouth: 'medium', mouthWidth: 0.6, lips: 0.5 },
  { id: 'queixo_pontudo', label: 'Queixo pontudo', sex: 'any', shape: 'vshape', jaw: 0.35, chin: 0.644, cheekbones: 0.3, hw: 0.97, fh: 1.042, eyes: 'upturned', eyeSize: 0.5, eyeSpacing: 0.4, brows: 'arched', browThick: 0.2, nose: 'pointed', noseSize: 0.7, noseWidth: 0.18, mouth: 'pout', mouthWidth: 0.4, lips: 0.6 },
  { id: 'olhar_vivo', label: 'Olhar vivo', sex: 'any', shape: 'oval', jaw: 0.5, chin: 0.5, cheekbones: 0.7, hw: 1, fh: 1, eyes: 'big', eyeSize: 1.0, eyeSpacing: 0.55, brows: 'natural', browThick: 0.45, nose: 'straight', noseSize: 0.5, noseWidth: 0.4, mouth: 'grin', mouthWidth: 0.7, lips: 0.5 },
  { id: 'cinico', label: 'Cínico', sex: 'any', shape: 'oval', jaw: 0.56, chin: 0.53, cheekbones: 0.5, hw: 1, fh: 1, eyes: 'monolid', eyeSize: 0.3, eyeSpacing: 0.4, brows: 'angled', browThick: 0.55, nose: 'straight', noseSize: 0.6, noseWidth: 0.5, mouth: 'pout', mouthWidth: 0.35, lips: 0.4, marks: ['scar_lip'] },
  { id: 'severo', label: 'Severo', sex: 'any', shape: 'long', jaw: 0.59, chin: 0.56, cheekbones: 0.7, hw: 1.006, fh: 1.012, eyes: 'deep', eyeSize: 0.35, eyeSpacing: 0.42, brows: 'bold', browThick: 0.9, nose: 'aquiline', noseSize: 0.7, noseWidth: 0.45, mouth: 'thin', mouthWidth: 0.4, lips: 0.2 },
  { id: 'bobo', label: 'Bobo', sex: 'any', shape: 'round', jaw: 0.47, chin: 0.455, cheekbones: 0.8, hw: 1.024, fh: 0.988, eyes: 'round', eyeSize: 0.95, eyeSpacing: 0.78, brows: 'worried', browThick: 0.3, nose: 'snub', noseSize: 0.3, noseWidth: 0.7, mouth: 'grin', mouthWidth: 0.85, lips: 0.6 },
  { id: 'nobre', label: 'Nobre', sex: 'any', shape: 'oval', jaw: 0.5, chin: 0.53, cheekbones: 0.85, hw: 0.988, fh: 1.015, eyes: 'almond', eyeSize: 0.65, eyeSpacing: 0.5, brows: 'arched', browThick: 0.3, nose: 'aquiline', noseSize: 0.75, noseWidth: 0.3, mouth: 'thin', mouthWidth: 0.35, lips: 0.4 },
  { id: 'rude', label: 'Rude', sex: 'masc', shape: 'triangle', jaw: 0.62, chin: 0.53, apple: 0.994, jawAng: 0.47, chinW: 0.635, cheekbones: 0.4, hw: 1.036, fh: 0.976, eyes: 'hooded', eyeSize: 0.3, eyeSpacing: 0.45, brows: 'bushy', browThick: 1.0, nose: 'wide', noseSize: 0.55, noseWidth: 0.95, mouth: 'wide', mouthWidth: 0.75, lips: 0.4, marks: ['scar_eye_r'] },
  { id: 'doce_velha', label: 'Doce (idosa)', sex: 'fem', old: true, shape: 'oval', jaw: 0.44, chin: 0.485, cheekbones: 0.55, hw: 0.994, fh: 1.006, eyes: 'downturned', eyeSize: 0.55, eyeSpacing: 0.55, brows: 'natural', browThick: 0.3, nose: 'straight', noseSize: 0.5, noseWidth: 0.4, mouth: 'medium', mouthWidth: 0.5, lips: 0.4, marks: ['wrinkles'] },
  { id: 'magro', label: 'Magro', sex: 'any', shape: 'long', jaw: 0.395, chin: 0.59, cheekbones: 0.05, hw: 0.952, fh: 1.06, eyes: 'deep', eyeSize: 0.4, eyeSpacing: 0.4, brows: 'straight', browThick: 0.25, nose: 'aquiline', noseSize: 0.9, noseWidth: 0.15, mouth: 'thin', mouthWidth: 0.3, lips: 0.2 },
  { id: 'gordinho', label: 'Gordinho', sex: 'any', shape: 'round', jaw: 0.65, chin: 0.38, cheekbones: 1.0, hw: 1.06, fh: 0.952, eyes: 'round', eyeSize: 0.8, eyeSpacing: 0.75, brows: 'natural', browThick: 0.6, nose: 'snub', noseSize: 0.1, noseWidth: 0.9, mouth: 'full', mouthWidth: 0.95, lips: 0.9 },
  { id: 'quadrado_velho', label: 'Quadrado (velho)', sex: 'masc', old: true, shape: 'square', jaw: 0.65, chin: 0.62, cheekbones: 0.3, hw: 1.006, fh: 1.03, eyes: 'hooded', eyeSize: 0.35, eyeSpacing: 0.5, brows: 'bushy', browThick: 0.85, nose: 'broad', noseSize: 0.85, noseWidth: 1.0, mouth: 'thin', mouthWidth: 0.4, lips: 0.1, marks: ['wrinkles'] },
  { id: 'pera', label: 'Pera', sex: 'fem', shape: 'pear', jaw: 0.635, chin: 0.44, cheekbones: 0.2, hw: 1.045, fh: 0.985, eyes: 'almond', eyeSize: 0.55, eyeSpacing: 0.35, brows: 'angled', browThick: 0.15, nose: 'button', noseSize: 0.3, noseWidth: 0.6, mouth: 'full', mouthWidth: 0.6, lips: 0.9 },
  { id: 'coracao_fem', label: 'Coração', sex: 'fem', shape: 'heart', jaw: 0.365, chin: 0.53, cheekbones: 0.9, hw: 0.97, fh: 1.015, eyes: 'upturned', eyeSize: 0.7, eyeSpacing: 0.65, brows: 'arched', browThick: 0.1, nose: 'pointed', noseSize: 0.45, noseWidth: 0.1, mouth: 'heart', mouthWidth: 0.3, lips: 0.95 },
  { id: 'diamante', label: 'Diamante', sex: 'any', shape: 'diamond', jaw: 0.35, chin: 0.44, cheekbones: 1.0, hw: 1, fh: 1, eyes: 'narrow', eyeSize: 0.45, eyeSpacing: 0.3, brows: 'sharp', browThick: 0.6, nose: 'straight', noseSize: 0.35, noseWidth: 0.5, mouth: 'small', mouthWidth: 0.2, lips: 0.3 },
  { id: 'triangulo_largo', label: 'Maxila larga', sex: 'masc', shape: 'triangle', jaw: 0.65, chin: 0.47, cheekbones: 0.1, hw: 1.012, fh: 1, eyes: 'narrow', eyeSize: 0.6, eyeSpacing: 0.6, brows: 'straight', browThick: 0.7, nose: 'wide', noseSize: 0.5, noseWidth: 0.85, mouth: 'wide', mouthWidth: 1.0, lips: 0.45 },
  { id: 'alongado_jovem', label: 'Alongado (jovem)', sex: 'any', shape: 'long', jaw: 0.47, chin: 0.5, cheekbones: 0.6, hw: 0.964, fh: 1.054, eyes: 'almond', eyeSize: 0.8, eyeSpacing: 0.6, brows: 'thin', browThick: 0.2, nose: 'straight', noseSize: 0.6, noseWidth: 0.2, mouth: 'small', mouthWidth: 0.3, lips: 0.6 },
  { id: 'oval_comum', label: 'Oval', sex: 'any', shape: 'oval', jaw: 0.5, chin: 0.5, cheekbones: 0.5, hw: 1, fh: 1, eyes: 'almond', eyeSize: 0.5, eyeSpacing: 0.5, brows: 'natural', browThick: 0.5, nose: 'straight', noseSize: 0.5, noseWidth: 0.5, mouth: 'medium', mouthWidth: 0.5, lips: 0.5 },
  { id: 'sorriso_largo', label: 'Sorriso largo', sex: 'fem', shape: 'oval', jaw: 0.5, chin: 0.47, cheekbones: 0.8, hw: 1.012, fh: 0.994, eyes: 'big', eyeSize: 0.85, eyeSpacing: 0.7, brows: 'thin', browThick: 0.3, nose: 'button', noseSize: 0.4, noseWidth: 0.5, mouth: 'grin', mouthWidth: 1.0, lips: 0.9, freckles: 0.9 },
  { id: 'pesada_velha', label: 'Rosto caído (idosa)', sex: 'fem', old: true, shape: 'round', jaw: 0.47, chin: 0.56, cheekbones: 0.4, hw: 1.03, fh: 1.036, eyes: 'downturned', eyeSize: 0.4, eyeSpacing: 0.6, brows: 'worried', browThick: 0.4, nose: 'broad', noseSize: 0.7, noseWidth: 0.8, mouth: 'pout', mouthWidth: 0.5, lips: 0.4, marks: ['wrinkles'] },
  { id: 'jovem_masc', label: 'Jovem', sex: 'masc', shape: 'oval', jaw: 0.44, chin: 0.44, cheekbones: 0.5, hw: 0.976, fh: 0.988, eyes: 'big', eyeSize: 0.8, eyeSpacing: 0.55, brows: 'thin', browThick: 0.2, nose: 'button', noseSize: 0.2, noseWidth: 0.3, mouth: 'medium', mouthWidth: 0.4, lips: 0.5 },
  { id: 'malandro', label: 'Malandro', sex: 'masc', shape: 'diamond', jaw: 0.47, chin: 0.605, cheekbones: 0.7, hw: 0.988, fh: 1.006, eyes: 'monolid', eyeSize: 0.3, eyeSpacing: 0.35, brows: 'angled', browThick: 0.7, nose: 'pointed', noseSize: 0.6, noseWidth: 0.3, mouth: 'pout', mouthWidth: 0.5, lips: 0.3, marks: ['scar_eye_r'] },
  { id: 'batata', label: 'Batata', sex: 'any', shape: 'pear', jaw: 0.56, chin: 0.365, cheekbones: 0.9, hw: 1.06, fh: 0.958, eyes: 'round', eyeSize: 0.9, eyeSpacing: 0.85, brows: 'natural', browThick: 0.4, nose: 'snub', noseSize: 0.15, noseWidth: 0.75, mouth: 'small', mouthWidth: 0.15, lips: 0.4 },
  { id: 'fina_fem', label: 'Fina', sex: 'fem', shape: 'vshape', jaw: 0.35, chin: 0.41, cheekbones: 0.3, hw: 0.952, fh: 1.036, eyes: 'tired', eyeSize: 0.4, eyeSpacing: 0.45, brows: 'thin', browThick: 0.05, nose: 'pointed', noseSize: 0.55, noseWidth: 0.05, mouth: 'small', mouthWidth: 0.1, lips: 0.6 },
  { id: 'bruto', label: 'Bruto', sex: 'masc', shape: 'square', jaw: 0.65, chin: 0.65, cheekbones: 1.0, apple: 1.036, jawAng: 0.47, chinW: 0.44, hw: 1.06, fh: 0.97, eyes: 'narrow', eyeSize: 0.2, eyeSpacing: 0.3, brows: 'bold', browThick: 1.0, nose: 'broad', noseSize: 0.9, noseWidth: 1.0, mouth: 'wide', mouthWidth: 0.95, lips: 0.1, marks: ['scar_forehead'] },
  { id: 'sereno', label: 'Sereno', sex: 'any', shape: 'oval', jaw: 0.485, chin: 0.5, cheekbones: 0.55, hw: 0.994, fh: 1, eyes: 'almond', eyeSize: 0.6, eyeSpacing: 0.5, brows: 'arched', browThick: 0.25, nose: 'straight', noseSize: 0.45, noseWidth: 0.35, mouth: 'medium', mouthWidth: 0.45, lips: 0.6 },
];
const PRESET_BY_ID = Object.fromEntries(FACE_PRESETS.map(p => [p.id, p]));
/**
 * V8 fv 3 (anime): 32 presets próprios, mesmos ids/rótulos/sexo/idade dos presets fv 2 (RACE_PRESET e os filtros valem
 * para os dois). Parâmetros lidos por paint/headV3.js (headLevelsV3, drawFaceV3): shape, jaw, chin, cheekbones, hw, fh,
 * eyes, eyeSize, eyeSpacing, eyeTilt, brows, browAngle, browThick, nose, noseSize, noseWidth, mouth, mouthWidth, lips,
 * freckles, marks. Interface e pendências de desenho: tools/qa/v7/w2_G10c.md. Valores 0..1 (0,5 = neutro em tilt/ângulo).
 */
export const FACE_PRESETS_V3 = [
  { id: 'doce', label: 'Doce', sex: 'fem', shape: 'heart', jaw: 0.395, chin: 0.425, cheekbones: 0.6, hw: 0.97, fh: 0.982, eyes: 'big', eyeSize: 0.92, eyeSpacing: 0.62, eyeTilt: 0.6, brows: 'arched', browAngle: 0.65, browThick: 0.25, nose: 'button', noseSize: 0.25, noseWidth: 0.3, mouth: 'heart', mouthWidth: 0.4, lips: 0.85, marks: ['dimples'] },
  { id: 'cansado', label: 'Cansado', sex: 'any', old: true, shape: 'long', jaw: 0.53, chin: 0.56, cheekbones: 0.15, hw: 1, fh: 1.042, eyes: 'tired', eyeSize: 0.28, eyeSpacing: 0.5, eyeTilt: 0.3, brows: 'worried', browAngle: 0.2, browThick: 0.35, nose: 'aquiline', noseSize: 0.85, noseWidth: 0.6, mouth: 'thin', mouthWidth: 0.3, lips: 0.15, marks: ['wrinkles'] },
  { id: 'durao', label: 'Durão', sex: 'masc', shape: 'square', jaw: 0.641, chin: 0.605, cheekbones: 0.6, hw: 1.03, fh: 0.982, eyes: 'narrow', eyeSize: 0.28, eyeSpacing: 0.38, eyeTilt: 0.5, brows: 'thick', browAngle: 0.5, browThick: 0.97, nose: 'broad', noseSize: 0.6, noseWidth: 0.92, mouth: 'thin', mouthWidth: 0.5, lips: 0.18, marks: ['scar_cheek'] },
  { id: 'delicado', label: 'Delicado', sex: 'fem', shape: 'vshape', jaw: 0.374, chin: 0.386, cheekbones: 0.4, hw: 0.94, fh: 1.024, eyes: 'almond', eyeSize: 0.8, eyeSpacing: 0.4, eyeTilt: 0.7, brows: 'thin', browAngle: 0.85, browThick: 0.05, nose: 'pointed', noseSize: 0.3, noseWidth: 0.02, mouth: 'small', mouthWidth: 0.08, lips: 0.9 },
  { id: 'redondo', label: 'Redondo', sex: 'any', shape: 'round', jaw: 0.53, chin: 0.41, cheekbones: 0.98, hw: 1.042, fh: 0.964, eyes: 'round', eyeSize: 0.88, eyeSpacing: 0.72, eyeTilt: 0.5, brows: 'natural', browAngle: 0.5, browThick: 0.5, nose: 'snub', noseSize: 0.2, noseWidth: 0.62, mouth: 'full', mouthWidth: 0.82, lips: 0.8, freckles: 0.8 },
  { id: 'anguloso', label: 'Anguloso', sex: 'masc', shape: 'diamond', jaw: 0.605, chin: 0.626, cheekbones: 0.92, hw: 0.985, fh: 1.018, eyes: 'downturned', eyeSize: 0.5, eyeSpacing: 0.25, eyeTilt: 0.25, brows: 'sharp', browAngle: 0.15, browThick: 0.8, nose: 'straight', noseSize: 0.8, noseWidth: 0.25, mouth: 'wide', mouthWidth: 0.9, lips: 0.3 },
  { id: 'queixo_duplo', label: 'Queixo duplo', sex: 'any', old: true, shape: 'pear', jaw: 0.626, chin: 0.365, cheekbones: 0.7, hw: 1.048, fh: 1.054, eyes: 'hooded', eyeSize: 0.45, eyeSpacing: 0.6, eyeTilt: 0.4, brows: 'worried', browAngle: 0.7, browThick: 0.6, nose: 'broad', noseSize: 0.5, noseWidth: 0.85, mouth: 'pout', mouthWidth: 0.7, lips: 0.85 },
  { id: 'queixo_pontudo', label: 'Queixo pontudo', sex: 'any', shape: 'vshape', jaw: 0.35, chin: 0.644, cheekbones: 0.3, hw: 0.97, fh: 1.042, eyes: 'upturned', eyeSize: 0.5, eyeSpacing: 0.4, eyeTilt: 0.8, brows: 'arched', browAngle: 0.7, browThick: 0.2, nose: 'pointed', noseSize: 0.7, noseWidth: 0.18, mouth: 'pout', mouthWidth: 0.4, lips: 0.6 },
  { id: 'olhar_vivo', label: 'Olhar vivo', sex: 'any', shape: 'oval', jaw: 0.5, chin: 0.5, cheekbones: 0.7, hw: 1, fh: 1, eyes: 'big', eyeSize: 1.0, eyeSpacing: 0.6, eyeTilt: 0.7, brows: 'arched', browAngle: 0.75, browThick: 0.45, nose: 'button', noseSize: 0.35, noseWidth: 0.5, mouth: 'grin', mouthWidth: 0.9, lips: 0.8 },
  { id: 'cinico', label: 'Cínico', sex: 'any', shape: 'diamond', jaw: 0.56, chin: 0.53, cheekbones: 0.5, hw: 1, fh: 1, eyes: 'monolid', eyeSize: 0.25, eyeSpacing: 0.4, eyeTilt: 0.2, brows: 'angled', browAngle: 0.15, browThick: 0.55, nose: 'pointed', noseSize: 0.8, noseWidth: 0.25, mouth: 'pout', mouthWidth: 0.25, lips: 0.25, marks: ['scar_lip'] },
  { id: 'severo', label: 'Severo', sex: 'any', shape: 'long', jaw: 0.59, chin: 0.56, cheekbones: 0.7, hw: 1.006, fh: 1.012, eyes: 'deep', eyeSize: 0.35, eyeSpacing: 0.42, eyeTilt: 0.4, brows: 'bold', browAngle: 0.15, browThick: 0.9, nose: 'aquiline', noseSize: 0.7, noseWidth: 0.45, mouth: 'thin', mouthWidth: 0.4, lips: 0.2 },
  { id: 'bobo', label: 'Bobo', sex: 'any', shape: 'round', jaw: 0.47, chin: 0.455, cheekbones: 0.8, hw: 1.024, fh: 0.988, eyes: 'round', eyeSize: 0.95, eyeSpacing: 0.78, eyeTilt: 0.5, brows: 'worried', browAngle: 0.75, browThick: 0.3, nose: 'snub', noseSize: 0.3, noseWidth: 0.7, mouth: 'grin', mouthWidth: 0.85, lips: 0.6 },
  { id: 'nobre', label: 'Nobre', sex: 'any', shape: 'oval', jaw: 0.545, chin: 0.56, cheekbones: 0.85, hw: 0.988, fh: 1.018, eyes: 'almond', eyeSize: 0.72, eyeSpacing: 0.42, eyeTilt: 0.85, brows: 'arched', browAngle: 0.9, browThick: 0.15, nose: 'aquiline', noseSize: 0.95, noseWidth: 0.2, mouth: 'thin', mouthWidth: 0.25, lips: 0.3 },
  { id: 'rude', label: 'Rude', sex: 'masc', shape: 'triangle', jaw: 0.62, chin: 0.53, cheekbones: 0.4, hw: 1.036, fh: 0.976, eyes: 'hooded', eyeSize: 0.3, eyeSpacing: 0.45, eyeTilt: 0.4, brows: 'bushy', browAngle: 0.3, browThick: 1.0, nose: 'wide', noseSize: 0.55, noseWidth: 0.95, mouth: 'wide', mouthWidth: 0.75, lips: 0.4, marks: ['scar_eye_r'] },
  { id: 'doce_velha', label: 'Doce (idosa)', sex: 'fem', old: true, shape: 'oval', jaw: 0.44, chin: 0.485, cheekbones: 0.55, hw: 0.994, fh: 1.006, eyes: 'downturned', eyeSize: 0.55, eyeSpacing: 0.55, eyeTilt: 0.3, brows: 'natural', browAngle: 0.4, browThick: 0.3, nose: 'straight', noseSize: 0.5, noseWidth: 0.4, mouth: 'medium', mouthWidth: 0.5, lips: 0.4, marks: ['wrinkles'] },
  { id: 'magro', label: 'Magro', sex: 'any', shape: 'long', jaw: 0.395, chin: 0.59, cheekbones: 0.05, hw: 0.952, fh: 1.06, eyes: 'deep', eyeSize: 0.4, eyeSpacing: 0.4, eyeTilt: 0.5, brows: 'straight', browAngle: 0.5, browThick: 0.25, nose: 'aquiline', noseSize: 0.9, noseWidth: 0.15, mouth: 'thin', mouthWidth: 0.3, lips: 0.2 },
  { id: 'gordinho', label: 'Gordinho', sex: 'any', shape: 'round', jaw: 0.65, chin: 0.38, cheekbones: 1.0, hw: 1.06, fh: 0.952, eyes: 'round', eyeSize: 0.8, eyeSpacing: 0.75, eyeTilt: 0.5, brows: 'natural', browAngle: 0.5, browThick: 0.6, nose: 'snub', noseSize: 0.1, noseWidth: 0.9, mouth: 'full', mouthWidth: 0.95, lips: 0.9 },
  { id: 'quadrado_velho', label: 'Quadrado (velho)', sex: 'masc', old: true, shape: 'square', jaw: 0.65, chin: 0.62, cheekbones: 0.3, hw: 1.006, fh: 1.03, eyes: 'hooded', eyeSize: 0.35, eyeSpacing: 0.5, eyeTilt: 0.35, brows: 'bushy', browAngle: 0.8, browThick: 0.85, nose: 'broad', noseSize: 0.85, noseWidth: 1.0, mouth: 'thin', mouthWidth: 0.4, lips: 0.1, marks: ['wrinkles'] },
  { id: 'pera', label: 'Pera', sex: 'fem', shape: 'pear', jaw: 0.635, chin: 0.44, cheekbones: 0.2, hw: 1.045, fh: 0.985, eyes: 'almond', eyeSize: 0.55, eyeSpacing: 0.35, eyeTilt: 0.55, brows: 'angled', browAngle: 0.3, browThick: 0.15, nose: 'button', noseSize: 0.3, noseWidth: 0.6, mouth: 'full', mouthWidth: 0.6, lips: 0.9 },
  { id: 'coracao_fem', label: 'Coração', sex: 'fem', shape: 'heart', jaw: 0.365, chin: 0.53, cheekbones: 0.9, hw: 0.97, fh: 1.015, eyes: 'upturned', eyeSize: 0.7, eyeSpacing: 0.65, eyeTilt: 0.75, brows: 'arched', browAngle: 0.8, browThick: 0.1, nose: 'pointed', noseSize: 0.45, noseWidth: 0.1, mouth: 'heart', mouthWidth: 0.3, lips: 0.95 },
  { id: 'diamante', label: 'Diamante', sex: 'any', shape: 'diamond', jaw: 0.35, chin: 0.44, cheekbones: 1.0, hw: 1, fh: 1, eyes: 'narrow', eyeSize: 0.45, eyeSpacing: 0.3, eyeTilt: 0.5, brows: 'sharp', browAngle: 0.2, browThick: 0.6, nose: 'straight', noseSize: 0.35, noseWidth: 0.5, mouth: 'small', mouthWidth: 0.2, lips: 0.3 },
  { id: 'triangulo_largo', label: 'Maxila larga', sex: 'masc', shape: 'triangle', jaw: 0.65, chin: 0.47, cheekbones: 0.1, hw: 1.012, fh: 1, eyes: 'narrow', eyeSize: 0.6, eyeSpacing: 0.6, eyeTilt: 0.4, brows: 'straight', browAngle: 0.45, browThick: 0.7, nose: 'wide', noseSize: 0.5, noseWidth: 0.85, mouth: 'wide', mouthWidth: 1.0, lips: 0.45 },
  { id: 'alongado_jovem', label: 'Alongado (jovem)', sex: 'any', shape: 'long', jaw: 0.47, chin: 0.5, cheekbones: 0.6, hw: 0.964, fh: 1.054, eyes: 'almond', eyeSize: 0.8, eyeSpacing: 0.6, eyeTilt: 0.6, brows: 'thin', browAngle: 0.6, browThick: 0.2, nose: 'straight', noseSize: 0.6, noseWidth: 0.2, mouth: 'small', mouthWidth: 0.3, lips: 0.6 },
  { id: 'oval_comum', label: 'Oval', sex: 'any', shape: 'oval', jaw: 0.5, chin: 0.5, cheekbones: 0.5, hw: 0.994, fh: 1.009, eyes: 'almond', eyeSize: 0.42, eyeSpacing: 0.42, eyeTilt: 0.62, brows: 'natural', browAngle: 0.6, browThick: 0.4, nose: 'straight', noseSize: 0.38, noseWidth: 0.55, mouth: 'medium', mouthWidth: 0.55, lips: 0.45 },
  { id: 'sorriso_largo', label: 'Sorriso largo', sex: 'fem', shape: 'oval', jaw: 0.5, chin: 0.47, cheekbones: 0.8, hw: 1.012, fh: 0.994, eyes: 'big', eyeSize: 0.85, eyeSpacing: 0.7, eyeTilt: 0.6, brows: 'thin', browAngle: 0.7, browThick: 0.3, nose: 'button', noseSize: 0.4, noseWidth: 0.5, mouth: 'grin', mouthWidth: 1.0, lips: 0.9, freckles: 0.9 },
  { id: 'pesada_velha', label: 'Rosto caído (idosa)', sex: 'fem', old: true, shape: 'round', jaw: 0.47, chin: 0.56, cheekbones: 0.4, hw: 1.03, fh: 1.036, eyes: 'downturned', eyeSize: 0.4, eyeSpacing: 0.6, eyeTilt: 0.2, brows: 'worried', browAngle: 0.65, browThick: 0.4, nose: 'broad', noseSize: 0.7, noseWidth: 0.8, mouth: 'pout', mouthWidth: 0.5, lips: 0.4, marks: ['wrinkles'] },
  { id: 'jovem_masc', label: 'Jovem', sex: 'masc', shape: 'oval', jaw: 0.44, chin: 0.44, cheekbones: 0.5, hw: 0.976, fh: 0.988, eyes: 'big', eyeSize: 0.8, eyeSpacing: 0.55, eyeTilt: 0.5, brows: 'thin', browAngle: 0.2, browThick: 0.2, nose: 'button', noseSize: 0.2, noseWidth: 0.3, mouth: 'medium', mouthWidth: 0.4, lips: 0.5 },
  { id: 'malandro', label: 'Malandro', sex: 'masc', shape: 'diamond', jaw: 0.47, chin: 0.605, cheekbones: 0.7, hw: 0.988, fh: 1.006, eyes: 'monolid', eyeSize: 0.3, eyeSpacing: 0.35, eyeTilt: 0.8, brows: 'angled', browAngle: 0.8, browThick: 0.7, nose: 'pointed', noseSize: 0.6, noseWidth: 0.3, mouth: 'pout', mouthWidth: 0.5, lips: 0.3, marks: ['scar_eye_r'] },
  { id: 'batata', label: 'Batata', sex: 'any', shape: 'pear', jaw: 0.56, chin: 0.365, cheekbones: 0.9, hw: 1.06, fh: 0.958, eyes: 'round', eyeSize: 0.9, eyeSpacing: 0.85, eyeTilt: 0.5, brows: 'natural', browAngle: 0.5, browThick: 0.4, nose: 'snub', noseSize: 0.15, noseWidth: 0.75, mouth: 'small', mouthWidth: 0.15, lips: 0.4 },
  { id: 'fina_fem', label: 'Fina', sex: 'fem', shape: 'long', jaw: 0.35, chin: 0.41, cheekbones: 0.1, hw: 0.94, fh: 1.06, eyes: 'narrow', eyeSize: 0.3, eyeSpacing: 0.45, eyeTilt: 0.25, brows: 'thin', browAngle: 0.1, browThick: 0.02, nose: 'straight', noseSize: 0.8, noseWidth: 0.1, mouth: 'thin', mouthWidth: 0.12, lips: 0.35 },
  { id: 'bruto', label: 'Bruto', sex: 'masc', shape: 'square', jaw: 0.65, chin: 0.65, cheekbones: 1.0, hw: 1.06, fh: 0.97, eyes: 'narrow', eyeSize: 0.2, eyeSpacing: 0.3, eyeTilt: 0.4, brows: 'bold', browAngle: 0.1, browThick: 1.0, nose: 'broad', noseSize: 0.9, noseWidth: 1.0, mouth: 'wide', mouthWidth: 0.95, lips: 0.1, marks: ['scar_forehead'] },
  { id: 'sereno', label: 'Sereno', sex: 'any', shape: 'oval', jaw: 0.44, chin: 0.455, cheekbones: 0.55, hw: 0.988, fh: 0.994, eyes: 'deep', eyeSize: 0.34, eyeSpacing: 0.55, eyeTilt: 0.38, brows: 'straight', browAngle: 0.35, browThick: 0.3, nose: 'button', noseSize: 0.22, noseWidth: 0.62, mouth: 'small', mouthWidth: 0.3, lips: 0.7 },
];
const PRESET_V3_BY_ID = Object.fromEntries(FACE_PRESETS_V3.map(p => [p.id, p]));
/** Ajuste da mesa "Rostos novos (anime) em NPCs gerados" (room.settings.faceV3Npc2; padrão DESLIGADO; o mestre liga quando quiser). Sem mesa carregada: desligado. */
export function npcFaceV3On() {
  try { return globalThis.vtt?.store?.state?.settings?.faceV3Npc2 === true; } catch { return false; }
}
/** Sorteia os traços do rosto fv 3 em rec (muta). Mesmo fluxo de faceV2 (não consome rnd() da receita). */
export function faceV3(rec, seed, raceId = null, opts = {}) {
  const rnd = FACE_HASH(Math.imul((seed >>> 0) || 1, 2654435761) >>> 0);
  const f = rec.face, rf = RACE_FACE[raceId] || null;
  const one = l => l[Math.floor(rnd() * l.length)];
  const jit = (v, s) => Math.max(0, Math.min(1, v + (rnd() - 0.5) * 2 * s));
  f.fv = 3;
  const P = PRESET_V3_BY_ID[opts.presetId] || pickPreset(rnd, rec, raceId, FACE_PRESETS_V3);
  f.preset = P.id;
  f.shape = P.shape;
  f.eyes = P.eyes; f.brows = P.brows; f.mouth = P.mouth; f.nose = P.nose;
  f.jaw = jit(P.jaw, 0.06); f.chin = jit(P.chin, 0.06); f.cheekbones = jit(P.cheekbones, 0.06);
  f.hw = +(P.hw + (rnd() - 0.5) * 0.02).toFixed(3); f.fh = +(P.fh + (rnd() - 0.5) * 0.02).toFixed(3); // V8 P-FACE: variação menor (0,04 -> 0,02)
  f.eyeSize = jit(P.eyeSize, 0.06); f.eyeSpacing = jit(P.eyeSpacing, 0.05); f.eyeTilt = jit(P.eyeTilt, 0.05);
  f.browAngle = jit(P.browAngle, 0.05); f.browThick = jit(P.browThick, 0.06);
  f.noseSize = jit(P.noseSize, 0.06); f.noseWidth = jit(P.noseWidth, 0.06); f.mouthWidth = jit(P.mouthWidth, 0.06);
  f.lips = jit(P.lips, 0.06);
  f.freckles = P.freckles != null ? jit(P.freckles, 0.1) : rnd() < 0.25 ? jit(0.5, 0.4) : 0;
  if (rf?.ears) f.ears = rf.ears;
  const marks = opts.keepMarks ? [...(rec.marks || [])] : (rec.marks || []).filter(m => !FACE_MARKS.includes(m) && m !== 'wrinkles');
  if (!opts.keepMarks && rec.body.age > 0.6 && rnd() < 0.6) marks.push('wrinkles');
  if (P.marks) for (const m of P.marks) marks.push(m);
  if (!opts.keepMarks && rnd() < 0.3) marks.push(one(FACE_MARKS));
  rec.marks = [...new Set(marks)].slice(0, 12);
  return rec;
}
/** Escolhe um preset (sem consumir rnd() da receita): sexo, idade e raça dão peso. list: FACE_PRESETS (fv 2) ou FACE_PRESETS_V3. */
function pickPreset(rnd, rec, raceId, list = FACE_PRESETS) {
  const fem = rec.base === 'fem';
  const sex = fem ? 'fem' : 'masc';
  const old = rec.body.age > 0.6;
  const weighted = list.filter(p => p.sex === 'any' || p.sex === sex).map(p => {
    let w = 1;
    if (p.old) w *= old ? 3 : 0.4;
    if (raceId && RACE_PRESET[raceId]?.includes(p.id)) w *= 4;
    return [p, w];
  });
  const total = weighted.reduce((a, [, w]) => a + w, 0);
  let x = rnd() * total;
  for (const [p, w] of weighted) { x -= w; if (x <= 0) return p; }
  return weighted[weighted.length - 1][0];
}
/** Presets que a raça favorece (peso 4 ao sortear). */
export const RACE_PRESET = { elfo: ['nobre', 'delicado', 'queixo_pontudo'], anao: ['durao', 'rude', 'severo'], halfling: ['redondo', 'doce', 'bobo'], draconato: ['anguloso', 'severo'], tiferino: ['cinico', 'queixo_pontudo', 'cansado'] };
RACE_PRESET.tiefling = RACE_PRESET.tiferino;
/** Sorteia os traços do rosto (fv 2) em rec (muta). Não mexe em corpo, roupa, cabelo nem cor de olho. */
export function faceV2(rec, seed, raceId = null, opts = {}) {
  const rnd = FACE_HASH(Math.imul((seed >>> 0) || 1, 2654435761) >>> 0);
  const f = rec.face, rf = RACE_FACE[raceId] || null;
  const one = l => l[Math.floor(rnd() * l.length)];
  const jit = (v, s) => Math.max(0, Math.min(1, v + (rnd() - 0.5) * 2 * s));
  f.fv = 2;
  // opts.presetId: escolhe o preset (criador); opts.keepMarks: atualização de ficha antiga mantém as marcas do usuário
  const P = PRESET_BY_ID[opts.presetId] || pickPreset(rnd, rec, raceId);
  f.preset = P.id;
  // variação pequena por semente dentro do preset (traços enumerados ficam como no preset)
  f.shape = P.shape;
  f.eyes = P.eyes; f.brows = P.brows; f.mouth = P.mouth; f.nose = P.nose;
  f.jaw = jit(P.jaw, 0.06); f.chin = jit(P.chin, 0.06); f.cheekbones = jit(P.cheekbones, 0.06);
  f.hw = +(P.hw + (rnd() - 0.5) * 0.02).toFixed(3); f.fh = +(P.fh + (rnd() - 0.5) * 0.02).toFixed(3); // V8 P-FACE: variação menor (0,04 -> 0,02)
  f.eyeSize = jit(P.eyeSize, 0.06); f.eyeSpacing = jit(P.eyeSpacing, 0.05); f.browThick = jit(P.browThick, 0.06);
  f.noseSize = jit(P.noseSize, 0.06); f.noseWidth = jit(P.noseWidth, 0.06); f.mouthWidth = jit(P.mouthWidth, 0.06);
  f.lips = jit(P.lips, 0.06);
  // V8 G8 (fv 2): silhueta — largura da maçã, ângulo da mandíbula (suave→angular) e largura do queixo (estreito→largo)
  // V8 H (fv 2): todo preset usa o perfil oval; sem parâmetros próprios, maçã/mandíbula/queixo saem das maçãs e do jaw/chin do preset
  f.apple = P.apple ?? Math.min(1.2, Math.max(0.8, 0.85 + 0.35 * P.cheekbones));
  f.jawAng = P.jawAng ?? Math.min(1, Math.max(0, 0.15 + 0.6 * P.jaw));
  f.chinW = P.chinW ?? Math.min(1, Math.max(0, 0.2 + 0.6 * P.chin));
  f.silhouette = true;
  f.freckles = P.freckles != null ? jit(P.freckles, 0.1) : rnd() < 0.25 ? jit(0.5, 0.4) : 0;
  if (rf?.ears) f.ears = rf.ears;
  const marks = opts.keepMarks ? [...(rec.marks || [])] : (rec.marks || []).filter(m => !FACE_MARKS.includes(m) && m !== 'wrinkles');
  if (!opts.keepMarks && rec.body.age > 0.6 && rnd() < 0.6) marks.push('wrinkles');
  if (P.marks) for (const m of P.marks) marks.push(m);
  if (!opts.keepMarks && rnd() < 0.3) marks.push(one(FACE_MARKS));
  rec.marks = [...new Set(marks)].slice(0, 12);
  return rec;
}
/**
 * Criador (aba Rosto): aplica um preset escolhido (fv 2). Mesma semente = mesma variação dentro do preset; corpo,
 * roupa, cabelo e cor não mudam. Devolve uma cópia normalizada.
 */
export function faceWithPreset(recipe, presetId, seed = null, fv = null) {
  const r = clone(normalize(recipe));
  const v = fv ?? (r.face.fv === 3 ? 3 : 2); // V8 fv 3: sem fv explícito, segue a receita (fv 3) ou usa fv 2 (como antes)
  if (v === 3) faceV3(r, seed ?? r.seed, r.race?.id || null, { presetId: PRESET_V3_BY_ID[presetId] ? presetId : null });
  else faceV2(r, seed ?? r.seed, r.race?.id || null, { presetId: PRESET_BY_ID[presetId] ? presetId : null });
  return normalize(r);
}
/** Criador "Limpar": volta ao rosto automático da semente (preset sorteado pelo sexo, idade e raça), com contorno 100%. */
/**
 * V7 face9: referência das miniaturas do criador (aba Rosto), por sexo. Corpo, pele, roupa e cabelo fixos e neutros
 * (sem chapéu, máscara, óculos, colar, bolsa nem arma; camiseta cinza e cabelo curto), para que só o rosto varie.
 */
export function faceThumbRef(sex) {
  const r = clone(normalize(randomRecipe(4242, { base: sex === 'fem' ? 'fem' : 'masc', era: 'moderno' })));
  r.body.skin = '#c58660';
  r.hair = { ...r.hair, style: sex === 'fem' ? 'slick' : 'bald', color: '#2e2018', highlight: '', facial: 'none', facialColor: '', browColor: '', neon: false, salt: 0 };
  for (const k of Object.keys(r.acc)) r.acc[k] = { id: 'none' };
  r.clothes = { ...r.clothes, top: { id: 'tshirt', color: '#8a909c' }, outer: { id: 'none' }, armor: { id: 'none' }, shoulders: { id: 'none' }, gloves: { id: 'none' } };
  r.weapons = [];
  return normalize(r);
}
export function faceAuto(recipe) {
  const r = clone(normalize(recipe));
  if (r.face.fv === 3) faceV3(r, r.seed, r.race?.id || null); // V8 fv 3: "Limpar" mantém o estilo anime
  else faceV2(r, r.seed, r.race?.id || null);
  return normalize(r);
}
/**
 * Ficha antiga (fv 1) -> fv 2 pela mesma semente. Mantém as marcas do usuário (cicatrizes, pintas, tatuagens, rugas);
 * o resto do rosto (formato, olhos, boca, nariz) vem do sorteio da semente, como no rosto novo.
 */
export function upgradeFace(recipe) {
  const r = clone(normalize(recipe));
  if (r.face.fv === 2) return normalize(r);
  faceV2(r, r.seed, r.race?.id || null, { keepMarks: true });
  return normalize(r);
}
/** Lista de presets para os chips do criador. filter: { sex: 'fem'|'masc'|'', age: 'jovem'|'velho'|'', race: id|'' }. */
export function facePresetList({ sex = '', age = '', race = '', fv = 2 } = {}) {
  return (fv === 3 ? FACE_PRESETS_V3 : FACE_PRESETS).filter(p => (!sex || p.sex === 'any' || p.sex === sex) && (!age || (age === 'velho' ? !!p.old : !p.old)) && (!race || !!RACE_PRESET[race]?.includes(p.id)));
}
/** "Sortear rosto" (criador): novo rosto (fv 2) da mesma receita, sem mexer em corpo, roupa, cabelo ou cor. */
export function randomFace(recipe, seed = Math.floor(Math.random() * 1e9)) {
  const r = clone(normalize(recipe));
  faceV2(r, seed, r.race?.id || null);
  return normalize(r);
}
export function randomRecipe(seed = Math.floor(Math.random() * 1e9), opts = {}) {
  const rec = clone(randomRecipeBase(seed, opts));
  // V7 Z: rosto novo (fv 2), sem consumir rnd(). V8 fv 3: opts.face 3 (criador) ou, sem opts, o ajuste da mesa (NPCs, padrão ligado)
  const fv = opts.face ?? (npcFaceV3On() ? 3 : 2);
  if (fv === 3) faceV3(rec, seed, opts.race || null);
  else faceV2(rec, seed, opts.race || null);
  return normalize(rec);
}
function randomRecipeBase(seed = Math.floor(Math.random() * 1e9), opts = {}) {
  let a = (seed >>> 0) || 1;
  const rnd = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const one = l => l[Math.floor(rnd() * l.length)];
  const base = opts.base || one(['masc', 'masc', 'fem', 'fem', 'andro']);
  const r = clone(DEFAULT_RECIPE);
  r.seed = (seed % 1e9) || 1;
  r.base = base;
  const bp = BASE_PRESETS[base];
  const jit = (v, s = 0.18) => Math.max(0, Math.min(1, v + (rnd() - 0.5) * 2 * s));
  for (const [k, v] of Object.entries(bp.body)) r.body[k] = jit(v, k === 'breasts' && base === 'masc' ? 0 : 0.2);
  for (const [k, v] of Object.entries(bp.face)) r.face[k] = jit(v);
  r.body.skin = one(PALETTES.skin.slice(0, 12));
  r.body.height = +((base === 'fem' ? 1.64 : 1.76) + (rnd() - 0.5) * 0.22).toFixed(2);
  r.body.weight = jit(0.3, 0.3); r.body.age = jit(0.32, 0.3); r.body.legs = jit(0.5, 0.15);
  applyBodyType(r, opts.bodyType || bodyTypeFor(seed, base)); // V7 (46, C3c): tipo de corpo (sem consumir rnd)
  r.face.shape = one(OPTIONS.faceShape)[0];
  r.face.eyes = one(OPTIONS.eyes)[0];
  r.face.eyeColor = one(PALETTES.eyes.slice(0, 11));
  r.face.brows = one(OPTIONS.brows.slice(0, 7))[0];
  r.face.nose = one(OPTIONS.nose)[0];
  r.face.mouth = one(OPTIONS.mouth)[0];
  r.face.noseSize = jit(0.5); r.face.eyeSize = jit(0.5); r.face.cheekbones = jit(0.5);
  r.face.freckles = rnd() < 0.15 ? jit(0.5, 0.4) : 0;
  r.face.ears = rnd() < 0.06 ? 'pointed' : 'normal';
  const longish = HAIRSTYLES.filter(h => h.len >= 2 && !h.era).map(h => h.id), short = HAIRSTYLES.filter(h => h.len <= 1 && !h.era).map(h => h.id);
  const bald = new Set(['balding', 'receding_short', 'bald']); // V7 (46): calvície só em homens mais velhos
  const shortM = short.filter(x => !bald.has(x)), shortF = short.filter(x => !bald.has(x) && x !== 'shaved');
  r.hair.style = base === 'fem' ? (rnd() < 0.82 ? one(longish) : one(shortF)) : (rnd() < 0.8 ? one(shortM) : one(longish));
  if (base !== 'fem' && r.body.age > 0.55 && rnd() < 0.45) r.hair.style = one(['balding', 'receding_short', 'receding_short', 'bald']);
  const darkSkin = ['#7a452b', '#5f3420', '#4a2718', '#3a1e13', '#93583a'].includes(r.body.skin);
  r.hair.color = r.body.age > 0.85 ? one(['#c9c9c9', '#8a8a8a', '#f4efe6', '#a8a29a']) : r.body.age > 0.6 && rnd() < 0.5 ? one(['#8a8078', '#a8a29a', '#6e655c']) : one(darkSkin ? PALETTES.hair.slice(0, 5) : PALETTES.hair.slice(0, 15));
  if (darkSkin && rnd() < 0.35) r.hair.style = one(['afro', 'dreads', 'dreads_short', 'boxbraids', 'cornrows', 'curly_short', 'afro_puff', 'buzz']);
  r.hair.facial = base === 'masc' && rnd() < 0.55 ? one(OPTIONS.facialHair.slice(1))[0] : 'none';
  if (rnd() < 0.08) r.hair.highlight = one(PALETTES.hair.slice(17));
  r.marks = rnd() < 0.25 ? [one(MARKS)[0]] : [];
  const era = opts.era || one(['moderno', 'moderno', 'medieval']);
  const themed = era === 'feudal' || era === 'cyberpunk';
  const sets = OUTFIT_SETS.filter(s => s.era === era || (!themed && s.era === 'todos')).filter(s => base === 'fem' || !['gala', 'idol_holo', 'onna_musha', 'vestido_leve', 'social_fem', 'gueixa', 'florido'].includes(s.id));
  const set = one(sets);
  r.clothes = { top: { id: 'none' }, outer: { id: 'none' }, armor: { id: 'none' }, shoulders: { id: 'none' }, bottom: { id: 'none' }, shoes: { id: 'barefoot' }, gloves: { id: 'none' } };
  r.acc = { bag: { id: 'none' }, hat: { id: 'none' }, glasses: { id: 'none' }, mask: { id: 'none' }, neck: { id: 'none' }, ears: { id: 'none' }, back: { id: 'none' }, belt: { id: 'none' }, wrist: { id: 'none' }, implant: { id: 'none' }, cyberarm: { id: 'none' }, cyberleg: { id: 'none' } };
  if (era === 'feudal') {
    r.hair.style = base === 'fem' ? one(['bun', 'hime', 'long', 'ponytail', 'samurai_long', 'topknot']) : one(['chonmage', 'chonmage', 'samurai_long', 'topknot', 'buzz', 'manbun']);
    r.hair.color = one(PALETTES.hair.slice(0, r.body.age > 0.8 ? 16 : 4));
    r.hair.highlight = '';
    if (base === 'masc') r.hair.facial = rnd() < 0.5 ? one(['mustache', 'goatee', 'stubble', 'full', 'vandyke']) : 'none';
  } else if (era === 'cyberpunk') {
    r.hair.style = base === 'fem' ? one(['bob', 'pixie', 'cyber_undercut', 'twinbuns', 'high_ponytail', 'long_bangs', 'bob_side']) : one(['undercut', 'cyber_undercut', 'mohawk', 'spiky', 'buzz', 'fauxhawk', 'slick']);
    if (rnd() < 0.55) { r.hair.color = one(PALETTES.neon.slice(0, 5)); r.hair.neon = rnd() < 0.7; }
    else if (rnd() < 0.4) r.hair.highlight = one(PALETTES.neon.slice(0, 5));
  }
  const out = applyOutfit(normalize(r), set.id, { extras: themed });
  if (era === 'cyberpunk') {
    if (out.acc.implant.id === 'none' && rnd() < 0.55) out.acc.implant = { id: one(['face_lines', 'cyber_eye', 'jaw_plate', 'neck_port', 'led_eyes']), color: one(PALETTES.neon.slice(0, 6)) };
    if (out.acc.cyberarm.id === 'none' && rnd() < 0.2) out.acc.cyberarm = { id: one(['left', 'right']), color: one(['#8a8f97', '#3a3d44', '#d4d8de', '#1a1a1e']) };
  }
  if (themed) { if (!out.weapons.length && rnd() < 0.4) { const w = era === 'feudal' ? one(['katana', 'wakizashi', 'naginata', 'yumi']) : one(['pistol', 'smg', 'mono_katana']); out.weapons = [{ type: w, mount: WEAPON_INFO[w].mount, color: w === 'mono_katana' ? '#7fd0ff' : '#c9ced6' }]; } out.name = opts.name || out.name; return normalize(out); }
  // variações de cor
  const cl = PALETTES.cloth;
  if (rnd() < 0.6 && out.clothes.top.id !== 'none') out.clothes.top.color = one(cl);
  if (rnd() < 0.5 && out.clothes.outer.id !== 'none') out.clothes.outer.color = one(cl.slice(0, 12).concat(cl.slice(17, 28)));
  if (rnd() < 0.4 && out.clothes.bottom.id !== 'none' && !['greaves_plate'].includes(out.clothes.bottom.id)) out.clothes.bottom.color = one(cl);
  if (rnd() < 0.25 && out.acc.glasses.id === 'none') out.acc.glasses = { id: one(['round', 'rect', 'sunglasses', 'aviator']), color: '#14161c' };
  if (rnd() < 0.3 && out.acc.neck.id === 'none') out.acc.neck = { id: one(['pendant', 'chain', 'dogtags', 'choker', 'cross']), color: '#d9b04a' };
  if (rnd() < 0.3 && out.acc.ears.id === 'none') out.acc.ears = { id: one(['studs', 'hoops']), color: '#d4d8de' };
  if (rnd() < 0.12 && out.acc.bag?.id === 'none') out.acc.bag = { id: one(['shoulder', 'messenger', 'fanny']), color: one(['#5a3a22', '#14161c', '#c8b08a', '#3a4a66']) }; // V7 (C2b)
  if (rnd() < 0.35) { const w = era === 'medieval' ? one(['sword', 'axe', 'spear', 'dagger', 'bow', 'mace']) : one(['pistol', 'revolver', 'knife', 'shotgun', 'bat', 'machete']); out.weapons = [{ type: w, mount: WEAPON_INFO[w].mount, color: '#c9ced6' }]; }
  out.name = opts.name || out.name;
  return normalize(out);
}

/** A receita é simétrica (pode espelhar o lado oposto do billboard)? */
export function isSymmetric(r) {
  if (r.weapons?.length) return false;
  if (r.acc?.neck?.id === 'arm_sling') return false; // W4 (hospital, item 30): a tipoia é só do lado esquerdo
  if ((r.marks || []).some(m => /_(l|r)$|scar_cheek|scar_eye|scar_lip|tat_face|tat_neck|stitches|burn|mole|sigil|scar_arm|scar_chest/.test(m))) return false;
  if (['eyepatch_l', 'eyepatch_r', 'monocle'].includes(r.acc?.glasses?.id) || /eyepatch/.test(r.acc?.mask?.id || '')) return false;
  if (['sidepart', 'bob_side', 'pixie', 'emo', 'long_wavy', 'undercut', 'fauxhawk', 'crew'].includes(r.hair?.style)) return false;
  { const hp = hairById(r.hair?.style)?.p; if (hp && (hp.part === 'side' || ['side', 'side_long', 'eye', 'swoop'].includes(hp.fringe))) return false; } // V7 (46): risca/franja de lado
  if (['cap_back', 'cap'].includes(r.acc?.hat?.id)) return true;
  if (r.face?.nose === 'crooked' || r.face?.brows === 'scarred') return false;
  if (['quiver', 'backpack'].includes(r.acc?.back?.id)) return true;
  if (['wrist'].some(s => r.acc?.[s]?.id && r.acc[s].id !== 'none')) return false;
  if (['face_lines', 'cyber_eye', 'jaw_plate', 'neck_port'].includes(r.acc?.implant?.id) || ['left', 'right'].includes(r.acc?.cyberarm?.id)) return false;
  if (['hud_monocle', 'kitsune'].includes(r.acc?.glasses?.id) || r.acc?.mask?.id === 'kitsune') return false;
  return true;
}
