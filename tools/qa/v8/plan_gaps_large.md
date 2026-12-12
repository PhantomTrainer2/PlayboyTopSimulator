# Plano dos 4 gaps grandes do V5: P17, P4, P5 e P11

Autor: arquiteto (Opus). Data: 2026-12-10. Base: tools/qa/v8/checklist_v5.md (P4, P5, P11, P17) e `CLAUDE V5 - UPDATE.txt` (4.2, 5.3, 6.2.1, 8.2.1).
Nada foi editado no repositório. As medições de P5 foram feitas numa cópia descartável fora do repositório.

## 0. Regras comuns aos quatro planos

- **Contrato do dono.** Preservar 100% do que existe. Nada de placeholders ou caixas. Nenhum shader compilado durante o jogo (aquecer na geração ou no carregamento). Nada alocado por quadro: `tick` e `segments` só recalculam em eventos, com vetores pré-alocados. Manter PCFShadowMap. Luzes só por `B.light` e pelo orçamento fixo.
- **Arquivos com edição alheia não commitada.** No início desta sessão havia mudanças de outra pessoa em engine/architecture.js, engine/entities/propView.js, build/establishments.js, engine/assetPack2.js, engine/floraRing.js, build/city.js e outros.
  - Releia as linhas antes de editar.
  - Edite com mudanças pontuais.
  - Não reverta nada que não seja seu.
  - As linhas citadas abaixo valem para a leitura de 2026-12-10 e podem ter andado alguns números.
- **Testes.**
  - **[Node]**: pode rodar a qualquer hora.
  - **[Nav]**: navegador. Só roda depois do ok do dono para as regressões (regra do V5), um por vez (trava `tools/qa/out/.browser.lock`) e dentro do teto de recursos. Comando: `cd tools/qa && node run.mjs http://localhost:<porta> tests/<t>.mjs out/<dir>`, com o servidor de testes no ar. Mudança em `server/` exige reiniciar o servidor.
  - Todo teste [Nav] que renderiza usa `settleWarm` (tests/warm_lib.mjs) e o hook PD (tests/x5_diag_progs_lib.mjs). O aceite é **0 programas compilados em RENDER** depois do aquecimento.
- **Linha de base.** Antes de mexer, rode os testes [Node] do plano e salve a saída em `tools/qa/out/x8_base_<plano>.json`. Os aceites comparam antes e depois.

## 1. Paralelismo e ordem sugerida

| Plano | Arquivos que mexe |
|---|---|
| P17 Hospital | engine/generators.js, engine/architecture.js (só o ramo `flat` de `buildRoof`), build/hospital.js, build/city.js (`EST_DIMS`), build/rooftops.js (passo opcional E7), testes v7w2f_hospital.mjs, w5_hospital_valida.mjs e novos x8_p17_* |
| P4 Facções 2D | horror/spec.js, characters/paint/horror.js, characters/painter.js, build/warCreatures.js, mods/horror.js (só paridade de corpo), novo teste x8_p4_factions.mjs |
| P5 Cidade monumental | build/medieval.js, build/medievalCity.js, build/medievalRelief.js, build/cityKit.js, build/cityPort.js (1 linha), build/castleAssets.js, engine/entities/propView.js (`stairSegments`). Na grade levadiça: build/cityAssets.js, build/doorTypes.js e **engine/entities/doorView.js** |
| P11 Terror psicológico | build/horrorPsycho.js, build/horrorProps2.js, **engine/entities/doorView.js**, server/handlers.js, public/js/app.js (1 item de menu). Só na opção B do espelho: engine/entities/miscViews.js e engine/levels.js |

**Conflito.** O único arquivo em comum é engine/entities/doorView.js, usado pela grade de P5 e pela porta entreaberta de P11. Por isso P11 é dono de doorView.js, e o passo 5.7 de P5 (grade) só começa depois que P11 terminar doorView.js. A outra saída é dar os dois passos de doorView ao mesmo implementador.

**Ordem.**
1. **Onda 1, em paralelo:** P11 inteiro, P5 passos 5.1 a 5.6 e P4.
2. **P17** espera as decisões do dono (seção 2.6). Não divide arquivos com ninguém, então pode entrar já na onda 1 se o dono decidir logo.
3. **Onda 2:** P5 passo 5.7 (grade levadiça).
4. **Fim:** regressões no navegador, uma de cada vez, só com o ok do dono.

Prioridade se faltar tempo: P5 e P11, que são medidos e de risco baixo. Depois P4. Por último P17, que é o maior e muda os layouts.

---

## 2. P17 Hospital (6.2.1): 4 a 6 andares em L ou H

### 2.1 Diagnóstico (fatos verificados)

- **Planta.** `hospitalPlan` (build/hospital.js:713-788) é retangular. As medidas são fixas em `bySize(o, [[30,24,2],[45,32,3],[60,40,4]])` (:715), com corredor central em z −1,5..1,5 (:719) e `ROW` em :685-692.
- **Cidade.** A cidade força o hospital pequeno: `it.size = kind === 'hospital' ? 'small'` (build/city.js:133), com `EST_DIMS.hospital = [[30,24],[45,32],[60,40]]` (:115). A quadra interna mede pelo menos 30 m, e `fitInBlock` exige D + 0,4 ≤ interno.
- **`buildFromPlan`** (engine/generators.js:801-1118) só monta retângulos:
  - as paredes externas são os 4 lados da caixa (`ext` em :843-846, emitidas em :870-873);
  - `interiorWalls` (:702-737) emite todo lado de cômodo que não esteja na linha da caixa, então num contorno côncavo transformaria as paredes externas da concavidade em paredes internas de 0,12 m;
  - as janelas só saem nos lados de `ext` (:939-954);
  - `insetOf` compara com a caixa (:1031-1035);
  - o telhado é um único `roof` de W+wallT × D+wallT (:1106-1110).
- **Pisos.** São por cômodo (:960-1012), então um pátio vazio não ganha piso.
- **Corredores abertos.** `fl.open` (pares de índices) já existe e vira `openEdges` (:874-875).
- **Telhado plano.** O ramo `flat` de `buildRoof` (engine/architecture.js:82-94) sempre põe beiral e platibanda nos 4 lados.
- **Referência pronta.** O contorno não retangular já existe em build/fromDrawing.js:333-356: lados externos por `sharedEdges` com `subtract` e `mergeIv` (:248-262), e paredes internas só nas fronteiras compartilhadas. Só que ele tem um andar só.
- **Núcleo de escada.** `stairCore` (generators.js:1218-1225) cria o hall x0..x0+hallW (3,75 m com 3 ou mais andares) na **profundidade inteira**. Isso cabe no L (perna à esquerda) e no H de pernas verticais, sem deslocar o núcleo.
- **Mobília.**
  - `doorSide` (hospital.js:89) supõe o corredor em z ±1,5; é usado em :142, :163, :242 e :317.
  - `sideWalls` e `FAR_SIDE` (:87, :91) já aceitam `left` e `right`.
- **Heliponto.** `HELI`, a decoração do heliponto e o `rooftop.avoid` usam `(hx+x1)/2, z0+D*0.25` (:737, :776-783, :786).
- **Pronto-socorro.** `zE = (er.z0 + z1)/2` (:735).
- **Testes.** v7w2f_hospital.mjs espera `EXPECT = {small:2, medium:3, large:4}`. w5_hospital_valida.mjs usa o mesmo mapa de andares.

### 2.2 Opções

- **A (recomendada).** Contorno não retangular opcional em `buildFromPlan`, ligado pelo campo `plan.shape`. Sem `plan.shape`, o caminho fica idêntico byte a byte. O hospital moderno usa L (pequeno e médio) e H (grande). O hospital medieval segue com a planta retangular antiga (2, 3 e 4 andares), sem mudança nenhuma.
- **B (rejeitada).** Compor várias alas retangulares com `buildFromPlan` separados. Dá paredes duplicadas nas juntas (z-fighting) e núcleos, elevadores, groupIds e LOD separados.
- **C (rejeitada).** Retângulo com "pátio falso" dentro: continua retangular por fora.
- **D (alternativa barata, só se o dono quiser menos risco).** Manter o retângulo e só subir os andares para 4, 5 e 6. Atende os andares, mas não o H/L. São cerca de 15 linhas em hospital.js mais os testes.

### 2.3 Medidas (coordenadas locais; z1 é a fachada da entrada)

Corredor: 3 m. hallW: 3,75. `hx = x0 + 3,75`.

