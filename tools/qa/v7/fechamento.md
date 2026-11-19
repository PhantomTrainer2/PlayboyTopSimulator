# Fechamento da V7: integração e QA

Gerado pelo agente de integração (tools/qa). Tabela conforme cada teste é triado; atualizada durante o trabalho.

Legenda: pass / FALHOU / erro-script / sem-pass (classificação por `tools/qa/classify.mjs`, que lê `result.pass`).

## Preparação
- `node --check` em 963 arquivos `.js`/`.mjs` de public/js, server e tools: 0 erros de sintaxe.
- Imports relativos quebrados: nenhum real (os "56" são cópias `*_orig` de snapshot e um literal dentro do harness de teste `v5c_lib.mjs`).
- Nomes importados verificados (4.301): 18 aparentes faltando eram falso positivo do checador (ex.: `FLOOR_H` existe em `engine/generators.js`).
- Máquina: sem navegador ativo e CPU ociosa no início. Restavam ~30 processos `node server/index.js` órfãos (portas 3412–3448), sem CPU, não encerrados.
- Y6 (medieval): mtimes de `medieval.js` 11:20, `caveLink.js` 11:16, `hospital.js` 11:18, `relief.js` 10:08, `medievalRelief.js` 10:07 (hoje, às 14:33, nada mudou desde então).
- Tempo do `smoke`: 60 s (passa).

## Tabela de testes
| Teste | Resultado | Causa | Correção |
|---|---|---|---|
| smoke | pass (60 s) | — | — |
| v5t_city | pass (após correção) | enforcado da vila só era criado se o cômodo final tivesse >3,5 m; no layout em cruz (seed 6) saía 0 | `public/js/build/horror.js`: fallback para outro cômodo com ≥2,6 m; teste aceita enforcado como token (`tools/qa/tests/v5t_city.mjs`, check obsoleto desde o item T3) |
| v5d_stairs | pass (após correção) | a casa é montada e o teste começa a subir antes de a malha dos pisos do 1º andar entrar (pré-aquecimento, ~6 s). Sem piso no patamar o token cai pela escada e fica preso sob ela em y≈1,07. Não é bug da escada | `tools/qa/tests/v5d_lib.mjs` (`setupHouse`): espera os pisos terem malha, em vez de 2,5 s fixos. Observação: numa casa recém-carregada o piso de cima pode demorar ~6 s para aparecer (efeito do aquecimento, item V6); não alterado |
| v5p_show | pass (após correção) | teste procura `dj-booth`; a boate cyber média (seed 8) põe o palco `dj-stage-big` (que já está em SHOW_PRIMS), então o menu existe, só não é achado | `tools/qa/tests/v5p_show.mjs`: alvo `dj-booth` ou `dj-stage-big` |
| v7w2i_club | pass (após correção) | camarote: `F.place('sofa')` recusado por `fits` na posição ideal, então só o 2º convidado (incondicional) era criado: 1 VIP por camarote | `public/js/places/gen.js` (camarote): tenta outras distâncias da grade e, por último, `force` |
| v5p_validate | pass (13 s, sem alteração) | — | — (0 erros de validação nos 14 casos) |
| v5t2_city | pass (Y7) | (d) galinha = 0 era consequência do fosso: as fazendas (ri+27) não cabiam ao lado do anel do fosso, em todas as sementes grandes. Corrigido em `build/medieval.js` (raios de reserva para fazendas; `animal()` com varredura determinística). Semente 4: 10–15 galinhas; teste pass | (a)(b)(c) corrigidos em `tools/qa/tests/v5t2_city.mjs` |
| v7y2_city | FALHOU (1 check: prédios com piso, pior 0,249 m) | Y7: torre de canto no platô do castelo (0,28 m) e Pedra do topo / Boca (3,6 m e 2,5 m no ar, dupla contagem de chão) corrigidas em `medievalRelief.js` e `medieval.js`: pass nesses checks. Resta prédios encostados com platôs sobrepostos (ver agents.md, Y7) | ver Y7 |
| hitch | pass | — (máquina livre, servidor reiniciado). Lanterna: 1ª acendida pior quadro 15 ms, 3 programas novos; desliga/religa 0 programas | — |
| spawnhitch | sem-pass (sem campo `pass`; critério lido à mão: pior quadro <100 ms e ≤3 programas) | 1º carro: pior quadro 57 ms, 2 programas; caminhão: 44 ms, 1 programa; 2º carro e tocha: 0 programas. **Atende o critério** | — |
| tokenhitch (V7-H, reexecutado) | **resolvido**: 1º token 403 ms e 8 programas (mediana de 3, HEAD) → 19 ms e 0 programas (3 rodadas NOVO). Causa: `_warmShaders` disparado pelo token (900 ms depois) compilava o gizmo de transformação e objetos de cena escondidos; ver seção V7-H | — |
| tokenhitch (antes) | sem-pass (sem `pass`; critério à mão **não atendido**) | 1º token comum: pior quadro **443 ms** e **8 programas** novos (aparece em ~125 ms); 2º token e monstro: 10 ms, 0 programas. Teste já espera 12 s de assentamento, então não é backlog do aquecimento: é o custo real do 1º token (os ~500–600 ms citados no brief). **ABERTO**: o modelo de token compila 8 programas na 1ª entrada; falta cobrir essa variante no `_warmTokenTemplate` (não investigado a fundo) | — |
| smoke | pass (62 s, 0 erros de página) | — | — |
| v5k_ui | pass (28 s, 0 erros) | — | — |
| v6b_token2d, v6b_sittalk, v6b_finish, v6b_bath, v6b_horse, v6b_horror, v6b_hitch | pass (31–85 s cada, 0 erros) | — | — |
| `node server/index.js` | sobe sem erro (porta 3459; encerrado por timeout de 12 s, como previsto) | — | — |
| GL_INVALID_VALUE em `glGetProgramiv` (v6e_themes, cyberpunk) | **ABERTO, não localizado** | Hipótese (não confirmada): programa descartado (`dispose`) enquanto ainda compila; o próprio `engine/staticLots.js` já tem comentários sobre isso (V7-P4). Para localizar é preciso instrumentar `deleteProgram`/`getProgramParameter` no contexto WebGL com pilha, numa rodada cyberpunk longa; não foi feito | — |

