// V5 (pacote Q2, itens 78, 79 e 85) — ÁGUA, BOMBEIROS E BARRO: modelo puro (cliente e servidor).
//
//  79 torneiras e recipientes: pias com torneira (prop.tap = { on }), recipientes = itens com capacidade
//     (kind 'vessel' ou item comum com nome de recipiente: copo, caneca, garrafa, cantil, jarra, regador, balde…)
//     e água dentro (item.data = { cap, water } em litros). Enchem em torneira, chuveiro/banheira, poço, fonte,
//     pia batismal, onsen, hidrante, tanque do caminhão de bombeiros e em qualquer água grande (rio/lago/mar).
//  78 hidrantes e bombeiros: hidrante (pack:fire-hydrant) com registro aberto ou quebrado = vazamento (a água se
//     espalha pela grade do pacote Q1); mangueira (token.nozzle = { src, on, aim }) que sai do caminhão (tanque) ou
//     acoplada ao hidrante (prop.hydrant.hose); jato que apaga o fogo da grama (pacote M) e dos objetos (destruição);
//     caminhão de bombeiros 'veh:firetruck' (prop.ftruck = { water, link }: tanque e ligação de enchimento).
//  85 barro: chuva em terra/grama → barro; token.mud = { f (pés/canelas), b (corpo inteiro) } 0..1, sujeira 🧼.
// Mesa: room.state.settings.firewater (fwCfg). Só o servidor escreve tap/hydrant/ftruck/nozzle/mud.
import { KINDS } from '../inventory/model.js';
import { propPoint } from '../bathroom/model.js';
import { structureBetween } from '../shared/reach.js';

export { propPoint };
if (!KINDS.vessel) KINDS.vessel = { label: 'Recipiente', icon: '🪣', stack: false };

const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const clampN = (v, a, b, d) => Math.min(b, Math.max(a, num(v, d)));
const fold = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const prim = e => String(e?.primitive || '').replace(/^pack:/, '');

// ---------------------------------------------------------------- configuração da mesa
export const FW_DEFAULT = {
  hoseLen: 40,        // m de mangueira (passou disso, escapa da mão)
  jetRange: 14,       // m de alcance do jato
  jetFlow: 25,        // L/s que o jato gasta do tanque
  jetRadius: 2.2,     // m: raio que o jato apaga em volta do ponto onde cai
  tankCap: 3000,      // L no tanque do caminhão
  refill: 40,         // L/s ligado ao hidrante
  linkLen: 30,        // m máximos entre o caminhão e o hidrante ligados
  hoses: 2,           // mangueiras por caminhão
  fireNeed: 1,        // × litros que um objeto em chamas precisa para apagar
  leak: true,         // hidrante aberto/quebrado espalha água (grade do pacote Q1)
  leakRate: 1.4,      // m²/s do hidrante quebrado
  openRate: 0.7,      // m²/s do registro aberto
  leakMax: 420,       // m² no máximo por hidrante
  mud: true,          // chuva em terra/grama vira barro
  mudWet: 0.35,       // quanto o chão precisa estar molhado (0..1, ~2 min de chuva = 0,35)
  mudDirt: 1,         // × sujeira 🧼 que o barro dá
  mudSlip: 3,         // % por segundo de escorregar correndo no barro
  mudFade: 20,        // minutos para o barro dos pés sair sozinho (0 = só lavando)
  bodyFade: 90,       // minutos para o barro do corpo sair sozinho (0 = só lavando)
  splash: true,       // respingos de barro correndo
  jetKnock: true,     // V8 (B2): o jato derruba (e faz tremer) quem ele atinge
  wetMin: 8,          // V8 (B2): minutos para o molhado deixado pelo jato (chão, fachadas) secar
};
export function fwCfg(settings) {
  const raw = (settings && typeof settings.firewater === 'object' && settings.firewater) || {};
  const c = { ...FW_DEFAULT };
  for (const k of Object.keys(FW_DEFAULT)) if (k in raw) c[k] = typeof FW_DEFAULT[k] === 'boolean' ? !!raw[k] : num(raw[k], FW_DEFAULT[k]);
  c.hoseLen = clampN(c.hoseLen, 5, 200, 40); c.jetRange = clampN(c.jetRange, 3, 40, 14); c.jetFlow = clampN(c.jetFlow, 1, 200, 25);
  c.jetRadius = clampN(c.jetRadius, 0.5, 8, 2.2); c.tankCap = clampN(c.tankCap, 100, 30000, 3000); c.refill = clampN(c.refill, 1, 500, 40);
  c.linkLen = clampN(c.linkLen, 5, 120, 30); c.hoses = Math.round(clampN(c.hoses, 1, 6, 2)); c.fireNeed = clampN(c.fireNeed, 0.1, 10, 1);
  c.leakRate = clampN(c.leakRate, 0, 20, 1.4); c.openRate = clampN(c.openRate, 0, 20, 0.7); c.leakMax = clampN(c.leakMax, 5, 4000, 420);
  c.mudWet = clampN(c.mudWet, 0, 1, 0.35); c.mudDirt = clampN(c.mudDirt, 0, 10, 1); c.mudSlip = clampN(c.mudSlip, 0, 100, 3);
  c.mudFade = clampN(c.mudFade, 0, 1440, 20); c.bodyFade = clampN(c.bodyFade, 0, 1440, 90); c.wetMin = clampN(c.wetMin, 1, 240, 8);
  return c;
}

