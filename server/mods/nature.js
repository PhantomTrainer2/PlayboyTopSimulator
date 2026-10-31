// Pacote F — Natureza (servidor): frutas das árvores (colher, comer do pé, tirar semente) e plantar mudas.
//   nature.tree  { sceneId, treeId, tokenId, action: 'harvest' | 'eat' | 'seed' }
//   nature.plant { sceneId, tokenId, position:[x,y,z], plant, itemId? }   → cria a muda (prop 'tree')
// A árvore guarda o que foi colhido em entity.nature.harvest = { taken, at } (fora de params: não reconstrói a árvore) (as frutas voltam 1 a cada
// scene.nature.fruitRegrow minutos, padrão 5) e a muda em params.planted = { at, minutes } (cresce com o
// relógio do servidor; scene.nature.growMinutes, padrão 20). Itens vão para o inventário do token
// (api.inventory do pacote I; sem ele, token.inventory direto ou a ficha).

const FRUITS = {
  apple: ['Maçã', '🍎'], orange: ['Laranja', '🍊'], cherry: ['Cereja', '🍒'], pear: ['Pera', '🍐'], lemon: ['Limão', '🍋'],
  plum: ['Ameixa', '🟣'], peach: ['Pêssego', '🍑'], mango: ['Manga', '🥭'], coconut: ['Coco', '🥥'], pinecone: ['Pinha', '🌰'],
};
const SPECIES = ['oak', 'pine', 'birch', 'palm', 'dead', 'sakura', 'willow'];
const SPECIES_SEED = { oak: 'Bolota (semente de carvalho)', birch: 'Semente de bétula', sakura: 'Semente de cerejeira', willow: 'Muda de salgueiro', pine: 'Pinhão', palm: 'Coco (semente)', dead: 'Semente seca' };
const LIFE = { auto: 0, bloom: 1, green: 2, autumn: 3, bare: 4, dead: 5 };
const SEASON = { spring: 0.3, summer: 1.2, autumn: 2.1, winter: 3.2 };
const EVERGREEN = new Set(['coconut', 'pinecone']);
const REACH = 3.5;

