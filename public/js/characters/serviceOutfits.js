// V7 (34) — uniformes de quem trabalha e de quem come nos estabelecimentos: garçom de terno (três peças), barista
// (camisa + colete escuro), açougueiro (camisa branca e calça de trabalho), caixa (camisa azul). Clientes saem
// aleatórios e bem-vestidos. V7 (W1d): avental (cozinheiro, barista, padeiro), colete de açougueiro, gorro de cozinheiro
// (toque), gorro de padeiro e lenço no pescoço (catalog.js + paint/service.js). Puro (sem THREE): o estabelecimento chama isto ao criar o NPC.
import { randomRecipe, applyOutfit } from './catalog.js';

const L = (top, armor, bottom, shoes, extra = {}) => ({ clothes: { top, armor, bottom, shoes, outer: { id: 'none' } }, ...extra });
/** Uniforme por papel (role) do NPC. */
export const STAFF_LOOK = {
  // V7 (W1c): gravata-borboleta (acessório de pescoço que já existe no catálogo) no garçom e no maître
  waiter: { set: 'terno_3pecas', era: 'moderno', acc: { neck: { id: 'bowtie', color: '#14161c' } } },
  maitre: { set: 'terno_3pecas', era: 'moderno', acc: { neck: { id: 'bowtie', color: '#14161c' } } },
  // V7 (W1d): avental de barista (no lugar do colete) 
  barista: L({ id: 'shirt', color: '#f4f1ea' }, { id: 'apron', color: '#3b2a1e', color2: '#e8c66a' }, { id: 'pants', color: '#1d1f26' }, { id: 'dress_shoes', color: '#14161c' }),
  // V7 (W1d): colete de açougueiro sobre a camisa branca
  butcher: L({ id: 'shirt', color: '#f8f8f6' }, { id: 'butcher_vest', color: '#5c6b7a' }, { id: 'pants', color: '#3a4a5a' }, { id: 'combat_boots', color: '#f1f1ee' }, { acc: { neck: { id: 'neckerchief', color: '#c0352d' } } }),
  // V7 (W1d): cozinheiro com avental e gorro de cozinheiro (toque)
  cook: L({ id: 'shirt', color: '#f8f8f6' }, { id: 'apron', color: '#2b2f36', color2: '#f4f1ea' }, { id: 'pants', color: '#2b2f36' }, { id: 'sneakers', color: '#f1efe9' }, { acc: { hat: { id: 'chef_hat', color: '#f8f8f6' } } }),
  // V7 (W1d): padeiro (gorro de padeiro e avental claro)
  baker: L({ id: 'shirt', color: '#f8f8f6' }, { id: 'apron', color: '#d8c9a3', color2: '#8e6b3a' }, { id: 'pants', color: '#2b2f36' }, { id: 'sneakers', color: '#f1efe9' }, { acc: { hat: { id: 'baker_hat', color: '#f4f1ea' } } }),
  // V7 (W1c): boné de atendente (acessório "cap" do catálogo) no caixa
  cashier: L({ id: 'shirt', color: '#2a6fb0' }, { id: 'none' }, { id: 'pants', color: '#1d1f26' }, { id: 'sneakers', color: '#14161c' }, { acc: { hat: { id: 'cap', color: '#2a6fb0' } } }),
  // V7 (W1e, 28): segurança do supermercado (camisa azul-marinho, colete e boné)
  security: L({ id: 'shirt', color: '#1d2a4a' }, { id: 'waistcoat', color: '#1d2a4a' }, { id: 'pants', color: '#14161c' }, { id: 'combat_boots', color: '#14161c' }, { acc: { hat: { id: 'cap', color: '#14161c' } } }),
  // V7 (W1e, 28): repositor (colete laranja de trabalho, calça de brim e boné)
  restocker: L({ id: 'shirt', color: '#f4f4f1' }, { id: 'butcher_vest', color: '#ff7a00' }, { id: 'pants', color: '#3a4a5a' }, { id: 'combat_boots', color: '#3b3f46' }, { acc: { hat: { id: 'cap', color: '#ff7a00' } } }),
  // V8 (Shopping 7): faxineiro (camisa verde-água, colete de trabalho e boné; diferente do repositor laranja)
  cleaner: L({ id: 'shirt', color: '#dff3ee' }, { id: 'butcher_vest', color: '#2a9d8f' }, { id: 'pants', color: '#2b2f36' }, { id: 'combat_boots', color: '#3b3f46' }, { acc: { hat: { id: 'cap', color: '#2a9d8f' } } }),
  pharmacist: L({ id: 'shirt', color: '#f4f4f1' }, { id: 'waistcoat', color: '#f4f4f1' }, { id: 'pants', color: '#2b2f36' }, { id: 'sneakers', color: '#f1efe9' }),
  // V7 (W2g, 25): escola americana — alunos (polo da escola, calça ou saia escura, tênis), professores em dois looks
  // (blazer ou colete sobre a camisa), treinador (polo vermelho e boné), enfermeira (branco) e secretária. Só peças do
  // catálogo que já existem (sem pintura nova). A cor do polo/blazer é escolhida pelo seed em places/school (school.js).
  school_student: L({ id: 'polo', color: '#1d2a4a' }, { id: 'none' }, { id: 'pants', color: '#2b3550' }, { id: 'sneakers', color: '#f1efe9' }),
  school_teacher: L({ id: 'shirt', color: '#eef2f6' }, { id: 'waistcoat', color: '#4e4740' }, { id: 'pants', color: '#3a4a5a' }, { id: 'dress_shoes', color: '#3a2418' }),
  school_teacher_b: { clothes: { top: { id: 'shirt', color: '#eef2f6' }, outer: { id: 'blazer', color: '#4e4740' }, armor: { id: 'none' }, bottom: { id: 'pants', color: '#2b2f36' }, shoes: { id: 'dress_shoes', color: '#14161c' } } },
  school_coach: L({ id: 'polo', color: '#c0352d' }, { id: 'none' }, { id: 'pants', color: '#2b2f36' }, { id: 'combat_boots', color: '#f1f1ee' }, { acc: { hat: { id: 'cap', color: '#c0352d' } } }),
  school_nurse: L({ id: 'shirt', color: '#f8f8f6' }, { id: 'none' }, { id: 'pants', color: '#2b2f36' }, { id: 'sneakers', color: '#f1efe9' }),
  school_secretary: L({ id: 'shirt', color: '#f4e7d6' }, { id: 'waistcoat', color: '#5a4a3e' }, { id: 'pants', color: '#3a4a5a' }, { id: 'dress_shoes', color: '#3a2418' }),
  // V7 (X3, 42): mecânico — macacão aproximado por camisa de manga e calça cargo azul-oficina, boné da oficina e coturno
  // (o catálogo não tem macacão: a silhueta fica próxima, sem peça nova)
  mechanic: L({ id: 'longsleeve', color: '#3a5a8a' }, { id: 'none' }, { id: 'cargo', color: '#3a5a8a' }, { id: 'combat_boots', color: '#2b2a28' }, { acc: { hat: { id: 'cap', color: '#3a5a8a' } } }),
};
const ROLE_SET = new Set(Object.keys(STAFF_LOOK));

