// V9 (4.3, P3): aceite em jogo das plantações. ANTES (castleAssets.js e assetsAsia.js do último commit) × DEPOIS, com os MESMOS
// critérios (o ANTES tem que reprovar):
//   fase 'cena'  — mesa vazia: criar o 1º campo no meio da partida sem compilar shader no quadro; campo salvo antigo
//                  {w:10,d:8,kind:'corn'} no mesmo lugar e tamanho; desenhos e triângulos por campo (dentro, borda, 40 m);
//                  redistribuição no maior campo; arrozal, meda e espantalho ligados; vento em fase com a grama e pisoteio (GPU).
//   fase 'vila'  — vila medieval pequena (semente 7), com relevo: campo move/gira e acompanha o chão; token entra no campo e
//                  liga o pisoteio; fotos de dia e de noite; quadros por segundo dentro de um milharal.
// Uso: GPU=1 node run.mjs http://localhost:3731 tests/y9_f4_culturas.mjs out/y9_f4_culturas   (FASE=cena|vila, ANTES=0 pula o antes)
import { mainEval, joinAsGM } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

const OLD = ['build/castleAssets.js', 'build/assetsAsia.js'];

const SETUP = `
  const app = window.vtt, st = app.store, sc = app.scenes, info = app.engine.renderer.info, wait = ms => new Promise(r => setTimeout(r, ms));
  const THREE = await import('three');
  const { createEntity } = await import('/js/shared/entities.js');
  const F = await import('/js/build/crops/field.js'), N = await import('/js/engine/nature.js');
  const frames = async n => { for (let i = 0; i < n; i++) await new Promise(r => requestAnimationFrame(r)); };
  const settle = async () => { let last = -1, still = 0; for (let i = 0; i < 90 && still < 4; i++) { await wait(700); const n = info.programs.length + sc.views.size; still = n === last ? still + 1 : 0; last = n; } };
  const until = async (fn, ms = 20000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await wait(100); } return false; };
  const look = async (p, t, ms = 700) => { app.cameras.setMode('orbit'); app.engine.camera.position.set(...p); app.cameras.controls.target.set(...t); app.cameras.controls.update(); await wait(ms); await frames(10); };
  const mk = (primitive, params, position, extra = {}) => createEntity('prop', { name: 'QA ' + primitive, primitive, params, position, collider: 'none', ...extra });
  const add = async list => { const r = await st.createEntities(list), ids = r?.ids || list.map(e => e.id); if (!await until(() => ids.every(id => sc.views.get(id)?.content))) throw new Error('entidade não apareceu: ' + JSON.stringify(r).slice(0, 200)); return ids.map(id => sc.views.get(id)); };
  /** Malhas do campo (o que o quadro principal desenha): desenhos e triângulos. */
  const custo = v => {
    let draws = 0, tris = 0, inst = 0; const lv = [];
    v.content.traverse(o => {
      if (!o.isMesh || !o.visible) return;
      const g = o.geometry, total = g.index ? g.index.count : g.attributes.position.count;
      const n = Math.max(0, Math.min(total - g.drawRange.start, g.drawRange.count)) / 3;
      if (o.isInstancedMesh) { inst++; lv.push(o.name.split('-')[1] + ':' + o.count); if (o.count) { draws++; tris += n * o.count; } } else { draws++; tris += n; }
    });
    return { desenhos: draws, triangulos: Math.round(tris), instanciadas: inst, niveis: lv.join(' ') };
  };
  const caixa = v => { v.root.updateMatrixWorld(true); const b = new THREE.Box3(); v.content.traverse(o => { if (o.isMesh && !o.isInstancedMesh) { o.geometry.computeBoundingBox(); b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); } }); return b; };
  const luzes = () => { let n = 0; app.engine.scene.traverse(o => { if (o.isLight) n++; }); return n; };
  window.__t = { app, st, sc, info, wait, frames, settle, until, look, mk, add, custo, caixa, luzes, createEntity, F, N, THREE };
  // a mesa de teste é só deste arquivo: começa vazia (a rodada anterior deixa entidades no servidor)
  if (sc.views.size) { await st.deleteEntities([...sc.views.keys()]); await until(() => !sc.views.size); }
  await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
  return 1;
`;

