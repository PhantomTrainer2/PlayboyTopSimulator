// V9 (2.2a) — teste NODE (sem navegador): existe a ação 'act.climb' (Escalar) com tecla — própria em DEFAULT_BINDS ou alias de outra —
// e a tabela continua sem duplicados/reservados. Uso: node tools/qa/tests/y9_f2b_keys_node.mjs (sai com 1 se falhar).
import { pathToFileURL } from 'node:url';
import path from 'node:path';
if (typeof window === 'undefined') {
  const store = {};
  globalThis.localStorage = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } };
  globalThis.window = { addEventListener() { } };
  globalThis.document = { addEventListener() { }, activeElement: null, hidden: false };
}
const root = path.resolve(import.meta.dirname, '..', '..', '..');
const K = await import(pathToFileURL(path.join(root, 'public/js/engine/keys.js')).href);
const out = { checks: {} };
const own = K.DEFAULT_BINDS['act.climb'], alias = K.ALIASES['act.climb'];
out.climb = { own: own || null, alias: alias || null };
out.checks.existe = !!((own && own.length) || (alias && (K.DEFAULT_BINDS[alias]?.length)));
out.checks.alias_valido = !alias || alias in K.DEFAULT_BINDS;
out.checks.nao_e_espaco = !(own || []).includes('Space') && alias !== 'move.jump'; // 2.2b: Espaço nunca escala
const problems = K.auditBinds(K.DEFAULT_BINDS);
out.problems = problems;
out.checks.tabela_ok = problems.length === 0;
out.pass = Object.values(out.checks).every(Boolean);
console.log(JSON.stringify(out, null, 1));
process.exit(out.pass ? 0 : 1);
