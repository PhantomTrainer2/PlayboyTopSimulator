// V5 (pacote K) — animações sociais e de postura do personagem 2.5D (boneco pintado e personagem de PNG):
// danças (101), encostar na parede / descansar na árvore e posturas nos assentos (98), sentar no chão por classe
// (estilo Ragnarok, 97), estilos de andar (99) e reações de conversa (59). Só poses (funções puras, rodam também no
// worker de pintura): o esqueleto, o IK e o desenho são os de anims.js, que chama socialAnims(A, K) ao montar a lista.
// As tabelas de estilos (id/rótulo/ícone) servem à interface (mods/social.js) e ao servidor (server/mods/social.js
// repete só os ids).

// ---------------------------------------------------------------- tabelas (interface e escolha da animação)
export const DANCES = [
  { id: 'groove', label: 'Gingado', icon: '🕺' },
  { id: 'disco', label: 'Disco', icon: '🪩' },
  { id: 'samba', label: 'Samba', icon: '💃' },
  { id: 'robot', label: 'Robô', icon: '🤖' },
  { id: 'club', label: 'Balada (pulando)', icon: '🎧' },
  { id: 'ballet', label: 'Balé', icon: '🩰' },
  { id: 'macarena', label: 'Coreografia', icon: '🙆' },
  { id: 'slow', label: 'Dança lenta', icon: '🎻' },
];
/** Estilos de andar (token.walkStyle; '' = normal). Valem para andar e correr. */
export const WALK_STYLES = [
  { id: '', label: 'Normal', icon: '🚶' },
  { id: 'delicate', label: 'Delicado', icon: '🌸' },
  { id: 'feminine', label: 'Feminino (passarela)', icon: '👠' },
  { id: 'swagger', label: 'Rebolando', icon: '🍑' },
  { id: 'brute', label: 'Bruto', icon: '🦍' },
  { id: 'clumsy', label: 'Desengonçado', icon: '🤪' },
  { id: 'elegant', label: 'Elegante', icon: '🎩' },
  { id: 'upright', label: 'Com postura (militar)', icon: '🎖️' },
  { id: 'tired', label: 'Cansado', icon: '😮‍💨' },
  { id: 'cool', label: 'Gingado (malandro)', icon: '😎' },
];
/** Jeitos de sentar no chão (token.sitStyle; '' = pela classe). */
export const FLOOR_SITS = [
  { id: 'classic', anim: 'sit_floor', label: 'Padrão (pernas dobradas)', icon: '🪑' },
  { id: 'cross', anim: 'sitf_cross', label: 'Pernas cruzadas', icon: '🧘' },
  { id: 'lotus', anim: 'sitf_lotus', label: 'Meditando (lótus)', icon: '☯️' },
  { id: 'seiza', anim: 'sitf_seiza', label: 'Seiza (de joelhos)', icon: '🍵' },
  { id: 'knee', anim: 'sitf_knee', label: 'Joelho erguido', icon: '🗡️' },
  { id: 'hug', anim: 'sitf_hug', label: 'Abraçando os joelhos', icon: '🫂' },
  { id: 'side', anim: 'sitf_side', label: 'De lado (pernas para o lado)', icon: '🧜' },
  { id: 'sprawl', anim: 'sitf_sprawl', label: 'Esparramado (apoiado nas mãos)', icon: '😌' },
  { id: 'squat', anim: 'sitf_squat', label: 'De cócoras', icon: '🥷' },
  { id: 'kneel', anim: 'sitf_kneel', label: 'Ajoelhado num joelho', icon: '🛡️' },
];
/** Jeito de sentar no chão de cada classe (V4, `token.class.id`) — como no Ragnarok, cada classe senta diferente. */
export const CLASS_FLOOR_SIT = {
  barbaro: 'sprawl', bardo: 'side', bruxo: 'knee', clerigo: 'seiza', druida: 'cross', feiticeiro: 'side', guerreiro: 'knee',
  ladino: 'squat', mago: 'cross', monge: 'lotus', paladino: 'kneel', patrulheiro: 'hug', netrunner: 'cross', solo: 'knee',
  techie: 'sprawl', medtech: 'side', nomade: 'squat', samurai: 'seiza', ronin: 'knee', ninja: 'squat', onmyoji: 'seiza',
  sohei: 'lotus', infiltrador: 'squat', atirador: 'kneel', hacker: 'cross', explosivos: 'sprawl', agente: 'kneel',
  sobrevivente: 'hug', policial: 'knee', medico: 'side', investigador: 'hug', ocultista: 'lotus',
};
/** Posturas nos assentos (token.seatStyle; '' = automático pelo assento — pacote D: poltrona/sofá → braços abertos). */
export const SEAT_STYLES = [
  { id: '', label: 'Automático (pelo assento)', icon: '🪑' },
  { id: 'upright', anim: 'sit', label: 'Reto, mãos nas coxas', icon: '🧍' },
  { id: 'arms', anim: 'sit_arms', label: 'Encostado, braços abertos', icon: '🛋️' },
  { id: 'cross', anim: 'sit_cross', label: 'Pernas cruzadas', icon: '🦵' },
  { id: 'slouch', anim: 'sit_slouch', label: 'Esparramado', icon: '😪' },
  { id: 'lean', anim: 'sit_lean', label: 'Inclinado (cotovelos nos joelhos)', icon: '🤔' },
  { id: 'back', anim: 'sit_back', label: 'Braço no encosto', icon: '😎' },
];
/** Encostar: parede (em pé) e árvore (em pé ou sentado no pé do tronco). */
export const LEAN_STYLES = [
  { id: 'wall', anim: 'lean_wall', label: 'Encostado, braços e pernas cruzados', icon: '🧱', on: 'wall' },
  { id: 'wall_foot', anim: 'lean_wall_foot', label: 'Encostado, pé na parede', icon: '🦶', on: 'wall' },
  { id: 'tree', anim: 'lean_wall', label: 'Encostado no tronco (em pé)', icon: '🌳', on: 'tree' },
  { id: 'tree_sit', anim: 'sit_tree', label: 'Sentado descansando no tronco', icon: '🌳', on: 'tree' },
  { id: 'tree_rest', anim: 'sit_tree_rest', label: 'Mãos atrás da cabeça, pernas esticadas', icon: '😴', on: 'tree' },
];
export const TALK_MOODS = [
  { id: 'pleasant', label: 'Agradável', icon: '😊' },
  { id: 'tense', label: 'Tensa', icon: '😬' },
  { id: 'unpleasant', label: 'Desagradável', icon: '😠' },
  { id: 'grim', label: 'Sombria (sussurros, choro)', icon: '😨' }, // V7 (T, 22): conversa dos mapas de terror
];
/** Reações de conversa por tipo: quem fala (speak) e quem escuta (listen, sem repetir: ouvintes da mesma rodada ficam em
 *  reações diferentes). As animações ciclam (ver actions/social.js). */
export const TALK_REACTIONS = {
  pleasant: { speak: ['talk_happy', 'talk_happy', 'talk'], listen: ['nod', 'laugh', 'listen', 'think'] },
  tense: { speak: ['talk_tense', 'talk_tense', 'talk'], listen: ['cross_arms', 'think', 'shrug', 'scratch_head', 'hands_hips', 'listen_tense'] },
  unpleasant: { speak: ['talk_angry', 'talk_angry', 'point'], listen: ['shake_head', 'cross_arms_angry', 'point', 'facepalm', 'hands_hips_angry'] },
  grim: { speak: ['hn_whisper', 'hn_whisper', 'talk_tense'], listen: ['hn_listen_void', 'hn_cry_stand', 'hn_shiver', 'shake_head', 'hn_listen_void'] }, // V7 (T, 22)
};
/** Emoji (balão) de cada reação — também é o que o token comum (imagem) mostra. */
export const REACTION_EMOJI = {
  talk: '💬', talk_happy: '😄', talk_tense: '😬', talk_angry: '😠', nod: '👍', laugh: '😂', listen: '🙂', listen_tense: '😐', think: '🤔',
  shrug: '🤷', cross_arms: '😑', cross_arms_angry: '😤', hands_hips: '😒', hands_hips_angry: '😤', scratch_head: '😅', shake_head: '🙄',
  point: '👉', facepalm: '🤦',
  hn_whisper: '🤫', hn_listen_void: '😶', hn_cry_stand: '😢', hn_shiver: '😨', // V7 (T, 22)
};
export const STYLE_IDS = {
  dance: DANCES.map(d => d.id), walk: WALK_STYLES.map(w => w.id), floor: FLOOR_SITS.map(f => f.id), seat: SEAT_STYLES.map(s => s.id),
  lean: LEAN_STYLES.map(l => l.id), mood: TALK_MOODS.map(m => m.id),
};

