// V9 (4.3, P4): folhas do espantalho, do corvo e do mato de terror, num palco próprio (renderizador à parte, sem mapa).
// ANTES = primitivas do último commit (routeSwap de horrorProps3.js; o pack:scarecrow antigo é o registrado no castelo).
// DEPOIS = build/scarecrow.js, build/crow.js e as primitivas novas. Também mede triângulos, desenhos e o balanço da barra.
// Uso: GPU=1 node run.mjs http://localhost:3721 tests/y9_f4_espantalho_folha.mjs out/y9_f4_espantalho
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { mainEval } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

/** Palco (mundo principal): window.__palco.cena(objeto, { az, el, dist, alvo, noite, w, h }) → canvas; folha(nome, celulas, colunas). */
export const PALCO = `
  const THREE = await import('three');
  const { WIND_U } = await import('/js/engine/wind.js');
  const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.0; R.setPixelRatio(1);
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#77724a', roughness: 1 }));
  chao.receiveShadow = true;
  const dia = () => {
    const s = new THREE.Scene(); s.background = new THREE.Color('#9fb4c8');
    s.add(new THREE.HemisphereLight('#cfe0ff', '#6a5838', 1.25));
    const sun = new THREE.DirectionalLight('#fff0d8', 2.6); sun.position.set(-3, 6, 4.5);
    const rim = new THREE.DirectionalLight('#dfe8ff', 0.9); rim.position.set(4, 3, -5);
    s.add(sun, rim); return { s, sun };
  };
  const noite = () => {
    const s = new THREE.Scene(); s.background = new THREE.Color('#0d1328'); s.fog = new THREE.Fog('#0d1328', 14, 46);
    s.add(new THREE.HemisphereLight('#3c4c7a', '#141018', 0.75));
    const sun = new THREE.DirectionalLight('#a8c0ff', 1.6); sun.position.set(3.5, 6, 2.2);
    const rim = new THREE.DirectionalLight('#7088d0', 1.1); rim.position.set(-3, 3, -5);
    s.add(sun, rim);
    const lua = new THREE.Mesh(new THREE.CircleGeometry(1.5, 32), new THREE.MeshBasicMaterial({ color: '#e8eefc', fog: false })); lua.position.set(-5, 5.2, -24); s.add(lua);
    return { s, sun };
  };
  window.__palco = {
    THREE, R,
    cena(obj, { az = 0, el = 0.09, dist = 5.4, alvo = [0, 1.18, 0], night = false, w = 420, h = 520, fov = 30, t = 3.1, wind = [0.6, 0.2] } = {}) {
      const { s, sun } = night ? noite() : dia();
      if (night === 'frente') sun.position.set(-1.5, 4.5, 5);   // luar batendo no rosto
      sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 20 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02;
      const c = chao.clone(); s.add(c, obj);
      WIND_U.uWindGlobal.value.set(wind[0], wind[1]); WIND_U.uWindGust.value = 0.5; WIND_U.uWindTime.value = t;
      const cam = new THREE.PerspectiveCamera(fov, w / h, 0.05, 200);
      cam.position.set(alvo[0] + Math.sin(az) * Math.cos(el) * dist, alvo[1] + Math.sin(el) * dist, alvo[2] + Math.cos(az) * Math.cos(el) * dist);
      cam.lookAt(alvo[0], alvo[1], alvo[2]);
      R.setSize(w, h, false); R.render(s, cam);
      const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d').drawImage(R.domElement, 0, 0);
      s.remove(obj);
      sun.shadow.dispose();   // cada foto cria o próprio mapa de sombra: sem liberar, a placa enche
      return out;
    },
    folha(cells, cols) {
      const cw = cells[0].img.width, ch = cells[0].img.height, c = document.createElement('canvas');
      c.width = cols * cw; c.height = Math.ceil(cells.length / cols) * ch;
      const g = c.getContext('2d'); g.fillStyle = '#20242a'; g.fillRect(0, 0, c.width, c.height);
      cells.forEach((cell, i) => {
        const x = (i % cols) * cw, y = (i / cols | 0) * ch;
        g.drawImage(cell.img, x, y);
        g.font = '15px sans-serif'; g.fillStyle = 'rgba(0,0,0,0.62)'; g.fillRect(x + 4, y + 4, g.measureText(cell.label).width + 10, 22);
        g.fillStyle = '#fff'; g.fillText(cell.label, x + 9, y + 20);
        g.strokeStyle = '#111'; g.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
      });
      return c.toDataURL('image/png');
    },
    tris(o) { let n = 0, meshes = 0; o.traverse(m => { if (m.isMesh) { meshes++; n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } }); return { tris: n, meshes }; },
  };
`;

