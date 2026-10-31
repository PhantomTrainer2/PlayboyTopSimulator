# Pipeline de Importação de Assets 3D

Este guia explica como levar mapas, cenários e miniaturas do **Blender**, do **Unity** ou de
qualquer outra ferramenta para o VTT Engine — incluindo paredes, portas, janelas, luzes, sons,
zonas de reverb, água, espelhos, vidro e armadilhas já configurados.

---

## 1. Formatos suportados

| Formato | Suporte | Observações |
|---|---|---|
| **GLB / GLTF 2.0** | Completo (recomendado) | Materiais PBR (Albedo, Normal, Roughness/Metallic, AO, Emissive), animações esqueléticas (rigs), morph targets (blendshapes), hierarquia de nós, luzes `KHR_lights_punctual`, compressão Draco e metadados `extras`. |
| **.vttmap** | Completo | É um GLB com extensão própria, gerado pelo addon do Blender. O VTT trata igual a `.glb`. |
| **FBX** | Bom | Via `FBXLoader` do three.js. Normais ausentes são recalculadas e UVs ausentes geradas por projeção em caixa. Animações FBX funcionam; materiais podem precisar de ajuste. |
| **OBJ (+MTL)** | Básico | Sem animação. Normais/UVs são geradas automaticamente quando faltarem. |
| **STL** | Básico | Malha única sem material (útil para miniaturas impressas em 3D). |

> Prefira **GLB** sempre que possível: um único arquivo, texturas embutidas e todos os
> metadados preservados.

### Regras gerais

- **Escala em metros**: 1 unidade = 1 metro. Uma porta tem ~2 m de altura; uma célula de grid de
  1,5 m equivale a 5 pés.
- **Y para cima**: os exportadores glTF do Blender e do Unity já convertem automaticamente.
- **Aplique transformações** (Blender: `Ctrl+A > All Transforms`) antes de exportar, sobretudo em
  portas e janelas — escala não aplicada distorce a dobradiça.
- **Texturas embutidas no GLB**: evite GLTF + arquivos soltos (o upload é de um arquivo só).
- **Pivô no chão**: modelos de props e personagens devem ter a origem na base (pés), para pousarem
  corretamente no tabuleiro.
- Mantenha a contagem de polígonos razoável (mapas inteiros: até ~500 mil triângulos rodam bem
  em PCs médios). Use texturas de 2K; 4K só onde fizer diferença.

---

## 2. Metadados VTT (convenção)

Cada objeto pode ser marcado de **duas formas** — o importador aceita ambas:

1. **`extras.vtt`** (custom property `vtt` no Blender → `object.userData.vtt` no three.js);
2. **Prefixo no nome do objeto** (funciona com qualquer exportador, incluindo Unity).

| Prefixo | `extras.vtt.type` | Efeito na importação |
|---|---|---|
| `COL_` | `collider` | Vira colisor (paredes no contorno XZ do bounding box); a malha fica invisível |
| `WALL_` | `wall` | Parede: bloqueia movimento e visão |
| `DOOR_` | `door` | Porta inteligente: aberta / fechada / trancada / destruída |
| `WINDOW_` | `window` | Janela: bloqueia movimento, deixa luz e visão passarem (exceto com cortinas) |
| `LIGHT_` | `light` | Luz dinâmica editável no VTT (também converte luzes `KHR_lights_punctual`) |
| `SPAWN_` | `spawn` | Ponto de spawn (vira nota do mestre) |
| `NOTE_` | `note` | Nota espacial clicável |
| `SOUND_` | `sound` | Som espacial posicionado |
| `REVERB_` | `reverb` | Zona de reverberação (o bounding box define a caixa) |
| `WATER_` | `water` | Substitui a malha por água dinâmica (ondas, espuma, cáusticas) |
| `MIRROR_` | `mirror` | Substitui a malha por um espelho planar |
| `GLASS_` | `glass` | Aplica material de vidro (IOR, rugosidade, aberração cromática) |
| `TRAP_` | `trap` | Zona de armadilha (oculta para os jogadores) |

### Parâmetros no nome

Entre colchetes, separados por vírgula. Palavras soltas definem estado/animação/preset;
`chave=valor` define números e textos:

