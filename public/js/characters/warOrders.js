// V8 W2 (H, item 45) — ordens (legiões) fictícias da guerra futurista GENÉRICA: paletas próprias e variantes de
// armadura. Dados puros (sem THREE, sem imports): catalog.js concatena WAR_ORDER_SETS em OUTFIT_SETS, então o criador
// de personagem e o guarda-roupa listam os conjuntos sozinhos (era 'guerra'). Nenhum nome, símbolo, facção ou desenho
// de franquia: nomes e cores são originais. A facção renegada ('corrompida') usa tons de roxo e ocre e brilho violeta.
export const WAR_ORDERS = [
  { id: 'legiao', label: 'Legião de Ferro', armor: '#5b6470', cloth: '#3f4a3a', hat: '#5b6470', cape: '#5c1418', trim: '#e0a32e' },
  { id: 'ambar', label: 'Círculo Âmbar', armor: '#6b4a24', cloth: '#4a3a22', hat: '#7a5a2a', cape: '#b07a2a', trim: '#f0d080' },
  { id: 'cinza', label: 'Coorte Cinzenta', armor: '#8a8f97', cloth: '#5a5f66', hat: '#9aa0a8', cape: '#3a3f46', trim: '#7fe7ff' },
  { id: 'azul', label: 'Vigília Azul', armor: '#2f4f7a', cloth: '#243a5c', hat: '#3c6a9a', cape: '#1c2e4a', trim: '#cfe6ff' },
  { id: 'carmim', label: 'Companhia Carmim', armor: '#3a1e22', cloth: '#2a1416', hat: '#5a2a2e', cape: '#8e1d22', trim: '#d9d2c4' },
  { id: 'corrompida', label: 'Dissidência Corroída', armor: '#2b1f33', cloth: '#1e1622', hat: '#3d2a46', cape: '#4a1f5a', trim: '#b04dff', renegade: true },
];
/** Paleta neutra das variantes (sem ordem): cor de armadura, tecido, capacete, capa e detalhe. */
export const VARIANT_PALETTE = { armor: '#4b5563', cloth: '#3b4534', hat: '#4b5563', cape: '#2e3626', trim: '#e0a32e' };

const K = (label, clothes, acc, weapons) => ({ label, clothes, acc, weapons });
/**
 * Peças de cada papel. Os textos 'cloth', 'armor', 'hat', 'cape' e 'trim' são trocados pela cor da ordem (ou da paleta
 * neutra); outros textos são cores fixas. Armas: [tipo, encaixe] (catalog.js WEAPON_INFO).
 */