const CENA = `
  const t = window.__t, out = {};
  await t.look([9, 6, 12], [0, 0, 0]);
  await t.settle();
  const L0 = t.luzes();
  window.__pd.mark('campo');
  // campo salvo "antigo": só w, d e kind (sem seed, look, stage)
  const [v] = await t.add([t.mk('pack:crop-field', { w: 10, d: 8, kind: 'corn' }, [2, 0, -3])]);
  await t.wait(3500);
  const rep = window.__pd.report('campo');
  out.programas = { antes: rep.before, depois: rep.after, porCaminho: rep.byVia, render: rep.fresh.filter(f => f.via === 'RENDER').map(f => f.name) };
  out.luzes = [L0, t.luzes()];
  const b = t.caixa(v), s = b.getSize(new t.THREE.Vector3()), c = b.getCenter(new t.THREE.Vector3());
  const tudo = new t.THREE.Box3().setFromObject(v.content).getSize(new t.THREE.Vector3());
  out.antigo = { largura: +s.x.toFixed(2), fundo: +s.z.toFixed(2), centro: [+c.x.toFixed(2), +c.z.toFixed(2)], caixaTotal: [+tudo.x.toFixed(2), +tudo.y.toFixed(2), +tudo.z.toFixed(2)] };
  await t.st.deleteEntities([v.e.id]); await t.wait(400);

  // custo por campo 20x14 em cada cultura
  out.campos = {};
  for (const kind of ['corn', 'wheat', 'cabbage', 'pumpkin', 'carrot']) {
    const [f] = await t.add([t.mk('pack:crop-field', { w: 20, d: 14, kind }, [0, 0, 0])]);
    const r = {};
    for (const [n, p] of [['dentro', [0, 1.7, 0.2]], ['borda', [0, 1.7, 7.6]], ['m40', [0, 6, 46.5]]]) { await t.look(p, [0, 0.8, p[2] > 1 ? 0 : -5], 400); r[n] = t.custo(f); }
    out.campos[kind] = r;
    await t.st.deleteEntities([f.e.id]); await t.wait(300);
  }
  // tempo da redistribuição no maior campo (24x24, 5 mil plantas): andando (passos de ~1,6 m, o critério) e aos saltos (só informa)
  const [big] = await t.add([t.mk('pack:crop-field', { w: 24, d: 24, kind: 'carrot' }, [0, 0, 0])]);
  await t.frames(20);
  t.app.cameras.setMode('orbit');
  const passeio = async (n, pos) => {
    t.F.cropStats.redist.length = 0;
    for (let i = 0; i < n; i++) { const [x, y, z] = pos(i); t.app.engine.camera.position.set(x, y, z); t.app.cameras.controls.target.set(x, 0, z - 6); t.app.cameras.controls.update(); await t.frames(2); }
    const l = t.F.cropStats.redist.slice().sort((a, b) => a - b);
    return { amostras: l.length, p50: +(l[l.length >> 1] || 0).toFixed(3), p95: +(l[Math.floor(l.length * 0.95)] || 0).toFixed(3), max: +(l[l.length - 1] || 0).toFixed(3) };
  };
  // vai e volta em faixas: cada quadro a câmera anda 1,6 m
  const andando = await passeio(240, i => { const lin = Math.floor(i / 18), k = i % 18; return [-13.6 + 1.6 * (lin % 2 ? 17 - k : k), 3, -8 + 1.6 * lin]; });
  const saltos = await passeio(120, i => { const a = i * 0.21, r = 6 + (i % 7) * 1.8; return [Math.cos(a) * r, 3 + (i % 3), Math.sin(a) * r]; });
  out.redistribuicao = { plantas: big.content.children.filter(m => m.isInstancedMesh)[2]?.instanceMatrix.count || 0, andando, saltos };
  await t.st.deleteEntities([big.e.id]); await t.wait(300);

  // arrozal, meda, espantalho e corvos ligados
  const list = [t.mk('pack:rice-paddy', { w: 8, d: 6 }, [-7, 0.01, 0]), t.mk('pack:haystack', {}, [2, 0, 0]), t.mk('pack:scarecrow', {}, [4.6, 0, 0]), t.mk('pack:crows', { n: 4 }, [7, 2.2, 0])];
  window.__pd.mark('pecas');
  const vs = await t.add(list);
  await t.wait(3500);
  const rp = window.__pd.report('pecas');
  out.programasPecas = { antes: rp.before, depois: rp.after, render: rp.fresh.filter(f => f.via === 'RENDER').map(f => f.name) };
  const nomes = ['arroz', 'meda', 'espantalho', 'corvos'];
  out.pecas = {};
  await t.look([-7, 1.7, 0.2], [-7, 0, -2]);
  vs.forEach((w, i) => {
    const mats = new Set(); let meshes = 0, sway = false;
    w.content.traverse(o => { if (o.isMesh) { meshes++; mats.add(o.material.customProgramCacheKey?.() || o.material.type); if (o.geometry.attributes.aSway) sway = true; } });
    const bx = new t.THREE.Box3().setFromObject(w.content).getSize(new t.THREE.Vector3());
    out.pecas[nomes[i]] = { ...t.custo(w), malhas: meshes, materiais: [...mats], balanco: sway, caixa: [+bx.x.toFixed(2), +bx.y.toFixed(2), +bx.z.toFixed(2)] };
  });
  await t.look([0, 3.2, 7.5], [-1, 0.5, 0], 1200);
  return out;
`;

