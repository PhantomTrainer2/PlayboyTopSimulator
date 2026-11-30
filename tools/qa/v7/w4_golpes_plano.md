# W4 — Plano dos golpes e glory kills (itens 14 e 44 do V4)

Diagnóstico do arquiteto-opus (2026-11-27). Sondas: `tools/qa/tests/w4_diag_anim_ingame.mjs`, `w4_diag_anim_flipside.mjs`,
`w4_diag_anim_kit.mjs` (Node), `w4_diag_anim_recipes.mjs` (Node, código 0 = receitas passam). Saídas: `tools/qa/out/w4_diag_anim/`, `w4_diag_flip/`.

## O que o jogador vê (medido em jogo)
- A arma 3D segue a mão de cada quadro (`weapons.js:676` → `handAnchor` → `DollController.handLocal`); direção = eixo do polegar
  (`A.grip`, coluna z de `Rw`). No quadro do dano a lâmina aponta para CIMA (el 63–76°) e muitas vezes para TRÁS (az −121° a 180°).
- Espelhamento: com a câmera do lado da arma, `dollMedia.js:348` troca dir 6 por dir 2 espelhado; o braço da espada vira o de trás
  e a arma 3D vai para trás do sprite (boneco parece canhoto, golpeia por trás do tronco).
- Giro do tronco invertido: `rotY` (rig.js:17, x+ = esquerda) → `yaw` positivo leva o ombro DIREITO para a frente; o comentário de
  `combatAnims.js:5` diz o contrário e as poses de atk_sword, attack_slash, atk_blunt, atk_heavy_sweep, atk_jab_cross, punch, throw
  usam o sinal trocado.
- Tempo: dano/sangue disparam em `CONTACT × DURATION` (tokenAnimator.js:25-30); ok (±21 ms) em espada/machado/lança/adaga estocada;
  fora: adaga lateral +74 ms, chute +153, lança lateral +53, lança por cima +218. `slash-arc` (combat.js:139-146) é faixa branca no
  peito, longe da espada. `TokenAnimator` (tokenAnimator.js:145-166) avança 0,60/0,85/0,55 m e inclina 12/17/26° o boneco inteiro.
- Corte na borda: arma 3D nunca corta; mãos/pés cortam em perfil (meia largura 0,45 u) em estocada, lança, machado, martelo, adaga,
  grab e 9 `gk_*`.
- Impacto em 1 quadro (q4→q5, 45 ms) e 4 quadros congelados com a lâmina para trás; cache frio mostra quadro vizinho (dessincroniza a arma 3D).
- Glory kills com o mesmo problema; 68 dos 150 passos de `CAT_FINISH` sem `da` tocam o golpe comum.

## Decisões (padrões adotados pelo Opus; dono pode reverter)
1. Boneco armado NÃO é espelhado (mais pintura nas direções 5–7).
2. Avanço do token no golpe ×0,5 e sem inclinação/giro do grupo quando o boneco tem rig.
3. Nado: barato (em pé, pedalando).
4. Alcance dentro do quadro (borda ≤ 0,45 u); sem deslocamento por direção (C2 opcional).
5. Rastro de aço em todas as armas.

## Pacotes
- **A1 (infra):** IK da lâmina no rig (`armR.bladeAz/bladeEl` → pronação + desvio do pulso + ângulo na palma; `J.armX.blade` usado pela
  arma pintada e pela 3D), `dollMedia.js:348` `&& !this.armed`, sincronia `rate` de attack-slash/thrust/overhead (dollMedia 205,
  puppetMedia 202), `gear.js` handHeld/offHand usam `A.blade`. Aceite: solve() idêntico ao HEAD sem as chaves novas; face_compat 592;
  kit × rig < 0,5°; flipside "a" = "b"; quadro do impacto = quadro de contato em todas as combinações.
