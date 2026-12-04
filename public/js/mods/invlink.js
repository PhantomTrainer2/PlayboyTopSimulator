// V7 (9/10) — inventário único (cliente). O servidor (server/mods/invlink.js) guarda os itens e o dinheiro do
// personagem NA FICHA e espelha em `token.inventory` de todos os tokens dela; aqui só a interface:
//   - ficha: o componente "items" (tabela de inventário) ganha a linha "🎒 mesmo inventário da mochila · 💰 total";
//   - janela da mochila (I): aviso de que é o mesmo inventário da ficha + dinheiro total;
//   - menu do token: 💰 Dar / 💸 Tirar dinheiro (mestre) e 💸 Dar dinheiro a alguém perto (jogador).
import { h, prompt, modal } from '../ui/dom.js';
import { getComponent, registerComponent } from '../ui/sheetComponents.js';
import { parseValue, formatValue, moneyTotal, currencyFor, CURRENCIES } from '../items/values.js';

export function install(app) {
  const st = app.store, inv = app.inventory;
  if (!inv) return;
  const toastErr = err => app.toast(err?.message || String(err), 'error');
  const cur = () => app.economy?.currency?.() || currencyFor(st.state.settings || {});
  const fmt = n => formatValue(n, cur());
  const linked = t => !!(t?.kind === 'token' && t.actorId && t.invMirror === t.actorId);
  const tokenOfActor = actorId => (st.myTokens?.() || []).find(t => t.actorId === actorId) || Object.values(st.scene?.entities || {}).find(e => e.kind === 'token' && e.actorId === actorId) || null;
  /** Dinheiro total da ficha (o espelho do token já soma moedas dos campos + notas/moedas das linhas). */
  const moneyOfActor = actor => {
    const t = tokenOfActor(actor?.id);
    if (linked(t)) return moneyTotal(inv.get(t.id)?.items || []);
    return null;
  };

  // ---------------------------------------------------------------- ficha: tabela de itens = mochila
  const orig = getComponent('items');
  if (orig) registerComponent('items', (node, env) => {
    const comp = orig(node, env);
    let note = null;
    const refresh = () => {
      if (!note) return;
      const a = env.actor || env.ctx?.actor;
      const m = a ? moneyOfActor(a) : null;
      note.lastChild.textContent = m != null ? ` · 💰 ${fmt(m)}` : '';
    };
    try {
      const a0 = env.actor || env.ctx?.actor;
      if (a0 && !env.compact) {
        note = h('div.sh-invlink', h('button.mini', {
          type: 'button', title: 'Abrir a mochila (mesmos itens desta tabela, em grade)',
          onclick: () => { const a = env.actor || env.ctx?.actor; const t = a && tokenOfActor(a.id); inv.open(t ? t.id : 'actor:' + a.id); },
        }, '🎒 Abrir como mochila'), h('span.hint', ' Os mesmos itens da mochila do token (compras, baús e o que pegar caem aqui).'), h('span.hint', ''));
        comp.el.prepend(note);
        refresh();
      }
    } catch (err) { console.warn('[inventário único] ficha', err); }
    return { el: comp.el, update() { comp.update(); refresh(); } };
  });
  if (!document.getElementById('invlink-css')) {
    const s = document.createElement('style');
    s.id = 'invlink-css';
    s.textContent = `.sh-invlink { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin: 2px 0 6px; font-size: 12px; }
.inv-linknote { margin: 6px 0 2px; font-size: 12px; }`;
    document.head.append(s);
  }

  // ---------------------------------------------------------------- janela da mochila
  inv.windowExtras.push(ref => {
    const e = st.entity(ref);
    if (!linked(e)) return null;
    const a = st.actor(e.actorId);
    const total = moneyTotal(inv.get(ref)?.items || []);
    return h('div.hint.inv-linknote', `📄 Mesmo inventário da ficha${a && !a.stub ? ` de ${a.name}` : ''} — lojas, baús, vendas e a tabela da ficha usam estes itens · 💰 ${fmt(total)}`);
  });

  // ---------------------------------------------------------------- dinheiro
  async function give(e, sign) {
    const t = await prompt(`${sign > 0 ? '💰 Dar dinheiro para' : '💸 Tirar dinheiro de'} ${e.name || 'token'} — ${CURRENCIES[cur()]?.label || ''}`, '');
    if (t == null || !String(t).trim()) return;
    const v = parseValue(t, cur());
    if (v == null || !(v > 0)) return app.toast('Valor inválido.', 'error');
    const r = await app.socket.request('money.give', { sceneId: st.viewSceneId, tokenId: e.id, amount: sign * v }).catch(toastErr);
    if (r) app.toast(`💰 ${e.name || 'Token'} agora tem ${r.text}.`, 'ok');
  }
  async function pay(me, e) {
    const have = moneyTotal(inv.get(me.id)?.items || []);
    const t = await prompt(`💸 Quanto dar para ${e.name || 'alguém'}? (você tem ${fmt(have)})`, '');
    if (t == null || !String(t).trim()) return;
    const v = parseValue(t, cur());
    if (v == null || !(v > 0)) return app.toast('Valor inválido.', 'error');
    const r = await app.socket.request('money.pay', { sceneId: st.viewSceneId, fromId: me.id, toId: e.id, amount: v }).catch(toastErr);
    if (r) { app.toast(`💸 Você deu ${r.text} para ${e.name || 'alguém'}.`, 'ok'); app.audio?.playOneShot('pickup', { volume: 0.5 }); }
  }
  const menu = ({ entity: e }) => {
    if (e?.kind !== 'token') return null;
    if (st.isGM) return [
      { icon: '💰', label: 'Dar dinheiro…', group: 'Itens', action: () => give(e, 1) },
      { icon: '💸', label: 'Tirar dinheiro…', group: 'Itens', action: () => give(e, -1) },
    ];
    if (st.ownsEntity(e) || app.scenes?.isDead?.(e)) return null;
    const me = inv.actingToken(e.id);
    return me && me.id !== e.id ? [{ icon: '💸', label: `Dar dinheiro a ${e.name || 'alguém'}…`, group: 'Itens', action: () => pay(me, e) }] : null;
  };
  menu.menuGroup = 'Itens';
  app.contextMenuProviders.push(menu);
  app.invLink = { give, pay, linked };

  // ---------------------------------------------------------------- V8 (1.3d): dar item a outro jogador = oferta com aceite
  // O servidor transforma o "mover item para a mochila de OUTRO jogador" numa oferta; o dono do token recebe este diálogo.
  const origMove = inv.move;
  if (origMove) inv.move = (...a) => origMove(...a).then(r => { if (r?.pending) app.toast('🎁 Oferta enviada — o item só muda de mãos se o outro jogador aceitar.', 'info', 4500); return r; });
  const offerBoxes = new Map(); // id da oferta → fecha o diálogo
  app.socket.on('inv.offer', m => {
    const o = m.offer;
    if (!o || offerBoxes.has(o.id)) return;
    let closed = false;
    const answer = ok => app.socket.request('inv.accept', { offerId: o.id, accept: !!ok }).then(r => { if (ok && r?.accepted) { app.toast(`🎁 Você recebeu ${o.name}.`, 'ok'); app.audio?.playOneShot('pickup', { volume: 0.5 }); } }).catch(toastErr);
    offerBoxes.set(o.id, () => { closed = true; });
    modal({ title: '🎁 Oferta de item', content: h('p', `${o.fromName} quer dar ${o.qty > 1 ? o.qty + '× ' : ''}${o.icon || ''} ${o.name} para ${o.toName}. Aceitar?`), buttons: [{ label: 'Recusar', value: false }, { label: 'Aceitar', value: true, primary: true }] })
      .then(ok => { offerBoxes.delete(o.id); if (!closed) return answer(ok); }).catch(() => { });
  });
  app.socket.on('inv.offerClosed', m => offerBoxes.get(m.id)?.()); // outro dono já respondeu: este diálogo não envia mais nada
  app.socket.on('inv.offerResult', m => {
    if (m.accepted) app.toast(`🎁 ${m.toName} aceitou ${m.name}.`, 'ok');
    else app.toast(`🎁 ${m.note || `${m.toName} recusou ${m.name}.`}`, 'info', 5000);
  });
}
