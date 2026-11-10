// V5 (pacote X, pedido 7) — desenhos de mapa do mestre (prancheta "✏️ Desenhar mapa", public/js/ui/mapDraw.js).
// Ficam no estado da mesa (room.state.mapDrawings), fora do estado enviado aos jogadores (filteredState só manda
// chaves conhecidas). Tudo só do mestre (requireGM). O desenho passa pela mesma limpeza do cliente (normalizeDrawing:
// só campos conhecidos, números finitos, listas limitadas).
// Mensagens: mapdraw.list → { list:[{ id, name, size, style, updatedAt, stats }] } · mapdraw.get { id } → { drawing }
//            mapdraw.save { drawing } → { id, updatedAt } · mapdraw.delete { id } → { ok }
import { normalizeDrawing, drawingStats } from '../../public/js/build/drawingData.js';

const MAX_DRAWINGS = 60;
const MAX_BYTES = 2 * 1024 * 1024;

export function register(api) {
  const { handlers, requireGM, scheduleSave, newId } = api;
  const store = room => (room.state.mapDrawings ||= {});

  handlers['mapdraw.list'] = (client, room) => {
    requireGM(client);
    const list = Object.values(store(room)).map(d => ({ id: d.id, name: d.name, size: d.size, style: d.style, updatedAt: d.updatedAt || 0, stats: drawingStats(d) }));
    list.sort((a, b) => b.updatedAt - a.updatedAt);
    return { list };
  };

  handlers['mapdraw.get'] = (client, room, msg) => {
    requireGM(client);
    const d = store(room)[String(msg.id || '')];
    if (!d) throw new Error('Desenho não encontrado');
    return { drawing: d };
  };

  handlers['mapdraw.save'] = (client, room, msg) => {
    requireGM(client);
    const s = store(room);
    const raw = msg.drawing;
    if (!raw || typeof raw !== 'object') throw new Error('Desenho inválido');
    const d = normalizeDrawing(raw);
    if (JSON.stringify(d).length > MAX_BYTES) throw new Error('Desenho grande demais (máx. 2 MB)');
    const id = d.id && s[d.id] ? d.id : newId('dw');
    if (!s[id] && Object.keys(s).length >= MAX_DRAWINGS) throw new Error(`Limite de ${MAX_DRAWINGS} desenhos salvos nesta mesa`);
    d.id = id;
    d.updatedAt = Date.now();
    d.updatedBy = client.user?.id || null;
    s[id] = d;
    scheduleSave(room);
    return { id, updatedAt: d.updatedAt };
  };

  handlers['mapdraw.delete'] = (client, room, msg) => {
    requireGM(client);
    const s = store(room);
    const id = String(msg.id || '');
    if (!s[id]) throw new Error('Desenho não encontrado');
    delete s[id];
    scheduleSave(room);
    return { ok: true };
  };
}
