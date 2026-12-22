// V5 (pacote R) — Morte e gore (servidor).
//  - 96: o mestre liga/desliga o desmembramento pelos JOGADORES (room.state.settings.gore.players) — 'gore.limb' de
//        jogador é recusado quando desligado (o mestre continua livre: menu "Desmembrar…" com atacante).
//  - 82: cenário da morte gravado pelo dono (token.deathStyle { k, v }), validado aqui.
//  - 83: 'gore.ragdoll' — quem matou simula o deslize e manda a posição final + rastro; o servidor confere (corpo
//        morto, ≤ 8 m), grava, e põe a poça que cresce (3 decalques com atraso) e escorre para o lado mais baixo.
//  - 117: GLORY KILL — 'gore.glory.start' (o golpe que zeraria o PV: o alvo fica de pé, token.glory), 'gore.glory.choose'
//        (glory | spare | faint) só de quem derrubou (ou do mestre); 'gore.glory.cancel'. Glory: o servidor escolhe a
//        coreografia pelo tamanho, avisa todos (fx 'gore.glory') e arranca os membros nos instantes certos; no fim, morto.
//        Poupar: PV = 1 e foge pelo caminho mandado pelo cliente (passos de 0,2 s). Desmaiar: PV = 0, deitado, sem sangue
//        (token.ko). Sem escolha no prazo: morte comum.
//  - V6 (15): FINALIZAÇÕES — ko | kill | disarm | dismember | decap (gore/config.js → FINISH). Quem escolhe: o jogador que
//        atacou com o próprio token (só ele — nem o mestre escolhe por ele) ou, se quem atacou é NPC/token sem dono
//        jogador, QUALQUER mestre (jogador nenhum). Coreografia para todos; o servidor arranca membros, larga a arma
//        (passo 'drop') e aplica o fim: morto (kill/decap), desacordado vivo com PV 0 (ko; dismember também sangra) ou
//        rendido com 1 PV e sem a arma (disarm → token.yielded). Os nomes antigos continuam: glory, spare, faint.
import { goreSettings, sizeClass, GLORY, gloryVariant, FINISH_IDS, finishList, WEAPON_CATS } from '../../public/js/gore/config.js';
import { BUILTIN_SYSTEMS } from '../rooms.js';
// V7 (44): alcance e parede da finalização (mesma regra do toque/interação: shared/reach.js)
import { reachBlocked, reachMessage } from '../../public/js/shared/reach.js';
import { playerCan } from '../../public/js/shared/playerTools.js';

