# Plano de otimização de FPS (V9): recorte por oclusão em software

Pedido do dono: mais FPS sem mudar os gráficos nem a jogabilidade, sem paredes sumindo e sem objetos surgindo de repente.
Resultado do estudo: **uma** mudança tem ganho medido e imagem idêntica. Ela não desenha o que está atrás de paredes,
pisos e telhados, decidido no próprio quadro. As demais foram medidas e descartadas, ou ficaram sem prova (seção 5).

Máquina: RTX 4060, i5-14400F, Edge headless (ANGLE/D3D11, `GPU=1`), servidor :3400, limitador de CPU dos testes em 50 a 85%.
Os tempos absolutos são da máquina de teste com limitador. **Compare só antes × depois da mesma linha** (mesma página,
variantes alternadas). "ms" = ms por quadro por vazão: quadros seguidos numa tarefa, com leitura de 1 pixel no fim. Mede a
capacidade real sem o teto de 60 Hz do navegador headless. Mediana de 6 repetições intercaladas (ref, variante, ref…).

## 1. Para onde vai o quadro (medido)

Perfil (`tests/y9_otim_prof.mjs`): CPU por passe e por gancho, consulta de tempo da GPU por passe, chamadas por passe e por
tipo de objeto, e ablação alternada (o mesmo quadro com uma parte desligada). Cidade média, semente 1, preset alta:

| | cidade, perto do hospital | vila, rua | shopping, dentro |
|---|---|---|---|
| quadro (laço normal) | 73 ms | 47 ms | 34 ms |
| chamadas: principal / g-buffer do AO / sombra do sol (média) | 2.680 / 2.123 / 265 | 746 / 527 / 146 | 936 / 839 / 105 |
| CPU: passe principal / g-buffer AO / sombras | 31,7 / 15,5 / 2,7 ms | 19,0 / 9,0 / 2,4 ms | 14,8 / 8,1 / 1,2 ms |
| CPU: lógica (`_tick` / `_frame` com ganchos) / matrizes | 7,4 / 6,1 / 4,0 ms | 3,8 / 3,9 / 3,2 ms | 1,5 / 2,0 / 2,3 ms |
| GPU (consulta): principal / g-buffer / sombra / pós | 33,2 / 8,8 / 3,0 / 1,8 ms | 14,3 / 8,5 / 2,9 / 1,3 ms | 15,8 / 3,9 / 1,2 / 5,1 ms |
| ablação: sem g-buffer do AO | −31% | −29% | −36% |
| ablação: sem sombras (sol e pontuais congelados) | −0,4% | −9% | +8% (ruído) |
| ablação: sem lógica e sem matrizes / só sem matrizes | −19% / −14% | −23% / −2% | −11% / −13% |
| ablação: tela 160×90 (custo de pixel) | −11% | +6% (ruído) | 0% |
| malhas opacas desenhadas **sem nenhum pixel na tela** | **1.947 de 2.025 (96%)** | 338 de 457 (74%) | 751 de 753 |

Leitura:
- Em alta, o gargalo é a **CPU do envio de chamadas** (JS do three + WebGL), não a placa. A tela mínima quase não muda o tempo,
  e a GPU "medida" acompanha a CPU porque a placa espera pelos comandos. Triângulos não pesam: a grama +0,9 M tri não muda o
  tempo (y9_pair). Por isso malha simplificada à distância e descarte de faces não ajudam aqui.
- **As 4.675 chamadas da cidade de perto** vêm assim: a câmera a menos de 24 m do hospital faz o `cityLod` mostrar o interior
  inteiro (camas, armários, lâmpadas, portas e paredes internas, 2.025 malhas opacas). Tudo é desenhado no passe principal
  **e de novo** no g-buffer do AO, mas 96% fica atrás da fachada. Por tipo, no passe principal: token 440, parede 273,
  porta 273, armário médico 129, lâmpada de teto 114, piso 99, leito 88, instanciados 83, interruptor 82, ar-condicionado 80.
  No shopping (dentro, num canto do térreo), 751 das 753 malhas opacas não aparecem; a maior parte das chamadas é de
  veículos do estacionamento (325), cadeiras (86), tokens (50) e paredes (41).
