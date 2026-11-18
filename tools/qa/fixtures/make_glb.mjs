// V7 (Z): gera GLBs de teste programaticamente (sem internet). Uso: node make_glb.mjs [pasta]
//   figure.glb    — boneco pequeno: corpo e cabeça (filhos de "Raiz"), clipes "Idle", "Walk" e "Death" (Death gira a
//                   Raiz e deita o boneco em -90° sobre X), câmera e luz (que o importador remove)
//   figure_noclip.glb — o mesmo boneco sem nenhum clipe (testa o balanço e o tombar procedurais)
//   heavy.glb     — ~115 mil triângulos (passa do aviso de 100 mil, abaixo do limite do servidor)
//   bigtex.glb    — textura 2400×2400 (o importador reduz para 2048)
//   external.glb  — GLB cujo JSON aponta um arquivo externo (o servidor recusa)
//   notglb.glb    — texto qualquer com extensão .glb (o servidor recusa)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const outDir = process.argv[2] || path.dirname(fileURLToPath(import.meta.url));

/** Monta o contêiner GLB 2.0: cabeçalho + bloco JSON (espaços) + bloco BIN (zeros). */
export function glbFile(json, bin = Buffer.alloc(0)) {
  const jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const jPad = (4 - (jsonBuf.length % 4)) % 4;
  const jChunk = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);
  const bPad = (4 - (bin.length % 4)) % 4;
  const bChunk = bin.length ? Buffer.concat([bin, Buffer.alloc(bPad, 0)]) : Buffer.alloc(0);
  const total = 12 + 8 + jChunk.length + (bChunk.length ? 8 + bChunk.length : 0);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  head.writeUInt32LE(jChunk.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const parts = [head, jChunk];
  if (bChunk.length) { const bh = Buffer.alloc(8); bh.writeUInt32LE(bChunk.length, 0); bh.writeUInt32LE(0x004e4942, 4); parts.push(bh, bChunk); }
  return Buffer.concat(parts);
}

/** Acessores de float/uint16/uint32 num buffer único. */
function packer() {
  const chunks = []; let len = 0; const views = []; const accessors = [];
  const add = (buf, target) => { const off = len; const pad = (4 - (buf.length % 4)) % 4; chunks.push(buf, Buffer.alloc(pad)); len += buf.length + pad; views.push({ buffer: 0, byteOffset: off, byteLength: buf.length, ...(target ? { target } : {}) }); return views.length - 1; };
  const acc = (bufferViewIndex, componentType, count, type, extra = {}) => { accessors.push({ bufferView: bufferViewIndex, componentType, count, type, ...extra }); return accessors.length - 1; };
  return { add, acc, views, accessors, bin: () => Buffer.concat(chunks), get len() { return len; } };
}

