// V9 (1.1) — ajudantes: mede quais paredes/objetos DEVERIAM aparecer em cada pose de câmera e não foram desenhados, e por quê.
// Método: dois quadros de identificação (800×450, um id por entidade) com a mesma câmera:
//   T (verdade) = todas as entidades ligadas (inclusive as tiradas do grafo pelo cityLod), faces dos dois lados, sem recorte de frustum;
//   A (atual)   = só o que o estado atual da cena desenha (visível, camada da câmera, recorte por frustum de verdade, lado do material,
//                 recorte da bolha do raio-X). Vidro/transparente e decalque (polygonOffset) ficam fora dos dois (o que se vê pela janela conta).
// Pixel com T = X e A ≠ X é "perdido" de X; o motivo sai do estado da vista. Nada do jogo é alterado.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '../../..');
import { FILES, SWAPS } from './y9_proto_swaps.mjs';
/** PROTO=1: correção completa; PROTO=lod: só o cityLod. */
export const serveProto = page => process.env.PROTO === '1' ? serve(page, FILES, SWAPS) : process.env.PROTO === 'lod' ? serve(page, FILES) : null;
export const ev = async (page, code, to = 120000) => { const r = await mainEval(page, code, to); if (!r.ok) throw new Error(r.e); return r.r; };

/**
 * Serve arquivos de public/js trocados (A/B e protótipo): files = { 'mods/cityLod.js': 'y9_proto_cityLod.js' (em tests/) } e
 * swaps = { 'engine/x.js': [[de, para], …] } sobre o arquivo atual.
 */
export async function serve(page, files = {}, swaps = {}) {
  const bodies = new Map();
  for (const [rel, f] of Object.entries(files)) bodies.set(rel, readFileSync(path.join(HERE, f), 'utf8'));
  for (const [rel, list] of Object.entries(swaps)) { let s = bodies.get(rel) ?? readFileSync(path.join(ROOT, 'public/js', rel), 'utf8').split('\r\n').join('\n'); for (const [a, b] of list) { if (!s.includes(a)) throw new Error('trecho não encontrado em ' + rel + ': ' + a.slice(0, 80)); s = s.split(a).join(b); } bodies.set(rel, s); }
  if (!bodies.size) return;
  await page.route('**/js/**', route => { const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, ''); return bodies.has(rel) ? route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: bodies.get(rel) }) : route.continue(); });
}

