# W3 - vila de terror (paredes) e famílias do Japão feudal

## A. Paredes da vila assombrada (`v8w2_C_village_node`)

**Causa real.** Não eram as casas do platô. As 4 paredes fora de contato (semente 2, médio) são do **mausoléu do
cemitério** (`cemetery()` em `public/js/build/city.js`, chama `generateHouse` com `casa-*`, largura 6, profundidade 7,5).
O mausoléu é feito no nível 0, sem `baseY` e sem platô de relevo. O cemitério não recebe platô, então o terreno sob ele
fica 0,57 a 0,85 m abaixo das paredes (bottom = 0). As casas da vila (`placed`) estavam corretas (paredes no `yh`).

**Correção.** No bloco de relevo de `city.js` (depois de `yhOf`), as paredes, portas e janelas térreas (`bottom <= 0,6`)
de grupos `casa-*` que não estão em `yhOf` (o mausoléu) recebem `bottom = rel.at(ponto médio do próprio lanço)`. Cada
elemento assenta no terreno do seu ponto médio, para ficar sobre a parede que o hospeda. Usa o ponto médio, não o
mínimo. Nenhuma entidade nova.

Antes, a correção só valia para as paredes. Porta e janelas ficavam em 0 (0,6 a 0,8 m acima do chão). Testei também uma
altura única por grupo, no centro da caixa: falhou em 1 parede de horror semente 3 (desvio de 0,42 m, acima de 0,25).
Por isso voltei ao ponto médio por elemento.

**Números** (`SEEDS=1,2,3 TYPES=horror-village,village node tools/qa/tests/v8w2_C_village_node.mjs`):

| tipo / semente (médio) | antes: paredes fora / fração / maxDev / entidades | depois |
|---|---|---|
| horror 1 | 1 / 0,75% / 0,38 / 2418 | 0 / 0% / 0,04 / 2418 |
| horror 2 | 4 / 3,08% / 0,85 / 2141 | 0 / 0% / 0,13 / 2141 |
| horror 3 | 0 / 0% / 0,25 / 2662 | 0 / 0% / 0,05 / 2662 |
| village 1, 2, 3 | 0 em todas (maxDev 0,03 a 0,07) | igual (entidades 1664 / 1414 / 1594) |

Também passa em pequeno e grande (horror: 0 paredes fora, maxDev até 0,24 m; vila: 0 fora, sem regressão).
"medieval" não é tipo de mapa: é o estilo da vila (`HOUSE_STYLES`), então a vila já cobre esse caso.

## B. Famílias do Japão feudal (`v6e_feudal`)

**Hipótese do plano (maxNpcs) descartada.** No laço das casas, `F.n` estava entre 36 e 38, com teto de 45. O teto não era
atingido. `F.full` não bloqueava.

**Causa real.** Em `public/js/build/themes.js`, a mesa baixa da sala de tatame (`washitsu`) é sempre posta no centro.
Nas casas pequenas, a folga da porta ocupa o centro, então `tableSet` não acha lugar. Sem mesa, não há almofadas, e
`seatAtLowTables` (`themeFeudal.js`) não senta ninguém. Resultado: 0 residentes nas casas da semente 12 pequena, e o
teste não acha família em `casa-jp`.

**Correção mínima** (`themes.js`, `lowTableSpot`): se o centro (1,6 × 2,1 m) está livre, usa o caminho de sempre. Se não,
procura o primeiro lugar livre (passo 0,25 m), reserva a caixa e põe a mesa lá, com 2 almofadas (não 4), para não estourar
o orçamento de entidades. Sem lugar, cai no comportamento anterior.

`maxNpcs` em `themeFeudal.js:158` **não foi alterado**. `flowerPatches` e `terrain.js` não foram tocados.

**Números** (`feud2.mjs`, japão feudal, antes → depois):

