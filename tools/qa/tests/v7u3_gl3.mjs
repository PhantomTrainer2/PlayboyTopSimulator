// V7 (U-atmosfera2, item 2): avisos "GL_INVALID_VALUE: glGetProgramiv" na CRIAÇÃO da cidade cyberpunk (o v6e_themes
// mostrou 12 avisos nessa fase). Mesmo caminho do teste de desempenho: cena nova, gera a cidade cyberpunk (lotes),
// espera e mede a vista de cima. Com o wrapper de getProgramParameter (pilhas de chamada de programa inválido) e a
// contagem do console em cada etapa. Com ATMOS=0 a atmosfera é escondida logo após criar (app.settings.cyberAtmos.on=false)
// para comparar. SIZE=medium SEED=4 Q=alta.
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
const WRAP = `
  if (!window.__glWrap) {
    window.__glWrap = { stacks: {}, n: 0 };
    const P = WebGL2RenderingContext.prototype, orig = P.getProgramParameter;
    P.getProgramParameter = function (p, pname) {
      if (!p || !this.isProgram(p)) {
        window.__glWrap.n++;
        const s = (new Error().stack || '').split('\\n').slice(2, 8).map(x => x.trim().replace(/https?:\\/\\/[^/]+\\/js\\//, '')).join(' <- ');
        window.__glWrap.stacks[s] = (window.__glWrap.stacks[s] || 0) + 1;
      }
      return orig.call(this, p, pname);
    };
  }
  return 1;`;
export default async ({ page, base, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = +(process.env.SEED || 4), Q = process.env.Q || 'alta', ATMOS = process.env.ATMOS !== '0';
  const out = { SIZE, SEED, Q, ATMOS, steps: {} };
  const gl = () => msgs.filter(m => /GL_INVALID_VALUE|glGetProgramiv/.test(m)).length;
  const mark = async (label, before) => {
    const w = (await mainEval(page, `return { n: window.__glWrap?.n ?? null, stacks: window.__glWrap?.stacks ?? null, programs: window.vtt.engine.renderer.info?.programs?.length ?? null };`, 60000)).r || {};
    out.steps[label] = { consoleGl: gl() - before, wrapN: w.n, programs: w.programs, stacks: w.stacks };
  };
  await joinAsGM(page, base);
  await mainEval(page, `const s = window.vtt.socket; if (!s.__slow) { const o = s.request.bind(s); s.request = (t, p = {}, to = 120000) => o(t, p, to); s.__slow = true; } return 1;`, 30000);
  await mainEval(page, WRAP, 60000);
  await mainEval(page, T_HELPERS);
  let g0 = gl();
  await mainEval(page, `await window.__t.quality('${Q}'); await import('/js/build/themes.js'); try { await import('/js/build/themeCity.js'); } catch (err) { console.warn('[t] themeCity', err.message); } return 1;`, 120000);
  await mark('1_qualidade_e_temas', g0);
  g0 = gl();
  const made = await mainEval(page, `
    const t = window.__t, st = t.app.store, app = t.app;
    const { createScene } = await import('/js/shared/entities.js');
    const sc = await app.socket.request('scene.create', { scene: createScene({ name: '' }) }, 120000);
    st.viewScene(sc.id); await t.sleep(1500);
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeSpeed': 0 });
    const g = await t.gen('cyberpunk', { size: '${SIZE}', seed: ${SEED} });
    const m = g.map;
    const flat = {}; for (const k of ['environment', 'weather']) for (const [s, v] of Object.entries(m.scene[k] || {})) flat[k + '.' + s] = v;
    flat['vision.fogOfWar'] = false;
    await st.updateScene(st.viewSceneId, flat);
    const B = m.scene.bounds; window.__t.bounds = B;
    t.cam(B.minX + B.size / 2, B.size * 0.8, B.minZ + B.size * 0.9, B.minX + B.size / 2, 0, B.minZ + B.size / 2);
    return { n: m.entities.length, genMs: g.genMs, createMs: g.createMs, worst: g.worstFrame };`, 900000);
  out.made = made.r || { error: String(made.e || '').slice(0, 300) };
  await mark('2_cena_cyberpunk_criada', g0);
  if (!ATMOS) await mainEval(page, `window.vtt.settings.cyberAtmos = { on: false }; window.vtt.cyberAtmos?.refresh?.(); return 1;`, 30000);
  g0 = gl();
  await new Promise(r => setTimeout(r, 15000));
  await mark('3_espera_15s', g0);
  g0 = gl();
  const m1 = (await mainEval(page, `return await window.__t.measure(60);`, 300000)).r;
  out.measureTop = m1 ? { calls: m1.calls, frame: m1.frame, programs: m1.programs } : null;
  await mark('4_medicao_topo', g0);
  out.consoleGlTotal = gl();
  out.pass = !!made.r;
  return out;
};
