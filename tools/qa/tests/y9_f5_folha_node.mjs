// V9 (Fase 5) — folhas de imagem de peças SEM navegador: rasterizador mínimo (z-buffer, luz difusa, cor por vértice) → PNG.
// Não simula textura, relevo (normal map), sombra nem pós-processamento: mostra forma, cor e encaixe. `checker` pinta um xadrez pela UV
// (meio ladrilho por quadrado) para conferir a densidade do material em metros.
// Os outros pacotes da Fase 5 importam sheet()/meshOf()/objsOf(); rodado direto, gera a folha do núcleo (torre de teste, escada, pbrKit):
//   node tools/qa/tests/y9_f5_folha_node.mjs [saída.png]      (padrão: tools/qa/out/y9_f5_folha/nucleo.png)
import zlib from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { imp, THREE } from './y9_f3a_lib.mjs';

const PR = await imp('engine/primitives.js');

const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = ~0 >>> 0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (~c) >>> 0; };
export function png(file, w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1);
  const ch = (t, d) => { const o = Buffer.alloc(12 + d.length); o.writeUInt32BE(d.length, 0); o.write(t, 4); d.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length); return o; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', zlib.deflateSync(raw)), ch('IEND', Buffer.alloc(0))]));
}

/** Objeto three posicionado como a entidade (primitiva registrada de verdade). */
export function meshOf(e) {
  const b = PR.buildPrimitive(e.primitive, e.params || {}, {});
  if (!b) return null;
  const root = new THREE.Group(); root.add(b.object || b);
  root.position.fromArray(e.position); root.rotation.set(...(e.rotation || [0, 0, 0])); if (e.scale) root.scale.fromArray(e.scale);
  root.updateMatrixWorld(true);
  return root;
}
/** Parede/porta/janela (entidades de estrutura) como caixa. */
export function structBox(e) {
  const [ax, az] = e.a, [bx, bz] = e.b, L = Math.hypot(bx - ax, bz - az), h = e.height || (e.kind === 'door' ? 2.2 : e.kind === 'window' ? 1 : 3);
  const t = (e.thickness || 0.2) * (e.kind === 'wall' ? 1 : 1.15), y = (e.bottom ?? 0) + (e.kind === 'window' ? (e.sill ?? 0.9) : 0);
  const color = e.kind === 'door' ? '#4a2c14' : e.kind === 'window' ? '#3a6a9a' : ({ wood: '#8a6a45', stone: '#9a958a', plaster: '#ddd2b8', brick: '#a05a42' }[e.material] || '#b8ad98');
  const m = new THREE.Mesh(new THREE.BoxGeometry(L, h, t), new THREE.MeshBasicMaterial({ color })), g = new THREE.Group();
  g.add(m); m.position.y = h / 2; g.position.set((ax + bx) / 2, y, (az + bz) / 2); g.rotation.y = -Math.atan2(bz - az, bx - ax);
  return g;
}
/** Entidades → objetos desenháveis (paredes invisíveis ficam de fora). */
export function objsOf(ents) {
  const out = [];
  for (const e of ents) {
    try {
      if (['wall', 'door', 'window'].includes(e.kind)) { if (e.render !== false) out.push(structBox(e)); }
      else if (e.kind === 'prop') { const o = meshOf(e); if (o) out.push(o); }
    } catch (err) { console.warn('[folha]', e.primitive, String(err.message).slice(0, 90)); }
  }
  return out;
}

/**
 * Folha: uma célula por item { objs, cam:[x,y,z], at:[x,y,z], fov?, keep?(centroide) → desenha o triângulo (corte), checker? }.
 */
