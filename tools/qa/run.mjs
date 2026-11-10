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
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--ignore-gpu-blocklist',
    // sem isso o Edge bloqueia ws://localhost em páginas headless
    '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights,LocalNetworkAccessChecksWebSockets'],
});
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
const page = await ctx.newPage();
// V6 (9): a mesa pede confirmação ao sair/recarregar (proteção da aba) — nos testes o "Sair do site?" é aceito
ctx.on('page', p => p.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); }));
page.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); });
const msgs = [];
page.on('console', m => { if (m.type() !== 'debug') msgs.push(`[${m.type()}] ${m.text()}`.slice(0, 400)); });
page.on('pageerror', e => msgs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 4).join('\n')}`));
page.on('requestfailed', r => msgs.push(`[reqfail] ${r.url()} ${r.failure()?.errorText}`));
globalThis.__outDir = outDir;
let result;
try { result = await (await import(pathToFileURL(path.resolve(scriptPath)).href)).default({ page, ctx, browser, base, outDir, msgs }); }
catch (e) { result = { scriptError: String(e.stack || e) }; }
console.log(JSON.stringify({ result, console: msgs }, null, 1));
await browser.close();
