// X9 (P13, 2.4f Lago real) — (1) encolher/apagar um lago escavado devolve o relevo original fora da nova forma;
// (2) o fundo escavado não tem degraus de quantização (altura em 8 bits: ~8 cm quando a faixa do terreno cresce).
// Tudo é medido no cliente de uma JOGADORA (lê o terreno decodificado dos blocos gravados, como depois de recarregar a mesa),
// porque o mestre que escava ainda tem as alturas em ponto flutuante. Também: 0 programas de shader compilados no jogo.
// Uso: node tools/qa/run.mjs <base> tools/qa/tests/x9_p13_lake.mjs tools/qa/out/x9_p13
import { joinAsGM, joinAsPlayer } from '../lib.mjs';
import { ev, mkScene, sleep } from './x5_c3_lib.mjs';
import { settleWarm } from './warm_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';

// Relevo de base não trivial (morro de ops, em ponto flutuante) cobrindo parte do lago; terreno 64 m, res 129 (0,5 m).
const HILL = { ops: [{ op: 'fill', layer: 'grass' }, { op: 'stroke', points: Array.from({ length: 14 }, () => [8, 4]), radius: 8, strength: 1, mode: 'raise', relief: false }] };

// roda na página da jogadora: mede o terreno contra a base `window.__orig` (metros por amostra) e o perfil ideal do lago.
// args: { old: entidade do lago antes de encolher, cur: entidade atual (ou null se apagada) }
const MEASURE = (args) => `
  const A = ${JSON.stringify(args)};
  const app = window.vtt, tv = app.scenes.viewsOf('terrain')[0];
  const { waterInfo } = await import('/js/engine/water.js');
  const R = tv.res, st = tv.step, hr = tv.hRange, ho = tv.hOffset, O = window.__orig;
  const Y = (i, j) => tv.heights[j * R + i] * hr + ho;
  const out = { hOffset: +ho.toFixed(3), hRange: +hr.toFixed(3), step: +(hr / 255).toFixed(4) };
  let nOut = 0, worstOut = 0, nBed = 0, worstBed = 0, nIn = 0, minIn = 9;
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
    const x = tv.minX + i * st, z = tv.minZ + j * st;
    const io = waterInfo(A.old, x, z), ic = A.cur ? waterInfo(A.cur, x, z) : null;
    const wasCarved = io && io.bed > 0.001;
    if (wasCarved && (!ic || !(ic.bed > 0.001))) { nOut++; worstOut = Math.max(worstOut, Math.abs(Y(i, j) - O[j * R + i])); }   // fora da forma nova (ou lago apagado): relevo original
    if (ic && ic.bed > 1.0) { nBed++; worstBed = Math.max(worstBed, Math.abs(Y(i, j) - (A.cur.position[1] - ic.bed))); }          // fundo: bate com o perfil analítico
    if (ic && ic.bed > 0.5) { nIn++; minIn = Math.min(minIn, Y(i, j)); }
  }
  out.nOut = nOut; out.worstOut = +worstOut.toFixed(4); out.nBed = nBed; out.worstBed = +worstBed.toFixed(4); out.minIn = nIn ? +minIn.toFixed(2) : null;
  // perfil do fundo a cada 10 cm (superfície bilinear do terreno). Referência = bilinear do perfil ANALÍTICO nos 4 nós em volta
  // (assim o erro de interpolar uma curva entre nós não conta: só sobra o erro de quantização/gravação dos nós).
  //   rawJump = maior salto bruto entre amostras vizinhas; flatJump = o mesmo onde a própria referência varia < 0,5 cm por 10 cm
  //   (fundo plano: ali qualquer salto é degrau); refErr = maior |terreno − referência| ao longo das linhas.
  let rawJump = 0, flatJump = 0, refErr = 0, nP = 0, nFlat = 0;
  if (A.cur) {
    const V = (i, j) => { const inf = waterInfo(A.cur, tv.minX + i * st, tv.minZ + j * st); return inf && inf.bed > 1.0 ? A.cur.position[1] - inf.bed : null; };
    const refAt = (x, z) => {
      const fx = (x - tv.minX) / st, fz = (z - tv.minZ) / st, i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
      const a = V(i, j), b = V(i + 1, j), c = V(i, j + 1), d = V(i + 1, j + 1);
      if (a === null || b === null || c === null || d === null) return null;
      return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
    };
    const line = (x0, z0, x1, z1) => {
      const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.1); let prev = null;
      for (let k = 0; k <= n; k++) {
        const x = x0 + (x1 - x0) * k / n, z = z0 + (z1 - z0) * k / n, t = tv.surfaceHeightAt(x, z), v = t === null ? null : refAt(x, z);
        if (v === null) { prev = null; continue; }
        refErr = Math.max(refErr, Math.abs(t - v));
        if (prev) {
          const jt = Math.abs(t - prev.t); rawJump = Math.max(rawJump, jt); nP++;
          if (Math.abs(v - prev.v) < 0.005) { flatJump = Math.max(flatJump, jt); nFlat++; }
        }
        prev = { t, v };
      }
    };
    const hx = (A.cur.size[0] / 2) - 1.2, hz = (A.cur.size[1] / 2) - 1.2;
    line(-hx, 0, hx, 0); line(0, -hz, 0, hz); line(-hx, -hz * 0.6, hx, hz * 0.6);
  }
  out.rawJump10 = +rawJump.toFixed(4); out.flatJump10 = +flatJump.toFixed(4); out.nFlat = nFlat; out.refErr = +refErr.toFixed(4); out.nProfile = nP;
  return out;`;