// ---------------------------------------------------------------- recipientes
const NAME_CAPS = [
  [/\bbalde\b|bucket|\bbalde de/, 10], [/regador|watering/, 6], [/gal[aã]o (de |d.)?[aá]gua|bomb[oa]na/, 20], [/bacia|basin|tina\b/, 6],
  [/panela|caldeir|\bpot\b|cauldron/, 4], [/jarra|jarro|pitcher|\bjug\b|moringa|cantaro|c[aâ]ntaro/, 2], [/cantil|canteen|odre|waterskin|squeeze/, 1],
  [/garrafa|bottle|frasco|cabaca|caba[cç]a/, 0.75], [/caneca|\bmug\b|cuia/, 0.35], [/\bcopo\b|\bcup\b|\bta[cç]a\b|\bglass\b|calice/, 0.3],
];
/** Capacidade em litros (0 = não é recipiente). Tipo 'vessel' ou item comum com nome de recipiente; data.cap manda. */
export function vesselCap(it) {
  if (!it) return 0;
  const own = Number(it.data?.cap);
  if (Number.isFinite(own) && own > 0) return Math.min(200, own);
  if (it.kind === 'vessel') return 1;
  if (it.kind !== 'generic') return 0;
  const t = fold(it.name);
  for (const [rx, c] of NAME_CAPS) if (rx.test(t)) return c;
  return 0;
}
export const isVessel = it => vesselCap(it) > 0;
/** Litros de água dentro. */
export const waterIn = it => clampN(it?.data?.water, 0, vesselCap(it) || 0, 0);
/** "0,3 L" / "10 L". */
export const litros = v => `${(Math.round(v * 100) / 100).toLocaleString('pt-BR')} L`;
/** Um gole (L) e o que ele sacia (sede/estômago por litro). */
export const GULP = 0.25;
export const waterNutrition = L => {
  const thirst = Math.round(L * 60), stomach = Math.round(L * 22);
  return { hunger: 0, thirst, stomach, fatigue: 0, temp: '', bladder: Math.round(Math.min(60, thirst * 0.9)), bowel: 0 };
};

// ---------------------------------------------------------------- fontes de água (objetos do mapa)
/** Pias: [x, y, z] do bico da torneira (local), y do fundo da cuba. */
export const TAP_SPOUT = {
  'sink-kitchen': [0, 1.19, -0.05, 0.93], 'sink-bathroom': [0, 0.92, -0.08, 0.72], 'commercial-sink': [0, 1.14, 0.05, 0.86],
};
export const isTap = e => e?.kind === 'prop' && (!!TAP_SPOUT[prim(e)] || e.tap?.is === true);
// V9 (3.2d): hidrante carregado/pego/guardado deixa um cano quebrado ('pack:hydrant-pipe') no ponto da instalação (é ele que
// vaza) e vira um objeto solto e seco (prop.hydrant.loose), onde quer que seja largado.
export const isPipe = e => e?.kind === 'prop' && (prim(e) === 'hydrant-pipe' || e.hydrant?.pipe === true);
export const isHydrant = e => e?.kind === 'prop' && (prim(e) === 'fire-hydrant' || e.hydrant?.is === true || isPipe(e));
export const isLoose = e => !!e?.hydrant?.loose;
/** Hidrante instalado e inteiro: o único que abre, aceita mangueira e enche o caminhão. */
export const hydrantUsable = e => isHydrant(e) && !isPipe(e) && !isLoose(e) && !e.wreck;
/** Preso à rede e sem como levar: o cano e o hidrante quebrado no lugar. */
export const hydrantFixed = e => isHydrant(e) && !isLoose(e) && (isPipe(e) || !!e.wreck);
export const isFireTruck = e => e?.kind === 'prop' && e.primitive === 'veh:firetruck';
const RX_SHOWER = /shower|chuveiro|bathtub|banheira/;
export const isShowerish = e => e?.kind === 'prop' && RX_SHOWER.test(prim(e));
/** Água parada nos objetos (sempre cheia): poço, fonte, pia batismal, onsen. */
export const STILL = { well: [0, 0.3, 0], 'mall-fountain': [0, 0.42, 1.1], 'baptismal-font': [0, 0.97, 0], 'onsen-pool': [0, 0.35, 0] };
export const isStill = e => e?.kind === 'prop' && !!STILL[prim(e)];

