// V7 (item 46, pedido Z): ajustes do importador. Importa pela janela (campo de arquivo) o boneco com câmera e luz
// (figure.glb: o arquivo é reexportado sem elas), a textura de 2400 px (bigtex.glb: reduzida para 2048) e a malha
// de 115 mil triângulos (heavy.glb: aviso de peso). Confere o que o servidor guardou e o texto de status.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM } from '../lib.mjs';
import { ev, sleep } from './v5k_lib.mjs';

const FX = fileURLToPath(new URL('../fixtures/', import.meta.url));
const waitStatus = `for (let i = 0; i < 200; i++) { const t = document.querySelector('.glb-status')?.textContent || ''; if (/importado|⚠️|maior|Falha|triângulos|pequeno|Formato|Não/.test(t) && !/Analisando|Enviando|Lendo|Ajustando/.test(t)) return t; await new Promise(r => setTimeout(r, 200)); } return document.querySelector('.glb-status')?.textContent || '';`;

export default async ({ page, base, msgs }) => {
  const out = {};
  await joinAsGM(page, base);
  await ev(page, `window.vtt.glbImport.open({}); await new Promise(r => setTimeout(r, 400)); return 1;`);
  const doFile = async (name, ms = 120000) => {
    await page.setInputFiles('input[type=file][accept*="glb"]', path.join(FX, name));
    await sleep(500);
    return ev(page, waitStatus, ms);
  };
  out.figStatus = await doFile('figure.glb');
  out.bigtexStatus = await doFile('bigtex.glb');
  out.heavyStatus = await doFile('heavy.glb', 180000);
  out.assets = await ev(page, `return window.vtt.store.state.assets.filter(x => x.folder === 'Modelos 3D').map(a => ({ name: a.name, size: a.size, tris: a.model?.tris, tex: a.model?.textures, clips: a.model?.clips?.length, h: a.model?.height }));`);
  const orig = { 'figure.glb': 3584, 'bigtex.glb': 23112, 'heavy.glb': 2079948 };
  out.reexported = out.assets.map(a => ({ name: a.name, changed: a.size !== orig[a.name] }));
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 5);
  await page.screenshot({ path: `${(globalThis.__outDir || '.')}/z-fix-biblioteca.png` }).catch(() => { });
  out.pass = out.assets.length === 3 && out.reexported.find(r => r.name === 'figure.glb')?.changed === true
    && out.reexported.find(r => r.name === 'bigtex.glb')?.changed === true
    && /triângulos/.test(out.heavyStatus) && /importado/.test(out.figStatus) && !out.errors.length;
  return out;
};
