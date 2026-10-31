# Guia de criação de sistemas (fichas multi-sistema)

O VTT é **agnóstico de sistema**: cada RPG é descrito por um único arquivo de definição
(JSON ou YAML). O arquivo diz quais dados uma ficha tem, como calcular valores derivados,
quais condições existem, como rolar iniciativa e resistências, e **como a ficha é desenhada**
(layout declarativo, sem HTML).

Sistemas embutidos (em `server/systems/`):

| id | sistema | tema |
|----|---------|------|
| `ordem-paranormal` | Ordem Paranormal RPG | `paranormal` |
| `dnd5e` | D&D 5ª Edição (SRD) | `dnd` |
| `tormenta20` | Tormenta20 | `t20` |
| `coc7` | Chamado de Cthulhu 7ª Ed. | `coc` |
| `generic` | Genérico (modelo base) | `generic` |

A forma mais rápida de criar um sistema autoral é **duplicar o `generic.json`** (ou o sistema
mais parecido) no editor de sistemas do app e alterar.

---

## 1. Estrutura do arquivo

```jsonc
{
  "id": "meu-sistema",            // único, sem espaços
  "name": "Meu Sistema",
  "version": "1.0.0",
  "author": "Você",
  "description": "Uma frase.",
  "theme": "generic",             // paranormal | dnd | t20 | coc | generic
  "css": ".sheet.sys-meu-sistema .sh-card { border-radius: 12px; }",   // opcional
  "defaultActorType": "personagem",
  "actorTypes": {
    "personagem": {
      "label": "Personagem",
      "data":    { /* valores padrão da ficha */ },
      "derived": { "caminho.do.valor": "fórmula" },
      "layout":  [ /* componentes da ficha completa */ ],
      "hud":     [ /* componentes do HUD de combate (overlay) */ ],
      "tokenBars": [ /* opcional: sobrescreve as barras do sistema p/ este tipo */ ]
    }
  },
  "conditions": [ { "id": "sangrando", "label": "Sangrando", "icon": "🩸", "color": "#c0392b", "description": "...", "changes": { "defesa": -2 } } ],
  "initiative": "1d20 + @atributos.DES",
  "tokenBars": [ { "path": "pv", "label": "PV", "color": "#c0392b" } ],
  "damageResource": "pv",
  "resources": [ { "path": "pm", "label": "PM" } ],
  "saves": [ { "id": "reflexos", "label": "Reflexos", "formula": "1d20 + @atributos.DES" } ],
  "sampleActors": [ { "name": "Exemplo", "type": "personagem", "data": { } } ]
}
```

| campo | uso pelo app |
|-------|--------------|
| `tokenBars` | barras exibidas sobre os tokens e no HUD. `path` aponta para um objeto `{ value, max }` nos dados. Barras que o tipo de ator não possui são ignoradas. |
| `damageResource` | recurso que macros/áreas de efeito subtraem ao aplicar dano (e somam ao curar). |
| `resources` | recursos gastáveis (custos de habilidades: `costResource`). |
| `saves` | testes de resistência usados nas **resistências coletivas** das áreas de efeito. Para sistemas "rolar abaixo" (ex.: CoC), adicione `"target": "@caracteristicas.POD"`: sucesso quando o total ≤ alvo. Sem `target`, o sucesso é total ≥ DT. |
| `initiative` | fórmula rolada pelo rastreador de iniciativa (pode não ter dados, ex.: CoC usa `@caracteristicas.DES`). |
| `conditions` | condições aplicáveis a tokens/fichas. `changes` (opcional) soma números a caminhos dos dados enquanto a condição estiver ativa (ex.: Desprevenido `{ "defesa": -5 }`). |
| `sampleActors` | fichas de exemplo oferecidas ao criar atores. |

### Dados (`data`) e derivados (`derived`)

* `data` são os valores padrão de um ator novo. Fichas existentes são **mescladas** com esses
  padrões, então você pode adicionar campos novos sem quebrar fichas antigas.
* `derived` calcula valores somente-leitura a partir de outros. A chave é o caminho onde o
  resultado é gravado; o valor é uma fórmula (sem dados). Derivados podem depender de outros
  derivados (são resolvidos em várias passadas).

