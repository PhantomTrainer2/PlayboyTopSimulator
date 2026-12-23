// V9 (3.1): um lugar, uma pessoa. Puro (gerador, cliente e servidor).
const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
/** Dois tokens no MESMO lugar do mesmo móvel? Sem `slot` (mapas gerados e cenas salvas), vale a distância entre os corpos. */
export function seatClash(a, b) {
  const f = a?.furniture, g = b?.furniture; if (!f?.id || f.id !== g?.id || /^hide/.test(f.mode || '') || /^hide/.test(g.mode || '')) return false; // embaixo da cama não ocupa a cama
  if (f.slot != null && g.slot != null) return f.slot === g.slot;
  return !!a.position && !!b.position && flat(a.position, b.position) < 0.45;
}
/** Rede de segurança do gerador: o segundo do mesmo lugar sai do mapa. → nº de retirados */
export function oneSitterPerSeat(ents) {
  const by = new Map(), gone = new Set();
  for (const t of ents) { if (t.kind !== 'token' || !t.furniture?.id) continue; const l = by.get(t.furniture.id) || by.set(t.furniture.id, []).get(t.furniture.id); if (l.some(o => seatClash(o, t))) gone.add(t); else l.push(t); }
  if (gone.size) for (let i = ents.length - 1; i >= 0; i--) if (gone.has(ents[i])) ents.splice(i, 1);
  return gone.size;
}
