# Brief comum — V8 ("CLAUDE V5 - UPDATE.txt")

Projeto: `C:\Users\gallo\Desktop\PUC\Tabletop2` — mesa virtual 3D (VTT) no navegador, agora chamada **PlayboyTop Simulator**.
É um repositório git do USUÁRIO: **nunca faça commit, push, stash, reset ou checkout** — só edite arquivos.
O pedido original (`CLAUDE V5 - UPDATE.txt`, na raiz) está numerado em `tools/qa/v8/items.txt` (use esses IDs). Status por item: `tools/qa/v8/status.md` (o Opus principal atualiza).
- Cliente: Three.js r186, WebGL2, ES modules SEM build (`public/js/**`). Servidor: Node (Express 5 + ws), autoritativo (`server/**`).
- Mods carregam sozinhos: `public/js/mods/*.js` exportam `install(app)`; `server/mods/*.js` exportam `register(api)`.
- Leia antes: `docs/ARCHITECTURE.md` (inclui a tabela "Expansão V5"), `docs/CONTRACTS_V4.md` (§4 = regras de desempenho),
  `docs/RELATORIO_V5.md` e `docs/RELATORIO_V6.md` (o que V5/V6 fizeram, por item; ARCHITECTURE tem também a tabela "Expansão V6") e, do README, só a seção do assunto do seu pacote.
- `app` global no navegador: `window.vtt` (store = `app.store`, cenas = `app.scenes`, áudio = `app.audio`).

## Regras
1. Tudo em pt-BR (textos da interface e comentários). Imite o estilo do código ao redor. Comentários novos: prefixo "V8".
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
- Seus testes: `tools/qa/tests/x5_<assunto>.mjs`, cada um devolvendo `pass`. Saídas em `tools/qa/out/` (ignorada).
  `node --check` em todo JS alterado. No fim rode também `tests/smoke.mjs` (tem que continuar pass).

## Relatório final (curto, em pt-BR)
Por item: feito / parcial (o que falta) / não feito; arquivos alterados; testes e resultado; limitações honestas.
Grave o mesmo resumo em `tools/qa/v7/agents.md` (seção do seu pacote) e um rascunho de README para o usuário final
(o que mudou e como usar, sem jargão interno, sem "pacote X") em `tools/qa/v7/readme_<pacote>.md`.

## Notas da V7
- A máquina de testes é dividida entre até 3 agentes: medições de FPS/ms têm ruído (±3–5 ms). Compare A/B na MESMA rodada
  (ex.: `routeSwap` de `tests/v6d_lib.mjs` serve a versão do último commit de um arquivo para comparar).
- O usuário joga com RTX 4060 + i5 de 14ª geração; reclamou de 45 FPS no "médio" e quedas para 10–20 FPS. Desempenho é
  prioridade em tudo: nada novo pode pesar sem medir.
- Atalhos e menus novos: siga os que já existem; menus de botão direito agora devem preferir submenus/grupos.

## Regras extras da V8
- TETO DE RECURSOS: o PC do dono tem que continuar utilizável. O governor (25% de CPU) já está rodando. Só UM teste de
  navegador por vez (o `run.mjs` tem trava global; não use QA_NOLOCK). Prefira testes Node. Pare seu servidor de teste ao terminar
  (`Get-NetTCPConnection -LocalPort <PORTA> -State Listen | % { Stop-Process -Id $_.OwningProcess -Force }`).
- NÃO rode o regresso completo (`regress.sh`): só testes do seu assunto + smoke.
- Nunca faça commit. Pedido feito = implementado de verdade, sem placeholder; não declare corrigido o que não reproduziu/mediu.