```
DOOR_Entrada[locked]                 porta trancada
DOOR_Cela[open,swing=-1]             porta aberta, abrindo para o outro lado
WINDOW_Sala[curtains]                janela com cortinas fechadas
LIGHT_Tocha[flicker]                 luz com tremulação de tocha
LIGHT_Holofote[spot,strobe,intensity=80,distance=15,color=#ffeecc]
REVERB_Caverna[cave]                 presets: cave, carpet, metal, hall, bathroom, forest
REVERB_Salao[hall,wet=0.7]
SOUND_Goteira[url=goteira.ogg,volume=0.6]
TRAP_Fosso[damage=3d6,dc=14]
NOTE_Pista[hidden]                   'hidden' = só o mestre vê
```

Estados de porta: `open`, `closed`, `locked`, `destroyed`. Animações de luz: `none`, `flicker`,
`pulse`, `strobe`. Tipos de luz: `point` (padrão), `spot`, `directional`.

> Os nomes originais (com colchetes e pontos) são lidos de `userData.name`; o three.js remove
> `[ ] . : /` do `object.name`.

### Estrutura de `extras.vtt` (gerada pelo addon do Blender)

```json
{ "type": "door", "version": 1, "state": "locked", "swing": 1 }
{ "type": "light", "version": 1,
  "light": { "type": "point", "color": "#ff9e4d", "intensity": 20, "distance": 10,
             "animation": "flicker", "animSpeed": 1, "animStrength": 0.5, "castShadow": true } }
{ "type": "note", "version": 1, "title": "Diário", "text": "As páginas estão rasgadas...", "icon": "📜", "hidden": true }
{ "type": "sound", "version": 1, "url": "lareira.ogg", "volume": 0.8, "loop": true, "refDistance": 2, "maxDistance": 30 }
{ "type": "reverb", "version": 1, "preset": "cave", "wet": 0.5 }
{ "type": "trap", "version": 1, "hidden": true, "damage": "2d6", "saveFormula": "1d20 + @mod.DES", "dc": 15,
  "message": "Uma armadilha foi disparada!", "sound": "trap", "vfx": "explosion", "once": true }
```

Campos opcionais comuns: `name` (nome exibido no VTT) e `hidden` (começa na camada do mestre).

---

## 3. Blender → `.vttmap`

### Instalação do addon

1. Blender 3.6 ou superior (testado na série 4.x).
2. `Edit > Preferences > Add-ons > Install...` (no 4.2+: menu ▾ no canto > *Install from Disk*).
3. Selecione `tools/blender/vtt_exporter.py` e ative **VTT Engine Exporter**.
4. Na Viewport 3D, pressione **N** e abra a aba **VTT**.

### Marcando objetos

1. Selecione um ou mais objetos e clique no tipo desejado em **Marcar selecionados como**
   (Parede, Porta, Luz, Nota...).
2. Com um objeto ativo, ajuste as propriedades específicas (estado da porta, cor/intensidade e
   animação da luz, texto da nota, URL do som, preset de reverb, dano da armadilha...).
3. **Copiar para selecionados** replica as configurações do objeto ativo.
4. **Auto-marcar por nome** converte prefixos já existentes (`DOOR_Porta[locked]`) em marcações.
5. **Validar mapa** lista tudo que está marcado e aponta problemas (som sem URL, escala não
   aplicada, Unit Scale diferente de 1, etc.). O relatório completo vai para o console do sistema.

Dicas por tipo:

- **Paredes/colisores**: use caixas simples (pode ser uma malha invisível por cima do cenário
  detalhado). O VTT usa o contorno no plano XZ.
- **Portas**: a malha da folha da porta, com origem na dobradiça de preferência.
- **Luzes**: marque uma luz real do Blender (é exportada via `KHR_lights_punctual`; o addon
  acrescenta animação e sombras) ou um Empty (o VTT cria a luz a partir dos metadados).
  Intensidade em **candelas** (≈ lúmens ÷ 12,57 para luz pontual).
- **Reverb, armadilhas e zonas**: um cubo cujo bounding box delimita a área.
- **Água/espelho**: um plano; o VTT substitui o material.

### Exportando

`File > Export > VTT Engine Map (.vttmap)` ou o botão **Exportar mapa VTT** no painel.

Opções: somente selecionados, aplicar modificadores, exportar animações, auto-marcar por
prefixo antes e salvar também uma cópia `.glb`. O addon chama o exportador glTF oficial com
`export_extras=True` e `export_lights=True` (opções inexistentes na sua versão são ignoradas
automaticamente).

