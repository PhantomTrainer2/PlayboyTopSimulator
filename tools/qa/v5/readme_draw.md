# ✏️ Desenhar mapa (V5, pacote X — pedido 7)

Gerador de mapas **personalizado e desenhável**, no estilo do Dungeon Alchemist. Só o mestre.

## Como abrir
Aba **🏗️ Construir** → "🗺️ Gerar cenário":
- **✏️ Desenhar mapa** — prancheta em branco com o tamanho, o estilo (vila = medieval, cidade = moderno), os
  contadores "🏢 Quantas construções" e a grama escolhidos no gerador. Reabrir continua o último desenho.
- **🖍️ Desenhar sobre o mapa atual** — a prancheta começa do mapa da cena: estradas pintadas, ruas de asfalto, rios,
  lagos, mar, construções (como zonas de casa/estabelecimento), florestas (aglomerados de árvores) e relevo são
  detectados e aparecem tracejados ("da cena"); a planta da cena fica ao fundo. "Gerar" cria **só o que é novo**, no
  mesmo lugar, sem mexer no que existe (o terreno é ampliado e pintado, como no "Cena atual" do gerador).

A prancheta cobre a tela (a cena 3D para de desenhar enquanto ela está aberta) e é um canvas 2D vista de cima do
terreno escolhido (30 a 600 m). Roda do mouse = zoom; botão do meio/direito ou Espaço + arrastar = mover a vista; 🔍
ajusta a vista ao mapa.

## Ferramentas (atalhos 1–9 ou letras)
| | Ferramenta | Como |
|---|---|---|
| 🖐️ V | Selecionar/mover | clique seleciona (painel com tudo editável), arraste move, **Del** apaga, **R** gira o ponto |
| 🛣️ E | Estrada | arraste à mão (fica suave) ou clique a clique (duplo clique/Enter termina). Trilha de terra, estrada de pedra ou rua de cidade (asfalto na cidade, calçamento na vila, postes); largura em metros |
| 🌊 A | Água | **rio** (traço com largura), **lago**/**pântano** (arraste a caixa; Shift = redondo), **mar** (retângulo; perto da borda gruda nela e passa do mapa, com praia) |
| 🟩 Z | Zonas | retângulo, polígono (clique a clique) ou laço à mão: **casas** (pequenas/grandes/mansões/prédios; número ou "enche"), **estabelecimento** do tipo escolhido (hospital, escola, taverna/restaurante, açougue, mercado, igreja, loja, boate…, e os de outros pacotes), **praça** (arborizada ou da feira), **floresta** (rala/normal/densa/morta), **campo** (florido ou pasto), **plantação**, **cemitério**, **acampamento** (viajantes ou monstros do pacote T2), **área de terror**, **masmorra/catacumbas** |
| 🏠 C | Cômodos | arraste retângulos na grade de 0,75 m com o tipo do cômodo (sala, cozinha, quarto, banheiro… e todos os tipos dos estabelecimentos). Cômodos encostados viram **uma construção**: paredes externas no contorno (L, T, U…), paredes internas, **portas automáticas** entre vizinhos (todo cômodo alcançável), porta de entrada virada para a estrada mais próxima, janelas, piso, **mobília e luz pelo tipo**, telhado. Contorno retangular usa a mesma montagem das casas (energia, interruptores, ar-condicionado). Estilo/material/telhado por construção no painel |
| 📍 P | Pontos | NPC, monstro (bestiário D&D, com ficha), baú (com moedas), fogueira (acende/apaga), poço, ponte (atravessa o rio mais próximo), árvore, poste/lampião, carroça/carro (de verdade), barraca, estátua, barraca de feira (com feirante), rochedo, chafariz. Arraste ao clicar para apontar a direção |
| ⛰️ H | Relevo | elevar (morro/espinhaço) ou rebaixar (vale/fosso), raio e altura em metros |
| 🧽 X | Borracha | clique ou arraste por cima |
| ✋ | Vista | arrastar a vista |

**Ctrl+Z / Ctrl+Y** desfazem/refazem tudo (inclusive borracha e movimentos). Os atalhos da mesa ficam desligados
enquanto a prancheta está aberta.

## Automático, prévia e gerar
- **Completar o que não desenhei** (ligado por padrão): os contadores por tipo do gerador valem; o que foi desenhado
  conta (3 zonas de casa = 3 casas a menos) e o resto vai ao longo das estradas, fora das zonas. Árvores soltas
  (nenhuma/poucas/normal/muitas), grama, NPCs, mobília e luzes.
- Barra de cima: nome, tamanho do terreno, estilo, 🩸 terror (decoração macabra, névoa), 🌙 noite, semente (🎲 = outra
  versão do mesmo desenho).
- **👁 Prévia** gera na memória e mostra a planta do resultado por cima do desenho, com o resumo (zonas colocadas,
  construções automáticas que couberam, avisos).
- **✨ Gerar mapa**: nova cena ou cena atual (no centro da vista, ou sobre o mapa). Cria pelo mesmo caminho do gerador
  (lotes, NPCs vestidos antes, aquecimento de shaders aos poucos). Estradas cruzando rios ganham **ponte** sozinhas.
- **💾 Salvar / 📂 Abrir**: desenhos ficam na mesa (só o mestre vê; jogadores nem recebem), até 60 por mesa.

## Para quem mexe no código
- `public/js/build/drawingData.js` — formato do desenho, limpeza (`normalizeDrawing`, usada também pelo servidor),
  geometria 2D. Sem imports.
- `public/js/build/fromDrawing.js` — `generateFromDrawing(drawing, { skipScene, obstacles })` → `{ entities, scene,
  report }` (dados puros, determinístico pela semente), `buildDrawnBuilding(rooms, o)`, `drawingFromScene(entities)`,
  `sceneObstacles(entities)`. Reaproveita `build/city.js` (casas, estabelecimentos, quintais, moradores, praças,
  cemitério, catacumbas, lugares macabros) e `buildFromPlan`/`Furnisher`/`planDoors` de `engine/generators.js`.
- `public/js/ui/mapDraw.js` — a prancheta; `public/js/mods/mapDraw.js` — `app.mapDraw` (carrega a prancheta só na
  primeira abertura); `server/mods/mapDraw.js` — `mapdraw.list/get/save/delete` (requireGM).
- Testes: `tools/qa/tests/v5x_draw.mjs` (mouse de verdade, mestre + jogadora), `v5x_over.mjs` (sobre o mapa atual),
  `v5x_ui.mjs` (seleção, arrastar, borracha, atalhos), `v5x_node.mjs` (Node: todos os tipos, validação),
  `v5x_perf.mjs` (informativo).
