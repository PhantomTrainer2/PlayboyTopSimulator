// V7 (W2k, item 33) — elevador do shopping. Cada cabine é um prop com `elevator: {group, level}` (mesma x/z em todos
// os andares) e `interact.state` (porta: 'open' / 'closed'). Um token perto da cabine de um andar vai para a cabine do
// andar escolhido. O servidor valida: dono (ou mestre), token no andar da cabine e a ≤ 2,6 m, linha livre até a
// cabine (api.reach, mesma conta do cliente) e combate (combatMoveCheck). Sem essas checagens nada muda.
//   elevator.ride { sceneId, cabinId, tokenId, toLevel }  → { ok, level }
const DOOR_MS = 2600;   // a porta fica aberta este tempo nas duas cabines e fecha sozinha

export function register(api) {
  const { handlers, isGM, ownsEntity, applyEntityChanges, combatMoveCheck } = api;

  handlers['elevator.ride'] = (client, room, msg) => {
    const sc = room.state.scenes[msg.sceneId];
    if (!sc) throw new Error('Cena não encontrada');
    const cab = sc.entities[msg.cabinId];
    if (!cab || cab.kind !== 'prop' || !cab.elevator) throw new Error('Elevador não encontrado');
    const tok = sc.entities[msg.tokenId];
    if (!tok || tok.kind !== 'token') throw new Error('Escolha o seu personagem');
    if (!isGM(client) && !ownsEntity(client, room, tok)) throw new Error('Você não controla este token');
    if (tok.vehicleId || tok.mountId || tok.furniture?.id) throw new Error('Saia do veículo, da montaria ou do móvel antes de usar o elevador');
    const to = Math.round(Number(msg.toLevel));
    const dest = Object.values(sc.entities).find(e => e.kind === 'prop' && e.elevator && e.elevator.group === cab.elevator.group && e.elevator.level === to);
    if (!dest || dest.id === cab.id) throw new Error('Esse andar não tem elevador');
    if (!isGM(client)) {
      if (Math.abs((tok.position[1] || 0) - (cab.position[1] || 0)) > 1.2) throw new Error('Entre na cabine do seu andar');
      if (Math.hypot(tok.position[0] - cab.position[0], tok.position[2] - cab.position[2]) > 2.6) throw new Error('Chegue mais perto do elevador');
      const wall = api.reach?.blocked?.(room, msg.sceneId, tok, cab);
      if (wall) throw new Error(api.reach.message?.(wall) || 'Tem uma parede no caminho');
    }
    const from = tok.position.slice();
    const pos = [dest.position[0], dest.position[1], dest.position[2]];
    if (!isGM(client)) {
      const err = combatMoveCheck(client, room, tok.id, from, pos, true);
      if (err) throw new Error(err);
    }
    applyEntityChanges(client, room, msg.sceneId, tok, { position: pos });
    for (const c of [cab, dest]) applyEntityChanges(client, room, msg.sceneId, c, { 'interact.state': 'open' });
    const ids = [cab.id, dest.id];
    setTimeout(() => {
      const scene = room.state.scenes[msg.sceneId];
      if (!scene) return;
      for (const id of ids) { const c = scene.entities[id]; if (c) applyEntityChanges(client, room, msg.sceneId, c, { 'interact.state': 'closed' }); }
    }, DOOR_MS);
    return { ok: true, level: to };
  };
}