- **A1b (opcional):** mão de apoio no cabo (`armL.gripTo: 'R'`, IK de 2 ossos).
- **A2 (receitas, depois de A1):** copiar de `w4_diag_anim_recipes.mjs`: atk_sword (contact 5/13, combatAnims 32-38), atk_heavy
  (7/17, 40-47), atk_spear (3/13, 72-78), attack_thrust (4/11, redefinir em combatAnims, apagar anims.js 350-355), attack_overhead
  (7/13, apagar anims.js 356-361). Corrigir comentário combatAnims:5. Mesmo método: attack_slash/atk_blunt/atk_heavy_sweep (como
  atk_sword, sinal de yaw corrigido), atk_blunt_smash (como overhead), atk_dagger (duas estocadas az 0, el −5° e +10°),
  atk_jab_cross/punch/throw (inverter giro; punch chave 0.4 'out'→'in' + antecipação 0.2), grab 'out'→'in', atk_kick perna estendida
  5/13–7/13. Glory kills (combatAnims 136-212): manter tempos, acrescentar blade*: grab_stab/impale az 0 el −10° (rasgo 0.75 el +60°);
  throat az −80→+20→+80 el 0; spin_slash 0.55 az 0 el 0; overhead_big el 140→−10 em 0.44; stab_down el 100→−75 em 0.4; uppercut
  el −40→+45 em 0.45; lift el −5→+45. Critérios: contato az ±15° (±8 estocadas), el −35..+10 (±10 estocadas), erro IK ≤ 3°; qualquer
  quadro erro ≤ 15°, wrist −0,6..0,3, borda ≤ 0,45 u; tronco no contato −35..0° (por cima ±10°), nunca > 55°; glory ±15° por batida.
  Testes: w4_diag_anim_recipes (código 0), v7s_anims, v7s_blood, v7z_glory_weapons, v8w2_f_glory_chains, v7s_glory, v5l_ink,
  v8w2_f_inkdiag, v8w2_f_inkhitch, w4_vis_anim_attacks, w4_diag_anim_ingame, w4_diag_anim_flipside (sonda passa a usar
  `a.blade || [Rw[2],Rw[5],Rw[8]]`, medir dos dois lados).
- **B (impacto, paralelo):** tokenAnimator.js 145-166 com `rig = !!view.custom?.controller?.handLocal`: avanço ×0,5, sem lean nem giro;
  por cima off ×0,55, rise 0, l 0; 179-193 inclinação de hit ×0,3. combat.js 133-147: boneco com arma 3D → `app.inkTrails.swing(id,
  {..., steel: true, color: fx.trail || '#e8f0ff'})`, slash-arc só para imagem/modelo 3D. inkTrail.js (13-21, 47-78, 258-276):
  uniform `uSteel` (mesmo programa), rastro liso 0,22 s sem gotas. Critérios: 0 programas novos no 1º golpe; 0 slash-arc com boneco
  + arma 3D; rastro ≤ 0,3 m do caminho da ponta; deslocamento ≤ 0,31 m lateral / 0,46 m estocada, sem rotação do grupo.
- **D (locomoção/terror):** mancar (conditionAnims.js 49-66 e 157: mexer root/feet antes e rodar `_K.fin(p, c)` de novo com
  `p.clampRoot = true`, tirar `knee *=`; aceite tornozelo mín 0,039 ± 0,005 e pés no ar ≤ 0,02 em walk~L___ e walk~M_A_). Pulo
  (anims.js 311 e 314): `both({pitch: 2.35, roll: 0.45, elbow: 0.35, hand: 'open'})`. Nado (anims.js 427): em pé pedalando.
  hn_cower (horrorSceneAnims 156-160): tremor ×2,5, respiração ±0,04 spine.pitch, olhada para cima t 0.4–0.6. hn_listen_void (:169):
  balanço 0,006, head.roll ±0,05, tique perto de t 0.64, fps 4→8.
- **E (depois de A1):** gear.js:955 mountedWeapons pula a arma de handHeld; painter.js:130 regex `/attack|atk_|gk_|shoot|cast/`.

## Limite honesto
Poses pintadas em 8 direções a 18–24 qps não chegam a Space Marine 2 / God of War (malha 3D com esqueleto, mocap, animações
sincronizadas atacante-vítima). Com A1 + A2 + B: golpe legível com antecipação, impacto e rastro (nível Hades/Darkest Dungeon).
Glory kill daquele nível só com personagem 3D com esqueleto (import GLB já existe como opcional; projeto à parte).