/** Caixa (24 vértices, 36 índices) centrada em (x,y,z) com tamanho (sx,sy,sz). */
function box(p, cx, cy, cz, sx, sy, sz) {
  const pos = [], idx = [];
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  for (const [n, u, v] of faces) {
    const base = pos.length / 3;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const x = n[0] * hx + u[0] * a * hx + v[0] * b * hx;
      const y = n[1] * hy + u[1] * a * hy + v[1] * b * hy;
      const z = n[2] * hz + u[2] * a * hz + v[2] * b * hz;
      pos.push(cx + x, cy + y, cz + z);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return { pos, idx };
}

function figure({ clips = true } = {}) {
  const P = packer();
  const meshesJson = [];
  const nodes = [];
  const mats = [{ name: 'Roupa', pbrMetallicRoughness: { baseColorFactor: [0.2, 0.45, 0.9, 1], metallicFactor: 0, roughnessFactor: 0.8 } }];
  const all = [];
  all.push(box(0, 0, 0.9, 0, 0.5, 0.8, 0.3), box(0, 0, 1.45, 0, 0.22, 0.24, 0.22)); // tronco e cabeça
  let meshIndex = 0;
  for (const b of all) {
    const pv = new Float32Array(b.pos);
    const pvBuf = Buffer.from(pv.buffer);
    const iv = new Uint16Array(b.idx);
    const ivBuf = Buffer.from(iv.buffer);
    const vOff = P.add(pvBuf, 34962);
    const iOff = P.add(ivBuf, 34963);
    const minP = [Infinity, Infinity, Infinity], maxP = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pv.length; i += 3) for (let k = 0; k < 3; k++) { minP[k] = Math.min(minP[k], pv[i + k]); maxP[k] = Math.max(maxP[k], pv[i + k]); }
    const aPos = P.acc(vOff, 5126, pv.length / 3, 'VEC3', { min: minP, max: maxP });
    const aIdx = P.acc(iOff, 5123, iv.length, 'SCALAR');
    // normais (como em qualquer exportador): direção do centro da peça ao vértice (unitária)
    const cen = [0, 1, 2].map(k => (minP[k] + maxP[k]) / 2);
    const nv = new Float32Array(pv.length);
    for (let i = 0; i < pv.length; i += 3) {
      const d = [0, 1, 2].map(k => pv[i + k] - cen[k]);
      const L = Math.hypot(d[0], d[1], d[2]) || 1;
      for (let k = 0; k < 3; k++) nv[i + k] = d[k] / L;
    }
    const aNrm = P.acc(P.add(Buffer.from(nv.buffer), 34962), 5126, nv.length / 3, 'VEC3');
    meshesJson.push({ primitives: [{ attributes: { POSITION: aPos, NORMAL: aNrm }, indices: aIdx, material: 0 }] });
    nodes.push({ mesh: meshIndex++, name: meshIndex === 1 ? 'Corpo' : 'Cabeca' });
  }
  // animação: o "Corpo" (nó 0) balança; "Idle" e "Walk" com rotações; "Death" gira a "Raiz" (nó 2) até -90° sobre X
  const times = new Float32Array([0, 0.5, 1]);
  const tIdle = P.acc(P.add(Buffer.from(times.buffer)), 5126, 3, 'SCALAR', { min: [0], max: [1] });
  const qIdle = new Float32Array([0, 0, 0, 1, 0, 0.0872, 0, 0.9962, 0, 0, 0, 1]);
  const qIdleAcc = P.acc(P.add(Buffer.from(qIdle.buffer)), 5126, 3, 'VEC4');
  const tWalk = P.acc(P.add(Buffer.from(times.buffer)), 5126, 3, 'SCALAR', { min: [0], max: [1] });
  const qWalk = new Float32Array([0, 0, 0, 1, 0, 0.2, 0, 0.9798, 0, 0, 0, 1]);
  const qWalkAcc = P.acc(P.add(Buffer.from(qWalk.buffer)), 5126, 3, 'VEC4');
  const anim = (name, tIn, qIn) => ({ name, samplers: [{ input: tIn, output: qIn, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }] });
  // Raiz (nó 2) é pai de Corpo e Cabeça: o clipe Death gira o boneco inteiro
  const qDeath = new Float32Array([0, 0, 0, 1, -0.38268, 0, 0, 0.92388, -0.70711, 0, 0, 0.70711]);
  const qDeathAcc = P.acc(P.add(Buffer.from(qDeath.buffer)), 5126, 3, 'VEC4');
  nodes.push({ children: [0, 1], name: 'Raiz', translation: [0, 0, 0] });
  // luz e câmera (o importador remove; o servidor só conta)
  nodes.push({ camera: 0, name: 'CameraTeste', translation: [0, 1.6, 3] });
  nodes.push({ name: 'LuzTeste', extensions: { KHR_lights_punctual: { light: 0 } } });
  const scene = { nodes: [2, 3, 4] };
  const json = {
    asset: { version: '2.0', generator: 'make_glb.mjs' },
    scene: 0, scenes: [scene], nodes, meshes: meshesJson, materials: mats,
    cameras: [{ type: 'perspective', perspective: { yfov: 0.8, znear: 0.1, zfar: 100, aspectRatio: 1 } }],
    accessors: P.accessors, bufferViews: P.views, buffers: [{ byteLength: P.len }],
    animations: clips ? [anim('Idle', tIdle, qIdleAcc), anim('Walk', tWalk, qWalkAcc), { ...anim('Death', tIdle, qDeathAcc), channels: [{ sampler: 0, target: { node: 2, path: 'rotation' } }] }] : undefined,
    extensionsUsed: ['KHR_lights_punctual'],
    extensions: { KHR_lights_punctual: { lights: [{ type: 'directional', intensity: 2 }] } },
  };
  return glbFile(json, P.bin());
}

