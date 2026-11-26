# W3 item 28: supermercado por seções (teste automático)

Teste: `tools/qa/tests/w3_super.mjs` (Node, sem navegador). Gera `market-big` (supermercado avulso, estilo moderno,
salão de `public/js/places/superFloor.js`) para as sementes 1, 2 e 3, nos tamanhos médio e grande. Saída bruta:
`tools/qa/out/w3super/now.json`.

## Mudança (pedido do dono: médio e grande com as 14 seções)

- `public/js/build/establishments.js`, `genMarket`: a profundidade do supermercado avulso (`huge`, sem lote da cidade)
  passou de 34 para 44 m (médio) e de 40 para 48 m (grande). O salão interno fica com span ≥ 29,4 m, então
  `rows = floor(span/2.1)` chega ao teto de 14 seções. O passo de 2,1 m dos corredores não mudou.
- Pequeno (28 m) e o lote da cidade (`o.place`, 19,5 a 25,5 m) não mudaram.
- Teste restaurado: `allSectionsNamedPerRow` exige as 14 seções em médio e grande.
- Conflito registrado: "grande > médio em corredores" não é possível com o teto de 14 seções (ambos dão 14). O check
  virou `largerHasAtLeastCorridors` (>=). Gôndolas e área continuam estritamente maiores no grande.

## Resultado (node, sementes 1-3)

| Tamanho | Semente | Entidades | Corredores | Seções nomeadas (de 14) | Faltando | Caixas | Gôndolas | Lado da cena (m) |
|---|---|---|---|---|---|---|---|---|
| médio | 1 | 328 | 14 | 14 | nenhuma | 7 | 154 | 69 |
| médio | 2 | 325 | 14 | 14 | nenhuma | 7 | 154 | 69 |
| médio | 3 | 329 | 14 | 14 | nenhuma | 7 | 154 | 69 |
| grande | 1 | 364 | 14 | 14 | nenhuma | 7 | 182 | 73 |
| grande | 2 | 360 | 14 | 14 | nenhuma | 7 | 182 | 73 |
| grande | 3 | 364 | 14 | 14 | nenhuma | 7 | 182 | 73 |

Antes da mudança: médio 273/274 entidades, 10 corredores, 110 gôndolas, lado 62 m; grande 344/346, 13 corredores,
169 gôndolas, lado 68 m.

Crescimento (médias):

| Tamanho | Entidades | Corredores | Gôndolas | Área (m²) |
|---|---|---|---|---|
| médio | 273,3 → 327,3 (+20%) | 10 → 14 (+40%) | 110 → 154 (+40%) | 3844 → 4761 (+24%) |
| grande | 345,7 → 362,7 (+5%) | 13 → 14 (+8%) | 169 → 182 (+8%) | 4624 → 5329 (+15%) |

O grande cresce pouco em entidades porque já tinha 13 corredores; ganha só um corredor e a área aumenta.

## Critérios (node)

- `allSectionsNamedPerRow`: sim (médio e grande, 14 seções em todas as sementes).
- `oneSectionPerCorridor`: sim.
- `checkoutsPresent`: sim (7 caixas por mapa).
- `largerHasAtLeastCorridors`: sim (14 >= 14). Estritamente maior: não, por causa do teto de 14.
- `largerHasMoreArea`, `largerHasMoreShelves`: sim.
- `pass = true`.

## Navegador (servidor de teste 3780, um teste por vez)

- `v7w1e_probe`: pass true. Grande: 363 entidades, 14 corredores, 14 seções nomeadas, sem erros de console.
- `v7w1e_perf` (grande), antes e depois, mesmo teste, servidor de linha de base = cópia com o `establishments.js` do HEAD:

  | Versão | Entidades | Gôndolas | Frame (fora / cima / corredor) | Frame p90 | Draw calls | Triângulos |
  |---|---|---|---|---|---|---|
  | antes (HEAD) | 347 | 169 | 6,9 / 7,1 / 7,0 ms | 7,8 / 9,6 / 8,4 ms | 1322 / 1362 / 902 | 1,55 / 1,56 / 1,17 M |
  | depois | 363 | 182 | 6,9 / 7,1 / 6,9 ms | 7,8 / 9,4 / 8,1 ms | 1402 / 1190 / 842 | 1,59 / 1,58 / 1,06 M |

  O frame não muda de forma mensurável (ruído de medição). Draw calls variam de -13% a +6% por vista e os triângulos
  ficam iguais ou menores (o grande vai de 13 para 14 corredores; as gôndolas sobem 8%). O médio não foi
  medido no navegador; em gôndolas e entidades o médio cresce 40% e 20% (node).
- `v8w2_D2_audit` (médio, sementes 1-3): pass true. `market-big` com 14 corredores, as seis seções nomeadas
  (PADARIA, PET SHOP, ELETRÔNICOS, FARMÁCIA, HORTIFRÚTI, AÇOUGUE) em todas as sementes, 324 a 329 entidades.
  `market-small` inalterado (68 a 71 entidades).

## Cidade (lote, sem mudança)

- A cidade passa `o.place`, então o ramo `huge` não roda e o lote do supermercado segue com 19,5 a 25,5 m de
  profundidade. Geração `city` (node, médio, sementes 1-3) sem erro: 3811/3737/3761 entidades, 4 corredores por mapa.
- Prova de que a cidade não mudou: assinatura determinística (contagem de primitivas e posição/tipo dos 29 prédios)
  da cidade nas sementes 1-3 é idêntica entre o `establishments.js` do HEAD e o atual. Os hashes brutos das entidades
  não servem porque o gerador da cidade tem aleatoriedade fora da semente (ids e outros campos mudam a cada execução).
- Não foi feita checagem geométrica de colisão entre prédios da cidade: a varredura por AABB de `groupId` deu
  sobreposição espúria (grupos com entidades fora da pegada), então não serve como medida.
- Limitação: o supermercado dentro da cidade continua com 4 corredores (lote pequeno). Dar as 14 seções também lá exige
  um lote maior, com risco de colisão com os prédios vizinhos. Decisão fica com o dono.

## Achados

- O número de corredores decide quais seções aparecem (`superFloor.js` usa as primeiras `rows` da lista de
  prioridade). Com 14 corredores as 14 seções aparecem; a ordem de prioridade fica como fallback para tamanhos pequenos.
- A farmácia aparece nomeada (FARMÁCIA) em todos os mapas médios e grandes testados.