## Medições com a máquina livre (passo 4)
Servidor limpo, uma medição por vez, sem outros navegadores. Ruído típico ±3–5 ms (CONTRACTS_V4 / brief).
- **1º carro**: pior quadro 57 ms, 2 programas novos; aparece na tela em 744 ms (`spawnhitch`). Caminhão: 44 ms, 1 programa, 1205 ms até aparecer.
- **1º token comum**: pior quadro **443 ms**, 8 programas novos; aparece em ~125 ms (`tokenhitch`, espera de 12 s antes). Monstro e 2º token: 10 ms, 0 programas.
- **1ª lanterna acesa** (noite, vila pequena): pior quadro 15 ms, 3 programas novos (média 8–10 ms); desligar/religar: 0 programas (`hitch`).
- Tempo do 1º token citado no brief (≈500–600 ms): compatível com o pior quadro medido de 443 ms.

## Itens abertos (não resolvidos nesta passagem)
1. **v5t2_city**: galinha = 0 na semente 4 (`build/medieval.js:973`, `animal()` desiste após 8 tentativas se o galinheiro está cheio). Gerador de fazenda, pacote Y6 (não alterado).
2. **v7y2_city**: (a) torre entrável num morro com 0,27 m de diferença de terreno na pegada (limite 0,15): platô médio em `build/medievalRelief.js`. (b) "Pedra do topo" (pack:rock-cluster, 3,6 m acima do terreno no ponto) sobre a "Boca da caverna": pode ser pedra suspensa; precisa olhar a cena. Pacote Y.
3. **tokenhitch / 1º token**: 443 ms e 8 programas na 1ª entrada de token; não atende o critério (<100 ms, ≤3 programas). Possível variante de material/roupa fora de `_warmTokenTemplate`; não investigado a fundo.
4. **GL_INVALID_VALUE** (v6e_themes): não localizado (ver tabela).
5. **Bateria completa NÃO rodada**. Foram rodados: smoke, v5k_ui, v6b_* (todos pass), e os testes de item nomeado. Os 84 testes V7 que o `regress.sh` agora lista são só os que têm chave `pass` no código: **nenhum deles foi executado ainda** (exceto v7w2i_club e v7y2_city, por causa do item), então a estabilidade deles é desconhecida. Rodar com `bash tools/qa/regress.sh 3450` (leva horas).
6. **Medieval (Y6)**: mtimes de medieval.js (11:20), caveLink.js (11:16), hospital.js (11:18), relief.js (10:08), medievalRelief.js (10:07) não mudaram até 15:10. Nenhum desses arquivos foi editado nesta passagem. O servidor do Y6 (porta 3448) segue ouvindo, ocioso.
7. **Órfãos**: ~30 processos `node server/index.js` de rodadas anteriores (portas 3412–3448) continuam ouvindo, sem CPU. Não foram encerrados (podem ser de outros agentes); encerrar com cuidado.

## Arquivos alterados nesta passagem
- `public/js/build/horror.js`: enforcado da vila com fallback de cômodo (item T3).
- `public/js/places/gen.js`: sofá do camarote com posições alternativas e `force` (item W2i).
- `tools/qa/regress.sh`: classificação por `classify.mjs`, 84 testes V7 (candidatos), reinício do servidor nos testes hitch, medievais no fim.
- `tools/qa/classify.mjs` (novo): lê `result.pass`.
- `tools/qa/tests/v5t_city.mjs`, `v5d_lib.mjs` (espera dos pisos), `v5t2_city.mjs` (métricas e início da subida), `v5p_show.mjs` (alvo do palco DJ).
- `tools/qa/v7/fechamento.md` (este arquivo).


## Passagem Y7 (medieval: galinhas, torre, caverna) — porta 3460
- Resultado: v5t2_city pass; v7y2_city FALHOU só em "prédios com piso" (pior 0,249 m, estalagem encostada a casa). Demais testes medievais pass: v7y_cave, v6a_bridge (medieval), v7y_relief, v7y3_tower, v6d_torches, v5p_validate, v7p2_npcwater, v6c_areas, v7y_walk, v5d_climb, v5d_stairs, smoke.
- Item 4 (padrão do fosso): "Automático" = só cidade grande; conferido.
- Desempenho do fosso na cidade grande: pior quadro durante a criação 5,2 s; em regime não medido (hitch com fosso pendente). Detalhes em agents.md, seção Y7.
- Saídas: tools/qa/out/y7/ (chain_summary.txt).

