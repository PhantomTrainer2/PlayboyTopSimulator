# V8 pacote B — Japão feudal e Tóquio (portas 3610-3619)

## O que mudou
- **Cerejeira (sakura, `assetsAsia.js`)**: tronco, galhos, copa e tapete de pétalas agora numa malha só (antes eram 3
  desenhos por árvore). Copa com degradê: tufos do miolo em rosa mais forte (`SAK_DEEP`). Mesmos parâmetros
  (`seed`, `kind`) e mesmas formas (jovem, velha, chorão).
- **Pinheiro japonês (matsu, novo em `assetsAsia.js`)**: tronco torto de casca avermelhada e copa em camadas de
  pads de agulhas, uma malha, colisor `markers`. Entra no sorteio de árvores da vila feudal (`themeFeudal.js`) no
  lugar de 10% do antigo bucket de pinheiro genérico (`pine`).
- **Campos de flores (`assetsAsia.js`, `FLOWER_KINDS`)**: duas espécies novas, lírio (`yuri`) e hortênsia
  (`hortensia`), somadas a cosmos, higanbana, lavanda, nanohana e ajisai. Mesma contagem e mesma malha por campo.
- **Conjunto fundido de Tóquio (`jp-set`, novo em `assetsAsia.js`)**: várias peças sem colisor de uma quadra (sacos
  de lixo e fios entre postes) numa entidade só; malhas fundidas por material e sombra. Desligável com
  `globalThis.__jpNoMerge` (A/B).
- **`mergeTokyoProps` (`tokyoAlleys.js`, chamado por `genTokyoV6` em `themeCity.js`)**: agrupa essas peças por célula
  de 40 m. Gatos (`cat-jp`) ficam de fora porque têm colisor de caixa (a fusão tiraria o bloqueio de passagem).
- **Gente nova em Tóquio (`tokyoAlleys.js`, `tokyoLife`)**: 2 duplas de estudantes (`role: 'student'`, reusa o
  uniforme já existente) na calçada e 1 idosa com sacola (`citizen`, `age: elder`).
- **Mapa feudal**: nenhum emissor novo (ver limitações).

## Testes e números
Linha de base = commit HEAD exportado para um servidor próprio (porta 3611). Versão nova = árvore de trabalho (3610).
Medição: `tests/v9p_base.mjs`, `Q=media`, medium, 120 quadros, vistas de cima (top) e de rua (street).
Ver também `tests/v7ub_attr.mjs` para atribuição de malhas visíveis por primitiva.

### Tóquio (japan-modern, medium)
| semente | entidades antes → depois | desenhos top antes → depois | desenhos rua antes → depois | programas (rua) |
|---|---|---|---|---|
| 4 | 3680 → 3659 | 373 → 383 (+2,7%) | 736 → 737 (+0,1%) | 221 → 221 |
| 5 | 3713 → 3697 | 341 → 333 (-2,3%) | 740 → 742 (+0,3%) | 218 → 230 (+12) |
| 6 | 3562 → 3540 | 368 → 375 (+1,9%) | 730 → 729 (-0,1%) | 228 → 226 |
| média | 10955 → 10896 (-0,5%) | 1082 → 1091 (**+0,8%**) | 2206 → 2208 (**+0,1%**) | 222 → 226 (média) |

Fusão (gerador, medium): 17 conjuntos / 45 peças (semente 4), 20 / 41 (semente 5), 15 / 44 (semente 6). Antes havia
44, 39 e 43 fios e 1–2 sacos de lixo por mapa, que viraram conjuntos.

### Japão feudal (japan-feudal, medium)
| semente | entidades antes → depois | desenhos top antes → depois | desenhos rua antes → depois | programas (rua) |
|---|---|---|---|---|
| 4 | 823 → 823 | 356 → 363 (+2,0%) | 449 → 454 (+1,1%) | 224 → 222 |
| 5 | 687 → 686 | 356 → 336 (-5,6%) | 410 → 394 (-3,9%) | 232 → 227 |
| 6 | 602 → 602 | 334 → 345 (+3,3%) | 384 → 392 (+2,1%) | 235 → 233 |
| média | 2112 → 2111 | 1046 → 1044 (**-0,2%**) | 1243 → 1240 (**-0,2%**) | |

