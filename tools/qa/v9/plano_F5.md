# FASE 5 — Reformas medievais: diagnóstico e plano fechado

Marcas: **[MEDIDO]** em Node · **[LIDO]** no código · **[VISTO]** em folha renderizada em Node · **[CÁLCULO]** · **[HIPÓTESE]**.
"Classe" diz em que mapas a mudança aparece:
- **T** = todos, inclusive salvos (defeito ou só visual).
- **N** = só mapas novos (muda o gerador).
- **V** = primitiva nova ou `params.v`; o mapa salvo fica igual.

## 0. Resumo
1. **Telhado flutuando**: confirmado em uma peça, o armazém da cidade. O telhado fica 3 m acima das paredes (`cityBuildings.js`, `top + FH`). Os demais telhados têm folga 0.
2. **Rampa no lugar da porta**: confirmada em 9 de 9 cidades. O talude da muralha do castelo passa pelo meio do portão (`medieval.js:397`).
3. **Torres da muralha**: 24 a 36 por cidade são maciças. As 8 torres do portão têm escada, mas o terraço (6 m) fica enterrado dentro do "coroamento" (6 a 16 m).
4. **Moinho, torre do sino da igreja, campanário, mansões, armazéns e salão de comércio**: selados.
5. **Parede de madeira das vendinhas**: é o "painel de trás" em `engine/assetStalls.js:34`. O vendedor fica 1,3 m atrás dele e não aparece.
6. **Vela em cilindro**: fica solta de 0,18 a 0,79 m acima do mastro. Os barcos **não** estão submersos no código atual (y 0,15 = água 0,15).
7. **Pontes**: a da vila não ancora em nenhuma das 4 sementes medidas. A da cidade tem degrau de até 1,4 m e não tem guarda-corpo. A levadiça tem dois muros invisíveis de 4 m.
8. **Cozinhar já existe e o servidor valida**. Faltam fogueira na vila e recusar fogueira apagada.
9. **Pesca existe; isca não**. Lojas de armadura, poções, armadilhas e pesca não existem. As armas de loja viram item genérico, sem função.
10. **Masmorra clássica**: 100% dos corredores vazios. **Caverna**: 0,5 a 1,0 objeto por 100 m², sem teto e sem estalactites.

Escolha central: peças novas em arquivos novos, um núcleo único de escada em caracol para torre, campanário, sino e moinho, e **um só pacote de geradores no fim**. Nada depende de mudar primitiva antiga de forma incompatível.

## 1. Frase do documento → situação → pacote

| Frase | Situação | Classe | Pacote |
|---|---|---|---|
| Telhados triangulares com modelo quadrado | Interpretação **[HIPÓTESE forte, VISTO]**: estabelecimentos e casas de `generateHouse`/`buildFromPlan` são caixas nuas de 3 m com telhado liso e baixo (30×24 m com 3,6 m de altura, `generators.js:1183`). Vila ~7 e cidade 7 a 20 por mapa. As casas A/B/C da vila estão boas | N | P2, P9 |
| Eliminar telhados flutuando | Só `city-warehouse` (2/4/4 por cidade); 8 de 8 variantes **[MEDIDO]** | T | P3 |
| Aumentar janelas pequenas | 0,7×0,6 a 1,1×1,2 na maioria (tabela §5.2) | V/N | P2, P3 |
| Relevo real em casas e telhados | `roof`, paredes e `SM` já têm normal. Lisos (`vcol`): `vv-shell`, `vv-roofkit`, `CM` de `cityBuildings`, barracas, pontes, barco | T | P2, P3, P4, P6 |
| Toda casa com porta, interior e moradores | Vila: 12/19/30 prédios, 0 sem porta, 0 vazios, 0 a 1 sem morador. Cidade: 0 a 3 `casa` sem morador; selados: mansão, armazém, salão, 0 a 1 sobrado | V/N | P3, P9 |
| Transição limpa ao entrar | Já existe (`roof` + `footprint` + `mods/cityLod.js`); as peças novas têm de usar | — | todos |
| Moinho | Porta e janelas pintadas; polígono fechado de 0 a 7 m (`villageProps.js:190-251`) | V | P1b, P9 |
| Torre do sino | `church.js:201-242` fuste maciço de 3,2 m; `city-campanile` maciço de 24 a 30 m | V | P1b, P9 |
| Torre medieval | A do menu já é redonda e entrável desde V8 (`towers.js:112`), com **2 andares**; a descrição promete 3 a 4 | N | P1a, P9 |
| Torres dos muros com escada até o topo e ameias | Maciças (24 a 36) + 8 com terraço enterrado **[MEDIDO]** | V | P1a, P9 |
| Portão do castelo com rampa | Talude centrado no portão, 9/9 **[MEDIDO]** | N (entidade salva) | P9 |
| Pontes reais | §2.4 | T (colisão, guarda-corpo, escalada) e N (ancoragem) | P4, P9 |
| Navios na superfície | Já corretos no código atual **[MEDIDO]**; falta teste de guarda | — | P4 |
| Velas enfunadas | Cilindro (`cityPort.js:125`) | T | P4 |
| Remover parede de madeira | `assetStalls.js:34-35`, nos 4 estilos | T (defeito) | P6 |
| Mercado central vibrante | 3 ou 4 barracas em praça de 25×25 m (`medievalVillage.js:385-403`) | N | P6, P9 |
| Barraca de pescaria | Não existe | N | P6, P7 |
| Lojas: armas, armaduras, gerais, poções, armadilhas (vila e Japão) | §2.5 | N | P6, P7, P9 |
| Fogueiras para cozinhar | Mecânica pronta (`server/mods/items.js:552-612`); vila sem fogueira | N; "apagada recusa" T | P7, P9 |
| Pedra real nas masmorras | `stone`/`cobblestone` com normal força 1, sem umidade, musgo ou rachadura | N | P8 |
| Fim de masmorras e cavernas vazias | §2.6 | N | P8 |

**Já resolvido antes (não refazer)**: parede que some (1.1a), compra validada (1.5a/b), escalar só com F (2.2a), teto fantasma 39→0 (2.2c), pesca com tensão (2.3g), queda (2.2d). Também: torres redondas entráveis (`roundTower.js:250`), sobrados com interior (`rowInteriors.js`), adarve com 4 escadas (`medievalCity.js:388-469`), fogo que acende e apaga (`server/mods/fires.js`), relevo da masmorra modular (`dungeonAssets.js`).

## 2. Diagnóstico

### 2.1 Torres
- `wallTower` (`medieval.js:604-621`): canto e guarita viram `pack:city-tower`, `collider` de caixa sólida.
- Torre do portão = `buildTower` (sempre 2 andares: `TOWER_MAX_FLOORS=2`, `towers.js:106`) + `city-tower {y0:6,h:16,stage:true}` por cima. 8 de 14 redondas têm o terraço dentro do coroamento, em small, medium e large **[MEDIDO]**. As outras 6 são do castelo (4 cantos + 2 do portão) e têm terraço livre.
- Uma torre redonda custa 27 entidades (14 muros, 2 luzes, 2 baús, 2 lances etc.) e a casca tem 8 malhas e 5.976 triângulos (n=2) ou 10.144 (n=4). `city-tower`: 2 malhas, 832 a 1.940 triângulos **[MEDIDO]**. Copiar a redonda 30 vezes não cabe no orçamento.
- `stairPath` (`levels.js:65`) usa 14 pontos fixos. Para 270° serve; para 1.080° cortaria o miolo **[CÁLCULO]**. `stairEnds` aceita qualquer `sweep`.
- A escada do adarve já sobe ~11 m com uma entidade só (`fromLevel 0 → toLevel 3`) **[LIDO]**.
- Uma nota de V8 dizia que o 2º lance não subia. A causa achada depois foi a matriz não atualizada (`w4_torres_subida.mjs`, cabeçalho). Espiral testada só até 3 lances.