- Sombra: o sol só é redesenhado em ~25% dos quadros (o regulador atual já funciona). Unir malhas para a sombra quase não
  renderia na cidade de perto.
- Ultra (cidade, perto / rua):
  - Quadro de 78 / 54 ms. Chamadas no principal 2.726 / 718, no g-buffer 2.166 / 536.
  - O SSR não entrou nas poses medidas: sem superfície refletiva ou água na tela, `_ssrVisible` o deixa desligado. Nessas
    poses o ultra é a alta com resolução 1,5×, DoF, luz volumétrica e mais luzes.
  - A tela mínima também não muda o tempo (−1% / +4%): continua preso na CPU nesta máquina. O único custo de pixel visível é
    o pós-processamento na GPU (5,4 / 3,6 ms, DoF e volumétrica).
  - Ablação: sem g-buffer do AO −25% / −32%; sem sombras 0% / −13%; sem lógica e matrizes −22% / −29%; só sem matrizes −6% / −11%.

## 2. Candidatos, com o que foi medido

| candidato | medido | imagem | decisão |
|---|---|---|---|
| **A. Recorte por oclusão em software** (paredes, pisos e telhados tapam; objetos, portas e janelas atrás saem do passe principal, do g-buffer do AO, do SSR e do pré-passe da água; sombras intactas) | −10% a −39% onde há interior atrás de parede; 0% a +2% na rua da vila (tabela 3) | **idêntica** (0 px > 2/255 além do ruído em 17 poses) | **FAZER** |
| B. Matriz de objeto parado não refeita (`updateMatrixWorld` com checagem de mudança) | sem ganho: cidade de perto 75,1 → 80,8, rua 33,9 → 33,8, shopping 44,3 → 44,1 | 4 placas (Sprite) com matriz errada no shopping | descartado |
| C. g-buffer do AO mais barato (malhas estáticas unidas só para os passes com material de substituição: g-buffer e sombra) | não prototipado. Teto medido por ablação: sem o g-buffer, −29% (vila rua) a −32% (cidade rua ultra); a sombra unida rende ≈ 0% na cidade de perto | em tese idêntica (material de substituição) | **próxima rodada**: é a maior alavanca que sobra em **cena aberta**, onde A rende 0–10% |
| D. Oclusão por consulta de hardware (GPU) | não prototipado | resposta 1–2 quadros atrasada = objeto surgindo | descartado pela regra do dono |
| E. Malha simplificada à distância / descarte de faces | triângulos não são o gargalo (grama +0,9 M tri ≈ 0 ms) | mudaria a silhueta | descartado |
| F. Religar `staticLots`/`instancing` | histórico: −1% a −8% de chamadas; erro 1281 sem causa | — | não religar (causa do 1281 não investigada aqui) |
| G. NPCs distantes atualizados menos vezes / lógica da cena | medida direta: `_tick` 7,4 ms + `_frame` 6,1 ms por quadro (cidade de perto, alta). Ablação (laço de vazão, sem lógica e sem matrizes): −11,4 ms, dos quais −8 ms vêm só das matrizes. Sobram ~3–4 ms, que não fecham com os 13,5 ms diretos. Divergência não resolvida | — | sem protótipo; é a 3ª maior fatia de CPU pela medida direta (seção 5) |

## 3. Resultado A/B do recorte por oclusão (medido)

`tests/y9_otim_ab.mjs` (protótipo injetado `tests/y9_otim_occ.js`, sem tocar em public/). ms por quadro (vazão):

