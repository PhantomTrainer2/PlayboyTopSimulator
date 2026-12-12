// V8 (P9, 2º passo) — weather.wetGround gravado como NÚMERO ou true pelos geradores de tema (Tóquio noturna 0,6; cyberpunk 1; boate cyber 1)
// passa a molhar o chão (engine/groundCover.js lê número > 0 / true como { enabled: true, startedAt: 1 }). Controle: Tóquio de dia (sem chuva) segue seca.
// Para cada mapa: gera na cena, espera o aquecimento assentar (settleWarm), marca (PD) e confere wetAmount > 0 e 0 programas via RENDER.
// Env: SIZE=small SEED=3 Q=alta
import { setup, genScene, ev, cam, errs } from './x5_jc_lib.mjs';
import { PD } from './x5_diag_progs_lib.mjs';
import { settleWarm } from './warm_lib.mjs';

export default async ({ page, base, outDir, msgs }) => {
  const SIZE = process.env.SIZE || 'small', SEED = +(process.env.SEED || 3), Q = process.env.Q || 'alta';
  const out = { SIZE, SEED, cases: {}, checks: {} };
  await setup(page, base, Q);
  await ev(page, PD);
  const cases = [
    ['tokyo_night', 'japan-modern', { night: true }, true],
    ['cyberpunk', 'cyberpunk', {}, true],
    ['nightclub_cyber', 'nightclub', { layout: 'cyber', style: 'modern' }, true],
    ['tokyo_day_control', 'japan-modern', { night: false }, false],
  ];
  for (const [name, type, opts, wet] of cases) {
    const g = await genScene(page, type, SIZE, SEED, opts);
    await ev(page, `await window.__t.sleep(2500); return 1;`);
    const warm = await settleWarm(page, 240000);
    await ev(page, `return window.__pd.mark(${JSON.stringify(name)}).n;`);
    await ev(page, `await window.__t.sleep(3500); return 1;`);
    const r = await ev(page, `
      const app = window.vtt, w = app.store.scene.weather || {}, gc = app.groundCover;
      const rep = window.__pd.report(${JSON.stringify(name)});
      return { type: w.type, wetGround: w.wetGround ?? null, wetAmount: gc ? +gc.wetAmount.toFixed(3) : null, wetEnabled: gc ? !!gc.wet?.enabled : null, byVia: rep.byVia, render: rep.fresh.filter(f => f.via === 'RENDER').map(f => ({ name: f.name, users: f.users, stack: (f.stack || []).slice(0, 5) })), programs: rep.after };`, 60000);
    out.cases[name] = { n: g.n, warm: { settled: warm.settled, waitedMs: warm.waitedMs }, ...r };
    // 'type' rain liga o chão molhado sozinho só no formato ausente; aqui o valor numérico precisa valer por si
    // controle: o estado do groundCover fica desligado (o wetAmount ainda pode estar secando da cena anterior)
    const okWet = wet ? (r.wetAmount ?? 0) > 0.5 && r.wetEnabled === true : r.wetEnabled === false;
    out.checks[name + '_wet'] = { ok: okWet, wetAmount: r.wetAmount, wetEnabled: r.wetEnabled, wetGround: r.wetGround, type: r.type };
    out.checks[name + '_no_RENDER_programs'] = { ok: (r.byVia.RENDER || 0) === 0, byVia: r.byVia, render: r.render };
  }
  const pErr = errs(msgs);
  out.errors = pErr;
  out.checks.no_page_errors = { ok: pErr.length === 0 };
  out.pass = Object.values(out.checks).every(v => v.ok);
  return out;
};