| Tamanho | Forma | W × D | Andares | Faixas e alas | Vazio (pátio) | Retângulos de telhado (`shape.roofs`) |
|---|---|---|---|---|---|---|
| small (também na cidade) | L | 30 × 29,5 | 4 | Barra em hx..15: frente z 5,5..14,75, corredor 2,5..5,5, fundo −6,75..2,5. Perna: x −11,25..−1,75, z −14,75..−6,75 | x −1,75..15, z −14,75..−6,75 | R1 {x −15..−1,75; z −14,75..−6,75}, R2 {x −15..−1,75; z −6,75..14,75}, R3 {x −1,75..15; z −6,75..14,75} |
| medium | L | 45 × 38 | 5 | Barra em hx..22,5: frente 6,5..19, corredor 3,5..6,5, fundo −9..3,5. Perna: x −18,75..−6,75, z −19..−9 | x −6,75..22,5, z −19..−9 | R1 {−22,5..−6,75; −19..−9}, R2 {−22,5..−6,75; −9..19}, R3 {−6,75..22,5; −9..19} |
| large | H (pernas verticais) | 60 × 48 | 6 | Corredor principal x −26,25..18, z −1,5..1,5. Ala esquerda: colunas em x −26,25..−18, frente z 1,5..24 e fundo −24..−1,5. Travessa: fileiras em x −18..18, frente 1,5..12,5 e fundo −12,5..−1,5. Corredor direito x 18..21, z −24..24, aberto para o principal (`fl.open`). Ala direita: coluna x 21..30, z −24..24 | frente x −18..18, z 12,5..24; fundo x −18..18, z −24..−12,5 | LW1..3 {−30..−18; [−24..−12,5], [−12,5..12,5], [12,5..24]}, CB {−18..18; −12,5..12,5}, RW1..3 {18..30; mesmas 3 faixas} |

- **Telhados.** Conferi à mão que nenhum lado de telhado fica misto (meio externo, meio interno).
- **Áreas.**
  - small: cerca de 3,0 mil m², contra 1,44 mil hoje.
  - medium: cerca de 7,1 mil m², contra 4,3 mil.
  - large: cerca de 12,3 mil m², contra 9,6 mil.
  - Isso pesa no desempenho (seção 2.6).
- **Heliponto (centro `HP`).**
  - small: (6,5; 4).
  - medium: (7,75; 5).
  - large: (0; 0), sobre a travessa CB.
  - Em todos, o `avoid` de ±6,3 × ±3,6 cabe dentro de um único retângulo de telhado.
- **Entrada e pronto-socorro.**
  - L: a recepção é a 1ª sala da fileira da frente e o PS a última (encosta em x1), como hoje.
  - H: a recepção é a sala da coluna da frente da ala esquerda que encosta em z1. O PS é a sala da ala direita que encosta em z1 (todas encostam em x1 = 30).
  - Nos dois: `zE = (er.z0 + er.z1)/2` (no retângulo antigo, er.z1 = z1, então o valor é o mesmo).

### 2.4 Passos

**E0. hospital.js, listas de sala.**
- **`ROW` (:685-692).** Acrescente:
  - `wards`: frente `[['hosp-ward',1],['hosp-ward',1],['hosp-nurses',0.6]]`; fundo `[['hosp-room',1],['hosp-room',1],['hosp-pediatric',1],['restroom',0.45]]`.
  - `maternity`: frente `[['hosp-maternity',1],['hosp-nurses',0.6],['hosp-room',1]]`; fundo `[['hosp-pediatric',1],['hosp-room',1],['hosp-doctor',1],['restroom',0.45]]`.
  - `surgerySmall`: igual a `surgery`, mas com o fundo `[['hosp-doctor',1],['hosp-prep',0.6],['stockroom',0.8],['restroom',0.45]]`. Assim não se arrisca o banco de sangue em fileira de 9,25 m (não medi o mínimo dele).
- **Andares.**
  - 4: `[ground, icu, surgerySmall, top]`.
  - 5: `[ground, icu, surgery, wards, top]`.
  - 6: `[ground, icu, surgery, wards, maternity, top]`.
- **`LEG` (perna da L; também base das colunas da H), por tipo de andar:**

| Andar | Lista |
|---|---|
| ground | `[['hosp-doctor',1],['stockroom',0.8]]` |
| icu | `[['hosp-ward',1]]` |
| surgery e surgerySmall | `[['hosp-prep',0.6],['hosp-room',1]]` |
| wards | `[['hosp-room',1],['hosp-room',1]]` |
| maternity | `[['hosp-maternity',1]]` |
| top | `[['hosp-admin',1],['stockroom',0.8]]` |

- **Helper `col(list, xa, xb, za, zb)`.** É o `row` (:695-707) com x e z trocados: divide de za para zb, e o último item encosta em zb.
- **H, térreo (listas fixas):**

| Faixa | Lista |
|---|---|
| ala esquerda, frente (z 1,5..24) | `[['hosp-imaging',0.85],['pharmacy',1],['hosp-lobby',1.45]]` (a recepção encosta em z1) |
| ala esquerda, fundo (z −24..−1,5) | `[['hosp-morgue',0.7],['hosp-lab',1],['restroom',0.45]]` |
| travessa, frente | `[['hosp-doctor',1],['hosp-nurses',0.6],['hosp-room',1],['hosp-doctor',1]]` |
| travessa, fundo | `[['stockroom',0.8],['hosp-lab',1],['hosp-room',1],['restroom',0.45]]` |
| ala direita (z −24..24) | `[['stockroom',0.8],['hosp-room',1],['hosp-room',1],['hosp-nurses',0.6],['hosp-imaging',1],['hosp-er',1.3]]` (o PS encosta em z1 e em x1) |

- **H, demais andares:**
  - as colunas da ala esquerda usam `LEG[S]` repetido até 3 cômodos;
  - a travessa usa `S.front` e `S.back`;
  - a ala direita usa os 6 primeiros de `[...S.front, ...S.back]`.
- **`face` de cada retângulo:**
  - fileira da frente: `'back'`;
  - fileira de trás: `'front'`;
  - toda coluna (perna da L e alas da H): `'left'`, porque a porta dá para o hall ou para o corredor direito, à esquerda do cômodo.

**E1. hospital.js, `hospitalPlan` (:713-788).**
- Se `!modern`, rode o código atual sem nenhuma mudança.
- Se moderno, monte pela tabela 2.3:
  - `floors[L].rooms`, com o corredor principal `hosp-corridor` e, na H, o corredor direito também `hosp-corridor` com `fl.open = [[iMain, iRight]]`;
  - `extraDoors` da ambulância como hoje (`axis 'x'`, `c: x1`, em volta do centro do PS);
  - `plan.shape = { kind: 'L'|'H', roofs: [...], voids: [...] }`;
  - `entrance` e `ex/ez` do elevador sem mudança de fórmula (x0+1,25, z1−0,94; continua no hall);
  - `HELI = { x: HP.x, z: HP.z, r: 3.7, L: nf-1 }`.
- Em `decorate`:
  - troque `(hx+x1)/2` e `z0+D*0.25` por `HP.x` e `HP.z` (:776-783);
  - `zE` pela fórmula da 2.3;
  - a cruz, a rampa e os balizadores continuam relativos a `xe` (centro da recepção), que encosta na fachada z1 nas duas formas;
  - em cada pátio, ponha piso `floor` de concreto (espessura 0,05, `level 0`), 2 bancos e 2 árvores, usando os ids de banco e árvore que a cidade moderna já usa nos parques (build/city.js), com `lodKeep: true`.
- O `rooftop.avoid` (:786) recebe a caixa do heliponto **mais** cada vazio expandido em 1,0 m.

**E2. `doorSide` (hospital.js:89).**
- Primeira instrução: `if (r.face) return r.face;`. Depois vem a lógica antiga, sem mudança.
- Em generators.js:1042 (objeto `room` passado ao `Furnisher`), acrescente `face: r.face`. É aditivo: sem `face`, nada muda.

**E3. generators.js, contorno (só com `plan.shape`; sem ele, nenhuma linha executada muda).**
- Copie `subtract` e `mergeIv` de fromDrawing.js:248-262 como funções locais `ivSub` e `ivMerge`.
- **Paredes externas** (no lugar do laço de :870-873, só com shape):
  - para cada andar, pegue os lados de cada retângulo de `rects` (cômodos mais hall);
  - tire os trechos compartilhados (`sharedEdges(rects, 0.05)`);
  - una por linha e lado de fora, como em fromDrawing.js:340-352;
  - emita `B.wall(... { name: 'Parede externa', thickness: wallT, material: wallMat, ... })`;
  - guarde `extPieces[ri] = [{side, axis, c, lo, hi}]`.
- **Paredes internas (:891).** Pegue a saída de `interiorWalls` e tire de cada linha os trechos externos de mesmo eixo e c (|Δc| < 0,01).
- **Janelas (:939-954).** Com shape, o laço `for (const e of ext)` usa os lados externos do cômodo, vindos de `extPieces`. O `avoid` de `roomWindows` recebe os trechos daquele lado do cômodo que **não** são externos.
- **`insetOf` (:1031-1035).** Um lado é externo se existe trecho externo do cômodo nele.
- **Telhado (:1102-1111).** Um `B.prop('roof', ...)` por retângulo de `plan.shape.roofs`.
  - Um lado é externo se o ponto médio do lado, deslocado 0,1 m para fora, **não** cai em nenhum retângulo. Lado misto é erro de planta: `throw new Error('plan.shape: lado misto')`.
  - A caixa cresce wallT/2 só nos lados externos.
  - `params.sides = [back, front, left, right]` (booleanos).
