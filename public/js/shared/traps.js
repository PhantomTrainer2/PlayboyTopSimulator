// Presets de armadilha (zona invisível que dispara quando um token entra).
/** Presets de armadilha (preenchem a zona de uma vez — o mestre ajusta depois). */
export const TRAP_PRESETS = [
  { id: 'spikes', label: '🗡️ Fosso de espinhos', trap: { damage: '2d6', save: 'reflex', saveFormula: '', dc: 13, sound: 'trap', vfx: 'blood', message: 'O chão cede e espinhos perfuram!' } },
  { id: 'fire', label: '🔥 Jato de fogo', trap: { damage: '3d6', save: 'reflex', saveFormula: '', dc: 14, sound: 'whoosh', vfx: 'fire', message: 'Chamas jorram das paredes!' } },
  { id: 'poison', label: '☠️ Dardo envenenado', trap: { damage: '1d4', save: 'fort', saveFormula: '', dc: 12, condition: 'envenenado', sound: 'hit', vfx: 'poison', message: 'Um dardo sai da parede.' } },
  { id: 'lightning', label: '⚡ Runa elétrica', trap: { damage: '4d6', save: 'reflex', saveFormula: '', dc: 15, sound: 'thunder', vfx: 'lightning', message: 'A runa no chão explode em raios!' } },
  { id: 'net', label: '🕸️ Rede (sem dano)', trap: { damage: '', save: 'fort', saveFormula: '', dc: 12, condition: 'contido', sound: 'whoosh', vfx: 'ring', message: 'Uma rede cai do teto!' } },
  { id: 'alarm', label: '🔔 Alarme (só avisa)', trap: { damage: '', save: '', saveFormula: '', dc: 0, sound: 'bell', vfx: 'ring', message: 'Um sino toca ao longe... alguém sabe que vocês estão aqui.' } },
];
