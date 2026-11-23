// V8-W2 F: teste em Node (sem navegador) das finalizações por arma (public/js/gore/config.js).
//  A) cada família de arma tem finalizações de morte (kill) e cada cadeia tem pelo menos 1 passo { hs } (hit stop);
//  B) o sorteio pickVariant é determinístico (mesmo par → mesma variante) e cobre todas as variantes da família.
// Uso: node tools/qa/tests/v8w2_f_glory_chains.mjs   (sai com código 1 se algo falhar)
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const cfg = await import(pathToFileURL(path.join(root, 'public/js/gore/config.js')).href);
const { finishList, pickVariant, WEAPON_CATS } = cfg;

const out = { families: {}, problems: [] };
let ok = true;

for (const cat of WEAPON_CATS) {
  // glory = kill + decap (quando existir); medium é o tamanho que usa as listas por arma
  const list = finishList('glory', 'medium', cat);
  const fam = { variants: list.map(v => v.id), noHs: [], determinism: true, coverage: null };
  if (!list.length) { fam.note = 'sem lista por arma (usa o padrão do tamanho)'; out.families[cat] = fam; continue; }
  for (const v of list) {
    const hasHs = v.steps.some(s => typeof s.hs === 'number' && s.hs > 0);
    if (!hasHs) fam.noHs.push(v.id);
  }
  if (fam.noHs.length) { ok = false; out.problems.push(`${cat}: sem hs em ${fam.noHs.join(', ')}`); }
  // determinismo: mesmo par, mesma variante, em todas as tentativas
  const a = pickVariant(list, 'tok-alvo-1', 'tok-atacante-1');
  for (let i = 0; i < 50; i++) if (pickVariant(list, 'tok-alvo-1', 'tok-atacante-1') !== a) fam.determinism = false;
  if (!fam.determinism) { ok = false; out.problems.push(`${cat}: sorteio não determinístico`); }
  // cobertura: pares diferentes tocam todas as variantes da família
  const seen = new Set();
  for (let i = 0; i < 4000 && seen.size < list.length; i++) seen.add(pickVariant(list, 'alvo-' + i, 'atac-' + (i * 7 % 13)).id);
  fam.coverage = `${seen.size}/${list.length}`;
  if (seen.size < list.length) { ok = false; out.problems.push(`${cat}: cobertura ${fam.coverage}`); }
  out.families[cat] = fam;
}

out.pass = ok;
console.log(JSON.stringify(out, null, 1));
process.exit(ok ? 0 : 1);
