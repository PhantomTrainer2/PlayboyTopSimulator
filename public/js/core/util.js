// Utilidades gerais compartilhadas (cliente). Sem dependências.

let _uidCounter = 0;
/** Gera um id curto e único (base36 + contador + aleatório). */
export function uid(prefix = '') {
  _uidCounter = (_uidCounter + 1) % 1679616;
  const rnd = Math.floor(Math.random() * 1679616).toString(36).padStart(4, '0');
  return prefix + Date.now().toString(36) + _uidCounter.toString(36).padStart(4, '0') + rnd;
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const degToRad = d => d * Math.PI / 180;
export const radToDeg = r => r * 180 / Math.PI;

export function deepClone(o) {
  if (o === undefined) return undefined;
  if (typeof structuredClone === 'function') return structuredClone(o);
  return JSON.parse(JSON.stringify(o));
}

/** Lê um valor por caminho com pontos: getPath({a:{b:1}}, 'a.b') === 1 */
export function getPath(obj, path) {
  if (!path) return obj;
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cur = obj;
  for (const p of parts) {
    if (cur == null) return undefined;
    cur = cur[p];
  }
  return cur;
}

/** Define um valor por caminho com pontos, criando objetos intermediários. value === undefined remove. */
export function setPath(obj, path, value) {
  const parts = Array.isArray(path) ? path : String(path).split('.');
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    if (cur[p] == null || typeof cur[p] !== 'object') cur[p] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    cur = cur[p];
  }
  const last = parts[parts.length - 1];
  if (value === undefined) delete cur[last];
  else cur[last] = value;
  return obj;
}

/** Aplica um mapa de alterações { 'a.b': 1, 'c': {...} } sobre obj (mutável). */
export function applyChanges(obj, changes) {
  for (const [k, v] of Object.entries(changes || {})) setPath(obj, k, v === null ? undefined : v);
  return obj;
}

/** Mescla profunda (target mutável) — arrays são substituídos. */
export function deepMerge(target, src) {
  if (!src || typeof src !== 'object') return target;
  for (const [k, v] of Object.entries(src)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (!target[k] || typeof target[k] !== 'object' || Array.isArray(target[k])) target[k] = {};
      deepMerge(target[k], v);
    } else {
      target[k] = Array.isArray(v) ? deepClone(v) : v;
    }
  }
  return target;
}

export function debounce(fn, ms) {
  let t = null;
  const d = (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
  d.cancel = () => clearTimeout(t);
  d.flush = (...args) => { clearTimeout(t); fn(...args); };
  return d;
}

export function throttle(fn, ms) {
  let last = 0, timer = null, lastArgs = null;
  return (...args) => {
    const now = performance.now();
    lastArgs = args;
    if (now - last >= ms) { last = now; fn(...args); }
    else if (!timer) {
      timer = setTimeout(() => { timer = null; last = performance.now(); fn(...lastArgs); }, ms - (now - last));
    }
  };
}

/**
 * console.error/warn com limite: o mesmo erro (rótulo + mensagem) sai no máximo 1× a cada `ms`. Um erro que se
 * repete todo quadro não inunda o console — com o DevTools aberto, 60 pilhas por segundo travam o navegador.
 */
const _logged = new Map();
export function logLimited(level, tag, err, ms = 5000) {
  const key = tag + '|' + (err?.message ?? err);
  const now = performance.now(), last = _logged.get(key);
  if (last !== undefined && now - last < ms) return;
  if (_logged.size > 500) _logged.clear();
  _logged.set(key, now);
  console[level](tag, err);
}

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]);

/** Converte temperatura de cor (Kelvin, 1000–40000) em RGB 0..1 (aprox. Tanner Helland). */
export function kelvinToRGB(kelvin) {
  const t = clamp(kelvin, 1000, 40000) / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(t) - 161.1195681661;
    b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(t - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    b = 255;
  }
  return [clamp(r, 0, 255) / 255, clamp(g, 0, 255) / 255, clamp(b, 0, 255) / 255];
}

export function rgbToHex([r, g, b]) {
  const h = v => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
  return '#' + h(r) + h(g) + h(b);
}

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return [1, 1, 1];
  const n = parseInt(m[1], 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}

/** Gerador pseudo-aleatório determinístico (mulberry32). */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Inteiro aleatório criptograficamente seguro em [1, sides]. */
export function randomDie(sides) {
  const buf = new Uint32Array(1);
  const limit = Math.floor(0xFFFFFFFF / sides) * sides;
  do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
  return (buf[0] % sides) + 1;
}

export function formatTime(ts) {
  const d = new Date(ts);
  return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export function fileExt(name) {
  const m = /\.([a-z0-9]+)(?:\?.*)?$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

/** Classifica um arquivo por extensão. */
export function assetTypeFromName(name) {
  const ext = fileExt(name);
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg'].includes(ext)) return 'image';
  if (['webm', 'mp4', 'mov', 'm4v', 'ogv'].includes(ext)) return 'video';
  if (['mp3', 'ogg', 'wav', 'flac', 'm4a', 'aac', 'opus'].includes(ext)) return 'audio';
  if (['glb', 'gltf', 'vttmap', 'fbx', 'obj', 'stl'].includes(ext)) return 'model';
  if (['json', 'yaml', 'yml'].includes(ext)) return 'data';
  return 'other';
}

export function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/** Cor determinística a partir de uma string (para jogadores). */
export function colorFromString(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 70% 60%)`;
}
