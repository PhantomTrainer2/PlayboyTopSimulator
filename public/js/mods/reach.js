// V6 (20) — interação através de paredes (cliente). A mesma conta do servidor (shared/reach.js):
//   - app.reach.blocked(token, alvo) → { id, kind } | null (usa a posição na tela do token)
//   - app.reach.check(alvo) → aviso | null: os MEUS tokens perto do alvo (até 4,2 m) estão todos atrás de parede?
//   - o "E — …" da 3ª pessoa não aparece através da parede (engine/thirdPerson.js);
//   - duplo clique, menu do botão direito e interações diretas (porta, armário, baú, sentar…) avisam e não fazem nada.
// O mestre continua livre (só o "E" respeita a parede, porque é o alcance do token que ele controla).
import { reachBlocked, reachMessage } from '../shared/reach.js';

const R = 4.2, DY = 2.6;

export function install(app) {
  const st = app.store, sc = app.scenes, it = app.interaction;
  // estruturas da cena (paredes, portas, janelas): refeitas quando os segmentos da cena mudam
  let cache = { segs: null, scene: null, list: [] };
  function structs() {
    if (cache.segs !== sc.segments || cache.scene !== st.scene) {
      const list = [];
      for (const e of Object.values(st.scene?.entities || {})) if (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window') list.push(e);
      cache = { segs: sc.segments, scene: st.scene, list };
    }
    return cache.list;
  }
  const livePos = t => { const v = sc.view(t.id); return v?.displayPos ? [v.displayPos.x, v.displayPos.y, v.displayPos.z] : t.position; };
  const pointOf = e => (e?.a && e?.b ? [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2] : e?.position);

  function blocked(tok, target) {
    if (!tok || !target) return null;
    return reachBlocked(structs(), { id: tok.id, position: livePos(tok) }, target);
  }
  /** Aviso (ou null) para o jogador: algum token meu perto alcança o alvo? Ninguém perto → null (o módulo decide). */
  function check(target, tokenId = null) {
    if (!target || st.isGM) return null;
    const tp = pointOf(target);
    if (!Array.isArray(tp)) return null;
    const mine = tokenId ? [st.entity(tokenId)].filter(Boolean) : st.myTokens();
    const near = mine.filter(t => t.id !== target.id && Array.isArray(t.position) && Math.hypot(livePos(t)[0] - tp[0], livePos(t)[2] - tp[2]) <= R && Math.abs((livePos(t)[1] || 0) - (tp[1] || 0)) <= DY);
    if (!near.length) return null;
    let hit = null;
    for (const t of near) { const h = blocked(t, target); if (!h) return null; hit ||= h; }
    return reachMessage(hit);
  }
  const gated = e => e && (e.kind === 'prop' || e.kind === 'door' || e.kind === 'window');
  app.reach = { blocked, check, message: reachMessage };

  // interações diretas (porta, janela, baú, armário, alavanca…) — o servidor também recusa
  const origInteract = it.interactWith.bind(it);
  it.interactWith = (e, action = 'toggle', value) => {
    if (gated(e) && action !== 'damage') { const msg = check(e); if (msg) { app.toast(msg, 'info'); return; } }
    return origInteract(e, action, value);
  };
  // duplo clique / "E" (ação padrão dos módulos: sentar, pegar, abrir…)
  const origDefault = it.defaultActionFor;
  if (origDefault) it.defaultActionFor = (e, ev) => {
    const fn = origDefault(e, ev);
    if (!fn || !gated(e)) return fn;
    const msg = check(e);
    return msg ? () => app.toast(msg, 'info') : fn;
  };
  // menu do botão direito: objeto do outro lado da parede mostra só o aviso (o mestre vê tudo)
  const origMenu = app._contextMenu.bind(app);
  app._contextMenu = args => {
    const e = args?.entity;
    if (gated(e) && !st.isGM) {
      const msg = check(e);
      if (msg) {
        import('../ui/dom.js').then(m => m.contextMenu?.(args.x, args.y, [{ header: e.name || (e.kind === 'door' ? 'Porta' : e.kind === 'window' ? 'Janela' : 'Objeto') }, { icon: '🧱', label: msg.replace(/^\S+\s/, ''), disabled: true, action: () => { } }]));
        return;
      }
    }
    return origMenu(args);
  };
}
