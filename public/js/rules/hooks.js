// Pacote K — Regras: liga os testes às ações que JÁ existem, sem editar os outros pacotes.
//  1) Itens do botão direito: cada provedor de app.contextMenuProviders é envolvido; itens cujo rótulo bate
//     com uma regra (ex.: "Arrombar (chute)") rolam o teste antes de executar a ação original.
//  2) Funções expostas em app.actions (hide, grab, breakFree, throwHeld) ganham o mesmo envoltório.
//  3) Ações novas do pacote: forçar fechadura (portas/baús trancados) e furtar o que alguém tem na mão.
// Se o pacote dono da ação também chamar app.rules.check, o teste não rola duas vezes (mesmo token+ação
// em 1,5 s reaproveita o resultado).
const INTERCEPTS = [];

/** Registra uma regra de interceptação de item de menu: { match: RegExp, action, key, actor?, dc?, onFail?, replace? }. */
export function intercept(spec) { INTERCEPTS.push(spec); return () => { const i = INTERCEPTS.indexOf(spec); if (i >= 0) INTERCEPTS.splice(i, 1); }; }

const flat = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Posição de uma entidade (portas/janelas/paredes têm a,b). */
export function entityPos(app, e) {
  if (!e) return null;
  if (e.a && e.b) return [(e.a[0] + e.b[0]) / 2, e.bottom || 0, (e.a[1] + e.b[1]) / 2];
  const v = app.scenes?.view(e.id);
  if (v?.displayPos) return v.displayPos.toArray();
  if (Array.isArray(e.position)) return e.position;
  return null;
}

/** Token que age pelo usuário (3ª pessoa → selecionado → o meu mais perto de `near`). */
export function actingToken(app, { exclude = null, near = null, maxDist = Infinity } = {}) {
  const it = app.interaction, st = app.store;
  const ok = e => e && e.kind === 'token' && e.id !== exclude && it.canControl(e) && (!near || maxDist === Infinity || flat(e.position, near) <= maxDist);
  const f = app.cameras?.mode === 'follow' ? app.cameras.followTarget?.e : null;
  if (ok(f)) return f;
  const sel = it.selectedEntities().filter(ok);
  if (sel.length) return sel[0];
  if (st.isGM || st.isSpectator) return null;
  const mine = st.myTokens().filter(ok);
  if (!mine.length) return null;
  if (near) mine.sort((a, b) => flat(a.position, near) - flat(b.position, near));
  return mine[0];
}

/** Token controlado mais perto de um ponto (o mesmo critério do "Arrombar" do pacote E). */
export function nearestControlled(app, p, r = 2.2) {
  if (!p) return null;
  const st = app.store;
  let best = null, bd = r;
  for (const v of app.scenes.tokens()) {
    if (!(st.isGM || st.ownsEntity(v.e)) || !v.root.visible) continue;
    const d = Math.hypot(v.displayPos.x - p[0], v.displayPos.z - p[2]);
    if (d <= bd) { bd = d; best = v.e; }
  }
  return best;
}

function fail(app, text) { if (text) app.toast(text, 'info', 3200); }

async function guarded(app, spec, ctx, orig) {
  const rules = app.rules;
  if (!rules?.wants(spec.action)) return orig();
  let actor = null;
  try { actor = spec.actor ? spec.actor(app, ctx) : actingToken(app, { near: entityPos(app, ctx.entity) || ctx.point?.toArray?.() || null }); } catch { actor = null; }
  if (!actor?.actorId) return orig();
  let dc;
  try { dc = spec.dc ? spec.dc(app, ctx, actor) : undefined; } catch { dc = undefined; }
  const r = await rules.check(actor.id, spec.key, { action: spec.action, dc: dc ?? undefined, label: spec.label });
  if (r.cancelled) return null;
  if (r.skipped || r.ok) return orig();
  if (spec.replace) return spec.replace(app, ctx, actor, r, orig);
  app.audio?.playOneShot?.('hit', { position: entityPos(app, actor) || undefined, volume: 0.5 });
  fail(app, typeof spec.onFail === 'function' ? spec.onFail(app, ctx, actor, r) : spec.onFail);
  return null;
}

function wrapItems(app, items, ctx) {
  if (!Array.isArray(items) || !INTERCEPTS.length) return items;
  let changed = false;
  const out = items.map(it => {
    if (!it || typeof it !== 'object' || it.__rules || typeof it.action !== 'function' || !it.label) return it;
    const spec = INTERCEPTS.find(s => s.match.test(String(it.label)) && (!s.when || s.when(app, ctx)));
    if (!spec) return it;
    changed = true;
    const orig = it.action;
    const want = app.rules?.wants(spec.action);
    return { ...it, __rules: true, label: want && spec.tag ? `${it.label} 🎲` : it.label, action: () => guarded(app, spec, ctx, orig) };
  });
  return changed ? out : items;
}