## Pacote H (desempenho do 1º token) e G (GL_INVALID_VALUE): atualização
- **H, 1º token**: antes (HEAD, 3 rodadas, servidor reiniciado): 410 / 403 / 364 ms, 8 programas novos. Depois: 15 / 24 / 19 ms, 0 programas. 2º token e monstro: 8–12 ms, 0 programas. Causa: `addEntity` de token disparava `_warmShaders` (varredura da cena, 900 ms depois), que compilava os materiais do gizmo de transformação (TransformControls, selecionado logo após criar) e de objetos da cena escondidos. Correção em `public/js/engine/sceneManager.js`: (1) token não dispara a varredura; (2) `_warmStatic()` aquece, 1,5 s depois de carregar a cena e ao trocar gráficos, os auxiliares (`userData.helper`: gizmo e pré-visualização) via `warmObject`. Custo de carga medido em cena vazia: +3 programas, sem quadro longo (pior quadro 17 ms; antes 19 ms).
- **H, regressão observada (não resolvida)**: `spawnhitch` na mesma sessão: 1º carro com 38 programas novos e aparição em 3,4 s (antes: 2 programas, 744 ms); caminhão 1 programa. Pior quadro 42 ms. Uma única rodada; não investigado. Suspeita: o carro não é token, então continua disparando a varredura de cena, que agora compila sem o aquecimento de auxiliares. Precisa repetir e, se confirmar, aquecer a varredura de veículos.
- **G, GL_INVALID_VALUE**: reproduzido (12 mensagens) em `v5t_city` e `spawnhitch`; não em `v6e_themes` (cyberpunk) nesta rodada. Sonda (`tests/v7g_probe_init.js`, via `tests/v7g_glprobe.mjs`) envolve deleteProgram/linkProgram/getProgramParameter: nenhum programa descartado é consultado, e nenhuma consulta é a nulo. Um único erro flagrado (1281) em `getProgramParameter` (ACTIVE_ATTRIBUTES / LINK_STATUS) num programa de sombra `depth` (`uv`), vivo e `isProgram` = true, em `onFirstUse` do three. Continua com o aquecimento de sombra desligado e com `checkShaderErrors=false` (A/B), então não vem do warmObject nem da verificação de diagnóstico do three. **Causa na origem NÃO encontrada**; sem correção. Só 1 de 12 mensagens é pega pela sonda: falta explicar as outras 11.
- Testes (servidor 3461, um por vez): tokenhitch pass (números acima), hitch pass (liga 2 programas na 1ª vez, 0 depois), spawnhitch: sem `pass`, ver regressão acima, smoke pass, v6b_token2d pass, v5k_gait pass, v7s_aim pass, v5t_city pass (12 avisos GL), v7e2_creator pass, v6e_themes (cyberpunk) pass sem avisos.
- Arquivos: `public/js/engine/sceneManager.js`; testes novos `tools/qa/tests/v7h_tokdiag.mjs`, `v7h_tokline.mjs`, `v7h_load.mjs`, `v7h_wl.mjs`, `v7h_children.mjs`, `v7h_tokab.mjs`, `v7g_glprobe.mjs`, `v7g_probe_init.js`, `v7g_noshadowwarm.mjs`.
- Órfãos: encerrados ~30 `node server/index.js` nas portas 3412–3450 (autorizado).

## Pacote H2 (regressão do 1º carro depois do H): atualização
- **Regressão do carro NÃO é do H.** A/B em memória (`tests/v7h2_ab.mjs`, variantes `preH`, `noStat`, `tokSweep`, `gfxSweep`), porta 3462, ultra, com espera de assentamento: 1º carro 2–6 programas novos, pior quadro 28–34 ms (um outlier de 223 ms no `cur`). O spawnhitch oficial sem espera dá 80–101 programas nas duas variantes (`cur` e `preH`): é backlog da vila, não o H. Os "38 programas / 3,4 s" do relatório anterior vieram desse backlog.
- **Token (H), ponto de atenção:** em ultra o 1º token cria **26 programas** (3 reps, pior quadro 19–24 ms); sem preset, **0 programas** e 17 ms (1 rep). O preH em ultra dá 55 programas e 507 ms. Ou seja: o H melhora o caso ultra, mas não atinge ≤3 programas nesse preset. **ABERTO**: os 26 programas do token em ultra (variante fora de `_warmTokenTemplate`).
- Nenhuma alteração de código nesta passagem. Testes novos: `tools/qa/tests/v7h2_ab.mjs`, `v7h2_spawn.mjs`, `v7h2_tok.mjs`.
- **Não rodados** (pedido de checagem de tipos de entidade): hitch, v6b_finish, v7s_aim, v6b_token2d, v5k_gait, v7e2_creator, smoke, v5d_vehicles, v7x2_view, v7x_cargo, v5l_mounts. Ainda sem resposta sobre programas novos nesses tipos.
- Sem commit.

## Passagem Y8 (medieval: prédios sem sobreposição, entrada de caverna) — porta 3477
- Verificador em Node (`tools/qa/tests/v7y8_node.mjs`): 8 sementes × 3 tamanhos × 3 variantes (padrão; fosso+caverna;
  sem fosso e sem caverna) = 72 combinações: **0 sobreposições** (SAT entre pegadas de prédios, torres, muralha e castelo) e
  **0 prédios com desvio do piso > 0,15 m** (pior 0,05 m). Antes: até 3,5 m de sobreposição e 0,58 m de desvio.
- Causas: (1) plataformas usavam o ângulo com sinal trocado (caixa solta); (2) torres da muralha fora de `used`;
  (3) corte fixo de 3,6 m na parede contra torre de 4 m; (4) folga de 0,8–1,0 m entre prédios.

| Teste | Resultado | Observação |
|---|---|---|
| v7y8_node (72 combinações) | pass | 0 sobreposições, desvio ≤ 0,05 m |
| v7y2_city | pass | todos os checks, inclusive prédios com piso (0,034 m) e objetos de rua |
| v7y_cave | **FALHOU** (toCave) | altura do morro 0,82 m (passa); a jogadora não chegou à caverna; reteste após ajuste do morro (2,6 m) e da luz (0,7 m): ver abaixo |
| v5t2_city | pass | |
| v6a_bridge (medieval) | pass | |
| v7p2_npcwater | pass | |
| v6c_areas | pass | |
| v5d_climb | pass | |
| v5d_stairs | pass | |
| v7y3_tower | pass | |
| v7y_relief | pass | |
| v7y_walk | pass | |
| v6d_torches | FALHOU na cadeia; **reteste pass** (0 problemas, 15 cenas) | a luz da caverna ficava a 0,8 m da tocha (limite < 0,8); luz movida para 0,7 m |
| v5p_validate | pass | |
| smoke | pass | |
| hitch | **FALHOU** | 1ª luz: 22 programas novos (antes 2); pior quadro 65 ms; não ligado ao medieval (vila). Não investigado nesta passagem |
| spawnhitch | sem-pass (sem campo pass) | critério à mão: ver chain_summary |
| v7y8_perf (fosso + caverna, cidade grande) | pass (sem erro de página), mas **desempenho pior** | criação 9,2 s; vista do alto: pior 3831 ms, p95 367 ms, mediana 132 ms, 221 quadros > 100 ms, ~3254 draw calls; rua: pior 189 ms, mediana 94 ms, ~3310 draw calls. Sem fosso/caverna: alto p95 116 ms, mediana 76 ms, ~3184 draw calls. Arquivo out/y8/v7y8_perf_on.json |
| v7y8_perf (sem fosso, sem caverna) | pass (pior quadro de vista do alto 606 ms, mediana 76 ms; rua 88 ms; ~3190 e ~2110 draw calls) | out/y8/v7y8_perf.json (o nome do arquivo colidiu com a rodada on; a rodada on está em v7y8_perf_on.json) |