export function register(api) {
  const { handlers: H, isGM, ownsEntity, applyEntityChanges, sendActorChange, scheduleSave, clone, broadcast, postSystem } = api;
  const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' } };
  const fx = (room, sid, f) => broadcast(room, { t: 'fx', sceneId: sid, fx: f, by: 'sistema' });
  const r3 = n => Math.round(Number(n) * 1000) / 1000;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num3 = p => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(Number(n)));
  const sceneOf = (room, sid) => room.state.scenes[sid] || null;
  const tokenIn = (room, sid, id) => { const t = sceneOf(room, sid)?.entities[id]; return t && t.kind === 'token' ? t : null; };
  const deadTok = (room, t) => t.pose === 'dead' || !!api.isDeadTok?.(room, t) || !!api.isDeadToken?.(room, t);
  const timers = new Map(); // `${roomId}|${tokenId}` → timeout do prazo de escolha

  // ------------------------------------------------------------ 82: cenário da morte (o dono grava junto com a pose)
  if (!api.PLAYER_TOKEN_KEYS.includes('deathStyle')) api.PLAYER_TOKEN_KEYS.push('deathStyle');
  const STYLES = new Set(['back', 'prone', 'sit', 'bed', 'drive', 'seat', 'water']);
  api.permissionHooks.push((client, room, e, changes) => {
    if (e?.kind !== 'token' || !('deathStyle' in changes)) return undefined;
    const d = changes.deathStyle;
    if (d === null) return undefined;
    if (!d || typeof d !== 'object' || !STYLES.has(d.k)) return false;
    changes.deathStyle = { k: d.k, v: d.v ? 1 : 0 };
    return undefined;
  });

  // ------------------------------------------------------------ 96: jogadores desmembrando (opção do mestre)
  const origLimb = H['gore.limb'];
  if (origLimb) {
    H['gore.limb'] = (client, room, msg) => {
      // V7 (44): interruptor geral 'Gore' desligado → nenhum membro é arrancado (nem pelo mestre, nem por código)
      if (goreSettings(room.state.settings).master === false) throw new Error('🚫 O mestre desligou o gore (interruptor geral).');
      if (!isGM(client) && goreSettings(room.state.settings).players === false) throw new Error('🚫 O mestre desligou o desmembramento pelos jogadores.');
      return origLimb(client, room, msg);
    };
  }
  const sever = (room, sid, tid, limb, from, power = 1.4) => {
    try { return H['gore.limb']?.(SYS, room, { sceneId: sid, tokenId: tid, limbs: [limb], from: from || null, force: true, power }); } catch (err) { console.warn('[gore] membro', err.message); return null; }
  };

  // ------------------------------------------------------------ V8 (2.2a): jogador decapita/mutila um CADÁVER (menu do corpo)
  //   gore.corpse { sceneId, id: token de quem age, tokenId: o cadáver, part: 'head'|'arm'|'leg' }
  //   Confere: gore ligado, permissão da mesa (gore.players ou liberação 'mutilate'), dono do token, vivo, ≤ 2,5 m, sem parede.
  H['gore.corpse'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const part = ['head', 'arm', 'leg'].includes(msg.part) ? msg.part : null;
    if (!part) throw new Error('Parte inválida');
    const corpse = tokenIn(room, sid, msg.tokenId);
    if (!corpse) throw new Error('Corpo não encontrado');
    if (!deadTok(room, corpse)) throw new Error('Só dá para fazer isso com um corpo.');
    const cfg = goreSettings(room.state.settings);
    if (cfg.master === false) throw new Error('🚫 O mestre desligou o gore (interruptor geral).');
    if (corpse.bleeds === false) throw new Error('Este corpo não pode ser mutilado.');
    const gm = isGM(client);
    let actor = null;
    if (!gm) {
      if (cfg.players === false && !playerCan(room.state.settings, 'mutilate', client.user?.id)) throw new Error('🚫 O mestre não liberou a mutilação de corpos pelos jogadores.');
      actor = tokenIn(room, sid, msg.id);
      if (!actor || !ownsEntity(client, room, actor)) throw new Error('Você não controla este token');
      if (deadTok(room, actor)) throw new Error('Morto não faz isso.');
      const d = Math.hypot(actor.position[0] - corpse.position[0], actor.position[2] - corpse.position[2]);
      if (d > 2.5 || Math.abs(actor.position[1] - corpse.position[1]) > 2.5) throw new Error('Longe demais do corpo (até 2,5 m).');
      const wall = reachBlocked(Object.values(sceneOf(room, sid).entities), actor, corpse);
      if (wall) throw new Error(reachMessage(wall));
    }
    const have = corpse.limbs || {};
    const pick = part === 'head' ? ['head'] : part === 'arm' ? ['armL', 'armR'] : ['legL', 'legR'];
    const free = pick.filter(l => !have[l]);
    if (!free.length) throw new Error(part === 'head' ? 'Este corpo já não tem cabeça.' : part === 'arm' ? 'Este corpo já não tem braços.' : 'Este corpo já não tem pernas.');
    const limb = free[Math.floor(Math.random() * free.length)];
    const from = actor ? actor.position.slice() : null;
    sever(room, sid, corpse.id, limb, from, part === 'head' ? 1.2 : 1);
    postSystem(room, part === 'head' ? `🪓 **${actor?.name || 'Alguém'}** decapita **${corpse.name || 'o corpo'}**.` : `🔪 **${actor?.name || 'Alguém'}** mutila **${corpse.name || 'o corpo'}**.`, client.user.id);
    return { ok: true, limb };
  };

  // ------------------------------------------------------------ PV (ficha ou token sem ficha)
  function setHp(room, sid, t, value) {
    const actor = t.actorId && room.state.actors[t.actorId];
    if (actor && !actor.stub) {
      const sys = room.state.systems?.[actor.systemId] || BUILTIN_SYSTEMS[actor.systemId] || null;
      const res = sys?.damageResource || 'pv';
      if (!/^[\w.]+$/.test(res)) return;
      const before = clone(actor);
      actor.data ||= {};
      const parts = res.split('.');
      let o = actor.data;
      for (const k of parts) { if (!o[k] || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
      o.value = value;
      scheduleSave(room);
      sendActorChange(room, before, actor, { [`data.${res}.value`]: value });
      return;
    }
    const h0 = t.stats?.hp || { value: 10, max: 10 };
    applyEntityChanges(SYS, room, sid, t, { 'stats.hp': { value, max: h0.max ?? 10 } });
  }

  /** PV real de um token (ficha, ou o próprio token sem ficha) — null se não tiver. */
  function hpOf(room, t) {
    const actor = t.actorId && room.state.actors[t.actorId];
    if (actor && !actor.stub) {
      const sys = room.state.systems?.[actor.systemId] || BUILTIN_SYSTEMS[actor.systemId] || null;
      const res = sys?.damageResource || 'pv';
      const v = res.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), actor.data)?.value;
      return typeof v === 'number' ? v : null;
    }
    const v = t.stats?.hp?.value;
    return typeof v === 'number' ? v : null;
  }
  /** V7 (44): PV máximo (0 se não souber) — usado na execução manual (PV baixo). */
  function hpMaxOf(room, t) {
    const actor = t.actorId && room.state.actors[t.actorId];
    if (actor && !actor.stub) {
      const sys = room.state.systems?.[actor.systemId] || BUILTIN_SYSTEMS[actor.systemId] || null;
      const res = sys?.damageResource || 'pv';
      const v = res.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), actor.data)?.max;
      return typeof v === 'number' ? v : 0;
    }
    return Number(t.stats?.hp?.max) || 0;
  }

  // ------------------------------------------------------------ 83: ragdoll (posição final + rastro + poça)
  const ragAt = new Map();
  H['gore.ragdoll'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = tokenIn(room, sid, msg.tokenId);
    if (!t) throw new Error('Token não encontrado');
    // V8 (2.3b): vítima VIVA de atropelamento (veh.runover gravou o registro): o motorista (ou o mestre) manda a posição final do
    // arremesso; o alcance máximo vem do impacto × throwMul calculado pelo servidor.
    const dead = deadTok(room, t);
    const rec = api.runovers?.get(room.state.id + '|' + t.id);
    const recOk = rec && Date.now() - rec.t < 9000 && (isGM(client) || rec.uid === client.user.id);
    if (!dead && !recOk) return { ok: false, alive: true };
    const key = room.state.id + '|' + t.id, now = Date.now();
    if (now - (ragAt.get(key) || 0) < 2500) return { ok: false, dup: true };
    ragAt.set(key, now);
    if (!num3(msg.position)) throw new Error('Posição inválida');
    const p = msg.position.map(Number);
    const d = Math.hypot(p[0] - t.position[0], p[2] - t.position[2]);
    const maxD = recOk ? Math.max(8, rec.maxD) : 8;
    // V9 (2.3b): quem morreu escalando (deathState) pode descer até o chão numa queda alta
    if (d > maxD || (Math.abs(p[1] - t.position[1]) > (recOk ? 8 : 4) && !api.deathState?.dropOk?.(room, t, p))) throw new Error('Longe demais');
    const ch = { position: p.map(r3) };
    if (Number.isFinite(Number(msg.facing))) ch.facing = r3(msg.facing);
    applyEntityChanges(SYS, room, sid, t, ch);
    if (!dead) { api.scheduleGetUp?.(room, sid, t.id, 1600); return { ok: true, live: true }; } // vivo: sem poça; levanta daqui a pouco
    // sangue: rastro do deslize, poça crescendo (3 camadas com atraso) e escorrendo para o lado mais baixo
    const D = api.destruction;
    if (!D || t.bleeds === false || goreSettings(room.state.settings).master === false) return { ok: true };
    const cf = D.cfgOf(room, sid);
    const lv = Number(cf.gore?.level ?? 1);
    if (!cf.blood?.on || !(lv > 0)) return { ok: true };
    const items = [];
    const BLOOD = new Set([0, 1, 3, 8]);
    for (const q of (Array.isArray(msg.trail) ? msg.trail : []).slice(0, 24)) {
      if (!Array.isArray(q) || q.length < 6 || !q.slice(0, 5).every(n => Number.isFinite(Number(n)))) continue;
      if (Math.hypot(q[0] - t.position[0], q[2] - t.position[2]) > 10 || !BLOOD.has(q[5] | 0)) continue;
      items.push(D.decal(q[0], q[1] + 0.012, q[2], clamp(q[3] * (0.8 + 0.25 * lv), 0.1, 1.4), q[5] | 0, now, 0, q[4]));
    }
    const h = Number(t.size?.[1]) || 1.7;
    const base = (0.55 + h * 0.22) * (0.75 + 0.25 * lv);
    for (const [dt, k] of [[0, 0.75], [2600, 1.05], [6500, 1.35]]) items.push(D.decal(p[0] + (Math.random() - 0.5) * 0.2, p[1] + 0.011, p[2] + (Math.random() - 0.5) * 0.2, base * k, 2, now + dt));
    if (Array.isArray(msg.flow) && msg.flow.length === 2 && msg.flow.every(Number.isFinite)) {
      const fl = Math.hypot(msg.flow[0], msg.flow[1]) || 1, fx0 = msg.flow[0] / fl, fz0 = msg.flow[1] / fl;
      [0.7, 1.2, 1.7, 2.2].forEach((dd, i) => items.push(D.decal(p[0] + fx0 * dd * base, p[1] + 0.012, p[2] + fz0 * dd * base, 0.45 + i * 0.06, 8, now + 3000 + i * 2200, 0, Math.atan2(fz0, fx0))));
    }
    D.addDecals(room, sid, items);
    fx(room, sid, { type: 'gore.pool', p: [r3(p[0]), r3(p[1]), r3(p[2])], id: t.id });
    return { ok: true, n: items.length };
  };

  // ------------------------------------------------------------ 117: GLORY KILL / Poupar / Desmaiar
  const keyOf = (room, id) => room.state.id + '|' + id;
  function clearTimer(room, id) { const k = keyOf(room, id); clearTimeout(timers.get(k)); timers.delete(k); }
  const gloryLast = new Map(); // V7 (44): último início de finalização por atacante (cooldown)

  H['gore.glory.start'] = (client, room, msg) => {
    const cfg = goreSettings(room.state.settings);
    if (!cfg.glory || cfg.master === false) return { ok: false, off: true };
    const sid = msg.sceneId;
    const t = tokenIn(room, sid, msg.targetId), a = tokenIn(room, sid, msg.attackerId);
    if (!t || !a || t.id === a.id) throw new Error('Alvo inválido');
    const gm = isGM(client);
    if (!gm && !ownsEntity(client, room, a)) throw new Error('Você não controla este token');
    if (gm && cfg.gloryWho !== 'all') return { ok: false, who: true };
    if (t.glory || deadTok(room, t)) return { ok: false, dead: true };
    const now = Date.now();
    // V7 (44): alcance (arma de perto ~2,8 m; à distância o cliente manda o alcance da arma, até 40 m) e parede
    const dist = Math.hypot(a.position[0] - t.position[0], a.position[2] - t.position[2]);
    if (dist > clamp(Number(msg.range) || 2.8, 2.8, 40) + 0.5) return { ok: false, far: true };
    if (dist > 80) throw new Error('Longe demais');
    const wall = reachBlocked(Object.values(sceneOf(room, sid).entities), a, t);
    if (wall) return { ok: false, wall: true, why: reachMessage(wall) };
    // V7 (44): cooldown por atacante (padrão 6 s; o mestre ajusta em Ajustes)
    const cdMs = clamp(Number(cfg.gloryCooldown) || 0, 0, 120) * 1000, ck = keyOf(room, a.id);
    const last = gloryLast.get(ck) || 0;
    if (cdMs && now - last < cdMs) return { ok: false, cool: Math.ceil((cdMs - (now - last)) / 1000) };
    // V7 (8/44): só finaliza quem o golpe realmente derruba (o cliente pode não ver as barras de outro dono);
    // execução MANUAL (msg.manual): PV até 25% do máximo; o mestre pode executar quando quiser
    const hp = hpOf(room, t), dmg = Number(msg.dmg), mx = hpMaxOf(room, t);
    if (msg.manual) {
      const low = hp !== null && mx > 0 && hp / mx <= 0.25;
      if (!gm && !low) return { ok: false, notLow: true };
    } else if (hp !== null && Number.isFinite(dmg) && hp - dmg > 0) return { ok: false, alive: true };
    // V6 (15): atacante sem dono jogador (NPC) → a escolha é do mestre (qualquer mestre), nunca de jogador
    const npc = !playerOwners(room, a).length;
    if (npc && !gm) throw new Error('Você não controla este token');
    const T = clamp(Number(cfg.gloryTimeout) || 20, 5, 120) * 1000;
    gloryLast.set(ck, now);
    applyEntityChanges(SYS, room, sid, t, { glory: { by: a.id, uid: client.user.id, gm: npc, t: now, exp: now + T, phase: 'choose' } });
    clearTimer(room, t.id);
    timers.set(keyOf(room, t.id), setTimeout(() => expire(room, sid, t.id), T + 400));
    const actor = t.actorId && room.state.actors[t.actorId];
    return { ok: true, exp: now + T, size: sizeClass(t, actor), gm: npc };
  };
  /** Jogadores donos do token (direto ou pela ficha). */
  function playerOwners(room, t) {
    const ids = [...(t.ownerIds || []), ...(room.state.actors[t.actorId]?.ownerIds || [])];
    return [...new Set(ids)].filter(u => room.state.users?.[u]?.role === 'player');
  }
  /** Quem pode escolher a finalização deste alvo (V6, 15). */
  const mayChoose = (client, g) => (g.gm ? isGM(client) : g.uid === client.user.id);

  /** Prazo acabou sem escolha: morte comum. */
  function expire(room, sid, id) {
    timers.delete(keyOf(room, id));
    const t = tokenIn(room, sid, id);
    if (!t?.glory || t.glory.phase !== 'choose') return;
    applyEntityChanges(SYS, room, sid, t, { glory: null, pose: 'dead' });
    fx(room, sid, { type: 'gore.glory', choice: 'timeout', v: id, a: t.glory?.by || null });
  }

  H['gore.glory.cancel'] = (client, room, msg) => {
    const t = tokenIn(room, msg.sceneId, msg.targetId);
    if (!t?.glory || t.glory.phase !== 'choose') return { ok: false };
    if (!mayChoose(client, t.glory) && !isGM(client)) throw new Error('Sem permissão'); // cancelar: o mestre também pode
    clearTimer(room, t.id);
    applyEntityChanges(SYS, room, msg.sceneId, t, { glory: null });
    return { ok: true };
  };

  H['gore.glory.choose'] = (client, room, msg) => {
    const sid = msg.sceneId;
    const t = tokenIn(room, sid, msg.targetId);
    const g = t?.glory;
    if (!g || g.phase !== 'choose') throw new Error('Não há nada a escolher (o prazo pode ter acabado).');
    if (!mayChoose(client, g)) throw new Error(g.gm ? 'A finalização de um NPC é escolhida pelo mestre.' : 'Só quem derrubou o alvo escolhe.');
    clearTimer(room, t.id);
    const sc = sceneOf(room, sid);
    const a = sc.entities[g.by] || null;
    const now = Date.now();
    const an = a?.name || 'Alguém', tn = t.name || 'o alvo';
    const choice = ['glory', 'spare', 'faint', ...FINISH_IDS].includes(msg.choice) ? msg.choice : 'kill';
    if (choice === 'spare') {
      setHp(room, sid, t, 1);
      // caminho da fuga (cliente calcula com as paredes): passos ≤ 2,5 m, total ≤ 14 m; senão linha reta para longe
      let path = [];
      if (Array.isArray(msg.path)) {
        let prev = t.position, tot = 0;
        for (const q of msg.path.slice(0, 10)) {
          if (!num3(q)) break;
          const dd = Math.hypot(q[0] - prev[0], q[2] - prev[2]);
          if (dd > 2.6 || (tot += dd) > 14 || Math.abs(q[1] - prev[1]) > 2) break;
          path.push(q.map(r3)); prev = q;
        }
      }
      if (!path.length && a) {
        const dx = t.position[0] - a.position[0], dz = t.position[2] - a.position[2], dl = Math.hypot(dx, dz) || 1;
        for (let i = 1; i <= 5; i++) path.push([r3(t.position[0] + dx / dl * i * 1.2), t.position[1], r3(t.position[2] + dz / dl * i * 1.2)]);
      }
      const last = path[path.length - 1];
      const face = last ? Math.atan2(last[2] - t.position[2], last[0] - t.position[0]) : t.facing || 0;
      applyEntityChanges(SYS, room, sid, t, { glory: null, ko: null, pose: null, facing: r3(face) });
      fx(room, sid, { type: 'gore.glory', choice: 'spare', v: t.id, a: g.by });
      path.forEach((q, i) => setTimeout(() => { const x = tokenIn(room, sid, t.id); if (x && !x.glory && x.pose !== 'dead') applyEntityChanges(SYS, room, sid, x, { position: q }); }, 650 + i * 260));
      postSystem(room, `🏳️ **${an}** poupou **${tn}**, que foge com 1 PV.`, client.user.id);
      return { ok: true, choice };
    }
    if (choice === 'faint') {
      setHp(room, sid, t, 0);
      applyEntityChanges(SYS, room, sid, t, { glory: null, ko: true, pose: 'lie', furniture: null, anim: { name: 'lie', t: now } });
      fx(room, sid, { type: 'gore.glory', choice: 'faint', v: t.id, a: g.by });
      postSystem(room, `💤 **${an}** nocauteia **${tn}**, que desmaia (sem sangue).`, client.user.id);
      return { ok: true, choice };
    }
    // GLORY KILL (V5) e FINALIZAÇÕES (V6): coreografia pelo tamanho e pela escolha
    const actor = t.actorId && room.state.actors[t.actorId];
    const size = sizeClass(t, actor);
    // V7 (44): coreografias por categoria da arma de quem executa (o cliente manda; só valores conhecidos — é cosmético)
    const cat = WEAPON_CATS.includes(msg.cat) ? msg.cat : null;
    const list = cat ? finishList(choice, size, cat) : choice === 'glory' ? (GLORY[size] || GLORY.medium) : finishList(choice, size);
    const asked = gloryVariant(size, msg.variant);
    const v = (asked && list.includes(asked) ? asked : null) || list[Math.floor(Math.random() * list.length)];
    const seed = Math.floor(Math.random() * 1e6);
    applyEntityChanges(SYS, room, sid, t, { glory: { ...g, phase: 'kill', v: v.id, t0: now, size, c: choice } });
    fx(room, sid, { type: 'gore.glory', choice, a: g.by, v: t.id, size, variant: v.id, seed, uid: g.uid, gm: !!g.gm, cam: !!goreSettings(room.state.settings).gloryCam });
    const from = a ? a.position.slice() : null;
    const busy = () => { const x = tokenIn(room, sid, t.id); return x?.glory?.phase === 'kill' ? x : null; };
    for (const s of v.steps) if (s.limb) setTimeout(() => { if (busy()) sever(room, sid, t.id, s.limb, from, 1.5); }, Math.round(s.t * 1000) + 60);
    let dropped = null;
    for (const s of v.steps) if (s.drop) setTimeout(() => { const x = busy(); if (x) dropped = dropWeapon(room, sid, x, from); }, Math.round(s.t * 1000) + 40);
    const land = num3(msg.land) && Math.hypot(msg.land[0] - t.position[0], msg.land[2] - t.position[2]) <= 7 ? msg.land.map(r3) : null;
    const aEnd = a && num3(msg.aEnd) && Math.hypot(msg.aEnd[0] - a.position[0], msg.aEnd[2] - a.position[2]) <= 9 ? msg.aEnd.map(r3) : null;
    setTimeout(() => {
      const x = busy();
      if (!x) return;
      let ch;
      if (choice === 'ko' || choice === 'dismember') { setHp(room, sid, x, 0); ch = { glory: null, ko: true, pose: 'lie', furniture: null, anim: { name: 'lie', t: Date.now() } }; }
      else if (choice === 'disarm') { setHp(room, sid, x, 1); ch = { glory: null, ko: null, pose: null, yielded: { t: Date.now(), p: x.position.map(r3) } }; }
      else ch = { glory: null, pose: 'dead', deathStyle: { k: 'back', v: 1 } };
      if (land) ch.position = land;
      applyEntityChanges(SYS, room, sid, x, ch);
      const ax = a && tokenIn(room, sid, a.id);
      if (ax && aEnd) applyEntityChanges(SYS, room, sid, ax, { position: aEnd });
      if (choice === 'disarm') postSystem(room, dropped ? `🗡️ A arma de **${tn}** (${dropped.name}) caiu no chão.` : `🗡️ **${tn}** não tinha arma — rende-se de mãos vazias.`, client.user.id);
    }, Math.round(v.dur * 1000));
    const TXT = {
      glory: `💀 **GLORY KILL** — **${an}** executa **${tn}** (${v.label}).`,
      kill: `💀 **${an}** finaliza **${tn}** (${v.label}).`,
      decap: `🪓 **${an}** decapita **${tn}**.`,
      dismember: `🦵 **${an}** arranca ${/perna/.test(v.id) ? 'uma perna' : 'um braço'} de **${tn}**, que cai em choque (vivo, PV 0).`,
      ko: `🥊 **${an}** nocauteia **${tn}** (${v.label.toLowerCase()}): desacordado, vivo.`,
      disarm: `🗡️ **${an}** desarma **${tn}**, que se rende (1 PV).`,
    };
    postSystem(room, TXT[choice] || TXT.kill, client.user.id);
    return { ok: true, choice, size, variant: v.id, dur: v.dur, lethal: ['glory', 'kill', 'decap'].includes(choice) };
  };

  // V6 (15): desarmar — a arma equipada vira um saquinho no chão (para o lado de fora do atacante), com a arma dentro
  function dropWeapon(room, sid, t, from) {
    const eq = t.equipped;
    const wid = eq?.weaponId;
    if (!wid || wid === 'unarmed') return null;
    const lib = room.state.library?.weapons?.[wid];
    const base = String(wid).startsWith('tpl:') ? String(wid).slice(4) : '';
    const name = lib?.name || (base ? base.replace(/[-_]/g, ' ').replace(/^./, c => c.toUpperCase()) : 'Arma');
    let dx = 1, dz = 0;
    if (from) { dx = t.position[0] - from[0]; dz = t.position[2] - from[2]; }
    const dl = Math.hypot(dx, dz) || 1, ang = (Math.random() - 0.5) * 1.2;
    const c = Math.cos(ang), s = Math.sin(ang), ux = (dx * c - dz * s) / dl, uz = (dx * s + dz * c) / dl;
    const pos = [r3(t.position[0] + ux * 1.3), r3(t.position[1] + 0.02), r3(t.position[2] + uz * 1.3)];
    const item = { kind: 'weapon', name, icon: '🗡️', qty: 1, data: { weaponId: wid, ...(base ? { weaponBase: base } : {}), ...(Number.isFinite(eq.durability) ? { durability: eq.durability } : {}) }, id: api.newId ? api.newId('i') : 'i' + Date.now().toString(36) };
    const raw = { kind: 'prop', name: `🗡️ ${name} (caída)`, primitive: 'pack:sack', position: pos, rotation: [0, Math.random() * 6.28, 0], scale: [0.5, 0.5, 0.5], collider: 'none', inventory: { slots: 4, items: [item], dropped: true } };
    try { H['entity.create'](SYS, room, { sceneId: sid, entities: [raw] }); } catch (err) { console.warn('[gore] arma no chão', err.message); return null; }
    applyEntityChanges(SYS, room, sid, t, { equipped: null });
    fx(room, sid, { type: 'gore.disarm', v: t.id, p: pos });
    return { name, pos };
  }

  // mestre: acordar um desmaiado (PV 1, levanta)
  H['gore.wake'] = (client, room, msg) => {
    api.requireGM(client);
    const t = tokenIn(room, msg.sceneId, msg.tokenId);
    if (!t) throw new Error('Token não encontrado');
    setHp(room, msg.sceneId, t, Math.max(1, Number(msg.hp) || 1));
    applyEntityChanges(SYS, room, msg.sceneId, t, { ko: null, pose: null, glory: null, yielded: null });
    return { ok: true };
  };
  // V6 (15): o rendido se levanta ao andar (posição gravada longe de onde se rendeu)
  const origMove = H['token.move'];
  if (origMove) H['token.move'] = (client, room, msg) => {
    const r = origMove(client, room, msg);
    try {
      const t = tokenIn(room, msg.sceneId, msg.id);
      const y = t?.yielded;
      if (y && Array.isArray(y.p) && Math.hypot(t.position[0] - y.p[0], t.position[2] - y.p[2]) > 0.5) applyEntityChanges(SYS, room, msg.sceneId, t, { yielded: null });
    } catch { /* nada */ }
    return r;
  };
}
