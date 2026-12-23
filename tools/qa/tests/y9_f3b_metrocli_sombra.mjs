// V9 (3.2g) — sonda de custo: de onde vêm os desenhos com o trem andando. Conta por câmera (principal, sombra do sol,
// outras) e por dono do objeto, quadro a quadro, com o trem parado e andando.
// Uso (em tools/qa): CITY=city GPU=1 node run.mjs http://localhost:3641 tests/y9_f3b_metrocli_sombra.mjs out/y9_f3b_metrocli
import { mainEval, joinAsGM } from '../lib.mjs';
import { T_HELPERS } from './v5t_lib.mjs';
import { run, makeCity } from './y9_f3b_metrocli_img.mjs';
import { writeFileSync } from 'node:fs';

export default async ({ page, base, outDir }) => {
  const city = process.env.CITY || 'city', out = { city, arms: [] };
  await joinAsGM(page, base);
  await mainEval(page, T_HELPERS);
  await run(page, `await window.__t.quality('${process.env.Q || 'media'}'); return true;`);
  await makeCity(page, city);
  for (const view of (process.env.VIEWS || 'plataforma,rua').split(',')) {
    for (const [arm, moving] of [['parado', 0], ['andando', 1], ['parado', 0], ['andando', 1]]) {
      const r = await run(page, `
        const e = stationE(1), F = e.params.floor, s = e.params.side;
        const V = { plataforma: [local(e, -8, F + 1.75, s * 4.3), local(e, 4, F + 1, s * 0.8)], rua: [local(e, -22, 1.7, s * 9), local(e, 6, 5.5, 0)] }['${view}'];
        await freeze(1, 8);
        cam(V[0], V[1]); await wait(2500);
        if (${moving}) {
          // sempre a mesma fase: parte da estação 1
          const tt = L.timetable(lineE().metro.line), q = tt.segs.find(q => q.dwell && q.st === 1);
          await st.updateEntities([{ id: lineE().id, changes: { 'metro.run': { on: true, t0: app.socket.serverNow() - Math.round((q.t + q.dur - 1) * 1000), off: 0 } } }]);
          await wait(1200);
        }
        const R = app.engine.renderer, P = app.engine.postfx, sun = app.scenes.environment.sun;
        const frames = [], owners = {};
        let cur = null;
        const ownerOf = o => {
          for (let p = o; p; p = p.parent) {
            if (p.name?.startsWith('metro-')) return p.name;
            const id = p.userData?.entityId;
            if (id) { const x = st.entity(id); return x ? (x.kind === 'prop' ? 'prop:' + String(x.primitive).replace(/^pack:/, '').split(':')[0] : x.kind) : 'entidade'; }
          }
          return o.name || o.type;
        };
        const rbd = R.renderBufferDirect;
        R.renderBufferDirect = function (camera, scene, geo, mat, object, group) {
          const k = camera === app.engine.camera ? 'principal' : camera === sun.shadow.camera ? 'sol' : camera.isPerspectiveCamera ? 'pontual' : 'outras';
          if (cur) { cur[k]++; const o = k + ' ' + ownerOf(object); owners[o] = (owners[o] || 0) + 1; }
          return rbd.apply(this, arguments);
        };
        const orig = P.render;
        P.render = function (...a) {
          cur = { principal: 0, sol: 0, pontual: 0, outras: 0, pedido: sun.shadow.needsUpdate ? 1 : 0 };
          const t = performance.now();
          try { return orig.apply(this, a); } finally {
            cur.cpu = performance.now() - t; const tr = app.metro.trains()[0]; cur.v = tr.v; cur.d = tr.cars[0].d;
            frames.push(cur); cur = null;
          }
        };
        for (let i = 0; i < 300; i++) await new Promise(r => requestAnimationFrame(r));
        P.render = orig; R.renderBufferDirect = rbd;
        const stat = f => { const a = frames.map(f).sort((x, y) => x - y); return { media: +(a.reduce((s, x) => s + x, 0) / a.length).toFixed(1), mediana: +a[a.length >> 1].toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1) }; };
        return {
          n: frames.length, total: stat(f => f.principal + f.sol + f.pontual + f.outras), principal: stat(f => f.principal), sol: stat(f => f.sol),
          pontual: stat(f => f.pontual), outras: stat(f => f.outras), cpu: stat(f => f.cpu),
          quadrosComSombraSol: frames.filter(f => f.sol > 0).length, v: [frames[0]?.v, frames.at(-1)?.v], d: [frames[0]?.d, frames.at(-1)?.d],
          donos: Object.fromEntries(Object.entries(owners).map(([k, n]) => [k, +(n / frames.length).toFixed(1)]).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 25)),
        };`, 300000);
      out.arms.push({ view, arm, ...r });
      writeFileSync(outDir + '/sombra.json', JSON.stringify(out, null, 1));
      console.error('[sombra]', view, arm, JSON.stringify({ total: r.total, principal: r.principal, sol: r.sol, pontual: r.pontual, cpu: r.cpu, comSol: r.quadrosComSombraSol }));
    }
  }
  return { pass: true, arms: out.arms.length };
};
