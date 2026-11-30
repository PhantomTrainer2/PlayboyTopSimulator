// W4 D (14): métricas dos clipes de mancar em Node (sem navegador): tornozelo mínimo, pés no ar, afundar, amplitude de tronco/cabeça.
//   node tools/qa/tests/w4_d_limp.mjs
const chars = new URL('../../../public/js/characters/', import.meta.url).href;
const A = await import(chars + 'anims.js');
const R = await import(chars + 'rig.js');
const C = await import(chars + 'catalog.js');
const D = R.measure(C.normalize(C.DEFAULT_RECIPE));
const N = 48;
const rows = {};
for (const n of ['walk', 'walk~L___', 'walk~M_A_', 'run', 'run~L___', 'sneak', 'walk~___S']) {
  const nm = A.resolveAnim(n); const def = A.ANIMS[nm];
  const ys = [], hs = [], sr = [], hp = [];
  for (let i = 0; i < N; i++) {
    const t = i / N; const pose = def.pose(t, { D, armed: null }); const J = R.solve(D, pose);
    ys.push([J.legL.A[1], J.legR.A[1]]); hs.push(J.P0[1]); sr.push(pose.spine.roll || 0); hp.push(pose.head.pitch || 0);
  }
  const base = Math.min(...ys.flat()); let both = 0;
  for (const y of ys) if (y[0] > base + 0.02 && y[1] > base + 0.02) both++;
  const rg = a => +(Math.max(...a) - Math.min(...a)).toFixed(3);
  rows[n] = { minAnkle: +base.toFixed(4), bothAirFrac: +(both / N).toFixed(2), hipRange: rg(hs), spineRollRange: rg(sr), headPitchRange: rg(hp) };
}
console.log(JSON.stringify(rows, null, 1));
