// V9 (otimização) — rodada 1: para onde vai o quadro, teto de ganho por parte (ablação alternada) e dados para escolher candidatos.
// Env: CASES=city:alta:rua+perto,city:ultra:rua ; rodar com GPU=1
import path from 'node:path';
import { writeFileSync, mkdirSync } from 'node:fs';
import { ev, openMap, setPreset, O_HELPERS } from './y9_otim_lib.mjs';
const CASES = (process.env.CASES || 'city:alta:rua+perto,city:ultra:rua+perto').split(',').map(s => { const [map, preset, poses] = s.split(':'); return { map, preset, poses: poses.split('+') }; });

const ABL = `
  const O = window.__o, app = window.vtt, E = app.engine, P = E.postfx, S = app.scenes, R = E.renderer, V = {};
  V.semSombra = { on() { this.a = S._throttleSunShadow; this.b = S._throttlePointShadows; S._throttleSunShadow = () => { for (const l of [app.environment.sun]) { l.shadow.autoUpdate = false; l.shadow.needsUpdate = false; } }; S._throttlePointShadows = () => { for (const l of S.lights) if (l.shadow) { l.shadow.autoUpdate = false; l.shadow.needsUpdate = false; } }; }, off() { delete S._throttleSunShadow; delete S._throttlePointShadows; } };
  if (P.gtaoPass) V.semGbufAO = { on() { const g = P.gtaoPass; this.r = g.renderGBuffer; g.renderGBuffer = () => {}; g._renderGBuffer = false; }, off() { const g = P.gtaoPass; delete g.renderGBuffer; g._renderGBuffer = true; } };
  if (P.gtaoPass) V.semAO = { on() { P.gtaoPass.enabled = false; }, off() { P.gtaoPass.enabled = true; } };
  if (P.ssrPass) V.semSSR = { on() { this.l = P.ssrPass._live; P.ssrPass._live = false; }, off() { P.ssrPass._live = this.l; } };
  V.semLogica = { on() { this.u = E.updaters; E.updaters = []; this.m = E.scene.updateMatrixWorld; E.scene.updateMatrixWorld = () => {}; }, off() { E.updaters = this.u; delete E.scene.updateMatrixWorld; } };
  V.semMatrizes = { on() { E.scene.updateMatrixWorld = () => {}; }, off() { delete E.scene.updateMatrixWorld; } };
  V.telaMinima = { on() { this.s = P._size.slice(); R.setSize(160, 90, false); P.setSize(160, 90); }, off() { E.resize(); } };
  return await O.ab(V, { n: 16, reps: 3 });`;

