# W3: tráfego cyberpunk (pico do servidor, variedade de voadores, lancha)

Testes: `tools/qa/tests/v7z_traffic.mjs` (navegador, C1 a C9), `tools/qa/tests/v7z_traffic_sim.mjs` (Node, colisão
C4a a C4f), `tools/qa/tests/v8w2_E_engines.mjs` (navegador, motor da lancha, moto e avião, caminhão).
Servidor de teste: porta 3821 (`tools/qa/server.ps1`). Máquina compartilhada com outros agentes (16 núcleos).

## 1. Pico do tick no servidor

Pedido: pico de 146 ms no `traffic.stats` (scanMaxMs 145,8 e stepMaxMs 146) com média de 2,4 ms. Meta: pico < 30 ms.

Medição (instrumentação temporária, já removida):
- Tempo de cada fase do tick (varredura, criação de carros, índice por aresta, buffers, passo, voadores e quadro) e
  pausas de coletor de lixo (`PerformanceObserver` de `gc`) com registro do horário.
- Simulação em Node da cena cyberpunk média (semente 4, 391 paredes, 202 portas, 2833 props, grafo de 64 nós e 140
  arestas): tick médio 0,13 ms, p99 1,3 ms, máximo 5 ms (600 quadros). Varredura 1 a 2 ms, mesmo quando a grade de
  paredes é refeita (parede criada ou apagada): 1,8 ms. O pico de 146 ms não aparece em Node.

Rodadas no navegador (`traffic.stats` do servidor, acumulado desde o início do processo):

| Rodada | média (ms) | pico do tick (ms) | pico da varredura | pico do passo | pico do cliente (com tráfego / sem) |
|---|---|---|---|---|---|
| Antes (código original) | 0,38 | 9,4 | 6,3 | 0,7 | 294 / 37 (C9 a/b) |
| Depois, 1ª rodada (com `byEdge` reaproveitado: ver abaixo) | 1,21 | 200,9 | 24,3 | 106,4 | 655 / 614 |
| Depois, 2ª rodada (código final) | 0,54 | 31,0 | 5,1 | 0,7 | 377 / 282 |

Leitura: o passo e a varredura medidos em separado ficam baixos (até 0,7 ms e 5 ms) nas rodadas em que o pico
do tick chega a 31 ms, então o resto do pico não está nessas fases do código do tráfego. Os picos de 106 a 200 ms
no passo acontecem com o navegador de teste também rodando (quadros do cliente de 280 a 700 ms mesmo com o tráfego
desligado), ou seja, parada do processo por disputa de CPU ou pausa do coletor de lixo. Não foi possível separar as
duas causas com a medição disponível; o pico não é reproduzível em Node (máximo de 5 ms).

Mudança aplicada (pequena e sem efeito no comportamento): `st.byEdge` é reaproveitado entre quadros (esvazia as
listas em vez de criar E arrays a cada 100 ms). Não muda o resultado da simulação; reduz o lixo por quadro.

Resultado: pico < 30 ms **não** garantido nas rodadas com o navegador de teste rodando (31 ms na última). A média
ficou em 0,4 a 0,5 ms, bem abaixo de 2 ms.

## 2. Variedade dos voadores

- Antes: modelo e cor sorteados por `Math.random` (sem memória); com densidade padrão (2 voadores) dois vizinhos
  podiam repetir tipo e cor.
- Agora (`pickVariant` em `server/mods/cyberTraffic.js`): modelo e cor são sorteados entre os índices menos usados
  pelos voadores da cena. Com 7 modelos e 12 cores, vizinhos só repetem quando não há mais índice livre.
- Verificação em Node (50 cenas, densidade 1, até 3 voadores por cena): 7 modelos distintos no primeiro voador
  sorteado; 0 pares de voadores com mesmo modelo e cor (134 pares).
- Cliente: não mudou. `public/js/mods/cyberTraffic.js` já usa 6 formas distintas (`sedan` aparece duas vezes em
  `KINDS`, índices 0 e 6) e 12 cores em materiais compartilhados. Nenhum shader ou malha nova, 0 draw calls a mais.
- `CAP_FLY` continua 6. Densidade padrão continua dando 2 voadores; a variedade vale para qualquer quantidade.
- Cabeçalho de `server/mods/cyberTraffic.js` atualizado (voadores desviam de torres, param atrás de token e de outro
  voador e variam modelo e cor).

## 3. Lancha (motor visível)

- `public/js/vehicles/models.js` (`speedboat`) já tem `engineBay` (motor `marine`, `hideOnly`, `hide: ['outboard']`,
  zc -3,6): o motor de popa de série some e o motor de inspeção aparece na popa, girando com o leme. Caminhão
  (`trucks.js:261`), moto (`moto.js:172`) e lancha seguem o mesmo padrão. Nenhum código novo foi necessário.
- `tools/qa/tests/v8w2_E_engines.mjs` já cobre a lancha (`Lancha`, `veh:speedboat`, critério `outboard`).
- Resultado do teste (`out/v8w2_E.json`): passou nos quatro tipos (Moto, Caminhão, Avião, Lancha): motor visível com
  o capô aberto (malha de 1284 vértices na lancha, sem NaN), carroceria oculta enquanto aberto e de volta ao fechar.

## Arquivos alterados

- `server/mods/cyberTraffic.js` (pico: `byEdge` reaproveitado; variedade: `pickVariant`; cabeçalho)
- `tools/qa/v7/w3_traffic.md` (este arquivo)
- `docs/RELATORIO_V7.md` (seção W3 tráfego)

Sem alteração em `public/js/` nem em `city.js`, `themeFeudal.js`, `stow.js`, `books.js` ou `assets*.js`.

## Resultados dos testes

- `v7z_traffic` (C1 a C9): ver `tools/qa/out/traffic_before.json`, `traffic_after.json`, `traffic_after2.json`.
  Em todas as rodadas passam C1, C2, C3, C5 (cap 40 e 6), C6, C7, C8, C9 (custo do servidor) e C9 de sobreposição.
  O C9 de pior quadro do cliente falha tanto com o tráfego ligado quanto desligado (quadro de 280 a 700 ms), por
  carga da máquina, e não depende do tráfego. C4 (atropelamento) passou na rodada original e na 2ª depois da mudança;
  na 1ª depois da mudança falhou por `hurt = 0` (o teste escolhe o carro na hora, e o carro sorteado pode não estar
  na pista certa; a causa não foi isolada). Na mesma rodada, `v7z_traffic_sim` (C4a a C4f, Node, sem sorteio de carro) passou em todos.
- `v8w2_E_engines`: passou nos quatro tipos (ver seção 3).
