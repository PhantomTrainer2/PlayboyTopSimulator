// Servidor do VTT: arquivos estáticos, API REST (salas, uploads) e WebSocket.
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  ASSETS_DIR, DATA_DIR, listRooms, createRoom, getRoom, deleteRoom, importRoom, hashSecret, newId,
  scheduleSave, flushAll, flushAllAsync, loadBuiltinSystems, BUILTIN_SYSTEMS,
} from './rooms.js';
import { handleConnection, announceAsset, announcePush, loadServerMods } from './handlers.js';
import { MODEL_FOLDER, MODEL_MAX_BYTES, MODEL_MAX_PER_ROOM, MODEL_MIME, safeModelName, modelUrlFor, parseGlb, roomModels, cleanMeta } from './models3d.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || process.argv.find(a => /^--port=/.test(a))?.split('=')[1] || 3000);
const MAX_UPLOAD = 300 * 1024 * 1024;

loadBuiltinSystems(path.join(__dirname, 'systems'));

const app = express();
app.disable('x-powered-by');
const sessions = new Map(); // token → { roomId, userId, client }

// ---------- estáticos
const nm = p => path.join(ROOT, 'node_modules', p);
const vendorOpts = { maxAge: '7d', immutable: false };
app.use('/vendor/three', express.static(nm('three'), vendorOpts));
app.use('/vendor/cannon-es', express.static(nm('cannon-es'), vendorOpts));
app.use('/vendor/js-yaml', express.static(nm('js-yaml'), vendorOpts));
app.use('/assets', express.static(ASSETS_DIR, { maxAge: '365d', immutable: true }));
app.use(express.static(path.join(ROOT, 'public'), { maxAge: 0, etag: true }));
app.use('/tools', express.static(path.join(ROOT, 'tools'), { maxAge: 0 }));

// ---------- API
app.get('/api/info', (req, res) => {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) if (i.family === 'IPv4' && !i.internal) ips.push(i.address);
  }
  let tunnel = null; // V7: link de internet aberto pelo "npm run share" / lançador (tools/share.js grava o arquivo)
  try {
    const f = path.join(DATA_DIR, 'tunnel-url.txt');
    const st = fs.statSync(f);
    const [url, port] = fs.readFileSync(f, 'utf8').split(/\r?\n/);
    if (Date.now() - st.mtimeMs < 24 * 3600e3 && Number(port) === PORT && /^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i.test(url)) tunnel = url;
  } catch { /* sem túnel */ }
  res.json({ port: PORT, tunnel, lan: ips.map(ip => `http://${ip}:${PORT}`), systems: Object.values(BUILTIN_SYSTEMS).map(s => ({ id: s.id, name: s.name })) });
});

app.get('/api/rooms', (req, res) => res.json(listRooms()));

// módulos do cliente: todo .js em public/js/mods/ é carregado e instalado (export function install(app))
app.get('/api/mods', (req, res) => {
  const dir = path.join(ROOT, 'public', 'js', 'mods');
  let list = [];
  try { list = fs.readdirSync(dir).filter(f => f.endsWith('.js') && !f.startsWith('_')).sort(); } catch { }
  res.json(list);
});

app.post('/api/rooms', express.json({ limit: '1mb' }), (req, res) => {
  const { name, gmPassword, playerPassword, system } = req.body || {};
  if (!gmPassword || String(gmPassword).length < 3) return res.status(400).json({ error: 'Defina uma senha de mestre (mín. 3 caracteres).' });
  const room = createRoom({ name, gmPassword, playerPassword, system });
  res.json({ id: room.state.id });
});

