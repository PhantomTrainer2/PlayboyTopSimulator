// Modos de andar (pedido 67) e "passos calmos" (pedido 31): token.gait = 'walk' | 'sneak' | 'run' (sincronizado,
// por token). Shift corre enquanto estiver apertado. Atalho O alterna andar → passos calmos → correr; botão direito
// no token → "Modo de andar". A animação (sneak/walk/run) e o som dos passos seguem o modo.
import { B, inVehicle, rawUpdate } from './util.js';
import { runStamina } from './climb.js';
import { carryFactor } from './skills.js';
import { effectiveGait } from './footsteps.js';
import { controlled } from './movement.js';

export const GAITS = [
  // andar 2,7 m/s (abaixo do limiar de corrida do boneco, 3 m/s), furtivo 1,15 m/s, correr 5,76 m/s (= Shift do núcleo)
  { id: 'walk', icon: '🚶', label: 'Andar normal', speed: 2.7 },
  { id: 'sneak', icon: '🤫', label: 'Passos calmos (furtivo)', speed: 1.15 },
  { id: 'run', icon: '🏃', label: 'Correr', speed: 5.76 },
];
const byId = id => GAITS.find(g => g.id === id) || GAITS[0];
export const gaitOf = e => (e?.gait === 'sneak' || e?.gait === 'run' ? e.gait : 'walk');

/** Troca o modo de andar dos tokens (o dono decide). Furtivo com o teste de "Andar furtivo" ligado (pacote K) rola Furtividade. */
export async function setGait(app, ids, gait, { quiet = false } = {}) {
  const g = byId(gait);
  let n = 0;
  for (const id of [].concat(ids)) {
    const e = app.store.entity(id);
    if (!e || !app.interaction.canControl(e) || app.scenes.isDead(e) || (!app.store.isGM && app.scenes.isDown(e))) continue; // V8 (2.1d): caído não troca de passo
    if (gaitOf(e) === g.id) continue;
    if (g.id === 'sneak' && app.rules?.wants?.('sneak')) {
      try {
        const r = await app.rules.check(id, 'stealth', { action: 'sneak', label: 'Andar furtivo' });
        if (r && !r.skipped && r.ok === false) { app.toast('🐾 Não conseguiu andar em silêncio — os passos continuam normais.', 'info'); continue; }
      } catch { /* sem regras */ }
    }
    e.gait = g.id === 'walk' ? undefined : g.id; // já vale localmente (movimento e som)
    rawUpdate(app, id, { gait: g.id === 'walk' ? null : g.id });
    n++;
  }
  if (n && !quiet) app.toast(`${g.icon} ${g.label}${n > 1 ? ` (${n} tokens)` : ''} — ${app.keys.label('move.gait')} alterna`, 'info', 1800);
  return n;
}

export function cycleGait(app) {
  const ids = controlled(app);
  if (!ids.length) return false;
  const cur = gaitOf(app.store.entity(ids[0]));
  const order = ['walk', 'sneak', 'run'];
  setGait(app, ids, order[(order.indexOf(cur) + 1) % order.length]);
  return true;
}

export function gaitMenu(app, e) {
  const cur = gaitOf(e);
  const key = app.keys.label('move.gait');
  return [{ header: `🚶 Modo de andar (${key} alterna · Shift corre)` },
    ...GAITS.map(g => ({ icon: g.id === cur ? '✔️' : g.icon, label: g.label + (g.id === cur ? ' (atual)' : ''), action: () => setGait(app, [e.id], g.id) }))];
}

export function installGait(app) {
  app.keys.register('move.gait', { label: 'Modo de andar (andar → passos calmos → correr)', keys: ['KeyO'], group: 'Personagem' });
  app.keys.on('move.gait', () => cycleGait(app));

  // velocidade em 3ª pessoa pelo modo (Shift sempre corre); carga e embriaguez multiplicam
  B.hooks.gaitCtx = (v, ctx) => {
    const e = v.e;
    if (inVehicle(e)) return;
    const g = gaitOf(e);
    // V8 (2.1e): correr gasta fôlego; ao zerar fica 5 s parado e ofegante e depois só caminha (até 0,3); a velocidade cai com o fôlego baixo
    const wantRun = !!ctx.run || g === 'run';
    const st = runStamina(app, v, wantRun, !!ctx.dir, ctx.dt || 0.016);
    if (st.halt) { ctx.handled = true; ctx.speed = 0; ctx.run = false; return; }
    if (wantRun && !st.run) ctx.run = false;
    let speed = st.run && wantRun ? 5.76 * st.mul : byId(g === 'run' && !st.run ? 'walk' : g).speed;
    // V8 (2.2b): carregando/arrastando — fator pela Força (0,5–0,9; sem ficha 0,72); arrastar = 0,85× do carregar
    if (e.carry?.id) speed *= carryFactor(app, e.id) * (e.carry.style === 'drag' ? 0.85 : 1);
    if (ctx.speedMul) speed *= ctx.speedMul;
    ctx.speed = speed;
    if (g === 'run' && st.run && !ctx.run) v.dragRun = true;
  };
  B.hooks.gaitOf = (view, speed) => effectiveGait(app, view, speed);
}