/** Fase do vento (grama × milho no mesmo ponto) e pisoteio, medidos na GPU com o GLSL do próprio jogo. */
const GPU_PROVAS = `
  const t = window.__t, THREE = t.THREE, W = await import('/js/engine/wind.js'), AT = await import('/js/build/crops/atlas.js'), PL = await import('/js/build/crops/plants.js');
  const R = new THREE.WebGLRenderer(), rt = new THREE.WebGLRenderTarget(64, 64, { type: THREE.FloatType });
  const lean = (k) => {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uWindGlobal: { value: new THREE.Vector2(0.6, 0.2) }, uWindGust: { value: 0.5 }, uWindZones: W.WIND_U.uWindZones, uWindZoneDirs: W.WIND_U.uWindZoneDirs, uWindZoneCount: { value: 0 }, uWindTurb: { value: 0 } },
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: W.WIND_GLSL.replace('uniform float uWindTime;', 'float uWindTime;') + W.WAVE_GLSL + W.SWAY_GLSL +
        'void main(){ uWindTime = (floor(gl_FragCoord.x) + floor(gl_FragCoord.y) * 64.0) * 0.05; vec2 l = vttLean(vec2(3.1, 4.2), 0.37, ' + W.SWAY[k][0].toFixed(3) + ', ' + W.SWAY[k][1].toFixed(3) + '); gl_FragColor = vec4(dot(l, normalize(uWindGlobal)), 0.0, 0.0, 1.0); }',
    });
    const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat));
    R.setRenderTarget(rt); R.render(s, new THREE.Camera());
    const px = new Float32Array(64 * 64 * 4); R.readRenderTargetPixels(rt, 0, 0, 64, 64, px);
    return Array.from({ length: 4096 }, (_, i) => px[i * 4]);
  };
  const corr = (a, b) => { const m = x => x.reduce((s, v) => s + v, 0) / x.length, ma = m(a), mb = m(b); let n = 0, da = 0, db = 0; for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; } return n / Math.sqrt(da * db); };
  const out = { milhoXgrama: +corr(lean('corn'), lean('grass')).toFixed(3) };
  // pisoteio: a mesma planta com e sem um token ao lado (câmera de cima, sem vento) — quanto o centro das folhas anda
  R.setRenderTarget(null); R.setSize(240, 240, false);
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#ffffff', '#888888', 2.5));
  const im = new THREE.InstancedMesh(PL.plantGeometry('cabbage', 0), AT.cropMat(), 1);
  im.setMatrixAt(0, new THREE.Matrix4()); im.setColorAt(0, new THREE.Color(1, 1, 1)); sc.add(im);
  const cam = new THREE.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 10); cam.position.set(0, 5, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  const centro = () => { R.render(sc, cam); const c = document.createElement('canvas'); c.width = c.height = 240; const g = c.getContext('2d'); g.drawImage(R.domElement, 0, 0); const d = g.getImageData(0, 0, 240, 240).data; let x = 0, n = 0; for (let y = 0; y < 240; y++) for (let i = 0; i < 240; i++) { const p = (y * 240 + i) * 4; if (d[p] + d[p + 1] + d[p + 2] > 30) { x += i; n++; } } return x / Math.max(1, n); };
  const wz = W.WIND_U.uWindGlobal.value.clone(), tr = t.N.GRASS_SHARED.uTramplePositions.value, nT = t.N.GRASS_SHARED.uTrampleCount.value, old = tr[0].clone();
  W.WIND_U.uWindGlobal.value.set(0, 0);
  // o token fica a -X: as folhas vão para +X (o centro da planta vista de cima anda)
  out.pisoteioAfastaCm = {};
  for (const kind of ['cabbage', 'corn', 'wheat']) {
    im.geometry = PL.plantGeometry(kind, 0);
    t.N.GRASS_SHARED.uTrampleCount.value = 0; const a = centro();
    tr[0].set(-0.25, 0, 0.35, 1); t.N.GRASS_SHARED.uTrampleCount.value = 1; const b = centro();
    tr[0].copy(old);
    out.pisoteioAfastaCm[kind] = +((b - a) / 240 * 300).toFixed(1);
  }
  t.N.GRASS_SHARED.uTrampleCount.value = nT; W.WIND_U.uWindGlobal.value.copy(wz);
  R.dispose();
  return out;
`;

