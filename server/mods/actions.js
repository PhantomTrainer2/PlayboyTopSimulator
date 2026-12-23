// Pacote B — Ações do personagem (servidor): pegar/largar/guardar objetos (o objeto sai da cena e vai
// para token.held ou para o inventário da ficha), consumir itens, carregar/agarrar/soltar e tentar se
// soltar (disputa de d20, ou direto com o teste "Soltar-se" do pacote K já aprovado no chat: msg.rulesRollId).
// Permissões: quem carrega pode mover o carregado; o carregado e o morto não se movem sozinhos. Também libera a
// chave 'furniture' (sentado/deitado/escondido) para o dono do token e valida gait/stamina/climbing (V4).
export function register(api) {
  const { handlers, broadcast, isGM, ownsEntity, ownsActor, canSeeEntity, applyEntityChanges, sendActorChange, scheduleSave, newId, clone, createEntity, PLAYER_TOKEN_KEYS, permissionHooks, postSystem, isDeadToken, actorChangeHooks, entityChangeHooks } = api;

  if (!PLAYER_TOKEN_KEYS.includes('furniture')) PLAYER_TOKEN_KEYS.push('furniture');
  if (!PLAYER_TOKEN_KEYS.includes('exhausted')) PLAYER_TOKEN_KEYS.push('exhausted'); // V8 (2.1e): instante (ms) da exaustão — o dono escreve, todos veem a pose ofegante

  const num3 = p => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(Number(n)));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const sceneOf = (room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    return sc;
  };
  const findScene = (room, e) => Object.values(room.state.scenes).find(s => s.entities?.[e.id] === e) || null;
  // V7 Z: tokens da cena pelo índice de tokens (invlink.js, exato); sem ele, varre a cena como antes
  const tokensOfScene = sc => api.invLink?.tokensIn?.(sc.entities) || Object.values(sc.entities);
  const carrierOf = (sc, id) => tokensOfScene(sc).find(t => t.kind === 'token' && t.carry?.id === id) || null;
  const control = (client, room, e) => {
    if (!e || e.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && (!ownsEntity(client, room, e) || e.locked)) throw new Error('Você não controla este token');
  };
  const myActor = (client, room, id) => {
    const a = room.state.actors[id];
    if (!a) throw new Error('Ficha não encontrada');
    if (!isGM(client) && !ownsActor(client, a)) throw new Error('Essa ficha não é sua');
    return a;
  };
  function inventoryArray(actor, path) {
    const parts = String(path || 'inventario').split('.');
    if (parts.some(p => !/^[\w]+$/.test(p))) throw new Error('Caminho de inventário inválido');
    actor.data ||= {};
    let cur = actor.data;
    for (let i = 0; i < parts.length - 1; i++) cur = (cur[parts[i]] ||= {});
    const last = parts[parts.length - 1];
    if (!Array.isArray(cur[last])) cur[last] = [];
    return { arr: cur[last], dataPath: 'data.' + parts.join('.') };
  }
  function createIn(room, sceneId, raw, client) {
    const sc = room.state.scenes[sceneId];
    const e = createEntity(raw.kind, raw);
    e.id = newId('e');
    sc.entities[e.id] = e;
    if (e.kind === 'token') api.invLink?.markTokens(room); // V7 Z: índice de tokens por personagem (invlink.js)
    scheduleSave(room);
    broadcast(room, null, c => ((isGM(c) || sceneId === room.state.activeSceneId) && canSeeEntity(c, e) ? { t: 'entity.created', sceneId, entity: e, by: client.user.id } : null));
    return e;
  }
  function deleteIn(room, sceneId, ids) {
    const sc = room.state.scenes[sceneId];
    const removed = ids.map(id => sc.entities[id]).filter(Boolean);
    for (const e of removed) delete sc.entities[e.id];
    scheduleSave(room);
    broadcast(room, null, c => {
      const vis = removed.filter(e => canSeeEntity(c, e)).map(e => e.id);
      return vis.length ? { t: 'entity.deleted', sceneId, ids: vis } : null;
    });
  }
  const cleanConsumable = c => (c && typeof c === 'object' ? { kind: c.kind === 'drink' ? 'drink' : 'food', bites: Math.max(1, Math.min(12, Number(c.bites) || 2)), heal: c.heal ? String(c.heal).slice(0, 40) : null } : null);
  // V5 (23): o que se come/bebe e baixa a embriaguez (comida, água/suco/refri, doce) — bebida alcoólica não
  const RX_ALC = /cerveja|\bbeer|vinho|\bwine|\bsak[eê]\b|u[ií]sque|whisk|vodka|\brum\b|cacha[cç]a|\bpinga\b|licor|liquor|hidromel|\bmead\b|\bale\b|tequila|\bgin\b|conhaque|brandy|absinto|champanhe|champagne|caipirinha|\bchope?p?\b|\bbourbon|aguardente|soju|baijiu/i;
  const RX_SWEET = /\bdoce|candy|chocolate|\bbala\b|pirulito|\bbolo|\bcake|cookie|biscoit|sorvete|ice ?cream|pudim|brigadeiro|a[cç][uú]car|\bsugar|\bmel\b|honey|\btorta|\bpie\b|donut|rosquinha|caramelo|marshmallow|mousse|geleia|\bjam\b|cupcake|waffle|panqueca|pancake|churros|dango|mochi|wagashi/i;
  const txtOf = h => `${h?.name || ''} ${h?.item?.name || ''} ${h?.entity?.primitive || ''} ${h?.entity?.name || ''} ${(h?.item?.data?.tags || []).join?.(' ') || ''}`;
  const isAlcoholic = h => Number(h?.item?.data?.alcohol) > 0 || !!h?.entity?.food?.alcohol || RX_ALC.test(txtOf(h));
  const foodKindOf = h => (RX_SWEET.test(txtOf(h)) ? 'sweet' : (h?.consumable?.kind === 'drink' ? 'water' : (h?.consumable?.bites || 2) > 2 ? 'meal' : 'food'));

  // ---------------------------------------------------------------- V5: mortos não interagem; caído de bêbado não anda
  // Morto = pose 'dead', PV zerado (isDeadToken) ou condição de morte na ficha/token. O mestre continua livre
  // (move, revive, arrasta), exceto armas: token morto não ataca nem com o mestre (item 37).
  const DEAD_IDS = new Set(['dead', 'morto', 'morta', 'morte', 'unconscious-dead']);
  const DRUNK_DOWN = 0.95; // "caindo de bêbado(a)" (mesmo limiar do pacote de itens)
  // V6 (24): chaves do token que um morto não muda (fora do mestre) — mexer, virar, animar, sentar, montar, nadar…
  const DEAD_FROZEN = new Set(['position', 'rotation', 'facing', 'anim', 'expression', 'emote', 'vehicleId', 'seat', 'mountId', 'gait',
    'climbing', 'furniture', 'carry', 'concealed', 'social', 'walkStyle', 'sitStyle', 'seatStyle', 'dive', 'fishing']);
  const drunkDown = e => (Number(e?.drunk) || 0) >= DRUNK_DOWN;
  function deadTok(room, t) {
    if (!t || t.kind !== 'token') return false;
    if (isDeadToken(room, t)) return true;
    const a = t.actorId && room.state.actors[t.actorId];
    return ((a ? a.effects : t.effects) || []).some(f => DEAD_IDS.has(String(f?.conditionId || '').toLowerCase()));
  }
  api.isDeadTok = deadTok;
  // V8 (2.1d): CAÍDO = vivo, mas bloqueado como morto nas ações (andar, atacar, usar item…). Fica fora: encerrar turno, chat, voz, ficha, câmera.
  // O mestre é isento (já levanta pelas condições). Levantar: "Ajudar a levantar" (actions.helpUp) ou cura que leva o PV acima de 0.
  const DOWN_IDS = new Set(['caido', 'caído', 'prone']);
  const isDownFx = f => DOWN_IDS.has(String(f?.conditionId || '').toLowerCase());
  function downTok(room, t) {
    if (!t || t.kind !== 'token') return false;
    const a = t.actorId && room.state.actors[t.actorId];
    return ((a ? a.effects : t.effects) || []).some(isDownFx);
  }
  const isDownTok = (room, t) => downTok(room, t) && !deadTok(room, t);
  api.isDownTok = isDownTok;
  /** Tira SÓ a condição Caído/prone (ficha ligada: na ficha; token sem ficha: no token). → true se removeu algo. */
  function clearDown(client, room, sceneId, tok) {
    const a = tok.actorId && room.state.actors[tok.actorId];
    const cur = (a ? a.effects : tok.effects) || [];
    if (!cur.some(isDownFx)) return false;
    const list = clone(cur).filter(f => !isDownFx(f));
    if (a) { const before = clone(a); a.effects = list; scheduleSave(room); sendActorChange(room, before, a, { effects: list }); }
    else applyEntityChanges(client, room, sceneId, tok, { effects: list });
    return true;
  }
  /** Jogador "morto": tem token(s) nesta cena e todos estão mortos (mensagens sem o token que age). */
  function playerDead(client, room, sceneId) {
    const sc = room.state.scenes[sceneId || room.state.activeSceneId];
    if (!sc) return false;
    let mine = 0;
    for (const t of Object.values(sc.entities)) {
      if (t.kind !== 'token' || !ownsEntity(client, room, t)) continue;
      mine++;
      if (!deadTok(room, t)) return false;
    }
    return mine > 0;
  }
  /** Jogador "caído": todos os seus tokens desta cena estão caídos (vivos). */
  function playerDown(client, room, sceneId) {
    const sc = room.state.scenes[sceneId || room.state.activeSceneId];
    if (!sc) return false;
    let mine = 0;
    for (const t of Object.values(sc.entities)) {
      if (t.kind !== 'token' || !ownsEntity(client, room, t)) continue;
      mine++;
      if (!isDownTok(room, t)) return false;
    }
    return mine > 0;
  }
  const NO_DOWN = '🛌 Caído — peça ajuda para levantar';
  const NO_FREE = 'Modo de Ação Livre desligado pelo mestre';
  const NO_DEAD = '☠️ Personagem morto não interage com nada até ser revivido.';
  const NO_WEAPON = '☠️ Morto não ataca nem usa armas.';
  // mensagem → token que age (função) ou null (deduz pelos tokens do jogador)
  const ACTING = {
    interact: m => m.value?.tokenId, 'actions.pickUp': m => m.tokenId, 'actions.stow': m => m.tokenId, 'actions.unstow': m => m.tokenId,
    'actions.carry': m => m.carrierId, 'actions.breakFree': m => m.targetId, 'actions.useItem': null, 'actions.drinkWater': m => m.tokenId,
    'inv.move': m => m.as, 'inv.use': m => m.by, 'inv.drop': m => m.as, 'inv.hold': m => m.tokenId, 'inv.stow': m => m.tokenId, 'inv.steal': m => m.tokenId, 'inv.add': null,
    'chest.take': null, 'chest.put': null, 'storage.put': null, 'storage.take': null, 'shop.buy': null, 'food.consume': null,
    'cook.make': m => m.tokenId, 'gear.set': m => m.tokenId, 'nature.plant': m => m.tokenId, 'nature.tree': m => m.tokenId, 'nature.shake': m => m.tokenId,
    'water.fish.bite': null, 'water.fish.land': null, 'water.rod.take': null, 'power.set': null, 'power.fuse': m => m.tokenId, 'power.takeFuse': m => m.tokenId,
    'actions.helpUp': m => m.helperId, 'door.auto': m => m.tokenId, 'rules.steal': m => m.thiefId, 'rules.unlock': m => m.tokenId, 'rules.flip': null,
    'destr.damage': null, 'destr.explode': null, 'destr.ignite': null, 'destr.extinguish': null, 'paint.add': null,
    'lift.try': m => m.tokenId, 'lift.push': m => m.tokenId, // V9 (F3P-1)
  };
  // armas e golpes: o token que ataca (vale até para o mestre)
  const WEAPON_MSG = { 'arms.blast': m => m.tokenId, 'arms.detonate': m => m.tokenId, 'arms.reload': m => m.tokenId, 'classes.effect': m => m.casterId };
  const WEAPON_FX = { weapon: f => (f.act === 'shot' || f.act === 'swing' ? f.tokenId : null), 'arms.throw': f => f.tokenId, 'arms.rocket': f => f.tokenId, 'act.strike': f => f.a, 'act.throw': f => f.id, 'class.fx': f => f.caster };
  const sceneOfMsg = (room, msg) => room.state.scenes[msg.sceneId] || room.state.scenes[room.state.activeSceneId] || null;
  const tokIn = (room, msg, id) => (typeof id === 'string' ? sceneOfMsg(room, msg)?.entities[id] : null) || null;
  (api.messageGuards || []).push((client, room, msg) => {
    if (!room) return;
    const gm = isGM(client);
    // 1) armas (todos): token morto não atira, não golpeia, não arremessa, não lança poder
    const wf = WEAPON_MSG[msg.t];
    if (wf && deadTok(room, tokIn(room, msg, wf(msg)))) throw new Error(NO_WEAPON);
    if (wf && !gm && isDownTok(room, tokIn(room, msg, wf(msg)))) throw new Error(NO_DOWN); // V8 (2.1d)
    // V8 (2.1c): ação livre desligada → fora do combate tático a explosão de arma de jogador não causa dano (o mestre é isento)
    if (msg.t === 'arms.blast' && !gm && room.state.settings.freeAction === false && !room.state.combat?.active) throw new Error(NO_FREE);
    if (msg.t === 'fx' && msg.fx && typeof msg.fx === 'object') {
      const pick = WEAPON_FX[msg.fx.type];
      const id = pick ? pick(msg.fx) : null;
      if (id && deadTok(room, tokIn(room, msg, id))) throw new Error(NO_WEAPON);
      if (id && !gm && isDownTok(room, tokIn(room, msg, id))) throw new Error(NO_DOWN); // V8 (2.1d)
      if (msg.fx.type === 'veh.laser' && !gm) { const sc = sceneOfMsg(room, msg); if (sc && Object.values(sc.entities).some(t => t.kind === 'token' && t.vehicleId === msg.fx.id && ownsEntity(client, room, t) && deadTok(room, t))) throw new Error(NO_WEAPON); }
      return;
    }
    if (gm) return;
    // 2) jogador: dano em ficha alheia (tiro/golpe) vindo de quem está morto
    if (msg.t === 'actor.applyDelta') {
      const a = room.state.actors[msg.id];
      if (a && !ownsActor(client, a) && Number(msg.delta) < 0 && playerDead(client, room, null)) throw new Error(NO_WEAPON);
      if (a && !ownsActor(client, a) && Number(msg.delta) < 0 && playerDown(client, room, null)) throw new Error(NO_DOWN); // V8 (2.1d): caído não machuca ninguém
      return;
    }
    // 3) caído de bêbado não é arrastado pelo dono; motorista morto/caído não dirige (ignorados em silêncio)
    if (msg.t === 'drag') {
      const e = tokIn(room, msg, msg.id);
      if (e?.kind === 'token' && drunkDown(e)) return false;
      if (e?.kind === 'token' && !gm && deadTok(room, e) && !carrierOf(sceneOfMsg(room, msg) || { entities: {} }, e.id)) return false; // V6 (24): corpo não é arrastado pelo dono
      if (e?.kind === 'token' && !gm && isDownTok(room, e) && !carrierOf(sceneOfMsg(room, msg) || { entities: {} }, e.id)) return false; // V8 (2.1d): caído também não
      return;
    }
    if (msg.t === 'veh.sync') {
      const sc = sceneOfMsg(room, msg);
      const drv = sc && tokensOfScene(sc).find(t => t.kind === 'token' && t.vehicleId === msg.id && (t.seat ?? 0) === 0);
      if (drv && (deadTok(room, drv) || drunkDown(drv) || isDownTok(room, drv))) return false; // V8 (2.1d): motorista caído não dirige
      return;
    }
    // 4) mundo: portas, objetos, veículos, itens, comida, árvores… (o token que age, ou todos os do jogador)
    if (!(msg.t in ACTING)) return;
    const pick = ACTING[msg.t];
    const tok = pick ? tokIn(room, msg, pick(msg)) : null;
    if (tok ? deadTok(room, tok) : playerDead(client, room, msg.sceneId)) throw new Error(NO_DEAD);
    // V8 (2.1d): Caído (vivo) não interage, não pega/guarda item, não carrega… (sair do veículo fica livre, para não prender o jogador)
    if (!(msg.t === 'interact' && msg.action === 'exit') && (tok ? isDownTok(room, tok) : playerDown(client, room, msg.sceneId))) throw new Error(NO_DOWN);
    if (msg.t === 'interact' && tok && drunkDown(tok) && ['enter', 'seat', 'exit'].includes(msg.action)) throw new Error('🥴 Caído de bêbado — não consegue nem levantar.');
  });

  // ---------------------------------------------------------------- permissões
  permissionHooks.push((client, room, e, changes) => {
    if (e?.kind !== 'token') return undefined;
    const keys = Object.keys(changes).map(k => k.split('.')[0]);
    const sc = findScene(room, e);
    if (!sc) return undefined;
    const c = carrierOf(sc, e.id);
    if (c) {
      const mine = ownsEntity(client, room, c);
      if (mine && keys.every(k => k === 'position' || k === 'facing')) return true; // quem carrega leva o carregado
      if (!mine && keys.includes('position')) return false;                          // carregado não anda sozinho
    }
    // V6 (24): morto (pose de morte, PV zerado ou condição de morte) não se mexe nem "levanta" pelo dono — só o mestre.
    // Antes bastava mandar { pose: null } para o corpo ficar de pé e sair andando. Vale gravar a própria morte
    // (pose 'dead' + limpar móvel/expressão) e PARAR coisas (valor null); quem carrega o corpo já foi liberado acima.
    if (deadTok(room, e) && changes.pose !== 'dead') {
      if (keys.includes('pose')) return false;
      for (const k of Object.keys(changes)) if (DEAD_FROZEN.has(k.split('.')[0]) && (k.includes('.') || changes[k] != null)) return false;
    }
    // V8 (2.1d): Caído (vivo) não anda, não se vira, não monta, não escala — só o mestre move (quem carrega já foi liberado acima)
    if (downTok(room, e) && !deadTok(room, e) && keys.some(k => ['position', 'rotation', 'facing', 'climbing', 'vehicleId', 'seat', 'mountId', 'gait', 'furniture'].includes(k))) return false;
    // V5 (81): caído de bêbado não anda nem se vira — só o mestre move (quem carrega já foi liberado acima)
    if (drunkDown(e) && keys.some(k => k === 'position' || k === 'rotation' || k === 'facing' || k === 'climbing' || k === 'vehicleId')) return false;
    // V4: valores válidos para modo de andar, fôlego e escalada (o máximo de fôlego, `staminaMax`, é só do mestre)
    if ('gait' in changes && changes.gait != null && !['walk', 'sneak', 'run'].includes(changes.gait)) return false;
    if ('stamina' in changes && changes.stamina != null && !(Number.isFinite(changes.stamina) && changes.stamina >= 0 && changes.stamina <= 1)) return false;
    if ('exhausted' in changes && changes.exhausted != null && !Number.isFinite(changes.exhausted)) return false; // V8 (2.1e)
    if ('climbing' in changes && changes.climbing != null && (typeof changes.climbing !== 'object' || typeof changes.climbing.id !== 'string' || !sc.entities[changes.climbing.id])) return false;
    if ('climbing.h' in changes && !Number.isFinite(changes['climbing.h'])) return false;
    return undefined;
  });

  // ---------------------------------------------------------------- V8 (2.1d): levantar quem está Caído
  // "Ajudar a levantar": o dono do ajudante (de pé), alvo vivo e Caído, a até 2 m. Remove SÓ a condição Caído/prone (o servidor escreve:
  // jogador não remove condição pelas rotas comuns). O mestre levanta pelas condições.
  handlers['actions.helpUp'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const helper = sc.entities[msg.helperId], target = sc.entities[msg.targetId];
    control(client, room, helper);
    if (!target || target.kind !== 'token') throw new Error('Alvo não encontrado');
    if (helper.id === target.id) throw new Error('Você não consegue se levantar sozinho — peça ajuda');
    if (deadTok(room, helper)) throw new Error(NO_DEAD);
    if (!isGM(client) && isDownTok(room, helper)) throw new Error(NO_DOWN);
    if (deadTok(room, target)) throw new Error('Não dá para ajudar quem está morto');
    if (!isDownTok(room, target)) throw new Error('Este personagem não está caído');
    if (dist(helper.position, target.position) > 2.2) throw new Error('Longe demais — chegue a até 2 m');
    clearDown(client, room, msg.sceneId, target);
    postSystem(room, `🤝 ${helper.name || 'Alguém'} ajudou ${target.name || 'o aliado'} a levantar.`, client.user?.id || null);
    return { ok: true };
  };

  // Cura que leva o PV de zero (ou menos) para cima de zero também põe o personagem de pé: tira o Caído/prone no servidor.
  const hpOf = a => { const hp = a?.data?.pv ?? a?.data?.hp ?? a?.data?.vida; return hp && typeof hp === 'object' ? (hp.value ?? hp.atual ?? hp.current) : null; };
  actorChangeHooks?.push((room, before, after) => {
    const b = hpOf(before), c = hpOf(after);
    if (typeof b !== 'number' || typeof c !== 'number' || !(b <= 0 && c > 0)) return;
    const cur = after.effects || [];
    if (!cur.some(isDownFx)) return;
    const prev = clone(after);
    after.effects = clone(cur).filter(f => !isDownFx(f));
    scheduleSave(room);
    sendActorChange(room, prev, after, { effects: after.effects });
  });
  // token sem ficha (PV em stats.hp, só o mestre muda): lembra o último PV visto para reconhecer a cura
  const hpSeen = new Map();
  entityChangeHooks?.push((client, room, sceneId, e, changes) => {
    if (e?.kind !== 'token' || e.actorId) return;
    const hp = e.stats?.hp;
    if (!hp || typeof hp.value !== 'number' || !('stats.hp' in changes || 'stats' in changes)) return;
    const prev = hpSeen.get(e.id);
    hpSeen.set(e.id, hp.value);
    if (typeof prev === 'number' && prev <= 0 && hp.value > 0) clearDown(client, room, sceneId, e);
  });

  // ---------------------------------------------------------------- objetos na mão
  handlers['actions.pickUp'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const tok = sc.entities[msg.tokenId];
    control(client, room, tok);
    const p = sc.entities[msg.propId];
    if (!p || p.kind !== 'prop') throw new Error('Objeto não encontrado');
    if (!isGM(client) && (p.hidden || p.locked || p.noPickup)) throw new Error('Não dá para pegar isso');
    if (tok.held) throw new Error('Mãos ocupadas');
    if (carrierOf(sc, p.id)) throw new Error('Alguém está carregando isso');
    if (!isGM(client) && dist(tok.position, p.position) > 3.2) throw new Error('Longe demais — chegue mais perto');
    const meta = msg.meta || {};
    const snap = clone(p);
    delete snap.id; delete snap.position;
    const comps = Object.values(sc.entities).filter(x => x.companionOf === p.id);
    // V5 (38): saquinho largado com UM item do inventário (lanterna, comida…) volta como o próprio item, com os
    // dados intactos (bateria, durabilidade, cor) — antes virava um "objeto" sem dados e a bateria zerava
    const bag = p.inventory?.dropped && Array.isArray(p.inventory.items) && p.inventory.items.length === 1 && (p.inventory.items[0].qty ?? 1) <= 1 ? p.inventory.items[0] : null;
    if (bag && !comps.length) {
      const it = clone(bag);
      delete it.slot;
      const held = { name: String(it.name || 'Item').slice(0, 80), icon: String(it.icon || '📦').slice(0, 16), entity: it.data?.prop || null, left: it.data?.left ?? 1, item: it };
      const cons = it.data?.consumable || (['food', 'fruit'].includes(it.kind) ? { kind: 'food', bites: 2 } : it.kind === 'drink' ? { kind: 'drink', bites: 3 } : null);
      if (cons) held.consumable = cleanConsumable({ ...cons, heal: cons.heal || it.data?.heal || null });
      deleteIn(room, msg.sceneId, [p.id]);
      applyEntityChanges(client, room, msg.sceneId, tok, { held });
      return { ok: true, item: true };
    }
    const held = { name: String(meta.name || p.name || 'Objeto').slice(0, 80), icon: String(meta.icon || '📦').slice(0, 8), entity: snap, left: 1 };
    const cons = cleanConsumable(meta.consumable);
    if (cons) held.consumable = cons;
    if (comps.length) held.companions = comps.map(x => { const c = clone(x); delete c.id; c.offset = [x.position[0] - p.position[0], x.position[1] - p.position[1], x.position[2] - p.position[2]]; return c; });
    const changes = { held };
    const L = meta.light;
    if (L && typeof L === 'object' && !tok.light) {
      changes.light = { color: String(L.color || '#ffb46b').slice(0, 20), intensity: Math.max(0, Math.min(20, Number(L.intensity) || 1)), distance: Math.max(1, Math.min(30, Number(L.distance) || 5)), animation: String(L.animation || 'flicker').slice(0, 20) };
      held.lightFromItem = true;
    }
    deleteIn(room, msg.sceneId, [p.id, ...comps.map(x => x.id)]);
    applyEntityChanges(client, room, msg.sceneId, tok, changes);
    return { ok: true };
  };

  handlers['actions.drop'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const tok = sc.entities[msg.tokenId];
    control(client, room, tok);
    const held = tok.held;
    if (!held) return { ok: false };
    const changes = { held: null };
    if (held.lightFromItem) changes.light = null;
    let created = null;
    // V5 (23): terminou de comer/beber o que estava na mão → a embriaguez baixa (comida, água, doce; não álcool)
    if (msg.discard && msg.consumed && held.consumable && !isAlcoholic(held)) api.items?.soberFrom?.(client, room, msg.sceneId, tok, foodKindOf(held));
    if (!msg.discard) {
      const pos = num3(msg.position) ? msg.position.map(Number) : tok.position.slice();
      const maxD = Math.min(25, Number(msg.maxDist) || 3);
      if (!isGM(client) && dist(tok.position, pos) > maxD + 0.5) throw new Error('Longe demais');
      // V5 (38): item do inventário na mão (lanterna, comida…) cai num saquinho COM o item e os dados dele
      // (bateria, durabilidade, cor) — como o "largar" do inventário; pegar de volta devolve o mesmo item
      if (held.item && typeof held.item === 'object' && !held.companions?.length) {
        const it = clone(held.item);
        delete it.slot;
        it.qty = 1;
        if (held.left != null && held.left < 1) it.data = { ...(it.data || {}), left: held.left };
        created = createIn(room, msg.sceneId, { kind: 'prop', name: `${it.icon || ''} ${it.name || held.name}`.trim(), primitive: 'pack:sack', position: pos, rotation: [0, Number.isFinite(msg.rotY) ? msg.rotY : 0, 0], scale: [0.5, 0.5, 0.5], collider: 'none', inventory: { slots: 4, items: [it], dropped: true } }, client);
        applyEntityChanges(client, room, msg.sceneId, tok, changes);
        return { ok: true, id: created.id };
      }
      const raw = held.entity ? { ...clone(held.entity), kind: 'prop', position: pos } : { kind: 'prop', primitive: 'pack:sack', name: held.name, position: pos, scale: [0.6, 0.6, 0.6], collider: 'none' };
      if (Number.isFinite(msg.rotY)) raw.rotation = [raw.rotation?.[0] || 0, msg.rotY, raw.rotation?.[2] || 0];
      if (held.left != null && held.left < 1 && raw.params) raw.params = { ...raw.params, left: held.left };
      created = createIn(room, msg.sceneId, raw, client);
      for (const c of held.companions || []) {
        const off = c.offset || [0, 0, 0];
        const { offset, ...rest } = c;
        createIn(room, msg.sceneId, { ...rest, companionOf: created.id, position: [pos[0] + off[0], pos[1] + off[1], pos[2] + off[2]] }, client);
      }
    }
    applyEntityChanges(client, room, msg.sceneId, tok, changes);
    return { ok: true, id: created?.id || null };
  };

  handlers['actions.stow'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const tok = sc.entities[msg.tokenId];
    control(client, room, tok);
    const held = tok.held;
    if (!held) throw new Error('Nada na mão');
    const actor = myActor(client, room, msg.actorId);
    const before = clone(actor);
    const { arr, dataPath } = inventoryArray(actor, msg.path);
    const plain = !held.entity && !held.item && (held.left ?? 1) >= 1;
    const same = plain && arr.find(x => x && x.name === held.name && !x.prop && typeof x.qtd === 'number');
    if (same) same.qtd += 1;
    else if (held.item && typeof held.item === 'object') {
      // V5 (38): item do inventário (lanterna…) vai para a ficha com os dados (bateria, durabilidade)
      const it = held.item;
      const row = { id: newId('i'), name: String(it.name || held.name).slice(0, 80), qtd: 1, icon: it.icon || held.icon || '📦', vttKind: it.kind };
      const data = { ...(it.data || {}), ...(held.left != null && held.left < 1 ? { left: held.left } : {}) };
      if (Object.keys(data).length) row.vttData = data;
      if (it.weight != null) row.peso = it.weight;
      if (it.desc) row.desc = it.desc;
      arr.push(row);
    } else {
      const item = { id: newId('i'), name: held.name, qtd: 1, icon: held.icon || '📦', desc: 'Guardado na mochila.' };
      if (held.entity) item.prop = held.entity;
      if (held.companions) item.companions = held.companions;
      if (held.consumable) item.consumable = held.consumable;
      if (held.left != null && held.left < 1) item.left = held.left;
      arr.push(item);
    }
    scheduleSave(room);
    sendActorChange(room, before, actor, { [dataPath]: arr });
    const changes = { held: null };
    if (held.lightFromItem) changes.light = null;
    applyEntityChanges(client, room, msg.sceneId, tok, changes);
    return { ok: true };
  };

  function takeOne(actor, path, itemId) {
    const { arr, dataPath } = inventoryArray(actor, path);
    const i = arr.findIndex(x => x && x.id === itemId);
    if (i < 0) throw new Error('Item não encontrado na ficha');
    const it = arr[i];
    const have = Number(it.qtd ?? 1) || 1;
    if (have > 1) it.qtd = have - 1; else arr.splice(i, 1);
    return { item: clone(it), arr, dataPath };
  }

  handlers['actions.unstow'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const tok = sc.entities[msg.tokenId];
    control(client, room, tok);
    if (tok.held) throw new Error('Mãos ocupadas');
    const actor = myActor(client, room, msg.actorId);
    const before = clone(actor);
    const { item, arr, dataPath } = takeOne(actor, msg.path, msg.itemId);
    scheduleSave(room);
    sendActorChange(room, before, actor, { [dataPath]: arr });
    const held = { name: String(item.name || 'Item').slice(0, 80), icon: String(item.icon || '📦').slice(0, 8), entity: item.prop || null, left: item.left ?? 1 };
    const cons = cleanConsumable(item.consumable);
    if (cons) held.consumable = cons;
    if (item.companions) held.companions = item.companions;
    if (item.heal) held.heal = String(item.heal).slice(0, 40);
    applyEntityChanges(client, room, msg.sceneId, tok, { held });
    return { ok: true };
  };

  handlers['actions.useItem'] = (client, room, msg) => {
    const actor = myActor(client, room, msg.actorId);
    const before = clone(actor);
    const { item, arr, dataPath } = takeOne(actor, msg.path, msg.itemId);
    scheduleSave(room);
    sendActorChange(room, before, actor, { [dataPath]: arr });
    // V5 (23): comer/beber da ficha baixa a embriaguez do token dessa ficha
    const sc = room.state.scenes[msg.sceneId];
    const tok = sc && (sc.entities[msg.tokenId]?.actorId === actor.id ? sc.entities[msg.tokenId] : Object.values(sc.entities).find(t => t.kind === 'token' && t.actorId === actor.id));
    if (tok) {
      const h = { name: item.name, item: { name: item.name, data: item.vttData || item.data || {} }, entity: item.prop || null, consumable: cleanConsumable(item.consumable) || { kind: /beb|drink|suco|juice|[aá]gua|water|refri|soda|ch[aá]\b|caf[eé]/i.test(item.name || '') ? 'drink' : 'food', bites: 2 } };
      if (!isAlcoholic(h)) api.items?.soberFrom?.(client, room, msg.sceneId, tok, foodKindOf(h));
    }
    return { item };
  };

  // V5 (23): beber água (rio, lago, poça) baixa um pouco a embriaguez — no máximo um gole a cada 5 s por token
  const lastWater = new Map();
  handlers['actions.drinkWater'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const tok = sc.entities[msg.tokenId];
    control(client, room, tok);
    const now = Date.now();
    if (now - (lastWater.get(tok.id) || 0) < 5000) return { ok: false };
    lastWater.set(tok.id, now);
    const next = api.items?.soberFrom?.(client, room, msg.sceneId, tok, 'water');
    return { ok: true, drunk: next ?? null };
  };

  // ---------------------------------------------------------------- carregar / agarrar
  handlers['actions.carry'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const c = sc.entities[msg.carrierId];
    control(client, room, c);
    const t = sc.entities[msg.targetId];
    if (!t || (t.kind !== 'token' && t.kind !== 'prop') || t.id === c.id) throw new Error('Alvo inválido');
    if (c.carry?.id) throw new Error('Você já está carregando algo');
    if (carrierOf(sc, t.id)) throw new Error('Já estão carregando isso');
    if (carrierOf(sc, c.id)) throw new Error('Você está sendo carregado(a)');
    if (t.kind === 'token' && t.carry?.id) throw new Error('Ele(a) está carregando alguém');
    if (!isGM(client) && (t.hidden || t.concealed && !ownsEntity(client, room, t))) throw new Error('Alvo inválido');
    if (t.kind === 'prop' && !isGM(client) && (t.locked || t.groupId)) throw new Error('Não dá para carregar isso');
    if (!isGM(client) && dist(c.position, t.position) > 3.2) throw new Error('Longe demais — chegue mais perto');
    // V8 (2.2b): 'drag' = arrastar pelo chão — só cadáver; carregar/arrastar morto nunca pede rolagem (o servidor não rola nada aqui)
    const style = t.kind === 'prop' ? 'object' : (['arms', 'back', 'shoulder', 'grab'].includes(msg.style) ? msg.style : msg.style === 'drag' && deadTok(room, t) ? 'drag' : 'arms');
    const cc = { carry: { id: t.id, style, kind: t.kind }, furniture: null };
    if (style !== 'grab') cc.pose = 'carry';
    else if (c.pose && c.pose !== 'crouch') cc.pose = null;
    applyEntityChanges(client, room, msg.sceneId, c, cc);
    if (t.kind === 'token') {
      const tc = {};
      if (t.pose && t.pose !== 'dead') tc.pose = null;
      if (t.furniture) tc.furniture = null;
      if (t.concealed) tc.concealed = null;
      if (Object.keys(tc).length) applyEntityChanges(client, room, msg.sceneId, t, tc);
    } else if (t.collider !== 'none') applyEntityChanges(client, room, msg.sceneId, t, { collider: 'none', carriedCollider: t.collider || 'box' });
    const verb = { arms: 'pegou nos braços', back: 'colocou nas costas', shoulder: 'jogou no ombro', grab: 'agarrou', object: 'levantou', drag: 'começou a arrastar' }[style];
    postSystem(room, `${style === 'grab' ? '🤼' : '🏋️'} ${c.name || 'Alguém'} ${verb} ${t.name || (t.kind === 'prop' ? 'um objeto' : 'alguém')}.`, client.user.id);
    return { ok: true, style };
  };

  function doRelease(client, room, sceneId, sc, c, pos, facing) {
    const id = c.carry?.id;
    const cc = { carry: null };
    if (c.pose === 'carry') cc.pose = null;
    applyEntityChanges(client, room, sceneId, c, cc);
    const t = id && sc.entities[id];
    if (!t) return;
    if (t.kind === 'token') {
      const ch = { position: pos };
      if (Number.isFinite(facing)) ch.facing = facing;
      applyEntityChanges(client, room, sceneId, t, ch);
    } else applyEntityChanges(client, room, sceneId, t, { position: pos, collider: t.carriedCollider || 'box', carriedCollider: null });
  }

  handlers['actions.release'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const c = sc.entities[msg.carrierId];
    control(client, room, c);
    if (!c.carry?.id) return { ok: false };
    let pos = num3(msg.position) ? msg.position.map(Number) : c.position.slice();
    if (!isGM(client) && dist(c.position, pos) > 3.5) pos = c.position.slice();
    doRelease(client, room, msg.sceneId, sc, c, pos, Number(msg.facing));
    return { ok: true };
  };

  handlers['actions.breakFree'] = (client, room, msg) => {
    const sc = sceneOf(room, msg);
    const t = sc.entities[msg.targetId];
    if (!t || t.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, t)) throw new Error('Esse token não é seu');
    const c = carrierOf(sc, t.id);
    if (!c) return { ok: true, free: true };
    if (t.pose === 'dead') throw new Error('Mortos não se soltam');
    // teste de "Soltar-se" do pacote K já aprovado no chat (do próprio usuário, desta ação e token, recente, não usado)
    if (msg.rulesRollId) {
      const m = room.state.chat.find(x => x.id === msg.rulesRollId);
      const rr = m?.roll?.rules;
      if (m && rr && (m.userId === client.user.id || isGM(client)) && rr.action === 'breakfree' && rr.tokenId === t.id && rr.ok && !rr.used && Date.now() - m.ts < 3 * 60 * 1000) {
        rr.used = true;
        const f = c.facing || 0;
        const pos = [c.position[0] + Math.cos(f) * 0.8, c.position[1], c.position[2] + Math.sin(f) * 0.8].map(n => Math.round(n * 1000) / 1000);
        postSystem(room, `💪 ${t.name || 'Alguém'} se soltou de ${c.name || 'alguém'}!`, client.user.id);
        doRelease(client, room, msg.sceneId, sc, c, pos, f + Math.PI);
        return { ok: true, byRules: true };
      }
    }
    const mine = 1 + Math.floor(Math.random() * 20);
    const theirs = 1 + Math.floor(Math.random() * 20) + (c.carry.style === 'grab' ? 0 : 2);
    const ok = mine > theirs;
    postSystem(room, `💪 ${t.name || 'Alguém'} tenta se soltar de ${c.name || 'alguém'}: ${mine} × ${theirs} — ${ok ? 'conseguiu!' : 'não conseguiu.'}`, client.user.id);
    if (ok) {
      const f = c.facing || 0;
      const pos = [c.position[0] + Math.cos(f) * 0.8, c.position[1], c.position[2] + Math.sin(f) * 0.8].map(n => Math.round(n * 1000) / 1000);
      doRelease(client, room, msg.sceneId, sc, c, pos, f + Math.PI);
    }
    return { ok, mine, theirs };
  };
}