Depois, no VTT: **Biblioteca > Enviar arquivo** e arraste o mapa para a cena.

---

## 4. Unity → GLB

O Unity não exporta glTF nativamente; use um destes pacotes:

- **UnityGLTF** (Khronos): `https://github.com/KhronosGroup/UnityGLTF` — botão direito na
  hierarquia > *UnityGLTF > Export selected as GLB*.
- **glTFast** (`com.unity.cloud.gltfast`): *File > Export > Scene (glTF-Binary)*.

### Marcadores e convenção de nomes

1. Copie `tools/unity/VttMarker.cs` para `Assets/VTT/` e `tools/unity/Editor/VttExportHelper.cs`
   para `Assets/VTT/Editor/`.
2. Adicione o componente **VTT Marker** aos objetos especiais (ou menu
   *VTT > Adicionar marcador aos selecionados*) e configure no Inspector.
3. Menu **VTT > Aplicar convenção de nomes** — renomeia, por exemplo, para
   `DOOR_Entrada[locked]`, `LIGHT_Tocha[flicker,intensity=20,distance=10,color=#ff9e4d]`.
4. Exporte a raiz do mapa como `.glb` (pode renomear para `.vttmap`).
5. **VTT > Remover prefixos** restaura os nomes originais; **VTT > Detectar marcadores pelos
   nomes** faz o caminho inverso (cria os componentes a partir de nomes já prefixados).

**Prefabs**: abra o prefab ou instancie-o numa cena, aplique a convenção e exporte a raiz. A
hierarquia (nós aninhados) é preservada no GLB.

Escala: 1 unidade Unity = 1 metro. Luzes do Unity podem ser exportadas via
`KHR_lights_punctual` (UnityGLTF), mas a forma mais confiável é o prefixo `LIGHT_` com
parâmetros.

---

## 4.5 Importando a cena inteira (Blender ou Unity)

No VTT: **🗺️ Cenas → 📥 Importar cena 3D** (aceita vários arquivos de uma vez), ou na
🗂️ Biblioteca → botão direito num modelo → **Importar como cena completa**, ou arraste um `.vttmap`
para a cena. Opções:

| Opção | O que faz |
|---|---|
| **Objetos separados** (padrão) | Cada objeto **raiz** do arquivo vira um item editável (mover, girar, ocultar, excluir individualmente). Filhos ficam juntos com o pai (ex.: "Casa" com paredes e telhado). |
| **Mapa único** | O arquivo vira um único modelo (mais leve para cenas com milhares de objetos). |
| **Nova cena / cena atual** | Cria uma cena nova no VTT ou adiciona os objetos à cena aberta. |

Na importação:
- `DOOR_` vira porta inteligente **usando a própria malha do arquivo** como folha (abre/fecha/tranca).
- `LIGHT_`/luzes do Blender, `NOTE_`, `SPAWN_`, `SOUND_`, `REVERB_`, `TRAP_`, `WATER_`, `MIRROR_`
  viram objetos do VTT; `WALL_`/`COL_`/`WINDOW_` dentro de qualquer objeto viram colisão/visão.
- **Câmeras** viram *shots* do 🎬 Diretor (para o modo streamer/OBS).
- As **configurações da cena** são aplicadas: céu/clima, hora do dia, grade (tamanho e unidade),
  névoa, ambiente interno, luz ambiente.

### Blender: painel "Cena VTT"
No N-panel **VTT** há a seção *Cena VTT (importada inteira)*: nome, **céu/clima** (automático, dia,
tarde, noite, nublado, chuvoso, tempestade), hora, ambiente interno, grade, névoa. Ela é gravada em
`scenes[0].extras.vtt_scene` ao exportar com **Exportar mapa VTT (.vttmap)** — que exporta a cena
toda (desmarque "Somente selecionados") incluindo câmeras.

### Unity: componente `VttSceneSettings` + menu de exportação
1. Copie `tools/unity/VttSceneSettings.cs` e `VttMarker.cs` para `Assets/VTT/` e
   `Editor/VttExportHelper.cs` para `Assets/VTT/Editor/`.
