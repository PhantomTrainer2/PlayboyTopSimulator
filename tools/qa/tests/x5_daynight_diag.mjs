// V8 (regressão) — diagnóstico dos programas novos na troca dia→noite da cidade moderna (status.md: "+7–9 programas").
// Critério: conta só programas compilados no QUADRO (via RENDER, instalados por PD em x5_diag_progs_lib.mjs), não o total
// de info.programs, que inclui o aquecimento de fundo.
// Gera a cidade média (semente 1) às 14 h, passa a câmera por vários pontos DUAS vezes de dia (estabiliza), guarda os
// programas; vai para 22 h e repete os mesmos pontos. Para cada programa novo lista quem o usa (malha, material, tipo,
// visível?) e o trecho do cacheKey que difere do programa mais parecido de mesmo nome. Depois volta ao dia e à noite de
// novo (2º ciclo não deve compilar nada). SEED=1 SIZE=medium Q=high
import { boot, genCity, setTime, cam, ev } from './x5_ua_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
export default async ({ page, base }) => {
  const E = process.env;
  await boot(page, base, E.Q || 'high');
  await ev(page, PD);
  const r = await genCity(page, { size: E.SIZE || 'medium', seed: Number(E.SEED || 1) });
  const b = r.box, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const V = [
    [[cx + 70, 30, cz + 90], [cx, 6, cz]], [[cx + 0.1, 150, cz + 0.1], [cx, 0, cz]],
    [[cx - 20, 2.4, cz + 15], [cx, 1.5, cz]], [[cx + 25, 3, cz - 20], [cx, 1.5, cz]],
    [[cx - 60, 12, cz - 60], [cx, 3, cz]], [[cx + 5, 2, cz + 5], [cx + 30, 2, cz + 30]],
  ];
  const tour = async () => { for (const v of V) await cam(page, v[0], v[1], 1500); };
  const snap = () => ev(page, `return window.vtt.engine.renderer.info.programs.map(p => p.id);`);
  const out = { n: r.n };
  await setTime(page, 14); await tour(); await tour();
  const day = await snap();
  const tDay = await ev(page, `return performance.now();`);
  out.day = day.length;
  await setTime(page, 22); await tour();
  const night = await snap();
  out.night = night.length;
  out.renderNight = await ev(page, `return window.__pdLog.filter(x => x.via === 'RENDER' && x.t > ${tDay}).map(x => ({ id: x.id, obj: x.obj, mat: x.mat, shadowPass: x.shadowPass, diff: x.closestDiff }));`);
  out.detail = await ev(page, `
    const R = window.vtt.engine.renderer, before = new Set(${JSON.stringify(day)});
    const P = R.info.programs, fresh = P.filter(p => !before.has(p.id));
    const users = new Map();
    const scenes = [window.vtt.engine.scene];
    for (const sc of scenes) sc.traverse(o => {
      for (const m of [].concat(o.material || [])) {
        if (!m) continue;
        const cp = R.properties.get(m)?.currentProgram;
        if (!cp || before.has(cp.id)) continue;
        const a = users.get(cp.id) || []; users.set(cp.id, a);
        if (a.length < 4) a.push({ obj: o.name || o.type, parent: o.parent?.name || o.parent?.type, vis: o.visible, type: m.type, mat: m.name || '', ud: Object.keys(m.userData || {}).slice(0, 4).join(','), transparent: m.transparent, side: m.side, inst: !!o.isInstancedMesh, ic: !!o.instanceColor, vc: !!m.vertexColors, map: !!m.map, emap: !!m.emissiveMap, fog: m.fog, defines: Object.keys(m.defines || {}).join(',') });
      }
    });
    const diff = (a, b) => { const A = a.split(','), B = b.split(','); const d = []; for (let i = 0; i < Math.max(A.length, B.length); i++) if (A[i] !== B[i]) d.push(i + ':' + A[i] + '≠' + B[i]); return d.slice(0, 12); };
    return fresh.map(p => {
      const same = P.filter(q => q !== p && q.name === p.name && before.has(q.id));
      let best = null, bd = 1e9;
      for (const q of same) { const d = diff(p.cacheKey, q.cacheKey); if (d.length < bd) { bd = d.length; best = d; } }
      return { id: p.id, name: p.name, users: users.get(p.id) || [], closestDiff: best };
    });`, 120000);
  const tNight = await ev(page, `return performance.now();`);
  await setTime(page, 14); await tour();
  out.day2 = (await snap()).length;
  await setTime(page, 22); await tour();
  out.night2 = (await snap()).length;
  out.renderCycle2 = await ev(page, `return window.__pdLog.filter(x => x.via === 'RENDER' && x.t > ${tNight}).length;`);
  out.newFirstNight = out.night - out.day;
  out.newSecondCycle = out.night2 - out.night;
  out.pass = out.renderNight.length === 0 && out.renderCycle2 === 0;
  return out;
};