Atribuição (feudal semente 6, malhas visíveis): top 343 → 345 (+2, +0,6%); rua 225 → 204 (-21, -9%). A diferença
de desenhos por semente vem do deslocamento do sorteio: matsu consome o gerador aleatório de forma diferente de
`tree()`, então o layout muda (tokens 88 → 91 na semente 6). Por isso a leitura certa é a média das três sementes.

Contagem sem renderizar (`tests/v8w2_B_count.mjs`): sakura 16/19/17 → 15/21/21; matsu 0 → 9/13/9.

### Limpeza do emissor de folhas (A/B)
Testei um emissor de folhas de bordo/ginkgo (efeito `leaves`, novo programa): semente 6 subiu para +18 programas e
+2 entidades. Troquei por `petals` com cor de outono e, mesmo assim, custava ~4 desenhos no top (+1,2%). Como o
emissor de pétalas já existia e o orçamento apertava, removi o emissor novo. Fica como limitação.

### Pior quadro e programas
- Pior quadro (worst) oscila muito entre execuções (25–340 ms) tanto na linha de base quanto na nova
  (ex.: Tóquio semente 6: 165 ms base e 338 ms nova; tóquio semente 4: 87 ms base e 259 ms nova). Não é um número
  confiável para o critério de hitch neste ambiente. Pior quadro <100 ms não é garantido nem na linha de base.
- Programas: média de Tóquio 222 → 226 (faixa das três sementes: 218–230 na linha de base e 221–230 na nova). Não
  consegui separar o efeito das mudanças de ruído de execução. Não criei material novo: as peças fundidas usam os
  materiais já existentes.

### Capturas (tools/qa/out/v8w2_B_shots/)
- `japan-feudal_medium_4_sakura.png`: cerejeira com degradê.
- `japan-feudal_medium_4_matsu.png`: pinheiro japonês ao lado de torii e lanterna.
- `japan-feudal_medium_4_field.png`: campo com lírio, hortênsia, cosmos, lavanda e ajisai em cores variadas.
- `japan-modern_medium_4_street.png`: rua com conjunto fundido de fios e postes; nada faltando na geometria.

### Testes novos
- `tests/v8w2_B_count.mjs`: contagem por mapa (entidades, NPCs, peças fundidas, espécies).
- `tests/v8w2_B_shot.mjs`: capturas para a conferência visual.
- `tests/v8w2_B_noleaf_perf.mjs`: cópia do `v9p_base` com o emissor de folhas desligado (A/B usado acima).
- `tests/v8w2_B_dbg.mjs`: inspeção de colisor e flags das peças candidatas à fusão.

## Limitações
- Gatos (`cat-jp`, 13–20 por mapa) não foram fundidos: colisor de caixa. Fundir sem perder o bloqueio exige decisão
  de jogo.
- Emissor de folhas de outono removido (ver acima). Pétalas já existiam (`petals`).
- Flores como cobertura de solo (marco de terreno) não feitas: a cobertura de grama com flores é uma configuração de
  cena inteira em `terrain.js`, sem API por região dentro dos meus arquivos.
- Idoso com cachorro: não feito (não há token/prop de cachorro).
- Izakaya com clientes e novos papéis de Tóquio além de estudantes/idosa: não feito (já existem salariman, turista,
  harajuku e entregador; ramen com clientes, pachinko e estação com trem que passa também já existiam).
- Desenhos de Tóquio dominados por paredes (204 no top), telhados (66) e veículos (~127 no top; geração de tráfego e
  quadras): fora do meu escopo.
- Mapas antigos: nenhuma mudança de formato de parâmetro; `sakura`, `bamboo`, `flower-field` e `cat-jp` antigos
  continuam válidos. Não testei abrir um mapa salvo antigo de fato.
- Matsu é uma malha por árvore (um desenho cada) e entra no sorteio de 10% das árvores da vila.

## Regressão (código final)
- `v6e_themes` (city, village, japan-feudal, japan-modern, cyberpunk; Q=alta): pass; 0 erros de console; japan-modern
  com 3814 entidades (antes do pacote: 3830 com a mesma semente), feudal 866 (igual).
- `v5p_validate`: pass.
- `smoke`: pass (706 entidades, sem erros).
- `v7t_city`: pass.
- `v5t_city`: pass.
- Não rodei `v7v2_count` inteiro (nove configurações); a contagem própria `v8w2_B_count` usa o mesmo gerador.
