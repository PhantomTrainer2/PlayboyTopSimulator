// Roda um teste no Edge headless: node run.mjs <base> <script.mjs> <pastaSaida>
// O script exporta default async ({ page, ctx, browser, base, outDir, msgs }) => resultado (impresso como JSON).
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(path.join(here, 'package.json'))('patchright');
const [base, scriptPath, outDir = path.join(here, 'out')] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
// Limite de recursos: só UM teste de navegador por vez em todo o computador (vários agentes rodam em paralelo).
// Trava por pasta (tools/qa/out/.browser.lock) com o pid do dono; trava de processo morto é retomada. QA_NOLOCK=1 desliga.
import { mkdirSync as _mk, writeFileSync as _wf, readFileSync as _rf, rmSync as _rm, existsSync as _ex, readdirSync as _ls } from 'node:fs';
const lockDir = path.join(here, 'out', '.browser.lock');
async function takeLock() {
  if (process.env.QA_NOLOCK === '1') return;
  mkdirSync(path.join(here, 'out'), { recursive: true });
  const t0 = Date.now(); let warned = false;
  // V9: ordem de chegada. Cada execução deixa uma senha (hora-pid) em out/.fila; só a mais antiga ainda viva tenta pegar a trava.
  const queue = path.join(here, 'out', '.fila'), mine = `${t0}-${process.pid}`;
  mkdirSync(queue, { recursive: true }); _wf(path.join(queue, mine), '');
  const leave = () => { try { _rm(path.join(queue, mine), { force: true }); } catch { } };
  process.on('exit', leave);
  const myTurn = () => {
    for (const f of _ls(queue).sort((x, y) => parseInt(x) - parseInt(y) || (x < y ? -1 : 1))) {
      if (f === mine) return true;
      try { process.kill(Number(f.split('-')[1]), 0); return false; } catch { try { _rm(path.join(queue, f), { force: true }); } catch { } }
    }
    return true;
  };
  for (;;) {
    if (!myTurn()) { if (!warned) { console.error('[run] aguardando a vez (fila)...'); warned = true; } await new Promise(r => setTimeout(r, 1500)); continue; }
    try { _mk(lockDir); _wf(path.join(lockDir, 'pid'), String(process.pid)); leave(); break; }
    catch {
      let alive = false;
      try { const pid = Number(_rf(path.join(lockDir, 'pid'), 'utf8')); if (pid) { process.kill(pid, 0); alive = true; } } catch { }
      let old = false; try { old = Date.now() - (await import('node:fs')).statSync(lockDir).mtimeMs > 40 * 60 * 1000; } catch { }
      if (!alive || old) { try { _rm(lockDir, { recursive: true, force: true }); } catch { } continue; }
      if (!warned) { console.error('[run] aguardando a vez (outro teste de navegador está rodando; limite de recursos)...'); warned = true; }
      await new Promise(r => setTimeout(r, 2000 + Math.random() * 2000));
    }
  }
  const free = () => { try { if (_rf(path.join(lockDir, 'pid'), 'utf8') === String(process.pid)) _rm(lockDir, { recursive: true, force: true }); } catch { } };
  process.on('exit', free); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { free(); process.exit(1); });
}
// V9: com um jogo do dono aberto nenhum teste roda. Antes de entrar na fila, espera; se o jogo abre no meio, o teste para na hora
// (código 75, sem resultado) para ser repetido depois. QA_JOGO=1 desliga.
import { execFile as _ef } from 'node:child_process';
const gameOpen = () => new Promise(r => (process.env.QA_JOGO === '1' ? r(false) : _ef('tasklist', ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 1 << 24 }, (e, o) => r(!e && /^"(cs2|RaymanLegends[^"]*|League of Legends|VALORANT-Win64-Shipping)\.exe"/im.test(o)))));
for (;;) {
  for (let warned = false; await gameOpen(); await new Promise(r => setTimeout(r, 30000))) if (!warned) { console.error('[run] jogo aberto: esperando fechar...'); warned = true; }
  await takeLock();
  if (!await gameOpen()) break;
  _rm(lockDir, { recursive: true, force: true });   // abriu enquanto esperava na fila: devolve a vez
}
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', ...(process.env.SW === '1' ? ['--use-angle=swiftshader', '--use-gl=angle'] : []), ...(process.env.GPU === '1' ? ['--use-angle=d3d11', '--enable-gpu-rasterization'] : []), '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--ignore-gpu-blocklist',
    // sem isso o Edge bloqueia ws://localhost em páginas headless
    '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,LocalNetworkAccessChecksWebSockets'],
});
const gameWatch = setInterval(async () => {
  if (!await gameOpen()) return;
  clearInterval(gameWatch); console.error('[run] jogo aberto no meio do teste: parei; repita depois (código 75)');
  setTimeout(() => process.exit(75), 4000); await browser.close().catch(() => { }); process.exit(75);
}, 8000);
gameWatch.unref();
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
const page = await ctx.newPage();
// K3: GLPROBE=1 liga a sonda de WebGL (engine/glProbe.js) pelo localStorage antes de qualquer página
if (process.env.GLPROBE === '1') await ctx.addInitScript(() => { try { localStorage.setItem('vtt:glProbe', '1'); } catch { } });
// K7: Q=media|alta|ultra aplica o preset gráfico assim que o app sobe (vale para testes que não leem Q sozinhos;
// o padrão do app é 'alta'). Aplicar o mesmo preset de novo não dispara overlay.
if (process.env.Q) await ctx.addInitScript((Q) => {
  const t = setInterval(() => {
    const app = window.vtt; if (!app?.engine) return; clearInterval(t);
    import('/js/engine/renderer.js').then(R => app.engine.applyGraphics({ ...app.engine.settings, ...R.QUALITY_PRESETS[Q], preset: Q })).catch(() => { });
  }, 100);
}, process.env.Q);
// V6 (9): a mesa pede confirmação ao sair/recarregar (proteção da aba) — nos testes o "Sair do site?" é aceito
ctx.on('page', p => p.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); }));
page.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
const msgs = [];
page.on('console', m => { if (m.type() !== 'debug') msgs.push(`[${m.type()}] ${m.text()}`.slice(0, 400)); });
page.on('pageerror', e => msgs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 4).join('\n')}`));
page.on('requestfailed', r => msgs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText}`));
globalThis.__outDir = outDir;
let result;
if (process.env.GPU === '1') {
  await page.goto(base + '/?room=' + 'x', { waitUntil: 'domcontentloaded' }).catch(() => {});
  const rend = await page.evaluate(() => { const c = document.createElement('canvas'); const g = c.getContext('webgl2'); const d = g && g.getExtension('WEBGL_debug_renderer_info'); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'sem webgl'; });
  if (/swiftshader/i.test(rend) || rend === 'sem webgl') { console.log(JSON.stringify({ gpuCheck: 'FALHOU', renderer: rend })); await browser.close(); process.exit(2); }
  globalThis.__gpu = rend;
}
try { result = await (await import(pathToFileURL(path.resolve(scriptPath)).href)).default({ page, ctx, browser, base, outDir, msgs }); }
catch (e) { result = { scriptError: String(e.stack || e) }; }
if (process.env.GLPROBE === '1') { try { const { mainEval } = await import('./lib.mjs'); globalThis.__probe = (await mainEval(page, 'return window.__glProbe ? JSON.parse(JSON.stringify(window.__glProbe)) : null;', 30000)).r; } catch (e) { globalThis.__probe = { err: String(e) }; } }
console.log(JSON.stringify({ glprobe: globalThis.__probe ?? null, sw: process.env.SW === '1', gpu: process.env.GPU === '1', renderer: globalThis.__gpu || null, result, console: msgs }, null, 1));
await browser.close();