Saídas: `tools/qa/out/y8/` (chain_summary.txt, verify_last.log, JSON por teste).
Arquivos alterados: `public/js/build/medieval.js` (paredes, reserva de torres, folga, morro e caverna), `public/js/build/medievalRelief.js` (sinal do referencial), `tools/qa/tests/v7y2_city.mjs` (mesmo sinal na caixa medida), novos `tools/qa/tests/v7y8_node.mjs` e `tools/qa/tests/v7y8_perf.mjs`.
Sem commit. Sem shader novo. Um programa de luz novo por caverna (a tocha; mesmo tipo das tochas de portão).

## Pacote K (aquecimento de shaders): diagnóstico, SEM alteração de código de jogo (porta 3492)
Escopo pedido: `progressiveWarm.js` + eliminar (a)–(e) + origem dos avisos GL. Feito só o diagnóstico (passo 1 do advisor). **Não implementado**: `engine/progressiveWarm.js`, correção de lanterna, de backlog e da origem GL. Nenhuma edição em `sceneManager.js`, `warm.js` ou `staticLots.js`.
Ferramentas novas (em `tools/qa/tests/`): `v7k_progdiff.mjs` (programas novos por gatilho, classificados pelo diff de flags da cacheKey; env `Q`, `EMPTY`, `SCEN`), `v7k_backlog.mjs` (contagem por segundo depois de trocar preset, agrupada por shaderID), `v7k_gl.mjs` + `v7k_glprobe_init.js` (sonda de GL no protótipo, `getError()` após cada chamada com programa, com canvas e pilha).

| Medida (máquina carregada: ~9 agentes, ~60 msedge; contagem é a métrica) | Resultado |
|---|---|
| Padrão (alta), vila semente 7, assentada (17 s) — 1º token / 2º token / 1º carro / 1ª lanterna / 2ª lanterna | 0 / 0 / 0 / **2** / 0 programas novos |
| Ultra, vila, assentada (30 s) — token / 2º token / carro / lanterna 1ª / 2ª | 0 / 0 / **1** / 0 / 0 |
| Ultra, cena vazia, assentada (30 s) — token / 2º / carro / lanterna | 0 / 0 / 0 / 0 |
| Ultra, cena vazia, **sem assentar** (`tokenhitch`, 12 s após trocar preset) — 1º token | **26 programas, pior quadro 3706 ms, visível em 3731 ms** |
| idem — 2º token / monstro | 15 (pior 42 ms) / 14 (pior 55 ms) |
| Ultra, troca de preset, cena vazia: programas novos por segundo (30 s) | 16, 35 (s2), 43 (s8), 52 (s12), 67 (s18), 91 (s25), **116 (s29)** |
| GL: sonda de protótipo, vila + carro + token, 20 s | **0 erros** em 93.825 chamadas envolvidas (não reproduzido nesta cena) |

**Correção de um diagnóstico anterior (H2)**: os "26 programas do token em ultra são variante fora de `_warmTokenTemplate`" NÃO se confirmam. Com a cena assentada, o token cria 0 programas em ultra. Os 26 são **backlog**: a troca de preset dispara ~115 compilações (grupos por shaderID: materiais embutidos basic/physical/depth/distance/lambert/sprite/points, ~35 ShaderMaterial de passes de pós-processamento compilados um a um, e VTT_LEAF/BARK/CONE da vegetação) que continuam chegando 30 s depois. O primeiro token cai dentro dessa fila e espera por ela (3,7 s), enquanto o 2º token, criado depois, não espera. Causa provável do pico: fila de compilação do driver (FIFO), não a variante do token.

**Lanterna (d)**: no padrão, a 1ª acendida cria 2 programas (grupo de sombra/distância; nome exato não confirmado). Com o assentamento, a 2ª acendida cria 0. Não reproduzi 12–36 programas; isso só apareceu sob carga, o que é compatível com backlog. Ver contagem da lanterna em `out/v7k/progdiff_padrao.json`.

**Avisos GL (f)**: a sonda de protótipo não pegou nenhum erro nesta cena. Hipótese do advisor (vários contextos WebGL, prefixos `[.WebGL-0x…]` diferentes nos avisos antigos): os avisos antigos vêm de contextos extras (dados, arsenal, pré-visualização do criador), não do renderer principal, que é único. Origem NÃO fechada.

**Não verificado (hipótese do advisor, a checar)**: se `compile()` do three descarta a 2ª variante quando o mesmo material aparece em 2 objetos (skinned e estático) no mesmo lote. Pela leitura de r186, `compile` chama `getProgram` por objeto, então a variante não some; não testado empiricamente.

Próximos passos, em ordem: (1) progressiveWarm com fila de compilação estável e termino ("assentou" = fila vazia), drenando o backlog de troca de preset antes de o jogador agir; (2) pré-compilar os passes de pós-processamento de cada preset na troca de gráficos, não um a um; (3) variante da lanterna (sombra de distância) pelo `_padLights` com a luz apagada; (4) investigar (a) andar de hospital com `v7z_hosp_floors` (não rodado aqui).
Testes do brief não rodados nesta passagem: hitch, spawnhitch, v7x2fix_hitch, v7z_hosp_floors, v7z_glory_blood, v7s_blood, v6b_finish, smoke, v6b_token2d, v5k_gait, v7e2_creator, v5t_city, v6e_themes, v7u3_bars, v6b_horse. Só `tokenhitch` (ultra) foi rodado.

