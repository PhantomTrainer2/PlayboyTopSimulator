// V8 P-BODY (4.1b): marcha do centauro — função pura (sem navegador). Passo = 4 apoios (sequência lateral HL,FL,HR,FR a 1/4 do ciclo),
// sempre >= 2 cascos no chão (3 no passo), nenhum casco atravessa o chão; galope = 4 batidas desiguais.
import { GAITS, hoofAt, gaitOf } from '../../../public/js/characters/paint/centaur.js';
const N = ['FL', 'FR', 'HL', 'HR'];
let ok = true;
const fail = m => { ok = false; console.log('FALHOU:', m); };
for (const [nm, g] of Object.entries(GAITS)) {
  let minStance = 9, maxStance = 0, minDy = 9;
  const touch = [];
  for (let i = 0; i < 4; i++) { // instante de pouso de cada pata (início do apoio): fase em que stance passa de false -> true
    let prev = hoofAt(g, i, 0.999).stance;
    for (let k = 0; k < 1000; k++) { const t = k / 1000, h = hoofAt(g, i, t); if (h.stance && !prev) touch.push([N[i], +t.toFixed(3)]); prev = h.stance; }
  }
  for (let k = 0; k < 400; k++) { const t = k / 400; let n = 0; for (let i = 0; i < 4; i++) { const h = hoofAt(g, i, t); if (h.stance) n++; minDy = Math.min(minDy, h.dy); } minStance = Math.min(minStance, n); maxStance = Math.max(maxStance, n); }
  touch.sort((a, b) => a[1] - b[1]);
  console.log(nm, 'sequência de pousos:', touch.map(x => x.join('@')).join(' '), '| cascos no chão min/max:', minStance, maxStance, '| dy min:', minDy);
  if (minDy < 0) fail(nm + ': casco abaixo do chão');
  if (nm === 'walk') {
    if (minStance < 2) fail('passo: menos de 2 apoios');
    const seq = touch.map(x => x[0]).join(',');
    if (!/^(HL,FL,HR,FR|FL,HR,FR,HL|HR,FR,HL,FL|FR,HL,FL,HR)$/.test(seq)) fail('passo: sequência lateral esperada, veio ' + seq);
    const gaps = touch.map((x, i) => ((touch[(i + 1) % 4][1] - x[1]) + 1) % 1);
    if (gaps.some(x => Math.abs(x - 0.25) > 0.02)) fail('passo: pousos não espaçados em 1/4: ' + gaps.map(x => x.toFixed(2)));
  }
  if (nm === 'gallop' && new Set(touch.map(x => x[1])).size < 4) fail('galope: batidas coincidentes');
}
console.log('gaitOf:', ['idle', 'walk', 'run', 'sneak', 'drunk'].map(a => a + '=' + (gaitOf(a) ? 'anda' : 'parado')).join(' '));
console.log(ok ? 'PASSOU' : 'FALHOU'); process.exit(ok ? 0 : 1);