/** Medidas do caminhão (frente +Z, esquerda +X) — firetruck.js desenha com elas. */
// V8 (B2): cannon = pivô do canhão (monitor) no teto, ao lado direito da escada; cannonSeat = onde o operador fica em pé
export const FT = { L: 8.6, W: 2.5, reel: [0, 1.48, -4.36], pump: [1.31, 1.0, 0.62], tank: 3000, cannon: [0.85, 3.65, -1.0], cannonSeat: [-0.85, 2.94, -1.0], cannonReach: 2.4 };
// V9 (3.2d): stub = boca do cano quebrado (origem da coluna d'água do cano e do hidrante quebrado)
export const HYD = { outlet: [0, 0.42, 0.19], top: [0, 0.78, 0], stub: [0, 0.16, 0] };

/** Ponto (mundo) onde se enche/bebe/acopla em cada fonte. */
export function sourcePoint(e) {
  if (!e?.position) return null;
  const p = prim(e);
  if (TAP_SPOUT[p]) { const s = TAP_SPOUT[p]; return propPoint(e, s[0], s[1], s[2]); }
  if (isHydrant(e)) return propPoint(e, ...(isPipe(e) ? HYD.stub : HYD.outlet));
  if (isFireTruck(e)) return propPoint(e, ...FT.pump);
  if (STILL[p]) return propPoint(e, ...STILL[p]);
  if (isShowerish(e)) return /bathtub|banheira/.test(p) ? propPoint(e, -0.68, 0.7, 0) : propPoint(e, -0.2, 1.4, -0.3);
  return [e.position[0], e.position[1] + 0.8, e.position[2]];
}
/** Bico da mangueira na fonte (carretel do caminhão / saída do hidrante). */
export function hoseStart(e) {
  if (isFireTruck(e)) return propPoint(e, ...FT.reel);
  if (isHydrant(e)) return propPoint(e, ...HYD.outlet);
  return e?.position ? [e.position[0], e.position[1] + 0.5, e.position[2]] : null;
}
/** Tipo de fonte para filtrar/mostrar. */
export function sourceKind(e) {
  if (isTap(e)) return 'tap';
  if (isHydrant(e)) return isLoose(e) ? null : 'hydrant'; // V9 (3.2d): solto não tem água
  if (isFireTruck(e)) return 'truck';
  if (isStill(e)) return 'still';
  if (isShowerish(e)) return 'shower';
  return null;
}
export const SOURCE_LABEL = { tap: 'na torneira', hydrant: 'no hidrante', truck: 'no tanque do caminhão', still: 'aqui', shower: 'no chuveiro', water: 'na água' };

/** Tanque do caminhão (L). Sem dado = cheio. */
export const truckWater = (e, cfg) => clampN(e?.ftruck?.water, 0, cfg?.tankCap ?? FT.tank, cfg?.tankCap ?? FT.tank);
/** Hidrante soltando água? 'broken' (quebrado, sem registro fechado) | 'open' (registro aberto) | null */
export function hydrantLeak(e) {
  if (!isHydrant(e) || isLoose(e)) return null;
  const h = e.hydrant || {};
  if (e.wreck || isPipe(e)) return h.shut ? null : 'broken';
  return h.open ? 'open' : null;
}

