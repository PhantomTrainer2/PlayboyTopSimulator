# Plano V5 — Caludio V3.txt (117 itens + parágrafo inicial "0")
Numeração: `items.txt`. Item 0 = parágrafo inicial (microfone, filtros de voz, músicas, soundboard).
Relatórios: `agents.md`. Rascunhos do README: `readme_*.md` (montar a seção "Versão 5" no fim).

## Feito
- Coordenador: 0 (voz), 44 (mixer por pessoa), otimização viewsOf/tokens.
- A Áudio: 0 (música/soundboard), 5, 54, 100, 104.
- B Regras de token: 4, 19, 23, 26, 33, 36, 37, 38, 80, 81.
- E Ferramentas do mestre/UI: 21, 53, 43, 9, 14.
- G Itens/fichas/dinheiro: 18, 39, 40, 34, 114, 113. (inv.add agora só do mestre — UI de criar item já era só do mestre)
- C Bugs visuais: 8, 10, 11a, 105, 20, 13, 52.
- D Animação/movimento: 15, 27, 32, 50, 51, 24, 17, 28, 3.
- H Sons editáveis: 2, 42.
- J Portas trancadas/mamute/árvores/montarias: 116, 16, 29, 55, 35.
- K Animações sociais: 101, 98, 97, 99, 59.
- F Geradores/terreno: 31, 6, 46, 45, 56, 60, 93.
- I Livros/notas/calendário/examinar: 89, 90, 68, 69.
- N Necessidades e condições: 25, 87, 112 (base registerNeed em needs_api.md).
- M Vegetação e fogo que se espalha: 106, 47.
- P Estabelecimentos e objetos: 91, 110, 111, 102, 103, 88 (produtos-paródia, sorveteria, cafeteria, boate + show, onsen).
- L Efeitos visuais e montarias: 41, 1, 30 (custo em 'alta' resolvido; trava da 1ª lanterna em ultra corrigida — causa: PCFSoftShadowMap→PCF no 1º render; tests/hitch.mjs).
- O Temperatura: 108, 92, 94, 95, 107, 109.
- Q1 Banheiro/higiene: 70–77, 86 (atalhos trocados pelo coordenador: F8 urinar, F9 evacuar — T marca alvo, M é ferramenta).
- R Morte e gore: 82, 84, 83, 96, 117.
- U Conteúdo D&D: 63, 64, 65.
- Coordenador: 1º token numa cena vazia travava 1,2 s (alta) / 2,7 s (ultra) — token-modelo pré-compilado em
  sceneManager._warmTokenTemplate → 0,37 s / 0,5 s (tests/tokenhitch.mjs). Lanterna/veículo medidos ok (hitch.mjs, spawnhitch.mjs).

- W Criador de monstros de terror: 115.
- S Água com corpo e natação: 11b, 12.
- V1 Modo criativo/edição universal: 48, 49, 22 (F4).
- T1 Cidades grandes, formatos/contadores, vila assombrada e cidade fantasma: 57, 58, 61 + entrada da jogadora 50–62 s → 3–7 s (aquecimento sem O(N²), viewsOf incremental, _hideUntilWarm ≤ 2,5 s) + LOD de cidade.

- T2 Acampamentos de monstros, masmorra de enigmas, cidade medieval: 66, 62, 67.
- Q2 Hidrantes/bombeiros, torneiras/recipientes, barro: 79, 78, 85.
- X Gerador desenhável estilo Dungeon Alchemist: 7.
- Coordenador: contadores do gerador com rótulo/automático por tipo de mapa (masmorra: "enigmas", "sorteio").

## Fechamento
- docs/RELATORIO_V5.md completo (117 itens + 0). README: seção "🆕 Versão 5" montada com assemble_readme.py.
- Regressão final: tools/qa/regress.sh (resultado em tools/qa/out/reg/RESUMO.txt).
