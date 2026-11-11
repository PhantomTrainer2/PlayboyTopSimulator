// V7 pacote V4 (bloco 3) — draw calls e ms por quadro do Japão feudal e de Tóquio, contra o "antes" e contra a cidade
// moderna do mesmo tamanho. Mesma semente, qualidade "alta" (ou Q), duas vistas (topo e meia altura).
// TYPE=japan-feudal|japan-modern|city SIZE=medium|large SEED=4 Q=alta TAG=depois|antes ORIG=1
// ORIG=1 serve o "antes": os arquivos não existem no HEAD (git), então tira do código atual, em memória, o que a V4
// acrescentou (import/chamadas de becos/poças/semáforos; ferreiro extra; cerca e trilha do cemitério).
// pass = sem erro de página e números medidos para o tipo pedido.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS, routeSwap } from './v6d_lib.mjs';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const NL = String.fromCharCode(10);

function lerFonte(rel) {
  return readFileSync(path.join(ROOT, 'public/js', rel), 'utf8').split(String.fromCharCode(13, 10)).join(NL);
}

/** Corpo "antes" de um arquivo de tema (sem o que a V4 acrescentou). */
function antesBody(rel) {
  let s = lerFonte(rel);
  if (rel === 'build/themeCity.js') {
    const lines = s.split(NL).filter(l => !l.startsWith("import { tokyoAlleys, tokyoRoadExtras, tokyoTrafficLights }"));
    s = lines.join(NL);
    s = s.replace('  tokyoAlleys(ctx, put);' + NL + '  tokyoRoadExtras(ctx, put);' + NL + '  tokyoTrafficLights(ctx, put);' + NL, '');
  }
  if (rel === 'build/themeFeudal.js') {
    const lines = s.split(NL);
    const out = [];
    let skip = false;
    for (const l of lines) {
      if (l.startsWith('      // V7 (V4): o ferreiro')) {
        out.push('      // V7 (V3, bloco 1): ferreiro batendo na bigorna dentro da forja');
        out.push('      const fr = rooms.find(r => r.type === \'jp-forge\');');
        out.push('      if (fr && !F.full) F.add((fr.x0 + fr.x1) / 2, fr.y, fr.z0 + (fr.z1 - fr.z0) * 0.3, { role: \'smith\', name: `${F.first(false)} (ferreiro)`, groupId: gid });');
        continue;
      }
      if (l.startsWith('      // V7 (V4): cerca baixa')) skip = true;
      if (!skip) out.push(l);
      if (skip && l.includes('r3(near[1])')) skip = false;
    }
    s = out.join(NL);
  }
  return s;
}

async function antesRoute(page) {
  await page.route('**/js/build/theme*.js', async (route) => {
    const rel = new URL(route.request().url()).pathname.replace(/^\/js\//, '');
    if (rel === 'build/themeCity.js' || rel === 'build/themeFeudal.js') {
      return route.fulfill({ status: 200, contentType: 'application/javascript; charset=utf-8', body: antesBody(rel) });
    }
    return route.continue();
  });
}

export default async ({ page, base, outDir, msgs }) => {
  const TYPE = process.env.TYPE || 'japan-feudal', SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4);
  const Q = process.env.Q || 'alta', TAG = process.env.TAG || 'x';
  const ORIG = process.env.ORIG === '1';
  // V7 (V4, 3): LOTPROPS=1 serve o lote com pisos/telhados ligado (teste A/B: LOT_PROPS em engine/staticLots.js)
  const LSW = [];
  if (process.env.LOTPROPS === '1') LSW.push(['const LOT_PROPS = false;', 'const LOT_PROPS = true;']);
  // V7 (V4, 3): NOFUSE=1 tira a fusão de peças estáticas dos carros (A/B de chamadas)
  const VSW = process.env.NOFUSE === '1' ? [['if (fuse) fuseCar(root, res.parts); // V7 (V4, 3)', '']] : [];
  const SW = {}; if (LSW.length) SW['engine/staticLots.js'] = LSW; if (VSW.length) SW['vehicles/catalog.js'] = VSW;
  if (Object.keys(SW).length) await routeSwap(page, SW);
  if (ORIG) await antesRoute(page);
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  const out = { TYPE, SIZE, SEED, Q, TAG, ORIG, views: {} };
  const res = (await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('${TYPE}', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map, E = m.entities;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const props = E.filter(e => e.kind === 'prop'), toks = E.filter(e => e.kind === 'token');
    const B0 = m.scene.bounds;
    window.__t.bounds = B0;
    return { n: E.length, genMs: g.genMs, createMs: g.createMs, bounds: B0.size, npcs: toks.length,
      smiths: toks.filter(e => e.npc?.role === 'smith').length, fences: props.filter(p => p.primitive === 'fence').length,
      kinds: t.count(E) };`, 900000));
  out.counts = res.r || { error: String(res.e || '').slice(0, 400) };
  if (!res.r) return out;
  await page.waitForTimeout(+(process.env.WAIT || 25000)); // a cidade aparece aos poucos (gráficos em fatias)
  // V7 (V4, 1): LOTS=1 liga o lote de paredes (o preset de qualidade o desliga: staticLots:false)
  if (process.env.LOTS === '0' || process.env.LOTS === '1') await mainEval(page, `window.vtt.engine.settings.staticLots = ${process.env.LOTS === '1'}; await window.__t.sleep(2500); return 1;`, 60000);
  const B = (await mainEval(page, 'return window.__t.bounds;')).r, S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
  const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6] };
  for (const [k, c] of Object.entries(VIEWS)) {
    out.views[k] = (await mainEval(page, `const t = window.__t; t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(2500); return await t.measure(120);`, 180000)).r;
    await page.screenshot({ path: `${outDir}/d_${TAG}_${TYPE}_${SIZE}_${k}.png` });
  }
  // V7 (V4, 3): estado do lote de paredes no fim (ligado? desligado pela proteção? quantos lotes?)
  out.lots = (await mainEval(page, `const L = window.vtt.scenes._lots; return L ? { on: L.on, enabled: L.enabled, off: L.off, offReason: L.offReason, batches: L.batches.size, units: L.units.size, dirty: L.dirty.size } : { none: true };`)).r;
  out.errors = msgs.filter(m => /pageerror/i.test(m)).slice(0, 6);
  out.pass = !out.errors.length && !!out.views.top?.frame && !!out.views.mid?.frame;
  return out;
};
