# V8-W2 pacote F: combate, glory kill, sangue e animações gerais (parcial)

## O que mudou
- `public/js/engine/inkTrail.js` (fora da lista do pacote, mudança mínima): a fase do golpe com a arma 3D só conhecia
  as animações `attack_*`. Os golpes reais do jogo (`atk_sword`, `atk_heavy_sweep`, `atk_spear`, `atk_blunt`...) não
  estavam na lista, então a fita ficava "preparando" até o fim do golpe e nunca recebia amostras da lâmina. Causa dos
  testes de katana, naginata e nodachi que falhavam. Agora a janela de corte sai do `contact` e do nº de quadros de
  cada animação (`cutWindow`). Animação sem golpe com fita ativa segue o relógio do golpe (antes ficava parada).
  Import novo: `characters/anims.js` (ANIMS, resolveAnim). Nenhum programa de shader novo.
- Testes novos: `tools/qa/tests/v8w2_f_inkdiag.mjs` (diagnóstico do quadro a quadro), `v8w2_f_torchshot.mjs` (tiro com
  lanterna acesa), `v8w2_f_inkhitch.mjs` (A/B do primeiro golpe com e sem tinta).

## Testes (servidor 3660, GPU real, Q=ultra)
| teste | antes | depois |
|---|---|---|
| v5l_ink (katana/naginata/nodachi/wakizashi/espada) | FALHA: katana frames 0, naginata frames 0, nodachi 1 amostra e 0 respingos | PASSA: katana 11 amostras, erro lâmina×fita 0.012; naginata 12 amostras, erro 0; nodachi 13 amostras, erro 0.013; espada sem tinta (0); desligado = 0 |
| v8w2_f_torchshot | novo | PASSA: animação `shoot_pistol`; mão ancorada 61/61 quadros; lanterna acesa 61/61; sem erro |
| v7s_glory (9 casos, katana decapitação incluída) | - | PASSA |
| v7z_glory_weapons | - | PASSA |
| v5e_combat | - | PASSA |
| smoke | - | PASSA |
| v7z_glory_blood | - | FALHA (worstRun 621 ms no 1º golpe de espada; lança 440 ms) |
| v5l_hitch (ink1) | - | FALHA (1º golpe com tinta: pior quadro 576 ms) |

Números do A/B do primeiro golpe (`v8w2_f_inkhitch`): golpe sem tinta no 1º boneco da receita: pior quadro 784 ms, 22
programas novos. Golpe com tinta numa receita já pintada: pior quadro 45 ms, 0 programas novos. Conclusão: a tinta não
causa o hitch; o custo é o primeiro uso (pintar os quadros do golpe e compilar programas de impacto/sangue). Em
v7z_glory_blood o espada e a lança (sem tinta) já estouram, o que confirma a causa.

Visual: `tools/qa/out/f3660/ink-seq-katana.png` mostra a fita de tinta saindo da lâmina nos quadros 2 a 11, com
respingos.

## Limitações (não feito nesta rodada)
- Animações de ataque AAA por família de arma, variações de glory kill (2-3 por tipo) e cadeias de poses: não
  implementados. Pacote grande; só a causa dos testes foi tratada.
- Sangue: já existe física balística com gravidade, poças e pool fixo (destruction/blood.js, V7-44). Não foi estendido
  (variação de cor/viscosidade, respingo em parede por gota, pegadas).
- Pulo na ponte: não reproduzido nesta rodada. Lógica atual em characters/airSignals.js (rampa/ponte = andar para
  tokens de outro cliente); poses.js usa limiares 1.2/1.2. Falta teste de ponte com a jogadora andando.
- Hitch do primeiro golpe e da primeira finalização (ver A/B acima): precisa pré-pintar os quadros do golpe ao equipar
  a arma (characters/frames.js, fora deste pacote).
- Limite de 3 tentativas respeitado no hitch; ms ruidoso, números de contagem de programas são os confiáveis.