// ---------------------------------------------------------------- escolha da animação a partir do token (sem alocar)
const WALK_SET = new Set(WALK_STYLES.map(w => w.id).filter(Boolean));
const FLOOR_BY_ID = Object.fromEntries(FLOOR_SITS.map(f => [f.id, f.anim]));
const SEAT_BY_ID = Object.fromEntries(SEAT_STYLES.filter(s => s.anim).map(s => [s.id, s.anim]));
const WALK_NAME = {}, RUN_NAME = {};
for (const id of WALK_SET) { WALK_NAME[id] = 'walk_' + id; RUN_NAME[id] = 'run_' + id; }
/** 'walk' | 'run' com o estilo do token (token.walkStyle). */
export function styledGait(base, e) {
  const s = e?.walkStyle;
  if (!s || !WALK_SET.has(s)) return base;
  return base === 'run' ? RUN_NAME[s] : WALK_NAME[s];
}
/** Jeito de sentar no chão do token: escolha do jogador (token.sitStyle) → classe → padrão. */
export function floorSitAnim(e) {
  const own = e?.sitStyle && FLOOR_BY_ID[e.sitStyle];
  if (own) return own;
  const byClass = e?.class?.id && CLASS_FLOOR_SIT[e.class.id];
  return (byClass && FLOOR_BY_ID[byClass]) || 'sit_floor';
}
/** Postura escolhida para assentos (null = automático). */
export function seatStyleAnim(e) { return (e?.seatStyle && SEAT_BY_ID[e.seatStyle]) || null; }

// ---------------------------------------------------------------- V6 (13): conversa SENTADO
// Nome composto "<sentado>~T<reação>" (ex.: "sit_cross~Ttalk_happy", "sitf_lotus~Tnod"): as pernas, o quadril e o
// encaixe no assento vêm da animação sentada (cadeira, sofá, banco ou chão, com a postura/jeito do token) e o tronco,
// a cabeça, os braços e o rosto vêm da reação da conversa (quem fala gesticula, quem escuta acena, ri, cruza os
// braços…). Criada sob demanda (anims.js → resolveAnim), também no worker de pintura — poses são funções puras.
let _SA = null, _SB = null;
const ST_CACHE = new Map(); // base → Map(reação → nome)
/** Nome da animação sentada com a reação (sem alocar depois da 1ª vez); a base sozinha se não der para compor. */
export function seatTalkAnim(base, reaction) {
  if (!reaction || !base) return base;
  let m = ST_CACHE.get(base);
  if (!m) ST_CACHE.set(base, (m = new Map()));
  let n = m.get(reaction);
  if (n === undefined) { n = base + '~T' + reaction; if (!ensureSeatTalk(n)) n = base; m.set(reaction, n); }
  return n;
}
/** Cria A["<base>~T<reação>"] (true se existe/foi criada). */
export function ensureSeatTalk(name) {
  if (!_SA || typeof name !== 'string') return false;
  if (_SA[name]) return true;
  const i = name.indexOf('~T');
  if (i <= 0) return false;
  const base = name.slice(0, i), r = name.slice(i + 2);
  const B = _SA[base], R = _SA[r];
  if (!B || !R || !B.seat || !B.loop || !R.talk && r !== 'talk') return false;
  const sb = _SB?.spine || {}, hb = _SB?.head || {};
  _SA[name] = {
    frames: R.frames, fps: R.fps, loop: true, ik: B.ik, seat: B.seat, seatH: B.seatH, lean: B.lean,
    chair: !!B.chair || base === 'sit' || base === 'sit_arms', phase: true, talk: true, seatTalk: base,
    pose: (t, c) => {
      const p = B.pose(t, c), q = R.pose(t, c);
      // braços inteiros (com mãos) e cabeça da reação; tronco: o da base + o "gesto" da reação (sem o de pé)
      p.armL = { ...q.armL }; p.armR = { ...q.armR };
      const ph = p.head || {}, qh = q.head || {};
      p.head = { ...ph, pitch: (qh.pitch || 0) - (hb.pitch || 0) + (ph.pitch || 0) * 0.5, yaw: (qh.yaw || 0) + (ph.yaw || 0) * 0.3, roll: (qh.roll || 0) + (ph.roll || 0) * 0.5 };
      const ps = p.spine || {}, qs = q.spine || {};
      p.spine = { ...ps, pitch: (ps.pitch || 0) + 0.7 * ((qs.pitch || 0) - (sb.pitch || 0)), roll: (ps.roll || 0) + 0.7 * ((qs.roll || 0) - (sb.roll || 0)), yaw: (ps.yaw || 0) + 0.7 * ((qs.yaw || 0) - (sb.yaw || 0)) };
      if (q.breath != null) p.breath = q.breath;
      return p;
    },
    face: R.face || B.face,
  };
  return true;
}

// ---------------------------------------------------------------- poses
/**
 * Acrescenta as animações a A. K = utilitários de anims.js:
 * { merge, keys, fin, ft, SB, P, gait, WALK, RUN, both, addPose, blinkAt, TAU, PI, sm, SIT, clamp, lerp }
 */