- **Pegada.** O laço de `footprint` (:1112-1113) fica igual: todos os telhados recebem a pegada da caixa.

**E4. architecture.js, ramo flat de `buildRoof` (:82-94).**
- Se `p.sides` (array de 4) existir: o lado falso (interno) fica sem beiral e sem platibanda. A laje vai de `−(w/2 + ovL)` a `+(w/2 + ovR)` e o mesmo em z, para os vizinhos se encostarem na mesma altura sem sobrepor.
- Sem `p.sides`, o código fica idêntico. **O arquivo tem edição alheia não commitada:** edite só esse ramo.

**E5. city.js.**
- `EST_DIMS.hospital = [[30, 29.5], [45, 38], [60, 48]]` (:115). 29,5 + 0,4 ≤ 30 ainda cabe na menor quadra.
- Mantenha o hospital pequeno forçado (:133).
- O aviso de medida (perto de :849) deve continuar calado.

**E6. Testes de expectativa.**
- v7w2f_hospital.mjs: `EXPECT = {small:4, medium:5, large:6}`.
- w5_hospital_valida.mjs: modernos `{4,5,6}`, medievais `{2,3,4}`.

**E7 (opcional).** rooftops.js `upperWindows` (:149-166): use também as janelas dos lados côncavos, com a normal tirada de `extPieces` (exponha em `plan.shape.ext`). Sem isso, essas janelas só ficam sem o interior falso.

### 2.5 Aceite e testes

- **[Node] novo `tools/qa/tests/x8_p17_hosp_node.mjs`** (cabeçalho copiado de x5_ub_estab_node.mjs). Para small, medium e large, sementes 1 a 4, estilo moderno:
  - andares 4, 5 e 6;
  - a soma das paredes externas do andar 0 é igual ao perímetro da união (±0,1);
  - nenhuma parede interna é colinear e sobreposta a uma externa;
  - número de props `roof` igual a `shape.roofs.length`;
  - `HP` dentro de um retângulo de telhado com folga r + 0,5;
  - nenhum item de teto com centro dentro de um vazio;
  - todo cômodo alcançável (`validateMap` sem erros nos grupos do hospital).
  - No estilo medieval, o hash das entidades é idêntico ao da linha de base.
- **[Node] guarda dos 100%, `x8_p17_hash_node.mjs`.** Rode antes e depois.
  - Gere `generateMap` para todos os tipos de `MAP_TYPES`, tamanhos small e medium, sementes 1 e 2.
  - Grave o hash ordenado das entidades, como em x5_d3b_medcity_node.mjs.
  - Só podem mudar o tipo `hospital` e as cidades modernas (por causa dos novos `EST_DIMS`). A lista do que mudou entra no relatório.
- **[Node]** x5_ub_estab_node.mjs sem erros novos.
- **[Nav]** v7w2f_hospital, w5_hospital_valida, v7z_hosp_floors (andares e elevador; pior quadro < 100 ms), w5_hospital_salas e v8w2_d1_hosp.
  - Todos com 0 programas RENDER depois de `settleWarm`.
  - Capturas do L e do H vistos de cima e do pátio.

### 2.6 Riscos e decisões do dono

- **Layout de todas as cidades modernas.** A pegada do hospital muda (30 × 24 para 30 × 29,5), e com ela o empacotamento de toda cidade moderna, em todas as sementes. *Decisão do dono.*
- **Desempenho.**
  - O hospital da cidade passa de cerca de 1,4 para cerca de 3,0 mil m².
  - Andares do meio com detalhe reduzido (`detailFor`, :822-829).
  - O cityLod corta por andar ±1.
  - Medir draw calls e pior quadro.
  - *Decisão:* aceitar, ou deixar só o hospital da cidade retangular com 4 andares (opção D só no pequeno).
- **Limiar `building = floors >= 6` (generators.js:816).** O grande passa a ter exatamente 6 andares e entra nesse modo:
  - janelas de 1,8 m (em vez de 1,5) com espaçamento 4,5;
  - até 2 janelas por lado de cômodo (:941);
  - escada de concreto (em vez de madeira, :820);
  - luz no 1º cômodo mesmo sem mobília (:1051).
  - Para um hospital isso é coerente, e é a recomendação. Se o dono quiser o visual de hoje, fixe `plan.window = { width: 1.5, spacing: 4 }` no plano do grande.
- **Detalhe dos andares do meio (`detailFor`, generators.js:822-829).**
  - Com 4 a 6 andares, só o térreo e o último ficam `full`; os do meio ficam `light`.
  - Os mobiliadores do hospital não olham `detail` (hospital.js não usa o campo), então os móveis continuam. O que some nos andares do meio é o ar-condicionado split (`acForRoom`, generators.js:1056).
  - Hoje o pequeno (2 andares) e o médio (3) têm o split em todos os andares. *Decisão do dono:* aceitar, ou ligar `plan.detail = 'full'` no hospital com uma linha opcional em `detailFor` (`if (plan.detail) return plan.detail;`, logo depois de `o.detail`), pagando em desempenho.
- **Elevador.** Continua decorativo. O funcional (padrão mods/mallElevator.js) fica para outra tarefa.
- **Não verificado.**
  - O encaixe das mobílias `hosp-*` em fileiras de 9,25 m e em colunas de 8 m: conferir nas capturas.
  - Se o cityLod agrupa bem vários `roof` com a mesma pegada.

---

## 3. P4 Facções 2D (4.2): corpo de inseto de quitina e autômato esquelético

### 3.1 Diagnóstico

- **Presets.** As facções usam a base de monstro humanoide. Em `FACTION_CREATURE_PRESETS` (build/warCreatures.js:38-...):
  - `enx_zangao` = `rastejante`, com `idle 'rastejar'` explícito;
  - `enx_guerreiro` e `enx_alado` = `curvado`;
  - `enx_carapaca` = `gigante`;
  - `sep_*` = `curvado` ou `gigante`, com material `metal`, `ribs` e `core`.
- **O que já existe.**
  - `dorsalPlates`, `bellyPlates`, `bladeArm` e `chestCore` (characters/paint/horror.js, perto de :322, :335-336 e :359-364).
  - O brilho de recorte da quitina e do metal (:296-297).
- **Enquadramento.** framing.js devolve OLD_SPEC para qualquer receita de terror (:231 e :256). A meia-largura útil é cerca de 0,47 unidade de corpo. A aranha cabe nisso (patas ±0,44, abdômen até −0,48; `hx.bb` em :301).
- **Pintor e ganchos.** O pintor (characters/painter.js) desenha:
  - braços em camadas: `paintInto(... () => drawArm(S, A, fd))` (:315);
  - pernas: `drawLeg(S, Lg)` (:324), puladas com `hx.noLegs` (:321);
  - pescoço e tronco: `drawNeck` e `drawTorsoSkin` (:346 e :349);
  - braços extras do terror: `hx.api.drawArm` (horror.js:326).
  - As juntas vêm do rig, então qualquer desenho que siga as juntas herda todas as animações e a mesma caixa.
- **Referência de corpo não humanoide.** `spiderGeom` e `spider` (horror.js:635-690): patas com fase `hx.ph`/`hx.mv` e ordem de profundidade por `pr(P0).d`.
- **Teste de recorte de referência.** tools/qa/tests/x5_pb_cent.mjs (centauro: todas as animações × 8 direções, contando pixels opacos nas bordas).

### 3.2 Opções

- **A (recomendada).**
  - Corpo novo `inseto`: 4 patas de quitina mais abdômen segmentado, com o tórax humanoide em cima, como um mantis-centauro. Serve ao Zangão.
  - Para os bípedes, sobreposições de "armação" (`frame: 'quitina' | 'metal'`) por ganchos no pintor. Os pontos de junta são os mesmos, então todas as animações continuam; a caixa é a mesma, então não há recorte novo.
- **B.** Rig próprio como o do centauro. Custo alto e risco de perder paridade de animação. Fica para depois.
- **C.** Só textura e placas, que é o estado atual. Rejeitada: não atende o pedido.

### 3.3 Passos

**4.1 horror/spec.js.**
- `BODIES` (:18-21): acrescente `['inseto', 'Inseto de quitina (4 patas + tórax)']`. Use o mesmo padrão de ícone das outras entradas.
- `BODY_DEF` (:23-31): `inseto: { muscle: 0.2, weight: 0, shoulders: 0.42, legs: 0.5, height: 1.6, noLegs: true, idle: 'aranha', walk: 'aranha', run: 'aranha' }`. Com isso, :135-137 já mapeiam para espasmos, quebrado e frenético.
- Nas linhas :68, :70, :71, :222, :237, :265, :276 e :277, onde houver teste de `'aranha'`, acrescente `|| ... === 'inseto'` (som, CR, deslocamento, escalada).
- `normalizeDesign`, junto de `plates/blades/core/ribs`: aceite `frame` ∈ `{null, 'quitina', 'metal'}`.
- `designToRecipe` (:187): copie `frame` para `r.horror.frame`.

**4.2 mods/horror.js.** Em :161, :172 e :283, trate `body === 'inseto'` como `'aranha'` (raio do colisor, espaçamento, passada).

