// X9 (P1 ressalva) — pontilhado escuro de perto na flora não-lâmina (trevo, musgo, folhas, pétalas).
// Mede, em fotos de perto da mesma câmera, a proporção de pixels "escuros isolados" na região da flora:
//   pixel de flora = verde (g > r, g >= b) e luminância > 50; escuro isolado = luminância < 0.6 x mediana dos 8 vizinhos e
//   >= 6 dos 8 vizinhos são pixels de flora. taxa = escuros isolados / pixels de flora (recorte 300x240 em volta do alvo).
// Duas leituras por foto: 'full' (cena inteira) e 'iso' (só a camada cover, terreno escondido). Fotos em out/x9_p1/ (ou outDir).
// ENV X9_TAG=antes|depois (prefixo dos arquivos), X9_MAPS=village,japan.
import { joinAsGM } from '../lib.mjs';
import { ev, sleep, setup } from './x5_v1_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import fs from 'node:fs';

async function genMap(page, type, seed) {
  return ev(page, `
    const app = window.vtt, st = app.store; const G = await import('/js/engine/generators.js');
    try { await import('/js/build/themes.js'); await import('/js/build/themeCity.js'); } catch (e) { }
    const m = G.generateMap(${JSON.stringify(type)}, { size: 'small', seed: ${seed} });
    for (let i = 0; i < m.entities.length; i += 120) { const part = m.entities.slice(i, i + 120); for (let k = 0; ; k++) { try { await st.createEntities(part); break; } catch (e) { if (k >= 3) throw e; await new Promise(r => setTimeout(r, 3000)); } } }
    if (m.scene?.bounds) await st.updateScene(st.viewSceneId, { bounds: m.scene.bounds }).catch(() => null);
    await new Promise(r => setTimeout(r, 5000)); return m.entities.length;`, 300000);
}

// roda no navegador: decodifica o PNG e calcula a taxa de pixels escuros isolados no recorte
const ANALYZE = async ({ b64, cx, cy, w, h }) => {
  const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
  const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
  const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
  const x0 = Math.max(1, Math.round(cx - w / 2)), y0 = Math.max(1, Math.round(cy - h / 2)), x1 = Math.min(img.width - 2, x0 + w), y1 = Math.min(img.height - 2, y0 + h);
  const D = g.getImageData(0, 0, img.width, img.height).data, W = img.width;
  const L = (x, y) => { const i = (y * W + x) * 4; return 0.2126 * D[i] + 0.7152 * D[i + 1] + 0.0722 * D[i + 2]; };
  const flora = (x, y) => { const i = (y * W + x) * 4; return D[i + 1] > D[i] && D[i + 1] >= D[i + 2] && L(x, y) > 50; };
  let nFlora = 0, nSpeck = 0;
  const nb = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (flora(x, y)) nFlora++;
    const vals = [], fl = []; let nf = 0;
    for (const [dx, dy] of nb) { const l = L(x + dx, y + dy); vals.push(l); if (flora(x + dx, y + dy)) nf++; }
    if (nf < 6) continue;
    vals.sort((a, b) => a - b); const med = (vals[3] + vals[4]) / 2;
    if (L(x, y) < 0.6 * med) nSpeck++;
  }
  return { nFlora, nSpeck, rate: nFlora ? +(nSpeck / nFlora).toFixed(5) : null };
};

