// V6 (item 26) — NPCs "easter egg": personagens de séries/jogos populares que aparecem RARAMENTE entre os NPCs gerados.
// Dados puros (sem THREE/DOM): usados pelo cliente (npc/easterEggs.js: sorteio, aparência no boneco) e pelo servidor
// (server/mods/easterEggs.js: ficha coerente e ajustes do mestre). Aparência = remendo da receita do boneco 2.5D
// (characters/catalog.js) — cabelo, barba, roupa, cores e acessórios marcantes; nenhuma imagem de terceiros.
// Época: séries modernas aparecem em mapas modernos (e cyberpunk); Assassin's Creed em mapas medievais/feudais/fantasia.
// V8 G5: aparência refeita com os presets de rosto (FACE_PRESETS, fv 2), o catálogo de cabelo novo e os conjuntos de
// roupa (OUTFIT_SETS). Mesas antigas guardam a receita pronta (fv 1): o remendo novo só vale para quem é sorteado depois.

/** Séries: elenco (ordem = prioridade quando o grupo precisa de menos gente) e épocas em que podem aparecer. */
export const EGG_SERIES = {
  mentalist: { label: 'The Mentalist', icon: '🫖', eras: ['moderno', 'cyberpunk'], cast: ['jane', 'lisbon', 'rigsby', 'vanpelt', 'cho'] },
  house: { label: 'House M.D.', icon: '🩺', eras: ['moderno', 'cyberpunk'], cast: ['house', 'cuddy', 'wilson', 'foreman', 'chase', 'cameron'] },
  sherlock: { label: 'Sherlock', icon: '🔍', eras: ['moderno', 'cyberpunk'], cast: ['sherlock', 'watson'] },
  lucifer: { label: 'Lucifer', icon: '😈', eras: ['moderno', 'cyberpunk'], cast: ['lucifer', 'chloe'] },
  assassins: { label: "Assassin's Creed", icon: '🦅', eras: ['medieval', 'feudal', 'fantasia'], cast: ['ezio', 'altair', 'connor', 'edward', 'arno', 'jacob', 'evie'] },
};

/** Ajustes padrão (room.state.settings.easterEggs): solo/group = "1 em N"; series[id] = false desliga a série. */
export const EGG_DEFAULTS = { on: true, solo: 100, group: 100, series: {} };
export const eggCfg = settings => {
  const s = settings?.easterEggs || {};
  const n = (v, d) => (Number.isFinite(+v) && +v >= 1 ? Math.round(+v) : d);
  return { on: s.on !== false, solo: n(s.solo, 100), group: n(s.group, 100), series: { ...(s.series || {}) } };
};

// ---------------------------------------------------------------- atalhos de receita
const top = (id, color, color2) => ({ id, color, ...(color2 ? { color2 } : {}) });
const NONE = { id: 'none' };
/** Roupa completa (slots que faltam ficam vazios). */
const wear = o => ({ top: NONE, outer: NONE, armor: NONE, shoulders: NONE, bottom: NONE, shoes: { id: 'dress_shoes', color: '#14161c' }, gloves: NONE, ...o });
const acc = o => ({ hat: NONE, glasses: NONE, mask: NONE, neck: NONE, ears: NONE, back: NONE, belt: NONE, wrist: NONE, implant: NONE, cyberarm: NONE, cyberleg: NONE, ...o });
// Assassinos (conjunto "assassino" de OUTFIT_SETS): capuz com bico, braçadeiras (lâmina oculta), faixa na cintura
const assassin = (o = {}) => ({
  clothes: wear({ top: top('tunic', '#ece8de'), bottom: top('trousers_med', '#4a4f55'), shoes: { id: 'med_boots', color: '#3a2418' }, gloves: { id: 'bracers', color: '#5a3a22' }, ...(o.clothes || {}) }),
  acc: acc({ hat: { id: o.plainHood ? 'hood' : 'hood_beak', color: o.hood || '#ece8de' }, belt: { id: 'sash', color: o.sash || '#8e1d22' }, ...(o.acc || {}) }), // V7 (46): capuz com bico
});