const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Mesmo cálculo de engine/nature.js (seasonFactors): só o que importa para as frutas. */
function fruitFactors(s) {
  s = ((s % 4) + 4) % 4;
  return { fruit: sstep(0.55, 0.95, s) * (1 - sstep(2.3, 2.7, s)), ripe: sstep(0.75, 1.1, s) };
}
const isTree = e => e?.kind === 'prop' && /^tree(-|$)/.test(e.primitive || '');
const fruitOf = e => e.params?.fruit || (e.params?.species === 'palm' || e.primitive === 'tree-palm' ? 'coconut' : ({ 'tree-apple': 'apple', 'tree-orange': 'orange', 'tree-cherry': 'cherry' })[e.primitive] || '');
const speciesOf = e => e.params?.species || ({ 'tree-pine': 'pine', 'tree-birch': 'birch', 'tree-sakura': 'sakura', 'tree-willow': 'willow', 'tree-palm': 'palm', 'tree-dead': 'dead', 'tree-cherry': 'sakura' })[e.primitive] || 'oak';
const lifeOf = e => (e.params?.life in LIFE ? LIFE[e.params.life] : (speciesOf(e) === 'dead' ? 5 : e.primitive === 'tree-autumn' ? 3 : 0));
const growthOf = (p, now) => (p?.planted?.minutes > 0 ? Math.max(0, Math.min(1, (now - (p.planted.at || 0)) / (p.planted.minutes * 60000))) : 1);
const article = name => (/a$|ã$/i.test(name) && !/^(coco|pêssego|limão)$/i.test(name) ? 'uma ' : 'um ') + name.toLowerCase();

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, sendActorChange, newId, clone, broadcast, canSeeEntity, scheduleSave, createEntity, postSystem } = api;

  const sceneOf = (room, id) => { const sc = room.state.scenes[id]; if (!sc) throw new Error('Cena não encontrada'); return sc; };
  const control = (client, room, tok) => {
    if (!tok || tok.kind !== 'token') throw new Error('Escolha um personagem');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este personagem');
  };
  const near = (a, b, r = REACH) => Math.hypot(a[0] - b[0], a[2] - b[2]) <= r;

  /** Frutas da árvore agora: { max, left, ripe }. Mesma conta do cliente (treeFruitState). */
  function fruitState(sc, tree, now) {
    const fruit = fruitOf(tree);
    const p = tree.params || {};
    const life = lifeOf(tree);
    if (!fruit || !FRUITS[fruit] || life >= 4 || growthOf(p, now) < 0.85) return { max: 0, left: 0, ripe: 0 };
    const own = p.season && SEASON[p.season] !== undefined ? SEASON[p.season] : null;
    const s = typeof sc.nature?.season === 'number' ? sc.nature.season : (own ?? 1.2);
    const f = fruitFactors(s);
    const ev = EVERGREEN.has(fruit);
    const amount = ev ? 1 : life === 1 ? 0 : life === 3 ? 0.4 : life === 2 ? 1 : f.fruit;
    const ripe = ev || life === 2 || life === 3 ? 1 : f.ripe;
    const pts = speciesOf(tree) === 'palm' ? 6 : speciesOf(tree) === 'pine' ? 8 : 16;
    const max = amount <= 0.02 ? 0 : Math.round(pts * Math.min(1, amount * 1.4));
    const regrow = Math.max(0, Number(sc.nature?.fruitRegrow ?? 5)) * 60000;
    const h = tree.nature?.harvest;
    let left = max;
    if (h && h.taken > 0) {
      const back = regrow > 0 ? Math.floor(Math.max(0, now - (h.at || 0)) / regrow) : 0;
      left = Math.max(0, Math.min(max, max - Math.max(0, h.taken - back)));
    }
    return { max, left, ripe };
  }

  /** Coloca o item no inventário do token (pacote I) ou, sem ele, no token / na ficha. */
  function give(client, room, sceneId, tok, item) {
    if (api.inventory?.add) {
      const r = api.inventory.add(room, sceneId, tok.id, item);
      if (r && r.left > 0 && !r.placed) throw new Error('Inventário cheio');
      return 'inventory';
    }
    if (tok.inventory || !tok.actorId || !room.state.actors[tok.actorId]) {
      const inv = tok.inventory && typeof tok.inventory === 'object' ? clone(tok.inventory) : { slots: 12, items: [] };
      inv.items = Array.isArray(inv.items) ? inv.items : [];
      const same = inv.items.find(i => i.kind === item.kind && i.name === item.name);
      if (same) same.qty = (same.qty || 1) + (item.qty || 1);
      else {
        if (inv.items.length >= (inv.slots || 12)) throw new Error('Inventário cheio');
        inv.items.push({ id: newId('it'), ...item });
      }
      applyEntityChanges(client, room, sceneId, tok, { inventory: inv });
      return 'token';
    }
    // ficha (formato da V3: actor.data.inventario)
    const actor = room.state.actors[tok.actorId];
    const before = clone(actor);
    actor.data ||= {};
    const arr = Array.isArray(actor.data.inventario) ? actor.data.inventario : (actor.data.inventario = []);
    const same = arr.find(i => i.name === item.name);
    if (same) same.qtd = (same.qtd || 1) + (item.qty || 1);
    else arr.push({ id: newId('it'), name: item.name, icon: item.icon, qtd: item.qty || 1, peso: item.weight ?? 0, vttKind: item.kind, vttData: item.data });
    scheduleSave(room);
    sendActorChange(room, before, actor, { 'data.inventario': arr });
    return 'sheet';
  }

  /** Tem semente no inventário (token, pacote I ou ficha)? */
  function hasSeed(room, sceneId, tok) {
    const isSeed = i => i && (i.kind === 'seed' || i.vttKind === 'seed' || /semente|seed|muda\b|bolota|pinhão/i.test(i.name || ''));
    try { if (api.inventory?.has && api.inventory.has(room, sceneId, tok.id, isSeed)) return true; } catch { }
    if ((tok.inventory?.items || []).some(isSeed)) return true;
    const a = tok.actorId && room.state.actors[tok.actorId];
    return !!(a && Array.isArray(a.data?.inventario) && a.data.inventario.some(isSeed));
  }
  const isSeedItem = i => i && (i.kind === 'seed' || i.vttKind === 'seed' || /semente|seed|muda\b|bolota|pinhão/i.test(i.name || ''));

  /** Gasta 1 semente (de preferência a escolhida) do inventário do token ou da ficha. */
  function consumeSeed(client, room, sceneId, tok, itemId) {
    const pick = i => isSeedItem(i) && (!itemId || i.id === itemId);
    if (api.inventory?.remove) {
      try { if (api.inventory.remove(room, sceneId, tok.id, pick, 1) || api.inventory.remove(room, sceneId, tok.id, isSeedItem, 1)) return true; } catch { }
    }
    if (Array.isArray(tok.inventory?.items)) {
      const inv = clone(tok.inventory);
      const it = inv.items.find(pick) || inv.items.find(isSeedItem);
      if (it) {
        if ((it.qty || 1) > 1) it.qty -= 1; else inv.items.splice(inv.items.indexOf(it), 1);
        applyEntityChanges(client, room, sceneId, tok, { inventory: inv });
        return true;
      }
    }
    const actor = tok.actorId && room.state.actors[tok.actorId];
    const arr = actor?.data?.inventario;
    if (Array.isArray(arr)) {
      const it = arr.find(pick) || arr.find(isSeedItem);
      if (it) {
        const before = clone(actor);
        if ((it.qtd || 1) > 1) it.qtd -= 1; else arr.splice(arr.indexOf(it), 1);
        scheduleSave(room);
        sendActorChange(room, before, actor, { 'data.inventario': arr });
        return true;
      }
    }
    return false;
  }

  const fruitItem = (fruit, species) => ({ kind: 'fruit', name: FRUITS[fruit][0], icon: FRUITS[fruit][1], qty: 1, weight: fruit === 'coconut' ? 1.2 : fruit === 'cherry' ? 0.02 : 0.2, data: { fruit, plant: { species, fruit } } });
  const seedItem = (fruit, species, qty = 1) => ({ kind: 'seed', name: fruit ? 'Semente de ' + FRUITS[fruit][0].toLowerCase() : SPECIES_SEED[species] || 'Semente', icon: '🌱', qty, weight: 0.01, data: { plant: { species, fruit: fruit || '' } } });

  handlers['nature.tree'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tree = sc.entities[msg.treeId];
    if (!isTree(tree) || (!isGM(client) && tree.hidden)) throw new Error('Árvore não encontrada');
    const tok = sc.entities[msg.tokenId];
    control(client, room, tok);
    if (!isGM(client) && !near(tok.position, tree.position)) throw new Error('Chegue mais perto da árvore');
    const now = Date.now();
    const fruit = fruitOf(tree), species = speciesOf(tree);
    const action = msg.action;
    const st = fruitState(sc, tree, now);
    const takeFruit = () => {
      if (!fruit) throw new Error('Esta árvore não dá frutas');
      if (st.left <= 0) throw new Error(st.max ? 'Não sobrou fruta nesta árvore (elas voltam com o tempo)' : 'Não é época de frutas nesta árvore');
      if (st.ripe < 0.6) throw new Error('As frutas ainda estão verdes');
      applyEntityChanges(client, room, msg.sceneId, tree, { 'nature.harvest': { taken: st.max - st.left + 1, at: now } });
    };
    if (action === 'harvest') {
      takeFruit();
      const where = give(client, room, msg.sceneId, tok, fruitItem(fruit, species));
      return { ok: true, item: FRUITS[fruit][0], icon: FRUITS[fruit][1], left: st.left - 1, where };
    }
    if (action === 'eat') {
      takeFruit();
      applyEntityChanges(client, room, msg.sceneId, tok, { anim: { name: 'eat', t: now } });
      postSystem(room, `${FRUITS[fruit][1]} ${tok.name || 'Alguém'} comeu ${article(FRUITS[fruit][0])} direto do pé.`, client.user.id);
      return { ok: true, item: FRUITS[fruit][0], icon: FRUITS[fruit][1], left: st.left - 1 };
    }
    if (action === 'seed') {
      if (lifeOf(tree) >= 5) throw new Error('A árvore está morta: não dá sementes');
      let qty = 1;
      if (fruit) { takeFruit(); qty = 1 + Math.floor(Math.random() * 3); }   // abre uma fruta: 1 a 3 sementes
      const where = give(client, room, msg.sceneId, tok, seedItem(fruit, species, qty));
      return { ok: true, item: seedItem(fruit, species).name, icon: '🌱', qty, where };
    }
    throw new Error('Ação desconhecida');
  };

  // V5 (55): sacudir/bater na árvore derruba frutas MADURAS (1 a 3 por vez; contam como colhidas e voltam com o
  // tempo, como a colheita). Cada fruta vira um objeto no chão (prop 'fruit:drop' com a fruta no inventário
  // "largado") que qualquer um pega (E / duplo clique / "Guardar na mochila"). As flores (pétalas) são efeito local.
  //   nature.shake { sceneId, treeId, tokenId? }  (jogador: token seu a até 3,5 m; mestre: livre)
  const SYS = { user: { id: 'sistema', name: 'Sistema', role: 'gm' }, cid: 'server' };
  const shakeAt = new Map();
  const MAX_LYING = 8; // frutas caídas desta árvore no chão ao mesmo tempo
  handlers['nature.shake'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const tree = sc.entities[msg.treeId];
    if (!isTree(tree) || (!isGM(client) && tree.hidden)) throw new Error('Árvore não encontrada');
    const tok = msg.tokenId ? sc.entities[msg.tokenId] : null;
    if (!isGM(client) || tok) {
      control(client, room, tok);
      if (!isGM(client) && !near(tok.position, tree.position)) throw new Error('Chegue mais perto da árvore');
    }
    const now = Date.now(), key = room.state.id + '|' + tree.id;
    if (now - (shakeAt.get(key) || 0) < 1500) return { fell: 0, busy: true };
    shakeAt.set(key, now);
    if (shakeAt.size > 2000) shakeAt.clear();
    const fruit = fruitOf(tree), species = speciesOf(tree);
    const st = fruitState(sc, tree, now);
    if (!fruit || !FRUITS[fruit] || st.left <= 0) return { fell: 0, fruit: fruit || null, reason: fruit ? 'empty' : 'nofruit' };
    if (st.ripe < 0.6) return { fell: 0, fruit, reason: 'green' };
    const lying = Object.values(sc.entities).filter(e => e.primitive === 'fruit:drop' && e.params?.tree === tree.id).length;
    const n = Math.max(0, Math.min(st.left, MAX_LYING - lying, 1 + Math.floor(Math.random() * (fruit === 'coconut' ? 2 : 3))));
    if (!n) return { fell: 0, fruit, reason: 'full' };
    applyEntityChanges(client, room, msg.sceneId, tree, { 'nature.harvest': { taken: st.max - st.left + n, at: now } });
    const s = Array.isArray(tree.scale) ? Math.max(tree.scale[0] || 1, tree.scale[1] || 1) : 1;
    const H = Math.max(2, Math.min(14, Number(tree.params?.height) || 6)) * s;
    const R = speciesOf(tree) === 'palm' ? H * 0.22 : H * 0.3;
    const [tx, ty, tz] = tree.position;
    const ents = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = 0.45 + Math.random() * R;
      const it = { id: newId('it'), ...fruitItem(fruit, species) };
      ents.push({
        kind: 'prop', name: `${FRUITS[fruit][1]} ${FRUITS[fruit][0]} (caída)`, primitive: 'fruit:drop',
        params: { fruit, tree: tree.id, t0: now + i * 140, fromY: Math.round(H * 0.62 * 100) / 100 },
        position: [Math.round((tx + Math.cos(a) * r) * 100) / 100, ty, Math.round((tz + Math.sin(a) * r) * 100) / 100], rotation: [0, Math.round(Math.random() * 628) / 100, 0], scale: [1, 1, 1],
        collider: 'none', castShadow: true, inventory: { slots: 2, items: [it], dropped: true },
      });
    }
    handlers['entity.create'](SYS, room, { sceneId: msg.sceneId, entities: ents });
    return { fell: n, fruit, item: FRUITS[fruit][0], icon: FRUITS[fruit][1] };
  };

  handlers['nature.plant'] = (client, room, msg) => {
    const sc = sceneOf(room, msg.sceneId);
    const gm = isGM(client);
    const tok = msg.tokenId ? sc.entities[msg.tokenId] : null;
    if (!gm) {
      control(client, room, tok);
      if (!hasSeed(room, msg.sceneId, tok)) throw new Error('Você não tem sementes');
    }
    const pos = Array.isArray(msg.position) && msg.position.length === 3 && msg.position.every(n => Number.isFinite(Number(n))) ? msg.position.map(Number) : null;
    if (!pos) throw new Error('Posição inválida');
    if (!gm && !near(tok.position, pos, 3)) throw new Error('Plante mais perto do personagem');
    // pelo menu do chão o servidor gasta a semente; pelo inventário do pacote I quem remove é o I
    if (msg.consume && tok && !consumeSeed(client, room, msg.sceneId, tok, msg.itemId)) throw new Error('Você não tem sementes');
    // planta: { species, fruit, leafColor, blossomColor, height } ou um id ('apple', 'oak'…)
    let pl = msg.plant;
    if (typeof pl === 'string') pl = FRUITS[pl] ? { fruit: pl } : SPECIES.includes(pl) ? { species: pl } : {};
    pl = pl && typeof pl === 'object' ? pl : {};
    const fruit = FRUITS[pl.fruit] ? pl.fruit : '';
    const species = SPECIES.includes(pl.species) && pl.species !== 'dead' ? pl.species : fruit === 'coconut' ? 'palm' : fruit === 'cherry' ? 'sakura' : fruit === 'pinecone' ? 'pine' : 'oak';
    const minutes = Math.max(0, Math.min(10080, Number(msg.minutes ?? sc.nature?.growMinutes ?? 20)));
    const height = Math.max(2, Math.min(14, Number(pl.height) || (species === 'pine' ? 8 : fruit ? 5 : 6)));
    const color = c => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? c : '');
    const name = fruit ? `Árvore de ${FRUITS[fruit][0].toLowerCase()} (plantada)` : 'Árvore (plantada)';
    const raw = {
      kind: 'prop', name, primitive: 'tree', collider: 'markers', surface: 'grass',
      position: [pos[0], pos[1], pos[2]], rotation: [0, Math.random() * 6.283, 0], noCompanions: true,
      params: { species, fruit, leafColor: color(pl.leafColor), blossomColor: color(pl.blossomColor) || (typeof pl.blossomColor === 'string' && /^[a-z]+$/.test(pl.blossomColor) ? pl.blossomColor : ''), height, seed: 1 + Math.floor(Math.random() * 99999), wind: 0.6, life: 'auto', planted: { at: Date.now(), minutes } },
      ownerIds: gm ? [] : [client.user.id],
    };
    const e = createEntity('prop', raw);
    e.id = newId('e');
    sc.entities[e.id] = e;
    scheduleSave(room);
    broadcast(room, null, c => ((isGM(c) || msg.sceneId === room.state.activeSceneId) && canSeeEntity(c, e) ? { t: 'entity.created', sceneId: msg.sceneId, entity: e, by: client.user.id } : null));
    if (tok) applyEntityChanges(client, room, msg.sceneId, tok, { anim: { name: 'crouch', t: Date.now() } });
    return { ok: true, id: e.id, minutes };
  };
}
