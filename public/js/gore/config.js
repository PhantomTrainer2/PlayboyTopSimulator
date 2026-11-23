// V5 (pacote R) — Morte e gore: definições compartilhadas entre cliente e servidor (sem dependências).
//  - Ajustes da mesa (room.state.settings.gore, só o mestre muda): jogadores podem desmembrar, glory kills
//    (liga/desliga, vale para jogadores ou para todos, câmera, tempo para escolher), ragdoll.
//  - Tamanho do alvo (pequeno/médio/grande/enorme) pela ficha (D&D: "tamanho") ou pela altura do token.
//  - Coreografias dos GLORY KILLS por tamanho: o servidor escolhe a variante e agenda os membros arrancados; os
//    clientes tocam a mesma coreografia (mesma semente) — atacante e vítima animados, sangue e câmera opcional.

// V6 (15): gloryWho padrão 'all' — finalização de NPC/token sem dono jogador vai para o MESTRE escolher
// V7 (44): gloryCooldown = segundos entre duas execuções do mesmo atacante (servidor confere).
export const GORE_DEFAULTS = { master: true, players: true, glory: false, gloryWho: 'all', gloryCam: true, gloryTimeout: 20, gloryCooldown: 6, ragdoll: true };
/** Ajustes de gore da mesa (com os padrões). */
export function goreSettings(settings) { return { ...GORE_DEFAULTS, ...((settings && settings.gore) || {}) }; }

export const SIZE_LABEL = { small: 'Pequeno', medium: 'Médio', large: 'Grande', huge: 'Enorme' };
const SIZE_TXT = [[/mi[uú]d|tiny|pequen|small/i, 'small'], [/m[eé]di|medium/i, 'medium'], [/grand|large/i, 'large'], [/enorm|huge|imens|gargant|colossal/i, 'huge']];
/** Classe de tamanho do alvo: ficha (tamanho/size) → altura do token. */
export function sizeClass(e, actor = null) {
  const t = actor?.data?.tamanho ?? actor?.data?.size ?? e?.creatureSize ?? null;
  if (typeof t === 'string') for (const [rx, k] of SIZE_TXT) if (rx.test(t)) return k;
  const h = Number(e?.size?.[1]) || 1.7, w = Number(e?.size?.[0]) || 0.8;
  const m = Math.max(h, w * 0.9);
  return m <= 1.15 ? 'small' : m <= 2.5 ? 'medium' : m <= 4.3 ? 'large' : 'huge';
}

/** Membros (pacote E da V4 + mãos na V5). */
export const PARTS = ['armL', 'armR', 'handL', 'handR', 'legL', 'legR', 'head'];
export const PART_LABEL = { armL: 'Braço esquerdo', armR: 'Braço direito', handL: 'Mão esquerda', handR: 'Mão direita', legL: 'Perna esquerda', legR: 'Perna direita', head: 'Cabeça' };
export const PART_ICON = { armL: '💪', armR: '💪', handL: '✋', handR: '✋', legL: '🦵', legR: '🦵', head: '💀' };

/**
 * Coreografias. Passos (t em s desde o início):
 *  { t, go: 'front'|'under'|'back' }        atacante avança até a vítima (investida curta)
 *  { t, leap: [h, dur], to: 'front'|'back'} atacante salta até a altura h·(altura da vítima) e volta ao chão em dur
 *  { t, a: 'attack-slash'|... , who: 'A'|'V' } animação de combate local (todos os clientes)
 *  { t, limb: 'head' }                      membro arrancado (o SERVIDOR agenda; fx 'gore.limb' para todos)
 *  { t, blood: n, cut: 'L'|'R'|'F'|'B'|'U'|'D', at: altura relativa } jato de sangue (quem escolheu pede os decalques)
 *  { t, gush: [dur, n], at }                jorro contínuo (pescoço, barriga…) — só visual em todos
 *  { t, sink: k }                           vítima afunda/ajoelha (fração da altura)
 *  { t, down: true }                        vítima desaba (morta)
 *  { t, fly: [dist, h] }                    vítima arremessada para longe do atacante
 *  { t, shake: s }                          tremor/impact frame
 *  { t, snd: 'crack'|'stomp'|'gslash'|'gush'|'bodyfall' }
 * dur = duração total (o servidor finaliza a morte nesse instante).
 */
