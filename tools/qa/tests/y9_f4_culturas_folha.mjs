// V9 (4.3, P3): folhas de contato das plantações num palco próprio (renderizador à parte, sem mapa): cada cultura nos 3 níveis,
// o campo a 8 m (dia e noite), estágios, milho seco, arrozal e meda de feno. Mede a diferença de cor entre os níveis médio e
// longe. ANTES = pack:crop-field / rice-paddy / haystack do último commit (routeSwap).
// Uso: GPU=1 node run.mjs http://localhost:3731 tests/y9_f4_culturas_folha.mjs out/y9_f4_culturas_folha   (SO=milho,... filtra)
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { mainEval } from '../lib.mjs';
import { routeSwap } from './v6d_lib.mjs';

const PALCO = `
  const THREE = await import('three');
  const { WIND_U } = await import('/js/engine/wind.js');
  const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  R.toneMapping = THREE.ACESFilmicToneMapping; R.setPixelRatio(1);
  const chao = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#6d7443', roughness: 1 }));
  chao.receiveShadow = true; chao.position.y = -0.02;
  const luzes = (night, sombra) => {
    const s = new THREE.Scene(); s.background = new THREE.Color(night ? '#0d1328' : '#9fb4c8');
    s.add(new THREE.HemisphereLight(night ? '#4a5c90' : '#cfe0ff', night ? '#141018' : '#6a5838', night ? 0.9 : 1.25));
    const sun = new THREE.DirectionalLight(night ? '#a8c0ff' : '#fff0d8', night ? 1.3 : 2.6); sun.position.set(night ? 6 : -6, 12, 8);
    s.add(sun);
    sun.castShadow = sombra; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 40 });
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
    return { s, sun };
  };
  window.__palco = {
    THREE, R,
    cena(obj, { pos, alvo, night = false, w = 480, h = 360, fov = 40, t = 3.1, wind = [0.6, 0.2], chaoOn = true, sombra = true } = {}) {
      const { s, sun } = luzes(night, sombra);
      if (chaoOn) s.add(chao);
      s.add(obj);
      WIND_U.uWindGlobal.value.set(wind[0], wind[1]); WIND_U.uWindGust.value = 0.5; WIND_U.uWindTime.value = t;
      const cam = new THREE.PerspectiveCamera(fov, w / h, 0.05, 400);
      cam.position.set(...pos); cam.lookAt(...alvo);
      R.setSize(w, h, false); R.render(s, cam);
      const out = document.createElement('canvas'); out.width = w; out.height = h; out.getContext('2d').drawImage(R.domElement, 0, 0);
      s.remove(obj); if (chaoOn) s.remove(chao);
      sun.shadow.dispose();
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
  };
`;

