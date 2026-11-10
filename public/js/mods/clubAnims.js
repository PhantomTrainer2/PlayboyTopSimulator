// V7 (pacote W2e, item 38) — animação da boate fora da pista: o DJ mixa atrás da mesa e o segurança fica parado na
// porta (poses de characters/clubAnims.js). Mesmo gancho de mods/serviceAnims.js (app.social.animFor, encadeado): só
// age quando o NPC está parado e sem atividade social (dançarinos têm `social` e seguem a dança). Nada vai ao servidor.
import { logLimited } from '../core/util.js';

const CLUB = { dj: 'club_dj', guard: 'club_guard' };

export function install(app) {
  // app.social é criado pelo mod social (ordem de carga não é garantida): encadeia depois
  setTimeout(() => {
    const soc = app.social;
    if (!soc) return;
    const prevFor = soc.animFor;
    soc.animFor = (v, e) => {
      try {
        const ent = e || v?.e;
        const n = ent && v && !ent.social ? CLUB[ent.npc?.role] : null;
        if (n) return v._clubOut?.anim === n ? v._clubOut : (v._clubOut = { anim: n, t: null });
      } catch (err) { logLimited('warn', 'club anim', err); }
      return prevFor ? prevFor(v, e) : null;
    };
  }, 0);
}