/** Recipe de boneco (mídia "doll") para um NPC; `role` escolhe o uniforme (ou aleatório se não houver). */
export function serviceRecipe(role, seed, name = '', opts = {}) {
  const look = STAFF_LOOK[role];
  const base = opts.base || (seed % 2 ? 'fem' : 'masc');
  let r = randomRecipe(seed >>> 0 || 1, { era: look?.era || opts.era || 'moderno', base });
  if (look) r = { ...applyOutfit(r, typeof look.set === 'string' ? look.set : look), acc: { ...(r.acc || {}), hat: { id: 'none' }, ...(look.acc || {}) } }; // uniforme: sem chapéu aleatório (V7 W1c: exceto o do papel)
  return { ...r, name };
}

// V7 (W2i, 38): roupas de balada — dançarinos, DJ, seguranças e convidados do camarote. Cada NPC sorteia um
// conjunto pelo seed (visual variado). Só peças que já existem no catálogo com pintura genérica (sem custo extra).
export const CLUB_ROLES = new Set(['dancer', 'vip', 'dj', 'guard']);
const CLUB_LOOKS = [
  { clothes: { top: { id: 'club_sequin', color: '#c9a6ff', color2: '#f1efe9' }, bottom: { id: 'club_leather', color: '#14161c' }, shoes: { id: 'club_platform', color: '#14161c' } }, acc: { hat: { id: 'led_headband', color: '#ff2fb0' } }, hair: { style: 'club_wolf' } },
  { clothes: { top: { id: 'club_neon_tank', color: '#b6ff00' }, outer: { id: 'club_metal', color: '#c0c6d0', color2: '#14161c' }, bottom: { id: 'club_leather', color: '#14161c' }, shoes: { id: 'combat_boots', color: '#14161c' } }, hair: { style: 'club_spiky' } },
  { clothes: { top: { id: 'club_mesh', color: '#14161c', color2: '#ff2fb0' }, bottom: { id: 'club_skirt_sequin', color: '#c9a6ff', color2: '#f1efe9' }, shoes: { id: 'club_platform', color: '#f1efe9' } }, hair: { style: 'club_curtain' } },
  { clothes: { top: { id: 'tshirt_tiedye', color: '#f1efe9', color2: '#ff2bd6' }, bottom: { id: 'jeans_light', color: '#8fb4d9' }, shoes: { id: 'sneakers', color: '#f1efe9' } }, hair: { style: 'club_spiky' } },
];
/** Receita de boneco para a boate (sem armadura, ombreira nem chapéu aleatórios). */
export function clubRecipe(seed, name = '') {
  const look = CLUB_LOOKS[(seed >>> 0) % CLUB_LOOKS.length];
  const r = randomRecipe(seed >>> 0 || 1, { era: 'moderno', base: seed % 2 ? 'fem' : 'masc' });
  const patch = { clothes: { armor: { id: 'none' }, shoulders: { id: 'none' }, ...look.clothes }, acc: { hat: { id: 'none' }, ...(look.acc || {}) }, hair: look.hair };
  return { ...applyOutfit(r, patch), name };
}

/** Mídia pronta para o token (ou null se o papel não tem uniforme próprio e não foi pedido). */
export function serviceMedia(role, seed, name, opts = {}) {
  if (CLUB_ROLES.has(role)) return { type: 'doll', recipe: clubRecipe(seed, name) };
  if (!ROLE_SET.has(role) && !opts.force) return null;
  return { type: 'doll', recipe: serviceRecipe(role, seed, name, opts) };
}