```json
"derived": {
  "nivel": "clamp(floor((@nex + 1) / 5), 1, 20)",
  "pv.max": "if(@classe == \"Combatente\", 20, 12) + @atributos.VIG + (@nivel - 1) * 3",
  "mod.for": "floor((@atributos.for - 10) / 2)"
}
```

Campos de layout cujo `path` é um derivado ficam automaticamente somente-leitura.

### Recursos `{ value, max }`

Qualquer objeto com `value` e `max` funciona como recurso/barra (`pv`, `pe`, `san`,
`espacos.n1`...). Em fórmulas, `@pv` devolve `pv.value` e `@pv.max` o máximo.

---

## 2. Linguagem de fórmulas

Usada em derivados, rolagens, iniciativa, resistências, cards e itens.

| sintaxe | exemplo | significado |
|---------|---------|-------------|
| dados | `2d6`, `d20`, `d%` | rola N dados de M faces (`d%` = d100) |
| quantidade dinâmica | `(@value)d20`, `@nivel d8` | quantidade vinda de uma expressão/referência |
| manter/descartar | `4d6kh3`, `2d20kl1`, `4d6dl1`, `2d20dh1` | keep highest/lowest, drop highest/lowest |
| explodir | `3d6!`, `1d10!>=9` | rola de novo no máximo (limite 50) |
| rerrolar uma vez | `2d6r1`, `1d20r<3` | |
| contar sucessos | `6d10cs>=7`, `6d10cs>=7cf1` | total = sucessos − falhas |
| mínimo/máximo por dado | `2d6min2`, `1d20max15` | |
| rótulos | `2d6[corte] + 1d6[fogo]` | aparecem no chat |
| referências | `@atributos.FOR`, `@{nome com espaço}` | valores da ficha (com acentos: `@perícias.luta`) |
| variáveis de contexto | `@value`, `@mod`, `@attr`, `@total` | fornecidas pelo componente que rola (ver abaixo) |
| aritmética | `+ - * / %`, parênteses | |
| funções | `floor ceil round(x, casas) trunc abs sign sqrt pow min max clamp(x,a,b) if(cond, a, b)` | |
| comparações | `< <= > >= == !=`, `&& ||`, `!` | resultam em 1/0 |
| textos | `if(@classe == "Ocultista", 4, 2)` | comparação de texto ignora maiúsculas |

Regras úteis:

* Referência inexistente vale **0** (e gera um aviso no console/chat) — a ficha nunca quebra.
* `if(cond, a, b)` com condição sem dados é resolvido **antes** de rolar: só os dados do ramo
  escolhido são rolados. Isso permite a regra do Ordem Paranormal:
  `if(@value > 0, (@value)d20kh1, 2d20kl1) + @total` (rola N d20 e fica com o maior; com 0,
  rola 2d20 e fica com o menor).
* Crítico/falha crítica: o primeiro termo de d20 com **um** dado mantido marca `isCrit` (20) ou
  `isFumble` (1).

---

## 3. Componentes de layout

`layout` e `hud` são listas de componentes. Todo componente aceita:

| prop | efeito |
|------|--------|
| `type` | nome do componente (obrigatório) |
| `if` | fórmula; o componente só aparece se o resultado for verdadeiro (≠ 0) |
| `class`, `style` | classes/estilo extras (estilize no campo `css` do sistema) |
| `flex`, `width`, `minWidth`, `maxHeight` | tamanho dentro de linhas/colunas |
| `id` | identificador estável (útil em `tabs` para lembrar a aba aberta) |

Caminhos (`path`) são **relativos a `data`** (ex.: `"atributos.FOR"`).

### Estrutura

| componente | props |
|------------|-------|
| `row` | `children`, `gap`, `align`, `justify`, `wrap` (padrão `true`) |
| `column` | `children`, `gap`, `align` |
| `grid` | `children`, `columns` (número ou `grid-template-columns`), `gap` |
| `tabs` | `tabs: [{ label, icon?, if?, children }]` |
| `section` | `title`, `children`, `collapsible`, `collapsed` |
| `divider` | — |
| `text` | `text` (aceita `{{caminho}}` ou `{{fórmula}}`), `variant`: `title` \| `label` \| `hint` \| `body` |

### Dados da ficha