const histLen0 = pg => ev(pg, `const H = window.vtt.store._hist(); return { undo: H.undo.length, redo: H.redo.length };`);
export default async ({ page, browser, base, outDir, msgs }) => {
  const roomId = await joinAsGM(page, base);
  const out = { checks: {} };
  const ok = (k, v, info) => { out.checks[k] = v; if (info !== undefined) out.checks[k + '_info'] = info; };
  out.scene = await mkScene(page, { terrain: HILL });
  out.settle = await settleWarm(page, 90000);
  await ev(page, PD);
  const pd = await ev(page, `return window.__pd.mark('p13');`);
  // jogadora entra antes de escavar (recebe as alterações pelo mesmo caminho de quem entra depois)
  const P = await joinAsPlayer(browser, base, roomId, 'Jogadora', msgs);
  await sleep(2500);
  // base original (metros por amostra) ANTES de qualquer escavação
  const orig = await ev(page, `const tv = window.vtt.scenes.viewsOf('terrain')[0], a = []; for (let k = 0; k < tv.heights.length; k++) a.push(+(tv.heights[k] * tv.hRange + tv.hOffset).toFixed(5)); return a;`);
  await ev(P.page, `window.__orig = ${JSON.stringify(orig)}; return 1;`);
  const hillMax = Math.max(...orig), hillMin = Math.min(...orig);
  ok('base: relevo não trivial (morro > 0,3 m sobre o piso)', hillMax > 0.3 && hillMin > -0.05, { hillMax, hillMin });
  const lake0 = await ev(page, `return JSON.parse(JSON.stringify(window.vtt.store.entity(window.__wid)));`);

  // 1) escava
  out.h0 = await histLen0(page);
  await ev(page, `window.__pd.mark('carve'); return 1;`);
  out.carve = await ev(page, `const r = await window.vtt.water.carve(window.__wid); await new Promise(r => setTimeout(r, 2500)); return r;`);
  out.h1 = await histLen0(page);
  ok('carve ok', out.carve.ok === true, out.carve);
  ok('fluxo normal: escavar entra no histórico (como antes)', out.h1.undo > out.h0.undo, { antes: out.h0, depois: out.h1 });
  await sleep(2500);
  out.m1 = await ev(P.page, MEASURE({ old: lake0, cur: lake0 }));
  ok('escavado: fundo no cliente de outra pessoa bate com o perfil (pior < 1 cm)', out.m1.nBed > 100 && out.m1.worstBed < 0.01, out.m1);
  ok('escavado: salto bruto do fundo a cada 10 cm onde o perfil é plano < 2 cm', out.m1.nFlat >= 0 && out.m1.flatJump10 < 0.02, { flat: out.m1.flatJump10, nFlat: out.m1.nFlat, raw: out.m1.rawJump10 });
  ok('escavado: superfície do fundo bate com a referência bilinear (erro < 1 cm)', out.m1.nProfile > 100 && out.m1.refErr < 0.01, { refErr: out.m1.refErr, hOffset: out.m1.hOffset });
  ok('escavado: centro realmente fundo (< -2,5 m)', out.m1.minIn < -2.5, out.m1.minIn);
  // fotos no cliente do mestre (a da jogadora sai escura: neblina de guerra); antes, o terreno é reconstruído dos blocos gravados
  const shot = async (pg, name, pos, tgt) => {
    await ev(pg, `const app = window.vtt; app.cameras.setMode('orbit'); app.cameras.flight = null;
      app.engine.camera.position.set(${pos.join(',')}); app.cameras.controls.target.set(${tgt.join(',')}); app.cameras.controls.update();
      await new Promise(r => setTimeout(r, 2200)); return 1;`);
    await pg.screenshot({ path: `${outDir}/${name}.png` });
  };
  out.progsCarve = await ev(page, `return window.__pd.report('carve', { full: true });`);
  await ev(page, `window.__pd.mark('photo'); const tv = window.vtt.scenes.viewsOf('terrain')[0]; tv.update(tv.e); return 1;`);
  await sleep(1500);
  await shot(page, 'p13_bed', [-2.5, -1.2, 5.5], [3, -2.9, 0]);
  out.progsPhoto = await ev(page, `return window.__pd.report('photo', { full: false });`);

  await ev(page, `window.__pd.mark('shrink'); return 1;`);
  // 2) encolhe o lago (16x12 -> 8x6)
  await ev(page, `await window.vtt.store.updateEntity(window.__wid, { size: [8, 6] }); await new Promise(r => setTimeout(r, 6000)); return 1;`);
  out.h2 = await histLen0(page);
  ok('fluxo normal: encolher (e re-escavar) entra no histórico (como antes)', out.h2.undo > out.h1.undo, { antes: out.h1, depois: out.h2 });
  const lake1 = await ev(page, `return JSON.parse(JSON.stringify(window.vtt.store.entity(window.__wid)));`);
  await sleep(2500);
  out.m2 = await ev(P.page, MEASURE({ old: lake0, cur: lake1 }));
  ok('encolhido: lago marcado como escavado de novo', await ev(page, `return window.vtt.water.isCarved(window.vtt.store.entity(window.__wid));`) === true);
  ok('encolhido: amostras fora da forma nova voltam ao relevo original (±1 cm)', out.m2.nOut > 50 && out.m2.worstOut < 0.01, out.m2);
  ok('encolhido: fundo novo sem degraus (pior < 1 cm; erro da superfície < 1 cm)', out.m2.nBed > 10 && out.m2.worstBed < 0.01 && out.m2.refErr < 0.01, out.m2);
  out.progsShrink = await ev(page, `return window.__pd.report('shrink', { full: true });`);
  await shot(page, 'p13_shrunk', [2.5, -1.0, 5.5], [0, -2.9, 0]);
  await ev(page, `window.__pd.mark('del'); return 1;`);
  // 3) apaga o lago
  await ev(page, `await window.vtt.store.deleteEntities([window.__wid]); await new Promise(r => setTimeout(r, 4500)); return 1;`);
  await sleep(2500);
  out.m3 = await ev(P.page, MEASURE({ old: lake0, cur: null }));
  ok('apagado: o relevo todo volta ao original (±1 cm)', out.m3.nOut > 100 && out.m3.worstOut < 0.01, out.m3);

  out.progsDel = await ev(page, `return window.__pd.report('del', { full: true });`);
  await shot(page, 'p13_deleted', [9, 2.5, 9], [3, 0, 0]);
  // 4) desfazer / refazer (store.undo/redo): a exclusão do lago vira histórico; o terreno também (updateEntity do uncarve)
  await ev(page, `window.__pd.mark('undo'); return 1;`);
  const hasWater = async pg => ev(pg, `return !!window.vtt.store.entity(window.__wid);`);
  const cbKeys = async pg => ev(pg, `const t = window.vtt.store.entity(window.__tid); return Object.keys(t?.carveBase || {});`);
  await ev(P.page, `window.__wid = ${JSON.stringify(await ev(page, 'return window.__wid;'))}; window.__tid = ${JSON.stringify(await ev(page, 'return window.__tid;'))}; return 1;`);
  // exatamente UMA chamada de store.undo()/redo() por passo (a exclusão é 1 passo de histórico; o terreno devolvido não entra no histórico)
  const histLen = pg => ev(pg, `const H = window.vtt.store._hist(); return { undo: H.undo.length, redo: H.redo.length, canRedo: window.vtt.store.canRedo };`);
  const stepTo = async (fn, wantWater) => {
    const r = await ev(page, `return await window.vtt.store.${fn}();`);
    await sleep(3000);
    return { n: 1, last: r, water: await hasWater(page), want: wantWater, h: await histLen(page) };
  };
  out.undo1 = await stepTo('undo', true);
  await sleep(3500); // handler (800 ms) + escavar de novo + eco
  ok('undo (1 chamada): a água voltou (mestre e jogadora) e canRedo = true', out.undo1.water === true && await hasWater(P.page) && out.undo1.h.canRedo === true, out.undo1);
  out.m4 = await ev(P.page, MEASURE({ old: lake0, cur: lake1 }));
  ok('undo: leito escavado de novo (fundo < 1 cm nos nós; fora da forma = original ±1 cm)', out.m4.nBed > 10 && out.m4.worstBed < 0.01 && out.m4.nOut > 50 && out.m4.worstOut < 0.01, out.m4);
  out.cb4 = { player: await cbKeys(P.page), gm: await cbKeys(page) };
  ok('undo: terreno tem carveBase.<id> de novo (jogadora e mestre)', out.cb4.player.includes(out.out_wid = await ev(page, 'return window.__wid;')) && out.cb4.gm.includes(out.out_wid), out.cb4);
  // refazer = apagar de novo: relevo volta (< 2 mm)
  out.redo1 = await stepTo('redo', false);
  await sleep(2500);
  out.m5 = await ev(P.page, MEASURE({ old: lake0, cur: null }));
  ok('redo (1 chamada): água apagada', out.redo1.water === false, out.redo1);
  ok('redo (apagar): relevo volta ao original (< 2 mm) e sem carveBase', out.m5.nOut > 100 && out.m5.worstOut < 0.002 && !(await cbKeys(P.page)).includes(out.out_wid), { m: out.m5, redo: out.redo1, cb: await cbKeys(P.page) });
  // desfazer de novo: sem escavação duplicada (a água volta uma vez, fundo igual)
  out.undo2 = await stepTo('undo', true);
  await sleep(3500);
  out.m6 = await ev(P.page, MEASURE({ old: lake0, cur: lake1 }));
  const nWater = await ev(page, `return Object.values(window.vtt.store.scene.entities).filter(e => e.kind === 'water').length;`);
  ok('undo 2 (1 chamada): canRedo = true', out.undo2.water === true && out.undo2.h.canRedo === true, out.undo2);
  ok('undo 2: água volta uma vez só, leito certo (fundo < 1 cm; fora = original ±1 cm)', nWater === 1 && out.m6.nBed > 10 && out.m6.worstBed < 0.01 && out.m6.worstOut < 0.01, { nWater, m: out.m6, undo: out.undo2 });
  out.redo2 = await stepTo('redo', false);
  await sleep(2500);
  out.m7 = await ev(P.page, MEASURE({ old: lake0, cur: null }));
  ok('redo 2 (1 chamada): água apagada', out.redo2.water === false, out.redo2);
  ok('redo 2 (apagar): sem buraco (erro < 2 mm)', out.m7.nOut > 100 && out.m7.worstOut < 0.002, { m: out.m7, redo: out.redo2 });
  out.progsUndo = await ev(page, `return window.__pd.report('undo', { full: true });`);
  // contrato: nenhum programa de shader novo no quadro
  out.progs = await ev(page, `return window.__pd.report('p13', { full: false });`);
  // o 1º escavar troca o recorte do terreno por leito real (variante de shader do chão, C3, já existente no HEAD: 4 programas); encolher e apagar não podem compilar nada no quadro
  ok('encolher, apagar, desfazer e refazer: 0 programas compilados no quadro (RENDER)', !out.progsShrink.byVia?.RENDER && !out.progsDel.byVia?.RENDER && !out.progsUndo.byVia?.RENDER, { shrink: out.progsShrink.byVia, del: out.progsDel.byVia, carve: out.progsCarve.byVia, undoRedo: out.progsUndo.byVia, photoRebuild: out.progsPhoto.byVia });
  out.pd0 = pd.n;
  await P.ctx.close();
  out.errors = msgs.filter(m => !/favicon|WebGL|GPU stall/i.test(m)).slice(0, 8);
  out.pass = Object.entries(out.checks).filter(([k]) => !k.endsWith('_info')).every(([, v]) => v === true) && out.errors.length === 0;
  return out;
};
