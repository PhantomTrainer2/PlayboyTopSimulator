# Plano F4 — Fase 4 (vegetação, editor de flora, plantações e espantalhos)

Diagnóstico e plano do arquiteto (2026-12-23, HEAD 6f62a47). Nada foi alterado no repositório.
**[LIDO]** = visto no código · **[MEDIDO]** = script Node ou navegador (Edge, RTX 4060, preset alta) sobre o código real · **[CÁLCULO]** = conta com números
lidos/medidos · **[HIPÓTESE]** = sem prova. Fotos do "antes": §11.

## 0. Resumo
- **Vento**: existem 7 cópias de fórmulas de balanço, com amplitudes e ritmos diferentes. O "descompasso" é real: no vento padrão a ponta da
  grama oscila 0,23 da altura e a flor do campo japonês 0,56 (2,4x mais); no vento forte a flor passa da própria altura (1,29) **[MEDIDO]**.
  Solução: uma função GLSL única (arco de comprimento constante, mesma onda para tudo).
- **"Grama clara estranha" no Japão**: é um disco opaco `#74893a` desenhado por cima do terreno (`build/assetsJpFlora.js:268`). O campo
  japonês sai da malha própria e entra no anel global da flora; o disco some (resolve também o item da Fase 6).
- **Editor**: o servidor já aceita e protege tudo; o que bloqueia é um defeito do cliente: `_applyGrassSettings` (`engine/terrain.js:749-751`)
  soma sobre a configuração anterior, então chave apagada pelo desfazer continua viva na tela **[MEDIDO]**. Zonas viram lista por chave na entidade
  `terrain`, assadas numa textura pequena lida no VÉRTICE (sem amostrador novo no fragmento, sem regenerar a grama ao trocar cor).
- **Plantações**: `pack:crop-field` é caixa/esfera; vira campo instanciado com 3 níveis de detalhe, 10 culturas, sulcos e vento.
- **x6_groundcover**: defeito do **teste** (raios antigos fixos), não do jogo. Conserto de 5 linhas no pacote P8.
- 9 pacotes em 5 ondas (a Onda 0 só publica nomes novos); a vila de referência pode ganhar no máximo +120 mil triângulos (~2,5%) e +4 desenhos **[CÁLCULO]**.

## 1. Frase do documento → situação → pacote
| Frase | Situação hoje | Pacote |
|---|---|---|
| 4.1 "NENHUMA vegetação em forma geométrica primitiva… modelo botânico próprio" | **Parcial.** Já orgânicos: 14 camadas da flora do chão (`build/floraArchetypes.js`), árvores e `pack:bush` (`engine/nature.js:2345`), bambu, sakura/momiji/matsu (alias em `assetsJpFlora.js:289-300`). O cone do pinheiro (`nature.js:1210`) é só o miolo escuro escondido pelos galhos: atendido. **Não atendidos**: lista do §2.4 | P3, P4, P5a, P5b |
| 4.1 "…e animado" | Parcial: soltas `bush/flowers/fern/reeds` balançam (`wind.js:25`, `assetPack.js:1764`); canteiros, sebes, vasos externos, culturas e campo sem terreno não | P1 (função), P3, P5a/b, P2b |
| 4.1 "Unifique a física do Flower Field com o sistema global" | **Não.** `pack:flower-field` usa malha e vento próprios (`assetsJpFlora.js:40-57,254-285`); `flowerfield` sem terreno é estático (`flowerField.js:128-134`) | P1, P2b |
| 4.1 "Flower Fields bem maiores" | **Não.** Teto 60 m e 4000 flores (`flowerField.js:14,37-38,123`; `floraRing.js:486`: densidade cai para 1/m² já em 63×63 m) | P2b |
| 4.1 "totalmente integrados/mesclados ao terreno… nem grama clara estranha embaixo nos mapas japoneses" | **Não.** Disco `#74893a` (`assetsJpFlora.js:268`) e borda dura (`floraRing.js:488-490`) | P2b |
| 4.1 "aumente o balanço da grama e suavize o exagero das flores" | **Não** (números no §2.1) | P1 |
| 4.1 "ondas naturais… curvatura suave no topo, sem dobrar a textura até o chão" | Parcial: há onda viajante (`wind.js:83`), mas o deslocamento é `bend·t²·y` sem conservar comprimento: a lâmina estica até 1,62x na tempestade **[MEDIDO]** | P1 |
| 4.1 "o mesmo movimento orgânico às copas das árvores" | **Não.** `vttTreeSway` (`nature.js:1387-1398`) não usa `vttWaves`: a correlação entre copa e grama no mesmo ponto é 0,28 **[MEDIDO]** | P1 |
| 4.1 "Aumente a distância de renderização da grama" | **Parcial.** A 1.1b subiu o raio (50/85/110/130 m), mas a grama baixa acaba em 42% e o tufo em 72% dele (`floraArchetypes.js:18`): 46 m e 79 m em alta | P2b |
| 4.2 "Trocar, mesclar e dividir cores da grama em zonas/partes" | **Não.** Só uma cor global (`terrain.js:1885`) | P2a, P6 |
| 4.2 "tipos e cores de flores (1 cor só, mix, espécies específicas)" | **Não.** As 4 "Cores das flores" do pincel (`terrain.js:1886`) são controle morto: `flowerColors` não é lido pelo anel | P2a, P2b, P6 |
| 4.2 "coletânea rica… papoulas, margaridas, lavandas, lírios, trevos, samambaias, ervas silvestres" | Parcial: 16 espécies (`floraArchetypes.js:442-459`); falta **lírio**; trevo, samambaia e ervas existem mas não são escolhíveis | P2b, P6 |
| 4.3 "Substitua os milharais… caules, folhas longas arqueadas, espigas, sulcos" | **Não.** `castleAssets.js:510-533` (caixas/esferas); arrozal com cones de 3 lados (`assetsAsia.js:318-329`) | P3 |
| 4.3 "Em Todos os Mapas" | Existem em: cidade medieval (`medieval.js:1156-1162`), vila (`medievalVillage.js:481-503`), Japão feudal (`themeFeudal.js:521-541`). Desenho do mestre: só sulcos e grama alta (`fromDrawing.js:1004-1017`). Vila assombrada: 4–9 espantalhos e nenhuma plantação (`horrorVillageV8.js:384`). **Mapas rurais que saem sem campo nenhum**, em 8 sementes **[MEDIDO]**: vila pequena 5, cidade medieval pequena 3 e grande 3, Japão feudal pequeno 5 e médio 3 | P7 (Decisão D1) |
| 4.3 "varie culturas aleatórias (milho, trigo, repolho, abóbora, cenoura, nabo, arroz/hortaliças no Japão)" | **Não.** Só 3 tipos por fórmula fixa (`medievalVillage.js:486`). Em 8 sementes: vila pequena e média têm **zero** milho (21 de 25 campos da média são trigo); milho só na grande **[MEDIDO]** | P3, P7 |
| 4.3 "Espantalhos Assustadores…" (estaca torta, saco costurado, chapéu, palha, roupa ao vento, corvos) | **Não.** `castleAssets.js:534-547` (cilindro, caixas, esfera, cone); corvos são esferas (`horrorProps3.js:231`, `assetsAsia.js:751`) | P4 |
| Regra Zero (parte de flora) | igual à 1ª linha; velas, carros, NPCs, torres = outras fases | P5a/b |

Fora desta fase: trabalhadores animados das fazendas japonesas (Fase 6). Frutas, pães e sorvetes esféricos não são vegetação: ficam.

## 2. Diagnóstico
### 2.1 Vento [MEDIDO em Node, porte fiel dos shaders; p5–p95 da ponta]
| Elemento | Fórmula hoje | Vento padrão (0,6;0,2) | Forte (1,8;0,6) | Alvo padrão / forte |
|---|---|---|---|---|
| Grama 0,35 m | `FLORA_MAIN` (`nature.js:377-442`) | 0,23 da altura | 0,78 | **0,35 / 0,45** |
| Flor do anel 0,6 m | idem, `stiff 0,55` | 0,126 | 0,43 | **0,12 / 0,19** |
| Flor do campo japonês | `FLOWER_SWAY` (`assetsJpFlora.js:40-57`) | **0,555** | **1,29** | **0,12 / 0,19** |
| Copa de árvore de 8 m | `vttTreeSway` | 0,25 m | 0,83 m | **0,23 m / 0,49 m**, agora na mesma onda da grama |

Cópias a unificar: `FLORA_MAIN`; `GRASS_MAIN` (`nature.js:233`); `vttTreeSway` (`:1387`, usado também na sombra); frutas (`_ensureFruit` `:1893`);
`windSwayMaterial` (`wind.js:153`); `BAMBOO_SWAY` e `FLOWER_SWAY` (`assetsJpFlora.js:22,40`).

