# W3: feirinhas (item 16 do relatório V7)

## O que já existia (lido no código)
- A cidade medieval (`medieval-city`, `build/medieval.js` ~752) já tem 4 a 8 tendas listradas (`pack:market-tent`) na praça,
  cada uma com loja (`interact.type: 'shop'`) e feirante atrás do balcão (`force: true`). Então "tendas medievais com venda"
  já está feito nesse mapa.
- As barracas `market-stall` da cidade medieval são 2 por semente (vêm de `establishments.js`, banca do mercador).
- A praça de `build/city.js` (laço ~1200-1220, `genVillageV5`) é usada pelas vilas e cidades no estilo medieval
  (`village:medieval`, `city:medieval`), não pelo `medieval-city`. Tinha 3 a 5 barracas com feirante por praça.

## O que mudou
- `public/js/build/city.js`:
  - `import './castleAssets.js'`: a vila e a cidade medieval registram a tenda e a pegada dela sem depender do mod medieval.
  - Na praça, uma barraca em cada duas (índice ímpar) vira `market-tent` com a mesma loja de balcão e a mesma mercadoria
    (`TENT_GOODS`: frutas, pães, tecidos, ferraria, boticário, peixe). Toldo em uma de 3 cores (`TENT_COLORS`).
    Sem sorteio extra: o RNG da praça continua igual.
  - Feirante da tenda: 0,2 m atrás do ponto da tenda, `force: true` (como as tendas da cidade medieval), para o feirante
    não sumir quando a população está cheia. Feirante de barraca: igual a antes (1,3 m, sem force).
  - Nome da loja da tenda: "Tenda de ..." (como em `medieval.js`). Castelo de horror: sem mudança.
- Nenhuma entidade a mais, nenhum shader novo, geometria e materiais reaproveitados (`tentStock`, `CM` das tendas).

## Por que não houve fusão de geometria
- `fuseDecor` (towers.js:144-147) só funde props `pack:` sem `interact` (ou com `storage`) e sem comida nem circuito.
  As barracas e tendas da feira têm `interact: shop` (a compra no balcão depende delas), então não podem entrar na fusão
  sem perder a loja. Fundir só a aparência exigiria uma primitiva nova e um prop invisível de interação: mais risco que
  ganho para a feira. Não foi feito.
- Instancing e staticLots continuam desligados por padrão.

## Números (tools/qa/tests/w3_feira.mjs, Node, sem navegador; medium, sementes 1-3)
Antes e depois na MESMA execução do teste (a contagem absoluta muda conforme a ordem de imports do teste; por isso a
comparação é feita com a cópia anterior de `public/js` rodando no mesmo teste).
- Antes: `tools/qa/out/w3feira/before.json` (cópia de `public/js` com o `city.js` anterior, apagada depois).
- Depois: `tools/qa/out/w3feira/after.json`.
- Sem o mod medieval (`NOMED=1`, só vila e cidade medieval): `tools/qa/out/w3feira/nomed.json`, 3 tendas, 9 feirantes, 0 tendas
  com feirante longe (> 0,5 m).

| Mapa (3 sementes) | Entidades antes → depois | Barracas | Tendas | Lojas |
|---|---|---|---|---|
| medieval-city | 11.931 → 11.931 | 6 → 6 | 18 → 18 | 42 → 42 |
| city:medieval | 11.312 → 11.312 | 0 → 0 | 0 → 0 | 69 → 69 |
| village:medieval | 4.672 → 4.672 | 15 → 12 | 0 → 3 | 31 → 31 |
| Total | 27.915 → 27.915 (0,00%) | 21 → 18 | 18 → 21 | 142 → 142 |

Feirantes: 27 antes e depois. Freguês: 36 antes e depois. Lojas (interact shop) não perdidas.
Tendas com feirante a até 0,2 m (máximo medido 0,201 m; 0 tendas fora de 0,5 m).
`pass` = true (entidades ≤ +4%, lojas, feirantes e barracas+tendas não diminuem, feirante de tenda a ≤ 0,5 m).

## Desempenho
- Entidades: 0% de variação nos três mapas.
- Draw calls (proxy sem navegador, `buildPrimitive` no Node, mesma mercadoria):
  - `pack:market-stall`: 3 meshes, 3 materiais, 1 programa (média de 3 por barraca).
  - `pack:market-tent`: 1 mesh, 1 material, 1 programa (1 por tenda).
  - Troca de 3 barracas por 3 tendas nas vilas: −6 draw calls estimadas, ou seja, o delta é negativo (≤ +3% satisfeito).
  - Programas de shader: 1 por primitiva (tipo de material, `vertexColors` e transparência contados pelo proxy); a tenda usa o
    mesmo caminho de material (`CM`/`M` de kit3d) das barracas. 0 programas novos verificados no proxy.
  - Medição real no navegador NÃO foi feita nesta rodada (um teste de navegador por vez, e o proxy já mostra o sinal).
- medieval-city: sem mudança (a praça de `city.js` não é usada por esse mapa; contagem idêntica).

## Como reproduzir
- Depois: `OUT=tools/qa/out/w3feira/after.json BASELINE=tools/qa/out/w3feira/before.json node tools/qa/tests/w3_feira.mjs`
- Sem o mod medieval: `NOMED=1 MAPS="village:medieval;city:medieval" node tools/qa/tests/w3_feira.mjs`
- Antes: copiar `public/js` para uma pasta dentro de `tools/qa` (precisa achar `node_modules` da raiz), trocar
  `build/city.js` pela versão anterior e rodar com `JSROOT=<pasta> OUT=<before.json>`.
