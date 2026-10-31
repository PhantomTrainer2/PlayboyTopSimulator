// Ajudantes dos testes do pacote L (V5): tira de quadros (filmstrip) com o relógio do motor em passo fixo,
// câmera e medição de custo por blocos alternados (efeito ligado × desligado).
import { writeFileSync } from 'node:fs';
import { mainEval } from '../lib.mjs';

export async function ev(page, code, timeout = 60000) {
  const r = await mainEval(page, code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Câmera orbital: alvo T, yaw (graus, 0 = +Z), distância, altura acima do alvo. */
export async function look(page, T, { yaw = 0, dist = 6, height = 1.6, aim = 0.9, wait = 1200 } = {}) {
  return ev(page, `
    const app = window.vtt, T = ${JSON.stringify(T)};
    app.cameras.setMode('orbit'); app.cameras.flight = null;
    const a = ${yaw} * Math.PI / 180;
    app.engine.camera.position.set(T[0] + Math.sin(a) * ${dist}, T[1] + ${height}, T[2] + Math.cos(a) * ${dist});
    app.cameras.controls.target.set(T[0], T[1] + ${aim}, T[2]);
    app.cameras.controls.update();
    await new Promise(r => setTimeout(r, ${wait}));
    return true;`);
}

/**
 * Tira de quadros: troca o relógio do motor por passo fixo (dt), roda `trigger` (JS na página) e copia o canvas logo
 * depois de cada quadro desenhado (a cada `every`), recortando `crop` = [x, y, w, h] (fração da tela). Grava um PNG
 * com os quadros lado a lado em `path`.
 */
export async function filmstrip(page, path, { trigger, n = 8, every = 2, dt = 1 / 60, crop = [0.15, 0.1, 0.6, 0.75], cols = 4, tw = 420, skip = 0 } = {}) {
  const url = await ev(page, `
    const app = window.vtt, cv = app.engine.renderer.domElement;
    const clk = app.engine.clock, orig = clk.getDelta.bind(clk);
    clk.getDelta = () => { orig(); return ${dt}; };
    const C = ${JSON.stringify(crop)}, shots = [];
    const sw = cv.width * C[2], sh = cv.height * C[3], th = Math.round(${tw} * sh / sw);
    try {
      await new Promise(res => {
        let k = 0;
        const off = app.engine.on('rendered', () => {
          const i = k++;
          if (i >= ${skip} && (i - ${skip}) % ${every} === 0) {
            const c = document.createElement('canvas'); c.width = ${tw}; c.height = th;
            c.getContext('2d').drawImage(cv, cv.width * C[0], cv.height * C[1], sw, sh, 0, 0, ${tw}, th);
            shots.push(c);
          }
          if (shots.length >= ${n}) { off(); res(); }
        });
        (async () => { ${trigger} })();
      });
    } finally { clk.getDelta = orig; }
    const rows = Math.ceil(shots.length / ${cols});
    const sheet = document.createElement('canvas'); sheet.width = ${tw} * Math.min(${cols}, shots.length); sheet.height = th * rows;
    const g = sheet.getContext('2d');
    shots.forEach((c, i) => { g.drawImage(c, (i % ${cols}) * ${tw}, Math.floor(i / ${cols}) * th); g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(String(i), (i % ${cols}) * ${tw} + 6, Math.floor(i / ${cols}) * th + 16); });
    return sheet.toDataURL('image/png');`, 60000);
  writeFileSync(path, Buffer.from(url.split(',')[1], 'base64'));
  return true;
}

/**
 * Copia o canvas logo depois do próximo quadro desenhado (sem a interface) e grava PNG em `path`. Devolve a luminância
 * média (0..255) do recorte `crop` = [x, y, w, h] (fração) — para comparar efeito ligado × desligado.
 */
export async function shot(page, path, { crop = [0, 0, 1, 1], frames = 2 } = {}) {
  const r = await ev(page, `
    const app = window.vtt, cv = app.engine.renderer.domElement, C = ${JSON.stringify(crop)};
    const c = document.createElement('canvas'); c.width = cv.width; c.height = cv.height;
    await new Promise(res => { let k = 0; const off = app.engine.on('rendered', () => { if (++k >= ${frames}) { c.getContext('2d').drawImage(cv, 0, 0); off(); res(); } }); });
    const g = c.getContext('2d');
    const x = Math.round(c.width * C[0]), y = Math.round(c.height * C[1]), w = Math.max(1, Math.round(c.width * C[2])), h = Math.max(1, Math.round(c.height * C[3]));
    const d = g.getImageData(x, y, w, h).data; let s = 0;
    for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    return { url: c.toDataURL('image/png'), lum: +(s / (d.length / 4)).toFixed(2) };`, 60000);
  writeFileSync(path, Buffer.from(r.url.split(',')[1], 'base64'));
  return r.lum;
}

/** Trecho de JS (na página, com `st` = app.store): gera o mapa e cria em lotes pequenos, repetindo lote que estourar o
 *  tempo (a GPU desta máquina é dividida com outros testes: um quadro longo atrasa o ack do servidor). */
export const genMap = (type, seed = 7, size = 'small', prep = '') => `
  { const { generateMap } = await import('/js/engine/generators.js');
    const m = generateMap('${type}', { size: '${size}', seed: ${seed} });
    ${prep}
    for (let i = 0; i < m.entities.length; i += 150) {
      const part = m.entities.slice(i, i + 150);
      for (let k = 0; k < 4; k++) { try { await st.createEntities(part); break; } catch (e) { if (k === 3) throw e; await new Promise(r => setTimeout(r, 2500)); } }
    }
    globalThis.__qaMap = m; }`;

/** Trecho de JS: `retry(fn)` repete uma requisição que estourou o tempo (quadro longo de compilação no cliente). */
export const RETRY = `const retry = async (f, n = 4) => { for (let k = 0; ; k++) { try { return await f(); } catch (e) { if (k >= n - 1) throw e; await new Promise(r => setTimeout(r, 2500)); } } };`;
