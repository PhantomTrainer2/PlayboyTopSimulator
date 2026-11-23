# W2: v7y2_city, prédios com piso no nível do terreno (0,157 m)

## Conclusão
É **regressão real**, não tolerância do teste. O desvio de 0,157 m do seed 3 é o caso mais leve de um problema
que aparece em 8 das 24 combinações (8 sementes × 3 tamanhos) no estado atual. No HEAD, as mesmas 24 passam
(pior 0,068 m).

Causa: a mudança em `public/js/build/medieval.js` (trabalho W2 de torres, portões, tendas, ponte levadiça) muda
o layout da cidade. Isso expõe a fragilidade do platô de `fitMedievalRelief` (`medievalRelief.js`): o platô de um
prédio usa a média do terreno sob a pegada, e um vizinho ou uma torre com platô em outra altura sobrescreve parte
da pegada. A parte do `medievalRelief.js` atual que mais contribui é o ramo `fpE` (torre entrável: platô da pegada
inteira + 1 m), mas desligá-lo sozinho não zera as falhas no estado atual (ver abaixo).

Os três arquivos citados no pedido (`establishments.js`, `terrain.js`, `gen.js`) não são a causa: cada um,
aplicado sobre HEAD, dá 0 falhas em 24 combinações (pior 0,068 m).

**Nenhuma correção foi aplicada.** Não achei uma correção mínima verificada em todas as sementes. Por isso
`v7y2_city` continua reprovando e o código do jogo não foi alterado.

## Medições
### Navegador: `v7y2_city` (medium, seed 3, hills), 2 rodadas
| Rodada | Prédios | Pior desvio | Pior prédio | Outras conferências |
|---|---|---|---|---|
| 1 | 72 | 0,15647 m | estab-mwrzh3dp003zpm2x | todas pass |
| 2 | 72 | 0,15647 m | estab-mwrzimpm003zmt3u | todas pass |

O desvio é estável (mesmo valor nas duas rodadas; o id muda porque é gerado a cada criação). JSON em
`tools/qa/out/w2y2_r1.json` e `tools/qa/out/w2y2_r2.json`.

### Node (`tests/v7y8_node.mjs`, sem navegador): 8 sementes × small/medium/large, variante default
| Estado | Falhas (> 0,15 m) | Pior desvio |
|---|---|---|
| HEAD | 0 de 24 | 0,068 m |
| Atual (working tree) | 8 de 24 | 1,38 m |

Falhas no atual: small s4 (0,568), medium s2 (0,184), medium s3 (0,156), medium s4 (1,38), medium s8 (0,21),
large s1 (0,718, casa), large s5 (0,246), large s7 (0,184).
O pior prédio do medium s3 é uma joalheria (`estab-…`), não a boate.

### Bisseção (HEAD + um conjunto de arquivos atuais, 24 combinações)
| Conjunto | Falhas | Pior |
|---|---|---|
| Nenhum (HEAD) | 0 | 0,068 |
| Todos os 68 arquivos alterados | 8 | 0,718 |
| `establishments.js` | 0 | 0,068 |
| `terrain.js` | 0 | 0,068 |
| `gen.js` | 0 | 0,068 |
| `medieval.js` | 9 | 0,976 |
| `medievalRelief.js` | 4 | 0,718 |
| metade 1 (34 arquivos) | 8 | 0,718 |
| metade 2 (34 arquivos) | 0 | 0,068 |

Controle: HEAD com uma única chamada extra de `R.next()` (só muda o sorteio) dá 1 falha (0,469 m). Ou seja, o
algoritmo antigo já é um pouco frágil, mas isso não explica 8 de 24.

### Experimentos de correção (não aplicados)
| Experimento | Falhas | Pior |
|---|---|---|
| Ramo `fpE` desligado, sobre HEAD `medieval.js` | 0 | 0,071 |
| Ramo `fpE` desligado, árvore atual inteira | 9 | 0,976 |
| `fpE` com margem 0 | 24 | 0,952 |
| `fpE` com margem 1 m só se o vizinho estiver longe | 8 | 0,737 |
| Torres antes dos prédios na ordem do platô | 8 | 0,718 |
| Sem o `R.shuffle` das tendas | 9 | 0,668 |

## Arquivos
- Nenhum arquivo do jogo foi alterado.
- Este relatório: `tools/qa/v7/w2_v7y2_city.md`.
- Testes de fundo (scratch, fora do repo): cópias em `/tmp/w2y2_*`.

## Próximo passo sugerido
1. Instrumentar `fitMedievalRelief` (em cópia): listar, para o pior ponto de cada caso, os pads sólidos que o
   cobrem, a ordem de inserção e a altura de cada um. Isso separa "sobrescrita por ordem" de "vazamento na grade".
2. Só então escolher a correção, e validar nas 24 combinações (meta: 0 a 1 falha, como o controle), no
   `v7t_city`/`v5p_validate` e no teste do C2 (corner do salão da torre ~5 m abaixo do piso; ver `v7/w2_C2.md`).
3. Não ajustar o limite de 0,15 m: os valores de 0,5 a 1,4 m não são arredondamento.

## Atualização: tentativa de correção (não concluída)
Pedido do coordenador: corrigir com o mínimo, validar com varredura (meta 0 falhas, pior ≤ 0,15 m), v7y2_city,
v5p_validate, v7t_city, v8w2_C_village_node / drawbridge_node e cidade seed 2.

