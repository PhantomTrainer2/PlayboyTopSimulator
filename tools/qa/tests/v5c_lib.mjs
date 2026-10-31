// Ajudantes do pacote C (V5 — bugs visuais): "antes" reconstruído desfazendo as edições do pacote C nos arquivos
// atuais (servido por page.route, sem tocar no projeto), varredura do alvo HDR (NaN/Inf/picos) e medição de quadros.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const JS_DIR = path.resolve(here, '..', '..', '..', 'public', 'js');

// ------------------------------------------------------------------ como desfazer cada edição do pacote C
// [atual, original] (troca exata) ou { cut: [início, fim], repl } (do início até antes do fim).
const REVERT = {
  'engine/postfx.js': [
    { cut: ['/**\n * Teto do HDR da cena', '  _overrideVisibility() {'], repl: '/** GTAO que ignora billboards, partículas, água e gizmos (userData.noAO). */\nclass VTTGTAOPass extends GTAOPass {\n' },
    { cut: ['/**\n * Normais do g-buffer do SSR','/**\n * SSR com a troca de materiais'], repl: '' },
    { cut: ['  constructor(opts) {\n    super(opts);\n    // a cor refletida', '  _renderMetalness('], repl: '  _renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha) {\n    try { super._renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha); }\n    finally { if (this.scene.overrideMaterial === overrideMaterial) this.scene.overrideMaterial = null; }\n  }\n' },
    { cut: ['    const swapped = [], skip = this._skip, alpha = this._alpha;', '    try {\n      renderer.render(this.scene, this.camera);'], repl: '    const swapped = [];\n    this.scene.traverseVisible(child => {\n      if (!child.material) return;\n      swapped.push(child, child.material);\n      child.material = sel.has(child) ? this.metalnessOnMaterial : this.metalnessOffMaterial;\n    });\n' },
    ['    ${HDR_SAFE_GLSL}\n', ''],
    ['      // 1º passe depois da cena (antes do bloom): picos especulares limitados e NaN/Inf zerados\n      vec3 col = vttHdrSafe(base.rgb);', '      vec3 col = base.rgb;'],
    ['    this.gtaoPass?.setSceneDepth?.(this.depthTexture, !!this.ssrPass?.enabled);\n', ''],
  ],
  'engine/environment.js': [
    { cut: ['    // hora do dia. Com avanço automático', '\n    const dir = this._sunDir(cur);'], repl: '    // transição suave da hora do dia\n    const target = env.timeOfDay ?? 12;\n    let cur = this._displayTime;\n    let diff = target - cur;\n    if (diff > 12) diff -= 24;\n    if (diff < -12) diff += 24;\n    cur += Math.abs(diff) < 0.01 ? diff : diff * Math.min(1, dt * 2.5);\n    cur = (cur + 24) % 24;\n    this._displayTime = cur;\n' },
  ],
  'engine/sceneManager.js': [
    { cut: ['    // direção quantizada: o sol andando com o relógio não refaz a cada quadro. Com o relógio correndo', '    const r2 = (sc.right * 1.2) ** 2'], repl: '    const q = v => Math.round(v * 500) / 500; // direção quantizada: o sol andando com o relógio não refaz a cada quadro\n    const dl = Math.hypot(sp.x - tp.x, sp.y - tp.y, sp.z - tp.z) || 1;\n    let sig = q((sp.x - tp.x) / dl) * 7.1 + q((sp.y - tp.y) / dl) * 13.3 + q((sp.z - tp.z) / dl) * 3.7 + tp.x * 1.9 + tp.z * 5.3 + sc.right * 11.7;\n' },
    ['    const gap = f - (this._sunLast || 0);\n    if (sig !== this._sunSig || (sunSig !== this._sunDirSig && (!run || gap >= 3)) || gap >= period) {\n      this._sunSig = sig; this._sunDirSig = sunSig; this._sunLast = f;', '    if (sig !== this._sunSig || f - (this._sunLast || 0) >= period) {\n      this._sunSig = sig; this._sunLast = f;'],
  ],
  'engine/particles.js': [
    { cut: ['    // pisca devagar e suave (acende/apaga em ~2 s)', '  petals: `'], repl: '    float blink = smoothstep(0.3, 1.0, sin(uTime * (1.0 + aSeed.w * 2.0) + aSeed.x * 30.0));\n    psize = 0.045 * uScale;\n    col = vec4(uColor * 6.0 * blink, blink * edgeFade(wp));`,\n' },
    { cut: ['    // vaga-lumes (aditivos) fazem o contrário', '    for (const fx of this._globalCache.values()) apply(fx);'], repl: "    const apply = fx => { for (const l of fx.layers) if (l.def.blend === 'normal') l.material.uniforms.uLight.value = this.lightLevel; };\n" },
  ],
  'engine/generators.js': [
    { cut: ['  // camadas ambientes explícitas: gerado por cima da cena atual', '  return out;\n}'], repl: '' },
  ],
  'engine/wind.js': [
    ['// Vento global = scene.weather.wind ([x, z]; o comprimento é a força) + scene.weather.gust (rajadas 0..1)\n// + scene.weather.windRandom (vento aleatório 0..1: manchas de rajada irregulares, força e direção variando).', '// Vento global = scene.weather.wind ([x, z]; o comprimento é a força) + scene.weather.gust (rajadas 0..1).'],
    { cut: ['  uWindTurb: { value: 0 },', '/** GLSL: vento'], repl: '};\n\n' },
    { cut: ['uniform float uWindTurb;\n', 'vec3 vttWindAt(vec2 p) {'], repl: '' },
    ['  vec3 r = vec3(w, gust);\n  if (uWindTurb > 0.001) r = vttWindRand(p, r);\n  return r;\n}', '  return vec3(w, gust);\n}'],
    { cut: ['  /** Lê a cena (vento global, rajadas, vento aleatório)', '  setZones(list) {'], repl: '  /** Lê a cena (vento global) e as zonas (lista já resolvida). */\n  setGlobal(wind, gust) {\n    const w = Array.isArray(wind) ? wind : [0.5, 0.2];\n    this.global = [Number(w[0]) || 0, Number(w[1]) || 0];\n    this.gust = typeof gust === \'number\' ? Math.max(0, Math.min(1, gust)) : 0.5;\n    WIND_U.uWindGlobal.value.set(this.global[0], this.global[1]);\n    WIND_U.uWindGust.value = this.gust;\n  }\n\n' },
    { cut: ['\n/**\n * Material que balança com o vento', '\u0000'], repl: '\n' },
  ],
  'engine/nature.js': [
    ['vec2 bend = wnd.xy * gg * uWind * 0.5 * VTT_SWAY + vec2(s, -c) * (aRand.z - 0.5) * 0.55;   // VTT_SWAY: wind.js', 'vec2 bend = wnd.xy * gg * uWind * 0.5 + vec2(s, -c) * (aRand.z - 0.5) * 0.55;'],
    ['* 0.14 * VTT_SWAY * min(length(wnd.xy), 2.5) * uWind;', '* 0.14 * min(length(wnd.xy), 2.0) * uWind;'],
    ['  float k = hN * hN * H * 0.04 * VTT_SWAY;', '  float k = hN * hN * H * 0.04;'],
    ['* 0.035 * VTT_SWAY * aSway * (0.25 + min(length(vttW2.xy), 2.5)) * aTreeA.w;', '* 0.035 * aSway * (0.25 + min(length(vttW2.xy), 2.5)) * aTreeA.w;'],
    ['            float k = aFruit.w * aFruit.w * aFruit.z * 0.04 * VTT_SWAY;   // acompanha o balanço da árvore', '            float k = aFruit.w * aFruit.w * aFruit.z * 0.04;'],
  ],
  'mods/nature.js': [
    ['wind.setGlobal(w.wind || [0.5, 0.2], typeof w.gust === \'number\' ? w.gust : 0.5, w.windRandom || 0);', 'wind.setGlobal(w.wind || [0.5, 0.2], typeof w.gust === \'number\' ? w.gust : 0.5);'],
  ],
  'engine/assetPack.js': [
    ["import { PLANT_SWAY, windSwayMaterial } from './wind.js';\n", ''],
    { cut: ['      // plantas soltas balançam com o vento', '      return res;'], repl: '' },
  ],
};
// grupos que precisam ir juntos (o shader de um usa o do outro)
export const GROUPS = {
  postfx: ['engine/postfx.js'],
  time: ['engine/environment.js', 'engine/sceneManager.js'],
  wind: ['engine/wind.js', 'engine/nature.js', 'mods/nature.js', 'engine/assetPack.js'],
  fireflies: ['engine/particles.js', 'engine/generators.js'],
};

