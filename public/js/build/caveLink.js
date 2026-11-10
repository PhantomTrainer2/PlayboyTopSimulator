// V7-Y (3, item 40): caverna ligada à cidade medieval. O gerador da cidade põe uma ATP "Entrada da caverna" na boca do
// morro (medieval.js, city.cave). Depois que a cidade é criada, este módulo gera a caverna (genCave, cena nova), cria
// a ATP de saída no ponto de entrada da caverna e liga as duas por `dest` (ida e volta). Os números (ATP1, ATP2…)
// são dados pelo servidor (gmAreas.js); quem entra numa ATP com destino é levado para o outro lado.
import { generateMap } from '../engine/generators.js';
import { createScene, createEntity } from '../shared/entities.js';
import '../shared/gmAreas.js';

const SQ = r => [[-r, -r], [r, -r], [r, r], [-r, r]];

/**
 * Gera a caverna e liga à ATP da cidade.
 * @param app       app global (app.socket, app.store)
 * @param o.seed    semente do mapa (a caverna usa uma derivada dela)
 * @param o.citySid cena da cidade (já criada)
 * @param o.cityAtp id da ATP "Entrada da caverna" dentro da cena da cidade
 * @param o.createInBatches  função do diálogo que cria as entidades em lotes
 * @returns { caveSid, cityAtp, caveAtp }
 */
export async function linkCave(app, { seed, citySid, cityAtp, createInBatches }) {
  const st = app.store;
  const cave = generateMap('cave', { size: 'small', seed: `${seed}-caverna`, furnish: true, lights: true, traps: false });
  const entrada = cave.entities.find(e => e.kind === 'note' && e.name === 'Entrada');
  const sp = entrada?.position || [0, 0, 0];
  const r = await app.socket.request('scene.create', { scene: createScene({ ...cave.scene, name: 'Caverna (entrada da cidade)' }) });
  const caveSid = r.id;
  await createInBatches(app, cave.entities, caveSid);
  // ATP de saída (dentro da caverna) já aponta para a entrada na cidade
  const created = await st.createEntity(createEntity('gmarea', { mode: 'teleport', name: 'Saída da caverna', position: [sp[0], 0, sp[2]], pts: SQ(1.6), cross: 'party', dest: cityAtp }), caveSid);
  const caveAtp = created?.ids?.[0];
  if (!caveAtp) throw new Error('não criou a ATP da caverna');
  // e a ATP da cidade aponta de volta para a caverna
  await st.updateEntity(cityAtp, { dest: caveAtp }, citySid);
  return { caveSid, cityAtp, caveAtp };
}
