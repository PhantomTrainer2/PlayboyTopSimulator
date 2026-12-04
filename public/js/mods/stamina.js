// V8 (2.1e) — Fôlego (Constituição/Vigor). O núcleo está em actions/climb.js (fôlego, exaustão, regeneração) e actions/gait.js
// (corrida gasta e desacelera). Aqui: ajustes do mestre (⚙️ Ajustes → 🫁 Fôlego) e o gancho de golpe escalando.
//   room.settings.stamina = { tokens: true, monsters: false } — quem usa o fôlego novo (correr/atacar escalando).
//   token.staminaOn (true/false/null) — override por token (menu do mestre → Fôlego).
import { h } from '../ui/dom.js';
import { B } from '../actions/util.js';
import { drainStamina, usesStamina, isExhausted } from '../actions/climb.js';

export const STRIKE_COST = 0.25;

export function install(app) {
  const st = app.store;
  // atacar escalando: 0,25 de fôlego por golpe; em 0 solta da parede (drainStamina cuida do resto)
  app.strikeStamina = id => {
    if (!B.climbs.has(id)) return 0;
    const e = st.entity(id);
    if (!usesStamina(app, e)) return 0;
    drainStamina(app, id, STRIKE_COST);
    return STRIKE_COST;
  };
  app.stamina = { usesStamina: id => usesStamina(app, st.entity(id)), isExhausted: id => isExhausted(app, st.entity(id)), drain: (id, amt) => drainStamina(app, id, amt) };
  const set = (k, v) => app.socket.request('room.settings', { changes: { ['stamina.' + k]: v } }).catch(err => app.toast(err?.message || String(err), 'error'));
  app.settingsSections.push({
    title: '🫁 Fôlego', gm: true,
    render(el) {
      const c = st.state?.settings?.stamina || {};
      el.append(
        h('div.hint', 'Correr gasta fôlego (a velocidade cai quando está baixo); ao zerar, o personagem fica 5 s parado e ofegante e depois só caminha até recuperar. Atacar escalando gasta fôlego e, em zero, solta da parede. O máximo vem de Constituição/Vigor da ficha (ajuste por token: botão direito → Fôlego).'),
        h('label.check-row', h('input', { type: 'checkbox', checked: c.tokens !== false, onchange: ev => set('tokens', ev.target.checked) }), 'Personagens (tokens) usam fôlego'),
        h('label.check-row', h('input', { type: 'checkbox', checked: c.monsters === true, onchange: ev => set('monsters', ev.target.checked) }), 'Monstros também usam fôlego'),
      );
    },
  });
}
