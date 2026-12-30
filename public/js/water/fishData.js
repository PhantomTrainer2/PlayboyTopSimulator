// Pesca (pedido 78) — dados puros, usados no cliente E no servidor (sem three.js).
// Peixes por tipo de água com raridade, peso e força de briga; o peixe vira item `ingredient` com o nome
// da espécie (o inventário infere a categoria "peixe"; vai para receitas/cozinhar) e o lixo vira `generic`.

export const RARITY = {
  comum: { label: 'Comum', color: '#cfd6dd', weight: 60, quality: 2 },
  incomum: { label: 'Incomum', color: '#6fdc6f', weight: 26, quality: 3 },
  raro: { label: 'Raro', color: '#4fa8ff', weight: 10, quality: 4 },
  epico: { label: 'Épico', color: '#c07bff', weight: 3.4, quality: 5 },
  lendario: { label: 'Lendário', color: '#ffb43b', weight: 0.6, quality: 5 },
};

/**
 * id: { name, icon, rarity, waters, kg:[min,max], power 0..1 (força na briga), speed 0..1 (agitação),
 *       junk? (lixo), night? (mais comum à noite), rain? (gosta de chuva) }
 */
export const FISH = {
  lambari: { name: 'Lambari', icon: '🐟', rarity: 'comum', waters: ['river', 'lake'], kg: [0.05, 0.2], power: 0.15, speed: 0.7 },
  tilapia: { name: 'Tilápia', icon: '🐟', rarity: 'comum', waters: ['lake', 'river', 'swamp'], kg: [0.3, 1.6], power: 0.3, speed: 0.4 },
  carpa: { name: 'Carpa', icon: '🐟', rarity: 'comum', waters: ['lake'], kg: [1, 6], power: 0.45, speed: 0.3 },
  bagre: { name: 'Bagre', icon: '🐟', rarity: 'comum', waters: ['river', 'lake', 'swamp'], kg: [0.5, 4], power: 0.4, speed: 0.3, night: true },
  traira: { name: 'Traíra', icon: '🐟', rarity: 'incomum', waters: ['river', 'lake', 'swamp'], kg: [0.4, 3], power: 0.55, speed: 0.7, night: true },
  pacu: { name: 'Pacu', icon: '🐟', rarity: 'incomum', waters: ['river'], kg: [1, 8], power: 0.55, speed: 0.4 },
  piranha: { name: 'Piranha', icon: '🐟', rarity: 'incomum', waters: ['river', 'swamp'], kg: [0.3, 1.2], power: 0.5, speed: 0.95 },
  truta: { name: 'Truta', icon: '🐟', rarity: 'incomum', waters: ['river', 'lake'], kg: [0.3, 2.5], power: 0.45, speed: 0.8, rain: true },
  tucunare: { name: 'Tucunaré', icon: '🐠', rarity: 'raro', waters: ['lake', 'river'], kg: [1, 7], power: 0.7, speed: 0.75 },
  dourado: { name: 'Dourado', icon: '🐠', rarity: 'raro', waters: ['river'], kg: [2, 15], power: 0.8, speed: 0.85 },
  enguia: { name: 'Enguia', icon: '🐍', rarity: 'incomum', waters: ['swamp', 'river'], kg: [0.4, 2], power: 0.5, speed: 0.9, night: true },
  pirarucu: { name: 'Pirarucu', icon: '🐋', rarity: 'lendario', waters: ['river', 'lake'], kg: [40, 140], power: 1, speed: 0.55 },
  esturjao: { name: 'Esturjão dourado', icon: '🐠', rarity: 'epico', waters: ['lake', 'river'], kg: [8, 40], power: 0.9, speed: 0.5, night: true },
  sardinha: { name: 'Sardinha', icon: '🐟', rarity: 'comum', waters: ['sea'], kg: [0.05, 0.15], power: 0.12, speed: 0.9 },
  cavala: { name: 'Cavala', icon: '🐟', rarity: 'comum', waters: ['sea'], kg: [0.3, 1.5], power: 0.35, speed: 0.8 },
  pescada: { name: 'Pescada', icon: '🐟', rarity: 'comum', waters: ['sea'], kg: [0.3, 2], power: 0.3, speed: 0.5 },
  robalo: { name: 'Robalo', icon: '🐟', rarity: 'incomum', waters: ['sea'], kg: [1, 8], power: 0.55, speed: 0.6, rain: true },
  linguado: { name: 'Linguado', icon: '🐟', rarity: 'incomum', waters: ['sea'], kg: [0.5, 4], power: 0.4, speed: 0.3 },
  garoupa: { name: 'Garoupa', icon: '🐠', rarity: 'raro', waters: ['sea'], kg: [3, 25], power: 0.8, speed: 0.4 },
  atum: { name: 'Atum', icon: '🐟', rarity: 'epico', waters: ['sea'], kg: [20, 120], power: 0.95, speed: 0.9 },
  espadarte: { name: 'Peixe-espada', icon: '🗡️', rarity: 'lendario', waters: ['sea'], kg: [50, 250], power: 1, speed: 1 },
  polvo: { name: 'Polvo', icon: '🐙', rarity: 'raro', waters: ['sea'], kg: [1, 6], power: 0.6, speed: 0.4, night: true },
  sapo: { name: 'Sapo', icon: '🐸', rarity: 'comum', waters: ['swamp'], kg: [0.05, 0.3], power: 0.1, speed: 0.6, rain: true },
  // lixo / achados
  bota: { name: 'Bota velha', icon: '🥾', rarity: 'comum', waters: ['river', 'lake', 'swamp', 'sea', 'pool'], kg: [0.4, 0.9], power: 0.15, speed: 0.05, junk: true },
  lata: { name: 'Lata enferrujada', icon: '🥫', rarity: 'comum', waters: ['river', 'lake', 'swamp', 'sea'], kg: [0.05, 0.2], power: 0.08, speed: 0.05, junk: true },
  galho: { name: 'Galho encharcado', icon: '🪵', rarity: 'comum', waters: ['river', 'lake', 'swamp'], kg: [0.2, 1], power: 0.12, speed: 0.05, junk: true },
  alga: { name: 'Alga marinha', icon: '🌿', rarity: 'comum', waters: ['sea'], kg: [0.1, 0.4], power: 0.05, speed: 0.05, junk: true, ingredient: true },
  chinelo: { name: 'Chinelo perdido', icon: '🩴', rarity: 'comum', waters: ['pool'], kg: [0.1, 0.2], power: 0.08, speed: 0.05, junk: true },
  patinho: { name: 'Patinho de borracha', icon: '🦆', rarity: 'incomum', waters: ['pool', 'lake'], kg: [0.05, 0.1], power: 0.05, speed: 0.1, junk: true },
  moeda: { name: 'Moeda antiga', icon: '🪙', rarity: 'raro', waters: ['river', 'lake', 'sea', 'pool'], kg: [0.01, 0.02], power: 0.05, speed: 0.05, junk: true },
  bau: { name: 'Baú afundado', icon: '🧰', rarity: 'epico', waters: ['sea', 'lake'], kg: [5, 12], power: 0.7, speed: 0.1, junk: true },
};