/** Envolve os provedores de menu (os que já existem e os que forem adicionados depois). */
function wrapProviders(app) {
  const arr = app.contextMenuProviders;
  if (!Array.isArray(arr) || arr.__rulesWrapped) return;
  const wrap = fn => {
    if (typeof fn !== 'function' || fn.__rules) return fn;
    const w = ctx => wrapItems(app, fn(ctx), ctx);
    w.__rules = true;
    w.__orig = fn;
    return w;
  };
  for (let i = 0; i < arr.length; i++) arr[i] = wrap(arr[i]);
  const push = arr.push;
  arr.push = function (...fns) { return push.apply(this, fns.map(wrap)); };
  arr.__rulesWrapped = true;
}

/** Envolve uma função de app.actions (chamadas de macros e de outros pacotes). */
function wrapApi(app, obj, name, mk) {
  const orig = obj?.[name];
  if (typeof orig !== 'function' || orig.__rules) return;
  const w = async function (...args) {
    let spec = null;
    try { spec = mk(...args); } catch { spec = null; }
    if (!spec || !app.rules.wants(spec.action)) return orig.apply(this, args);
    const r = await app.rules.check(spec.tokenId, spec.key, { action: spec.action, dc: spec.dc ?? undefined });
    if (r.cancelled) return null;
    if (r.skipped || r.ok) return orig.apply(this, args);
    if (spec.replace) return spec.replace(r, orig, args);
    fail(app, spec.failText);
    return null;
  };
  w.__rules = true;
  w.__orig = orig;
  obj[name] = w;
}

// ---------------------------------------------------------------- regras para as ações existentes
function carrierOf(app, id) {
  try { return app.actions?.carrierOf?.(id) || null; } catch { return null; }
}

/** Desvia o ponto de um arremesso que falhou (1,5–3,5 m para um lado qualquer). */
function deviate(p) {
  const a = Math.random() * Math.PI * 2, d = 1.5 + Math.random() * 2;
  return [p[0] + Math.cos(a) * d, p[1], p[2] + Math.sin(a) * d];
}