export const Y_HELPERS = T_HELPERS + `
  window.__y = {
    W: 800, H: 450,
    async init() {
      const T = this.T = await import('three');
      this.rt = new T.WebGLRenderTarget(this.W, this.H, { minFilter: T.NearestFilter, magFilter: T.NearestFilter, generateMipmaps: false, depthBuffer: true });
      const mk = side => new T.ShaderMaterial({ side, toneMapped: false, blending: T.NoBlending,
        uniforms: { uId: { value: new T.Vector3() }, uX: { value: 0 }, uC: { value: new T.Vector2() }, uR: { value: 0 }, uD: { value: 0 } },
        vertexShader: '#include <common>\\nvarying float vD; void main(){\\n#include <begin_vertex>\\n#include <project_vertex>\\n vD = -mvPosition.z; }',
        fragmentShader: 'uniform vec3 uId; uniform float uX; uniform vec2 uC; uniform float uR; uniform float uD; varying float vD; void main(){ if (uX > 0.5 && uR > 0.0 && vD < uD) { float d = distance(gl_FragCoord.xy, uC) / uR; if (d < 0.75) discard; } gl_FragColor = vec4(uId, 1.0); }' });
      this.mats = { [T.FrontSide]: mk(T.FrontSide), [T.BackSide]: mk(T.BackSide), [T.DoubleSide]: mk(T.DoubleSide) };
      this.bufT = new Uint8Array(this.W * this.H * 4); this.bufA = new Uint8Array(this.W * this.H * 4);
      this.grp = Object.assign(new T.Group(), { matrixWorldAutoUpdate: false });
      this.xr = { c: new T.Vector2(), r: 0, d: 0 };
      this.HIDE_LOD = 1 << 30; this.HIDE_WARM = 1 << 29;
    },
    KINDS: new Set(['wall', 'door', 'window', 'prop', 'model', 'terrain']),
    /** grupos com telhado + lista por andar (para dizer se a parede é da pele externa) */
    index() {
      const ents = Object.values(window.vtt.store.scene.entities);
      const G = this.G = new Map();
      for (const e of ents) if (e.groupId && e.roof && e.footprint) { const o = G.get(e.groupId); if (o && (o.f.maxX - o.f.minX) * (o.f.maxZ - o.f.minZ) >= (e.footprint.maxX - e.footprint.minX) * (e.footprint.maxZ - e.footprint.minZ)) continue; G.set(e.groupId, { id: e.groupId, f: e.footprint, name: e.name, walls: new Map(), roofId: e.id }); }
      for (const e of ents) if (e.kind === 'wall' && e.render !== false) { const g = G.get(e.groupId); if (!g) continue; const k = Math.round((e.bottom || 0) * 2); if (!g.walls.has(k)) g.walls.set(k, []); g.walls.get(k).push(e); }
      this.outer = new Map();
      for (const g of G.values()) for (const list of g.walls.values()) for (const w of list) this.outer.set(w.id, this.isOuter(w, list));
      for (const e of ents) if (e.kind === 'wall' && !this.outer.has(e.id)) this.outer.set(e.id, null); // sem construção (masmorra, muro)
    },
    isOuter(wall, walls) {
      const mx = (wall.a[0] + wall.b[0]) / 2, mz = (wall.a[1] + wall.b[1]) / 2, dx = wall.b[0] - wall.a[0], dz = wall.b[1] - wall.a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
      for (const s of [1, -1]) {
        let free = 0;
        for (const off of [-0.6, -0.25, 0, 0.25, 0.6]) {
          const d0 = nx * s + dx / l * off, d1 = nz * s + dz / l * off; let hit = false;
          for (const w of walls) { if (w === wall) continue; const ex = w.b[0] - w.a[0], ez = w.b[1] - w.a[1], den = d0 * ez - d1 * ex; if (Math.abs(den) < 1e-9) continue;
            const qx = w.a[0] - mx, qz = w.a[1] - mz, t = (qx * ez - qz * ex) / den, u = (qx * d1 - qz * d0) / den; if (t > 0.05 && u >= -0.001 && u <= 1.001) { hit = true; break; } }
          if (!hit) free++;
        }
        if (free >= 3) return true;
      }
      return false;
    },
    solid(m) { return m && !Array.isArray(m) && m.visible !== false && m.colorWrite !== false && !m.polygonOffset && !(m.transparent && (m.opacity < 0.75 || m.depthWrite === false)) && !(m.alphaTest > 0 && m.map) && !(m.transmission > 0); },
    /** malhas opacas de uma vista, ignorando o que os sistemas de corte esconderam (mas respeitando o que a peça esconde por conta própria) */
    meshesOf(v) {
      const c = v.content || v.mesh || v.root; if (v._y9c === c && v._y9n === (v.mesh || null) && v._y9s === v.e.state && v._y9) return v._y9;
      const out = [];
      const walk = (o, top) => {
        const so = o.userData._so, vis = so ? so.vis : (o.visible || !!o.userData.lotHidden || top);
        if (!vis) return;
        let m = so ? so.mat : o.material; if (Array.isArray(m)) m = m[0];
        if (o.isMesh && !o.isSkinnedMesh && !o.userData.helper && o.geometry && this.solid(m) && !(v.e.kind === 'terrain' && o.isInstancedMesh)) out.push(o);
        for (const k of o.children) walk(k, false);
      };
      if (v.e.kind === 'wall') { if (v.mesh && !['destroyed', 'open'].includes(v.e.state || 'intact')) out.push(v.mesh); }
      else walk(v.root, true);
      v._y9c = c; v._y9n = v.mesh || null; v._y9s = v.e.state; v._y9 = out; return out;
    },
    ghost(o, id, side, xray, cull) {
      const g = Object.create(o), me = this, mat = this.mats[side];
      g.material = mat; g.visible = true; g.children = []; g.frustumCulled = cull; g.renderOrder = 0; g.layers = this.grp.layers;
      const r = (id & 255) / 255, gg = ((id >> 8) & 255) / 255, b = ((id >> 16) & 255) / 255;
      g.onBeforeRender = () => { const u = mat.uniforms; u.uId.value.set(r, gg, b); u.uX.value = xray ? 1 : 0; u.uC.value.copy(me.xr.c); u.uR.value = me.xr.r; u.uD.value = me.xr.d; mat.uniformsNeedUpdate = true; };
      g.onAfterRender = () => { };
      return g;
    },
    /** por que a malha não é desenhada agora (null = é desenhada, se estiver no frustum) */
    why(v, o) {
      const cam = window.vtt.engine.camera, sc = window.vtt.engine.scene;
      if (v._lodHidden && (v._lodDetached || o.layers.mask === this.HIDE_LOD)) return 'cityLod:' + this.lodRule(v);
      if (v._shadowOnly || window.vtt.levels?.hidden?.has(v.e.id)) return 'levels';
      if (o.layers.mask === this.HIDE_WARM) return 'aquecimento(1<<29)';
      if (o.userData.lotHidden) return null;
      for (let p = o; p; p = p.parent) { if (p === sc) return o.layers.test(cam.layers) ? null : 'camada'; if (!p.visible) return p === v.root ? 'root.visible' : p === v.content ? 'content.visible' : 'mesh.visible'; }
      return 'fora-do-grafo';
    },
    lodRule(v) {
      const cp = window.vtt.engine.camera.position, g = this.G.get(v.e.groupId), L = window.vtt.cityLod?.stats || {}, e = v.e;
      const px = e.position ? e.position[0] : (e.a[0] + e.b[0]) / 2, pz = e.position ? e.position[2] : (e.a[1] + e.b[1]) / 2, h = Math.hypot(px - cp.x, pz - cp.z);
      if (!g) return /^veh:/.test(e.primitive || '') ? 'veículo' : e.kind === 'prop' ? 'pequeno' : 'sem-grupo';
      const f = g.f, d = Math.hypot(Math.max(f.minX - cp.x, 0, cp.x - f.maxX), Math.max((f.bottom ?? 0) - cp.y, 0, cp.y - (f.top ?? 3)), Math.max(f.minZ - cp.z, 0, cp.z - f.maxZ));
      const door = L.dist?.door || 60, near = L.near || 26, inFar = L.dist?.inFar || 24;
      if (e.kind === 'door' && (h > door || (!L.dist && cp.y > 40))) return 'porta-longe';
      if (d >= near - 0.5) return 'interior>' + near + 'm';
      return h > inFar ? 'mesmo-andar>' + inFar + 'm' : 'outro-andar';
    },
    xrayState() {
      const app = window.vtt, cams = app.cameras, cam = app.engine.camera, T = this.T;
      const v = cams.mode === 'follow' ? cams.followTarget : (app.settings?.xray === false ? null : app.levels?.focusToken?.() || null);
      this.xr.r = 0; if (!v || !v.root.visible || v.e?.kind !== 'token') return;
      const head = v.displayPos.clone(); head.y += (v.e.size?.[1] ?? 1.6) * 0.55;
      const dist = cam.getWorldPosition(new T.Vector3()).distanceTo(head), p = head.clone().project(cam);
      this.xr.c.set((p.x * 0.5 + 0.5) * this.W, (p.y * 0.5 + 0.5) * this.H);
      this.xr.r = (1.15 / (Math.tan(T.MathUtils.degToRad(cam.fov) / 2) * Math.max(0.5, dist))) * this.H * 0.5; this.xr.d = Math.max(0.1, dist - 0.6);
    },
    draw(list, buf) {
      const R = window.vtt.engine.renderer, cam = window.vtt.engine.camera, g = this.grp, prev = R.getRenderTarget(), au = R.autoClear, so = R.sortObjects, cc = R.getClearColor(new this.T.Color()), ca = R.getClearAlpha(), sh = R.shadowMap.needsUpdate;
      R.shadowMap.needsUpdate = false; R.sortObjects = false; R.autoClear = true; g.children = list; g.layers.mask = cam.layers.mask;
      R.setClearColor(0x000000, 0); R.setRenderTarget(this.rt); R.clear(); R.render(g, cam); if (buf) R.readRenderTargetPixels(this.rt, 0, 0, this.W, this.H, buf);
      g.children = []; R.setRenderTarget(prev); R.autoClear = au; R.sortObjects = so; R.setClearColor(cc, ca); R.shadowMap.needsUpdate = sh;
    },
    /** fantasmas de todas as malhas opacas (all) e só das desenháveis agora (act); vs[id] = vista */
    collect(needAct = true) {
      const app = window.vtt, T = this.T, all = [], act = [], vs = [null]; this.xrayState();
      for (const v of app.scenes.views.values()) {
        if (!v.e || !this.KINDS.has(v.e.kind)) continue;
        const ms = this.meshesOf(v); if (!ms.length) continue;
        const id = vs.push(v) - 1;
        if (!v.root.parent) v.root.updateMatrixWorld(true);
        for (const o of ms) {
          all.push(this.ghost(o, id, T.DoubleSide, false, false));
          if (needAct && !this.why(v, o)) { const m = o.material; act.push(this.ghost(o, id, m?.side ?? T.FrontSide, !!m?.userData?.xray, o.frustumCulled)); }
        }
      }
      const gr = app.scenes.ground; if (gr?.visible) { all.push(this.ghost(gr, 0xfffffe, T.FrontSide, false, false)); act.push(this.ghost(gr, 0xfffffe, T.FrontSide, false, false)); }
      if (app.scenes.batcher) for (const m of app.scenes.batcher.meshes()) if (m.visible && this.solid(m.material)) { all.push(this.ghost(m, 0xfffffd, m.material.side, false, false)); act.push(this.ghost(m, 0xfffffd, m.material.side, false, false)); }
      return { all, act, vs };
    },
    inWall(e, cp, m = 0.12) {
      const dx = e.b[0] - e.a[0], dz = e.b[1] - e.a[1], l = Math.hypot(dx, dz) || 1, x = cp.x - e.a[0], z = cp.z - e.a[1], u = (x * dx + z * dz) / l, w = Math.abs(x * dz - z * dx) / l, b = e.bottom || 0;
      return u > -m && u < l + m && w < (e.thickness ?? 0.2) / 2 + m && cp.y > b - m && cp.y < b + (e.height ?? 3) + m;
    },
    count(buf) { const px = new Map(); for (let i = 0; i < buf.length; i += 4) { const t = buf[i] | buf[i + 1] << 8 | buf[i + 2] << 16; if (t && t < 0xfffffd) px.set(t, (px.get(t) || 0) + 1); } return px; },
    kindOf(e) { return e.kind === 'prop' ? (e.roof ? 'roof' : e.primitive === 'floor' ? 'floor' : 'prop') : e.kind; },
    /** mede a pose atual: rows = entidades com pixels perdidos; tot = vistas por tipo */
    measure(minPx = 40) {
      const app = window.vtt, T = this.T, cam = app.engine.camera;
      app.engine.scene.updateMatrixWorld(); cam.updateMatrixWorld();
      const { all, act, vs } = this.collect();
      this.draw(all, this.bufT); this.draw(act, this.bufA);
      const px = new Map(), lost = new Map(), A = this.bufA, B = this.bufT;
      for (let i = 0; i < B.length; i += 4) { const t = B[i] | B[i + 1] << 8 | B[i + 2] << 16; if (!t || t >= 0xfffffd) continue; px.set(t, (px.get(t) || 0) + 1); const a = A[i] | A[i + 1] << 8 | A[i + 2] << 16; if (a !== t) lost.set(t, (lost.get(t) || 0) + 1); }
      const fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      const rows = [], tot = {};
      for (const [id, n] of px) {
        const v = vs[id], k = this.kindOf(v.e);
        const T0 = (tot[k] ||= { seen: 0, px: 0 }); if (n >= minPx) T0.seen++; T0.px += n;
        const l = lost.get(id) || 0; if (n < minPx || l < Math.max(minPx * 0.5, n * 0.3)) continue;
        let why = null; for (const q of v._y9) { const w = this.why(v, q); if (w) { why = w; break; } }
        if (!why) {
          if (v.e.kind === 'wall' && this.inWall(v.e, cam.position)) why = 'câmera-dentro-da-parede';
          else if (v._y9.some(q => q.material?.userData?.xray)) why = 'xray';
          else if (v._y9.every(q => q.frustumCulled && !fr.intersectsObject(q))) why = 'frustum/boundingSphere'; // todas as malhas fora do frustum e mesmo assim há pixels: esfera errada
          else why = v._y9.some(q => q.material?.side !== T.DoubleSide) ? 'face-de-trás' : 'profundidade/empate';
        }
        rows.push({ id: v.e.id, kind: k, name: v.e.name || v.e.primitive, prim: v.e.primitive || null, outer: v.e.kind === 'wall' ? this.outer.get(v.e.id) ?? null : null, grp: !!this.G.get(v.e.groupId), px: n, lost: l, why });
      }
      return { rows, tot };
    },
    /** malhas realmente enviadas à placa no próximo quadro com a câmera do jogo e o material delas (passe de cor) */
    async realDraw() {
      const R = window.vtt.engine.renderer, cam = window.vtt.engine.camera, orig = R.renderBufferDirect, set = new Set(); let on = true;
      R.renderBufferDirect = function (c, s, g, m, o, gp) { if (on && c === cam && (o.material === m || [].concat(o.material || []).includes(m))) set.add(o); return orig.apply(this, arguments); };
      try { await new Promise(r => requestAnimationFrame(r)); await new Promise(r => requestAnimationFrame(r)); } finally { R.renderBufferDirect = orig; on = false; }
      return set;
    },
    /** o estado diz "desenhável e no frustum", mas a malha não foi enviada (pega defeito dos passes do ultra) */
    async checkReal() {
      const set = await this.realDraw(), T = this.T, cam = window.vtt.engine.camera, fr = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)), miss = [];
      let n = 0;
      for (const v of window.vtt.scenes.views.values()) { if (v.e?.kind !== 'wall') continue; for (const o of this.meshesOf(v)) { if (this.why(v, o) || o.userData.lotHidden || !fr.intersectsObject(o)) continue; n++; if (!set.has(o)) miss.push(v.e.id + ' ' + v.e.name); } }
      return { n, miss: miss.slice(0, 6), missN: miss.length };
    },
    async settle(frames = 3) {
      const app = window.vtt; app.cityLod?.set?.({}); if (app.levels) app.levels._t = 1;
      for (let i = 0; i < frames; i++) await new Promise(r => requestAnimationFrame(r));
      for (let i = 0; i < 400 && app.cityLod?.stats?.pending; i++) await new Promise(r => requestAnimationFrame(r)); // V9: o corte entra em parcelas
    },
    orbit(tx, ty, tz, r, el, az) {
      const app = window.vtt; if (app.cameras.mode !== 'orbit') app.cameras.setMode('orbit');
      app.cameras.flight = null; app.cameras.controls.enableDamping = false;
      app.engine.camera.position.set(tx + Math.cos(el) * Math.sin(az) * r, ty + Math.sin(el) * r, tz + Math.cos(el) * Math.cos(az) * r);
      app.cameras.controls.target.set(tx, ty, tz); app.cameras.controls.update();
    },
    free(x, y, z, yaw, pitch = -0.05) {
      const app = window.vtt, c = app.cameras; if (c.mode !== 'free') c.setMode('free');
      app.engine.camera.position.set(x, y, z); c.freeYaw = yaw; c.freePitch = pitch; c.update(0.001);
    },
    groundY(x, z) { const app = window.vtt; const y = app.scenes.surfaceHeightAt?.(x, z, 200); return Number.isFinite(y) ? y : 0; },
    /** malhas que ficaram na camada do aquecimento (1<<29) ou guardaram essa máscara no LOD: nunca mais aparecem */
    stuckWarm() { const out = {}; for (const v of window.vtt.scenes.views.values()) { if (!v.e) continue; v.root.traverse(o => { const now = o.layers.mask === this.HIDE_WARM, sv = o.userData._lodMask === this.HIDE_WARM; if (now || sv) { const k = v.e.kind + ':' + (o.name || o.type) + (o.visible ? '' : ' (oculto)') + (now ? ' preso' : ' guardado'); out[k] = (out[k] || 0) + 1; } }); } return out; },
  };
  await window.__y.init();
`;