const DEPOIS = `
  const P = window.__palco, F = await import('/js/build/crops/field.js'), PL = await import('/js/build/crops/plants.js'), AT = await import('/js/build/crops/atlas.js');
  const out = { num: {} };
  const kinds = ['corn', 'wheat', 'cabbage', 'pumpkin', 'carrot', 'turnip', 'leek', 'negi', 'daikon', 'hakusai', 'rice'];
  const nome = k => PL.CROPS[k].label;
  // enquadramento de uma planta pela altura dela
  const FR = { corn: 2.3, wheat: 1.0, cabbage: 0.46, pumpkin: 1.2, carrot: 0.5, turnip: 0.55, leek: 0.62, negi: 0.7, daikon: 0.6, hakusai: 0.55, rice: 0.7 };
  const uma = (k, lod, look = 'normal', stage = 'maduro') => { const m = new P.THREE.Mesh(PL.plantGeometry(k, lod, look, stage), AT.cropMat()); m.castShadow = m.receiveShadow = true; return m; };
  const foto1 = (k, obj, extra = {}) => { const s = FR[k] || 1; return P.cena(obj, { pos: [s * 1.05, s * 1.0, s * 1.55], alvo: [0, s * (k === 'corn' || k === 'wheat' ? 0.47 : 0.25), 0], fov: 38, w: 360, h: k === 'corn' ? 460 : 320, ...extra }); };
  const plantas = lista => () => {
    const cells = [];
    for (const k of lista) for (let l = 0; l < 3; l++) cells.push({ label: nome(k) + ' ' + ['perto', 'médio', 'longe'][l] + ' ' + (PL.plantGeometry(k, l).index.count / 3) + ' tri', img: foto1(k, uma(k, l), { h: 340 }) });
    return P.folha(cells, 3);
  };
  const G = window.__folhas = {};
  G.plantas_a = plantas(['corn', 'wheat', 'cabbage', 'pumpkin']);
  G.plantas_b = plantas(['carrot', 'turnip', 'leek', 'negi']);
  G.plantas_c = plantas(['daikon', 'hakusai', 'rice']);
  // campo inteiro pela mesma via do jogo: build + redistribuição pela câmera
  const campo = (params, camPos, paddy = false) => {
    const r = (paddy ? F.buildRicePaddy : F.buildCropField)(params, { entity: { id: 'folha-' + (params.kind || 'arroz'), position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } });
    const h = new P.THREE.Group(); h.add(r.object);
    if (paddy) { const water = new P.THREE.Mesh(new P.THREE.PlaneGeometry(params.w - 0.5, params.d - 0.5).rotateX(-Math.PI / 2), new P.THREE.MeshStandardMaterial({ color: '#5a5a3a', roughness: 0.12, metalness: 0.35 })); water.position.y = 0.04; water.receiveShadow = true; h.add(water); }
    r.field.dirty = 2; F.updateCropFields(new P.THREE.Vector3(...camPos));
    return { h, r };
  };
  const vista = (params, v, extra = {}, paddy = false) => { const c = campo(params, v.pos, paddy); const img = P.cena(c.h, { ...v, ...extra }); c.r.dispose(); return img; };
  const A8 = { pos: [4.6, 3.9, 8.2], alvo: [0, 0.5, 0], w: 640, h: 440 };
  const PERTO = { pos: [1.3, 1.7, 3.4], alvo: [0.1, 0.55, 0.6], w: 640, h: 440, fov: 42 };
  const campos = (v, night) => () => P.folha(['corn', 'wheat', 'cabbage', 'pumpkin', 'carrot', 'turnip', 'leek', 'daikon', 'hakusai', 'rice'].map(k => ({ label: nome(k) + (night ? ' noite' : ''), img: vista({ w: 10, d: 8, kind: k }, v, { night }) })), 2);
  G.campos_8m = campos(A8, false);
  G.campos_perto = campos(PERTO, false);
  G.campos_noite = campos(A8, true);
  G.estagios = () => {
    const cells = [];
    for (const k of ['corn', 'wheat', 'pumpkin', 'cabbage']) for (const st of ['broto', 'verde', 'maduro']) cells.push({ label: nome(k) + ' ' + st, img: vista({ w: 6, d: 5, kind: k, stage: st }, { pos: [2.4, 2.4, 4.6], alvo: [0, 0.5, 0], w: 420, h: 320 }) });
    return P.folha(cells, 3);
  };
  G.seco_e_contorno = () => P.folha([
    { label: 'milho seco (terror) 8 m', img: vista({ w: 10, d: 8, kind: 'corn', look: 'seco' }, A8) },
    { label: 'milho seco noite', img: vista({ w: 10, d: 8, kind: 'corn', look: 'seco' }, PERTO, { night: true }) },
    { label: 'contorno (poly) em L', img: vista({ w: 10, d: 8, kind: 'wheat', poly: [[-5, -4], [5, -4], [5, 0], [0, 0], [0, 4], [-5, 4]] }, { pos: [0, 13, 9], alvo: [0, 0, 0], w: 640, h: 440 }) },
    { label: 'campo 20x14 a 28 m', img: vista({ w: 20, d: 14, kind: 'corn' }, { pos: [14, 12, 22], alvo: [0, 0, 0], w: 640, h: 440 }) },
    { label: 'campo 20x14 a 40 m (longe)', img: vista({ w: 20, d: 14, kind: 'corn' }, { pos: [20, 18, 45], alvo: [0, 0, 0], w: 640, h: 440, fov: 24 }) },
    { label: 'trigo forte vento', img: vista({ w: 10, d: 8, kind: 'wheat' }, PERTO, { wind: [1.8, 0.6] }) },
  ], 2);
  G.arroz = () => {
    const cells = [];
    for (const st of ['verde', 'maduro']) {
      cells.push({ label: 'arrozal ' + st + ' 8 m', img: vista({ w: 8, d: 6, stage: st }, A8, {}, true) });
      cells.push({ label: 'arrozal ' + st + ' dique perto', img: vista({ w: 8, d: 6, stage: st }, { pos: [5.0, 1.5, 4.6], alvo: [2.6, 0.2, 1.8], w: 640, h: 440 }, {}, true) });
    }
    cells.push({ label: 'arrozal de cima', img: vista({ w: 8, d: 6 }, { pos: [0, 11, 5], alvo: [0, 0, 0], w: 640, h: 440 }, {}, true) });
    cells.push({ label: 'arrozal noite', img: vista({ w: 8, d: 6, stage: 'maduro' }, A8, { night: true }, true) });
    return P.folha(cells, 2);
  };
  G.meda = () => {
    const cells = [];
    for (let v = 0; v < 3; v++) { const h = F.buildHaystack({ seed: v }, {}).object; cells.push({ label: 'meda ' + v, img: P.cena(h, { pos: [2.6, 1.9, 3.6], alvo: [0, 1.05, 0], w: 420, h: 420 }) }); }
    const h = F.buildHaystack({ seed: 1 }, {}).object;
    cells.push({ label: 'meda perto', img: P.cena(h, { pos: [0.9, 1.5, 2.0], alvo: [0, 1.1, 0], w: 420, h: 420 }) });
    cells.push({ label: 'meda noite', img: P.cena(h, { pos: [2.6, 1.9, 3.6], alvo: [0, 1.05, 0], w: 420, h: 420, night: true }) });
    cells.push({ label: 'meda 14 m', img: P.cena(h, { pos: [8, 6, 11], alvo: [0, 1, 0], w: 420, h: 420 }) });
    return P.folha(cells, 3);
  };
  // cor e cobertura de cada nível: a mesma moita de 4x4 m, só o nível muda, câmera a 20 m, sem chão
  const M = new P.THREE.Matrix4(), q = new P.THREE.Quaternion(), e = new P.THREE.Euler();
  for (const k of kinds) {
    const c = PL.CROPS[k], res = [];
    for (let l = 0; l < 3; l++) {
      const list = []; let n = 0;
      for (let z = -2; z < 2; z += c.row) for (let x = -2; x < 2; x += c.step) list.push([x, z, n++]);
      const im = new P.THREE.InstancedMesh(PL.plantGeometry(k, l), AT.cropMat(), list.length);
      list.forEach(([x, z, i]) => { e.set(0, (i * 2.39) % 6.28, 0); im.setMatrixAt(i, M.compose(new P.THREE.Vector3(x, 0, z), q.setFromEuler(e), new P.THREE.Vector3(1, 1, 1))); });
      const img = P.cena(im, { pos: [0, 12, 16], alvo: [0, 0.3, 0], fov: 14, w: 512, h: 384, chaoOn: false, sombra: false });
      const d = img.getContext('2d').getImageData(0, 0, img.width, img.height).data;
      const bg = [d[0], d[1], d[2]];
      let sum = 0, cov = 0;
      for (let i = 0; i < d.length; i += 4) { if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) < 12) continue; sum += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]; cov++; }
      res.push({ lum: +(sum / Math.max(1, cov)).toFixed(1), cov });
      im.dispose();
    }
    out.num[k] = { lum: res.map(r => r.lum), cobertura: res.map(r => r.cov), difLumLongeMedio: +(Math.abs(res[2].lum - res[1].lum) / res[1].lum * 100).toFixed(1), coberturaLongeSobreMedio: +(res[2].cov / res[1].cov).toFixed(2), difLumMedioPerto: +(Math.abs(res[1].lum - res[0].lum) / res[0].lum * 100).toFixed(1), coberturaMedioSobrePerto: +(res[1].cov / res[0].cov).toFixed(2) };
  }
  out.folhas = Object.keys(G);
  return out;
`;

