// V9 (2.3f): levantar um móvel pesado (caixote, mesa, pedra, estante…) com um teste de Força para olhar embaixo · V9 (F3P-1): empurrar.
//  · Menu de contexto "💪 Levantar / olhar embaixo (Força)" e a tecla F (só quando o móvel não tem outra ação padrão).
//  · O teste ('lift', atributo Força) é rolado aqui (app.rules.check, CD pelo tamanho; `prop.liftDc` do mestre vence) e conferido
//    no servidor (server/mods/lift.js, 'lift.try'), que sorteia o achado UMA vez por móvel e solta um saquinho no chão.
//  · Efeito para todos ('prop.lift'): o conteúdo do móvel inclina ~18° e volta — sem geometria, material ou luz novos (0 shader).
//  · "🫸 Empurrar (Força)" (menu; teste 'push', 'lift.push'): o móvel muda de lugar de verdade. A mesma conta do servidor
//    (shared/propBox.js) recusa antes de gastar o dado. Efeito 'prop.push': o conteúdo desliza (só posição local; 0 shader).
import * as THREE from 'three';
import { localBox } from '../actions/furniture.js';
import { climbTarget } from '../actions/climb.js';
import { flushMove } from '../actions/util.js';
import { isLiftableProp, liftDcOf, pushDcOf, edgeDist, rectOf, pushPlan, PUSH_REACH } from '../shared/propBox.js';

const REACH = 2.2;
const UP = 0.35, HOLD = 0.6, DOWN = 0.35; // segundos: sobe, segura, volta
const PEAK = 18 * Math.PI / 180, SHAKE = 5 * Math.PI / 180, SHAKE_T = 0.4;

