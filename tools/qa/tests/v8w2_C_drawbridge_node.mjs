// V8 W2-C (1): teste Node da ponte levadiça (sem navegador).
//  A) servidor (server/mods/drawbridge.js): só o mestre muda o estado; alternância toggle/open/close; estado
//     inexistente vira no-op; objeto que não é ponte passa adiante (null).
//  B) gerador (build/medieval.js + medievalBridge.js): com fosso ligado, cada entrada do fosso vira UMA ponte
//     levadiça (nenhuma 'water:bridge' fixa sobra) e ela começa abaixada; sem fosso, nenhuma ponte.
// Saída: uma linha por verificação; pass = todas true. Uso: node tools/qa/tests/v8w2_C_drawbridge_node.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
const root = new URL('../../../', import.meta.url);
const checks = [];
const check = (name, ok, extra = '') => { checks.push({ name, ok: !!ok, extra }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ' — ' + extra : ''}`); };

// ---- A) servidor
const { register } = await import(new URL('server/mods/drawbridge.js', root));
const hooks = {};
const posted = [];
register({ interactHooks: hooks, postSystem: (room, text) => posted.push(text) });
const hook = hooks['drawbridge'];
const bridge = (state) => ({ id: 'b1', kind: 'prop', name: 'Ponte levadiça', interact: { type: 'drawbridge', state } });
const gm = true, player = false;
let threwPlayer = false;
try { hook(bridge('open'), 'toggle', undefined, player, { client: { user: { id: 'p1', name: 'Jogadora' } }, room: {} }); } catch (err) { threwPlayer = /mestre/.test(err.message); }
check('A1 jogador não levanta a ponte (erro do servidor)', threwPlayer);
const r1 = hook(bridge('open'), 'toggle', undefined, gm, { client: { user: { id: 'g', name: 'Mestre' } }, room: {} });
check('A2 mestre levanta (toggle em abaixada → closed)', r1?.changes?.['interact.state'] === 'closed' && r1.result === 'raised', JSON.stringify(r1));
const r2 = hook(bridge('closed'), 'toggle', undefined, gm, { client: { user: { id: 'g' } }, room: {} });
check('A3 mestre abaixa (toggle em levantada → open)', r2?.changes?.['interact.state'] === 'open' && r2.result === 'lowered', JSON.stringify(r2));
const r3 = hook(bridge('open'), 'open', undefined, gm, { client: { user: { id: 'g' } }, room: {} });
check('A4 action "open" em ponte já abaixada não muda nada', r3?.changes === null, JSON.stringify(r3));
const r4 = hook(bridge('open'), 'close', undefined, gm, { client: { user: { id: 'g' } }, room: {} });
check('A5 action "close" em abaixada → closed', r4?.changes?.['interact.state'] === 'closed');
let playerOpen = false;
try { hook(bridge('closed'), 'open', undefined, player, { client: { user: { id: 'p' } }, room: {} }); } catch { playerOpen = true; }
check('A6 jogador não abaixa (action open)', playerOpen);
const other = hook({ kind: 'prop', interact: { type: 'lever', state: 'off' } }, 'toggle', undefined, gm, {});
check('A7 outro tipo de objeto não é tratado (null)', other === null);
check('A8 aviso no chat ao mudar', posted.length >= 2 && /levanta|abaixa/.test(posted[0]), `avisos=${posted.length}`);

// ---- B) gerador
const G = await import(new URL('public/js/engine/generators.js', root));
await import(new URL('public/js/build/establishments.js', root));
await import(new URL('public/js/build/monsterCamp.js', root));
try { await import(new URL('public/js/build/dungeonPuzzles.js', root)); } catch (err) { if (!/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(err))) console.warn('dungeonPuzzles', err); }
await import(new URL('public/js/build/medieval.js', root));
const SEEDS = (process.env.SEEDS || '1,2,3').split(',').map(Number);
const rows = [];
for (const seed of SEEDS) {
  const m = G.generateMap('medieval-city', { size: 'medium', seed, relief: 'hills', moat: 'on', cave: true });
  const E = m.entities;
  const dbs = E.filter(e => e.kind === 'prop' && e.primitive === 'medieval:drawbridge');
  const fixed = E.filter(e => e.kind === 'prop' && e.primitive === 'water:bridge' && /fosso/i.test(e.name || ''));
  const open = dbs.filter(e => e.interact?.state === 'open').length;
  const okParams = dbs.every(e => e.interact?.type === 'drawbridge' && e.params?.gap > 0 && e.params?.width > 0 && e.locked === true);
  rows.push({ seed, bridges: dbs.length, open, fixedLeft: fixed.length, okParams });
  check(`B1 semente ${seed}: fosso ligado gera pontes levadiças`, dbs.length > 0, `pontes=${dbs.length}`);
  check(`B2 semente ${seed}: nenhuma ponte fixa do fosso sobra`, fixed.length === 0, `fixas=${fixed.length}`);
  check(`B3 semente ${seed}: começam abaixadas e com parâmetros`, open === dbs.length && okParams, `abaixadas=${open}/${dbs.length}`);
  const off = G.generateMap('medieval-city', { size: 'medium', seed, relief: 'hills', moat: 'off', cave: false });
  // V8 D3b: a barbacã do portão sul tem fosso curto próprio + 1 ponte levadiça mesmo com o anel de fosso desligado
  const nOff = off.entities.filter(e => e.primitive === 'medieval:drawbridge' && e.name !== 'Ponte levadiça do portão').length;
  check(`B4 semente ${seed}: sem fosso não há ponte levadiça (fora a da barbacã)`, nOff === 0, `pontes=${nOff}`);
}
const dir = new URL('tools/qa/out/v8w2c/', root);
mkdirSync(dir, { recursive: true });
const all = checks.every(c => c.ok);
writeFileSync(new URL('drawbridge_node.json', dir), JSON.stringify({ pass: all, checks, rows }, null, 1));
console.log(`\nRESULTADO: ${checks.filter(c => c.ok).length}/${checks.length} ok — pass=${all}`);
process.exit(all ? 0 : 1);
