// V7 (U-gente, 2): moradores do cyberpunk — 16 arquétipos com receita de boneco, nome, ficha curta e papel.
// Usados por npc/cityFolk.js (dressGenerated) SÓ para NPCs de época 'cyberpunk' (mapa cyberpunk): trocam o elenco
// genérico (randomRecipe) e não recebem uniforme normal. Receitas em formato de predefinição (peça: [id, cor, cor2]).
// Ids de roupa/acessório são os do catálogo (characters/catalog.js). O sorteio é determinístico (semente do grupo).

/** Arquétipos: id, rótulo, papel (quem é na cidade), ficha curta, nomes possíveis, e a receita (predefinição). */
export const CYBER_FOLK = [
  { id: 'corporativo', label: 'Executivo corporativo', role: 'corporativo', ficha: 'Trabalha numa megacorporação; monóculo HUD e conector na nuca. Pega o último trem.', names: ['Hiro', 'Elena', 'Mark', 'Sayo'],
    spec: { top: ['shirt', '#14161c'], outer: ['trench_cyber', '#14161c', '#3fe0ff'], bottom: ['pants', '#14161c'], shoes: ['dress_shoes', '#14161c'], acc: { glasses: ['hud_monocle', '#3fe0ff'], implant: ['neck_port', '#3fe0ff'] } } },
  { id: 'ripperdoc', label: 'Ripperdoc', role: 'ripperdoc', ficha: 'Coloca implantes no porão da clínica. Cobra adiantado e não faz perguntas.', names: ['Viktor', 'Mama Wu', 'Dr. Okada', 'Lena'],
    spec: { top: ['shirt', '#f1efe9'], outer: ['trench_cyber', '#f1efe9', '#ff2bd6'], bottom: ['pants', '#2e3038'], shoes: ['combat_boots', '#14161c'], acc: { glasses: ['cyber_visor', '#ff2bd6'], implant: ['cam_eye', '#ff3b30'] }, marks: ['tat_hands'] } },
  { id: 'noodle', label: 'Vendedor de noodle', role: 'vendedor', ficha: 'Ferve o caldo na banca da esquina desde antes da chuva ácida. Conhece todo mundo do bairro.', names: ['Tanaka', 'Mei', 'Dae-ho', 'Chen'],
    spec: { top: ['tank', '#f1efe9'], outer: ['none'], bottom: ['pants_tech', '#14161c', '#ff2bd6'], shoes: ['sneakers_neon', '#2e3038', '#ff2bd6'], acc: { hat: ['cap', '#ff2bd6'] } } },
  { id: 'hacker', label: 'Hacker com visor', role: 'hacker', ficha: 'Passa a noite invadindo redes com o visor de RA. Nunca tira o capuz.', names: ['Zero', 'Nyx', 'Kage', 'Ghost'],
    spec: { top: ['mesh_top', '#14161c'], outer: ['hoodie_tech', '#2e3038', '#39ff14'], bottom: ['pants_tech', '#14161c', '#39ff14'], shoes: ['sneakers_neon', '#14161c', '#39ff14'], acc: { glasses: ['cyber_visor', '#39ff14'], ears: ['headphones', '#14161c'] }, hair: { style: 'undercut', color: '#39ff14', neon: true } } },
  { id: 'gangue', label: 'Membro de gangue', role: 'gangue', ficha: 'Marca território com neon e aparece sempre em grupo. Respeita quem paga pedágio.', names: ['Rex', 'Duke', 'Sable', 'Jinx'],
    spec: { top: ['mesh_top', '#14161c'], outer: ['jacket_neon', '#1a1416', '#ff3b30'], bottom: ['jeans_ripped', '#14161c'], shoes: ['boots_platform', '#14161c', '#ff3b30'], acc: { ears: ['piercings', '#d4d8de'], implant: ['jaw_plate', '#ff3b30'] }, hair: { style: 'mohawk', color: '#ff3b30', neon: true }, marks: ['tat_neck'] } },
  { id: 'mendigo', label: 'Mendigo com implantes', role: 'mendigo', ficha: 'Implantes antigos, sem bateria, ainda piscando. Dorme na estação e pede créditos baixos.', names: ['Bito', 'Old Sam', 'Dez'],
    spec: { top: ['longsleeve', '#5a5040'], outer: ['none'], bottom: ['jeans_ripped', '#3a3328'], shoes: ['combat_boots', '#2e2a24'], acc: { implant: ['cyber_eye', '#8a8f97'], cyberarm: ['left', '#6d737c'] }, hair: { style: 'messy', color: '#4a4036', neon: false }, marks: ['scar_cheek'] }, age: 'elder' },
  { id: 'guarda', label: 'Guarda da corporação', role: 'guarda', ficha: 'Blindagem leve e máscara de respiração. Patrulha as ruas para a corporação do bairro.', names: ['Sgt. Ortiz', 'Kern', 'Ivo'],
    spec: { top: ['longsleeve', '#2e3038'], outer: ['none'], armor: ['cyber_vest', '#3a3d44', '#ff3b30'], shoulders: ['cyber_pads', '#3a3d44', '#ff3b30'], bottom: ['pants_tech', '#14161c', '#ff3b30'], shoes: ['combat_boots', '#14161c'], acc: { mask: ['respirator', '#2e3038'], cyberarm: ['right', '#a7adb6'] } } },
  { id: 'androide_servico', label: 'Androide de serviço', role: 'androide', ficha: 'Androide doméstico alugado por hora. Pele metálica, juntas à mostra, sorriso programado.', names: ['Unit 7', 'Ada', 'Mk-IV'],
    spec: { top: ['shirt', '#d4d8de'], outer: ['none'], bottom: ['pants', '#3a3d44'], shoes: ['dress_shoes', '#3a3d44'], acc: { implant: ['android', '#3fe0ff'], glasses: ['hud_monocle', '#3fe0ff'] }, hair: { style: 'buzz', color: '#d4d8de', neon: false }, marks: ['circuit_temple'] } },
  { id: 'dj', label: 'DJ', role: 'dj', ficha: 'Toca na boate do andar de cima. Fones de cor forte, visor e cabelo de neon.', names: ['Vox', 'Lula', 'Bassline', 'Kiko'],
    spec: { top: ['mesh_top', '#14161c'], outer: ['bomber_holo', '#7a6ab8'], bottom: ['pants_tech', '#14161c', '#ff2bd6'], shoes: ['boots_platform', '#14161c', '#ff2bd6'], acc: { glasses: ['cyber_visor', '#ff2bd6'], ears: ['headphones', '#ff2bd6'] }, hair: { style: 'mohawk', color: '#ff2bd6', neon: true } } },
  { id: 'barista_androide', label: 'Barista androide', role: 'barista', ficha: 'Serve café sintético num balcão de cerâmica. Não dorme, não reclama, não gorjeta.', names: ['Latte-9', 'Mocha', 'Brew 3'],
    spec: { top: ['shirt', '#f1efe9'], outer: ['none'], bottom: ['pants', '#14161c'], shoes: ['sneakers_neon', '#f1efe9', '#3fe0ff'], acc: { implant: ['android', '#f1efe9'] }, hair: { style: 'slick', color: '#14161c', neon: false }, marks: ['circuit_neck'] } },
  { id: 'crianca_rua', label: 'Criança de rua', role: 'crianca', ficha: 'Vende informação e sabe qual viela é segura. Usa um olho-câmera emprestado.', names: ['Pipo', 'Nina', 'Tico', 'Bibi'], child: true,
    spec: { top: ['longsleeve', '#c8a46e'], outer: ['hoodie_tech', '#2e3038', '#39ff14'], bottom: ['pants_tech', '#2e3038'], shoes: ['sneakers_neon', '#3a3d44', '#39ff14'], acc: { implant: ['cam_eye', '#39ff14'] }, hair: { style: 'buzz', color: '#2e2018', neon: false } } },
  { id: 'medico_clinica', label: 'Médico de clínica', role: 'medico', ficha: 'Atende na clínica de bairro, com jaleco de tecido técnico e implantes de diagnóstico.', names: ['Dra. Sato', 'Dr. Reis', 'Dra. Lind'],
    spec: { top: ['shirt', '#f4f6f8'], outer: ['trench_cyber', '#f4f6f8', '#3fe0ff'], bottom: ['pants', '#3a3d44'], shoes: ['dress_shoes', '#f4f6f8'], acc: { mask: ['respirator', '#f4f6f8'], glasses: ['hud_monocle', '#3fe0ff'] } } },
  { id: 'mecanico', label: 'Mecânico cyberpunk', role: 'mecanico', ficha: 'Conserta drones e braços mecânicos numa oficina no nível da rua. Mãos sempre sujas de óleo.', names: ['Bolt', 'Dani', 'Tomo'],
    spec: { top: ['longsleeve', '#3a3d44'], outer: ['cyber_vest', '#3a3d44', '#ff3b30'], bottom: ['pants', '#2e3038'], shoes: ['combat_boots', '#14161c'], acc: { hat: ['cap', '#3a3d44'], cyberarm: ['left', '#6d737c'] }, marks: ['tat_sleeve_r'] } },
  { id: 'dancarina', label: 'Dançarina neon', role: 'dancarina', ficha: 'Dança no palco de LED da boate. Olhos de LED combinam com o figurino.', names: ['Kira', 'Solar', 'Mina'],
    spec: { top: ['crop_neon', '#2e3038', '#ff2bd6'], outer: ['none'], bottom: ['leggings_neon', '#14161c', '#ff2bd6'], shoes: ['boots_platform', '#14161c', '#ff2bd6'], acc: { implant: ['led_eyes', '#ff2bd6'] }, hair: { style: 'twinbuns', color: '#ff2bd6', neon: true } }, fem: true },
  { id: 'camelo_implantes', label: 'Camelô de implantes', role: 'vendedor', ficha: 'Vende peças usadas de implantes numa maleta. Garante a origem (quase sempre).', names: ['Tião', 'Gringo', 'Marisol'],
    spec: { top: ['tank', '#14161c'], outer: ['trench_cyber', '#3a3d44', '#ff3b30'], bottom: ['pants_tech', '#14161c', '#ff3b30'], shoes: ['combat_boots', '#14161c'], acc: { glasses: ['cyber_visor', '#ff3b30'], implant: ['jaw_plate', '#ff3b30'] } } },
  { id: 'morador_torre', label: 'Morador de torre', role: 'morador', ficha: 'Mora num apartamento apertado de arranha-céu e pega o elevador toda manhã.', names: ['Lucas', 'Aiko', 'Dev', 'Rita'],
    spec: { top: ['longsleeve', '#2e3038'], outer: ['hoodie_tech', '#3a3d44', '#3fe0ff'], bottom: ['jeans_ripped', '#14161c'], shoes: ['sneakers_neon', '#f1efe9', '#3fe0ff'], acc: {}, hair: { style: 'bob', color: '#14161c', neon: false } } },
  { id: 'seguranca_loja', label: 'Segurança de loja', role: 'seguranca', ficha: 'Fica na porta das lojas de luxo com um bastão de choque e olho-câmera.', names: ['Bruno', 'Tarek', 'Oz'],
    spec: { top: ['longsleeve', '#14161c'], outer: ['cyber_vest', '#14161c', '#3fe0ff'], bottom: ['pants_tech', '#14161c', '#3fe0ff'], shoes: ['combat_boots', '#14161c'], acc: { implant: ['cam_eye', '#3fe0ff'], ears: ['headphones', '#14161c'] } } },
];