export function install(app) {
  const st = app.store;
  const busy = new Set();
  const anims = [];                 // { v, c, instOff0, t, dir, peak, total, ok }
  const slides = [];                // V9 (F3P-1): { v, c, instOff0, t, total, from, delta, base }
  const pushed = new Map();         // id do móvel → empurrões vistos e não desfeitos (menu do mestre)
  const _axis = new THREE.Vector3(), _q = new THREE.Quaternion(), _p = new THREE.Vector3();

  const isLiftable = e => !!e && !e.hidden && isLiftableProp(e);
  const seatedOn = e => { for (const v of app.scenes.tokens()) if (v.e.furniture?.id === e.id) return true; return false; };

  /** CD pelo volume da caixa local × escala (m³); null = pesado demais (não rola). V9 (F3P-6c): a tabela do servidor vence. */
  function dcFor(e) {
    const d = liftDcOf(e);
    if (d !== undefined) return d; // null = pesado demais
    const v = app.scenes.view(e.id);
    if (!v?.content) return 13;
    const s = localBox(v).getSize(new THREE.Vector3()), k = v.root.scale;
    const vol = s.x * k.x * s.y * k.y * s.z * k.z;
    return vol < 0.15 ? 10 : vol < 0.6 ? 13 : vol < 1.5 ? 15 : vol < 3.5 ? 18 : null;
  }
  const actor = e => { const t = app.inventory?.actingToken?.(e.id); return t && !app.scenes.isDead(t) ? t : null; };
  const feetOf = t => { const p = app.scenes.view(t.id)?.displayPos; return p ? [p.x, p.y, p.z] : t.position; };
  const near = (e, t) => {
    const tp = feetOf(t);
    return Math.hypot(tp[0] - e.position[0], tp[2] - e.position[2]) <= REACH && Math.abs((tp[1] || 0) - (e.position[1] || 0)) <= 1.5;
  };

  async function lift(e, tok) {
    if (busy.has(tok.id)) return;
    if (!near(e, tok)) return app.toast('💪 Chegue mais perto (até 2 m).', 'info');
    const dc = dcFor(e);
    if (dc === null) return app.toast('💪 Pesado demais para levantar — precisa de mais gente ou de uma alavanca.', 'info');
    busy.add(tok.id);
    try {
      const p = app.scenes.view(tok.id)?.displayPos;
      const dx = e.position[0] - (p ? p.x : tok.position[0]), dz = e.position[2] - (p ? p.z : tok.position[2]), len = Math.hypot(dx, dz) || 1;
      const dir = [dx / len, dz / len];
      const r = await app.rules.check(tok.id, 'strength', { action: 'lift', dc, label: `Levantar ${e.name || 'o móvel'}` });
      if (r.cancelled) return;
      if (!r.ok) { play({ id: e.id, dir, ok: false }, true); return app.toast('💪 Pesado demais para você.', 'info'); }
      await flushMove(app, tok.id); // o servidor confere a distância: grava já a posição de quem acabou de andar
      const res = await app.socket.request('lift.try', { sceneId: st.viewSceneId, tokenId: tok.id, propId: e.id, rollId: r.rollId, skipped: !!r.skipped });
      const found = res?.found || res?.data?.found || [];
      app.toast(found.length ? `🔎 Achou: ${found.join(', ')}` : '🔎 Nada embaixo.', 'info');
    } catch (err) { app.toast(err.message || String(err), 'error'); }
    finally { busy.delete(tok.id); }
  }

  // ---------------------------------------------------------------- V9 (F3P-1): empurrar
  // distância até a BORDA do móvel (a mesma do servidor): numa mesa comprida o centro está longe
  const pushNear = (e, t) => { const p = feetOf(t); return edgeDist(e, p) <= PUSH_REACH && Math.abs((p[1] || 0) - (e.position[1] || 0)) <= 1.5; };

  /** Altura do chão no destino (a origem do objeto é o ponto de apoio). O que vai em cima não conta como chão. */
  function destY(e, plan) {
    const r = rectOf(e);
    if (!r) return e.position[1];
    const hidden = [];
    const loose = Object.values(st.scene.entities).filter(it => it.inventory?.dropped); // saquinho no chão não é degrau
    for (const it of [...plan.items, ...loose]) { const v = app.scenes.view(it.id); if (v?.root.visible) { v.root.visible = false; hidden.push(v); } }
    const y = app.scenes.surfaceHeightAt(r.x + plan.dir[0] * plan.dist, r.z + plan.dir[1] * plan.dist, e.position[1] + 0.3, e.id);
    for (const v of hidden) v.root.visible = true;
    return Math.round(y * 1000) / 1000;
  }
  /** Mesma conta do servidor: { error } ou { ...plano, y }. */
  function localPlan(propId, tok, position) {
    const e = st.entity(propId);
    if (!e) return { error: 'Isso não dá para empurrar.' };
    const plan = pushPlan(st.scene, e, { ...tok, position }, { gm: st.isGM });
    if (plan.error) return plan;
    plan.y = destY(e, plan);
    return Math.abs(plan.y - e.position[1]) > 0.25 ? { error: '⛰️ O chão ali é desnivelado.' } : plan;
  }

  async function push(e, tok) {
    if (busy.has(tok.id)) return;
    if (!pushNear(e, tok)) return app.toast('🫸 Chegue mais perto (até 1,2 m da borda do móvel).', 'info');
    const before = localPlan(e.id, tok, feetOf(tok)); // recusa sem gastar o dado
    if (before.error) return app.toast(before.error, 'info');
    busy.add(tok.id);
    try {
      const r = await app.rules.check(tok.id, 'strength', { action: 'push', dc: pushDcOf(e), label: `Empurrar ${e.name || 'o móvel'}` });
      if (r.cancelled) return;
      if (!r.ok) { play({ id: e.id, dir: before.dir, ok: false }, true); return app.toast('🫸 Pesado demais para você.', 'info'); }
      await flushMove(app, tok.id);
      // o dado demora: refaz a conta com a posição gravada
      const plan = localPlan(e.id, tok, st.entity(tok.id)?.position || tok.position);
      if (plan.error) return app.toast(plan.error, 'info');
      await app.socket.request('lift.push', { sceneId: st.viewSceneId, tokenId: tok.id, propId: e.id, rollId: r.rollId, skipped: !!r.skipped, y: plan.y });
    } catch (err) { app.toast(err.message || String(err), 'error'); }
    finally { busy.delete(tok.id); }
  }
  const undoPush = e => app.socket.request('lift.undoPush', { sceneId: st.viewSceneId, propId: e.id }).catch(err => app.toast(err.message || String(err), 'error'));

  // ---------------------------------------------------------------- menu de contexto e tecla F
  const menu = ({ entity: e }) => {
    if (!st.state || st.isSpectator || e?.kind !== 'prop') return null;
    const out = [], tok = isLiftable(e) ? actor(e) : null;
    if (tok && !seatedOn(e) && near(e, tok)) out.push({ icon: '💪', label: 'Levantar / olhar embaixo (Força)', group: 'Ações', action: () => lift(e, tok) });
    if (tok && pushNear(e, tok)) out.push({ icon: '🫸', label: 'Empurrar (Força)', group: 'Ações', action: () => push(e, tok) });
    if (st.isGM && pushed.get(e.id) > 0) out.push({ icon: '↩️', label: 'Desfazer empurrão', group: 'Ações', action: () => undoPush(e) });
    return out.length ? out : null;
  };
  menu.menuGroup = 'Ações';
  app.contextMenuProviders.push(menu);

  // só quando o móvel não tem outra ação padrão (abrir baú/armário, loja, sentar…): confere os outros provedores
  const otherDefault = (e, ctx) => { for (const fn of app.defaultActions) { if (fn === defaultAction) continue; try { if (fn(e, ctx)) return true; } catch { } } return false; };
  const plain = e => isLiftable(e) && (!e.interact?.type || e.interact.type === 'none') && !seatedOn(e);
  // o F vai ESCALAR este móvel (3ª pessoa, encostado e de frente)? Então o Levantar fica só no menu. climbTarget não consulta rótulos (sem
  // recursão com nearerAction); o resultado é reaproveitado por 0,5 s enquanto o boneco não se mexe.
  let cKey = '', cAt = 0, cId = null;
  const climbsIt = (e, tok) => {
    const c = app.cameras, v = c.mode === 'follow' && !c.spectate ? c.followTarget : null;
    if (!v || v.e.id !== tok.id) return false;
    const p = v.displayPos, k = `${tok.id},${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)},${(v.e.facing || 0).toFixed(2)}`, now = performance.now();
    if (k !== cKey || now - cAt > 500) { cKey = k; cAt = now; cId = climbTarget(app, v, { ignoreFail: true })?.id || null; /* na espera depois de falhar na escalada o F não vira Levantar */ }
    return cId === e.id;
  };
  // pesado demais (dcFor null) nunca prende o F em "Pesado demais"
  const keyFree = (e, tok) => dcFor(e) !== null && !climbsIt(e, tok);
  function defaultAction(e, ctx) {
    if (!plain(e) || st.isSpectator) return null;
    const tok = actor(e);
    if (!tok || !near(e, tok) || !keyFree(e, tok) || otherDefault(e, ctx)) return null;
    return () => lift(e, tok);
  }
  app.defaultActions.push(defaultAction);
  const label = e => {
    if (!plain(e) || st.isSpectator || e.lifted) return null;
    const tok = actor(e);
    if (!tok || !near(e, tok) || !keyFree(e, tok)) return null;
    for (const fn of app.interactLabelProviders) { if (fn === label) continue; try { if (fn(e)) return null; } catch { } }
    return otherDefault(e, null) ? null : 'Levantar (Força)';
  };
  (app.interactLabelProviders ||= []).push(label);

  // ---------------------------------------------------------------- efeito: inclinar o conteúdo e voltar (nada alocado por quadro)
  function play(fx, local = false) {
    const v = app.scenes.view(fx.id), c = v?.content;
    if (!v || !c || !Array.isArray(fx.dir)) return;
    stop(v);
    if (v._cy0 === undefined) v._cy0 = c.position.y;
    const instOff0 = !!v._instOff;
    v._instOff = true; // fora do agrupamento por instâncias (a rotação do conteúdo não entraria)
    anims.push({ v, c, instOff0, t: 0, dir: fx.dir, peak: fx.ok === false ? SHAKE : PEAK, total: fx.ok === false ? SHAKE_T : UP + HOLD + DOWN, ok: fx.ok !== false });
    const p = v.root.position;
    if (fx.ok !== false || local) app.audio?.playOneShot?.('wood-hit', { position: [p.x, p.y + 0.3, p.z], volume: fx.ok === false ? 0.3 : 0.5 });
  }
  function finish(a) {
    const c = a.c;
    c.quaternion.identity(); c.position.y = a.v._cy0 ?? 0; c.updateMatrix();
    a.v._instOff = a.instOff0; // volta ao que era (X-ray/tombado já podiam ter tirado a vista do agrupamento)
  }
  app.registerFx('prop.lift', fx => play(fx));

  // ---------------------------------------------------------------- V9 (F3P-1): efeito de deslizar (só a posição local do conteúdo)
  /** Levantar e empurrar mexem no mesmo conteúdo: um termina o outro antes de começar. */
  function stop(v) {
    let i = anims.findIndex(a => a.v === v);
    if (i >= 0) finish(anims.splice(i, 1)[0]);
    i = slides.findIndex(a => a.v === v);
    if (i >= 0) finishSlide(slides.splice(i, 1)[0]);
  }
  function finishSlide(a) {
    const v = a.v;
    v._instOff = a.instOff0;
    if (v.content !== a.c) return;
    a.c.position.copy(a.base); a.c.updateMatrix();
    // colisão, piso e caixas medidos DURANTE o deslize pegaram o conteúdo fora do lugar (o cache do contorno só olha a raiz)
    v._segKey = null; v._actBox = null; v._wVer = (v._wVer || 0) + 1;
    v.ctx?.onSegmentsChanged?.();
    app.scenes._surfMark?.(v.e.id);
  }
  function slide(fx) {
    if (!Array.isArray(fx.ids) || !Array.isArray(fx.from) || !Array.isArray(fx.to)) return;
    const main = fx.ids[0], total = (fx.ms || 700) / 1000;
    pushed.set(main, Math.max(0, (pushed.get(main) || 0) + (fx.undo ? -1 : 1)));
    for (const id of fx.ids) {
      const v = app.scenes.view(id), c = v?.content;
      if (!v || !c) continue; // luz/efeito sem conteúdo: só muda de lugar
      stop(v);
      // o efeito chega antes das posições: a raiz ainda está onde a coisa começa
      const from = id === main ? new THREE.Vector3(...fx.from) : v.root.position.clone();
      const instOff0 = !!v._instOff;
      v._instOff = true;
      slides.push({ v, c, instOff0, t: 0, total, from, delta: new THREE.Vector3(fx.to[0] - fx.from[0], fx.to[1] - fx.from[1], fx.to[2] - fx.from[2]), base: c.position.clone() });
    }
    app.audio?.playOneShot?.('wood-hit', { position: [fx.from[0], fx.from[1] + 0.3, fx.from[2]], volume: 0.5 });
  }
  app.registerFx('prop.push', slide);

  app.frameHooks.push(dt => {
    for (let i = slides.length - 1; i >= 0; i--) {
      const a = slides[i];
      a.t += dt;
      if (a.t >= a.total || a.v.content !== a.c) { slides.splice(i, 1); finishSlide(a); continue; }
      const u = 1 - a.t / a.total, k = 1 - u * u * u; // ease-out
      // posição desejada no mundo − raiz (já pode estar no destino) → espaço local do objeto
      const root = a.v.root;
      _p.copy(a.from).addScaledVector(a.delta, k).sub(root.position).applyQuaternion(_q.copy(root.quaternion).invert()).divide(root.scale);
      a.c.position.copy(a.base).add(_p);
      a.c.updateMatrix();
    }
    for (let i = anims.length - 1; i >= 0; i--) {
      const a = anims[i];
      a.t += dt;
      if (a.t >= a.total || !a.v.content || a.v.content !== a.c) { anims.splice(i, 1); if (a.v.content === a.c) finish(a); else a.v._instOff = a.instOff0; continue; }
      // sucesso: sobe (UP), segura (HOLD), volta (DOWN); falha: sobe 40% do tempo e volta
      let k;
      if (a.ok) k = a.t < UP ? a.t / UP : a.t < UP + HOLD ? 1 : 1 - (a.t - UP - HOLD) / DOWN;
      else k = a.t < a.total * 0.4 ? a.t / (a.total * 0.4) : 1 - (a.t - a.total * 0.4) / (a.total * 0.6);
      k = Math.max(0, Math.min(1, k));
      // mesma conta de PropView._applyTopple: direção do mundo → espaço local do objeto; eixo = cima × direção
      const ry = a.v.root.rotation.y, cs = Math.cos(ry), sn = Math.sin(ry);
      const lx = a.dir[0] * cs - a.dir[1] * sn, lz = a.dir[0] * sn + a.dir[1] * cs;
      _axis.set(lz, 0, -lx);
      if (_axis.lengthSq() < 1e-6) _axis.set(0, 0, -1);
      _axis.normalize();
      a.c.quaternion.copy(_q.setFromAxisAngle(_axis, a.peak * k));
      a.c.position.y = (a.v._cy0 ?? 0) + 0.03 * k;
      a.c.updateMatrix();
    }
  });

  app.lift = { isLiftable, dcFor, lift, push };
}