## Pacote K (continuação): aquecimento progressivo implementado — PARCIAL (porta 3496)
**Feito**: `public/js/engine/progressiveWarm.js` (novo): fila de aquecimento que reutiliza `warmObject` (mesma chave de programa da cena), `_warmTokenTemplate`/`_warmStatic` (agora `warmTokenNow`/`warmStaticNow`, sem o atraso de 1,2/1,5 s no caminho do overlay) e andares ocultos pelo LOD (`_lodDetached`, varredura de 1 Hz). Overlay "Preparando gráficos… N%" com barra, botão "Pular" e teto de 20 s (depois libera e segue em segundo plano). Assentar = fila vazia + `isReady()` em todos os programas + contagem parada por 2 quadros. Fora do overlay: 1 tarefa por quadro, pausa com quadro > 30 ms. Overlay aparece já na troca de qualidade e com atraso de 300 ms no carregamento de cena.
**Integração**: `sceneManager.js` (import, `gfxProgramSig`, ouvinte 'graphics' pede o overlay só quando muda preset/sombra/pós-processamento/luzes; `loadScene` pede 'scene'; `_compileGate` com 4 lotes durante o overlay). `renderer.js` (`DEFAULT_GRAPHICS.preWarm = true`). `settingsPanel.js` (checkbox "Pré-compilar gráficos ao entrar"; não troca o preset para "Personalizada").
**Teste novo**: `tools/qa/tests/v7z_warm.mjs` (entrada assentada; troca de preset Q=ultra assentada; 1º token depois; preWarm desligado não mostra overlay).

| Métrica (máquina carregada: outros agentes com testes em 3486/3495; software GL, sem GPU real) | Antes | Depois |
|---|---|---|
| tokenhitch ultra, cena vazia, 1º token: programas novos / pior quadro | 28 / 4603 ms (`out/z3/base/tokenhitch_ultra.json`) | 68 / 2756 ms (`out/z3/after/tokenhitch_ultra.json`). **Não comparável**: o teste não espera o overlay (12 s após o join; o overlay dura ~20 s aqui) |
| v7z_warm ultra, 1º token depois de assentar (3 execuções) | não medido antes | 0 / 45 ms; 4 / 5498 ms; 0 / 46 ms (a 2ª depende de assentar de verdade, ver abertos) |
| troca de preset ultra: tempo do overlay | backlog de ~115 compilações sem fim (ver tabela acima) | 18,6–21,7 s (teto de 20 s atingido); meta ≤12 s **NÃO atingida** nesta máquina |
| cena de entrada: assentar | — | 1,8–10,7 s após o join |
| preWarm desligado: overlay na troca | — | não aparece (pula) |
| hosp_floors, glory/blood, smoke, etc. | não rodados nesta passagem | não rodados (ver abertos) |

**Abertos (honesto)**:
1. Assentar não é robusto: programas continuam nascendo depois de a fila esvaziar (ex.: 174 → 209 depois do "feito"). São compilações disparadas pelos quadros reais (passes de pós-processamento e variantes de sombra/luz que não entram na fila). Próximo passo: enumerar esses passes (renderizar com cada passe ligado em alvo pequeno) ou prolongar o assentamento até a contagem ficar parada por mais quadros.
2. Em software GL, `compileAsync` é síncrono por lote: o processo fica bloqueado por segundos e temporizadores (overlay de 300 ms, teto de 20 s) atrasam. Por isso o overlay de troca de qualidade foi feito imediato; o teto de 20 s não corta uma compilação síncrona em andamento.
3. Moldes de VFX/sangue (`destruction/warm.js`) continuam pelo caminho antigo (`installWarm`), não pela fila. Sem a integração de Glory kills, o 1º golpe não foi medido.
4. Não rodados: tokenhitch em média/alta/baixa, hitch, spawnhitch, v7x2fix_hitch, v7z_hosp_floors (andar do hospital), v7z_glory_blood, v7s_blood, v6b_finish, smoke, v6b_token2d, v5k_gait, v7e2_creator, v5t_city, v6e_themes, v7u3_bars, v6b_horse. Motivo: tempo e carga da máquina; ficam para a próxima passagem.
5. Avisos GL (item 5): não reproduzidos com a sonda leve; nenhum `getError` novo foi adicionado (só em modo debug, não implementado).
6. Carregamento: não há overlay de carregamento preexistente no cliente (busca em `app.js`, `ui/` e `css/`); o overlay é novo, em `progressiveWarm.js`.
Arquivos: `public/js/engine/progressiveWarm.js` (novo), `public/js/engine/sceneManager.js`, `public/js/engine/renderer.js`, `public/js/ui/panels/settingsPanel.js`, `tools/qa/tests/v7z_warm.mjs` (novo). Saídas: `tools/qa/out/z3/`. Sem commit.

## Passagem Y8b (continuação do Y8: caverna, fosso, hitch, bateria) — porta 3490
Testes um por vez; saídas em `tools/qa/out/y8/` (chain_summary2.txt, hitchab/, v7y8_perf_on/off.json).

**1. Caverna (v7y_cave): PASS.** Causa: o teste mandava `token.move` com `y = 0`. A ATP da cidade fica em `y ≈ 3,99` (altura do terreno), e `areaContains` (`public/js/shared/gmAreas.js`) só aceita altura entre `y_ATP − 1,5` e `y_ATP + altura`. O cliente real envia `displayPos.y` (altura do chão), então o defeito era do teste, não da geometria. Correção: `tools/qa/tests/v7y_cave.mjs` envia `cAtp[1]`. Teste novo `tools/qa/tests/v8y_cavewalk.mjs`: a jogadora ANDA (tecla W, 3ª pessoa) de 10 m antes da ATP: entrou na caverna em **4,2 s**, PASS. Geometria não mudou (vão de 2,3 m; boca e lintel sem colisor; ATP no patamar). Altura do morro: NÃO confirmada. A medição de 0,57 m usou um anel a 9 m, ainda na saia do platô (queda de 10 m); o chão lido por `surfaceHeightAt` variou entre execuções. Não reportar "morro de 2,6 m medido".