export function installHooks(app) {
  const st = app.store;
  const opposed = (targetId, key) => app.rules.passiveDc(targetId, key);

  // E — "Arrombar (chute)" numa porta: Força
  intercept({ match: /^Arrombar/i, action: 'destroy', key: 'strength', tag: true, label: 'Arrombar a porta',
    actor: (app, ctx) => nearestControlled(app, entityPos(app, ctx.entity)),
    onFail: (app, ctx, actor) => `🚪 ${actor.name || 'Você'} chutou, mas a porta resistiu.` });
  // E — "Quebrar o vidro": teste mais fácil
  intercept({ match: /^Quebrar o vidro/i, action: 'destroy', key: 'strength', tag: true, label: 'Quebrar o vidro',
    actor: (app, ctx) => nearestControlled(app, entityPos(app, ctx.entity)) || actingToken(app, { near: entityPos(app, ctx.entity), maxDist: 4 }),
    dc: app => Math.max(5, app.rules.config().actions.destroy.dc - 5),
    onFail: () => '🪟 O vidro rachou, mas não quebrou.' });
  // B — esconder no guarda-roupa / embaixo da cama: Furtividade
  intercept({ match: /^Esconder (no|na|embaixo|atr[aá]s|dentro)/i, action: 'hide', key: 'stealth', tag: true, label: 'Esconder-se',
    actor: (app, ctx) => actingToken(app, { near: entityPos(app, ctx.entity) }),
    onFail: (app, ctx, actor) => `🙉 ${actor.name || 'Você'} fez barulho demais e não conseguiu se esconder a tempo.` });
  // B — agarrar outro token: disputa contra Atletismo/Acrobacia do alvo
  // V8 (2.2b): carregar/arrastar CADÁVER nunca pede teste (o `when` deixa o item de menu passar direto)
  intercept({ match: /^Agarrar/i, action: 'grab', key: 'grapple', tag: true, label: 'Agarrar', when: (app, ctx) => !app.scenes.isDead?.(ctx?.entity),
    actor: (app, ctx) => actingToken(app, { exclude: ctx.entity?.id, near: entityPos(app, ctx.entity) }),
    dc: (app, ctx) => Math.max(opposed(ctx.entity?.id, 'athletics') ?? 0, opposed(ctx.entity?.id, 'acrobatics') ?? 0) || undefined,
    onFail: (app, ctx) => `🤼 ${ctx.entity?.name || 'O alvo'} escapou do agarrão.` });
  // B — tentar se soltar: disputa contra quem agarra/carrega
  intercept({ match: /^Tentar se soltar/i, action: 'breakfree', key: 'athletics', tag: true, label: 'Soltar-se',
    actor: (app, ctx) => ctx.entity,
    dc: (app, ctx) => { const c = carrierOf(app, ctx.entity?.id); return c ? opposed(c.id, 'grapple') ?? undefined : undefined; },
    onFail: (app, ctx, actor) => `😣 ${actor.name || 'Você'} não conseguiu se soltar.` });
  // B — "Arremessar aqui": se falhar, o objeto cai longe do alvo
  intercept({ match: /^Arremessar aqui/i, action: 'throw', key: 'throw', tag: true, label: 'Arremessar',
    actor: (app, ctx) => actingToken(app, { near: ctx.point?.toArray?.() || null }),
    replace: (app, ctx, actor) => {
      app.toast('🎯 Errou a mira!', 'info');
      const thr = app.actions?.throwHeld?.__orig || app.actions?.throwHeld; // sem o envoltório (não rola de novo)
      if (ctx.point && thr) return thr.call(app.actions, actor.id, deviate(ctx.point.toArray()));
      return null;
    } });

  wrapProviders(app);

  // app.actions (B) — chamadas por macros/outros pacotes
  const wrapActions = () => {
    const A = app.actions;
    if (!A) return;
    wrapApi(app, A, 'hide', (id) => ({ tokenId: id, action: 'hide', key: 'stealth', failText: '🙉 Não conseguiu se esconder a tempo.' }));
    wrapApi(app, A, 'grab', (a, t) => app.scenes.isDead?.(app.store.entity(t)) ? null : ({ tokenId: a, action: 'grab', key: 'grapple', dc: Math.max(opposed(t, 'athletics') ?? 0, opposed(t, 'acrobatics') ?? 0) || undefined, failText: '🤼 O alvo escapou do agarrão.' }));
    wrapApi(app, A, 'breakFree', id => { const c = carrierOf(app, id); return { tokenId: id, action: 'breakfree', key: 'athletics', dc: c ? opposed(c.id, 'grapple') ?? undefined : undefined, failText: '😣 Não conseguiu se soltar.' }; });
    wrapApi(app, A, 'throwHeld', (id, point) => ({ tokenId: id, action: 'throw', key: 'throw',
      replace: (r, orig, args) => { app.toast('🎯 Errou a mira!', 'info'); return orig.call(A, id, point ? deviate(point) : null); } }));
  };
  wrapActions();
  // pacotes que instalam depois (ou reinstalam app.actions) também são cobertos
  st.on('load', () => { wrapProviders(app); wrapActions(); });
  setTimeout(wrapActions, 0);

  // ---------------------------------------------------------------- ações novas
  app.contextMenuProviders.push(({ entity: e }) => {
    if (!st.state || st.isSpectator || !e) return [];
    const items = [];
    // 🗝️ forçar fechadura: porta trancada, baú/armário trancado
    const locked = (e.kind === 'door' && e.state === 'locked') || (e.kind === 'prop' && (e.interact?.locked || e.inventory?.locked));
    if (locked && app.rules.wants('lockpick')) {
      const p = entityPos(app, e);
      const actor = actingToken(app, { near: p });
      if (actor && p && flat(actor.position, p) <= 3) {
        const s = actor.actorId ? app.rules.skill(actor.id, app.rules.config().actions.lockpick.key || 'lockpick') : null;
        items.push({ header: '🗝️ Trancado' }, { icon: '🗝️', label: `Forçar a fechadura${s ? ` (${s.label})` : ''} 🎲`, action: () => lockpick(app, actor, e) });
      }
    }
    // 🫳 furtar o que outro token tem na mão
    if (e.kind === 'token' && e.held && (st.isGM || !app.interaction.canControl(e)) && app.rules.wants('steal')) {
      const actor = actingToken(app, { exclude: e.id, near: e.position });
      if (actor && !actor.held && flat(actor.position, e.position) <= 2.2) {
        items.push({ header: `🫳 ${actor.name || 'Você'} → ${e.name || 'alvo'}` }, { icon: '🫳', label: `Furtar ${e.held.name || 'o que está na mão'} 🎲`, action: () => steal(app, actor, e) });
      }
    }
    return items;
  });
}

async function lockpick(app, actor, e) {
  const r = await app.rules.check(actor.id, 'lockpick', { action: 'lockpick', label: e.kind === 'door' ? 'Forçar a fechadura da porta' : `Forçar a fechadura (${e.name || 'objeto'})` });
  if (r.cancelled) return;
  if (!r.ok) {
    app.audio?.playOneShot?.('lock', { position: entityPos(app, e) || undefined, volume: 0.6 });
    return app.toast('🔒 A fechadura não cedeu.', 'info');
  }
  try {
    await app.socket.request('rules.unlock', { sceneId: app.store.viewSceneId, entityId: e.id, tokenId: actor.id, rollId: r.rollId, skipped: !!r.skipped });
    app.audio?.playOneShot?.('door-open', { position: entityPos(app, e) || undefined, volume: 0.6 });
  } catch (err) { app.toast(err.message, 'error'); }
}

async function steal(app, actor, target) {
  const dc = app.rules.passiveDc(target.id, 'perception') ?? undefined;
  const r = await app.rules.check(actor.id, 'sleight', { action: 'steal', dc, label: `Furtar de ${target.name || 'alguém'}` });
  if (r.cancelled) return;
  if (!r.ok) {
    app.postChat({ type: 'text', text: `👀 **${target.name || 'O alvo'}** percebeu a tentativa de furto de **${actor.name || 'alguém'}**!`, speaker: { name: target.name || '???' } }).catch(() => { });
    return;
  }
  try { await app.socket.request('rules.steal', { sceneId: app.store.viewSceneId, thiefId: actor.id, targetId: target.id, rollId: r.rollId, skipped: !!r.skipped }); }
  catch (err) { app.toast(err.message, 'error'); }
}