### 2.2 Editor: defeitos que bloqueiam [LIDO]
1. **[MEDIDO: depois do Ctrl+Z o servidor não tem a chave e a tela continua com 1 mancha]** `terrain.js:751` `next = { ...prev, ...gs }`: Ctrl+Z manda `null`, o servidor apaga a chave, `e.grass` volta sem ela, mas `prev` ainda a tem.
   Base correta: padrões + `e.grass`.
2. `terrain.js:1259-1260` `if (!t) continue`: desfazer o **primeiro** traço num bloco sem dados apaga o bloco no servidor e a tela do mestre e dos
   jogadores continua pintada até recarregar **[LIDO; não reproduzido: a vila tem dados nos 64 blocos; usar terreno novo ou Japão feudal, que tem 0]**. Não bloqueia o editor, mas é o mesmo gesto do mestre: corrigir junto.
3. `setPath` cria **lista** quando a parte do caminho é só dígitos: ids de zona precisam começar por letra.
4. O `gmask`/`gtall` (cortar, altura) já é por pincel e sincronizado: nada a refazer.

### 2.3 Anel da flora [LIDO/MEDIDO]
- Triângulos/vértices por planta: ground 9/15, tuft 25/35, tall 75/106, fern 91/105, bush 100/120, weed 50/96, cup 71/124, spike 93/181,
  bouquet 93/183, jp 191/298, small 78/144, cover 148/190. Todas as variantes de uma camada são processadas em cada instância: espécie nova
  encarece a camada inteira, por isso as novas vão para as camadas menos usadas.
- Teto real de um campo que cobre o anel inteiro com 1 espécie, em alta: cup/spike/jp **1,25** por m², bouquet 1,0, small 0,75 **[CÁLCULO por páginas]**. O pool é
  de páginas de 32 e cada célula gasta ao menos 1 página, então longe sobra vaga vazia; quem limita é o piso de páginas do construtor (`floraRing.js:67-71`), não o
  `CAP0`. Passou disso, `_victim`/`starved` regeneram sem parar (`floraRing.js:213,167`): campo grande e denso hoje travaria o orçamento de geração.
- Mapas gerados usam `density` 5–5,5 (1/4 do padrão 22): na vila seed 7 em alta há 17.056 ground, 3.543 tuft, 5.256 cover, 656 flores; 13 desenhos **[MEDIDO]**.
- `floraRing.js:483` descarta o campo usando `f.w/f.d` sem rotação: um campo de 60×10 girado 90° some em parte das células.

### 2.4 Primitivas a trocar (inventário fechado)
| Arquivo:linha | Peça | Pacote |
|---|---|---|
| `build/castleAssets.js:510,534,548` | crop-field, scarecrow, haystack | P3 (o scarecrow chama P4) |
| `build/castleAssets.js:479,493,332,376` | hedge, flower-bed, repolhos da barraca, ervas penduradas | P5a |
| `build/assetsAsia.js:318,751` | rice-paddy, crows | P3 (crows chama P4) |
| `build/horrorProps3.js:231,248` | h3-crow, h3-tuft (tuft/weed/sapling/shrub) | P4 |
| `engine/assetPack.js:887,1424,1442,1454,1487,1496,1506` | potted-plant, flowers, mushroom, mushroom-glow, fern, cactus, reeds | P5a |
| `engine/assetPack2.js:856,857` | cactus-pot, bonsai | P5a |
| `build/villageProps.js:243,347` | musgo do muro, horta `veg` | P5b |
| `build/villageAssets.js:103-113,283` | floreira de janela, musgo do telhado | P5b |
| `build/cyberBlockAssets.js:24-33` | cy-hydro | P5b |
| `places/assetsUB.js:52,69,155` | planter-box, palm-planter, vaso da escada | P5b |
| `build/stallGoods3d.js:187,207,213,214` | flores em vaso, ervas penduradas, cenoura e repolho de feira | P5b |

`water/basin.js` (alga em fita, nenúfar com corte, junco com balanço) já tem forma própria: atendido. Copas-esfera antigas de sakura/matsu em
`assetsAsia.js:225-309` só rodam em teste de Node (alias `aliasTree`): não mexer.

### 2.5 x6_groundcover: defeito do teste
`tools/qa/tests/x6_groundcover.mjs:133-134` compara com 100/40/60 m; a 1.1b mudou `FLORA_LEVELS` (`floraRing.js:29`) para 130/50/85/110 de
propósito e o teste não acompanhou. O jogo está certo.

## 3. Opções e escolhas
| Decisão | Opções | Escolha e motivo |
|---|---|---|
| Cor por zona | (a) canal novo nos blocos `tiles`; (b) cor por instância (`aTint`); (c) **lista analítica + textura assada lida no vértice** | **(c)**. (a) obriga a mexer em `encodeTileFrom`, `_decodeTile`, `resampleTerrain`, carve e nas 2 assinaturas de eco, e muda o formato salvo; (b) regenera células a cada cor e deixa plumas, bagas e caules verdes; (c) não toca nos `tiles`, muda cor sem regenerar nada, desfaz por zona e peso 0 = pixel idêntico ao de hoje |
| Onde salvar | `scene.*`; entidade nova; **`terrain.grass.zones.<id>`** | Histórico, permissão e difusão só existem para entidades; o terreno já é uma e viaja com exportação/duplicação de cena |
| `flowerColors` antigo | ressuscitar; **chave nova `grass.flowerMix`** | Mesas salvas têm `flowerColors` padrão gravado: ligá-lo mudaria todas |
| Campo japonês | animar igual e tirar o disco; **registrar no anel (`FIELD_REG`)** | Mesma física, esmaecimento e limite de 14 desenhos; hoje cada campo custa 5–6 desenhos e 10–27 mil triângulos (6 campos = 34 desenhos) **[MEDIDO]**; no anel, 0 a mais |
| Vento | ajustar amplitudes em cada cópia; **uma função GLSL** | Só a função única mantém a sincronia depois |
| Culturas | camadas novas no anel; **`InstancedMesh` por campo** | O anel tem limite de 14 desenhos e é do terreno inteiro; o campo é objeto (mover, apagar, desfazer já funcionam) |
| Folhas das culturas | cartão com `alphaTest`; **faixa de geometria com textura opaca** | Sem `alphaTest` o material entra nos passes de profundidade/AO sem variante extra e não serrilha de longe |

## 4. Contratos
### 4.1 Vento (P1 cria em `engine/wind.js`; todos usam)
```glsl
// SWAY_GLSL: incluir depois de WIND_GLSL e WAVE_GLSL
// inclinação da haste (rad) no plano xz: x,y do vetor = direção no mundo, módulo = ângulo da PONTA. ph = fase 0..1 da planta
vec2 vttLean(vec2 p, float ph, float flex, float mx) {
  vec3 w = vttWindAt(p); float L = length(w.xy); if (L < 1e-4) return vec2(0.0);
  vec2 d = w.xy / L; float g = vttGust(p, w.xy, w.z); vec2 wv = vttWaves(p, d, ph);
  float f = flex * L / mx;
  float me = 0.56 * mx * (1.0 - exp(-1.6 * f)), os = 0.44 * mx * (1.0 - exp(-2.0 * f));
  float k = smoothstep(0.12, 0.88, 0.8 * wv.x + 0.2 * min(g, 1.0)) * 2.0 - 1.0;
  return d * (me + os * k) + vec2(-d.y, d.x) * (os * 0.22 * sin(uWindTime * 2.1 + ph * 6.2832 + p.x * 0.7));
}
// arco de curvatura constante e comprimento preservado: deslocamento do ponto s (0..1) de uma haste de altura h
vec3 vttArc(vec2 lean, float h, float s) {
  float a = length(lean); if (a < 1e-4) return vec3(0.0);
  vec2 d = lean / a; float th = a * s, x = h * (1.0 - cos(th)) / a;
  return vec3(d.x * x, h * sin(th) / a - h * s, d.y * x);
}
// copa: x = deslocamento (m) no topo de uma árvore de altura H, na MESMA onda da grama
float vttCrown(vec2 p, float ph, float H, float mul) {
  vec3 w = vttWindAt(p); float L = length(w.xy) * mul; vec2 d = L > 1e-4 ? normalize(w.xy) : vec2(1.0, 0.0);
  float a = 0.15 * vttGust(p, w.xy, w.z) + 0.95 * vttWaves(p, d, ph).x + 0.08 * sin(uWindTime * 1.1 + ph * 6.2832) + 0.05 * sin(uWindTime * 2.7 + ph * 10.0);
  float c = 0.13 * H; return c * (1.0 - exp(-max(a, 0.0) * L * H * 0.0665 / c));
}
```
`SWAY = { grass:[1.30,1.25], tall:[1.10,1.10], reed:[0.80,0.90], flower:[0.36,0.50], under:[0.20,0.26], wheat:[0.95,0.95], corn:[0.32,0.38],
cornLeaf:[0.75,0.80], cloth:[1.30,1.30], pot:[0.12,0.16] }` = [flex, ângulo máximo], exportado em JS e interpolado no GLSL. Na flora do chão
`flex` é multiplicado por `uWind / 0.6` (o controle "Vento" da grama continua valendo; 0 = parado). Valores da tabela do §2.1 saíram desta
função **[MEDIDO em Node, 4000 amostras]**; altura mínima da lâmina 0,76 na tempestade (nunca encosta no chão).
Fase da árvore = `aTreeB.x` (0..1), como hoje: é atributo exato em tronco, folha e sombra. **Não** calcular por hash da posição (um erro de 1e-5 m
na base troca a fase inteira). A fruta não tem a fase: empacotar em `aFruit.w = floor(ph*255.0) + hN*0.999` e separar no shader.

