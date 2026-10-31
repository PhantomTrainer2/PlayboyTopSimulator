# Brief comum — V5 ("Caludio V3.txt")

Projeto: `C:\Users\gallo\Desktop\PUC\Tabletop2` — mesa virtual 3D (VTT) no navegador. (Não é repositório git. O usuário
leva a pasta entre PCs: tudo que precisa sobreviver fica DENTRO do projeto — testes em `tools/qa/tests/`,
notas em `tools/qa/v5/`.)
- Cliente: Three.js r186, WebGL2, ES modules SEM build (`public/js/**`). Servidor: Node (Express 5 + ws), autoritativo (`server/**`).
- Mods carregam sozinhos: `public/js/mods/*.js` exportam `install(app)`; `server/mods/*.js` exportam `register(api)`.
- Leia antes: `docs/ARCHITECTURE.md`, `docs/CONTRACTS_V4.md` (§4 = regras de desempenho), `README.md` (seção Versão 4), e o pedido original `Caludio V3.txt` (raiz). Numeração dos itens: `tools/qa/v5/items.txt` (linhas que começam com "-", em ordem).
- `app` global no navegador: `window.vtt` (store = `app.store`, cenas = `app.scenes`, áudio = `app.audio`, rtc = `app.rtc`).

## Regras
1. Tudo em pt-BR (textos da interface e comentários). Imite o estilo do código ao redor.
2. NUNCA quebre o que já funciona. O tabletop tem que continuar abrindo e jogável mesmo se um recurso ficar incompleto.
3. Coisas "só o mestre" precisam ser verificadas no SERVIDOR (requireGM / isGM) quando mudam estado.
4. Desempenho (CONTRACTS_V4 §4): nunca troque a variante de shader de um material que já está na tela no meio do jogo (ligue efeitos por uniform); objetos novos passam por `app.scenes.warmObject`; nada de alocação por quadro em laços quentes; erros repetidos com `logLimited` (core/util.js); `scene.matrixWorldAutoUpdate = false` (o loop chama `scene.updateMatrixWorld()` 1×/quadro).
5. Não mexa em arquivos de outro pacote em andamento (lista no seu prompt). Em compartilhados (`public/js/app.js`, `server/handlers.js`, `engine/sceneManager.js`, `public/css/app.css`) só edições pequenas com Edit, relendo o trecho antes.
6. Não publique nada externo.

## Testes (obrigatório testar no app de verdade)
- Harness em `tools/qa/` (leia `tools/qa/README.md`): `node run.mjs <base> tests/<script>.mjs out/<pasta>`; `python -X utf8 show.py <saida.json>`.
  - `lib.mjs`: `joinAsGM(page, base)` → roomId; `joinAsPlayer(browser, base, roomId, nome, msgs)` → `{ ctx, page }`; `mainEval(page, code)` → `{ ok, r | e }` (use `window.vtt`).
  - Exemplos: `tests/smoke.mjs` (gera vila, abas, jogadora, microfone), `tests/voice.mjs`.
  - Tire screenshots e OLHE as imagens.
- Servidor de teste na SUA porta: `powershell -ExecutionPolicy Bypass -File tools/qa/server.ps1 <PORTA>` (sobe ou reinicia; dados em `tools/qa/data<PORTA>`). Reinicie após mudar código do servidor; mudança só no cliente basta recarregar a página.
- Seus testes: `tools/qa/tests/v5<letra>_*.mjs`, cada um devolvendo `pass`. Saídas em `tools/qa/out/` (ignorada). `node --check` em todo JS alterado.

## Relatório final (curto, em pt-BR)
Por item: feito / parcial (o que falta) / não feito; arquivos alterados; testes e resultado; limitações honestas. Acrescente o mesmo resumo em `tools/qa/v5/agents.md` (seção do seu pacote).
