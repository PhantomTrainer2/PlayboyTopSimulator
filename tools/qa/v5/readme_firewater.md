# Água, bombeiros e barro (V5 — pacote Q2)

Rascunho para a seção "Versão 5" do README (itens 78, 79 e 85 do "Caludio V3").

## Torneiras e recipientes (79)
- **Pias com torneira** (pia de cozinha, pia de banheiro, pia inox): botão direito → **🚰 Abrir/Fechar a torneira**
  (ou duplo clique / **E** em 3ª pessoa). Torneira aberta = fio d'água caindo na cuba e som de água correndo (para todos).
  **💧 Beber da torneira** = um gole (sede, estômago e bexiga pelo sistema de necessidades).
- **Recipientes**: itens novos na 📚 Biblioteca (Ferramentas e utilidades) — copo (0,3 L), caneca, garrafa d'água,
  cantil (1 L), odre, jarra, regador (6 L), balde (10 L), galão de água (20 L). Itens comuns que já existem com nome de
  recipiente (ex.: "Cantil" do D&D, "Copo", "Balde") também viram recipiente. O mestre muda a capacidade e a água de
  qualquer item no ✏️ Editar (🪣 Recipiente). O quadradinho do inventário mostra o nível da água.
- **Encher** em qualquer água do cenário: torneira, chuveiro/banheira, poço, fonte, pia batismal, onsen, hidrante,
  tanque do caminhão de bombeiros e **rio, lago, mar e piscina** — botão direito na fonte ou na água → **🫗 Encher …**
  (o personagem vai até lá), ou no inventário **🫗 Encher aqui** (fonte a até ~2,5 m).
- **Usar**: **🥤 Beber** (um gole de 0,25 L por vez — mata a sede), **💦 Jogar a água** (botão direito no chão, num
  token ou num objeto em chamas, até ~6 m): apaga **fogo pequeno** (a grama que queima e objetos — um balde de 10 L
  apaga uma cadeira; um copo não), **molha** quem estiver lá (e o molhado esfria pela temperatura), **🌱 Regar** (1 L:
  a muda plantada cresce mais rápido), **🚿 Esvaziar**.

## Hidrantes e bombeiros (78)
- **Hidrante** (catálogo → Moderno; as cidades geradas já colocam um por quarteirão): **🚒 Abrir o registro** (qualquer
  um perto) faz a água jorrar para o lado; **hidrante quebrado** (dano/explosão/batida) jorra para cima. Nos dois casos a
  água **se espalha pelo chão** (a mesma grade do vaso entupido: paredes e portas fechadas seguram), molha quem passa e
  apaga o fogo por onde corre. Mestre: **🔧 Fechar o registro geral** (hidrante quebrado), **🛠️ Consertar**,
  **🧽 Secar a água**.
- **Caminhão de bombeiros** (catálogo → Veículos → 🚒): dirigível como os outros caminhões; giroflex e barra de luzes
  vermelha/branca piscando e **sirene** (tecla **J** ou menu), estribo traseiro para ir em pé, carretel de mangueira,
  painel da bomba, compartimentos (inventário), **tanque de 3000 L**.
- **Mangueira**: botão direito no caminhão → **🧯 Pegar a mangueira** (até 2 por caminhão). A mangueira aparece como
  uma curva do carretel até a mão. **F7** abre/fecha o jato (aviso no canto com o tanque e a distância); o jato vai
  para onde o personagem olha, ou botão direito → **🎯 Mirar o jato aqui**. O jato apaga as células do fogo da grama, os
  objetos em chamas (objeto maior precisa de mais água), molha e lava quem estiver no caminho, e gasta o tanque. Longe
  demais do caminhão (40 m) a mangueira escapa da mão.
- **Acoplar no hidrante**: com a mangueira na mão, botão direito no hidrante → **🔗 Acoplar a mangueira** (ou E): a
  água passa a vir do hidrante, **sem fim**. **⛓️ Desacoplar** devolve a mangueira ao caminhão.
- **Encher o tanque**: botão direito no caminhão → **🔗 Ligar ao hidrante mais perto** (até 30 m): uma mangueira grossa
  liga os dois e o tanque enche (40 L/s). O mestre também enche/esvazia o tanque pelo menu.

## Barro (85)
- Com **chuva** (depois de ~2 min o chão fica encharcado), **terra e grama viram barro**: aparecem manchas de barro
  molhado no chão (iguais para todos).
- Andar no barro **suja os pés e as canelas**; **correr** suja mais rápido e **espirra barro** (gotas marrons); correndo
  no barro dá para **escorregar** e cair (o corpo inteiro suja). **Deitado/caído** no barro (deitar, dormir, caído de
  bêbado, desmaiado, morto) também suja o **corpo inteiro**. O barro aumenta a 🧼 Sujeira.
- **Limpar**: chuveiro/banheira ligados, entrar fundo num rio/lago/mar, ou levar um jato de mangueira/hidrante. Sem
  lavar, o barro seco sai sozinho devagar (pés em ~20 min, corpo em ~90 min; o mestre muda). Mestre: botão direito no
  token → 🟫 Barro (sujar pés/corpo, limpar).

## Ajustes do mestre
⚙️ Ajustes → **🚒 Água, bombeiros e barro**: comprimento da mangueira, alcance/vazão/raio do jato, água para apagar
objetos, tanque e enchimento, mangueiras por caminhão, vazamento do hidrante (liga/desliga, m²/s, área máxima), barro
(liga/desliga, quão molhado o chão precisa estar, sujeira, chance de escorregar, tempo para sair sozinho, respingos).
Sons novos na aba 🔊 Sons, categoria **🚒 Água e bombeiros** (torneira, enchendo, água jogada, jato, hidrante, sirene,
engate da mangueira): o mestre troca por arquivo, muda volume/tom ou silencia.

## Para quem gera mapas
O gerador de cidades já põe `pack:fire-hydrant` nas esquinas dos quarteirões (`engine/generators.js`, `tryPut('fire-hydrant', …)`).
Sugestão para o pacote de cidades: um **quartel de bombeiros** com 1–2 `veh:firetruck` estacionados (como `vehicleEntity`,
`primitive: 'veh:firetruck'`) e hidrantes também nas vilas modernas.
