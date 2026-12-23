// V9 (3.3, pacote 1): retimeShot — o contato da animação de origem cai no contato da de destino; início e fim preservados.
// Node puro: node tools/qa/tests/y9_f3c_vivos_node.mjs (o resolvedor abaixo aponta 'three' para o do projeto).
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
const root = new URL('../../../', import.meta.url);
const three = new URL('node_modules/three/build/three.module.js', root).href;
const addons = new URL('node_modules/three/examples/jsm/', root).href;
register('data:text/javascript,' + encodeURIComponent(`export async function resolve(s, c, n) { if (s === 'three') return { url: ${JSON.stringify(three)}, shortCircuit: true }; if (s.startsWith('three/addons/')) return { url: ${JSON.stringify(addons)} + s.slice(13), shortCircuit: true }; return n(s, c); }`));
const { retimeShot } = await import(new URL('public/js/characters/dollMedia.js', root).href);
const { ANIMS } = await import(new URL('public/js/characters/anims.js', root).href);
const dur = n => ANIMS[n].frames / ANIMS[n].fps, fails = [];
for (const from of ['punch', 'slap', 'grab', 'throw', 'attack_slash', 'attack_thrust', 'attack_overhead', 'flip_table', 'hurt'])
  for (const to of ['hx_lunge', 'hx_smash', 'hx_spasm']) {
    const c0 = ANIMS[from].contact ?? 0.45, c1 = ANIMS[to].contact ?? c0;
    for (const [u, v] of [[0, 0], [c0, c1], [1, 1], [1.5, 1]]) {
      const got = retimeShot(from, to, u * dur(from)) / dur(to);
      if (Math.abs(got - v) > 1e-6) fails.push(`${from}→${to} u=${u}: ${got.toFixed(3)} ≠ ${v.toFixed(3)}`);
    }
    let last = -1;
    for (let i = 0; i <= 50; i++) { const t = retimeShot(from, to, i / 50 * dur(from)); if (t < last) { fails.push(`${from}→${to} anda para trás em ${i}`); break; } last = t; }
  }
console.log(JSON.stringify({ pass: !fails.length, fails }));
process.exit(fails.length ? 1 : 0);
