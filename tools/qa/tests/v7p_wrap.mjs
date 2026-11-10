// V7 pacote P: roda outro teste (T=tests/<nome>.mjs) com o código anterior à V7 nos arquivos do pacote P (BEFORE=1)
// — para saber se uma falha de regressão vem do P. Só a página do mestre (e páginas novas do mesmo contexto).
import { beforeRoutes } from './v7p_lib.mjs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
export default async (args) => {
  if (process.env.BEFORE) {
    await beforeRoutes(args.page);
    // contextos novos (jogadoras): também servem o código antigo
    const nc = args.browser.newContext.bind(args.browser);
    args.browser.newContext = async (...a) => { const c = await nc(...a); const np = c.newPage.bind(c); c.newPage = async (...b) => { const p = await np(...b); await beforeRoutes(p); return p; }; return c; };
  }
  const mod = await import(pathToFileURL(path.resolve(process.env.T)).href);
  return mod.default(args);
};
