// V5 (51) — Dano de queda. Quem controla o token (a física da queda roda no cliente dele) avisa o pouso com
// `climb.fall { sceneId, id, height, position, facing, cause }`; o servidor confere a regra da mesa (settings.falls, só o
// mestre muda), rola os dados, tira PV da ficha (mesmo caminho do actor.applyDelta) ou do token sem ficha, deixa o
// token deitado no ponto de pouso (posição + pose numa atualização só) e escreve no chat.
import { fallConfig, fallDice, M_TO_FT } from '../../public/js/shared/falls.js';
import { BUILTIN_SYSTEMS } from '../rooms.js';

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, sendActorChange, scheduleSave, clone, postSystem } = api;
  // anti-repetição (1,5 s) por token E por causa: o mesmo pouso relatado duas vezes conta uma só, mas um rolamento que termina caindo de uma
  // borda soma as duas ('roll' de um lado; 'fall'/'stamina'/'check' do outro)
  const last = new Map(); // `tokenId:roll|fall` → instante do último dano
  const repeated = (id, kind, now) => now - (last.get(`${id}:${kind}`) || 0) < 1500;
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
    if (tok.pose === 'dead') return { ok: false, reason: 'morto' }; // corpo não toma dano de queda nem é deitado de novo
    const cfg = fallConfig(room.state.settings);
    const height = Math.max(0, Math.min(120, Number(msg.height) || 0));
    const cause = ['stamina', 'check', 'fall', 'flip', 'roll'].includes(msg.cause) ? msg.cause : 'fall';
    const now = Date.now();
    let dice, rolls, damage, rolled = 0;
    const roll = (n, die) => Array.from({ length: n }, () => 1 + Math.floor(Math.random() * die));
    if (cause === 'flip') {
      // V8 (2.1f): flip que falhou — 2 de dano FIXOS, só se o dono estava no ar (aviso recente), uma vez; fora da regra de altura e do anti-repetição das quedas
      const f = flips.get(tok.id);
      if (!f || f.used || now - f.at > FLIP_WINDOW_MS) return { ok: false, reason: 'sem flip no ar' };
      f.used = true;
      // V9 (2.2e): o flip que falhou de um lugar ALTO não machuca menos que um pulo comum: soma os dados da queda (mesma regra da mesa)
      const fd = cfg.on && cfg.any ? fallDice(cfg, height) : 0;
      dice = fd; rolls = [FLIP_DAMAGE, ...roll(fd, cfg.die)]; damage = rolls.reduce((a, b) => a + b, 0);
    } else if (cause === 'roll') {
      // V9 (2.2e): rolou ladeira abaixo (flip que falhou ou queda de ≥ 2 m numa ladeira ≥ 20°): 1d4 a cada 3 m rolados (mín. 1d4 a partir de 1 m, máx. 4d4)
      // + os dados da queda (se a regra da mesa valer pela origem) + os 2 do flip (se o aviso 'flip.start' for válido).
      if (repeated(tok.id, 'roll', now)) return { ok: false, dice: 0 };
      const from = ['fall', 'flip', 'stamina', 'check'].includes(msg.from) ? msg.from : 'fall';
      rolled = Math.max(0, Math.min(20, Number(msg.rolled) || 0));
      const rollOk = cfg.on && (from !== 'fall' || cfg.any);
      const fallOk = cfg.on && (from === 'stamina' || from === 'check' || cfg.any);
      let flipDmg = 0;
      if (from === 'flip') { const f = flips.get(tok.id); if (f && !f.used && now - f.at <= FLIP_WINDOW_MS) { f.used = true; flipDmg = FLIP_DAMAGE; } }
      const fd = fallOk && !repeated(tok.id, 'fall', now) ? fallDice(cfg, height) : 0; // pouso já cobrado como queda: os dados dela não entram de novo
      const nr = rollOk && rolled >= 1 ? Math.min(4, Math.max(1, Math.ceil(rolled / 3))) : 0;
      rolls = [...(flipDmg ? [flipDmg] : []), ...roll(fd, cfg.die), ...roll(nr, 4)];
      damage = rolls.reduce((a, b) => a + b, 0);
      dice = fd + nr;
      if (!(damage > 0)) return { ok: false, dice: 0 };
      last.set(`${tok.id}:roll`, now);
    } else {
      if (cause === 'fall' && !cfg.any) return { ok: false, reason: 'queda comum sem dano' };
      dice = fallDice(cfg, height);
      if (!dice || repeated(tok.id, 'fall', now)) return { ok: false, dice: 0 };
      last.set(`${tok.id}:fall`, now);
      rolls = roll(dice, cfg.die);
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
    // NPC morto por ESTA queda: o sendActorChange acima já gravou pose 'dead' (mods/deathState.js); 'lie' por cima o mostraria vivo, deitado
    if (cfg.prone && !tok.vehicleId && !tok.mountId && tok.pose !== 'dead') {
      changes.pose = 'lie';
      changes.furniture = null;
      changes.anim = { name: 'lie', t: now };
      if (tok.climbing) changes.climbing = null;
    }
    applyEntityChanges(client, room, msg.sceneId, tok, changes);
    const ft = Math.round(height * M_TO_FT);
    const why = cause === 'stamina' ? ' (sem fôlego)' : cause === 'check' ? ' (falhou na escalada)' : '';
    if (cause === 'roll') postSystem(room, `🤸 **${tok.name || 'Alguém'}** rolou ${rolled.toFixed(1).replace('.', ',')} m ladeira abaixo e sofreu **${damage}** de dano (${rolls.join(' + ')}).`, client.user.id);
    else if (cause === 'flip') postSystem(room, `🤸 **${tok.name || 'Alguém'}** errou o flip, caiu de mau jeito e sofreu **${damage}** de dano${dice ? ` (${rolls.join(' + ')})` : ''}.`, client.user.id);
    else postSystem(room, `🤕 **${tok.name || 'Alguém'}** caiu de ${height.toFixed(1).replace('.', ',')} m (${ft} pés)${why} e sofreu **${damage}** de dano (${dice}d${cfg.die}: ${rolls.join(' + ')}).`, client.user.id);
    return { ok: true, damage, dice, die: cfg.die, rolls, hp, prone: !!changes.pose };
  };
}
