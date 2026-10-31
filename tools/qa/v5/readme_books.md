# Rascunho para o README (seção Versão 5) — Livros, notas, estantes, calendário e examinar (pacote I)

### 🔍 Examinar objetos
- Botão direito num objeto do mapa → **🔍 Examinar (ver em 3D)**. O objeto flutua no centro da **sua** tela
  (ninguém mais vê): **arraste** para girar em qualquer direção, **roda do mouse** aproxima/afasta, botão direito
  (ou Shift) arrastando desloca, **duplo clique** volta ao enquadramento, setas giram, **Esc** ou ✕ fecha.
- Itens da mochila com forma 3D também: objetos pegos do chão, armas do Arsenal e itens com o mesmo nome de um
  objeto do catálogo ("Barril", "Caveira"…) ganham o botão **🔍 Examinar** nos detalhes do item.
- Enquanto examina, as teclas não vão para o jogo (WASD não anda) e as janelas abertas somem; voltam ao fechar.
- É só uma cópia da forma: o objeto real não muda.

### 📜 Notas e 📕 livros (mestre)
- Aba **📚 Livros** → **➕ Livro** ou **➕ Nova nota…** (papel amassado, pergaminho que desenrola, carta moderna,
  carta medieval com lacre, bilhete, folha de caderno).
- Editor: título, autor, **nome no inventário** (o que os jogadores veem, ex.: "Livro de capa preta"), papel, letra,
  cor da tinta, tamanho da letra, cor da capa, **capa e contracapa em PNG** (📁 importar ou 🗂️ Biblioteca),
  **nº de páginas**, texto de cada página (`# ` título, `## ` subtítulo, `---` linha), imagem por página e
  **📷 Importar páginas (PNG)** — várias imagens de uma vez, em ordem de nome (páginas digitalizadas).
  Prévia da página ao lado (avisa quando o texto não cabe) e **👁 Prévia 3D**.
- **🎒 Entregar…** põe o livro/nota no inventário de um token; **⬇️ Pôr no mapa** deixa no chão (vira um livro
  fechado, um rolo de pergaminho, uma carta lacrada ou um papel dobrado — não um saquinho).
- Marque **"Aparece no catálogo"** para todos verem o nome na aba 📚, ou **"Qualquer um lê"** para dispensar o item.
- Quem tem o item lê: **📖 Ler** no inventário (ou duplo clique). O livro abre em 3D: clique na página da
  direita/esquerda (ou ← →) e a folha vira de verdade; **📄 Texto** mostra o texto ao lado para ler com calma.
- Itens "Livro", "Carta", "Diário"… que já existiam (achados dos móveis, biblioteca de itens) abrem em branco; o mestre
  usa **📝 Escrever este livro** no item para transformá-lo num livro de verdade.

### 📚 Estantes
- As estantes dos mapas gerados (estante antiga, moderna, estante dupla de biblioteca) já funcionam: duplo clique
  ou **E** abre a estante com as lombadas. Qualquer objeto vira estante pelo menu do mestre (**📚 Tornar estante**).
- Mestre (na janela da estante): **➕ Pôr livro** da coleção (livre, à venda, para alugar ou os dois),
  **📷 Novo livro com páginas PNG**, **💲 Preço / aluguel** por livro (venda, aluguel por N dias, multa por dia de
  atraso, "dá para folhear antes"), **🗑 Tirar**, **✏️ Nome**.
- Jogador perto da estante (2 m): **🎒 Pegar** (livre), **💰 Comprar**, **📅 Alugar** (cobra da carteira — moedas da
  ficha no D&D/T20 ou dinheiro do inventário — e marca a devolução no calendário dele), **↩️ Devolver** (com multa se
  atrasou), **📥 Guardar** um livro seu. Livro à venda/aluguel não sai pelo inventário comum.

### 📅 Calendário
- Aba **📅 Calendário** (todos) e app **📅 Calendário** no 📱 celular.
- A data do jogo é da campanha: o mestre escolhe o calendário (gregoriano, fantasia de 12 meses × 30 dias ou
  personalizado com meses e dias da semana próprios) e a data de hoje em **⚙️ Data e calendário…**; **◀ dia / dia ▶ /
  semana ⏩**. O dia vira sozinho quando a hora da cena ativa passa da meia-noite (relógio automático ou o mestre
  pulando a noite).
- Eventos: **📢 públicos** (só o mestre cria/edita), **👥 do grupo** (todos os jogadores, ou os escolhidos) e
  **🔒 privados** (só o dono — e o mestre). Missões, lembretes e devoluções de livros (atrasadas ficam vermelhas;
  o mestre é avisado quando um aluguel atrasa). Duplo clique num dia cria um evento.

**Para quem programa:** `app.examine` (`entity(e)`, `item(it)`, `close()`), `app.books` (`list/get/read/readItem/save/
give/spawn/shelf*/buy/rent/giveBack`), `app.calendar` (`today`, `events`, `format`, `save/remove/shift/setToday/
setConfig`), `app.phoneApps.push({ id, icon, label, badge?, render })` (apps do celular). Servidor:
`server/mods/books.js` (`books.*`, `shelf.*`), `server/mods/calendar.js` (`cal.*`, `api.calendar`). Estado:
`room.state.books`, `room.state.calendar`. Itens: `kind: 'book'|'note'` com `data.bookId`.