### 2.2 Prédios selados da cidade
| Peça | Por cidade (S/M/L) | Observação |
|---|---|---|
| `city-mansion` (`cityBuildings.js:213`) | 2/3/4 | porta pintada |
| `city-warehouse` (:178) | 2/4/4 | + telhado no ar |
| `city-tradehall` (:98) | 1 | miolo sólido atrás da arcada |
| `city-campanile` (:136) | 1 | §2.1 |
| sobrado com `g > 0.55` (`medieval.js:1308-1311`) | 0 a 1 | fica fechado |
| lojas da `city-bridge` | 1 ponte | decorativas |
| andares 2 em diante dos sobrados | todos | decorativos |

`cityBuildings.js:302`: suspeita de portas fixas por cima das reais na catedral **[HIPÓTESE; P3 confere]**.
Moradores: `populateBuilding` (`medieval.js:1402`) para quando `P.full`; as casas do fim da fila ficam vazias.

### 2.3 Materiais
Prontos em `engine/proceduralTextures.js`: plaster, brick, stone, wood, planks, rock, cobblestone, roof-tiles, roof-kawara, thatch, marble. `texV(id)` de `cityKit.js:17` (chave `castlev:`) já dá mapa + normal + rugosidade + cor por vértice, com programa já existente. O problema é a **UV 0..1 por face** do `k.box`: a textura estica. `roundTower.js tube()` já resolve com UV em metros.

### 2.4 Pontes e barcos **[MEDIDO]**
| Ponte | Situação |
|---|---|
| Vila `vv-bridge` (y sempre 0, topo da ponta 0,12) | terreno nas pontas: small1 +0,86/+0,94; medium1 −0,17/−0,33 (flutua); large1 +1,31/+0,68; large2 +1,09/+0,70 (enterrada) |
| Vila, colisão (`villageProps.js:134-187`) | só 2 parapeitos; dá para atravessar os encontros de pedra por baixo |
| Cidade `city-bridge` | pontas a 0,9; estrada a −0,41/−0,48 (oeste) e −0,30/−0,11 (leste); large3 +0,29/−0,55. Vala de ~1,3 m |
| Cidade, causa | `addPath` (`medieval.js:1293-1295`) sobrescreve os pads não sólidos de `medievalCity.js:164-165` |
| Cidade, guarda-corpo | não há, nem malha nem colisão |
| Levadiça (`medievalBridge.js` `segments`) | 2 muros laterais invisíveis, 0 a 4 m **[LIDO]**: origem provável da "parede invisível escalável" |
| Escalada | `climbValue` dá 0,55 a qualquer prop; `NO_PROP` (`actions/climb.js:29`) não inclui ponte |

### 2.5 Lojas, pesca, cozinha
- `shopData` (`catalog.js:118`) só distingue `medieval` do resto: estilo `japanese` cairia na lista **moderna**. `shop.style === 'medieval'` também define o câmbio no servidor (`server/mods/shops.js:302`). **Não criar estilos novos em `style`.**
- Item sem `item:{kind,data}` perde a função: "Espada longa", "Cota de malha" e "Escudo" chegam como `generic` **[MEDIDO]**. Com `item` completo o servidor entrega tudo, sem mudança (`giftOf`).
- Preço fracionário já é aceito (`shops.js:262,390`) **[LIDO]**.
- `stall.take` (`server/mods/stalls.js:54-57`) monta o item só com `good.kind`: vara e isca chegariam sem função.
- `STALL_ORDER = Object.keys(STALL_KINDS)` (`stallGoods.js:120`) é usado no sorteio por posição: tipo novo dentro dele muda barracas.
- `isCookStation` (`items/recipes.js:116`) ignora `interact.state`: **fogueira apagada cozinha**.
- Japão feudal: 3/4/6 barracas com **um** item genérico cada (`themeFeudal.js:405-416`).
- Armadilhas: existem como `zone` criada pelo mestre (`scripting/sandbox.js:311`). Não encontrei como um jogador armar a partir do item.

### 2.6 Masmorras (sementes 7 e 21; sem contar teto e tochas) **[MEDIDO]**
| Mapa | Corredores vazios | Salas, obj/100 m² |
|---|---|---|
| `dungeon` S/M/L | 3/3, 9-10 de 9-10, 15-17 de 15-17 | 6,3-7,4 / 7,0-8,0 / 5,6-6,6 |
| `dungeon-modular` S/M/L | 11/20, 13/24, 15/28 | 24 / 16 / 16 |
| `cave` S/M/L | — | 1,0 / 0,7 / 0,5 (chão em retângulo único; a densidade real é um pouco maior) |

As catacumbas (`city.js:1105`) herdam a `dungeon`. `caveLink.js:22` usa a `cave` pequena.

### 2.7 Custo das peças (malhas / triângulos) **[MEDIDO]**
`market-stall` 3/9.292 · `market-tent` 1/1.464 · `vv-bridge` 2/3.464 · `vv-windmill` 2/2.356 · `city-bridge` 2/3.792 · `city-boat` 1/920 · `city-mansion` 2/864 · `city-warehouse` 2/1.404 · `bell-tower` 3/580.
Mobília comum é cara: `chandelier` 28 malhas, `shelf-potions` 36, `crate-wood` 15, `barrel-wine` 8. Na vila média, 36 lustres somam 1.008 malhas. Se o motor já as junta ao desenhar: **não verificado** (ver P2c).

## 3. Opções e escolhas
| Tema | Opções | Escolha |
|---|---|---|
| Torre da muralha | (a) `buildTower` n=4; (b) casca leve com `segments` e uma escada contínua; (c) lances retos em planta quadrada | **(b)**: 5 entidades contra 27, sem luz. (a) estoura entidades e luzes. (c) fica de reserva |
| Telhado e "caixa nua" | (a) mudar `generators.js`; (b) "vestido" aplicado depois da geração | **(b)**: não toca em mapas modernos nem no arquivo de todos |
| Janelas maiores | (a) mudar a primitiva; (b) versão `v:2` | **(b)**: a entidade `window` salva guarda o tamanho antigo; sem versão o vão desalinha |
| Barraca | (a) parâmetro `open`; (b) tirar o painel de todas | **(b)**: é o defeito apontado, vale para mapas salvos |
| Temas de loja | (a) estilos novos em `style`; (b) campo `theme` separado | **(b)**: `style` define o câmbio |
| Pedra úmida | (a) mudar `stone`; (b) superfície nova `stone-wet` | **(b)**: `stone` é usada em todo o jogo |
| Prédios selados | (a) trocar por casas; (b) padrão do sobrado (casco aberto, topo `roof`, interior fundido) | **(b)**: já testado em `rowInteriors.js` |

## 4. Contratos (fixos; quem precisar mudar para e reporta)

### 4.1 Material em metros — `build/pbrKit.js` (P0)
```js
export const PBR = (parent, key, fill, surf) => Mesh   // surf: 'plaster'|'stone'|'wood'|'planks'|'roof-tiles'|'thatch'|'cobblestone'|'brick'
export function metricUV(geo, surf)                    // UV = metros / surfaceInfo(surf).scale
```
- Material sempre `texV(surf)` de `cityKit.js:17`: 0 programas novos.
- Por face: `t = normalize(cross(up, n))` (se n ≈ ±Y, `t = +X`), `b = cross(n, t)`, `u = p·t/escala`, `v = p·b/escala`. As telhas acompanham a água do telhado.
- Cilindros: `u = θ·R/escala`, `v = y/escala` (não usar a regra por face, a textura recomeçaria em cada gomo).
- **Teto de malhas**: casco 3, topo/telhado 2, mobília fundida 2, barraca 3.

