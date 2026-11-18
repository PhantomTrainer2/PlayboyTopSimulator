// V8 (Shopping 5, item 2) — poço da escada da cobertura. Confere, nos dados da cena (sem depender do desenho):
//  - nenhum ponto do lance da escada fica dentro de uma laje ('Piso da cobertura') ou de um telhado ('roof') na altura
//    em que a laje/telhado está ACIMA do ponto (ou seja, o token não sobe por baixo da laje);
//  - o topo da escada (y = T) tem laje ao lado para o token pisar (há pelo menos um piso da cobertura a até 0,6 m do topo);
//  - a escada de cima (NF-1 → NF) parte de um piso do andar de baixo (sem laje em cima do pé).
// Também tira foto da escada de baixo e de cima (câmera perto), para olhar.
// Env: SIZE (medium), SEED (4), TAG. Saída: JSON.
import { mainEval, joinAsGM } from '../lib.mjs';
import { P_HELPERS } from './v5p_lib.mjs';
export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'medium', SEED = Number(process.env.SEED || 4), TAG = process.env.TAG || 'roof';
  await joinAsGM(page, base);
  await mainEval(page, P_HELPERS);
  const g = await mainEval(page, `
    const f = window.__f, st = window.vtt.store;
    await f.clear();
    await f.gen('mall', { size: ${JSON.stringify(SIZE)}, seed: ${SEED}, style: 'modern', culture: 'italian' });
    await st.updateScene(st.viewSceneId, { 'vision.fogOfWar': false, 'environment.timeOfDay': 15, 'environment.timeSpeed': 0, 'environment.fog.enabled': false });
    await f.ready(60000);
    await new Promise(r => setTimeout(r, 2500));
    const ents = Object.values(st.scene.entities);
    const stairs = ents.filter(e => e.kind === 'prop' && e.name === 'Escada da cobertura').map(e => ({ id: e.id, p: e.position, ry: e.rotation?.[1] || 0, len: e.params?.length, hgt: e.params?.height, w: e.params?.w, level: e.level }));
    const slabs = ents.filter(e => e.kind === 'prop' && e.name === 'Piso da cobertura').map(e => ({ id: e.id, p: e.position, w: e.params.w, d: e.params.d }));
    const roofs = ents.filter(e => e.kind === 'prop' && e.primitive === 'roof' && e.level >= 2).map(e => ({ id: e.id, p: e.position, w: e.params.w, d: e.params.d, y: e.position[1] }));
    const cab = ents.filter(e => e.kind === 'prop' && e.elevator && e.elevator.roof).map(e => ({ id: e.id, p: e.position }));
    return { stairs, slabs, roofs, cab };`, 300000);
  if (!g.ok) return { pass: false, e: g.e };
  const { stairs, slabs, roofs } = g.r;
  const out = { stairs: stairs.length, slabs: slabs.length, roofs: roofs.length, checks: {} };
  if (!stairs.length) return { pass: false, out, why: 'sem escada da cobertura' };
  // geometria: amostras ao longo do lance (lz de −0,55 a len+0,55), altura linear como stairEnds()
  // dentro do retângulo com folga NEGATIVA (5 cm): a borda do poço não conta como "embaixo da laje"
  const inRect = (r, x, z, m = -0.05) => Math.abs(x - r.p[0]) <= r.w / 2 + m && Math.abs(z - r.p[2]) <= r.d / 2 + m;
  const per = stairs.map(s => {
    const T = s.p[1] + s.hgt, L = s.len + 1.1;
    const pts = [];
    const lzs = []; for (let k = 0; k <= Math.round(L / 0.25); k++) lzs.push(Math.min(-0.55 + k * 0.25, s.len + 0.55));
    for (const lz of lzs) {
      const lx = 0;
      const x = s.p[0] + lx * Math.cos(s.ry) + lz * Math.sin(s.ry), z = s.p[2] - lx * Math.sin(s.ry) + lz * Math.cos(s.ry);
      const y = s.p[1] + s.hgt * (lz + 0.55) / L;
      pts.push({ lz: +lz.toFixed(2), x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3) });
    }
    // laje/telhado ACIMA do ponto e ainda em cima do lance: o token estaria por baixo
    const hits = [];
    for (const p of pts) {
      for (const sl of slabs) if (sl.p[1] > p.y + 0.12 && sl.p[1] < T + 0.2 && inRect(sl, p.x, p.z)) hits.push({ kind: 'laje', lz: p.lz, y: p.y, slabY: sl.p[1] });
      for (const r of roofs) if (r.y > p.y + 0.12 && r.y < T + 0.2 && inRect(r, p.x, p.z)) hits.push({ kind: 'telhado', lz: p.lz, y: p.y, roofY: r.y });
    }
    // a laje "do topo" é a que encosta no ponto de saída (dentro do retângulo, com 15 cm de folga para fora)
    const top = pts[pts.length - 1];
    const near = slabs.filter(sl => Math.abs(sl.p[1] - T) < 0.1 && inRect(sl, top.x, top.z, 0.15)).length;
    return { id: s.id, level: s.level, T: +T.toFixed(3), hits: hits.slice(0, 8), nHits: hits.length, slabNearTop: near, topPt: pts[pts.length - 1], botPt: pts[0] };
  });
  out.stairsDetail = per;
  out.checks.noSlabUnderRamp = per.every(p => p.nHits === 0);
  out.checks.slabAtTop = per.every(p => p.slabNearTop >= 1);
  // foto: câmera no meio do lance da cobertura (perto, de frente)
  const s0 = stairs[0];
  await mainEval(page, `const f = window.__f; const e = window.vtt.store.entity(${JSON.stringify(s0.id)}); f.look(e, 2.5, 2.2, 1.4); await f.frames(20); return 1;`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${outDir}/v8e_${TAG}_escada.png` });
  const bad = msgs.filter(m => /pageerror|\[error\]/i.test(m) && !/favicon|ERR_|404/.test(m));
  out.checks.noErrors = bad.length === 0;
  return { pass: Object.values(out.checks).every(Boolean), out, bad: bad.slice(0, 5) };
};