const ANTES = `
  const P = window.__palco, out = { sheets: {}, num: {} };
  await import('/js/build/castleAssets.js'); await import('/js/build/horrorProps3.js');
  const { buildPrimitive } = await import('/js/engine/primitives.js');
  const make = (id, p) => buildPrimitive(id, p, { entity: { id: 'folha' } }).object;
  const sc = make('pack:scarecrow', {});
  out.num.scarecrow = P.tris(sc);
  const cells = [];
  for (const [az, n] of [[0, 'frente'], [Math.PI / 2, 'lado'], [Math.PI, 'costas'], [-Math.PI / 2, 'outro lado']]) cells.push({ label: 'ANTES ' + n, img: P.cena(sc, { az }) });
  cells.push({ label: 'ANTES perto', img: P.cena(sc, { az: 0.35, dist: 2.4, alvo: [0, 1.65, 0] }) });
  cells.push({ label: 'ANTES longe (18 m)', img: P.cena(sc, { az: 0.35, dist: 18, el: 0.22 }) });
  cells.push({ label: 'ANTES noite', img: P.cena(sc, { az: 0.35, night: true }) });
  cells.push({ label: 'ANTES noite perto', img: P.cena(sc, { az: 0.2, dist: 2.8, alvo: [0, 1.6, 0], night: true }) });
  out.sheets.antes_espantalho = P.folha(cells, 4);
  const low = [];
  for (const fly of [0, 1]) for (const az of [0.6, Math.PI / 2, Math.PI + 0.5]) { const o = make('pack:h3-crow', { v: 0, fly }); o.position.y = fly ? 0.25 : 0; out.num[fly ? 'crowfly' : 'crow'] = P.tris(o); low.push({ label: 'ANTES corvo ' + (fly ? 'voando' : 'pousado'), img: P.cena(o, { az, dist: 1.5, el: 0.35, alvo: [0, 0.18, 0], w: 420, h: 320 }) }); }
  for (const k of ['tuft', 'weed', 'sapling', 'shrub']) {
    const o = make('pack:h3-tuft', { k, v: 1 }), H = { tuft: 0.8, weed: 1.4, sapling: 2.4, shrub: 1.1 }[k];
    out.num[k] = P.tris(o);
    low.push({ label: 'ANTES ' + k, img: P.cena(o, { az: 0.6, el: 0.22, dist: H * 2.3, alvo: [0, H * 0.42, 0], w: 420, h: 320 }) });
  }
  out.sheets.antes_corvo_mato = P.folha(low, 3);
  return out;
`;

