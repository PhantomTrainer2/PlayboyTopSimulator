// V7 Z (servidor real): a última edição chega ao disco nos três caminhos de encerramento.
// node tools/qa/tests/v7z_save_server.mjs [porta=3645]  → JSON com pass. Sem navegador (WebSocket do Node).
//  A) última pessoa sai da mesa: a alteração pendente é gravada logo (antes do debounce de 3 s);
//  B) SIGTERM com alteração pendente (debounce ainda não venceu): gravada antes de sair;
//  C) SIGKILL no meio de edição contínua de 18 s: o arquivo está íntegro e tem tudo o que foi gravado até
//     16 s antes da queda (teto de 15 s + folga).
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const PORT = +(process.argv[2] || 3645);
const DATA = path.join(here, '..', 'out', 'v7z_save', 'server');
const ROOM = 'rsrv', GM_PW = 'gm-teste';
const PRELOAD = url.pathToFileURL(path.join(here, 'v7z_save_preload.mjs')).href;
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(path.join(DATA, 'rooms'), { recursive: true });
const st = JSON.parse(fs.readFileSync(path.join(here, '..', 'data3500', 'rooms', 'rfh4fyllm.json'), 'utf8'));
st.id = ROOM; st.gmPasswordHash = crypto.createHash('sha256').update('vtt:' + GM_PW).digest('hex');
st.users = {};
const FILE = path.join(DATA, 'rooms', ROOM + '.json');
fs.writeFileSync(FILE, JSON.stringify(st));
let TOKEN = null;
for (const [sid, sc] of Object.entries(st.scenes)) { const t = Object.values(sc.entities || {}).find(e => e.kind === 'token'); if (t) { TOKEN = { sceneId: sid, id: t.id }; break; } }
if (!TOKEN) { console.log(JSON.stringify({ pass: false, erro: 'sem token na sala de teste' })); process.exit(1); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const checks = {}, info = {};

function startServer(tag) {
  const log = fs.openSync(path.join(DATA, `server_${tag}.log`), 'w');
  const child = spawn(process.execPath, ['--import', PRELOAD, 'server/index.js'], {
    cwd: ROOT, env: { ...process.env, PORT: String(PORT), VTT_DATA: DATA }, stdio: ['ignore', log, log, 'ipc'],
  });
  const exited = new Promise(res => child.on('exit', (code, sig) => res({ code, sig })));
  return { child, exited };
}
async function waitUp() {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(`http://localhost:${PORT}/api/info`); if (r.ok) return true; } catch { }
    await sleep(200);
  }
  return false;
}
function connect() {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    ws.onopen = () => res(ws); ws.onerror = e => rej(new Error('ws: ' + (e.message || 'erro')));
  });
}
async function joinGM(ws) {
  const welcome = new Promise(res => { ws.addEventListener('message', function h(ev) { const m = JSON.parse(ev.data); if (m.t === 'welcome') { ws.removeEventListener('message', h); res(m); } }); });
  ws.send(JSON.stringify({ t: 'hello', roomId: ROOM, asGM: true, gmPassword: GM_PW, name: 'Mestre' }));
  return await Promise.race([welcome, sleep(8000).then(() => null)]);
}
// o primeiro token.move de uma sala grande é lento por um motivo que não é a gravação (mods/invlink.js, tokensOf):
// o aquecimento faz esse primeiro movimento e espera ele assentar antes de medir
const warm = async ws => { move(ws, 0.5, 0.5); await sleep(6000); };
const move = (ws, x, z) => ws.send(JSON.stringify({ t: 'token.move', sceneId: TOKEN.sceneId, id: TOKEN.id, position: [x, 0, z] }));
const fileX = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')).scenes[TOKEN.sceneId].entities[TOKEN.id].position[0]; } catch { return null; } };
const near = (a, b) => a !== null && Math.abs(a - b) < 1e-9;

// A) última pessoa sai
let srv = startServer('A');
checks.subiuA = await waitUp();
let ws = await connect();
checks.entrouA = !!(await joinGM(ws));
await warm(ws);
move(ws, 11.25, -3.5);
await sleep(300);
const tA = Date.now();
ws.close();
let gravouA = false;
for (let i = 0; i < 25 && !gravouA; i++) { await sleep(100); gravouA = near(fileX(), 11.25); }
info.aGravouEmMs = gravouA ? Date.now() - tA : null;
checks.A_gravaAoSairDaUltimaPessoa = gravouA && Date.now() - tA < 2000;
srv.child.send({ sig: 'SIGTERM' });
const exA = await srv.exited;
checks.A_encerraLimpo = exA.code === 0;

// B) SIGTERM com alteração pendente
srv = startServer('B');
checks.subiuB = await waitUp();
ws = await connect();
checks.entrouB = !!(await joinGM(ws));
await warm(ws);
move(ws, 22.5, -4.25);
await sleep(300); // pendente: o debounce (3 s) ainda não venceu
const tB = Date.now();
srv.child.send({ sig: 'SIGTERM' });
const exB = await srv.exited;
info.bEncerrouEmMs = Date.now() - tB;
checks.B_gravaAntesDeSair = near(fileX(), 22.5);
checks.B_encerraLimpo = exB.code === 0 && info.bEncerrouEmMs < 5000;
try { ws.close(); } catch { }

// C) SIGKILL no meio de edição contínua (20 Hz por 18 s)
srv = startServer('C');
checks.subiuC = await waitUp();
ws = await connect();
checks.entrouC = !!(await joinGM(ws));
await warm(ws);
const sentAt = [0]; // sentAt[i] = instante do envio da posição i (x = i/100)
const T = setInterval(() => { const i = sentAt.length; sentAt.push(Date.now()); move(ws, i / 100, 7); }, 50);
await sleep(18000);
clearInterval(T);
const tKill = Date.now();
srv.child.kill('SIGKILL');
const exC = await srv.exited;
let parsedOk = false, xFile = null;
try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); parsedOk = true; xFile = j.scenes[TOKEN.sceneId].entities[TOKEN.id].position[0]; } catch { }
const kFile = xFile === null ? -1 : Math.round(xFile * 100);
const kMin = Math.max(0, sentAt.reduce((acc, t, i) => (i > 0 && t <= tKill - 16000 ? i : acc), 0));
const kMax = sentAt.length - 1;
info.C_enviadas = kMax; info.C_noArquivo = kFile; info.C_minimoEsperado = kMin;
checks.C_arquivoIntegroAposSigkill = parsedOk && exC.sig === 'SIGKILL';
checks.C_nada_perdido_alem_do_teto = kFile >= kMin && kFile <= kMax;
checks.C_gravouAlgumaVez = kFile > 0;
try { ws.close(); } catch { }

const pass = Object.values(checks).every(Boolean);
console.log(JSON.stringify({ pass, checks, info }, null, 1));
process.exit(pass ? 0 : 1);