| cena | preset | hoje | oclusão, paredes nunca recortadas | oclusão, paredes também | teto (oráculo: recorta exatamente o que tem 0 px) |
|---|---|---|---|---|---|
| cidade, perto do hospital | alta | 75,1 | 62,7 (−17%) | 59,5 (−21%) | 44,8 (−40%) |
| cidade, rua | alta | 33,9 | 30,9 (−9%) | 30,6 (−10%) | 26,3 (−22%) |
| cidade, dentro do hospital | alta | 42,4 | 41,1 (−3%) | 34,7 (−18%) | 30,8 (−27%) |
| cidade, perto | ultra | 77,8 | 60,2 (−23%) | 57,1 (−27%) | 45,7 (−41%) |
| cidade, rua | ultra | 66,0 | 64,4 (−2%) | 63,3 (−4%) | 54,1 (−18%) |
| cidade, dentro | ultra | 77,0 | 67,1 (−13%) | 62,8 (−18%) | 53,8 (−30%) |
| shopping, dentro | alta | 44,3 | 29,2 (−34%) | 30,7 (−31%) | 25,9 (−42%) |
| shopping, rua | alta | 50,1 | 30,7 (−39%) | 33,1 (−34%) | 27,2 (−46%) |
| shopping, perto | alta | 20,3 | 20,1 (−1%) | 19,3 (−5%) | 12,7 (−38%) |
| vila, dentro | alta | 29,4 | 24,9 (−15%) | 22,5 (−23%) | 18,7 (−36%) |
| vila, perto | alta | 35,4 | 29,2 (−17%) | 30,3 (−14%) | 25,2 (−29%) |
| vila, rua | alta | 27,3 | 27,4 (0%) | 27,8 (+2%) | 21,2 (−22%) |

- Diferenças abaixo de ~5% estão dentro do ruído da máquina (a mesma variante repetida varia 3–6%).
- Custo do próprio recorte por quadro (incluído nos tempos acima): montar o buffer 0,7–3,1 ms (100–1.000 oclusores,
  20 a 170 mil pixels) e testar as malhas 0,5–4,0 ms. A distância até o oráculo é esse custo mais o que o protótipo deixa de
  recortar por ser conservador. Os dados da cidade são da versão 2 do protótipo; os do shopping e da vila, da versão 3, com o
  teste de caixa mais barato e o canto exigindo vizinho sem abertura.

**Prova de que nada visível some (medido):**
- Por pose, o teste junta as malhas que o recorte tirou num quadro e as malhas com ao menos 1 pixel no buffer de
  identificação. Esse buffer é renderizado a 1600×900 com todas as malhas opacas do passe principal, sem recorte. Violação é
  uma malha que estava nos dois conjuntos.
- Resultado: **0 violações (0 px) em 69 poses**: 17 fixas e 52 aleatórias. Os sorteios cobrem dentro do prédio
  (térreo e 1º andar), na porta (1,5 a 7 m da fachada), na rua (até 25 m) e no alto (órbita). Mapas: cidade, shopping e vila.
- **Câmera em movimento** (`tests/y9_otim_move.mjs`, protótipo v3, ordem normal do jogo, sem assentar): três trajetos em
  velocidade de jogo.
  - Trajetos: (1) da rua para dentro pela porta da fachada aberta (13 m em 130 quadros, olhando em volta); (2) contornando a
    quina do maior prédio a 3 m; (3) órbita girando 360° e aproximando.
  - A cada 2 quadros, logo depois do desenho, as malhas recortadas **naquele quadro** são comparadas com o buffer de
    identificação da mesma câmera.
  - Cidade: 237 quadros conferidos, **0 violações**. Shopping: 237 quadros conferidos, **0 violações**.
- Imagem final com o relógio congelado: desligado × ligado = **0 px diferentes** (>2/255) em todas as poses. Onde o ruído
  desligado × desligado não era zero (shopping rua, vila perto e rua: partículas), ligado × desligado ficou dentro desse ruído.
- Nenhum programa de shader novo (o recorte não cria material) e nenhuma luz tocada (só malhas `Mesh` passam pelo gancho).

## 4. Plano fechado para o implementador

Ordem: 4.1 → 4.2 → 4.3 → 4.4. A mudança 4.5 depende de decisão do dono.

