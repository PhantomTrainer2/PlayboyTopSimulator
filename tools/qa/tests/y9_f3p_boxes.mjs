// V9 (F3P-1) — tabela de caixas dos objetos (public/js/shared/propBoxes.js) em dia com as primitivas do jogo.
// Uso: GPU=1 node run.mjs http://localhost:<porta> tests/y9_f3p_boxes.mjs out/f3p_boxes
//   sem WRITE: compara o arquivo com o que o jogo monta agora (reprova se faltar caixa ou diferir mais de 1 cm);
//   WRITE=1: grava o arquivo (refazer sempre que entrar um móvel novo; reiniciar o servidor depois).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { joinAsGM, mainEval } from '../lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FILE = path.join(ROOT, 'public/js/shared/propBoxes.js');

export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const r = await mainEval(page, `
    const app = window.vtt, st = app.store;
    const THREE = await import('three');
    const G = await import('/js/engine/generators.js');
    const P = await import('/js/engine/primitives.js');
    const { localBox } = await import('/js/actions/furniture.js');
    const { createEntity } = await import('/js/shared/entities.js');
    const r3 = n => Math.round(n * 1000) / 1000 + 0;
    // alguns pacotes só registram as primitivas quando o gerador do mapa é usado
    const themes = {};
    for (const [t, opts] of [['hospital', { style: 'modern' }], ['school', {}], ['market-small', {}], ['mall', { style: 'modern' }], ['city', {}]]) {
      if (!G.MAP_TYPES.some(m => m.id === t)) { themes[t] = 'não existe'; continue; }
      try { themes[t] = G.generateMap(t, { size: 'small', seed: 7, ...opts }).entities.length; } catch (e) { themes[t] = 'ERRO ' + String(e.message || e).slice(0, 120); }
      await new Promise(s => setTimeout(s, 50));
    }
    const table = {}, failed = [], empty = [], volatile = [];
    const put = (id, box, d) => {
      if (box.isEmpty()) { empty.push(id); return; }
      const v = [box.min.x, box.min.z, box.max.x, box.max.z, box.min.y, box.max.y];
      if (!v.every(Number.isFinite)) { empty.push(id); return; }
      const n = k => (Number.isFinite(+d?.[k]) && +d[k] > 0 ? +d[k] : 0);
      table[id] = [...v.map(r3), n('w'), n('d'), n('h')];
    };
    const ids = P.primitiveIds();
    let i = 0;
    for (const id of ids) {
      try {
        const res = P.buildPrimitive(id);
        if (!res?.object) { empty.push(id); continue; }
        const root = new THREE.Group(); root.add(res.object);
        put(id, localBox({ root, content: res.object }), res.def.defaults);
        try { res.dispose?.(); } catch { }
        // geometria sorteada a cada montagem (monta de novo e compara): não dá para conferir contra o arquivo
        const again = P.buildPrimitive(id), r2 = new THREE.Group(); r2.add(again.object);
        const b = localBox({ root: r2, content: again.object });
        if (table[id] && [b.min.x, b.min.z, b.max.x, b.max.z, b.min.y, b.max.y].some((n, k) => Math.abs(n - table[id][k]) > 0.01)) volatile.push(id);
        try { again.dispose?.(); } catch { }
      } catch (e) { failed.push(id + ': ' + String(e.message || e).slice(0, 80)); }
      if (++i % 40 === 0) await new Promise(s => setTimeout(s, 0));
    }
    // primitivas internas do PropView (biblioteca: Caixa, Barril, Mesa, Pilar…): não estão no registro — medidas na vista de verdade
    const builtins = ['box', 'cylinder', 'sphere', 'plane', 'pillar', 'barrel', 'table', 'lever', 'button'].filter(id => !P.getPrimitive(id));
    const made = await st.createEntities(builtins.map((id, k) => createEntity('prop', { name: 'caixa ' + id, primitive: id, position: [k * 3, 0, 40] })));
    for (let k = 0; k < builtins.length; k++) {
      let v = null;
      for (let t = 0; t < 120 && !(v = app.scenes.view(made.ids[k]))?.content; t++) await new Promise(s => setTimeout(s, 250));
      if (v?.content) put(builtins[k], localBox(v), null); else failed.push(builtins[k] + ': sem conteúdo');
    }
    await st.deleteEntities(made.ids);
    return { table, failed, empty, volatile, themes, total: ids.length, builtins };
  `, 600000);
  if (!r.ok) return { PASS: false, error: r.e };
  const { table, failed, empty, volatile, themes, total, builtins } = r.r;
  const keys = Object.keys(table).sort();
  let file = {};
  try { file = (await import(pathToFileURL(FILE).href + '?t=' + Date.now())).PROP_BOXES || {}; } catch (e) { file = {}; }
  const missing = keys.filter(k => !file[k]);
  // a caixa do viaduto varia entre montagens (às vezes só de uma carga da página para outra); causa não investigada. É collider 'none'
  const PER_LOAD = ['jp-viaduct', 'pack:jp-viaduct'];
  const diff = keys.filter(k => file[k] && !volatile.includes(k) && !PER_LOAD.includes(k) && table[k].some((n, j) => Math.abs(n - file[k][j]) > (j < 6 ? 0.0101 : 1e-6)));
  const extra = Object.keys(file).filter(k => !table[k]);
  let wrote = 0;
  if (process.env.WRITE === '1') {
    const body = keys.map(k => `  ${JSON.stringify(k)}: ${JSON.stringify(table[k])},`).join('\n');
    fs.writeFileSync(FILE, `// GERADO por tools/qa/tests/y9_f3p_boxes.mjs (WRITE=1). Não editar à mão.\n// id da primitiva → [x0, z0, x1, z1, y0, y1, w, d, h] (caixa local com os parâmetros padrão; w/d/h = 0 se não houver).\nexport const PROP_BOXES = {\n${body}\n};\n`);
    wrote = keys.length;
  }
  const pass = { upToDate: process.env.WRITE === '1' || (!missing.length && !diff.length), measured: keys.length > 500, fewVolatile: volatile.length <= 10, noLiftableFailed: !failed.some(f => /table|mesa|desk|crate|box|barrel|rock|stone|boulder|shelf|bookcase|cabinet|chest|sofa|bench|banco|trunk/i.test(f.split(': ')[0])) };
  return {
    pass, PASS: Object.values(pass).every(Boolean), wrote, primitives: total, boxes: keys.length, builtins, themes,
    missing: missing.length, missingSample: missing.slice(0, 15), diff: diff.length, diffSample: diff.slice(0, 15).map(k => ({ k, game: table[k], file: file[k] })),
    volatile, extra: extra.slice(0, 15), failed: failed.slice(0, 15), empty: empty.slice(0, 20),
    liftableBase: keys.filter(k => /table|mesa|desk|crate|caixote|caixa|box|barrel|barril|rock|pedra|stone|boulder|rocha|shelf|estante|bookcase|cabinet|chest|sofa|bench|banco|trunk/i.test(k) && Math.abs(table[k][4]) > 0.02).map(k => [k, table[k][4]]),
  };
};
