// V7 Z (persistência da sala): gravação adiada, assíncrona e atômica. Sem navegador (Node puro).
// node tools/qa/tests/v7z_save.mjs  → imprime JSON com pass e checks (leva ~30 s: há esperas de debounce e de teto).
// Usa uma sala real salva pelo código antigo (tools/qa/data3500/rooms/rfh4fyllm.json, 5890 entidades, 12 MB).
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
const here = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..', '..', '..');
const DATA = path.join(here, '..', 'out', 'v7z_save', 'data');
fs.rmSync(DATA, { recursive: true, force: true });
fs.mkdirSync(path.join(DATA, 'rooms'), { recursive: true });
process.env.VTT_DATA = DATA;
const R = await import(url.pathToFileURL(path.join(ROOT, 'server/rooms.js')).href);
const SRC = path.join(here, '..', 'data3500', 'rooms', 'rfh4fyllm.json');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const fileOf = id => path.join(DATA, 'rooms', id + '.json');
const SRC_TEXT = fs.readFileSync(SRC, 'utf8');
// a sala guarda o próprio id dentro do JSON (o arquivo é <id>.json): a cópia precisa trazer o id do novo nome
const copySrc = id => { const st = JSON.parse(SRC_TEXT); st.id = id; fs.writeFileSync(fileOf(id), JSON.stringify(st)); };
const readJson = id => JSON.parse(fs.readFileSync(fileOf(id), 'utf8'));
const checks = {}, info = {};
const t00 = Date.now();

// 1) round-trip: mesmo texto que JSON.stringify (inclusive casos que o JSON descarta/converte)
const weird = { a: 1, b: undefined, c: () => 1, d: NaN, e: new Date(0), f: [1, undefined, () => 1, null, { x: undefined, y: 'é"\n\u2028' }], g: { n: { d: { e: { f: { z: [1, 2, { q: 3 }] } } } } }, h: -0, i: 1e21, j: null, k: [], l: {} };
checks.roundtripCasosEspeciais = (await R.serializeRoomAsync(weird)) === JSON.stringify(weird);
const bigState = JSON.parse(SRC_TEXT);
checks.roundtripSalaGrande = (await R.serializeRoomAsync(bigState)) === JSON.stringify(bigState);

// 2) compatibilidade: sala salva pelo código antigo carrega; a gravação nova tem o mesmo JSON
copySrc('rcompat');
const rc = R.getRoom('rcompat');
checks.carregaSalaAntiga = !!rc && Object.keys(rc.state.scenes).length >= 1;
await R.saveRoomAsync(rc);
const compatText = fs.readFileSync(fileOf('rcompat'), 'utf8');
checks.formatoIdentico = compatText === JSON.stringify(rc.state);
const oldParsed = JSON.parse(SRC_TEXT), newParsed = JSON.parse(compatText);
oldParsed.id = 'rcompat';
checks.conteudoIdentico = Object.keys(oldParsed).filter(k => k !== 'users').every(k => JSON.stringify(oldParsed[k]) === JSON.stringify(newParsed[k]));
info.bytesSalaGrande = compatText.length;

// 3) debounce: só grava 3 s depois da última alteração
const rd = R.createRoom({ name: 'debounce' });
const commitsD = []; const onD = r => { if (r === rd) commitsD.push(Date.now()); }; R.saveListeners.add(onD);
for (let i = 0; i < 10; i++) { rd.state.name = 'd' + i; R.scheduleSave(rd); await sleep(100); }
const lastMutD = Date.now();
await sleep(2000);
checks.debounceNaoGravaCedo = commitsD.length === 0;
await sleep(2000);
checks.debounceGravaDepois = commitsD.length === 1;
const dAfter = commitsD[0] ? commitsD[0] - lastMutD : -1;
info.debounceAposUltimaMsA = dAfter;
checks.debounceJanelaCorreta = dAfter >= 2800 && dAfter <= 3800;
checks.debounceConteudo = readJson(rd.state.id).name === 'd9';