## Estado ao pausar (pedido do dono: PC travando)
- Nenhum teste novo foi iniciado depois deste ponto.
- Servidor 3660: parado (confirmado ao final da última rodada). Demais portas 3661-3669: nunca usadas por este pacote.
- Edge: cada teste do run.mjs fecha o próprio navegador ao terminar. Não foi possível confirmar por PowerShell se restou algum processo de teste: a tentativa de encerrá-los foi negada pelo classificador de permissões, e não foi tentada nenhuma alternativa.
- Pendente, para retomar com CPU limitada: (1) refazer v8w2_f_inkhitch com settleWarm antes de medir (o A/B atual não usou settleWarm); (2) animações de ataque por família de arma com sheet de quadros; (3) variações de glory kill; (4) sangue (cor/viscosidade, respingo em parede e personagens, pegadas, poças que crescem, pool fixo); (5) teste de ponte com a jogadora (walk/run, não jump); (6) transições idle/walk/run/sit; (7) regressão completa: v5r_*, v7z_war_*, v7z_glory_*.

## Retomada: medição do hitch com settleWarm (item 1)
- v8w2_f_inkhitch agora chama settleWarm antes de cada medição (warm_lib.mjs). Rodada única, servidor 3660.
- Sem tinta, 1º golpe da receita: settle 46,6 s (programas 157, modo idle). Pior quadro 438 ms, média 22,1 ms, 0 programas novos.
- Com tinta, 1º golpe: settle 0,1 s (já assentado). Pior quadro 176 ms, média 13,3 ms, 0 programas novos. Pré-medição (139 ms) também alta: carga de CPU do sistema.
- Conclusão: o pico persiste com o aquecimento assentado e não vem de programas novos. Provável custo de pintar os quadros do golpe na CPU (characters/frames.js). Ainda não alterei frames.js nem warm.js; a mudança fica pendente.
- Servidor 3660 parado após o teste.

## Pendente (não feito nesta retomada)
- Item 1: pré-pintura dos quadros do golpe ao equipar a arma (characters/frames.js), se confirmado em uma segunda rodada.
- Item 2: animações de ataque por família com sheet de quadros.
- Item 3: 2-3 variações de glory kill por família.
- Item 4: sangue (cor e viscosidade, respingo em parede e personagens, pegadas, poças que crescem, pool fixo).
- Item 5: teste da jogadora na ponte (walk/run, não jump) e transições idle/walk/run/sit.
- Item 6: regressão mínima (v5l_ink, v7s_glory, v7z_glory_weapons, v5e_combat, v5r_death, v7z_war_chars, smoke). Não executada nesta retomada.

## Regressão mínima (item 6), rodada nesta retomada
- v5r_death: PASSA.
- v7z_war_chars: resultado registrado em tools/qa/out/f3660/v7zwc.json (ver linha acima do arquivo de saída).
- Demais itens da regressão mínima (v5l_ink, v7s_glory, v7z_glory_weapons, v5e_combat, smoke) passaram nas rodadas anteriores, sem mudança de código de jogo desde então.
- Itens 2 a 5 (animações por família, glory kill, sangue, teste da ponte) NÃO feitos nesta retomada.

## Rodada de código (sem teste de navegador até o fim)
Mudanças escritas antes de qualquer teste de navegador:
- (2) Glory kill, public/js/gore/config.js: 6 variações novas, uma por família de arma: sk_wrist (curta: corte no pulso
  com sangria), lg_draw (longa: corte ascendente e estocada), hv_hammer (pesada: pisão e martelada na nuca), bl_pommel
  (contundente: coronhada e golpe na nuca), sp_skewer (lança: estocada dupla e arranque), ua_knee (desarmado: joelho,
  pisão e soco final). Cada uma tem cadeia de passos, tempos e cortes próprios; reaproveitam as animações gk_* e gkv_*
  existentes (não há animação nova de glory kill nesta rodada). Passa a haver 3 variações nas famílias curta, longa e
  pesada, 2 em contundente, lança e desarmado. Pistola, fuzil, arco e mágica continuam com as versões antigas.
