// V7-Q (Bug.jpeg): "criação de mapas por imagem não funciona". Faz como o usuário: aba 🏗️ Construir → 🖼️ Planta de
// imagem → escolhe o arquivo (setInputFiles no <input type=file>) → prévia → "🧱 Criar mapa da planta" → olha a cena.
// Imagens: battlemap colorida de casa e masmorra de fundo preto desenhadas aqui (com gabarito: paredes/portas) +
// imagens reais se existirem em out/v7q_img/ (cavern.png, ddo_riddle.png, sample_floor.jpg, handdungeon.jpg).
// Métricas no gabarito: prec = parte das paredes criadas que fica a ≤ 0,5 m de uma parede do desenho; rec = parte das
// paredes do desenho cobertas; portas achadas; vãos de porta tapados por parede.
// IMGS=house,dungeon,cavern,... (padrão: todas) · CREATE=0 só prévia.
import { mainEval, joinAsGM } from '../lib.mjs';
import { MAP_IMAGES, METRICS } from './v7q_maplib.mjs';
import { writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async ({ page, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  await mainEval(page, MAP_IMAGES); await mainEval(page, METRICS);
  const list = [];
  for (const k of ['house', 'dungeon']) {
    const r = await mainEval(page, `const m = window.__qaMaps.${k}(); (window.__qaGT ||= {})['${k}'] = m; return { url: m.canvas.toDataURL('image/png'), wm: m.wm };`);
    const p = path.join(outDir, `${k}.png`);
    writeFileSync(p, Buffer.from(r.r.url.split(',')[1], 'base64'));
    list.push({ name: k, file: p, gt: true });
  }
  for (const f of ['cavern.png', 'ddo_riddle.png', 'sample_floor.jpg', 'handdungeon.jpg']) {
    const p = path.join(here, '..', 'out', 'v7q_img', f);
    if (existsSync(p)) list.push({ name: f.replace(/\..*$/, ''), file: p });
  }
  const want = (process.env.IMGS || '').split(',').filter(Boolean);
  const todo = want.length ? list.filter(x => want.includes(x.name)) : list;
  const create = process.env.CREATE !== '0';
  // aba Construir
  const open = await mainEval(page, `
    const btn = [...document.querySelectorAll('.sidebar button, .sidebar [role=tab]')].find(b => /Construir/.test(b.title || b.textContent || ''));
    btn?.click(); await new Promise(r => setTimeout(r, 900));
    const sec = [...document.querySelectorAll('.lp-section')].find(s => /Planta de imagem/.test(s.textContent));
    let el = sec, inp = null; for (let i = 0; i < 4 && el; i++) { el = el.nextElementSibling; if (el?.matches?.('input[type=file]')) { inp = el; break; } }
    if (inp) inp.dataset.qaImg = '1';
    sec?.scrollIntoView();
    return { found: !!btn, sec: !!sec, inp: !!inp };`);
  const out = { open: open.r, maps: {} };
  if (!open.r?.inp) return { ...out, pass: false };
  const homeScene = (await mainEval(page, `return window.vtt.store.viewSceneId;`)).r;
  for (const it of todo) {
    const res = { };
    await mainEval(page, `window.vtt.store.viewScene('${homeScene}'); return true;`);
    await sleep(800);
    await page.setInputFiles('input[data-qa-img]', it.file);
    // espera a prévia terminar (texto da estatística)
    const stat = await mainEval(page, `
      const sec = [...document.querySelectorAll('.lp-section')].find(s => /Planta de imagem/.test(s.textContent));
      let el = sec, st = null; for (let i = 0; i < 12 && el; i++) { el = el.nextElementSibling; if (el?.matches?.('.gen-stat')) { st = el; break; } }
      for (let i = 0; i < 300; i++) { const t = st?.textContent || ''; if (/paredes|Falha/.test(t) && !/🔎/.test(t)) break; await new Promise(r => setTimeout(r, 100)); }
      const prev = st?.previousElementSibling; if (prev) prev.dataset.qaPrev = '1';
      const opts = [...(sec?.parentElement?.querySelectorAll('select') || [])].map(s => s.value);
      return { text: st?.textContent || '', opts };`, 60000);
    res.stat = stat.r?.text;
    try { await page.locator('canvas[data-qa-prev]').screenshot({ path: `${outDir}/${it.name}_prev.png` }); } catch (e) { res.prevErr = String(e).slice(0, 120); }
    if (create) {
      const before = (await mainEval(page, `return window.vtt.store.viewSceneId;`)).r;
      await mainEval(page, `[...document.querySelectorAll('button')].find(b => /Criar mapa da planta/.test(b.textContent))?.click(); return true;`);
      const made = await mainEval(page, `
        const st = window.vtt.store;
        for (let i = 0; i < 600 && st.viewSceneId === '${before}'; i++) await new Promise(r => setTimeout(r, 100));
        let n = -1; for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 300)); const m = Object.keys(st.scene?.entities || {}).length; if (m === n && m > 0) break; n = m; }
        const ents = Object.values(st.scene.entities);
        const bg = st.scene.background || {};
        const gt = window.__qaGT?.['${it.name}'];
        const met = gt ? window.__qaMetrics(ents, gt, [bg.width || gt.wm[0], bg.height || gt.wm[1], bg.offsetX || 0, bg.offsetZ || 0]) : null;
        const kinds = {}; for (const e of ents) kinds[e.kind] = (kinds[e.kind] || 0) + 1;
        return { scene: st.viewSceneId, kinds, bg: { image: !!bg.image, w: bg.width, h: bg.height, ox: bg.offsetX, oz: bg.offsetZ }, grid: st.scene.grid?.size, met, bounds: st.scene.bounds };`, 120000);
      res.made = made.r || made.e;
      // vista de cima e em perspectiva
      const bw = made.r?.bg?.w || 30, bh = made.r?.bg?.h || 30;
      await mainEval(page, `const app = window.vtt; app.cameras.setMode('orbit'); app.engine.camera.position.set(0, ${Math.max(bw, bh) * 1.05}, 0.01); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 2500)); return true;`);
      await page.screenshot({ path: `${outDir}/${it.name}_top.png` });
      await mainEval(page, `const app = window.vtt; app.engine.camera.position.set(${-bw * 0.15}, ${Math.max(bw, bh) * 0.55}, ${bh * 0.75}); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update(); await new Promise(r => setTimeout(r, 2000)); return true;`);
      await page.screenshot({ path: `${outDir}/${it.name}_3d.png` });
    }
    out.maps[it.name] = res;
  }
  const errs = msgs.filter(m => /pageerror|\[error\]/.test(m)).slice(0, 10);
  out.errs = errs;
  // critérios (gabarito): casa e masmorra com paredes no lugar e portas livres
  const H = out.maps.house?.made?.met, D = out.maps.dungeon?.made?.met;
  // imagens reais: paredes criadas, ao menos um cômodo/área fechada e tamanho plausível (10–120 m)
  const real = Object.entries(out.maps).filter(([k]) => !['house', 'dungeon'].includes(k)).map(([k, v]) => {
    const m = /(\d+(?:\.\d+)?)×(\d+(?:\.\d+)?) m/.exec(v.stat || ''); const side = m ? Math.max(+m[1], +m[2]) : 0;
    return { k, ok: (v.made?.kinds?.wall || 0) >= 20 && side >= 8 && side <= 120 };
  });
  out.real = real;
  out.pass = !create || (!!H && H.prec >= 0.75 && H.rec >= 0.8 && H.blocked === 0 && H.doorHit >= 4 && !!D && D.prec >= 0.85 && D.rec >= 0.8 && real.every(x => x.ok) && !errs.some(m => /pageerror/.test(m)));
  return out;
};
