# Checklist de verificação — "CLAUDE V5 - UPDATE.txt" (auditoria 2026-12-10)

Método: cada item do documento foi aberto no CÓDIGO (public/js/**, server/**); readmes/status.md só serviram de mapa. Nada foi executado no navegador nesta auditoria (apenas leitura/grep). "FEITO" = implementação real encontrada no código; não significa que a aparência foi reavaliada agora (isso vem dos testes x5_* registrados em status.md).

Legenda: FEITO · PARCIAL (diz o que falta) · FALTANDO · DECISÃO (decidido pelo dono) · "FEITO (desvio)" = feito com desvio técnico documentado (conta como FEITO, listado em "Desvios a confirmar") · "FEITO (ressalva)" = feito, com uma ressalva explícita no texto da linha (conta como FEITO; adotado na atualização de 2026-12-14).

## Resumo

**231 itens verificáveis do documento** (Adendo 6 seções + Fases 1.1–8.2) + 5 "regras gerais":

| Status | Itens do documento | Regras gerais |
|---|---|---|
| FEITO (inclui 6 "FEITO (desvio)" e 5 "FEITO (ressalva)") | **231** | 2 |
| PARCIAL | **0** | 0 |
| FALTANDO | **0** | 0 |
| DECISÃO DO DONO | — | 3 |

**Atualizado em 2026-12-14 após as correções V8 (P1–P11, P17).** Na auditoria original (2026-12-10) eram 16 PARCIAIS (215 FEITO) em 12 lacunas distintas (P1–P11 e P17); agora os 16 itens estão FEITO (6 deles "FEITO (ressalva)": A4.1a, 1.6.5, 5.3.7, 5.3.10, 6.2.1 e 8.2.1), 0 PARCIAL e 0 FALTANDO. P12–P16 continuam sendo ressalvas pequenas de itens FEITO (não alteradas). Critério usado: FEITO quando todo mecanismo pedido pelo texto existe no código; "FEITO (ressalva)" quando o pedido existe mas sobra uma limitação conhecida; PARCIAL quando algum mecanismo pedido não foi encontrado. Fonte da atualização: linhas datadas de 2026-12-10 a 2026-12-14 de status.md (verificações por testes Node e de navegador citadas lá; esta atualização em si não executou testes). **Atualizado em 2026-12-15 (rodada final V8, P1/P11/P12–P17 + 4.1b):** pontilhado da flora corrigido (A4.1a deixa de ter ressalva → 5 "FEITO (ressalva)": 1.6.5, 5.3.7, 5.3.10, 6.2.1, 8.2.1); P12–P16 corrigidos (deixam de ser ressalvas de 2.1.4, 2.4.7, 2.4.8, 2.4.13, 2.4.14 e 3.2.3); P17 E7 feito; P11 recaptura automática do cubemap; crina do centauro feita. Regressão final (out/final_x9): 16 testes de navegador + 5 Node passam (todos na 1ª rodada, exceto x8_p5_city_node: na 2ª, após timeout de 600 s sob carga); x8_p17_hash_node regravado com o estado final. Item 1.5 (áudio) = FEITO porque todos os mecanismos pedidos existem, mas o bug original (mudo/picotado após ativar mic, ducking do Windows/Bluetooth) **não é reproduzível em headless** — confirmar em máquina real com mic/Bluetooth.

Rigor da evidência: itens de vegetação, shader, binds, fichas, permissões, áudio, flora, fortaleza e terror foram conferidos abrindo o código (linhas citadas). Os itens de decoração (listas de props de masmorra/taverna/vila/cidade/estabelecimentos) foram confirmados por presença do asset/palavra-chave nos arquivos do gerador e pelos testes x5_* registrados, **não** por inspeção visual — isso exigiria rodar o navegador (proibido nesta auditoria).

### Lacunas P1–P17 — estado após as correções V8 (2026-12-15)

| # | Item | Estado / o que foi feito | Arquivos | Tamanho (original) |
|---|---|---|---|---|
| P1 | A4.1 Camada 1 (cobertura de solo) | **FEITO.** Nova camada instanciada 'cover' (1 malha, mesmo material/shader, 0 programas novos): trevo em manta, musgo de chão e folhas/pétalas caídas por bioma, geradas por ruído em manchas; páginas dimensionadas pelo n.º de células (0 perdas, geração estável). tests/x6_groundcover 26/26 (vila: trevo/musgo/folhas 1239/226/577; Japão 702/206/352 + 361 pétalas). Pontilhado escuro de perto (2026-12-15) CORRIGIDO: o fragmento comparava o código de peça interpolado (vFP.x/.w) com `==` e pixels com 0,99999994 caíam no degradê de grama de raiz escura; agora arredonda antes de comparar (nature.js FLORA_COLOR e emissivo). tests/x9_p1: escuros isolados no musgo 0,005–0,016 → ~1e-4 (vila e Japão); x6_groundcover 26/26, x5_v1_check masks 0/0/0. | build/floraArchetypes.js (BUILD.cover, ovalLeaf), engine/floraRing.js, nature.js | pequeno |
| P2 | A4.4 opção de densidade no menu de gráficos | **FEITO.** Controle próprio "Densidade da vegetação" (floraDensity auto/baixa/média/alta/ultra) em Ajustes › Gráficos, independente do preset, persistido em settings.graphics e aplicado em tempo real; 0 programas RENDER ao trocar a densidade (x6_groundcover). | ui/panels/settingsPanel.js, engine/terrain.js (`_floraSettings`, FLORA_LEVELS) | pequeno |
| P3 | 1.6d Paredes/chãos sumindo | **FEITO (ressalva).** Além das causas já corrigidas: polygonOffset no piso (lâmina ≤ 3 cm −1/−1, 3–8 cm −0,5/−0,5, laje > 8 cm sem offset; sempre mais fraco que os decalques −2/−2), assinatura do lote do staticLots inclui o offset, primitiva 'plane' DoubleSide + offset, soleira de dungeonModular a y 0,0215. Paredes são Box fechado e vidro/cortina/telhado/forro já eram DoubleSide. 0 programas novos (taverna 188/189). tests/x6_zfight passa. **Ressalva:** o sintoma geral de paredes/chãos sumindo continua não reproduzido sem GPU. | engine/architecture.js (`buildFloor`), engine/staticLots.js, engine/entities/propView.js, build/dungeonModular.js | pequeno–médio |
| P4 | 4.2 Enxame Quitinoso / Legião do Sepulcro (2D) | **FEITO.** Corpo novo 'inseto' (tórax humanoide sobre 4 patas + abdômen de 3 segmentos; Zangão do Enxame) e 'armação' de quitina/metal por ganchos do pintor (mesmas juntas, todas as animações): Enxame com braços/pernas de placa, serrilha, garras e costuras luminosas; Sepulcro com esqueleto de metal (osso duplo, pistão, costelas, coluna, pelve, anéis neon, caveira de aço, núcleo). Não-regressão x6_p4_sig dentro do ruído (≤ 0,004%); w4_war_creatures e v8w2_war_units passam. | horror/spec.js, characters/paint/horror.js, characters/painter.js, characters/horrorAnims.js, build/warCreatures.js, mods/horror.js | médio |
| P5 | 5.3b Cidade medieval monumental | **FEITO (ressalva).** Obra (andaimes) 72/72 e catedral 72/72 em 72 mapas; mansões ashlar small 24/24 = 2, medium 24/24 ≥ 3, large 22/24 ≥ 4 (nunca < 3); 4 escadas do adarve por mapa (topo = ameia + 0,18; parapeito walk/gap/caps) que sobem e atravessam o gap; grade levadiça (doorType portcullis) 72/72 que bloqueia fechada e passa aberta, subindo até a verga da barbacã; rosácea com detalhes sobre a face da fachada (visível de dia, emissiva à noite); determinismo 72/72. Nav x8_p5_city 4/4. **Ressalvas:** catedral/rosácea conferidas em foto (out/x8p5_nav6); 1 pé de escada tolerado por quantização do terreno (limite de enterrado 0,6+q+0,01; small hills 8 ficou 0,003 m acima de 0,6+q antes do ajuste); mansões large 22/24 com ≥ 4 (nunca < 3). | build/medievalCity.js, build/cityBuildings.js, build/cityAssets.js, engine/sceneManager.js (`warmObject`) | médio |
| P6 | 6.2 Biblioteca | **FEITO.** Biblioteca moderna sobre pódio de granito (lib-podium + lib-grand-stairs: 6 degraus de 0,15 m, patamar, muretas com pedestais/urnas), avulsa e na cidade (baseY += 0,9), com paredes invisíveis de colisão no perímetro do pódio e nas muretas (boca da escada livre). tests/x6_estab_gaps e x6_estab_photos passam (token sobe a escada). | places/assetsUB.js, build/ubDecor.js, build/establishments.js, build/city.js | pequeno |
| P7 | 6.2 Shopping | **FEITO.** Fonte com 25 lâmpadas emissivas HDR + luz "Luz da fonte" (mall-hall, 7500 K), valendo para todo shopping/praça; o shopping avulso (3 tamanhos) também tem a fonte com luz no centro da praça do térreo, sob o átrio (food-court-big). x6_estab_gaps 14711 verificações; v7z_mall_parking/escalator/elevator passam. | engine/assetPack2.js (fountain), build/establishments.js | pequeno |
| P8 | 6.2 Supermercado / Biblioteca / Igreja dentro da CIDADE | **FEITO.** Na cidade moderna limpa (`o.cityExtras`; terror/temas/urban:false intactos) o supermercado ganha doca lateral (extW 3), a biblioteca fonte frontal (extW 6, recuo += libFront, storefront pulado) e a igreja jardim lateral (church.js `garden`). x6_estab_gaps (11648 verificações), v5t_city e v5t2_city passam. Pendente de verificação: x5_ub_perf não rodado (0 compilação no quadro é inferência). | build/city.js, build/church.js, build/establishments.js | pequeno |
| P9 | 6.2 Garagem Cyberpunk | **FEITO.** `scene.weather.wetGround` global ligado (enabled, startedAt 1; groundCover.wetAmount 1; mantém piso molhado local + 6 poças); o "retângulo rosa" era um LED magenta de 10×4 cm (HDR 4,5) solto a 7 cm do duto na peça uc-cy-beams: agora pontos de 3,5×2 cm colados no duto e neons das vigas colados sob a mesa. groundCover aceita wetGround numérico/true (Tóquio noturna, cyberpunk e boate cyber molham). x6_cyber_tokyo e x6_wetground passam (0 RENDER). | build/cyberGarage.js, places/assetsUC.js, engine/groundCover.js | pequeno |
| P10 | 7.5 Tóquio — placas de rua | **FEITO.** Placas de rua kanji + romaji ("月見通り Tsukimi-dori", ōdōri nas largas) via pack:street-sign nos cantos de calçada dos cruzamentos (`tokyoStreetSigns`, chamada no fim de `tokyoStreet`; teto 4/8/12, RNG próprio: demais entidades idênticas ao HEAD em 9 sementes). x6_cyber_tokyo passa (placas > 0, perto de cruzamento, fora de prédio, determinístico). | build/tokyoAlleys.js, build/themeCity.js | pequeno |
| P11 | 8.2.1 Terror psicológico | **FEITO (ressalva).** Porta entreaberta real (campo `ajar` em porta fechada; colisão = folha girada; servidor zera `ajar` em toda mudança de estado; menu "Fechar de vez"); sala de espelhos com sonda cubemap + espelho refletivo (psy-mirror `params.refl`); porão enterrado (anéis de terra, água 0,9 m, ilha de velas topo 1,0 m, decalques acima da água). x5_h1_psycho_node e x8_p11_psycho_node (6 sementes × 3 tamanhos) e x8_p11_psycho_nav passam; 0 RENDER nos espelhos/porão. Captura determinística (2026-12-15): `captureProbes` guarda os refletivos e `_reflNeedsRecapture` (a cada 0,5 s no _tick) pede nova captura quando mais espelhos entram no desenho (contagem estável 1,5 s, no máx. 1 a cada 4 s) ou um espelho visível está sem envMap; a última captura passou de 0/0 espelhos (HEAD) para 9/9 em 3 rodadas, 0 RENDER. **Ressalva:** o reflexo fica velho ~2–6 s depois de a sala voltar à cena. | build/horrorPsycho.js, engine/entities/doorView.js, engine/sceneManager.js (`captureProbes`, `_reflNeedsRecapture`) | médio (motor) |
| P12 | 2.4g Olho mágico | **FEITO (2026-12-15).** Pular/agachar/girar travados enquanto se espia (keydown em captura, respeita teclas remapeadas, volta após ESC); porta-objeto (prop interact door de folha cheia, fechada/trancada, ≥ 0,6 m) tem olho mágico com segmento pela posição/rotação do prop. x9_p12_p15_p16 (inclui porta girada 45°) e x5_c2_peephole passam. | mods/peephole.js | pequeno |
| P13 | 2.4f Lago real | **FEITO (2026-12-15).** Byte opcional `l` de resíduo da altura por bloco (mapas antigos carregam igual): erro do fundo 3,9 cm → 0,02 cm; o terreno guarda o estado de antes de cada escavação (`carveBase.<id>`, persiste no salvamento) e encolher/mover/apagar devolve relevo, pintura e grama (erro 4,22 m → 1,1 mm); Ctrl+Z/Ctrl+Y da exclusão em 1 passo (re-escavação fora do histórico). x9_p13_lake 22/22, x5_c3_carve 12/12. Limitação: a 1ª escavação ainda compila 4 programas (reconstrução do terreno ao crescer maxHeight, pré-existente C3). | engine/terrain.js, water/carve.js | pequeno |
| P14 | 3.2 Névoa de guerra | **FEITO (2026-12-15).** Borda por parede suave: a cobertura da máscara de visão é borrada (gaussiana separável 17 taps, 2 passes só quando a máscara é refeita, sem alocação) e multiplicada pelo RGB duro (0 atrás da parede = sem vazamento); faces verticais usam a máscara dura (wallness pelas derivadas). Perfil da borda 12/9 px → 28/30 px, atrás da parede 0 → 0, 0 programas ao mover; +0,15 ms de GPU por refação. x9_p14_fog 16/16, x5_f_fow passa. | engine/vision.js, engine/postfx.js (névoa) | médio |
| P15 | 2.4c Drag-and-drop | **FEITO (2026-12-15).** Fusível e controle remoto aceitos vindos da mão e do solo (saco/contêiner no chão): o fusível vai para a mochila pelo caminho já validado e encaixa; o controle na mão abre o painel direto (servidor já aceitava held.item), do solo vai para a mochila e abre. x9_p12_p15_p16 e x5_c1_drag passam. | mods/dropTargets.js, temperature/ui.js | pequeno |
| P17 | 6.2.1 Hospital | **FEITO (ressalva).** Hospital moderno em L/H: small = L 4 andares 30×29,5; medium = L 5 andares 45×38; large = H 6 andares 60×48 (medieval segue retangular 2/3/4); alas, pátio interno com árvores, heliponto aceso, elevador por andar, planta por contorno (`plan.shape`) com um telhado plano por retângulo; a cidade reserva as dimensões novas (HOSP_MODERN_DIMS). Testes Node (x8_p17_hosp_node 12/12, x8_p17_city_node, x8_p17_under_node) e de navegador (v7z_lod, v7w2d_lod, w5_hospital_valida/salas, v8w2_d1_hosp, v5t_city, v5t2_city, v7z_hosp_floors) passam. Troca de andar no large corrigida (cityLod: NPC escondido sai do grafo; hospital.js: elevadores com lodSpan 0 e lodSlabSpan 1): fps estacionário 59–63 no andar 1. E7 FEITO (2026-12-15): interior falso também nas janelas côncavas/do pátio (rooftops.js `upperWindows` testa o contorno `plan.shape.roofs`; cartões = janelas altas 39/86/121), desenhos aéreos −0,2%. Corte de NPCs verificado (x8_p17_toklight moderno e medieval: 0 RENDER, luzes constantes; controle negativo detecta 28 RENDER). **Ressalvas:** troca de andar no large: pior quadro mediana 57 ms vs 49 ms do antigo (p90 71 vs 73, máximo 75 vs 95) — resíduo pequeno na mediana; chamadas de desenho na vista aérea +18–50% (prédio com o dobro do tamanho). | build/hospital.js (`hospitalPlanModern`), build/generators.js, build/rooftops.js, engine/architecture.js, build/city.js (HOSP_MODERN_DIMS), mods/cityLod.js | médio–grande |
| P16 | 2.1c Ação livre | **FEITO (2026-12-15).** Ficha oculta ao jogador → o servidor rola o d20 contra a CA real (server/mods/hitRoll.js `combat.hitRoll`, bônus limitado, alvo invisível recusado) e devolve só acerto/erro; o chat mostra "CA 🔒". Servidor antigo → cai no comportamento anterior (CA 10). Node 12/12 + navegador 60/60 rolagens coerentes com CA 19. Limitação: habilidades de classe (classes/service.js) ainda usam a defesa local. **Exige reiniciar o servidor.** | engine/combatRules.js (rollToHit), server/mods/hitRoll.js | pequeno |

### Abertos de teste/regressão (não são itens do documento, mas afetam "100%")
- Compilações de shader durante a GERAÇÃO da cidade média (5–9 no quadro) — DECISÃO do dono: aceito (fecha o item).
- Regressão V8 70/85 e V5–V7 parcial (129/~230): rodadas de triagem em 2026-12-10 fecharam as falhas conhecidas (status.md "Regressão"); **a regressão completa V5–V7 não foi reexecutada de ponta a ponta depois dos ajustes** (risco, não lacuna de item). v6a_grass/v5f_terrain foram adaptados (gch[].mesh).
- Não executei nenhum teste nesta auditoria (outro processo usa o navegador).
- (2026-12-15) ~~Pré-existente: no preset ULTRA, x8_p5_mount_pd oscila com RENDER da sombra de ponto das sakuras (MeshDistanceMaterial, numPointLights 22≠17) e do token-pose alphaTest.~~ **Resolvido (2026-12-15):** a natureza só aquecia no 'loaded' (troca de qualidade com a cena aberta deixava as variantes com a contagem de luzes antiga) → `sceneManager.addWarmer` + `progressiveWarm.collect` refazem os aquecedores de módulo a cada pedido; o "metal desligado com alfa" do SSR (`_alphaOffFor`) agora é aquecido no warmObject com as luzes reais. x9_p5_warm_epoch pass (CTRL=1 falha), x8_p5_mount_pd ultra 3/3 com 0 RENDER (KEEPSSR=1). ~~**Aberto (decisão do dono):** o vigia de FPS (app.js) desliga o SSR sozinho no meio do jogo e o `postfx.build()` recompila as passagens em jogo (tipo C); por isso o x8_p5 em ultra usa KEEPSSR=1.~~ **Resolvido (2026-12-15, tipo C):** `postfx.build` incremental (passe novo só entra no quadro depois de compilado; SSR que sai continua desenhando até a cópia estar pronta), desligar só o SSR não pede o overlay, máscara de cobertura (CoverMask) aquecida por tipo de malha. x9_pc_postfx_rebuild e x9_pc_first_ultra pass (HEAD falha 11/13/13/12 RENDER). ~~**Abertos:** (1) `Q=ultra KEEPSSR=1` x8_p5 não foi reconfirmado com a máquina livre; (2) mudar maxLights 16→12 compila ~7 programas em jogo.~~ **Fechados (2026-12-16):** (1) máquina livre: x8_p5 ultra KEEPSSR=1 3/3 com 0 RENDER; (2) maxLights não está nos Ajustes (só no preset): os 7 RENDER vinham de `applyGraphics({maxLights:12})` isolado, combinação impossível pelo jogador; a troca real Ultra→Alta (x9_pc_ultra_alta, novo) dá 0 RENDER durante e depois do overlay, pior quadro 9 ms (2/2).
- (2026-12-15) Pré-existentes resolvidos nesta rodada: variante da bolha x-ray compilada antes de aparecer (`sceneManager.variantReady`; a bolha pode demorar um instante na 1ª vez) e programa sem normais do SSR no ultra (warmObject kind 4 sem normais).

### Desvios a confirmar com o dono (contam como FEITO)
- 3.3a: `PCFShadowMap` em vez de `PCFSoftShadowMap` (no three r186 PCFSoft = PCF; engine/renderer.js:71-73,120) e névoa continua no pós-processo, não `FogExp2` por bioma (recompilaria todos os shaders). Sombra do sol 1024/2048/4096/4096 por preset (baixa = 1024 e sombras off; o documento pede 2048 padrão/4096 alto — média=2048, alta=4096 cumprem).
- 5.2a: telhado de duas águas a 45,5° (cumeeira 9,6 m) em vez de uma água a 45–50° para respeitar 9 m de altura.
- 5.1c: celas 3,6×3,5 m (documento 3×3 m); luz de tocha 1900 K (documento 2000 K) — diferenças pequenas.
- 1.5c: janela/porta aberta = ~10–14 kHz (dentro da faixa 6–18 kHz); oclusão só em 2D (pisos entre andares não contam).
- 6.1: recuo das janelas = metade da espessura da parede (~0,15 m em tijolo/concreto), não uma constante fixa.
- 8.2.3: ficam moradores parados nas casas da cidade fantasma (testes antigos exigem).
- 4.1b: crina do centauro (opcional) FEITA em 2026-12-15: mechas finas e irregulares da cintura humana até ~38% do dorso, cor = cabelo misturado 45% ao pelo, balança ao andar/correr (paint/centaur.js `maneStrands`; folha em out/x9_cent/cent_sheet_depois2.png). Junto: framing.js recalibrado (x5_pp_cal 0 violações; quadro do centauro 1,45×1,60 → 1,50×1,70).

---

## Adendo Visual (A1–A6)

### 1. Presets de rosto
| Item | Status | Evidência |
|---|---|---|
| A1.1 Deformação dos presets reduzida 65–75% | FEITO | tabelas de presets a ~30% do desvio: characters/catalog.js:696 (comentário), presets 'magro' :869, 'gordinho' :870, 'batata' :882, 'bruto' :884, 'cansado' :855, 'alongado_jovem' :876; `hw/fh` presos 0,93–1,07 (catalog.js:696-736); variação de sorteio 0,04→0,02 (:945,:992) |
| A1.2 Razão largura/altura do crânio 0,76–0,94 | FEITO | characters/paint/head.js:85-104 `SKULL_RATIO_MIN/MAX`, `skullGuard`, `headLevelsFinal` (fv ≥ 2; receitas fv1 legadas ficam sem a guarda — teste x5_pf_fv1) |
| A1.3 Orelhas/cabelo/pescoço seguem a maxila | FEITO | orelha na meia-largura real do nível: head.js:201-202; pescoço pela maxila: characters/rig.js:103; cabelo pela tabela de hairline do crânio: paint/hairV3.js:26-31,144 |
| A1.4 Sem emenda pescoço–ombros | FEITO | paint/body.js:322-339 `torsoOpenPath` (sem aresta no topo do tronco), `drawTorsoSkin` |

### 2. Bugs dos sprites 2.5D
| Item | Status | Evidência |
|---|---|---|
| A2.1 Olho sumindo no perfil esquerdo | FEITO | paint/toonFace.js:144-155 `profW` (clip não come o olho), :324, :345, :517; eixo estável `HC.axn/axs` head.js:161,352 |
| A2.2 Espelhar olho/íris/sobrancelha/cílios nos dois perfis | FEITO | toonFace.js:40,345 `sideSh/sL`, :517 `sR`; hair.js:257; teste x5_pf_eyes |
| A2.3 Glúteos pontudos → curva contínua | FEITO | paint/body.js:252-292,329 `smoothSeg`/`pelvisCurve` (G1, tangentes suaves); teste x5_pb_glute |
| A2.4 Anel de seleção fino/semitransparente + sombra de contato | FEITO | engine/entities/tokenView.js:37 (opacidade 0,22/0,55/0,85), :161 RingGeometry(0,455;0,48), :174 sombra de contato radial, :865-866; mods/tokenHover.js:8 |

### 3. Japão feudal: árvores e terreno
| Item | Status | Evidência |
|---|---|---|
| A3.1 Reusar gerador de árvores da vila/praça (sem cones/bolinhas) | FEITO | build/themeFeudal.js:29-42 (sakura/momiji/matsu/niwaki → primitive 'tree'), build/assetsJpFlora.js:290-309 `aliasTree` (mapas salvos), engine/nature.js:11,2599-2601 |
| A3.2 Paletas Sakura/Momiji/pinheiro orgânico, troncos retorcidos | FEITO | nature.js species 'sakura'/'momiji'/'matsu'; themeFeudal.js:551 outono troca sakura→momiji |
| A3.3 Remover meia-esfera verde | FEITO | themeFeudal.js:180 `raiseHill`, :342; `pack:hill-jp` vira montinho orgânico (assetsAsia.js:582-584) |
| A3.4 Remover fosso retangular branco | FEITO | themeFeudal.js:275 (fosso escavado orgânico, água 'path'); assetsJpTerrain.js `moat-bank` |
| A3.5 Muralha sobre base inclinada (ishigaki) | FEITO | assetsJpTerrain.js:4 `pack:ishigaki`; themeFeudal.js:275 |
| A3.6 Fosso/lago com água reflexiva real | FEITO | themeFeudal.js:275 (water 'river'/'path'); status J-A 7.1 (carpas, ponte sobre lago) |

### 4. Overhaul de grama, flores e vegetação
| Item | Status | Evidência |
|---|---|---|
| A4.1a Camada 1 rasteira 0,12–0,22 m densa | FEITO | build/floraArchetypes.js `ground()` + camada 'cover' (BUILD.cover: trevo, musgo de chão, folhas/pétalas); engine/floraRing.js (DENS.ground 18, ring.coverK); x6_groundcover 26/26. pontilhado escuro de perto corrigido em 2026-12-15 (nature.js, P1) |
| A4.1b Camada 2 média, tufos de 3–5 lâminas | FEITO | floraArchetypes.js:148-155 `tuft()` (5 lâminas; instância mostra 3–5, nature.js FLORA_MAIN `aVert2.w > floor(3+aRand.w*2.999)`) |
| A4.1c Camada 3 japonesa: susuki/pampas 0,75–1,25 m com pluma | FEITO | floraArchetypes.js:156-185 `tall()` variante 0, plume prateada/dourada :426 |
| A4.1d Camada 3 medieval: gramíneas altas, trigo, juncos e taboas junto a água/cercas/borda | FEITO | floraArchetypes.js:156-199 (variante 1 trigo; `reed()` junco/taboa), engine/floraRing.js:353-361 (peso por água/parede/borda) |
| A4.1e Camada 4: samambaias em roseta (6–8 frondes) | FEITO | floraArchetypes.js:200-220 `fern()` (7 frondes); floraRing sombra (F.shade) |
| A4.1f Camada 4: arbustos/urzes com flores/frutinhas, ervas, pedras com musgo | FEITO | floraArchetypes.js:221-257 `bush()` variantes lisa/bagas/flores; `weed`, `rock` (musgo no shader nature.js FLORA_COLOR part 5) |
| A4.1g Edge blending: paredes/casas, estradas, margens de rio | FEITO | floraRing.js:10,265-269,337,353,382-394 (F.wall/F.dW, `wallD`, `edgeW`, `gEdge`); grama junto à estrada só com peso exato (:309) |
| A4.1h Ruído em camadas, manchas, clareiras, sem grade uniforme | FEITO | floraArchetypes.js `fbm2`/`noise2`/`carpetAt` (importados em floraRing.js:12); floraRing.js:344-356 |
| A4.2a Painterly clumping / zonas cromáticas, sem confete | FEITO | floraArchetypes.js:417-464 (`zones`, FIELD_PALETTES mix/rosa/branco/amarelo/azul/vermelho/roxo), floraRing.js:444-470 (cor por zona com fusão) |
| A4.2b Arquétipo cálice: papoula, margarida, botão-de-ouro | FEITO | floraArchetypes.js:258-272, SPECIES :392-394 |
| A4.2c Arquétipo espiga: lavanda, tremoço, dedaleira | FEITO | floraArchetypes.js:273-289, SPECIES :395-397 |
| A4.2d Arquétipo moita: hortênsia | FEITO | floraArchetypes.js:290-306, SPECIES :398 |
| A4.2e Arquétipo japonês: higanbana, nanohana, íris, lótus | FEITO | floraArchetypes.js:307-352, SPECIES :399-402 (`wet`/`water` para íris/lótus) |
| A4.2f Arquétipo miúdas: dente-de-leão, flores silvestres | FEITO | floraArchetypes.js:353-385, SPECIES :403-404 (+ miosótis); floraRing.js:444-448 salpicado nas bordas |
| A4.2g Hastes curvas + folhas basais + cabeça desenhada (nada de discos) | FEITO | floraArchetypes.js `petal()` losango + `STEM`/folhas basais nos arquétipos :258-385 |
| A4.3a Gradiente vertical + AO na raiz + cor por ruído espacial | FEITO | engine/nature.js:468-480 FLORA_COLOR (root escuro → mid saturado por ruído `n2` → tip dourado) |
| A4.3b Translucidez solar (backlight) nas pontas/pétalas | FEITO | nature.js:505-512 (`bk = pow(max(dot(-Vd,L),0),3)`, emissivo quente) |
| A4.3c Ondas de vento rolando no mundo (2 ondas) com peso quadrático na altura | FEITO | nature.js:411-420 (`vttWaves(gBase.xz, wd,…)`, `gW.xz += bend*t*t*…`); `WAVE_GLSL`/vttGust (wind.js) |
| A4.3d Wind sheen na crista | FEITO | nature.js:513-515 `vSheen` |
| A4.3e Interação: `uTramplePositions[16]` | FEITO | nature.js:50,121,367,423-430 (grama e flora dobram para fora, com recuperação) |
| A4.3f Partículas: pólen dourado e sementes de dente-de-leão (medieval) | FEITO | mods/floraFx.js:1-50 (pólen/semente no emissor existente, ligadas ao vento) |
| A4.3g Partículas: pétalas de sakura e folhas de momiji (Japão) | FEITO | mods/nature.js:268,434,487-510 (emissor 'petal'/'leaf' por árvores, estação/vento); mapa feudal usa grass.fall |
| A4.4a ≤ ~10–14 draw calls para toda a flora | FEITO | engine/floraRing.js:1 e :531 (`drawCalls`), 13 InstancedMesh (LAYERS floraArchetypes.js:15); medido 13 (status/readme_V1) |
| A4.4b Máscaras: estradas, pisos internos, água profunda | FEITO | floraRing.js:262-269 (`F.cov`, `waterCoverAt`, `holeAtCPU`, paredes `ng`), :309 |
| A4.4c Opção rápida de densidade no menu (Médio/Alto/Ultra) | FEITO | controle próprio floraDensity (auto/baixa/média/alta/ultra) em ui/panels/settingsPanel.js, aplicado por engine/terrain.js `_floraSettings`/FLORA_LEVELS, independente do preset (renderer.js:8-11); x6_groundcover (P2) |
| A4.4d Fade-out por distância suave | FEITO | nature.js FLORA_MAIN (`vis *= 1 - smoothstep(fadeEnd*0.7, fadeEnd, gDist)`); `LAYER_FADE` floraArchetypes.js:18 |
| A4.4e Material único com `onBeforeCompile`, InstancedMesh | FEITO | nature.js:501-531 `makeFloraMaterial` (`vtt-flora-1`) |

### 5. Cyberpunk: bloom e janelas
| Item | Status | Evidência |
|---|---|---|
| A5.1 Bloom muito menor / threshold maior | FEITO | build/themeCity.js:671 (`bloomThreshold 2.0, bloomStrength 0.22`), engine/environment.js:293-300 (aplica por cena) |
| A5.2 Janelas 70% escuras + 30% acesas (branco frio/âmbar/ciano/magenta pontual) | FEITO | build/cyberTowers.js:50 (comentário/lógica 30%), themeCity.js:411, engine/entities/windowView.js:46-47 (paleta) |
| A5.3 Avenidas molhadas, faixas, calçadas | FEITO | themeCity.js (chão molhado/poças/faixas: 18 ocorrências), cyberBlocks.js, cyberAtmos.js |
| A5.4 Veículos | FEITO | server/mods/cyberTraffic.js, public/js/mods/cyberTraffic.js, cyberAtmos.js (carros ao longe) |
| A5.5 Favelas verticais densas | FEITO | build/cyberBlocks.js:144,304 (megaestrutura + colmeia de barracos), themeCity.js:548-568 |

### 6. Fim dos quarteirões vazios
| Item | Status | Evidência |
|---|---|---|
| A6.1 Vila: grade branca desligada fora de construção/combate | FEITO | mods/smartGrid.js:35-36 (`grid.baseOpacity`), build/medievalVillage.js:10,599 |
| A6.2 Riacho sinuoso com margens de pedra/terra + vegetação ribeirinha | FEITO | build/medievalVillage.js:86,107,152 (riacho serpenteando, 5,4 m), floraRing borda de água |
| A6.3 Casas próximas, ruas vivas, cercas, hortas, adereços | FEITO | medievalVillage.js (zoneamento, vielas), villageProps.js (sulcos, poças, bebedouro, carroças, lenha, varais) |
| A6.4 Cidade: pátios com vagas pintadas, carros | FEITO | build/streetFurniture.js:2,8,240 (road-paint, estacionamento ~60% super/shopping) |
| A6.5 Cidade: canteiros arborizados e floridos | FEITO | streetFurniture.js:9,13,196 (planter-rim, flores via anel de flora) |
| A6.6 Cidade: altura 2–12 andares | FEITO | build/city.js:84,122-123 (FLOOR_BAG 2–12) |
| A6.7 Cidade: faixas de pedestres e semáforos | FEITO | streetFurniture.js:7,98-141 (semáforos emissivos visuais + faixas em todo cruzamento) |

---

## FASE 1

### 1.1 Fichas
| Item | Status | Evidência |
|---|---|---|
| 1.1.1 Legibilidade (#1e222a / #f0ede6 / #e5c07b) em todas as fichas | FEITO | public/css/sheets.css:8-15; teste x5_s1_sheets (contraste ≥ 4,5:1 em 5 sistemas × 6 paletas) |
| 1.1.2 Editor de cores total (fundo, cards, texto, rótulos, HP/mana/stamina, bordas) | FEITO | ui/sheetTheme.js:28 `DEFAULT_COLORS` (9 cores), editor |
| 1.1.3 Presets (Pergaminho, Grimório, Obsidiana & Ouro, Cyberpunk Neon, Alto Contraste) | FEITO | sheetTheme.js:32-36 |
| 1.1.4 Restaurar Padrão + persistência | FEITO | sheetTheme.js:57,73,196 (localStorage, botão Restaurar) |
| 1.1.5 Mestre trava/libera ficha por jogador | FEITO | server/handlers.js:307,864-871,895 (`sheetLocked`), ui/sheet.js, ui/panels/actorsPanel.js |
| 1.1.6 Jogador não altera condições | FEITO | server/handlers.js:441,864 `playerEffectsOk`; rota 'classes.cond' (habilidades de classe) |

### 1.2 Sidebar, menu, camadas, tokens
| Item | Status | Evidência |
|---|---|---|
| 1.2.1 Sidebar sem travar (debounce + reset na troca de cena) | FEITO | app.js:271,633-660 (`toggleSidebar`, `_resetSidebarState`), teste x5_s2_sidebar |
| 1.2.2 Menu do botão direito só por clique; fecha fora/ESC | FEITO | ui/dom.js:177,190 (sem pointerenter; ESC); x5_opus_p1 |
| 1.2.3 Seletor de 3 camadas (Jogo / Áudio & Voz 3D / Cenário) | FEITO | mods/layers.js:10-77, engine/sceneManager.js:70-76 (LAYERS) |
| 1.2.4 Camada de Jogo: zonas de voz/acústica sem raycast | FEITO | sceneManager.js:70-76 (zonas ocultas e fora de pickables); creative.js respeita a camada |
| 1.2.5 Jogador só vê seus tokens | FEITO | mods/sheetv8.js:51-75 (aba "Meus tokens"); aba Tokens global só para mestre (app.js:593) |
| 1.2.6 Mestre vê só a cena atual, filtro "Todos os Tokens da Campanha" | FEITO | ui/panels/tokensPanel.js:18-21 |

### 1.3 Permissões
| Item | Status | Evidência |
|---|---|---|
| 1.3.1 Jogador não cria personagem 2D | FEITO | ui/charCreator.js:596 (menu só mestre); server/handlers.js:409-415; charimport.js:73, glbimport.js:88 |
| 1.3.2 Sem compra direta de equipamento na criação | FEITO | dnd/creatorTabs.js:370 |
| 1.3.3 Tecla 3 não possui NPC alheio | FEITO | app.js:348 (setCameraMode('follow') só em token controlável) |
| 1.3.4 Sem venda forçada (aceite do mestre/destinatário) | FEITO | server/mods/itemlib.js:164, shops.js:232,329, inventory.js:269; mods/sheetv8.js:39, invlink.js:98 |
| 1.3.5 Economia e inventário unificados | FEITO | server/mods/itemlib.js:110, shops.js:35,214,297 (carteira única via `invLink`); teste x5_s1_econ |

### 1.4 Binds
| Item | Status | Evidência |
|---|---|---|
| 1.4.1 Padrão: câmeras 1–4, classes Q E Z X C V, animal R, F/Espaço/Ctrl+Espaço/Shift | FEITO | engine/keys.js:26-60 (`DEFAULT_BINDS`); classes/ui.js:391-392; app.js:314 |
| 1.4.2 Rebind: recusa duplicados | FEITO | keys.js:193 `auditBinds`, :344 (validate/rebind) |
| 1.4.3 Rebind: recusa teclas fixas da mesa | FEITO | keys.js:110,178,190 (`FIXED`) |
| 1.4.4 Rebind: recusa atalhos do navegador (Ctrl+W/T/R, F5, F11, F12, Alt+Tab) | FEITO | keys.js:122-129 `BROWSER_RESERVED`; testes x5_s2_binds_node/x5_s2_keys |
| 1.4.5 Alerta obrigando a escolher outro | FEITO | keys.js:344 (validate/rebind devolve o motivo e não grava); painel de binds keys.js:448; app.js:1568 (push-to-talk também reservado); x5_s2_keys |

### 1.5 Áudio
| Item | Status | Evidência |
|---|---|---|
| 1.5.1 Um AudioContext estável + compressor master | FEITO | engine/audio.js:1067 (único `new AC`), :1071 `createDynamicsCompressor` (limitador) |
| 1.5.2 Captura com EC/NS/AGC, sem loop de retorno | FEITO | net/rtc.js:473 (EC/NS/AGC/mono); monitor "ouvir minha voz" off por padrão |
| 1.5.3 `disconnect()`/`resume()` corretos | FEITO | audio.js:1045-1096 `resumeNow` (statechange/visibilitychange), net/rtc.js:119,222-225 |
| 1.5.4 Cache de IR (reverb/caverna) | FEITO | audio.js:971,1447-1448 `_irCache` |
| 1.5.5 Música da cidade posicional (raio curto, 0 fora) | FEITO | places/clubMusic.js + engine/audio.js:1504-1509 (ref/max por fonte); teste x5_s3_musica |
| 1.5.6 Lowpass: dentro ~20 kHz / fora fechado 550–800 Hz / aberto 6–18 kHz com rampa | FEITO (desvio) | audio.js:7,111-125 `OCC_CURVE`/`occlusionCutoff`/`occlusionGain`; aberto ≈10–14 kHz; oclusão 2D |

### 1.6 Câmera, física e bugs de cena
| Item | Status | Evidência |
|---|---|---|
| 1.6.1 Câmera rodando até Alt+Tab (zerar estados) | FEITO | app.js:326-330,389 `resetInputState` (blur/visibility/pointercancel/lostpointercapture/troca de cena); vehicles/controls.js:110,148 |
| 1.6.2 3ª pessoa: pitch livre | FEITO | engine/cameras.js:22-23 (±1,5 rad), :393 (não atravessa o chão); actionMode.js:721 |
| 1.6.3 Cabeça segue o olhar até ~65° e o tronco gira junto | FEITO | mods/aim.js:24 `NECK_MAX`, :247,270 |
| 1.6.4 Examinar 3D centralizado por Box3 | FEITO | books/stage.js:55,149-150 |
| 1.6.5 Paredes/chãos sumindo (bounds, DoubleSide, z-fight, cutaway) | FEITO (ressalva) | engine/levels.js `_repairWalls`, esfera do lote com folga, `setShadowOnly`, andar do token seguido nunca cortado; polygonOffset no piso em engine/architecture.js `buildFloor` (staticLots.js assina o offset), propView.js 'plane' DoubleSide + offset, dungeonModular.js soleira; paredes Box fechado, vidro/cortina/telhado/forro já DoubleSide; x6_zfight passa. **Ressalva:** sintoma geral nunca reproduzido (sem GPU) (P3) |
| 1.6.6 Sentado arrastado: libera assento | FEITO | actions/movement.js:356,383; engine/interaction.js:455 |
| 1.6.7 Laser do elefante: TTL + remove + dispose | FEITO | vehicles/psychic.js:181-191 (TTL por relógio, pool devolvido em blur/remoção) |
| 1.6.8 Placas de loja dentro do prédio | FEITO | engine/generators.js:28 `SIGN_Y_WALL`; teste x5_opus_p1 (403 placas, pior 2,62 m) |
| 1.6.9 Bancos voltados para a rua/calçada | FEITO | build/city.js (storefront), establishments.js, generators.js; x5_opus_p1 (140 bancos, mutação reprova) |

---

## FASE 2

### 2.1 Combate, distância, stamina
| Item | Status | Evidência |
|---|---|---|
| 2.1.1 Distância antes dos dados ("Longe demais…") | FEITO | engine/combatRules.js:52 `rangeGate`; combat.js:304,336; app.js:1167; actionMode.js:300,352 |
| 2.1.2 Sem ataques infinitos do modo ação em combate | FEITO | server/handlers.js:1025 `combat.spend`; app.js:1149-1163 `combatSpend`; actionMode.js:901 |
| 2.1.3 Toggle do mestre do Modo de Ação Livre | FEITO | rules/panel.js:115-119; combatRules.js:114 `freeActionOn` |
| 2.1.4 Ação livre: rola acerto e dano automaticamente | FEITO | combatRules.js:123 `rollToHit`; actionMode.js:14; CA real de ficha oculta via servidor (P16, 2026-12-15) |
| 2.1.5 Condição "Caído" bloqueia como "Morto" | FEITO | server/mods/actions.js:89-97 `isDownTok` (distinto de morto) |
| 2.1.6 Stamina ligada a CON/Vigor | FEITO | mods/stamina.js:11 |
| 2.1.7 Correr drena; velocidade cai; exaustão 5 s ofegante | FEITO | stamina.js:28 (+ anim sincronizada characters/anims.js) |
| 2.1.8 Atacar escalando gasta stamina; solta em 0 | FEITO | stamina.js (25% por ataque); teste x5_a2_stamina |
| 2.1.9 Mestre: tokens têm / monstros não, toggles | FEITO | stamina.js (toggles 🫁) |
| 2.1.10 Flip (Pulo+Ctrl): congela, Acrobacia, flip ou queda −2 PV | FEITO | mods/moveFlip.js:1-26 (CD 12); server falls cause 'flip' |
| 2.1.11 Ataques de animais (R): coice/garra/mordida | FEITO | mods/animalAttack.js:17-20 (cavalo/burro/camelo coice, lobo mordida, urso, elefante); app.js:314,368 |
| 2.1.12 Conversa sentada: cabeça vira ao interlocutor | FEITO | actions/social.js:50,60 (quem escuta olha quem fala, ~0,25 s), characters/aimPose.js:15 (9 níveis −70°…+70°), chamado de mods/aim.js; x5_a2_talk (ramo GLB sem teste) |

### 2.2 Cadáveres
| Item | Status | Evidência |
|---|---|---|
| 2.2.1 Só ações coerentes (lootear/examinar/carregar/arrastar/decapitar-mutilar) | FEITO | mods/corpse.js:19; mods/corpseDrag.js:8; rota gore.corpse |
| 2.2.2 Carregar sem teste, velocidade pela Força | FEITO | mods/corpseDrag.js; teste x5_a2_carry |
| 2.2.3 Sem colisão rígida; veículo passa como lombada | FEITO | vehicles/manager.js:688,836-845 (`_corpseBump`) |

### 2.3 Veículos e bombeiros
| Item | Status | Evidência |
|---|---|---|
| 2.3.1 Carros não atravessam paredes; dano a estrutura e veículo | FEITO | vehicles/manager.js:794-799 (subpassos ≤0,25 m, dano a estrutura) |
| 2.3.2 Postes/cercas quebram e caem | FEITO | server/mods/destruction.js + mods/destruction.js + propView 'toppled'; teste x5_b1_veh |
| 2.3.3 Atropelamento com ragdoll + slider do mestre | FEITO | vehicles/manager.js:790 (`throwMul`), mods/vehicles.js; server/mods/gore.js, vehicles.js (`veh.runover`) |
| 2.3.4 Explosão: sair desvincula; dano só no raio no instante | FEITO | vehicles/doom.js:1; server/mods/destruction.js |
| 2.3.5 Subir/pular em carros (capô/teto/porta-malas) | FEITO | actions/movement.js:134-142 (`VEH_MANTLE`, sobe no degrau mais baixo alcançável), :207 plataforma móvel (anda junto); testes x5_a2_cars/carride |
| 2.3.6 Mangueira com mira livre TPS | FEITO | firewater/model.js, firewater/ui.js, server/mods/firewater.js; teste x5_b2_aim |
| 2.3.7 Jato derruba tokens e molha ambiente (poças/fachadas) | FEITO | firewater (`token.hosed`, jetKnock); x5_b2_hose |

### 2.4 Cenário, containers, água, terror
| Item | Status | Evidência |
|---|---|---|
| 2.4.1 Baús/caixões/sarcófagos ocos, tampa articulada, conteúdo 3D | FEITO | engine/entities/propView.js (pack:chest, baú legado), build/loot.js; server/mods/containers.js |
| 2.4.2 Seletor de conteúdo do mestre (ouro, ossos, cadáver, refém/vampiro, tesouro, armas, armadilha/mímico, vazio) | FEITO | server/mods/containers.js:2 `container.fill` (11 categorias); mods/containers.js |
| 2.4.3 Latas de lixo guardam itens; sacolas de lixo portáteis | FEITO | mods/containers.js; inventory/groundView.js (pack:sack); streetFurniture.js (lixeiras com sacola) |
| 2.4.4 Item no chão com modelo 3D real; pilha só ao acumular | FEITO | inventory/groundView.js:1 (V8 2.4b) |
| 2.4.5 Chave → porta (consome) | FEITO | mods/doorlocks.js (dropTargets), inventory/api.js |
| 2.4.6 Madeira → porta/janela: barricada no lado do jogador (consome) | FEITO | mods/doorlocks.js; engine/entities/windowView.js:_syncBar (tábuas por lado) |
| 2.4.7 Fusível → gerador | FEITO | mods/dropTargets.js (`power.fuse`; da mochila, mão ou solo — P15, 2026-12-15) |
| 2.4.8 Controle remoto do ar-condicionado (não consome) | FEITO | temperature/ui.js (dropTarget; mochila, mão ou solo — P15, 2026-12-15) |
| 2.4.9 Vaso quebra em cacos 3D, nunca some | FEITO | mods/leaks.js; server/mods/leaks.js; x5_c2_leaks |
| 2.4.10 Canos/tubulação visíveis de onde jorra | FEITO | mods/leaks.js (toco de cano persistente, jato da ponta) |
| 2.4.11 Conserto: jogador (ferramenta + perícia), mestre direto | FEITO | server/mods/leaks.js:2 (`leak.fix`), bathroom/ui.js |
| 2.4.12 Cozinhar não comestível → explosão cômica | FEITO | server/mods/items.js:500 (`settings.cooking`), items/cooking.js |
| 2.4.13 Lago com profundidade real (escavar, nadar, boiar, respingos) | FEITO | engine/terrain.js:1100 op 'carve'; server/mods/buoy.js; water/buoyModel.js; x5_c3_*; encolher/apagar devolve o terreno e fundo sem degraus (P13, 2026-12-15) |
| 2.4.14 Olho mágico (fisheye + reflexo + vinheta) | FEITO | engine/postfx.js:510-533,710 `setPeephole`; mods/peephole.js (pular/agachar travados, porta-objeto — P12, 2026-12-15) |
| 2.4.15 Batidas fortes (mestre e monstros): som grave + tremor + poeira | FEITO | server/mods/knock.js:1-30; mods/knock.js:28-43 |

---

## FASE 3

| Item | Status | Evidência |
|---|---|---|
| 3.1.1 Anel de cenário distante fundido com névoa | FEITO | engine/vistaRing.js (305 linhas; montanhas/colinas/floresta/skyline/nenhum, 1 draw), environment.vista 'auto' |
| 3.1.2 Skybox viva: nuvens em camadas movendo-se, sol/lua/estrelas | FEITO | engine/sky.js:57-59 (sunDir, moonDir, stars), 3 camadas de nuvem; teste x5_s_sky |
| 3.1.3 Painel 1 clique: hora, cobertura, cor, clima | FEITO | ui/panels/skyPanel.js:8-9 (HOUR_CHIPS Alvorada/Dia/Golden Hour/Crepúsculo/Noite; WEATHER_CHIPS) |
| 3.2.1 Painel único de névoa de guerra com sliders + números | FEITO | ui/panels/fowPanel.js:32-40 |
| 3.2.2 Cor, densidade, raio global e por token | FEITO | fowPanel.js (cor + presets, densidade, `globalRange`, alcance por token) |
| 3.2.3 3 estilos: tático / volumétrica / DoF | FEITO | fowPanel.js:12-14; x5_f_fow passa; borda por parede suave (P14, 2026-12-15) |
| 3.3.1 Direcional 35–45°, bias −0,0005, hemisfério #7da2cc/#4a3f35 | FEITO | engine/environment.js:28,45-46,109-112 |
| 3.3.2 PCFSoftShadowMap 2048/4096 | FEITO (desvio) | engine/renderer.js:71-73,120 (PCF; r186 removeu PCFSoft), shadowRes por preset :8-11 |
| 3.3.3 FogExp2 coerente com o bioma | FEITO (desvio) | névoa no pós-processo (engine/postfx.js), por cena/bioma; não é `THREE.FogExp2` (recompilaria shaders) |
| 3.3.4 castShadow/receiveShadow em estruturas/props | FEITO | engine/entities/*, windowView.js:128 (janelas propositalmente sem sombra, performance) |
| 3.3.5 Grade inteligente 0,05 / nítida sob cursor e token | FEITO | mods/smartGrid.js:35-36; terrain `uGridFocus`; x5_f_grid 17/17 |
| 3.3.6 Chão PBR: relevo, non-tiling, splatting orgânico, raízes/pedras | FEITO | engine/terrain.js (altura/normal/rugosidade, 2ª leitura rotacionada, height-blend), status 3.3c |
| 3.3.7 Dirt gradient 0,4 m nas paredes | FEITO | engine/buildingDirt.js:14 `DIRT_H = 0.4` |
| 3.3.8 Meio-fio elevado nas cidades modernas | FEITO | build/curbs.js:25, mods/curbs.js |
| 3.4.1 Sem esferas/cones/discos em árvores e flores | FEITO | engine/nature.js (tubo retorcido, copas assimétricas), floraArchetypes.js (losangos) |
| 3.4.2 Gramas em múltiplas camadas + brotando nas junções | FEITO | floraRing.js:337,353-391 (wall) |
| 3.4.3 Sub-bosque: arbustos, samambaias, ervas, musgos | FEITO | floraArchetypes.js:200-257; musgo de chão e trevo na camada 'cover' (P1) |
| 3.4.4 Hera subindo paredes | FEITO | engine/ivy.js:28, mods/ivy.js |
| 3.4.5 Campos de flores diversos e maiores | FEITO | floraArchetypes.js SPECIES (16 espécies), zonas cromáticas |
| 3.4.6 Árvores orgânicas padronizadas em todos os biomas (incl. Japão) | FEITO | engine/nature.js; themeFeudal.js:29; assetsJpFlora.js aliasTree (restos: themes.js:262-264,310 usam pack:sakura que é redirecionado por aliasTree) |

---

## FASE 4

| Item | Status | Evidência |
|---|---|---|
| 4.1.1 Sem cortes nos 8 ângulos (bounding box/canvas) | FEITO | characters/framing.js (quadro por receita/animação medido nas 8 direções); x5_pp_clip (1814–2012 cortes → 0) |
| 4.1.2 Centauro refeito (barril, 4 patas articuladas com cascos, cauda) | FEITO | characters/paint/centaur.js (7 seções, IK de 4 patas, cauda, 8 direções); x5_pb_cent 2272 quadros 0 erros |
| 4.1.3 Proporção ~5,5 cabeças | FEITO | characters/rig.js (proporções toon), paint/body.js; medido x5_pb_ratio (5,50 cabeças; fem 5,44; ombro/cintura 1,62) |
| 4.1.4 Rosto: olhos na linha central, brilho na íris, sobrancelhas, nariz sugerido, cabelos em camadas | FEITO | paint/toonFace.js, head.js, hair.js/hairV3.js |
| 4.1.5 Corpo: ombros/cintura/glúteos/seios curvos, V masculino × ampulheta | FEITO | paint/body.js (pelvisCurve, ratios ombro/cintura 1,62; fem 0,64) |
| 4.1.6 Mãos anatômicas (polegar) e botas em perspectiva | FEITO | paint/body.js:516 (polegar separado), :621 `footProj`; paint/clothes.js:860 (pé com perspectiva) |
| 4.1.7 Cel-shading 3 tons + contorno #181412 hierárquico + linha interna −40% | FEITO | characters/painter.js:644,662 (`OUTLINE_COL '#181412'`) |
| 4.1.8 Sombra elíptica de contato | FEITO | tokenView.js:174 (sombra radial sob o token em cena) + folhas/prévias (framing) |
| 4.1.9 Preservar 100% das animações | FEITO | testes x5_pp_*, x5_pb_gait; regressão V8 |
| 4.2.1 Vanguarda do Bastion 2,4 m: peitoral, ombreiras largas, mochila-reator, elmo com lentes vermelhas, pergaminhos | FEITO | characters/warFactions.js:28,76-91 (vg_plate/pauldrons/greaves/boots/helm/pack) |
| 4.2.2 Cobalto #1a3a7a + ouro envelhecido + juntas pretas + 5 Ordens | FEITO | warFactions.js:12-18 (azul_ouro, carmesim_latao, obsidiana_prata, verde_osso, amarelo_preto) |
| 4.2.3 Armas: rifle industrial, espada-serra, martelo energético, plasma, escudo torre | FEITO | characters/paint/war.js:17 (`espada_serra`,`martelo_energia`…), WAR_GUNS (`rifle_industrial`, `plasma_rifle`), gear.js:997,1018 (escudo torre na cor da Ordem) |
| 4.2.4 Enxame Quitinoso | FEITO | warFactions.js:31; build/warCreatures.js; characters/paint/horror.js (corpo 'inseto' + armação quitina); characters/horrorAnims.js; estátua 3D ok (P4) |
| 4.2.5 Legião do Sepulcro (verde-neon, monólitos flutuantes) | FEITO | warFactions.js:32; engine/assetStatuesWar.js:171 `war_monolith`; 2D = esqueleto de metal articulado (characters/paint/horror.js, armação) (P4) |
| 4.2.6 Horda da Sucata | FEITO | warFactions.js:8-9 (verde-musgo, aço enferrujado, parafusos, xadrez, escapes) |
| 4.2.7 Renegados do Abismo | FEITO | warFactions.js (bronze, chifres, runas, chamas arcanas) |
| 4.2.8 Variantes/estátuas 3D PBR no mapa | FEITO | engine/assetStatuesWar.js (6 estátuas), build/themeWar.js:209, warFactionsMap.js; x5_pw_statues |

---

## FASE 5

| Item | Status | Evidência |
|---|---|---|
| 5.1.1 Tetos altos reais com colisão em todas as masmorras | FEITO | build/dungeonShell.js (307 l., abóbadas sólidas, paredes `climb:false`), dungeonModular.js; teste x5_d1_escape 100% |
| 5.1.2 Puzzles mais profundos | FEITO | build/dungeonPuzzles.js (gates E/OU, requires, timerSec, iscas, dificuldade); x5_d1_chain 20/20 |
| 5.1.3 Construtor de puzzles do mestre | FEITO | public/js/mods/puzzleBuilder.js (220 l.) + server/mods/puzzleBuilder.js (378 l., rotas pb.* só mestre); x5_d1_builder 20/20 |
| 5.1.4 Corredores em abóbada com arcos; câmaras com pilares/capitéis; piso/canaletas/grelhas | FEITO | build/dungeonModular.js:3,51-55,241 |
| 5.1.5 Zona A: posto da guarda (escada, mesa, suporte, chaves, braseiro) | FEITO | dungeonModular.js:110,254-261 (Sala dos Guardas, molho de chaves) |
| 5.1.6 Zona B: galeria de celas (grades, palha, algemas, baldes) | FEITO | dungeonModular.js:51,60,281-307 |
| 5.1.7 Zona C: interrogatório/alquimia (potro, gaiola, estantes, bancada) | FEITO | dungeonModular.js:7,320-340 |
| 5.1.8 Zona D: cripta/poço, altar, sarcófagos interativos, raízes, pilares quebrados | FEITO | dungeonModular.js:8,55,346-350 |
| 5.1.9 Atmosfera: tochas, luz fria #1a2b3c, névoa, correntes, ratos, teias | FEITO | dungeonModular.js:10 (1900 K ≤2 luzes/sala), #1a2b3c; props dungeonProps.js |
| 5.2.1 Taverna 14×18×9, soco de pedra 3,2 m, enxaimel com balanço 0,4 m, porta dupla | FEITO (desvio) | build/tavern.js, tavernAssets.js; x5_d2_tavern (telhado 45,5° de 2 águas) |
| 5.2.2 Térreo: bar 5 m, back-bar com torneiras, lareira 2,5 m c/ caldeirão, mesas, escada/porta de serviço com cortina | FEITO | tavern.js:189 l., tavernAssets.js (torneira, caldeirão, queijo, cortina) |
| 5.2.3 Mezanino com balaustrada e 3–4 quartos numerados (1 com baú) | FEITO | tavern.js (balaustrada), status 5.2a (4 quartos, quarto 2 com baú) |
| 5.2.4 Lustres de roda de carroça, arandelas, escudos, troféus, tapeçarias, procurado, vassoura, alaúde | FEITO | tavernAssets.js (todos encontrados por grep) |
| 5.2.5 Torre redonda real (relevo, talude, seteiras, escada em caracol, ameias, bandeira, cone opcional) | FEITO | build/roundTower.js (346 l.), engine/levels.js:59-66 (hélice); x5_d2_tower, w4_torres_subida 34/34 |
| 5.2.6 Vendinhas cheias com toldo desbotado | FEITO | build/stallGoods3d.js (17 mercadorias 3D); v7w2c_stalls |
| 5.3.1 Vila: terreno ondulado, colina com capela/torre, riacho com ponte de pedra em arco | FEITO | build/medievalVillage.js:154,201-206 |
| 5.3.2 Praça 25×25 com poço coberto e 3–4 barracas | FEITO | medievalVillage.js (praça), villageProps.js |
| 5.3.3 Estrada sinuosa 4–5 m + vielas 2–3 m + zoneamento/periferia agrícola (moinho, estábulo) | FEITO | medievalVillage.js:163 |
| 5.3.4 3 arquétipos de casa (A camponês, B artesão, C ferreiro) | FEITO | build/villageHouses.js (212 l.) |
| 5.3.5 Vida/atmosfera (sulcos, poças, lampiões, varais, hera, Golden Hour 3200 K, céu #6e8bb5) | FEITO | villageProps.js, medievalVillage.js (#6e8bb5) |
| 5.3.6 Cidade: 3 níveis + avenidas/ruas/vielas/placas | FEITO | build/medievalCity.js:21-29 (porto/cidade baixa/alta/cidadela) |
| 5.3.7 Distrito 1: muralhas 10–12 m com talude, adarve, ameias, mata-cães, torres 16 m, barbacã/fosso/levadiça/portcullis | FEITO (ressalva) | build/cityAssets.js:2-3,47,118 (torres 16 m, mata-cães, ameias), medievalCity.js (adarve com 4 escadas por mapa, parapeito, grade levadiça `monGateGrade` doorType portcullis, 72/72; x8_p5_city: sobe, atravessa o gap, grade bloqueia/passa). **Ressalva:** 1 pé de escada tolerado por quantização do terreno (limite 0,6+q+0,01) (P5) |
| 5.3.8 Distrito 2: praça 40×50, salão arcado, torre do sino, chafariz/pelourinho, geminadas 3–4 andares com jettying | FEITO | medievalCity.js, cityBuildings.js (pelourinho, campanário, geminados; interior via rowInteriors.js novo) |
| 5.3.9 Distrito 3: cais, píeres, guindastes treadwheel, armazéns, barcos, ponte habitada | FEITO | build/cityPort.js (210 l.) |
| 5.3.10 Distrito 4: catedral cruz latina, torres gêmeas, rosácea, arcobotantes, gárgulas + mansões ashlar | FEITO (ressalva) | cityBuildings.js:255 (torres gêmeas, rosácea sobre a face da fachada), medievalCity.js (gárgula/arcobotante); catedral 72/72, mansões small =2 / medium ≥3 / large ≥4. **Ressalva:** catedral/rosácea conferidas em foto (out/x8p5_nav6); mansões large 22/24 com ≥ 4 (nunca < 3) (P5) |
| 5.3.11 Distrito 5: cidadela (muralha interna, fosso, menagem, pátio com quartéis/estábulos/alvos) | FEITO | genMedievalCity (build/medieval.js:557) chama `buildCastle` (medieval.js:581; :376-450: muralha interna, pátio, estábulo, campo de treino com alvos, torreão com quartel :306) + medievalCity.js:367 `monCitadel` (estandartes) |
| 5.3.12 Rio #1d2e28 c/ espuma, estandartes, varais, aves, casa em obra, braseiros, Diurno/Noturno #0f192b 2200 K | FEITO | medievalCity.js:396-408 (aves, braseiros 2200 K), 0f192b/1d2e28 presentes; casa em obra (andaimes) 72/72 mapas (P5) |

---

## FASE 6

| Item | Status | Evidência |
|---|---|---|
| 6.1.1 Platibanda, HVAC, dutos, caixa d'água, antena/claraboia no teto | FEITO | build/rooftops.js (184 l.) + rooftopKit.js; engine/generators.js:1114 |
| 6.1.2 Janelas recuadas e roughness 0,1; marquises | FEITO (desvio) | engine/materials.js:84; build/facades.js:27,56 (marquise) |
| 6.1.3 Camada PBR 1: Ground dirt 0,4 m nos 18 prédios | FEITO | engine/buildingDirt.js:14 |
| 6.1.4 Camada PBR 2: interiores falsos atrás das janelas altas | FEITO | engine/fakeInterior.js (253 l.; só prédios regenerados) |
| 6.1.5 Camada PBR 3: emissivos dedicados (letreiros, neons, vitrais, telas) | FEITO | build/glowKit.js |
| 6.1.6 Placas de nome/orientação nas esquinas e ruas | FEITO | build/streetFurniture.js:6,36 |
| 6.1.7 Postes, semáforos, hidrantes, lixeiras/sacolas interativas, bancos, pontos de ônibus, carros, canteiros | FEITO | streetFurniture.js:2-9,240 |
| 6.2.1 Hospital (4–6 andares em H/L, heliponto, ambulância, luz 5500 K, macas/cadeiras, bollards) | FEITO (ressalva) | build/hospital.js `hospitalPlanModern` (small L 4 andares, medium L 5, large H 6), heliponto/ambulância/5500 K/macas/bollard; build/city.js HOSP_MODERN_DIMS; generators.js `plan.shape`. **Ressalvas:** E7 feito em 2026-12-15; troca de andar no large: pior quadro mediana 57 ms vs 49 ms do antigo (p90 71 vs 73, máx. 75 vs 95); desenhos na vista aérea +18–50% (P17) |
| 6.2.2 Escola (tijolo, torre do relógio, bicicletário, bandeira, quadra) + ZERO armas | FEITO | build/school.js:9,56,276-284 (quadra de basquete externa + ginásio com `sch-hoop`), :434 `stripSchoolWeapons`, establishments.js:625; places/assetsSchool.js (torre do relógio); x5_ub_school_node (0 armas em 17 083 entidades) |
| 6.2.3 Biblioteca neoclássica | FEITO | places/assetsUB.js, build/ubDecor.js (lib-podium + lib-grand-stairs, 6 degraus); fonte frontal também na cidade (city.js extW 6) (P6, P8) |
| 6.2.4 Igreja (contrafortes, sineira, rosácea, vitrais, bancos, altar, jardim) | FEITO | build/church.js (`garden`); jardim lateral também no lote da cidade moderna (city.js `o.cityExtras`) (P8) |
| 6.2.5 Mercadinho | FEITO | build/facades.js:10 (corner-store, toldo listrado) |
| 6.2.6 Supermercado (pórtico, doca, carrinhos, estacionamento, gôndolas, placas ≤ 2,85 m dentro) | FEITO | places/superFloor.js, assetsSuper.js; placas dentro: x5_opus_p1 (limite 2,9). Estacionamento ~60% na cidade (streetFurniture.js); doca lateral também na cidade (city.js extW 3, `o.cityExtras`) (P8) |
| 6.2.7 Shopping (pele de vidro curva, ACM, cúpula, telões, palmeiras, fonte luminosa) | FEITO | build/establishments.js (palmeiras; fonte no food-court-big), engine/assetPack2.js (fountain: 25 lâmpadas HDR + luz "Luz da fonte"); x6_estab_gaps (P7) |
| 6.2.8 Loja 24h | FEITO | build/store24.js:3,74 (vidro iluminado, gôndolas, LED no forro); places/assetsUC.js:2 (placa 24H, geladeira iluminada, ATM) |
| 6.2.9 Açougue | FEITO | build/establishments.js:229-253 (T 'butcher-shop': piso de azulejo, ganchos `meat-hooks`, `butcher-block` (cepo), `butcher-scale`, `butcher-case`); places/assetsShops.js:54-96 |
| 6.2.10 Restaurante | FEITO | places/assetsDining.js, diningSet.js |
| 6.2.11 Sorveteria | FEITO | toldo ondulado/janela/guarda-sol/vitrine: places/assetsUC.js:156-184, ucDecor.js:100-115; escultura de casquinha gigante: build/facades.js:79-80 + places/assetsShops.js:257 `giant-cone-sign` (só nos lotes da cidade; a versão avulsa places/gen.js:578 não a coloca) |
| 6.2.12 Cafeteria | FEITO | places/assetsUC.js (espresso), gen.js |
| 6.2.13 Padaria | FEITO | places/assetsUC.js:242-264 (cestos de vime com pães/baguetes, luz 2700 K), places/ucDecor.js `decorBakery`/`bakeryChimneyAt`, foodTypes.js:13 |
| 6.2.14 Pizzaria (forno a lenha 1900 K) | FEITO | places/assetsUC.js, foodTypes.js (forno) |
| 6.2.15 Lanchonete (diner) | FEITO | places/foodTypes.js:23 (fastfood), places/ucDecor.js `decorDiner`, places/assetsUC.js (neon/menu) |
| 6.2.16 Boate (áudio abafado fora / alto dentro, globo, holofotes) | FEITO | places/assetsClub.js, clubMusic.js (450 Hz/−24 dB fora; 20 kHz dentro) |
| 6.2.17 Oficina mecânica (elevador, pneus, tambores, rolantes) | FEITO | build/garage.js:1-3,30-31,45-46,53-76 (`car-lift` com carro erguido 1,0 m, `tire-stack`, compressor, tambores, bancadas), garageAssets.js |
| 6.2.18 Garagem cyberpunk | FEITO | build/cyberGarage.js (`weather.wetGround` global), garageAssets.js; LED magenta corrigido em places/assetsUC.js uc-cy-beams; x6_cyber_tokyo, x6_wetground (P9) |

---

## FASE 7 — Japão

| Item | Status | Evidência |
|---|---|---|
| 7.0.1 Pagodes 3–5 andares com kawara curvo, pilares, braços, sōrin | FEITO | build/assetsPagoda.js |
| 7.0.2 Torre de Tóquio treliçada (2 decks, antena) | FEITO | build/assetsTokyoTower.js (treliça real, 2 mirantes, balizas) |
| 7.0.3 Vegetação (sakura, momiji, bambuzais, campos animados) | FEITO | build/assetsJpFlora.js; floraArchetypes.js (higanbana/nanohana); mods/nature.js |
| 7.1 Feudal primavera/outono (machiya, shoji âmbar, torii #c93b2b, tōrō, ponte, carpas, karesansui) | FEITO | build/themeFeudal.js:383, assetsAsia.js (c93b2b); mapa 'japan-feudal-outono' |
| 7.2 Onsen | FEITO | places/onsenMap.js, assetsOnsen.js (vapor, bica, shishi-odoshi, água leitosa); x5_jb_onsen |
| 7.3 Manhã com neblina (#cfd8e3, planos de profundidade, god rays) | FEITO | themeFeudal.js (cfd8e3), build/assetsGodRays.js |
| 7.4 Inverno (neve, poças de gelo 0,1, céu #7c8ea6, flocos) | FEITO | themeFeudal.js (7c8ea6), assetsSnow.js |
| 7.5 Tóquio contemporânea (arranha-céus, yokochō, fios, trem elevado, faixas, kanji, chōchin, jidōhanbaiki) | FEITO | build/tokyoAlleys.js:3,72-82 + `tokyoStreetSigns` (placas kanji+romaji), themeCity.js `tokyoStreet`; tokyoLandmarks.js; assetsTokyoBuildings.js; x6_cyber_tokyo (P10) |
| 7.6 Cyberpunk Neo-Metrópole (megaestruturas, passarelas, asfalto 0,08, hologramas, vapor, névoa) | FEITO | build/cyberTowers.js:384, cyberBlocks.js:144, cyberAtmos.js; themeCity.js:671 |

---

## FASE 8

| Item | Status | Evidência |
|---|---|---|
| 8.1.1 Basílica gótica em ruínas + bunkers, sacos de areia, trincheiras, arame, passarelas | FEITO | build/warFortress.js (309 l.), warGothicAssets.js (824 l.) |
| 8.1.2 Colunas, cavaleiros gigantes, crânios, vitrais estilhaçados, blindados, braseiros/holofotes, cinzas, crateras, névoa azul × fogo | FEITO | warFortress.js, warGothicAssets.js (todos por grep); x5_w_fortress |
| 8.2.1 Terror psicológico (corredores 2,2×3,5 m, enfermaria, porão alagado, espelhos, TV, velas, flicker) | FEITO (ressalva) | build/horrorPsycho.js, horrorProps2.js, mods/horrorPsycho.js; porta entreaberta (doorView.js `ajarOf`), espelho com sonda cubemap, porão enterrado; x8_p11_psycho_node/nav. **Ressalva:** recaptura automática do cubemap quando a sala dos espelhos volta à cena (2026-12-15); o reflexo fica velho ~2–6 s nesse intervalo (P11) |
| 8.2.2 Vila assombrada (lama, mansão/igreja, cemitério, lua #b8c9e6, janelas #3a7d7c que apagam, corvos, espantalhos, poço lacrado) | FEITO | build/horrorVillageV8.js:377 etc., horrorProps3.js, mods/horrorV8.js; x5_h2_horror |
| 8.2.3 Cidade fantasma estilo Pripyat (blocos, roda-gigante, carrossel, posto, #6e7b8b, carros, hera) | FEITO (desvio) | build/ghostCity.js (217 l.), horrorProps3.js |
| 8.2.4 Integração com olho mágico e batidas de terror | FEITO | horrorPsycho/horrorVillageV8 (1–3 portas com monstro atrás + dica oculta); mods/peephole.js, mods/knock.js |

---

## Regras gerais do cabeçalho (REGRAS OBRIGATÓRIAS)
| Item | Status | Evidência |
|---|---|---|
| R1 Preservação total das funções | DECISÃO/OK | regressão V8 70/85→triagem final 28/28 nos testes tocados; V5–V7 parcial (ver "Abertos") |
| R2 Sem "caixas": torres redondas, árvores orgânicas, baús ocos | FEITO | roundTower.js, nature.js, containers |
| R3 Anti-truncamento (1 fase por vez, "Continue") | DECISÃO | dono autorizou seguir sem parar ("só pare no limite de créditos"), status.md Fase 2 |
| R4 Meta 60 FPS: InstancedMesh, cache de texturas, luzes limitadas | FEITO (com ressalva) | floraRing (13 draws), instancing.js (opção 'instancing'), medições nos readmes; flora ~1 M triângulos (readme_V1) |
| R5 Compilar shaders na geração de mapa aceito; GLB opcional; batching desligado por padrão | DECISÃO | status.md 2026-12-10; ui/panels/settingsPanel.js:17 (staticLots "experimental") |
