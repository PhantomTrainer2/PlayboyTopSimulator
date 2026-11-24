# W3 fv 3: passos 1 a 3 (ovos, lábio a 64 px, espetos)

Escopo: só canvas 2D, sem shader/material/mesh novo. Nada de paint/hair.js nem index.js. Passos 4 a 6 (afro, curly_short, bob_side): passo 4 feito (afro, contorno suavizado); passos 5 e 6 NÃO resolvidos, ver seção abaixo.

## Passo 1: ovos com rosto fv 3
- `public/js/npc/easterEggs.js` (`eggRecipe`): `fromPreset` agora procura em `C.FACE_PRESETS_V3`, gera `fv: 3` e copia `eyeTilt` e `browAngle`. A linha das receitas fv 1 ficou igual.
- Presets de `eggCatalog.js` conferidos: todos existem em `FACE_PRESETS_V3`.
- `v8w2_G5_eggs`: passou (22 ovos, sem tela em branco, sem erro).
- `v6e_eggs`: passou (ratio ok, 256 ovos em 180 mapas).

## Passo 2: lábio a 64 px (fv 3 toon)
- `public/js/characters/paint/headV3.js` (`drawFaceV3`, boca): piso `lipFloor = max(0, 2,4*px - espessura)` só com `S.toon && f.fv === 3`. Só a borda de baixo do desenho desce; `pTop`/`pBot` não mudam. Brilho com largura mínima `0,8*px` quando o piso age.
- Valor final 2,4*px. Testei 1,6*px antes: 0 pixel da cor do lábio a 64 px; 2,4*px deu 2 px numa célula. Motivo provável: o contorno de tinta cobre o lábio fino e a cor sai misturada.
- Teste: `v8w2_G10_fv3.mjs` ganhou env `H` (padrão 448), `KZ` (ampliação para debug) e contagem `lipPixelsPerCell` (cor do lábio, tolerância 40, na área do rosto).

Números (presets `severo` = lábio fino, `gordinho` = lábio cheio):

| Caso | Antes (HEAD) | Depois |
|---|---|---|
| H=64, pixels da cor do lábio por célula (severo / gordinho) | 0 0 0 0 / 0 0 0 0 | 0 0 0 0 / 2 0 0 0 (com 2,4*px) |
| H=448, pixels por célula | 48 24 22 63 / 149 149 58 123 | igual, exceto 32 px diferentes na boca de severo (piso ativo, esperado) |

Zoom (KZ=8) de H=64: a boca aparece escura nas vistas de frente de severo e gordinho; a contagem exata não a captura.

## Passo 3: espetos sobre a calota (spiky, club_spiky)
- `public/js/characters/paint/hairV3.js` (`spikesV3`, ramo "espetado"): a base de cada espeto usa `infAt = capInfV3(S, H.inf*0.7, 0.025)` (o mesmo de `drawHairV3Front`), a altura `yb = 0.4 + 0.03*(i%2)` e a superfície da calota (`HC.at`, zona frontal ou de trás, `sqrt(1-u²)`), recuada 8% para ficar dentro do cabelo. Antes: `[sn*0.5, y, cs*0.45]` fixo.
- Descoberta de método: `faceV2` grava `face.fv = 2`. A folha `v8w2_G10b_hair.mjs` setava fv 3 ANTES de `faceV2`, então a primeira linha de "antes" foi fv 2 (não passava por `hairV3.js`). Corrigido: `faceV2` primeiro, depois `fv = 3`. As folhas da primeira rodada foram descartadas.
- Referência "antes" = HEAD para `hairV3.js` e `headV3.js` (esses arquivos estão intactos no git). Verificado com troca temporária de arquivos e restauração (conferido com cmp).

Números (folhas de 448 px, estilos spiky, club_spiky, long_wavy, buzz, afro; pixels diferentes via decodificador PNG mínimo):
- spiky e club_spiky (frente, ¾, perfil, costas): mudança visível. Espetos saem da calota; a folha 'depois' mostra os espetos na superfície.
- Controles (long_wavy, buzz, afro): diferença de 0 a 30 px em toda a folha, em 2 a 3 pontos de 1 a 2 px. Duas rodadas com o mesmo código já diferem em 30 px, então o ruído de render não é zero. Não é possível afirmar pixel zero absoluto; a diferença é desprezível e não se localiza em espetos.
- `antes` (HEAD) vs `mid` (só passo 2): 0 px em todas as células. Logo, o passo 2 não mudou as folhas de cabelo.

