// V5 (pacote T1, pedido 57) — roupa/aparência dos NPCs gerados (cidades, vilas, estabelecimentos) ANTES de criar:
// cada token de NPC sem mídia ganha um boneco 2.5D (media 'doll') tirado de um "elenco" pequeno de receitas por
// época/sexo/idade — NPCs repetidos usam a MESMA receita, e o serviço de quadros (characters/frames.js) pinta cada
// quadro uma vez só para todos eles (chave = receita). Crianças mais baixas, idosos grisalhos, uniformes por papel
// (açougueiro, médico, enfermeira, cabeleireiro, padre, encapuzado…). Sem o tipo 'doll' instalado, não mexe em nada
// (o diálogo continua vestindo do jeito antigo).
import { MEDIA_TYPES } from '../engine/entities/tokenView.js';
import { applyOutfit } from '../characters/catalog.js'; // V7 (V2): uniforme de estudante
import { cyberFolkRecipe, folkIndex, CYBER_FOLK } from './cyberFolk.js'; // V7 (U-gente, 2): moradores do cyberpunk (só era 'cyberpunk')

const hash = s => { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
// V8 (Tóquio vivo, passo 4): gente nova de Tóquio, vestida pelo papel (só na era moderna). A cor da roupa vem por cima do conjunto.
const TOKYO_LOOK = {
  salaryman: { outfit: 'executivo' },
  tourist: { outfit: 'casual', top: '#e8e2d0', bottom: '#4a5a6a' },
  harajuku: { outfit: 'casual', top: '#ff6fb5', bottom: '#6a3fa0' },
  delivery: { outfit: 'casual', top: '#ff8a00', bottom: '#2b2f3a' },
};
const ERA_OF = e => e.npc?.era === 'medieval' || e.shop?.style === 'medieval' ? 'medieval' : e.npc?.era === 'feudal' ? 'feudal' : e.npc?.era === 'cyberpunk' ? 'cyberpunk' : 'moderno';
/** Uniforme por papel: [cor da blusa, cor de destaque] (só quando o papel pede). */
const UNIFORM = {
  butcher: ['#f8f8f8', '#b3141f'], barber: ['#f1faee', null], doctor: ['#f4f6f8', '#3a86ff'], nurse: ['#e8f4f8', '#2ec4b6'],
  pharmacist: ['#f4f6f8', '#2ec4b6'], waiter: ['#1d1f22', '#f2f2f2'], cashier: ['#e63946', null], priest: ['#141414', '#f2f2f2'],
  cultist: ['#2a0e10', '#5a1018'], executioner: ['#1a1a1a', '#3a0a0a'], gravedigger: ['#3a3328', null], librarian: ['#6b4a2e', null],
};

/**
 * Veste os tokens de NPC da lista (mutando as entidades). Devolve quantos vestiu.
 * opts: { poolDiv (NPCs por receita, padrão 3), maxPool (receitas por grupo, padrão 12) }
 */
export async function dressGenerated(app, ents, opts = {}) {
  // V7 (T, 3): monstros aleatórios (hxSpawn) e ferramentas das cenas de terror viram tokens prontos antes de vestir
  try { await app?.horrorScenes?.prepare?.(ents); } catch (err) { console.warn('[terror] preparar', err); }
  if (!MEDIA_TYPES.doll) return 0;
  const C = app?.characters?.randomRecipe ? { randomRecipe: app.characters.randomRecipe, normalize: app.characters.normalize } : await import('../characters/catalog.js');
  const { dollTokenSize } = await import('../characters/dollMedia.js');
  // sem mídia própria: a padrão do token é { type: 'image', url: null }
  const list = ents.filter(e => e.kind === 'token' && e.npc && !e.media?.url && !e.media?.recipe && (!e.media?.type || e.media.type === 'image'));
  if (!list.length) return 0;
  // grupos (época, corpo, idade) → tamanho do elenco
  const groups = new Map();
  const gkey = e => {
    const era = ERA_OF(e);
    const age = e.npc.age === 'child' ? 'child' : e.npc.age === 'elder' ? 'elder' : 'adult';
    const base = e.npc.base || (hash(e.npc.seed || e.name) % 2 ? 'fem' : 'masc');
    return { era, age, base, k: `${era}|${base}|${age}` };
  };
  const keys = list.map(gkey);
  for (const g of keys) groups.set(g.k, (groups.get(g.k) || 0) + 1);
  const div = opts.poolDiv || 3, maxPool = opts.maxPool || 12;
  const cache = new Map();
  let n = 0;
  list.forEach((e, i) => {
    const g = keys[i];
    const pool = Math.max(1, Math.min(maxPool, Math.ceil(groups.get(g.k) / div)));
    const idx = hash(`${e.npc.seed}|${e.name}`) % pool;
    const role = e.npc.role || '';
    const cyber = g.era === 'cyberpunk'; // V7 (U-gente, 2): mapa cyberpunk — arquétipos próprios e nada de uniforme normal
    const uni = cyber ? null : (UNIFORM[role] || null);
    const ck = `${g.k}|${idx}|${uni || role === 'student' || (TOKYO_LOOK[role] && g.era === 'moderno') ? role : ''}`; // V7 (V2): estudante tem receita própria (uniforme); V8: papéis de Tóquio também
    let recipe = cache.get(ck);
    if (!recipe && cyber) { recipe = cyberFolkRecipe(C, folkIndex(`${g.k}|${idx}`, g.age), `${g.k}|${idx}`, g.base === 'fem' ? 'fem' : 'masc').recipe; cache.set(ck, recipe); }
    if (!recipe) {
      let r = C.randomRecipe(hash(`elenco|${g.k}|${idx}`), { era: g.era, base: g.base === 'fem' ? 'fem' : 'masc' });
      r = JSON.parse(JSON.stringify(r));
      r.name = '';
      r.weapons = [];
      // V7 (V2): estudantes de Tóquio vestem o uniforme da escola (marinheiro ou gakuran)
      if (role === 'student' && g.era === 'moderno' && g.age !== 'elder') r = applyOutfit(r, g.base === 'fem' ? 'estudante_marinheiro' : 'estudante_gakuran');
      // V8 (Tóquio vivo, passo 4): executivo, turista, harajuku e entregador (roupa do conjunto + cores do papel)
      if (TOKYO_LOOK[role] && g.era === 'moderno' && g.age !== 'child') {
        const L = TOKYO_LOOK[role];
        r = applyOutfit(r, L.outfit);
        if (L.top && r.clothes?.top?.id !== 'none') r.clothes.top = { ...r.clothes.top, color: L.top };
        if (L.bottom && r.clothes?.bottom?.id !== 'none') r.clothes.bottom = { ...r.clothes.bottom, color: L.bottom };
      }
      if (g.age === 'child') { r.body.height = +(1.08 + (hash(ck) % 30) / 100).toFixed(2); r.body.age = 0; r.body.muscle = 0.1; r.hair.facial = 'none'; r.body.breasts = 0; }
      else if (g.age === 'elder') { r.body.age = 0.92; r.hair.color = ['#c9c9c9', '#8a8a8a', '#f4efe6', '#a8a29a', '#8a8078'][hash(ck) % 5]; if (r.hair.facialColor) r.hair.facialColor = ''; if (g.base !== 'fem' && hash(ck + 'c') % 3 === 0) r.hair.style = ['balding', 'receding_short', 'bald'][hash(ck) % 3]; } // V7 (46): grisalhos e calvície
      if (uni && r.clothes?.top) {
        r.clothes.top = { ...(r.clothes.top.id === 'none' ? { id: 'shirt' } : r.clothes.top), color: uni[0] };
        if (uni[1] && r.clothes.outer?.id !== 'none') r.clothes.outer = { ...r.clothes.outer, color: uni[1] };
      }
      recipe = C.normalize ? C.normalize(r) : r;
      cache.set(ck, recipe);
    }
    e.media = { type: 'doll', recipe };
    if (cyber) e.npc.folk = CYBER_FOLK[folkIndex(`${g.k}|${idx}`, g.age)].id; // V7 (U-gente, 2): arquétipo do morador
    e.size = dollTokenSize(recipe);
    e.collider = { ...(e.collider || {}), radius: 0.25, height: +(recipe.body.height).toFixed(2) };
    n++;
  });
  return n;
}