### 4.2 Núcleo da espiral — `build/roundTower.js` (só `export`) e `build/spiralCore.js` (P0)
```js
// roundTower.js passa a exportar: tube, sector, slab, lay, towerDims, flightStart, SLOT_FROM, SLOT_TO
registerPrimitive('pack:spiral-stairs', …)             // params { R, n, seed, tone }, n 1..8, 1 malha
export function spiralEntity(B, { R, n, seed, tone })  // UMA entidade: stairs { fromLevel:0, toLevel:n, helix:{ rm, a0, sweep: n*270°, y0:0.08, y1:3*n } }
export function ringSegments(e, root, { r, N, bottom, top, door:{ w, h } | null })  // polígono de colisão com vão e verga
```
`levels.js:65`: `steps = max(14, ceil(|sweep| / 270° × 14))`. `_walkPath`: acima de 20 m de caminho, velocidade para terminar em até 10 s.

### 4.3 Prédio entrável (P1a, P1b, P3)
Entidades, todas no mesmo `groupId`:
1. casca: `collider:'none'`, `lodKeep:true`, colisão por `segments`;
2. porta: `lodKeep:true`, `hostProp:true`;
3. topo: `roof:true` + `footprint` (copiar `rowInteriors.js`, bloco `top.footprint`);
4. escada: `stairs`;
5. mobília: `fuseDecor` (uma por andar).

Sem luz nova, salvo onde este plano disser. Níveis de 3,5 m (mansão) e 4 m (armazém) caem no andar certo por `floor((y+0,6)/3)` **[CÁLCULO]**; gravar `level` explícito mesmo assim.

```js
buildWallTower({ x, z, facing, R, kind, color, seed, ears:[ang…], roof:'open'|'cone', gate:false }) → { ents, W, D, top:12 }   // build/wallTowers.js
buildBellTower({ x, z, facing, n, style, seed }) → { ents, W:5.6 }                                                             // build/bellTowers.js
buildCampanile({ x, z, facing, n, seed }) → { ents, W:6 }                                                                     // build/bellTowers.js
buildWindmill({ x, z, facing, seed, y }) → { ents, W:8.4, front:[x,z], spots:[…] }                                             // build/windmill.js
buildHall(kind:'mansion'|'warehouse'|'tradehall', e, { seed, uid }) → { ents, rooms, spots }                                   // build/cityInteriors.js
dressHouse(res, { seed, surf, big }) → { ents }                                                                                // build/medievalDress.js
```

### 4.4 Loja por tema (P7; reaproveitado nas Fases 6 e 7)
```js
// shop.style  = 'medieval' | 'modern'  → base do câmbio, NÃO muda
// shop.theme  = 'medieval' | 'japanese' | 'modern' | 'cyber' | 'fantasy'  → novo, opcional
shopData(kind, style, { name, culture, theme })
// tipos novos: 'armor' | 'potions' | 'traps' | 'fishing'; 'weapons' e 'general' refeitos
```
- Dados em `places/shopStock.js`: `STOCK[kind][theme] = [[idBiblioteca, preço, { name?, qty? }], …]`. `theme` ausente cai em `medieval` (japanese, fantasy) ou `modern` (cyber).
- Cada item sai com `item` copiado de `items/library.js entries()`. Id inexistente lança erro no teste Node, nunca em jogo.
- `shopData` sem `theme` e com tipo antigo devolve o mesmo de hoje, salvo `weapons` e `general` medievais, que ganham `item`.
- Temas `cyber`: P7 grava só a chave e o fallback; a Fase 7 preenche.

### 4.5 Barraca (P6)
- `STALL_KINDS` ganha **no fim**, com `extra:true`: `tackle` (pescaria), `arms`, `armor`, `supplies`, `potions`, `traps`. `STALL_ORDER = Object.keys(STALL_KINDS).filter(k => !STALL_KINDS[k].extra)`: sorteio antigo intacto.
- Mercadoria aceita `item:{kind,data}`. `stall.take`: `kind: good.item?.kind || good.kind`, `data: { ...good.item?.data, preset, price, unpaid, tags: [...], prop }`. Os campos da barraca vencem; as `tags` são unidas.

### 4.6 Isca (P7)
```js
// water/fishData.js
BAIT_ITEMS = [ { id:'worm', name:'Isca de minhoca', icon:'🪱', data:{ tool:'bait', bait:1 } }, { id:'live', name:'Isca viva', icon:'🦐', data:{ tool:'bait', bait:2 } } ]
rollFish(kind, rnd, { hour, rain, depth, bait = 0 })
```
- Servidor (`water.fish.bite`): procura a melhor isca na mochila do token, **consome 1**, passa `bait` ao sorteio e devolve `{ bait:{ name, left } }`.
- Efeito no sorteio: chance de lixo ×0,5; com prob. 0,35 (nível 1) ou 0,70 (nível 2) sorteia duas vezes e fica com a mais rara.
- Cliente (`nextBite`, `fishing.js:~264`): espera ×0,65 (nível 1) ou ×0,5 (nível 2) se houver isca.
- Sem isca: igual a hoje, com a mesma sequência de `rnd`.

### 4.7 Fogueira de cozinhar (P6 cria, P7 valida)
```js
cookFire(ents, { x, y, z, rot, theme, lights }) → { fire, light, emitter, seats }   // build/marketSquare.js, usa linkFire de generators.js
isCookStation(e)   // inalterada: "é um lugar de cozinhar"
isLit(e)           // nova em items/recipes.js: false só se interact.type==='fire' && state==='off', ou state==='destroyed', ou emissor com off:true
```
Fogão sem `state` continua valendo. Servidor recusa com "A fogueira está apagada. Acenda primeiro."; o cliente mostra o item desabilitado com o mesmo texto.

### 4.8 Mercado (P6; genérico por tema)
```js
marketPlan({ mode:'organizado'|'festival', theme, half, center:[x,z], keep:[{x,z,r}…], roads, kinds:[…], seed })
 → { stalls:[{x,z,rot,kind,params,shop,vendor:{x,z,facing}}], decor:{ primitive:'pack:market-decor', params }, clutter:[…], fire:{x,z,rot}, lights:[…] }
```
Função pura, com RNG próprio (`${seed}-f5-feira`). O gerador só converte em entidades.

### 4.9 Regra de sorteio
Todo sorteio novo usa `makeRng(`${seed}-f5-<assunto>`)`. Não consumir o `R` do gerador.

## 5. Descrição visual (o executor não inventa)