**2. Fosso (desempenho): causa NÃO confirmada; padrão mudado para Desligado.**
- Hipótese descartada: o teste de "dentro d'água" (`containsPoint` por token) custa ~6 ms com e sem fosso (`v8y_moatab`, `wade`, `hits = 0`). Não é a causa.
- A/B da mesma página (on × root oculto, 3 pares): medianas topo 112/129 vs 107/140; rua 119/113 vs 90/111. O ruído entre medições (±20 ms) é do tamanho do efeito. Sem efeito separável do fosso nesta máquina.
- Medição final com fosso + caverna (`v7y8_perf`, grande, semente 4), mediana / p95 / pior (ms):

| Vista | Fosso + caverna | Sem fosso e sem caverna |
|---|---|---|
| Alto | 82 / 162 / 644 | 50 / 111 / 740 |
| Rua | 64 / 100 / 136 | 44 / 62 / 82 |

  Meta NÃO atingida: mediana alto +64% (meta +15%), rua +26%; p95 alto 162 ms (meta < 120).
- Mudança aplicada (fallback do coordenador): padrão **Desligado** (`ui/generatorDialog.js`: `moat: 'off'`; rótulos "Desligado (padrão)", "Automático (cidade grande, qualidade alta)", "Ligado"). `Automático` vira `off` fora de qualidade alta/ultra (`engine.settings.preset`). `build/medieval.js`: `moat` ausente = desligado; `'auto'` = só cidade grande. O rótulo em `ui/generatorDialog.js` é de outro dono: avisar o coordenador.
- Não mexi em `engine/sceneManager.js` (edição do aquecimento K2 em andamento) nem em `water/*`.

**3. Hitch da 1ª luz da vila (`v8y_hitchab`, 3 rodadas por lado, servidor reiniciado):**

| Lado | 1ª luz: programas novos / pior quadro (ms) | Setup (programas) |
|---|---|---|
| Módulos medievais bloqueados (404 em `mods/medievalCity.js`) | 7 / 53; 10 / 44; 23 / 155 | 138; 161 |
| Carregamento normal | 23 / 240; 4 / 160; 4 / 103 | 157; 183; 179 |

Atribuição: a contagem de programas se sobrepõe nos dois lados (mediana 10 bloqueado, 4 normal), então os módulos medievais NÃO explicam os ~22 programas. A variação é de carga/aquecimento global (há outros agentes na máquina). O pior quadro fica maior com o mod carregado (mediana ~160 contra ~55 ms), mas com n=3 não está atribuído. Causa do 22 de programas: não é medieval; reportar ao coordenador como item global (aquecimento de shaders).

**4. Bateria (porta 3490, `chain_summary2.txt`):**

| Teste | Resultado | Observação |
|---|---|---|
| v7y8_node (72 combinações) | pass | 0 sobreposições, 0 com desvio > 0,15 m |
| v7y_cave | pass | correção do `y` (ver 1) |
| v8y_cavewalk | pass | andando, 4,2 s |
| v7y2_city | pass | |
| v5t2_city | pass | |
| v6a_bridge (SCN=medieval) | pass | |
| v7p2_npcwater | pass | |
| v6c_areas | pass | |
| v5d_climb | pass | |
| v5d_stairs | pass | |
| v7y3_tower | pass | |
| v7y_relief | pass | |
| v7y_walk | pass | |
| v6d_torches | pass | |
| v5p_validate | **FALHOU** | `icecream:{"seed":2,"layout":"mall"}`: "cômodo vazio: Piso da cobertura (3º andar)" (2 erros). Shopping, não medieval; provavelmente do trabalho de shopping em curso (outro agente). Não investigado |
| smoke | pass | |
| hitch | pass | 1ª luz: 0 programas novos (rodada única) |
| spawnhitch | sem-pass (critério à mão) | 1º carro: 2 programas, pior quadro 64 ms; caminhão: 1 programa, 49 ms; 2º carro e tocha: 0 programas. Atende o critério |
| v7y8_perf on (fosso + caverna, explícito) | pass (sem erro de página) | ver 2: não atende a meta |
| v7y8_perf off | pass | |

Arquivos alterados nesta passagem: `public/js/ui/generatorDialog.js` (padrão e rótulos do fosso), `public/js/build/medieval.js` (`moatOn`), `tools/qa/tests/v7y_cave.mjs` (y), novos `tools/qa/tests/v8y_cavewalk.mjs`, `v8y_moatab.mjs`, `v8y_hitchab.mjs`. Sem commit.

## Pacote K3 (aquecimento com GPU real, origem dos programas, sonda GL) — PARCIAL (porta 3530 / linha de base 3531)
**Passo 1, GPU real: resolvido.** Nesta máquina o harness JÁ usa a GPU: `run.mjs` (padrão) reporta `ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 ... Direct3D11)`. `SW=1` força SwiftShader (verificado). `GPU=1` força `--use-angle=d3d11` e falha rápido se o renderer for SwiftShader. A premissa "SwiftShader" do brief não vale para este PC; números antigos só são comparáveis com o renderer string registrado.

**Medições com GPU real (ultra, cena vazia; `tools/qa/tests/k3_origin.mjs`, saídas em `out/k3/antes` e `out/k3/gpu_after`):**

| Métrica | Antes (HEAD) | Depois (K3) |
|---|---|---|
| Entrada: assentou (regra de 2 s) | 11,2 s | 13,0 s |
| Entrada: overlay (teto 20 s) | 20,0 s (teto) | 20,0 s (teto) |
| Troca para ultra: assentou | 22,4 s | 23,2 s |
| Troca para ultra: overlay | 20,0 s (teto) | 20,0 s (teto) |
| Ociosidade após assentar (4 s) | 0 programas novos | 0 programas novos |
| 1º token: programas novos | 1 (composer / ScenePass) | 1 |
| 1º token: tempo de `createEntities` | 3.682 ms | 2.969 ms (dispersão: 16 ms e 4.369 ms em rodadas anteriores) |
| Chamadas de getProgramParameter > 50 ms | 0 | 0 |

Observação: o teto de 20 s é atingido nas duas versões. Os números "antes" do teste antigo ("settled 2 quadros") não são comparáveis com a regra de 2 s.