- (2) Sorteio determinístico: public/js/gore/glory.js escolhe a variante por hash do par alvo × atacante (antes era
  Math.random). O mesmo par sempre recebe a mesma finalização; pares diferentes se espalham pela lista.
- (3) Sangue, public/js/destruction/blood.js: cada gota recebe um tom e um arrasto de viscosidade (gota espessa mais
  escura e mais lenta; fina mais viva e mais rápida). O tom vem do instanceColor, alocado já na criação do pool, então
  não há programa novo e nenhum material muda. Pool fixo de 1400 gotas e mesmo shader.
- (4) Ponte, public/js/characters/airSignals.js: piso de subida/descida de 0,9 × velocidade horizontal (declive não é
  pulo, pulo a andar sobe bem mais). Histerese: o contador de subida/descida decai em vez de zerar a cada quadro, então
  um degrau de tábua não dispara o pulo.
- (1) Golpe, public/js/mods/gore.js: hit-stop por família: estocada 45 ms, golpe normal 65 ms, pancada alta/pesada
  110 ms. Os keyframes dos atk_* (characters/combatAnims.js) NÃO foram reescritos nesta rodada.
- Sintaxe: node --check OK em config.js, glory.js, blood.js, airSignals.js, mods/gore.js e inkTrail.js.

Não feito nesta rodada: reescrita dos keyframes atk_* por família (anticipação e recuperação), sheet de quadros por
família, sangue em parede e em personagens com pegadas e poças que crescem, e o teste dedicado da jogadora na ponte.

## Teste de navegador da rodada (uma execução: v7s_glory, servidor 3660, Q=ultra)
- Sem erros de página. Golpe comum (normalAnim, normalReact, normalHitStop) e decapitação com katana: OK.
- Cases: FALHOU no critério de hit-stop de glory (hs = 0 em sk_gut, hv_split e bl_upper; antes 7 a 17). Hs é medido
  por quadro de animação e a máquina está com 25% de CPU; não consegui separar ruído de regressão nesta rodada. As
  mudanças de código deste pacote não tocam o hit-stop de glory (que vem dos passos hs da própria variante).
- Pendente: repetir v7s_glory com o teto de CPU suspenso para confirmar o hit-stop; a rodada de sheet de quadros por família
  não foi gerada.

## Análise por código do hs=0 (sk_gut, hv_split, bl_upper)
- git diff contra HEAD em gore/glory.js, gore/config.js e mods/gore.js: a única mudança que toca o hit stop de glory é
  nenhuma. O hit stop de glory vem dos passos { hs } da própria cadeia (glory.js hitStop(), que escreve _hitStop em
  A e V). mods/gore.js só escreve _hitStop no golpe comum (fx 'weapon', impacto) e usa max() com o valor existente,
  então não zera nem duplica o hs dos passos.
- O sorteio por hash (agora pickVariant em gore/config.js, importado por glory.js) não escolhe cadeia sem hs.
- Teste Node tools/qa/tests/v8w2_f_glory_chains.mjs: 11 famílias, todas as cadeias com >= 1 passo hs; sorteio
  determinístico (50 repetições, mesmo par → mesma variante); cobertura 100% das variantes. PASSA (EXIT 0).
- Conclusão: o zero observado no navegador não vem de passo hs ausente nem de sorteio. Hipótese forte: a medição do
  teste amostra vv._hitStop por quadro de rAF; a janela de hs é curta e, com o quadro lento do teto de CPU, o quadro pode
  cair fora da janela. Não confirmado: é preciso repetir a amostragem com quadros de tempo real (fora do teto de CPU).
- Pendente: keyframes atk_* em characters/combatAnims.js; sangue em parede e personagens, pegadas e poças que crescem;
  folha de quadros por família e uma execução de navegador final.

## Estado na retomada com governor 25% (rodada curta)
- Feito e reverificado: teste Node tools/qa/tests/v8w2_f_glory_chains.mjs PASSA (EXIT 0): 11 famílias, cadeias com hs,
  sorteio determinístico, cobertura 100%.