### 4.2 Dados salvos (entidade `terrain`, tudo opcional; ausente = igual a hoje)
```js
grass.zones.<id>   // id = 'z' + 6 letras/dígitos (NUNCA só dígitos); até 24 zonas
  = { o: 1,                      // ordem (maior por cima)
      n: 'Pradaria', off: false,
      s: 'all'|'circle'|'rect'|'poly'|'stroke',
      p: [[x, z], ...],          // mundo, 2 casas; circle/rect: 1 ponto (centro); poly 3..64; stroke 1..200
      r: 6, w: 20, d: 12, a: 0,  // raio (circle/stroke), lados e giro em graus (rect)
      f: 3,                      // borda suave em m (0..20)
      c1: '#3f8f2e', c2: '#5fae3a', m: 0.35, sc: 9,  // cor, 2ª cor, quanto da 2ª (0..1), tamanho da mancha (m)
      k: 1,                      // força da cor 0..1
      fl: FlowerMix | null }     // null = segue a regra do mapa
grass.flowerMix = FlowerMix      // mapa inteiro
FlowerMix = { mode: 'auto'|'none'|'mono'|'mix'|'species', sp: ['poppy', ...], cols: ['#d9241a', ...], dens: 1.5 /* por m² 0..6 */, spread: 'even'|'carpet'|'bands' }
```
`mono`: todas as espécies de `sp` pintadas com `cols[0]`; `mix`: sorteia espécie e, se houver, cor; `species`: cores naturais, em faixas que
se fundem (`bands`). Tudo passa por `normZone`/`normMix` (limites, valores padrão, campo inválido descartado sem erro). Mensagem de rede: a
`entity.update` que já existe, uma chave por zona. Remover zona = `{'grass.zones.<id>': null}`. **Nenhuma mudança no servidor**: jogador já é
recusado em terreno (`playerMayChange`, `server/handlers.js`, termina em `return false` para esse tipo).

`flowerfield` (params): `w`,`d` 1..**400** (era 60), `density` 0,5..20, `soft` 0..20 (ausente = `min(2, 0.12·menor lado)`), `mix: FlowerMix`
(ausente = `palette`, como hoje). `pack:flower-field` mantém `seed`, `r`, `kind`. `crop-field`: `w`,`d`,`kind` + `seed`, `look`, `stage`, `poly` (§5.2).
`scarecrow`: `kind`, `seed`, `crows` (§5.3). Ids e `kind` antigos continuam válidos.

### 4.3 Interfaces entre pacotes
```js
// shared/floraSpec.js (P2a; puro, sem three): FLORA_PRESETS, normZone(z), normMix(m), zoneSDF(z, x, z) → m (negativo dentro), splitZone(z, A, B) → [z1, z2], zoneRect(z)
// engine/floraZones.js (P2a): class ZoneMap { constructor(view); set(zones, baseHex) → { cor, flor: [retângulos] }; step(ms) → bool; tex; flowerAt(x, z) → FlowerMix|null; dispose() }
//   set() compara CADA zona por JSON com uma cópia própria: o store altera o objeto da entidade no lugar, então `next.zones !== prev.zones` nunca
//   dispara. A cópia também dá o retângulo ANTIGO para invalidar. O ZoneMap vive com a view do terreno (sobrevive à troca de qualidade).
// TerrainView (P2a): view.zoneMap · view.flowerMixAt(x, z) → FlowerMix|null (zona > grass.flowerMix > null = regra de hoje)
// makeFloraMaterial({..., terrain:{..., zoneTex}}) (P1): uniform uZoneTex; sem zoneTex usa DataTexture 1×1 (0,0,0,0)
// floraRing (P2b): lê `zoneTex: view.zoneMap?.tex` e `v.flowerMixAt?.(x, z)`; ring.densLimit(archName) → flores/m²; floraArchetypes: FLORA_CATALOG [{ id, label, arch, variant, colors, h, leaf? }], drawSpeciesIcon(ctx2d, id, size)
// build/crops/field.js (P3): buildCropField(p, ctx) → { object, tick, dispose }; CROPS { kind → { label, regions, … } }
// build/scarecrow.js (P4): buildScarecrow(p, ctx) → { object, tick, dispose } · build/crow.js (P4): crowGeometry({ pose, v }), crowMaterial()
// build/farmCrops.js (P7): pickCrops(rng, region: 'europa'|'japao'|'terror', n) → kind[]
```

## 5. Descrição visual (o executor não inventa)
Regras gerais: nenhuma esfera, cone, cilindro ou caixa do three na peça final; folhas = faixas curvas com vinco central e largura variável
(0 na base, máxima a 40%, 0 na ponta); caules = tubo de 4–5 lados afunilado e levemente torto; cor escurece 35% na base (sombra falsa);
±8% de brilho e ±3° de matiz por planta. Um atlas 1024×1024 pintado em canvas (`build/crops/atlas.js`), nervuras e fibras visíveis de perto.

### 5.1 Flores e folhas do chão (só estas são novas; entram no FIM de `SPECIES`, sem renumerar variantes)
| Espécie | Camada/variante | Forma |
|---|---|---|
| **Lírio** `lily` | bouquet/1 | haste 0,75 m com 6 folhas lanceoladas em espiral; 3 flores em trombeta de 6 tépalas recurvadas (13 cm), 6 estames `#b5561e`; tépalas `#fbf3ea`, `#f4b8c8`, `#f08a3c` |
| **Milefólio** `yarrow` (erva silvestre) | bouquet/2 | haste 0,5 m, folhas plumosas, umbela plana de 8 cachos de 5 florzinhas; `#f5f1e4`, `#e9c7d0` |
| **Tulipa** `tulip` | bouquet/3 | 2 folhas largas azuladas `#5f8f6a`; cálice ovado de 6 tépalas sobrepostas (6 cm); `#d8262c`, `#f2c230`, `#e77fb0`, `#6a2a6e` |
| **Centáurea** `cornflower` | small/3 | haste 0,45 m, botão escamado, 8 florzinhas em funil dentado; `#3f63d8`, `#5a7be6` |
| Trevo, samambaia, ervas | cover/trevo, fern/0, weed/0-1 (já existem) | só entram no catálogo com `leaf: true` |
Tetos: bouquet ≤ 230 triângulos/420 vértices, small ≤ 110/200. Catálogo final: 20 flores + 4 folhagens. Ícone do painel desenhado da própria
geometria (`drawSpeciesIcon`), nunca emoji ou bolinha.