**4.3 characters/painter.js (ganchos; sem `frame`, o comportamento fica idêntico).**
- :315: `() => (hx?.frameArm ? hx.frameArm(A) : drawArm(S, A, fd))`. `hx` já existe em :304.
- :324: `() => (hx?.frameLeg ? hx.frameLeg(Lg) : drawLeg(S, Lg))`.
- :346: `hx?.frameNeck ? hx.frameNeck() : drawNeck(S)`.
- :349: `hx?.frameTorso ? hx.frameTorso() : drawTorsoSkin(S)`.
- Com `hx?.frameLeg`, pule :354 (`blendLegsIntoPelvis`) e o bloco que repinta coxa e joelho da frente (a partir de :366).

**4.4 characters/paint/horror.js.**
- **`horrorPrep` (:262-313).**
  - Com `h.body === 'inseto'`, empurre para `hx.bb` os mesmos pontos da aranha (:301).
  - Com `h.frame === 'metal'`, ligue `hx.frameArm`, `frameLeg`, `frameNeck` e `frameTorso` às funções novas `metalArm`, `metalLeg`, `metalNeck` e `metalTorso`.
  - Com `h.frame === 'quitina'`, ligue só `hx.frameArm = chitinArm` e `hx.frameLeg = chitinLeg`. O tronco continua com a pele, as placas e o brilho atuais.
- **`paintPhase` (:315-356).**
  - `'behind'`: `if (h.body === 'inseto') insect(S, hx, 'behind')`.
  - `'front'`: `insect(S, hx, 'front')`.
  - Os braços extras (:326) usam `hx.frameArm ?? hx.api.drawArm`.
- **`insectGeom` e `insect`.** Copie `spiderGeom` e `spider` (:635-690) e mude:
  - tórax (ceph) com `rz` 0,12;
  - abdômen em 3 segmentos atrás, centros em `P0 + R·[0, 0.03 + 0.01·sin(ph·2π·2 + k), −0.17 − 0.11·k]` e raios `(0.13 − 0.02k, 0.10 − 0.015k, 0.10 − 0.015k)`, k = 0..2; o último termina em −0,46, dentro da caixa da aranha;
  - 4 patas, `ANG = [0.75, −0.7]` por lado, pé em `[dir·0.40, 0, dir·0.30 + fz − 0.05]`, joelho alto como na aranha, espora triangular no joelho e garra de 2 pontas no pé;
  - placas dorsais em arco em cada segmento e uma costura de brilho (traço `rgba(glow, 0.8)`, largura `S.px·1.5`, só com `S.detail > 0`; glow = `S.r.feat?.glow || '#9aff6a'`);
  - mesma ordem de profundidade da aranha.
- **`metalArm(A)`, `metalLeg(Lg)`, `metalTorso()` e `metalNeck()`.** Use só `tube3`, `fillShaded`, `ellipsoid`, `S.pr` e as cores já usadas no arquivo.
  - Braço e perna: osso duplo (2 tubos de 0,012 lado a lado) do ombro ao cotovelo e do cotovelo ao punho, com pistão fino no meio do segmento de cima. Esferas de junta de 0,022, com anel neon no cotovelo e no joelho (glow do preset, padrão `#39ff14`). Pé em chapa de cunha do tornozelo ao `toe`, com espora no calcanhar.
  - Tronco: coluna de 5 vértebras do quadril ao pescoço (pelos níveis de `J`), 4 costelas por lado em arco de metal escuro `#1b1d22`, placa de pelve e travessa de ombro. O núcleo verde continua vindo de `chestCore` na fase `'torso'`.
  - Pescoço: 2 blocos.
- **`chitinArm` e `chitinLeg`.**
  - Segmentos em placa afunilada com borda escura e costura de brilho na junta.
  - Antebraço serrilhado.
  - Perna com metatarso alongado (do tornozelo ao `ball`) e 3 garras no `toe`.
  - As lâminas continuam vindo de `held` e `bladeArm`.
- **Regra de enquadramento.** Nenhum desenho sai da caixa das juntas mais a largura que `pixBox` já usa hoje para braço e perna. Assim o OLD_SPEC continua valendo e framing.js não muda.

**4.5 warCreatures.js, presets (:38-...).**
- `enx_zangao`: `body: 'inseto'`, `height: 1.6`. Tire `idle/walk/run` explícitos, para valerem os do corpo.
- `enx_guerreiro`, `enx_carapaca` e `enx_alado`: `frame: 'quitina'`.
- `sep_automato`, `sep_ceifador` e `sep_colosso`: `frame: 'metal'`.
- O resto fica como está: skins, glows, `core`, `ribs`, `blades`.

### 3.4 Aceite e testes

- **[Nav] novo `tools/qa/tests/x8_p4_factions.mjs`.** Copie x5_pb_cent.mjs inteiro.
  - Troque a receita por `const WC = await import('/js/build/warCreatures.js'); let rec = WC.warCreatureRecipe(WC.warCreaturePreset(id).design);` (`warCreaturePreset` está em warCreatures.js:33). Passe por `C.normalize(rec)` se x5_pp_mons.mjs fizer isso.
  - Laço: ids `enx_zangao`, `enx_guerreiro`, `enx_carapaca`, `enx_alado`, `sep_automato`, `sep_ceifador`, `sep_colosso` × todas as `ANIM_NAMES` × 8 direções × `FRAMES_PER=2`.
  - Passa com `nErr === 0` e `clipAnims === 0`.
  - Grava uma folha PNG por preset (8 direções em idle, walk, attack e die) para o Opus revisar.
- **[Nav]** x5_pp_mons.mjs, x5_pp_monster.mjs, w4_war_creatures.mjs, v8w2_war_units.mjs e os x5_pw_* continuam passando.
- **[Nav] Identidade.** O monstro `aranha` e todo corpo sem `frame` ficam idênticos. Compare o hash do canvas (`renderFrame` de 3 receitas sem `frame`, em 8 direções) antes e depois.
- **[Nav]** Token da facção em cena: 0 programas RENDER ao trocar de animação.

### 3.5 Riscos e decisões

- **Visual.** Ver na folha de imagens se o inseto lê como inseto e se o autômato lê como esqueleto de metal. Ajustar raios e ângulos é ajuste, não arquitetura.
- **Recorte.** Se a lâmina recortar no ataque, use o fallback: `frameSpec`/`idleSpec` de framing.js com `animExtent` para os corpos novos, como o centauro (:193-198).
- **Não verificado.** O custo de desenho por quadro do esqueleto, que tem mais primitivas. O teste mede `ms`; o alvo é não passar de 1,5× o centauro.

---

## 4. P5 Cidade medieval monumental (5.3)

### 4.1 Diagnóstico (medido numa cópia descartável, 2026-12-10)

- **Casa em obra: nunca aparece.** 0 em 24 mapas (sementes 1 a 8, 3 tamanhos, relevo hills).
  - `findSlot` (build/medievalCity.js:331-342) só é chamado no fim (`monDetails`, :388), com a cidade já cheia.
  - As rejeições são trecho de rua curto (`l < W + 2`), rua, lote ocupado e declive: os poucos lotes livres têm declive ≥ 2,8, contra tolerância 1,2.
  - Afrouxar no fim não resolve: com tol 3,5 e 1500 tentativas, achou em só 5 de 9 mapas.
  - **Reservando o lote antes de `monRows`** (build/medieval.js:912), com RNG próprio `makeRng(seed+'-obra')` e `findSlot(..., 9.5, 8.5, {tol: 2.6, tries: 800})`, **achou em 72 de 72** (plain, soft e hills × 3 tamanhos × 8 sementes).
- **Mansões.** O alvo de `nM = [2,3,4]` (:285) quase nunca é atingido:
  - small: 0 em quase todas;
  - medium: de 0 a 3;
  - large: 2.
- **Complemento determinístico de mansões, medido.** Grade de ângulos e distâncias, W 11, D 9,5, jardim 5,5, declive ≤ 3,2: chega a small 2 (100%), medium 3 (100%) e large 4 (71 de 72; uma deu 3). O small é limitado pelo terraço (rejeições por rua e por lote ocupado).
- **Catedral faltando, e com ela a rosácea e as torres gêmeas.** A busca só aceita `sl <= 2.4` (:238). Presença:
  - soft/medium: 5 de 8;
  - hills/medium: 4 de 8;
  - hills/small: 7 de 8;
  - demais combinações: 8 de 8.
- **Medição conjunta (as 4 mudanças de P5 juntas, na ordem real de geração).** Escadas reservadas antes de `monUpper`, depois a catedral com fallback, as mansões com complemento e a obra antes de `monRows`. Cópia descartável, sementes 1 a 8 × 3 tamanhos × plain/soft/hills (72 mapas):
  - obra reservada: 72/72, sem precisar do 2º `findSlot`;
  - catedral: 72/72 (o fallback entrou em 8 mapas: soft/medium 3, hills/small 1, hills/medium 4);
  - mansões: small 2 em 24/24; medium 3 em 23/24 (uma com 2); large 4 em 23/24 (uma com 3);
  - escadas do adarve: 4/4 em 72/72, sem rua e sem sobreposição (detalhes no passo 5.6).
  - A medição reservou as áreas em `used` com `padFor`, mas não emitiu as entidades novas. O teste [Node] do aceite confirma com as entidades.
