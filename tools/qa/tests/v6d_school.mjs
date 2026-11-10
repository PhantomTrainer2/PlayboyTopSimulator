// V6 pacote D — item 12 ("escolas às vezes nascem com lockers no meio do corredor"). Gera escolas (e cidades/vilas,
// onde a escola entra como construção) com várias sementes e tamanhos e confere cada armário vestiário (pack:locker):
//  - costas encostadas numa PAREDE de verdade (as duas pontas de trás a ≤ 0,15 m da face de uma parede; porta, janela
//    ou vão aberto não contam) e
//  - nada de bloquear porta: a frente do armário (0,9 m) não invade o vão de nenhuma porta (+0,4 m de folga).
// Env: SEEDS (1..30), SIZES (small,medium,large), SHOT=1 tira fotos da escola média seed 1 (antes/depois).
import { joinAsGM, mainEval } from '../lib.mjs';
import { T_HELPERS, D_HELPERS, routeSwap } from './v6d_lib.mjs';
// ORIG=1: serve o roomOpenings de antes (vão aberto com largura zero) para a foto/contagem "antes"
const SWAP_OPEN = [
  [`      for (const d of [...doors, ...front]) {
        if (d.open) continue;`, `      for (const d of [...doors, ...front]) {
        if (d.open) { const side = sideOf(r, d); if (side) out.push({ side, t0: Math.max(d.t0, d.axis === 'x' ? r.z0 : r.x0), t1: Math.min(d.t1, d.axis === 'x' ? r.z1 : r.x1), door: d, depth: 0.9 }); continue; }`],
  [`        if (side) out.push({ side, t0: Math.max(d.lo, a), t1: Math.min(d.hi, b), door: d, depth: 0.9 });`, `        if (side && !out.some(q => q.door === d)) out.push({ side, t0: Math.max(d.lo, a), t1: Math.min(d.hi, b), door: d, depth: 0.9 });`],
];
export default async ({ page, base, outDir, msgs }) => {
  const orig = process.env.ORIG ? await routeSwap(page, { 'engine/generators.js': SWAP_OPEN }) : [];
  await joinAsGM(page, base);
  const E = process.env;
  const SEEDS = E.SEEDS ? E.SEEDS.split(',') : Array.from({ length: 30 }, (_, k) => String(k + 1));
  const SIZES = (E.SIZES || 'small,medium,large').split(',');
  const r = await mainEval(page, `
    const G = await import('/js/engine/generators.js');
    await import('/js/build/establishments.js'); await import('/js/build/church.js'); await import('/js/places/gen.js'); await import('/js/build/city.js');
    const out = { maps: 0, lockers: 0, bad: [] };
    const check = (m, tag) => {
      out.maps++;
      const E = m.entities;
      const walls = E.filter(e => e.kind === 'wall');
      const doors = E.filter(e => e.kind === 'door');
      for (const l of E.filter(e => e.primitive === 'pack:locker')) {
        out.lockers++;
        const [x, y, z] = l.position, ry = l.rotation?.[1] || 0, c = Math.cos(ry), s = Math.sin(ry);
        const W = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]; // local → mundo (Y)
        const faceDist = ([px, pz]) => {
          let best = 9;
          for (const w of walls) {
            if ((w.bottom || 0) > y + 0.3 || (w.bottom || 0) + (w.height ?? 3) < y + 1.6) continue;
            const ax = w.a[0], az = w.a[1], dx = w.b[0] - ax, dz = w.b[1] - az, L2 = dx * dx + dz * dz || 1;
            const t = ((px - ax) * dx + (pz - az) * dz) / L2;
            if (t < -0.02 || t > 1.02) continue;
            const d = Math.hypot(px - ax - dx * t, pz - az - dz * t) - (w.thickness ?? 0.2) / 2;
            if (d < best) best = d;
          }
          return best;
        };
        const back = [W(-0.5, -0.25), W(0.5, -0.25)].map(faceDist);
        const probs = [];
        if (Math.max(...back) > 0.15) probs.push('sem parede atrás (' + back.map(v => v.toFixed(2)).join('/') + ')');
        // o armário (caixa) não pode ficar no caminho de uma porta: faixa de 1 m dos dois lados do vão, 0,2 m além
        // de cada batente (passagem livre para quem atravessa)
        const box = [W(-0.6, -0.25), W(0.6, -0.25), W(0.6, 0.25), W(-0.6, 0.25)];
        const bx0 = Math.min(...box.map(p => p[0])), bx1 = Math.max(...box.map(p => p[0])), bz0 = Math.min(...box.map(p => p[1])), bz1 = Math.max(...box.map(p => p[1]));
        for (const d of doors) {
          if (Math.abs((d.bottom || 0) - y) > 1) continue;
          const alongX = Math.abs(d.b[0] - d.a[0]) > Math.abs(d.b[1] - d.a[1]);
          const dx0 = Math.min(d.a[0], d.b[0]) - (alongX ? 0.2 : 1), dx1 = Math.max(d.a[0], d.b[0]) + (alongX ? 0.2 : 1);
          const dz0 = Math.min(d.a[1], d.b[1]) - (alongX ? 1 : 0.2), dz1 = Math.max(d.a[1], d.b[1]) + (alongX ? 1 : 0.2);
          if (bx0 < dx1 - 0.01 && bx1 > dx0 + 0.01 && bz0 < dz1 - 0.01 && bz1 > dz0 + 0.01) probs.push('na frente da porta "' + d.name + '"');
        }
        if (probs.length && out.bad.length < 40) out.bad.push({ tag, p: [x, z].map(v => Math.round(v * 100) / 100), ry: Math.round(ry * 100) / 100, probs });
      }
    };
    for (const size of ${JSON.stringify(SIZES)}) for (const seed of ${JSON.stringify(SEEDS)}) {
      check(G.generateMap('school', { size, seed, style: 'modern' }), 'school:' + size + ':' + seed);
    }
    for (const seed of ${JSON.stringify(SEEDS.slice(0, 6))}) check(G.generateMap('city', { size: 'medium', seed }), 'city:medium:' + seed);
    return out;
  `, 900000);
  const res = { orig, pass: !!r.ok && r.r.lockers > 0 && (orig.length ? r.r.bad.length > 0 : r.r.bad.length === 0), r: r.ok ? r.r : r.e };
  if (E.SHOT) {
    const s = await mainEval(page, `
      ${T_HELPERS} ${D_HELPERS}
      const T = window.__t, app = T.app, st = app.store;
      await T.quality('high');
      const g = await T.gen('school', { size: '${E.SHOT_SIZE || 'medium'}', seed: '${E.SHOT_SEED || 1}', style: 'modern' });
      await st.updateScene(st.viewSceneId, { 'environment.timeOfDay': 12, 'environment.timeSpeed': 0, 'vision.fogOfWar': false });
      // sem telhado na foto (de cima)
      const roofs = Object.values(st.scene.entities).filter(e => e.primitive === 'roof' || (e.kind === 'prop' && e.roof));
      for (const e of roofs) { const v = app.scenes.view(e.id); if (v?.root) v.root.visible = false; }
      const lk = Object.values(st.scene.entities).filter(e => e.primitive === 'pack:locker');
      for (let i = 0; i < 300 && lk.some(e => !app.scenes.view(e.id)?.content); i++) await T.sleep(200);
      return lk.map(e => e.position);`, 300000);
    const shots = [];
    if (s.ok) {
      await mainEval(page, `window.__t.cam(0, 26, 6, 0, 0, 0); await window.__t.frames(30); await new Promise(r => setTimeout(r, 800));`);
      await page.screenshot({ path: `${outDir}/v6d_school_${E.SHOT}_top.png` }); shots.push('top');
      const p = s.r[0];
      if (p) { await mainEval(page, `${D_HELPERS} await window.__d.look(${p[0]}, 1, ${p[2]}, 4.5, 1.4, 0.4);`); await page.screenshot({ path: `${outDir}/v6d_school_${E.SHOT}_locker.png` }); shots.push('locker'); }
    }
    res.shots = shots; res.shotLockers = s.ok ? s.r : s.e;
  }
  res.errors = msgs.filter(m => /pageerror|\[error\]/i.test(m)).slice(0, 8);
  return res;
};
