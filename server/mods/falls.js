// V5 (51) — Dano de queda. Quem controla o token (a física da queda roda no cliente dele) avisa o pouso com
// `climb.fall { sceneId, id, height, position, facing, cause }`; o servidor confere a regra da mesa (settings.falls, só o
// mestre muda), rola os dados, tira PV da ficha (mesmo caminho do actor.applyDelta) ou do token sem ficha, deixa o
// token deitado no ponto de pouso (posição + pose numa atualização só) e escreve no chat.
import { fallConfig, fallDice, M_TO_FT } from '../../public/js/shared/falls.js';
import { BUILTIN_SYSTEMS } from '../rooms.js';

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, sendActorChange, scheduleSave, clone, postSystem } = api;
  const last = new Map(); // tokenId → instante da última queda (anti-repetição)
  const r3 = n => Math.round(Number(n) * 1000) / 1000;
  const num3 = p => Array.isArray(p) && p.length === 3 && p.every(n => Number.isFinite(Number(n)));

  handlers['climb.fall'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const tok = sc.entities[msg.id];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && (!ownsEntity(client, room, tok) || tok.locked)) throw new Error('Você não controla este token');
    const cfg = fallConfig(room.state.settings);
    const height = Math.max(0, Math.min(120, Number(msg.height) || 0));
    const cause = ['stamina', 'check', 'fall'].includes(msg.cause) ? msg.cause : 'fall';
    if (cause === 'fall' && !cfg.any) return { ok: false, reason: 'queda comum sem dano' };
    const dice = fallDice(cfg, height);
    const now = Date.now();
    if (!dice || now - (last.get(tok.id) || 0) < 1500) return { ok: false, dice: 0 };
    last.set(tok.id, now);
    const rolls = Array.from({ length: dice }, () => 1 + Math.floor(Math.random() * cfg.die));
    const damage = rolls.reduce((a, b) => a + b, 0);
    // PV: ficha (recurso de dano do sistema) ou o PV simples do token sem ficha
    let hp = null;
    const actor = tok.actorId && room.state.actors[tok.actorId];
    if (actor && !actor.stub) {
      const sys = room.state.systems?.[actor.systemId] || BUILTIN_SYSTEMS[actor.systemId] || null;
      const res = sys?.damageResource || 'pv';
      const path = `data.${res}.value`;
      if (/^data\.[\w.]+$/.test(path)) {
        const cur = Number(path.split('.').reduce((o, k) => (o == null ? o : o[k]), actor)) || 0;
        const next = sys?.allowNegativeHp ? cur - damage : Math.max(0, cur - damage);
        const before = clone(actor);
        actor.data ||= {};
        const parts = path.split('.').slice(1);
        let o = actor.data;
        for (let i = 0; i < parts.length - 2; i++) o = (o[parts[i]] && typeof o[parts[i]] === 'object') ? o[parts[i]] : (o[parts[i]] = {});
        const k1 = parts[parts.length - 2];
        if (!o[k1] || typeof o[k1] !== 'object') o[k1] = {};
        o[k1].value = next;
        scheduleSave(room);
        sendActorChange(room, before, actor, { [path]: next });
        hp = { value: next, previous: cur };
      }
    }
    const changes = {};
    if (!hp) {
      const h0 = tok.stats?.hp || { value: 10, max: 10 };
      const v = Math.max(0, (Number(h0.value) || 0) - damage);
      changes['stats.hp'] = { value: v, max: h0.max ?? 10 };
      hp = { value: v, previous: h0.value };
    }
    // pousa deitado (o jogador levanta ao andar)
    if (num3(msg.position)) changes.position = msg.position.map(r3);
    if (Number.isFinite(Number(msg.facing))) changes.facing = r3(msg.facing);
    if (cfg.prone && !tok.vehicleId && !tok.mountId) {
      changes.pose = 'lie';
      changes.furniture = null;
      changes.anim = { name: 'lie', t: now };
      if (tok.climbing) changes.climbing = null;
    }
    applyEntityChanges(client, room, msg.sceneId, tok, changes);
    const ft = Math.round(height * M_TO_FT);
    const why = cause === 'stamina' ? ' (sem fôlego)' : cause === 'check' ? ' (falhou na escalada)' : '';
    postSystem(room, `🤕 **${tok.name || 'Alguém'}** caiu de ${height.toFixed(1).replace('.', ',')} m (${ft} pés)${why} e sofreu **${damage}** de dano (${dice}d${cfg.die}: ${rolls.join(' + ')}).`, client.user.id);
    return { ok: true, damage, dice, die: cfg.die, rolls, hp, prone: !!changes.pose };
  };
}
