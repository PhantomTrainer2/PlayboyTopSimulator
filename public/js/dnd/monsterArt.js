// Arte dos monstros em billboard (V5, pedido 65) — puro Canvas2D (roda no worker com OffscreenCanvas).
//   paintMonster(ctx, m, W, H)  pinta o monstro (de ¾) ocupando o quadro, pés na base (miniaturas e textura do tipo).
// V9 (3.3): todo monstro do bestiário é criatura (characters/creatures/) ou humanoide pelo pintor do boneco 2.5D
// (art.doll: mesma anatomia/roupas/traços de raça do criador); os antigos pintores de perfil/frente foram apagados.
import { paintFrame, prepare, solidify } from '../characters/painter.js';
import { normalize } from '../characters/catalog.js';
import { dollRecipe } from './look.js';
import { idleSpec } from '../characters/framing.js'; // V8 (4.1a): mesmo enquadramento do boneco
import { paintCreature } from '../characters/creatures/index.js';
import { creatureFor, creatureRecipe } from '../characters/creatures/spec.js'; // V9 (3.3)

/** Proporção (largura/altura) do quadro do monstro. */
const _dollAsp = new Map();
/** V8 (4.1a): quadro (aspecto, escala u/1,25 e folga dos pés g/1,25 em alturas do token) do monstro `art.doll`; null nos demais. */
export function artFrame(m) {
  const cr = creatureFor(m)?.spec; // V9 (3.3): criatura tem o quadro da família
  if (cr) return { aspect: +(cr.w / cr.u).toFixed(4), s: cr.u / 1.25, g: cr.g / 1.25 };
  if (!m?.art?.doll) return null;
  const key = (m.id || m.name || '') + '|' + JSON.stringify(m.art.doll);
  let a = _dollAsp.get(key);
  if (a == null) {
    try { const sp = idleSpec(prepare(normalize(dollRecipe(m.art.doll, m.name)))); a = { aspect: +sp.aspect.toFixed(4), s: sp.u / 1.25, g: sp.g / 1.25 }; }
    catch { a = { aspect: 0.72, s: 1, g: 0 }; }
    _dollAsp.set(key, a);
  }
  return a;
}
export function artAspect(m) {
  return artFrame(m)?.aspect || 1; // criatura = quadro da família; humanoide = quadro da receita (V8 4.1a)
}

export function paintMonster(ctx, m, W, H) {
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (creatureFor(m)) { // V9 (3.3): miniatura = a mesma criatura da mesa, parada em 3/4
    paintCreature(ctx, creatureRecipe(m), { theta: -0.6, anim: 'cr_idle', frame: 0, W, H });
    try { solidify(ctx, ctx.canvas); } catch { /* sem canvas de origem */ }
    ctx.restore();
    return;
  }
  if (m.art?.doll) {
    const rec = normalize(dollRecipe(m.art.doll, m.name));
    const P = prepare(rec);
    paintFrame(ctx, P, { theta: -0.5, anim: 'idle', frame: 0, W, H, detail: 2, auto: true, spec: idleSpec(P), shadow: false }); // V8 (4.1a): mesmo quadro do boneco
    try { solidify(ctx, ctx.canvas); } catch { /* sem canvas de origem */ }
  }
  ctx.restore();
}
