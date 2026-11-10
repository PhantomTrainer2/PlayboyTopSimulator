// V7 (U-atmosfera2, item 2 do pedido): de onde vêm os avisos "GL_INVALID_VALUE: glGetProgramiv: Program object expected"
// na cidade cyberpunk. Envolve WebGL2RenderingContext.prototype.getProgramParameter e anota a pilha de chamada
// sempre que o programa não é um programa válido (null ou apagado). Conta os avisos do console em 3 fases:
// (a) gerando o mapa + 25 s de rua com a atmosfera LIGADA; (b) atmosfera DESLIGADA (objetos escondidos);
// (c) cidade moderna (controle, sem atmosfera). SIZE=large SEED=4 Q=alta TAG=g1.
// pass = teste rodou; o resultado traz as pilhas e as contagens (o veredito fica no relatório).
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const WRAP = `
  if (!window.__glWrap) {
    window.__glWrap = { stacks: {}, n: 0 };
    const P = WebGL2RenderingContext.prototype, orig = P.getProgramParameter;
    P.getProgramParameter = function (p, pname) {
      if (!p || !this.isProgram(p)) {
        window.__glWrap.n++;
        const s = (new Error().stack || '').split('\\n').slice(2, 6).map(x => x.trim().replace(/https?:\\/\\/[^/]+\\/js\\//, '')).join(' <- ');
        window.__glWrap.stacks[s] = (window.__glWrap.stacks[s] || 0) + 1;
      }
      return orig.call(this, p, pname);
    };
  }
  return 1;`;
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'large', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', TAG = process.env.TAG || 'g1';
  const out = { SIZE, SEED, Q, TAG, phases: {} };
  await joinAsGM(page, base);
  await mainEval(page, WRAP, 30000);
  await mainEval(page, T_HELPERS);
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 60000);
  const gl = () => msgs.filter(m => /GL_INVALID_VALUE|glGetProgramiv/.test(m)).length;
  const probe = async (label) => {
    const w = await mainEval(page, `const w = window.__glWrap; return { n: w.n, stacks: w.stacks };`, 30000);
    out.phases[label] = { glMsgs: gl(), wrapN: w.r?.n ?? null, stacks: w.r?.stacks ?? null };
  };
  const pre = gl();
  const made = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) });
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const B = m.scene.bounds; const cx = B.minX + B.size / 2, cz = B.minZ + B.size / 2;
    t.cam(cx - B.size * 0.2, 26, cz + B.size * 0.2, cx, 0, cz - 6);
    return { n: m.entities.length, genMs: g.genMs };`, 600000);
  out.made = made.r || { error: String(made.e || '').slice(0, 300) };
  await page.waitForTimeout(+(process.env.WAIT || 25000));
  out.phases.genOnly = { glMsgs: gl() - pre };
  await probe('cyberOn');
  // (b) atmosfera desligada (objetos escondidos pelo módulo)
  await mainEval(page, `window.vtt.settings.cyberAtmos = { on: false }; window.vtt.cyberAtmos?.refresh?.(); await window.__t.sleep(3000); return 1;`, 30000);
  const before = gl();
  await page.waitForTimeout(8000);
  out.phases.cyberOff = { glMsgsDuring: gl() - before };
  await mainEval(page, `window.vtt.settings.cyberAtmos = {}; window.vtt.cyberAtmos?.refresh?.(); await window.__t.sleep(1000); return 1;`, 30000);
  // (d) fluxo da rodada original (v7u_atmos): vistas de topo e meia altura, atmosfera ligada/desligada alternando
  const B = (await mainEval(page, `return window.__t.app.store.scene.bounds || null;`)).r;
  if (B) {
    const S = B.size, cx = B.minX + S / 2, cz = B.minZ + S / 2;
    const VIEWS = { top: [cx, S * 0.8, cz + S * 0.6, cx, 0, cz], mid: [cx - S * 0.18, 26, cz + S * 0.22, cx, 0, cz - 6] };
    for (const [k, c] of Object.entries(VIEWS)) for (const on of [true, false, true, false]) {
      const b0 = gl();
      await mainEval(page, `window.vtt.settings.cyberAtmos = { on: ${on} }; window.vtt.cyberAtmos?.refresh?.(); const t = window.__t; t.cam(${c.map(v => +v.toFixed(2)).join(',')}); await t.sleep(3000); return 1;`, 180000);
      out.phases['view_' + k + '_' + (on ? 'on' : 'off')] = { glMsgs: gl() - b0 };
    }
    await mainEval(page, `window.vtt.settings.cyberAtmos = {}; window.vtt.cyberAtmos?.refresh?.(); return 1;`, 30000);
  }
  out.glTotal = gl();
  out.sample = msgs.filter(m => /GL_INVALID_VALUE|glGetProgramiv/.test(m)).slice(0, 3);
  out.pass = !!made.r;
  return out;
};
