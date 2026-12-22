// V9 (2.2d/2.2e) — server/mods/falls.js em Node (sem navegador, sem servidor): o anti-repetição de 1,5 s é por token + causa
// ('roll' separado de 'fall'/'stamina'/'check'). Rolamento que termina caindo de uma laje soma as duas causas; o mesmo pouso
// relatado duas vezes conta uma vez só. Uso (em tools/qa): node tests/y9_f2b_falls_node.mjs
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync } from 'node:fs';
process.env.VTT_DATA = mkdtempSync(path.join(os.tmpdir(), 'vtt-falls-')); // rooms.js cria a pasta de dados ao ser importado
const { register } = await import('../../../server/mods/falls.js');

const checks = [];
const ck = (n, ok, d) => { checks.push({ n, ok: !!ok, d }); if (!ok) console.log('FAIL', n, JSON.stringify(d)); };
const handlers = {};
register({
  handlers, isGM: () => false, ownsEntity: () => true, scheduleSave: () => { }, sendActorChange: () => { }, postSystem: () => { },
  clone: o => JSON.parse(JSON.stringify(o)),
  applyEntityChanges: (client, room, sceneId, tok, ch) => { if (ch['stats.hp']) tok.stats = { ...tok.stats, hp: ch['stats.hp'] }; },
});
const PL = { user: { id: 'u', role: 'player' } };
let clock = 1e9; const realNow = Date.now; Date.now = () => clock;
let n = 0;
const mk = () => { const id = 't' + (++n); const tok = { id, kind: 'token', name: id, stats: { hp: { value: 200, max: 200 } } };
  return { tok, room: { state: { settings: {}, actors: {}, scenes: { s: { entities: { [id]: tok } } } } } }; };
const send = (R, cause, extra = {}) => handlers['climb.fall'](PL, R.room, { sceneId: 's', id: R.tok.id, cause, height: 4, position: [0, 0, 0], ...extra });
const lost = R => 200 - R.tok.stats.hp.value;

// rolamento que termina caindo de uma laje (4 m = 1d6): o 'fall' chega 0,8 s depois do 'roll'
{ const R = mk(); const a = send(R, 'roll', { from: 'fall', height: 2.5, rolled: 6 }); clock += 800; const b = send(R, 'fall');
  ck('S1 roll → fall soma o dano das duas causas', a.ok && b.ok && a.damage > 0 && b.damage > 0 && lost(R) === a.damage + b.damage, { a, b, lost: lost(R) }); }
clock += 5000;
{ const R = mk(); const a = send(R, 'fall'); clock += 100; const b = send(R, 'fall');
  ck('S2 fall → fall (mesmo pouso) conta uma vez', a.ok && !b.ok && lost(R) === a.damage, { a, b }); }
clock += 5000;
{ const R = mk(); const a = send(R, 'stamina'); clock += 100; const b = send(R, 'fall'); clock += 100; const c = send(R, 'check');
  ck('S3 stamina/check/fall são o mesmo balde', a.ok && !b.ok && !c.ok && lost(R) === a.damage, { a, b, c }); }
clock += 5000;
{ const R = mk(); const a = send(R, 'roll', { from: 'fall', rolled: 6 }); clock += 100; const b = send(R, 'roll', { from: 'fall', rolled: 6 });
  ck('S4 roll → roll conta uma vez', a.ok && !b.ok && lost(R) === a.damage, { a, b }); }
clock += 5000;
{ const R = mk(); const a = send(R, 'fall'); clock += 100; const b = send(R, 'roll', { from: 'fall', height: 4, rolled: 6 });
  ck('S5 fall → roll do mesmo pouso não repete os dados da queda (só os 2d4 rolados)', a.ok && b.ok && b.dice === 2 && b.rolls.every(x => x <= 4), { a, b }); }
clock += 5000;
{ const R = mk(); const a = send(R, 'fall'); clock += 1600; const b = send(R, 'fall');
  ck('S6 depois de 1,5 s é pouso novo', a.ok && b.ok && lost(R) === a.damage + b.damage, { a, b }); }

Date.now = realNow;
const bad = checks.filter(c => !c.ok);
console.log(JSON.stringify({ total: checks.length, falhas: bad.length }, null, 1));
console.log(bad.length ? 'FAIL' : 'PASS');
process.exit(bad.length ? 1 : 0);
