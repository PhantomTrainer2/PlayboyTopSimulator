// Pacote I — Itens (servidor): efeitos de uso por tipo (api.itemHooks), lanterna e óculos de visão noturna
// (token.gear), bebida e embriaguez (token.drunk), poções (efeitos com duração na ficha/condições),
// cozinha com livro de receitas e o relógio do servidor (bateria, embriaguez, efeitos por tempo).
//   gear.set   { sceneId, tokenId, slot:'flashlight'|'nvg', changes:{ on?, mount?, color?, range?, durability?, life?, angle? } }
//   cook.make  { sceneId, tokenId, stationId?, items:[{ id, qty }] } · cook.recipes · cook.save/delete/reset (mestre)
// Ajustes do mestre em room.settings.items: { flashlightLife, nvgLife, range, drunkDecay, showRecipes }.
import { invOf, normItem, chargeNow, tagsOf, norm } from '../../public/js/inventory/model.js';
import { DEFAULT_RECIPES, cook, isCookStation, isLit, UNLIT_MSG, stars } from '../../public/js/items/recipes.js';
import { defaultVolume } from '../../public/js/items/catalog.js';
import { DECAL } from '../../public/js/destruction/rules.js';
import { allLiveRooms, BUILTIN_SYSTEMS } from '../rooms.js';

const MOUNTS = ['hand_l', 'hand_r', 'head', 'chest', 'weapon'];
const MOUNT_ANIM = { hand_l: 'grab', hand_r: 'grab', head: 'wave', chest: 'hold', weapon: 'shoot' };
const clamp = (v, a, b, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };
const r3 = n => Math.round(n * 1000) / 1000;
const HEX = /^#[0-9a-f]{6}$/i;

