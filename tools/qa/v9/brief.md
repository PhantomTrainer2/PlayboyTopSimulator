# Brief comum — V9 ("Caludio V6.txt")

Leia primeiro `tools/qa/v8/brief.md`: valem as mesmas regras de projeto, desempenho e teste. O que muda na V9:
- Pedidos: `tools/qa/v9/items.txt`. Comentários novos: prefixo "V9". Testes: `tools/qa/tests/y9_<assunto>.mjs`.
- Fases 1 e 2 estão no GitHub (126c3ed = "último commit"). Em andamento: FASE 3 e as pontas soltas das Fases 1 e 2. Não adiante itens de fases seguintes.
- Texto original do pedido: `Caludio V6.txt` (raiz). Vale a letra do pedido: cada frase precisa de uma prova ou ser declarada parcial.
- Teste que mede cena espera o cenário carregar (condição), nunca tempo fixo. FPS se compara com `tests/y9_f2_vila_custo.mjs` com GPU=1 (desenhos e JS por quadro, versões alternadas): FPS puro oscila quase 2x neste PC.
- `physics.near()` reusa a mesma lista: quem consulta dentro de outra consulta passa a própria lista (4º parâmetro).
- NUNCA commit, push, stash, reset ou checkout.
- Reproduza o defeito ANTES de corrigir. O teste tem que FALHAR com o código do último commit (`routeSwap` de `tests/v6d_lib.mjs` serve o arquivo antigo) e passar com o novo.
  Se não conseguir reproduzir, diga isso no relatório: não declare corrigido o que não mediu.
- 0 compilações de shader no quadro do jogo: use os diagnósticos x5_diag_progs_lib / x9_pc_*.
- O documento cita APIs genéricas (ex.: THREE.PositionalAudio, mesh.visible). Use os sistemas que o projeto já tem; não troque por outros.
- Caminhos sempre absolutos; não faça `cd` para dentro de public/js.
- Recursos: governor 50% já ligado; um teste de navegador por vez (trava do run.mjs, nunca QA_NOLOCK). Pare só os processos que você mesmo iniciou.
- Arquivos compartilhados (app.js, sceneManager.js, engine/audio.js, engine/vfx.js): só Edits pequenos, relendo o trecho antes.
- Relatório final curto: por item feito/parcial/não feito, causa raiz, arquivos alterados, testes com resultado (antes x depois), limitações.

## Atualização de 23/12
- "Último commit" agora é 6f62a47 (contém F3B-P0..P3, F3P, F3A e F3C-1). "Antes" de um pacote novo = HEAD; comparação com a Fase 2 = 126c3ed.
- Nenhum caminho pessoal (C:\Users\...) em arquivo novo do repositório: use caminhos relativos.
- Vários agentes trabalham ao mesmo tempo: só edite os arquivos do seu pacote. Um teste de navegador por vez (trava global): agrupe seus testes numa fila em segundo plano.
- 23/12 07:55: Fase 4 iniciada em paralelo ao fecho da Fase 3 (plano_F4.md); quem recebeu um pacote F4 está autorizado. Governor em 75% enquanto o dono dorme.