async function phase(page, outDir, tag, mapType, seed, out, pre) {
  const o = out[tag] = {};
  await joinAsGM(page, out.base);
  await setup(page, { Q: 'alta' });
  o.gen = await genMap(page, mapType, seed);
  o.settle = await settleWarm(page, 90000);
  const look = (pos, tgt, wait = 3000) => ev(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update(); await new Promise(r => setTimeout(r, ${wait})); return 1;`, 60000);
  await look([0.1, 14, 18], [0, 0, 0], 7000);
  const pick = await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0], fl = tv.flora;
    const best = { clover: null, moss: null, leaf: null, petal: null }, idx = { clover: 0, moss: 1, leaf: 2, petal: 3 };
    for (const c of fl.cells.values()) { if (!c.cv || c.d > 30) continue; for (const k in idx) { const n = c.cv[idx[k]]; if (n > (best[k]?.n || 0)) best[k] = { n, x: (c.cx + 0.5) * 8, z: (c.cz + 0.5) * 8 }; } }
    for (const k in best) if (best[k]) best[k].y = tv.surfaceHeightAt(best[k].x, best[k].z) ?? 0;
    return best;`);
  o.pick = pick; o.shots = {};
  const proj = (b) => ev(page, `const app = window.vtt, c = app.engine.camera, r = app.engine.renderer.domElement.getBoundingClientRect(); c.updateMatrixWorld(); const v = new (c.position.constructor)(${b.x}, ${b.y + 0.03}, ${b.z}).project(c); return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };`);
  const analyze = async (name, b) => {
    const p = await proj(b);
    const buf = await page.screenshot({ path: `${outDir}/${pre}${tag[0]}-${name}.png` });
    return await page.evaluate(ANALYZE, { b64: buf.toString('base64'), cx: p.x, cy: p.y, w: 300, h: 240 });
  };
  for (const [k, b] of Object.entries(pick)) {
    if (!b) continue;
    for (const [nm, h, dist] of [['rente', 0.55, 1.8], ['perto', 1.0, 1.4], ['longe', 1.5, 2.6]]) {
      await look([b.x + dist * 0.7, b.y + h, b.z + dist * 0.7], [b.x, b.y + 0.02, b.z], 3200);
      const full = await analyze(`${k}-${nm}-full`, b);
      // só a camada cover, sem terreno
      await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; tv.__hl = []; for (const L of tv.flora.layers) if (L.name !== 'cover' && L.mesh.visible) { tv.__hl.push(L.mesh); L.mesh.visible = false; }
        tv.__ht = []; for (const c of tv.root.children) if (c !== tv.floraGroup && c.visible) { tv.__ht.push(c); c.visible = false; } return 1;`);
      await sleep(1200);
      const iso = await analyze(`${k}-${nm}-iso`, b);
      await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0]; for (const m of tv.__hl) m.visible = true; for (const c of tv.__ht) c.visible = true; return 1;`);
      o.shots[`${k}-${nm}`] = { full, iso };
    }
  }
  return o;
}

// A/B de diagnóstico sem tocar no repositório: X9_VAR serve um nature.js alterado pelo roteador do navegador.
const VARIANTS = {
  round: [["float part = vFP.x, u = vFP.y, kind = vFP.w;", "float part = floor(vFP.x + 0.5), u = vFP.y, kind = floor(vFP.w + 0.5);"], ["float pt = vFP.x;", "float pt = floor(vFP.x + 0.5);"]],
};
async function routeVariant(page) {
  const v = process.env.X9_VAR; if (!v) return;
  const src = fs.readFileSync(new URL('../../../public/js/engine/nature.js', import.meta.url), 'utf8');
  let body = src; const pairs = VARIANTS[v] || JSON.parse(process.env.X9_REPL || '[]');
  for (const [a, b] of pairs) { if (!body.includes(a)) throw new Error('variante ' + v + ': trecho nao achado: ' + a.slice(0, 60)); body = body.replace(a, b); }
  await page.route(/\/js\/engine\/nature\.js(\?.*)?$/, r => r.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8', body }));
}
export default async ({ page, base, outDir }) => {
  await routeVariant(page);
  const pre = process.env.X9_TAG ? process.env.X9_TAG + '_' : '';
  const maps = (process.env.X9_MAPS || 'village,japan').split(',');
  const out = { base };
  if (maps.includes('village')) await phase(page, outDir, 'village', 'village', 7, out, pre);
  if (maps.includes('japan')) await phase(page, outDir, 'japan', 'japan-feudal', 5, out, pre);
  // resumo: taxa média de escuros isolados (full e iso) por mapa
  out.summary = {};
  for (const t of ['village', 'japan']) {
    if (!out[t]) continue;
    for (const kind of ['full', 'iso']) {
      let a = 0, b = 0; for (const s of Object.values(out[t].shots)) { a += s[kind].nSpeck; b += s[kind].nFlora; }
      out.summary[`${t}:${kind}`] = { nFlora: b, nSpeck: a, rate: b ? +(a / b).toFixed(5) : null };
    }
  }
  fs.writeFileSync(`${outDir}/${pre}x9_p1.json`, JSON.stringify(out, null, 1));
  return out.summary;
};