### 4.1 Módulo novo `public/js/engine/occlusion.js` (≈300 linhas)

Portar `tools/qa/tests/y9_otim_occ.js` (protótipo validado) para um módulo ES. Ele **não guarda estado entre quadros**:
tudo é refeito no quadro a partir do estado vivo da cena.

```js
import * as THREE from 'three';
export class Occlusion {
  constructor(engine, scenes, store) // guarda referências, chama install()
  get enabled()                       // engine.settings.occlusion !== false && !this.off
  install()                           // ganchos abaixo, uma vez por página (guarda de módulo)
  stats                               // { oclusores, testadas, recortadas, buildMs } do último quadro (para os testes)
}
```

Ganchos (copiar a lógica do protótipo, linhas "ganchos"):
1. `THREE.Mesh.prototype.intersectsFrustum`: chama o original. Se o original der verdadeiro e o recorte estiver ativo neste
   render, devolve `!hidden(this)`, calculado **uma vez por montagem** (`this._occV === ver`).
2. `renderer.render` (propriedade própria; envolver como o protótipo): ativo só se `enabled`, `scene === engine.scene` e
   `cam === engine.camera`. Restringir à câmera do jogo é diferente do protótipo e evita montar um buffer para as câmeras do
   cubo dos reflexos. Qualquer outro render (cubo de reflexo, retrato, espelho, grupos fantasma do SSR e da água, aquecimento,
   ferramentas de teste) roda com o recorte **desligado**, salvando e restaurando o estado (render aninhado).
3. `renderer.shadowMap.render`: desliga o recorte durante as sombras. As sombras de objetos escondidos continuam.
4. Montagem do buffer: quando muda o nº do quadro (`engine.frameNo`, ver 4.2) ou a matriz da câmera. **Antes de montar,
   chamar `cam.updateMatrixWorld()`**, sem depender de outro gancho. Hoje o `_frame` atualiza a câmera por acaso
   (`getWorldDirection`); sem isso, o recorte usaria a câmera do quadro anterior e um objeto poderia faltar 1 quadro ao girar. Uma vez por quadro
   serve ao passe principal, ao g-buffer do AO, aos 3 passes do SSR e ao pré-passe da água.

Oclusores (rasterização **conservadora**: o pixel só conta se o quadrado inteiro está dentro, com a profundidade mais distante
do oclusor nesse quadrado; buffer 256×144 com mínimo por bloco 8×8):
- **Paredes**, de `scenes.viewsOf('wall')`, com a lista em cache refeita quando `views.size` muda ou a cada 1 s. Condições
  conferidas **todo quadro**:
  - `v.mesh` existe, `v._state === 'intact'`, sem `v._shake`, `v.mesh.position.y === 0` (não está descendo);
  - sem `v._lodHidden` e sem `v._shadowOnly`;
  - material maciço: sem `transparent`, `opacity` 1, `depthWrite`/`depthTest`/`colorWrite` ligados, sem `alphaTest`, sem
    `userData.xray` ou `shadowOnly`, sem `wireframe`;
  - cadeia visível até `engine.scene` e `layers.test(cam.layers)`.

  O retângulo fica no **plano central** da parede, com a matriz real `v.mesh.matrixWorld`. Recorta pelas aberturas `v.openings`,
  as mesmas usadas para montar a malha: pilares de altura inteira, mais as faixas acima e abaixo de cada abertura, avançando
  até 0,3 m nos pilares vizinhos para não abrir costura. Uma faixa que cobriria outra abertura não entra.
  - Pontas: a parede já passa 0,25·espessura do ponto final. Num canto em L ou T com outra parede **desenhada neste quadro**,
    estende até metade da espessura do vizinho, desde que três condições valham **no quadro**: o ponto continua sobre o
    vizinho, a altura do vizinho cobre a desta parede e o vizinho não tem abertura a menos de 0,35 m do canto. O protótipo
    guardava isso por 2 s; o módulo confere no uso, porque o mestre pode arrastar a parede.
  - Câmera dentro da caixa da parede, com folga de 0,25 m: a parede não tapa nada.
