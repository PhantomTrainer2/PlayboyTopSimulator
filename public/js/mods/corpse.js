// V8 (2.2a) — Menu do botão direito de um CADÁVER. Para o jogador (não mestre), um token morto só oferece o que faz
// sentido com um corpo: Revistar/Pegar itens, Examinar (painel só de leitura), Carregar o corpo e Decapitar/Mutilar
// (se a mesa permitir). Nada de conversar, vender, furtar como vivo, marcar alvo, câmera nas costas, combate...
// O mestre continua vendo o menu completo.
//   app.corpseMenu = { isCorpse(e), allow: [RegExp…], extra: [fn({ entity, point, actor }) → itens], examine(e) }
//   - `allow`: rótulos (dos provedores dos outros módulos) que passam no filtro — outros pacotes acrescentam aqui
//     (ex.: "Arrastar" do pacote de carregar/arrastar).
//   - `extra`: provedores próprios do menu do cadáver (devolvem itens { icon, label, action }).
import { h, openWindow, contextMenu } from '../ui/dom.js';
import { groupMenu } from '../ui/menuGroups.js';
import { actingToken, flatDist } from '../actions/util.js';
import { goreSettings } from '../gore/config.js';
import { playerCan } from '../shared/playerTools.js';

const WOUND = { hole: 'tiro/perfuração', cut: 'corte', slash: 'corte', bruise: 'hematoma', burn: 'queimadura', claw: 'garra' };
const CAUSE = { hole: 'perfuração (tiro ou estocada)', cut: 'ferimento cortante', slash: 'ferimento cortante', bruise: 'pancada', burn: 'queimaduras', claw: 'garras ou presas' };
const LIMB_NAME = { head: 'cabeça', armL: 'braço esquerdo', armR: 'braço direito', legL: 'perna esquerda', legR: 'perna direita', handL: 'mão esquerda', handR: 'mão direita' };

export function install(app) {
  const st = app.store;
  const isCorpse = e => !!e && e.kind === 'token' && (app.scenes.isDead(e) || e.pose === 'dead' || e.dead === true);

  const ctl = app.corpseMenu = {
    isCorpse,
    allow: [/^Revistar/, /^Inventário/, /^Carregar o corpo/, /^Soltar /, /^Morto/, /^Examinar/, /^Decapitar/, /^Mutilar/],
    extra: [],
    examine: e => examine(e),
  };

  /** Painel só de leitura: nome, retrato, ferimentos, condições e causa provável (deduzida dos ferimentos). */
  function examine(e) {
    const a = st.actor(e.actorId);
    const img = a?.img || (e.media?.type === 'image' ? e.media.url : null) || e.media?.url || null;
    const counts = {};
    for (const w of e.wounds || []) counts[w.k] = (counts[w.k] || 0) + 1;
    const wl = Object.entries(counts).map(([k, n]) => `${WOUND[k] || k}${n > 1 ? ' ×' + n : ''}`);
    const lost = Object.keys(e.limbs || {}).filter(k => e.limbs[k]).map(k => LIMB_NAME[k] || k);
    const effects = (app.scenes.getEffects?.(e) || []).filter(f => f.label);
    const top = Object.entries(counts).sort((x, y) => y[1] - x[1])[0]?.[0];
    const cause = lost.includes('cabeça') ? 'decapitação' : top ? CAUSE[top] : null;
    const row = (k, v) => h('div.corpse-row', { style: 'display:flex;gap:8px;margin:3px 0' }, h('b', { style: 'min-width:92px' }, k), h('span', v));
    const body = h('div.corpse-view', { style: 'display:flex;gap:12px;align-items:flex-start;padding:4px' },
      img ? h('img', { src: img, alt: '', style: 'width:96px;height:96px;object-fit:contain;border-radius:6px;background:#0006;flex:none' }) : h('div', { style: 'width:96px;height:96px;display:flex;align-items:center;justify-content:center;font-size:44px;background:#0006;border-radius:6px;flex:none' }, '💀'),
      h('div', { style: 'flex:1;min-width:0' },
        h('div', { style: 'font-weight:700;font-size:1.05em;margin-bottom:4px' }, `☠️ ${e.name || 'Corpo'}`),
        row('Estado', 'Morto (PV 0)'),
        row('Ferimentos', wl.length ? wl.join(', ') : 'nenhum ferimento visível'),
        lost.length ? row('Membros perdidos', lost.join(', ')) : null,
        row('Condições', effects.length ? effects.map(f => `${f.icon || ''} ${f.label}`.trim()).join(', ') : 'nenhuma'),
        cause ? row('Causa provável', cause) : null,
      ));
    openWindow('corpse-' + e.id, { title: `🔍 ${e.name || 'Corpo'}`, content: body, width: 380 });
  }

  function mayMutilate(e) {
    const cfg = goreSettings(st.state?.settings);
    if (cfg.master === false || e.bleeds === false) return false;
    return cfg.players !== false || !!playerCan(st.state?.settings, 'mutilate', st.user?.id);
  }

  async function cut(actor, e, part) {
    try { await app.socket.request('gore.corpse', { sceneId: st.viewSceneId, id: actor.id, tokenId: e.id, part }); }
    catch (err) { app.toast(err.message, 'error'); }
  }

  function corpseItems(e, point, x, y) {
    const out = [];
    const actor = actingToken(app, { exclude: e.id, near: e.position });
    out.push({ icon: '🔍', label: 'Examinar', action: () => examine(e) });
    if (mayMutilate(e)) {
      const have = e.limbs || {};
      const near = actor && flatDist(actor.position, e.position) <= 2.5;
      const dis = !near;
      const tip = actor ? (near ? '' : ' (chegue mais perto)') : ' (sem personagem)';
      if (!have.head) out.push({ icon: '🪓', label: 'Decapitar' + tip, disabled: dis, action: () => cut(actor, e, 'head') });
      const opts = [{ header: '🔪 Mutilar ' + (e.name || '') }];
      if (!(have.armL && have.armR)) opts.push({ icon: '💪', label: 'Arrancar um braço', disabled: dis, action: () => cut(actor, e, 'arm') });
      if (!(have.legL && have.legR)) opts.push({ icon: '🦵', label: 'Arrancar uma perna', disabled: dis, action: () => cut(actor, e, 'leg') });
      if (opts.length > 1) out.push({ icon: '🔪', label: 'Mutilar…' + tip, disabled: dis, action: () => setTimeout(() => contextMenu(x, y, opts), 0) });
    }
    for (const fn of ctl.extra) {
      try { const more = fn({ entity: e, point, actor }); if (more?.length) out.push(...more); } catch (err) { console.warn('[corpo]', err); }
    }
    return out;
  }

  // o menu final de um token morto: só os itens permitidos (o mestre segue com o menu completo)
  const origMenu = app._contextMenu.bind(app);
  app._contextMenu = args => {
    const e = args?.entity;
    if (!e || st.isGM || !isCorpse(e)) return origMenu(args);
    const { x, y, point } = args;
    const raw = [];
    app._extraMenuItems(raw, { entity: e, point });
    const items = [{ header: `☠️ ${e.name || 'Corpo'}` }];
    for (const it of raw) {
      if (!it || it === '-' || it.header) continue;
      if (ctl.allow.some(re => re.test(String(it.label || '')))) items.push(it);
    }
    // não repete "Examinar" se outro módulo já trouxe um do mesmo nome (ex.: examinar em 3D)
    for (const it of corpseItems(e, point, x, y)) if (!items.some(o => o.label === it.label)) items.push(it);
    if (items.length === 1) return;
    return contextMenu(x, y, groupMenu(items));
  };
}
