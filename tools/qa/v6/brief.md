# Brief comum — V6 ("Claudio4.txt", 28 itens)

Projeto: `C:\Users\gallo\Desktop\PUC\Tabletop2` — mesa virtual 3D (VTT) no navegador, agora chamada **PlayboyTop Simulator**.
É um repositório git do USUÁRIO: **nunca faça commit, push, stash, reset ou checkout** — só edite arquivos.
O pedido original (`Claudio4.txt`) está numerado em `tools/qa/v6/items.txt` (use esses números).
- Cliente: Three.js r186, WebGL2, ES modules SEM build (`public/js/**`). Servidor: Node (Express 5 + ws), autoritativo (`server/**`).
- Mods carregam sozinhos: `public/js/mods/*.js` exportam `install(app)`; `server/mods/*.js` exportam `register(api)`.
- Leia antes: `docs/ARCHITECTURE.md` (inclui a tabela "Expansão V5"), `docs/CONTRACTS_V4.md` (§4 = regras de desempenho),
  `docs/RELATORIO_V5.md` (o que a V5 fez, por item) e, do README, só a seção do assunto do seu pacote.
- `app` global no navegador: `window.vtt` (store = `app.store`, cenas = `app.scenes`, áudio = `app.audio`).

## Regras
1. Tudo em pt-BR (textos da interface e comentários). Imite o estilo do código ao redor. Comentários novos: prefixo "V6".
2. NUNCA quebre o que já funciona. O tabletop tem que continuar abrindo e jogável mesmo se um recurso ficar incompleto.
3. Coisas "só o mestre" precisam ser verificadas no SERVIDOR (requireGM / isGM) quando mudam estado.
4. Desempenho (CONTRACTS_V4 §4): nunca troque a variante de shader de um material que já está na tela no meio do jogo
   (ligue efeitos por uniform); objetos novos passam por `app.scenes.warmObject`; nada de alocação por quadro em laços
   quentes; erros repetidos com `logLimited` (core/util.js); `scene.matrixWorldAutoUpdate = false`. Sombras: PCFShadowMap
   (não troque). Meça com `tools/qa/tests/{hitch,spawnhitch,tokenhitch}.mjs` se mexer em material/modelo.
5. Não mexa em arquivos que são de outro pacote em andamento (lista no seu prompt). Em compartilhados (`public/js/app.js`,
   `server/handlers.js`, `engine/sceneManager.js`, `engine/interaction.js`, `public/css/app.css`) só edições pequenas com
   Edit, relendo o trecho antes (outro agente pode ter mexido).
6. Atalhos: quase todas as letras já têm dono (T marca alvo, M/X/P/V ferramentas, F/Q modo ação, F4 criativo, F7 jato,
   F8/F9 banheiro, Y olhar em 3ª pessoa). Antes de criar atalho, confira `public/js/engine/keys.js` e os mods.
7. Não publique nada externo.

## Testes (obrigatório testar no app de verdade)
- Harness em `tools/qa/` (leia `tools/qa/README.md`): `cd tools/qa && node run.mjs <base> tests/<script>.mjs out/<pasta>`;
  `python -X utf8 show.py <saida.json>`. (`python -c` quebra neste shell: use arquivos ou heredoc.)
  - `lib.mjs`: `joinAsGM(page, base)` → roomId; `joinAsPlayer(browser, base, roomId, nome, msgs)` → `{ ctx, page }`;
    `mainEval(page, code)` → `{ ok, r | e }` (use `window.vtt`).
  - Exemplos: `tests/smoke.mjs`, e os testes `tests/v5*_*.mjs` do assunto do seu pacote (reaproveite os helpers deles).
  - Tire screenshots e OLHE as imagens.
- Servidor de teste na SUA porta: `powershell -ExecutionPolicy Bypass -File tools/qa/server.ps1 <PORTA>` (sobe ou reinicia;
  dados em `tools/qa/data<PORTA>`). Reinicie após mudar código do servidor; mudança só no cliente basta recarregar a página.
- Seus testes: `tools/qa/tests/v6<letra>_*.mjs`, cada um devolvendo `pass`. Saídas em `tools/qa/out/` (ignorada).
  `node --check` em todo JS alterado. No fim rode também `tests/smoke.mjs` (tem que continuar pass).

## Relatório final (curto, em pt-BR)
Por item: feito / parcial (o que falta) / não feito; arquivos alterados; testes e resultado; limitações honestas.
Grave o mesmo resumo em `tools/qa/v6/agents.md` (seção do seu pacote) e um rascunho de README para o usuário final
(o que mudou e como usar, sem jargão interno, sem "pacote X") em `tools/qa/v6/readme_<pacote>.md`.
