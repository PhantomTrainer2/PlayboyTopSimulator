// K3 (item 2): origem de cada programa novo. Intercepta renderer.info.programs.push (é o mesmo array que o three usa),
// guarda a cacheKey COMPLETA, a pilha e o estado do aquecimento. Fases: troca de preset (Q), assentar (fila vazia +
// contagem parada 2 s), ociosidade 4 s, 1º token. Também loga getProgramParameter > 50 ms com a pilha (item 5).
import { mainEval, joinAsGM } from '../lib.mjs';
const install = `
  const app = window.vtt, rd = app.engine.renderer;
  if (!window.__k3) {
    window.__k3 = { log: [], phase: 'pre', slowGPP: [], keys: [] };
    const arr = rd.info.programs;
    const origPush = arr.push;
    const classify = s => {
      if (/warmObject/.test(s)) return 'queue:warmObject';
      if (/warmTokenNow|_warmTokenTemplate/.test(s)) return 'timer:tokenTemplate';
      if (/warmStaticNow|_warmStatic/.test(s)) return 'timer:static';
      if (/_warmShaders|_singlePassSweep/.test(s)) return 'sweep:_warmShaders';
      if (/installWarm|warmShaders|keepVfx|moldMaterial|moldObjectVariants/.test(s)) return 'destruction/warm';
      if (/WebGLShadowMap/.test(s)) return 'shadowmap';
      if (/EffectComposer|ShaderPass|RenderPass|OutputPass|Pass\.js|Pass\.render|Pass\.render/.test(s)) return 'composer';
      if (/WebGLRenderer\.(render|compile)|renderObject|projectObject|setProgram|getProgram/.test(s)) return 'render-path';
      return 'other';
    };
    arr.push = function (...items) {
      for (const p of items) {
        const full = new Error().stack.split('\\n').slice(2, 40).map(x => x.trim());
        const prev = window.__k3.keys;
        window.__k3.log.push({ t: Math.round(performance.now()), phase: window.__k3.phase, mode: window.__vttWarm?.mode, pending: window.__vttWarm?.pending,
          name: p.name, cls: classify(full.join(' | ')), key: String(p.cacheKey), stack: full.slice(0, 26), idx: window.__k3.log.length });
        prev.push(String(p.cacheKey));
      }
      return origPush.apply(this, items);
    };
    // item 5: chamadas lentas de getProgramParameter (bloqueio esperando o driver)
    const proto = WebGL2RenderingContext.prototype;
    const orig = proto.getProgramParameter;
    proto.getProgramParameter = function (p, pname) {
      const t0 = performance.now(); const r = orig.call(this, p, pname); const dt = performance.now() - t0;
      if (dt > 50) window.__k3.slowGPP.push({ t: Math.round(t0), ms: Math.round(dt), pname, stack: new Error().stack.split('\\n').slice(2, 8).map(x => x.trim()).join(' | ') });
      return r;
    };
  }
  window.__k3.keys.length = 0;
  for (const p of rd.info.programs) window.__k3.keys.push(String(p.cacheKey));
`;
// assentar pela regra da spec: fila vazia e contagem parada por 2 s
const settle = `
  const settleRule = async (limit) => { const t0 = performance.now(); let stableSince = null, last = -1;
    while (performance.now() - t0 < limit) { await new Promise(r => setTimeout(r, 250));
      const w = window.__vttWarm; const n = window.vtt.engine.renderer.info.programs.length;
      const idle = w && w.mode === 'idle' && w.pending === 0;
      if (idle && n === last) { if (stableSince == null) stableSince = performance.now(); if (performance.now() - stableSince >= 2000) return { settledMs: Math.round(performance.now() - t0), programs: n }; }
      else stableSince = null; last = n; }
    return { settledMs: null, programs: window.vtt.engine.renderer.info.programs.length }; };`;
export default async ({ page, base }) => {
  await joinAsGM(page, base);
  const Q = process.env.Q || 'ultra';
  await mainEval(page, install);
  const out = {};
  out.load = (await mainEval(page, `${settle} window.__k3.phase = 'load'; const r = await settleRule(60000); return { ...r, capped: !!window.__vttWarm?.capped, overlayMs: window.__vttWarm?.overlayMs ?? null };`, 90000)).r;
  await mainEval(page, install);
  out.preset = (await mainEval(page, `${settle} const app = window.vtt; const R = await import('/js/engine/renderer.js');
    window.__k3.phase = 'preset'; app.engine.applyGraphics({ ...R.QUALITY_PRESETS[${JSON.stringify(Q)}], preset: ${JSON.stringify(Q)} });
    const r = await settleRule(90000); return { ...r, overlayMs: window.__vttWarm?.overlayMs ?? null, capped: !!window.__vttWarm?.capped };`, 120000)).r;
  out.idle = (await mainEval(page, `window.__k3.phase = 'idle'; const n0 = window.__k3.log.length; await new Promise(r => setTimeout(r, 4000)); return { n: window.__k3.log.length - n0 };`, 30000)).r;
  out.token = (await mainEval(page, `${settle} const st = window.vtt.store; const { createEntity } = await import('/js/shared/entities.js');
    window.__k3.phase = 'token'; const n0 = window.__k3.log.length; const t0 = performance.now();
    await st.createEntities([createEntity('token', { name: 'A', position: [0, 0, 0] })]);
    const createMs = Math.round(performance.now() - t0);
    await new Promise(r => setTimeout(r, 3000)); return { createMs, n: window.__k3.log.length - n0 };`, 90000)).r;
  // dump completo (cacheKey e pilha) para análise offline
  const dump = (await mainEval(page, `return { log: window.__k3.log, slowGPP: window.__k3.slowGPP };`, 60000)).r;
  out.dumpLen = dump.log.length;
  out.slowGPP = dump.slowGPP.length;
  out.dump = dump;
  return out;
};
