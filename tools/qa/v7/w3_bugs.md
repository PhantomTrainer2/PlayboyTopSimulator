# W3 — bugs em sistemas que já funcionavam (tarefa B)

Testes: `tests/v5i_books.mjs`, `tests/v5e_signs.mjs`, `tests/v5t2_puzzle.mjs`, rodados um por vez com
`node run.mjs http://localhost:3810 <teste> <outDir>` (servidor `server.ps1 3810`).

## Resumo

| Teste | Antes | Depois | Causa | Tipo |
|---|---|---|---|---|
| v5i_books | FAIL | PASS | rótulo "Pegar" do stow.js vence "Ler" do books.js; a tecla E lê | bug real, corrigido |
| v5e_signs | FAIL | PASS | "menu-board" de assetsMall.js (sem title/text) vence a de assetPack2.js | bug real, corrigido |
| v5t2_puzzle | FAIL | PASS | teste assumia que um único token.move chega em ~1 s; o servidor limita o movimento dos jogadores e o pedido longo pode ser cortado | teste desatualizado, atualizado |

## 1. v5i_books: rótulo x ação da tecla E (corrigido)

- Medido antes: `drop.label = "Pegar — 📜 carta do barão · B guarda na mochila"` e `drop.read = "lê"`. O rótulo
  diz "Pegar", a tecla E lê.
- Causa: `public/js/mods/stow.js` registra um rótulo `unshift` para qualquer prop segurável, sem olhar se é um
  livro largado. Como o stow instala depois do books, o seu rótulo vence o "Ler".
- Correção (`public/js/mods/stow.js`): o rótulo do stow ignora prop de livro/nota largado (`bookDrop`, mesma
  regra do books.js: `inventory.dropped`, 1 item, `isBookItem` ou `looksLikeBook`). Importa `isBookItem` e
  `looksLikeBook` de `books/model.js`. Agora o rótulo é "Ler “…”" e a ação é ler.
- Pegar continua pela tecla B e pelo botão direito do stow ("Guardar direto na mochila"), se o livro largado for
  segurável. Não medido: o teste não cobre o botão direito num livro largado.
- Depois: PASS, `label = "Ler “Carta do Barão”"`, `read = "lê"`, sem erros de console.

## 2. v5e_signs: texto do quadro de cardápio não aparecia (corrigido)

- Medido antes: `pack:menu-board` editado pelo editor (título "Bar do Zé", itens) → `changed: false`. A textura
  não mudava.
- Causa: `public/js/places/assetsMall.js` define `menu-board` sem title/text e é registrado depois de
  `assetPack2.js` (ordem em `mods/places.js` → `registerPlaces(...MALL_DEFS)`), então a sua versão vale. A de
  `assetPack2.js` é a que renderiza título e itens.
- Correção (menor mudança, `public/js/places/assetsMall.js`): sem texto, o quadro é o mesmo de antes (uma malha CM).
  Com `title` ou `text`, a mesma função gera UMA malha (`box(w+0.1, h+0.1, 0.06)`) com a textura do título e dos
  itens (fonte `signFont`, cor `color`, até 4 itens). Continua 1 desenho por quadro: nenhuma malha a mais.
  Import novo: `box` de `build/kit3d.js` e `signFont` de `engine/signFonts.js`. Sem shader novo.
  Limitação: com texto, as faixas coloridas do quadro sem texto não aparecem, e o campo `style` do editor
  ("vazio = os do estilo") não é usado por este quadro.
