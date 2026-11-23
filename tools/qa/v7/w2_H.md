# Pacote H (item 45): guerra futurista genérica, ordens, criaturas, máquinas, mapas e armas

Escopo: sem licença Warhammer. Nomes, facções e símbolos originais; varredura de termos de franquia feita nos arquivos tocados (nenhum achado, só "tanque de guerra", termo genérico).

## O que mudou

**Ordens e variantes (`characters/warOrders.js`, novo)**
- 6 ordens fictícias com paleta própria: Legião de Ferro, Círculo Âmbar, Coorte Cinzenta, Vigília Azul, Companhia Carmim e a Dissidência Corroída (renegada: roxo e ocre, brilho violeta via `feat.glow`).
- 6 variantes de armadura: técnico de campo, assalto (mochila de salto), cirurgião de batalha (no lugar de "apotecário"), veterano, porta-estandarte e comandante.
- 30 conjuntos de roupa (6 ordens × 4 papéis base + 6 variantes) entram em `OUTFIT_SETS` via uma linha em `catalog.js`. O criador e o guarda-roupa os listam sozinhos.
- `themeWar.warRoleRecipe(role, fem, k, order)`: parâmetro opcional. Sem ordem, a saída é a de antes.

**Criaturas (`build/warCreatures.js`, novo)**
- 5 tipos de monstro criável, como projetos do terror (`horror/spec.js`): Enxame Triturador, Brutamontes Blindado, Atirador de Esporos, Voador de Asas Ósseas e Colosso de Carne.
- Aparência, animações e ficha vêm do pipeline de terror. A ficha ganha ataques e traços próprios (esporos, mergulho, pisada sísmica).
- Integração mínima em `horror/creator.js`: as criaturas aparecem na lista de arquétipos.

**Máquinas de guerra (`vehicles/warVehicles.js`, + 5 linhas em `vehicles/catalog.js`)**
- Andador de guerra (1 assento), Colosso andante (2 assentos, escala 2), Canhão de cerco (2 operadores, canos animados), Transporte blindado (4 assentos) e Caça de baixo custo (tipo avião).
- Todas usam o mesmo material compartilhado do tanque. Pivôs de pernas e canos têm `noMerge`.

**Mapas (`build/warMaps.js`, novo, importado em `ui/generatorDialog.js`)**
- Cidade em ruínas, Planeta industrial e Deserto com fortaleza. Usam só props existentes, zero luzes, até 2 fogueiras e 3 emissores de fumaça.
- O campo de guerra (`themeWar.genWar`) não foi tocado: mesmo código, mesma saída.

**Armas**
- Novas nos catálogos: Fuzil de projéteis explosivos, Canhão de plasma pesado, Lança-chamas, Rifle de longo alcance e Lança de energia.
- Desenho em `paint/war.js` (`drawWarGun`, `WAR_GUNS`). Entradas aditivas em `engine/weapons.js` (TEMPLATES, BUILDERS, GRIPS), `destruction/rules.js` (ORDNANCE: `plasma_pesado` e `lanca_chamas`), `characters/catalog.js` (WEAPONS, WEAPON_INFO) e `characters/painter.js` (lista de pose de duas mãos).

## Testes (tools/qa/tests)

| Teste | Resultado |
|---|---|
| `v8w2_war_units` (ordens, variantes, criaturas, armas; folha PNG) | pass: 0 células em branco; 5 fichas com ataques; 5 tokens criados |
| `v8w2_war_vehicles` | pass: 6 máquinas constroem, animam e aquecem; 0 programas novos depois do tanque |
| `v8w2_war_maps` (3 variantes novas + controle) | pass: 0 luzes; tropas: cidade 13, industrial 12, deserto 12; 4 cenas com prints |
| v7z_war_chars | pass |
| v7z_war_weapons | pass |
| v7z_war_map | pass (controle: 522 draw calls contra 734 da cidade) |
| smoke | pass |
| v6e_themes | pass (o primeiro run estourou meu próprio limite de 560 s; o segundo, com 595 s, passou) |

Não rodados: `v7z_war_tank`, `v7z_warm`, `v7z_war_ab`. Ficam para o coordenador.

## Orçamento (mapa de trincheiras, mesmas sementes, qualidade média, `v9p_base`)

| Semente | Draw calls topo/meio/rua (antes → depois) | Triângulos topo | Entidades |
|---|---|---|---|
| 4 | 300 → 300, 275 → 275, 157 → 157 | 125 364 → 125 364 | 133 → 133 |
| 7 | 305 → 305, 268 → 268, 164 → 164 | 126 968 → 126 968 | 134 → 134 |
| 11 | 300 → 300, 272 → 272, 157 → 157 | 129 798 → 129 798 | 134 → 134 |

Variação de +0,00% em draw calls, triângulos e entidades (limite +3% e +4%). A contagem de programas de sombreador variou entre execuções (antes 183/199/194, depois 199/206/188) sem mudança de geometria; não atribuo a este pacote.

## Limitações e pontos de integração

- Caça de baixo custo: usa o sistema de avião ('plane') sem trem de pouso visível e sem animação de hélice.
- Colosso: não é um titã de cena com sistema de dano por parte; é um veículo entrável de escala 2 com canos animados.
- Criaturas: a ficha vem do bestiário de terror. A lista de presets só aparece no criador de monstros; a colocação automática em mapas não foi feita.
- As 30 roupas novas entram no sorteio da época "guerra". A pool de `randomRecipe` mudou, então o campo de guerra pode vestir personagens diferentes do antes (mesmo número de entidades e draw calls).
- Pontos fora do escopo tocados com mudança mínima e aditiva: `characters/catalog.js`, `characters/painter.js`, `engine/weapons.js`, `destruction/rules.js`, `vehicles/catalog.js`, `horror/creator.js`, `ui/generatorDialog.js`. Vale o coordenador conferir.
- Sem captura visual de veículos em cena; a folha de personagens foi conferida em imagem.