| componente | props |
|------------|-------|
| `header` | nome editável + retrato + `fields: [componentes]`; `portrait` (padrão `true`), `portraitSize`, `bars`, `subtitle` |
| `portrait` | retrato 2D (PNG com transparência recomendado) ou 3D ao vivo (`ctx.portraitCanvas`); `layout`: `stack` \| `side`; `size`: `sm` \| `md` \| `lg`; `bars` (`true` = tokenBars do sistema, ou lista `{path,label,color}`); `showName` |
| `field` | `path`, `label`, `kind`: `text` \| `number` \| `textarea` \| `select` \| `checkbox`; `options` (`["A","B"]` ou `[{value,label}]`), `formula` (exibe valor calculado), `readonly`, `min`, `max`, `step`, `placeholder`, `suffix`, `rows`; rolagem: `roll` (fórmula com `@value` = valor do campo), `rollValue: true` (o valor do campo **é** a fórmula, ex.: dados de vida `3d10`), `rollFlavor`, `target` |
| `stat` | caixa de número grande: `label`, `path` ou `formula`, `suffix`, `signed`, `roll`, `rollFlavor`, `target` |
| `resource` | barra `{value,max}` com −/+ e edição direta: `path`, `label`, `color`, `step`, `compact`, `editableMax` |
| `bars` | várias barras compactas: `bars` (`true` ou lista) |
| `notes` | área de texto: `path`, `label`, `rows`, `placeholder` |
| `conditions` | chips das condições ativas (`actor.effects`) com rodadas restantes; quem pode editar adiciona/remove |
| `rollButton` | botão: `label`, `formula`, `flavor`, `icon`, `vars` |

### Atributos e perícias

**`radar`** — glifo radial/pentagonal interativo (clique no nó = teste):

```json
{ "type": "radar", "pentagram": true, "max": 5,
  "attributes": [ { "key": "AGI", "abbr": "AGI", "label": "Agilidade", "path": "atributos.AGI" }, "..." ],
  "roll": "if(@value > 0, (@value)d20kh1, 2d20kl1)", "flavor": "Teste de {label}" }
```
Atributos são distribuídos em sentido horário a partir do topo. Props: `size`, `rings`, `center`
(texto central), `color` por atributo, `roll` por atributo. Variáveis: `@value`, `@attr`.

**`attributeBoxes`** — caixas no estilo D&D/CoC:
`attributes`, `mod` (fórmula com `@value`, ex.: `floor((@value - 10) / 2)`; sem `mod` o valor
é exibido grande), `signed`, `secondary: [{label, formula}]` (ex.: ½ e ⅕ do CoC), `roll`
(variáveis `@value`, `@mod`), `flavor`, `target`.

**`skills`** — lista de perícias:

```json
{ "type": "skills", "path": "pericias", "attrPath": "atributos",
  "list": [ { "key": "luta", "label": "Luta", "attr": "FOR", "defaults": { "grau": 0 } } ],
  "columns": [ { "key": "grau", "kind": "select", "options": [{ "value": 0, "label": "Destreinado" }, { "value": 5, "label": "Treinado" }] },
               { "key": "bonus", "kind": "number", "label": "Outros" } ],
  "total": "@grau + @bonus",
  "roll": "if(@attr > 0, (@attr)d20kh1, 2d20kl1) + @total",
  "flavor": "Teste de {label}", "trainedIf": "@grau > 0" }
```

Cada perícia é guardada em `data.<path>.<key>` com os campos das `columns`. Variáveis
disponíveis em `total`/`roll`/`target`/`trainedIf`: todos os campos da perícia, `@attr`
(valor do atributo), `@total` e `@value` (= total). Outras props: `display: "percentile"`
(mostra valor · ½ · ⅕), `target`, `signed`, `showAttr`, `search`, `title`.

### Listas

**`cards`** — cards de habilidade/ritual/magia (ver contrato de itens abaixo):
`path`, `title`, `elements: { "Energia": { "color": "#8e44ad", "icon": "⚡" } }`, `costLabel`
(ex.: `"PD/PE"`), `defaults` (item novo), `addLabel`, `emptyText`, `showElement`, `compact`.
No modo editável cada card tem editor embutido (✎) e exclusão (✕).

