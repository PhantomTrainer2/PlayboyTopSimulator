// V8 W2-C (1): ponte levadiça (servidor autoritativo). Entidade 'prop' com interact.type = 'drawbridge'
// (primitiva e contorno em public/js/build/medievalBridge.js; menu e animação em public/js/mods/drawbridge.js).
//   interact.state: 'open' = abaixada (passável), 'closed' = levantada (o fosso fica fechado).
// Só o mestre levanta/abaixa (ações 'toggle' | 'open' | 'close'). O estado é um campo da entidade: vai no save da
// sala e chega a todos os clientes pelo mesmo entity.update das demais interações.
export function register(api) {
  const { interactHooks, postSystem } = api;
  const isBridge = e => e?.kind === 'prop' && e.interact?.type === 'drawbridge';
  const prev = interactHooks['drawbridge'];
  interactHooks['drawbridge'] = (e, action, value, gm, ctx) => {
    if (!isBridge(e)) return prev ? prev(e, action, value, gm, ctx) : null;
    if (!gm) throw new Error('Só o mestre levanta ou abaixa a ponte levadiça');
    const cur = e.interact?.state === 'closed' ? 'closed' : 'open';
    let want;
    if (action === 'open') want = 'open';
    else if (action === 'close') want = 'closed';
    else if (action === 'toggle' || !action) want = cur === 'open' ? 'closed' : 'open';
    else return prev ? prev(e, action, value, gm, ctx) : null;
    if (want === cur) return { changes: null, result: want === 'open' ? 'lowered' : 'raised' };
    const who = ctx?.client?.user?.name || 'O mestre';
    const name = e.name && !/^ponte/i.test(e.name) ? e.name : 'a ponte levadiça';
    if (ctx?.room && postSystem) {
      try { postSystem(ctx.room, want === 'open' ? `🌉 **${who}** abaixa ${name}.` : `🏰 **${who}** levanta ${name} — o fosso fica fechado.`, ctx?.client?.user?.id); } catch { /* aviso no chat é opcional */ }
    }
    return { changes: { 'interact.state': want }, result: want === 'open' ? 'lowered' : 'raised' };
  };
}
