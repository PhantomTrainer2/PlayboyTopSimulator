# D3a — Vila medieval imersiva (5.3, Adendo A6)

Pacote D3a da rodada V8: refaz o tipo de mapa `village` (a `horror-village` continua intacta no `genVillageV5` do `build/city.js`).
A cidade monumental (linhas 283-286 do doc) é do D3b e NÃO está aqui; o D3b pode reaproveitar `build/villageHouses.js`.

## Arquivos

| Arquivo | Papel |
|---|---|
| `public/js/build/medievalVillage.js` (novo) | Gerador `genMedievalVillage(o, R)` e registro de `village` por cima do tipo antigo (mesmos id, opções do diálogo, tamanhos e semente). `globalThis.__legacyVillage = true` devolve o gerador antigo (A/B sem recarregar). |
| `public/js/build/villageHouses.js` (novo) | 3 arquétipos de casa: `buildVillageHouse(o)`. |
| `public/js/build/villageAssets.js` (novo) | Primitivas ocultas dos prédios: `pack:vv-shell` (paredes decoradas: vime, pedra, enxaimel, cruz de Santo André, balanço, varanda, janelas, caixas de flor, ferraduras) e `pack:vv-roofkit` (palha/telhas, cumeeira, musgo, trapeiras, chaminé). Constantes `HOUSE_DIMS`, `HOUSE_SCALES`, `FLOOR_Y`, `houseLayout`, `openingPose`. |
| `public/js/build/villageProps.js` (novo) | Objetos: `pack:vv-well` (poço coberto), `pack:vv-forge`, `pack:vv-smith` (bigorna, cocho, rack, carvão, barril de têmpera), `pack:vv-bridge` (ponte de pedra em arco), `pack:vv-windmill`, `pack:vv-wattle` / `pack:vv-stonewall` (cercas e muros em polilinha), `pack:vv-ruts` (sulcos), `pack:vv-puddle` (poça espelhada), `pack:vv-prop` (lenha, placas de ofício, poste com lampião, bebedouro, horta, colmeia, galinheiro, escada, banco, juncos, samambaia), `pack:vv-clothesline` (varal que balança). |
| `public/js/mods/medievalVillage.js` (novo) | Mod de cliente: só importa `build/medievalVillage.js` (o registro acontece na importação). |
| `public/js/mods/smartGrid.js` (+3 linhas) | Chave por cena `grid.baseOpacity` (A6). |
| `public/js/engine/environment.js` (1 linha) | `environment.sunKelvin` opcional (cor do sol fixa em Kelvin; ausente = automático como antes). |
| `tools/qa/tests/x5_d3a_village.mjs`, `x5_d3a_village_node.mjs` | Testes (navegador e Node). |

## API

```js
buildVillageHouse({ type: 'A'|'B'|'C', seed, origin:[x,z], rotation /*graus*/, baseY, scale /*índice 0..4 em HOUSE_SCALES*/, mirror, trade /*B: baker|tailor|cobbler|potter|herbs*/, furnish, lights, fire, smoke })
 → { entities, groupId, type, scale, size:[w,d], local:{x0,x1,z0,z1}, builder, title, doorWorld:[x,z], doorOut:[x,z], doorLocal, vendor:{pos,local,name,role,shop,facing}|null, trade, height, floors, chimney, building:{rooms,builder,size,floors,groupId} }
```

- A camponês 6×8 (palha 30–40 cm com musgo, parede de vime e barro, chaminé torta, venezianas), 1 cômodo, lareira com luz/fogo.
- B artesão 8×10: térreo de pedra (loja com balcão interativo, oficina) + andar enxaimel com balanço de 0,5 m, escada, camas, lareira, trapeiras, caixas de flor.
- C ferreiro 9×7 + varanda: forja acesa com fole (luz real 1700 K + emissor de fogo), bigorna, cocho, ferraduras e espadas, carvão, balcão da loja de armas.
- Todas são prédios reais do Builder (paredes, portas, janelas, pisos, telhado com `roof:true`/`roofHidden`, `level`, `footprint`): entrar, ocultar telhado e andares funcionam. Escala 85–115% e variação de gesso/telhado/assimetria saem da semente.
- Também exportados: `HOUSE_DIMS`, `HOUSE_SCALES`, `TRADES`.

## Layout (o que o gerador faz)

1. Relevo da V7 (`makeRelief`) com 2–6 m de amplitude (colina com capela ou torre redonda do D2 no topo, caminho até lá).
2. Estrada principal sinuosa de 4,5 m pela praça, transversal/anel conforme o formato, vielas de 2,5 m, riacho sinuoso (vale esculpido), ponte em arco no cruzamento estrada × riacho.
3. Praça de 25 × 25 m em paralelepípedo (piso real) com poço coberto, 3–4 barracas abastecidas (`stallParamsAt`, feirantes e fregueses), postes, bancos, bebedouro, carroça, barris.
4. Lotes: candidatos de frente de lote ao longo das estradas, ordenados do centro para fora (comércio/ferreiro/artesãos perto da praça, camponeses na borda); colocação por SAT de caixas orientadas (portas viradas para a estrada, caminho de terra da porta até a estrada). Atrás das casas: quintal com cerca de vime (A) ou muro de pedra seca (B), horta, colmeia/galinheiro/lenha/varal.
5. Periferia: campos de trigo/milho/repolho com cerca de vime e espantalho, moinho de vento, estábulo com cercado, fenos.
6. Vida: sulcos de carroça, poças refletivas, placas de ofício, lenha, varais, fumaça de chaminé, poeira dourada (emissores `dust` #ffd98a na praça e na estrada; `weather.layers` fica vazio), vegetação ribeirinha densa (juncos, salgueiros, samambaias, arbustos), hera automática (cena chamada "Vila").
7. Luz Golden Hour como padrão da cena: `sunElevationMax 24`, `timeOfDay 12`, `sunKelvin 3200`, `skyColor #6e8bb5`, neblina fina.
8. A6: `scene.grid.baseOpacity = 0` — a grade branca some fora de construção/combate (a smartGrid usa piso 0,002 e não abre foco de cursor nessa cena).

`m.city` (não vai para a cena) inclui `roads`, `stream`, `bridge`, `hill` e, por prédio, `door`/`doorOut`/`road` — usados pelos testes.

## Desempenho (CONTRACTS_V4 §4)

Tudo merge/instancing: casas por `colored()` em cache, objetinhos pequenos fundidos por célula de 28 m (`pack:tower-decor`), uma luz real por casa acesa e no máximo 9 lampiões com luz (o resto emissivo), materiais novos pré-aquecidos. Números no relatório final do agente (`agents.md`, seção D3a).

## Não mexido
`engine/generators.js`, `engine/assetPack*.js`, `engine/nature.js`, `build/city.js`, `build/medieval.js`, `medievalRelief.js`, `relief.js`, `castleAssets.js`, `places/*`, `ui/generatorDialog.js`.
