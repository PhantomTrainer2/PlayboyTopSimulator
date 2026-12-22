// V8 (2.1f) — FLIP no ar (Ctrl no ar depois do pulo, ou Ctrl+Espaço; o evento `move.flip` nasce em actions/movement.js).
// O token fica suspenso no ar enquanto rola o teste de Acrobacia (CD 12, 'flip' em rules/config.js; mín. ~0,35 s, no máx. ~3 s):
//   - sucesso: ganha um impulso e dá o giro completo (boneco: A.flip + giro da camada de pose; PNG/modelo: o mesmo giro em torno
//     do centro do corpo), visível para todos por app.playFx('act.flip');
//   - falha: cai de mau jeito (A.flip_fail + corpo tombando) e o servidor tira 2 de dano FIXOS ao pousar (climb.fall, cause 'flip':
//     só o dono, só quem avisou 'flip.start' no ar nos últimos 8 s, uma vez).
// Sem ficha ou com o teste desligado pelo mestre (regras → "Flip no ar"), o flip é sempre bem-sucedido.
import { B, r3, synth } from '../actions/util.js';
import { showBubble } from '../actions/poses.js';
import { commitNow } from '../actions/movement.js';
import { deepWaterAt } from '../actions/climb.js';

const MIN_HOLD = 0.35, MAX_HOLD = 3.2, BOOST = 4.0, DUR_OK = 0.7, DUR_FAIL = 0.6;

export function install(app) {
  const st = app.store;

  async function run(id) {
    const e = st.entity(id), v = app.scenes.view(id), J = B.jumps.get(id);
    if (!e || !v || !J || J.freezeT > 0) return;
    const t0 = performance.now();
    J.freezeT = MAX_HOLD; J.vy = 0;
    app.socket.request('flip.start', { sceneId: st.viewSceneId, id }).catch(() => { });
    let ok = true;
    try {
      if (app.rules?.wants?.('flip')) {
        const r = await app.rules.check(id, 'acrobatics', { action: 'flip', force: true, dc: 12, label: 'Flip', auto: true });
        if (r && !r.skipped && !r.cancelled && r.ok === false) ok = false;
      }
    } catch (err) { console.warn('[flip] teste', err?.message || err); }
    const hold = Math.max(0, MIN_HOLD - (performance.now() - t0) / 1000);
    const J2 = B.jumps.get(id);
    if (J2) { J2.freezeT = hold; if (ok) J2.thawVy = BOOST; else J2.flipFail = true; }
    const go = () => app.playFx({ type: 'act.flip', id, ok });
    if (hold > 0.02) setTimeout(go, hold * 1000); else go();
    // já pousou enquanto o teste rolava e errou: grava a queda torta agora
    if (!J2 && !ok) { const vv = app.scenes.view(id); if (vv) B.hooks.flipLanded?.(vv, { at: vv.displayPos.toArray() }); }
  }
  app.events?.on('move.flip', ({ tokenIds }) => { for (const id of tokenIds || []) run(id).catch(err => console.warn('[flip]', err)); });

  // visível para todos: a camada de pose (actions/poses.js) gira o corpo e o boneco usa A.flip / A.flip_fail
  app.registerFx('act.flip', fx => {
    const v = app.scenes.view(fx.id);
    if (!v?.act) return;
    v.act.flip = { t: 0, dur: fx.ok ? DUR_OK : DUR_FAIL, ok: !!fx.ok };
    const p = v.displayPos.toArray();
    synth(app, fx.ok ? 'throw' : 'thud', p, fx.ok ? 0.5 : 0.35);
    showBubble(v, fx.ok ? '🤸' : '😵', 1.4);
  });

  // pouso do flip que falhou: grava a posição + "deitado" + o dano fixo (servidor)
  B.hooks.flipLanded = (v, { at, drop }) => { // V9 (2.2e): `drop` = decolagem → pouso (flip falho de um lugar alto machuca como a queda)
    const e = v.e;
    if (!app.interaction.canControl(e) || e.vehicleId || e.mountId) return false;
    if (deepWaterAt(app, e, at || v.displayPos.toArray())) return true; // V9: água funda: sem os 2 de dano e sem "caiu de X m"
    clearTimeout(app.interaction._followCommit); clearTimeout(v._actCommit);
    B.suppressStand.add(e.id);
    app.socket.request('climb.fall', { sceneId: st.viewSceneId, id: e.id, height: r3(Math.max(1, drop || 0)), position: (at || v.displayPos.toArray()).map(r3), facing: r3(e.facing || 0), cause: 'flip' })
      .then(res => {
        v.dragging = false;
        if (!res?.ok) { commitNow(app, v); return; }
        const p = v.displayPos;
        app.playFx({ type: 'float', position: [p.x, p.y + 0.9, p.z], text: `-${res.damage}`, color: '#ff4d4d' });
        app.playFx({ type: 'vfx', vfx: 'dust-impact', position: [p.x, p.y + 0.1, p.z], scale: 0.6 });
        showBubble(v, '🤕', 2.2);
      })
      .catch(err => { v.dragging = false; console.warn('[flip] queda', err?.message || err); commitNow(app, v); })
      .finally(() => setTimeout(() => B.suppressStand.delete(e.id), 900));
    return true;
  };
}