// ---------------------------------------------------------------- jato da mangueira
// V8 (B2, 2.3e): o jato segue a mira livre (token.nozzle.dir = { yaw, pitch }, o mesmo ângulo do app.aim): arco balístico — velocidade de saída
// tal que o alcance MÁXIMO (≈ 40°) é cfg.jetRange; mirar mais baixo/alto encurta (o ponto de queda muda com o pitch). Sem `dir` vale o ponto
// fixo `aim` (menu "Mirar o jato aqui") ou o `facing`. Canhão do teto do caminhão: nozzle.cannon = true (a saída é FT.cannon do caminhão).
const G = 9.8;
export const JET_PITCH = [-0.6, 1.2];
const _f = { from: [0, 0, 0], to: [0, 0, 0], d: 0, T: 0.5, ground: 0, yaw: 0, pitch: 0, wall: false, nx: 0, nz: 0, wallId: null };
const _cp = [0, 0, 0];
const wrapA = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
/** Ponto (mundo) do pivô do canhão do teto do caminhão (sem alocar quando `out` é dado). */
export function cannonPoint(src, out = _cp) {
  const ry = Array.isArray(src.rotation) ? Number(src.rotation[1]) || 0 : 0;
  const sc = Array.isArray(src.scale) ? src.scale : null;
  const lx = FT.cannon[0] * (sc?.[0] || 1), ly = FT.cannon[1] * (sc?.[1] || 1), lz = FT.cannon[2] * (sc?.[2] || 1);
  const c = Math.cos(ry), s = Math.sin(ry);
  out[0] = src.position[0] + lx * c + lz * s; out[1] = src.position[1] + ly; out[2] = src.position[2] - lx * s + lz * c;
  return out;
}
/** { yaw, pitch } válido (números finitos; yaw em -π..π; pitch limitado) ou null. */
export function cleanDir(d) {
  if (!d || typeof d !== 'object') return null;
  const yaw = Number(d.yaw), pitch = Number(d.pitch);
  if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return null;
  return { yaw: Math.round(wrapA(yaw) * 1000) / 1000, pitch: Math.round(Math.max(JET_PITCH[0], Math.min(JET_PITCH[1], pitch)) * 1000) / 1000 };
}
/**
 * Ponta do bico (mão ou canhão) e onde o jato cai. `src` = caminhão (só para o canhão). out reaproveitável (sem alocar por quadro).
 * out: from, to, d (horizontal), T (tempo de voo, s), ground (y do chão), yaw, pitch. Ao final chame jetTrace para as paredes.
 */
export function jetEnds(tok, cfg, out = _f, src = null) {
  const nz = tok.nozzle, R = cfg?.jetRange ?? 14, p = tok.position;
  const cannon = !!nz?.cannon && !!src?.position;
  const dir = nz?.dir;
  const hasDir = !!dir && Number.isFinite(dir.yaw) && Number.isFinite(dir.pitch);
  out.wall = false; out.wallId = null; out.nx = 0; out.nz = 0;
  if (cannon || hasDir) {
    let yaw, pitch;
    if (cannon) {
      cannonPoint(src, out.from);
      out.ground = src.position[1];
      const ry = Array.isArray(src.rotation) ? Number(src.rotation[1]) || 0 : 0;
      yaw = hasDir ? dir.yaw : Math.atan2(Math.cos(ry), Math.sin(ry));
      pitch = hasDir ? dir.pitch : 0.45;
    } else {
      const hgt = Math.min(2.2, Math.max(0.8, Number(tok.collider?.height) || 1.7));
      out.from[0] = p[0]; out.from[1] = p[1] + hgt * 0.62; out.from[2] = p[2];
      out.ground = p[1];
      yaw = dir.yaw; pitch = dir.pitch;
    }
    pitch = Math.max(JET_PITCH[0], Math.min(JET_PITCH[1], pitch));
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const lead = cannon ? 0.55 : 0.42;
    out.from[0] += cy * cp * lead; out.from[2] += sy * cp * lead; if (cannon) out.from[1] += sp * lead;
    const h0 = Math.max(0.05, out.from[1] - out.ground);
    const v0 = Math.sqrt(G * (Math.sqrt(h0 * h0 + R * R) - h0)); // alcance máximo = R
    const vh = v0 * cp, vy = v0 * sp;
    const T = (vy + Math.sqrt(vy * vy + 2 * G * h0)) / G, d = vh * T;
    out.to[0] = out.from[0] + cy * d; out.to[1] = out.ground; out.to[2] = out.from[2] + sy * d;
    out.d = d; out.T = T; out.yaw = yaw; out.pitch = pitch;
    return out;
  }
  const f = Number(tok.facing) || 0, c = Math.cos(f), s = Math.sin(f);
  const hgt = Math.min(2.2, Math.max(0.8, Number(tok.collider?.height) || 1.7));
  out.from[0] = p[0] + c * 0.42; out.from[1] = p[1] + hgt * 0.62; out.from[2] = p[2] + s * 0.42;
  out.ground = p[1];
  const aim = nz?.aim;
  let tx, ty, tz;
  if (Array.isArray(aim) && aim.length === 3) {
    const dx = aim[0] - out.from[0], dz = aim[2] - out.from[2];
    const d = Math.hypot(dx, dz) || 1, k = Math.min(1, R / d);
    tx = out.from[0] + dx * k; tz = out.from[2] + dz * k; ty = aim[1];
  } else { tx = p[0] + c * R * 0.82; tz = p[2] + s * R * 0.82; ty = p[1]; }
  out.to[0] = tx; out.to[1] = ty; out.to[2] = tz;
  out.d = Math.hypot(tx - out.from[0], tz - out.from[2]);
  out.T = 0.32 + out.d / 17; out.yaw = f; out.pitch = 0;
  return out;
}

