// Dirigibilidade / pilotagem: perícia de quem conduz → número 0..1 usado pela física (0,5 = mediano).
// Ordem: valor que o MESTRE pôs no token (token.handling = { driving, piloting } de 0 a 10) → perícia da
// ficha pelo pacote K (app.rules.skill → { mod } equivalente a d20) → padrão 0,6.
const cache = new Map(); // tokenId:kind → { t, v }

export const skillKind = meta => (meta.skill || (['heli', 'plane', 'boat', 'spinner'].includes(meta.type) ? 'piloting' : 'driving'));

/** { c (0..1), label, src } da perícia do token para este tipo de veículo. */
export function skillOf(app, token, meta) {
  if (!token) return { c: 0.6, label: '—', src: 'padrão' };
  if (meta.type === 'mount' || meta.type === 'board' || meta.pedal) return { c: 0.85, label: '—', src: 'padrão' };
  const kind = skillKind(meta);
  const key = token.id + ':' + kind;
  const now = performance.now();
  const hit = cache.get(key);
  if (hit && now - hit.t < 1500 && hit.ref === token.handling) return hit.v;
  let v;
  const gm = token.handling?.[kind];
  if (typeof gm === 'number' && Number.isFinite(gm)) v = { c: Math.max(0, Math.min(1, gm / 10)), label: `${gm}/10 (mestre)`, src: 'mestre' };
  else {
    let r = null;
    try { r = app.rules?.skill?.(token.id, kind) || null; } catch { r = null; }
    if (r && Number.isFinite(Number(r.mod))) {
      const mod = Number(r.mod);
      v = { c: Math.max(0.05, Math.min(1, 0.35 + mod * 0.075)), label: `${mod >= 0 ? '+' : ''}${mod}${r.label ? ' ' + r.label : ''}`, src: 'ficha' };
    } else v = { c: 0.6, label: 'mediana', src: 'padrão' };
  }
  cache.set(key, { t: now, v, ref: token.handling });
  return v;
}

/** Descrição curta para o HUD. */
export function skillText(s) {
  const c = s.c;
  const q = c < 0.25 ? 'péssima' : c < 0.45 ? 'fraca' : c < 0.7 ? 'boa' : c < 0.88 ? 'ótima' : 'de piloto';
  return `${q} (${s.label})`;
}
