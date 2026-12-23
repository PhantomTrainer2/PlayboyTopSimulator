// V9 (4.3, P4): aceite em jogo. Vila assombrada pequena (semente 7), ANTES (horrorProps3.js do último commit) × DEPOIS:
// desenhos, triângulos, luzes; espantalho/corvo/mato criados no meio da partida sem compilar shader no quadro; fotos de dia e de noite;
// balanço da barra medido na GPU com o próprio GLSL do wind.js; corvo mexe sem JS. Enquanto o pack:scarecrow não for ligado em
// castleAssets.js (pacote P3), o teste liga o buildScarecrow por cima, na página.
// Uso: GPU=1 node run.mjs http://localhost:3721 tests/y9_f4_espantalho.mjs out/y9_f4_espantalho
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { PALCO } from './y9_f4_espantalho_folha.mjs';

const COUNTER = () => {
  const c = window.__c = { draws: 0, tris: 0, per: [], on: false }, P = WebGL2RenderingContext.prototype, raf = window.requestAnimationFrame.bind(window);
  const T = (m, n) => m === 4 ? n / 3 : 0;
  for (const [k, n, inst] of [['drawElements', 1, 0], ['drawArrays', 2, 0], ['drawElementsInstanced', 1, 4], ['drawArraysInstanced', 2, 3]]) { const f = P[k]; P[k] = function (...a) { c.draws++; c.tris += T(a[0], a[n]) * (inst ? a[inst] : 1); return f.apply(this, a); }; }
  let fr = -1;
  window.requestAnimationFrame = cb => raf(t => { if (t !== fr) { if (c.on && fr >= 0) c.per.push([c.draws, c.tris]); c.draws = c.tris = 0; fr = t; } cb(t); });
};

const SETUP = `
  const app = window.vtt, st = app.store, sc = app.scenes, info = app.engine.renderer.info, wait = ms => new Promise(r => setTimeout(r, ms));
  const { generateMap } = await import('/js/engine/generators.js'), { createEntity } = await import('/js/shared/entities.js');
  const { registerPrimitive, getPrimitive, buildPrimitive } = await import('/js/engine/primitives.js');
  const settle = async () => { let last = -1, still = 0; for (let i = 0; i < 90 && still < 5; i++) { await wait(1000); const n = info.programs.length + sc.views.size; still = n === last ? still + 1 : 0; last = n; } };
  const look = async (p, t, ms = 1500) => { app.cameras.setMode('orbit'); app.engine.camera.position.set(...p); app.cameras.controls.target.set(...t); app.cameras.controls.update(); await wait(ms); };
  const measure = async () => { const c = window.__c; c.per.length = 0; c.on = true; await wait(3000); c.on = false; const q = i => { const s = c.per.map(x => x[i]).sort((a, b) => a - b); return Math.round(s[s.length >> 1]); }; return { desenhos: q(0), triangulos: q(1) }; };
  const lights = () => { let n = 0; app.engine.scene.traverse(o => { if (o.isLight) n++; }); return n; };
  window.__t = { app, st, sc, info, wait, settle, look, measure, lights, createEntity, registerPrimitive, getPrimitive, buildPrimitive, generateMap };
`;

const WIRE = `
  const t = window.__t, S = await import('/js/build/scarecrow.js');
  const before = t.buildPrimitive('pack:scarecrow', {}, {}).object; let key = '';
  before.traverse(o => { if (o.isMesh) key = o.material.customProgramCacheKey(); });
  if (key === 'vtt-scare-1') return 'ja ligado';
  const d = t.getPrimitive('pack:scarecrow');
  t.registerPrimitive('pack:scarecrow', { ...d, build: (p, ctx) => S.buildScarecrow(p, ctx) });
  return 'ligado pelo teste';
`;

