// V7 (item 46, pedido Z): modelos 3D prontos (GLB/VRM) importados pelo mestre.
// Só o mestre envia; o arquivo vira asset da sala (pasta 'Modelos 3D', tipo 'model') e chega a todos pelo
// mesmo caminho dos demais assets (/assets/<hash>.glb). Aqui: validação do contêiner GLB (sem executar nada do
// arquivo: só lê o cabeçalho e o JSON), tamanho, limite de triângulos, limite de modelos por mesa e nome seguro.
import crypto from 'node:crypto';
import path from 'node:path';

export const MODEL_FOLDER = 'Modelos 3D';
export const MODEL_MAX_BYTES = 25 * 1024 * 1024;   // V7: 25 MB por arquivo
export const MODEL_MAX_PER_ROOM = 10;               // V7: 10 modelos por mesa
export const MODEL_MAX_TRIS = 300000;               // V7: acima disso o servidor recusa (o cliente avisa a partir de 100 mil)
export const MODEL_MIME = new Set(['', 'application/octet-stream', 'model/gltf-binary', 'model/vnd.vrm', 'model/gltf+json']);
// extensões que o servidor aceita como obrigatórias (todas só alteram a decodificação, nenhuma executa código)
const REQUIRED_OK = new Set(['KHR_mesh_quantization', 'KHR_texture_transform', 'KHR_draco_mesh_compression',
  'EXT_meshopt_compression', 'KHR_texture_basisu', 'KHR_materials_emissive_strength', 'KHR_materials_unlit']);

const fail = msg => Object.assign(new Error(msg), { status: 400 });

/** Nome seguro: sem pastas, sem caracteres de controle/reservados, até 80 letras, sempre .glb (VRM vira GLB). */
export function safeModelName(raw) {
  let n = path.basename(String(raw || 'modelo').split('\\').join('/'));
  n = n.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '').replace(/\s+/g, ' ').trim();
  const base = (n.replace(/\.(glb|vrm)$/i, '').trim() || 'modelo').slice(0, 80);
  return base + '.glb';
}

/** Endereço do arquivo: mesmo esquema do storeAsset (sha1 curto + extensão). */
export function modelUrlFor(buf) {
  return '/assets/' + crypto.createHash('sha1').update(buf).digest('hex').slice(0, 24) + '.glb';
}

export function roomModels(room) {
  return room.state.assets.filter(a => a.type === 'model' && a.folder === MODEL_FOLDER);
}

/** Um token só pode usar um modelo que é da sala (o mestre pode qualquer um; ver handlers.js). */
export function isRoomModelUrl(room, url) {
  return typeof url === 'string' && roomModels(room).some(a => a.url === url);
}

/**
 * Valida o contêiner GLB 2.0 e lê o JSON (nada é executado). Recusa: cabeçalho errado, tamanho divergente,
 * extensões obrigatórias desconhecidas, recursos externos (uri que não é data:), mais triângulos que o limite.
 * Devolve { tris, meshes, textures, anims, clips } calculados aqui (o cliente não manda números de triângulos).
 */
export function parseGlb(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 20) throw fail('Arquivo pequeno demais para ser um GLB');
  if (buf.readUInt32LE(0) !== 0x46546c67) throw fail('Não é um GLB (cabeçalho glTF ausente)');
  if (buf.readUInt32LE(4) !== 2) throw fail('Só GLB versão 2 é aceito');
  if (buf.readUInt32LE(8) !== buf.length) throw fail('Tamanho do GLB não confere (arquivo cortado?)');
  const clen = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) throw fail('Primeiro bloco do GLB deve ser JSON');
  if (20 + clen > buf.length) throw fail('Bloco JSON do GLB além do fim do arquivo');
  let json;
  try { json = JSON.parse(buf.subarray(20, 20 + clen).toString('utf8')); } catch { throw fail('JSON do GLB inválido'); }
  if (!json || typeof json !== 'object' || !json.asset || !String(json.asset.version || '').startsWith('2')) throw fail('GLB sem versão 2.0');
  for (const x of json.extensionsRequired || []) if (!REQUIRED_OK.has(x)) throw fail(`Extensão obrigatória não suportada: ${String(x).slice(0, 60)}`);
  for (const list of [json.buffers, json.images]) for (const b of list || []) {
    if (b && b.uri && !/^data:/i.test(String(b.uri))) throw fail('Arquivo com recursos externos não é aceito: tudo precisa estar dentro do GLB');
  }
  if ((json.nodes || []).length > 50000) throw fail('Modelo com nós demais');
  const acc = json.accessors || [];
  let tris = 0, meshes = 0;
  for (const m of json.meshes || []) {
    meshes++;
    for (const p of m.primitives || []) {
      if (p.mode !== undefined && p.mode !== 4) continue; // só triângulos contam
      const ref = p.indices !== undefined ? p.indices : p.attributes?.POSITION;
      const a = acc[ref];
      if (!a || !Number.isFinite(a.count)) continue;
      tris += Math.floor(a.count / 3);
    }
  }
  if (tris > MODEL_MAX_TRIS) throw fail(`Modelo com triângulos demais (${tris.toLocaleString('pt-BR')}; limite ${MODEL_MAX_TRIS.toLocaleString('pt-BR')})`);
  const anims = json.animations || [];
  return {
    tris, meshes, textures: (json.images || []).length, anims: anims.length,
    clips: anims.map(a => String(a.name || '').replace(/[\u0000-\u001f]/g, '').slice(0, 40)).slice(0, 60),
  };
}

/** Metadados que o cliente calculou (altura, largura, animações mapeadas): só números e textos curtos. */
export function cleanMeta(raw) {
  let m = {};
  try { m = JSON.parse(String(raw || '{}')); } catch { m = {}; }
  const num = (v, a, b) => (Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : null);
  return {
    height: num(m.height, 0, 10), width: num(m.width, 0, 10),
    states: (Array.isArray(m.states) ? m.states : []).filter(s => typeof s === 'string').map(s => s.slice(0, 16)).slice(0, 12),
  };
}