Tentativa: re-nivelar o miolo de cada prédio por último (`levels` em `medievalRelief.js`, pad sólido sem queda,
após todos os platôs).
| Variante | Falhas (24) | Pior |
|---|---|---|
| Miolo exato (parede a parede) | 8 | 1,38 m (igual ao atual) |
| Miolo + 0,8 m (uma célula da grade) | 9 | 0,378 m (torre) |

Diagnóstico do pior caso (medium s4, estab, pior ponto): o ponto está na borda sul do miolo (lz = -hd), a 4 m de
uma torre. O terreno lido é 3,46 m, o piso 2,08 m. A grade de tiles tem ~0,80 m, e a interpolação bilinear na
borda mistura células de fora (platô da torre, mais alto). O re-nivelamento de miolo exato não muda nada; com
margem de 0,8 m a torre passa a ser o pior caso. Ou seja: o problema é o platô vizinho mais alto encostado na
borda, não apenas a ordem de sobrescrita.

Estado final: `medievalRelief.js` restaurado ao estado anterior (sem o re-nivelamento). Varredura: 8 falhas, como
antes. Nenhum arquivo do jogo tem alteração desta rodada. Não rodei v7y2_city, v5p_validate, v7t_city, C_village,
drawbridge nem seed 2: sem correção verificada não há o que validar, e o lock do navegador (pid 31452) é de outro
agente.

Próximo passo: corrigir a borda entre platô de torre e prédio vizinho (por exemplo, o platô da torre não deve
subir além do próprio miolo quando há prédio encostado a menos de 1,6 m), ou mudar a grade/interpolação na borda
dos platôs. Ambos mexem no terreno; precisam de validação visual no navegador antes de aplicar.

## Decisão do coordenador: caminho de posicionamento (não executado)
Pedido: folga de ~2 m entre platô de torre e pegada de prédio (ou limitar a altura do platô da torre < 1,6 m
quando encostada a prédio), sem mexer em grade/terreno, com contagem de torres dentro do orçamento e validação
completa com screenshot.

Estado: não implementado nesta rodada. A folga exige mudar a ordem de colocação de torres e prédios em
`medieval.js` (torres são geradas antes da planta dos prédios da cidade), e o limite de altura muda o piso da
própria torre, que o teste também mede. Nenhum dos dois foi testado. Medição de apoio: a tentativa de re-nivelar
o miolo dos prédios não resolveu (8 falhas; com margem de 0,8 m, 9 falhas), o que indica que a causa é a borda
do platô da torre encostado, não a ordem.

Estado do repositório: `medievalRelief.js` e `medieval.js` sem alteração desta rodada (o diff de 20 linhas de
`medievalRelief.js` é o das rodadas anteriores). Varredura Node atual: 8 falhas em 24, pior 1,38 m.
Não rodados nesta rodada: v7y2_city, v5p_validate, v7t_city, v8w2_C_village_node, drawbridge_node, screenshot.

## Correção aplicada (rodada final, posicionamento)
Causa real (medida, não suposta): não era o platô da torre nem a grade. As torres do portão do castelo
(W2, `buildCastle`, `torre-…-portao-*`) e as torres da muralha tinham pegada (footprint) maior ou não reservada
em `used` (a ocupação da cidade): a torre da muralha ocupa ~11,3 m (reserva antiga: 8 m) e a torre do portão do
castelo não tinha reserva. Assim um prédio nascia a 0,27 m da pegada; o platô sólido da torre (pegada + 1 m) cobria
a margem do prédio e um nó da grade na borda pegava a altura da torre (4,32 m sobre piso de 2,08 m).

Correção (só posicionamento; grade, shaders e número de torres inalterados):
- `public/js/build/medieval.js`: toda torre (castelo e muralha) reserva a pegada real (`footprint`) + 0,2 m em
  `used` (antes: só a torre da muralha, com 8 m). Com a folga de 1,8 m dos prédios (`BLDG_GAP`), há ~2 m entre a torre e
  a parede do prédio.
- `public/js/build/medievalRelief.js`: sem mudança líquida (testei margem de 1,0 m e voltei a 0,8 m: não era necessária).

Medições (Node, `tools/qa/tests/v7y8_node.mjs`, variante default, 8 sementes × 3 tamanhos):
| Estado | Falhas (> 0,15 m) | Pior desvio |
|---|---|---|
| Antes (atual, W2 sem correção) | 8 de 24 | 1,38 m |
| Depois | 0 de 24 | 0,017 m |
Variantes fosso_caverna e sem_fosso_caverna também: 0 de 24 cada (72 de 72 no total).

Custo conhecido (trade-off): em cidades pequenas há menos casas. Nº de construções (de 24 combinações, "placed"):
small s1 20→13, s2 23→16, s4 23→18, s5 21→20, s8 23→18; medium e large variam no máximo −1 construção. Número de
torres não mudou (26/16/30/… iguais). Reservar só as torres do castelo (sem as da muralha) não basta: dá 4 falhas.

Testes (rodada final):
- Node: v7y8 (72/72), v8w2_C_drawbridge_node 20/20 pass.
- Node: v8w2_C_village_node: village OK; horror-village seed 2 falha (3,1% de paredes fora do contato, limite 2%).
  Mesmo resultado com a reserva original: falha pré-existente, não causada por esta correção. Não corrigido aqui.
- Navegador (v7y2_city medium seed 3 hills, 2 rodadas): pass, incluindo "prédios com piso no nível do terreno (≤ 0,15 m)".
- Navegador: v5p_validate pass; v7t_city pass.
- Visual: `tools/qa/out/w2fix/v7y2_r1/c_top.png` e `c_street.png` (torres, prédios em platôs planos, sem platôs estranhos).