### 5.2 Plantações (`crop-field` e `rice-paddy`)
Solo: malha contínua com perfil de sulco (camalhão arredondado de 12–18 cm, vale com 6 cm), 4 segmentos por fileira e passo de 0,5 m no
comprimento, ruído de torrões ±1,5 cm, textura de terra `#4a3524`→`#6b4d33` com palha e pedrinhas, borda que afunda 10 cm no terreno em
0,4 m. Segue o relevo planta a planta.
| kind | Fileira × passo | Planta (perto) | Cores | Tri. perto/médio/longe |
|---|---|---|---|---|
| `corn` milho | 0,90 × 0,38 | 2,0–2,5 m; caule com 6 nós marcados; 8 folhas de 0,7–0,9 m em 2 fileiras opostas, sobem e caem em arco com vinco; 1–2 espigas a 45% da altura, palha aberta mostrando grãos amarelos e "cabelo" castanho; pendão de 6 ramos no topo | folha `#4f8a32`/`#6fa344`, palha `#b9b56a`, grão `#f0c13a`, pendão `#cdb068` | 300/92/28 |
| `wheat` trigo | 0,22 × 0,50 (tufos) | 0,95 m; 7 colmos finos; espiga pendente com escamas em 2 fileiras e aristas; 4 folhas secas | `#d9b24a`/`#c59a38`, base `#9a8a3e` | 112/40/12 |
| `cabbage` repolho | 0,70 × 0,60 | roseta de 45 cm: 6 folhas abertas, onduladas, com nervura clara; cabeça de 4 folhas enroladas | `#5f8f5a`/`#86ad78`, coração `#c3d79a` | 200/64/18 |
| `pumpkin` abóbora | 1,60 × 1,10 | rama no chão com gavinhas; 8 folhas de 5 lóbulos em pecíolos; 1–2 abóboras com 10 gomos, achatadas, pedúnculo torto; flor amarela | folha `#4c7a35`, fruto `#e07b1f`/`#c8601a`, pedúnculo `#6f7a3a` | 480/150/40 |
| `carrot` cenoura | 0,35 × 0,30 | tufo de 6 folhas plumosas de 30 cm; ombro laranja 2 cm fora da terra | `#4d8f3a`, `#e8772a` | 72/26/8 |
| `turnip` nabo | 0,40 × 0,50 | 7 folhas lobadas eretas de 35 cm; ombro branco e roxo | `#5c9440`, `#f0e6ea`/`#8a3f7a` | 96/34/10 |
| `leek` alho-poró / `negi` | 0,35 × 0,40 | leque de 6 folhas azuladas dobradas ao meio; base branca | `#4f7f6a`, `#eef0e0` | 60/24/8 |
| `daikon` e `hakusai` (Japão) | como nabo / repolho | daikon: raiz branca 6 cm fora, folhas longas em roseta; hakusai: cabeça oval alta, folhas crespas de nervura larga branca | `#4f8a38`; `#a9c77c`/`#f3f3e2` | 96/34/10; 200/64/18 |
| `rice` arroz (`rice-paddy`) | 0,36 × 0,30 | touceira de 12 folhas finas arqueadas de 0,55 m; `stage:'maduro'`: 4 panículas pendentes douradas; `'verde'` (padrão): sem panícula | `#6fa53c`/`#8dbb4a`; maduro `#cda83e` | 84/30/10 |
`look`: `'normal'` ou `'seco'` (milho de terror: folhas `#8a7446`, rasgadas e caídas, 25% dos caules quebrados a 60%, sem brilho verde).
Arrozal: diques com perfil arredondado de barro e capim na crista (sem caixas), água atual mantida. `haystack`: montão irregular (perfil torto,
ruído 6 cm) com camadas de palha em faixas soltas nas bordas e estaca torta.
Troca de detalhe por distância: milho 9/28 m, abóbora 12/34, repolho 9/26, demais 7/24; histerese de 1 m; transição escondida por escala
0,85→1 em 0,3 s. O nível longe mantém silhueta e cor média do nível médio (diferença de luminância ≤ 8%).

### 5.3 Espantalho (`pack:scarecrow`; ausente `kind` = `'terror'`, sorteio pela `seed` ou pelo id da entidade)
- **Estaca**: tronco torto de 2,35 m (2 curvas, nós, topo lascado), travessa de 1,55 m a 1,52 m do chão, inclinada 6–9°, amarrada em X com
  corda esfiapada. Madeira `#4b3a2a`/`#6a543c`, fendas `#241a12`. O conjunto pende 4–7°.
- **Cabeça**: saco de estopa irregular de 0,30 × 0,36 m (não esférico: frente achatada, bojo embaixo, 2 pontas de pano em cima), amarrado no
  pescoço com corda, tombado 14° de lado e 10° à frente. Trama visível `#b59b6a`/`#8d7547`, manchas `#5a4428`. Dois olhos **rasgados** (buracos
  afundados 2 cm, bordas desfiadas, um 30% maior), interior `#120c08`; boca em rasgo de 13 cm torto para cima, 6 pontos de linha grossa
  `#1c1410` cruzando; costura vertical na testa e um remendo na bochecha.
- **Chapéu**: aba irregular (0,30–0,36 m) com 2 rasgos e um pedaço pendurado, copa amassada e dobrada para trás, caído sobre um olho.
  `#2e261c`/`#4a3a26`, fita `#5a1f1a`.
- **Roupa**: casaco aberto e camisa pendurados na travessa, mangas largas; barra em 7 tiras de 0,15–0,50 m, 3 furos, 3 remendos costurados.
  Cor pela semente: `#3b3a34`, `#4a2f2a`, `#2f3a40`, `#3d4030`. Balança com `vttLean(cloth)`: peso 0 nos ombros, 1 na barra; mangas 0,5.
- **Palha**: feixes curvos saindo dos punhos (16 fios cada), gola (14), rasgo do peito (10) e barra; 0,12–0,32 m, `#c9a64a`/`#8d7330`. Mãos: 4
  gravetos tortos por punho, como dedos.
- **Corvos**: 1 a 3 (`crows`, padrão pela semente) na ponta da travessa, no chapéu ou no ombro. Corpo modelado ao longo de uma curva
  (peito, dorso, cauda), asas dobradas em 3 camadas de penas, cauda em leque de 5, bico forte adunco, garras; preto-azulado `#14161c` com
  brilho `#2a3350`. Animação no shader, sem JS: virar a cabeça em passos de 0,6–2,4 s, bicar, sacudir a cauda, cada um com sua fase.
- `kind:'kakashi'` (Japão): cruz de bambu, cabeça de pano branco encardido com o rosto へのへのもへじ borrado escorrendo, chapéu cônico de
  palha trançada furado, capa de palha (mino) desfiada, quimono índigo `#2c3c5a` rasgado. Mesmo tom sinistro.
- Teto 2200 triângulos com 3 corvos, **1 desenho**, sem luz própria.
- `h3-crow` e `crows` usam `crowGeometry` (poses pousado e voando). `h3-tuft`: tuft = 9 lâminas curvas; weed = cardo com folhas dentadas e
  capítulo; sapling = muda com galhos e folhas em faixa; shrub = galhos + 60 folhas soltas (nada de esferas).

### 5.4 Demais peças (P5a/P5b, com `build/plantKit.js`)
| Peça | Forma nova |
|---|---|
| hedge | buxo aparado: galhos escuros por dentro, ~60 raminhos/m com 5 folhas ovais cada, topo levemente irregular; mesmo tamanho e colisor |
| flower-bed, floreira, planter-box, pack:flowers | terra com torrões; plantas de `bakeFlower` (papoula, margarida, lavanda, tulipa…) nas cores que a peça já usa; folhagem pendente na borda |
| potted-plant | 9–12 folhas largas em faixa com vinco (tipo lírio-da-paz) saindo de pecíolos; vaso mantido |
| palm-planter | tronco anelado, 11 folhas pinadas: raque curva + 14 pares de folíolos |
| fern | 9 frondes: raque arqueada + 12 pares de folíolos decrescentes |
| reeds | lâminas em faixa + 8 taboas (espiga aveludada em perfil torneado irregular, ponta fina) |
| cactus, cactus-pot | saguaro com 12 costelas reais (perfil estrelado), braços em curva contínua, espinhos em cruz, flor no topo |
| bonsai | tronco em S, 4 almofadas de ~40 raminhos |
| mushroom(-glow) | chapéu em perfil curvo com borda irregular e lamelas por baixo, pé engrossado; mesma cor e mesma luz |
| veg (villageProps) | canteiro de ripas mantido; plantas do nível médio das culturas do §5.2 |
| cy-hydro | 5 bandejas com alfaces de folhas onduladas e manjericão; luzes mantidas |
| feira | repolho = roseta; cenoura = raiz afilada com ombro e rama plumosa; ervas = maços de raminhos |
| musgo (muro, telhado) | manta de tufinhos colada à superfície, contorno irregular |
Cada peça mantém id, parâmetros, caixa (±10%), colisor e **no máximo o mesmo número de desenhos**; teto 1500 triângulos (sebe 700/m, vaso 900).
Externas balançam com `SWAY.pot/under/flower`; dentro de casa o vento da cena vale igual a hoje.

## 6. Ordem e paralelismo
```
Onda 0 (curta):     P1 passo 1 (só os exports novos SWAY e SWAY_GLSL em wind.js) · P5a passo 1 (build/plantKit.js completo)
Onda 1 (paralela):  P1 passos 2-7 · P3 passos 1-3 e 5 · P4 · P5b
  fecho da Onda 1:  P3 passo 4 (ligar em castleAssets.js e assetsAsia.js), SÓ depois de P4 entregue
Onda 2 (após P1):   passo 0 de P2a e de P2b (publicar os exports do §4.3, ainda neutros) → P2a · P2b · P6 em paralelo
Onda 3:             P5a passo 2 (após P3 devolver castleAssets.js) · P7 geradores (após P3 e P4)
Onda 4 (sozinho):   P8 integração
```
**Regra dura**: são módulos ES sem build. Importar arquivo ou nome que ainda não existe no disco derruba o jogo inteiro, também para os outros agentes
que estão testando. Ninguém importa nada antes de estar gravado; gravar primeiro quem exporta, depois quem importa.
`assetsJpFlora.js` é de P1 na Onda 1 e passa a P2b na 2.
Nenhum outro arquivo tem dois donos. Quem precisar de arquivo alheio para e reporta. Testes de navegador: um por vez (trava do `run.mjs`).