const MAPA = `
  const t = window.__t;
  const m = t.generateMap('horror-village', { size: 'small', seed: 7 });
  for (let i = 0; i < m.entities.length; i += 400) await t.st.createEntities(m.entities.slice(i, i + 400)).catch(() => 0);
  await t.st.updateScene(t.st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
  await t.settle();
  const ents = Object.values(t.st.scene.entities), crows = ents.filter(e => e.primitive === 'pack:scarecrow');
  const s = crows[0]?.position || [0, 0, 0];
  const out = { entidades: t.sc.views.size, espantalhos: crows.length, pos: s, luzes: t.lights(), vistas: {} };
  for (const [n, p, tg] of [['alto', [30, 34, 40], [0, 0, 0]], ['rua', [s[0] + 7, s[1] + 2.6, s[2] + 9], [s[0], s[1] + 1.2, s[2]]], ['perto', [s[0] + 1.6, s[1] + 1.9, s[2] + 3.2], [s[0], s[1] + 1.4, s[2]]]]) {
    await t.look(p, tg, 2500); out.vistas[n] = await t.measure();
  }
  return out;
`;

/** Balanço da barra (p5–p95 ao longo do vento, dividido pela altura do pano) com o GLSL do próprio jogo. */
const BARRA = `
  const THREE = await import('three'), W = await import('/js/engine/wind.js'), C = await import('/js/build/crow.js');
  const R = new THREE.WebGLRenderer(); const rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.FloatType });
  const run = (wind) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uWindGlobal: { value: new THREE.Vector2(...wind) }, uWindGust: { value: 0.5 }, uWindZones: W.WIND_U.uWindZones, uWindZoneDirs: W.WIND_U.uWindZoneDirs, uWindZoneCount: { value: 0 }, uWindTurb: { value: 0 } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: W.WIND_GLSL.replace('uniform float uWindTime;', 'float uWindTime;') + W.WAVE_GLSL + W.SWAY_GLSL +
        'void main(){ uWindTime = (floor(gl_FragCoord.x) + floor(gl_FragCoord.y) * 64.0) * 0.05; vec2 lean = vttLean(vec2(3.1, 4.2), 0.37, ' + W.SWAY.cloth[0].toFixed(3) + ', ' + W.SWAY.cloth[1].toFixed(3) + '); vec3 d = vttArc(lean, ' + C.HANG.toFixed(3) + ', 1.0); gl_FragColor = vec4(dot(d.xz, normalize(uWindGlobal)), -d.y, length(lean), 1.0); }',
    });
    const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    R.setRenderTarget(rt); R.render(s, new THREE.Camera());
    const px = new Float32Array(64 * 64 * 4); R.readRenderTargetPixels(rt, 0, 0, 64, 64, px);
    const xs = []; for (let i = 0; i < 4096; i++) xs.push(px[i * 4]); xs.sort((a, b) => a - b);
    return +((xs[Math.floor(4095 * 0.95)] - xs[Math.floor(4095 * 0.05)]) / C.HANG).toFixed(3);
  };
  const out = { padrao: run([0.6, 0.2]), forte: run([1.8, 0.6]) };
  // o corvo mexe sozinho: o mesmo objeto em dois instantes
  const P = window.__palco, S = await import('/js/build/crow.js');
  const m = new THREE.Mesh(S.crowGeometry({ v: 0 }), S.crowMaterial());
  const shot = t => P.cena(m, { az: 0.9, dist: 1.1, el: 0.2, alvo: [0, 0.2, 0.02], w: 200, h: 200, t }).getContext('2d').getImageData(0, 0, 200, 200).data;
  let diff = 0; const base = shot(1.0);
  for (const t of [2.4, 3.8, 5.2, 6.6]) { const b = shot(t); let n = 0; for (let i = 0; i < b.length; i += 4) if (Math.abs(b[i] - base[i]) > 14) n++; diff = Math.max(diff, n); }
  out.corvoPixels = diff;
  return out;
`;

