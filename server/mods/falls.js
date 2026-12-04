// V5 (51) — Dano de queda. Quem controla o token (a física da queda roda no cliente dele) avisa o pouso com
// `climb.fall { sceneId, id, height, position, facing, cause }`; o servidor confere a regra da mesa (settings.falls, só o
// mestre muda), rola os dados, tira PV da ficha (mesmo caminho do actor.applyDelta) ou do token sem ficha, deixa o
// token deitado no ponto de pouso (posição + pose numa atualização só) e escreve no chat.
import { fallConfig, fallDice, M_TO_FT } from '../../public/js/shared/falls.js';
import { BUILTIN_SYSTEMS } from '../rooms.js';

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, sendActorChange, scheduleSave, clone, postSystem } = api;
  const last = new Map(); // tokenId → instante da última queda (anti-repetição)
  // V8 (2.1f): flip no ar. O dono avisa o início ('flip.start', no ar); a falha ('climb.fall' cause 'flip') só vale UMA vez, até 8 s depois
  // do aviso, do dono do token (ou mestre) — dano fixo de 2, sem rolar dado.
  const flips = new Map(); // tokenId → { at, used }
  const FLIP_DAMAGE = 2, FLIP_WINDOW_MS = 8000;
  handlers['flip.start'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    const tok = sc?.entities[msg.id];
    if (!tok || tok.kind !== 'token') throw new Error('Token não encontrado');
    if (!isGM(client) && (!ownsEntity(client, room, tok) || tok.locked)) throw new Error('Você não controla este token');
    flips.set(tok.id, { at: Date.now(), used: false });
    return { ok: true };
  };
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
    const cause = ['stamina', 'check', 'fall', 'flip'].includes(msg.cause) ? msg.cause : 'fall';
    const now = Date.now();
    let dice, rolls, damage;
    if (cause === 'flip') {
      // V8 (2.1f): flip que falhou — 2 de dano FIXOS, só se o dono estava no ar (aviso recente), uma vez; fora da regra de altura e do anti-repetição das quedas
      const f = flips.get(tok.id);
      if (!f || f.used || now - f.at > FLIP_WINDOW_MS) return { ok: false, reason: 'sem flip no ar' };
      f.used = true;
      dice = 0; rolls = [FLIP_DAMAGE]; damage = FLIP_DAMAGE;
    } else {
      if (cause === 'fall' && !cfg.any) return { ok: false, reason: 'queda comum sem dano' };
      dice = fallDice(cfg, height);
      if (!dice || now - (last.get(tok.id) || 0) < 1500) return { ok: false, dice: 0 };
      last.set(tok.id, now);
      rolls = Array.from({ length: dice }, () => 1 + Math.floor(Math.random() * cfg.die));
      damage = rolls.reduce((a, b) => a + b, 0);
    }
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
    if (cause === 'flip') postSystem(room, `🤸 **${tok.name || 'Alguém'}** errou o flip, caiu de mau jeito e sofreu **${damage}** de dano.`, client.user.id);
    else postSystem(room, `🤕 **${tok.name || 'Alguém'}** caiu de ${height.toFixed(1).replace('.', ',')} m (${ft} pés)${why} e sofreu **${damage}** de dano (${dice}d${cfg.die}: ${rolls.join(' + ')}).`, client.user.id);
    return { ok: true, damage, dice, die: cfg.die, rolls, hp, prone: !!changes.pose };
  };
}