## 7. Pacotes
Regras comuns: comentário `V9 (4.x)`; material novo compila só em `warmObject`/`addWarmer`; teste reprova no HEAD 6f62a47 via `routeSwap`
(`tests/v6d_lib.mjs`) e passa no novo; esperar condição, nunca tempo fixo; comando
`GPU=1 node run.mjs http://localhost:<porta> tests/<arquivo> out/<pasta>` a partir de `tools/qa`. Folha de contato obrigatória para revisão.

### P1 — Vento único e material da flora
**Arquivos**: `public/js/engine/wind.js`, `public/js/engine/nature.js`, `public/js/build/assetsJpFlora.js` (só linhas 17-128), testes
`y9_f4_vento_node.mjs`, `y9_f4_vento.mjs`.
1. `wind.js`: exportar `SWAY` e `SWAY_GLSL` (§4.1) depois de `WAVE_GLSL`. `windSwayMaterial` (153-188): incluir `WAVE_GLSL + SWAY_GLSL`,
   trocar o bloco por `vttLean(swB.xz, fase, flex, mx)` + `vttArc(lean, uSwayH, swH)`; fase = fração do hash de `swB.xz` + `position.xz`;
   `PLANT_SWAY` passa a apontar para `SWAY` (bush→under, flowers→flower, fern→under, reeds→reed, e novo `pot`). Chave `|sway2`.
2. `nature.js` `FLORA_MAIN` (377-442): `lean = vttLean(gBase.xz, aRand.x, flex*uWind/0.6*stiffK, mx)`, por `kind` (0 grass, 3 tall, 1 flower,
   2 under; `part 5` = 0); somar a inclinação própria da planta (linha do `aRand.z`) e o pisoteio **como ângulos** no mesmo vetor, limitar a 1,35 rad;
   `gW = gBase + off + vttArc(lean, max(lp.y,0.0)/max(t,0.05), t)` e, em flores, `gW.y -= dot(off.xz, dir)*sin(ângulo)` (a cabeça inclina
   junto). Remover a conta antiga de `gW.y` (0,38), manter `(1.0 - 0.3*push*t)`. `vSheen` igual. Chave `'vtt-flora-2'`.
3. `FLORA_PARS`/`FLORA_MAIN`: `uniform sampler2D uZoneTex; varying vec4 vZone;` com `vZone = texture2D(uZoneTex, suv);`. `FLORA_COLOR`
   (444-480): `vec3 zB = mix(uBase, vZone.rgb, vZone.a), zT = mix(uTip, min(vZone.rgb*1.55 + vec3(.05,.045,0.), 1.), vZone.a);` no lugar de
   `uBase`/`uTip`, e o puxão para dourado vira `(0.3 + 0.3*n2) * (1.0 - 0.8*vZone.a)`. `makeFloraMaterial`: `terrain.zoneTex || TEX1x1`.
4. `GRASS_MAIN` (233) e `buildGrassPatch`: mesma função; chave `'vtt-grass-4'`.
5. `vttTreeSway` (1387-1398): `off = d * vttCrown(...) * hN*hN`, `y = -0.12*|off|`, manter `shake`; fase = `aTreeB.x` (§4.1). Chaves
   `'vtt-tree5-'`, `'vtt-tree4-depth-'`, `'vtt-tree4-dist-'`. Frutas (`_ensureFruit`, 1893-1914): chamar a mesma função (`aFruit.xy` = base, `z` = H,
   `w` = fase + hN empacotados, preenchido em `_updateFruit` com o `aTreeB.x` da árvore), chave `'vtt-fruit-2'`. Pano (`clothMaterial`, 2395): **não** mexer (não é flora).
6. `assetsJpFlora.js`: `BAMBOO_SWAY` usa `vttCrown` com H = `uSwayH`; `FLOWER_SWAY` usa `SWAY.flower`; folha de bambu (`blade`, 108-116):
   faixa de 3 segmentos no lugar do cone achatado. Chave `|jbsway2:`.
7. Atualizar as chaves citadas em `tools/qa/tests/x9_p5_warm_epoch.mjs:36` (única edição permitida fora da lista).
**Aceite**: Node (porta da GLSL para JS lida do próprio arquivo): oscilação p5–p95 no vento padrão grama 0,30–0,40, flor 0,09–0,15; correlação
no tempo no mesmo ponto: grama × flor ≥ 0,9 e grama × copa ≥ 0,85 (a fórmula nova dá 0,99 e 0,95; hoje grama × copa é **0,28** **[MEDIDO]**); comprimento da haste constante ±1%.
Navegador: 0 programas compilados em `RENDER` em vila e Japão feudal; vento 0 = nada se mexe; pisoteio ainda abre caminho; sombra das árvores
acompanha a copa. Imagens: sequência de 8 quadros (0,25 s) de grama+flores+árvore, antes e depois, nos 3 ventos.

### P2a — Zonas de cor e terreno
**Arquivos**: `public/js/engine/terrain.js`, novos `public/js/engine/floraZones.js` e `public/js/shared/floraSpec.js`, `public/js/ui/creativeFields.js`,
testes `y9_f4_zonas_node.mjs`, `y9_f4_zonas.mjs`.
0. Publicar `floraSpec.js` e `floraZones.js` com os nomes do §4.3 (neutros) antes de tudo.
1. `_applyGrassSettings` (749-758): `const next = { ...TERRAIN_DEFAULTS().grass, flowerColors: DEFAULT_FLOWERS, ...gs }` (não usa `prev`). Quem chama
   com parcial (`grassChange`, 1868) já manda `{...grassCfg, [path]: v}`: continua certo. `rebuild` compara como hoje.
2. `update` (1255-1260): bloco apagado (`!t`) → restaurar aquele bloco pela base (`Object.create(TerrainView.prototype)` com `_applyOp` das `ops`, como
   em `resampleTerrain:1415-1420`, com a base guardada em cache enquanto `ops` não mudar), depois `_commitRegion`/`_markChunks` como nos demais.
3. `floraZones.js`: textura RGBA8 sRGB, lado `min(512, ceil(size/0.5))`, linear, sem mipmap. Texel: percorre zonas por `o`; peso = `k·(1−sstep(−f/2, f/2, sdf + ruído·f·0,3))`;
   cor = `mix(c1, c2, m·sstep(.35,.65,fbm2(x/sc, z/sc)))`; mistura "por cima". **Gravar rgb também onde o peso é 0** (cor da zona mais próxima até
   2 texels; senão a cor base): sem isso a interpolação cria borda preta. `flowerAt` usa a zona dominante (peso ≥ 0,5, sorteio na borda por hash da posição).
   Assar só o retângulo alterado, em fatias (`step(1.5 ms)` por quadro); na carga da cena, tudo antes do 1º `prime`.
4. `_makeMaterial` (555-673): `uZoneTex` no **vértice** → `varying vec4 vTZ`; na camada 0, depois de `vttTerrLayer`:
   `cc = mix(cc, vTZ.rgb * dot(cc, vec3(.2126,.7152,.0722)) / uGrassLum, 0.85*vTZ.a)`; `uGrassLum` = luminância média linear da camada 0 (calcular em
   `layerArrays`). Chave `'vtt-terrain-6'`. **Portão**: hoje o programa do terreno usa 12 amostradores de 16 e o da flora 8
   (alta, com sombras) **[MEDIDO]**; medir de novo em ultra com chuva. Se o total passar de 15, usar atributo
   `aZone` (Uint8×4) nos blocos do terreno em vez da textura (o three avisa a partir da 16ª unidade: `three.module.js:11534`).
5. Criar `view.zoneMap` **antes** de `_buildGrass` (quem passa a textura ao material é `floraRing.js`, pacote P2b) e expor `view.flowerMixAt`. Mudou só
   cor → não invalidar células. Mudou `fl` ou forma → `flora.invalidate(retângulo antigo ∪ novo)`; `flowerMix` → `invalidateAll`.
6. `renderOptions` (1884-1888): tirar as 4 cores mortas; botão "🌾 Editor de flora". `terrainFields`: o mesmo botão; `dataFields` ignora `grass.zones`/`grass.flowerMix`.
**Aceite**: cena sem zonas: **chão com a flora oculta** igual ao HEAD (diferença média ≤ 1/255, mesma câmera, tempo congelado); **flora** com a textura assada
de peso 0 igual à flora com a textura 1×1, no mesmo código (contra o HEAD não vale: P1 muda a inclinação das lâminas até com vento 0); zona verde→dourada muda a cor média da grama **e** do chão no retângulo e nada a mais de `f` metros; trocar cor: `ring.stat.gen` não
aumenta; 2 clientes veem igual; Ctrl+Z/Ctrl+Y de criar, editar e remover; 2 mestres em zonas diferentes não se sobrescrevem; recarregar mantém;
jogador recebe recusa; ampliar o terreno não desloca a zona; desfazer o 1º traço num bloco vazio volta na tela dos 2 clientes; assar 24 zonas em
terreno de 200 m ≤ 1,5 ms por quadro.