- **Pisos e telhados** (`prop` com `primitive` floor/roof ou `e.roof`; lista em cache como acima), com as mesmas condições de
  material e visibilidade:
  - as faces vêm da geometria, num cache por geometria (`WeakMap`): triângulos agrupados por plano; a face vale se o fecho
    convexo tem a mesma área da soma dos triângulos (sem buraco), até 12 lados, área ≥ 0,5 m²;
  - teste de frente pelo `side` do material: DoubleSide sempre; FrontSide só de frente; BackSide só de costas; determinante
    negativo inverte;
  - oclusor com menos de 4 px² no buffer é ignorado.

Quem pode ser recortado (`hidden(o)`): malha cuja entidade dona, achada subindo até `userData.entityId`, é **prop, door ou
window**. Ficam de fora (nunca recortadas):
- token e parede; parede só se 4.5 for aprovado;
- SkinnedMesh, InstancedMesh, BatchedMesh e malhas com morph;
- material com `depthTest === false`, com `onBeforeCompile` próprio (vento `windSwayMaterial`, pano `clothMaterial`, raio-X) ou
  `isShaderMaterial`/`RawShaderMaterial`: podem deslocar vértices para fora da caixa da geometria;
- tudo sem entidade: terreno, água, efeitos, partículas, sprites, linhas, ajudantes, lotes.

Teste da malha:
1. Caixa do mundo pelo centro e pela meia-extensão (`|M|·e`), com folga de 0,1 m. `boundingBox` refeito quando
   `geometry.attributes.position.version` muda (geometria deformada na CPU).
2. Projeta os 8 cantos. Qualquer canto com `w ≤ 0,1` conta como visível.
3. Retângulo de pixels coberto; profundidade = o ponto mais perto da caixa.
4. Só é recortada se **todos** os pixels do retângulo têm oclusor mais perto (primeiro por bloco 8×8, depois por pixel).

Proteção: exceção em `build` ou `hidden` → `this.off = true` nesta sessão, `logLimited` uma vez, e tudo volta a ser desenhado.

### 4.2 Ligação no motor

- `public/js/engine/renderer.js`:
  - linhas 8–11 (`QUALITY_PRESETS`): acrescentar `occlusion: true` nos 4 presets. `DEFAULT_GRAPHICS` herda pela
    `_altaBase`. Ajuste salvo sem a chave fica `undefined`, e `!== false` liga.
  - `_loop()` (linha 162): primeira linha `this.frameNo = (this.frameNo || 0) + 1;`.
- `public/js/engine/sceneManager.js`, junto de `engine.preRender.push` (linha 116):
  - `this.occlusion = new Occlusion(engine, this, this.store);` mais o import no topo (perto da linha 14).
  - Expor para QA e console: `app.occlusion = scenes.occlusion`. No `app.js`, onde `app.scenes` é criado, ou pelo getter.
- `public/js/ui/panels/settingsPanel.js`, depois da linha 20:
  `{ path: 'occlusion', label: 'Não desenhar o que está atrás de paredes', type: 'checkbox', hint: 'Objetos tapados por paredes, pisos e telhados não são desenhados. Não muda a imagem; desligue só se notar algo errado' }`.
- **Interruptor:** Ajustes → Gráficos (persistente) ou `app.occlusion.off = true` (sessão).

### 4.3 O que invalida o recorte

Não há cache entre quadros: o buffer é refeito a cada quadro com o estado vivo, e o teste de cada malha usa a matriz do quadro.