/** Tipo de água a partir da entidade (espelho simples de engine/water.js:waterKind, sem three.js). */
export function kindOfWater(e) {
  const k = e?.waterKind;
  if (['lake', 'river', 'sea', 'pool', 'swamp'].includes(k)) return k;
  if (e?.infinite) return 'sea';
  if (Array.isArray(e?.path) && e.path.length >= 2) return 'river';
  if (typeof e?.shore === 'number' && e.shore <= 0.12 && (Number(e.depth) || 0) > 0) return 'pool';
  const hex = String(e?.shallowColor || '#3bb3c3').replace('#', '');
  const n = parseInt(hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex.slice(0, 6), 16) || 0;
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  if (b < g * 0.75 && r > b) return 'swamp';
  return 'lake';
}

/**
 * Sorteia o que vem no anzol. rnd() → [0,1). opts: { hour (0..24), rain (0..1), depth (m), bait (0 | 1 | 2) }
 * @returns {{ id, name, icon, rarity, kg, power, speed, junk }}
 */
export function rollFish(kind, rnd = Math.random, { hour = 12, rain = 0, depth = 2, bait = 0 } = {}) {
  const night = hour < 5.5 || hour > 19.5;
  const twilight = (hour >= 5.5 && hour <= 8) || (hour >= 17 && hour <= 19.5);
  const pool = Object.entries(FISH).filter(([, f]) => f.waters.includes(kind));
  if (!pool.length) return null;
  let total = 0;
  const weights = pool.map(([id, f]) => {
    let w = RARITY[f.rarity].weight;
    if (f.junk) w *= kind === 'pool' ? 3 : 0.35;
    if (f.junk && bait > 0) w *= 0.5; // V9: com isca vem menos lixo
    if (!f.junk && f.rarity !== 'comum') w *= 1 + (twilight ? 0.4 : 0) + rain * 0.5;
    if (f.night) w *= night ? 2 : 0.6;
    if (f.rain) w *= 1 + rain;
    if (!f.junk && (f.rarity === 'epico' || f.rarity === 'lendario')) w *= depth > 3 ? 1.5 : depth < 1.2 ? 0.3 : 1;
    total += w;
    return w;
  });
  const draw = () => {
    let x = rnd() * total;
    for (let i = 0; i < pool.length; i++) { x -= weights[i]; if (x <= 0) return pool[i]; }
    return pool[0];
  };
  let pick = draw();
  // V9: isca — às vezes puxa duas vezes e fica com o mais raro (empate: peixe no lugar do lixo). Sem isca, rnd() não muda.
  if (bait > 0 && rnd() < (bait >= 2 ? 0.7 : 0.35)) {
    const other = draw(), a = RARITY[other[1].rarity].weight, b = RARITY[pick[1].rarity].weight;
    if (a < b || (a === b && pick[1].junk && !other[1].junk)) pick = other;
  }
  const [id, f] = pick;
  // peso com cauda: peixes grandes são raros mesmo dentro da espécie
  const u = Math.pow(rnd(), 1.8);
  const kg = Math.round((f.kg[0] + (f.kg[1] - f.kg[0]) * u) * 100) / 100;
  return { id, name: f.name, icon: f.icon, rarity: f.rarity, kg, power: Math.min(1, f.power * (0.85 + u * 0.3)), speed: f.speed, junk: !!f.junk };
}

