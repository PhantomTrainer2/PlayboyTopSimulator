// V5 (93) — pacote F: fogueiras e lareiras que acendem e apagam (props com interact.type 'fire').
// Acender/apagar ('toggle', e para o mestre/vínculos também 'on'/'off') muda interact.state e liga/desliga a luz e
// as chamas companheiras (light/emitter com companionOf = id do fogo). Jogadores podem acender/apagar (é uma ação
// "de mundo", como abrir uma porta); o despachante do núcleo já recusa 'on'/'off' diretos de jogadores.

const ACTIONS = new Set(['toggle', 'on', 'off', 'light', 'extinguish']);

export function register(api) {
  const { interactHooks, applyEntityChanges } = api;
  const companions = (scene, e) => Object.values(scene?.entities || {}).filter(x => x.companionOf === e.id && (x.kind === 'light' || x.kind === 'emitter'));

  interactHooks.fire = (e, action, value, gm, ctx) => {
    if (e.kind !== 'prop' || !ACTIONS.has(action)) return null; // dano etc.: segue o caminho comum
    const it = e.interact || {};
    if (it.state === 'destroyed') return { changes: null, result: 'destroyed' };
    const on = action === 'on' || action === 'light' ? true : action === 'off' || action === 'extinguish' ? false : it.state === 'off';
    const scene = ctx?.room?.state?.scenes?.[ctx.sceneId];
    if (scene && ctx.client) {
      for (const c of companions(scene, e)) {
        // fogo destruído/apagado pela destruição (wreckOff) continua apagado
        if (c.wreckOff) continue;
        if (!!c.off !== !on) applyEntityChanges(ctx.client, ctx.room, ctx.sceneId, c, { off: !on });
      }
    }
    if ((it.state === 'off') === !on) return { changes: null, result: on ? 'lit' : 'out' };
    return { changes: { 'interact.state': on ? 'on' : 'off' }, result: on ? 'lit' : 'out' };
  };
}
