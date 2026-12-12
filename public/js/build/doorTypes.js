// Tipos de porta (dados puros: cliente, gerador e servidor). Campo `doorType` na entidade 'door' e
// `interact.doorType` nas portas-objeto (prop 'door:<tipo>'). A DoorView desenha o modelo e anima conforme
// `motion`; o som vem de build/sounds.js (`door-<sound>-open|close`).
//   motion: 'swing' (dobradiça) · 'double' (duas folhas de abrir) · 'slide' (corre para `slide`: 'left'|'right')
//           · 'split' (duas folhas que correm, uma para cada lado) · 'lift' (enrola para cima)
//           · 'raise' (a folha inteira sobe, sem encolher: grade levadiça)
//   speed: velocidade da animação (1 = normal; a velha é lenta) · see: vê através (vidro/grade) · auto: sensor
export const DOOR_TYPES = [
  { id: 'wood', label: 'Madeira', icon: '🚪', motion: 'swing', speed: 1, color: '#7a5230', sound: 'wood' },
  { id: 'old', label: 'Velha (range e abre devagar)', icon: '🏚️', motion: 'swing', speed: 0.28, color: '#5b4632', sound: 'old' },
  { id: 'metal', label: 'Metal', icon: '🛡️', motion: 'swing', speed: 0.75, color: '#6f7780', sound: 'metal' },
  { id: 'glass', label: 'Vidro', icon: '🪟', motion: 'swing', speed: 1.1, color: '#9aa4ae', sound: 'glass', see: true },
  { id: 'sliding', label: 'De correr', icon: '↔️', motion: 'slide', speed: 0.9, color: '#d9d2c4', sound: 'slide' },
  { id: 'auto', label: 'Automática dupla (shopping)', icon: '🛍️', motion: 'split', speed: 1.2, color: '#b8c2cc', sound: 'auto', see: true, auto: true },
  { id: 'double', label: 'Dupla (de abrir)', icon: '🚪🚪', motion: 'double', speed: 0.9, color: '#6b4426', sound: 'double' },
  { id: 'shoji', label: 'Shoji (papel, de correr)', icon: '⛩️', motion: 'slide', speed: 0.9, color: '#c9a77a', sound: 'shoji' },
  { id: 'fusuma', label: 'Fusuma (painel pintado)', icon: '🎴', motion: 'slide', speed: 0.9, color: '#e8dcc0', sound: 'shoji' },
  { id: 'gate', label: 'Portão de grade', icon: '🚧', motion: 'swing', speed: 0.55, color: '#2b2d31', sound: 'gate', see: true },
  { id: 'cell', label: 'Porta de cela (grades)', icon: '⛓️', motion: 'slide', speed: 0.55, color: '#3a3d42', sound: 'cell', see: true },
  { id: 'rollup', label: 'De enrolar (aço)', icon: '🏪', motion: 'lift', speed: 0.45, color: '#8d959e', sound: 'rollup' },
  { id: 'portcullis', label: 'Grade levadiça (portcullis)', icon: '⛓️', motion: 'raise', speed: 0.3, color: '#2b2d31', sound: 'rollup', see: true },
  { id: 'saloon', label: 'Vai-e-vem (saloon)', icon: '🤠', motion: 'double', speed: 1.4, color: '#8a5a32', sound: 'double', see: true, half: true },
];
export const DOOR_TYPE = Object.fromEntries(DOOR_TYPES.map(t => [t.id, t]));
export const doorTypeOf = e => DOOR_TYPE[e?.doorType || e?.interact?.doorType] || DOOR_TYPE.wood;
/** Raio padrão do sensor (m) das portas automáticas. */
export const AUTO_RADIUS = 2.3;
export const isAutoDoor = e => !!(e && (e.auto ?? DOOR_TYPE[e.doorType || e.interact?.doorType]?.auto));