| evento | por que continua certo |
|---|---|
| parede destruída/danificada/aberta (descendo) | `_state !== 'intact'` ou `mesh.position.y ≠ 0`: deixa de tapar no mesmo quadro |
| tremor (terremoto, golpe) | `v._shake`: não tapa enquanto treme |
| porta abrindo/fechando | porta nunca tapa; a folha é testada com a matriz do quadro |
| arraste/edição de objeto | caixa pela `matrixWorld` do quadro; prévia/fantasma sem entidade nunca é recortada |
| troca de andar, telhado oculto (levels) | `root.visible=false` ou `_shadowOnly`: não tapa |
| raio-X (bolha) | material com `userData.xray` não tapa, e malha com `onBeforeCompile` próprio nunca é recortada |
| cityLod (interior, portas, carros longe) | destacado ou na camada escondida: a cadeia visível/camada falha e não tapa |
| clique e seleção | raycast não usa `intersectsFrustum`; sem mudança |
| névoa de guerra / visão | passe separado; a geometria é a mesma |
| lote de construções (se ligado) | parede `lotHidden` tem `visible=false` e não tapa (conservador) |
| reflexo, retrato, espelho, aquecimento | recorte desligado fora de `engine.scene` + `engine.camera` |

### 4.4 Testes e critérios de aceite

Novo `tools/qa/tests/y9_otim_check.mjs`: cópia de `y9_otim_ab.mjs` sem a injeção, usando `app.occlusion`. Mapas: cidade,
shopping, vila e masmorra (`dungeon`); presets alta e ultra.
1. **Nada some:** poses fixas (rua, órbita45, perto, dentro) mais 30 aleatórias por mapa → **0 violações** (0 px).
2. **Imagem:** relógio congelado, desligado × ligado → px > 2/255 **≤** o ruído desligado × desligado da mesma pose.
   Nas poses sem partícula, 0.
3. **Eventos**, cada um com a prova do item 1 no quadro seguinte:
   - parede destruída (`state: 'destroyed'`) com objeto atrás;
   - porta aberta;
   - raio-X ativo (token seguido atrás de parede);
   - telhado oculto (órbita alta);
   - troca de andar no shopping;
   - câmera dentro da espessura de uma parede;
   - parede arrastada para longe do canto (a extensão de ponta tem que sumir no mesmo quadro);
   - porta/janela criada no canto entre duas paredes.
4. **Ganho** (vazão alternada, 6 repetições):
   - cidade perto (alta e ultra) ≥ 15% menos ms;
   - shopping dentro ≥ 20%;
   - cidade dentro e vila dentro ≥ 10% (com 4.5: ≥ 15%);
   - **nenhuma** pose pior que +5% (vila rua é o caso limite: hoje +2%).
5. **Regressão:**
   - `y9_walls_sweep.mjs` (alta e ultra) passa sem mudança. Com 4.1 as paredes nunca são recortadas, então `checkReal`
     continua valendo.
   - `x5_diag_progs_lib`/`x9_pc_*`: 0 programas novos com o recorte ligado.
   - `smoke`, `v5j_doors`, `v7z_lod`, `hitch`.
6. **Movimento (bloqueante):** `y9_otim_move.mjs` adaptado ao módulo real (cidade, shopping, vila) → 0 violações em todos os
   quadros conferidos.
7. Comando (um por vez, trava do run.mjs):
   `cd tools/qa && GPU=1 MAPS=city,mall,village,dungeon PRESETS=alta,ultra RAND=30 node run.mjs http://localhost:3400 tests/y9_otim_check.mjs out/y9/otim_check`

Custo do recorte a baixar na implementação (estimado, não medido): testar uma vez por entidade em vez de por malha (portas
têm ~6 malhas) e reaproveitar o buffer quando a câmera e a assinatura dos oclusores não mudaram (mestre parado). Meta:
montagem + teste ≤ 2 ms na cidade de perto (hoje 5,8).

### 4.5 (decisão do dono) Paredes também recortadas quando tapadas

Ganho extra medido: cidade dentro −3% → −18% (alta) e −13% → −18% (ultra); vila dentro −15% → −23%. No shopping ficou igual
ou um pouco pior (−34% → −31%), dentro do ruído.

Uma parede tapada por outra não pode ter servido de tapa para nada visível, pois no próprio retângulo dela há sempre um
oclusor mais perto. O protótipo mediu isso: 0 violações.