**Origem dos programas (hook em `renderer.info.programs.push`, pilha de 26 quadros, cacheKey completa):**
- Entrada e troca de preset: os programas nascem em `renderBufferDirect`/`renderObject` dentro de `ScenePass.render` (`engine/postfx.js:33`), não na fila (`warmObject`). Após a fila esvaziar, 56–77 programas `render-path` e ~20 `composer` aparecem em rajadas de 12 s a 32 s após a troca, com a fila vazia (modo overlay, pendentes = 0).
- 1º token: o único programa novo é um MeshPhysical com a cadeia de `customProgramCacheKey` de `water/wetness.js` (`ws2b`, molhado/neve aplicado de forma preguiçosa ao material do token que entra na cena) e de `temperature/tint.js` (`tp1`). O molde `_warmTokenTemplate` não recebe esses patches, então a variante só compila na primeira renderização do token: ~3 s síncronos com GPU real. **Causa identificada, não corrigida**: exige exportar os patches de `water/wetness.js` e `temperature/tint.js` e aplicá-los ao molde (outros donos).
- Fontes de programas fora da fila que o hook confirmou: `destruction/warm.js` (agora pela fila), `_warmShaders` (agora pela fila), timers de token/auxiliares (agora pela fila quando `preWarm` está ligado).

**Mudanças de código (K3):**
- `engine/progressiveWarm.js`: assentar = fila vazia + contagem parada por **2 s** (antes: 2 quadros); `stats.capped` exposto em `window.__vttWarm`; com `preWarm` desligado, `request()` cai nos timers antigos.
- `engine/sceneManager.js`: `_tick` (varredura `_warmAt`) e o `_warmShaders` pela fila; timers de token/auxiliares só no modo antigo quando a fila cuida deles.
- `destruction/warm.js`: `warmShaders(app)` enfileira `warmShadersNow` na fila (direto se `preWarm` desligado); retorna a promessa do `warmObject`.
- `engine/glProbe.js` (novo) + `main.js` (uma linha): sonda de WebGL opt-in (`?glprobe=1` ou `localStorage vtt:glProbe=1`). Envolve getProgramParameter/linkProgram/useProgram/deleteProgram/getShaderParameter/getProgramInfoLog, chama getError e registra a primeira ocorrência por (método, erro, contexto) com pilha; marca cada contexto com a pilha de criação.
- `tools/qa/run.mjs`: `SW=1`, `GPU=1` (fail-fast), `GLPROBE=1` (flag via addInitScript; anexa `glprobe` ao JSON).

**Sonda GL (item 4):** com GPU real, os 12 avisos `GL_INVALID_VALUE: glGetProgramiv` REPRODUZEM no `v5t_city` sem SwiftShader (mesma contagem, mesmo contexto). Na rodada com a sonda (`out/k3/gl/v5t_city_probe.json`) não apareceu nenhum aviso e nenhum erro registrado; esse run deu `pass: false` (o run anterior, sem sonda, deu `pass: true`). Dois contextos foram identificados: o renderer principal (`scene-canvas`) e o do `Dice3D` (`dice/dice3d.js:28`, canvas fora do DOM). A origem NÃO foi fechada: a rodada que reproduz os avisos precisa ser repetida com a sonda, e o `pass: false` precisa ser explicado antes de atribuir qualquer coisa.

**Não feito nesta passada (honesto):** metas de 1º token ≤3 programas e <100 ms (o token ainda faz ~3 s síncronos com GPU real: falta o item de patches acima); overlay ≤12 s (bate no teto de 20 s; a compilação de ~235 programas no D3D11 leva 15–20 s); programas `render-path` do preset após a fila (causa por objeto não identificada); 1º carro, lanterna, andar do hospital, golpe de glory kill e a bateria completa (não rodados). `readme_perf.md` não atualizado.

## Pacote K4 (aquecimento, GPU real: A, B, C, D) — PARCIAL (porta 3580)
**Mudanças**: `engine/sceneManager.js` `warmTokenNow`: espera a mídia do molde (até 3 s) e emite `token.media` (e `model.loaded`) no molde, o mesmo evento de um token real, antes do `warmObject`; assim os remendos ws2b (molhado) e tp1 (tingimento), e os de ferimentos/lama, entram no molde. `characters/import/glbImport.js` `prewarm`: emite `model.loaded` com uma vista falsa no modelo GLB antes do `warmObject` (sem isto, o material do modelo compilava sem o remendo).
**Achado sobre o K3**: o molde JÁ recebia ws2b/tp1 nesta sessão (a patch chegava por `token.media`, depois de uma espera fixa de 600 ms), então o K3 "o molde não recebe o patch" não se reproduziu em ultra: 0 programas novos no 1º token antes e depois.

| Métrica (GPU real, RTX 4060 D3D11) | Antes | Depois |
|---|---|---|
| 1º token imagem, ultra (`k3_tokframes`) | 0 programas, 77 ms de criação | 0 programas, 16 ms (`k4_tplprobe`) |
| 1º token imagem, alta | — | **1 programa** (MeshPhysical, `ScenePass.render`, composer), pior quadro 1103–1230 ms |
| 1º token imagem, média | — | 1 programa, criação 794 ms (`k3_origin` média) |
| 1º token GLB (`v7z_glb_perf`) | 1 programa, pior 0,85–1,6 s (relato do modelo 3D) | **0 programas, pior 76 ms**, pass |
| v7z_warm (C_token) | — | 1 programa, pior 1491 ms: **pass:false** (critério de programa novo) |

