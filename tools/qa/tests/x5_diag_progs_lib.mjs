// Diagnóstico (regressão V8): quais programas de shader nascem entre dois instantes, por qual caminho (PRECOMPILE = dentro de
// renderer.compile/compileAsync, p.ex. warmObject; RENDER = no quadro, a violação do §4), quem pediu o aquecimento (pilha da
// chamada de warmObject) e qual campo do cacheKey difere do programa de mesmo nome mais parecido.
// Uso: await ev(page, PD) uma vez (instala window.__pd); __pd.mark('x'); ...; __pd.report('x'); __pd.series(ms, step).
export const PD = `
  Error.stackTraceLimit = 80;
  const app = window.vtt, R = app.engine.renderer, sm = app.scenes;
  const P = R.info.programs;
  const PARAMS = ['precision','outputColorSpace','envMapMode','envMapCubeUVHeight','mapUv','alphaMapUv','lightMapUv','aoMapUv','bumpMapUv','normalMapUv','displacementMapUv','emissiveMapUv','metalnessMapUv','roughnessMapUv','anisotropyMapUv','clearcoatMapUv','clearcoatNormalMapUv','clearcoatRoughnessMapUv','iridescenceMapUv','iridescenceThicknessMapUv','sheenColorMapUv','sheenRoughnessMapUv','specularMapUv','specularColorMapUv','specularIntensityMapUv','transmissionMapUv','thicknessMapUv','combine','fogExp2','sizeAttenuation','morphTargetsCount','morphAttributeCount','numSunLights','numDirLights','numPointLights','numSpotLights','numSpotLightMaps','numHemiLights','numRectAreaLights','numSunLightShadows','numDirLightShadows','numPointLightShadows','numSpotLightShadows','numSpotLightShadowsWithMaps','numLightProbes','shadowMapType','toneMapping','numClippingPlanes','numClipIntersection','depthPacking','mask1','mask2','rendererOutputColorSpace'];
  const label = (key, i) => { const A = key.split(','); const p = A.findIndex(x => x === 'highp' || x === 'mediump' || x === 'lowp'); if (p < 0 || i < p) return 'pre' + i; return PARAMS[i - p] || ('custom+' + (i - p - PARAMS.length)); };
  const M1 = ['inst','instColor','instMorph','matcap','envMap','nmObj','nmTan','clearcoat','irid','alphaTest','vertexColors','vertexAlphas','uv1','uv2','uv3','tangents','aniso','alphaHash','batching','dispersion','batchColor','gradientMap','packedNormal','vertexNormals','retro'];
  const M2 = ['fog','useFog','flat','logDepth','revDepth','skinning','morphTargets','morphNormals','morphColors','premulAlpha','shadowMapEnabled','doubleSided','flipSided','depthPacking','dithering','transmission','sheen','opaque','pointsUvs','decVideo','decVideoEm','alphaToCov','probeGrid','hasPosition'];
  const bits = (a, b, names) => { const x = (Number(a) ^ Number(b)) >>> 0, out = []; for (let i = 0; i < 25; i++) if (x & (1 << i)) out.push((Number(a) & (1 << i) ? '+' : '-') + (names[i] || i)); return out.join(' '); };
  const diff = (a, b) => { const A = a.split(','), B = b.split(','); const d = []; for (let i = 0; i < Math.max(A.length, B.length); i++) if (A[i] !== B[i]) { const l = label(a, i); d.push(l + ':' + (l === 'mask1' ? bits(A[i], B[i], M1) : l === 'mask2' ? bits(A[i], B[i], M2) : String(A[i]).slice(0, 40) + '≠' + String(B[i]).slice(0, 40))); } return d; };
  const clean = s => s.trim().replace(/https?:\\/\\/[^/]+/g, '').replace(/^at /, '').replace(/\\/vendor\\/three\\/build\\//, '');
  const log = window.__pdLog ||= [];
  const callers = window.__pdCallers ||= new WeakMap();
  const seenKeys = window.__pdSeen ||= new Set(P.map(p => p.cacheKey));
  const inScene = o => { for (let a = o; a; a = a.parent) if (a === app.engine.scene) return true; return false; };
  const desc = o => { if (!o) return null; const m = [].concat(o.material || [])[0]; return (o.name || o.type) + '<' + (o.parent?.name || o.parent?.type || '-') + '<' + (o.parent?.parent?.name || o.parent?.parent?.type || '-') + ' [' + (m ? m.type + (m.name ? ':' + m.name : '') + (Object.keys(m.userData || {}).length ? ' ud=' + Object.keys(m.userData).slice(0, 4).join('/') : '') : '') + ']'; };
  const callerOf = o => { for (let a = o; a; a = a.parent) if (callers.has(a)) return callers.get(a); return null; };
  const describeScene = sc => {
    if (!sc) return { kind: 'none' };
    if (sc === app.engine.scene) return { kind: 'whole-scene' };
    const kids = (sc.children || []).slice(0, 2).map(c => { const real = Object.prototype.hasOwnProperty.call(c, 'parent') ? c : Object.getPrototypeOf(c); return { obj: desc(real), mat: desc(c), inScene: inScene(real), caller: callerOf(real) || callerOf(sc) }; });
    return { kind: sc.isScene ? 'aux-scene' : (sc.name || sc.type), n: sc.children?.length, kids, caller: callerOf(sc) };
  };
  if (!R.__pdWrapped) {
    R.__pdWrapped = true;
    const oc = R.compile; let depth = 0; let cur = null;
    R.compile = function (scene, camera, target) { depth++; const prev = cur; cur = scene; try { return oc.apply(this, arguments); } finally { depth--; cur = prev; } };
    let rb = null;
    const orb = R.renderBufferDirect;
    R.renderBufferDirect = function (camera, scene, geometry, material, object, group) { const prev = rb; rb = { scene, material, object }; try { return orb.apply(this, arguments); } finally { rb = prev; } };
    window.__pdRB = () => rb;
    const ow = sm.warmObject;
    sm.warmObject = function (obj, opts) { try { if (obj && !callers.has(obj)) callers.set(obj, (new Error().stack || '').split('\\n').slice(2, 8).map(clean).filter(s => !/^(async )?Promise|<anonymous>/.test(s)).join(' < ').slice(0, 400)); } catch { } return ow.call(this, obj, opts); };
    const orig = P.push;
    P.push = function (...ps) {
      for (const p of ps) {
        const rec = { id: p.id, name: p.name, t: Math.round(performance.now()), frame: R.info.render.frame, via: depth > 0 ? 'PRECOMPILE' : 'RENDER', recreated: seenKeys.has(p.cacheKey) };
        seenKeys.add(p.cacheKey);
        if (depth > 0) rec.what = describeScene(cur);
        else {
          rec.stack = (new Error().stack || '').split('\\n').slice(2, 40).map(clean).filter(s => !/x5_diag|__pd/.test(s)).slice(0, 25);
          rec.shadowPass = rec.stack.some(s => /WebGLShadowMap/.test(s));
          const c = rb;
          if (c) {
            const o = c.object, mm = c.material, om = [].concat(o?.material || [])[0];
            rec.obj = desc(o); rec.mat = mm ? mm.type + (mm.name ? ':' + mm.name : '') + ' side=' + mm.side + ' map=' + !!mm.map + ' alphaMap=' + !!mm.alphaMap + ' alphaTest=' + mm.alphaTest + ' vis=' + mm.visible : null;
            rec.objMat = om ? om.type + (om.name ? ':' + om.name : '') + ' side=' + om.side + ' map=' + !!om.map + ' alphaTest=' + om.alphaTest + ' transp=' + om.transparent + ' ud=' + Object.keys(om.userData || {}).slice(0, 5).join('/') : null;
            rec.objFlags = o ? { vis: o.visible, cast: o.castShadow, recv: o.receiveShadow, inst: !!o.isInstancedMesh, skin: !!o.isSkinnedMesh, batched: !!o.isBatchedMesh, customDepth: !!o.customDepthMaterial, customDist: !!o.customDistanceMaterial, layer: o.layers?.mask } : null;
            rec.warmedBy = callerOf(o);
            let anc = []; for (let a = o?.parent, i = 0; a && i < 6; a = a.parent, i++) anc.push(a.name || a.type); rec.ancestors = anc.join('<');
            const same = P.filter(q => q.name === p.name && q !== p); let best = null, bd = 1e9; for (const q of same) { const d = diff(p.cacheKey, q.cacheKey); if (d.length < bd) { bd = d.length; best = d; } }
            rec.closestDiff = best ? best.slice(0, 8) : null; rec.pname = p.name;
          }
        }
        log.push(rec);
      }
      return orig.apply(this, ps);
    };
  }
  const marks = window.__pdMarks ||= {};
  const lightState = () => {
    const sc = app.engine.scene, cam = app.engine.camera, L = {};
    const inc = k => L[k] = (L[k] || 0) + 1;
    sc.traverseVisible(o => {
      if (!o.isLight) return;
      if (!o.layers.test(cam.layers)) { inc('layerOff'); return; }
      const t = o.isSunLight ? 'sun' : o.isDirectionalLight ? 'dir' : o.isPointLight ? 'point' : o.isSpotLight ? 'spot' : o.isHemisphereLight ? 'hemi' : o.isAmbientLight ? 'amb' : o.isLightProbe ? 'probe' : o.isRectAreaLight ? 'rect' : o.type;
      inc(t); if (o.castShadow && (o.isDirectionalLight || o.isPointLight || o.isSpotLight)) inc(t + 'Sh');
    });
    return L;
  };
  window.__pd = {
    diff, label,
    state() {
      const sc = app.engine.scene;
      return { lights: lightState(), fog: sc.fog ? sc.fog.type || 'fog' : null, env: sc.environment ? (sc.environment.mapping + ':' + (sc.environment.uuid || '').slice(0, 6)) : null,
        tone: R.toneMapping, shOn: R.shadowMap.enabled, shType: R.shadowMap.type, epoch: sm._warmEpoch, maxLights: app.engine.settings?.maxLights,
        pads: Object.fromEntries(Object.entries(sm._pads || {}).map(([k, a]) => [k, a.filter(l => l.visible).length + '/' + a.length])),
        warm: window.__vttWarm ? { mode: window.__vttWarm.mode, pending: window.__vttWarm.pending, jobMs: window.__vttWarm.jobMs } : null,
        gate: sm._cq ? { busy: sm._cq.busy, wait: sm._cq.wait.length } : null, settled: sm.progressive?.isSettled?.(), programs: P.length, frame: R.info.render.frame };
    },
    mark(k) { marks[k] = { ids: P.map(p => p.id), state: this.state(), logLen: log.length, t: performance.now() }; return { n: P.length, state: marks[k].state }; },
    async series(ms = 15000, step = 1000) { const out = []; const t0 = performance.now(); while (performance.now() - t0 < ms) { await new Promise(r => setTimeout(r, step)); const s = window.__vttWarm; out.push([Math.round(performance.now() - t0), P.length, s?.mode, s?.pending, sm._cq?.busy ?? 0, sm._cq?.wait.length ?? 0]); } return out; },
    report(k, { full = true } = {}) {
      const m = marks[k], before = new Set(m.ids);
      const fresh = P.filter(p => !before.has(p.id));
      const users = new Map();
      const visit = (o, m2, tag) => {
        if (!m2) return;
        const pr = R.properties.get(m2); const progs = pr?.programs ? [...pr.programs.values()] : (pr?.currentProgram ? [pr.currentProgram] : []);
        for (const cp of progs) { if (!cp || before.has(cp.id)) continue; const a = users.get(cp.id) || []; users.set(cp.id, a); if (a.length < 2) a.push(tag + ' ' + desc(o) + (o?.visible === false ? ' (invis)' : '')); }
      };
      app.engine.scene.traverse(o => { for (const m2 of [].concat(o.material || [])) visit(o, m2, 'mat'); if (o.customDepthMaterial) visit(o, o.customDepthMaterial, 'cDepth'); if (o.customDistanceMaterial) visit(o, o.customDistanceMaterial, 'cDist'); });
      const why = log.slice(m.logLen);
      const out = fresh.map(p => {
        const same = P.filter(q => q !== p && q.name === p.name && before.has(q.id));
        let best = null, bd = 1e9;
        for (const q of same) { const d = diff(p.cacheKey, q.cacheKey); if (d.length < bd) { bd = d.length; best = d; } }
        const w = why.find(x => x.id === p.id) || {};
        return { id: p.id, name: p.name, via: w.via, recreated: w.recreated, dt: w.t ? Math.round(w.t - m.t) : null, users: users.get(p.id) || [], closestDiff: best ? best.slice(0, 6) : null, what: w.what, stack: w.stack };
      });
      const byVia = {}; for (const f of out) byVia[f.via] = (byVia[f.via] || 0) + 1;
      const byField = {}; for (const f of out) for (const d of (f.closestDiff || ['(sem par)'])) { const key = d.split(':')[0]; byField[key] = (byField[key] || 0) + 1; }
      const byCaller = {}; for (const f of out) { const c = f.via === 'RENDER' ? 'RENDER' : (f.what?.kind === 'whole-scene' ? 'whole-scene' : (f.what?.kids?.[0]?.caller || f.what?.caller || '?').split(' < ').filter(s => !/sceneManager\\.js:188:/.test(s)).slice(0, 2).map(s => s.replace(/^.*\\/js\\//, '').replace(/\\?[^:]*:/, ':')).join(' < ')); byCaller[c] = (byCaller[c] || 0) + 1; }
      const res = { before: m.ids.length, after: P.length, recreated: out.filter(f => f.recreated).length, stateBefore: m.state, stateAfter: this.state(), byVia, byField, byCaller };
      if (full) res.fresh = out;
      return res;
    },
  };
  return 1;`;
