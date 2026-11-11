// V7-Z (item 44, travada do 1º golpe): DIAGNÓSTICO com o caminho REAL (mesma sequência do v7s_blood): cena nova →
// espadachim equipado → 1º golpe por arms.attackTarget → glory (finalização) → 1º jato de sangue.
// Conta programas GL CRIADOS (gl.createProgram, desde ANTES da cena nascer) por fase, e o pior quadro e os travamentos
// (linkProgram / getProgramParameter > 2 ms). Não depende da lista info.programs (ela troca itens e engana a contagem).
import { joinAsGM } from '../lib.mjs';
import { ev, arena, sleep, req } from './v5r_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const out = { phases: [] };
  await joinAsGM(page, base);
  // o hook entra ANTES de qualquer cena (o contexto GL já existe com o renderer)
  await ev(page, `const gl = window.vtt.engine.renderer.getContext(); window.__qaGL = { cp: 0, slow: [], log: [], t0: performance.now() };
    if (!gl.__qaHooked) { gl.__qaHooked = true;
      const cp = gl.createProgram.bind(gl); gl.createProgram = () => { window.__qaGL.cp++; window.__qaGL.log.push(Math.round(performance.now() - window.__qaGL.t0)); return cp(); };
      const lp = gl.linkProgram.bind(gl); gl.linkProgram = (p) => { const t = performance.now(); lp(p); const d = performance.now() - t; if (d > 2) window.__qaGL.slow.push(['link', Math.round(d)]); };
      const gp = gl.getProgramParameter.bind(gl); gl.getProgramParameter = (p, q) => { const t = performance.now(); const r = gp(p, q); const d = performance.now() - t; if (d > 2) window.__qaGL.slow.push(['param', Math.round(d)]); return r; };
    }
    return 1;`);
  // impressão digital de cada programa: os #define do fragment/vertex shader, no momento do link; e os eventos (fx, vfx, sangue)
  await ev(page, `const gl = window.vtt.engine.renderer.getContext(); window.__qaFP = []; window.__qaEv = []; const T0 = window.__qaGL.t0;
    if (!gl.__qaFP) { gl.__qaFP = true;
      const types = new Map(), progSh = new Map(), srcs = new Map();
      const cs = gl.createShader.bind(gl); gl.createShader = (t) => { const s = cs(t); types.set(s, t); return s; };
      const ss = gl.shaderSource.bind(gl); gl.shaderSource = (s, src) => { srcs.set(s, String(src)); return ss(s, src); };
      const ap = gl.attachShader.bind(gl); gl.attachShader = (p, s) => { const o = progSh.get(p) || {}; o[types.get(s) === gl.VERTEX_SHADER ? 'vs' : 'fs'] = s; progSh.set(p, o); return ap(p, s); };
      const lp = gl.linkProgram.bind(gl);
      gl.linkProgram = (p) => { const o = progSh.get(p) || {}; const def = (s) => (srcs.get(s) || '').split('\\n').filter(l => /^#define [A-Z]/.test(l)).map(l => l.replace('#define ', '')).join(' ');
        const fs = def(o.fs), vs = def(o.vs); const t = Math.round(performance.now() - T0);
        window.__qaFP.push({ t, fs: fs.slice(0, 260), vs: vs.slice(0, 120), mainFs: ((srcs.get(o.fs) || '').match(/void main/g) || []).length, len: (srcs.get(o.fs) || '').length });
        return lp(p); };
    }
    const app = window.vtt; const T = window.__qaGL.t0;
    const log = (k, x) => window.__qaEv.push([Math.round(performance.now() - T0), k, x]);
    const wrapFn = (obj, name, k) => { const f = obj?.[name]; if (typeof f !== 'function' || f.__qaW) return; const w = function (...a) { const t = performance.now(); const r = f.apply(this, a); const d = Math.round(performance.now() - t); if (d > 3) log(k + ' SYNC ' + d + 'ms', JSON.stringify(a[0] ?? '')?.slice(0, 60)); else log(k, ''); return r; }; w.__qaW = 1; obj[name] = w; };
    wrapFn(app, 'playFx', 'playFx'); wrapFn(app.vfx, 'spawn', 'vfx'); wrapFn(app.blood, 'hit', 'blood.hit'); wrapFn(app, 'impactFrame', 'impact');
    return 1;`);
  await req(page, 'room.settings', { changes: { 'gore.glory': true, 'gore.gloryWho': 'all', 'gore.gloryCam': true, 'gore.gloryCooldown': 0, 'gore.level': 1 } });
  // mesma geometria do v7s_blood: espadachim → alvo lateral
  const S = await arena(page, {
    tokens: [
      { name: 'Espadachim', kind: 'doll', at: [-2, 0, 0], facing: 0, hp: 30 },
      { name: 'Alvo', kind: 'doll', at: [-0.8, 0, 0], facing: Math.PI, hp: 6 },
    ],
  });
  const I = S.ids;
  const cpNow = () => ev(page, `return window.__qaGL.cp;`);
  const phase = async (name, code, { wait = 0 } = {}) => {
    const c0 = await cpNow();
    const t0 = Date.now();
    await ev(page, `
      window.__qaRec = { on: true, last: performance.now(), worst: 0, gaps: [] };
      const loop = () => { const r = window.__qaRec; if (!r?.on) return; const n = performance.now(); const g = n - r.last; r.worst = Math.max(r.worst, g); if (g > 40) r.gaps.push(Math.round(g)); r.last = n; requestAnimationFrame(loop); };
      requestAnimationFrame(loop); window.__qaGL.slow = []; window.__qaGL.log = []; return 1;`);
    if (code) await ev(page, `(async () => { const app = window.vtt; ${code} })(); return 1;`, 60000);
    if (wait) await sleep(wait);
    const r = await ev(page, `window.__qaRec.on = false; return { worst: Math.round(window.__qaRec.worst), gaps: window.__qaRec.gaps.slice(0, 12), slow: window.__qaGL.slow.slice(0, 12), cpAt: window.__qaGL.log.slice(0, 40) };`);
    const c1 = await cpNow();
    const fp = await ev(page, `const x = window.__qaFP.splice(0); const e = window.__qaEv.splice(0); return { fp: x.slice(0, 60), ev: e.slice(0, 60) };`);
    out.phases.push({ name, cp: c1 - c0, ms: Date.now() - t0, ...r, fp: fp.fp, ev: fp.ev });
    return c1 - c0;
  };
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(I.Espadachim)}, 'tpl:espada'); return 1;`);
  // backlog depois de criar a cena (v7s_blood espera ~3,5 s): quantos programas nascem sem ninguém fazer nada
  await phase('backlog 3.5 s (sem ação)', '', { wait: 3500 });
  await phase('backlog +5 s (sem ação)', '', { wait: 5000 });
  // 1º golpe: mesma chamada do v7s_blood
  await phase('1º golpe (attackTarget, corte lateral)', `app.arms.attackTarget(${JSON.stringify(I.Espadachim)}, ${JSON.stringify(I.Alvo)}, { style: 'slash', formula: '3', visibleRoll: false, approach: false });`, { wait: 2500 });
  // glory: a finalização (um golpe com lâmina, outro par de tokens perto)
  const S2 = await arena(page, { tokens: [{ name: 'Golpeador', kind: 'doll', at: [-4, 0, 3], facing: 0, hp: 30 }, { name: 'Vitima', kind: 'doll', at: [-3.4, 0, 3], facing: Math.PI, hp: 6 }] });
  await sleep(3000);
  const ids2 = S2.ids;
  await ev(page, `const app = window.vtt; await app.arms.equip(${JSON.stringify(ids2.Golpeador)}, 'tpl:espada'); return 1;`);
  await sleep(3000);
  await phase('glory kill (check + choose kill)', `
    const a = app.store.entity(${JSON.stringify(ids2.Golpeador)}), v = app.store.entity(${JSON.stringify(ids2.Vitima)});
    const g = await app.glory.check(a, v, 999); if (!g) return; await new Promise(r => setTimeout(r, 250)); await app.glory.choose(v.id, 'kill');`, { wait: 4500 });
  // 1º jato de sangue por fora do golpe (gore.add pelo servidor)
  await phase('1º jato (blood.splatter)', `await app.blood.splatter([-1.2, 0.01, 0.4], { amount: 1, direction: [1, 0, 0] });`, { wait: 1500 });
  out.progsTotal = await ev(page, `return window.vtt.engine.renderer.info.programs.length;`);
  out.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 12);
  out.pass = out.errors.length === 0;
  return out;
};
