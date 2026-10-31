// V5 (pacote R) — Morte e gore (cliente). Pedidos 82, 83, 84, 96, 117. Ver server/mods/gore.js.
//   app.gore (estende o do pacote E): deathStyleFor/deathStyleOf, noteHit, noRagdoll, dismemberDialog(tokenId), strike(a, t, parte)
//   app.deathAnims(view) / app.deathPose(view): morte por cenário (boneco/PNG e imagem comum)
//   app.glory = { check, prompt, choose(targetId, 'glory'|'spare'|'faint') }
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
      { path: 'players', label: 'Jogadores podem desmembrar (golpes cortantes/explosões em tokens com desmembramento ligado)', type: 'checkbox' },
      { path: 'ragdoll', label: 'Corpos caem e deslizam com física (rampas, mesas) deixando rastro de sangue', type: 'checkbox' },
      { path: 'glory', label: '💀 GLORY KILLS: quando um golpe zeraria o PV, quem bateu escolhe GLORY KILL / Poupar / Desmaiar', type: 'checkbox' },
      { path: 'gloryWho', label: 'Glory kills valem para', type: 'select', options: [['players', 'Só jogadores'], ['all', 'Todos (o mestre também escolhe)']], show: x => x.glory },
      { path: 'gloryCam', label: 'Câmera cinematográfica na execução (para quem escolheu)', type: 'checkbox', show: x => x.glory },
      { path: 'gloryTimeout', label: 'Segundos para escolher (depois: morte comum)', type: 'number', min: 5, max: 120, step: 1, show: x => x.glory },
    ], (p, v) => { o[p] = v; send(p, v); form.refresh?.(); });
    return [form];
  };

  // ajuste local: ver a câmera cinematográfica também nas execuções dos outros
  app.settingsSections.push({
    title: '💀 Glory kills',
    render(el) {
      const cb = h('input', { type: 'checkbox', checked: !!app.settings.gloryCamAll, onchange: ev => { app.settings.gloryCamAll = ev.target.checked; app.saveSettings?.(); } });
      el.append(h('label.check-row', cb, ' Câmera cinematográfica também nas execuções dos outros jogadores'));
    },
  });
}