## Testes de regressão
- `v7z_face_compat.mjs`: 592/592 iguais nas duas rodadas (0 divergências).
- `node --check` em `easterEggs.js`, `headV3.js` e `hairV3.js`: ok.

## Arquivos
- `public/js/npc/easterEggs.js`
- `public/js/characters/paint/headV3.js`
- `public/js/characters/paint/hairV3.js`
- `tools/qa/tests/v8w2_G10_fv3.mjs` (env H, KZ, contagem de lábio)
- `tools/qa/tests/v8w2_G10b_hair.mjs` (ordem fv 3 depois de `faceV2`)
- `docs/RELATORIO_V7.md` (limitação 5 e linhas Extra e W3)
- Folhas em `tools/qa/out/w3fv3/` (antes, mid, depois, dbg; fora do git)

## Pendente (não feito, conforme o plano)
- Passo 5 (curly_short com chapéu de aba): causa não isolada. A franja externa filtrada não mudou a folha (revertido). Sob a aba, nas laterais, aparecem mechas escuras na frente e nas costas; nas costas, a franja e a costeleta são descartadas, então a suspeita é a saia lateral da calota (`capV3`). Pendente: teste de isolamento e decisão do dono (cabelo sob a aba pode ser aceitável).
- Lábio a 64 px: continua fraco na contagem exata. Pede decisão do dono sobre o piso maior ou o uso de outra métrica.

## Passos 4 a 6 (afro, curly_short com chapéu, bob_side e curly_medium)

Folhas em `tools/qa/out/w3fv3/s4`, `s5`, `s6` (fora do git). Referência "antes" = árvore atual (com o passo 3). Cópia de segurança: scratchpad `hairV3.pre456.js`.

### Passo 4: afro serrilhado — FEITO
- `hairV3.js` (`afroV3`, linha ~399): ruído do contorno de `0.035·sin(10a)+0.02·sin(17a)` para `0.012·sin(10a)+0.006·sin(17a)`. Massa única, N=64 mantido.
- Antes (7a, ampliação 4x): contorno com ondulações irregulares e serrilhadas nas laterais, mais visível na frente.
- Depois (7a, 4x): contorno liso, massa única.
- Afro (c5) e afro_short mudam (ambos usam `afroV3`); afro_puff (extra `puff`, desenhado por `blobV3`) tem diff 0. Controles long_wavy, buzz, spiky: diff 0 px.

### Passo 5: curly_short com chapéu de aba — NÃO RESOLVIDO
- Antes (chapéu `cap`, 4x): mechas escuras sob a aba, na altura da orelha, na frente, ¾ e costas.
- Hipótese testada: a franja `curls` (mechas externas x ±0.8). Filtrei as mechas externas só com aba: a folha não mudou (diff 20 px, ruído). Revertido. A causa não foi isolada. Suspeitas não testadas: `sideLocksV3` (costeleta), a saia da calota (`capV3`) e a massa lateral.
- Sem mudança no código deste passo. Próximo passo: teste de isolamento (desligar uma camada por vez, por env temporária).

### Passo 6: bob_side e curly_medium — NÃO FEITO (revertido)
- Tentativa: parâmetro `tuck` em `sideLocksV3` (bojo para fora × (1 − tuck), tuck = 0.75 só para bob_side e curly_medium). Folha 2x: sem diferença visível. Folha 4x (tuck 0 contra 0.75): a mecha de perfil fica na mesma posição, em bob_side e curly_medium. Melhora não comprovada; código removido.
- Causa provável (não testada): a posição para frente da mecha (`z = at[2]*0.12` no ramo de cima de `sideLocksV3`), fora do escopo do bojo.
- Diff de controles: nenhum (o código voltou ao estado do passo 4).

### Harness
- `v8w2_G10_fv3.mjs`: nova env `SKIN` (cor de pele hex, opcional). Os demais envs (MODE, HAIR, HAT, KZ, H) já existiam.

### Regressão
- `v7z_face_compat.mjs`: 592/592 nas duas rodadas (0 divergências).
- `node --check` em `hairV3.js`: ok.

### Arquivos
- `public/js/characters/paint/hairV3.js` (afroV3, sideLocksV3, drawHairV3Front)
- `tools/qa/tests/v8w2_G10_fv3.mjs` (SKIN)
- `docs/RELATORIO_V7.md` (limitação de cabelo)