### P2b — Anel, espécies e campos de flores
**Arquivos**: `public/js/engine/floraRing.js`, `public/js/build/floraArchetypes.js`, `public/js/build/flowerField.js`, `public/js/mods/flowerfield.js`,
`public/js/engine/entities/propView.js` (só linha 189), `public/js/build/assetsJpFlora.js` (225-285, 306-323), testes `y9_f4_campos.mjs`, `y9_f4_especies_folha.mjs`.
0. Publicar `FLORA_CATALOG`, `drawSpeciesIcon` e `densLimit`. Em `floraRing.js:60` (`const terr`), acrescentar `zoneTex: view.zoneMap?.tex`: sem isso a
   zona pinta o chão e não a grama.
1. Distância: `LAYER_FADE` ground 0,42→**0,55**, tuft 0,72→**0,90** (alta: 46→60 m e 79→99 m; ultra 72 e 117 m). `CAP0` ground 34000→**43500**,
   tuft 24000→**28000**. Nas 5 camadas de flor o piso de páginas passa de 1,3 para **2,2** (≈ +0,35 MB por camada; sem uso não custa desenho nem triângulo). Custo: +55 mil triângulos na vila de referência,
   +150 mil em terreno com densidade 22, 0 desenhos **[CÁLCULO]**. `cover` não muda (148 triângulos cada).
2. Espécies do §5.1 no fim de `SPECIES`; `FLORA_CATALOG`; `drawSpeciesIcon` (projeção ortográfica dos triângulos de `bakeFlower` em canvas 2D).
   Não alterar `BIOMES.zones` (mudaria mapas salvos).
3. `_gen` (435-496): ler `v.flowerMixAt?.(x, z)` uma vez por célula de 2 m; a condição externa do bloco (`amt > 0 || patches || fields`) passa a incluir
   zonas e `flowerMix`. Lótus só nasce na água: fora das listas de escolha em terra. `null` = ramo atual **sem nenhuma chamada extra a `rr()`** (mesma flora, planta a
   planta). `none` = não planta. Demais modos: varredura própria com semente separada, densidade = `min(dens, densLimit)`. Folhagens `leaf` vão para
   `fern`, `cover`, `weed` com a mesma regra.
4. Campos do mestre: recorte por `Math.hypot(w,d)/2 + 1`; tirar `4000/area`; densidade final = `min(pedida, densLimit) × _fieldScale`. `densLimit(camada)`: maior densidade em que
   Σ das células do alcance de `ceil(n²/32)`, com `n = ceil(8·√(dens·BAND_F))` (a grade real de `scan`), cabe em 85% das páginas **e** em 2,0 milhões de triângulos (alta).
   `_fieldScale` = o mesmo teste para a soma dos campos (área de cada um limitada ao alcance). Recalcular só em `addField`/`removeField`/zona/qualidade, nunca por quadro. Borda: probabilidade `1−sstep(borda−soft, borda, d + (fbm2−0,5)·soft)`
   decidida por **hash da posição**, não por `rr()` (flores do miolo ficam onde estavam). `FF_MAX` só vale sem terreno.
5. `flowerfield` até 400 m, `soft`, `mix`; diálogo com esses campos e a densidade efetiva. Sem terreno: em vez da malha assada, uma malha
   `InstancedBufferGeometry` por camada com o **mesmo** `makeFloraMaterial` (textura 1×1, `aOffset.z` = altura do chão), até 6000 plantas; um gerente
   atualiza, quando não há anel, **todos** os uniformes que o anel cuida: `uRingC`, `uRingR`, `uRingY`, `uFrust` e o pisoteio (senão o vértice descarta tudo).
6. `pack:flower-field` → `FIELD_REG.add(e.id, { shape:'round', w: 2·R0, d: 2·R0, density: 4.4, soft: 0.25·R0, seed, x, z, yaw, mix })`: cosmos→cosmos,
   higanbana, nanohana, lavanda→lavender, ajisai/hortensia→hydrangea (cores próprias), yuri→lily. Apagar `buildFlowerField`, disco e `flowerMat`.
   Tamanho multiplicado por `e.scale`. `propView.js:189`: `['flowerfield','pack:flower-field'].includes(e.primitive) ? [e.position, e.rotation, e.scale] : null`.
   **Mesa salva**: o anel não planta onde a cobertura de grama é < 0,1 nem sob piso, e usa a altura do terreno; a malha atual aparece em qualquer lugar.
   Regra: entra no anel só se o objeto está a ≤ 0,4 m do chão do terreno e a cobertura média em 5 pontos é ≥ 0,3; senão (piso, terraço, terra nua), e também na
   pré-visualização sem `ctx.entity`, usa o caminho sem terreno do passo 5, na altura do objeto.
**Aceite**: Japão feudal e onsen sem nenhuma malha `#74893a`; diferença de luminância do chão dentro × fora do campo ≤ 5%; campo de papoulas de 200×200 m
em alta: após `stats(reset)`, `lost = 0` e geração estável por 10 s, ≤ 14 desenhos, densidade perto da câmera ≥ 2,0 por m²; campo 60×10 a 90° sem falhas; mesma cena **salva** (mesmo id de terreno, que é a
semente), câmera fixa: nas células a menos de 42% do raio, mesmo conjunto ordenado de flores do HEAD, célula a célula (além disso o sorteio muda, porque grama e tufos
passam a gastar o mesmo `rr()` em mais células: esperado); campo japonês sobre piso continua visível; campo sem terreno balança. Folha: as 20 espécies de perto (1,2 m) e em campo.

### P3 — Culturas, arrozal e meda de feno
**Arquivos**: novos `public/js/build/crops/atlas.js`, `plants.js`, `field.js`, `public/js/mods/crops.js`; `public/js/build/castleAssets.js`,
`public/js/build/assetsAsia.js`; testes `y9_f4_culturas_folha.mjs`, `y9_f4_culturas.mjs`.
1. `plants.js`: `plantGeometry(kind, lod, look, stage)` (cache), atributos `position, normal, uv, color, aSway` (x = fração na haste, y = fração na folha,
   z = fase da folha, w = 0 caule/1 folha). `atlas.js`: um `cropMat()` (`MeshStandardMaterial`, `map`, `vertexColors`, dupla face, `patchSurfaceShader` +
   `patchToonShader`), vento = `vttArc` da haste + `vttArc` da folha a partir do ponto de inserção, pisoteio (`GRASS_SHARED.uTramplePositions`). Chave `'vtt-crop-1'`.
2. `field.js`: solo (1 desenho) + 3 `InstancedMesh` por campo (`visible = count > 0`). A cada 1,5 m de câmera, no máximo 1 campo por quadro redistribui as
   plantas entre os níveis. Além de 45 m tudo no nível longe, sem trabalho. `noPointShadow`, `castShadow` só no nível perto, com **sombra parada** (profundidade padrão, sem
   `customDepthMaterial`; vale também para o espantalho). Fixar `boundingSphere` do campo inteiro nas 4 malhas: o three calcula uma vez só, e um nível que nasce com
   `count = 0` nunca mais apareceria.
3. `w`,`d` 2..24 com arredondamento atual; `poly` (contorno local) descarta plantas fora e a 0,3 m da borda; `kind` desconhecido → `wheat`.
   Cada planta usa a altura do chão (`mods/crops.js` fornece a fonte e refaz os campos montados antes do terreno, como `flushPendingFlowerFields`).
4. `castleAssets.js`: `crop-field` e `haystack` delegam; `scarecrow` → `buildScarecrow`. `assetsAsia.js`: `rice-paddy` → arroz; `crows` → `crowGeometry`.
5. `mods/crops.js`: `addWarmer('culturas', …)` com 1 malha de cada tipo (solo, instanciada).
**Aceite**: triângulos por campo 20×14 ≤ 230 mil dentro, ≤ 155 mil na borda, ≤ 32 mil a 40 m (tabela §5.2 dá 215/151/31 mil **[CÁLCULO]**); ≤ 4 desenhos por campo e
≤ 2 a 40 m; redistribuição ≤ 0,3 ms p95; 0 programas em jogo ao criar o 1º campo no meio da partida; campo salvo antigo (`{w:10,d:8,kind:'corn'}`) abre no mesmo
lugar e tamanho; milho balança em fase com a grama; token atravessando afasta as plantas. Folha: 10 culturas × perto/médio/longe + campo inteiro a 8 m, dia e noite.

### P4 — Espantalho, corvo e mato de terror
**Arquivos**: novos `public/js/build/scarecrow.js`, `public/js/build/crow.js`; `public/js/build/horrorProps3.js` (231-262); testes `y9_f4_espantalho_folha.mjs`.
Conforme §5.3. Um material (`map` atlas 512², `vertexColors`, chave `'vtt-scare-1'`), atributos `aSway` (peso, fase) e `aCrow` (pivô xyz, fase) + `aPart`.
**Aceite**: ≤ 2200 triângulos, 1 desenho; 6 sementes visivelmente diferentes; corvo mexe a cabeça sem JS; barra da roupa oscila 0,25–0,45 da própria
altura no vento padrão e os ombros 0; 0 luzes; 0 programas em jogo. Folha: 6 sementes de frente, lado, costas; close da cabeça; noite com lua; kakashi.