/** Entra como mestre, cria cena nova, gera o mapa pelo caminho do diálogo e espera os shaders/objetos assentarem. */
export async function openMap(page, base, type, { size = 'medium', seed = 1, preset = 'alta', extra = {}, join = true, day = true } = {}) {
  if (join) { await joinAsGM(page, base); }
  await ev(page, Y_HELPERS + ' return 1;', 60000);
  await ev(page, `const { QUALITY_PRESETS } = await import('/js/engine/renderer.js'); window.vtt.engine.applyGraphics({ ...QUALITY_PRESETS['${preset}'], preset: '${preset}' }); for (const f of ['build/themes.js','build/themeCity.js','build/themeFeudal.js','build/medievalVillage.js','build/medieval.js','build/tavern.js','build/dungeonShell.js']) await import('/js/' + f).catch(() => 0); return 1;`, 120000);
  const r = await ev(page, `
    const t = window.__t, app = t.app, st = app.store;
    if (!app.socket._y9) { app.socket._y9 = 1; const _rq = app.socket.request.bind(app.socket); app.socket.request = (a, b = {}, to = 15000) => _rq(a, b, Math.max(to, 240000)); }
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1200);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'grid.visible': false });
    const g = await t.gen(${JSON.stringify(type)}, Object.assign({ size: ${JSON.stringify(size)}, seed: ${seed} }, ${JSON.stringify(extra)}));
    const m = g.map; globalThis.__m = m;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    ${day ? "flat['environment.timeOfDay'] = 14; flat['environment.skyPreset'] = 'afternoon';" : ''}
    await st.updateScene(st.viewSceneId, flat);
    const want = m.entities.length; for (let i = 0; i < 400 && Object.keys(st.scene.entities).length < want; i++) await t.sleep(250);
    for (let i = 0; i < 200; i++) { const left = [...app.scenes.views.values()].filter(v => v.e?.kind === 'prop' && !v.content).length; if (!left) break; await t.sleep(300); }
    const w = await app.scenes.progressive?.settle?.(90000).catch(() => null);
    await t.sleep(3500);
    window.__y.index();
    return { n: want, have: Object.keys(st.scene.entities).length, genMs: g.genMs, createMs: g.createMs, settled: w?.settled ?? null, programs: app.engine.renderer.info.programs.length, groups: window.__y.G.size, bounds: m.scene.bounds, stuckWarm: window.__y.stuckWarm(), lod: app.cityLod?.stats };`, 900000);
  return r;
}