const DEPOIS = `
  // THREE já vem do PALCO (mesmo escopo): declarar de novo é SyntaxError calado, e o teste fica esperando até estourar
  const P = window.__palco, out = { sheets: {}, num: {} };
  window.__num = out.num;   // o corvo e o mato são medidos dentro das folhas
  await import('/js/build/horrorProps3.js');
  const { buildPrimitive } = await import('/js/engine/primitives.js');
  const S = await import('/js/build/scarecrow.js'), C = await import('/js/build/crow.js');
  const make = (kind, seed, extra = {}) => S.buildScarecrow({ kind, seed, ...extra }, {}).object;
  const VIEWS = [[0, 'frente'], [Math.PI / 2, 'lado'], [Math.PI, 'costas'], [-Math.PI / 2, 'outro lado']];
  const seeds = [0, 1, 2, 3, 6, 9];
  const F = window.__folhas = {};
  F.terror_4lados = () => { const cells = [];
  for (const s of seeds) for (const [az, n] of VIEWS) cells.push({ label: 'terror semente ' + s + ' ' + n, img: P.cena(make('terror', s), { az }) });
  return P.folha(cells, 4); };
  F.terror_cabeca = () => { const cells = seeds.map(s => ({ label: 'cabeça, semente ' + s, img: P.cena(make('terror', s), { az: 0.12, dist: 2.2, el: 0.02, alvo: [0, 1.72, 0], w: 420, h: 420 }) }));
  return P.folha(cells, 3); };
  F.terror_noite_longe = () => { const cells = [];
  for (const s of [0, 2, 9]) {
    cells.push({ label: 'noite, semente ' + s, img: P.cena(make('terror', s), { az: 0.35, night: true }) });
    cells.push({ label: 'noite perto ' + s, img: P.cena(make('terror', s), { az: -0.15, dist: 2.8, alvo: [0, 1.6, 0], night: true }) });
    cells.push({ label: 'noite de baixo ' + s, img: P.cena(make('terror', s), { az: 0.55, el: -0.14, dist: 3.6, alvo: [0, 1.45, 0], night: true }) });
    cells.push({ label: 'luar de frente ' + s, img: P.cena(make('terror', s), { az: 0.1, dist: 2.6, alvo: [0, 1.62, 0], night: 'frente' }) });
    cells.push({ label: 'longe 18 m ' + s, img: P.cena(make('terror', s), { az: 0.35, dist: 18, el: 0.22 }) });
  }
  return P.folha(cells, 5); };
  for (const kind of ['kakashi', 'fazenda']) F[kind] = () => {
    const cells = [];
    for (const s of [0, 1, 2]) {
      for (const [az, n] of VIEWS) cells.push({ label: kind + ' ' + s + ' ' + n, img: P.cena(make(kind, s), { az }) });
    }
    cells.push({ label: kind + ' perto', img: P.cena(make(kind, 0), { az: 0.15, dist: 2.2, alvo: [0, 1.72, 0] }) });
    cells.push({ label: kind + ' perto 3/4', img: P.cena(make(kind, 1), { az: 0.6, dist: 3, alvo: [0, 1.5, 0] }) });
    cells.push({ label: kind + ' longe', img: P.cena(make(kind, 1), { az: 0.35, dist: 18, el: 0.22 }) });
    cells.push({ label: kind + ' noite', img: P.cena(make(kind, 1), { az: 0.35, night: true }) });
    return P.folha(cells, 4);
  };
  // corvo e mato
  const mk = (id, p, live = true) => buildPrimitive(id, p, live ? { entity: { id: 'folha' } } : {}).object;
  F.corvo_mato = () => { const low = [];
  for (const fly of [0, 1]) for (const az of [0.6, Math.PI / 2, Math.PI + 0.5]) { const o = mk('pack:h3-crow', { v: 0, fly }); o.position.y = fly ? 0.25 : 0; out.num[fly ? 'crowfly' : 'crow'] = P.tris(o); low.push({ label: 'corvo ' + (fly ? 'voando' : 'pousado'), img: P.cena(o, { az, dist: fly ? 2.3 : 1.5, el: fly ? 0.55 : 0.35, alvo: [0, fly ? 0.42 : 0.18, 0], w: 420, h: 320 }) }); }
  for (const k of ['tuft', 'weed', 'sapling', 'shrub']) {
    const o = mk('pack:h3-tuft', { k, v: 1 }), H = { tuft: 0.8, weed: 1.4, sapling: 2.4, shrub: 1.1 }[k];
    out.num[k] = P.tris(o);
    low.push({ label: k, img: P.cena(o, { az: 0.6, el: 0.22, dist: H * 2.3, alvo: [0, H * 0.42, 0], w: 420, h: 320 }) });
  }
  return P.folha(low, 3); };
  F.mato_variantes = () => { const cells = [];
  for (const k of ['tuft', 'weed', 'sapling', 'shrub']) for (const v of [0, 2, 3]) {
    const H = { tuft: 0.8, weed: 1.4, sapling: 2.4, shrub: 1.1 }[k];
    cells.push({ label: k + ' v' + v, img: P.cena(mk('pack:h3-tuft', { k, v }), { az: v, el: 0.3, dist: H * 2.2, alvo: [0, H * 0.42, 0], w: 420, h: 340 }) });
  }
  return P.folha(cells, 3); };
  // corvo: a cabeça vira sozinha (mesmo objeto, só o tempo muda)
  F.corvo_tempo = () => { const cells = [1.0, 2.3, 3.6, 4.9, 6.2, 7.5].map(t => ({ label: 't=' + t + ' s', img: P.cena(mk('pack:h3-crow', { v: 1 }), { az: 0.9, dist: 1.1, el: 0.2, alvo: [0, 0.2, 0.02], w: 320, h: 300, t }) }));
  return P.folha(cells, 6); };
  // vento: o mesmo espantalho em 6 instantes, calmo e tempestade
  F.vento = () => { const cells = [];
  for (const [w, n] of [[[0.6, 0.2], 'padrão'], [[1.8, 0.6], 'forte']]) for (const t of [0, 0.5, 1, 1.5, 2, 2.5]) cells.push({ label: n + ' t=' + t, img: P.cena(make('terror', 0), { az: Math.PI / 2 - 0.3, t, wind: w, w: 320, h: 420 }) });
  return P.folha(cells, 6); };
  // medidas
  for (const kind of ['terror', 'kakashi', 'fazenda']) {
    let max = 0, maxMeshes = 0;
    for (let v = 0; v < 12; v++) for (const c of [null, 3]) { const m = P.tris(S.buildScarecrow({ kind, seed: v, crows: c }, {}).object); max = Math.max(max, m.tris); maxMeshes = Math.max(maxMeshes, m.meshes); }
    out.num[kind] = { maxTris: max, meshes: maxMeshes };
  }
  out.folhas = Object.keys(F);
  return out;
`;