| mapa | npcs | residentes | entidades | Δ entidades |
|---|---|---|---|---|
| pequeno, semente 12 (teste) | 39 → 44 | 0 → 6 | 430 → 445 | +3,5% |
| pequeno, sementes 1 a 5 | 38-45 | 2-9 → 8-10 | 475/480/479/518/509 → 480/480/495/535/527 | 0 a +3,5% |
| médio, semente 12 | 57 → 68 | 9 → 20 | 915 → 948 | +3,6% |
| médio, sementes 1 a 5 | - | - | 641/731/797/866/717 → 652/740/822/885/742 | +1,2% a +3,5% |

Outras variantes que usam a sala de tatame (`washitsu`), mesmo código (Node, entidades antes → depois):

| mapa (tamanho, semente) | antes → depois | Δ |
|---|---|---|
| japan-feudal (pequeno 1 / 2) | 475 / 480 → 480 / 480 | +1,1% / 0% |
| japan-feudal (médio 1 / 2) | 641 / 731 → 652 / 740 | +1,7% / +1,2% |
| japan-feudal-inverno (pequeno 1 / 2) | 310 / 402 → 310 / 411 | 0% / +2,2% |
| japan-feudal-inverno (médio 1 / 2) | 734 / 745 → 766 / 763 | **+4,4%** / +2,4% |
| japan-feudal-manha (pequeno 1 / 2) | 527 / 389 → 531 / 400 | +0,8% / +2,8% |
| japan-feudal-manha (médio 1 / 2) | 847 / 884 → 862 / 889 | +1,8% / +0,6% |
| japan-modern | iguais | 0% (não usa `washitsu`) |

Nenhum erro ao gerar. **Um caso passa do limite de +4%**: inverno médio semente 1 (+4,4%). Não corrigido; fica para
decisão. Sem shaders novos (usa só `pack:low-table`, `pack:floor-cushion`, que já existiam). **Draw calls não foram
medidos**: só o teste de navegador de japan-feudal rodou, e o orçamento de +3% em draw calls ficou não verificado.

**Teste de navegador** `node tools/qa/run.mjs http://localhost:3801 tools/qa/tests/v6e_feudal.mjs tools/qa/out/v6e_feudal_fix`
(servidor 3801, PID parado depois): **passa**. `casa`, `chaya` e `dojo` achados, `sitFloor` 13, `n` 445, sem erros.
O teste não foi rodado antes da correção no navegador (economia de recursos); a falha antes é reproduzida em Node
(0 residentes nas casas da semente 12 pequena, portanto `spots.casa` falso).

## Limitações que sobram

- O mausoléu continua sem platô: o piso e os objetos se ajustam ao morro, e paredes, porta e janelas ficam no ponto médio
  do próprio lanço. O topo das paredes pode ficar até 0,3 m fora de nível entre as quinas (medido em semente 2), e o
  telhado fica no centro. O maior desvio medido nas paredes da vila de terror é 0,24 m (horror grande, semente 3); não
  verifiquei se essa parede é do mausoléu.
- A correção da sala de tatame vale para as variantes japonesas (tabela acima). Só muda quando o centro está bloqueado,
  e nesse caso adiciona uma mesa com 2 almofadas. Inverno médio semente 1 passa de 4% de entidades.
- Com o teto de 45 NPCs no pequeno, as últimas casas podem ficar sem família nas sementes em que a multidão enche antes.

## Arquivos

- `public/js/build/city.js` (bloco de relevo: paredes do mausoléu)
- `public/js/build/themes.js` (`lowTableSpot`, washitsu)
- `docs/RELATORIO_V7.md` (item 10 de limitações; nota da rodada W2)
- `tools/qa/v7/w3_vila.md` (este arquivo)

Verificações: `node --check` em `city.js` e `themes.js`; `v8w2_C_village_node` com horror e vila, sementes 1-3 e tamanhos
pequeno, médio e grande; `v6e_feudal` no navegador.