app.post('/api/rooms/import', express.json({ limit: '50mb' }), (req, res) => {
  const { data, gmPassword } = req.body || {};
  if (!data || !gmPassword) return res.status(400).json({ error: 'Envie o JSON da mesa e uma senha de mestre.' });
  try {
    const room = importRoom(data, { gmPassword });
    res.json({ id: room.state.id });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

app.delete('/api/rooms/:id', express.json(), (req, res) => {
  const room = getRoom(req.params.id);
  if (!room) return res.status(404).json({ error: 'Mesa não encontrada' });
  if (hashSecret(req.body?.gmPassword) !== room.state.gmPasswordHash) return res.status(403).json({ error: 'Senha do mestre incorreta' });
  deleteRoom(req.params.id);
  res.json({ ok: true });
});

function sessionFrom(req) {
  const tok = req.get('x-session') || req.query.session;
  return tok ? sessions.get(tok) : null;
}

app.get('/api/rooms/:id/export', (req, res) => {
  const s = sessionFrom(req);
  const room = getRoom(req.params.id);
  if (!room || !s || s.roomId !== room.state.id || s.client.user.role !== 'gm') return res.status(403).json({ error: 'Apenas o mestre pode exportar' });
  const { gmPasswordHash, playerPasswordHash, users, ...rest } = room.state;
  res.setHeader('Content-Disposition', `attachment; filename="${(room.state.name || 'mesa').replace(/[^\w-]+/g, '_')}.vtt.json"`);
  res.json(rest);
});

/** Grava um arquivo enviado como asset da sala (dedup por hash). */
function storeAsset(room, buf, { name, folder = '', ownerId = null, extra = null }) {
  name = String(name || 'arquivo').slice(0, 160);
  const ext = (path.extname(name).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin').slice(0, 10);
  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 24);
  const file = hash + ext;
  const dest = path.join(ASSETS_DIR, file);
  if (!fs.existsSync(dest)) fs.writeFileSync(dest, buf);
  const url = '/assets/' + file;
  let asset = room.state.assets.find(a => a.url === url);
  if (!asset) {
    asset = {
      id: newId('as'),
      name,
      type: assetType(ext),
      url,
      size: buf.length,
      folder: String(folder || '').slice(0, 80),
      ownerId,
      createdAt: Date.now(),
      ...(extra || {}),
    };
    room.state.assets.push(asset);
    scheduleSave(room);
    announceAsset(room, asset);
  }
  return asset;
}

// Upload: corpo bruto (PUT/POST) com ?name=arquivo.ext&folder=pasta
app.post('/api/rooms/:id/assets', express.raw({ type: () => true, limit: MAX_UPLOAD }), (req, res) => {
  const s = sessionFrom(req);
  const room = getRoom(req.params.id);
  if (!room || !s || s.roomId !== room.state.id) return res.status(403).json({ error: 'Sessão inválida' });
  const role = s.client.user.role;
  if (role === 'spectator') return res.status(403).json({ error: 'Espectadores não enviam arquivos' });
  if (role !== 'gm' && room.state.settings.allowPlayerUploads === false) return res.status(403).json({ error: 'O mestre desativou uploads de jogadores' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Arquivo vazio' });
  res.json(storeAsset(room, buf, { name: req.query.name, folder: req.query.folder, ownerId: s.userId }));
});

// V7 (Z): modelo 3D pronto (GLB/VRM). Só o mestre; validado aqui (cabeçalho, JSON, sem recursos externos, triângulos),
// no máximo MODEL_MAX_PER_ROOM por mesa e MODEL_MAX_BYTES por arquivo. Nada do arquivo é executado.
app.post('/api/rooms/:id/models', express.raw({ type: () => true, limit: MODEL_MAX_BYTES }), (req, res) => {
  const s = sessionFrom(req);
  const room = getRoom(req.params.id);
  if (!room || !s || s.roomId !== room.state.id) return res.status(403).json({ error: 'Sessão inválida' });
  if (s.client.user.role !== 'gm') return res.status(403).json({ error: 'Só o mestre pode importar modelos 3D' });
  const ct = String(req.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!MODEL_MIME.has(ct)) return res.status(415).json({ error: 'Tipo de arquivo não aceito (envie um .glb ou .vrm)' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Arquivo vazio' });
  if (buf.length > MODEL_MAX_BYTES) return res.status(413).json({ error: 'Arquivo maior que 25 MB' });
  const url = modelUrlFor(buf);
  const already = room.state.assets.find(a => a.url === url);
  if (already) return res.json(already); // mesmo arquivo: não conta de novo
  if (roomModels(room).length >= MODEL_MAX_PER_ROOM) return res.status(409).json({ error: `Limite de ${MODEL_MAX_PER_ROOM} modelos por mesa: remova um da biblioteca antes` });
  let info;
  try { info = parseGlb(buf); } catch (e) { return res.status(e.status || 400).json({ error: e.message }); }
  const meta = cleanMeta(req.query.meta);
  const asset = storeAsset(room, buf, {
    name: safeModelName(req.query.name), folder: MODEL_FOLDER, ownerId: s.userId,
    extra: { model: { tris: info.tris, meshes: info.meshes, textures: info.textures, anims: info.anims, clips: info.clips, height: meta.height, width: meta.width, states: meta.states, bytes: buf.length } },
  });
  res.json(asset);
});

// Envio direto do Blender/Unity (link de envio com chave gerada pelo mestre):
//   POST /api/rooms/:id/push?key=CHAVE&name=Cena.vttmap&mode=scene|map|object&from=Blender
//   GET  /api/rooms/:id/push?key=CHAVE  → testa a conexão
const pushOk = (room, key) => !!room && !!room.state.director?.pushKey && typeof key === 'string' && key === room.state.director.pushKey;
app.get('/api/rooms/:id/push', (req, res) => {
  const room = getRoom(req.params.id);
  if (!pushOk(room, req.query.key)) return res.status(403).json({ error: 'Link de envio inválido (gere outro no VTT: Biblioteca → Conectar Blender/Unity)' });
  res.json({ ok: true, room: room.state.name, gmOnline: [...room.clients].some(c => c.user?.role === 'gm') });
});
app.post('/api/rooms/:id/push', express.raw({ type: () => true, limit: MAX_UPLOAD }), (req, res) => {
  const room = getRoom(req.params.id);
  if (!pushOk(room, req.query.key)) return res.status(403).json({ error: 'Link de envio inválido (gere outro no VTT: Biblioteca → Conectar Blender/Unity)' });
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || !buf.length) return res.status(400).json({ error: 'Arquivo vazio' });
  const name = String(req.query.name || 'cena.vttmap');
  if (!/\.(vttmap|glb|gltf|fbx|obj|stl|png|jpe?g|webp)$/i.test(name)) return res.status(400).json({ error: 'Tipo de arquivo não suportado' });
  const asset = storeAsset(room, buf, { name, folder: String(req.query.from || 'Envios') });
  const mode = ['scene', 'map', 'object'].includes(req.query.mode) ? req.query.mode : 'scene';
  const delivered = announcePush(room, { asset, mode, from: String(req.query.from || 'editor').slice(0, 40) });
  res.json({ ok: true, asset, delivered });
});

function assetType(ext) {
  ext = ext.replace('.', '');
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'svg'].includes(ext)) return 'image';
  if (['webm', 'mp4', 'mov', 'm4v', 'ogv'].includes(ext)) return 'video';
  if (['mp3', 'ogg', 'wav', 'flac', 'm4a', 'aac', 'opus'].includes(ext)) return 'audio';
  if (['glb', 'gltf', 'vttmap', 'fbx', 'obj', 'stl', 'mtl'].includes(ext)) return 'model';
  if (['json', 'yaml', 'yml'].includes(ext)) return 'data';
  return 'other';
}

// SPA: qualquer outra rota GET devolve o index
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.includes('.')) return next();
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});

// ---------- HTTP + WebSocket
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 * 1024 });
wss.on('connection', ws => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  handleConnection(ws, sessions);
});
// heartbeat: derruba conexões mortas
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { }
  }
}, 25000).unref();