- **Rosácea e torres no código.** O vitral emissivo `GLOW` e as torres gêmeas estão em build/cityBuildings.js:247-320. Ainda não foram conferidos em imagem.
- **Adarve.**
  - A laje da ameia (castleAssets.js:86, 0,18 m, base em y = WH) já é superfície para pousar.
  - Não há acesso: nenhuma escada sobe.
  - A ameia não tem colisão (`collider: 'none'`, sem `segments`): quem está em cima cai pela borda.
- **`localRect` (build/cityKit.js:49-57).** Usa `bottom`/`top` absolutos e ignora o y da peça. Os segmentos de `city-tower`, `city-barbican` e `city-tradehall` ficam de 0 a 16 m **no mundo**, mesmo com a peça num platô.
  - Quem anda no adarve (y ≈ base + 11,2) atravessaria uma torre cuja base passe de cerca de 4,8 m.
  - A torre, a barbacã e o mercado coberto passam alturas locais (base 0). A exceção é a ponte do porto (build/cityPort.js:201): ela fica em y = `PORT.PL − 0,4` = 0,5 (medievalCity.js:207; ABS_PRIMS só impede o relevo de mexer nesse valor) e passa 0,9 e 8,0, que já são alturas do mundo. Somar `m[13]` subiria esse segmento 0,5 m; por isso o passo 5.1 compensa na chamada da ponte.
- **Portcullis.** É só malha: uma grade fixa meio erguida dentro do cache `cbarbm` da barbacã (build/cityAssets.js:122-126).
  - O motor de portas já tem tipos com movimento, `see` (vê através), som, menu, servidor (server/handlers.js:528-545) e trava do mestre.
  - A ponte levadiça usa um interact próprio só do mestre (server/mods/drawbridge.js).
- **Lanços da muralha.**
  - Comprimento depois dos cortes das torres: de 7 a 22 m.
  - O lanço sem portão mais curto é de 14 m (round small); nos outros casos, de 15 a 21 m.
  - O talude (`city-talus`) encosta na face interna; a base dele vem de `baseOfWall`, que procura o **meio** do lanço num raio de 0,8 m (medievalRelief.js:117-121).

### 4.2 Opções

- **Casa em obra.**
  - (A, recomendada) Reserva antecipada com RNG separado. Medido: 72/72.
  - (B) Afrouxar a busca no fim. Medido: no máximo 5/9. Rejeitada.
- **Mansões.**
  - (A, recomendada) Laço aleatório original intocado, mais uma passada determinística de complemento.
  - (B) Aumentar o terraço (`makeMacro`): mudaria o relevo inteiro. Rejeitada.
- **Adarve por lanço.**
  - Uma escada de pedra encostada na face interna por portão (4 no total), em lanços sem portão com pelo menos 12,7 m.
  - Parapeito com colisão, opcional por `params.walk`.
  - Tampa de colisão onde o lanço não termina em torre.
  - As torres maciças de 16 m fecham as pontas. Andar pela muralha inteira exigiria passagens dentro das torres: fora do escopo.
- **Grade levadiça.**
  - (A, recomendada) Novo `doorType: 'portcullis'` no motor de portas. É menos código, e as regras são as de toda porta: abrir e fechar, mestre tranca, som, vê através, colisão quando fechada, persistência.
  - (B) Interact próprio como a ponte levadiça (primitiva + mod de servidor + mod de cliente), com só o mestre operando. Fica para o caso de o dono querer a grade só do mestre.

### 4.3 Passos

**5.1 Colisão das peças em platô (cityKit.js:49-57).**
- `const y0 = m[13];` e, no push, `bottom: bottom + y0, top: top + y0`.
- Atualize o comentário (alturas locais, somadas ao y da peça).
- build/cityPort.js:201: com `const y = e.position?.[1] || 0`, passe `8.0 - y` e `0.9 - y`. Assim o segmento da ponte fica idêntico ao de hoje.

**5.2 Casa em obra garantida.**
- Em medievalCity.js, crie `export function monWorks(X)`:
  - `const RW = X.makeRng(\`${X.o.seed}-obra\`);`
  - `sc = findSlot({ ...X, R: RW }, 9.5, 8.5, { tol: 2.6, tries: 800 }) || findSlot({ ...X, R: RW }, 8.5, 7.5, { tol: 3.5, tries: 1500, gap: 0.6 })`;
  - se achou: `used.push(sc.o2); padFor(rel, sc.o2, 0.5);`, emita `city-scaffold` e os 2 pedreiros com o mesmo código de :389-393, e devolva `{ placed: true }`; senão, `{ placed: false }`.
- Em medieval.js:
  - no objeto `X` (:834-837), acrescente `makeRng`, já importado no arquivo;
  - logo antes da chamada de `monRows` (:912), `if (MON) X.works = monWorks(X);`;
  - importe `monWorks` em :42.
- Em `monDetails` (:388):
  - `const sc = X.works?.placed ? null : findSlot(X, 9.5, 8.5, { tol: 1.2 });`
  - `out.scaffold = !!X.works?.placed || !!sc`.
  - O ramo antigo vira só reserva de segurança.

**5.3 Mais mansões.**
- Em `monUpper` (:285-306), mova o corpo do laço (:291-305) para uma função local `placeMansion(cx, cz, W, D, GD, RR)`. O laço original a chama com `RR = R`, então as chamadas ao RNG ficam idênticas.
- Depois do laço, se `out.mansions < [2,3,4][si]`, faça a passada determinística:
  - ângulos a de −1,0 a 1,0, passo 0,03, ordenados por |a|;
  - distâncias dT de `mac.e1` a `mac.e2 + 16`, passo 1;
  - posição pela mesma fórmula de :287;
  - medidas W 11, D 9,5, GD 5,5;
  - filtros exatos (os medidos): `Math.hypot(cx, cz) ≥ ch + 12`; `all = obb(...loc(0, −GD/2), W + 2, D + GD, th)`; `insideWall(all, 6)`; `!hitsRoad(all, 0.1)`; `isFree(all, 1.5)`; `slopeOf(rel, all, 0.6) ≤ 3.2`. Não use o filtro `dd` de :289-290;
  - a mansão de complemento usa `w: 11` (a primitiva aceita de 9 a 18, cityBuildings.js:217);
  - em `placeMansion`, troque o literal dos canteiros `-(D / 2 + 6.2)` por `-(D / 2 + GD - 0.8)`. Com GD = 7 o valor é o mesmo (mansões do laço original idênticas); com GD = 5,5 o canteiro fica dentro do jardim;
  - `placeMansion(..., RM)`, com `RM = X.makeRng(\`${X.o.seed}-mansoes\`)`;
  - pare ao atingir o alvo.

**5.4 Catedral garantida.**
- Em `monUpper`, quando `!best || best.sl > 2.4` (:238), faça uma 2ª busca:
  - r de 46 a `ri·0,85`, passo 2;
  - u ∈ {0, ±3, …, ±15};
  - `insideWall(o2, 8)`, `hitsRoad(o2, 1.2)`, `isFree(o2, 2.0)`;
  - aceite `sl ≤ 3.6`, pegando o de menor `sl`.
- O platô do grupo já vem do `padY` da pegada do telhado (fitMedievalRelief). Não precisa de código novo.

**5.5 Parapeito com colisão (castleAssets.js, `battlement` em :79-97).**
- **Desenho.**
  - Novos params opcionais: `gap = [gx0, gx1]` (x local) e `gapSide` (±1, o sinal do z local do lado de dentro da cidade).
  - No intervalo do gap, do lado `gapSide`: pule os merlões com x em [gx0 − 0,3, gx1 + 0,3]; pule as mísulas internas (`mach`); e troque a laje do mata-cães por 3 caixas: fora do gap, a largura inteira; dentro do gap, só a parte de fora (largura T + 0,55, deslocada `−gapSide·0,275`).
  - Some `:g<gx0>,<gx1>,<gapSide>` à chave `batt:` **só** quando houver `gap`. Sem `gap`, a chave e a malha ficam idênticas.
- **`segments(e, root)`, novo na definição.** Devolve `[]` sem `e.params?.walk`. Com `walk`:
  - `root.updateMatrixWorld(true)`; leia a matriz; `Y = m[13]`;
  - duas linhas de parapeito em z local ±(T/2 − 0,15), de x = −L/2 − 0,5 a +L/2 + 0,5 (a sobra fecha as cunhas nas juntas com as torres);
  - `bottom Y + 0.12`, `top Y + 1.25`, `thickness 0.4`, `move: true`, `vision/light/sound: false`;
  - a linha do lado `gapSide` é cortada em [gx0, gx1];
  - tampas transversais em x = −L/2 e x = +L/2 quando `p.caps[0]` ou `p.caps[1]`;
  - cache por `root` num WeakMap, invalidado quando a matriz muda (padrão de `ROW_SEGS`, cityBuildings.js:399-417). Nada alocado por quadro.
  - Já verificado: propView.js:376-377 chama o `segments` da primitiva também com `collider: 'none'` (o mesmo caminho da ponte). Não precisa mexer em propView para isso.