**Não resolvido**: o programa novo do 1º token imagem (alta/média) NÃO vem do molde: nasce no `ScenePass.render` (`postfx.js:33`) com chave `physical,STANDARD,...` sem a cadeia de patches; ainda sem o objeto de origem.
**B (programas tardios)**: a origem é a própria fila: `sceneManager.js` (`warmObject`, `compileAsync`), passes do composer (`GTAOPass`, `FullScreenQuad`), `VTTSSRPass._warmAlpha` (`postfx.js:247-248`), `lightVolumes.js` (272/276/476) e `fxcore.js:500`. Com a fila já assentada, o teste de ociosidade (4 s) deu 0 programas novos; o que aparece "depois" é backlog que ultrapassa o teto de 20 s.
**C (overlay, GPU real)**: entrada 20,0 s (teto) nas duas rodadas de ultra; troca para ultra: 20,0 s (teto, 242 programas); média: troca 8,9 s sem teto (meta ≤8 s: quase); alta: entrada 18,1 s, troca 2,5 s (assentou). Os tempos variam muito entre rodadas (alta: 8,9 e 18,1 s). Meta NÃO atingida em ultra. Não foi feita redução de variantes nem ajuste de `_gateMax` (driver-bound: ~100 ms/programa efetivo).
**D (avisos GL)**: 5 rodadas de v5t_city com sonda leve (`tests/k4_delprobe.mjs`: programas criados/apagados por contexto, null, de outro contexto, contexto perdido, e as 8 entradas de programa): **0 chamadas com argumento inválido** registradas, e nº de avisos 12, 24, 12, 0 entre rodadas (intermitente). Nenhum `loseContext` chamado nessas rodadas. Origem NÃO fechada. Candidatos lidos mas não confirmados: `characters/import/gl.js:263` (loseContext), `ui/panels/arsenalPanel.js:447` (forceContextLoss), `engine/dice/dice3d.js` (WebGLRenderer com canvas anexado ao container; `dispose()` chama `renderer.dispose()`). `isReady()` de three.js (linha 7156) chama `getProgramParameter` no programa fechado em `destroy()`, mas a sonda não viu isso.
**Pass:false da sonda K3 (GLPROBE)**: a sonda antiga chamava `getError()` após cada chamada de programa; o custo fez as etapas `live` e `lod` do v5t_city não concluírem (`out.live` indefinido), não um erro GL. Sonda leve (K4) não muda o resultado do teste.
Testes rodados: k3_tokframes (ultra, alta), k4_tplprobe (ultra, alta), k3_origin (ultra, média, alta), v7z_glb_perf (GPU), v7z_warm (GPU), v5t_city (com a sonda leve, 5 rodadas; sem GLPROBE). **Não rodados nesta passagem**: tokenhitch, hitch, spawnhitch, v7x2fix_hitch, v7z_hosp_floors, v7z_glory_blood, v7s_blood, v6b_finish, smoke, v6b_token2d, v5k_gait, v7e2_creator, v6e_themes, v7u3_bars, v6b_horse.
Arquivos novos: `tools/qa/tests/k4_tplprobe.mjs`, `tools/qa/tests/k4_delprobe.mjs`. Saídas: `tools/qa/out/k4/`. Sem commit.

## K7 (retomada da regressão V5 a V7, triagem e medições) — porta 3470 / baseline 3480

**Regressão**: 122 testes do `v5v_creative` ao `v6e_lineup` (sem `v6c_areas`, falha preexistente): 111 pass, 8 FALHOU, 2 erro-script, 1 sem-pass. Linhas em `tools/qa/out/final/RESUMO.txt`.

**Triagem** (cada falha rodada na árvore atual e no baseline `af8b62f`, exportado com `git archive` numa pasta do scratchpad):
- **Preexistentes** (falham igual no baseline): `v5c_time`, `v5e_signs`, `v5f_gen`, `v5i_books`, `v5l_ink`, `v5v_creative`, `v5w_sound`, `v5t2_puzzle`, `v6a_ice`, `v6e_feudal`, `v6f_geo`, `v7c2_sheet`, `v7c2b_sheet`, `v7p4_guard`, `v7u3_sound`.
- **Só falhavam na árvore atual: o teste contra o comportamento atual (código do jogo sem mudança)**:
  - `v5u_dnd`: o seletor `.cc2 button.primary` pegava o toggle "🧍 Procedural" (o modo ativo usa `primary`, o mesmo marcador que o `v7z_glb_anim` exige), não o Salvar. Trocado por `.cc2-actions button.primary`. A Tiferino também falhava pelo localizador com regex ("Can't query n-th element"): trocado por clique por texto exato, com espera da grade.
  - `v5l_hitch`: o teste media logo após o setup, antes de o aquecimento de fundo (K7) assentar. Sem esperar, a 1ª luz da lanterna cria 22 programas novos e o pior quadro é 22 ms, com o aquecimento ainda pendente (o assentamento levou 13,2 s no alta). Agora chama `settleWarm`. Passa no alta e no media.
  - `v7r_move`: o overlay "Preparando gráficos" (K3/K7) aparece logo depois do login (`warmOverlayBefore=true`) e bloqueia o primeiro arrasto por cerca de 4 s; o chase ficou sem movimento em duas rodadas. Agora espera o `settleWarm` antes do chase, como o jogador. Passa; o destino final (9,738) é igual ao do baseline.
  - Esses três são comportamento do aquecimento progressivo (K3/K7) que o teste não esperava. Nenhum código do jogo foi alterado para eles.
- Tentativa descartada: mudar a classe do toggle do Modelo 3D quebrava `v7z_glb_anim` (`pickerOk` usa `primary` como estado ativo). Revertido; `public/js/mods/glbimport.js` sem diff contra o HEAD.

**Medições** (settle antes de medir; uma execução por preset, não média; hitch = ≤3 programas novos e pior quadro <100 ms):

| Medida | Alta: pior quadro / programas novos | Media: pior quadro / programas novos |
|---|---|---|
| Primeiro token (tokenhitch) | 20 ms / 0 | 19 ms / 0 |
| Lanterna, 1ª vez (v5l) | 15 ms / 2 | 11 ms / 0 |
| Carro, farol 1ª vez (v5l) | 17 ms / 0 | 13 ms / 0 |
| Pisos, troca de andar (v7z_hosp_floors, 6 passos) | 35 ms / 0 | 21 ms / 0 |
| Primeiro golpe com tinta (v5l) | 22 ms / 0 | 25 ms / 0 |

Tempo de assentamento medido por `settleWarm`: 13,2 s (alta) e 3,1 s (media) no hitch da lanterna; 2,1 s no token; 18,1 s e 14,2 s no teste de pisos. Todos os critérios de hitch atendidos.
