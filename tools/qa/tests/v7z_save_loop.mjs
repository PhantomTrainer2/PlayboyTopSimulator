// V7 Z (persistência): bloqueio do event loop durante edição contínua numa sala grande (5890 entidades na cena
// maior; o arquivo tem 17.206 entidades em 3 cenas, 12,5 MB).
// node tools/qa/tests/v7z_save_loop.mjs [segundos=20]  → JSON com pass. Sem navegador (Node puro).
// Fase 1 (realista): move um token 20 vezes por segundo e chama scheduleSave (como o handler token.move).
// Fase 2 (pior caso): o mesmo, com uma gravação forçada a cada 600 ms (a cadência antiga). Cada gravação tem a
//   sua janela [início, fim]; mede-se o maior intervalo do laço de eventos dentro da janela. O p99 é sobre as gravações.
// Sonda: setImmediate em laço. Ruído da máquina aparece também FORA das janelas; é comparado com dentro delas.
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const DATA = path.join(here, '..', 'out', 'v7z_save', 'loop');
const DUR = +(process.argv[2] || 20);
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(path.join(DATA, 'rooms'), { recursive: true });
const SRC = path.join(here, '..', 'data3500', 'rooms', 'rfh4fyllm.json');
const st = JSON.parse(fs.readFileSync(SRC, 'utf8')); st.id = 'rloop';
fs.writeFileSync(path.join(DATA, 'rooms', 'rloop.json'), JSON.stringify(st));
process.env.VTT_DATA = DATA;
const R = await import(url.pathToFileURL(path.join(ROOT, 'server/rooms.js')).href);
const room = R.getRoom('rloop');
const scenesInfo = Object.values(room.state.scenes).map(s => Object.keys(s.entities || {}).length);
const scene = Object.values(room.state.scenes).sort((a, b) => Object.keys(b.entities || {}).length - Object.keys(a.entities || {}).length)[0];
const ents = Object.values(scene.entities);
const tok = ents.find(e => e.kind === 'token') || ents[0];
const sleep = ms => new Promise(r => setTimeout(r, ms));

// sonda: guarda só as voltas com intervalo > 1 ms (guardar todas gera milhões de objetos e GC que a própria sonda causa)
const samples = []; let probing = false, lastT = performance.now(), turns = 0;
const spin = () => { const n = performance.now(); if (probing) { turns++; const g = n - lastT; if (g > 1) samples.push([n, g]); } lastT = n; setImmediate(spin); };
setImmediate(spin);
const maxGapIn = (a, b) => { let m = 0; for (const [t, g] of samples) if (t >= a && t <= b && g > m) m = g; return m; };
const q = (arr, p) => { const s = arr.slice().sort((x, y) => x - y); return s.length ? +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2) : null; };

let k = 0;
const edit = () => { tok.position = [Math.sin(k / 20) * 5, 0, (k++ % 100) * 0.05]; R.scheduleSave(room); };

// Fase 1
await sleep(400);
const commits = []; const onC = r => { if (r === room) commits.push(performance.now()); }; R.saveListeners.add(onC);
R.saveStats.maxSliceMs = 0;
samples.length = 0; turns = 0; probing = true;
const iv1 = setInterval(edit, 50);
await sleep(DUR * 1000);
clearInterval(iv1);
await sleep(4500); // a última edição grava no debounce (3 s)
probing = false;
const fase1 = { voltas: turns, gravacoes: commits.length, intervaloMedioMs: commits.length > 1 ? Math.round((commits.at(-1) - commits[0]) / (commits.length - 1)) : null, bloqueioSliceMaxMs: +R.saveStats.maxSliceMs.toFixed(2), voltasAcima16ms: samples.filter(([, g]) => g > 16).length };
R.saveListeners.delete(onC);

// Fase 2 (pior caso): gravação forçada a cada 600 ms, com janela por gravação
await sleep(300);
samples.length = 0; turns = 0; probing = true; R.saveStats.maxSliceMs = 0;
const windows = [];
const iv2 = setInterval(edit, 50);
const forcer = setInterval(async () => {
  if (room.saving) return;
  const a = performance.now();
  await R.saveRoomAsync(room);
  windows.push([a, performance.now()]);
}, 600);
await sleep(DUR * 1000);
clearInterval(forcer); clearInterval(iv2);
await sleep(1500);
probing = false;
const perSave = windows.map(([a, b]) => maxGapIn(a, b));
const insideIdx = new Set(); samples.forEach(([t], i) => { if (windows.some(([a, b]) => t >= a && t <= b)) insideIdx.add(i); });
const outsideAbove = samples.filter(([, g], i) => g > 16 && !insideIdx.has(i)).length;
const fase2 = {
  gravacoes: windows.length,
  duracaoGravacaoMedBlocoMs: windows.length ? +(windows.reduce((s, [a, b]) => s + (b - a), 0) / windows.length).toFixed(0) : null,
  bloqueioPorGravacaoP50Ms: q(perSave, 0.5), bloqueioPorGravacaoP99Ms: q(perSave, 0.99), bloqueioPorGravacaoMaxMs: q(perSave, 1),
  bloqueioSliceMaxMs: +R.saveStats.maxSliceMs.toFixed(2),
  voltasAcimaDe16msDentroDasGravacoes: samples.filter(([, g], i) => g > 16 && insideIdx.has(i)).length,
  voltasAcimaDe16msForaDasGravacoes: outsideAbove,
};

const out = {
  entidadesPorCena: scenesInfo, entidadesNaCenaMaior: ents.length,
  bytesSala: fs.statSync(path.join(DATA, 'rooms', 'rloop.json')).size,
  fase1_debounce_20Hz: fase1,
  fase2_gravacao_a_cada_600ms_20Hz: fase2,
};
const pass = fase1.bloqueioSliceMaxMs < 16 && fase2.bloqueioSliceMaxMs < 16 && fase2.bloqueioPorGravacaoP99Ms < 16 && fase1.gravacoes >= 1;
out.pass = pass;
console.log(JSON.stringify(out, null, 1));
process.exit(pass ? 0 : 1);
