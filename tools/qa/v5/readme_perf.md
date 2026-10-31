
### ⚡ Sem travadas

- **Entrar na mesa:** uma jogadora entrando numa mesa com vila levava ~50 s (compilação de shaders sem paralelismo e
  uma busca interna refeita a cada objeto). Agora 3–7 s. Construções aparecem aos poucos enquanto a placa de vídeo
  prepara os gráficos (no máximo 2,5 s escondidas cada), em vez de a tela parar.
- **1º token da sessão** numa cena vazia: 1,2 s (alta) / 2,7 s (ultra) de tela parada → um soluço único de ~0,4 s.
- **Lanterna, farol e golpe com tinta** não compilam nada no meio do jogo (a 1ª lanterna em ultra travava 1,5 s).
- **Cidades grandes** têm LOD: com o telhado no lugar e a câmera longe, o interior sai do desenho (182 → 43 ms por
  quadro na cidade grande em "alta").
- **Vegetação:** pinheiros e arbustos novos ficaram mais leves (floresta grande em ultra: 69 → 8 ms de GPU).
- **Efeitos novos** (profundidade de campo, luz volumétrica) vêm desligados em "alta" e ligados em "ultra"; ligue em
  ⚙️ Ajustes → Gráficos.
- **Para quem cria módulos:** pré-aqueça com `app.scenes.warmObject`, nunca troque o shader de algo visível, e meça
  com `tools/qa/tests/{hitch,spawnhitch,tokenhitch,joinprof}.mjs` (programas novos e pior quadro).