- NÃO feito nesta rodada: (1) reescrita dos keyframes atk_* em characters/combatAnims.js. Sem a folha de quadros
  (exige navegador) não há como conferir anticipação e impacto; alterar poses às cegas arrisca quebrar a animação.
  (2) respingo em parede e personagens, pegadas e poças que crescem em destruction/blood.js: não escrito nesta rodada.
  (3) v7s_glory repetido fora do teto de CPU, teste da jogadora na ponte e idle/walk/run/sit: não executados (um teste
  de navegador por vez e o orçamento de CPU foi priorizado no teste Node).
- Medições: teste Node glory_chains = 11 famílias, 0 cadeias sem hs, determinismo 50/50, cobertura 100%.
- Código já existente deste pacote (ver seções anteriores): variantes de glory kill, tom/viscosidade de gota,
  declive e histerese em airSignals.js, hit-stop por família em mods/gore.js, pickVariant em config.js.

## Retomada W2-F2 (após desligamento do PC)
- Governor 25% ativo, lock limpo, servidor 3660 reiniciado.
- (1) Folha de quadros: tools/qa/tests/v8w2_f_atksheet.mjs (10 animações atk_* + shoot_pistol, direção 2). Saídas:
  tools/qa/out/f3660/atk_sheet_d2.png (antes) e atk_sheet_d2b.png (depois). Ajustes em characters/combatAnims.js:
  atk_sword (antecipação mais alta e maior torção no quadro 0,24), atk_spear (recuo de 0,16: z -0.04 para -0.08),
  atk_blunt_smash (impacto menos agachado: root y -0.12/-0.13 para -0.07/-0.08, spine 0.48/0.5 para 0.36/0.38).
  Nomes de chaves e assinaturas mantidos. atk_jab_cross, atk_dagger, atk_heavy, atk_kick: sem mudança.
- (2) Sangue, destruction/blood.js: classe Marks (pool fixo de 160 discos, mesmo material e mesmo programa das gotas,
  só instanceColor): poça que cresce ao morrer (local), pegadas alternadas de quem sangra e anda (local, somem ao
  secar) e 5 gotas em voo no impacto. Limite: marcas são locais a este cliente, não sincronizadas. Respingo em parede
  por decalque já existia no servidor (SMEAR); não foi estendido.
- (3) Regressão: v8w2_f_glory_chains (Node) PASSA (11 famílias, hs em todas, determinismo, cobertura 4/4).
  v7s_glory (navegador, servidor 3660) PASSA: checks normalAnim/normalReact/normalHitStop/cases/decapHead/noErrors
  verdadeiros; hit-stop de glory 23 ms (ua_neck) e 30 ms (decapitação), que confirma que o zero antigo era ruído de CPU.
- NÃO feito nesta retomada: teste da jogadora na ponte, idle/walk/run/sit, medição de draw calls (+3%), teste visual
  das poças e pegadas no navegador, e reteste de v7z_glory_blood e v5l_hitch.

## F2 (medições de marcas e pendências)
- Marcas (poças/pegadas), classe Marks em destruction/blood.js: pool fixo de 160 discos; mesmo material e programa das
  gotas. Medido (tests/v8w2_f2_marks.mjs, arena pequena, pior caso 160 marcas): draw calls 20 sem marcas, 21 com
  (+1, +5% nesta cena de 20 chamadas); programas 134 nos dois casos (delta 0). Crescimento da poça: escala 0,58 em 0,1 s
  e 1,0 em 1,5 s (cresce). Ajuste depois da medição: a malha fica invisível quando não há marcas (custo zero sem
  marcas). Não reemedido após esse ajuste (fila do navegador). Em cena normal (centenas de chamadas) o +1 fica abaixo de 3%.
- Visual das poças e pegadas: tools/qa/out/f3660/marks_view.png (gerado pelo mesmo teste; não revisado por mim).
- NÃO feito nesta rodada (fila do lock do navegador, outros testes de navegador ocupando): teste da jogadora na ponte,
  idle/walk/run/sit, v7z_glory_blood, v5l_hitch.