- **medieval.js, emissão (:669-675), só com MON e sem `gateSeg`.** Cada ameia ganha:
  - `walk: 1`;
  - `gapSide`: o sinal de `dot((sin θ, cos θ), nIn)`, com θ a rotação da ameia e `nIn` a normal do lanço voltada para o centro da cidade (`n = (−u.z, u.x)`; troque o sinal se `dot(n, (−mx, −mz)) < 0`);
  - `caps = [!torreNoInício, !torreNoFim]`, com torre no início se `sg.t0 > 0.01 || hasCorner((sg.k−1+N)%N)` e no fim se `sg.t1 < sg.L − 0.01 || hasCorner(sg.k)`.
- As ameias de portão ficam como estão.

**5.6 Escadas do adarve.**
- **Na emissão (:669-675).** Guarde a ameia e o talude de cada lanço em `sg.batt` e `sg.talus` (se `item()` não devolver a entidade, pegue `ents[ents.length − 1]`).
- **Escolha (sem RNG), logo antes de `monUpper` (medieval.js:839).** Ali `used`, `isFree` e `hitsRoad` já existem e as ruas principais já estão traçadas. Foi nesse ponto que a medição foi feita.
  - Para cada lanço de portão, em ordem, os candidatos são os lanços sem portão com `sg.len ≥ 12.7`, ainda não usados, ordenados pela distância em ângulo até o portão.
  - Para cada candidato, tente a ponta B e depois a ponta A. Em cada ponta, recue o topo `back` = 0,6, 1,1, …, 3,6 m.
  - Com A = a ponta inicial já cortada e Lw = `sg.len`, a escada ocupa [Lw − back − 11,6, Lw − back] (ponta B) ou [back, back + 11,6] (ponta A), sempre dentro de [0,5, Lw − 0,5].
  - O retângulo `obb(centro, 2.1, 11.6, atan2(u.x, u.z))`, com centro a WT/2 + 0,78 m da linha da muralha para dentro, é aceito se `!hitsRoad(o2, 0.3) && isFree(o2, 0)`. Empurre-o em `used` e marque o lanço como usado.
  - Guarde em `adarveSpots` o `{ batt: sg.batt, A, u, nIn, t0, t1, end, WT }` (t0 e t1 são as pontas da escada, medidas a partir de A).
- **Ajuste da ameia e do talude do lanço escolhido (ainda antes do relevo).**
  - `sg.batt.params.gap` = os 3 m de cima da escada, em x local: ponta B, [t1 − 3, t1] − Lw/2; ponta A, [t0, t0 + 3] − Lw/2. Mais `gapSide`.
  - Troque o talude (splice em `ents`) por até 2 pedaços fora de [t0 − 0,3, t1 + 0,3]. Descarte pedaços com menos de 2 m. Cada pedaço leva `wallMid: [mx, mz]` (o meio do lanço).
- **Medição (cópia descartável, as 4 mudanças de P5 juntas, 72 mapas).** Com essa regra, 4 escadas em 4 portões nos 72 mapas, sempre no 1º candidato, nenhuma sobre rua (nem com folga de 0,6 m) e nenhuma sobre `used`. Pontas usadas: B com recuo 0,6 (198 escadas), B com recuo 1,1 (90), A com recuo 0,6 (12). A regra antiga, de recuo fixo de 0,6 m, encostava em 6 a 16 reservas de torre por grupo de 8 mapas.
- **medievalRelief.js, laço de objetos (:123-136).** Primeira regra: `if (Array.isArray(e.wallMid)) base = baseOfWall(e.wallMid[0], e.wallMid[1]) ?? rel.at(x, z);`. É necessária porque `baseOfWall` só acha o **meio** do lanço (raio 0,8 m).
- **Emissão depois do relevo: função nova `monAdarve(spots, ents, rel)` em medievalCity.js.** Chame-a logo depois de `fitMedievalRelief` (medieval.js:1277), só com MON. Para cada spot:
  - `top = batt.position[1] + 0.18`, que é o topo da laje (k.box usa base em y0);
  - `dir = end === 'B' ? u : −u`, com o topo em `tTop = end === 'B' ? t1 : t0`;
  - eixo da escada: `C(t) = A + u·t + nIn·(WT/2 + 0.75 + 0.03)`; pé = `C(tTop) − dir·len`;
  - itere 2 vezes:
    - `y0` = o mínimo de `rel.at` em 6 pontos das duas bordas do trecho ocupado;
    - `steps = round((top − y0)/0.3)`;
    - `len = steps·0.27` (comece com len = 11; não passa de 11,6, porque top − y0 ≤ 12,6).
  - Se `top − y0` sair de [3, 12.6], pule o spot e registre em `out.adarveSkipped`.
  - Crie a escada:
    ```js
    createEntity('prop', {
      name: 'Escada da muralha', primitive: 'stairs', position: [pé.x, y0, pé.z], rotation: [0, atan2(dir.x, dir.z), 0],
      params: { w: 1.5, length: len, height: top − y0, steps, material: 'stone', rail: false },
      collider: 'box', surface: 'stone',
      stairs: { fromLevel: floor(y0/3), toLevel: floor(top/3), bottom: [..., y0, ...], top: [..., top, ...], openSide, closedTop: true },
    })
    ```
  - A escada sobe para +Z local, com origem no pé (architecture.js:160-170).
  - `openSide = 'right'` se `dot((cos ψ, −sin ψ), −nIn) > 0`, senão `'left'`, com ψ = `atan2(dir.x, dir.z)` (o lado encostado na muralha).
  - **Sem `groupId`**, para o `validateMap` não cobrar patamar.
  - **Degrau de 0,3 m.** O token sobe andando: o arrasto procura chão até 0,45 m acima (interaction.js:948-951) e o modo ação até 0,6 m (actionMode.js:998; interaction.js:1086).
- **propView.js, `stairSegments` (:16-30).**
  - Com `e.stairs?.openSide === 'left'`, omita o 1º segmento; com `'right'`, omita o 2º.
  - Com `e.stairs?.closedTop`, o 3º segmento ganha `top: y0 + hgt + 0.9`.
  - Sem esses campos, nada muda. **O arquivo tem edição alheia não commitada.**
- Não mexa em levels.js.

**5.7 Grade levadiça (onda 2, depois de P11 terminar doorView.js).**
- **doorTypes.js.** Novo tipo: `{ id: 'portcullis', label: 'Grade levadiça (portcullis)', motion: 'raise', speed: 0.3, color: '#2b2d31', sound: 'rollup', see: true }`, com ícone no padrão das outras entradas. Os sons `door-rollup-open/close` existem (build/sounds.js:133-134).
- **doorView.js.**
  - Em `buildDoorParts` (:87-273), novo `case 'portcullis'`:
    - duas canaletas de ferro nos montantes (0,16 × (H + 0,4) × 0,22);
    - folha num grupo com barras verticais a cada 0,3 m (0,06 × H × 0,06), travessas a cada 0,55 m e pontas cônicas embaixo;
    - geometria e material compartilhados por tipo, como em `gate`;
    - `leaves.push({ obj: p, mode: 'raise', dist: Math.max(0.5, H - 1.9) })` (3,5 m com H = 5,4).
  - `applyDoorOpen` (:279-288): `else if (lf.mode === 'raise') lf.obj.position.y = lf.dist * kk;`.
  - Na pancada do `tick` (:450-454), trate `raise` como `lift`.
- **cityAssets.js, barbacã (:122-126).** Desenhe a grade fixa só se `p.grate !== false`. Some `':ng'` à chave `cbarbm` **só** com `grate === false`.
- **`monGateworks` (medievalCity.js:350).**
  - Params da barbacã com `grate: false`.
  - Depois, `ents.push(createEntity('door', { name: 'Grade levadiça', a, b, bottom: 0, height: 5.4, thickness: 0.12, state: 'open', swing: 1, level: 0, doorType: 'portcullis', color: '#2b2d31', indestructible: true }))`.
  - `C = (g.x + ox·5.85, g.z + oz·5.85)`, que é a fenda em z local = D − 0,55 da barbacã posta em g + out·1,2. `a/b = C ∓ (oz, −ox)·2.3`.
  - O relevo ajusta `bottom` (medievalRelief.js:110-114).
  - A verga da barbacã vai de 5,2 a 9 m. Fechada, a grade de 5,4 m entra 0,2 m na verga (sem fresta em cima). Erguida 3,5 m, fica de 3,5 a 8,9 m, escondida na pedra, como a grade fixa de hoje (gy = 4).

### 4.4 Aceite e testes

