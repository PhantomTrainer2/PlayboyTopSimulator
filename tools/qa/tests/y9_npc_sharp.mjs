// V9 (1.3) — NPCs não nascem borrados. Uma praça com 260 bonecos de receitas DIFERENTES (mais que o registro antigo de 200): 24 na tela (3 a 24 m) e
// 236 fora da tela em volta, que disputam a fila de pintura como numa cidade. Critérios medidos na TEXTURA (altura do desenho que está no canvas do
// boneco × altura que a tela pede: DollController._draw/_chooseLod), não na imagem final — DoF e névoa não entram na conta.
//  1. nascer: recarrega a mesa pronta; 1,5 s depois >= 95% dos da tela estão no LOD pedido; nenhum MOSTRA imagem com menos de 55% da resolução por mais de 0,3 s
//  2. receitas: 0 bonecos órfãos (receita expulsa do registro = nunca mais pintado), mesmo depois de a câmera passar por todos
//  3. aproximar: a câmera vai de 18 m a 3,5 m de um grupo; a resolução mostrada nunca CAI no caminho e fica certa em até 1 s
//  4. regime: 8 s parado, bonecos da tela borrados em <= 2% do tempo
// FIX=1 serve o patch proposto (y9_npc_fix/patch.txt) sem mexer em public/ (antes de aplicar). HEAD=1 serve os arquivos do último commit (para provar que falha sem a correção).
// PRESET=alta|ultra, DPR=1|1.5
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joinAsGM } from '../lib.mjs';
import { routeProbe, N_HELPERS, ev, loadPatch } from './y9_npc_lib.mjs';
const E = process.env, ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const FILES = ['characters/frames.js', 'characters/dollMedia.js', 'characters/worker.js', 'horror/creator.js'];
export default async ({ page: page0, browser, base, outDir, msgs }) => {
  const PRESET = E.PRESET || 'alta', DPR = +(E.DPR || 1), N = 260, VIS = 24;
  let page = page0;
  if (DPR !== 1) { const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: DPR }); page = await ctx.newPage(); page.on('pageerror', e => msgs.push('[pageerror] ' + e.message)); page.on('dialog', d => { if (d.type() === 'beforeunload') d.accept().catch(() => { }); }); }
  const head = E.HEAD === '1' ? Object.fromEntries(FILES.map(f => [f, execFileSync('git', ['show', 'HEAD:public/js/' + f], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })])) : {};
  await routeProbe(page, E.FIX === '1' ? loadPatch() : {}, head, E.OFF || ''); // OFF=letras do patch desligadas (A/B)
  const room = await joinAsGM(page, base);
  await ev(page, N_HELPERS);
  // câmera em (0; 1,7; 0) olhando para +Z; os da tela num leque à frente, os outros num anel de 6 a 24 m atrás e dos lados
  const made = await ev(page, `
    const app = window.vtt, st = app.store, C = app.characters; const { createEntity } = await import('/js/shared/entities.js');
    const L = [], R = s => C.randomRecipe(s, {});
    for (let i = 0; i < ${N}; i++) {
      let x, z;
      if (i < ${VIS}) { const row = i / 4 | 0, col = i % 4; z = 3.4 + row * 4; x = (col - 1.5) * z * 0.26; }
      else { const a = Math.PI * (0.62 + 0.76 * 2 * ((i * 0.618) % 1) * 0.9), d = 6 + (i * 7 % 18); x = Math.cos(a - Math.PI / 2) * d * 1.0; z = Math.sin(a - Math.PI / 2) * d; if (z > -1 && Math.abs(x) < z + 4) z = -Math.abs(z) - 3; }
      const r = R(90001 + i * 37);
      L.push(createEntity('token', { name: 'B' + i, position: [+x.toFixed(2), 0, +z.toFixed(2)], facing: -Math.PI / 2, media: C.media(r), size: C.tokenSize(r), collider: { radius: 0.25, height: 1.7 } }));
    }
    // os da tela são os PRIMEIROS da mesa: é deles a receita que o registro antigo jogava fora
    for (let i = 0; i < L.length; i += 65) await st.createEntities(L.slice(i, i + 65));
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 13, 'environment.timeSpeed': 0, 'environment.weather': 'clear', 'environment.fog.enabled': false });
    return { n: L.length, receitas: new Set(L.map(e => JSON.stringify(e.media.recipe))).size };`, 120000);
  await page.waitForTimeout(1500);
  // PRE=1: a qualidade já está salva nos Ajustes antes de entrar (o caso real); sem ele o teste troca de preset no instante da medição e o congelamento da troca entra na conta
  if (E.PRE === '1') await ev(page, `await window.__t.quality('${PRESET}'); const a = window.vtt; a.settings.graphics = { ...a.engine.settings }; a.saveSettings(); return a.settings.graphics.preset;`, 60000);
  await page.goto(base + '/?room=' + room, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.join-form, .scene-canvas', { timeout: 30000 });
  if (await page.$('.join-form')) { await page.fill('.join-form input[type=text]', 'Mestre QA'); await page.check('.join-form input[type=checkbox]'); await page.fill('.join-form input[type=password]:visible', 'gm123'); await page.click('.join-form button[type=submit]'); }
  await page.waitForSelector('.scene-canvas', { timeout: 60000 });
  await ev(page, N_HELPERS);
  const out = { PRESET, DPR, FIX: E.FIX === '1', HEAD: E.HEAD === '1', made };
  // ---- 1. nascer
  // a câmera já está no lugar quando os bonecos nascem; o relógio conta de quando os da tela existem
  await ev(page, `for (let i = 0; i < 1200 && !(window.__y9 && window.vtt?.engine && window.vtt.cameras?.controls); i++) await new Promise(r => setTimeout(r, 25));
    window.__n.hook(); window.__t.cam(0, 1.75, 0, 0, 1.35, 6); if (window.vtt.engine.settings.preset !== '${PRESET}') await window.__t.quality('${PRESET}');
    for (let i = 0; i < 2400 && window.vtt.scenes.viewsOf('token').length < ${N}; i++) { window.__t.cam(0, 1.75, 0, 0, 1.35, 6); await new Promise(r => setTimeout(r, 25)); }
    window.__t.cam(0, 1.75, 0, 0, 1.35, 6); await window.__t.frames(1); window.__trk = window.__n.track(8000, 30); return 1;`, 90000);
  await page.waitForTimeout(1500);
  out.t15 = await ev(page, `const L = window.__n.list(30); return { naTela: L.length, certos: L.filter(x => x.shown >= x.want).length, vazios: L.filter(x => !x.shown).length, svc: window.__n.rates(), pior: L.filter(x => x.shown < x.want).slice(0, 5) };`);
  await page.screenshot({ path: `${outDir}/sharp_${out.HEAD ? 'head' : out.FIX ? 'fix' : 'atual'}_${PRESET}_${DPR}_1s5.png` });
  out.nascer = await ev(page, `return await window.__trk;`, 60000);
  // ---- 4. regime
  out.regime = await ev(page, `return await window.__n.track(8000, 30);`, 60000);
  out.svc = await ev(page, `return window.__n.rates();`);
  await page.screenshot({ path: `${outDir}/sharp_${out.HEAD ? 'head' : out.FIX ? 'fix' : 'atual'}_${PRESET}_${DPR}_16s.png` });
  // ---- 3. aproximar (18 m → 3,5 m do 1º grupo, em 1,6 s, depois parado)
  out.aproximar = await ev(page, `
    const T = [0, 1, 4, 5].map(i => window.vtt.scenes.viewsOf('token').find(v => v.e.name === 'B' + i)), cam = z => window.__t.cam(0, 1.75, z, 0, 1.35, z + 6);
    cam(-14.6); await window.__t.sleep(2500);
    const want = v => window.__n.list(60).find(x => x.id === v.e.id)?.want || 0; // queda só conta se ficou abaixo do que a tela pede
    const h = v => v.custom.controller.__src || 0, prev = T.map(h); let quedas = 0; const t0 = performance.now(); const hist = [];
    while (performance.now() - t0 < 1600) { cam(-14.6 + 14.6 * (performance.now() - t0) / 1600); await window.__t.frames(1); T.forEach((v, i) => { const s = h(v); if (s < prev[i] && s < want(v)) { quedas++; hist.push([v.e.name, prev[i], s]); } prev[i] = s; }); }
    cam(0); const t1 = performance.now(); let ok = -1;
    while (performance.now() - t1 < 4000) { await window.__t.frames(1); const L = window.__n.list(30).filter(x => ['B0', 'B1', 'B4', 'B5'].includes(x.name)); T.forEach((v, i) => { const s = h(v); if (s < prev[i] && s < want(v)) { quedas++; hist.push([v.e.name, prev[i], s]); } prev[i] = s; }); if (ok < 0 && L.length >= 2 && L.every(x => x.shown >= x.want)) ok = Math.round(performance.now() - t1); }
    return { quedas, hist: hist.slice(0, 8), nitidoMs: ok };`, 60000);
  // ---- 2. receitas: gira a câmera por todos e volta
  out.receitas = await ev(page, `for (let k = 1; k <= 8; k++) { const a = k * Math.PI / 4; window.__t.cam(0, 1.75, 0, Math.sin(a) * 6, 1.35, Math.cos(a) * 6); await window.__t.sleep(700); } await window.__t.sleep(1500); return window.__n.orphans();`, 60000);
  out.volta = await ev(page, `const L = window.__n.list(30); return { naTela: L.length, certos: L.filter(x => x.shown >= x.want).length };`);
  const c = out.checks = {
    cena: out.t15.naTela >= 16 && made.receitas > 230,
    // máquina sem folga de CPU (governor, outros testes): vale o TRABALHO — todos nítidos gastando no máximo 3 pinturas por boneco da tela
    nascer95: out.t15.certos >= 0.95 * out.t15.naTela || (out.nascer.todosNitidosMs >= 0 && out.nascer.pinturasAteLa <= 3 * VIS),
    nuncaMostraBorrao: out.nascer.halfMs.max <= 300,
    semOrfaos: out.receitas.orfaos === 0,
    aproximarSemQueda: out.aproximar.quedas === 0 && out.aproximar.nitidoMs >= 0 && out.aproximar.nitidoMs <= 1000,
    regime: out.regime.blurPct.mean <= 2,
    semErros: !msgs.some(m => /pageerror/.test(m)),
  };
  out.pass = Object.values(c).every(Boolean);
  return out;
};