2. Adicione **VTT > Configurações da Cena VTT** a um objeto vazio (céu, hora, grade, névoa).
3. Menu **VTT > Exportar cena inteira (.vttmap)**: aplica a convenção de nomes, cria o nó
   `SCENE_Nome[sky=…,time=…,grid=…,unit=…]` e exporta todos os objetos raiz com o **UnityGLTF** ou o
   **glTFast** (o que estiver instalado no Package Manager).

Sem o componente, você também pode criar manualmente um objeto vazio chamado
`SCENE_Floresta[sky=rain,time=15,grid=5,unit=ft,fog=true]`.

## 5. Tokens animados e mídia 2D

### Vídeo com transparência (WebM VP9 alpha)

Navegadores reproduzem **WebM VP8/VP9 com canal alfa** (Chrome, Edge, Firefox) — ideal para
tokens animados com fundo 100% transparente. **ProRes 4444 não é decodificado por navegadores**;
converta antes de enviar:

```bash
ffmpeg -i entrada.mov -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M saida.webm
```

Dicas: `-an` remove o áudio; `-vf scale=512:-1` reduz a resolução (tokens raramente precisam de
mais de 512 px); `-auto-alt-ref 0` ajuda com encoders antigos de VP8 alpha. Para Safari, use
HEVC com alfa (`.mov`, exportado pelo Final Cut / Compressor).

Sequência de PNGs com alfa → WebM:

```bash
ffmpeg -framerate 24 -i quadro_%04d.png -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M saida.webm
```

### Spritesheets

- Grade regular: todos os quadros do mesmo tamanho, sem espaçamento, lidos da esquerda para a
  direita e de cima para baixo (índice 0 no canto superior esquerdo).
- Informe **colunas** e **linhas** no token e defina as animações por intervalo de quadros:
  `idle 0–7`, `walk 8–15`, `attack 16–23`, `death 24–31`, cada uma com seu FPS e loop.
- Dimensões em potência de 2 (2048×2048, 4096×1024...) evitam serrilhado e economizam memória.
- Deixe 1–2 px de margem transparente dentro de cada quadro para evitar "sangramento" do quadro
  vizinho com filtragem linear.
- Sequências de imagens soltas (PNG/WebP) também são aceitas: envie os quadros e liste-os na
  animação, em ordem.

### Transparência

- **Alpha Clip** (padrão): recorte nítido, escreve profundidade, ordenação correta com muitos
  tokens — ideal para recortes de personagens.
- **Blend**: bordas suaves (fumaça, fantasmas); ordenação por distância e sem escrita de
  profundidade.

---

## 6. Solução de problemas

| Sintoma | Causa provável |
|---|---|
| Modelo gigante ou minúsculo | Unit Scale ≠ 1 ou modelo feito em centímetros (FBX do Unity/3ds Max). Ajuste a escala no VTT ou reexporte em metros. |
| Modelo "deitado" | Exportado com Z para cima. Ative *+Y Up* no exportador. |
| Texturas pretas/ausentes | GLTF com texturas externas — use GLB. |
| Porta gira no lugar errado | Origem do objeto fora da dobradiça ou escala não aplicada. |
| Metadados ignorados | `export_extras` desligado (use o addon) ou prefixo em minúsculas (os prefixos são sensíveis a maiúsculas: `DOOR_`, não `door_`). |
| Vídeo do token aparece com fundo preto | Arquivo sem canal alfa (MP4/H.264 não tem alfa) — converta para WebM VP9 `yuva420p`. |

## Envio direto (sem arquivo)

1. No VTT (mestre): Biblioteca → **🔌 Conectar Blender / Unity** → copiar o link
   `http(s)://HOST/api/rooms/<sala>/push?key=<chave>`.
2. **Blender**: no painel VTT, cole o link, escolha *Nova cena*, *Na cena atual* ou *Objeto* e
   clique em **Enviar para o VTT**. O add-on exporta o GLB temporário e faz o
   `POST ...&name=<arquivo>.vttmap&mode=<modo>&from=Blender`.
3. **Unity**: use **VTT > Configurar envio para a mesa…** e depois **VTT > Enviar cena para o VTT**
   ou **Enviar selecionados como objeto**. É preciso ter UnityGLTF ou glTFast instalado.
4. O servidor guarda o arquivo na biblioteca e avisa os mestres conectados (`asset.pushed`). O
   mestre escolhe como importar.

"Gerar outro link" troca a chave e o link antigo passa a responder 403. Um `GET` no link testa a
conexão.