- **[Node] novo `tools/qa/tests/x8_p5_city_node.mjs`** (base: x5_d3b_medcity_node.mjs, com o mesmo `sampler`). Sementes 1 a 8 × small/medium/large × plain/soft/hills:
  - `city-scaffold` em 72/72 (medido: 72/72);
  - catedral em 72/72;
  - catedral (`m.city.mon.upper.cathedral`) em 72/72 (medido: 72/72);
  - mansões: small = 2 em todos; medium ≥ 3 em pelo menos 22/24 e nunca < 2; large ≥ 4 em pelo menos 22/24 e nunca < 3 (medido: 24/24, 23/24 e 23/24);
  - escadas `Escada da muralha`: 4 por mapa, menos as puladas pela faixa de altura (registrar `out.adarveSkipped`; aceite ≥ 3 por mapa);
  - nenhum degrau flutua (`y0` ≤ menor altura do terreno na pegada da escada + 0,05) e no máximo 2 degraus enterrados no pé (terreno(pé) − y0 ≤ 0,6);
  - topo da escada igual a `ameia.y + 0.18` (±0,02);
  - nenhuma escada sobre pegada de prédio;
  - porta `doorType 'portcullis'` presente, com `|bottom − barbacã.y| ≤ 0,3`.
- **[Node] x5_d3b_medcity_node.mjs**: 0 sobreposições; todas as `walls` com 11; níveis ok; `terrainDev.worst` ≤ base + 0,3.
- **[Node]** w5_sobreposicoes_node.mjs e w5_medieval_animais_node.mjs sem erros a mais que a base. v5t2_node.mjs com total de erros do `validateMap` ≤ base.
- **[Nav] novo `tools/qa/tests/x8_p5_city.mjs`**, gerando `medieval-city` medium, semente 1, hills:
  - `surfaceHeightAt` ao longo do eixo da escada cresce até `top` (±0,05);
  - `physics.constrain` de um token na escada e no adarve: sobe; é bloqueado no parapeito de fora e na torre (correção de `localRect`); cruza o gap do lado de dentro;
  - `interact(grade, 'close')` → `constrain` pelo portal dá bloqueado; `'open'` → passa;
  - capturas da fachada da catedral de dia e de noite (rosácea emissiva e torres gêmeas) e da escada encostada na muralha (sem mata-cães atravessando os degraus);
  - 0 programas RENDER depois de `settleWarm`, abrindo e fechando a grade.
- **[Nav]** x5_d3b_smoke, x5_d3b_towers, x5_d3b_towers_w4, x5_d3b_sig, v5t2_city e v7y2_city sem regressão.

### 4.5 Riscos e decisões

- **O layout da cidade muda em todas as sementes.** A obra reservada, as mansões, a catedral e as escadas entram em `used`. Continua determinístico por semente. *Decisão do dono:* aceitar.
- **Mansões na cidade pequena.** Ficam em 2: o terraço não comporta mais sem mexer no relevo. *Decisão do dono.*
- **Adarve por lanço.** Só 4 trechos têm escada. Andar pela muralha inteira exige passagem pelas torres, que é outra tarefa. *Decisão.*
- **Grade.** Pelo motor de portas, qualquer jogador a abre se não estiver trancada; o mestre pode trancar. Se o dono quiser a grade só do mestre, use a opção B. *Decisão.*
- **Não verificado.**
  - Se `rel.at` no pé da escada bate com o terreno final (o teste Node mede).
  - As capturas da rosácea.
  - Se o sistema de níveis troca de andar de forma agradável quando o token sobe a 11 m (conferir no teste [Nav]).

---

## 5. P11 Terror psicológico (8.2.1, build/horrorPsycho.js)

### 5.1 Diagnóstico

- **Portas.** `state` só tem `open`, `closed`, `locked` e `destroyed`.
  - O ângulo-alvo é `state === 'open' ? 1 : 0` (engine/entities/doorView.js:322 no construtor e :459 no `tick`).
  - Fechada, a colisão é a linha a–b (:467-476).
  - As folhas simples giram em torno de x local 0, ou seja, do ponto `a` (`pivotAt(0)`, :97-136; `rotation.y = k·max·sign`, :284).
  - O servidor alterna os estados em server/handlers.js:528-545, e `close` só age com `'open'`.
  - O gerador sorteia `k` uma vez por porta: < 0,4 aberta, < 0,45 destruída, o resto fechada (horrorPsycho.js:297).
  - A nota de início diz "A porta está entreaberta" (:570).
- **Espelhos.**
  - `psy-mirror` é um material fosco com `emissiveMap` (build/horrorProps2.js:227-249), compartilhado por `mat('psymirror'+v)`.
  - O motor já tem a entidade `mirror` (Reflector a 768·pr, renderizado todo quadro; engine/entities/miscViews.js:421-442) e a `probe` (cubemap capturado em `captureProbes`; materiais com `userData.reflective` recebem o `envMap` da sonda mais próxima, e o SSR do ultra os inclui; engine/sceneManager.js:701-728).
  - `'mirror'` não está no `STRUCT` de engine/levels.js:15 (que inclui `prop`): um Reflector apareceria através de andares escondidos.
- **Porão.**
  - Fica no nível 0 (y de 0 a 3), com água em `WATER_Y = 0.38` e `depth: 0` (:32, :324-328).
  - Não há terreno em volta: o prédio retangular W × D (planLayout, :95-136) fica no chão da cena, e o "porão" aparece por fora.
  - Também não há porta externa nem janela no nível 0 (janelas só no nível 1, :503).
  - Nível negativo exigiria mudar o motor: `levelOf` corta em 0 e o plano do chão fica em y −0,004.
  - Profundidade para o token = nível da água − piso, quando `depth` (leito) é 0 (water/world.js:63-66 e :88-98). Nado com profundidade ≥ 0,62·h: para h = 1,6, isso dá 0,99 m.

### 5.2 Opções

- **Porta entreaberta.**
  - (A, recomendada) Campo `ajar` (0..0,5) numa porta que continua `state: 'closed'`. Servidor, alcance (shared/reach.js:90), menus, olho mágico e batidas seguem como estão. Só muda o visual (folha a cerca de 20°) e a linha de colisão, que passa a ser a folha girada.
  - (B) Estado novo `'ajar'`. Rejeitada: todo `state === 'open'` ou `'closed'` espalhado pelo código passaria a errar.
- **Espelho.**
  - (A, recomendada) Uma `probe` por sala de espelhos, mais `psy-mirror` refletivo só com `params.refl`. O reflexo vem do cubemap da sala, capturado no carregamento; no ultra, o SSR soma o reflexo dinâmico do que está na tela. Custo quase zero.
  - (B, *decisão do dono*) Um único Reflector por sala (384 px), ativo só com a câmera a menos de 9 m e de frente. Reflete os tokens de verdade, ao custo de um render extra da cena por quadro perto da sala. Mexe em miscViews.js e levels.js. Detalhes em 5.3.6.
  - (C) Um Reflector por espelho. Rejeitada: até 12 renders por quadro, e vaza pelos andares.
- **Porão abaixo do térreo.**
  - (A, recomendada) Subir o chão de fora para y = 3: um anel de 4 lajes `floor` de terra com 3 m de espessura em volta do prédio. O andar da enfermaria vira o térreo de fato, e o porão fica enterrado. A água sobe para 0,9 m (na cintura; vadeia sem nadar).
  - (B) Terreno com heightmap. A rampa de uma célula (cerca de 0,5 m) entraria no porão ou deixaria uma vala junto da parede. Rejeitada.
  - (C) Nível −1 no motor. Rejeitada por risco: chão, levels, validate e física.

### 5.3 Passos

**11.1 doorView.js (P11 é dono deste arquivo na onda 1).**
- **Helper.** `const ajarOf = (e, parts) => (e.state === 'closed' && e.ajar > 0 && parts?.leaves?.length === 1 && parts.leaves[0].mode === 'rot' ? Math.min(0.5, e.ajar) : 0);`. Só folha simples de giro; nas outras, `ajar` é ignorado.
- **Alvo.** `e.state === 'open' ? 1 : ajarOf(e, this.parts)` no construtor (:322) e no `tick` (:459).
- **`segments()` (:467-476).** Quando bloqueia e `ajarOf(...) > 0`, devolva **um** segmento de `a` (dobradiça) até a ponta da folha, no lugar da linha a–b:
  - `u = (b − a)/len` e `n = (−u.z, u.x)`;
  - `φ = ajar · lf.max · lf.sign`;
  - ponta = `a + u·len·cos φ + n·(−len·sin φ)`;
  - os demais campos ficam iguais aos atuais (`move`, `vision: !see`, `light: !see`, `sound`, `leak`, getter `open`);
  - calcule só quando `segments()` é chamado (evento), nunca no `tick`.
- **Conta de referência.** Folha de 0,95 m com ajar 0,25 (tipo `old`, max 0,9·π/2) deixa uma fresta de cerca de 0,33 m: segura uma cápsula de 0,25 m de raio e deixa passar luz e visão pela fresta.

**11.2 server/handlers.js:528-545.**
- Em toda mudança de porta (toggle, open, close, lock, unlock, destroy, repair), se `e.ajar`, acrescente `ajar: 0` às `changes`.
- Mude `close` para agir com `e.state === 'open' || e.ajar` (fechar de vez a entreaberta).
- Reinicie o servidor de testes depois.

