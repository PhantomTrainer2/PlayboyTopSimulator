// V9 F3A (3.1, A4): regra do assento e trava do servidor. node tests/y9_f3a_seat_node.mjs
import assert from 'node:assert/strict'; import { seatClash, oneSitterPerSeat } from '../../../public/js/shared/seats.js'; import { register } from '../../../server/mods/seats.js';
const t = (id, x, f) => ({ id, name: id, kind: 'token', position: [x, 0, 0], furniture: f });
assert(seatClash(t('a', 0, { id: 'b' }), t('b', 0.1, { id: 'b' })));                         // gerados sem slot, no mesmo ponto
assert(!seatClash(t('a', -0.55, { id: 'b' }), t('b', 0, { id: 'b' })));                      // banco de 3 lugares, vizinhos
assert(seatClash(t('a', 0, { id: 'b', slot: 1 }), t('b', 0.02, { id: 'b' })));               // jogador (com slot) em cima do gerado (sem slot)
assert(seatClash(t('a', 0, { id: 'b', slot: 1 }), t('b', 9, { id: 'b', slot: 1 })) && !seatClash(t('a', 0, { id: 'b', slot: 0 }), t('b', 0, { id: 'b', slot: 1 })));
assert(!seatClash(t('a', 0, { id: 'b', slot: 0 }), t('b', 0, { id: 'b', mode: 'hide-under' })));
const l = [t('a', 0, { id: 'b' }), t('b', 0.02, { id: 'b' }), t('c', 1, { id: 'b' })]; assert.equal(oneSitterPerSeat(l), 1); assert.deepEqual(l.map(x => x.id), ['a', 'c']);
let guard; register({ messageGuards: { push: f => { guard = f; } } }); const room = { state: { scenes: { s: { entities: { a: t('a', 0, { id: 'b' }), j: t('j', 3, null) } } } } }, sit = p => guard({}, room, { t: 'entity.update', sceneId: 's', id: 'j', changes: { position: [p, 0, 0], furniture: { id: 'b', slot: 1 } } });
assert.throws(() => sit(0.05), /ocupado/); assert.doesNotThrow(() => sit(0.6)); console.log('OK');