export function sheet(file, cells, { cw = 480, ch = 400, cols = 3 } = {}) {
  const rows = Math.ceil(cells.length / cols), W = cw * cols, H = ch * rows, rgb = new Uint8Array(W * H * 3).fill(150);
  const gamma = v => Math.max(0, Math.min(255, Math.round(255 * Math.pow(Math.max(0, v), 1 / 2.2))));
  cells.forEach((c, idx) => {
    const ox = (idx % cols) * cw, oy = Math.floor(idx / cols) * ch, z = new Float32Array(cw * ch).fill(1e9);
    const cam = new THREE.PerspectiveCamera(c.fov || 45, cw / ch, 0.1, 500); cam.position.fromArray(c.cam); cam.lookAt(...c.at); cam.updateMatrixWorld(true);
    const V = cam.matrixWorldInverse, P = cam.projectionMatrix, L = new THREE.Vector3(0.5, 0.8, 0.45).normalize();
    for (const o of c.objs) {
      o.updateMatrixWorld(true);
      o.traverse(m => {
        if (!m.isMesh || !m.visible || m.material?.visible === false) return;
        const g = m.geometry, p = g.attributes.position, col = g.attributes.color, uv = g.attributes.uv, ix = g.index;
        if (!p) return;
        const mt = Array.isArray(m.material) ? m.material[0] : m.material, base = mt?.color ? mt.color.clone() : new THREE.Color('#999');
        if (mt?.transparent && mt.opacity < 0.5) return;
        const A = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), N = new THREE.Vector3(), mid = new THREE.Vector3(), S = [[], [], []];
        const n = ix ? ix.count : p.count;
        for (let i = 0; i < n; i += 3) {
          const id = [0, 1, 2].map(k => (ix ? ix.getX(i + k) : i + k));
          for (let k = 0; k < 3; k++) A[k].fromBufferAttribute(p, id[k]).applyMatrix4(m.matrixWorld);
          if (c.keep && !c.keep(mid.copy(A[0]).add(A[1]).add(A[2]).divideScalar(3))) continue;
          N.crossVectors(e1.subVectors(A[1], A[0]), e2.subVectors(A[2], A[0])).normalize();
          const sh = 0.35 + 0.65 * Math.abs(N.dot(L));
          let r = base.r, gg = base.g, b = base.b;
          if (col) { r *= col.getX(id[0]); gg *= col.getY(id[0]); b *= col.getZ(id[0]); }
          let bad = false;
          for (let k = 0; k < 3; k++) { A[k].applyMatrix4(V); if (A[k].z > -0.12) bad = true; const d = -A[k].z; A[k].applyMatrix4(P); S[k] = [(A[k].x + 1) / 2 * cw, (1 - A[k].y) / 2 * ch, d, uv ? uv.getX(id[k]) : 0, uv ? uv.getY(id[k]) : 0]; }
          if (bad) continue;
          const x0 = Math.max(0, Math.floor(Math.min(S[0][0], S[1][0], S[2][0]))), x1 = Math.min(cw - 1, Math.ceil(Math.max(S[0][0], S[1][0], S[2][0])));
          const y0 = Math.max(0, Math.floor(Math.min(S[0][1], S[1][1], S[2][1]))), y1 = Math.min(ch - 1, Math.ceil(Math.max(S[0][1], S[1][1], S[2][1])));
          const ar = (S[1][0] - S[0][0]) * (S[2][1] - S[0][1]) - (S[2][0] - S[0][0]) * (S[1][1] - S[0][1]);
          if (Math.abs(ar) < 1e-6) continue;
          for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
            const px = x + 0.5, py = y + 0.5;
            const w1 = ((px - S[0][0]) * (S[2][1] - S[0][1]) - (S[2][0] - S[0][0]) * (py - S[0][1])) / ar, w2 = ((S[1][0] - S[0][0]) * (py - S[0][1]) - (px - S[0][0]) * (S[1][1] - S[0][1])) / ar, w0 = 1 - w1 - w2;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            const d = 1 / (w0 / S[0][2] + w1 / S[1][2] + w2 / S[2][2]), zi = y * cw + x;
            if (d >= z[zi]) continue;
            z[zi] = d;
            let f = sh;
            if (c.checker) { const q = k => (w0 * S[0][k] / S[0][2] + w1 * S[1][k] / S[1][2] + w2 * S[2][k] / S[2][2]) * d; if ((Math.floor(q(3) * 2) + Math.floor(q(4) * 2)) & 1) f *= 0.55; }
            const o3 = ((oy + y) * W + ox + x) * 3;
            rgb[o3] = gamma(r * f); rgb[o3 + 1] = gamma(gg * f); rgb[o3 + 2] = gamma(b * f);
          }
        }
      });
    }
    for (let x = 0; x < cw; x++) { const o3 = (oy * W + ox + x) * 3; rgb[o3] = rgb[o3 + 1] = rgb[o3 + 2] = 0; }
    for (let y = 0; y < ch; y++) { const o3 = ((oy + y) * W + ox) * 3; rgb[o3] = rgb[o3 + 1] = rgb[o3 + 2] = 0; }
  });
  png(file, W, H, rgb);
  return file;
}