**11.2b public/js/app.js:1296 (menu da porta).** O item atual mostra "Abrir" para uma porta fechada, e o toggle abre por inteiro (e zera `ajar`). Acrescente logo depois: `if (e.state === 'closed' && e.ajar > 0) items.push({ icon: '🚪', label: 'Fechar de vez', action: () => it.interactWith(e, 'close') });`.

**11.3 horrorPsycho.js, portas (:292-304).** Troque :297 sem mudar o número de chamadas ao RNG:
- `k < 0.25` → `'open'`;
- `k < 0.30` → `'destroyed'`;
- senão `'closed'`, com `ajar = k < 0.6 ? r3(0.18 + (k − 0.30)·0.4) : 0`; ponha `ent.ajar = ajar` quando for maior que 0.
- As portas marcadas (monstro atrás) continuam `closed`, sem `ajar`.
- Depois de `mkDoors`, as portas não marcadas que tocam a enfermaria (`ward`) viram `state: 'closed', ajar: 0.25`, de acordo com a nota de :570.
- `psycho.doors` (:615) ganha o campo `ajar`.

**11.4 Espelhos (opção A).**
- **horrorProps2.js:227-249.** `mirrorMat(v, refl)`: com `refl`, a chave vira `'psymirrorR' + v` e o material ganha `m.userData.reflective = true`. O material sem `refl` fica idêntico, e outros mapas não mudam.
- **`build(p)`.** Repasse `!!p.refl`. A chave de cache da malha inclui `refl`.
- **horrorPsycho.js:420.** Os params do `psy-mirror` ganham `refl: 1`.
- **Na sala `mirror`.** `B.push(createEntity('probe', { name: 'Sonda do espelho', position: [cx, y + 0.6, cz], radius: r3(Math.hypot(w, d)/2 + 0.5), level: L, groupId }))`. A captura sobe a câmera mais 1 m, ou seja, fica na altura dos olhos.
- **Aquecimento.** A atribuição do `envMap` da sonda (`needsUpdate`, cerca de 400 ms depois do carregamento) recompila o material. O teste [Nav] confere que isso cai dentro de `settleWarm`. Se não cair, aqueça o material com `warmObject` logo depois de `captureProbes`.

**11.5 Porão alagado e enterrado.**
- **Água.** `WATER_Y = 0.9` (:32), mantendo `depth: 0`. A profundidade vem do piso (0,02), e dá 0,88 m: vadeia com h ≥ 1,42. Um `depth > 0` criaria a bacia de water/basin.js, que brigaria com as lajes.
- **Ilha (:432-441).** `floor` com topo em y 1,0 e espessura 0,98. Círculo e velas em 1,01. Luz em 1,6.
- **Paredes do porão (:527-529, quando L = 0).** Decalques acima da água: `peel` em base + 1,05 e `scratches` em base + 1,3.
- **Notas do porão (L = 0).** Em `y = WATER_Y + 0.02`.
- **Itens de cômodo e corredor no nível 0.** Ficam meio submersos, o que é coerente.
- **Anel de terra (depois do telhado, :319-323).** `buildFloor` só limita a espessura por baixo (0,02; architecture.js:50) e a textura `dirt` existe (proceduralTextures.js:29). 4 lajes `floor` de nível 1, `collider: 'none'`, superfície `'dirt'`, material `'dirt'`, cor `#2a2a24`, espessura 3,0 e topo em y = UY (3,0):
  - norte e sul: largura W + 0,2 + 2·10, profundidade 10;
  - leste e oeste: largura 10, profundidade D + 0,2;
  - todas encostadas na face externa (±(W/2 + 0,1) e ±(D/2 + 0,1));
  - nome `'Terreno do pátio'`;
  - uma cerca de ferro (id de cerca já existente no PACK) contornando a borda de fora, em y 3, nível 1, com `lodKeep: true`.
- **Comentário do topo (:7-9).** Atualize: o porão fica abaixo do térreo porque o chão de fora está a 3 m; o motor continua sem nível negativo.

**11.6 Opção B do espelho (só se o dono pedir reflexo dos tokens).**
- **`MirrorView` (miscViews.js:421-442).**
  - Campos opcionais `e.res` (padrão 768·pr, como hoje) e `e.range`.
  - Com `range`, o `tick(dt, t, cam)` liga `mirror.visible` só com distância < range e câmera na frente (produto escalar com a normal > 0), usando um Vector3 pré-alocado.
  - Guarda de recursão: `onBeforeRender` embrulhado, com uma flag de módulo que pula renders aninhados.
  - Aquecimento: `ctx.warmObject(this.mirror)` na criação, com o espelho visível só durante o aquecimento.
- **levels.js:15.** Acrescente `'mirror'` ao `STRUCT`.
- **Gerador.** Um `mirror` (`res: 384`, `range: 9`) na parede mais longa da sala, no lugar do `psy-mirror` daquela parede.

### 5.4 Aceite e testes

- **[Node] x5_h1_psycho_node.mjs** continua passando (ele conta `water === 1`, luzes, portas marcadas fechadas e tokens dentro).
- **[Node] novo `tools/qa/tests/x8_p11_psycho_node.mjs`**, sementes 1 a 6 × 3 tamanhos:
  - os retângulos `psycho.upper/base` são idênticos aos da linha de base (prova que o RNG não mudou);
  - pelo menos 1 porta com `ajar > 0` por mapa;
  - as portas não marcadas da enfermaria estão `closed` com `ajar` 0,25;
  - as marcadas estão `closed` sem `ajar`;
  - 1 `probe` por sala `mirror`;
  - todos os `psy-mirror` com `params.refl`;
  - 4 lajes `'Terreno do pátio'` com topo em 3,0;
  - água em 0,9;
  - topo da ilha em 1,0.
- **[Nav] x5_h1_psycho.mjs**, mais estas checagens:
  - `physics.constrain` de um token pela porta entreaberta dá bloqueado;
  - a ponta do segmento de colisão fica a menos de 5 cm da ponta real da folha (posição de mundo do canto da folha depois de assentar). Isso pega um erro de sinal em `φ` ou `n`, que poria a colisão do lado errado;
  - depois de `interact(id, 'open')`, `e.ajar === 0` e o token passa;
  - `tokenWater` de um token de h 1,6 no porão: `swim` falso e `depth` ≈ 0,88;
  - capturas da sala de espelhos (reflexo do cubemap), do porão alagado e do prédio visto de fora (porão enterrado);
  - 0 programas RENDER depois de `settleWarm`, entrando na sala de espelhos e descendo ao porão.

### 5.5 Riscos e decisões

- **Opção B do espelho.** Dá reflexo dos tokens, com custo de render por quadro perto da sala. *Decisão do dono.* Limitação: o token é um billboard; no espelho aparece o mesmo quadro espelhado.
- **Cubemap estático.** É capturado no carregamento: tokens presentes nessa hora ficam "congelados" no reflexo. Combina com o terror, mas vale avisar o dono.
- **Recaptura.** Qualquer água ou material refletivo novo (`_reflectDirty`) recaptura todas as sondas (6 renders cada). Isso já é comportamento do motor.
- **Visual.** O anel de terra termina num degrau de 3 m a 10 m do prédio. A escuridão do mapa (#05070a) e a cerca disfarçam. Se o dono não gostar, a próxima opção é um terreno em rampa depois do anel.
- **Não verificado.**
  - Se a água de 0,9 m cobre os primeiros degraus da escada de modo convincente (captura).
  - Se o `captureProbes` com o nível 1 visível pega a sala de espelhos (nível 1) corretamente.

---

## 6. Decisões do dono (consolidadas) e o que não foi verificado

### Decisões

1. **P17.** Os layouts de todas as cidades modernas mudam por causa do `EST_DIMS` do hospital. Aceitar, ou manter o hospital da cidade retangular com 4 andares (opção D só no pequeno).
2. **P17.** O peso de hospitais de 3 a 12 mil m², de 4 a 6 andares.
3. **P17.** Andares do meio sem o ar-condicionado split (`detail 'light'`) ou `plan.detail = 'full'`; e o modo prédio (janelas de 1,8 m, escada de concreto) no grande de 6 andares.
4. **P5.** Os layouts de todas as cidades medievais monumentais mudam (obra, mansões, catedral e escadas reservadas).
5. **P5.** Mansões na cidade pequena ficam em 2.
6. **P5.** Adarve só por lanço (4 escadas), sem passar pelas torres.
7. **P5.** Grade pelo motor de portas (jogador abre se não estiver trancada) ou só do mestre (opção B, padrão da ponte levadiça).
8. **P11.** Espelho por cubemap estático (A) ou Reflector com alcance (B).

### Não verificado

- Nenhuma renderização no navegador: as capturas e o hook PD ficam para as regressões autorizadas.
- Os desenhos de P4.
- O encaixe da mobília do hospital nas novas faixas.
- A recompilação do `envMap` da sonda no tempo de aquecimento.
- O custo de desempenho dos hospitais maiores e do Reflector.
- Os números de linha podem ter andado onde há edição alheia não commitada.