const VILA = `
  const t = window.__t, out = {};
  const { generateMap } = await import('/js/engine/generators.js');
  const m = generateMap('village', { size: 'small', seed: 7 });
  for (let i = 0; i < m.entities.length; i += 400) await t.st.createEntities(m.entities.slice(i, i + 400)).catch(() => 0);
  await t.st.updateScene(t.st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0, 'environment.timeOfDay': 13 });
  await t.settle();
  let views = [...t.sc.views.values()], campos = views.filter(v => v.e?.primitive === 'pack:crop-field');
  const doMapa = campos.length;
  if (!doMapa) campos = await t.add([t.mk('pack:crop-field', { w: 12, d: 9, kind: 'corn' }, [3, 0, 3])]);
  const terreno = () => t.sc.viewsOf('terrain')[0];
  out.vila = { campos: campos.length, doMapa, tipos: campos.map(v => v.e.params.kind + ' ' + v.e.params.w + 'x' + v.e.params.d), espantalhos: views.filter(v => v.e?.primitive === 'pack:scarecrow').length };
  if (!campos.length) return out;
  const f = campos[0], p = f.e.position;
  await t.look([p[0] + 7, p[1] + 5, p[2] + 10], [p[0], p[1] + 0.5, p[2]], 1500);
  // o solo acompanha o relevo: borda 10 cm abaixo do chão em todo o contorno
  const relevo = () => {
    const soil = f.content.children.find(o => o.name === 'cultura-solo'); if (!soil) return null;
    soil.updateWorldMatrix(true, false);
    const pos = soil.geometry.attributes.position, q = new t.THREE.Vector3(), w = f.e.params.w / 2, d = f.e.params.d / 2;
    let pior = 0, n = 0, amp = [1e9, -1e9];
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      if (Math.abs(Math.abs(x) - w) > 1e-3 && Math.abs(Math.abs(z) - d) > 1e-3) continue;
      q.fromBufferAttribute(pos, i).applyMatrix4(soil.matrixWorld);
      const h = terreno().surfaceHeightAt(q.x, q.z); if (h === null) continue;
      pior = Math.max(pior, Math.abs(q.y - (h - 0.1))); n++; amp = [Math.min(amp[0], h), Math.max(amp[1], h)];
    }
    return { piorErroBorda: +pior.toFixed(3), vertices: n, desnivel: +(amp[1] - amp[0]).toFixed(2) };
  };
  out.relevo = relevo();
  // mover e girar: o campo se refaz no lugar novo
  const antes = t.F.cropStats.rebuilt;
  await t.st.updateEntity(f.e.id, { position: [p[0] + 3, p[1], p[2] + 2], rotation: [0, f.e.rotation[1] + 0.7, 0] });
  await t.wait(1500);
  out.mover = { refeito: t.F.cropStats.rebuilt - antes, relevo: relevo(), caixa: (() => { const c = t.caixa(f).getCenter(new t.THREE.Vector3()); return [+(c.x - p[0]).toFixed(2), +(c.z - p[2]).toFixed(2)]; })() };
  await t.st.updateEntity(f.e.id, { position: p, rotation: f.e.rotation });
  await t.wait(1500);
  // token atravessando o campo: o pisoteio da grama liga e é o mesmo que as plantas leem
  // o motor só pisoteia com os 10 primeiros tokens visíveis (nature.js): tira os NPCs da vila antes de entrar com o nosso
  const npcs = [...t.sc.views.values()].filter(v => v.e?.kind === 'token').map(v => v.e.id);
  out.pisoteioNpcs = npcs.length;
  if (npcs.length) { await t.st.deleteEntities(npcs); await t.wait(2500); }
  const antesTr = t.N.GRASS_SHARED.uTrampleCount.value;
  const tok = t.createEntity('token', { name: 'QA andarilho', position: [p[0], p[1], p[2]] });
  const rt = await t.st.createEntities([tok]); await t.wait(2500);
  const tr = t.N.GRASS_SHARED.uTramplePositions.value.slice(0, t.N.GRASS_SHARED.uTrampleCount.value);
  out.pisoteio = { antes: antesTr, depois: t.N.GRASS_SHARED.uTrampleCount.value, noCampo: tr.some(v => Math.hypot(v.x - p[0], v.y - p[2]) < 0.6) };
  const id = rt?.ids?.[0] || tok.id;
  await t.st.updateEntity(id, { position: [p[0] + 2.5, p[1], p[2] + 1.5] });
  await t.wait(2500);
  const w = t.sc.views.get(id); w?.root.traverse(o => { if (o !== w.root) o.visible = false; });   // o pisoteio lê o token; o desenho dele some para as plantas aparecerem
  await t.look([p[0] + 2.5, p[1] + 4.2, p[2] + 2.6], [p[0] + 2.5, p[1] + 0.3, p[2] + 1.5], 1500);
  out.pos = p; out.token = id;
  return out;
`;