### 5.1 Vestido das casas genéricas (`pack:med-dress` + `pack:med-dress-roof`)
- **Base**: faixa de pedra (`stone`) de 0,6 m de altura, 0,10 m para fora.
- **Enxaimel** (`wood`, #4a3220 a #5e4028): esteios de 0,20 m nos cantos e a cada 2,2 a 2,8 m; soleira e frechal; travessa a 1,45 m; uma escora inclinada nos painéis de canto. Nada cruza porta ou janela (receber os vãos e pular o painel).
- **Reboco** (`plaster`): #e8dcc0, #efe6d0, #d9c7a0 ou #ead9b8, um por prédio.
- **Janelas**: moldura de 0,10 m, peitoril e duas venezianas abertas (verde #4a5a3a, vinho #6e2f2a ou azul #3f5468).
- **Porta**: verga, dois degraus se a soleira passar de 0,2 m, alpendre de 1,4×0,9 m nas lojas, placa de ferro pendurada.
- **Telhado** (entidade `roof` existente, params alterados): altura `clamp(min(W,D)*0,45, 1,8, 5,5)`; `roof-tiles`, ou `thatch` se `min(W,D) ≤ 9` e o material for madeira.
- **Topo** (`med-dress-roof`, `roof:true`): tábuas de empena, cumeeira em telhas de meia-cana, mísulas do beiral a cada 1,1 m, chaminé de pedra com chapéu. Se `min(W,D) > 12`: duas empenas transversais (água própria de 3,5 m) na fachada maior, para quebrar a caixa. Se > 7,5: 1 a 3 lucarnas.
- Máximo: 2 malhas em cada peça.

### 5.2 Janelas (largura × altura @ peitoril)
| Onde | Hoje | Novo |
|---|---|---|
| Vila A (`villageAssets.js:31-63`) | 0,8-0,9×0,9-1,0 | 1,10×1,20 @0,90 |
| Vila B | 0,9-1,6×1,1-1,25 | mín. 1,10×1,35 @0,85 |
| Vila C | 0,9-1,5×1,0-1,1 | mín. 1,10×1,25 @0,90 |
| Estabelecimentos e casas | 1,10×1,20 @0,90 | 1,35×1,45 @0,80 |
| Banheiro e cozinha | 0,70×0,60 @1,50 | 0,90×0,80 @1,40 |
| Sobrado, frente / lado | 0,78×1,05 / 0,5×0,5 | 1,00×1,30 / 0,70×0,80 |
| Armazém / mansão | 0,7×0,9 / 0,9×1,6 | 1,00×1,20 / 1,10×1,80 |

Folga mínima de 0,35 m até canto, porta ou outra janela; sem espaço, a janela cresce só até caber.

### 5.3 Torre da muralha (`pack:wall-tower`)
- R 3,5 (guarita e canto) ou 4,0 (portão), n 4: pisos a 0/3/6/9 e **terraço a 12 m**. Muralha a 11 m.
- Casco redondo em `stone` com UV em metros (sem as pedras avulsas da torre antiga): talude de 1,2 m, cinta a cada 3 m, 3 seteiras por andar com moldura, mísulas sob o parapeito. Alvo ≤ 2.500 triângulos, 2 malhas (pedra e madeira).
- `ears`: aletas de pedra de 2,4 m de espessura e 0,6 m de comprimento, até 11 m, nos ângulos onde a muralha chega. Fecham a fresta de ~0,21 m entre a parede reta e o casco redondo **[CÁLCULO]**.
- Terraço: peitoril de 0,75 m com colisão (não bloqueia visão nem tiro) + merlões até 1,6 m, 8 vãos de 0,7 m. Canto: telhado cônico de telha sobre 6 postes, beiral a 14,4 m, ponta a ~17,6 m. Guarita: aberta. Portão: cone + bandeira.
- Interior: porta de 1,2×2,2 m para dentro da cidade; térreo com cabide de armas, barris, banco e tocha emissiva; 2º nível com caixotes e feixes de flechas. Tudo fundido em 1 peça.
- Luz: só as 8 do portão, 1 no térreo (hoje têm 2 cada).

### 5.4 Sino e campanário
- **Igreja** (`pack:bell-tower2`): fuste quadrado de 5,6 m, escada em caracol interna (R 2,8), n 3: campanário a 9 m. Peitoris de 1,0 m com colisão nas 4 aberturas, sino animado como hoje (mover a lógica `rungAt`), flecha de telhas. `interact` de sino continua na entidade da torre.
- **Cidade** (`pack:campanile2`): 6 m de lado, n 6 (small) ou 7: piso dos sinos a 18 ou 21 m; altura total ~24 a 28 m, como hoje. Seteira a cada volta. Dois sinos.

### 5.5 Moinho (`pack:mill-tower`)
- Casco R 3,9 na base a 3,4 no alto, 9 m; interior cilíndrico de 2,75 m. Pedra até 3 m, reboco caiado acima. Porta real de 1,2×2,2 m, 5 janelas de 0,8×1,0 m.
- **Térreo**: 8 sacos de farinha, balança, caixa de farinha com bica, pá, vassoura, gato opcional. **1º andar (3 m)**: par de mós de 1,3 m com tina de madeira, moega e eixo vertical. **2º andar (6 m)**: roda de coroa de 2,2 m com 32 dentes e pinhão, girando junto com as velas.
- Capuz (`roof`): telhas de madeira, com as 4 velas de treliça e pano. As velas somem junto com o capuz quando alguém entra.
- NPC moleiro (reaproveita vendedor `market`, com farinha e pão).
- Lote passa de meia-largura 3,2 para 4,4 m.

### 5.6 Prédios da cidade
- **Mansão**: térreo com saguão, mesa de jantar, lareira, tapeçaria; 1º andar com quarto de dossel, escritório, baú. Morador + criada.
- **Armazém**: portão de 2,8 m, pilhas de caixotes, barris e fardos com corredor de 1,4 m, mezanino a 4 m com escada, guincho alinhado ao telhado corrigido. Conferente + carregador.
- **Salão de comércio**: porta central sob a arcada; térreo com 4 balcões (tecidos, especiarias, câmbio, cartório); 1º andar com mesa de guilda e estandartes. 2 mercadores.
- 3º andar da mansão: decorativo.

### 5.7 Pontes
- **Vila**: arco pleno de pedra com aduelas aparentes; encontros descem 2,6 m abaixo do tabuleiro; tabuleiro em `cobblestone`; parapeito de pedra de 0,85 m com capa e pilaretes nas pontas; musgo na linha d'água.
- **Cidade**: guarda-corpo de pedra de 1,0 m nos trechos sem loja, pilares até o leito −1,9 (já é) com quebra-mar.
- **Levadiça**: correntes e guarda-corpo de corda com postes de 1,0 m onde hoje há muro invisível.

### 5.8 Barco
- Vela: grade 10×8, verga de madeira no alto (y 4,9), pé a y 1,9, largura igual à de hoje, barriga máxima de 0,16×largura no terço inferior, 2 forras de rizes, listras verticais creme #e6dcc0 e vermelho #8e3a30. 4 cabos dos cantos ao convés, 6 enxárcias.
- Material: `clothMaterial` + `clothGeo` de `engine/nature.js:2422` (já ondula com o vento e já é aquecido). Borda presa na verga, amplitude crescente até o pé.
- Casco em `planks`.

### 5.9 Barraca e mercado
- **Barraca**: sem painel de trás nem prateleira alta. Balcão com degrau de exposição de 0,2 m no fundo (y 1,11, z 0,14). Vendedor a 0,75 m atrás do balcão, sob o toldo, visível da cintura para cima. Nada pendurado abaixo de 1,85 m. Vigas 0,06 m **abaixo** do pano (hoje atravessam). Madeira em `wood`, toldo listrado.
- **Organizado**: duas alas paralelas voltadas para o corredor central de 4 m, cores alternadas de toldo, caixotes alinhados, varais de bandeirolas entre postes.
- **Festival**: barracas em anel irregular (±12°, ±0,8 m), mais bandeirolas cruzadas, lanternas coloridas emissivas, tapetes no chão, barris virados, músico, palco de 3×2 m.
- Os dois: 4 entradas de 3,2 m livres, poço ou chafariz no centro, fogueira com caldeirão e 4 troncos a 7 a 9 m do centro, longe de toldo (≥ 2,5 m).
- Total de barracas: 6 / 8 / 10. `pack:market-decor` junta bandeirolas, postes, lanternas, tapetes e caixotes: 2 malhas, sem sombra nas bandeirolas.
- **Pescaria**: toldo azul-esverdeado, varas em pé num barril, balde com iscas, peixes sobre gelo e folhas, rede pendurada na lateral, placa de peixe.

### 5.10 Masmorra e caverna
- **`stone-wet`** (superfície nova, no fim de `SURFACES`, escala 2 m): blocos talhados irregulares, juntas escuras de 2 a 3 cm e fundas, 2 a 3 rachaduras por ladrilho, musgo só nas juntas de baixo, manchas úmidas com rugosidade 0,25 a 0,45 (o resto 0,85). Força do normal 3,0; `normalScale` 1,4.
- **Corredor** (a cada 4 a 6 m, alternando lados): `dng-dressing` (musgo, lajes, ralo, teia, poça), e um item entre raiz, corrente, entulho, ossada, barril quebrado, caixote mofado, balde, goteira. Passagem livre ≥ 1,2 m.
- **Sala**: completar até 14 a 18 objetos por 100 m² conforme o tipo: prisão (gaiola, grades, algemas, palha), depósito (barris, caixotes), santuário (altar, castiçais, crânios), genérica (braseiro, pilar quebrado, entulho).
- **Caverna**: teto irregular a 4 a 5,5 m; estalactites de 0,4 a 1,8 m em grupos de 3 a 7, estalagmites correspondentes, 3/5/7 colunas ligando chão e teto (com colisão, só em área com ≥ 5 m livres), raízes perto da entrada, 3/5/7 poças refletivas (rugosidade 0,05), ossadas, restos de acampamento, cristais e cogumelos existentes. Alvo ≥ 9 objetos por 100 m² de chão real.

## 6. Ordem e paralelismo (máx. 3 executores)
```
Onda 0:  P0 núcleo (portão: teste da espiral)  ·  P7 lojas, isca, cozinha  ·  P8 masmorra e caverna
Onda 1:  P1a torres da muralha  ·  P1b sino, campanário, moinho  ·  P3 prédios da cidade
Onda 2:  P2 casas  ·  P4 pontes e barcos  ·  P6 barracas e mercado        (só depois de F4 P1 e P5b)
Onda 3:  P9 geradores (um executor)                                       (só depois de F4 P7)
Onda 4:  P10 integração (um executor)  ·  P2c opcional
```
Nada de importar arquivo que ainda não está no disco: P9 é o único que liga peças novas aos geradores.

**Conflitos com a Fase 4**
| Arquivo | Dono na F4 | Quem usa na F5 | Quando |
|---|---|---|---|
| `build/villageAssets.js`, `build/villageProps.js`, `build/stallGoods3d.js` | P5b | P2, P4, P6 | depois de P5b |
| `build/medieval.js`, `medievalVillage.js`, `themeFeudal.js`, `fromDrawing.js` | P7 | P9 | depois de P7 |
| `engine/nature.js` | P1 | P4 (só `export` de `clothMaterial` e `clothGeo`) | depois de P1 |
| `engine/assetPack.js` | P5a | P2c | depois de P5a |
| `actions/climb.js` | F2, ainda não commitado | P4 (uma linha) | já |

## 7. Pacotes
Regras comuns: comentário `V9 (5.x)`. Teste reprova no HEAD (6f62a47, via `routeSwap` de `tests/v6d_lib.mjs`) e passa no novo. Esperar condição, nunca tempo fixo. Um navegador por vez. Comando a partir de `tools/qa`:
`GPU=1 node run.mjs http://localhost:<porta> tests/<arquivo> out/<pasta>`. Testes Node: `node tests/<arquivo>`. Folha de imagem obrigatória. Primitiva nova: material registrado para aquecimento, 0 programas compilados em quadro de jogo.

### P0 — Núcleo (kit em metros e espiral)
**Arquivos**: novos `build/pbrKit.js`, `build/spiralCore.js`; `build/roundTower.js` (só `export`), `engine/levels.js` (65 e `_walkPath`); testes `y9_f5_nucleo_node.mjs`, `y9_f5_espiral.mjs`, `y9_f5_folha_node.mjs`.
1. Exportar as funções de `roundTower.js` (4.2) sem mudar nenhuma linha de geometria.
2. `pbrKit.js` conforme 4.1.
3. `spiralCore.js`: juntar os lances de `fillFlight` f = 0..n−1 numa malha; `spiralEntity`; `ringSegments` (vão da porta e verga).
4. `levels.js:65`: passos proporcionais ao `sweep`; velocidade em `_walkPath`.
5. `y9_f5_folha_node.mjs`: rasterizador em Node para folhas de peças, com caminhos relativos ao arquivo.
6. **Portão**: torre de teste R 3,5, n 4, uma escada. Subir e descer (a) pelo menu e (b) andando com as teclas; parar em 5 pontos; entrar e sair do terraço.

**Aceite**: chega a 12 m ±0,1 e volta a 0,08 ±0,1 nos dois modos, 3 sementes; nenhuma queda > 0,35 m; `y9_f3a_torre.mjs`, `w4_torres_subida.mjs` e `v7y3_tower.mjs` passam; UV: densidade de textura igual (±5%) em faces de 1 m e de 10 m.
**Plano B**, se (b) falhar: n entidades `stairs`, uma por lance (como hoje), com a malha só na primeira. Se ainda falhar acima de 3 lances: escada em lances retos junto às paredes, planta quadrada. **P1a e P1b não começam antes do portão passar.**

### P1a — Torres da muralha
**Arquivos**: novo `build/wallTowers.js`; testes `y9_f5_muralha_node.mjs`, `y9_f5_muralha.mjs`.
1. `pack:wall-tower` (casca, 5.3) e `pack:wall-tower-top` (terraço e telhado, `roof` + `footprint` igual ao de `roundTower.js`, bloco `rf.footprint`).
2. `buildWallTower` (4.3): 5 entidades; com `gate:true`, + 1 luz e baú.
3. Peitoril com `segments` de topo +0,75: bloqueia passo, não visão nem tiro. Copiar a regra do parapeito `walk:1` da ameia.

**Aceite**: ≤ 5 entidades (≤ 7 no portão); casca ≤ 2 malhas e ≤ 2.500 triângulos; topo ≤ 2 malhas; arqueiro no terraço acerta alvo a 20 m no chão; ninguém cai pelo vão; com a câmera longe, interior fora do desenho.
**Folha**: guarita, canto, portão; de fora, térreo, meio da escada, terraço, corte.

### P1b — Sino, campanário e moinho
**Arquivos**: novos `build/bellTowers.js`, `build/windmill.js`; testes `y9_f5_sino_moinho_node.mjs`, `y9_f5_sino_moinho.mjs`.
1. `buildBellTower`, `buildCampanile` (5.4): piso dos sinos em `3*n`; sino animado copiado de `church.js:220-242`.
2. `buildWindmill` (5.5): casco, escada, porta, capuz com velas, mecanismo, mobília fundida por andar. Velas e engrenagens param quando fora da vista (`_lodSleep`).
3. Primitivas antigas `bell-tower`, `city-campanile` e `vv-windmill` ficam como estão.

**Aceite**: subir e descer até o topo nos três; tocar o sino de baixo e de cima; moinho ≤ 8 malhas visto de fora e ≤ 14 entidades; velas não atravessam a porta nem o chão (folga ≥ 0,8 m).
**Folha**: três prédios de fora, cada andar por dentro, mecanismo de perto.

### P2 — Casas
**Arquivos**: `build/villageAssets.js`, `build/villageHouses.js`, novo `build/medievalDress.js`; testes `y9_f5_casas_node.mjs`, `y9_f5_casas.mjs`.
1. `vv-shell` e `vv-roofkit` com `PBR` (reboco, pedra, madeira, telha ou palha). Vale para mapas salvos: **silhueta e vãos iguais**.
2. `villageAssets.js:31-63`: tabela de janelas `v:2` (5.2). Sem `params.v`, a antiga. `villageHouses.js` grava `v:2` e cria as entidades `window` do mesmo tamanho.
3. `roofkit` 253-335: musgo em placas irregulares no lugar das esferas (283); cumeeira em meia-cana no lugar do cilindro (286).
4. `TRADES` (24-30): + `armorer` (armor), `alchemist` (potions), `trapper` (traps), `outfitter` (general, no lugar de sapateiro duplicado); ferreiro (tipo C) vende `weapons`. Placas novas no letreiro.
5. `dressHouse` (5.1): lê paredes, portas e janelas de `res`, altera `height` e `material` do telhado, aumenta as `window`, cria as 2 peças. Ignorar se `decay`, terror, cultura japonesa ou `dress:false`.

**Aceite**: nenhuma viga sobre porta ou janela (teste por interseção em 3 mapas × 3 sementes); folga telhado × parede 0 a 0,05 m; janelas nos tamanhos da tabela em ≥ 95% (o resto justificado por falta de espaço); casa salva antiga abre com vãos alinhados.
**Folha**: 8 prédios antes e depois (taverna, loja, casa de cura 30×24, casa pequena, A, B, C), de frente, de canto e de cima.

### P2c — Compensação de desenhos (opcional; só depois de medir)
**Arquivo**: `engine/assetPack.js`. Fundir por material `chandelier` (28 malhas), `shelf-potions` (36), `crate-wood` (15), `barrel-wine` (8). Mesma imagem (diferença média ≤ 1/255). Só fazer se `y9_f2_vila_custo` mostrar que essas malhas são desenhadas uma a uma.

### P3 — Prédios da cidade
**Arquivos**: `build/cityBuildings.js`, `build/rowInteriors.js`, novo `build/cityInteriors.js`; testes `y9_f5_predios_node.mjs`, `y9_f5_predios.mjs`.
1. **Armazém** (`city-warehouse`): trocar `top + FH` por `top` em `gable` (2), `by`, janela da empena e chaminé. Conferir que o fardo do guincho não entra no chão (`by - 5.0`). Vale para mapas salvos.
2. `CM` de paredes e telhados → `PBR`; metal, vidro e ouro ficam.
3. `params.open:1` em mansão, armazém e salão: casco aberto com vão de porta, sem telhado; peças `-top` com `roof`. Sem `open`, peça fechada como hoje.
4. `buildHall` (4.3, 5.6) no padrão de `buildRowInterior`, chamado **depois** do relevo.
5. Sobrado: janelas `v:2`. Peça `pack:city-doorstep` com 1 a 4 degraus, para P9 abrir casas com `g` até 1,15.
6. Conferir as portas da catedral (302); corrigir só se houver sobreposição real.

**Aceite**: folga telhado × parede do armazém ≤ 0,05 m em 8 variantes (reprova no HEAD: 3 m); cada prédio aberto tem porta que abre, andar superior alcançável, ≥ 10 objetos e ≥ 1 morador; ≤ 18 entidades por prédio; 0 luzes novas.
**Folha**: armazém antes e depois; os 3 prédios de fora e por andar.

### P4 — Pontes e barcos
**Arquivos**: `build/cityPort.js`, `build/medievalBridge.js`, `build/villageProps.js` (134-187), `actions/climb.js` (29), `engine/nature.js` (só `export`); testes `y9_f5_pontes_node.mjs`, `y9_f5_pontes.mjs`.
1. `climb.js:29`: incluir `ponte|bridge|p[ií]er|cais|guarda-corpo|parapeito` em `NO_PROP`.
2. `vv-bridge`: `PBR`; `segments` com encontros e tímpanos fechados do fundo até 0,1 m abaixo do tabuleiro; novo `params.foot` (padrão atual). O vão do arco fica livre para a água.
3. `medievalBridge.js`: malha de postes e corda; `segments` laterais com `top` de 4 para 1,05.
4. `city-bridge`: guarda-corpo com malha e colisão nos trechos sem loja.
5. `city-boat`: vela (5.8), casco `PBR`; preservar `len` e `seed`.
6. Teste de guarda: `|y do barco − y da água| ≤ 0,05` em 9 cidades e no Japão feudal.

**Aceite**: ninguém atravessa pedra por baixo (varredura de 24 direções nas 2 pontes); parapeito não é escalável; a travessia andando funciona nas 3; levadiça abre, fecha e bloqueia como antes (`v8w2_C_drawbridge*`); vela toca a verga (folga ≤ 0,02 m) e se move com vento, parada com vento 0.
**Folha**: cada ponte de lado, por baixo e no tabuleiro; barco com vento 0, médio e forte.

### P5 — (número não usado: moinho está em P1b)

### P6 — Barracas e mercado
**Arquivos**: `engine/assetStalls.js`, `build/stallGoods3d.js`, `places/stallGoods.js`, `mods/stalls.js`, `server/mods/stalls.js`, novo `build/marketSquare.js`; testes `y9_f5_feira_node.mjs`, `y9_f5_feira.mjs`.
1. `assetStalls.js:34-35`: tirar painel e prateleira; degrau de exposição; vigas abaixo do pano; `STALL_FRAME` (`stallGoods3d.js:25`) `shelves: [{ y:1.11, z:0.14 }]`, `hang.y` com fundo ≥ 1,85. Nos 4 estilos.
2. 6 tipos novos (4.5) com 4 mercadorias cada e desenho próprio em `drawGoods`.
3. Reduzir a barraca de 9.292 para ≤ 6.000 triângulos (menos gomos em frutas e potes).
4. `server/mods/stalls.js:54-57`: `item` completo.
5. `marketPlan`, `pack:market-decor`, `cookFire` (4.7, 4.8).

**Aceite**: raio do olho do comprador (1,6 m, a 1,4 m do balcão) ao peito do vendedor livre nas 23 variedades × 4 estilos (reprova no HEAD); pegar vara e isca da barraca e **pescar com elas**; `stallParamsAt` devolve o mesmo de antes em 500 posições; `marketPlan`: 4 entradas de 3,2 m, nenhuma sobreposição, 20 sementes × 3 tamanhos × 2 modos.
**Folha**: 6 barracas novas, 4 antigas antes e depois, praça organizada e festival de cima e na altura do olho.

### P7 — Lojas, isca e cozinha
**Arquivos**: `build/catalog.js`, novo `places/shopStock.js`, `build/establishments.js` (só `genShop` e `front`/`title`), `items/recipes.js`, `items/cooking.js`, `mods/items.js` (120), `server/mods/items.js` (545-612), `water/fishData.js`, `water/fishing.js`, `server/mods/water.js` (68); testes `y9_f5_lojas_node.mjs`, `y9_f5_isca_node.mjs`, `y9_f5_cozinha.mjs`.
1. `shopStock.js`, preços em po:
   - **armas**: `x:dnd-espada-longa` 15, `x:dnd-adaga` 2, `x:dnd-flechas` 1, + machado, lança, arco e besta com os ids `x:dnd-*` existentes e o preço da biblioteca;
   - **armaduras**: `x:armor-leather` 10, `-studded` 45, `-hide` 10, `-chain-shirt` 50, `-scale` 50, `-ring` 30, `-chain` 75, `-breastplate` 400, `x:shield` 10, `x:dnd-elmo-aberto` 10, `x:dnd-coifa` 8;
   - **armaduras, japonês**: `-leather` ("Dō de couro"), `-scale` ("Dō de lamelas"), `x:dnd-kabuto` 25;
   - **poções**: `p:heal` 50, `p:heal-greater` 150, `p:antidote` 50, `p:strength` 120, `p:speed` 150, `p:stoneskin` 150, `p:nightsight` 80, `p:sober` 5, `x:dnd-agua-benta` 25. **Não usar `x:dnd-pocao-cura`: é genérica, sem efeito**;
   - **armadilhas**: `x:dnd-armadilha-caca` 5, `x:dnd-estrepes` 1, `x:dnd-esferas` 1, `x:dnd-sino` 1, `x:dnd-fogo-alquimico` 50, `x:dnd-acido` 25, `x:dnd-ferramentas-ladrao` 25;
   - **gerais**: mochila, saco-dormir, racoes, pederneira, lanterna-coberta, oleo, vela, kit-escalada (`x:dnd-*`);
   - **pesca**: `f:rod` 5, isca de minhoca (5) 1, isca viva (5) 3, `f:tilapia`, `f:truta`, `f:sardinha` 1.
2. `shopData` com `theme` (4.4). `genShop` aceita `armor`, `potions`, `traps`, `fishing`: frente `store-weapons` com manequins de armadura para `armor`; `store-general` com prateleiras para os demais; títulos medievais.
3. Isca (4.6). Registrar `BAIT_ITEMS` na biblioteca, categoria Pesca.
4. `isLit` no servidor (`nearestStation` ignora apagada se houver acesa; `cook.make` recusa) e no cliente.

**Aceite**: todo id existe; comprar cada item pelo servidor entrega `kind` e `data` iguais à biblioteca; poção comprada cura; arma comprada ataca; fogueira apagada recusa, fogão sem `state` cozinha; isca consome 1 por mordida, sem isca a sequência de sorteio é idêntica à antiga; raridade média sobe em 5.000 sorteios; `v7w1_shops`, `y9_shop_buy`, `x5_c2_cook`, `y9_f2c_fish` passam.

### P8 — Masmorra e caverna
**Arquivos**: `engine/proceduralTextures.js` (só acrescentar), `build/dungeonShell.js`, `build/dungeonModular.js`, `build/dungeonAssets.js`, `build/dungeonProps.js`, `engine/generators.js` (só `genCave`, 1658-1805), novo `build/caveDress.js`; testes `y9_f5_masmorra_node.mjs`, `y9_f5_masmorra.mjs`.
1. `stone-wet` (5.10). Conferir se a lista de materiais de parede (`structureViews.js`, `WALL_MATERIALS`) precisa da entrada; se sim, uma linha ali.
2. `dungeon` e `dungeon-modular`: paredes, pisos e teto novos em `stone-wet`.
3. `dungeonShell.js` (depois de 209 e das salas): enchimento de corredores e salas (5.10) com RNG próprio, fundido por célula de ~12 m. Não bloquear portas nem armadilhas (269).
4. `dungeonModular.js`: preencher os corredores hoje vazios.
5. `caveDress.js`: `pack:cave-ceiling` (mesmas marcas de `dungeon-ceiling`: `level 0`, `climb:false`, sem sombra), `pack:cave-formations` (estalactites, estalagmites, colunas), poças. Chamado no fim de `genCave`.
6. Luzes: **as mesmas**; tochas e braseiros novos só emissivos.

**Aceite**: 0 corredores vazios > 4 m²; salas ≥ 14 obj/100 m²; caverna ≥ 9 por 100 m² de chão real; caminho entre todas as salas livre com raio de 0,45 m (busca em grade, 10 sementes); `v7y_cave` e `v8y_cavewalk` passam; mesma contagem de luzes do HEAD; +40 desenhos no máximo por vista.
**Folha**: corredor e 4 tipos de sala antes e depois; caverna em 3 pontos; pedra de perto com luz rasante; vista de cima com o teto oculto.

### P9 — Geradores (um executor, depois da F4 P7)
**Arquivos**: `build/medieval.js`, `medievalCity.js`, `medievalRelief.js`, `medievalVillage.js`, `church.js`, `towers.js`, `establishments.js` (1125, gancho do vestido), `themeFeudal.js` (396-416), `ui/generatorDialog.js` (opção de mercado); teste `y9_f5_geradores_node.mjs`.
1. **Portão do castelo** (`medieval.js:397`): no lado do portão, dois taludes com 6 m livres no centro, usando `wallMid` como em `monAdarvePick`. Só mapas novos.
2. `wallTower` (604-621): cantos, guaritas e portão por `buildWallTower`; tirar o "Coroamento". Reservar 2×2 m na frente da porta em `used`. `ears` pelos lanços vizinhos. Um arqueiro no terraço a cada 4 torres.
3. Mansão, armazém e salão: `open:1` + `buildHall` depois do relevo (junto dos sobrados, 1303-1318). Sobrado: `g` até 1,15 com degraus.
4. Campanário por `buildCampanile`; `church.js:398` por `buildBellTower`, com deslocamento `W/2 + 2,85` e pegada maior na colina da vila.
5. Moinho: `site(4.4, 4.4, 200, half*0.5, 1.2)` (486) + `buildWindmill` + moleiro.
6. **Ponte da vila**: antes de `reliefTiles` (~489), dois pads **sólidos** de 5×5 m nas cabeceiras, na mesma altura `y0 = max(0,35, média das duas)`; ponte com `y = y0`. **Ponte da cidade**: pads sólidos de 6×9 m a 0,9 nas duas cabeceiras (sólido vence a estrada).
7. Estabelecimentos e casas: `dressHouse` em `generateEstablishment` (estilo medieval) e nas chamadas de `generateHouse` de `medieval.js`.
8. Moradores (`medieval.js:1402`): o primeiro entra mesmo com `P.full` (`force`).
9. **Mercado**: vila (384-403) e praça da cidade por `marketPlan` + `cookFire`; a luz da fogueira substitui uma das luzes da praça (teto atual ≤ 9, linha 410). Opção `mercado: auto | organizado | festival` no diálogo.
10. **Regra das lojas**: ofícios das casas + barracas somam sempre armas, armaduras, gerais, poções, armadilhas e pesca. O que não couber em casa vira barraca. Na cidade, nova ordem de `estList`: weapons, restaurant, armor, general, potions, clothes | butcher, market-small, library | traps, hospital, accessories.
11. **Japão** (`themeFeudal.js:396-416`): 6/7/8 barracas com os tipos novos, `style:'medieval'`, `theme:'japanese'`, visual `japanese`; 1 `cookFire`.
12. Torre do menu (`towers.js:106`): até 4 andares se o portão de P0 passou; caso contrário, corrigir o texto da descrição. `medieval.js:1238` (acampamento): dar luz e emissor ao fogo com `linkFire`.

**Aceite** (10 sementes × 3 tamanhos, vila e cidade; 3 × 3 no Japão):
- 0 prédios sem porta; 0 selados (salvo os de §10.3); 0 casas sem morador;
- 0 taludes a menos de 3 m do eixo do portão;
- `|terreno − ponta da ponte| ≤ 0,12 m` nas duas pontas e inclinação ≤ 25% nos 4 m seguintes;
- os 6 tipos de loja presentes; 1 fogueira acesa ou mais;
- 0 sobreposições de pegada; determinístico; vila de terror idêntica ao HEAD;
- entidades ≤ +8%; luzes ≤ HEAD; tempo de geração ≤ +15%.

### P10 — Integração (um executor)
1. `y9_f5_cidade_custo.mjs`: cópia de `y9_f2_vila_custo.mjs` para `medieval-city` small seed 7, 3 vistas. **Medir a base antes da Onda 1**, com a F4 já entregue.
2. `y9_f5_compat.mjs`: gerar vila e cidade no HEAD, salvar, abrir no código novo. Colisões e portas iguais, salvo a lista classe T.
3. `y9_f5_shader.mjs`: 0 programas compilados em jogo ao entrar em torre, moinho, mansão, masmorra e caverna.
4. Rodar a lista de regressão:
   - **Node**: `x5_d3a_village_node`, `x5_d3b_medcity_node`, `x8_p5_city_node`, `v8w2_C_village_node`, `y9_walls_node`.
   - **Navegador**: `v5t2_city`, `v7y2_city`, `x5_d3b_towers`, `x5_d3b_towers_w4`, `x5_d3b_assets`, `w3_feira`, `v7w2c_stalls`, `x5_d2_stalls`, `v5t_stall`, `v6a_bridge`, `v7q_bridge`, `y9_f2b_climb`, `w3_torres_*`.
   - Podem mudar de valor esperado por decisão deste plano: contagem de `city-tower`, `city-talus`, barracas e torres por andar. Atualizar só isso, com comentário; qualquer outra falha é regressão.

## 8. Limites de desempenho
O teto de **+10% é da fase inteira**, sobre a base medida depois da F4. Cotas em desenhos por quadro, com sombra (vila small seed 7; base conhecida ~550/1.130/740 em praça/alto/rua):

| Pacote | Praça | Alto | Rua |
|---|---|---|---|
| Mercado e fogueira | +22 | +40 | +26 |
| Casas (P2) | +10 | +30 | +20 |
| Moinho, sino | +6 | +12 | +8 |
| Ponte | +2 | +4 | +2 |
| Reserva | +15 | +27 | +18 |
| **Total** | **+55** | **+113** | **+74** |

Cidade, repartição dos 10%: torres 35%, prédios 25%, casas 20%, feira 15%, pontes e barcos 5%.
JS p50 ≤ +10%. Programas em jogo: 0. Texturas novas: só `stone-wet` (as outras já existem).
Entidades nas torres **[CÁLCULO, cidade média]**: ~30 torres × (+4) − 8 × ~21 = cerca de −50.
Quem estourar a cota para e reporta; primeira saída é P2c, segunda é tirar sombra de enfeites.

## 9. Riscos
| Risco | Resposta |
|---|---|
| Escada de 4 a 7 voltas não sobe no motor | Portão em P0, planos B e C |
| Mercado estoura a cota da praça | Barraca ≤ 6.000 triângulos, enfeite fundido, P2c |
| Vista de cima dentro da torre: lajes acima tapam o personagem | Igual às torres atuais; conferir em P1a. Se incomodar, a laje dos andares altos vai para a entidade `roof` |
| Janela aumentada invade parede interna | Folga de 0,35 m e teste de interseção |
| Pads sólidos criam degrau na estrada | Aceite de inclinação em 4 m; aumentar a queda do pad |
| Igreja e moinho com lote maior mudam a posição de outras coisas em mapas novos | Aceitável; mapas salvos não regeneram |
| Teto da caverna quebra câmera, luz ou `caveLink` | Copiar as marcas de `dungeon-ceiling`; `v8y_cavewalk` |
| Dois donos no mesmo arquivo com a F4 | Ordem do §6 |

## 10. Decisões do dono (padrão em negrito; o trabalho não para)
1. "Telhados triangulares com modelo quadrado": **tratar como as casas genéricas em caixa** (5.1). Mostrar a folha antes e depois; se ele falava de outra casa, pedir uma captura.
2. Mercado: **automático por semente (60% organizado, 40% festival), com escolha no diálogo**.
3. Ficam decorativos: **lojas em cima da ponte da cidade, andares 2 em diante dos sobrados, 3º andar da mansão**. A frase diz "TODAS"; abrir também custa mais entidades por cidade.
4. Item de armadilha: **só venda; quem arma é o mestre**. Jogador armar é mecânica nova, fora desta fase.
5. Barraca sem painel: **também nos mapas salvos** (defeito).
6. Fogueira apagada: **não cozinha**; basta acender.
7. Pesca sem isca: **continua funcionando**.
8. Passagem direta do terraço da torre para o adarve (0,8 m de desnível): **não fazer**; o adarve já tem escadas próprias.
9. Rampa do portão do castelo em cidades já salvas: **fica**; é uma entidade salva. O mestre pode apagá-la.

## 11. O que não foi verificado
| Item | Confiança | Como confirmar |
|---|---|---|
| Espiral de mais de 3 lances no motor, andando e pelo menu | média | `y9_f5_espiral.mjs` (P0) |
| Interpretação de "modelo quadrado" | média-alta | folha de P2 + dono |
| Muro invisível da levadiça = queixa das "paredes escaláveis" | média | `y9_f5_pontes.mjs` no HEAD |
| Barcos "submersos" que o dono viu | baixa | 9 cidades e Japão corretos em Node; testar com ondas fortes e barco posto à mão |
| Parede cortar o vão da `window` depois de redimensionada fora do gerador | média-alta | `y9_f5_casas.mjs` |
| Se `chandelier`, `crate-wood` etc. são desenhados malha a malha | desconhecida | contagem em `y9_f2_vila_custo` com e sem a peça |
| Custo de quadro da cidade (não há base medida) | — | P10, passo 1 |
| Base da vila depois da F4 | — | repetir `y9_f2_vila_custo` |
| Colisão da ponte levadiça e da `arched-bridge` | lida, não medida (erro no meu arnês) | P4 |
| Portas duplicadas na catedral | baixa | P3, passo 6 |
| Aparência com luz, sombra e normais reais | — | as folhas em Node não simulam isso; imagens no navegador em P2, P3, P8 |

**Confiança geral**: alta nos defeitos marcados [MEDIDO] (telhado do armazém, talude, coroamento, pontes, vela, corredores vazios, itens genéricos); alta na causa da parede das vendinhas ([LIDO] e [VISTO]); média nas estimativas de custo, que dependem da base pós-F4.

---

## Revisão do Opus principal (23/12): vale sobre o texto acima
- Plano, contratos, ondas e donos de arquivo ACEITOS. Decisões do §10 no padrão recomendado, com duas mudanças:
  - §10.3: o pedido diz TODAS as casas. As lojas em cima da ponte da cidade deixam de ser casas falsas: viram bancas abertas (frente aberta, mercadoria à vista, vendedor), sem porta pintada (P4 faz a peça, P9 põe o vendedor). Os andares altos dos sobrados podem ficar decorativos se a escada não couber, desde que o térreo seja entrável; dizer isso no relatório final ao dono.
  - §10.1: a folha antes/depois de P2 é vista por mim antes de P9 ligar o vestido nas casas.
- P0 é portão: P1a e P1b só começam depois do relatório dele, revisto por mim.
- P7 e P8 (Onda 0) podem rodar com a Fase 4 em curso: não dividem arquivo com ela. P8 mexe em `engine/generators.js` SÓ em `genCave`.
- Folhas de imagem: qualidade no nível das folhas aprovadas da Fase 3 (monstros e metrô). Peça que pareça caixa, cano ou cone liso volta.
- Teste de navegador é o gargalo (um por vez): cada pacote junta suas checagens em no máximo 2 arquivos de navegador e deixa o resto em Node.
- Rasterizador e arnês em Node do arquiteto: copiar da pasta temporária da sessão para `tools/qa/tests` só com caminhos relativos (P0).

## Andamento e pendências achadas na execução (30/12)
- P0: portão ok em Node (torre de 12 m pelo menu e pelas teclas, 0 quedas) e `x5_d3b_medcity_node` 9/9. A "trava" relatada na cidade era o limitador de CPU antigo, não o código. Falta navegador: `y9_f5_espiral`, `y9_f3a_torre`, `w4_torres_subida`, `v7y3_tower`.
- P8: ok em Node; falta navegador (`y9_f5_masmorra`, `v7y_cave`, `v8y_cavewalk`, `y9_f3p_boxes`).
- P10 decide: (a) em combate, subir a espiral pelo menu custa ~0 m, porque `server/handlers.js:364-380` só soma o horizontal; (b) degrau de tempo em 20 m (3,5 s para 9,6 s) atinge escadas de adarve já salvas; suavizar; (c) quem para no meio da escada a mais de 3,5 m das pontas não tem Subir/Descer; (d) no corte de andar a espiral inteira continua visível; (e) masmorra grande: 7 salas sem caminho a r 0,45 (preexistente).
