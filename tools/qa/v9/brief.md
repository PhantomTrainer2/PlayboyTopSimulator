# Brief comum — V9 ("Caludio V6.txt")

Leia primeiro `tools/qa/v8/brief.md`: valem as mesmas regras de projeto, desempenho e teste. O que muda na V9:
- Pedidos: `tools/qa/v9/items.txt`. Comentários novos: prefixo "V9". Testes: `tools/qa/tests/y9_<assunto>.mjs`.
- Só a FASE 1 está em andamento. Não adiante itens de outras fases.
- NUNCA commit, push, stash, reset ou checkout.
- Reproduza o defeito ANTES de corrigir. O teste tem que FALHAR com o código do último commit (`routeSwap` de `tests/v6d_lib.mjs` serve o arquivo antigo) e passar com o novo.
  Se não conseguir reproduzir, diga isso no relatório: não declare corrigido o que não mediu.
- 0 compilações de shader no quadro do jogo: use os diagnósticos x5_diag_progs_lib / x9_pc_*.
- O documento cita APIs genéricas (ex.: THREE.PositionalAudio, mesh.visible). Use os sistemas que o projeto já tem; não troque por outros.
- Caminhos sempre absolutos; não faça `cd` para dentro de public/js.
- Recursos: governor 50% já ligado; um teste de navegador por vez (trava do run.mjs, nunca QA_NOLOCK). Pare só os processos que você mesmo iniciou.
- Arquivos compartilhados (app.js, sceneManager.js, engine/audio.js, engine/vfx.js): só Edits pequenos, relendo o trecho antes.
- Relatório final curto: por item feito/parcial/não feito, causa raiz, arquivos alterados, testes com resultado (antes x depois), limitações.
