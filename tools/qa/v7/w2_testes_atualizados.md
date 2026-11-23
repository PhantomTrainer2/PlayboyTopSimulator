# W2 — testes atualizados e rodada de testes (porta 3670)

Servidor de teste: porta 3670, um teste de navegador por vez (lock do run.mjs). Saídas em `tools/qa/out/w2/`.

## 1. Testes atualizados (o que mudou e prova)

| Teste | O que mudou | Resultado |
|---|---|---|
| `v7v4_look` | Becos agora contam também os fios fundidos em `pack:jp-set` (mergeTokyoProps, `tokyoAlleys.js`). Itens `[id, dx, y, dz, rotY, params]` são reconstituídos em posição mundial. `counts` separa `alleysLoose` / `alleysFused`. A intenção (há becos com fios/postes) não mudou. | **pass** (12 becos, todos fundidos) |
| `v7y3_tower` | Teto de 2 andares (`TOWER_MAX_FLOORS = 2`, decisão do dono). Critério: `floors === 2`; porta; `stairs >= floors-1`; baú >= 1 (prisão: 2 ocupantes no lugar, pois o depósito sai com 2 andares); `furnPer[L] >= 1` em todo andar (sem contar piso); `expN > 20 × floors` (contagem expandida: cada item de `pack:tower-decor` conta 1, como antes cada móvel era entidade). Altura do andar vem de `FLOOR_H`. Os 3 andares e o `> 60` isolado saíram. | **pass** |
| `v7face8_perf` | Linha de base agora vem de `tools/qa/fixtures/face_base/paint/` (cópia de `git show HEAD:` de toonFace.js e head.js), não mais do scratchpad da sessão (que estava vazio). **Baseline substituída**: não é o código "antes da V9" original, é o HEAD. O diff HEAD → working tree é pequeno (68+/16-). | **pass** (ratio 1.011, ops -0,4%) |

Prova (`out/w2/v7v4_look.json` e `out/w2/y3/`):
- v7v4_look: `"pass":true`, `counts: alleys 12, alleysLoose 0, alleysFused 12, wiresFused 44, jpSets 17`. Com o código antigo (fios só como entidade soltas) o contador daria 0 becos.
- v7y3_tower: `"pass":true`. vigia: expN 45, furn [9,5], chests 1; mago: expN 47, furn [10,5], chests 1; prisão: expN 42, furn [8,5], chests 0, npcs 2. A margem é pequena (42 a 47 contra 40 de limite).
- v7face8_perf: `"pass":true, "ratio":1.011, "baseMedianMs":9.4, "nowMedianMs":9.5`.

## 2. Resultados da bateria (`out/w2/RESUMO.txt`)

Contagem: 67 testes de navegador (66 `v8w2_*` + `v7z_traffic`) e 5 scripts Node. Todos saíram com exit 0, exceto `v8w2_C_village_node` (exit 1). Nenhum teste teve page error.

| Resultado | Qtd | Testes |
|---|---|---|
| pass | 37 | A2_resident, A_budget, A_station, B_count, C_drawbridge, C_market, C_towers, D2_audit, D2_draw, D4_seats, D5_circuit, D5_switch, D5_v5p_nofuse, D5_walker, D6_fall, D6_visual, D7_ents, D7_shot, E2_budget, E2_garage, E_engines, G10_fv3, G10b_blank, G10b_hair, G5_eggs, G6_props, G7_zoom, G_distinct, G_sheet, d1_hosp, f2_marks, f_atksheet, f_inkhitch, f_torchshot, war_maps, war_units, war_vehicles |
| sonda, sem critério (sem `pass` no topo) | 25 | B2_attr, B2_fall, B2_flowers, B2_progs, B2_tokyo, B_dbg, B_noleaf_perf, B_shot, C5_attr, C5_shadow, C5_sigdiff, C5_sunattr, C5_sunfreq, C5_target, D6_clubprobe, D6_fprobe, D6_probe, E2_diag_truck, E2_gen, E2_mech, E2_own, E2_prints, f_inkdiag, G6_dbg, G6_sheet |
| erro de script | 1 | B2_oldsave |
| FALHOU | 4 | C5_probe, G10_face, G10c_presets, v7z_traffic |

### Falhas, com causa

| Teste | Causa | Tipo |
|---|---|---|
| `v8w2_C5_probe` | `pass = towers > 0 && share >= 0.9`. Resultado: 26 de 30 torres alcançadas (share 0,867). Torres 0 a 4 chegam ao topo; as demais ficam de fora. Uma rodada só. | falha real (não rodei de novo) |
| `v8w2_G10_face` e `v8w2_G10c_presets` | `numOk` = false (parâmetros fora de [0,1] ou `hw`/`fh` fora de [0,8; 1,25]). Não identifiquei qual parâmetro: o teste só dá o booleano. Os demais checks (32 únicos, enumOk, fvAll) passam. | falha real, causa não isolada |
| `v8w2_B2_oldsave` | `waitForSelector('.join-form')` estourou 30 s: a tela de entrada não apareceu. Não investiguei se é mudança na tela de entrada ou no teste. | erro de script, causa não isolada |
| `v8w2_C_village_node` (horror-village, seed 2) | Fração de paredes fora do contato com o relevo = 0,0308 (passa abaixo de 0,02, conforme o teste). Vila comum OK. Uma rodada só. | falha real (não rodei de novo) |
| `v7z_traffic` | Rodada 1: C2_parede falhou (tail 8,58 m, teste exige < 0,6). Rodada 2: C2 passou (tail 0). C9_pior_quadro_ab falhou nas duas (pior quadro 252 e 241 ms; limite 100 ms). | C2 = **instável** (varia entre rodadas). C9 = **falha consistente** neste ambiente (SwiftShader com governor 25% de CPU; não verifiquei se o limite é apropriado aqui). |

### Sondas sem critério
As 25 sondas saíram com exit 0 e sem page error. Não têm `pass` no topo, então não contam como aprovadas nem reprovadas. O classify.mjs as marca como `sem-pass`.

### Node-only
- `v8w2_A_fly`, `v8w2_G6_hands`, `v8w2_f_glory_chains`, `v8w2_C_drawbridge_node`: exit 0.
- `v8w2_C_village_node`: exit 1 (ver tabela acima).

## 3. Pendências
- Não investiguei `numOk` (G10), `.join-form` (B2_oldsave) nem o limite de frame do C9 (v7z_traffic).
- C5_probe e C_village_node têm uma rodada só: não dá para afirmar se são falhas estáveis.