Exige mudar `y9_walls_sweep.mjs`: em `checkReal` (`y9_walls_lib.mjs`), aceitar parede não enviada só se
`app.occlusion.lastHidden.has(malha)` **e** ela tiver 0 px no buffer T de `measure()`. A regra fica mais forte, porque exige
prova de pixel, mas é mudar um teste que hoje é regra. Interruptor: `occlusion.walls` (padrão desligado até o dono decidir).

## 5. Riscos, decisões e o que não foi provado

- **Medido:** os ganhos da tabela 3, 0 violações em 69 poses e imagem idêntica em 17.
- **Estimado:** a meta de custo de 4.4 e o ganho na máquina do dono. Lá a CPU pode ser mais rápida: o ganho relativo cai
  onde a placa pesar mais, como no ultra.
- **Não testado:**
  - masmorra, Tóquio e cyberpunk;
  - jogador (não mestre) com névoa;
  - 2ª câmera (retrato) com o recorte;
  - lote de construções ligado junto com o recorte.

  A masmorra entra no teste 4.4.
- Os números da cidade vêm do protótipo v2. A v3 (canto exige vizinho sem abertura, teste de caixa mais barato) foi medida
  no shopping e na vila; refazer a cidade no 4.4.
- Matriz de objeto parado: descartada. Sem ganho, e a verificação achou 4 Sprites com matriz errada no shopping.
- Lógica da cena (NPCs, ganchos, `_tick`/`_frame`): as duas medidas discordam. A medida direta dá 13,5 ms por quadro na cidade de perto; a ablação no laço de vazão, ~3–4 ms além das matrizes. A divergência não foi resolvida e não houve protótipo. Pela medida direta, é a 3ª maior fatia de CPU. Atualizar NPCs distantes menos vezes fica para uma rodada própria, com perfil por gancho.
- Cena aberta (rua da vila, rua da cidade no ultra): o recorte rende 0–4%. O que sobra é o g-buffer do AO (teto −29% a −32%, candidato C, não prototipado).
- Ultra numa placa mais fraca que a RTX 4060: o quadro pode ficar preso na GPU. O recorte também tira vértices e pixels do principal e do g-buffer, mas o ganho relativo deve ser menor. Não medido. O SSR ligado (água ou piso refletivo na tela) não foi medido nas poses; o recorte vale para os 3 passes dele, então o ganho deve ser maior (estimado).
- **Decisão do dono:** 4.5 (paredes recortadas, com mudança no teste de paredes).

## 6. Arquivos desta rodada

- Testes: `tools/qa/tests/y9_otim_lib.mjs` (perfil, vazão, A/B alternado), `y9_otim_prof.mjs` (perfil e ablação),
  `y9_otim_occ.js` (protótipo do recorte, injetado), `y9_otim_ab.mjs` (prova de pixel, imagem e A/B), `y9_otim_mat.js`
  (protótipo descartado das matrizes), `y9_otim_move.mjs` (câmera em movimento).
- JSON brutos (scratchpad, **não duráveis**), na pasta `C:\Users\gallo\AppData\Local\Temp\claude\s\158190375192\scratchpad\`:
  - `prof_v\prof.json`, perfil da vila;
  - `prof1\prof.json`, perfil da cidade alta;
  - `prof2\prof.json`, perfil da cidade ultra e do shopping;
  - `ab_v\occ_ab.json`, `ab_c\occ_ab.json` e `ab2_c\occ_ab.json`, A/B e prova de pixel (v1 vila, v1 cidade, v2 cidade);
  - `ab2_m\occ_ab.json`, v3 no shopping e na vila;
  - `move\occ_move.json`, câmera em movimento.
- `y9_walls_sweep.mjs` **não foi rodado** nesta rodada. Pelo desenho de 4.1 (paredes nunca recortadas), `checkReal` continua
  valendo, mas isso é argumento, não medida: rodar no 4.4.
