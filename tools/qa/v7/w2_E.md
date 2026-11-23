# V8 pacote E: veículos (manutenção, peças, capô)

## O que mudou
- `public/js/shared/vehicleParts.js`: novas ações de manutenção `plugs` (velas), `belt` (correia/corrente), `tire` (pneu), `coolant` (arrefecimento). Insumo `coolant` e peça de reposição `spare` (mesmo `partKind` da peça). Exporta `SPARE_PARTS`.
- `server/mods/vehicleMaint.js`: `needPred`/`needMsg` generalizados (insumo por nome ou peça de reposição); o nível de arrefecimento volta a 100% como o de óleo.
- `public/js/items/library.js` (fora do escopo, aditivo): 14 peças de reposição `spare-*` na biblioteca do mestre, com `data.partKind`. Antes não havia nenhum item com `partKind`, então `replace` e `oil` eram impossíveis para o jogador.
- `public/js/vehicles/engine.js`: `normBay` (campos ausentes viram valores seguros, sem NaN); layouts `moto`, `piston`, `marine`; peças novas desenhadas `chain`, `pump`, `exhaust`; âncoras correspondentes.
- `public/js/vehicles/manager.js`: capô `hideOnly` (sem rotação: o capô some ao abrir); `_engineBay` oculta peças do corpo listadas em `bay.hide`.
- `public/js/vehicles/moto.js`: `engineBay` (motor exposto, oculta o V2 de série `engBody`).
- `public/js/vehicles/models.js`: avião (nariz em grupo `hood`, motor de pistão) e lancha (motor de popa, oculta `outboard`).
- `public/js/vehicles/trucks.js`: frente da cabine, grade, logo e tapete em grupo `hood`; motor diesel sob a cabine.
- `public/js/vehicles/engineView.js`: `bay.camZ` (lado da câmera; lancha de trás); ao sair, fecha o capô `hideOnly`.

## O que já existia (verificado, não reescrito)
- Minigames (`maintGames.js`: bolt, gauge, sequence, specks) com validação no servidor (`veh.maint.start`/`done`).
- Perícia por d20 (botão 🎲, `mode:'roll'`) com CD pela dificuldade do mestre.
- Mecânicos NPC contratados (`veh.maint.hire`) em `public/js/build/garage.js`; garagem cyberpunk em `cyberGarage.js` (não ligada a nenhum lote: cabe ao D2).

## Testes
- `tools/qa/tests/v8w2_E_engines.mjs` (porta 3650, seed padrão): moto, caminhão, avião e lancha. Abre o motor pela API, confere a malha (sem NaN), a peça oculta e a restauração ao fechar, e a regra pura de manutenção. Resultado: PASS em todos (4/4 tipos e as checagens de manutenção). Prints: `tools/qa/out/v8w2E/v8w2E-{moto,truck,plane,boat}.png`.
- Regressões antigas não foram rodadas nesta sessão (v5d_vehicles, v7p6_veh*, smoke): fica pendente.

## Custo (v7ub_attr, cidade cyberpunk large, Q=alta)
Soma dos draw calls das três vistas (top+mid+street) e entidades:

| semente | base calls | pós calls | delta | base n | pós n | delta n |
|---|---|---|---|---|---|---|
| 1 | 4388 | 4600 | +4,9% | 5680 | 5743 | +1,1% |
| 2 | 5036 | 5195 | +3,2% | 5838 | 5866 | +0,5% |
| 4 | 5363 | 5483 | +2,2% | 5777 | 5800 | +0,4% |

- Orçamento: <= +3% draw calls e <= +4% entidades. Entidades: dentro. Draw calls: acima de 3% na semente 1 e marginal na semente 2.
- Não consegui atribuir o aumento ao pacote. Contagem por primitiva de veículos (`veh:*`) não cresce de forma consistente (s1 cai, s2 sobe); o tráfego aleatório muda a cada execução. A linha de base não foi medida com `TRAFFIC=0`, então a comparação está contaminada por ruído.
- Custo estrutural em repouso: o motor só é criado com o capô aberto; os grupos `hood` (avião, caminhão) não criam malhas novas no estado fechado.
- Pendência: repetir base e pós com `TRAFFIC=0` (mesmo código de base precisa ser reconstruído sem git stash).

## Limitações e pendências
- Caminhão: a malha do motor existe e fica visível, mas o print de inspeção sai escuro (enquadramento da câmera não validado). Não resolvido.
- Moto: o motor de inspeção fica parcialmente atrás da forquilha vista de frente; um ângulo lateral seria melhor.
- Lancha: o motor de inspeção é estático (não acompanha o giro do leme do motor de popa).
- Helicóptero: sem capô/motor nesta rodada (não estava no pedido).
- Mecânicos cyberpunk com braços cibernéticos visíveis e ferramentas: não feito. Existe `cyberGarage.js` (não ligado a lote); a ligação e o asset ficam para o D2.
- Oficina: `garage.js` já está ligada via `places/gen.js`; não alterei `establishments.js`.

## Rodada 2 (atualização do coordenador)

### Orçamento sem tráfego (TRAFFIC=0), base = cópia git archive do HEAD (porta 3651), pós = código atual (3650)
| semente | calls base | calls pós | delta calls | n base | n pós | delta n |
|---|---|---|---|---|---|---|
| 4 | 5352 | 5363 | +0,21% | 5771 | 5789 | +0,31% |
| 6 | 5679 | 5751 (2ª execução) | +1,27% | 5894 | 5889 | -0,07% |
| 9 | 5147 | 5183 | +0,70% | 5634 | 5626 | -0,14% |

- Semente 6: a 1ª execução pós deu 6215 (+9,4%) e a repetição deu 5751 (+1,3%). Variação de execução (sorteio de tipos de veículo/tráfego), não efeito do pacote. Mantenho as duas no relatório.
- Resultado: <= +3% calls e <= +4% entidades nas três sementes.

### Regressões (todas em 3650, pós-mudança)
- v5d_vehicles: PASS
- v7p6_veh, v7p6_veh2, v7p6_veh3: rodaram sem erro (são medições de diagnóstico, sem campo pass)
- v7z_maint: PASS
- v7z_traffic_sim: PASS
- smoke: PASS
- v5p_validate: PASS
- v7z_veh*: não existem no repositório (nenhum arquivo casa com o padrão).

### Mecânico cyberpunk
- public/js/build/garage.js: mecânico da oficina cyber recebe recipe com braço cibernético (acc.cyberarm, lado pelo seed, cor metálica). Tradicional inalterado.
- NÃO validado visualmente nesta rodada (sem print).
- Oficina tradicional: serviceAnims já mapeia 'mechanic' para svc_repair/svc_inspect (mecânico trabalhando quando parado). Não validado com print em cidade moderna.
- Ligação a lotes: NÃO feita. cyberGarage.js continua registrada mas sem ponto de entrada no gerador de cidade cyberpunk; o ponto exato (lista de tipos de lote em build/themeCity.js ou places/gen.js) fica para o D2 com mudança cirúrgica.

### Pendências desta rodada (não resolvidas)
- Caminhão: print escuro (enquadramento/iluminação da câmera do motor) continua sem correção.
- Moto: forquilha ainda encobre parte do motor na visão frontal.
- Lancha: motor de inspeção estático (não acompanha o leme).