export function socialAnims(A, K) {
  const { merge, keys, fin, ft, SB, P, gait, WALK, RUN, both, addPose, blinkAt, TAU, PI, SIT } = K;
  _SA = A; _SB = SB; // V6 (13): conversa sentado (ensureSeatTalk)
  const sin = Math.sin, cos = Math.cos, abs = Math.abs, max = Math.max, min = Math.min;
  const pos = v => max(0, v);

  // ------------------------------------------------ braços prontos
  const ARMS_X = { armL: { pitch: 0.42, roll: 0.24, twist: -1.32, elbow: 1.98, wrist: 0.12, hand: 'relax', curl: 0.5 }, armR: { pitch: 0.34, roll: 0.2, twist: -1.24, elbow: 1.86, wrist: 0.1, hand: 'relax', curl: 0.5 } };
  const HIP_L = { pitch: -0.08, roll: 0.86, twist: -1.45, elbow: 1.5, wrist: 0.25, hand: 'flat', curl: 0.2 };
  const HIP_R = { pitch: -0.06, roll: 0.84, twist: -1.42, elbow: 1.46, wrist: 0.25, hand: 'flat', curl: 0.2 };
  const CLASP = { pitch: 0.22, roll: 0.04, twist: -1.15, elbow: 0.95, wrist: 0.2, hand: 'relax', curl: 0.45 };
  const POCKET = { pitch: -0.12, roll: 0.12, twist: 0.25, elbow: 0.6, wrist: 0.35, hand: 'fist', curl: 0.7 };
  const STAND_W = { L: ft(0.064, 0.03), R: ft(-0.05, -0.012) };

  // ------------------------------------------------ danças (101) — loops; o relógio vem do servidor (todos no ritmo)
  A.dance_groove = { frames: 16, fps: 14, loop: true, ik: true, dance: true, pose: (t, c) => {
    const ph = t * TAU, s = sin(ph), b = (1 + cos(2 * ph)) / 2;
    return fin(merge(SB, {
      root: { x: 0.035 * s, y: -0.035 - 0.03 * b, roll: 0.06 * s, yaw: 0.14 * s },
      spine: { pitch: 0.07, roll: -0.08 * s, yaw: -0.18 * s }, head: { roll: 0.08 * s, pitch: 0.06 * cos(2 * ph), yaw: 0.1 * s },
      feet: { L: ft(0.085, 0.02, 0, 0.025 * pos(-s)), R: ft(-0.085, -0.02, 0, 0.025 * pos(s)) },
      armL: { pitch: 0.55 + 0.3 * s, roll: 0.28, twist: -0.25, elbow: 1.45 + 0.15 * cos(2 * ph), hand: 'fist', curl: 0.8 },
      armR: { pitch: 0.55 - 0.3 * s, roll: 0.28, twist: -0.25, elbow: 1.45 + 0.15 * cos(2 * ph), hand: 'fist', curl: 0.8 },
      breath: b, hairSwing: 0.2 * s, cloth: 0.4,
    }), c);
  }, face: t => ({ expr: 'happy', blink: blinkAt(t, [0.6]) }) };
  // Disco: braço direito aponta para o alto na diagonal e desce cruzando o corpo; quadril balança
  A.dance_disco = { frames: 24, fps: 12, loop: true, ik: true, dance: true, pose: (t, c) => {
    const up = t < 0.5 ? sin(t * 2 * PI) : 0, dn = t >= 0.5 ? sin((t - 0.5) * 2 * PI) : 0, s = sin(t * TAU * 2);
    return fin(merge(SB, {
      root: { x: 0.03 * s, roll: 0.07 * s, y: -0.03 - 0.02 * abs(s), yaw: -0.1 + 0.15 * up },
      spine: { roll: -0.06 * s + 0.06 * up, pitch: 0.02 - 0.06 * up }, head: { pitch: -0.18 * up + 0.12 * dn, yaw: 0.25 * up - 0.2 * dn, roll: 0.05 * s },
      feet: { L: ft(0.075, 0.04, 0, 0.02 * pos(s)), R: ft(-0.08, -0.03, -0.2 * up, 0.02 * pos(-s)) },
      armR: { pitch: 0.9 + 1.75 * up + 0.4 * dn, roll: 0.55 * up - 0.35 * dn, twist: -0.4 * dn, elbow: 0.12 + 0.3 * dn, hand: 'point' },
      armL: { pitch: -0.2 + 0.3 * dn, roll: 0.45 - 0.2 * up, twist: 0.3, elbow: 1.1, wrist: 0.2, hand: 'fist' },
      hairSwing: 0.2 * s, cloth: 0.5,
    }), c);
  }, face: t => ({ expr: 'flirty', mouth: t < 0.5 ? 0.15 : 0 }) };
  // Samba: pés rápidos (passo-troca-passo), quadril marcado, braços abertos girando as mãos
  A.dance_samba = { frames: 16, fps: 16, loop: true, ik: true, dance: true, pose: (t, c) => {
    const ph = t * TAU, s = sin(ph), s2 = sin(2 * ph), c2 = cos(2 * ph);
    return fin(merge(SB, {
      root: { x: 0.025 * s, y: -0.045 + 0.02 * s2, roll: 0.1 * s, yaw: 0.12 * sin(ph + 0.6), pitch: 0.03 },
      spine: { roll: -0.12 * s, yaw: -0.12 * s, pitch: -0.04 }, head: { roll: 0.06 * s, pitch: -0.04 },
      feet: { L: ft(0.06, 0.05 + 0.05 * s, -0.25 * pos(s2), 0.03 * pos(s2)), R: ft(-0.06, -0.04 - 0.05 * s, -0.25 * pos(-s2), 0.03 * pos(-s2)) },
      armL: { pitch: 0.6 + 0.2 * c2, roll: 0.95 + 0.15 * s, twist: 0.4 + 0.3 * s2, elbow: 0.75 + 0.2 * s2, wrist: 0.4 * s2, hand: 'open', curl: 0.15 },
      armR: { pitch: 0.6 - 0.2 * c2, roll: 0.95 - 0.15 * s, twist: 0.4 - 0.3 * s2, elbow: 0.75 - 0.2 * s2, wrist: -0.4 * s2, hand: 'open', curl: 0.15 },
      hairSwing: 0.3 * s, cloth: 0.8,
    }), c);
  }, face: () => ({ expr: 'happy', mouth: 0.3 }) };
  // Robô: poses angulares que "travam" e trocam de uma vez (easing linear curto + pausa)
  const ROBO = [
    { root: { yaw: 0.0 }, armL: { pitch: 1.57, roll: 0.05, elbow: 1.57, twist: 0, wrist: 0, hand: 'flat' }, armR: { pitch: 0.0, roll: 0.15, elbow: 1.57, twist: 0, hand: 'flat' }, head: { yaw: 0.5 } },
    { root: { yaw: 0.25 }, armL: { pitch: 0.0, roll: 0.15, elbow: 1.57, twist: 0, hand: 'flat' }, armR: { pitch: 1.57, roll: 0.05, elbow: 1.57, twist: 0, hand: 'flat' }, head: { yaw: -0.5 } },
    { root: { yaw: -0.25, y: -0.05 }, armL: { pitch: 0.0, roll: 1.57, elbow: 1.57, twist: 1.57, hand: 'flat' }, armR: { pitch: 0.0, roll: 1.57, elbow: 1.57, twist: 1.57, hand: 'flat' }, head: { yaw: 0, pitch: 0.15 } },
    { root: { yaw: 0 }, armL: { pitch: 1.57, roll: 0.0, elbow: 0.05, twist: 0, hand: 'flat' }, armR: { pitch: 1.57, roll: 0.0, elbow: 0.05, twist: 0, hand: 'flat' }, head: { yaw: 0, pitch: -0.1 } },
  ];
  A.dance_robot = { frames: 24, fps: 10, loop: true, ik: true, dance: true, pose: (t, c) => {
    const n = ROBO.length, x = t * n, i = Math.floor(x) % n, f = x - Math.floor(x);
    const k = f < 0.18 ? f / 0.18 : 1; // muda rápido e trava
    const a = ROBO[(i + n - 1) % n], b = ROBO[i];
    const p = keys(k, [[0, a, 'linear'], [1, b, 'linear']], SB);
    p.feet = { L: ft(0.075, 0.02), R: ft(-0.075, -0.02) };
    return fin(p, c);
  }, face: () => ({ expr: 'neutral' }) };
  // Balada: pulinhos no ritmo com os braços socando o ar ("levanta a mão")
  A.dance_club = { frames: 12, fps: 16, loop: true, ik: true, dance: true, pose: (t, c) => {
    const ph = t * TAU, b = abs(sin(ph)), s = sin(ph), up = pos(sin(2 * ph));
    const p = merge(SB, {
      root: { y: -0.05 + 0.04 * b, pitch: 0.05 }, spine: { pitch: 0.08 - 0.05 * b }, head: { pitch: 0.18 - 0.25 * b, roll: 0.05 * s },
      feet: { L: ft(0.08, 0.02, -0.35 * b), R: ft(-0.08, -0.02, -0.35 * b) },
      armR: { pitch: 2.3 + 0.4 * up, roll: 0.35, elbow: 0.6 - 0.45 * up, twist: 0.2, hand: 'fist' },
      armL: { pitch: 0.6 + 0.2 * s, roll: 0.3, elbow: 1.5, twist: -0.3, hand: 'fist' },
      hairLift: 0.3 * b, cloth: 0.7, lift: 0.035 * b,
    });
    return fin(p, c);
  }, face: () => ({ expr: 'happy', mouth: 0.45 }) };
  // Balé: ponta dos pés, braços em coroa e um giro lento
  A.dance_ballet = { frames: 32, fps: 12, loop: true, ik: true, dance: true, pose: (t, c) => {
    const ph = t * TAU, s = sin(ph), k = (1 - cos(ph)) / 2;
    return fin(merge(SB, {
      root: { yaw: 0.9 * sin(ph), y: 0.03 * k, x: 0.01 * s },
      spine: { pitch: -0.08, roll: 0.05 * s }, head: { pitch: -0.12, roll: -0.08 * s, yaw: -0.3 * sin(ph) },
      feet: { L: ft(0.025, 0.035, -0.85 * k, 0.0), R: ft(-0.025, -0.025, -0.85 * k, 0.0) },
      armL: { pitch: 1.3 + 1.2 * k, roll: 0.45 + 0.5 * (1 - k), twist: -0.7, elbow: 0.75, wrist: -0.25, hand: 'open', curl: 0.1, spread: 0.2 },
      armR: { pitch: 1.3 + 1.2 * k, roll: 0.45 + 0.5 * (1 - k), twist: -0.7, elbow: 0.75, wrist: -0.25, hand: 'open', curl: 0.1, spread: 0.2 },
      hairSwing: 0.25 * s, cloth: 0.6, lift: 0.02 * k,
    }), c);
  }, face: () => ({ expr: 'serene' }) };
  // Coreografia (estilo macarena): oito posições de braço, uma por tempo, e o rebolado no fim
  const MAC_POS = [
    { armR: { pitch: 1.55, roll: 0.05, elbow: 0.05, twist: 0, hand: 'flat' } },
    { armL: { pitch: 1.55, roll: 0.05, elbow: 0.05, twist: 0, hand: 'flat' } },
    { armR: { pitch: 1.55, elbow: 0.05, twist: 1.57, hand: 'flat' } },
    { armL: { pitch: 1.55, elbow: 0.05, twist: 1.57, hand: 'flat' } },
    { armR: { pitch: 0.95, roll: 0.2, elbow: 1.9, twist: -1.2, hand: 'flat' } },
    { armL: { pitch: 0.95, roll: 0.2, elbow: 1.9, twist: -1.2, hand: 'flat' } },
    { armR: { pitch: 2.4, roll: 0.9, elbow: 2.2, twist: 0.4, hand: 'flat' } },
    { armL: { pitch: 2.4, roll: 0.9, elbow: 2.2, twist: 0.4, hand: 'flat' } },
    { armR: { pitch: -0.2, roll: 0.75, elbow: 1.35, twist: -1.4, hand: 'flat' } },
    { armL: { pitch: -0.2, roll: 0.75, elbow: 1.35, twist: -1.4, hand: 'flat' } },
  ];
  const MAC = []; // pose acumulada a cada tempo (o braço novo muda, o outro fica onde estava)
  { let cur = {}; for (const m of MAC_POS) { cur = { ...cur, ...m }; MAC.push(cur); } }
  A.dance_macarena = { frames: 40, fps: 10, loop: true, ik: true, dance: true, pose: (t, c) => {
    const n = MAC.length + 2, x = t * n, i = Math.floor(x), f = x - i;
    const shake = i >= MAC.length ? sin(f * TAU * 2) : 0;
    let p;
    if (i >= MAC.length) p = merge(SB, MAC[MAC.length - 1]);
    else {
      const a = i === 0 ? MAC[MAC.length - 1] : MAC[i - 1];
      p = keys(Math.min(1, f / 0.35), [[0, a], [1, MAC[i], 'out']], SB);
    }
    p.root = { ...p.root, x: 0.04 * shake, roll: 0.12 * shake, y: -0.02 - 0.015 * abs(sin(x * PI)) };
    p.spine = { ...p.spine, roll: -0.1 * shake };
    p.head = { ...p.head, roll: 0.04 * sin(x * PI) };
    p.feet = { L: ft(0.07, 0.02, 0, 0.02 * pos(sin(x * PI))), R: ft(-0.07, -0.02, 0, 0.02 * pos(-sin(x * PI))) };
    return fin(p, c);
  }, face: () => ({ expr: 'happy', mouth: 0.2 }) };
  // Dança lenta: balanço de um pé para o outro, braços como se abraçasse o par
  A.dance_slow = { frames: 24, fps: 8, loop: true, ik: true, dance: true, pose: (t, c) => {
    const ph = t * TAU, s = sin(ph);
    return fin(merge(SB, {
      root: { x: 0.03 * s, roll: 0.035 * s, yaw: 0.12 * s, y: -0.015 },
      spine: { roll: -0.03 * s, pitch: 0.04 }, head: { roll: 0.12 + 0.03 * s, pitch: 0.08, yaw: 0.15 },
      feet: { L: ft(0.07, 0.02 + 0.02 * s, 0, 0.012 * pos(-s)), R: ft(-0.07, -0.02 - 0.02 * s, 0, 0.012 * pos(s)) },
      armL: { pitch: 1.15, roll: 0.5, twist: -0.9, elbow: 1.3, wrist: 0.1, hand: 'relax', curl: 0.3 },
      armR: { pitch: 1.0, roll: 0.15, twist: -0.6, elbow: 1.55, wrist: 0.2, hand: 'relax', curl: 0.4 },
      breath: (s + 1) / 2, hairSwing: 0.1 * s,
    }), c);
  }, face: () => ({ expr: 'serene' }) };

  // ------------------------------------------------ estilos de andar (99): andar e correr de cada estilo
  // G sobrescreve o ciclo de marcha (ver gait() em anims.js); extra(p, t) acrescenta trejeitos.
  const STY = {
    delicate: {
      walk: { S: 0.56, lift: 0.035, bob: 0.004, width: 0.028, strike: 0.14, off: 0.5, armSwing: 0.14, armBias: 0.08, elbow: 0.55, elbowSwing: 0.18, armRoll: 0.06, armTwist: 0.6, curl: 0.2, spread: 0.35, pelvisYaw: 0.07, hipDrop: 0.04, headPitch: 0.06, speed: 0.25,
        extra: (p, t) => { p.armL.wrist = -0.5; p.armR.wrist = -0.5; p.head.roll += 0.06; p.armL.hand = p.armR.hand = 'open'; } },
      run: { S: 0.9, lift: 0.07, kick: 0.14, width: 0.02, armSwing: 0.35, armBias: 0.3, armRoll: 0.4, elbow: 1.2, curl: 0.2, spread: 0.4, speed: 0.6, extra: (p) => { p.armL.wrist = -0.6; p.armR.wrist = -0.6; p.armL.hand = p.armR.hand = 'open'; } },
    },
    feminine: {
      walk: { width: 0.006, hipDrop: 0.075, pelvisYaw: 0.15, sway: 0.016, armSwing: 0.28, armRoll: 0.14, armTwist: 0.5, elbow: 0.32, chest: 1.6, strike: 0.2, headPitch: -0.03, lean: 0.0,
        extra: (p, t) => { p.armL.wrist = -0.2; p.armR.wrist = -0.2; p.spine.pitch -= 0.03; } },
      run: { width: 0.01, hipDrop: 0.06, armRoll: 0.32, armTwist: 0.6, elbow: 1.1, armSwing: 0.5, curl: 0.3, extra: (p) => { p.armL.wrist = -0.35; p.armR.wrist = -0.35; } },
    },
    swagger: {
      walk: { S: 0.66, width: 0.012, hipDrop: 0.12, pelvisYaw: 0.22, sway: 0.032, bob: 0.012, chest: 1.0, armSwing: 0.36, armRoll: 0.2, elbow: 0.42, lean: -0.02, speed: 0.4,
        extra: (p, t) => { const s = Math.sin(t * TAU); p.spine.roll += 0.06 * s; p.head.roll += -0.05 * s; p.armL.wrist = -0.15; p.armR.wrist = -0.15; } },
      run: { hipDrop: 0.09, pelvisYaw: 0.2, sway: 0.03, armRoll: 0.25, extra: (p, t) => { p.spine.roll += 0.05 * Math.sin(t * TAU); } },
    },
    brute: {
      walk: { S: 0.8, width: 0.078, bob: 0.02, lean: 0.14, lift: 0.06, strike: 0.12, off: 0.4, armRoll: 0.42, armSwing: 0.26, armBias: 0.1, elbow: 0.6, elbowSwing: 0.15, curl: 0.95, thumb: 0.9, pelvisYaw: 0.06, hipDrop: 0.06, chest: 3.2, headPitch: -0.12, kneeOut: 0.18, speed: 0.4,
        extra: (p, t) => { p.armL.shrug = 0.55; p.armR.shrug = 0.55; p.armL.hand = p.armR.hand = 'fist'; p.root.roll *= 1.4; } },
      run: { width: 0.06, bob: 0.03, lean: 0.3, armRoll: 0.35, armSwing: 0.6, elbow: 1.3, curl: 0.95, kneeOut: 0.15, extra: (p) => { p.armL.shrug = 0.5; p.armR.shrug = 0.5; p.armL.hand = p.armR.hand = 'fist'; } },
    },
    clumsy: {
      walk: { lift: 0.09, kick: 0.035, bob: 0.022, width: 0.05, armSwing: 0.55, armRoll: 0.32, elbow: 0.2, elbowSwing: 0.75, curl: 0.15, spread: 0.45, kneeOut: 0.3, pelvisYaw: 0.12, hipDrop: 0.06, strike: 0.32, off: 0.7, lean: 0.06, speed: 0.4,
        extra: (p, t) => { const a = Math.sin(t * TAU * 2 + 0.7), b = Math.sin(t * TAU * 3 + 1.9); p.head.roll += 0.14 * a; p.head.pitch += 0.08 * b; p.spine.roll += 0.06 * a; p.armL.roll += 0.25 * b; p.armR.roll -= 0.18 * a; p.armL.hand = p.armR.hand = 'open'; } },
      run: { lift: 0.1, kick: 0.16, armSwing: 1.0, armRoll: 0.55, elbow: 0.5, elbowSwing: 0.8, spread: 0.5, kneeOut: 0.25,
        extra: (p, t) => { const a = Math.sin(t * TAU * 2 + 0.7); p.head.roll += 0.18 * a; p.armL.roll += 0.3 * a; p.armR.roll -= 0.3 * a; p.armL.hand = p.armR.hand = 'open'; } },
    },
    elegant: {
      walk: { S: 0.82, low: 0.04, bob: 0.003, lean: -0.025, armSwing: 0.17, armBias: -0.02, elbow: 0.16, elbowSwing: 0.1, strike: 0.3, lift: 0.04, width: 0.022, headPitch: -0.06, chest: 1.3, pelvisYaw: 0.06, hipDrop: 0.03, speed: 0.4,
        extra: (p) => { p.armL.wrist = -0.25; p.armR.wrist = -0.25; p.armL.curl = 0.25; p.armR.curl = 0.25; } },
      run: { lean: 0.1, armSwing: 0.55, elbow: 1.2, width: 0.02, bob: 0.012 },
    },
    upright: {
      walk: { lean: -0.04, armSwing: 0.5, armBias: 0.04, elbow: 0.06, elbowSwing: 0.04, armRoll: 0.04, armTwist: 0.1, bob: 0.006, headPitch: -0.07, width: 0.04, chest: 0.6, curl: 0.75, thumb: 0.6, pelvisYaw: 0.05, hipDrop: 0.015, strike: 0.3, lift: 0.055,
        extra: (p) => { p.armL.hand = p.armR.hand = 'fist'; } },
      run: { lean: 0.08, armSwing: 0.85, elbow: 1.55, armRoll: 0.03, curl: 0.9, extra: (p) => { p.armL.hand = p.armR.hand = 'fist'; } },
    },
    tired: {
      walk: { S: 0.55, lift: 0.022, lean: 0.2, headPitch: 0.3, armSwing: 0.1, armBias: 0.1, elbow: 0.1, elbowSwing: 0.05, armRoll: 0.06, curl: 0.15, bob: 0.014, strike: 0.04, off: 0.28, heelOff: 0.7, pelvisYaw: 0.05, hipDrop: 0.05, speed: 0.25,
        extra: (p, t) => { p.armL.shrug = -0.4; p.armR.shrug = -0.4; p.head.roll += 0.05 * Math.sin(t * TAU); } },
      run: { S: 0.95, lean: 0.32, headPitch: 0.25, armSwing: 0.35, elbow: 0.9, lift: 0.04, kick: 0.05, bob: 0.02, speed: 0.6 },
    },
    cool: {
      walk: { bob: 0.03, low: 0.035, pelvisYaw: 0.14, lean: -0.035, armSwing: 0.42, armRoll: 0.22, elbow: 0.55, curl: 0.6, hipDrop: 0.05, width: 0.05, chest: 1.6, headPitch: -0.04,
        extra: (p, t) => { const b = Math.cos(2 * t * TAU); p.head.pitch += 0.07 * b; p.head.roll += 0.06 * Math.sin(t * TAU); p.root.y -= 0.018 * (1 + b) / 2; p.armL.wrist = 0.2; p.armR.wrist = 0.2; } },
      run: { pelvisYaw: 0.16, armRoll: 0.2, extra: (p, t) => { p.head.pitch += 0.05 * Math.cos(2 * t * TAU); } },
    },
  };
  const gaitDef = (base, G, over) => {
    const Gx = { ...G, ...over };
    // trejeitos: o do estilo vem depois do da base (furtivo/correr não têm)
    if (G.extra && over.extra) { const a = G.extra, b = over.extra; Gx.extra = (p, t) => { a(p, t); b(p, t); }; }
    const sp = base.speed * ((Gx.S || G.S) / G.S);
    return { frames: base.frames, fps: base.fps, loop: true, ik: true, speed: sp, gaitStyle: true, pose: (t, c) => gait(t, c, Gx), face: base.face };
  };
  for (const [id, st] of Object.entries(STY)) {
    A['walk_' + id] = gaitDef(A.walk, WALK, st.walk);
    A['run_' + id] = gaitDef(A.run, RUN, st.run || {});
  }

  // ------------------------------------------------ sentar no chão (97) — seat 'floor': o quadril fica em seatH
  // (fração da altura do corpo) acima do chão; ground:false (pés soltos).
  const floor = (name, o, seatH = 0.055, face) => {
    A[name] = { frames: 16, fps: 6, loop: true, seat: 'floor', seatH, phase: true, pose: t => {
      const b = sin(t * TAU);
      const p = P({ ...o, ground: false });
      return addPose(p, { spine: { pitch: b * 0.012 }, head: { yaw: 0.05 * sin(t * TAU * 0.5) }, breath: (b + 1) / 2 });
    }, face: face || (t => ({ blink: blinkAt(t, [0.45]) })) };
  };
  floor('sitf_cross', { spine: { pitch: 0.06 }, head: { pitch: -0.04 }, legL: { pitch: 1.42, roll: 1.02, knee: 2.55, foot: 0.25 }, legR: { pitch: 1.36, roll: 0.98, knee: 2.62, foot: 0.3 }, armL: { pitch: 0.42, roll: 0.06, twist: -1.05, elbow: 1.15, wrist: 0.15, hand: 'relax', curl: 0.4 }, armR: { pitch: 0.38, roll: 0.06, twist: -1.0, elbow: 1.2, wrist: 0.15, hand: 'relax', curl: 0.45 } }, 0.105);
  floor('sitf_lotus', { spine: { pitch: -0.02 }, head: { pitch: 0.04 }, legL: { pitch: 1.45, roll: 1.18, knee: 2.75, foot: 0.6 }, legR: { pitch: 1.42, roll: 1.15, knee: 2.78, foot: 0.6 }, armL: { pitch: 0.55, roll: 0.3, twist: 0.9, elbow: 0.95, wrist: -0.3, hand: 'cup', curl: 0.3 }, armR: { pitch: 0.55, roll: 0.3, twist: 0.9, elbow: 0.95, wrist: -0.3, hand: 'cup', curl: 0.3 } }, 0.075, t => ({ expr: 'serene', blink: 1 }));
  floor('sitf_seiza', { spine: { pitch: 0.0 }, head: { pitch: 0.04 }, legL: { pitch: 1.0, roll: 0.07, knee: 2.6, foot: -2.85 }, legR: { pitch: 1.0, roll: 0.07, knee: 2.6, foot: -2.85 }, armL: { pitch: 0.38, roll: 0.05, twist: -0.3, elbow: 1.05, wrist: 0.25, hand: 'relax', curl: 0.3 }, armR: { pitch: 0.38, roll: 0.05, twist: -0.3, elbow: 1.05, wrist: 0.25, hand: 'relax', curl: 0.3 } }, 0.16);
  floor('sitf_knee', { root: { pitch: -0.12 }, spine: { pitch: 0.06, roll: 0.03 }, head: { pitch: -0.02, roll: 0.06, yaw: 0.15 }, legL: { pitch: 2.15, roll: 0.12, knee: 2.35, foot: 0.4 }, legR: { pitch: 1.35, roll: 0.95, knee: 2.55, foot: 0.25 }, armL: { pitch: 0.82, roll: 0.14, twist: -0.2, elbow: 0.75, wrist: 0.7, hand: 'relax', curl: 0.4 }, armR: { pitch: -0.42, roll: 0.32, twist: 0.2, elbow: 0.12, wrist: 0.5, hand: 'flat' } }, 0.12);
  floor('sitf_hug', { root: { pitch: -0.1 }, spine: { pitch: 0.42 }, head: { pitch: 0.12, roll: 0.06 }, legL: { pitch: 2.3, roll: 0.06, knee: 2.55, foot: 0.2 }, legR: { pitch: 2.25, roll: 0.05, knee: 2.5, foot: 0.2 }, armL: { pitch: 0.95, roll: 0.22, twist: -1.25, elbow: 1.25, wrist: 0.1, hand: 'relax', curl: 0.5 }, armR: { pitch: 0.92, roll: 0.22, twist: -1.2, elbow: 1.3, wrist: 0.1, hand: 'relax', curl: 0.5 } }, 0.11);
  floor('sitf_side', { root: { yaw: 0.25, roll: 0.06 }, spine: { pitch: 0.05, roll: 0.1 }, head: { roll: -0.12, yaw: -0.2 }, legL: { pitch: 1.5, roll: -0.38, knee: 2.6, foot: 0.25, out: 0.4 }, legR: { pitch: 1.3, roll: -0.12, knee: 2.7, foot: 0.3, out: 0.5 }, armL: { pitch: 0.05, roll: 0.5, twist: 0.4, elbow: 0.12, wrist: 0.55, hand: 'flat' }, armR: { pitch: 0.75, roll: -0.05, twist: -0.5, elbow: 0.8, wrist: 0.2, hand: 'relax', curl: 0.35 } }, 0.15);
  floor('sitf_sprawl', { root: { pitch: -0.32 }, spine: { pitch: -0.08 }, head: { pitch: 0.28 }, legL: { pitch: 1.3, roll: 0.16, knee: 0.08, foot: 0.3 }, legR: { pitch: 1.95, roll: 0.12, knee: 2.1, foot: 0.3 }, armL: { pitch: -0.62, roll: 0.3, twist: 0.4, elbow: 0.12, wrist: 0.7, hand: 'flat' }, armR: { pitch: -0.6, roll: 0.3, twist: 0.4, elbow: 0.12, wrist: 0.7, hand: 'flat' } }, 0.12);
  A.sitf_squat = { frames: 16, fps: 6, loop: true, ik: true, phase: true, pose: (t, c) => {
    const b = sin(t * TAU);
    return fin(merge(SB, { root: { y: -0.4, pitch: 0.28, z: -0.03 }, spine: { pitch: 0.22 + b * 0.01 }, head: { pitch: -0.42, yaw: 0.2 * sin(t * TAU * 0.5) },
      feet: { L: ft(0.1, 0.03, 0, 0), R: ft(-0.1, 0.03, 0, 0) }, legL: { out: 0.65 }, legR: { out: 0.6 },
      armL: { pitch: 0.78, roll: 0.22, twist: -0.3, elbow: 0.85, wrist: 0.35, hand: 'relax', curl: 0.4 }, armR: { pitch: 0.75, roll: 0.22, twist: -0.3, elbow: 0.9, wrist: 0.35, hand: 'relax', curl: 0.45 },
      breath: (b + 1) / 2 }), c);
  }, face: t => ({ blink: blinkAt(t, [0.3]) }) };
  // ajoelhado num joelho (paladino/agente): pé esquerdo plantado à frente, joelho direito no chão
  A.sitf_kneel = { frames: 16, fps: 6, loop: true, ik: true, phase: true, pose: (t, c) => {
    const b = sin(t * TAU);
    return fin(merge(SB, { root: { y: -0.27, pitch: 0.04, z: -0.02 }, spine: { pitch: 0.12 + b * 0.01 }, head: { pitch: 0.12 },
      feet: { L: ft(0.07, 0.17, 0, 0), R: ft(-0.07, -0.23, -1.25, 0.0, 1.0) }, clampRoot: false,
      armL: { pitch: 1.0, roll: 0.1, twist: -0.4, elbow: 0.65, wrist: 0.35, hand: 'relax', curl: 0.4 }, armR: { pitch: 0.1, roll: 0.12, twist: 0.2, elbow: 0.35, hand: 'fist' },
      breath: (b + 1) / 2 }), c);
  }, face: t => ({ blink: blinkAt(t, [0.6]) }) };

  // ------------------------------------------------ posturas nos assentos (98) — mesmo encaixe de 'sit' (chair)
  const chair = (name, o, face) => {
    A[name] = { frames: 16, fps: 6, loop: true, seat: 'hip', chair: true, phase: true, pose: t => {
      const b = sin(t * TAU);
      return addPose(P(o), { spine: { pitch: b * 0.01 }, breath: (b + 1) / 2, head: { yaw: b * 0.04 } });
    }, face: face || (t => ({ blink: blinkAt(t, [0.55]) })) };
  };
  chair('sit_cross', { ...SIT, spine: { pitch: -0.07 }, legL: { pitch: 1.7, roll: -0.3, knee: 1.25, foot: -0.3, out: 0.1 }, legR: { pitch: 1.45, roll: 0.06, knee: 1.45 }, armL: { pitch: 0.12, roll: 0.02, twist: -0.7, elbow: 1.35, wrist: 0.3, hand: 'relax', curl: 0.3 }, armR: { pitch: 0.18, roll: 0.02, twist: -0.85, elbow: 1.3, wrist: 0.3, hand: 'relax', curl: 0.35 } });
  chair('sit_slouch', { ...SIT, root: { pitch: -0.32, z: 0.05 }, spine: { pitch: -0.05 }, head: { pitch: 0.22, roll: 0.08 }, legL: { pitch: 1.05, roll: 0.28, knee: 0.55, foot: 0.2 }, legR: { pitch: 1.1, roll: 0.22, knee: 0.7, foot: 0.2 }, armL: { pitch: 0.05, roll: 0.42, twist: 0.3, elbow: 0.35, hand: 'relax', curl: 0.35 }, armR: { pitch: 0.05, roll: 0.4, twist: 0.3, elbow: 0.3, hand: 'relax', curl: 0.35 } });
  chair('sit_lean', { ...SIT, root: { pitch: 0.2 }, spine: { pitch: 0.6 }, head: { pitch: -0.6 }, legL: { pitch: 1.4, roll: 0.15, knee: 1.55, out: 0.2 }, legR: { pitch: 1.38, roll: 0.15, knee: 1.5, out: 0.2 }, armL: { pitch: 0.42, roll: 0.06, twist: -0.6, elbow: 2.05, wrist: 0.2, hand: 'fist', curl: 0.6 }, armR: { pitch: 0.4, roll: 0.06, twist: -0.6, elbow: 2.1, wrist: 0.2, hand: 'relax', curl: 0.6 } });
  chair('sit_back', { ...SIT, spine: { pitch: -0.14, roll: -0.04 }, head: { pitch: 0.02, yaw: 0.12 }, legL: { pitch: 1.35, roll: 0.06, knee: 1.15, foot: 0.1 }, legR: { pitch: 1.3, roll: 0.02, knee: 1.05, foot: 0.1 }, armR: { pitch: -0.9, roll: 1.2, twist: 0.2, elbow: 0.35, wrist: 0.4, hand: 'relax', curl: 0.4 }, armL: { pitch: -0.1, roll: 0.06, twist: -0.4, elbow: 1.3, wrist: 0.3, hand: 'relax', curl: 0.3 } });

  // ------------------------------------------------ encostar (98): parede e árvore
  // De costas para a parede (o token olha para fora dela); tronco inclinado para trás encostando as costas.
  A.lean_wall = { frames: 24, fps: 6, loop: true, ik: true, phase: true, lean: 0.17, pose: (t, c) => {
    const b = sin(t * TAU), s2 = sin(t * TAU * 0.5);
    return fin(merge(SB, {
      root: { pitch: -0.1, z: -0.03, x: -0.012, roll: -0.03 }, spine: { pitch: -0.05 + 0.01 * b, roll: 0.02 }, head: { pitch: 0.12, yaw: 0.22 * s2, roll: 0.06 },
      feet: { L: ft(-0.07, 0.15, -0.55, 0, 0.6), R: ft(-0.035, 0.1, 0) },
      ...ARMS_X, breath: (b + 1) / 2,
    }), c);
  }, face: t => ({ blink: blinkAt(t, [0.3, 0.8]) }) };
  A.lean_wall_foot = { frames: 24, fps: 6, loop: true, ik: true, phase: true, lean: 0.16, pose: (t, c) => {
    const b = sin(t * TAU), s2 = sin(t * TAU * 0.5);
    return fin(merge(SB, {
      root: { pitch: -0.1, z: -0.03 }, spine: { pitch: -0.05 + 0.01 * b }, head: { pitch: 0.06, yaw: -0.25 * s2 },
      feet: { L: { x: 0.06, z: -0.17, f: -1.35, y: 0.17, free: true }, R: ft(-0.05, 0.07, 0) },
      armL: POCKET, armR: { ...POCKET, pitch: -0.1 }, breath: (b + 1) / 2,
    }), c);
  }, face: t => ({ blink: blinkAt(t, [0.5]) }) };
  // sentado no pé da árvore, encostado no tronco: uma perna dobrada com o braço no joelho, a outra esticada
  A.sit_tree = { frames: 20, fps: 5, loop: true, seat: 'floor', seatH: 0.09, phase: true, lean: 0.2, pose: t => {
    const b = sin(t * TAU);
    return P({ root: { pitch: -0.38 }, spine: { pitch: -0.1 + 0.012 * b }, head: { pitch: 0.12, roll: 0.14, yaw: 0.1 },
      legL: { pitch: 2.05, roll: 0.14, knee: 2.15, foot: 0.45 }, legR: { pitch: 1.26, roll: 0.1, knee: 0.12, foot: 0.3 },
      armL: { pitch: 0.78, roll: 0.16, twist: -0.3, elbow: 0.7, wrist: 0.7, hand: 'relax', curl: 0.45 }, armR: { pitch: -0.15, roll: 0.42, twist: 0.3, elbow: 0.2, wrist: 0.4, hand: 'flat' },
      breath: (b + 1) / 2, ground: false });
  }, face: t => ({ expr: 'serene', blink: blinkAt(t, [0.4, 0.9], 0.08) }) };
  A.sit_tree_rest = { frames: 20, fps: 5, loop: true, seat: 'floor', seatH: 0.055, phase: true, lean: 0.2, pose: t => {
    const b = sin(t * TAU);
    return P({ root: { pitch: -0.42 }, spine: { pitch: -0.12 + 0.012 * b }, head: { pitch: 0.1 },
      legL: { pitch: 1.2, roll: -0.05, knee: 0.08, foot: 0.35 }, legR: { pitch: 1.24, roll: 0.14, knee: 0.1, foot: 0.3 },
      armL: { pitch: 0.35, roll: 1.9, twist: -2.2, elbow: 2.4, wrist: 0.2, hand: 'relax', curl: 0.4 }, armR: { pitch: 0.35, roll: 1.9, twist: -2.2, elbow: 2.4, wrist: 0.2, hand: 'relax', curl: 0.4 },
      breath: (b + 1) / 2, ground: false });
  }, face: () => ({ expr: 'serene', blink: 1 }) };

  // ------------------------------------------------ conversa (59): quem fala e as reações de quem escuta
  const standK = (o, t, c) => fin(merge(SB, o), c);
  const talkFace = (expr, k = 1) => t => ({ expr, mouth: abs(sin(t * PI * 9)) * 0.45 * k * (0.6 + 0.4 * sin(t * PI * 3)), blink: blinkAt(t, [0.55]) });
  const talkPose = A.talk.pose;
  A.talk_happy = { frames: 24, fps: 10, loop: true, ik: true, talk: true, pose: (t, c) => { const p = talkPose(t, c); p.head.roll += 0.06; return p; }, face: talkFace('happy') };
  A.talk_tense = { frames: 24, fps: 10, loop: true, ik: true, talk: true, pose: (t, c) => {
    const ph = t * TAU, s = sin(ph * 2);
    return standK({ root: { y: -0.006 }, spine: { pitch: 0.06 }, head: { pitch: 0.06 + 0.04 * s, yaw: 0.06 * sin(ph) },
      armL: { pitch: 0.48 + 0.08 * s, roll: 0.16, twist: -0.5, elbow: 1.35 + 0.1 * s, wrist: -0.2, hand: 'open', curl: 0.25, shrug: 0.3 },
      armR: { pitch: 0.5 - 0.08 * s, roll: 0.16, twist: -0.5, elbow: 1.3 - 0.1 * s, wrist: -0.2, hand: 'open', curl: 0.25, shrug: 0.3 },
      feet: STAND_W, breath: (s + 1) / 2 }, t, c);
  }, face: talkFace('sad', 0.8) };
  A.talk_angry = { frames: 20, fps: 12, loop: true, ik: true, talk: true, pose: (t, c) => {
    const ph = t * TAU, j = pos(sin(ph * 3));
    return standK({ root: { z: 0.01 }, spine: { pitch: 0.12 + 0.04 * j }, head: { pitch: -0.08, yaw: 0.04 * sin(ph) },
      armR: { pitch: 1.3 + 0.12 * j, roll: 0.05, twist: 0.1, elbow: 0.45 - 0.3 * j, wrist: 0, hand: 'point' },
      armL: { pitch: 0.1, roll: 0.16, twist: 0.2, elbow: 0.75, hand: 'fist', curl: 0.9 },
      feet: { L: ft(0.07, 0.06), R: ft(-0.06, -0.05) } }, t, c);
  }, face: talkFace('angry', 1.1) };
  A.listen = { frames: 24, fps: 6, loop: true, ik: true, talk: true, pose: (t, c) => {
    const ph = t * TAU, b = sin(ph);
    return standK({ root: { x: 0.008, roll: -0.025 }, head: { roll: 0.12, pitch: 0.03 + 0.02 * b, yaw: 0.05 * sin(ph * 0.5) }, armL: CLASP, armR: { ...CLASP, pitch: 0.24, elbow: 0.9 }, feet: STAND_W, breath: (b + 1) / 2 }, t, c);
  }, face: t => ({ expr: 'happy', blink: blinkAt(t, [0.35]) }) };
  A.listen_tense = { frames: 24, fps: 6, loop: true, ik: true, talk: true, pose: (t, c) => {
    const ph = t * TAU, b = sin(ph);
    return standK({ head: { pitch: 0.1, yaw: 0.25 * sin(ph * 0.5) }, armL: { ...POCKET }, armR: { pitch: 0.3, roll: 0.06, twist: -1.0, elbow: 1.3, wrist: 0.1, hand: 'relax', curl: 0.5 }, feet: STAND_W, breath: (b + 1) / 2 }, t, c);
  }, face: t => ({ expr: 'sad', blink: blinkAt(t, [0.2, 0.7]) }) };
  A.nod = { frames: 16, fps: 10, loop: true, ik: true, talk: true, pose: (t, c) => {
    const ph = t * TAU, n = sin(ph * 2);
    return standK({ head: { pitch: 0.06 + 0.13 * n, roll: 0.05 }, spine: { pitch: 0.02 + 0.015 * n }, armL: CLASP, armR: { ...CLASP, pitch: 0.24 }, feet: STAND_W }, t, c);
  }, face: () => ({ expr: 'happy' }) };
  A.laugh = { frames: 16, fps: 12, loop: true, ik: true, talk: true, pose: (t, c) => {
    const ph = t * TAU, b = abs(sin(ph * 2));
    return standK({ root: { y: -0.01 - 0.012 * b }, spine: { pitch: -0.06 - 0.05 * b }, head: { pitch: -0.28 - 0.08 * b, roll: 0.05 },
      armR: { pitch: 0.38, roll: 0.06, twist: -1.2, elbow: 1.55, wrist: 0.2, hand: 'open', curl: 0.2, shrug: 0.4 * b },
      armL: { pitch: 0.15 + 0.1 * b, roll: 0.2, twist: 0.2, elbow: 0.5, hand: 'relax', shrug: 0.4 * b },
      feet: STAND_W, breath: b }, t, c);
  }, face: t => ({ expr: 'happy', mouth: 0.55 + 0.3 * abs(sin(t * PI * 4)) }) };
  A.think = { frames: 24, fps: 6, loop: true, ik: true, talk: true, pose: (t, c) => {
    const ph = t * TAU, b = sin(ph);
    return standK({ head: { pitch: 0.02, roll: -0.1, yaw: 0.15 + 0.05 * b }, spine: { pitch: 0.03 },
      armR: { pitch: 0.55, roll: 0.02, twist: -0.5, elbow: 2.5 + 0.03 * b, wrist: 0.35, hand: 'fist', curl: 0.7 },
      armL: { pitch: 0.18, roll: 0.12, twist: -1.35, elbow: 1.62, wrist: 0.1, hand: 'relax', curl: 0.5 },
      feet: STAND_W, breath: (b + 1) / 2 }, t, c);
  }, face: t => ({ expr: 'serene', blink: blinkAt(t, [0.25]) }) };
  A.shrug = { frames: 16, fps: 8, loop: true, ik: true, talk: true, pose: (t, c) => {
    const k = (1 - cos(t * TAU)) / 2;
    return standK({ head: { roll: 0.15 * k, pitch: -0.04 }, spine: { pitch: -0.02 },
      armL: { pitch: 0.3, roll: 0.3 + 0.2 * k, twist: 1.0, elbow: 1.35, wrist: -0.35, hand: 'open', curl: 0.1, shrug: 0.9 * k },
      armR: { pitch: 0.3, roll: 0.3 + 0.2 * k, twist: 1.0, elbow: 1.35, wrist: -0.35, hand: 'open', curl: 0.1, shrug: 0.9 * k },
      feet: STAND_W }, t, c);
  }, face: () => ({ expr: 'sad' }) };
  A.cross_arms = { frames: 24, fps: 6, loop: true, ik: true, talk: true, pose: (t, c) => {
    const b = sin(t * TAU);
    return standK({ root: { x: 0.012, roll: -0.035, pitch: -0.02 }, spine: { pitch: -0.03 }, head: { roll: 0.05, pitch: 0.02, yaw: 0.06 * sin(t * TAU * 0.5) }, ...ARMS_X, feet: { L: ft(0.07, 0.03), R: ft(-0.06, -0.01) }, breath: (b + 1) / 2 }, t, c);
  }, face: t => ({ expr: 'neutral', blink: blinkAt(t, [0.5]) }) };
  A.cross_arms_angry = { frames: 16, fps: 8, loop: true, ik: true, talk: true, pose: (t, c) => {
    const tap = pos(sin(t * TAU * 2));
    return standK({ root: { yaw: 0.25, pitch: -0.03 }, spine: { pitch: -0.04 }, head: { yaw: -0.15, pitch: -0.08, roll: -0.05 }, ...ARMS_X,
      feet: { L: ft(0.07, 0.05, 0.35 * tap), R: ft(-0.06, -0.01) } }, t, c);
  }, face: () => ({ expr: 'angry' }) };
  A.hands_hips = { frames: 24, fps: 6, loop: true, ik: true, talk: true, pose: (t, c) => {
    const b = sin(t * TAU);
    return standK({ root: { x: -0.01, roll: 0.03 }, spine: { pitch: -0.02 }, head: { roll: -0.06, pitch: 0.02 + 0.02 * b }, armL: HIP_L, armR: HIP_R, feet: { L: ft(0.08, 0.02), R: ft(-0.08, -0.01) }, breath: (b + 1) / 2 }, t, c);
  }, face: () => ({ expr: 'disgusted' }) };
  A.hands_hips_angry = { frames: 16, fps: 8, loop: true, ik: true, talk: true, pose: (t, c) => {
    const s = sin(t * TAU * 2);
    return standK({ spine: { pitch: 0.06 }, head: { pitch: -0.06, yaw: 0.05 * s }, armL: HIP_L, armR: HIP_R, feet: { L: ft(0.085, 0.04), R: ft(-0.085, -0.02) } }, t, c);
  }, face: () => ({ expr: 'angry', mouth: 0.1 }) };
  A.scratch_head = { frames: 16, fps: 10, loop: true, ik: true, talk: true, pose: (t, c) => {
    const s = sin(t * TAU * 3);
    return standK({ head: { roll: 0.12, pitch: 0.06 }, spine: { pitch: 0.02 },
      armR: { pitch: 0.45, roll: 1.6, twist: 1.35, elbow: 2.3 + 0.08 * s, wrist: 0.25 + 0.2 * s, hand: 'claw' },
      armL: { pitch: 0.05, roll: 0.12, elbow: 0.3, hand: 'relax' }, feet: STAND_W }, t, c);
  }, face: () => ({ expr: 'sad', mouth: 0.1 }) };
  A.shake_head = { frames: 16, fps: 10, loop: true, ik: true, talk: true, pose: (t, c) => {
    const s = sin(t * TAU * 2);
    return standK({ head: { yaw: 0.32 * s, pitch: 0.08 }, spine: { pitch: 0.02 }, ...ARMS_X, feet: STAND_W }, t, c);
  }, face: () => ({ expr: 'disgusted' }) };
  A.point = { frames: 16, fps: 10, loop: true, ik: true, talk: true, pose: (t, c) => {
    const j = pos(sin(t * TAU * 2));
    return standK({ spine: { pitch: 0.06 + 0.03 * j }, head: { pitch: -0.05 },
      armR: { pitch: 1.42 + 0.06 * j, roll: 0.06, twist: 0.1, elbow: 0.1 + 0.15 * j, wrist: 0, hand: 'point' }, armL: HIP_L,
      feet: { L: ft(0.07, 0.06), R: ft(-0.06, -0.04) } }, t, c);
  }, face: t => ({ expr: 'angry', mouth: abs(sin(t * PI * 6)) * 0.35 }) };
  A.facepalm = { frames: 16, fps: 8, loop: true, ik: true, talk: true, pose: (t, c) => {
    const s = sin(t * TAU);
    return standK({ spine: { pitch: 0.1 }, head: { pitch: 0.35, yaw: 0.06 * s, roll: -0.05 },
      armR: { pitch: 0.82, roll: 0.02, twist: -0.6, elbow: 2.42, wrist: -0.15, hand: 'open', curl: 0.2 },
      armL: { pitch: 0.18, roll: 0.12, twist: -1.3, elbow: 1.5, wrist: 0.1, hand: 'relax', curl: 0.5 }, feet: STAND_W }, t, c);
  }, face: () => ({ expr: 'sad' }) };
}

