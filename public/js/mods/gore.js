// V5 (pacote R) — Morte e gore (cliente). Pedidos 82, 83, 84, 96, 117. Ver server/mods/gore.js.
//   app.gore (estende o do pacote E): deathStyleFor/deathStyleOf, noteHit, noRagdoll, dismemberDialog(tokenId), strike(a, t, parte)
//   app.deathAnims(view) / app.deathPose(view): morte por cenário (boneco/PNG e imagem comum)
//   app.glory = { check, prompt, choose(targetId, 'ko'|'kill'|'disarm'|'dismember'|'decap' — V6; antigos: 'glory'|'spare'|'faint') }
//   app.goreSettingsUI() → seção "⚔️ Gore em combate" na aba 💥 (room.state.settings.gore, só o mestre)
import { h, buildForm } from '../ui/dom.js';
import { goreSettings } from '../gore/config.js';
import { installDeathStyles } from '../gore/death.js';
import { installGlory } from '../gore/glory.js';
import { installDismember } from '../gore/dismember.js';
import { moldMaterial } from '../destruction/warm.js';

export function install(app) {
  const st = app.store;
  installDeathStyles(app);
  installDismember(app);
  installGlory(app);
  // pré-aquecimento: as gotas de sangue (malha instanciada do pacote E) entram nos moldes recompilados a cada mudança de
  // qualidade/luzes (destruction/warm.js) — o 1º jato depois de trocar para "ultra" não compila nada no meio da luta
  try { const dm = app.blood?._drops?.mesh?.material; if (dm) moldMaterial(dm, { instanced: true }); } catch { /* sem o pacote E */ }

  // V7 (44): "hit stop" nos golpes comuns — quem bate e quem apanha congelam ~60–110 ms no impacto (peso do golpe)
  const prevW = app.fxHandlers?.get?.('weapon');
  if (prevW) app.registerFx('weapon', (fx, meta) => {
    prevW(fx, meta);
    if (fx?.act !== 'impact' || !fx.targetId) return;
    // V8-W2 F: por família de golpe — estocada é seca (curta), pancada alta/pesada congela mais
    const ms = fx.style === 'thrust' ? 45 : (fx.impactFrame > 0.6 || fx.style === 'overhead') ? 110 : 65;
    const until = performance.now() + ms;
    for (const id of [fx.targetId, fx.atk]) { const v = id && app.scenes.view(id); if (v) v._hitStop = Math.max(v._hitStop || 0, until); }
  });

  // desmembramento automático em combate: respeita a opção do mestre para jogadores (o servidor também recusa)
  const md = app.gore?.maybeDismember;
  if (md && !app.gore._playersWrapped) {
    app.gore.maybeDismember = (id, info) => (!st.isGM && goreSettings(st.state?.settings).players === false ? false : md(id, info));
    app.gore._playersWrapped = true;
  }

  // ------------------------------------------------------------ ajustes do mestre (aba 💥)
  app.goreSettingsUI = () => {
    if (!st.isGM) return [];
    const cfg = goreSettings(st.state?.settings);
    const o = { ...cfg };
    const send = (k, v) => app.socket.request('room.settings', { changes: { ['gore.' + k]: v } }).catch(err => app.toast(err.message, 'error'));
    const form = buildForm(o, [
      { section: '⚔️ Gore em combate' },
      { path: 'master', label: '🩸 INTERRUPTOR GERAL: desliga sangue, desmembramento e execuções (o resto do jogo não muda)', type: 'checkbox' },
      { path: 'players', label: 'Jogadores podem desmembrar (golpes cortantes/explosões em tokens com desmembramento ligado)', type: 'checkbox' },
      { path: 'ragdoll', label: 'Corpos caem e deslizam com física (rampas, mesas) deixando rastro de sangue', type: 'checkbox' },
      { path: 'glory', label: '💀 FINALIZAÇÕES: quando um golpe zeraria o PV, quem bateu escolhe 🥊 Nocautear / 💀 Matar / 🗡️ Desarmar / 🦵 Desmembrar / 🪓 Decapitar (teclas 1–5)', type: 'checkbox' },
      { path: 'gloryWho', label: 'Finalizações valem para', type: 'select', options: [['players', 'Só ataques de jogadores'], ['all', 'Todos (ataque de NPC: o mestre escolhe)']], show: x => x.glory },
      { path: 'gloryCam', label: 'Câmera cinematográfica na execução (para quem escolheu)', type: 'checkbox', show: x => x.glory },
      { path: 'gloryTimeout', label: 'Segundos para escolher (sem escolha: morte comum)', type: 'number', min: 5, max: 120, step: 1, show: x => x.glory },
      // V7 (44): espera entre duas execuções do mesmo atacante (o servidor confere; 0 = sem espera)
      { path: 'gloryCooldown', label: 'Espera entre duas execuções do mesmo personagem (segundos; 0 = sem espera)', type: 'number', min: 0, max: 120, step: 1, show: x => x.glory },
    ], (p, v) => { o[p] = v; send(p, v); form.refresh?.(); });
    return [form];
  };

  // V7 (44): tremor de câmera configurável (0–100%) — aplica-se a todo tremor do jogo (golpes, execuções, explosões)
  const shake = app.cameras?.shake;
  if (shake && !app.cameras._gloryShakeWrapped) {
    app.cameras._gloryShakeWrapped = true;
    app.cameras.shake = function (amp = 0.1, dur = 0.3) {
      const k = Math.max(0, Math.min(100, Number(app.settings?.gloryShake ?? 100))) / 100;
      return shake.call(this, amp * k, dur);
    };
  }

  // ajuste local: ver a câmera cinematográfica também nas execuções dos outros
  app.settingsSections.push({
    title: '💀 Glory kills',
    render(el) {
      const lab = h('span', ' ' + (app.settings.gloryShake ?? 100) + '%');
      const sl = h('input', { type: 'range', min: 0, max: 100, step: 5, value: app.settings.gloryShake ?? 100, oninput: ev => { app.settings.gloryShake = Number(ev.target.value); app.saveSettings?.(); lab.textContent = ev.target.value + '%'; } });
      el.append(h('label.check-row', 'Tremor da câmera (golpes e execuções): ', sl, lab));
      const cb = h('input', { type: 'checkbox', checked: !!app.settings.gloryCamAll, onchange: ev => { app.settings.gloryCamAll = ev.target.checked; app.saveSettings?.(); } });
      el.append(h('label.check-row', cb, ' Câmera cinematográfica também nas execuções dos outros jogadores'));
    },
  });
}