/** Parâmetro s (0..1) em que o trecho A→B cruza o segmento P→Q (XZ), ou -1. */
function crossAt(ax, az, bx, bz, p, q) {
  const dx = bx - ax, dz = bz - az, sx = q[0] - p[0], sz = q[1] - p[1];
  const den = dx * sz - dz * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const wx = p[0] - ax, wz = p[1] - az;
  const s = (wx * sz - wz * sx) / den, u = (wx * dz - wz * dx) / den;
  return s > 1e-4 && s < 1 - 1e-4 && u >= -1e-4 && u <= 1 + 1e-4 ? s : -1;
}
const _ta = [0, 0, 0], _tb = [0, 0, 0];
/**
 * O jato bate em parede / porta ou janela fechada? Percorre o arco em 12 trechos (reach.js decide o que bloqueia, inclusive vãos de
 * porta/janela aberta); se bater, encurta J.to/J.T/J.d até o ponto de impacto e marca J.wall, J.nx/J.nz (normal para o lado do jato), J.wallId.
 * `ents` = mapa id → entidade da cena (sc.entities); `list` = Object.values(ents) já pronto (opcional).
 */
export function jetTrace(J, ents, list = null) {
  J.wall = false; J.wallId = null;
  if (!ents) return J;
  list ||= Object.values(ents);
  const fr = J.from, to = J.to, k = 0.5 * G * J.T * J.T, dy = to[1] - fr[1], N = 12;
  let px = fr[0], py = fr[1], pz = fr[2];
  for (let i = 1; i <= N; i++) {
    const s = i / N, x = fr[0] + (to[0] - fr[0]) * s, z = fr[2] + (to[2] - fr[2]) * s, y = fr[1] + dy * s + k * s * (1 - s);
    _ta[0] = px; _ta[1] = py; _ta[2] = pz; _tb[0] = x; _tb[1] = y; _tb[2] = z;
    const hit = structureBetween(list, _ta, _tb);
    const w = hit && ents[hit.id];
    if (w?.a && w?.b) {
      const sc = crossAt(px, pz, x, z, w.a, w.b);
      if (sc >= 0) {
        const hx = px + (x - px) * sc, hz = pz + (z - pz) * sc, hy = py + (y - py) * sc;
        let nx = -(w.b[1] - w.a[1]), nz = w.b[0] - w.a[0];
        const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
        if ((px - hx) * nx + (pz - hz) * nz < 0) { nx = -nx; nz = -nz; }
        const sh = (i - 1 + sc) / N;
        to[0] = hx + nx * 0.04; to[1] = hy; to[2] = hz + nz * 0.04;
        J.T *= sh; J.d = Math.hypot(to[0] - fr[0], to[2] - fr[2]);
        J.wall = true; J.wallId = hit.id; J.nx = nx; J.nz = nz;
        return J;
      }
    }
    px = x; py = y; pz = z;
  }
  return J;
}

// ---------------------------------------------------------------- molhado local (pontos onde o jato caiu / bateu)
/** Até WET_MAX pontos { x, y, z, r, t (ms do servidor), g (1 = chão) } por cena em scene.fwWet; secam em cfg.wetMin minutos, encolhendo. */
export const WET_MAX = 16;
/** Fração molhada 0..1 do ponto pelo tempo desde o último molhar (1 = acabou de molhar). */
export const wetFade = (spot, now, cfg) => Math.max(0, 1 - (now - spot.t) / (Math.max(0.1, cfg?.wetMin ?? 8) * 60000));
/** Raio atual (m): encolhe e some suavemente ao secar. */
export const wetRadius = (spot, f) => spot.r * (0.3 + 0.7 * f) * Math.min(1, f * 5);

// ---------------------------------------------------------------- barro
/** Barro do token (0..1): f = pés e canelas, b = corpo inteiro. */
export function mudOf(tok) {
  const m = tok?.mud;
  return { f: clampN(m?.f, 0, 1, 0), b: clampN(m?.b, 0, 1, 0) };
}
/** Superfícies que viram barro com chuva (e as que já são barro). */
export const MUD_SURF = { dirt: 1, grass: 0.65, mud: 1.3, sand: 0.25 };
/** Ruído determinístico (mesmo em todos os clientes) para as manchas de barro no chão. */
export function mudHash(i, j) {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