await loadServerMods();
server.listen(PORT, () => {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list || []) if (i.family === 'IPv4' && !i.internal) ips.push(i.address);
  console.log('\n  🎲  PlayboyTop Simulator rodando!\n');
  console.log(`  Local:        http://localhost:${PORT}`);
  for (const ip of ips) console.log(`  Rede local:   http://${ip}:${PORT}`);
  console.log(`\n  Para convidar amigos pela internet: rode "npm run share" em outro terminal.`);
  console.log(`  Sistemas carregados: ${Object.values(BUILTIN_SYSTEMS).map(s => s.name).join(', ') || '(nenhum)'}\n`);
});

let exiting = false;
function shutdown() {
  if (exiting) return;
  exiting = true;
  console.log('\nSalvando mesas...');
  // espera a gravação em curso e grava o pendente; se travar, grava de forma síncrona e sai
  const hard = setTimeout(() => { try { flushAll(); } catch { } process.exit(0); }, 8000);
  flushAllAsync().catch(e => console.error(e)).then(() => { clearTimeout(hard); process.exit(0); });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
process.on('SIGHUP', shutdown);   // Windows: fechar a janela do terminal
process.on('SIGBREAK', shutdown); // Windows: Ctrl+Break
process.on('exit', () => { try { flushAll(); } catch { } });