export default async ({ ctx, base, outDir }) => {
  const res = { errors: [] };
  const open = async (head) => {
    const page = await ctx.newPage();
    page.on('pageerror', e => res.errors.push(e.message));
    page.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
    await page.addInitScript(COUNTER);
    await routeSwap(page, {}, head);
    await joinAsGM(page, base);
    const ev = async (code, ms = 240000) => { const r = await mainEval(page, code, ms); if (!r.ok) throw new Error(r.e); return r.r; };
    await ev(SETUP);
    return { page, ev };
  };
  const A = await open(['build/horrorProps3.js', 'build/castleAssets.js']);   // o ANTES não pode pegar o pack:scarecrow já ligado
  res.antes = await A.ev(MAPA);
  await A.page.screenshot({ path: `${outDir}/jogo_antes_perto.png` });
  await A.page.close();

  const D = await open([]);
  res.ligacao = await D.ev(WIRE);
  res.depois = await D.ev(MAPA);
  await D.page.screenshot({ path: `${outDir}/jogo_depois_perto.png` });

  // peças novas no meio da partida: nenhum programa pode nascer no quadro
  await D.ev(PD);
  res.criacao = await D.ev(`
    const t = window.__t, s = ${JSON.stringify(res.depois.pos)};
    await t.look([s[0] + 6, s[1] + 2.4, s[2] + 7], [s[0] + 1.5, s[1] + 1, s[2]], 2000);
    const luzes = t.lights(), antes = await t.measure();
    window.__pd.mark('novo');
    const at = (dx, dz) => [s[0] + dx, s[1], s[2] + dz];
    const mk = (primitive, params, pos) => t.createEntity('prop', { name: 'QA ' + primitive, primitive, params, position: pos, collider: 'none' });
    const um = mk('pack:scarecrow', { seed: 2, crows: 3 }, at(2.2, 0.4));
    await t.st.createEntities([um]);
    await t.wait(5000);
    const com1 = await t.measure();
    await t.st.createEntities([mk('pack:scarecrow', { kind: 'kakashi', seed: 1 }, at(4, 0)), mk('pack:scarecrow', { kind: 'fazenda', seed: 3 }, at(-2.4, 0.6)), mk('pack:h3-crow', { v: 1 }, at(1.2, 2)), mk('pack:h3-tuft', { k: 'weed', v: 2 }, at(3, 1.4))]);
    await t.wait(8000);
    const rep = window.__pd.report('novo');
    return { luzesAntes: luzes, luzesDepois: t.lights(), desenhosSemNada: antes.desenhos, desenhosCom1: com1.desenhos, triSemNada: antes.triangulos, triCom1: com1.triangulos,
      programas: { antes: rep.before, depois: rep.after, porCaminho: rep.byVia, render: rep.fresh.filter(f => f.via === 'RENDER').map(f => ({ name: f.name, users: f.users })) } };`);
  await D.page.screenshot({ path: `${outDir}/jogo_dia.png` });
  const s = res.depois.pos;
  await D.ev(`await window.__t.look([${s[0] + 1.2}, ${s[1] + 1.9}, ${s[2] + 3.4}], [${s[0] + 0.6}, ${s[1] + 1.4}, ${s[2]}], 2000); return 1;`);
  await D.page.screenshot({ path: `${outDir}/jogo_dia_perto.png` });
  await D.ev(`await window.__t.st.updateScene(window.__t.st.viewSceneId, { 'environment.timeOfDay': 0 }); await window.__t.wait(5000); return 1;`);
  await D.page.screenshot({ path: `${outDir}/jogo_noite_perto.png` });
  await D.ev(`await window.__t.look([${s[0] + 7}, ${s[1] + 3}, ${s[2] + 10}], [${s[0]}, ${s[1] + 1.2}, ${s[2]}], 2500); return 1;`);
  await D.page.screenshot({ path: `${outDir}/jogo_noite_longe.png` });
  // de frente para o espantalho criado no meio da partida (ele olha para +z): o rosto à noite
  await D.ev(`await window.__t.look([${s[0] + 2.2}, ${s[1] + 1.75}, ${s[2] + 3}], [${s[0] + 2.2}, ${s[1] + 1.55}, ${s[2] + 0.4}], 2500); return 1;`);
  await D.page.screenshot({ path: `${outDir}/jogo_noite_frente.png` });
  await D.ev(PALCO + 'return 1;');
  res.barra = await D.ev(BARRA);
  await D.page.close();

  res.errors = res.errors.slice(0, 10);
  res.pass = !res.errors.length && !res.criacao.programas.render.length && res.criacao.luzesAntes === res.criacao.luzesDepois
    && res.barra.padrao >= 0.25 && res.barra.padrao <= 0.45 && res.barra.corvoPixels > 20;
  return res;
};
