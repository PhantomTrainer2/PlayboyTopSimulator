// V5 pacote T1 — formatos (58): planta 2D (drawLayout do diálogo) de cidades e vilas, 3 sementes por tamanho e todos os
// formatos, numa folha de contato por tipo. Confere por código: construções pedidas colocadas, formatos diferentes
// entre sementes (assinatura da planta) e contadores respeitados. TYPES=city,village (padrão: os 4 tipos).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  const TYPES = (process.env.TYPES || 'city,village,horror-village,horror-city').split(',');
  const out = { sheets: {} };
  for (const type of TYPES) {
    out.sheets[type] = (await mainEval(page, `
      const t = window.__t;
      const G = await t.mods();
      const { drawLayout } = await import('/js/ui/generatorDialog.js');
      const meta = G.MAP_TYPES.find(m => m.id === '${type}');
      const rows = [];
      for (const size of ['small', 'medium', 'large']) for (const seed of [11, 22, 33]) rows.push({ size, seed });
      for (const [lay] of (meta.layouts || [])) rows.push({ size: 'medium', seed: 5, layout: lay });
      const N = rows.length, cols = 6, cell = 300;
      const sheet = document.createElement('canvas'); sheet.width = cols * cell; sheet.height = Math.ceil(N / cols) * (cell + 18);
      const g = sheet.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, sheet.width, sheet.height);
      const info = [];
      for (let k = 0; k < N; k++) {
        const r = rows[k];
        const t0 = performance.now();
        const m = G.generateMap('${type}', { size: r.size, seed: r.seed, layout: r.layout, night: false });
        const ms = Math.round(performance.now() - t0);
        const cv = document.createElement('canvas'); cv.style.width = cell + 'px'; document.body.append(cv);
        drawLayout(cv, m.entities, 0);
        g.drawImage(cv, (k % cols) * cell, Math.floor(k / cols) * (cell + 18), cell, cell);
        cv.remove();
        g.fillStyle = '#fff'; g.font = '12px sans-serif';
        g.fillText(r.size + ' #' + r.seed + ' ' + (m.city?.layout || '') + ' ' + m.entities.length, (k % cols) * cell + 4, Math.floor(k / cols) * (cell + 18) + cell + 13);
        // assinatura do formato: quadras/estradas em grade grossa de 8 m
        const sig = new Set();
        for (const e of m.entities) if (e.kind === 'prop' && e.primitive === 'floor' && /Rua|Calçada/.test(e.name)) sig.add(Math.round(e.position[0] / 8) + ',' + Math.round(e.position[2] / 8));
        for (const e of m.entities) if (e.kind === 'terrain') for (const op of e.ops || []) if (op.op === 'stroke' && op.layer === 'dirt') for (const p of op.points || []) sig.add(Math.round(p[0] / 8) + ',' + Math.round(p[1] / 8));
        const tokens = m.entities.filter(e => e.kind === 'token');
        info.push({ ...r, ms, n: m.entities.length, layout: m.city?.layout, placed: m.city?.placed, wanted: m.city?.wanted, npcs: tokens.length, sig: [...sig].sort().join(';').length + ':' + [...sig].length, hash: [...sig].sort().join(';') });
      }
      window.__sheet = sheet.toDataURL('image/png');
      // formatos diferentes: assinaturas distintas entre as 3 sementes de cada tamanho
      const distinct = {};
      for (const size of ['small', 'medium', 'large']) distinct[size] = new Set(info.filter(i => i.size === size && !i.layout?.startsWith?.('_') && i.seed !== 5).map(i => i.hash)).size;
      return { info: info.map(({ hash, ...x }) => x), distinct };`, 300000)).r;
    const data = (await mainEval(page, `return window.__sheet;`, 60000)).r;
    const buf = Buffer.from(data.split(',')[1], 'base64');
    (await import('node:fs')).writeFileSync(`${outDir}/t_shapes_${type}.png`, buf);
  }
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = !out.errors.length && Object.values(out.sheets).every(s => s && Object.values(s.distinct).every(n => n === 3) && s.info.every(i => i.placed === i.wanted));
  return out;
};