// ------------------------------------------------------------------ folha do núcleo (P0)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const G = await imp('engine/generators.js'), T = await imp('build/roundTower.js'), S = await imp('build/spiralCore.js'), K = await imp('build/pbrKit.js');
  const { testTower } = await import('./y9_f5_espiral.mjs');
  const H = { Builder: G.Builder, registerPrimitive: PR.registerPrimitive, getPrimitive: PR.getPrimitive, ringSegments: S.ringSegments, spiralEntity: S.spiralEntity, towerDims: T.towerDims };
  const t = testTower(H), tower = objsOf(t.ents), shell = tower.slice(0, 1), stair = objsOf([t.stairs]);
  const g = () => new THREE.Group();
  const boxes = g(); K.PBR(boxes, 'folha:b10', (add, k) => k.box(10, 4, 0.5, '#d2c8b6', -1.6, 0, 0), 'stone'); K.PBR(boxes, 'folha:b1', (add, k) => k.box(1, 1, 1, '#d2c8b6', 4.4, 0, 0.4), 'stone');
  const roof = g(); K.PBR(roof, 'folha:aguas', (add, k) => { k.box(6, 0.2, 3.6, '#a34a2e', 0, 1.6, 1.4, 0, 0.6); k.box(6, 0.2, 3.6, '#a34a2e', 0, 1.6, -1.4, 0, -0.6); }, 'roof-tiles');
  const cyls = g(); K.PBR(cyls, 'folha:cil', (add, k) => { k.cyl(1.6, 1.6, 2, '#d9ccb0', -2.4, 0, 0, 32); k.cyl(1.6, 1.6, 2, '#d9ccb0', -2.4, 2, 0, 32); k.cyl(0.5, 0.5, 4, '#d9ccb0', 0.8, 0, 0, 12); k.cyl(0.35, 0.35, 3, '#d9ccb0', 3, 0.8, 0, 12, 0, Math.PI / 2); }, 'plaster');
  const out = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../out/y9_f5_folha/nucleo.png');
  sheet(out, [
    { objs: tower, cam: [11, 11, 19], at: [0, 6.6, 0] },                                             // de fora, a porta
    { objs: tower, cam: [4, 10, 19], at: [0, 6.2, 0], keep: p => p.z < 0.4 },                        // corte
    { objs: stair, cam: [6, 9, 17], at: [0, 6, 0] },                                                 // a escada inteira (uma malha)
    { objs: stair, cam: [0.1, 24, 3], at: [0, 6, 0], fov: 30 },                                      // de cima
    { objs: shell.concat(stair), cam: [1.5, 17.5, 7], at: [0, 12, 0] },                              // terraço e saída da escada
    { objs: tower, cam: [1.2, 2.6, 6.8], at: [0, 1.2, 0], fov: 55 },                                 // porta e térreo
    { objs: [boxes], cam: [2, 3.5, 13.5], at: [-0.8, 1.6, 0], checker: true },                          // UV em metros: 10 m × 1 m
    { objs: [roof], cam: [7, 6, 9], at: [0, 1.4, 0], checker: true },                                // fiadas acompanham a água
    { objs: [cyls], cam: [2, 4.5, 10], at: [0, 2, 0], checker: true },                               // cilindros
  ]);
  console.log('folha:', path.relative(process.cwd(), out));
}
