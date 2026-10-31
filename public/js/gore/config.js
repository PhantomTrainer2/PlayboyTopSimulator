// V5 (pacote R) — Morte e gore: definições compartilhadas entre cliente e servidor (sem dependências).
//  - Ajustes da mesa (room.state.settings.gore, só o mestre muda): jogadores podem desmembrar, glory kills
//    (liga/desliga, vale para jogadores ou para todos, câmera, tempo para escolher), ragdoll.
//  - Tamanho do alvo (pequeno/médio/grande/enorme) pela ficha (D&D: "tamanho") ou pela altura do token.
//  - Coreografias dos GLORY KILLS por tamanho: o servidor escolhe a variante e agenda os membros arrancados; os
//    clientes tocam a mesma coreografia (mesma semente) — atacante e vítima animados, sangue e câmera opcional.

export const GORE_DEFAULTS = { players: true, glory: false, gloryWho: 'players', gloryCam: true, gloryTimeout: 20, ragdoll: true };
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
/** Variante pelo id (ou null). */
export function gloryVariant(size, id) { return (GLORY[size] || GLORY.medium).find(v => v.id === id) || null; }

/** Reações de desmembramento (pedido 96): golpe do atacante e reação da vítima por parte. */
export const SEVER = {
  armL: { a: 'attack-slash', react: 'hurt', cut: 'L', at: 0.72 }, armR: { a: 'attack-slash', react: 'hurt', cut: 'R', at: 0.72 },
  handL: { a: 'attack-slash', react: 'hurt', cut: 'L', at: 0.5 }, handR: { a: 'attack-slash', react: 'hurt', cut: 'R', at: 0.5 },
  legL: { a: 'attack-slash', react: 'fall', cut: 'L', at: 0.3 }, legR: { a: 'attack-slash', react: 'fall', cut: 'R', at: 0.3 },
  head: { a: 'attack-slash', react: 'die', cut: 'R', at: 0.88 },
};