const ANTES = `
  const P = window.__palco;
  await import('/js/build/castleAssets.js'); await import('/js/build/assetsAsia.js');
  const { buildPrimitive } = await import('/js/engine/primitives.js');
  const make = (id, p) => buildPrimitive(id, p, { entity: { id: 'folha' } }).object;
  const A8 = { pos: [4.6, 3.9, 8.2], alvo: [0, 0.5, 0], w: 640, h: 440 };
  const cells = [];
  for (const k of ['corn', 'wheat', 'cabbage']) cells.push({ label: 'ANTES ' + k, img: P.cena(make('pack:crop-field', { w: 10, d: 8, kind: k }), A8) });
  cells.push({ label: 'ANTES arrozal', img: P.cena(make('pack:rice-paddy', { w: 8, d: 6 }), A8) });
  cells.push({ label: 'ANTES meda', img: P.cena(make('pack:haystack', {}), { pos: [2.6, 1.9, 3.6], alvo: [0, 1.05, 0], w: 640, h: 440 }) });
  return P.folha(cells, 2);
`;

export default async ({ ctx, base, outDir }) => {
  const res = { num: null, sheets: [], errors: [] };
  const only = (process.env.SO || '').split(',').filter(Boolean);
  const save = (k, url) => { writeFileSync(path.join(outDir, k + '.png'), Buffer.from(url.split(',')[1], 'base64')); res.sheets.push(k); };
  const open = async (name, head) => {
    const page = await ctx.newPage();
    page.on('pageerror', e => res.errors.push(name + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/404/.test(m.text())) res.errors.push(name + ': ' + m.text().slice(0, 300)); });
    await routeSwap(page, {}, head);
    await page.goto(base, { waitUntil: 'load' });
    return page;
  };
  if (!only.length || only.includes('antes')) {
    const page = await open('antes', ['build/castleAssets.js', 'build/assetsAsia.js']);
    const r = await mainEval(page, PALCO + ANTES, 120000);
    if (r.ok) save('antes', r.r); else res.errors.push('antes: ' + r.e);
    await page.close();
  }
  const page = await open('depois', []);
  const r = await mainEval(page, PALCO + DEPOIS, 120000);
  if (!r.ok) res.errors.push('depois: ' + r.e);
  else {
    res.num = r.r.num;
    for (const k of r.r.folhas) {
      if (only.length && !only.some(o => k.startsWith(o))) continue;
      const f = await mainEval(page, `return window.__folhas['${k}']();`, 90000);
      if (f.ok) save(k, f.r); else res.errors.push(k + ': ' + f.e);
    }
  }
  await page.close();
  res.pass = !res.errors.length && res.sheets.length > 0;
  return res;
};