// 4) teto: com edição contínua (a cada 200 ms) grava no máximo 15 s depois da primeira alteração
const rk = R.createRoom({ name: 'teto' });
const commitsK = []; const onK = r => { if (r === rk) commitsK.push(Date.now()); }; R.saveListeners.add(onK);
const firstK = Date.now();
for (let i = 0; Date.now() - firstK < 16500; i++) { rk.state.name = 'k' + i; R.scheduleSave(rk); await sleep(200); }
const primeiraK = commitsK[0] ? commitsK[0] - firstK : -1;
info.tetoPrimeiraGravacaoMs = primeiraK;
info.tetoGravacoesEm16s = commitsK.length;
checks.tetoGravaPrimeiraVez = primeiraK >= 14000 && primeiraK <= 15800;
checks.tetoNaoGravaDemais = commitsK.length === 1;
R.saveListeners.delete(onK); R.saveListeners.delete(onD);
await sleep(3500); // deixa a última edição da sala 'teto' gravar (debounce)

// 5) atomicidade: um leitor olhando o arquivo durante gravações nunca vê texto pela metade
copySrc('ratom');
const ra = R.getRoom('ratom');
let reads = 0, parseErr = 0, busy = 0, stop = false;
const reader = (async () => {
  while (!stop) {
    try { JSON.parse(fs.readFileSync(fileOf('ratom'), 'utf8')); reads++; }
    catch (e) { if (e instanceof SyntaxError) parseErr++; else busy++; }
    await sleep(2);
  }
})();
for (let i = 0; i < 12; i++) { ra.state.name = 'atom' + i; await R.saveRoomAsync(ra); }
stop = true; await reader;
info.leituras = reads; info.leiturasOcupadas = busy;
checks.atomicoSemTextoPelaMetade = parseErr === 0 && reads >= 10;
checks.atomicoSemTmpSobrando = fs.readdirSync(path.join(DATA, 'rooms')).filter(f => f.endsWith('.tmp')).length === 0;

// 6) flush: encerramento assíncrono e síncrono gravam a última alteração sem esperar o debounce
const rf = R.createRoom({ name: 'flush' });
rf.state.name = 'flush-async'; R.scheduleSave(rf);
await R.flushAllAsync();
checks.flushAsyncImediato = readJson(rf.state.id).name === 'flush-async';
rf.state.name = 'flush-sync'; R.scheduleSave(rf);
R.flushAll();
checks.flushSincronoImediato = readJson(rf.state.id).name === 'flush-sync';
const rq = R.createRoom({ name: 'sair' });
rq.state.name = 'ao-sair'; R.scheduleSave(rq);
R.saveRoomIfDirty(rq);
await sleep(400);
checks.gravaAoSairUltimaPessoa = readJson(rq.state.id).name === 'ao-sair';

// 7) sala apagada no meio de uma gravação não volta a existir
copySrc('rdel');
const rdel = R.getRoom('rdel');
rdel.state.name = 'vai-apagar'; R.scheduleSave(rdel);
const pDel = R.saveRoomAsync(rdel);
R.deleteRoom('rdel');
await pDel; await sleep(200);
checks.apagadaNaoVolta = !fs.existsSync(fileOf('rdel'));

// 8) gravação antiga que termina depois de uma síncrona não sobrescreve o estado mais novo
copySrc('rstale');
const rs = R.getRoom('rstale');
const pStale = R.saveRoomAsync(rs);
await sleep(20);
rs.state.name = 'SINCRONA'; R.scheduleSave(rs);
R.saveRoomNow(rs);
await pStale; await sleep(100);
checks.gravacaoAntigaNaoSobrescreve = readJson('rstale').name === 'SINCRONA';

// 9) pedido de gravação durante outra gravação (botão 💾) sai logo depois dela, sem esperar o debounce
copySrc('rforce');
const rf2 = R.getRoom('rforce');
rf2.state.name = 'antes'; R.scheduleSave(rf2);
const pForce = R.saveRoomAsync(rf2);
rf2.state.name = 'pedido-durante'; R.scheduleSave(rf2);
const tForce = Date.now();
R.saveRoomAsync(rf2);
await pForce;
let forceOk = false;
for (let i = 0; i < 40 && !forceOk; i++) { await sleep(50); forceOk = readJson('rforce').name === 'pedido-durante'; }
checks.pedidoDuranteGravacaoSaiLogo = forceOk && Date.now() - tForce < 2500;

info.duracaoS = Math.round((Date.now() - t00) / 1000);
info.saveStats = { saves: R.saveStats.saves, maxSliceMs: +R.saveStats.maxSliceMs.toFixed(2) };
const pass = Object.values(checks).every(Boolean);
console.log(JSON.stringify({ pass, checks, info }, null, 1));
process.exit(pass ? 0 : 1);