const fmtKg = kg => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(kg < 10 ? 2 : 1).replace('.', ',')} kg`);
export { fmtKg };

/** Item do inventário (formato do pacote I) para o que foi pescado. */
export function catchItem(c) {
  const f = FISH[c.id] || {};
  const R = RARITY[c.rarity] || RARITY.comum;
  if (c.junk && !f.ingredient) {
    return { kind: 'generic', name: c.name, icon: c.icon, qty: 1, weight: c.kg, desc: `Pescado (${R.label.toLowerCase()}).`, data: { fished: true, fish: c.id, rarity: c.rarity, tags: ['nao_comestivel'] } };
  }
  return {
    kind: 'ingredient', name: c.name, icon: c.icon, qty: 1, weight: c.kg,
    desc: `${c.name} fresco — ${fmtKg(c.kg)} (${R.label.toLowerCase()}). Cru; fica melhor cozido.`,
    data: { tags: f.ingredient ? ['vegetal', 'erva'] : ['peixe'], quality: R.quality, fish: c.id, rarity: c.rarity, kg: c.kg, fished: true },
  };
}

/** Vara de pesca (item). */
export const ROD_ITEM = { kind: 'fishing_rod', name: 'Vara de pesca', icon: '🎣', qty: 1, weight: 1.2, desc: 'Lance a linha perto de rio, lago, mar ou pântano.', data: { tool: 'fishing_rod' } };
/** V9: iscas (itens comuns de mochila; data.bait = força). */
export const BAIT_ITEMS = [
  { id: 'worm', kind: 'generic', name: 'Isca de minhoca', icon: '🪱', qty: 1, weight: 0.02, desc: 'Peixe morde mais rápido, vem menos lixo. Gasta 1 por mordida.', data: { tool: 'bait', bait: 1 } },
  { id: 'live', kind: 'generic', name: 'Isca viva', icon: '🦐', qty: 1, weight: 0.05, desc: 'Morde bem mais rápido e atrai peixe raro. Gasta 1 por mordida.', data: { tool: 'bait', bait: 2 } },
];
/** A melhor isca da lista de itens (maior data.bait) ou null. */
export const bestBait = items => (items || []).filter(i => i?.data?.tool === 'bait' && (i.qty ?? 1) > 0).sort((a, b) => (b.data.bait || 1) - (a.data.bait || 1))[0] || null;
/** O item é uma vara de pesca? */
export const isRodItem = it => !!it && (it.kind === 'fishing_rod' || it.data?.tool === 'fishing_rod' || /vara de pesca|fishing ?rod/i.test(it.name || ''));
