// V9 (3.2e): relógio único dos semáforos, para o servidor (que para os carros) e o cliente (que acende as lentes).
// Puro e sem rede: o estado sai do nó do grafo (scene.traffic.nodes) e da hora (servidor: Date.now(); cliente:
// app.socket.serverNow()). Eixo 0 = rua ao longo de X; eixo 1 = rua ao longo de Z.
// Ciclo de 33 s: eixo 0 verde [0,12), amarelo [12,15), vermelho geral [15;16,5); depois o mesmo para o eixo 1.

export const CYCLE = { green: 12000, yellow: 3000, allRed: 1500 };
export const HALF_CYCLE = CYCLE.green + CYCLE.yellow + CYCLE.allRed;
export const PERIOD = 2 * HALF_CYCLE;
export const LIGHT_MODES = ['auto', 'flash', 'off'];

/** Deslocamento do cruzamento no ciclo (0..PERIOD-1): hash inteiro de [x, z] do NÓ guardado no grafo; sem nó → 0. */
export function nodeOffset(node) {
  if (!node) return 0;
  let h = Math.imul(Math.round(node[0] * 100) ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul((Math.round(node[1] * 100) + 0x165667b1) | 0, 0x85ebca6b);
  h ^= h >>> 15; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 13;
  return (h >>> 0) % PERIOD;
}

/** Tempo (ms) desde o início do verde do eixo, no ciclo do nó. */
function phaseOf(node, axis, nowMs) {
  const t = (nowMs + nodeOffset(node) - (axis ? HALF_CYCLE : 0)) % PERIOD;
  return t < 0 ? t + PERIOD : t;
}

/** 'G' | 'Y' | 'R' | 'FLASH' (amarelo piscando) | 'OFF'. */
export function stateOf(node, axis, nowMs, mode = 'auto') {
  if (mode === 'off') return 'OFF';
  if (mode === 'flash') return 'FLASH';
  const t = phaseOf(node, axis, nowMs);
  return t < CYCLE.green ? 'G' : t < CYCLE.green + CYCLE.yellow ? 'Y' : 'R';
}

/** Quanto falta (ms) para o estado daquele eixo mudar (só faz sentido no modo automático). */
export function leftMs(node, axis, nowMs) {
  const t = phaseOf(node, axis, nowMs);
  if (t < CYCLE.green) return CYCLE.green - t;
  if (t < CYCLE.green + CYCLE.yellow) return CYCLE.green + CYCLE.yellow - t;
  return PERIOD - t;
}

/** Pedestre pode atravessar a rua do eixo `axisRua`: os carros dela estão no vermelho por mais `needMs`
 *  (= largura / velocidade dele; 16 m a 1,4 m/s = 11,4 s). Sem semáforo automático, atravessa (os carros cedem). */
export function canWalk(node, axisRua, nowMs, needMs = 6000, mode = 'auto') {
  if (mode !== 'auto') return true;
  return stateOf(node, axisRua, nowMs) === 'R' && leftMs(node, axisRua, nowMs) >= needMs;
}

/** Nó do grafo mais próximo do ponto (um nó com semáforo tem preferência), até `max` metros; null se não houver. */
export function nearestNode(traffic, x, z, max = 14) {
  let best = null, bd = max, lit = null, ld = max;
  for (const n of traffic?.nodes || []) {
    const d = Math.hypot(n[0] - x, n[1] - z);
    if (d <= bd) { bd = d; best = n; }
    if (n[3] && d <= ld) { ld = d; lit = n; }
  }
  return lit || best;
}

/** Modo em vigor: 'flash' e 'off' do mestre (settings.traffic.lights) valem sobre a cena; 'auto' (ou nada) deixa o
 *  modo da cena (cidade fantasma: 'flash'; as outras: automático). */
export function lightMode(settings, traffic) {
  const m = settings?.traffic?.lights;
  if (m === 'flash' || m === 'off') return m;
  return LIGHT_MODES.includes(traffic?.lights) ? traffic.lights : 'auto';
}