/** Rola "2d4+2", "1d6-1", "3" ou número. */
export function rollFormula(f) {
  if (typeof f === 'number') return f;
  const s = String(f || '').replace(/\s+/g, '');
  if (!s) return 0;
  let total = 0;
  const re = /([+-]?)(\d*)d(\d+)|([+-]?)(\d+(?:\.\d+)?)/gi;
  let m;
  while ((m = re.exec(s))) {
    if (m[3]) {
      const n = Math.min(50, Number(m[2] || 1)), sides = Math.min(1000, Number(m[3]));
      let sub = 0;
      for (let i = 0; i < n; i++) sub += 1 + Math.floor(Math.random() * sides);
      total += m[1] === '-' ? -sub : sub;
    } else if (m[5]) total += (m[4] === '-' ? -1 : 1) * Number(m[5]);
  }
  return Math.round(total);
}

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, sendActorChange, scheduleSave, newId, clone, broadcast, postSystem } = api;
  const hooks = (api.itemHooks ||= {});
  const I = () => api.inventory;
  const cfg = room => ({ flashlightLife: 60, nvgLife: 90, range: 14, drunkDecay: 1, showRecipes: false, ...(room.state.settings?.items || {}) });
  const SYS = { user: { id: null, name: 'Sistema' }, cid: 'server' };
  const sysOf = (room, a) => room.state.systems?.[a?.systemId] || BUILTIN_SYSTEMS[a?.systemId] || BUILTIN_SYSTEMS[room.state.settings?.defaultSystem] || null;

  function emote(room, client, tok, text) {
    const out = { id: newId('m'), ts: Date.now(), userId: client?.user?.id || null, type: 'emote', text: String(text).slice(0, 500), speaker: { name: tok?.name || 'Alguém', tokenId: tok?.id, actorId: tok?.actorId || null }, rollMode: 'public' };
    room.state.chat.push(out);
    if (room.state.chat.length > 500) room.state.chat.splice(0, room.state.chat.length - 500);
    broadcast(room, { t: 'chat.message', message: out });
  }
  const fx = (room, sceneId, data) => broadcast(room, { t: 'fx', sceneId, fx: data, by: null });
  const sceneIdOf = (room, e) => Object.keys(room.state.scenes).find(k => room.state.scenes[k].entities?.[e.id] === e) || room.state.activeSceneId;

  // ---------------------------------------------------------------- vida (cura/dano) da ficha ou do token
  function changeHp(client, room, sceneId, tok, delta) {
    const a = tok?.actorId ? room.state.actors[tok.actorId] : null;
    if (a) {
      const res = sysOf(room, a)?.damageResource || 'pv';
      const r = a.data?.[res];
      if (r && typeof r === 'object') {
        const cur = Number(r.value) || 0;
        let next = cur + delta;
        if (delta > 0 && Number.isFinite(Number(r.max))) next = Math.min(Number(r.max), next);
        if (next === cur) return 0;
        const before = clone(a);
        r.value = next;
        scheduleSave(room);
        sendActorChange(room, before, a, { [`data.${res}.value`]: next });
        return next - cur;
      }
      if (typeof r === 'number') {
        const before = clone(a);
        a.data[res] = r + delta;
        scheduleSave(room);
        sendActorChange(room, before, a, { [`data.${res}`]: a.data[res] });
        return delta;
      }
    }
    if (!tok) return 0;
    const hp = tok.stats?.hp || { value: 10, max: 10 };
    const v = Math.max(-99, Math.min(hp.max ?? 9999, (hp.value ?? 10) + delta));
    applyEntityChanges(client || SYS, room, sceneId, tok, { 'stats.hp': { value: v, max: hp.max ?? 10 } });
    return v - (hp.value ?? 10);
  }

  // ---------------------------------------------------------------- efeitos com duração
  const slug = s => norm(s).replace(/[^a-z0-9]+/g, '-').slice(0, 30) || 'efeito';
  function effectsOf(room, tok) {
    const a = tok?.actorId ? room.state.actors[tok.actorId] : null;
    return a ? { owner: a, list: a.effects || [], actor: true } : { owner: tok, list: tok?.effects || [], actor: false };
  }
  function writeEffects(client, room, sceneId, tok, holder, list) {
    if (holder.actor) {
      const before = clone(holder.owner);
      holder.owner.effects = list;
      scheduleSave(room);
      sendActorChange(room, before, holder.owner, { effects: list });
    } else applyEntityChanges(client || SYS, room, sceneId, tok, { effects: list });
    syncItemFx(client, room, sceneId, tok, list);
  }
  /** Resumo para o visual (partículas coloridas enquanto o efeito dura). */
  function syncItemFx(client, room, sceneId, tok, list) {
    if (!tok) return;
    const now = Date.now();
    const fxl = (list || []).filter(f => f.source === 'item' && f.expiresAt > now).map(f => ({ color: f.color || '#ffffff', until: f.expiresAt, kind: f.kind }));
    const cur = JSON.stringify(tok.itemFx || null), next = fxl.length ? fxl : null;
    if (JSON.stringify(next) !== cur) applyEntityChanges(client || SYS, room, sceneId, tok, { itemFx: next });
  }

  /** Aplica uma lista de efeitos (de poção/comida/bebida) no token. Retorna textos para o chat. */
  function applyEffects(ctx, effects, srcName) {
    const { room, sceneId, client } = ctx;
    const tok = ctx.token;
    const texts = [];
    if (!tok) return texts;
    const now = Date.now();
    for (const ef of (Array.isArray(effects) ? effects : [effects]).filter(x => x && typeof x === 'object')) {
      const type = String(ef.type || 'buff');
      const color = HEX.test(ef.color || '') ? ef.color : '#7cf2a0';
      if (type === 'heal' || type === 'damage') {
        const n = Math.max(0, rollFormula(ef.amount ?? 1));
        const d = changeHp(client, room, sceneId, tok, type === 'heal' ? n : -n);
        texts.push(type === 'heal' ? `💚 +${d > 0 ? d : n} PV` : `💥 -${n} PV`);
        fx(room, sceneId, { type: 'item.fx', id: tok.id, color, kind: type });
        continue;
      }
      if (type === 'sober') {
        if (tok.drunk) setDrunk(client, room, sceneId, tok, 0);
        texts.push('🧊 sóbrio(a) de novo');
        fx(room, sceneId, { type: 'item.fx', id: tok.id, color, kind: type });
        continue;
      }
      if (type === 'drunk') {
        setDrunk(client, room, sceneId, tok, (tok.drunk || 0) + clamp(ef.amount, 0, 1, 0.3));
        continue;
      }
      const holder = effectsOf(room, tok);
      let list = (holder.list || []).slice();
      if (type === 'cure') {
        const bad = f => (f.source === 'item' && ['poison', 'debuff'].includes(f.kind)) || ['envenenado', 'enjoado', 'enjoo', 'sangrando'].includes(f.conditionId);
        const n = list.filter(bad).length;
        list = list.filter(f => !bad(f));
        writeEffects(client, room, sceneId, tok, holder, list);
        texts.push(n ? `🩹 curou ${n} efeito(s)` : '🩹 nada para curar');
        fx(room, sceneId, { type: 'item.fx', id: tok.id, color, kind: type });
        continue;
      }
      // efeito com duração (buff, debuff, veneno, regeneração, visão)
      const sys = holder.actor ? sysOf(room, holder.owner) : sysOf(room, null);
      const cond = ef.condition && (sys?.conditions || []).find(c => c.id === ef.condition);
      const conditionId = cond ? cond.id : 'item-' + slug(ef.label || srcName || type);
      const duration = clamp(ef.duration, 1, 86400, type === 'poison' ? 30 : 120);
      const entry = {
        id: newId('fx'), conditionId, label: String(ef.label || cond?.label || srcName || 'Efeito').slice(0, 40), icon: String(ef.icon || cond?.icon || (type === 'poison' ? '☠️' : type === 'debuff' ? '⬇️' : type === 'regen' ? '💗' : type === 'vision' ? '👁️' : '⬆️')).slice(0, 8),
        color, rounds: null, source: 'item', kind: type, expiresAt: now + duration * 1000,
      };
      if (ef.changes && typeof ef.changes === 'object') entry.changes = ef.changes;
      if (type === 'poison' || type === 'regen') { entry.every = clamp(ef.every, 1, 600, 6); entry.amount = ef.amount ?? 1; entry.nextTick = now + entry.every * 1000; }
      if (type === 'vision') {
        const prev = Number(tok.vision?.darkRange) || 0;
        const range = clamp(ef.range, 1, 60, 18);
        const old = list.find(f => f.conditionId === conditionId);
        entry.restoreDark = old ? old.restoreDark : prev;
        if (range > prev) applyEntityChanges(client, room, sceneId, tok, { 'vision.darkRange': range });
      }
      list = list.filter(f => f.conditionId !== conditionId);
      list.push(entry);
      writeEffects(client, room, sceneId, tok, holder, list);
      texts.push(`${entry.icon} ${entry.label} (${duration >= 60 ? Math.round(duration / 60) + ' min' : duration + ' s'})`);
      fx(room, sceneId, { type: 'item.fx', id: tok.id, color, kind: type });
    }
    return texts;
  }

  // ---------------------------------------------------------------- comer / beber / poções
  const DRUNK_STAGES = [[0.25, 'está alegrinho(a) 🙂'], [0.5, 'está bêbado(a) 🥴'], [0.75, 'está muito bêbado(a) 😵‍💫'], [0.95, 'está caindo de bêbado(a)! 🫠']];
  function drink(ctx, it) {
    const tok = ctx.token;
    const abv = clamp(it.data?.alcohol, 0, 1, 0);
    if (!tok || abv <= 0) return null;
    const vol = clamp(it.data?.volume, 5, 3000, defaultVolume(it.name));
    const std = (vol * abv) / 17.5; // doses padrão
    const res = clamp(tok.alcoholResistance, 1, 10, 5);
    const gain = std * 0.13 * (1.5 - res * 0.1) * (ctx.args?.resisted ? 0.5 : 1);
    const prev = tok.drunk || 0;
    const next = setDrunk(ctx.client, ctx.room, ctx.sceneId, tok, prev + gain, { quiet: true });
    drunkSince.set(tok.id, Date.now());
    const stage = DRUNK_STAGES.filter(([v]) => prev < v && next >= v).pop();
    if (stage) emote(ctx.room, ctx.client, tok, stage[1]);
    return next;
  }

  // ---------------------------------------------------------------- embriaguez (V5): só o mestre e o servidor mudam
  // `drunk` saiu das chaves que o dono do token altera (handlers.js). Caído (≥ 0,95): animação 'drunk_fall' presa até
  // ficar abaixo do limiar; o servidor recusa mover/virar/arrastar o token caído (server/mods/actions.js).
  const DRUNK_DOWN = 0.95;
  /** Grava a embriaguez (0..1) e cuida do tombo/levantar. Retorna o valor novo. */
  function setDrunk(client, room, sceneId, tok, value, { quiet = false } = {}) {
    const prev = Number(tok.drunk) || 0;
    const v = Math.max(0, Math.min(1, Number(value) || 0));
    const next = v < 0.01 ? 0 : Math.round(v * 100) / 100;
    if (next === prev) return next;
    const ch = { drunk: next };
    if (next >= DRUNK_DOWN && prev < DRUNK_DOWN) ch.anim = { name: 'drunk_fall', t: Date.now() };
    else if (next < DRUNK_DOWN && prev >= DRUNK_DOWN && tok.anim?.name === 'drunk_fall') ch.anim = null;
    applyEntityChanges(client || SYS, room, sceneId, tok, ch);
    if (!quiet && next >= DRUNK_DOWN && prev < DRUNK_DOWN) emote(room, client, tok, 'caiu de bêbado(a)! 🫠');
    if (next < DRUNK_DOWN && prev >= DRUNK_DOWN) emote(room, client, tok, 'consegue se levantar, cambaleando. 🥴');
    return next;
  }
  // comer/beber água/doce: quanto baixa (pedido 23 da V5)
  const SOBER = { meal: 0.18, food: 0.1, sweet: 0.14, water: 0.08 };
  /** Baixa a embriaguez por ter comido/bebido algo (kind: 'meal' | 'food' | 'sweet' | 'water'). */
  function soberFrom(client, room, sceneId, tok, kind = 'food') {
    if (!tok || !(tok.drunk > 0)) return tok?.drunk || 0;
    const next = setDrunk(client, room, sceneId, tok, tok.drunk - (SOBER[kind] ?? 0.1));
    drunkSince.set(tok.id, Date.now());
    return next;
  }
  const isSweet = it => tagsOf(it).includes('doce') || /doce|candy|chocolate|bala|pirulito|bolo|cake|cookie|biscoit|sorvete|ice ?cream|pudim|brigadeiro|a[cç][uú]car|sugar|mel|honey|torta|pie|donut|rosquinha|caramelo|mousse|geleia|cupcake|waffle|panqueca|churros|dango|mochi/i.test(it?.name || '');

  // mestre: barra de embriaguez e resistência ao álcool (menu do token)
  handlers['items.drunk'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre controla a embriaguez');
    const sc = room.state.scenes[msg.sceneId];
    const ids = (Array.isArray(msg.tokenIds) ? msg.tokenIds : [msg.tokenId]).filter(id => typeof id === 'string').slice(0, 60);
    const out = {};
    for (const id of ids) {
      const tok = sc?.entities[id];
      if (!tok || tok.kind !== 'token') continue;
      if (msg.resistance != null) applyEntityChanges(client, room, msg.sceneId, tok, { alcoholResistance: Math.round(clamp(msg.resistance, 1, 10, 5)) });
      if (msg.value != null) { out[id] = setDrunk(client, room, msg.sceneId, tok, msg.value, { quiet: !!msg.quiet }); drunkSince.set(tok.id, Date.now()); }
    }
    return { ok: true, drunk: out };
  };

  function consumeHook(verb, anim) {
    return ctx => {
      const it = ctx.item;
      if (!ctx.token) throw new Error('Escolha um personagem para consumir');
      ctx.consume(1);
      const texts = [];
      const heal = it.data?.heal;
      if (heal != null && heal !== 0 && heal !== '0') {
        const n = Math.max(0, rollFormula(heal));
        if (n) { const d = changeHp(ctx.client, ctx.room, ctx.sceneId, ctx.token, n); texts.push(`💚 +${d > 0 ? d : n} PV`); }
      }
      let drunk = null;
      if (it.kind === 'drink') drunk = drink(ctx, it);
      // V5 (23): comida, água/suco e doce baixam a embriaguez (bebida alcoólica e poção não)
      if (ctx.token?.drunk > 0 && it.kind !== 'potion' && !(it.kind === 'drink' && clamp(it.data?.alcohol, 0, 1, 0) > 0)) {
        const k = isSweet(it) ? 'sweet' : it.kind === 'drink' ? 'water' : (Number(it.data?.bites) || 0) > 2 || /refei|banquete|feast|prato|assado|ensopado|sopa|stew|meal/i.test(it.name || '') ? 'meal' : 'food';
        drunk = soberFrom(ctx.client, ctx.room, ctx.sceneId, ctx.token, k);
        if (drunk < 0.95) texts.push(`🍞 menos bêbado(a) (${Math.round(drunk * 100)}%)`);
      }
      if (it.data?.effect || it.data?.effects) texts.push(...applyEffects(ctx, it.data.effects || it.data.effect, it.name));
      // cru: carne/peixe sem cozinhar pode dar enjoo
      if (it.kind === 'ingredient' && it.data?.raw && Math.random() < 0.4) texts.push(...applyEffects(ctx, { type: 'poison', amount: 1, every: 5, duration: 15, label: 'Enjoado', icon: '🤢', color: '#8fbf3f', condition: 'enjoado' }, it.name));
      const pctTxt = it.kind === 'drink' && it.data?.alcohol ? ` (${Math.round(it.data.alcohol * 100)}%)` : '';
      emote(ctx.room, ctx.client, ctx.token, `${verb} ${it.icon || ''} ${it.name}${pctTxt}.${texts.length ? ' ' + texts.join(' · ') : ''}`);
      return { ok: true, anim, drunk, texts };
    };
  }
  hooks.food = consumeHook('🍽️ comeu', 'eat');
  hooks.fruit = consumeHook('🍽️ comeu', 'eat');
  hooks.drink = consumeHook('🥤 bebeu', 'drink');
  hooks.potion = consumeHook('🧪 bebeu', 'drink');
  const eatRaw = consumeHook('😬 comeu cru:', 'eat');
  hooks.ingredient = ctx => {
    const tags = tagsOf(ctx.item);
    if (ctx.item.data?.edible === false || tags.includes('nao_comestivel') || tags.includes('nojento') && !ctx.args?.force) throw new Error('Isso não se come assim — cozinhe numa fogueira, fogão ou panela (🍳).');
    const raw = !ctx.item.data?.edible && (tags.includes('carne') || tags.includes('peixe') || tags.includes('ovo'));
    ctx.item = { ...ctx.item, data: { heal: ctx.item.data?.heal ?? 1, ...(ctx.item.data || {}), raw } };
    return eatRaw(ctx);
  };

  // ---------------------------------------------------------------- lanterna e óculos de visão noturna
  function writeBackDevice(room, sceneId, tok, slot) {
    const g = tok.gear?.[slot];
    if (!g?.itemId) return;
    const items = (invOf(tok)?.items || []).map(x => ({ ...x }));
    const it = items.find(x => x.id === g.itemId);
    if (!it) return;
    it.data = { ...(it.data || {}), battery: r3(chargeNow(g)) };
    if (slot === 'flashlight') Object.assign(it.data, { color: g.color, durability: g.durability, range: g.range, mount: g.mount });
    I().commit(room, sceneId, tok.id, items);
  }

  /** Mudanças no equipamento (validação compartilhada por gear.set e pelo uso do item). */
  function gearChanges(client, room, tok, slot, changes) {
    const g = tok.gear?.[slot];
    if (!g) throw new Error(slot === 'nvg' ? 'Nenhum óculos de visão noturna equipado' : 'Nenhuma lanterna equipada');
    const gm = isGM(client);
    const now = Date.now();
    const next = { ...g };
    const ch = {};
    if ('on' in changes && !!changes.on !== !!g.on) {
      if (changes.on) {
        if (chargeNow(g, now) <= 0.001) throw new Error('Sem bateria — coloque uma pilha 🔋');
        next.on = true; next.onAt = now; next.battery = r3(chargeNow(g, now));
        if (slot === 'nvg') {
          const prev = Number(tok.vision?.darkRange) || 0;
          next.restore = { 'vision.darkRange': prev };
          ch['vision.darkRange'] = Math.max(prev, 22);
        }
      } else {
        next.battery = r3(chargeNow(g, now)); next.on = false; next.onAt = null;
        if (g.restore) Object.assign(ch, g.restore);
        next.restore = null;
      }
    }
    if (slot === 'flashlight') {
      if (changes.mount && MOUNTS.includes(changes.mount) && changes.mount !== g.mount) { next.mount = changes.mount; ch.anim = { name: MOUNT_ANIM[changes.mount] || 'grab', t: now }; }
      if (changes.color && HEX.test(changes.color)) next.color = changes.color;
      if (gm) {
        if (changes.range != null) next.range = clamp(changes.range, 2, 60, g.range);
        if (changes.durability != null) next.durability = Math.round(clamp(changes.durability, 1, 10, g.durability));
        if (changes.angle != null) next.angle = clamp(changes.angle, 0.15, 1.2, g.angle);
      }
    }
    if (gm && changes.life != null) {
      // muda a duração preservando a carga atual
      const cur = chargeNow(g, now);
      next.life = clamp(changes.life, 0.5, 1440, g.life);
      next.battery = r3(cur); if (next.on) next.onAt = now;
    }
    if (gm && changes.battery != null) { next.battery = clamp(changes.battery, 0, 1, g.battery); if (next.on) next.onAt = now; }
    ch['gear.' + slot] = next;
    return ch;
  }

  handlers['gear.set'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    const tok = sc?.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este token');
    const slot = msg.slot === 'nvg' ? 'nvg' : 'flashlight';
    const ch = gearChanges(client, room, tok, slot, msg.changes || {});
    applyEntityChanges(client, room, msg.sceneId, tok, ch);
    if ('on' in (msg.changes || {})) fx(room, msg.sceneId, { type: 'item.click', id: tok.id, slot, on: !!ch['gear.' + slot].on });
    return { ok: true, gear: ch['gear.' + slot] };
  };

  function deviceHook(slot) {
    return ctx => {
      const { room, sceneId, client, item } = ctx;
      const tok = ctx.token;
      if (!tok || ctx.entity?.id !== tok.id) throw new Error('Coloque o item na mochila do personagem para usar');
      const equipped = tok.gear?.[slot]?.itemId === item.id;
      const action = ctx.args.action || (equipped ? 'toggle' : 'equip');
      const c = cfg(room);
      if (action === 'equip') {
        if (equipped) return { ok: true };
        if (tok.gear?.[slot]) { writeBackDevice(room, sceneId, tok, slot); const off = gearChanges(client, room, tok, slot, { on: false }); delete off['gear.' + slot]; if (Object.keys(off).length) applyEntityChanges(client, room, sceneId, tok, off); }
        const d = item.data || {};
        const g = slot === 'flashlight'
          ? { itemId: item.id, on: false, onAt: null, mount: MOUNTS.includes(ctx.args.mount) ? ctx.args.mount : (MOUNTS.includes(d.mount) ? d.mount : 'hand_r'), color: HEX.test(d.color || '') ? d.color : '#fff2d6', range: clamp(d.range, 2, 60, c.range), angle: clamp(d.angle, 0.15, 1.2, 0.45), battery: clamp(d.battery, 0, 1, 0), durability: Math.round(clamp(d.durability, 1, 10, 10)), life: clamp(d.life, 0.5, 1440, c.flashlightLife) }
          : { itemId: item.id, on: false, onAt: null, battery: clamp(d.battery, 0, 1, 0), life: clamp(d.life, 0.5, 1440, c.nvgLife) };
        const ch = { ['gear.' + slot]: g };
        if (slot === 'flashlight') ch.anim = { name: MOUNT_ANIM[g.mount] || 'grab', t: Date.now() };
        applyEntityChanges(client, room, sceneId, tok, ch);
        emote(room, client, tok, slot === 'flashlight' ? `🔦 pegou ${item.name}.` : `🥽 colocou ${item.name}.`);
        return { ok: true, equipped: true };
      }
      if (!equipped) throw new Error('Equipe primeiro');
      if (action === 'unequip') {
        writeBackDevice(room, sceneId, tok, slot);
        const g = tok.gear[slot];
        const ch = { ['gear.' + slot]: null };
        if (g.on && g.restore) Object.assign(ch, g.restore);
        applyEntityChanges(client, room, sceneId, tok, ch);
        return { ok: true, equipped: false };
      }
      const changes = action === 'toggle' ? { on: !tok.gear[slot].on } : action === 'on' ? { on: true } : action === 'off' ? { on: false } : { ...(ctx.args.changes || {}) };
      const ch = gearChanges(client, room, tok, slot, changes);
      applyEntityChanges(client, room, sceneId, tok, ch);
      if ('on' in changes) fx(room, sceneId, { type: 'item.click', id: tok.id, slot, on: !!ch['gear.' + slot].on });
      return { ok: true, gear: ch['gear.' + slot] };
    };
  }
  hooks.flashlight = deviceHook('flashlight');
  hooks.nvg = deviceHook('nvg');

  hooks.battery = ctx => {
    const { room, sceneId, client, item } = ctx;
    const tok = ctx.token;
    if (!tok || ctx.entity?.id !== tok.id) throw new Error('Coloque a pilha na mochila do personagem');
    const charge = clamp(item.data?.charge, 0, 1, 1);
    let old = 0, label;
    const slot = ['flashlight', 'nvg'].includes(ctx.args.slot) ? ctx.args.slot : (tok.gear?.flashlight ? 'flashlight' : tok.gear?.nvg ? 'nvg' : null);
    if (ctx.args.itemId && !(slot && tok.gear?.[slot]?.itemId === ctx.args.itemId)) {
      // aparelho guardado (não equipado)
      const items = (invOf(tok)?.items || []).map(x => ({ ...x }));
      const dev = items.find(x => x.id === ctx.args.itemId && ['flashlight', 'nvg'].includes(x.kind));
      if (!dev) throw new Error('Aparelho não encontrado');
      old = clamp(dev.data?.battery, 0, 1, 0);
      dev.data = { ...(dev.data || {}), battery: charge };
      label = dev.name;
      I().commit(room, sceneId, tok.id, items);
    } else {
      if (!slot || !tok.gear?.[slot]) throw new Error('Equipe uma lanterna ou óculos de visão noturna primeiro');
      const g = tok.gear[slot];
      old = chargeNow(g);
      applyEntityChanges(client, room, sceneId, tok, { ['gear.' + slot]: { ...g, battery: charge, onAt: g.on ? Date.now() : null } });
      label = slot === 'flashlight' ? 'lanterna' : 'óculos';
    }
    ctx.consume(1);
    let lost = false;
    if (old > 0.02) {
      try { ctx.giveBack({ kind: 'battery', name: 'Pilha usada', icon: '🪫', qty: 1, weight: item.weight, data: { charge: Math.round(old * 100) / 100 } }); }
      catch { lost = true; } // mochila cheia: a pilha velha vai fora
    }
    emote(room, client, tok, `🔋 trocou a pilha (${label})${lost ? ' — a pilha velha foi descartada (mochila cheia)' : ''}.`);
    return { ok: true, old: r3(old), charge };
  };

  // pente: carregar com munição do mesmo calibre
  hooks.magazine = ctx => {
    if (ctx.args.action !== 'fill') throw new Error('Use o pente pela arma (modo ação).');
    if (ctx.container.type !== 'entity') throw new Error('Inválido');
    const items = I().read(ctx.container).items.map(x => ({ ...x, data: { ...(x.data || {}) } }));
    const mag = items.find(x => x.id === ctx.item.id);
    const cal = mag.data.caliber;
    const cap = clamp(mag.data.capacity, 1, 500, 30);
    let need = cap - clamp(mag.data.rounds, 0, cap, 0);
    if (need <= 0) throw new Error('O pente já está cheio');
    if (mag.qty > 1) { mag.qty -= 1; const one = { ...mag, id: newId('it'), qty: 1, data: { ...mag.data } }; delete one.slot; items.push(one); return fillInto(ctx, items, one, cal, cap, need); }
    return fillInto(ctx, items, mag, cal, cap, need);
  };
  function fillInto(ctx, items, mag, cal, cap, need) {
    let got = 0;
    for (const box of items.filter(x => x.kind === 'ammo' && norm(x.data?.caliber) === norm(cal))) {
      const per = Math.max(1, Math.round(Number(box.data?.rounds) || 1));
      while (need > 0 && box.qty > 0) {
        if (per <= need) { box.qty -= 1; need -= per; got += per; }
        else { box.qty -= 1; got += need; const rest = per - need; need = 0; const part = { ...box, id: newId('it'), qty: 1, data: { ...box.data, rounds: rest } }; delete part.slot; items.push(part); }
      }
    }
    if (!got) throw new Error(`Sem munição ${cal} na mochila`);
    mag.data.rounds = clamp(mag.data.rounds, 0, cap, 0) + got;
    I().commit(ctx.room, ctx.sceneId, ctx.entity.id, items.filter(x => x.qty > 0));
    return { ok: true, loaded: got };
  }

  // ---------------------------------------------------------------- cozinha
  const recipesOf = room => (room.state.recipes ? Object.values(room.state.recipes) : DEFAULT_RECIPES);
  const known = (room, uid) => new Set(room.state.recipesKnown?.[uid] || []);
  function visibleRecipes(client, room) {
    const all = recipesOf(room);
    if (isGM(client) || cfg(room).showRecipes) return all;
    const k = known(room, client.user.id);
    return all.filter(r => k.has(r.id));
  }
  handlers['cook.recipes'] = (client, room) => ({ recipes: visibleRecipes(client, room), custom: !!room.state.recipes, showRecipes: !!cfg(room).showRecipes });
  const notifyRecipes = room => broadcast(room, { t: 'cook.changed' });
  function cleanRecipe(r) {
    const ing = (Array.isArray(r.ingredients) ? r.ingredients : []).slice(0, 8).map(q => {
      const o = { qty: Math.round(clamp(q.qty, 1, 5, 1)) };
      if (q.match) o.match = String(q.match).slice(0, 40);
      if (q.tag) o.tag = String(q.tag).slice(0, 30);
      return o;
    }).filter(q => q.match || q.tag);
    if (!ing.length) throw new Error('A receita precisa de ao menos um ingrediente');
    const res = normItem({ kind: 'food', ...(r.result || {}), name: r.result?.name || r.name, icon: r.result?.icon || r.icon }, () => 'res');
    delete res.id; delete res.slot; res.qty = Math.round(clamp(r.result?.qty, 1, 10, 1));
    return { id: /^[\w-]{2,40}$/.test(r.id || '') ? r.id : newId('rc'), name: String(r.name || res.name).slice(0, 60), icon: String(r.icon || res.icon || '🍲').slice(0, 8), priority: clamp(r.priority, -10, 100, 0), exact: !!r.exact, desc: r.desc ? String(r.desc).slice(0, 200) : undefined, ingredients: ing, result: res };
  }
  const ensureBook = room => {
    if (!room.state.recipes) { room.state.recipes = {}; for (const r of DEFAULT_RECIPES) room.state.recipes[r.id] = clone(r); }
    return room.state.recipes;
  };
  handlers['cook.save'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre edita o livro de receitas');
    const r = cleanRecipe(msg.recipe || {});
    ensureBook(room)[r.id] = r;
    scheduleSave(room); notifyRecipes(room);
    return { id: r.id };
  };
  handlers['cook.delete'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    delete ensureBook(room)[msg.id];
    scheduleSave(room); notifyRecipes(room);
    return { ok: true };
  };
  handlers['cook.reset'] = (client, room) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    room.state.recipes = null;
    scheduleSave(room); notifyRecipes(room);
    return { ok: true };
  };
  /** Prévia (sem gastar): qual prato sairia — só o mestre vê o nome antes de cozinhar. */
  handlers['cook.preview'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Apenas o mestre');
    const list = (msg.items || []).map(x => ({ item: normItem(x.item || x), qty: x.qty || 1 }));
    const r = cook(recipesOf(room), list, { boom: cookCfg(room).boom });
    return r ? { name: r.result.name, icon: r.result.icon, quality: r.quality, recipe: r.recipe?.id || null, failed: r.failed } : null;
  };

  // V8 (2.4e): cozinha explosiva — ajustes do mestre em room.settings.cooking { boom, damage, radius, quiet }
  const cookCfg = room => {
    const c = room.state.settings?.cooking || {};
    return { boom: c.boom !== false, damage: c.damage ?? '2d6', radius: clamp(c.radius, 0.5, 12, 2.5), quiet: !!c.quiet };
  };
  /**
   * Algo não comestível na panela: o que estava dentro some, a estação solta uma explosão cômica (fx 'item.boom') e,
   * se o dano configurado não for 0, fere quem está no raio (o cozinheiro leva o dado cheio; os outros, menos, pela
   * distância). Sem 'quiet' o cenário também sente (api.destruction.explode); com 'quiet' só as pessoas e a fuligem.
   */
  function kitchenBoom(client, room, sid, sc, tok, st, names, icons) {
    const c = cookCfg(room);
    const src = st || tok;
    const p = [src.position[0], src.position[1], src.position[2]];
    const dmg = Math.max(0, rollFormula(c.damage));
    const D = api.destruction;
    fx(room, sid, { type: 'item.boom', position: p.map(r3), radius: c.radius, id: tok.id, icons: icons.slice(0, 8), harm: dmg > 0 });
    try { D?.addDecals?.(room, sid, [D.decal(p[0], p[1] + 0.013, p[2], c.radius * 0.55, DECAL.SCORCH), D.decal(p[0], p[1] + 0.014, p[2], c.radius * 0.3, DECAL.ASH)]); } catch { /* sem destruição */ }
    // fuligem no cozinheiro (barra de sujeira do banheiro, se estiver ligada)
    try { api.bathroom?.addDirt?.(room, sid, tok, 45); } catch { /* ignora */ }
    if (dmg > 0 && D) {
      const fall = d => 1 - Math.pow(Math.min(1, d / c.radius), 1.4);
      const dc = Math.hypot(tok.position[0] - p[0], (tok.position[1] + 0.9) - p[1], tok.position[2] - p[2]);
      const kc = Math.max(0.3, fall(dc));
      if (!c.quiet) {
        // o cozinheiro leva ~o dado cheio: potência calibrada pela distância dele ao centro
        D.explode(room, sid, p, c.radius, Math.max(1, Math.round(dmg / kc)), { sourceId: st?.id || null, quiet: true });
      } else {
        const list = [];
        for (const e of Object.values(sc.entities)) {
          if (e.kind !== 'token' || (e.hidden && e.concealed)) continue;
          const d = Math.hypot(e.position[0] - p[0], (e.position[1] + 0.9) - p[1], e.position[2] - p[2]);
          if (d > c.radius) continue;
          const amount = e.id === tok.id ? dmg : Math.round(dmg * fall(d) / kc);
          if (amount > 0) list.push({ id: e.id, amount, type: 'explosao' });
        }
        D.hurt(room, sid, list, p);
      }
    }
    emote(room, client, tok, `🍳 pôs ${names.join(' + ')} na panela… 💥 BUM! Isso não era comida.`);
    return dmg;
  }

  function nearestStation(sc, tok, maxD = 2.6) {
    let best = null, bd = maxD, cold = null, cd = maxD; // V9: a apagada só vale (para recusar com o motivo) se não houver acesa
    for (const e of Object.values(sc.entities)) {
      if (!isCookStation(e) || e.hidden) continue;
      const d = Math.hypot(e.position[0] - tok.position[0], e.position[2] - tok.position[2]) + (e.kind === 'emitter' ? 0.4 : 0); // prefere o objeto (fogueira) ao efeito de fogo
      if (!isLit(e)) { if (d <= cd) { cd = d; cold = e; } }
      else if (d <= bd) { bd = d; best = e; }
    }
    return best || cold;
  }
  handlers['cook.make'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    const tok = sc?.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Escolha um personagem');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este token');
    let st = msg.stationId ? sc.entities[msg.stationId] : null;
    if (st && (!isCookStation(st) || (!isGM(client) && Math.hypot(st.position[0] - tok.position[0], st.position[2] - tok.position[2]) > 2.9))) st = null;
    st ||= nearestStation(sc, tok);
    if (!st && !isGM(client)) throw new Error('🍳 Chegue perto (até 2 m) de uma fogueira, fogão, forno ou panela.');
    if (st && !isLit(st) && !isGM(client)) throw new Error(UNLIT_MSG); // V9: antes de tirar os ingredientes (o mestre cozinha sem fogo)
    const c = I().resolve(room, msg.sceneId, tok.id);
    const have = I().read(c).items;
    const want = (Array.isArray(msg.items) ? msg.items : []).slice(0, 5);
    const list = [];
    let units = 0;
    for (const w of want) {
      const it = have.find(x => x.id === w.id);
      if (!it) throw new Error('Um dos ingredientes já não está na mochila');
      const q = Math.max(1, Math.min(it.qty, Math.round(Number(w.qty) || 1)));
      units += q;
      list.push({ item: it, qty: q });
    }
    if (!list.length) throw new Error('Escolha os ingredientes');
    if (units > 5) throw new Error('No máximo 5 ingredientes por vez');
    const out = cook(recipesOf(room), list, { boom: cookCfg(room).boom });
    for (const { item, qty } of list) I().take(client, room, c, item.id, qty);
    if (out.boom) {
      const dmg = kitchenBoom(client, room, msg.sceneId, sc, tok, st, list.map(x => x.item.name), list.map(x => x.item.icon || '📦'));
      return { ok: true, boom: true, failed: true, quality: 1, damage: dmg, result: out.result, recipe: null };
    }
    let placedIn = 'mochila';
    try { I().put(client, room, c, { ...out.result, qty: out.result.qty || 1 }); }
    catch {
      placedIn = 'chão';
      const pos = (st || tok).position.slice();
      const e = api.createEntity('prop', { name: `${out.result.icon} ${out.result.name}`, primitive: 'pack:sack', position: pos, scale: [0.4, 0.4, 0.4], collider: 'none', inventory: { slots: 4, items: [{ ...out.result, id: newId('it') }], dropped: true } });
      e.id = newId('e');
      sc.entities[e.id] = e;
      scheduleSave(room);
      broadcast(room, null, cl => (api.canSeeEntity(cl, e) ? { t: 'entity.created', sceneId: msg.sceneId, entity: e } : null));
    }
    if (out.recipe) {
      room.state.recipesKnown ||= {};
      const k = room.state.recipesKnown[client.user.id] ||= [];
      if (!k.includes(out.recipe.id)) { k.push(out.recipe.id); scheduleSave(room); }
    }
    const ing = list.map(x => `${x.qty > 1 ? x.qty + '× ' : ''}${x.item.name}`).join(' + ');
    emote(room, client, tok, `🍳 cozinhou ${ing} → ${out.result.icon} ${out.result.name} ${stars(out.quality)}${out.failed ? ' — eca! 🤢' : ''}${placedIn === 'chão' ? ' (mochila cheia: ficou no chão)' : ''}`);
    fx(room, msg.sceneId, { type: 'item.cook', position: (st || tok).position, failed: !!out.failed, id: tok.id });
    applyEntityChanges(client, room, msg.sceneId, tok, { anim: { name: 'cook', t: Date.now() } });
    return { ok: true, result: out.result, quality: out.quality, recipe: out.recipe?.id || null, failed: !!out.failed };
  };

  // ---------------------------------------------------------------- relógio: bateria, embriaguez, efeitos
  const drunkSince = new Map(); // tokenId → último decaimento
  function tickEffects(room, sceneId, tok, now) {
    const holder = effectsOf(room, tok);
    const list = holder.list || [];
    if (!list.some(f => f.source === 'item' && f.expiresAt)) return;
    let changed = false;
    const keep = [];
    for (const f of list) {
      if (f.source !== 'item' || !f.expiresAt) { keep.push(f); continue; }
      if (f.every && f.nextTick && now >= f.nextTick && now < f.expiresAt + 500) {
        const n = Math.max(0, rollFormula(f.amount ?? 1));
        if (n) {
          changeHp(SYS, room, sceneId, tok, f.kind === 'regen' ? n : -n);
          fx(room, sceneId, { type: 'item.fx', id: tok.id, color: f.color, kind: f.kind, small: true, text: (f.kind === 'regen' ? '+' : '-') + n });
        }
        f.nextTick = now + f.every * 1000;
        changed = true;
      }
      if (now >= f.expiresAt) {
        changed = true;
        if (f.kind === 'vision' && f.restoreDark != null) applyEntityChanges(SYS, room, sceneId, tok, { 'vision.darkRange': f.restoreDark });
        continue;
      }
      keep.push(f);
    }
    if (changed) writeEffects(SYS, room, sceneId, tok, holder, keep);
  }
  function tickRoom(room) {
    const now = Date.now();
    const c = cfg(room);
    for (const [sceneId, sc] of Object.entries(room.state.scenes || {})) {
      for (const tok of Object.values(sc.entities || {})) {
        if (tok.kind !== 'token') continue;
        // bateria acabou → desliga
        for (const slot of ['flashlight', 'nvg']) {
          const g = tok.gear?.[slot];
          if (g?.on && chargeNow(g, now) <= 0) {
            const ch = { ['gear.' + slot]: { ...g, on: false, onAt: null, battery: 0, restore: null } };
            if (g.restore) Object.assign(ch, g.restore);
            applyEntityChanges(SYS, room, sceneId, tok, ch);
            fx(room, sceneId, { type: 'item.click', id: tok.id, slot, on: false, dead: true });
            emote(room, SYS, tok, slot === 'flashlight' ? '🔦 a lanterna apagou — acabou a bateria.' : '🥽 os óculos de visão noturna desligaram — acabou a bateria.');
          }
        }
        // embriaguez passa com o tempo (resistência ajuda)
        if (tok.drunk > 0) {
          const last = drunkSince.get(tok.id) || now;
          if (!drunkSince.has(tok.id)) drunkSince.set(tok.id, now);
          const el = (now - last) / 1000;
          if (el >= 20) {
            const res = clamp(tok.alcoholResistance, 1, 10, 5);
            const rate = (0.12 / 180) * (0.5 + res * 0.1) * clamp(c.drunkDecay, 0, 20, 1);
            const next = Math.max(0, tok.drunk - rate * el);
            drunkSince.set(tok.id, now);
            setDrunk(SYS, room, sceneId, tok, next);
          }
        } else drunkSince.delete(tok.id);
        if (!tok.actorId && tok.effects?.length) tickEffects(room, sceneId, tok, now);
        if (tok.actorId && tok.itemFx) {
          const a = room.state.actors[tok.actorId];
          if (a) tickEffects(room, sceneId, tok, now);
          else applyEntityChanges(SYS, room, sceneId, tok, { itemFx: null });
        }
      }
    }
    // fichas sem token na cena (efeitos continuam e expiram)
    for (const a of Object.values(room.state.actors || {})) {
      if (!a.effects?.some(f => f.source === 'item' && f.expiresAt && (now >= f.expiresAt || (f.nextTick && now >= f.nextTick)))) continue;
      const sc = room.state.scenes[room.state.activeSceneId];
      const tok = sc && Object.values(sc.entities).find(e => e.kind === 'token' && e.actorId === a.id);
      if (tok) continue; // tratado acima (pela cena)
      const keep = a.effects.filter(f => !(f.source === 'item' && f.expiresAt && now >= f.expiresAt));
      for (const f of keep) if (f.source === 'item' && f.nextTick && now >= f.nextTick) f.nextTick = now + (f.every || 6) * 1000;
      const before = clone(a);
      a.effects = keep;
      scheduleSave(room);
      sendActorChange(room, before, a, { effects: keep });
    }
  }
  const timer = setInterval(() => {
    for (const room of allLiveRooms()) {
      if (!room.clients?.size) continue;
      try { tickRoom(room); } catch (err) { console.warn('[itens] relógio', err); }
    }
  }, 1000);
  timer.unref?.();

  api.items = { applyEffects, rollFormula, changeHp, recipesOf, cfg, setDrunk, soberFrom };
}
