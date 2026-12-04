# Plano da Fase 5 (V8) — medieval: masmorras, taverna, torre, vendinhas, vilas, cidade

Texto: `CLAUDE V5 - UPDATE.txt` "# FASE 5" e Adendo A6a. Regras globais do documento: nada de caixas/cubos placeholder,
InstancedMesh/malhas mescladas para repetidos, texturas PBR procedurais em cache, ≤ 1 direcional + 4–6 pontuais com sombra,
emissivo + sprites de brilho para o resto.

Pacotes (arquivos disjuntos):
- **D1 masmorras (5.1a, 5.1b, 5.1c)**: build/dungeonPuzzles.js, puzzleDefs.js, puzzleAssets.js, novos build/dungeonModular.js,
  dungeonAssets.js, dungeonShell.js, mods/puzzles.js, novo mods/puzzleBuilder.js, server/mods/puzzles.js, novo server/mods/puzzleBuilder.js.
- **D2 construções (5.2a taverna, 5.2b torre redonda, 5.2c vendinhas)**: novos build/tavern.js, tavernAssets.js, build/towers.js
  (shape 'round') ou novo roundTower.js, engine/assetStalls.js, places/stallGoods.js, novo build/stallGoods3d.js, mods/stalls.js.
- **D3 povoados (5.3a + A6a, 5.3b)**: build/medieval.js (ou novo medievalCityV2.js), medievalRelief.js, medievalBridge.js, relief.js,
  castleAssets.js, novos build/medievalVillage.js, villageHouses.js, cityAssets.js, mods/medievalCity.js. Usa a torre redonda e a
  taverna do D2 (rodar depois do D2 ou trocar depois).

Regras comuns: NÃO editar engine/generators.js, engine/assetPack*.js, engine/terrain.js, engine/nature.js, build/city.js
(registrar tipos novos/override com registerMapType a partir de arquivos novos; genDungeon/genTavern/genVillageV5 antigos continuam
funcionando para quem os chama). ui/generatorDialog.js: só edição de 1-2 linhas de opções, relendo antes.

## Decisões
- Masmorras: teto real (prop "Teto" com colisor + paredes climb:false + perímetro fechado) em TODOS os geradores de masmorra
  (inclusive o 'dungeon' antigo e as catacumbas, por pós-processamento no arquivo novo), sem quebrar mapas salvos.
- Taverna 14×18×9 m nova é o tipo 'tavern' (override); o genTavern antigo continua para cidade/vila medieval se usado por elas.
- Vila: novo gerador medieval substitui o tipo 'village' (override) mantendo as opções do diálogo; a vila de terror/Japão/cidade
  moderna não mudam.
