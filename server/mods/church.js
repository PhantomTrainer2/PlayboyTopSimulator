// V5 (60) — pacote F: sino da torre da igreja (props com interact.type 'bell'). Tocar ('toggle'/'ring') grava
// interact.rungAt (o modelo balança o sino) e o 'interact' difundido com result 'ring' faz cada cliente tocar o
// som (mods/church.js). Qualquer um pode tocar; no máximo uma vez a cada 6 s.
export function register(api) {
  api.interactHooks.bell = (e, action) => {
    if (e.kind !== 'prop' || !['toggle', 'ring', 'on'].includes(action)) return null;
    const now = Date.now();
    if (now - (e.interact?.rungAt || 0) < 6000) return { changes: null, result: 'busy' };
    return { changes: { 'interact.rungAt': now }, result: 'ring' };
  };
}