/** Conteúdo "antes do pacote C" de um arquivo (lança se alguma edição não for encontrada). */
export function origSource(rel) {
  let s = fs.readFileSync(path.join(JS_DIR, rel), 'utf8').replace(/\r\n/g, '\n');
  for (const op of REVERT[rel] || []) {
    if (Array.isArray(op)) {
      if (!s.includes(op[0])) throw new Error(`[v5c] ${rel}: trecho não encontrado: ${op[0].slice(0, 60)}`);
      s = s.replace(op[0], () => op[1]);
    } else {
      const i = s.indexOf(op.cut[0]);
      if (i < 0) throw new Error(`[v5c] ${rel}: início não encontrado: ${op.cut[0].slice(0, 60)}`);
      let j = op.cut[1] === '\u0000' ? s.length : s.indexOf(op.cut[1], i);
      if (j < 0) throw new Error(`[v5c] ${rel}: fim não encontrado: ${op.cut[1].slice(0, 60)}`);
      s = s.slice(0, i) + op.repl + s.slice(j);
    }
  }
  return s;
}

/** Lista de arquivos de ORIG ("1" = tudo; nomes de grupos ou caminhos separados por vírgula). */
export function origList(spec = process.env.ORIG || '') {
  if (!spec) return [];
  if (spec === '1') return Object.keys(REVERT);
  return spec.split(',').flatMap(k => GROUPS[k] || [k]);
}

