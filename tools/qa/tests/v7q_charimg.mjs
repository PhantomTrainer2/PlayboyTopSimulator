// V7-Q (Bug.jpeg): "personagens importados por imagens não funcionam". Faz como o usuário: abre o assistente
// "🖼️ Personagem a partir de PNG", escolhe o arquivo (setInputFiles no <input type=file> do assistente), espera o
// recorte/esqueleto/boneco, tira print do assistente (aba Prévia + tira dos 8 lados), "✅ Criar token" e olha o token
// na mesa (frente, ¾, lado, costas) parado e andando.
// Imagens: boneco do criador renderizado SEM fundo e COM fundo (foto/gradiente atrás), + reais se existirem em
// out/v7q_img/chars/ (samurai.jpg desenho com fundo cheio, samurai_png.png foto antiga, knight_cartoon.png sem fundo).
// IMGS=doll,dollbg,... (padrão: todas).
import { mainEval, joinAsGM } from '../lib.mjs';
import { writeFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cam, grab, sheet } from './v6b_lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const sleep = ms => new Promise(r => setTimeout(r, ms));

export default async ({ page, browser, base, outDir, msgs }) => {
  await joinAsGM(page, base);
  // imagens geradas aqui (boneco do criador sem fundo e com fundo "de foto")
  const gen = await mainEval(page, `
    const C = window.vtt.characters;
    const fr = C.renderFrame(C.DEFAULT_RECIPE, { dir: 0, anim: 'idle', height: 760 });
    const a = fr.toDataURL('image/png');
    const c = document.createElement('canvas'); c.width = fr.width + 160; c.height = fr.height + 120;
    const g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 0, c.height); gr.addColorStop(0, '#9fb7c9'); gr.addColorStop(0.62, '#c9c2b0'); gr.addColorStop(1, '#6f6656');
    g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height);
    for (let k = 0; k < 400; k++) { g.fillStyle = 'rgba(' + (80 + Math.random() * 90 | 0) + ',' + (80 + Math.random() * 80 | 0) + ',' + (70 + Math.random() * 60 | 0) + ',.25)'; g.beginPath(); g.arc(Math.random() * c.width, Math.random() * c.height, 3 + Math.random() * 20, 0, 7); g.fill(); }
    g.drawImage(fr, 80, 80);
    const r2 = C.randomRecipe(4242, { base: 'fem' });
    const f2 = C.renderFrame(r2, { dir: 0, anim: 'idle', height: 760 });
    const c2 = document.createElement('canvas'); c2.width = f2.width + 100; c2.height = f2.height + 60;
    const g2 = c2.getContext('2d'); g2.fillStyle = '#ffffff'; g2.fillRect(0, 0, c2.width, c2.height); g2.drawImage(f2, 50, 30);
    return { doll: a, dollbg: c.toDataURL('image/jpeg', 0.9), femwhite: c2.toDataURL('image/jpeg', 0.92) };`);
  const list = [];
  for (const [k, url] of Object.entries(gen.r)) {
    const p = path.join(outDir, `${k}.${/jpeg/.test(url.slice(0, 30)) ? 'jpg' : 'png'}`);
    writeFileSync(p, Buffer.from(url.split(',')[1], 'base64'));
    list.push({ name: k, file: p });
  }
  const dir = path.join(here, '..', 'out', 'v7q_img', 'chars');
  if (existsSync(dir)) for (const f of readdirSync(dir)) if (/\.(png|jpe?g|webp)$/i.test(f)) list.push({ name: f.replace(/\..*$/, ''), file: path.join(dir, f) });
  const want = (process.env.IMGS || '').split(',').filter(Boolean);
  const todo = want.length ? list.filter(x => want.includes(x.name)) : list;
  await mainEval(page, `const app = window.vtt; window.__toasts = []; const t = app.toast.bind(app); app.toast = (m, k, ...r) => { window.__toasts.push([String(m), k || '']); return t(m, k, ...r); }; return true;`);
  const out = { items: {} };
  let x = -6;
  const rows = [];
  for (const it of todo) {
    const res = {};
    await mainEval(page, `window.__toasts.length = 0; window.__wiz = await window.vtt.charImport.open({ position: [${x}, 0, 0] }); await new Promise(r => setTimeout(r, 500)); const i = document.querySelector('.pi input[type=file]'); if (i) i.dataset.qaPi = '1'; return !!i;`);
    await page.setInputFiles('input[data-qa-pi]', it.file);
    const st = await mainEval(page, `
      const W = window.__wiz, S = W.state;
      for (let i = 0; i < 600; i++) { await new Promise(r => setTimeout(r, 100)); if ((S.model && !S.building && !S.busy) || window.__toasts.some(t => t[1] === 'error')) break; }
      await new Promise(r => setTimeout(r, 600));
      W.setTab('prev'); S.auto = false; S.dir = 1;
      await new Promise(r => setTimeout(r, 1500));
      const box = j => S.joints?.[j]?.map(v => Math.round(v));
      return { model: !!S.model, img: S.img ? [S.img.w, S.img.h] : null, hadAlpha: S.hadAlpha, tol: S.cutTol, joints: S.joints ? { headTop: box('headTop'), neck: box('neck'), pelvis: box('pelvis'), handL: box('handL'), handR: box('handR'), footL: box('footL'), footR: box('footR') } : null, info: S.modelInfo, toasts: window.__toasts.slice() };`, 90000);
    res.wizard = st.r || st.e;
    try { await page.locator('.pi').screenshot({ path: `${outDir}/${it.name}_wizard.png` }); } catch (e) { res.shotErr = String(e).slice(0, 100); }
    // aba Imagem (recorte + esqueleto)
    await mainEval(page, `window.__wiz.setTab('skel'); await new Promise(r => setTimeout(r, 700)); return true;`);
    try { await page.locator('.pi-stage').screenshot({ path: `${outDir}/${it.name}_skel.png` }); } catch { }
    const made = await mainEval(page, `
      const st = window.vtt.store;
      const n0 = Object.values(st.scene.entities).filter(e => e.kind === 'token').length;
      [...document.querySelectorAll('.pi button')].find(b => /Criar token|Aplicar ao token/.test(b.textContent))?.click();
      let tok = null;
      for (let i = 0; i < 300; i++) { await new Promise(r => setTimeout(r, 100)); const ts = Object.values(st.scene.entities).filter(e => e.kind === 'token'); if (ts.length > n0) { tok = ts[ts.length - 1]; break; } }
      await new Promise(r => setTimeout(r, 2500));
      const v = tok && window.vtt.scenes.views.get(tok.id);
      return { id: tok?.id, media: tok?.media?.type, size: tok?.size, at: tok?.position, visible: !!v?.root?.visible, toasts: window.__toasts.slice(-4) };`, 60000);
    res.token = made.r || made.e;
    if (made.r?.id) {
      const cells = [];
      const T = made.r.at;
      for (const yaw of [0, 45, 90, 180]) { await cam(page, T, { yaw, dist: 3.2, height: 0.3, tY: 0.85, wait: 1600 }); cells.push({ label: `${yaw}°`, b64: await grab(page, { w: 420, h: 700 }) }); }
      await mainEval(page, `await window.vtt.store.updateEntity('${made.r.id}', { anim: 'walk' }); return true;`);
      await cam(page, T, { yaw: 30, dist: 3.2, height: 0.3, tY: 0.85, wait: 1400 });
      cells.push({ label: 'andando', b64: await grab(page, { w: 420, h: 700 }) });
      rows.push({ label: it.name, cells });
    }
    out.items[it.name] = res;
    x += 3;
  }
  if (rows.length) await sheet(browser, `${outDir}/tokens.png`, rows, { cw: 150, ch: 250 });
  out.errs = msgs.filter(m => /pageerror|\[error\]/.test(m)).slice(0, 10);
  out.pass = Object.values(out.items).every(r => r.wizard?.model && r.token?.id && r.token.visible) && !out.errs.some(m => /pageerror/.test(m));
  return out;
};
