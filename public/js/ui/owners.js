// Definir donos de tokens (e da ficha vinculada): só os donos (e o mestre) movem e controlam o token.
import { h, modal } from './dom.js';

export async function ownersDialog(app, tokenIds) {
  const st = app.store;
  const ids = Array.isArray(tokenIds) ? tokenIds : [tokenIds];
  const tokens = ids.map(id => st.entity(id)).filter(e => e?.kind === 'token');
  if (!tokens.length) return;
  const users = Object.values(st.state.users).filter(u => u.role !== 'gm' && !u.stream);
  const current = new Set(tokens.flatMap(t => [...(t.ownerIds || []), ...(st.actor(t.actorId)?.ownerIds || [])]));
  const checks = users.map(u => h('label.check-row.owner-row',
    h('input', { type: 'checkbox', value: u.id, checked: current.has(u.id) }),
    h('span.user-dot', { style: { background: u.color } }),
    h('span', u.name),
    h('small.hint', u.online ? ' · online' : ' · offline')));
  const withSheet = h('input', { type: 'checkbox', checked: true });
  const locked = h('input', { type: 'checkbox', checked: tokens.every(t => t.locked) });
  const names = tokens.map(t => t.name || 'Token').join(', ');
  const ok = await modal({
    title: `👤 Donos — ${names}`,
    width: 440,
    content: h('div.form',
      h('p.hint', 'Só os donos (e o mestre) podem mover, configurar e usar este token. Os outros jogadores não conseguem mexer nele.'),
      users.length ? checks : h('p', 'Nenhum jogador entrou na mesa ainda — convide-os primeiro.'),
      h('label.check-row', withSheet, 'Dar também a ficha vinculada (donos editam a ficha)'),
      h('label.check-row', locked, '🔒 Travar posição (nem os donos movem até o mestre destravar)'),
    ),
    buttons: [{ label: 'Cancelar', value: false }, { label: 'Salvar', primary: true, value: true }],
  });
  if (!ok) return;
  const ownerIds = checks.map(c => c.querySelector('input')).filter(i => i.checked).map(i => i.value);
  await st.updateEntities(tokens.map(t => ({ id: t.id, changes: { ownerIds, locked: locked.checked, disposition: ownerIds.length && t.disposition === 'hostile' ? 'friendly' : t.disposition } })));
  if (withSheet.checked) {
    for (const actorId of new Set(tokens.map(t => t.actorId).filter(Boolean))) {
      const a = st.actor(actorId);
      if (a && !a.stub) await st.updateActor(actorId, { ownerIds, visibility: ownerIds.length ? 'all' : a.visibility });
    }
  }
  const who = ownerIds.map(id => st.userName(id)).join(', ') || 'somente o mestre';
  app.toast(`👤 ${names}: controlado por ${who}.`, 'ok');
}