export default async ({ ctx, base, outDir, msgs }) => {
  const res = { num: {}, sheets: [], errors: [] };
  for (const [name, code, head] of [['antes', ANTES, ['build/horrorProps3.js', 'build/castleAssets.js']], ['depois', DEPOIS, []]]) {
    const page = await ctx.newPage();
    page.on('pageerror', e => res.errors.push(name + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error') res.errors.push(name + ': ' + m.text().slice(0, 300)); });
    await routeSwap(page, {}, head);
    await page.goto(base, { waitUntil: 'load' });
    const r = await mainEval(page, PALCO + code, 240000);
    if (!r.ok) { res.errors.push(name + ': ' + r.e); await page.close(); continue; }
    const save = (k, url) => { writeFileSync(path.join(outDir, k + '.png'), Buffer.from(url.split(',')[1], 'base64')); res.sheets.push(k); };
    for (const [k, url] of Object.entries(r.r.sheets)) save(k, url);
    res.num[name] = r.r.num;
    for (const k of r.r.folhas || []) {
      const f = await mainEval(page, `return window.__folhas['${k}']();`, 60000);
      if (f.ok) save(k, f.r); else res.errors.push(k + ': ' + f.e);
    }
    if (r.r.folhas) res.num[name] = (await mainEval(page, 'return window.__num;')).r;
    await page.close();
  }
  res.pass = !res.errors.length && res.sheets.length >= 10;
  return res;
};