/**
 * Personagens: name, series, base (corpo), job (ocupação), bio (ficha), stats (atributos em destaque na ficha, em ordem:
 * for, des, con, int, sab, car), fighter (ficha de combatente), look (remendo da receita).
 * look.face: { preset (id de FACE_PRESETS), e os ajustes de cor/expressão/maquiagem/sardas }.
 */
export const EGG_CHARS = {
  // ---------------- The Mentalist (CBI, Sacramento)
  jane: {
    name: 'Patrick Jane', series: 'mentalist', base: 'masc', job: 'Consultor do CBI', stats: ['car', 'sab', 'int'],
    bio: 'Consultor do CBI, ex-"médium" de palco. Observador, manipulador e charmoso; resolve casos lendo as pessoas. Sempre com uma xícara de chá e um colete de três peças.',
    // Cabelo loiro ondulado bagunçado, olhar vivo e sorriso de canto; terno de três peças (OUTFIT_SETS terno_3pecas) sem gravata
    look: { body: { skin: '#f5d0b5', height: 1.8, age: 0.42, weight: 0.22 }, face: { preset: 'olhar_vivo', eyeColor: '#3f72c0', expression: 'smirk' }, hair: { style: 'medium_wavy', color: '#c9a464', facial: 'none' }, marks: ['dimples'],
      clothes: wear({ top: top('shirt', '#eef2f6'), armor: top('waistcoat', '#4e4740'), outer: top('blazer', '#4e4740'), bottom: top('pants', '#4e4740'), shoes: { id: 'dress_shoes', color: '#3a2418' } }), acc: acc({ wrist: { id: 'watch', color: '#d4d8de' } }) },
  },
  lisbon: {
    name: 'Teresa Lisbon', series: 'mentalist', base: 'fem', job: 'Agente sênior do CBI', stats: ['des', 'sab', 'for'], fighter: true,
    bio: 'Agente sênior do CBI e chefe da equipe. Firme, justa e católica (sempre com o crucifixo); passa o tempo segurando as loucuras do Jane.',
    look: { body: { skin: '#eebf9c', height: 1.6, age: 0.38 }, face: { preset: 'severo', eyeColor: '#3f7a46', expression: 'neutral' }, hair: { style: 'long_layered', color: '#2e2018' },
      clothes: wear({ top: top('vneck', '#3a3d44'), outer: top('blazer', '#7d2e3c'), bottom: top('jeans', '#2a3346'), shoes: { id: 'boots', color: '#14161c' } }), acc: acc({ neck: { id: 'cross', color: '#d4d8de' }, belt: { id: 'belt', color: '#14161c' } }),
      weapons: [{ type: 'pistol', mount: 'holster', color: '#2a2a2e' }] },
  },
  rigsby: {
    name: 'Wayne Rigsby', series: 'mentalist', base: 'masc', job: 'Agente do CBI', stats: ['for', 'con'], fighter: true,
    bio: 'Agente do CBI, altíssimo e grandalhão, especialista em incêndios criminosos. Sempre com fome e apaixonado pela Van Pelt.',
    look: { body: { skin: '#f5d0b5', height: 1.97, muscle: 0.6, weight: 0.38, age: 0.32 }, face: { preset: 'anguloso', eyeColor: '#6b4423', expression: 'smirk' }, hair: { style: 'textured', color: '#5a3a22', facial: 'none' },
      clothes: wear({ top: top('shirt', '#c8d4e0'), outer: top('blazer', '#3a5a78'), bottom: top('pants', '#4a4f58') }), acc: acc({ neck: { id: 'tie', color: '#2d5f8e' } }),
      weapons: [{ type: 'pistol', mount: 'holster', color: '#2a2a2e' }] },
  },
  vanpelt: {
    name: 'Grace Van Pelt', series: 'mentalist', base: 'fem', job: 'Agente do CBI', stats: ['int', 'des'], fighter: true,
    bio: 'Agente do CBI, ruiva, a especialista em computadores da equipe. Gentil, religiosa e mais durona do que parece.',
    look: { body: { skin: '#fde3d0', height: 1.73, age: 0.28 }, face: { preset: 'doce', eyeColor: '#2f6f8f', freckles: 0.3 }, hair: { style: 'long_wavy', color: '#b8482a' },
      clothes: wear({ top: top('blouse', '#e8e2d6'), outer: top('blazer', '#4f6b4c'), bottom: top('pants', '#3b3f36'), shoes: { id: 'boots', color: '#14161c' } }),
      weapons: [{ type: 'pistol', mount: 'holster', color: '#2a2a2e' }] },
  },
  cho: {
    name: 'Kimball Cho', series: 'mentalist', base: 'masc', job: 'Agente do CBI', stats: ['for', 'sab'], fighter: true,
    bio: 'Agente do CBI, ex-fuzileiro e ex-membro de gangue. Seco, impassível e leal; responde com o mínimo de palavras possível.',
    look: { body: { skin: '#e2a982', height: 1.75, muscle: 0.55, age: 0.35 }, face: { preset: 'magro', eyeColor: '#2a1a10', expression: 'neutral' }, hair: { style: 'crew', color: '#0f0c0b', facial: 'none' },
      clothes: wear({ top: top('shirt', '#2e3038'), outer: top('jacket_leather', '#14161c'), bottom: top('pants', '#14161c') }),
      weapons: [{ type: 'pistol', mount: 'holster', color: '#2a2a2e' }] },
  },
  // ---------------- House M.D. (Princeton-Plainsboro)
  house: {
    name: 'Dr. Gregory House', series: 'house', base: 'masc', job: 'Médico (diagnóstico)', stats: ['int', 'sab'],
    bio: 'Chefe do diagnóstico do Princeton-Plainsboro. Gênio, sarcástico e mal-humorado; manca de uma perna e anda de bengala. "Todo mundo mente."',
    // Cabelo grisalho curto e bagunçado, barba por fazer grisalha, sobrancelhas grossas, olheiras; blazer sobre camiseta,
    // jeans, tênis e a bengala na mão esquerda
    look: { body: { skin: '#f2cdb2', height: 1.88, age: 0.62, weight: 0.28 }, face: { preset: 'quadrado_velho', eyeColor: '#4a7ec8', expression: 'neutral' }, hair: { style: 'messy', color: '#9ea2aa', facial: 'stubble', facialColor: '#9a9ea6' }, marks: ['bags'],
      clothes: wear({ top: top('tshirt', '#5a5f6a'), outer: top('blazer', '#2a2c33'), bottom: top('jeans', '#34507e'), shoes: { id: 'sneakers', color: '#e8e6e0' } }), acc: acc({ wrist: { id: 'cane', color: '#3a2418' } }) },
  },
  cuddy: {
    name: 'Dra. Lisa Cuddy', series: 'house', base: 'fem', job: 'Diretora do hospital', stats: ['car', 'int'],
    bio: 'Diretora do hospital e endocrinologista. Elegante, decidida, a única que consegue (às vezes) colocar o House na linha.',
    look: { body: { skin: '#eebf9c', height: 1.65, age: 0.45 }, face: { preset: 'coracao_fem', eyeColor: '#3f62b0', makeup: { lipstick: '#a8323e', eyeliner: 0.4 } }, hair: { style: 'long_wavy', color: '#1f1712' },
      clothes: wear({ top: top('blouse', '#f1efe9'), outer: top('blazer', '#5d2f48'), bottom: top('skirt_pleated', '#14161c'), shoes: { id: 'heels', color: '#14161c' } }), acc: acc({ neck: { id: 'pearls', color: '#f1efe9' } }) },
  },
  wilson: {
    name: 'Dr. James Wilson', series: 'house', base: 'masc', job: 'Oncologista', stats: ['car', 'sab'],
    bio: 'Chefe da oncologia e o único amigo de verdade do House. Gentil, paciente e sempre de gravata.',
    look: { body: { skin: '#f5d0b5', height: 1.78, age: 0.45 }, face: { preset: 'sereno', eyeColor: '#4a2c18', expression: 'serene' }, hair: { style: 'sidepart', color: '#553821', facial: 'none' },
      clothes: wear({ top: top('shirt', '#d8e4f0'), outer: top('labcoat', '#f4f6f8'), bottom: top('pants', '#3a3d44') }), acc: acc({ neck: { id: 'tie', color: '#5c1418' } }) },
  },
  foreman: {
    name: 'Dr. Eric Foreman', series: 'house', base: 'masc', job: 'Neurologista', stats: ['int', 'for'],
    bio: 'Neurologista da equipe de diagnóstico. Ambicioso, direto e o mais parecido com o House — e detesta que digam isso.',
    look: { body: { skin: '#5f3420', height: 1.8, age: 0.35, muscle: 0.55 }, face: { preset: 'triangulo_largo', eyeColor: '#2a1a10' }, hair: { style: 'shaved', color: '#0f0c0b', facial: 'stubble_light', facialColor: '#0f0c0b' },
      clothes: wear({ top: top('shirt', '#9aa0aa'), outer: top('labcoat', '#f4f6f8'), bottom: top('pants', '#1e1f24') }), acc: acc({ neck: { id: 'tie', color: '#1f2c4a' } }) },
  },
  chase: {
    name: 'Dr. Robert Chase', series: 'house', base: 'masc', job: 'Intensivista e cirurgião', stats: ['des', 'int'],
    bio: 'Médico australiano da equipe de diagnóstico, depois cirurgião. Loiro, charmoso e bom de bisturi.',
    // Loiro, cabelo médio liso com franja de lado, jovem, barba por fazer leve; jaleco sobre camisa social
    look: { body: { skin: '#f7d6bd', height: 1.8, age: 0.27, weight: 0.2 }, face: { preset: 'jovem_masc', eyeColor: '#3f72c0', expression: 'smirk' }, hair: { style: 'side_swept', color: '#d6b46e', facial: 'stubble_light', facialColor: '#b8955e' },
      clothes: wear({ top: top('shirt', '#7aa0c8'), outer: top('labcoat', '#f4f6f8'), bottom: top('pants', '#3a3d44'), shoes: { id: 'dress_shoes', color: '#3a2418' } }) },
  },
  cameron: {
    name: 'Dra. Allison Cameron', series: 'house', base: 'fem', job: 'Imunologista', stats: ['sab', 'int'],
    bio: 'Imunologista da equipe de diagnóstico. Idealista e empática, acredita que todo paciente merece a verdade.',
    look: { body: { skin: '#fde3d0', height: 1.67, age: 0.3 }, face: { preset: 'delicado', eyeColor: '#6b8a52', expression: 'serene' }, hair: { style: 'long_layered', color: '#7a5233' },
      clothes: wear({ top: top('blouse', '#6b3f8a'), outer: top('labcoat', '#f4f6f8'), bottom: top('pants', '#1e1f24'), shoes: { id: 'heels', color: '#14161c' } }) },
  },
  // ---------------- Sherlock (Londres, Baker Street 221B)
  sherlock: {
    name: 'Sherlock Holmes', series: 'sherlock', base: 'masc', job: 'Detetive consultor', stats: ['int', 'des'],
    bio: 'O único detetive consultor do mundo. Deduz a vida inteira de um estranho por um fio de cabelo; sobretudo comprido e cachecol azul.',
    // Cacheado escuro com volume, rosto comprido, maçãs altas, olhos claros; sobretudo longo (OUTFIT_SETS sobretudo),
    // cachecol azul, camisa roxa e terno escuro
    look: { body: { skin: '#fde3d0', height: 1.83, weight: 0.12, age: 0.36 }, face: { preset: 'alongado_jovem', eyeColor: '#7aa0a8', expression: 'neutral' }, hair: { style: 'curly_medium', color: '#1f1712', facial: 'none' },
      clothes: wear({ top: top('shirt', '#4a2a5a'), outer: top('overcoat', '#1e1f24'), bottom: top('pants', '#14161c') }), acc: acc({ neck: { id: 'scarf', color: '#1d3a5f' } }) },
  },
  watson: {
    name: 'Dr. John Watson', series: 'sherlock', base: 'masc', job: 'Médico do Exército (reformado)', stats: ['for', 'sab'], fighter: true,
    bio: 'Médico militar que voltou do Afeganistão. Corajoso, prático e leal; escreve um blog sobre os casos do Sherlock.',
    look: { body: { skin: '#f5d0b5', height: 1.69, age: 0.4 }, face: { preset: 'redondo', eyeColor: '#3f62b0', expression: 'neutral' }, hair: { style: 'crew', color: '#b08a58', facial: 'none' },
      clothes: wear({ top: top('sweater', '#c8b08a'), outer: top('jacket_bomber', '#5a3a22'), bottom: top('jeans', '#2d4f8a'), shoes: { id: 'boots', color: '#3a2418' } }),
      weapons: [{ type: 'pistol', mount: 'holster', color: '#2a2a2e' }] },
  },
  // ---------------- Lucifer (Los Angeles, boate Lux)
  lucifer: {
    name: 'Lucifer Morningstar', series: 'lucifer', base: 'masc', job: 'Dono da boate Lux / consultor da polícia', stats: ['car', 'for'],
    bio: 'O próprio Diabo, de férias em Los Angeles, dono da boate Lux. Charmoso, vaidoso e incapaz de mentir; pergunta a todos "o que você deseja?".',
    // Cabelo preto penteado para trás, cavanhaque, rosto anguloso e olhar provocante; camisa branca, colete vermelho
    look: { body: { skin: '#eebf9c', height: 1.85, age: 0.38 }, face: { preset: 'diamante', eyeColor: '#2a1a10', expression: 'smirk' }, hair: { style: 'slick', color: '#1a1210', facial: 'goatee', facialColor: '#1a1210' },
      clothes: wear({ top: top('shirt', '#f1efe9'), armor: top('waistcoat', '#7a1d24'), outer: top('blazer', '#14161c'), bottom: top('pants', '#14161c') }), acc: acc({ wrist: { id: 'watch', color: '#d9b04a' } }) },
  },
  chloe: {
    name: 'Chloe Decker', series: 'lucifer', base: 'fem', job: 'Detetive da polícia de LA', stats: ['des', 'sab'], fighter: true,
    bio: 'Detetive de homicídios da polícia de Los Angeles. Loira, honesta e teimosa; a única pessoa imune ao charme do Lucifer.',
    look: { body: { skin: '#f5d0b5', height: 1.7, age: 0.33 }, face: { preset: 'sorriso_largo', eyeColor: '#3f62b0', expression: 'neutral', eyeSize: 0.55 }, hair: { style: 'ponytail_bangs', color: '#dcc08a' },
      clothes: wear({ top: top('tank', '#d8d6d0'), outer: top('jacket_leather', '#5a3a22'), bottom: top('jeans', '#2d4f8a'), shoes: { id: 'boots', color: '#3a2418' } }), acc: acc({ belt: { id: 'belt', color: '#3a2418' } }),
      weapons: [{ type: 'pistol', mount: 'holster', color: '#2a2a2e' }] },
  },
  // ---------------- Assassin's Creed
  ezio: {
    name: 'Ezio Auditore da Firenze', series: 'assassins', base: 'masc', job: 'Mestre assassino (Florença)', stats: ['des', 'car'], fighter: true,
    bio: 'Nobre florentino que virou mestre da Irmandade dos Assassinos. Galante, ágil e vingativo; capa vermelha no ombro e lâmina oculta no pulso.',
    // Capuz branco com bico, sobrecasaca branca com acabamento vermelho, faixa e capa vermelhas, braçadeiras,
    // barba por fazer e cicatriz no lábio
    look: { body: { skin: '#e2a982', height: 1.83, muscle: 0.6, age: 0.35 }, face: { preset: 'nobre', eyeColor: '#6b4423' }, hair: { style: 'ponytail_low', color: '#3e2a1c', facial: 'stubble', facialColor: '#2e2018' }, marks: ['scar_lip'],
      ...assassin({ clothes: { outer: top('frock', '#ece8de', '#8e1d22') }, acc: { back: { id: 'cape', color: '#8e1d22' } } }), weapons: [{ type: 'sword', mount: 'hip', color: '#c9ced6' }] },
  },
  altair: {
    name: "Altaïr Ibn-La'Ahad", series: 'assassins', base: 'masc', job: 'Mestre assassino (Masyaf)', stats: ['des', 'sab'], fighter: true,
    bio: 'Mestre da Irmandade em Masyaf, no tempo das Cruzadas. Calado, disciplinado; cicatriz no lábio e capuz branco em bico de águia.',
    look: { body: { skin: '#d49a72', height: 1.8, muscle: 0.6, age: 0.33 }, face: { preset: 'anguloso', eyeColor: '#6b4423' }, hair: { style: 'buzz', color: '#1f1712', facial: 'stubble_light', facialColor: '#1f1712' }, marks: ['scar_lip'],
      ...assassin({ clothes: { bottom: top('trousers_med', '#d8d6d0'), outer: top('frock', '#ece8de', '#8e1d22') }, acc: { back: { id: 'none' } } }), weapons: [{ type: 'sword', mount: 'hip', color: '#c9ced6' }] },
  },
  connor: {
    name: 'Connor Kenway (Ratonhnhaké:ton)', series: 'assassins', base: 'masc', job: 'Assassino (Revolução Americana)', stats: ['for', 'des'], fighter: true,
    bio: 'Filho de um templário e de uma mulher mohawk, assassino na Revolução Americana. Sério, idealista; luta com uma machadinha.',
    look: { body: { skin: '#ad6e4a', height: 1.86, muscle: 0.65, age: 0.28 }, face: { preset: 'durao', eyeColor: '#2a1a10' }, hair: { style: 'long', color: '#0f0c0b', facial: 'none' },
      ...assassin({ sash: '#1d3a5f', clothes: { outer: top('frock', '#ece8de', '#1d3a5f'), bottom: top('trousers_med', '#5a4a3a') } }), weapons: [{ type: 'handaxe', mount: 'hip', color: '#c9ced6' }] },
  },
  edward: {
    name: 'Edward Kenway', series: 'assassins', base: 'masc', job: 'Pirata e assassino (Caribe)', stats: ['des', 'car'], fighter: true,
    bio: 'Corsário galês que virou pirata e assassino no Caribe. Bem-humorado, ganancioso e destemido; barba loira e faixa vermelha.',
    look: { body: { skin: '#eebf9c', height: 1.83, muscle: 0.62, age: 0.32 }, face: { preset: 'queixo_pontudo', eyeColor: '#3f62b0', expression: 'smirk' }, hair: { style: 'wolf', color: '#c79e5f', facial: 'beard_trim', facialColor: '#a87b45' },
      ...assassin({ hood: '#1d2a40', clothes: { top: top('tunic', '#e2d6bc'), outer: top('frock', '#1a1e28', '#c8a868'), bottom: top('trousers_med', '#1e1f24') } }),
      weapons: [{ type: 'sword', mount: 'hip', color: '#c9ced6' }, { type: 'pistol', mount: 'holster', color: '#5a3a22' }] },
  },
  arno: {
    name: 'Arno Dorian', series: 'assassins', base: 'masc', job: 'Assassino (Revolução Francesa)', stats: ['des', 'int'], fighter: true,
    bio: 'Assassino em Paris durante a Revolução Francesa. Impulsivo e romântico; casaco azul de capuz.',
    look: { body: { skin: '#f5d0b5', height: 1.8, age: 0.27 }, face: { preset: 'jovem_masc', eyeColor: '#4a2c18' }, hair: { style: 'messy', color: '#3e2a1c', facial: 'stubble_light', facialColor: '#2e2018' },
      ...assassin({ hood: '#2d4f7a', sash: '#3a2418', clothes: { top: top('shirt', '#f1efe9'), outer: top('frock', '#2d4f7a', '#c8a868'), bottom: top('trousers_med', '#c8b08a'), shoes: { id: 'tall_boots', color: '#3a2418' } } }),
      weapons: [{ type: 'sword', mount: 'hip', color: '#c9ced6' }] },
  },
  jacob: {
    name: 'Jacob Frye', series: 'assassins', base: 'masc', job: 'Assassino (Londres vitoriana)', stats: ['for', 'des'], fighter: true,
    bio: 'Gêmeo da Evie, assassino na Londres vitoriana e chefe de gangue (os Rooks). Brigão, cheio de piadas; cartola e bengala-espada.',
    look: { body: { skin: '#f5d0b5', height: 1.8, muscle: 0.6, age: 0.25 }, face: { preset: 'malandro', eyeColor: '#6b4423', expression: 'smirk' }, hair: { style: 'slick', color: '#3e2a1c', facial: 'stubble', facialColor: '#2e2018' },
      clothes: wear({ top: top('shirt', '#d8d6d0'), armor: top('waistcoat', '#3a2a22'), outer: top('coat', '#2a3a2a'), bottom: top('trousers_med', '#3a2a22'), shoes: { id: 'tall_boots', color: '#14161c' }, gloves: { id: 'bracers', color: '#3a2418' } }),
      acc: acc({ hat: { id: 'tophat', color: '#14161c' }, neck: { id: 'scarf', color: '#8e1d22' }, belt: { id: 'belt', color: '#14161c' } }), weapons: [{ type: 'knife', mount: 'hip', color: '#c9ced6' }] },
  },
  evie: {
    name: 'Evie Frye', series: 'assassins', base: 'fem', job: 'Assassina (Londres vitoriana)', stats: ['des', 'int'], fighter: true,
    bio: 'Gêmea do Jacob, assassina metódica e estudiosa na Londres vitoriana. Furtiva, paciente e mortal com a bengala-espada.',
    look: { body: { skin: '#f5d0b5', height: 1.68, age: 0.25 }, face: { preset: 'fina_fem', eyeColor: '#6b4423', makeup: { lipstick: '#9a4a4a' } }, hair: { style: 'bun', color: '#553821' },
      ...assassin({ hood: '#2a3a3a', sash: '#3a2418', clothes: { top: top('blouse', '#d8d6d0'), outer: top('coat', '#2a3a3a'), bottom: top('trousers_med', '#3a2a22'), shoes: { id: 'tall_boots', color: '#14161c' } } }),
      weapons: [{ type: 'knife', mount: 'hip', color: '#c9ced6' }] },
  },
};
for (const [id, c] of Object.entries(EGG_CHARS)) c.id = id;

/** Época do token gerado (mesma regra do vestir de npc/cityFolk.js). */
export const eraOfToken = e => (e?.npc?.era === 'medieval' || e?.shop?.style === 'medieval' ? 'medieval' : e?.npc?.era === 'feudal' ? 'feudal' : e?.npc?.era === 'cyberpunk' ? 'cyberpunk' : e?.npc?.era === 'fantasia' ? 'fantasia' : 'moderno');
/** Séries que combinam com a época (e estão ligadas nos ajustes). */
export const seriesFor = (era, cfg = EGG_DEFAULTS) => Object.keys(EGG_SERIES).filter(id => EGG_SERIES[id].eras.includes(era) && cfg.series?.[id] !== false);
