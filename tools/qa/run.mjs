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
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.EDGE || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', ...(process.env.SW === '1' ? ['--use-angle=swiftshader', '--use-gl=angle'] : []), ...(process.env.GPU === '1' ? ['--use-angle=d3d11', '--enable-gpu-rasterization'] : []), '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--ignore-gpu-blocklist',
    // sem isso o Edge bloqueia ws://localhost em páginas headless
    '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,LocalNetworkAccessChecksWebSockets'],
});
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
