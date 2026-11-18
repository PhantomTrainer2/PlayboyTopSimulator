// Sonda de GPU: node gpuprobe.mjs <args-extra separados por ;> ; imprime renderer WebGL e modo (headless/new).
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(path.join(here, '..', 'package.json'))('patchright');
const extra = (process.argv[2] || '').split(';').filter(Boolean);
const headless = process.argv[3] !== 'headed';
const base = ['--no-sandbox', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({ headless, executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args: [...base, ...extra] });
const page = await browser.newPage();
await page.goto('http://localhost:3530/', { waitUntil: 'domcontentloaded' }).catch(e => console.log('goto', e.message));
const r = await page.evaluate(() => {
  const c = document.createElement('canvas'); const gl = c.getContext('webgl2') || c.getContext('webgl');
  if (!gl) return 'sem webgl';
  const d = gl.getExtension('WEBGL_debug_renderer_info');
  return (d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) + ' | ' + gl.getParameter(gl.VERSION);
});
console.log(JSON.stringify({ extra, headless, r }));
await browser.close();