function heavy() {
  // malha de N×N quadros = 2·N² triângulos: N = 240 → 115.200
  const N = 240, P = packer();
  const pos = new Float32Array((N + 1) * (N + 1) * 3);
  let k = 0;
  for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) { pos[k++] = x / N - 0.5; pos[k++] = 0.5 * Math.sin(x / 9) * Math.cos(y / 11); pos[k++] = y / N - 0.5; }
  const idx = new Uint32Array(N * N * 6);
  let j = 0;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const a = y * (N + 1) + x, b = a + 1, c = a + (N + 1), d = c + 1;
    idx[j++] = a; idx[j++] = c; idx[j++] = b; idx[j++] = b; idx[j++] = c; idx[j++] = d;
  }
  const vOff = P.add(Buffer.from(pos.buffer), 34962), iOff = P.add(Buffer.from(idx.buffer), 34963);
  const aPos = P.acc(vOff, 5126, pos.length / 3, 'VEC3', { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] });
  const aIdx = P.acc(iOff, 5125, idx.length, 'SCALAR');
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Terreno' }],
    meshes: [{ primitives: [{ attributes: { POSITION: aPos }, indices: aIdx }] }],
    accessors: P.accessors, bufferViews: P.views, buffers: [{ byteLength: P.len }],
  };
  return glbFile(json, P.bin());
}

/** PNG RGB sólido (zlib), sem dependências. */
function png(w, h, rgb) {
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) { row[1 + x * 3] = rgb[0]; row[2 + x * 3] = rgb[1]; row[3 + x * 3] = rgb[2]; }
  const raw = Buffer.alloc(row.length * h);
  for (let y = 0; y < h; y++) row.copy(raw, y * row.length);
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0);
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (const b of buf) c = CRC_T[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

function bigTex() {
  const img = png(2400, 2400, [200, 120, 60]);
  const P = packer();
  const imgOff = P.add(img);
  const pos = new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]);
  const uv = new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]);
  const idx = new Uint16Array([0, 1, 2, 0, 2, 3]);
  const aPos = P.acc(P.add(Buffer.from(pos.buffer), 34962), 5126, 4, 'VEC3', { min: [-0.5, 0, 0], max: [0.5, 1, 0] });
  const aUv = P.acc(P.add(Buffer.from(uv.buffer), 34962), 5126, 4, 'VEC2');
  const aIdx = P.acc(P.add(Buffer.from(idx.buffer), 34963), 5123, 6, 'SCALAR');
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Painel' }],
    meshes: [{ primitives: [{ attributes: { POSITION: aPos, TEXCOORD_0: aUv }, indices: aIdx, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    textures: [{ source: 0 }], images: [{ bufferView: imgOff, mimeType: 'image/png' }],
    accessors: P.accessors, bufferViews: P.views, buffers: [{ byteLength: P.len }],
  };
  // bufferViews de imagem não têm target; o packer já gerou assim
  return glbFile(json, P.bin());
}

function external() {
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], buffers: [{ uri: 'https://exemplo.invalido/roubo.bin', byteLength: 4 }] };
  return glbFile(json);
}

const files = {
  'figure.glb': figure(), 'figure_noclip.glb': figure({ clips: false }), 'heavy.glb': heavy(), 'bigtex.glb': bigTex(), 'external.glb': external(),
  'notglb.glb': Buffer.from('isto nao e um glb, so texto\n'.repeat(20)),
};
fs.mkdirSync(outDir, { recursive: true });
for (const [n, b] of Object.entries(files)) fs.writeFileSync(path.join(outDir, n), b);
console.log('gerados em', outDir, Object.entries(files).map(([n, b]) => `${n} ${b.length}B`).join(', '));
