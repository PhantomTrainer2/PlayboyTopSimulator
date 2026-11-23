# V8 W2 — pacote C (vilas e cidade medieval): relatório parcial

## O que mudou (entregue)
- **Feirinhas (castleAssets.js, medieval.js)**: a tenda `market-tent` ganhou mostruário por tipo de loja (`tentStock`):
  açougue (carcaças, tábua, linguiças), ferraria (bigorna, espadas, elmos), boticário (frascos, pilão), peixe (gelo, peixes),
  taverna ambulante (canecos, barril); tipos antigos (frutas, pães, tecidos, cerâmica) mantêm o visual.
  Nove tipos de tenda (`tentGoods`), sorteados por cidade (`R.shuffle`), com mercadoria própria (`stallGoods`: açougue,
  boticário, ferraria, taverna, além dos antigos).
- **Feirante**: passou de `-0,75 m` (atrás das caixas, dentro da tenda) para `-0,2 m` do centro, logo atrás do balcão.
  Conferido no teste: 0,2 m de cada tenda, um feirante por tenda.
- Mesclagem de barracas: a tenda já era montada com `CM` (um mesh por material por chave em cache); não foi aplicado
  `mergeStatic` adicional (ganho esperado baixo; não medido isoladamente).

## Não entregue (fora do orçamento ou não iniciado)
- **Torres do portão do castelo entráveis**: testado (duas `buildTower` 7 m, 2 andares, parede da frente cortada).
  Custo medido sem NPCs: mid +112 draw calls (+15%), street +186 (+29%), acima do limite de +3%. Revertido.
  Falta: fundir o custo (mergeStatic/fusão de peças da mobília) antes de reintroduzir.
- Torrinhas do torreão (4 cones) e as cascas `castle-tower` continuam vazias (sem conteúdo).
- Tipos novos de sala (sino, balista, alojamento com camas e baús) e terraço andável: não feitos.
- Ponte levadiça com colisão e servidor autoritativo: não feita.
- Fosso: a água já existe (`moat`), mas o padrão é `'off'` (decisão V8-Y em generatorDialog.js:263). Não alterado.
- Caverna no morro: já existe (medieval.js ~929-976 + caveLink.js). Não verificada em tela.
- Vila assombrada com relevo: não iniciada (gerador fora do escopo).

## Testes e números (medieval-city, medium, Q=media, N=60, GPU real)
Linha de base (antes) / depois da feirinha (só a tenda):
| seed | ents base | ents depois | calls top | calls mid | calls street | programas |
|---|---|---|---|---|---|---|
| 1 | 4401 | 4491 (+2,0%) | 596 → 597 | 730 → 721 | 639 → 653 (+2,2%) | 231 → 227 |
Seeds 2 e 3 de base: ents 4492 / 4681, calls mid 714 / 709, street 613 / 641. Não remedidas após a mudança.
Erros de console: 0 em todas as execuções.

- `tests/v8w2_C_market.mjs`: 6 tendas, 6 tipos distintos de loja, 9 feirantes no total, distância tenda-feirante 0,2 m,
  print `out/v8w2C_market/market.png` (vi o print: feirantes atrás do balcão nas duas tendas visíveis).
- Testes antigos (v5p_validate, v6e_themes, v7t_city, v5t_city, smoke): NÃO executados nesta rodada (falta de tempo).

## Limitações
- Só a parte de feirinhas está entregue e medida; o resto do pacote C continua aberto.
- Medições de ms são ruidosas; contagem de draw calls é a referência.

## Atualização (rodada 2)
- Feirinhas remedidas, v9p_base medieval-city medium, Q=media, N=60 (base → depois, draw calls top/mid/street; ents):
  s1: 596/730/639 → 597/721/653 (+0,2% / -1,2% / +2,2%); ents 4401 → 4491 (+2,0%)
  s2: 593/714/613 → 569/750/649 (-4,0% / +5,0% / +5,9%); ents 4492 → 4571 (+1,8%)
  s3: 582/709/641 → 589/703/656 (+1,2% / -0,8% / +2,3%); ents 4681 → 4772 (+1,9%)
  Média: top -0,5%, mid +0,7%, street +3,5%. A variação de s2 vem do sorteio de tendas (R.shuffle muda o RNG do
  resto do mapa); não é só geometria da tenda. Street passa de +3% em média: a meta não foi batida nesta etapa.
- Renomeação: tests/v8w2_C_market.mjs (feito).
- v7y_cave (medium, seed 3): PASS. Todos os checks verdadeiros: caveLinked, caveScene, hillEntrance, moatBridges,
  moatFlat, toCave, backCity, gmSees, noErrors. Entrada ATP 1 → caverna (sD3Ylc7oG), saída ATP 2 → cidade.
- v7y8_node: 37/37 OK (sem sobreposição de pegadas; posições e alturas dentro do limite).
- NÃO feitos nesta rodada: torres com fusão de mobília (item 1), ponte levadiça com colisão e servidor (item 2),
  verificação do fosso ligado em tela (item 3), v8y_cavewalk, v5p_validate, v6e_themes, v7t_city, v5t_city, smoke,
  e a vila assombrada com relevo (item 5). Motivo: o escopo restante é grande e cada execução de QA levou ~4 min;
  não consegui fechar com números reais antes do limite desta rodada.
