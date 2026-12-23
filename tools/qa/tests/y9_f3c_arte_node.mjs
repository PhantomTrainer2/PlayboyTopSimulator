// V9 (3.3, pacote 7): provas sem navegador — ataque e dor do terror (horrorAnims.js) e cascos (monsters.js).
// Uso: node tools/qa/tests/y9_f3c_arte_node.mjs [--antes]   (--antes usa a cópia guardada em out/y9_f3c_arte/_antes; tem que FALHAR)
import { horrorAnimFor } from '../../../public/js/characters/horrorAnims.js';
import { monsterById } from '../../../public/js/dnd/monsters.js';
import { ANIMS } from '../../../public/js/characters/anims.js';

let H = horrorAnimFor, mon = monsterById;
if (process.argv.includes('--antes')) {
  // a cópia "antes" do horrorAnims importa './anims.js': roda pelo texto, só a parte da escolha da animação
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../out/y9_f3c_arte/_antes/horrorAnims.js', import.meta.url), 'utf8');
  const part = src.slice(src.indexOf('const IDLE ='), src.indexOf('/** Para o criador')).replace('export function', 'function');
  H = new Function(part + '\nreturn horrorAnimFor;')();
  const old = readFileSync(new URL('../out/y9_f3c_arte/_antes/monsters.js', import.meta.url), 'utf8');
  mon = (await import('data:text/javascript,' + encodeURIComponent(old))).monsterById;
}

const fails = [];
const eq = (label, got, want) => { if (got !== want) fails.push(`${label}: ${got} (esperado ${want})`); };
const spider = { body: 'aranha' }, plain = { walk: 'normal' }, armed = { weapon: 'cutelo' };
for (const a of ['atk_jab_cross', 'atk_sword', 'atk_dagger', 'atk_kick', 'atk_spear', 'atk_heavy', 'atk_blunt', 'attack_slash', 'punch']) {
  eq('aranha ' + a, H(spider, a), 'hx_lunge');
  eq('normal ' + a, H(plain, a), 'hx_lunge');
  eq('armado ' + a, H(armed, a), 'hx_smash');
}
for (const a of ['hurt', 'hurt_back', 'hurt_l', 'hurt_r', 'stagger']) eq('dor ' + a, H(plain, a), 'hx_spasm');
for (const a of ['gk_strangle', 'gkv_strangle', 'sit', 'dead']) eq('intocada ' + a, H(plain, a), a);
for (const a of ['hx_lunge', 'hx_smash', 'hx_spasm']) if (!ANIMS[a]) fails.push('animação inexistente: ' + a);
for (const id of ['minotauro', 'diabo-barbado']) eq('cascos ' + id, mon(id).art.doll.feat.legs, 'goat');

console.log(fails.length ? `FALHOU ${fails.length}\n  ` + fails.join('\n  ') : 'PASS');
process.exit(fails.length ? 1 : 0);