/** Converte a predefinição [id, cor, cor2] / {id, color} na forma da receita. */
const piece = v => Array.isArray(v) ? { id: v[0], color: v[1] || '', ...(v[2] ? { color2: v[2] } : {}) } : v;
const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

/** Índice do arquétipo para um grupo/índice de elenco (criança e idoso têm arquétipo próprio). */
export function folkIndex(seedKey, age) {
  const h = hash(seedKey);
  if (age === 'child') return CYBER_FOLK.findIndex(f => f.child);
  if (age === 'elder') { const i = CYBER_FOLK.findIndex(f => f.age === 'elder'); return hash(seedKey + 'e') % 3 === 0 ? i : h % CYBER_FOLK.length; }
  return h % CYBER_FOLK.length;
}

/**
 * Receita de um arquétipo. C = { randomRecipe, normalize } (characters/catalog.js). Não mexe em NPCs com receita própria.
 * base: 'fem' | 'masc'. Devolve a receita normalizada e o nome do arquétipo (e.npc.folk).
 */
export function cyberFolkRecipe(C, idx, seed, base) {
  const f = CYBER_FOLK[idx];
  const r = JSON.parse(JSON.stringify(C.randomRecipe(hash(`ciber|${f.id}|${seed}`), { era: 'cyberpunk', base })));
  r.name = ''; r.weapons = [];
  const s = f.spec;
  if (s.top) r.clothes.top = piece(s.top);
  if (s.outer) r.clothes.outer = piece(s.outer);
  if (s.armor) r.clothes.armor = piece(s.armor);
  if (s.shoulders) r.clothes.shoulders = piece(s.shoulders);
  if (s.bottom) r.clothes.bottom = piece(s.bottom);
  if (s.shoes) r.clothes.shoes = piece(s.shoes);
  if (s.gloves) r.clothes.gloves = piece(s.gloves);
  if (s.acc) { r.acc = { ...r.acc }; for (const [slot, v] of Object.entries(s.acc)) r.acc[slot] = piece(v); }
  if (s.marks) r.marks = [...s.marks];
  if (s.hair) r.hair = { ...r.hair, ...s.hair };
  if (f.age === 'elder') r.body.age = 0.9;
  if (f.child) { r.body.height = +(1.1 + (hash(f.id + seed) % 20) / 100).toFixed(2); r.body.age = 0; r.body.muscle = 0.1; r.hair.facial = 'none'; r.body.breasts = 0; }
  return { recipe: C.normalize ? C.normalize(r) : r, folk: f.id };
}