// composição do passe principal + quanto dá para juntar + malhas desenhadas sem nenhum pixel na tela
const STATS = `
  const O = window.__o, Y = window.__y, app = window.vtt, T = Y.T, lab = O._lab, drawn = [...O._drawn].filter(o => o.isMesh || o.isInstancedMesh);
  const vOf = new Map(); for (const v of app.scenes.views.values()) if (v.root) v.root.traverse(o => vOf.set(o, v));
  let objs = 0, vis = 0, shadowed = 0; app.engine.scene.traverse(() => objs++); app.engine.scene.traverseVisible(o => { vis++; });
  const tk = t => t ? [t.source?.uuid || t.uuid, t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.rotation].join(':') : '';
  const sig = m => [m.type, m.color?.getHexString(), m.roughness, m.metalness, m.emissive?.getHexString(), m.emissiveIntensity, m.side, m.opacity, m.transparent, m.vertexColors, tk(m.map), tk(m.normalMap), tk(m.roughnessMap), m.envMapIntensity, Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile') ? (m.customProgramCacheKey?.() || 'obc') : ''].join('|');
  const un = { geo: new Set(), mat: new Set(), sig: new Set(), sigPred: new Set(), matPred: new Set(), matVista: new Set(), sigVista: new Set(), prog: new Set() }; let stat = 0, transp = 0, verts = 0, dyn = 0; const why = {}, sides = {};
  const eco = {};
  for (const o of drawn) {
    const m = Array.isArray(o.material) ? o.material[0] : o.material, v = vOf.get(o), g = v?.e?.groupId || 'x' + Math.floor(o.matrixWorld.elements[12] / 24) + ',' + Math.floor(o.matrixWorld.elements[14] / 24);
    un.geo.add(o.geometry.uuid); un.mat.add(m.uuid);
    const no = !v ? 'semVista' : o.isSkinnedMesh ? 'pele' : o.isInstancedMesh ? 'inst' : v.e.kind === 'token' ? 'token' : v.mixer || v._primTick || v.content?.userData?.animated ? 'animado' : /^(veh|mount):/.test(v.e.primitive || '') ? 'veiculo' : Object.prototype.hasOwnProperty.call(o, 'onBeforeRender') ? 'gancho' : m.alphaTest > 0 && m.map ? 'recorte' : null;
    if (no) { why[no] = (why[no] || 0) + 1; continue; }
    stat++; if (m.transparent) transp++; verts += o.geometry.attributes.position?.count || 0;
    const s = sig(m); un.sig.add(s); un.sigPred.add(g + '#' + s); un.matPred.add(g + '#' + m.uuid); un.matVista.add(v.e.id + '#' + m.uuid); un.sigVista.add(v.e.id + '#' + s);
    const l = lab.get(o), q = (eco[l] ||= { n: 0, v: new Set(), s: new Set() }); q.n++; q.v.add(v.e.id); q.s.add(v.e.id + '#' + s);
  }
  // sem nenhum pixel: um id por malha, 1600x900, mesma câmera
  Y.W = 1600; Y.H = 900; Y.rt.setSize(1600, 900); const buf = new Uint8Array(1600 * 900 * 4), list = [], idx = []; Y.xr.r = 0;
  for (const o of drawn) { const m = Array.isArray(o.material) ? o.material[0] : o.material; if (o.isSkinnedMesh || o.isInstancedMesh || !o.geometry.attributes.position) continue; if (m.transparent || m.alphaTest > 0) continue; const id = idx.push(o); list.push(Y.ghost(o, id, m.side ?? 0, false, false)); }
  const nm = Y.mats[0].fragmentShader; Y.draw(list, buf); const seen = new Set(); for (let i = 0; i < buf.length; i += 4) { const t = buf[i] | buf[i + 1] << 8 | buf[i + 2] << 16; if (t) seen.add(t); }
  const inv = {}; let nInv = 0; idx.forEach((o, i) => { if (!seen.has(i + 1)) { nInv++; const v = vOf.get(o), l = (v?.e?.groupId ? 'predio/' : 'fora/') + lab.get(o); inv[l] = (inv[l] || 0) + 1; } });
  const top = (o, n = 12) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n));
  const L = app.cityLod?.stats;
  return { objs, visiveis: vis, desenhadas: drawn.length, estaticas: stat, transp, verts, fora: why, unicos: Object.fromEntries(Object.entries(un).map(([k, s]) => [k, s.size])), opacasTestadas: idx.length, semPixel: nInv, semPixelPor: top(inv), eco: Object.fromEntries(Object.entries(eco).sort((a, b) => b[1].n - a[1].n).slice(0, 14).map(([k, q]) => [k, q.n + ' malhas / ' + q.v.size + ' vistas / ' + q.s.size + ' vista+mat'])), lod: L && { hv: L.hiddenViews, hg: L.hiddenGroups }, luzes: app.scenes.lights.size, sombraR: app.environment._shadowR };`;

export default async ({ page, base, outDir, msgs }) => {
  const res = {}, file = path.join(path.resolve(outDir), 'prof.json'); mkdirSync(path.dirname(file), { recursive: true });
  let cur = null, first = true;
  for (const c of CASES) {
    const K = `${c.map}:${c.preset}`, R = (res[K] = {});
    try {
      if (cur !== c.map) { R.open = await openMap(page, base, c.map, { preset: c.preset, join: first, extra: /hospital|mall/.test(c.map) ? { style: 'modern' } : {} }); first = false; cur = c.map; await ev(page, O_HELPERS + ' return 1;'); }
      await setPreset(page, c.preset);
      for (const p of c.poses) {
        const r = R[p] = {};
        await ev(page, `await window.__o.pose('${p}'); return 1;`, 60000);
        r.prof = await ev(page, 'return await window.__o.prof(64);', 120000);
        r.stats = await ev(page, STATS, 120000);
        r.abl = await ev(page, ABL, 300000);
        writeFileSync(file, JSON.stringify(res, null, 1));
      }
    } catch (e) { R.error = String(e.stack || e).slice(0, 700); }
    writeFileSync(file, JSON.stringify(res, null, 1));
  }
  return { ok: !Object.values(res).some(r => r.error), errors: Object.values(res).map(r => r.error).filter(Boolean), msgs: msgs.filter(m => /pageerror|GL_INVALID/.test(m)).slice(0, 6) };
};