export const GLORY = {
  small: [
    { id: 'pisao', label: 'Pisão', dur: 2.6, steps: [
      { t: 0, go: 'front' }, { t: 0.3, a: 'hit-heavy', who: 'V' }, { t: 0.45, sink: 0.55 }, { t: 0.7, a: 'attack-overhead', who: 'A' },
      { t: 1.0, snd: 'stomp' }, { t: 1.02, limb: 'head' }, { t: 1.04, blood: 1.8, cut: 'D', at: 0.25 }, { t: 1.05, shake: 0.7 },
      { t: 1.5, a: 'attack-overhead', who: 'A' }, { t: 1.82, snd: 'crack' }, { t: 1.84, blood: 1.4, cut: 'D', at: 0.2 }, { t: 1.85, shake: 0.5 }, { t: 2.0, down: true },
    ] },
    { id: 'chute', label: 'Chute para longe', dur: 2.6, steps: [
      { t: 0, go: 'front' }, { t: 0.35, a: 'attack-thrust', who: 'A' }, { t: 0.62, snd: 'crack' }, { t: 0.64, shake: 0.6 }, { t: 0.65, blood: 1.2, cut: 'F', at: 0.6 },
      { t: 0.66, fly: [4.2, 1.3] }, { t: 1.45, limb: 'armL' }, { t: 1.46, blood: 1.6, cut: 'F', at: 0.2 }, { t: 1.5, snd: 'bodyfall' }, { t: 1.55, down: true },
    ] },
  ],
  medium: [
    { id: 'decapitar', label: 'Decapitação', dur: 3.6, steps: [
      { t: 0, go: 'front' }, { t: 0.35, a: 'hit', who: 'V' }, { t: 0.7, a: 'attack-slash', who: 'A' }, { t: 0.92, snd: 'gslash' }, { t: 0.95, limb: 'head' },
      { t: 0.96, blood: 2, cut: 'R', at: 0.88 }, { t: 0.97, shake: 0.6 }, { t: 1.0, gush: [1.8, 1.2], at: 0.86 }, { t: 1.1, snd: 'gush' }, { t: 2.7, down: true },
    ] },
    { id: 'braco', label: 'Braço e estocada', dur: 3.4, steps: [
      { t: 0, go: 'front' }, { t: 0.4, a: 'attack-slash', who: 'A' }, { t: 0.62, snd: 'gslash' }, { t: 0.65, limb: 'armR' }, { t: 0.66, blood: 1.5, cut: 'L', at: 0.7 },
      { t: 0.75, a: 'hit-heavy', who: 'V' }, { t: 1.4, a: 'attack-thrust', who: 'A' }, { t: 1.68, snd: 'crack' }, { t: 1.7, blood: 2.2, cut: 'F', at: 0.6 }, { t: 1.72, shake: 0.7 },
      { t: 1.75, gush: [1.2, 0.8], at: 0.6 }, { t: 2.5, down: true },
    ] },
    { id: 'pernas', label: 'Pernas e cabeça', dur: 3.6, steps: [
      { t: 0, go: 'front' }, { t: 0.4, a: 'attack-slash', who: 'A' }, { t: 0.62, limb: 'legL' }, { t: 0.63, blood: 1.3, cut: 'R', at: 0.3 }, { t: 0.64, snd: 'gslash' },
      { t: 1.1, a: 'attack-slash', who: 'A' }, { t: 1.32, limb: 'legR' }, { t: 1.33, blood: 1.3, cut: 'L', at: 0.3 }, { t: 1.35, sink: 0.45 }, { t: 1.4, snd: 'bodyfall' },
      { t: 1.9, a: 'attack-overhead', who: 'A' }, { t: 2.25, limb: 'head' }, { t: 2.26, blood: 1.8, cut: 'D', at: 0.5 }, { t: 2.27, shake: 0.6 }, { t: 2.3, snd: 'crack' }, { t: 2.9, down: true },
    ] },
  ],
  large: [
    { id: 'tendoes', label: 'Tendões e cabeça', dur: 4, steps: [
      { t: 0, go: 'front' }, { t: 0.4, a: 'attack-slash', who: 'A' }, { t: 0.62, limb: 'legL' }, { t: 0.63, blood: 1.5, cut: 'R', at: 0.25 }, { t: 0.64, snd: 'gslash' },
      { t: 1.05, a: 'attack-slash', who: 'A' }, { t: 1.27, limb: 'legR' }, { t: 1.28, blood: 1.5, cut: 'L', at: 0.25 }, { t: 1.3, sink: 0.4 }, { t: 1.35, snd: 'bodyfall' }, { t: 1.36, shake: 0.5 },
      { t: 1.7, leap: [0.62, 1.1], to: 'front' }, { t: 2.05, a: 'attack-overhead', who: 'A' }, { t: 2.4, limb: 'head' }, { t: 2.41, blood: 2.4, cut: 'D', at: 0.6 },
      { t: 2.42, shake: 0.8 }, { t: 2.45, gush: [1.3, 1.4], at: 0.58 }, { t: 2.5, snd: 'gush' }, { t: 3.3, down: true },
    ] },
    { id: 'escalada', label: 'Escalada e estocadas', dur: 3.9, steps: [
      { t: 0, go: 'front' }, { t: 0.3, leap: [0.55, 2.2], to: 'back' }, { t: 0.75, a: 'attack-thrust', who: 'A' }, { t: 1.0, blood: 1.6, cut: 'F', at: 0.6 }, { t: 1.02, snd: 'crack' },
      { t: 1.25, a: 'attack-thrust', who: 'A' }, { t: 1.5, blood: 1.8, cut: 'B', at: 0.6 }, { t: 1.52, shake: 0.5 }, { t: 1.75, a: 'attack-overhead', who: 'A' },
      { t: 2.05, blood: 2.4, cut: 'F', at: 0.7 }, { t: 2.07, limb: 'armL' }, { t: 2.08, snd: 'gslash' }, { t: 2.1, gush: [1.4, 1.2], at: 0.62 }, { t: 3.0, down: true },
    ] },
  ],
  huge: [
    { id: 'estripar', label: 'Estripar', dur: 4, steps: [
      { t: 0, go: 'under' }, { t: 0.6, a: 'attack-thrust', who: 'A' }, { t: 0.85, snd: 'crack' }, { t: 0.88, blood: 2.4, cut: 'D', at: 0.45 }, { t: 0.9, shake: 0.6 },
      { t: 0.95, gush: [2.4, 2.2], at: 0.45 }, { t: 1.0, snd: 'gush' }, { t: 1.5, a: 'attack-slash', who: 'A' }, { t: 1.72, blood: 2.6, cut: 'R', at: 0.45 }, { t: 1.74, snd: 'gslash' },
      { t: 2.2, go: 'front' }, { t: 2.8, down: true }, { t: 3.2, shake: 0.9 }, { t: 3.2, snd: 'bodyfall' },
    ] },
    { id: 'coroa', label: 'Golpe na coroa', dur: 4.2, steps: [
      { t: 0, go: 'front' }, { t: 0.35, leap: [0.86, 2.3], to: 'front' }, { t: 0.95, a: 'attack-overhead', who: 'A' }, { t: 1.3, blood: 2, cut: 'D', at: 0.86 }, { t: 1.32, snd: 'crack' },
      { t: 1.33, shake: 0.6 }, { t: 1.55, a: 'attack-overhead', who: 'A' }, { t: 1.9, limb: 'head' }, { t: 1.91, blood: 2.6, cut: 'D', at: 0.85 }, { t: 1.92, shake: 0.9 },
      { t: 1.95, gush: [1.8, 1.8], at: 0.84 }, { t: 2.0, snd: 'gush' }, { t: 3.1, down: true }, { t: 3.5, snd: 'bodyfall' },
    ] },
  ],
};
// ---------------------------------------------------------------- V6 (15): FINALIZAÇÕES
// Quando um golpe derrubaria o alvo (PV ≤ 0), quem atacou escolhe (ou o MESTRE, se quem atacou é NPC/token sem dono
// jogador). Teclas 1–5 só com a escolha aberta. O servidor decide e aplica o resultado no fim da coreografia:
//   ko        🥊 Nocautear  — cai desacordado, VIVO (PV 0, token.ko); sem sangue
//   kill      💀 Matar      — execução sem arrancar membros; morto
//   disarm    🗡️ Desarmar   — a arma equipada cai no chão (saquinho com a arma, dá para pegar); o alvo se rende
//                            ajoelhado de mãos para o alto (token.yielded) com 1 PV
//   dismember 🦵 Desmembrar — arranca um braço ou uma perna; cai em choque, VIVO (PV 0, token.ko), sangrando
//   decap     🪓 Decapitar  — arranca a cabeça; morto
// Sem escolha no prazo: morte comum (como antes). Passos novos além dos do GLORY: { t, drop: true } (o servidor larga a
// arma nesse instante) e { t, ko: true } (a vítima tomba desacordada — só visual).
export const FINISH_CHOICES = [
  { id: 'ko', key: '1', icon: '🥊', label: 'Nocautear', hint: 'desacordado, vivo' },
  { id: 'kill', key: '2', icon: '💀', label: 'Matar', hint: 'execução' },
  { id: 'disarm', key: '3', icon: '🗡️', label: 'Desarmar', hint: 'arma no chão, rende-se com 1 PV' },
  { id: 'dismember', key: '4', icon: '🦵', label: 'Desmembrar', hint: 'braço ou perna; cai vivo' },
  { id: 'decap', key: '5', icon: '🪓', label: 'Decapitar', hint: 'arranca a cabeça' },
];
export const FINISH_IDS = FINISH_CHOICES.map(c => c.id);
/** Escolhas que matam (as outras deixam o alvo vivo). */
export const FINISH_LETHAL = new Set(['kill', 'decap', 'glory']);
const KO_ALL = [
  { id: 'nocaute', label: 'Golpe na nuca', dur: 1.9, steps: [
    { t: 0, go: 'front' }, { t: 0.3, a: 'attack-overhead', who: 'A' }, { t: 0.62, snd: 'crack' }, { t: 0.63, shake: 0.35 }, { t: 0.64, a: 'hit-heavy', who: 'V' },
    { t: 0.8, sink: 0.25 }, { t: 1.15, ko: true }, { t: 1.4, snd: 'bodyfall' },
  ] },
  { id: 'nocaute2', label: 'Dois socos', dur: 2.3, steps: [
    { t: 0, go: 'front' }, { t: 0.25, a: 'attack-thrust', who: 'A' }, { t: 0.5, snd: 'crack' }, { t: 0.52, a: 'hit', who: 'V' }, { t: 0.53, shake: 0.25 },
    { t: 0.95, a: 'attack-overhead', who: 'A' }, { t: 1.25, snd: 'crack' }, { t: 1.26, shake: 0.45 }, { t: 1.27, a: 'hit-heavy', who: 'V' }, { t: 1.4, sink: 0.25 }, { t: 1.6, ko: true }, { t: 1.85, snd: 'bodyfall' },
  ] },
];
const DISARM_ALL = [
  { id: 'desarme', label: 'Arma arrancada da mão', dur: 2.2, steps: [
    { t: 0, go: 'front' }, { t: 0.3, a: 'attack-slash', who: 'A' }, { t: 0.55, snd: 'gslash' }, { t: 0.57, drop: true }, { t: 0.58, shake: 0.3 }, { t: 0.6, a: 'hit', who: 'V' },
    { t: 1.1, a: 'attack-thrust', who: 'A' }, { t: 1.4, sink: 0.1 },
  ] },
];
const limbCut = (id, label, limb, cut, at, low) => ({ id, label, dur: 2.9, steps: [
  { t: 0, go: 'front' }, { t: 0.35, a: low ? 'attack-slash' : 'attack-overhead', who: 'A' }, { t: 0.62, snd: 'gslash' }, { t: 0.64, limb }, { t: 0.65, blood: 1.6, cut, at },
  { t: 0.66, shake: 0.55 }, { t: 0.7, a: 'hit-heavy', who: 'V' }, { t: 0.75, gush: [1.4, 0.9], at }, { t: 0.8, snd: 'gush' }, { t: 1.05, sink: low ? 0.4 : 0.2 },
  { t: 1.7, ko: true }, { t: 2.0, snd: 'bodyfall' },
] });
const DISMEMBER_ALL = [
  limbCut('braco_d', 'Braço direito', 'armR', 'L', 0.72, false), limbCut('braco_e', 'Braço esquerdo', 'armL', 'R', 0.72, false),
  limbCut('perna_d', 'Perna direita', 'legR', 'L', 0.3, true), limbCut('perna_e', 'Perna esquerda', 'legL', 'R', 0.3, true),
];
export const FINISH = {
  ko: { small: KO_ALL, medium: KO_ALL, large: KO_ALL, huge: KO_ALL },
  disarm: { small: DISARM_ALL, medium: DISARM_ALL, large: DISARM_ALL, huge: DISARM_ALL },
  dismember: { small: DISMEMBER_ALL, medium: DISMEMBER_ALL, large: DISMEMBER_ALL, huge: DISMEMBER_ALL },
  kill: {
    small: [
      { id: 'pisao_m', label: 'Pisão', dur: 2.6, steps: [
        { t: 0, go: 'front' }, { t: 0.3, a: 'hit-heavy', who: 'V' }, { t: 0.45, sink: 0.55 }, { t: 0.7, a: 'attack-overhead', who: 'A' },
        { t: 1.0, snd: 'stomp' }, { t: 1.04, blood: 1.4, cut: 'D', at: 0.25 }, { t: 1.05, shake: 0.7 },
        { t: 1.5, a: 'attack-overhead', who: 'A' }, { t: 1.82, snd: 'crack' }, { t: 1.84, blood: 1.2, cut: 'D', at: 0.2 }, { t: 1.85, shake: 0.5 }, { t: 2.0, down: true },
      ] },
      { id: 'chute_m', label: 'Chute para longe', dur: 2.4, steps: [
        { t: 0, go: 'front' }, { t: 0.35, a: 'attack-thrust', who: 'A' }, { t: 0.62, snd: 'crack' }, { t: 0.64, shake: 0.6 }, { t: 0.65, blood: 1.2, cut: 'F', at: 0.6 },
        { t: 0.66, fly: [4.2, 1.3] }, { t: 1.5, snd: 'bodyfall' }, { t: 1.55, down: true },
      ] },
    ],
    medium: [
      { id: 'estocada', label: 'Estocada no peito', dur: 3.0, steps: [
        { t: 0, go: 'front' }, { t: 0.35, a: 'attack-slash', who: 'A' }, { t: 0.58, snd: 'gslash' }, { t: 0.6, blood: 1.1, cut: 'R', at: 0.7 }, { t: 0.62, a: 'hit', who: 'V' },
        { t: 1.1, a: 'attack-thrust', who: 'A' }, { t: 1.38, snd: 'crack' }, { t: 1.4, blood: 2.2, cut: 'F', at: 0.6 }, { t: 1.42, shake: 0.7 },
        { t: 1.45, gush: [1.1, 0.8], at: 0.6 }, { t: 1.6, sink: 0.3 }, { t: 2.2, down: true },
      ] },
      { id: 'golpes', label: 'Golpes em sequência', dur: 3.2, steps: [
        { t: 0, go: 'front' }, { t: 0.3, a: 'attack-slash', who: 'A' }, { t: 0.52, snd: 'gslash' }, { t: 0.54, blood: 1.2, cut: 'L', at: 0.65 }, { t: 0.56, a: 'hit', who: 'V' },
        { t: 0.95, a: 'attack-slash', who: 'A' }, { t: 1.17, snd: 'gslash' }, { t: 1.19, blood: 1.3, cut: 'R', at: 0.6 }, { t: 1.2, a: 'hit-heavy', who: 'V' },
        { t: 1.7, a: 'attack-overhead', who: 'A' }, { t: 2.0, snd: 'crack' }, { t: 2.02, blood: 1.8, cut: 'D', at: 0.75 }, { t: 2.03, shake: 0.7 }, { t: 2.4, down: true },
      ] },
    ],
    large: [
      { id: 'pisao_g', label: 'Pisão e martelada', dur: 3.4, steps: [
        { t: 0, go: 'front' }, { t: 0.3, a: 'hit-heavy', who: 'V' }, { t: 0.5, sink: 0.4 }, { t: 0.8, a: 'attack-overhead', who: 'A' },
        { t: 1.1, snd: 'stomp' }, { t: 1.12, blood: 1.8, cut: 'D', at: 0.3 }, { t: 1.12, shake: 0.8 }, { t: 1.6, a: 'attack-overhead', who: 'A' },
        { t: 1.9, snd: 'crack' }, { t: 1.92, blood: 2.2, cut: 'D', at: 0.45 }, { t: 1.92, shake: 0.9 }, { t: 1.95, gush: [1.2, 1.2], at: 0.4 }, { t: 2.9, down: true },
      ] },
      { id: 'escalada_m', label: 'Escalada e estocadas', dur: 3.8, steps: [
        { t: 0, go: 'front' }, { t: 0.3, leap: [0.55, 2.2], to: 'back' }, { t: 0.75, a: 'attack-thrust', who: 'A' }, { t: 1.0, blood: 1.6, cut: 'F', at: 0.6 }, { t: 1.02, snd: 'crack' },
        { t: 1.25, a: 'attack-thrust', who: 'A' }, { t: 1.5, blood: 1.8, cut: 'B', at: 0.6 }, { t: 1.52, shake: 0.5 }, { t: 1.75, a: 'attack-overhead', who: 'A' },
        { t: 2.05, blood: 2.4, cut: 'F', at: 0.7 }, { t: 2.08, snd: 'gslash' }, { t: 2.1, gush: [1.4, 1.2], at: 0.62 }, { t: 3.0, down: true },
      ] },
    ],
    huge: [GLORY.huge[0], { id: 'pisao_gigante', label: 'Pisão de gigante', dur: 4.0, steps: [
      { t: 0, go: 'front' }, { t: 0.3, leap: [0.9, 2.0], to: 'front' }, { t: 0.9, a: 'attack-overhead', who: 'A' },
      { t: 1.6, snd: 'stomp' }, { t: 1.62, blood: 2.6, cut: 'D', at: 0.2 }, { t: 1.63, shake: 1 }, { t: 2.0, a: 'attack-overhead', who: 'A' },
      { t: 2.5, snd: 'crack' }, { t: 2.52, blood: 2.8, cut: 'D', at: 0.15 }, { t: 2.55, gush: [2.0, 2.0], at: 0.2 }, { t: 3.5, down: true },
    ] }],
  },
  decap: {
    small: [
      { id: 'degola_p', label: 'Degola', dur: 2.8, steps: [
        { t: 0, go: 'front' }, { t: 0.25, a: 'hit-heavy', who: 'V' }, { t: 0.35, sink: 0.35 }, { t: 0.6, a: 'attack-slash', who: 'A' }, { t: 0.82, snd: 'gslash' }, { t: 0.85, limb: 'head' },
        { t: 0.86, blood: 1.8, cut: 'R', at: 0.6 }, { t: 0.87, shake: 0.6 }, { t: 0.9, gush: [1.4, 1.0], at: 0.55 }, { t: 1.0, snd: 'gush' }, { t: 2.0, down: true },
      ] },
    ],
    medium: [GLORY.medium[0]],
    large: [
      { id: 'decap_cima', label: 'Golpe de cima', dur: 3.0, steps: [
        { t: 0, go: 'front' }, { t: 0.4, a: 'hit', who: 'V' }, { t: 0.5, a: 'attack-overhead', who: 'A' },
        { t: 1.0, limb: 'head' }, { t: 1.01, blood: 2.4, cut: 'U', at: 0.9 }, { t: 1.01, shake: 0.8 }, { t: 1.02, gush: [1.6, 1.4], at: 0.85 }, { t: 1.05, snd: 'gush' }, { t: 2.4, down: true },
      ] },
      { id: 'decap_salto', label: 'Salto e degola', dur: 3.3, steps: [
        { t: 0, go: 'front' }, { t: 0.3, a: 'hit-heavy', who: 'V' }, { t: 0.45, sink: 0.2 }, { t: 0.6, leap: [0.62, 1.2], to: 'front' }, { t: 0.95, a: 'attack-slash', who: 'A' },
        { t: 1.2, snd: 'gslash' }, { t: 1.22, limb: 'head' }, { t: 1.23, blood: 2.4, cut: 'R', at: 0.85 }, { t: 1.24, shake: 0.8 }, { t: 1.3, gush: [1.6, 1.5], at: 0.82 },
        { t: 1.35, snd: 'gush' }, { t: 2.5, down: true },
      ] },
    ],
    huge: [GLORY.huge[1], { id: 'machado_gigante', label: 'Machado de gigante', dur: 3.6, steps: [
      { t: 0, go: 'front' }, { t: 0.4, a: 'hit-heavy', who: 'V' }, { t: 0.9, a: 'attack-overhead', who: 'A' },
      { t: 1.9, limb: 'head' }, { t: 1.92, blood: 2.8, cut: 'D', at: 0.95 }, { t: 1.92, shake: 1 }, { t: 1.95, gush: [2.2, 1.8], at: 0.9 }, { t: 2.0, snd: 'gush' }, { t: 3.0, down: true },
    ] }],
  },
};
// ---------------------------------------------------------------- V7 (44): coreografias POR ARMA
// Categoria da arma de quem executa (o cliente calcula pela definição e manda; o servidor só aceita uma destas).
// V7 (44): arco/besta e magia (cajado, varinha) têm coreografia própria (antes caíam em "arma longa" e "mãos nuas").
export const WEAPON_CATS = ['short', 'long', 'heavy', 'blunt', 'spear', 'pistol', 'rifle', 'bow', 'magic', 'chain', 'unarmed'];
export const WEAPON_CAT_LABEL = { short: 'lâmina curta', long: 'espada', heavy: 'arma pesada', blunt: 'contundente', spear: 'lança', pistol: 'pistola', rifle: 'arma longa', bow: 'arco e besta', magic: 'magia', chain: 'motosserra', unarmed: 'mãos nuas' };
const CAT_RX = [
  ['pistol', /pistola|rev[oó]lver|pistol/i],
  ['rifle', /fuzil|escopeta|submetralhadora|sniper|rifle|carabina|bazuca|foguete/i],
  ['bow', /\barco\b|besta|crossbow|\bbow\b/i],
  ['magic', /cajado|varinha|magia|magic|staff|wand/i],
  ['short', /adaga|\bfaca\b|punhal|tant[oō]|kunai|canivete|dagger|knife/i],
  ['spear', /lan[cç]a(?!-?foguete)|naginata|tridente|alabarda|spear|pique/i],
  ['chain', /motosserra|serra/i],
  ['heavy', /machad|montante|nodachi|[oō]dachi|greataxe|\baxe\b|claymore/i],
  ['blunt', /martelo|ma[cç]a\b|clava|porrete|bast[aã]o|taco|mangual|hammer|mace|club/i],
  ['long', /espada|katana|wakizashi|ninjat|fac[aã]o|sabre|cimitarra|rapieira|kusarigama|sword|l[aâ]mina/i],
];
/** Categoria de uma arma (definição resolvida do arsenal) → uma de WEAPON_CATS. */
export function weaponCategory(def) {
  if (!def || def.id === 'unarmed') return 'unarmed';
  const k = def.kind, txt = `${def.base || ''} ${def.name || ''}`;
  if (k === 'firearm' || k === 'launcher') return def.automatic || (def.range || 0) > 50 || /fuzil|rifle|escopeta|shotgun|sub|sniper|bazuca|foguete/i.test(txt) ? 'rifle' : 'pistol';
  if (k === 'bow') return 'bow';
  if (k === 'magic') return 'magic';
  if (k === 'throwable') return 'unarmed';
  for (const [c, rx] of CAT_RX) if (rx.test(txt)) return c;
  if (def.damageType === 'contundente') return 'blunt';
  if (def.damageType === 'perfurante') return (def.range || 0) > 2.2 ? 'spear' : 'short';
  return 'long';
}
// Passos novos (além dos de cima): { t, da: 'anim do boneco', who } (boneco/PNG tocam a coreografia de verdade; a
// imagem comum usa o 'a' procedural), { t, hs: s } "hit stop" (os dois congelam um instante no impacto),
// { t, shot: 'pistol'|'rifle'|'shotgun' } (som + clarão do cano), { t, go: 'fly' } (vai até onde a vítima caiu).
// Na variante: cam ('close' = colada, 'low' = de baixo, padrão = em volta) e vFace: 'away' (vítima de costas).
const CAT_FINISH = {
  short: {
    kill: [
      { id: 'sk_wrist', label: 'Corte no pulso e sangria', dur: 3.0, cam: 'close', steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'gk_stab_down', a: 'attack-thrust', who: 'A' }, { t: 0.48, da: 'gkv_gut', a: 'hit', who: 'V' },
        { t: 0.5, blood: 1.3, cut: 'F', at: 0.5 }, { t: 0.5, snd: 'crack' }, { t: 0.52, hs: 0.06 },
        { t: 0.9, blood: 1.7, cut: 'U', at: 0.58 }, { t: 0.92, snd: 'gslash' }, { t: 0.93, hs: 0.07 }, { t: 1.3, gush: [1.0, 0.8], at: 0.5 }, { t: 1.32, snd: 'gush' },
        { t: 1.8, sink: 0.25 }, { t: 2.4, down: true },
      ] },
      { id: 'sk_gut', label: 'Facadas na barriga', dur: 3.0, cam: 'close', steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'gk_grab_stab', a: 'attack-thrust', who: 'A' }, { t: 0.5, da: 'gkv_gut', a: 'hit', who: 'V' },
        { t: 0.55, blood: 1.2, cut: 'F', at: 0.5 }, { t: 0.55, snd: 'crack' }, { t: 0.56, hs: 0.06 },
        { t: 0.95, blood: 1.4, cut: 'F', at: 0.52 }, { t: 0.95, snd: 'gslash' }, { t: 0.96, hs: 0.06 },
        { t: 1.35, blood: 1.8, cut: 'F', at: 0.55 }, { t: 1.36, hs: 0.08 }, { t: 1.36, shake: 0.5 },
        { t: 1.7, blood: 2.2, cut: 'U', at: 0.6 }, { t: 1.72, gush: [1.2, 1.0], at: 0.55 }, { t: 1.72, shake: 0.7 }, { t: 1.73, hs: 0.1 }, { t: 1.75, snd: 'gush' },
        { t: 1.9, sink: 0.3 }, { t: 2.4, down: true },
      ] },
      { id: 'sk_throat', label: 'Garganta, por trás', dur: 2.8, cam: 'close', vFace: 'away', steps: [
        { t: 0, go: 'back' }, { t: 0.25, da: 'gk_throat', a: 'attack-slash', who: 'A' }, { t: 0.35, da: 'gkv_throat', a: 'hit', who: 'V' },
        { t: 0.89, blood: 2.2, cut: 'F', at: 0.86 }, { t: 0.89, snd: 'gslash' }, { t: 0.9, hs: 0.1 }, { t: 0.9, shake: 0.6 }, { t: 0.95, gush: [1.6, 1.4], at: 0.84 }, { t: 1.0, snd: 'gush' },
        { t: 1.6, sink: 0.2 }, { t: 2.1, down: true },
      ] },
    ],
    decap: [
      { id: 'sk_decap', label: 'Degola por trás', dur: 3.0, cam: 'close', vFace: 'away', steps: [
        { t: 0, go: 'back' }, { t: 0.25, da: 'gk_throat', a: 'attack-slash', who: 'A' }, { t: 0.35, da: 'gkv_throat', a: 'hit', who: 'V' },
        { t: 0.89, blood: 2.0, cut: 'F', at: 0.86 }, { t: 0.89, snd: 'gslash' }, { t: 0.9, hs: 0.08 }, { t: 0.95, gush: [0.6, 1.2], at: 0.84 },
        { t: 1.45, da: 'gk_throat', a: 'attack-slash', who: 'A' }, { t: 2.09, limb: 'head' }, { t: 2.09, blood: 2.4, cut: 'U', at: 0.88 }, { t: 2.1, hs: 0.12 }, { t: 2.1, shake: 0.8 }, { t: 2.12, gush: [1.0, 1.5], at: 0.84 }, { t: 2.6, down: true },
      ] },
    ],
  },
  long: {
    kill: [
      { id: 'lg_draw', label: 'Corte ascendente e estocada', dur: 3.0, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'gk_uppercut', a: 'attack-slash', who: 'A' }, { t: 0.45, da: 'stagger', a: 'hit', who: 'V' },
        { t: 0.45, blood: 1.5, cut: 'L', at: 0.6 }, { t: 0.45, snd: 'gslash' }, { t: 0.47, hs: 0.07 },
        { t: 1.0, da: 'gk_stab_down', a: 'attack-thrust', who: 'A' }, { t: 1.3, da: 'gkv_impaled', a: 'hit-heavy', who: 'V' },
        { t: 1.3, blood: 2.1, cut: 'F', at: 0.55 }, { t: 1.31, hs: 0.1 }, { t: 1.31, shake: 0.6 }, { t: 1.33, gush: [1.1, 1.0], at: 0.55 }, { t: 2.4, down: true },
      ] },
      { id: 'lg_impale', label: 'Empalar e chutar', dur: 3.0, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.15, da: 'gk_impale', a: 'attack-thrust', who: 'A' },
        { t: 0.4, da: 'gkv_impaled', a: 'hit-heavy', who: 'V' }, { t: 0.4, blood: 2.2, cut: 'F', at: 0.58 }, { t: 0.4, snd: 'crack' }, { t: 0.41, hs: 0.12 }, { t: 0.41, shake: 0.7 }, { t: 0.45, gush: [0.9, 0.9], at: 0.58 },
        { t: 1.45, fly: [1.8, 0.25] }, { t: 1.45, blood: 1.4, cut: 'F', at: 0.55 }, { t: 1.46, hs: 0.06 }, { t: 2.0, snd: 'bodyfall' }, { t: 2.05, down: true },
      ] },
      { id: 'lg_cross', label: 'Corte em X e estocada', dur: 2.8, steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'atk_sword', a: 'attack-slash', who: 'A' }, { t: 0.45, da: 'hurt_r', a: 'hit', who: 'V' }, { t: 0.45, blood: 1.3, cut: 'L', at: 0.65 }, { t: 0.45, snd: 'gslash' }, { t: 0.46, hs: 0.06 },
        { t: 0.85, da: 'atk_sword', a: 'attack-slash', who: 'A' }, { t: 1.1, da: 'hurt_l', a: 'hit', who: 'V' }, { t: 1.1, blood: 1.5, cut: 'R', at: 0.6 }, { t: 1.1, snd: 'gslash' }, { t: 1.11, hs: 0.07 },
        { t: 1.5, da: 'attack_thrust', a: 'attack-thrust', who: 'A' }, { t: 1.75, da: 'gkv_impaled', a: 'hit-heavy', who: 'V' }, { t: 1.75, blood: 2.2, cut: 'F', at: 0.58 }, { t: 1.76, hs: 0.12 }, { t: 1.76, shake: 0.8 }, { t: 1.78, gush: [1.0, 0.9], at: 0.58 }, { t: 2.3, down: true },
      ] },
    ],
    decap: [
      { id: 'lg_spin', label: 'Giro e degola', dur: 3.0, steps: [
        { t: 0, go: 'front' }, { t: 0.15, da: 'stagger', a: 'hit', who: 'V' }, { t: 0.25, da: 'gk_spin_slash', a: 'attack-slash', who: 'A' },
        { t: 0.91, limb: 'head' }, { t: 0.91, blood: 2.4, cut: 'R', at: 0.88 }, { t: 0.91, snd: 'gslash' }, { t: 0.92, hs: 0.14 }, { t: 0.92, shake: 0.9 }, { t: 0.95, gush: [1.8, 1.6], at: 0.85 }, { t: 1.0, snd: 'gush' }, { t: 2.2, down: true },
      ] },
    ],
  },
  heavy: {
    kill: [
      { id: 'hv_hammer', label: 'Pisão e martelada na nuca', dur: 3.0, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.25, da: 'gk_stomp', a: 'attack-thrust', who: 'A' }, { t: 0.55, da: 'gkv_kneel', a: 'hit-heavy', who: 'V' },
        { t: 0.55, snd: 'crack' }, { t: 0.57, hs: 0.08 }, { t: 0.6, shake: 0.5 },
        { t: 1.2, da: 'gk_overhead_big', a: 'attack-overhead', who: 'A' }, { t: 1.6, blood: 2.2, cut: 'D', at: 0.5 }, { t: 1.6, snd: 'gslash' }, { t: 1.62, hs: 0.12 },
        { t: 1.62, shake: 0.8 }, { t: 1.64, gush: [1.2, 1.2], at: 0.5 }, { t: 2.4, down: true },
      ] },
      { id: 'hv_cleave', label: 'Chute e machadada', dur: 3.0, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'atk_kick', a: 'attack-thrust', who: 'A' }, { t: 0.48, da: 'gkv_kneel', a: 'hit-heavy', who: 'V' }, { t: 0.48, snd: 'crack' }, { t: 0.48, hs: 0.06 }, { t: 0.6, sink: 0.15 },
        { t: 1.0, da: 'atk_heavy', a: 'attack-overhead', who: 'A' }, { t: 1.42, blood: 2.4, cut: 'D', at: 0.5 }, { t: 1.42, snd: 'gslash' }, { t: 1.43, hs: 0.14 }, { t: 1.43, shake: 0.9 }, { t: 1.45, gush: [1.4, 1.4], at: 0.5 }, { t: 1.5, snd: 'gush' }, { t: 2.1, down: true },
      ] },
      { id: 'hv_chop', label: 'Machadada no ombro', dur: 3.0, steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'stagger', a: 'hit', who: 'V' }, { t: 0.4, da: 'gk_overhead_big', a: 'attack-overhead', who: 'A' },
        { t: 1.02, blood: 2.6, cut: 'D', at: 0.78 }, { t: 1.02, snd: 'crack' }, { t: 1.03, hs: 0.16 }, { t: 1.03, shake: 1 }, { t: 1.03, da: 'gkv_kneel', who: 'V' }, { t: 1.05, gush: [1.6, 1.5], at: 0.74 }, { t: 1.1, snd: 'gush' }, { t: 2.3, down: true },
      ] },
    ],
    decap: [
      { id: 'hv_split', label: 'Golpe que racha', dur: 3.2, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'stagger', a: 'hit', who: 'V' }, { t: 0.4, da: 'gk_overhead_big', a: 'attack-overhead', who: 'A' },
        { t: 1.02, limb: 'head' }, { t: 1.02, blood: 2.6, cut: 'D', at: 0.85 }, { t: 1.02, snd: 'crack' }, { t: 1.03, hs: 0.16 }, { t: 1.03, shake: 1 }, { t: 1.05, gush: [1.8, 1.6], at: 0.82 }, { t: 1.1, snd: 'gush' }, { t: 2.4, down: true },
      ] },
    ],
  },
  blunt: {
    kill: [
      { id: 'bl_pommel', label: 'Coronhada e golpe na nuca', dur: 3.0, cam: 'low', steps: [
        { t: 0, go: 'back' }, { t: 0.2, da: 'gk_buttstroke', a: 'attack-thrust', who: 'A' }, { t: 0.5, da: 'gkv_headshot', a: 'hit-heavy', who: 'V' },
        { t: 0.5, snd: 'crack' }, { t: 0.52, hs: 0.07 }, { t: 0.55, shake: 0.4 },
        { t: 1.0, da: 'gk_overhead_big', a: 'attack-overhead', who: 'A' }, { t: 1.35, blood: 1.6, cut: 'R', at: 0.6 }, { t: 1.37, hs: 0.1 }, { t: 1.38, gush: [0.8, 0.8], at: 0.6 },
        { t: 2.2, down: true },
      ] },
      { id: 'bl_crush', label: 'Esmagar o crânio', dur: 3.0, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.15, da: 'atk_blunt', a: 'attack-slash', who: 'A' }, { t: 0.42, da: 'hurt_r', a: 'hit-heavy', who: 'V' }, { t: 0.42, blood: 0.9, cut: 'L', at: 0.86 }, { t: 0.42, snd: 'crack' }, { t: 0.43, hs: 0.07 },
        { t: 0.8, da: 'gkv_kneel', who: 'V' }, { t: 0.85, sink: 0.15 }, { t: 1.0, da: 'atk_blunt_smash', a: 'attack-overhead', who: 'A' }, { t: 1.43, blood: 1.5, cut: 'D', at: 0.5 }, { t: 1.43, snd: 'crack' }, { t: 1.44, hs: 0.08 }, { t: 1.44, shake: 0.5 },
        { t: 1.8, da: 'atk_blunt_smash', a: 'attack-overhead', who: 'A' }, { t: 2.23, blood: 2.2, cut: 'D', at: 0.45 }, { t: 2.23, snd: 'stomp' }, { t: 2.24, hs: 0.14 }, { t: 2.24, shake: 0.9 }, { t: 2.6, down: true },
      ] },
      { id: 'bl_upper', label: 'Golpe de baixo para cima', dur: 2.6, steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'gk_uppercut', a: 'attack-overhead', who: 'A' }, { t: 0.65, blood: 1.6, cut: 'U', at: 0.88 }, { t: 0.65, snd: 'crack' }, { t: 0.66, hs: 0.12 }, { t: 0.66, shake: 0.8 },
        { t: 0.68, da: 'stagger', a: 'hit-heavy', who: 'V' }, { t: 0.68, fly: [3.0, 1.2] }, { t: 1.45, snd: 'bodyfall' }, { t: 1.5, down: true },
      ] },
    ],
    decap: [
      { id: 'bl_skull', label: 'Crânio esmagado', dur: 3.0, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.15, da: 'atk_blunt', a: 'attack-slash', who: 'A' }, { t: 0.42, da: 'hurt_r', a: 'hit-heavy', who: 'V' }, { t: 0.42, blood: 0.9, cut: 'L', at: 0.86 }, { t: 0.42, snd: 'crack' }, { t: 0.43, hs: 0.07 },
        { t: 0.8, da: 'gkv_kneel', who: 'V' }, { t: 0.85, sink: 0.15 }, { t: 1.0, da: 'atk_blunt_smash', a: 'attack-overhead', who: 'A' }, { t: 1.43, blood: 1.5, cut: 'D', at: 0.5 }, { t: 1.43, snd: 'crack' }, { t: 1.44, hs: 0.08 },
        { t: 1.8, da: 'atk_blunt_smash', a: 'attack-overhead', who: 'A' }, { t: 2.23, limb: 'head' }, { t: 2.23, blood: 2.4, cut: 'D', at: 0.45 }, { t: 2.23, snd: 'stomp' }, { t: 2.24, hs: 0.16 }, { t: 2.24, shake: 1 }, { t: 2.6, down: true },
      ] },
    ],
  },
  spear: {
    kill: [
      { id: 'sp_skewer', label: 'Estocada dupla e arranque', dur: 3.2, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.15, da: 'gk_impale', a: 'attack-thrust', who: 'A' }, { t: 0.4, da: 'gkv_impaled', a: 'hit-heavy', who: 'V' },
        { t: 0.4, blood: 2.0, cut: 'F', at: 0.58 }, { t: 0.41, hs: 0.1 }, { t: 0.43, gush: [0.9, 0.8], at: 0.58 },
        { t: 1.0, da: 'gk_stab_down', a: 'attack-thrust', who: 'A' }, { t: 1.2, blood: 1.8, cut: 'F', at: 0.55 }, { t: 1.21, hs: 0.08 }, { t: 1.22, snd: 'gush' },
        { t: 1.7, sink: 0.2 }, { t: 2.5, down: true },
      ] },
      { id: 'sp_lift', label: 'Empalar e erguer', dur: 3.4, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'atk_spear', a: 'attack-thrust', who: 'A' }, { t: 0.41, da: 'gkv_impaled', a: 'hit-heavy', who: 'V' }, { t: 0.41, blood: 2.0, cut: 'F', at: 0.55 }, { t: 0.41, snd: 'crack' }, { t: 0.42, hs: 0.12 }, { t: 0.42, shake: 0.6 },
        { t: 0.8, da: 'gk_lift', who: 'A' }, { t: 1.0, da: 'gkv_lifted', who: 'V' }, { t: 1.0, sink: -0.32 }, { t: 1.1, gush: [1.6, 1.2], at: 0.55 }, { t: 1.2, snd: 'gush' },
        { t: 2.3, sink: 0 }, { t: 2.35, shake: 0.6 }, { t: 2.4, snd: 'bodyfall' }, { t: 2.45, down: true },
      ] },
      { id: 'sp_pin', label: 'Derrubar e pregar no chão', dur: 2.8, steps: [
        { t: 0, go: 'front' }, { t: 0.15, da: 'atk_heavy_sweep', a: 'attack-slash', who: 'A' }, { t: 0.42, da: 'stagger', a: 'hit-heavy', who: 'V' }, { t: 0.45, snd: 'crack' }, { t: 0.46, hs: 0.06 }, { t: 0.65, down: true },
        { t: 1.1, da: 'gk_stab_down', a: 'attack-overhead', who: 'A' }, { t: 1.5, blood: 2.2, cut: 'D', at: 0.12 }, { t: 1.5, snd: 'crack' }, { t: 1.51, hs: 0.12 }, { t: 1.51, shake: 0.8 }, { t: 1.55, gush: [1.0, 0.8], at: 0.1 },
      ] },
    ],
  },
  pistol: {
    kill: [
      { id: 'ps_exec', label: 'Coronhada e tiro na cabeça', dur: 3.0, cam: 'close', steps: [
        { t: 0, go: 'front' }, { t: 0.15, da: 'atk_blunt', a: 'attack-slash', who: 'A' }, { t: 0.42, da: 'hurt_r', a: 'hit-heavy', who: 'V' }, { t: 0.42, blood: 0.8, cut: 'L', at: 0.85 }, { t: 0.42, snd: 'crack' }, { t: 0.43, hs: 0.06 },
        { t: 0.8, da: 'gkv_kneel', who: 'V' }, { t: 1.0, da: 'gk_aim_down', who: 'A' },
        { t: 1.62, shot: 'pistol' }, { t: 1.62, da: 'gkv_headshot', who: 'V' }, { t: 1.62, blood: 2.2, cut: 'F', at: 0.42 }, { t: 1.63, hs: 0.1 }, { t: 1.63, shake: 0.6 }, { t: 2.3, down: true },
      ] },
      { id: 'ps_knee', label: 'Joelho, peito e cabeça', dur: 2.6, steps: [
        { t: 0, go: 'front' }, { t: 0.1, da: 'shoot_pistol', a: 'attack-ranged', who: 'A' }, { t: 0.18, shot: 'pistol' }, { t: 0.18, blood: 1.0, cut: 'F', at: 0.25 }, { t: 0.2, da: 'gkv_kneel', a: 'hit', who: 'V' }, { t: 0.2, hs: 0.06 },
        { t: 1.1, da: 'shoot_pistol', a: 'attack-ranged', who: 'A' }, { t: 1.18, shot: 'pistol' }, { t: 1.18, blood: 1.8, cut: 'F', at: 0.5 }, { t: 1.19, hs: 0.08 },
        { t: 1.4, da: 'shoot_pistol', a: 'attack-ranged', who: 'A' }, { t: 1.48, shot: 'pistol' }, { t: 1.48, da: 'gkv_headshot', who: 'V' }, { t: 1.48, blood: 2.0, cut: 'F', at: 0.42 }, { t: 1.49, hs: 0.1 }, { t: 1.5, shake: 0.5 }, { t: 2.0, down: true },
      ] },
    ],
  },
  rifle: {
    kill: [
      { id: 'rf_butt', label: 'Coronhada e rajada', dur: 3.0, steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'gk_buttstroke', a: 'attack-thrust', who: 'A' }, { t: 0.55, da: 'stagger', a: 'hit-heavy', who: 'V' }, { t: 0.55, blood: 0.9, cut: 'R', at: 0.88 }, { t: 0.55, snd: 'crack' }, { t: 0.56, hs: 0.08 }, { t: 0.56, shake: 0.5 },
        { t: 1.3, da: 'shoot_rifle', a: 'attack-ranged', who: 'A' }, { t: 1.36, shot: 'rifle' }, { t: 1.36, blood: 1.2, cut: 'F', at: 0.62 },
        { t: 1.5, da: 'shoot_rifle', who: 'A' }, { t: 1.56, shot: 'rifle' }, { t: 1.56, blood: 1.4, cut: 'F', at: 0.58 },
        { t: 1.7, da: 'shoot_rifle', who: 'A' }, { t: 1.76, shot: 'rifle' }, { t: 1.76, blood: 2.0, cut: 'F', at: 0.6 }, { t: 1.77, hs: 0.08 }, { t: 1.78, fly: [2.0, 0.35] }, { t: 1.8, shake: 0.5 }, { t: 2.5, snd: 'bodyfall' }, { t: 2.55, down: true },
      ] },
      { id: 'rf_blast', label: 'Disparo à queima-roupa', dur: 2.4, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.3, da: 'shoot_rifle', a: 'attack-ranged', who: 'A' }, { t: 0.36, shot: 'shotgun' }, { t: 0.36, blood: 2.6, cut: 'F', at: 0.6 }, { t: 0.37, hs: 0.14 }, { t: 0.37, shake: 1.0 },
        { t: 0.4, da: 'stagger', a: 'hit-heavy', who: 'V' }, { t: 0.4, fly: [4.0, 0.7] }, { t: 0.4, gush: [1.0, 1.2], at: 0.55 }, { t: 1.2, snd: 'bodyfall' }, { t: 1.25, down: true },
      ] },
    ],
  },
  unarmed: {
    kill: [
      { id: 'ua_knee', label: 'Joelho, pisão e soco final', dur: 3.0, steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'gk_uppercut_fist', a: 'attack-thrust', who: 'A' }, { t: 0.45, da: 'gkv_kneel', a: 'hit-heavy', who: 'V' },
        { t: 0.45, blood: 1.4, cut: 'F', at: 0.6 }, { t: 0.46, snd: 'crack' }, { t: 0.48, hs: 0.06 }, { t: 0.5, shake: 0.4 },
        { t: 1.0, da: 'gk_stomp', a: 'attack-thrust', who: 'A' }, { t: 1.5, blood: 2.0, cut: 'U', at: 0.58 }, { t: 1.52, hs: 0.1 }, { t: 1.53, gush: [1.0, 1.0], at: 0.55 },
        { t: 2.0, sink: 0.2 }, { t: 2.6, down: true },
      ] },
      { id: 'ua_combo', label: 'Socos e pisão', dur: 3.2, steps: [
        { t: 0, go: 'front' }, { t: 0.1, da: 'atk_jab_cross', a: 'attack-slash', who: 'A' }, { t: 0.22, da: 'hurt', a: 'hit', who: 'V' }, { t: 0.22, snd: 'crack' }, { t: 0.23, hs: 0.04 },
        { t: 0.36, da: 'hurt_l', who: 'V' }, { t: 0.36, blood: 0.7, cut: 'L', at: 0.88 }, { t: 0.36, snd: 'crack' }, { t: 0.37, hs: 0.06 },
        { t: 0.75, da: 'gk_uppercut_fist', a: 'attack-overhead', who: 'A' }, { t: 1.2, blood: 1.0, cut: 'U', at: 0.9 }, { t: 1.2, snd: 'crack' }, { t: 1.21, hs: 0.12 }, { t: 1.21, shake: 0.7 }, { t: 1.22, fly: [1.2, 0.5] }, { t: 1.6, down: true }, { t: 1.65, snd: 'bodyfall' },
        { t: 1.9, go: 'fly' }, { t: 2.1, da: 'gk_stomp', a: 'attack-overhead', who: 'A' }, { t: 2.52, blood: 1.8, cut: 'D', at: 0.12 }, { t: 2.52, snd: 'stomp' }, { t: 2.53, hs: 0.12 }, { t: 2.53, shake: 0.8 },
      ] },
      { id: 'ua_neck', label: 'Quebrar o pescoço', dur: 2.4, cam: 'close', vFace: 'away', steps: [
        { t: 0, go: 'back' }, { t: 0.2, da: 'gk_neck_snap', a: 'attack-slash', who: 'A' }, { t: 1.04, da: 'gkv_neck', a: 'hit-heavy', who: 'V' }, { t: 1.04, snd: 'crack' }, { t: 1.05, hs: 0.16 }, { t: 1.05, shake: 0.6 }, { t: 1.6, down: true },
      ] },
    ],
    decap: [
      { id: 'ua_rip', label: 'Arrancar a cabeça', dur: 3.0, cam: 'close', vFace: 'away', steps: [
        { t: 0, go: 'back' }, { t: 0.2, da: 'gk_neck_snap', a: 'attack-slash', who: 'A' }, { t: 1.04, da: 'gkv_neck', a: 'hit-heavy', who: 'V' }, { t: 1.04, snd: 'crack' }, { t: 1.05, hs: 0.12 },
        { t: 1.5, da: 'gk_lift', who: 'A' }, { t: 1.95, limb: 'head' }, { t: 1.95, blood: 2.4, cut: 'U', at: 0.9 }, { t: 1.96, hs: 0.14 }, { t: 1.96, shake: 0.9 }, { t: 1.98, gush: [1.6, 1.6], at: 0.86 }, { t: 2.0, snd: 'gush' }, { t: 2.5, down: true },
      ] },
    ],
  },
  // V7 (44): arco/besta — flecha cravada (a vítima é empalada e cai) ou coronhada com o arco e tiro à queima-roupa.
  bow: {
    kill: [
      { id: 'bw_pin', label: 'Flecha cravada no pescoço', dur: 2.8, cam: 'close', steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'gk_impale', a: 'attack-thrust', who: 'A' }, { t: 0.45, da: 'gkv_impaled', a: 'hit', who: 'V' },
        { t: 0.45, blood: 1.6, cut: 'F', at: 0.5 }, { t: 0.45, snd: 'crack' }, { t: 0.46, hs: 0.06 }, { t: 0.5, shake: 0.4 },
        { t: 1.2, blood: 1.2, cut: 'U', at: 0.45 }, { t: 1.22, gush: [0.8, 0.8], at: 0.5 }, { t: 1.9, sink: 0.2 }, { t: 2.4, down: true },
      ] },
      { id: 'bw_butt', label: 'Coronhada com o arco', dur: 2.6, steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'gk_buttstroke', a: 'attack-thrust', who: 'A' }, { t: 0.55, da: 'stagger', a: 'hit', who: 'V' },
        { t: 0.55, blood: 0.9, cut: 'L', at: 0.8 }, { t: 0.55, snd: 'crack' }, { t: 0.56, hs: 0.07 }, { t: 0.6, shake: 0.4 },
        { t: 1.2, da: 'gkv_kneel', who: 'V' }, { t: 1.6, da: 'gk_aim_down', who: 'A' }, { t: 1.9, blood: 1.0, cut: 'F', at: 0.42 }, { t: 1.9, hs: 0.06 }, { t: 2.2, down: true },
      ] },
    ],
  },
  // V7 (44): magia (cajado/varinha) — explosão de energia que arremessa, ou drenar: a vítima é erguida e cai.
  magic: {
    kill: [
      { id: 'mg_blast', label: 'Cajado: explosão de energia', dur: 3.0, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.3, da: 'gk_overhead_big', a: 'attack-overhead', who: 'A' }, { t: 0.8, da: 'stagger', a: 'hit-heavy', who: 'V' },
        { t: 0.8, blood: 1.2, cut: 'F', at: 0.55 }, { t: 0.8, snd: 'crack' }, { t: 0.82, hs: 0.1 }, { t: 0.82, shake: 0.9 },
        { t: 1.1, fly: [3.0, 1.0] }, { t: 1.6, gush: [1.0, 1.0], at: 0.6 }, { t: 1.9, snd: 'bodyfall' }, { t: 2.2, down: true },
      ] },
      { id: 'mg_drain', label: 'Drenar a vida', dur: 3.2, cam: 'close', steps: [
        { t: 0, go: 'front' }, { t: 0.2, da: 'gk_lift', who: 'A' }, { t: 0.9, da: 'gkv_lifted', who: 'V' }, { t: 0.9, sink: -0.3 },
        { t: 1.0, blood: 1.4, cut: 'U', at: 0.7 }, { t: 1.0, snd: 'crack' }, { t: 1.02, hs: 0.1 }, { t: 1.02, shake: 0.6 },
        { t: 2.2, sink: 0 }, { t: 2.5, snd: 'bodyfall' }, { t: 2.7, down: true },
      ] },
    ],
  },
  // V7 (44+): motosserra — corte pesado de cima para baixo e serra; o sangue sai em jato e a cabeça pode ser separada.
  chain: {
    kill: [
      { id: 'ch_rip', label: 'Serra na barriga', dur: 3.0, cam: 'close', steps: [
        { t: 0, go: 'front' }, { t: 0.25, a: 'attack-overhead', who: 'A' }, { t: 0.6, a: 'hit-heavy', who: 'V' },
        { t: 0.62, blood: 2.0, cut: 'F', at: 0.5 }, { t: 0.62, snd: 'gslash' }, { t: 0.64, hs: 0.1 }, { t: 0.65, shake: 0.6 },
        { t: 1.2, a: 'attack-thrust', who: 'A' }, { t: 1.5, blood: 2.4, cut: 'F', at: 0.55 }, { t: 1.52, gush: [1.4, 1.4], at: 0.55 }, { t: 1.55, snd: 'gush' },
        { t: 2.3, sink: 0.3 }, { t: 2.7, down: true },
      ] },
      { id: 'ch_saw', label: 'Serra no ombro e no peito', dur: 3.0, steps: [
        { t: 0, go: 'front' }, { t: 0.3, a: 'attack-slash', who: 'A' }, { t: 0.7, a: 'hit', who: 'V' }, { t: 0.72, blood: 1.6, cut: 'R', at: 0.7 }, { t: 0.74, snd: 'gslash' }, { t: 0.76, hs: 0.08 },
        { t: 1.3, a: 'attack-slash', who: 'A' }, { t: 1.5, blood: 2.0, cut: 'L', at: 0.6 }, { t: 1.52, shake: 0.5 }, { t: 1.6, gush: [1.2, 1.2], at: 0.6 }, { t: 1.8, sink: 0.25 }, { t: 2.6, down: true },
      ] },
    ],
    decap: [
      { id: 'ch_head', label: 'Serra na cabeça', dur: 3.2, cam: 'low', steps: [
        { t: 0, go: 'front' }, { t: 0.3, a: 'attack-overhead', who: 'A' }, { t: 0.9, a: 'hit-heavy', who: 'V' }, { t: 1.2, limb: 'head' }, { t: 1.21, blood: 2.6, cut: 'D', at: 0.85 },
        { t: 1.22, hs: 0.14 }, { t: 1.22, shake: 0.9 }, { t: 1.25, gush: [1.8, 1.6], at: 0.82 }, { t: 1.3, snd: 'gush' }, { t: 2.6, down: true },
      ] },
    ],
  },
};
const CAT_SIZES = new Set(['small', 'medium']);
/** Variantes de uma finalização para o tamanho do alvo (V7: e para a CATEGORIA da arma de quem executa). */
export function finishList(choice, size, cat = null) {
  const C = cat && CAT_SIZES.has(size) ? CAT_FINISH[cat] : null;
  if (C) {
    const key = choice === 'glory' ? 'kill' : choice;
    const list = C[key];
    if (list?.length) return choice === 'glory' ? [...list, ...(C.decap || [])] : list;
  }
  const F = FINISH[choice]; return F ? (F[size] || F.medium || []) : (GLORY[size] || GLORY.medium);
}
/** V8-W2 F: sorteio determinístico da finalização: o mesmo par (alvo, atacante) sempre cai na mesma variante da lista. */
export function pickVariant(list, targetId, attackerId) {
  if (!list?.length) return null;
  let h = 2166136261;
  for (const c of String(targetId) + '|' + String(attackerId)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return list[(h >>> 0) % list.length];
}
/** Variante pelo id: coreografias por arma (V7), finalizações (V6) e glory kills antigos (V5). */
export function gloryVariant(size, id) {
  if (!id) return null;
  for (const c of Object.values(CAT_FINISH)) for (const l of Object.values(c)) { const v = l.find(x => x.id === id); if (v) return v; }
  for (const k of Object.keys(FINISH)) { const v = (FINISH[k][size] || FINISH[k].medium || []).find(x => x.id === id); if (v) return v; }
  return (GLORY[size] || GLORY.medium).find(v => v.id === id) || null;
}

/** Reações de desmembramento (pedido 96): golpe do atacante e reação da vítima por parte. */
export const SEVER = {
  armL: { a: 'attack-slash', react: 'hurt', cut: 'L', at: 0.72 }, armR: { a: 'attack-slash', react: 'hurt', cut: 'R', at: 0.72 },
  handL: { a: 'attack-slash', react: 'hurt', cut: 'L', at: 0.5 }, handR: { a: 'attack-slash', react: 'hurt', cut: 'R', at: 0.5 },
  legL: { a: 'attack-slash', react: 'fall', cut: 'L', at: 0.3 }, legR: { a: 'attack-slash', react: 'fall', cut: 'R', at: 0.3 },
  head: { a: 'attack-slash', react: 'die', cut: 'R', at: 0.88 },
};
