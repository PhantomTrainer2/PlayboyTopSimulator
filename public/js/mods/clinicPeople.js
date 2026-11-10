// V7 (pacote W2j, item 30) — animação da gente do hospital. Cada NPC do hospital leva um campo fixo `clinic`
// ({ anim }, sorteado na criação pelo build/hospital.js): em pé, parado, toca o clip de characters/clinicAnims.js;
// sentado (pose 'sit'), o mesmo clip sentado (seatAnim). Deitado (pose 'lie') segue a animação do leito.
// Só age sem outra atividade social (o hook de social/terror/banheiro vem antes na cadeia). Nada vai para o servidor.
// Hooks: app.social.animFor (em pé, parado) e app.social.seatAnim (sentado; dollMedia/puppetMedia chamam sempre).
import { logLimited } from '../core/util.js';

export function install(app) {
  // app.social é criado pelo mod social (ordem de carga não é garantida): encadeia depois, como o serviceAnims
  setTimeout(() => {
    const soc = app.social;
    if (!soc) return;
    const prevFor = soc.animFor;
    soc.animFor = (v, e) => {
      try {
        const ent = e || v?.e;
        if (ent && v && !ent.social && ent.clinic?.anim && ent.pose !== 'sit' && ent.pose !== 'lie' && ent.pose !== 'sleep') {
          const n = ent.clinic.anim;
          return v._clinOut?.anim === n ? v._clinOut : (v._clinOut = { anim: n, t: null });
        }
      } catch (err) { logLimited('warn', 'clinic anim', err); }
      return prevFor ? prevFor(v, e) : null;
    };
    const prevSeat = soc.seatAnim;
    soc.seatAnim = (v, e, base) => {
      try {
        const ent = e || v?.e;
        if (ent && v && !ent.social && ent.clinic?.anim && ent.pose === 'sit') return ent.clinic.anim;
      } catch (err) { logLimited('warn', 'clinic seat', err); }
      return prevSeat ? prevSeat(v, e, base) : base;
    };
  }, 0);
}
