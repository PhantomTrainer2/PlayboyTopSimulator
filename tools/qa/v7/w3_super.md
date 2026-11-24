# W3 item 28: supermercado por seções (teste automático)

Teste: `tools/qa/tests/w3_super.mjs` (Node, sem navegador). Gera `market-big` (supermercado avulso, estilo moderno,
salão de `public/js/places/superFloor.js`) para as sementes 1, 2 e 3, nos tamanhos médio e grande. Saída bruta:
`tools/qa/out/w3super/now.json`.

## Resultado

| Tamanho | Semente | Entidades | Corredores | Seções nomeadas (de 14) | Seções faltando | Caixas | Gôndolas | Forno/pão | Lado da cena (m) |
|---|---|---|---|---|---|---|---|---|---|
| médio | 1 | 273 | 10 | 11 | SNACKS E DOCES, FARMÁCIA, BRINQUEDOS | 7 | 110 | 1 | 62 |
| médio | 2 | 274 | 10 | 11 | SNACKS E DOCES, FARMÁCIA, BRINQUEDOS | 7 | 110 | 1 | 62 |
| médio | 3 | 274 | 10 | 11 | SNACKS E DOCES, FARMÁCIA, BRINQUEDOS | 7 | 110 | 2 | 62 |
| grande | 1 | 344 | 13 | 13 | CONGELADOS | 7 | 169 | 3 | 68 |
| grande | 2 | 344 | 13 | 13 | CONGELADOS | 7 | 169 | 2 | 68 |
| grande | 3 | 346 | 13 | 13 | CONGELADOS | 7 | 169 | 3 | 68 |

Médias: médio 10 corredores, 110 gôndolas, área 3844 m²; grande 13 corredores, 169 gôndolas, área 4624 m².

## Critérios

- Caixas presentes em todas as linhas: sim (7 por mapa).
- Grande > médio em corredores, gôndolas e área: sim.
- Todas as seções nomeadas em todas as linhas: **não**.
- Teste: `pass = false`.

## Achados (não corrigidos, conforme o plano)

- O número de corredores é o que decide as seções. `superFloor.js` escolhe `rows = clamp(floor(span/2.1), 3, 14)` seções
  espalhadas pela lista. Com 10 corredores somem SNACKS E DOCES, FARMÁCIA e BRINQUEDOS; com 13 some CONGELADOS. O
  comentário do gerador ("se couberem menos corredores, todas as categorias continuam aparecendo") não se confirma.
- A farmácia existe como balcão com farmacêutico no médio, mas sem placa "FARMÁCIA" nas sementes testadas.
- Padaria, pet shop, eletrônicos e bebidas aparecem nomeados em todas as seis linhas.
- Lado da cena medido por `scene.bounds.size` (cena quadrada).

Para fechar o item: aumentar o número de corredores no médio, ou garantir que as seções obrigatórias (farmácia, congelados,
brinquedos) entrem sempre. Decisão de layout fica com o dono.
