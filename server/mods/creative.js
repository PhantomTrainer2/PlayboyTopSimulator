// V5 (pedidos 48/49/22) — Modo Criativo do mestre (cliente: public/js/mods/creative.js).
// O modo em si só junta ferramentas que já são do mestre (entity.create/update/delete, scene.update — o núcleo
// recusa para jogadores). Aqui o servidor confirma a ENTRADA no modo (só mestre; jogador recebe "Apenas o mestre…")
// e avisa os outros mestres quem está editando.
export function register(api) {
  const { handlers, isGM, requireGM, broadcast } = api;

  handlers['creative.mode'] = (client, room, msg) => {
    requireGM(client);
    const on = !!msg.on;
    room.creativeUsers ||= new Set();
    if (on) room.creativeUsers.add(client.user.id); else room.creativeUsers.delete(client.user.id);
    broadcast(room, client, c => (isGM(c) ? { t: 'creative.mode', userId: client.user.id, name: client.user.name, on } : null));
    return { on, editors: [...room.creativeUsers] };
  };
}