export const ROLE_KIT = {
  soldier: K('Soldado', { top: ['longsleeve', 'cloth'], armor: ['war_vest', 'armor'], bottom: ['cargo', 'cloth'], shoes: ['combat_boots', '#1e1f24'], gloves: ['fingerless', '#1e1f24'] }, { hat: ['war_helmet', 'hat'], back: ['power_pack', 'cape'] }, [['plasma_rifle', 'back']]),
  sergeant: K('Sargento', { top: ['longsleeve', 'cloth'], armor: ['war_plate', 'armor'], shoulders: ['war_pauldrons', 'armor'], bottom: ['cargo', 'cloth'], shoes: ['combat_boots', '#14161c'], gloves: ['gauntlets', '#a7adb6'] }, { hat: ['war_helmet', 'hat'], back: ['cape', 'cape'] }, [['plasma_rifle', 'back']]),
  heavy: K('Pesado', { top: ['tshirt', 'cloth'], armor: ['war_plate', 'armor'], shoulders: ['war_pauldrons', 'armor'], bottom: ['cargo', 'cloth'], shoes: ['combat_boots', '#14161c'], gloves: ['gauntlets', '#a7adb6'] }, { hat: ['war_helmet', 'hat'], back: ['power_pack', 'cape'] }, [['grenade_launcher', 'back']]),
  officer: K('Oficial', { top: ['shirt', 'cloth'], armor: ['war_plate', 'armor'], shoulders: ['war_pauldrons', 'armor'], bottom: ['pants', '#14161c'], shoes: ['dress_shoes', '#14161c'], gloves: ['gauntlets', '#a7adb6'] }, { hat: ['war_helmet_officer', 'hat'], back: ['cape', 'cape'] }, [['power_sword', 'hip']]),
};
/** Variantes de armadura (cada uma com a sua peça de destaque; usam a paleta neutra). */
export const VARIANT_KIT = {
  tecnico: K('Técnico de campo', { top: ['shirt', 'cloth'], armor: ['war_vest', 'armor'], bottom: ['cargo', 'cloth'], shoes: ['combat_boots', '#1e1f24'], gloves: ['gloves', '#1e1f24'] }, { hat: ['war_helmet', 'hat'], back: ['power_pack', 'cape'] }, [['grenade_launcher', 'back']]),
  assalto: K('Assalto (mochila de salto)', { top: ['tshirt', 'cloth'], armor: ['war_plate', 'armor'], bottom: ['cargo', 'cloth'], shoes: ['combat_boots', '#14161c'], gloves: ['fingerless', '#14161c'] }, { hat: ['war_helmet', 'hat'], back: ['power_pack', 'trim'] }, [['plasma_rifle', 'back']]),
  cirurgiao: K('Cirurgião de batalha', { top: ['shirt', '#e8ecef'], armor: ['paramedic_jacket', '#dfe6e0'], bottom: ['pants', '#5a6470'], shoes: ['sneakers', '#f1efe9'], gloves: ['gloves', '#f1efe9'] }, { hat: ['war_helmet', '#f1efe9'], back: ['power_pack', '#dfe6e0'] }, []),
  veterano: K('Veterano', { top: ['longsleeve', 'cloth'], armor: ['war_plate', 'armor'], bottom: ['cargo', 'cloth'], shoes: ['combat_boots', '#14161c'], gloves: ['gauntlets', '#a7adb6'] }, { hat: ['war_helmet', 'armor'], back: ['cape', 'cape'] }, [['plasma_rifle', 'back']]),
  porta_estandarte: K('Porta-estandarte', { top: ['longsleeve', 'cloth'], armor: ['war_vest', 'armor'], bottom: ['cargo', 'cloth'], shoes: ['combat_boots', '#14161c'] }, { hat: ['war_helmet', 'hat'], back: ['cape', 'trim'] }, [['power_sword', 'hip']]),
  comandante: K('Comandante', { top: ['shirt', 'cloth'], armor: ['war_plate', 'armor'], shoulders: ['war_pauldrons', 'armor'], bottom: ['pants', '#14161c'], shoes: ['dress_shoes', '#14161c'], gloves: ['gauntlets', '#a7adb6'] }, { hat: ['war_helmet_officer', 'hat'], back: ['cape', 'cape'] }, [['power_sword', 'hip']]),
};

/** Troca os textos de cor pela paleta. */
function paint(v, pal) {
  if (!Array.isArray(v)) return v;
  return v.map(x => (x === 'cloth' || x === 'armor' || x === 'hat' || x === 'cape' || x === 'trim' ? pal[x] : x));
}
function build(kit, pal, id, label) {
  const clothes = {}, acc = {};
  for (const [slot, v] of Object.entries(kit.clothes)) clothes[slot] = paint(v, pal);
  for (const [slot, v] of Object.entries(kit.acc)) acc[slot] = paint(v, pal);
  return { id, label, era: 'guerra', clothes, acc, weapons: kit.weapons.map(([t, m]) => [t, m]) };
}

/** Id do conjunto de roupa de uma ordem para um papel (ex.: 'war_legiao_soldier'). */
export const warOrderSetId = (order, role) => `war_${order}_${role}`;
/** Conjuntos novos (OUTFIT_SETS): 6 ordens × 4 papéis base + 6 variantes com a paleta neutra. */
export const WAR_ORDER_SETS = [
  ...WAR_ORDERS.flatMap(o => Object.keys(ROLE_KIT).map(role => build(ROLE_KIT[role], o, warOrderSetId(o.id, role), `${ROLE_KIT[role].label} da ${o.label}`))),
  ...Object.keys(VARIANT_KIT).map(v => build(VARIANT_KIT[v], VARIANT_PALETTE, `war_var_${v}`, VARIANT_KIT[v].label)),
];
/** Ordem pelo id (ou null). */
export const warOrderById = id => WAR_ORDERS.find(o => o.id === id) || null;
