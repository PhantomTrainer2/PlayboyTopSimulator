// V9 (3.3): criaturas pintadas (monstros que não são gente) — agregador dos dados por família, animações e receita.
// Folha do grafo de imports: só importa data/*.js (anims.js, catalog.js e framing.js importam este arquivo).
import dragon from './data/dragon.js';
import hydra from './data/hydra.js';
import quadruped from './data/quadruped.js';
import brute from './data/brute.js';
import spider from './data/spider.js';
import bat from './data/bat.js';
import eye from './data/eye.js';
import mimic from './data/mimic.js';
import cube from './data/cube.js';
import elemental from './data/elemental.js';
import skeleton from './data/skeleton.js';

export const CREATURE_DATA = { dragon, hydra, quadruped, brute, spider, bat, eye, mimic, cube, elemental, skeleton };
const BY_ID = new Map();
for (const [fam, d] of Object.entries(CREATURE_DATA)) for (const id of Object.keys(d.ids)) BY_ID.set(id, fam);

/** Animações das criaturas (entram em ANIMS, characters/anims.js). `phase`: cópias paradas não respiram em uníssono. */
export const CREATURE_ANIMS = {
  cr_idle: { frames: 16, fps: 7, loop: true, phase: true },
  cr_walk: { frames: 16, fps: 14, loop: true, speed: 1.2 },
  cr_run: { frames: 12, fps: 18, loop: true, speed: 3.2 },
  cr_attack: { frames: 14, fps: 20, contact: 0.45 },
  cr_attack2: { frames: 16, fps: 20, contact: 0.5 },
  cr_hurt: { frames: 8, fps: 16 },
  cr_death: { frames: 12, fps: 14, hold: true, side: true },
  cr_dead: { frames: 1, fps: 1, loop: true, lying: true, side: true },
};

/** Família (dados) de um monstro que já tem pintor pronto; null nos demais (continuam com a arte antiga). */
export function creatureFor(m) {
  const d = CREATURE_DATA[BY_ID.get(m?.id)];
  return d && d.ids[m.id].ready ? d : null;
}

const COLOR_KEYS = ['color', 'belly', 'wing', 'horn', 'eye', 'spot', 'hair', 'cloth', 'claw', 'breath'];
const isColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);

/** Receita do quadro: só família, id, cores e altura (a chave do cache é o JSON: ordem das chaves fixa, sem detalhes do bicho). */
export function normalizeCreature(o) {
  const out = { v: 1, creature: Object.hasOwn(CREATURE_DATA, o?.creature) ? o.creature : 'brute' };
  out.id = typeof o?.id === 'string' && /^[a-z-]{1,40}$/.test(o.id) ? o.id : 'troll';
  for (const k of COLOR_KEYS) if (isColor(o?.[k])) out[k] = o[k];
  const h = Number(o?.body?.height);
  out.body = { height: Number.isFinite(h) ? Math.max(0.2, Math.min(8, h)) : 1.76 };
  out.face = { expression: 'neutral' };
  return out;
}

export function creatureRecipe(m) {
  const d = CREATURE_DATA[BY_ID.get(m?.id)] || CREATURE_DATA.brute;
  const own = d.ids[m.id]?.colors || {};
  return normalizeCreature({ creature: d.family, id: m.id, ...(m.art?.doll ? {} : m.art), ...own, body: { height: (m.height || 2.2) / 1.25 } });
}

/** Animação do boneco (estado do token, golpe, reação) → animação de criatura. */
export function creatureAnimFor(name) {
  const n = String(name || 'idle');
  if (n.startsWith('cr_')) return n;
  if (n.startsWith('dead')) return 'cr_dead';
  if (n.startsWith('death')) return 'cr_death';
  if (/_idle$/.test(n)) return 'cr_idle';
  if (/^(walk|sneak|crouch_walk|climb|swim|drunk$)/.test(n)) return 'cr_walk';
  if (/^run|^dodge/.test(n)) return 'cr_run';
  if (/^(attack_overhead|cast|shoot|atk_kick)/.test(n)) return 'cr_attack2';
  if (/^(attack_|atk_|gk_)|^(punch|slap|grab|throw)$/.test(n)) return 'cr_attack';
  if (/^(hurt|hurt_back|hurt_l|hurt_r|stagger)$|^gkv_/.test(n)) return 'cr_hurt';
  return 'cr_idle'; // pulo, queda, levantar e demais poses: o deslocamento já é do token
}