### P5a — Peças naturais do pacote básico
**Arquivos**: novo `public/js/build/plantKit.js`; `public/js/engine/assetPack.js`, `public/js/engine/assetPack2.js`, `public/js/build/castleAssets.js`
(após P3; linhas 332, 376, 479-503); teste `y9_f4_pecas_folha.mjs`.
Passo 1 (Onda 0): `plantKit.js` com `leafStrip`, `frond`, `twigCluster`, `flowerPot(out, spec)` (via `bakeFlower`), `heads`, `mossPatch`, `ribbed`. Passo 2 (Onda 3): as peças.
### P5b — Vila, cyber, lugares e feira
**Arquivos**: `public/js/build/villageProps.js`, `villageAssets.js`, `cyberBlockAssets.js`, `stallGoods3d.js`, `public/js/places/assetsUB.js`; teste `y9_f4_pecas2_folha.mjs`.
**Aceite (a e b)**: §5.4; teste automático percorre as primitivas da lista §2.4 e reprova se uma malha de planta tiver ≥ 80% dos vértices sobre
esfera, cilindro ou caixa (ajuste por mínimos quadrados, tolerância 3%); caixas iguais ±10%; colisor igual; nº de malhas ≤ HEAD; triângulos dentro do teto.

### P6 — Painel "Flora" do mestre
**Arquivos**: novos `public/js/mods/floraEditor.js`, `public/js/ui/panels/floraPanel.js`, `public/css/floraPanel.css` (se preciso); teste `y9_f4_painel.mjs`.
1. `app.extraPanels.push({ id:'flora', icon:'🌾', label:'Flora', gm:true, render })`. Entra sozinho em "Painéis do mestre" (`creative.js:1067`).
2. Seções: **Zonas** (lista: nome, 2 amostras de cor, olho, subir/descer, duplicar, dividir, remover; escolher mostra o contorno no mapa) · **Nova zona**
   (Mapa inteiro, Círculo, Retângulo, Contorno, Pincel) · **Cor** (10 modelos, cor 1, cor 2, mistura, tamanho da mancha, borda suave, força) ·
   **Flores** (Como no mapa, Nenhuma, Uma cor só, Mistura, Espécies; grade de ícones do catálogo com seleção múltipla; cores; densidade com a densidade
   efetiva; distribuição) · **Mapa inteiro** (mesmo bloco de flores em `grass.flowerMix`) · **Campo de flores solto** (abre o diálogo existente).
3. Modelos (`c1`/`c2`): Verde-irlandês `#3f8f2e/#5fae3a` · Pradaria dourada `#b9963a/#8f8a35` · Outono `#a5662a/#7d7a2c` · Relva sombria `#2c4030/#3a4a2a` ·
   Primavera `#6fbf3c/#9ad04a` · Savana seca `#b5a35a/#93863f` · Musgo úmido `#4f7a2e/#35602c` · Geada `#6f9a8a/#9fb8a8` · Terra queimada
   `#5a4a34/#6e6038` · Encantada `#6a5aa8/#4a7a9a`.
4. Ferramenta `registerTool({ id:'flora-zona', gm:true })`: arrastar cria círculo/retângulo/pincel; contorno por cliques, Enter ou clique no 1º ponto fecha,
   Esc cancela. Dividir: arrastar uma linha sobre a zona → `splitZone` → **um** `updateEntity` com as 2 chaves (1 passo de desfazer). Pré-visualização local a
   cada 100 ms, envio com `debounce` 250 ms. Sem terreno: `app.terrain.tool._ensureTerrain()`.
**Aceite**: cada ação em ≤ 3 cliques, tudo em português, Ctrl+Z desfaz uma ação por vez (testar com mais de 1,5 s entre ações, janela de fusão do
histórico em `store.js:215-231`), jogador não vê o painel, 24ª zona aceita e 25ª recusada com aviso, fechar o painel solta ferramenta e contorno.

### P7 — Geradores
**Arquivos**: novo `public/js/build/farmCrops.js`; `public/js/build/medieval.js` (1156-1162), `medievalVillage.js` (481-503), `themeFeudal.js` (521-541),
`horrorVillageV8.js` (384 + bloco novo no fim), `fromDrawing.js` (1003-1017); teste `y9_f4_geradores_node.mjs`.
1. `farmCrops.js`: `pickCrops(rng, região, n)` sem repetir até acabar a lista. europa: corn, wheat, cabbage, pumpkin, carrot, turnip, leek (peso 2 em milho e
   trigo); japao: rice, daikon, negi, hakusai, cabbage; terror: corn seco (80%), pumpkin (20%). **Sorteio próprio** `makeRng(seed + '-culturas')`: o resto do mapa sai igual.
2. Cidade medieval: 2 culturas diferentes por fazenda. Vila: `kind` do sorteio, garantindo ≥ 1 milharal quando houver ≥ 2 campos (`site()` e tamanhos iguais).
   Nome do objeto pela cultura ("Milharal", "Campo de trigo", "Canteiro de abóboras"…).
3. Japão: arrozais mantidos; 1–2 hortas 8×6 (daikon, negi, hakusai) no fim do gerador, em espaço livre; espantalho `kakashi`.
   Se o mapa rural (vila, cidade medieval, Japão feudal) terminar sem nenhum campo, tentar no fim, com o sorteio próprio, 1 campo menor (10×8, depois 8×6, depois 6×5).
4. Vila assombrada: [1,2,2] milharais secos 14×10 com espantalho no meio, posicionados **depois** de tudo (não consomem `R`), respeitando `free()`; os 4/6/9
   espantalhos atuais recebem `seed` próprio.
5. Desenho do mestre, área "plantação": ladrilhos de `crop-field` ≤ 24×24 com `poly`, 1 cultura por área (sorteio pela semente + índice), 1 espantalho se ≥ 120 m²;
   manter sulcos no chão, cerca, feno e lavrador; trocar a grama alta por corte da grama.
**Aceite (Node, 20 sementes × 3 tamanhos; hoje falha, ver §1)**: pelo menos 1 campo em ≥ 95% dos mapas de vila, cidade medieval e Japão feudal; fora culturas, nomes e objetos novos, as entidades são idênticas às do HEAD; ≥ 5 culturas diferentes em 20 vilas;
milharal em ≥ 95% das vilas com 2+ campos; nenhum campo sobre estrada, casa ou água.

### P8 — Integração (por último, um executor)
**Arquivos**: `public/js/shared/propBoxes.js` (só `WRITE=1` em `y9_f3p_boxes.mjs`; reiniciar o servidor), `tools/qa/tests/x6_groundcover.mjs`,
`docs/SYSTEMS.md`, teste `y9_f4_custo.mjs`.
x6: na função de teste, `const L = await mainEval(page, "return (await import('/js/engine/floraRing.js')).FLORA_LEVELS;")` (ler `.r` se vier embrulhado) e trocar
`100`→`L.ultra.r`, `40`→`L.baixa.r`, `60`→`L.media.r` nas linhas 133-134; `auto` compara com o raio do preset em uso.
Rodar: `x6_groundcover`, `x5_v1_final`, `x5_v1_flowers`, `x5_v2_trees`, `v5c_wind`, `v5j_trees`, `v6a_grass`, `v8w2_B2_flowers`, `v8w2_B2_oldsave`, `y9_f3p_boxes`,
`y9_f2_vila_custo` (HEAD × novo), smoke. Não rodar a regressão completa.

## 8. Limites de desempenho (cenas de referência, `y9_f2_vila_custo.mjs`, vila small seed 7)
| Medida | Limite |
|---|---|
| Desenhos por ângulo (hoje ~550/1130/740) | +4 no máximo (regra geral +10%) |
| `triangulosSemFlora` | +60 mil (campos a 30–60 m; hoje os 2 campos somam 24,5 mil e cada espantalho 236) |
| Triângulos da flora (medida ruidosa ±5%) | +60 mil |
| JS por quadro p50 e p10 | +0,3 ms (regra geral 1 ms) |
| Programas compilados em jogo | 0 |
| Luzes | mesma contagem |
| Memória dos pools do anel | +3 MB em alta |
| Dentro de um milharal (cena própria) | FPS ≥ 85% do mesmo ponto com o campo antigo |