**`items`** — tabela de inventário: `path`, `columns: [{ key, label, kind: text|number|checkbox|select|formula, width }]`,
`defaults`, `addLabel`, `total: { key, multiplyBy?, label, max? }`, `usable`.
Itens com `formula` ganham botão 🎲.

### Contrato de itens (cards)

Itens vivem em arrays dentro de `data` (ex.: `data.rituais`):

```jsonc
{
  "id": "rit-rajada", "name": "RAJADA CAÓTICA", "icon": "⚡",
  "cost": 3, "costResource": "pe",          // recurso gasto ao usar
  "element": "Energia",                     // cor/ícone via `elements` do componente
  "description": "Texto livre.",
  "formula": "8d8", "damage": true,         // ou "heal": true
  "actionLabel": "Rolar",                   // padrão: Marcar (com área), Rolar (com fórmula), Ativar
  "area": { "shape": "sphere", "size": 6 }, // sphere | cone (angle) | cylinder | line | cube — metros
  "condition": { "id": "confuso", "rounds": 2 },
  "save": { "id": "vontade", "dc": 20 }
}
```

Ao clicar no botão de ação a ficha chama `ctx.useItem(item, "data.rituais.0")`; o app gasta o
custo, rola a fórmula, posiciona o modelo de área, aplica condição/dano aos alvos e publica o
card no chat.

---

## 4. Temas e CSS

`theme` escolhe a paleta base (`paranormal`, `dnd`, `t20`, `coc`, `generic`). Para ajustes
finos use o campo `css` — **sempre com o prefixo `.sheet.sys-<id>` ou `.hud.sys-<id>`** para não
afetar outros sistemas. Variáveis disponíveis: `--sh-bg`, `--sh-panel`, `--sh-panel-2`,
`--sh-text`, `--sh-dim`, `--sh-accent`, `--sh-border`, `--sh-input-bg`, `--sh-font`,
`--sh-head-font`, `--sh-mono`, `--sh-radius`.

```json
"css": ".sheet.sys-meu-sistema, .hud.sys-meu-sistema { --sh-accent: #19a974; --sh-radius: 12px; }"
```

---

## 5. YAML

O mesmo conteúdo pode ser escrito em YAML (importado pelo editor de sistemas):

```yaml
id: faroeste
name: Faroeste Sangrento
version: 1.0.0
theme: generic
defaultActorType: pistoleiro
actorTypes:
  pistoleiro:
    label: Pistoleiro
    data:
      atributos: { MIRA: 2, NERVOS: 1, VIGOR: 1 }
      pv: { value: 10, max: 10 }
      municao: 6
    derived:
      pv.max: 8 + @atributos.VIGOR * 2
    layout:
      - type: header
        fields:
          - { type: stat, label: Munição, path: municao }
      - { type: resource, path: pv, label: Vida, color: "#a52a2a" }
      - type: attributeBoxes
        attributes:
          - { key: MIRA, label: Mira, path: atributos.MIRA }
          - { key: NERVOS, label: Nervos, path: atributos.NERVOS }
          - { key: VIGOR, label: Vigor, path: atributos.VIGOR }
        signed: true
        roll: 2d6 + @value
    hud:
      - { type: portrait, layout: side, bars: true, showName: true }
conditions:
  - { id: ferido, label: Ferido, icon: "🩸", color: "#a52a2a", description: "-1 em tudo" }
initiative: 2d6 + @atributos.NERVOS
tokenBars: [ { path: pv, label: PV, color: "#a52a2a" } ]
damageResource: pv
resources: [ { path: pv, label: PV } ]
saves: [ { id: vigor, label: Vigor, formula: 2d6 + @atributos.VIGOR } ]
```

---

## 6. Dicas

* Comece pequeno: `header` + `resource` + `attributeBoxes` + `cards` já dão uma ficha jogável.
* Use `sampleActors` para testar rapidamente.
* A página `public/dev/sheet-test.html` renderiza todos os sistemas embutidos com rolagens
  simuladas (sirva a raiz do projeto, ex.: `python -m http.server 8767`, e abra
  `http://localhost:8767/public/dev/sheet-test.html`).
* Fórmulas inválidas não derrubam a ficha: o componente mostra o valor de fallback e o console
  avisa qual fórmula está errada.