/** ORIG=…: a página carrega as versões "antes" desses arquivos. */
export async function routeOrig(page, spec) {
  const list = origList(spec);
  if (!list.length) return [];
  const bodies = new Map(list.map(rel => [rel, origSource(rel)]));
  await page.route('**/js/**', async (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (bodies.has(rel)) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) });
    return route.continue();
  });
  return list;
}

/** /__orig/js/<arquivo>: versão "antes" (se o pacote C mexeu nele) ou a atual — para A/B na mesma sessão. */
export async function routeOrigAlias(page, base) {
  await page.route('**/__orig/js/**', async (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/__orig\/js\//, '');
    if (REVERT[rel]) return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: origSource(rel) });
    return route.fulfill({ response: await route.fetch({ url: base + '/js/' + rel }) });
  });
}

/** Desliga a proteção "FPS baixo desliga o SSR" (mediria outra coisa). */
export const KEEP_SSR = `
  { const ag = window.vtt.engine.applyGraphics.bind(window.vtt.engine);
    window.vtt.engine.applyGraphics = (g, i) => (g && g.ssr === false && Object.keys(g).length === 1) ? null : ag(g, i); }`;

/** Quadros por N ms: p50/p95/max e programas novos (compilações no meio). */
export const FRAMES = (ms) => `
  const R = window.vtt.engine.renderer, p0 = R.info.programs.length, fr = [];
  let last = performance.now(); const t0 = last;
  await new Promise(res => { const f = () => { const n = performance.now(); fr.push(n - last); last = n; if (n - t0 < ${ms}) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  const s = fr.slice(2).sort((a, b) => a - b);
  return { n: s.length, p50: +s[s.length >> 1].toFixed(2), p95: +s[Math.floor(s.length * 0.95)].toFixed(2), max: Math.round(s[s.length - 1]), newProgs: R.info.programs.length - p0 };`;

/** Instala window.__v5c: varredura do alvo HDR da cena e "o que está sob este pixel". */
export const HELPERS = `
  if (!window.__v5c) {
    const H = new Float32Array(65536);
    for (let h = 0; h < 65536; h++) { const s = (h & 0x8000) ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff; H[h] = e === 0 ? s * Math.pow(2, -14) * (f / 1024) : e === 31 ? (f ? NaN : s * Infinity) : s * Math.pow(2, e - 15) * (1 + f / 1024); }
    const read = (rt) => {
      const R = window.vtt.engine.renderer, w = rt.width, h = rt.height;
      const u16 = rt.texture.type === 1016; // HalfFloatType
      const buf = u16 ? new Uint16Array(w * h * 4) : new Uint8Array(w * h * 4);
      R.readRenderTargetPixels(rt, 0, 0, w, h, buf);
      return { w, h, get: i => u16 ? H[buf[i]] : buf[i] / 255 };
    };
    const stats = (rt, thr = 64) => {
      const { w, h, get } = read(rt);
      let nan = 0, inf = 0, hot = 0, max = 0; const hots = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4; const r = get(i), g = get(i + 1), b = get(i + 2);
        if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) { nan++; if (hots.length < 40) hots.push({ x, y, k: 'nan' }); continue; }
        if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) { inf++; if (hots.length < 40) hots.push({ x, y, k: 'inf' }); continue; }
        const m = Math.max(r, g, b); if (m > max) max = m;
        if (m > thr) { hot++; if (hots.length < 40 && hot % 7 === 1) hots.push({ x, y, k: 'hot', c: [+r.toFixed(1), +g.toFixed(1), +b.toFixed(1)] }); }
      }
      return { w, h, nan, inf, hot, max: +max.toFixed(1), hots };
    };
    window.__v5c = {
      stats,
      beautyRT() { const P = window.vtt.engine.postfx; return P.ssrPass?.enabled ? P.ssrPass.beautyRenderTarget : P.scenePass.rt; },
      scan(thr = 64) { return stats(this.beautyRT(), thr); },
      async pick(list) {
        const THREE = await import('three');
        const app = window.vtt, cam = app.engine.camera, rt = this.beautyRT();
        const rc = new THREE.Raycaster(); const out = [];
        for (const p of list) {
          rc.setFromCamera(new THREE.Vector2(p.x / rt.width * 2 - 1, p.y / rt.height * 2 - 1), cam);
          const hit = rc.intersectObjects(app.engine.scene.children, true).find(h => h.object.visible && !h.object.userData.isSky && !h.object.userData.helper && !/TransformControls/.test(h.object.parent?.type + h.object.type + h.object.name) && h.object.material);
          const o = hit?.object; const m = Array.isArray(o?.material) ? o.material[0] : o?.material;
          let ent = null; for (let q = o; q; q = q.parent) if (q.userData?.entityId) { ent = app.store.scene.entities[q.userData.entityId]; break; }
          out.push({ k: p.k, c: p.c, ent: ent && (ent.primitive || ent.kind), mat: m && { type: m.type, rough: m.roughness, metal: m.metalness, key: m.userData?.vehKey } });
        }
        return out;
      },
    };
  }
  return 1;`;