## 9. Riscos
| Risco | Mitigação |
|---|---|
| Amostradores/varyings do terreno passam do limite e o chão some (já aconteceu: comentário em `terrain.js:556-559`) | Portão do P2a passo 4; medir em ultra com chuva; plano B por atributo |
| Interpolação da textura de zonas cria contorno escuro | rgb gravado além da borda; teste de luminância na borda |
| Troca das 7 chaves de material aumenta o aquecimento | Mesmo número de programas (chaves trocadas, não somadas) + 2 novos (culturas, espantalho); medir tempo de carga ±5% |
| Vento novo muda a cara de mesas salvas | É o que o documento pede; o controle "Vento" continua |
| Milharal esconde tokens e a câmera de 3ª pessoa | `collider none`, pisoteio abre caminho; se atrapalhar, baixar plantas a < 1,5 m entre câmera e personagem (fora do plano; reportar) |
| Campo enorme e denso em PC fraco | `densLimit`, `_fieldScale` e teto de 2,0 milhões de triângulos em alta |
| Peça nova muda caixa/colisor e abre passagem ou bloqueia | Tolerância de 10% + `propBoxes` regenerado + teste de caixas |
| Dois pacotes no mesmo arquivo | Tabela de donos do §6; `castleAssets.js`, `assetsAsia.js` e `assetsJpFlora.js` trocam de mão só entre ondas |

## 10. Decisões do dono (padrão recomendado em negrito; o trabalho não precisa parar)
- **D1 "Em Todos os Mapas"**: **todo mapa que tem fazenda, mais vila assombrada (milharal seco) e desenho do mestre**. Alternativa: pôr plantação também em
  cidade moderna, Tóquio e cyberpunk (destoa e custa desenhos).
- **D2 Espantalho em todo mapa com o visual de terror**: **sim, como a letra do pedido; no Japão, versão kakashi igualmente sinistra**.
- **D3 Campos japoneses já salvos** mudam para o visual novo ao abrir: **sim** (é o defeito apontado).
- **D4 Distância da grama**: **+30% na baixa e +25% nos tufos (~+1% de triângulos na vila)**. Levar a grama baixa a 92 m e os tufos a 110 m custaria +350 mil triângulos com densidade 22, ~+110 mil nos mapas gerados **[CÁLCULO]**.
- **D5 Milho em mapa medieval europeu** (anacrônico): **manter**, o documento pede milharais.

## 11. O que não foi verificado
- **Fotos do "antes"** (1600×900, vila small seed 7 e Japão feudal small seed 5): `vila-plantacao.png`, `vila-plantacao-perto.png`, `vila-espantalho.png`,
  `jp-campo-alto.png` (o disco claro aparece inteiro), `jp-campo-rente.png`, na pasta temporária da sessão `scratchpad/f4/out`. Copiar para `tools/qa/out` se quiser guardar.
- **[NÃO MEDIDO]** desfazer do 1º traço em bloco vazio (§2.2 item 2: causa lida, não executada). O primeiro passo de P2a é reproduzir; se não reproduzir, reportar.
- **[NÃO MEDIDO]** varyings usados pelo terreno (limite da placa: 30 vetores; P2a soma 1), amostradores em ultra com chuva, foto do arrozal (a semente usada não gerou nenhum).
- **[NÃO MEDIDO]** FPS, desenhos e JS por quadro desta máquina hoje: usar `y9_f2_vila_custo.mjs` no HEAD antes de começar. Os ~550/1130/740 desenhos são do registro da Fase 2.
- **[HIPÓTESE]** `warmObject` cobre malha com `visible=false`: a varredura usa `traverse` (`sceneManager.js:1184`), mas `mods/metro.js:129` liga a
  visibilidade antes de aquecer. Fazer igual no `addWarmer`.
- **[HIPÓTESE]** custo do ruído extra (`vttWaves`) por vértice de árvore: esperado < 0,3 ms de GPU em alta; medir em P1.
- **[HIPÓTESE]** Os tetos de triângulos do §5.2 são metas de modelagem, sem protótipo. Se uma cultura não ficar boa dentro do teto, reportar com imagem.
- Não procurei exaustivamente plantas em `foodAssets.js`, `campAssets.js` e `assetStalls.js` (2 a 6 formas verdes cada, por busca de cor): P5b lista
  o que achar e reporta, sem editar.

## Revisão do Opus principal (23/12): vale sobre o texto acima
- Plano, contratos, ondas e donos de arquivo ACEITOS. Decisões D1 a D5: segue o padrão recomendado; o dono pode mudar depois.
- Vento: é o que mais muda a cara de tudo. P1 só é aceito com vídeo ou sequência de quadros (calmo, padrão, tempestade) de grama, flor e copa no mesmo lugar, vistos por mim.
- Folhas de cada cultura, espantalho (perto, longe, noite) e campo de flores são vistas por mim antes do aceite; qualidade no nível das folhas aprovadas da F3C.
- Confirmar o defeito do "desfazer" e o limite de varyings ANTES de escrever o P2a. `x6_groundcover`: corrigir o teste só depois de provar no navegador que o jogo está certo.
- Ordem prática: no máximo 3 executores ao mesmo tempo (o limite de uso de 5 h sobe ~45 pontos em 35 min com 6 ou mais).

### Aceites do Opus principal (23/12, tarde) e notas para o P8
- P4 e P5a passo 1 aceitos. Espantalho de TERROR é o padrão em todas as fazendas (D2, letra do pedido); feudal já usa `kind:'kakashi'` (themeFeudal.js); `'fazenda'` é só opção do catálogo.
- P1 aceito. Ressalvas para o P8: (a) `FASE=progs` mede programas compilados ao CRIAR o mapa: varia entre rodadas (vila antigo 13, novo 12 a 19; Japão antigo 21, novo 8 a 17), sempre 0 depois de assentar;
  o critério do teste passou a exigir só o 0 depois de assentar, e ainda NÃO rodou com esse critério: rodar na bateria final. (b) No novo, terreno, água e `flora-ground` compilaram duas vezes na vila: descobrir por quê.
- Comparação antes × depois: até 23/12 13:27 a porta 3691 servia o código atual; agora serve o HEAD numa cópia separada. Medida "antes" anterior a essa hora, tirada de lá, não vale.
- P5a passo 2 aceito (assetPack, assetPack2). Falta: terra escura no topo dos vasos `potted-plant` e `cactus-pot` (hoje parece tampa de barro) e a parte de `castleAssets.js`, depois do P3; repetir `y9_f4_pecas` e smoke depois disso.
- P3 (culturas) aceito, folhas aprovadas. `terrain.js` (install): a pisada agora usa os 10 tokens mais perto da câmera (antes, os 10 primeiros da lista). No P8: repetir `y9_f4_culturas` e smoke (últimos ajustes de cor não repetidos) e conferir que o token do jogador abre a plantação numa vila com 39 NPCs.
- P2a aceito. Corrigido por mim em `terrain.js` (`update`): desfazer um corte de grama em bloco já pintado agora devolve a grama (bloco sem `g` volta à base). Falta teste no navegador (P2b: acrescentar à FASE=sync do `y9_f4_zonas`).
- Para o P2b: ligar `zoneTex` e `flowerMixAt`; rodar `FASE=chao P2B=1`; **trevo, musgo e folhagem rasteira também recebem a cor da zona** (`nature.js`, `vTint`/`vZone`), senão a zona dourada fica manchada de verde (visto em `zona_grama_depois.png`); flores mantêm a cor própria.
- P5a parte `castleAssets` aceita, MENOS a sebe (`hedge`): de perto ainda é bloco (miolo liso verde aparece, folhas ralas, folhas do topo soltas no ar). Refazer: miolo escuro quase preto-esverdeado com textura/vertex color de folhas, folhas ovais maiores e sobrepostas cobrindo ≥ 90% da superfície, contorno ondulado no topo e nas quinas, nenhuma folha solta; teto sobe para 1.100 triângulos por metro. Barracas de frutas/boticário (potes e frutas) são refeitas na F5 P6.
- P5b aceito (folhas vistas). **P5c (retoque, 1 executor, depois do P2b)**: sebe (acima); `vv-prop` `fern` e `reeds` (hastes simples, 82 e 17 na vila seed 7) com `frond`/`leafStrip` do plantKit e o material `vttplant1`; normais do `grid()` do plantKit viradas para dentro quando o anel gira de +x para +z (documentar ou corrigir sem mudar quem já usa). `stallGoods3d.js`: `addPlants`, `swayMat`, `bloom` agora são usados por `assetPack2` e `castleAssets`: não mudar assinaturas.

## P2b etapa C (30/12): aplicada, ok em Node; pendências para P8
- Navegador na fila (`v9/f4_nav.sh`, saída em `out/y9f4fim`): zonas chao/controle/sync, espécies, campos, w3_flores*, custo antes/depois.
- **Desempenho, preexistente:** em mundo 100% grama a camada `cover` do `floraRing.js` estoura o pool e refaz ~35 células por quadro com a câmera parada (7000 em 200 quadros; igual em 096a55f, sem campo). Corrigir em P8: não regenerar célula recusada por falta de espaço enquanto a câmera não mudar de célula, ou dimensionar o pool pela área visível.
- Olhar tulipa e lírio de perto no jogo (na folha de Node a tulipa parece facetada). Regenerar `propBoxes` do `pack:flower-field`.
