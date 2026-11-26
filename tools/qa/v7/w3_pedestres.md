# W3: pedestres nas calçadas do cyberpunk (item 2)

Pedestres visuais andando nas calçadas. Só no cliente: nada é salvo, nada vai para a rede e nenhuma entidade é criada.

## O que foi feito

- `public/js/build/cyberGraph.js`: `buildCyberWalks(blocks)`, puro. Um anel retangular por quadra, inset de 1,5 m da borda da quadra (dentro da calçada de 3 m). Quadra sem trecho útil (lado < 1 m) não tem anel.
- `public/js/build/city.js`: `out.blocks` (quadras finais) no retorno do gerador de cidade.
- `public/js/build/themeCity.js`: `s.traffic.walks = buildCyberWalks(res.blocks)`. Só números. O servidor ignora. Mapas antigos sem `walks` não mostram pedestres.
- `public/js/mods/cyberPedestrians.js` (novo, carregado pelo diretório `public/js/mods/`): um único `InstancedMesh` de billboards (1 draw call, 1 programa de shader). Atlas 128×256 em canvas 2D (2 quadros de passada, LED do implante em verde no canal G, lido como ciano). Posição = função pura do relógio do cliente: cada pedestre tem anel, fase, velocidade e cor fixos pelo índice (hash). Sem estado de simulação. Teto 60. Velocidade ~1,2 m/s (±15%). Some (escala 0) além de 60 m. Sem sombra. Não colide, não bloqueia carro, não é atropelado.
- `server/mods/cyberAtmos.js`: `walk` em `KEYS` e `LEVEL_KEYS`.
- `public/js/mods/cyberAtmos.js`: painel do mestre "Pedestres nas calçadas" (liga/desliga) e "Densidade" (`walk_int`, 0..1, padrão 20%).

Padrão: LIGADO, densidade 20% (≈45 pedestres no mapa grande, semente 4). A medição passou o orçamento. Quantidade = `round(perímetro × 0,04 × densidade)`, teto 60.

## Como o mestre liga e desliga

⚙️ Ajustes → 🌃 Atmosfera cyberpunk (mestre) → "Pedestres nas calçadas" (caixa) e "Densidade" (barra). Vale para mapas de cidade cyberpunk (o gerador grava os anéis). Mapas sem anéis não mostram nada.

## Números (cyberpunk grande, semente 4, Edge headless, mesma câmera)

Medidos com `renderer.info` (autoReset desligado, média de 12 quadros). Teste: `tools/qa/tests/v9_pedestres_browser.mjs`.

| Medição | Draw calls | Programas | Entidades |
|---|---|---|---|
| Antes (linha de base), câmera a 25 m de uma fachada, com moradores | 2899 | 198 | 5780 |
| Antes, mesma câmera, sem moradores (`__cyNoRes`) | 2859 | 198 | 5780 |
| Moradores (custo medido) | +40 a +64 (3 rodadas; ~+50) | 0 | 0 |
| Depois, pedestres desligados (mesma sessão) | 2910 | 207 | 5780 |
| Depois, pedestres ligados, densidade 20% (45 pedestres) | 2912 | 208 | 5780 |
| Depois, pedestres ligados, densidade 100% (60 pedestres) | 2912 | 208 | 5780 |
| Depois, desligados de novo | 2911 | 208 | 5780 (mesh fora da cena) |

Leitura:
- Pedestres ligados custam +1 draw call (o mesh) e +1 programa de shader. Entidades: 0. Dentro do ruído (±2 draw calls) fica o resto.
- Desligado: 0 instâncias, mesh fora da cena, 0 draw call dos pedestres.
- Custo do hook no cliente: 0,013 a 0,028 ms por quadro (média de 120 quadros), com 45 e 60 pedestres. Orçamento: 0,5 ms.
- Os programas de linha de base variam entre rodadas (198 em uma, 206 a 207 em outras) sem nenhum pedestre ativo. A conta do pedestre é a diferença na mesma sessão (+1).
- Moradores (`cyberResidents.js`, não alterado): +40 a +64 draw calls a 25 m de uma fachada. O teto teórico de 84 (12 figuras × 7 malhas) não foi atingido aqui.

Orçamento: draw calls +≤3% (medido +1, ~0,03%); programas +≤1 (medido +1); entidades +0 (medido 0); CPU do hook ≤0,5 ms com 60 pedestres (medido 0,013 ms); desligado = 0 instâncias e 0 draw (medido).

## Movimento e calçada (navegador, 2 amostras com 2 s de intervalo)

- 60 de 60 pedestres se mexeram mais de 0,5 m (com 60 ativos).
- 60 de 60 estão no perímetro de alguma quadra (distância < 0,05 m do anel).
- 60 de 60 estão longe do eixo de qualquer rua (folga > meia-rua + 0,5 m; eixos do grafo da cena).
- Sem erro de página nem `[error]` no console.

## Testes de geometria (Node, `tools/qa/tests/v9_pedestres_node.mjs`)

- 37 anéis, perímetro total 5574 m (base da densidade), 227 eixos de rua.
- Todo ponto do anel (22444 amostras) fica a mais de meia-rua + 0,5 m do eixo de qualquer rua. Folga mínima: 1,0 m. Pontos próximos demais: 0.
- Anéis válidos e dentro dos limites do mapa. Mesma semente, mesmos anéis.

## Regressão

- `v7z_cyber_people.mjs` (Node, semente 4, grande): passou (A, B e C).
- `v7z_cyber_walk.mjs` e `v7u3_sound.mjs` (navegador): ficaram na fila do lock de navegador (outro agente rodando) ao fim desta rodada. Pendentes: rodar com `node tools/qa/run.mjs http://localhost:<porta> tools/qa/tests/<teste>.mjs tools/qa/out/<pasta>`.

## Limitações

- Os pedestres ficam só na calçada. Não andam nos prédios, não entram nas lojas e não reagem a tokens.
- Com 45 pedestres espalhados em ~5,6 km de calçada, poucos ficam dentro de 60 m da câmera. A densidade é o ajuste para ver mais.
- Sem sombra e sem névoa própria: são figuras de atlas unlit com a cor da roupa (o cliente não usa a iluminação da cena).
- O servidor não sabe dos pedestres: não há colisão nem dano, por desenho.
