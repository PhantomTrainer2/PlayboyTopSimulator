# W2 pacote G (personagens) — relatório parcial

## O que mudou (somente fv 2 / toon; fv 1 intacto)
- `characters/paint/hair.js`
  - `drawFringe`: franja `curls` (cachos) perde as pontas laterais (|x| > 0,7) em fv 2 toon.
  - `spikes` (crista de `cyber_undercut`): em fv 2 toon, espinhos ~40% mais baixos e um pouco mais finos.
- `characters/paint/toonFace.js`
  - `toonEye`: em fv 2, famílias de olho estreitas (`EF.s[0] < 0.62`: narrow, monolid, tired, deep, hooded) ganham íris 22% maior e cobertura de pálpebra 40% menor.

## Testes
- `tools/qa/tests/v8w2_G_sheet.mjs` (novo): folha de conferência, `MODE=face|hair`, `PRE`, `HAIR`, `HAT`, `SEED`.
- `v7z_face_compat` (antes e depois): 592/592 hashes iguais. Obs.: a pasta `scratchpad/face_before` estava vazia, então a base foi recriada a partir do `git show HEAD` dos arquivos da lista. O teste passa a valer como guarda contra o HEAD atual, não contra a versão antiga.
- `v7ub_attr` baseline (SIZE=large SEED=4 Q=alta, cyberpunk): n=5771 entidades, 2292 draw calls na visão de cima, frame 94 ms (medido com carga de outros agentes). Só a seed 4 foi medida; seeds 2 e 3 não foram rodadas.

## Não feito (pendente, não concluído)
- Penteados ¾: `curly_short` ainda tem volume estranho em ¾ (massa de cabelo que sai para o lado e uma faixa escura na têmpora em ¾ e perfil). `afro` ainda mostra dentes na nuca em costas.
- Distinção entre as 32 predefinições de rosto: só o ajuste de olho acima. Não foram alterados queixo, boca, nariz ou sobrancelhas.
- Corpo e sapatos por tipo de corpo (item 3).
- Mão segurando objeto por tipo (item 4): a pose de mão fica fora do escopo (anims/rig/aimPose); não foi tocada.
- Easter eggs (22 NPCs) refeitos e conferidos (item 5): não feito.
- Estilo geral (cores de pele, brilho nos olhos, sombreamento) (item 6): não feito.
- Perf com 3 seeds e `v9p_base`: não feito.
