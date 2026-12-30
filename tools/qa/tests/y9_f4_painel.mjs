// V9 (4.2): aba "Flora" do mestre no navegador: zonas pelos botões e pelo mouse, cor no terreno, flores, Ctrl+Z, jogador
// sem a aba, fechar o painel. A lógica (limite de 24, envios, desfazer passo a passo) está em y9_f4_painel_node.mjs.
// Uso (em tools/qa, servidor na porta 3692):  GPU=1 node run.mjs http://localhost:3692 tests/y9_f4_painel.mjs out/y9_f4_painel
import { mainEval, joinAsGM, joinAsPlayer } from '../lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

const run = async (page, code, timeout = 60000) => {
  const r = await mainEval(page, `const app = window.vtt, st = app.store, ed = app.floraEditor, wait = ms => new Promise(r => setTimeout(r, ms));
const TV = () => app.scenes.viewsOf('terrain')[0];
const zones = () => Object.values(TV()?.e.grass?.zones || {});
const until = async (fn, ms = 20000) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (fn()) return true; await wait(100); } return false; };
` + code, timeout);
  if (!r.ok) throw new Error(r.e);
  return r.r;
};

/** Ponto do mundo (chão) → posição do mouse. */
const screen = (page, x, z) => run(page, `const cv = app.engine.renderer.domElement.getBoundingClientRect(), cam = app.engine.camera; cam.updateMatrixWorld();
  const p = cam.position.clone().set(${x}, TV()?.surfaceHeightAt(${x}, ${z}) ?? 0, ${z}).project(cam);
  return [cv.left + (p.x + 1) / 2 * cv.width, cv.top + (1 - p.y) / 2 * cv.height];`);
const drag = async (page, a, b) => {
  const [p, q] = [await screen(page, ...a), await screen(page, ...b)];
  await page.mouse.move(...p); await page.mouse.down(); await page.mouse.move(...q, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(1700);
};
const clickAt = async (page, x, z) => { const p = await screen(page, x, z); await page.mouse.click(...p); await page.waitForTimeout(150); };
const pane = sel => '.tab-pane.active .fl-panel ' + sel;
const state = page => run(page, `return { n: zones().length, tool: app.interaction.tool, contorno: !!ed.lines.sel?.parent, tipos: zones().map(z => z.s).sort().join() };`);

export default async ({ page, browser, base, outDir, msgs }) => {
  mkdirSync(outDir, { recursive: true });
  const out = { falhas: [] };
  const ok = (cond, nome, extra) => { if (!cond) out.falhas.push(extra === undefined ? nome : nome + ': ' + JSON.stringify(extra)); };
  const room = await joinAsGM(page, base);
  await run(page, `const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: 'flora' }) });
    st.viewScene(sc.id); await wait(800);
    await st.updateScene(sc.id, { 'environment.timeOfDay': 11, 'environment.timeSpeed': 0, 'vision.fogOfWar': false, 'vision.globalLight': true, 'grid.show': false });
    await app.socket.request('scene.activate', { id: sc.id }, 30000);
    app.cameras.setMode('orbit'); app.engine.camera.position.set(0, 34, 0.05); app.cameras.controls.target.set(0, 0, 0); app.cameras.controls.update();
    return 1;`);
  await page.click('button.tab[title="Flora"]');
  await page.waitForSelector('.fl-panel');

  // mapa inteiro numa cena sem terreno (1 clique)
  await page.click(pane('[data-shape="all"]'));
  ok(await run(page, `return until(() => zones().length === 1, 30000);`), 'mapa inteiro cria terreno e zona');
  await settleWarm(page, 150000);
  await page.waitForTimeout(1700);
  await page.click(pane('[data-preset="pradaria"]'));
  await page.waitForTimeout(1700);
  ok(await run(page, `await until(() => !TV().zoneMap.pending); return TV().zoneMap.data.some((v, i) => i % 4 === 3 && v > 200);`), 'cor assada no terreno');

  // círculo, retângulo, pincel e contorno pelo mouse
  await page.click(pane('[data-shape="circle"]')); await drag(page, [-8, -5], [-4, -5]);
  await page.click(pane('[data-shape="rect"]')); await drag(page, [2, -8], [10, -2]);
  await page.click(pane('[data-shape="stroke"]')); await drag(page, [-10, 6], [8, 6]);
  await page.click(pane('[data-shape="poly"]'));
  for (const p of [[-6, -1], [2, 0], [0, 4]]) await clickAt(page, ...p);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(1700);
  out.desenho = await state(page);
  ok(out.desenho.n === 5 && out.desenho.tipos === 'all,circle,poly,rect,stroke' && out.desenho.tool === 'select' && out.desenho.contorno, 'as 4 formas desenhadas', out.desenho);

  // flores da zona escolhida e do mapa; ícones desenhados
  await page.click(pane('.fl-section [data-mode="mono"]') + ' >> nth=0');
  await page.waitForTimeout(1700);
  out.icones = await run(page, `const c = [...document.querySelectorAll('.tab-pane.active .fl-species canvas')];
    return { total: c.length, vazios: c.filter(k => !k.getContext('2d').getImageData(0, 0, k.width, k.height).data.some((v, i) => i % 4 === 3 && v > 0)).length };`);
  ok(out.icones.total >= 20 && out.icones.vazios === 0, 'ícones do catálogo', out.icones);
  // vários pontos no miolo do contorno (na borda suave o sorteio depende da posição)
  ok(await run(page, `return [[-1.3, 1], [-1.8, 0.6], [-0.8, 1.2], [-2, 0.2], [-1, 0.4]].some(p => TV().flowerMixAt(...p));`), 'flores da zona chegam ao terreno');
  await page.screenshot({ path: path.join(outDir, 'painel.png') });

  // dividir arrastando uma linha; Ctrl+Z desfaz uma ação por vez
  await page.click(pane('.fl-zone [data-act="split"]') + ' >> nth=0');
  await drag(page, [-2, -4], [-2, 7]);
  ok((await state(page)).n === 6, 'dividir pela linha', await state(page));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(900);
  ok((await state(page)).n === 5, 'Ctrl+Z desfaz a divisão', await state(page));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(900);
  ok(await run(page, `return zones().every(z => !z.fl);`), 'Ctrl+Z desfaz as flores', await state(page));
  await page.keyboard.press('Control+y'); await page.waitForTimeout(900);
  ok(await run(page, `return zones().some(z => z.fl?.mode === 'mono');`), 'Ctrl+Y refaz');

  // fechar o painel solta ferramenta e contorno
  await page.click(pane('[data-shape="circle"]'));
  await page.click('button.tab[title="Chat"]'); await page.waitForTimeout(300);
  const fechado = await state(page);
  ok(fechado.tool === 'select' && !fechado.contorno, 'trocar de aba solta', fechado);
  await page.click('button.tab[title="Flora"]'); await page.waitForTimeout(300);
  ok((await state(page)).contorno, 'reabrir mostra o contorno');

  // jogador não vê a aba nem usa a ferramenta
  const P = await joinAsPlayer(browser, base, room, 'Jogadora', msgs);
  out.jogador = await run(P.page, `app.interaction.setTool('flora-zona'); return { aba: !!document.querySelector('button.tab[title="Flora"]'), tool: app.interaction.tool };`);
  ok(!out.jogador.aba && out.jogador.tool === 'select', 'jogador sem a aba', out.jogador);
  await P.ctx.close();

  out.erros = msgs.filter(m => /pageerror|\[error\]|Shader Error/i.test(m)).slice(0, 12);
  if (out.erros.length) out.falhas.push('erros no console');
  out.pass = !out.falhas.length;
  return out;
};
