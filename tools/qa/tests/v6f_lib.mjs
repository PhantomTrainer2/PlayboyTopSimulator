// Ajudantes dos testes do pacote F (V6 — modelos 3D das montarias): versão "antes" (ORIG=1 serve a cópia guardada em
// tools/qa/v6/f_orig), câmera orbital por espécie, captura do canvas (sem a interface) e folha de contato.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ev, sleep } from './v5k_lib.mjs';
import { sheet } from './v6b_lib.mjs';
export { ev, sleep, sheet };

const here = path.dirname(fileURLToPath(import.meta.url));
export const ORIG_DIR = path.resolve(here, '..', 'v6', 'f_orig');

/** ORIG=1: serve os arquivos das montarias de antes das mudanças (inclusive importados com ?v=). */
export async function origRoute(page) {
  for (const f of ['mounts.js', 'psychic.js']) {
    const body = fs.readFileSync(path.join(ORIG_DIR, f), 'utf8');
    await page.route(u => u.pathname.endsWith('/js/vehicles/' + f), route => route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body }));
  }
}

/** Câmera orbital: alvo T (pés), yaw em graus (0 = de frente, +Z), distância horizontal, altura da câmera e do alvo. */
export async function cam(page, T, { yaw = 0, dist = 6, height = 1.2, tY = 0.9, wait = 600 } = {}) {
  return ev(page, `const app = window.vtt, T = ${JSON.stringify(T)};
    app.cameras.setMode('orbit'); app.cameras.flight = null;
    const a = ${yaw} * Math.PI / 180;
    app.engine.camera.position.set(T[0] + Math.sin(a) * ${dist}, T[1] + ${height}, T[2] + Math.cos(a) * ${dist});
    app.cameras.controls.target.set(T[0], T[1] + ${tY}, T[2]);
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, ${wait}));
    return true;`);
}

/** Copia o canvas 3D logo depois de um quadro (recorte central com proporção w:h) → base64 JPEG. */
export async function grabCanvas(page, { w = 400, h = 320, frac = 0.92 } = {}) {
  const url = await ev(page, `const app = window.vtt, cv = app.engine.renderer.domElement;
    const c = document.createElement('canvas'); c.width = ${w}; c.height = ${h};
    await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= 2) {
      const sh = cv.height * ${frac}, sw = Math.min(cv.width, sh * ${w / h});
      c.getContext('2d').drawImage(cv, (cv.width - sw) / 2, (cv.height - sh) / 2, sw, sh, 0, 0, ${w}, ${h}); off(); res(); } }); });
    return c.toDataURL('image/jpeg', 0.88);`);
  return url.split(',')[1];
}

/** Ângulos da folha: [rótulo, yaw, distância×h, altura×h, alvo×h]. */
export const ANGLES = [
  ['frente', 0, 2.6, 0.55, 0.55], ['¾ frente', 45, 2.6, 0.55, 0.55], ['lado', 90, 2.6, 0.5, 0.55], ['¾ trás', 135, 2.6, 0.55, 0.55],
  ['trás', 180, 2.6, 0.55, 0.55], ['outro lado', 270, 2.6, 0.5, 0.55], ['de cima', 60, 1.3, 2.4, 0.45], ['baixo-lado', 110, 2.4, 0.12, 0.6],
];

export const SPECIES_LIST = [
  // [rótulo, espécie, parâmetros, primitiva do objeto montável]
  ['cavalo', 'horse', { coat: 'baio', tack: 'medieval' }, 'mount:horse'],
  ['mula', 'donkey', { coat: 'cinza', tack: 'moderna' }, 'mount:donkey'],
  ['camelo', 'camel', { coat: 'areia', tack: 'moderna' }, 'mount:camel'],
  ['lobo', 'wolf', { coat: 'lobo', tack: 'moderna' }, 'mount:wolf'],
  ['urso', 'bear', { coat: 'urso', tack: 'guerra' }, 'mount:bear'],
  ['elefante', 'elephant', { coat: 'elefante' }, 'mount:elephant'],
  ['mamute', 'mammoth', { coat: 'mamute', tack: 'nenhum' }, 'mount:psychic-elephant'],
];
export const VARIANTS = [
  ['cavalo-guerra', 'horse', { coat: 'preto', tack: 'guerra' }],
  ['cavalo-moderno', 'horse', { coat: 'tordilho', tack: 'moderna' }],
  ['cavalo-malhado', 'horse', { coat: 'malhado', tack: 'moderna' }],
  ['cavalo-alazao', 'horse', { coat: 'alazao', tack: 'nenhum' }],
  ['urso-polar', 'bear', { coat: 'urso-polar', tack: 'nenhum' }],
];

export function writeB64(file, b64) { fs.writeFileSync(file, Buffer.from(b64, 'base64')); }
