// W3 (rostos): "Converter NPCs desta cena para o rosto clássico" (só o mestre).
// Troca o rosto anime (face.fv 3) dos NPCs da cena pelo clássico (face.fv 2) com faceWithPreset(receita, preset, semente, 2):
// mesmo preset e semente geram o mesmo rosto. Só corpo/rosto mudam; roupa, cabelo e cor ficam como estão.
// Alcance: tokens 'doll' da cena com face.fv === 3 e SEM dono entre os jogadores (token com ownerIds, ou com ficha
// de jogador). Modelos GLB, imagens, fv 1 e fv 2 ficam de fora. Ovos de Páscoa contam como NPC.
// Escreve pelo caminho normal (entity.update), então sincroniza e persiste. Devolve o "antes" para o Ctrl+Z do cliente.
import { faceWithPreset } from '../../public/js/characters/catalog.js';

const clone = o => JSON.parse(JSON.stringify(o));

function playerOwned(room, e) {
  if ((e.ownerIds || []).length) return true;
  return !!e.actorId && (room.state.actors?.[e.actorId]?.ownerIds || []).length > 0;
}

function eligible(room, e) {
  return e.kind === 'token' && e.media?.type === 'doll' && e.media.recipe?.face?.fv === 3 && !playerOwned(room, e);
}

export function register(api) {
  const { handlers, isGM } = api;
  handlers['npc.faceConvert'] = (client, room, msg) => {
    if (!isGM(client)) throw new Error('Só o mestre pode converter os rostos dos NPCs.');
    const sceneId = msg.sceneId || room.state.activeSceneId;
    const scene = room.state.scenes[sceneId];
    if (!scene) throw new Error('Cena não encontrada');
    const list = Object.values(scene.entities).filter(e => eligible(room, e));
    if (msg.dryRun) return { count: list.length };
    if (!list.length) return { count: 0, prev: [], sceneId };
    const prev = [], updates = [];
    for (const e of list) {
      const old = e.media.recipe;
      const rec = faceWithPreset(old, old.face?.preset || null, old.seed, 2);
      prev.push({ id: e.id, changes: { 'media.recipe': clone(old) } });
      updates.push({ id: e.id, changes: { 'media.recipe': rec } });
    }
    handlers['entity.update'](client, room, { sceneId, updates });
    return { count: updates.length, prev, sceneId };
  };
}
