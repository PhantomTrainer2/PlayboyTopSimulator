# V1 — Grama, flores, vento e desempenho da flora (A4.1–A4.4) + grade inteligente no terreno

Relatório curto. Detalhes e números em `tools/qa/v8/agents.md`, seção "V1".

## Itens
- **A4.1 (4 camadas de vegetação com ruído, biomas e mistura de bordas): feito.** Camadas: rasteira, tufos, alta (susuki/trigo/junco), sub-bosque (samambaia, arbusto, erva, pedra). Biomas medieval, japan e city (`build/floraArchetypes.js`); mapa japonês marca `grass.biome='japan'`. Bordas misturam por ruído (trilhas naturais, bordas de piso/água).
- **A4.2 (flores por zonas cromáticas, 5 arquétipos): feito.** Cálice, espiga, buquê, japonesas e miúdas; 16 espécies agrupadas em faixas/tapetes que se fundem (sem confete). Vale para o terreno, `flowerPatches` e prop `flowerfield` do mestre.
- **A4.3 (shader, vento, pisoteio, partículas): feito, com partículas de sakura/momiji já existentes.** Gradiente em 3 estágios, translucidez solar, ondas de vento e brilho de vento, pisoteio 16 posições com recuperação suave; pólen e sementes em `mods/floraFx.js`. Sakura/momiji continuam no driver `grass.fall` (sem duplicar).
- **A4.4 (≤14 desenhos): feito.** 13 `InstancedMesh` globais (11 efetivos na vila); presets `grassDensity/grassRadius`; orçamento de ms por quadro; máscaras de estrada/piso/água (0 instâncias dentro delas).
- **Grade inteligente no terreno: feito.** `uGridFocus[4]`, `uGridFocusN`, `uGridBase` copiados do GridShader do mundo a cada quadro; quase invisível fora do foco e nítida dentro (print `out/v1chk/chk-grid.png`).

## Medições (alta, vila pequena)
Desenhos da flora 36/34/80 -> 13; GPU 12,87/11,39/11,62 -> 12,90/10,30/12,38 ms; quadro P50 12,8/11,2/15,6 -> 12,2/9,8/13,9 ms; 0 programas novos; smoke, hitch e spawnhitch passam.

## Limitações
Teste antigo `v6a_grass.mjs` quebra (sem blocos por malha); lótus não revisado visualmente de perto; triângulos da flora subiram para ~1 milhão.