export default async ({ ctx, base, outDir }) => {
  const res = { errors: [] };
  const fases = process.env.FASE ? [process.env.FASE] : ['cena', 'vila'];
  const open = async head => {
    const page = await ctx.newPage();
    page.on('pageerror', e => res.errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) res.errors.push(m.text().slice(0, 300)); });
    page.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
    await routeSwap(page, {}, head);
    await joinAsGM(page, base);
    const ev = async (code, ms = 240000) => { const r = await mainEval(page, code, ms); if (!r.ok) throw new Error(r.e); return r.r; };
    await ev(SETUP);
    return { page, ev };
  };
  const roda = async (nome, head) => {
    const out = {};
    if (fases.includes('cena')) {
      const A = await open(head);
      await A.ev(PD);
      out.cena = await A.ev(CENA);
      await A.page.screenshot({ path: `${outDir}/${nome}_pecas.png` });
      if (!head.length) out.gpu = await A.ev(GPU_PROVAS);
      await A.page.close();
    }
    if (fases.includes('vila')) {
      const B = await open(head);
      out.vila = await B.ev(VILA);
      const p = out.vila.pos;
      if (p) {
        await B.page.screenshot({ path: `${outDir}/${nome}_token.png` });
        await B.ev(`const t = window.__t; await t.st.deleteEntities(['${out.vila.token}']); await t.wait(3500); return 1;`);
        await B.page.screenshot({ path: `${outDir}/${nome}_sem_token.png` });
        await B.ev(`const t = window.__t; await t.look([${p[0] + 7}, ${p[1] + 4.5}, ${p[2] + 10}], [${p[0]}, ${p[1] + 0.4}, ${p[2]}], 1500); return 1;`);
        await B.page.screenshot({ path: `${outDir}/${nome}_vila_dia.png` });
        await B.ev(`const t = window.__t; await t.look([${p[0] + 0.3}, ${p[1] + 1.7}, ${p[2] + 3}], [${p[0]}, ${p[1] + 0.8}, ${p[2] - 2}], 1500); return 1;`);
        await B.page.screenshot({ path: `${outDir}/${nome}_vila_dentro.png` });
        out.vila.quadros3s = await B.ev(`const t = window.__t; let n = 0, on = true; const f = () => { if (on) { n++; requestAnimationFrame(f); } }; requestAnimationFrame(f); await t.wait(3000); on = false; return n;`);
        await B.ev(`const t = window.__t; await t.st.updateScene(t.st.viewSceneId, { 'environment.timeOfDay': 0 }); await t.look([${p[0] + 6}, ${p[1] + 3.5}, ${p[2] + 9}], [${p[0]}, ${p[1] + 0.4}, ${p[2]}], 5000); return 1;`);
        await B.page.screenshot({ path: `${outDir}/${nome}_vila_noite.png` });
      }
      await B.page.close();
    }
    // critérios (os mesmos nos dois lados)
    const c = out.cena, v = out.vila, ok = {};
    if (c) {
      ok.zeroProgramasNoQuadro = !c.programas.render.length && !c.programasPecas.render.length;
      ok.mesmasLuzes = c.luzes[0] === c.luzes[1];
      ok.antigoMesmoTamanho = Math.abs(c.antigo.caixaTotal[0] - 10) < 0.1 && Math.abs(c.antigo.caixaTotal[2] - 8) < 0.1 && Math.abs(c.antigo.largura - 10) < 0.05 && Math.abs(c.antigo.fundo - 8) < 0.05 && Math.hypot(c.antigo.centro[0] - 2, c.antigo.centro[1] + 3) < 0.05;
      const list = Object.values(c.campos);
      ok.plantasInstanciadas = list.every(r => r.dentro.instanciadas >= 1);   // conta só os níveis com plantas
      ok.tetoDentro = list.every(r => r.dentro.instanciadas && r.dentro.triangulos <= 230000);
      ok.tetoBorda = list.every(r => r.borda.instanciadas && r.borda.triangulos <= 155000);
      ok.teto40m = list.every(r => r.m40.instanciadas && r.m40.triangulos <= 32000);
      ok.desenhos = list.every(r => r.dentro.instanciadas && r.dentro.desenhos <= 4 && r.borda.desenhos <= 4 && r.m40.desenhos <= 2);
      ok.redistribuicao = c.redistribuicao.andando.amostras > 50 && c.redistribuicao.andando.p95 <= 0.3 + 1e-6;   // relógio do navegador: passos de 0,1 ms
      ok.pecasLigadas = c.pecas.arroz.instanciadas >= 1 && c.pecas.espantalho.materiais[0] === 'vtt-scare-1' && c.pecas.corvos.materiais[0] === 'vtt-scare-1' && c.pecas.meda.materiais[0] === 'vtt-crop-1';
    }
    if (out.gpu) { ok.ventoEmFase = out.gpu.milhoXgrama >= 0.9; ok.tokenAfasta = Object.values(out.gpu.pisoteioAfastaCm).every(cm => cm >= 3); }
    if (v) {
      ok.vilaTemCampo = v.vila.campos > 0;
      ok.bordaNoChao = !!v.relevo && v.relevo.piorErroBorda < 0.02;
      ok.moverRefaz = !!v.mover?.relevo && v.mover.refeito > 0 && v.mover.relevo.piorErroBorda < 0.02;
      ok.pisoteioComTerreno = !!v.pisoteio && v.pisoteio.noCampo;
    }
    out.ok = ok;
    out.pass = Object.values(ok).every(Boolean);
    return out;
  };
  if (process.env.ANTES !== '0') { try { res.antes = await roda('antes', OLD); } catch (e) { res.antes = { erro: String(e).slice(0, 300), pass: false }; } res.errors.length = 0; }
  res.depois = await roda('depois', []);
  res.errors = res.errors.slice(0, 10);
  res.pass = !res.errors.length && res.depois.pass && (!res.antes || !res.antes.pass);
  return res;
};
