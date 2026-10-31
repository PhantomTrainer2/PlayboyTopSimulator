# 🎲 VTT Engine — Mesa Virtual 3D para RPG

Virtual Tabletop 3D que roda **no navegador** (Three.js / WebGL2), com servidor próprio para você
**mestrar com seus amigos pela internet**, em **qualquer sistema** (Ordem Paranormal, D&D 5e,
Tormenta20, Chamado de Cthulhu, Genérico ou o seu sistema autoral em JSON/YAML).

Implementa a especificação "Claude - Virtual Tabletop.docx": billboards 2.5D com vídeo alfa,
reflexos (SSR, espelhos planares, sondas cúbicas), vidro com refração e aberração cromática, água
dinâmica, pós-processamento (GTAO, bloom, vinheta, ACES, névoa volumétrica), importação GLTF/FBX/OBJ
com pipeline Blender/Unity, gizmos 3D, física de tokens, portas inteligentes, iluminação dinâmica com
ciclo dia/noite, áudio espacial 3D com oclusão e reverb, fichas multi-sistema com automação em sandbox,
névoa de guerra 3D com modos de visão, câmeras tática/3ª pessoa/streamer, dados 3D com física,
iniciativa, camada do mestre, régua/áreas de efeito e clima.

---

## ▶️ Como rodar

Requisitos: **Node.js 18+** (testado no 24) e um navegador moderno (Chrome, Edge, Firefox; WebGL2).

```bash
npm install      # só na primeira vez
npm start        # inicia em http://localhost:3000
```

No Windows você também pode dar dois cliques em **`iniciar.bat`**.

Abra `http://localhost:3000`, crie uma mesa (defina a **senha do mestre**) e pronto.
Porta diferente: `PORT=8080 npm start` (ou `npm start -- --port=8080`).
As mesas e arquivos enviados ficam em `data/` (faça backup dessa pasta).

## ✉️ Convidando amigos

Dentro da mesa, clique em **✉️ Convidar**. Opções:

| Situação | Como |
|---|---|
| Mesma casa / Wi-Fi | Envie o link "Rede local" que aparece (ex.: `http://192.168.0.10:3000/?room=…`) |
| **Internet (recomendado)** | Em outro terminal: `npm run share`. Ele abre um túnel HTTPS gratuito da Cloudflare e mostra um link `https://….trycloudflare.com`. Envie `LINK/?room=ID_DA_MESA`. Instale antes: `winget install --id Cloudflare.cloudflared` |
| Alternativas | Redirecionar a porta 3000 no roteador, Tailscale / ZeroTier / Radmin VPN, ou `ssh -R 80:localhost:3000 nokey@localhost.run` |

> 🎙️ O **chat de voz** precisa de HTTPS (ou localhost). Pelo link do `npm run share` funciona.

Cada amigo escolhe um nome; o navegador lembra a identidade (ao voltar, mantém a ficha e as
permissões). **As senhas são sempre conferidas** ao entrar pelo formulário: a senha da mesa para
jogadores e a senha do mestre só quando "Entrar como mestre" está marcado (sem marcar, entra como
jogador). Apertar F5 na mesma aba retoma a sessão sem pedir senha de novo; uma aba nova pede.
Senha da mesa (opcional) em **⚙️ Ajustes → Mesa**.

## 🧭 Primeiros passos (mestre)

1. **🗺️ Cenas** → configure grade (m/pés/polegadas), mapa de fundo (ou arraste uma imagem da
   Biblioteca → botão direito → "Usar como mapa"), hora do dia, névoa e o **céu/clima**: ☀️ dia,
   🌇 tarde, 🌙 noite, ☁️ nublado, 🌧️ chuvoso (gotas com respingos na mesa) e ⛈️ tempestade
   (muito escuro, relâmpagos no céu iluminando a cena, trovões e chuva forte). Também há um seletor
   rápido de céu na barra superior.
2. **Construa**: ferramentas à esquerda — 🧱 paredes (clique encadeado, com material: tijolo,
   pedra, madeira, metal…), 🚪 portas, 🪟 janelas (abrem), 💡 luzes, 📦 objetos (baú, alavanca,
   botão… e **+130 objetos prontos** na 📁 Biblioteca), 📜 notas (fixam em paredes), 🔊 sons 3D,
   🎚️ zonas de reverb, ⚠️ armadilhas, ✨ partículas, 🌊 água, 🪞 espelhos, 🔮 sondas de reflexo,
   🖌️ **pincel de terreno** (grama, terra, pedra, areia, relevo) e 🏠 **casas prontas**. A aba
   **🏗️ Construir** gera mapas inteiros (masmorra, caverna, taverna, vila, floresta, cidade,
   cemitério, acampamento). Portas e janelas desenhadas sobre uma parede **encaixam nela e abrem o vão**
   automaticamente. Ou **importe a cena inteira do Blender/Unity** em 🗺️ Cenas → 📥 Importar cena 3D
   (cada objeto vira um item editável; portas, luzes, notas, câmeras e o céu configurado vêm junto).
3. **📄 Fichas** → "Nova ficha" (ou "Exemplos do sistema"); em **Permissões** escolha o jogador dono.
   Arraste a ficha para a cena para criar o token.
4. Clique numa cena ⭐ **Ativar** para levar os jogadores até ela. Use o seletor
   "👁 Mestre / 🌫️ Visão do grupo" no topo para pré-visualizar a névoa de guerra.
5. **⚔️ Combate**: selecione tokens → "Adicionar" → "Iniciar" (NPCs rolam sozinhos, os jogadores
   rolam a própria iniciativa e o turno começa quando todos rolarem). Em "⚙️ Regras do combate" você
   restringe o movimento ao turno de cada um.

Clique com o **botão direito** em qualquer coisa para ver as ações disponíveis
(abrir/trancar portas, condições, ocultar na camada do mestre, duplicar…). Duplo clique abre a ficha
ou interage.

## ⌨️ Controles

| Ação | Atalho |
|---|---|
| Girar / mover / zoom da câmera | botão direito / botão do meio / roda |
| Mover câmera, girar | `W A S D` (setas), `Q` `E` |
| Câmeras: tática, isométrica, 3ª pessoa, livre | `1` `2` `3` `4` |
| Selecionar / régua / área de efeito / ping | `V` / `M` / `X` / `P` (ou Alt+clique; Shift centraliza todos) |
| Marcar alvo (com o mouse sobre o token) | `T` |
| Gizmo mover / girar / escalar | `G` / `R` / `B` (ou 🧭 Gizmo na barra da seleção) |
| Desfazer / refazer | `Ctrl+Z` / `Ctrl+Y` |
| 3ª pessoa: pular / agachar / interagir (escada, veículo) | `Espaço` / `C` ou `Ctrl` / `E` (todos editáveis em ⚙️ Ajustes) |
| Ocultar/mostrar (mestre), excluir, duplicar | `H`, `Del`, `Ctrl+D` |
| Atravessar paredes ao arrastar (mestre) / soltar sem grade | segurar `Alt` / `Shift` |
| Esconder a interface | `F1` |
| Painel de iluminação (hora, céu, filtros) | clique no relógio ☀️ da barra superior |
| Modo ação com arma (atacar/atirar) | `F` (dentro: `Z` mira, clique ataca, `R` recarrega, `Q` saca/guarda, `Esc` sai) |
| Pincel de terreno / casa pronta | `Y` / 🏠 na barra de ferramentas |
| Apertar-para-falar (se ativado) | `'` (tecla acima do Tab) |

## 🎲 Rolagens e chat

- Clique em atributos, perícias e cartões da ficha; ou digite `/r 2d6+3 Dano de espada`.
- `/gmr` (só mestre), `/br` (às cegas), `/sr` (só você), `/w Nome msg` (sussurro), `/em` (ação).
- Sintaxe: `NdM`, `(@atributos.agi)d20kh1`, `4d6dl1`, `1d6!` (explode), `r<2`, `cs>=6`, `d%`,
  `@caminho.na.ficha`, `floor() max() if()`, rótulos `2d6[fogo]`.
- Os **dados 3D** são simulados com física (cannon-es); o resultado é a face que ficou para cima e a
  mesma animação é reproduzida para todos. Tema dos dados em ⚙️ Ajustes.
- Nas rolagens há botões **⚔ Dano / ½ / ×2 / ❤ Cura** que aplicam o valor aos seus alvos (`T`).

## 🤖 Automação (macros e scripts)

- **⚡ Macros**: JavaScript executado num **Web Worker isolado** (sem acesso à rede/DOM), com a API
  `vtt.*` — `roll`, `targets`, `damage`, `heal`, `spend`, `applyCondition`, `vfx`, `playSound`,
  `tokensInArea`, `setDoor`, `playAnimation`, `find` (objetos pelo nome), `setWeather`, `setSky`,
  `setTime`, `setFilter`, `impact`, `shake`, `damageFx`, `lights`, `wall`, `giveItem`, `spawnToken`,
  `rollSave`, `cinematic`… O editor tem **17 macros de exemplo** (golpe crítico com impact frame,
  tempestade, anoitecer, flashback, terremoto, passagem secreta, blecaute, invocar criatura, raio em
  cadeia…) e a referência completa. Fixe na barra 📌.
- **🧩 Scripts de eventos** (mestre): `onTokenMove`, `onInteract`, `onDiceRoll`, `onAreaEnter`,
  `onAreaLeave`, `onTurnStart`, `onRoundStart`. Rodam no navegador do mestre. O editor tem uma
  galeria de **scripts prontos** (emboscada, clima ao entrar na floresta, alavanca que abre passagem,
  baú amaldiçoado, placa de pressão, sangramento…).
- **Armadilhas** em zonas: dano, teste de resistência com CD, condição, som e efeito — sem código.

## 📚 Sistemas personalizados

**📚 Sistemas** → importe JSON/YAML, duplique um embutido para editar, valide fórmulas.
Guia completo em [`docs/SYSTEMS.md`](docs/SYSTEMS.md) (componentes: radar/pentagrama, cartões de
rituais, perícias, recursos, inventário, abas…).

## 🏰 Mapas do Blender / Unity

Use o addon [`tools/blender/vtt_exporter.py`](tools/blender/vtt_exporter.py) (exporta a cena inteira
em `.vttmap` com portas, luzes, colisores, notas, sons, reverb, água, espelhos, armadilhas, câmeras e
as configurações de céu/hora/grade/névoa) ou os scripts de [`tools/unity`](tools/unity)
(componente `VttSceneSettings` + menu **VTT > Exportar cena inteira**). No VTT: 🗺️ Cenas →
📥 Importar cena 3D. Também dá para **enviar direto do Blender/Unity para a mesa**, sem salvar
arquivo: veja "Envio direto do Blender / Unity" nas Explicações abaixo.
Guia: [`docs/IMPORT_PIPELINE.md`](docs/IMPORT_PIPELINE.md).

## 📺 Transmissão (OBS)

**🎬 Diretor** → copie o link de visualização e adicione como *Fonte de navegador* no OBS
(1920×1080). Mostra a cena sem interface, com a visão do grupo. Salve **shots** de câmera, monte
**trilhos cinematográficos** e ative a direção automática (foco no turno, close em críticos,
diálogos). A voz fica muda nessa visualização; acrescente `&voice=1` ao link para incluí-la.

## 🛠️ Arquitetura

Servidor Node.js autoritativo (Express + WebSocket) com persistência em JSON e filtragem da camada do
mestre (tokens ocultos, sussurros e rolagens às cegas nunca chegam aos jogadores). Clientes em
ES Modules sem build. Movimento de tokens em tempo real e voz via **WebRTC P2P** (DataChannels +
áudio). Detalhes e contratos dos módulos em [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

```
server/      index.js (HTTP/WS/uploads) · rooms.js (persistência) · handlers.js (protocolo e permissões) · systems/*.json
public/js/   app.js · engine/ (render, pós, visão, física, câmeras, áudio, dados, partículas…) · ui/ · net/ · scripting/ · shared/
tools/       share.js (túnel) · blender/ · unity/
```

### Notas técnicas e limitações

- **WebGL2** em vez de WebGPU: os passes clássicos do Three.js (GTAO, SSR, Bloom, Reflector) são
  maduros e compatíveis com todos os navegadores; WebGPU ainda exige reescrever a pipeline em TSL.
- **ProRes 4444** não é decodificável em navegadores; converta para WebM VP9 com alfa
  (`ffmpeg -i in.mov -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 2M out.webm`). Safari aceita HEVC com alfa.
- FBX/OBJ são lidos pelos loaders do Three.js (normais e UVs gerados automaticamente quando faltam),
  no lugar do Assimp.
- A colisão de tokens é cinemática (cápsula contra segmentos de parede no plano XZ, com altura);
  a física rígida completa (cannon-es) é usada nos dados.
- O SSR é pesado: ligue em ⚙️ Ajustes (qualidade "Ultra" já liga). Sombras de luzes pontuais
  (tochas, lâmpadas) dependem da qualidade: baixa 0, média 1, alta 2, ultra 3, sempre as mais
  próximas da câmera.

---

## 💡 Explicações

Como funcionam as ferramentas que geraram dúvidas e as que foram adicionadas por último.

### ⚠️ Armadilhas (ferramenta ⚠️ "Zona / armadilha")

Uma armadilha é uma **área invisível no chão** que dispara quando um token **entra** nela.

1. Escolha a ferramenta ⚠️ e, na barra de opções, o **Tipo**: 🗡️ fosso de espinhos, 🔥 jato de fogo,
   ☠️ dardo envenenado, ⚡ runa elétrica, 🕸️ rede (sem dano), 🔔 alarme (só avisa) ou 📍 zona de
   evento (sem armadilha, só para scripts).
2. **Arraste no chão** para desenhar a área. A armadilha já nasce **armada** e o painel de
   propriedades abre para você ajustar dano (`2d6`), CD, resistência, condição, som, efeito e
   mensagem.
3. Quando um token entra na área: toca o som e o efeito, a ficha do personagem rola a
   **resistência do próprio sistema** (Reflexos/Destreza/Esquiva, Fortitude/Constituição ou
   Vontade/POD, ou uma fórmula sua), aplica o dano (metade se passar) e a condição, e avisa no chat.
   **"Dispara uma vez"** desarma depois do primeiro uso.

- Os jogadores **não veem** a área (ela fica na camada do mestre). Você vê um contorno.
- Botão direito na zona: **Armar/Desarmar**. Botões e alavancas também podem armar/desarmar
  (veja "Vínculos").
- As armadilhas são processadas no **navegador do mestre**: o mestre precisa estar conectado.

### 🗺️ Cenas: onde ficam salvos os objetos

- **Tudo é salvo sozinho no servidor**, a cada alteração (em `data/rooms/`, na pasta do projeto,
  não importa de onde você abriu o `npm start`/`iniciar.bat`). O botão **💾** da barra superior
  mostra a hora do último salvamento e salva na hora se você clicar.
- **Cada cena guarda os próprios objetos.** O que você coloca vai para a cena que está **aberta na
  sua tela**, não necessariamente a que os jogadores estão vendo:
  - **👁 Ver** abre a cena só para você (para preparar). Aparece a faixa
    "✏️ Editando X — os jogadores estão em Y": tudo o que você colocar fica salvo em X.
  - **▶ Ativar** leva todos os jogadores para a cena.
- Ao recarregar a página (F5), o mestre volta para a cena que estava editando, não para a ativa.
  Antes era isso que dava a impressão de que os objetos "sumiam".
- Backup: copie a pasta `data/`. Para levar uma mesa inteira para outro computador, use
  ⚙️ Ajustes → **💾 Exportar mesa (backup JSON)** e, no outro computador, **📥 Importar mesa (JSON)**
  na tela inicial.

### 👤 Donos dos tokens (evitar "sacanagem")

Botão direito no token → **👤 Definir donos** (dá para selecionar vários tokens antes). Marque os
jogadores que controlam aquele token. **Só os donos e o mestre** movem, configuram e usam o token;
os outros jogadores não conseguem mexer nele. A opção "Dar também a ficha vinculada" deixa os donos
editarem a ficha, e "Travar posição" impede até os donos de mover o token até o mestre destravar.
O anel na base do token fica com a cor do dono.

### ⚔️ Combate, iniciativa e turnos

- **Iniciar**: os NPCs rolam iniciativa sozinhos. Os jogadores veem **"🎲 Rolar minha iniciativa"** na
  barra do topo. A ordem se organiza sozinha e o 1º turno começa quando todos rolarem (ou o mestre
  clica em "▶ Começar mesmo assim").
- **⚙️ Regras do combate** (aba Combate):
  - *Restringir* faz com que cada jogador só mova e aja no **próprio turno**.
  - *🔓 Liberar movimento livre* deixa todos se moverem até você desligar.
  - *Limitar deslocamento* define quantos metros cada um anda por turno; o contador 🦶 aparece na
    barra.
- **Turno manual**: o mestre clica em um retrato da barra → **Definir como turno atual**, focar
  câmera, levar a câmera de todos, marcar derrotado ou remover.

### 🎬 Câmeras cinematográficas

- Botão direito no token → **🎬 Câmera cinematográfica nas costas** faz um movimento suave até ficar
  atrás do personagem (3ª pessoa), só na sua tela.
- **👥 Levar a câmera de TODOS** (mestre) faz o mesmo para todos os jogadores. As câmeras deles
  ficam presas até você clicar **🔓 Liberar câmeras**; cada jogador também pode sair com `Esc`.
- Botão direito no chão → **📡 Cena cinematográfica aqui** leva todo mundo para olhar aquele ponto.
  A aba 🎬 Diretor tem a lista "Câmera nos tokens" com 🎥 (só eu) e 👥 (todos).

### ☀️ Iluminação global, hora e filtros

Clique no **relógio** da barra superior para abrir o painel de iluminação:

- **Slider de hora** com gradiente do céu, horários rápidos (amanhecer, meio-dia, pôr do sol,
  noite) e avanço automático.
- **Céus animados**: dia, tarde, nascer do sol, céu vermelho, sem sol, nublado, chuva, tempestade,
  noite, lua de dia, lua de sangue, eclipse, aurora, céu arcano e vazio.
- **Filtros**: noir, quente, frio, terror, filme antigo, distorcido, VHS, sonho, sangue, visão
  noturna, sépia e quadrinhos.
- **Ajustes**: exposição, contraste, saturação, temperatura, tom, brilho, vinheta, granulação e
  brilho (bloom), mais o *tone mapping* (neutro/AgX/ACES).

O brilho exagerado nos tons de branco e no céu foi corrigido: o bloom só pega luzes realmente fortes.

### 🌧️ Clima, neve e partículas no mapa todo

Em 🗺️ Cenas → Clima:

- **Chuva** agora respinga no chão e no mapa inteiro. Com **💧 Chão molhado** surgem poças com
  pingos.
- **Neve acumula** aos poucos: primeiro manchas, depois tudo branco e montinhos até a altura máxima
  escolhida. Os **tokens deixam rastros** que a neve volta a cobrir, e os passos soam como neve.
- **✨ Camadas ambientes** somam ao clima no mapa todo: vaga-lumes, pétalas, folhas de outono,
  cinzas, esporos brilhantes, pó de fada, partículas arcanas, brasas, poeira, neblina…
- **Vários climas ao mesmo tempo**: marque quantos efeitos quiser, cada um com a sua intensidade
  (ex.: chuva + neblina + vaga-lumes). Chuva ou neve continuam sendo o clima "principal": molham o
  chão, acumulam neve e tocam o som da chuva.

### 🧱 Paredes, janelas, baú e vínculos (botões e alavancas)

- **Material da parede**: escolha na barra da ferramenta 🧱 ou nas propriedades (reboco, tijolo,
  pedra, madeira, tábuas, metal, metal enferrujado, concreto, azulejo, papel de parede, rocha,
  mármore). A cor escolhida tinge a textura.
- **Paredes têm PV** conforme o material (madeira 30, tijolo 60, pedra 90, metal 120…):
  - Com dano, a alvenaria **racha** e o metal **amassa e rasga**.
  - Com PV zerado, a parede **desmorona** em pedaços de tijolo, lascas de madeira ou chapas de
    metal, com poeira e tremor.
  - Botão direito na parede (mestre): causar dano, tremer, destruir/reconstruir, abrir passagem.
  - Marque "Indestrutível" para paredes que não podem cair.
- **Passagem secreta**: "Abrir passagem" faz a parede **descer no chão** com som de pedra
  arrastando.
- **Janelas abrem**: duplo clique (ou botão direito → Abrir janela). As cortinas são uma ação à
  parte.
- **Baú**: o interior e a parte de dentro da tampa agora aparecem.
  - O mestre coloca itens em **🧰 Itens dentro do baú** (nas propriedades ou no botão direito).
  - Quem abrir o baú vê a lista. **✋ Pegar** põe o item direto no **inventário da ficha**, e o
    chat avisa.
  - Também dá para guardar itens da ficha no baú.
  - "🔒 Trancado" faz só o mestre conseguir abrir.
- **Vínculos**: botão direito num **botão, alavanca ou baú** → **🔗 Vínculos…**:
  1. Escolha o alvo na lista, ou selecione objetos no mapa e clique "Vincular objetos
     selecionados".
  2. Escolha a ação: abrir/fechar porta, destrancar, abrir passagem secreta, fazer a parede tremer,
     destruir, revelar/ocultar, acender/apagar luzes, ligar/desligar partículas, tocar som,
     armar/desarmar armadilha, mostrar/esconder token…
  3. Escolha *quando* (ao ligar, ao desligar, ao abrir…) e uma mensagem opcional para o chat.

  Para algo **surgir do nada**, deixe o objeto oculto (camada do mestre) e use "Revelar/Mostrar".

### 🪜 Andares, escadas e telhados

- Use 🏠 (casa pronta) ou a aba 🏗️ Construir. Escolha estilo medieval ou moderno, material
  (madeira, pedra, tijolo, metal, concreto), número de andares (até prédios) e telhado. As casas já
  vêm com cômodos, móveis e luzes.
- **Telhado automático**: quando o **seu** token entra numa casa, o telhado e os andares de cima
  dela somem **só na sua tela**. Ao sair, voltam. O mestre pode ocultar/mostrar telhados para todos
  (botão direito na casa ou na aba Construir).
- **Escadas**: andar perto de uma escada **não** sobe sozinho. Com o token perto, botão direito
  nela (ou duplo clique) → **Subir/Descer a escada**; em 3ª pessoa aparece "**E — subir a escada**".
  O token vai para o outro andar e **só a câmera de quem subiu** acompanha.
- **Seletor de andar** (canto inferior esquerdo, 🏢 Auto / T / 1 / 2…): "Auto" segue o seu token.
  Um número corta tudo acima daquele andar, o que é bom para o mestre editar o 2º andar.
- A visão (névoa de guerra) respeita os andares: paredes de outro andar não bloqueiam e tokens em
  outro andar não aparecem.

### 🖌️ Pincel de terreno e grama animada

Tecla `Y` (ou 🖌️). Os modos são 🌿 grama, 🟫 terra/estrada de terra, 🪨 pedra/estrada de pedra,
🏖️ areia, ⬆️ elevar, ⬇️ rebaixar, 〰️ suavizar e ▬ achatar. Shift inverte o efeito.

- Na barra da ferramenta você ajusta raio e força. Marque "Relevo leve ao pintar estradas" para
  pintar com ondulações.
- A grama nasce sobre o que foi pintado de grama. Densidade, altura, vento e cor também ficam na
  barra.
- "Preencher tudo com grama" cobre o mapa inteiro. A grama balança com o vento e se afasta dos
  tokens.
- **Grama por áreas**: "Grama animada (área)" no catálogo de objetos (categoria Natureza).
- **Árvores animadas**: carvalho, pinheiro, bétula, palmeira, cerejeira, salgueiro e árvore morta.
  Balançam com o vento e mudam a cor das folhas pela estação (primavera, verão, outono, inverno) ou
  por uma cor escolhida.

### 📦 Objetos prontos (catálogo)

📁 Biblioteca → **📦 Objetos prontos**: mais de 230 objetos com busca e categorias (Moderno,
Medieval, Natureza, Terror, Masmorra, Arquitetura, Veículos, Montarias, Hospital, Escola,
Restaurante, Mercado, Lojas, Cabeleireiro, Energia, Destruição…). Clique e depois clique no mapa, ou arraste.

- **Moderno**: carros, viatura, moto, postes, semáforo, sofá, TV, computador, cozinha, banheiro,
  hospital…
- **Medieval**: barris, carroça, poço, bigorna, trono, estandartes, barraca de mercado…
- **Terror**: lápides, caixões, jaula, ossos, círculo ritual, poças de sangue…
- **Masmorra**: sarcófago, braseiro, grades, alçapão, espetos…

Objetos que têm luz ou fogo (tocha, fogueira, braseiro, poste, lustre, velas, TV chiando…) já vêm
com a **luz e o efeito juntos**, que acompanham o objeto quando você move, oculta ou apaga.

### 🗡️ Armas, animações e modo ação

- **🗡️ Arsenal** (aba): crie armas brancas, de fogo, arcos e mágicas, ou use os modelos prontos.
  - Cada arma tem dano, tipo de dano e durabilidade. As de fogo também têm pente, munição e
    recarga.
  - Troque a forma, a cor e o brilho para fazer armas **lendárias**.
  - Também dá para importar uma imagem 2D ou um modelo 3D, com efeitos de tiro e mira.
  - Marque "Disponível para os jogadores equiparem" para eles poderem usar a arma.
- **Equipar**: botão direito no token → 🗡️ Equipar/Trocar arma. A arma aparece no token (na mão,
  nas costas, na bainha ou no coldre).
- **Atacar**: com seu token selecionado, botão direito no alvo → 🎯 **Atacar este alvo**.
  - O token avança e golpeia (ou atira), e o dano vai para a ficha.
  - Aparecem efeitos por tipo de dano (cortante, contundente, perfurante, fogo, gelo, elétrico,
    ácido, necrótico, radiante…), sangue e *impact frame* nos golpes fortes.
  - A durabilidade da arma cai a cada golpe.
  - O mestre também tem ☠️ Golpe fatal e 💥 Golpear e quebrar (objetos e paredes).
- **Modo ação** (`F`): 3ª pessoa estilo jogo, com mira presa ao token e câmera atrás do personagem.
  - `Z` alterna para mira livre.
  - Clique ataca ou atira; armas automáticas disparam enquanto o botão estiver segurado.
  - `R` recarrega usando os pentes do **inventário da ficha**.
  - `Q` saca ou guarda a arma.
  - Tiros em paredes deixam marcas e desgastam a estrutura.
- **🎬 Animação** (botão direito no token): 15 animações (golpes, estocada, tiro, conjurar, levar
  dano, esquiva, comemorar, cair…), vistas por todos.

### 🧑‍🎨 Criador de personagem 2D

Botão direito no token → **🧑‍🎨 Criar/editar personagem 2D**. No chão vazio também aparece
"Novo personagem 2D aqui". O criador foi refeito; veja "Personagens pintados" no fim desta seção.

### 🖼️ Billboard com 2 ou 4 lados (qualquer imagem)

Propriedades do token → Mídia → **Lados do billboard**:

- **2 lados**: imagem da frente + imagem das costas, cada uma valendo 180°. Os ângulos são
  editáveis.
- **4 lados**: frente, costas e uma lateral (90° cada). A outra lateral é **espelhada**
  automaticamente, ou você envia uma imagem própria para ela.
- "Espelhar automaticamente" com 1 lado vira o sprite para o lado em que o token anda.

O lado mostrado depende de para onde o token está virado (ele vira na direção em que anda) e de
onde está a câmera.

### 👣 Sons de passos por superfície

Os passos mudam conforme o chão: grama/mato, terra, cascalho/estrada, areia, neve, água, madeira,
pedra, piso/azulejo, metal e carpete.

- A superfície vem do terreno pintado, do material do piso ou da escada, ou do objeto em que o
  token pisa. Você pode forçar nas propriedades do objeto: "Superfície (passos)".
- O chão padrão da cena é configurado em 🗺️ Cenas → "Chão (som dos passos)".
- Todos ouvem os passos de todos os tokens visíveis, em 3D.

### 🔌 Envio direto do Blender / Unity

1. No VTT (mestre): 📁 Biblioteca → **🔌 Conectar Blender / Unity** → **Copiar link**. Guarde o link
   como uma senha; "Gerar outro link" invalida o antigo.
2. **Blender**: instale ou atualize o add-on `tools/blender/vtt_exporter.py`. Na aba VTT (tecla N),
   cole o link em "Link", escolha *Nova cena*, *Na cena atual* ou *Objeto* e clique
   **Enviar para o VTT** ("Testar conexão" confere o link).
3. **Unity**: copie `tools/unity` para `Assets/VTT` (com UnityGLTF ou glTFast instalado). Use
   **VTT > Configurar envio para a mesa…** (cole o link) → **VTT > Enviar cena para o VTT** ou
   **Enviar selecionados como objeto**.
4. Na mesa, o mestre recebe "📥 Blender enviou …" e escolhe como trazer: nova cena, na cena atual
   ou como objeto. Portas, luzes, notas, câmeras e o céu vêm junto.

O link usa o endereço por onde você abriu a mesa: `localhost` funciona no mesmo computador. De outro
computador, abra a mesa pelo link do `npm run share` e gere o link de lá.

### ⚡ Desempenho (mapas grandes)

O preset de cidade colocava **todas as janelas de um prédio no térreo, uma dentro da outra**
(portas e janelas ignoravam a altura do andar), e cada parede recebia os buracos de todos os andares.
Isso foi corrigido: cada porta/janela fica no seu andar, e o gerador de mapas não repete mais
paredes nem objetos.

A renderização também foi otimizada. Numa cidade gerada, o FPS foi de **16 para 135** (sem limite de
quadros); com todos os módulos novos ligados ficou em ~140 na cidade e ~116 na vila.
- **Janelas iguais** são desenhadas de uma vez só (instanciamento); árvores também.
- **Objetos** juntam as peças por material e compartilham materiais.
- **Luzes**: só as mais próximas da câmera ficam acesas (6/8/12/16 conforme a qualidade em
  ⚙️ Ajustes). **Sombras de tochas/lâmpadas**: 0/1/2/3 conforme a qualidade, e só são redesenhadas
  quando algo se mexe perto da luz.
- **Sombras desenhadas uma vez por quadro** (antes eram refeitas em cada passe de efeito).
- **Sem travadas**: os shaders são preparados logo depois que o mapa carrega, em vez de na primeira
  vez que a câmera vê cada objeto (antes havia uma parada de ~1 s).

Se o seu computador for mais fraco, use a qualidade "Média" ou "Baixa" em ⚙️ Ajustes.

### ↩️ Desfazer (Ctrl+Z) e refazer (Ctrl+Y)

- **Ctrl+Z** desfaz a sua última ação nos objetos da cena: criar, mover, girar, editar propriedades,
  excluir (o objeto volta igual).
- **Ctrl+Y** (ou Ctrl+Shift+Z) refaz.
- Várias edições seguidas no mesmo objeto (arrastar o gizmo, mexer num slider) contam como um passo só.
- Guarda as últimas 100 ações de cada usuário. Cada um desfaz só o que ele mesmo fez.

### ⌨️ Atalhos configuráveis

Em ⚙️ Ajustes → **Atalhos de teclado**: clique na tecla de uma ação e aperte a nova
(Backspace limpa, ↺ volta ao padrão). Fica salvo no navegador de cada jogador.

| Ação | Padrão |
|---|---|
| Andar / correr | WASD ou setas / Shift |
| Pular | Espaço |
| Agachar (liga/desliga) | C, ou Ctrl sozinho (Ctrl+Z não agacha) |
| Interagir (escada, veículo…) | E |
| Veículo: farol / buzina / setas / pisca-alerta / sirene | L / H / Z e X / V / J |
| Veículo: freio de mão (carro), pulo (montaria), subir (helicóptero) | Espaço |
| Helicóptero: descer · Avião: picar | Shift |

### 🧭 Gizmo só quando você quer

Selecionar um token ou objeto não mostra mais as setas. Com a ferramenta de seleção, ligue o
**🧭 Gizmo** na barra da esquerda, ou aperte `G` (mover), `R` (girar) ou `B` (escalar). Para só
arrastar o token, deixe o gizmo desligado. Paredes, portas e janelas continuam mostrando as alças.

### 🎥 3ª pessoa: ver através das paredes e clicar melhor

- **Ver através das paredes**: quando uma parede ou objeto fica entre a câmera e o seu personagem,
  abre-se uma **bola transparente** em volta dele. Só na sua tela, e só nos objetos que estão na
  frente.
- **Clicar através do próprio token**: o botão direito e o duplo clique ignoram o próprio token e as
  partes transparentes da imagem de qualquer token. Fica fácil abrir portas logo à frente.
- **Duplo clique só interage**: em 3ª pessoa ele não abre mais a ficha/edição do token (isso fica na
  câmera tática e na livre).
- **Portas**: o colisor padrão do personagem ficou do tamanho de um corpo (raio 0,25 m), e ao
  esbarrar numa quina o personagem desliza para dentro da porta. Não trava mais na entrada.
- **Arma guardada** (nas costas, na cintura): acompanha a direção do personagem.

### 🗡️ Ícones das armas

As armas ganharam ícones desenhados para cada tipo, no lugar da "pistola d'água" do emoji:
espada, katana, machado, martelo, adaga, lança, montante, facão, pistola, revólver, fuzil,
escopeta, submetralhadora, rifle de precisão, arco, besta, cajado, varinha e soco. Armas lendárias
ganham um halo da cor do brilho.

### 🖱️ Botão direito

O menu do navegador não aparece mais por cima do menu do jogo. Ele só abre em campos de texto, para
copiar e colar.

### 🏃 Ações do personagem

Quase tudo fica no **botão direito** (no objeto, no outro token ou no chão), usando o seu token mais
próximo.

- **Pular e agachar**: em 3ª pessoa, Espaço é um pulo de verdade (dá para subir num caixote) e
  agachado você anda mais devagar. No tabuleiro, Espaço faz o token selecionado dar um pulinho que
  todos veem.
- **Sentar**: botão direito em cadeira, banco, sofá, poltrona, trono, toco, fardo de feno, cama… →
  **Sentar**. O personagem vai até o assento livre mais próximo. No próprio token: **Sentar no chão**
  ou **Deitar no chão**. Andar faz levantar.
- **Cama**: Deitar, Dormir (💤), Cochilar (acorda sozinho em ~1 min), Sentar na cama,
  **Esconder embaixo da cama**.
- **Guarda-roupa**: **Esconder no guarda-roupa** (os outros jogadores deixam de receber o seu
  token; você e o mestre o veem translúcido) e **Trocar de roupa** (conjuntos e peças do criador
  de personagem; tokens de imagem comum ganham cores).
- **Desarmado**: Socar, Dar um tapa e Agarrar aparecem no botão direito do alvo quando você está sem
  arma (ou com ela guardada). O soco tira 1d3 da ficha. Quem é agarrado pode **Tentar se soltar**
  (d20 contra d20).
- **Pegar objetos pequenos**: Pegar → o objeto aparece na mão para todos (uma vela ilumina).
  Depois: Largar aqui, Guardar na ficha, ou botão direito no chão → **Arremessar aqui**
  (garrafas e vidro quebram; acertar alguém tira 1d4).
- **Comer e beber**: Dar uma mordida / Dar um gole; comida grande (um frango) diminui a cada
  mordida. Perto de água: **Beber água**. Também dá para comer o que está na ficha
  ("Itens da ficha…"). Só cura se o item tiver valor de cura.
- **Carregar**: botão direito em outro token → Nos braços, No ombro ou Nas costas (cavalinho); um
  de cada vez, corpos inclusive. Objetos grandes (caixote, barril, cadeira) com **Carregar objeto**.
- **Morrer**: botão direito no seu token → **Morrer**. O corpo cai deitado de costas, espirra sangue,
  uma poça se espalha embaixo dele e aparece "VOCÊ MORREU". O token não se mexe mais até o mestre
  usar **Reviver**. Golpes fatais fazem o mesmo.

### 😨 Auras dos NPCs (reações automáticas)

Mestre: botão direito no NPC → **Aura…**. Escolha um tipo (Amedrontador, Forte, Fedorento,
Amigável, Sedutor, Triste, Raivoso, Alegre, Tóxico, Sonolento), o raio (padrão 18 m) e, se quiser,
uma aura diferente para cada jogador. Os personagens dos jogadores dentro do raio mudam a expressão
sozinhos (medo, nojo, sorriso…); tokens de imagem comum mostram um emoji. O mestre vê o círculo do
raio ao selecionar o NPC.

### 🧑‍🎨 Personagens pintados (novo criador)

O criador de personagem foi refeito (botão direito no token → **🧑‍🎨 Criar/editar personagem 2D**,
ou "Novo personagem 2D aqui" no chão vazio).

- O personagem é **pintado no seu navegador** a partir da receita, em **8 direções**, com ~40
  animações (andar e correr acompanham a velocidade, respirar, piscar, agachar, pular, sentar,
  deitar, nadar, dirigir, socar, comer, carregar…) e 12 expressões.
- **Corpo**: base masculina/feminina/andrógina, altura, músculos, peso, ombros, cintura, quadril,
  seios, bumbum, pernas, pescoço e idade.
- **Rosto**: formato, olhos, sobrancelhas, nariz, boca, orelhas, sardas, maquiagem, cicatrizes,
  tatuagens e sigilo paranormal brilhante.
- **Catálogo**: 89 peças de roupa e 23 conjuntos prontos (moderno, medieval, fantasia), 41 cabelos
  (tranças, dreads, black power, raspado…), 10 barbas, 75 acessórios e 21 armas (na mão, na cintura,
  no coldre ou nas costas).
- **Luz**: 5 estilos, incluindo **"Paranormal (vermelha)"**, com contraluz vermelha parecida com a
  da imagem de referência.
- Arraste a pré-visualização para girar; 🎲 cria um personagem aleatório; salve predefinições.
  **Aplicar** coloca no token e põe o retrato na ficha.
- Personagens feitos no criador antigo são convertidos automaticamente.
- A transparência "pela metade" dentro do corpo foi eliminada: só a borda de 1 pixel é suavizada.
- Qualidade e memória usadas ficam em ⚙️ Ajustes.

**Limitações honestas**: a arte é uma pintura digital estilizada, **não** chega ao nível dos
retratos pintados à mão da imagem de referência (de perto o rosto parece um pouco de boneca, as
mãos são simples). As direções trocam entre 8 ângulos fixos, e "deitado" é o desenho de frente
inclinado no chão.

### 🚗 Veículos, montarias e perseguição

📦 Objetos prontos → categorias **Veículos** e **Montarias**: 8 carros (sedã, hatch, esportivo, SUV,
picape, van, viatura, táxi), moto, bicicleta, helicóptero, avião, lancha, veleiro, carruagem e
carroça; cavalos (vários pelos e selas, cavalo de guerra), mula, camelo, lobo gigante e elefante.
Também: **posto de gasolina** (com lojinha 24 h), bomba de combustível, galão e rampa.

- **Entrar/sair**: chegue perto e aperte **E** (ou botão direito → escolha o assento). O motorista
  dirige com WASD; a câmera vai para trás do veículo (roda = zoom).
- **Carros**: portas, capô e porta-malas abrem (dá para ver o interior), farol de verdade (ilumina e
  revela a névoa de guerra), setas, pisca-alerta, luz de freio e de ré, buzina, sirene na viatura,
  derrapagem no freio de mão, rampas e saltos.
- **Combustível**: acaba com o uso. Abasteça clicando na bomba; o galão pode ser comprado/enchido,
  levado no inventário da ficha e despejado em qualquer veículo.
- **Dano**: batidas, armas e explosões amassam a lataria, trincam o vidro, soltam fumaça e fogo; em
  0 PV o veículo explode e vira carcaça queimada. O mestre conserta pelo botão direito.
- **Helicóptero e avião** voam (Espaço/Shift); **barcos** só andam na água; o **veleiro** usa o
  vento da cena.
- **Montarias**: andar, trote e galope conforme a velocidade, pulo, respiração e pastando parado;
  cabem garupas.
- **Perseguição infinita** (aba **🏁 Perseguição**, mestre): escolha estrada, floresta, deserto,
  cidade ou mar e a velocidade; o cenário rola para sempre em volta dos veículos, montarias e
  personagens correndo, com linhas de velocidade e poeira. Use uma área vazia do mapa.

Limitações: enquanto o veículo anda, os outros tokens colidem com a posição onde ele estava
parado; física de avião e barco é simplificada; animais são estilizados.

### 🌊 Água funda, nado e personagens molhados

- **Criar**: botão direito no chão vazio (mestre) → **Criar lago fundo aqui**, **Criar ilha com
  oceano infinito aqui** ou **Desenhar rio** (ferramenta 🏞️: clique os pontos, Enter termina).
  Botão direito numa água → **🌊 Água: profundidade, correnteza, oceano…** (predefinições Poça, Lago,
  Piscina, Rio, Pântano, Mar aberto, Ilha).
- **Nadar**: um token solto na água funda passa a nadar (boiando); no raso ele afunda até o fundo.
  Em 3ª pessoa, Ctrl mergulha e Espaço sobe; a correnteza empurra; dá para subir em margens de até
  ~1,7 m. Debaixo d'água a tela fica azulada e com névoa.
- **Objetos boiam**: barris, caixotes, troncos, caixões… ou qualquer objeto com
  botão direito → **Boiar na água**.
- **Molhado e com neve**: tokens na chuva, na neve, em poças ou na água ficam molhados (mais
  escuros e brilhantes, pingando) ou com neve na cabeça e nos ombros; embaixo de telhado não. Secam
  com o tempo. Botão direito no token → Molhar / Secar.
- ⚙️ Ajustes → **Água e umidade**: efeito embaixo d'água, gotas, cáusticas.

Limitação: o fundo da água é desenhado pelo shader (não existe chão de verdade embaixo).

### 💥 Destruição, fogo e sangue

- **Portas e janelas**: botão direito → **Arrombar (chute)**, **Quebrar o vidro**, **Causar
  dano…**; armas também danificam. A porta destruída cai no chão; o vidro quebrado deixa cacos e
  dá para passar pela janela. **Consertar o vidro** / **Restaurar objeto** desfazem.
- **Desabamento**: quando metade das paredes de um andar cai, tudo o que está em cima (paredes,
  pisos, telhado, móveis) desaba com poeira e tremor, ferindo quem está dentro, em cima e perto.
  Sobra um monte de entulho. **Reconstruir a construção** (botão direito no entulho) refaz tudo.
- **Fogo e explosões**: **Incendiar**, **Apagar fogo**, **Detonar agora**, **Explosão aqui…**. Fogo
  se espalha para coisas inflamáveis (mais devagar na chuva), queima paredes de madeira até caírem
  e fere quem está perto. Barril explosivo, galão de gasolina e botijão explodem em cadeia.
- **Sangue**: golpes espirram sangue na direção do ataque (com som), mancham a parede atrás e o
  chão. As manchas **secam e escurecem** com o tempo e podem sumir (opções na aba
  **💥 Destruição** do mestre). Cada jogador pode esconder o sangue na própria tela.
- **Ferimentos** (corte, tiro, hematoma, queimadura, garra) aparecem desenhados no token.

### 🍂 Natureza: chuva, neve, estações, vento e cel-shading

No painel de iluminação (clique no relógio ☀️):

- **🍂 Estação da vegetação**: um controle de primavera → verão → outono → inverno. As árvores
  florescem, ficam com folhas de outono que caem, ficam peladas e rebrotam; as frutas crescem e
  amadurecem; a grama seca e ganha flores da estação. "Cada árvore com a sua" mantém a estação
  individual.
- **🌬️ Vento global**: força, direção e rajadas. A **Zona de vento** (catálogo, Natureza) sopra ou
  acalma só numa área. Grama, árvores, frutas, **Bandeira**, **Estandarte** e **Varal com roupas**
  balançam.
- **🖌️ Estilo visual**: **Aventura (BOTW)**, **Ghibli (aquarela)** ou **HQ (traço forte)**, com
  luz em faixas, sombras coloridas, contorno e céu pintado. Intensidade e contorno ajustáveis.

Na árvore (botão direito): **Ciclo de vida** (segue a estação, florida, verde, outono, sem folhas,
morta), **Frutas** (maçã, laranja, cereja, pera, limão, ameixa, pêssego, manga, coco, pinha),
**Derrubar as folhas agora** e **Sacudir / bater na árvore**.

- **Chuva** molha tudo que está ao ar livre (chão, telhados, objetos, folhas e grama ficam escuros e
  brilhantes); embaixo de telhados e copas fica seco. Pingos caem das árvores e os passos soam
  molhados.
- **Neve** cobre tudo de branco (telhados, objetos, copas, pinheiros) e a grama afunda. Sacudir ou
  acertar uma árvore com neve derruba neve, e às vezes **soterra** quem está embaixo.
- **Grama**: agora recebe sombra e luz das tochas; altura (0,08–1,6 m) e largura ajustáveis na
  barra do pincel.
- **À noite** a lua projeta sombras; interiores ficam mais escuros, para as tochas fazerem efeito.
- Corrigido o **bug visual da neve** que mudava com a distância/ângulo da câmera.

### 🖌️ Pincel de terreno: o que foi corrigido

- **Rebaixar** fazia buracos escuros com a grade aparecendo: agora o terreno tem chão e borda
  próprios.
- O **primeiro traço** se perdia enquanto o terreno era criado: agora ele é aplicado quando o
  terreno fica pronto.
- O painel de opções cobria o mapa e "comia" os cliques: ficou compacto (a parte de grama e flores
  é recolhível).
- Pintar fora do terreno não fazia nada: agora aparece um aviso, um terreno novo é criado no ponto
  e o botão **📐 Área** aumenta o terreno (apaga a pintura).

### 🏥 Construções, energia, lojas e estabelecimentos

- **Gerador sem becos**: casas e prédios são montados por planta. Toda porta liga dois cômodos,
  todo cômodo é alcançável, a escada sempre chega num corredor, móveis não bloqueiam portas e nada
  sai duplicado. A pré-visualização mostra "✔ caminhos e escadas ok" ou os problemas encontrados.
- **Energia**: construções modernas geradas vêm com um interruptor por cômodo (ao lado da porta) e
  um **quadro de disjuntores** no térreo. Botão direito no interruptor → Apagar/Acender; no quadro →
  **Abrir quadro de disjuntores** (geral e um disjuntor por cômodo; o mestre pode renomear e
  trancar). Aparelhos sem energia apagam a tela/luz. O mestre liga luzes selecionadas a um
  interruptor pelo menu dele.
- **Móveis que abrem**: guarda-roupas, armários, geladeira (com luz), freezer, cômodas, arquivos,
  caixão… Botão direito → Abrir/Fechar e **Ver o que tem dentro** (pegar e guardar itens da ficha).
- **Lojas**: balcões, caixas, vitrines, quiosques, cadeira de barbeiro ou um NPC
  (**Tornar vendedor (NPC com loja)…**). Botão direito → **Comprar** / **Ver o cardápio** /
  **Cortar o cabelo**. O dinheiro sai da ficha (D&D dá troco em moedas, Tormenta20 usa tibares; em
  sistemas sem campo de dinheiro o pedido vai para o mestre aprovar). No barbeiro, o personagem
  pintado muda de corte, cor e barba ("deixar o cabeleireiro escolher" também).
- **Estabelecimentos** (aba 🏗️ Construir, ou 🏠 para pôr no mapa atual): hospital, escola,
  biblioteca, açougue, mercadinho, supermercado, shopping, restaurantes (italiano, japonês, chinês,
  mexicano, brasileiro, árabe, contemporâneo, taverna medieval) e lojas (roupas, armas, joias,
  cabeleireiro, armazém), modernos ou medievais, sempre com vendedor.
- **Comidas**: 23 pratos e bebidas com **vapor animado**; o prato diminui conforme é comido
  (**Repor o prato** no menu).
- **Terror** (🩸 no gerador): mansão, casa pequena ou caminho linear, moderno ou medieval, com
  sangue, destroços, coisas macabras, bilhetes, portas trancadas com a chave em algum lugar,
  energia cortada (ache o quadro de luz), luzes piscando, noite e névoa.

Limitações: estabelecimentos têm 1 andar (só casas e prédios têm escada); o cabeleireiro não muda
tokens que são uma imagem comum; preços de lojas modernas vêm em R$ (o mestre edita).


---

## 🆕 Versão 4 — o que mudou

Esta versão atende aos 87 pedidos da lista "Caludio pt2": desempenho (sem travadas ao criar objetos, na água e em
mapas grandes), personagens e animações refeitos, movimento, veículos, água e pesca, destruição e armas, natureza
e escuridão, construções e terror, comunicação e interface dos jogadores, inventário, regras automáticas, classes
e magias, e personagens a partir de PNG. Abaixo, como usar cada coisa. Detalhes técnicos (APIs, campos novos e
regras de desempenho para quem cria módulos) estão em [`docs/CONTRACTS_V4.md`](docs/CONTRACTS_V4.md) e
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
A situação de cada um dos 87 pedidos, com as limitações, está em [`docs/RELATORIO_V4.md`](docs/RELATORIO_V4.md).


### ⌨️ Atalhos novos (todos configuráveis em ⚙️ Ajustes → Atalhos de teclado)

| Tecla | O que faz |
|---|---|
| **E** | Interagir com o que está à frente (portas, móveis, objetos); perto de um veículo, entrar. **Segure E** para o menu completo |
| **U** | Sair da ação atual (levantar, sair do esconderijo, soltar, sair do veículo…) |
| **O** / **Shift** | Trocar o modo de andar (andar, furtivo, correr) / correr enquanto segura |
| **I** | Mochila (inventário) |
| **L** | Lanterna — dentro de um veículo, faróis |
| **N** | Óculos de visão noturna |
| **G** | Rádio: segure para falar |
| **K** | Celular — dentro de um veículo, liga/desliga o motor |
| **P** | Pescar (lançar/recolher a linha) |
| **1–9** | Habilidades e magias da classe |
| **H**, **Z/X**, **V**, **J**, **B**, **R** | No veículo: buzina, setas, pisca-alerta, sirene, caçamba, laser do elefante psíquico |
| **Ctrl+C / Ctrl+X / Ctrl+V** | Copiar, recortar e colar (mestre) |
| **F2** | Esconder/mostrar o painel da direita |

### ⚡ Sem travadas: criar objetos, olhar para a água e mapas grandes

A placa de vídeo precisa "compilar" um programa (shader) para cada combinação de material, luzes e sombras.
Compilar no meio do jogo trava a tela de meio segundo a vários segundos — era isso que travava todo mundo quando
o mestre criava um objeto. O que mudou:

- **Número de luzes fixo:** criar uma tocha ou um poste mudava a quantidade de luzes da cena e obrigava TODOS os
  materiais a recompilar (≈3 s para todos). Agora o jogo completa com "luzes vazias" até o limite da qualidade, e
  a contagem nunca muda.
- **Objeto novo é preparado antes de aparecer:** cores, sombras e texturas são preparadas em segundo plano, em
  pedacinhos de poucos milissegundos, e o objeto só entra na cena quando está pronto. Na primeira vez que um
  modelo aparece na sessão ele pode surgir 1–2 s depois do clique (e a placa de vídeo pode dar um único soluço de
  ~0,1 s); da segunda vez em diante é instantâneo. Antes: ~5 s de tela parada para todos.
- **Nada troca de shader no meio do jogo:** o "personagem molhado", os ferimentos, o fantasma de quem está
  escondido no guarda-roupa, as magias e os efeitos de destruição já vêm prontos e só mudam valores.
- **Mestre travando ao olhar para a água (qualidade ultra):** os reflexos em tela (SSR) trocavam o material de
  todos os objetos por um instante; a água dava erro nesse momento e a cena inteira ficava presa com o material
  errado, gerando erros a cada quadro. Corrigido, e qualquer passe desse tipo agora sempre desfaz o que trocou. Um
  erro que se repete também não inunda mais o console (no máximo 1 aviso a cada 5 s).
- **Mapas grandes (cidade):** a cena inteira era desenhada até 6 vezes por quadro. Agora as posições são calculadas
  1 vez por quadro, os reflexos SSR só rodam quando há água/objeto refletivo na tela, a água reaproveita a
  profundidade do sombreamento de cantos (GTAO) e a sombra do sol só é redesenhada quando algo muda. Cidade média
  com rio: ultra de ~32 para ~19 ms por quadro; alta de ~24 para ~14 ms.
- **Proteção automática:** se o FPS ficar abaixo de 20 por 4 segundos com os reflexos SSR ligados, eles se
  desligam nesta sessão com um aviso (religue em ⚙️ Ajustes → Gráficos).
- **Chão branco** (terreno sumindo com muitas sombras) corrigido: o terreno usava texturas demais para a placa de
  vídeo; agora usa 3 em vez de 9.

Regra para quem for criar módulos: não troque o shader de algo que já está na tela — prepare antes e ligue o
efeito por um valor (veja `docs/CONTRACTS_V4.md` §4).

### 🫧 Telhados ficam: bolha transparente em todas as câmeras

Ao entrar numa casa, o telhado e os andares de cima **não somem mais**: uma **bolha transparente**
abre em volta do seu personagem sempre que algo (telhado, parede, andar de cima, janela, objeto)
fica entre a câmera e ele — na 3ª pessoa, na câmera tática e na livre. Vale para o token seguido,
o selecionado ou o seu.

- No seletor de andar (canto inferior esquerdo) o botão **🫧 / 🏠** troca o modo: 🫧 bolha (padrão)
  ou 🏠 esconder o telhado e os andares de cima como antes. Mesmo escondido, o telhado **continua
  fazendo sombra**: a luz do sol/lua não entra mais dentro da casa.
- Os números do seletor (T, 1, 2…) continuam cortando tudo acima do andar escolhido (bom para o
  mestre editar).

### 🪜 Escadas e interações em 3ª pessoa

- **Subir a escada** agora é uma caminhada pelos degraus (com passos), e a câmera **acompanha**:
  em 3ª pessoa ela continua atrás do personagem; nas outras câmeras o foco sobe junto.
- **Tecla E para tudo**: em 3ª pessoa, o objeto mais próximo à frente do seu personagem aparece
  como "**E — Abrir a porta**", "E — Abrir a geladeira", "E — Sentar"… Aperte **E** para a ação
  principal e **segure E** para abrir o menu completo daquele objeto (todas as ações). Funciona com o
  token que você controla (o seu ou o selecionado, para o mestre).

### 🧍 Arrastar o token com o mouse

- Arrastar agora é **andar pelo chão**: o token não "levanta" mais, faz a animação de **correr** e
  os passos soam.
- **Levitação ao arrastar** (mestre, nas propriedades do token → Mestre): **1** = preso ao chão
  (só sobe degraus), **10** = passa por cima do que for mais alto — útil para pôr jogadores no 2º
  andar ou no telhado de um prédio. Segurar **Alt** (mestre) ainda atravessa paredes.
- A **régua automática** do arrasto só aparece durante o **combate por turnos**.

### 💡 Personagens com luz e sombra de verdade

Os tokens não brilham mais sozinhos: escurecem à noite e em lugares escuros, ficam iluminados perto
de tochas e lâmpadas e **recebem as sombras** de prédios, árvores e paredes, direcionais a cada fonte
de luz. (Se quiser um token que brilha, ajuste "brilho" nas propriedades.)

### ✨ Luzes que não piscam ao mover a câmera

O jogo acende só as luzes mais próximas (orçamento por qualidade). Antes, ao girar a câmera, luzes
apagavam e acendiam de repente; agora as que estão no limite **diminuem e aumentam suavemente**.

### 📋 Copiar, recortar e colar

**Ctrl+C** copia, **Ctrl+X** recorta e **Ctrl+V** cola onde está o mouse (mestre): objetos, tokens,
paredes, construções inteiras — mantendo a disposição e levando junto luzes/fogo dos objetos.
Também pelo botão direito (Copiar / Recortar / "Colar aqui"). Dá para colar em outra cena.

### ♟️ Lista de tokens (mestre)

Aba **♟️ Tokens**: todos os personagens e tokens da cena, com busca e filtros (jogadores, NPCs,
em veículos, ocultos, mortos). Clique para selecionar e levar a câmera; ⭐ segue em 3ª pessoa; 🙈
oculta/mostra. Mostra quem está dentro de qual veículo ou móvel — fica fácil selecionar quem está
num carro.

### 🖱️ Menu do botão direito sempre dentro da tela

O menu abre para cima/esquerda quando não cabe e, se tiver muitos itens, ganha rolagem. Nunca mais
some no canto inferior.

### 🎬 Câmera de todos nas costas de um token

"Levar a câmera de TODOS para as costas deste token" agora só **olha** (modo espectador): o mestre
não passa a controlar o token. Para controlar, use "Câmera em 3ª pessoa".

### 🔐 Permissões dos jogadores

- O jogador **nunca apaga tokens** (nem os próprios).
- **Token morto** só o mestre move.
- O jogador só mexe nos tokens dos quais é dono (ou que o mestre liberou em "Definir donos").
- **Personalização**: em ⚙️ Ajustes → Mesa, "Jogadores podem personalizar seus tokens" libera ou
  trava para todos; no botão direito do token o mestre pode **Travar aparência** de um token
  específico.

### 🧑‍🤝‍🧑 Interface enxuta dos jogadores

Por padrão, os jogadores veem só **Chat, Fichas, Diário, Inventário e Ajustes**, sem a barra de
ferramentas (o mestre libera tudo em ⚙️ Ajustes → "Jogadores veem todas as abas e ferramentas").
O **🎙️ microfone** fica na barra superior para todos, e as opções de voz também estão em ⚙️ Ajustes.
**F2** (ou ⇥) esconde o painel da direita.

### 🚗 Ninguém fica preso numa ação

Se o mestre apaga um carro, montaria, cadeira, cama ou objeto com alguém usando, o personagem volta
ao normal automaticamente (não fica "dirigindo" o nada).

### 🧍 Personagens pintados: anatomia e animações novas

- **Corpo e rosto refeitos:** ombros e braços passam por trás ou pela frente do tronco conforme a pose (acabou o "braço sempre na frente"), mãos com dedos de verdade (punho na corrida, mão aberta no pulo, agarra ao escalar), pescoço visível que acompanha a cabeça ao correr e agachar, pelve e joelhos sem "juntas de boneco", rosto com crânio, maxila, olhos com íris e cílios, nariz e lábios com volume.
- **Pés vivos:** ao andar, os pés ficam plantados no chão (calcanhar → planta → ponta) e o quadril sobe e desce; nada de deslizar.
- **Andar, furtivo e correr bem diferentes:** a corrida tem fase de voo e punhos fechados; o furtivo vai na ponta dos pés, agachado, olhando em volta.
- **58 animações**, inclusive: pulo completo (impulso → no ar → pouso), bêbado e tombo, escalar e ficar pendurado, montar e desmontar, entrar e sair do carro, skate, lançar e recolher a vara de pesca, fúria, magia grande, arremessar granada, virar a mesa, levantar do chão e cozinhar.
- **Lanterna na mão, na cabeça ou no peito** aparece no desenho, e **membros perdidos** viram um toco com sangue.
- **Épocas novas no criador:** **Japão feudal** (samurai de armadura, daimyō, ronin, guerreiro oni, ninja, onna-musha, nobre de quimono, mascarado kitsune — com kabuto, máscaras oni/menpō/kitsune, katanas, naginata, yumi) e **Cyberpunk** (netrunner, samurai de rua, executivo corporativo, punk neon, mercenário, ídolo holográfico — com implantes, braço mecânico, visores e cabelo neon). Escolha a época ao lado de "Aleatório".

Limitação honesta: continua sendo pintura procedural — lê como ilustração semi-realista estilizada; cabelo cacheado claro ainda parece "contas" e o rosto de 3/4 é um pouco chapado.

### 🏃 Movimento: pulo pela ficha, passos, escalada e bebedeira

- **Altura do pulo pela ficha:** usa a maior entre Atletismo e Acrobacia (0,95 m + 6 cm por ponto, de 0,55 a 2 m). Agachado, carregando alguém ou bêbado pula menos. O pulo não fica mais "preso" no ar.
- **Modos de andar:** **O** alterna andar / furtivo / correr (Shift também corre); o modo aparece num aviso na tela.
- **Passos de verdade:** cerca de 20 sons diferentes por piso (pedra, cerâmica, madeira, metal, carpete, grama, terra, cascalho, areia, neve, água rasa, lama), sem repetir, no ritmo da animação e conforme o calçado (descalço, tênis, bota, salto, armadura). Piso molhado, poça e roupa encharcada são camadas separadas — e os passos furtivos são baixinhos. Em ⚙️ Ajustes → "👣 Passos": volume e prévia de cada piso.
- **Sempre há uma saída:** o menu do token mostra primeiro como sair da ação atual (levantar, sair do esconderijo, soltar, sair do veículo…). **U** sai da ação mais importante; "Destravar" volta tudo ao normal.
- **Pular a janela:** aberta ou quebrada — Espaço de frente para ela (3ª pessoa) ou botão direito → "Pular a janela".
- **Escalada estilo Breath of the Wild:** empurre contra a parede ou aperte Espaço de frente para ela; W/S sobe e desce, A/D anda de lado, Espaço dá impulso, C solta. Gasta **fôlego** (roda na tela); sem fôlego, cai. Na chuva e na neve escorrega. O mestre define o quanto cada parede/objeto é escalável ("🧗 Escalabilidade…") e o fôlego de cada token ("🫁 Fôlego…").
- **Bebedeira:** quanto mais bêbado, mais o personagem cambaleia, troca os controles de vez em quando e chega a cair.
- **Dentro de veículos** Espaço e C não mexem mais no assento.

Limitações: escalada só em faces planas (não contorna quinas); queda não dá dano automático (só avisa no chat).

### 🚗 Veículos e montarias

- **Entrar/sair:** E — o personagem anda até a porta e entra com animação (a porta abre e fecha). Dentro, as teclas passam a ser do veículo.
- **Dirigir:** W/S/A/D; Espaço é o freio de mão; Shift+A/D faz cavalo de pau. Na moto, Shift+W empina. L faróis, H buzina (segure para buzinar longo), Z/X setas, V pisca-alerta, J sirene, K liga/desliga o motor, B bascula a caçamba, R dispara o laser do elefante psíquico.
- **Chaves:** cada veículo tem a sua; sem ela o motor não liga. O mestre entrega a chave (ou uma cópia) pelo botão direito no veículo; "Usar" a chave no inventário tranca e destranca de longe.
- **Perícia ao volante:** vem da ficha (Dirigir/Pilotar) ou do valor de 0 a 10 que o mestre põe no token. Perícia baixa faz o carro derrapar e o avião puxar para os lados.
- **Buzinas:** 14 opções por veículo ou um áudio importado. Caminhões têm buzina a ar, freio a ar e bip de ré. Os motores são sintetizados por tipo (4/3 cilindros, V6, V8, diesel, moto, avião, popa, rotor), com partida, troca de marcha e pneu cantando.
- **Janelas e porta-malas:** cada vidro trinca e estilhaça com tiro ou batida. Porta-malas, caçamba e alforje guardam itens; na caçamba e na carroceria a carga aparece em tamanho real, e a caçamba basculante despeja tudo atrás do caminhão.
- **Painel do mestre "🚗 Veículos":** faróis que tremem e falham (controle para a cena toda e zonas de interferência).
- **Novos no catálogo:** caminhão baú, caçamba e carroceria; skate (W rema, Espaço ollie, Shift manual); elefante psíquico de guerra (flutua, Espaço/Ctrl sobe e desce, atira lasers pelos olhos).

Limitações: o vidro estilhaçado some (não ficam cacos na moldura); quem fica de pé na caçamba não é levado junto — use os assentos da caçamba (E); a carga não aparece dentro de porta-malas fechado.

### 🌊 Água, poças e pesca

- **Profundidade de verdade:** lagos, rios, mares e piscinas com profundidade ganham fundo e paredes reais — seixos no rio, areia e corais no mar, azulejo, escada e luzes na piscina, lama no pântano — com cáusticas e vida submersa. Mergulhe (em 3ª pessoa: Ctrl desce, Espaço sobe) para ver o fundo, os tokens nadando e os objetos que afundaram. Botão direito na água → "Água: profundidade, correnteza…" escolhe o tipo, a margem orgânica e a transparência.
- **Gerador de cenários:** opção "Água" (rio com pontes onde cruza a rua, lago com píer, mar com praia, ilha, piscinas no quintal), sem cobrir paredes nem tokens.
- **Poças:** com chuva aparecem poças que refletem o céu e espirram quando alguém pisa; o mestre também pode pôr "💧 Poça d'água" pelo catálogo. Personagens molhados escurecem de leve e só começam a secar quando param de se molhar — o tempo fica em ⚙️ Ajustes → Água.
- **Pesca:** com uma vara de pesca (inventário ou catálogo), perto da água, aperte **P** ou use "🎣 Pescar". Espere a boia afundar, aperte Espaço/clique na hora do "❗" e segure para recolher — solte quando a tensão ficar vermelha. Os peixes variam com o tipo de água, a hora e a chuva; o que você pesca vai para o inventário como ingrediente. Todos veem a linha, a boia e a fisgada.

Limitações: olhando de cima, o chão padrão cobre a decoração do fundo (o fundo aparece pelo próprio shader da água); a linha de pesca tem 1 px; o servidor confia no resultado do minigame.

### 💥 Destruição, armas e gore

- **Janelas destrutíveis:** tiros, golpes e explosões trincam o vidro, depois estilhaçam, e por fim a moldura cai (o vão fica livre para passar). Se a parede cair, as portas e janelas dela caem junto — nada fica flutuando. Botão direito: "Quebrar o vidro", "Arrancar a moldura", "Destruir a janela inteira", "Reconstruir".
- **Fogo e explosão:** botão direito num objeto, parede ou porta → "Fogo e explosão…" (mestre): marque se é **inflamável** (e quão fácil pega fogo) e se é **explosivo** (quantos segundos depois de pegar fogo ele explode, raio e potência). O fogo se espalha pelo que é inflamável.
- **Explosivos** (aba 🗡️ Arsenal): granada, molotov (deixa poças de fogo), dinamite, C4 (gruda e detona com X), granada de fumaça, bazuca e lança-foguetes. Na mira livre aparece o arco pontilhado da trajetória e o raio. O teste de arremesso da ficha decide se o explosivo cai onde você quis.
- **Precisão por token (0 a 10, mestre):** quanto maior, menos a mira abre com o coice e mais acertos.
- **Sons de armas:** tiros de pistola, revólver, fuzil, submetralhadora, escopeta, sniper, arco e besta, com eco de rua ou de sala, recargas (pente, ferrolho, tambor, cartuchos) e explosões.
- **Munição:** o mestre entrega caixas, pentes, granadas e foguetes ("📦 Dar munição / explosivos…"). A recarga usa o calibre certo: o pente troca inteiro (o velho volta para a mochila) e a caixa completa só o que falta.
- **Desmembramento:** o mestre liga por token. Golpes cortantes fortes ou explosões em quem está morto ou quase morto arrancam um membro, que voa com física e fica no chão; o toco jorra sangue. O mestre também arranca e restaura pelo menu.
- **Mais gore:** jatos e névoa de sangue, pedaços, rastros de quem anda muito ferido, sangue escorrendo na parede. A intensidade fica na aba 💥 e cada jogador pode esconder o sangue em ⚙️ Ajustes.
- **Escrita de sangue e spray (ferramenta 🎨):** escreva com sangue em paredes e chão (texto editável, 9 fontes, escorridos, mão tremida), borrife tinta com cor, força e tamanho, ou tinja um objeto inteiro. Os jogadores só usam o spray se o mestre liberar.

Limitações: os membros arrancados ficam só alguns minutos no chão; em imagens comuns (não bonecos) o recorte do membro é aproximado; as fontes dependem das instaladas no computador.

### 🌿 Natureza, escuridão e filtros

- **Árvores:** na primavera florescem em várias cores (por espécie, "Variadas" ou uma cor para todas no painel 🌿; ou "Cor das flores" no botão direito da árvore). No verão dão frutas maduras na borda da copa: botão direito para **colher** (vai para o inventário), **comer do pé** ou **pegar sementes**. As frutas colhidas voltam com o tempo.
- **Plantar:** use a semente pelo inventário ou clique com o botão direito no chão ("Plantar semente aqui"). A muda cresce com o relógio do servidor; o mestre pode "Fazer crescer agora".
- **Folhas no chão:** no outono caem e formam montinhos sob cada árvore, com a cor da estação. O mestre pode "Derrubar as folhas agora" ou "Varrer as folhas".
- **Escuridão (🕒 Iluminação):** o controle "Escuridão" vai do normal ao **breu total** (Normal / Escuro / Muito escuro / Breu total). No breu só iluminam as luzes de verdade: casas, postes, tochas, lanternas e faróis. "Preset Terror" monta uma noite de terror com vinheta forte que "respira".
- **Filtros por cena:** cel-shading, Aventura (BOTW), Studio Ghibli, HQ com retícula, pixel art retrô, preto e branco, noir, sépia, quente, frio, cinema, sonho, filme antigo, VHS, distorcido, terror, lua de sangue e visão noturna.
- **Efeitos de tela pessoais:** óculos de visão noturna, bebedeira e a visão debaixo d'água mudam só a tela de quem está passando por aquilo.
- **Chão branco corrigido:** o terreno usava texturas demais para a placa de vídeo com muitas sombras e sumia; agora usa 3 em vez de 9.

Limitação: a primeira vez que começa a chover ou nevar numa sessão ainda compila alguns shaders do clima (uma única vez).

### 🏗️ Construções, portas e terror

- **🌏 Temas no gerador:** Japão feudal (casas de shoji e tatame, dojo, santuário com torii, pagode, jardim zen, cerejeiras), Tóquio moderno (konbini, izakaya, máquinas de bebida, fios nos postes, letreiros em kanji) e Cyberpunk (avenida molhada, neon animado, hologramas, drones, ripperdoc, hotel-cápsula). Os NPCs gerados se vestem conforme a época.
- **Água no gerador:** rio, lago, mar, piscinas ou ilha (ver 🌊 Água).
- **🖼️ Planta de imagem:** envie um PNG/JPG de planta baixa — as linhas escuras viram paredes, os vãos viram portas, as regiões fechadas viram cômodos mobiliados, azul vira água e verde vira grama. A escala (px por metro) é estimada sozinha e pode ser ajustada; veja a prévia e clique em "Criar mapa da planta" (dá para usar a imagem como chão).
- **🚪 Portas:** 13 modelos (madeira, velha que range, metal, vidro, de correr, automática de shopping, dupla, shoji, fusuma, portão, cela, de enrolar, vai-e-vem), cada um com animação e som próprios. Com a ferramenta 🚪, clique perto de uma parede para encaixar ou longe para deixar solta. Botão direito → Configurar: lado de correr, sensor automático, raio e velocidade. As automáticas abrem sozinhas quando alguém chega perto e fecham depois.
- **Tudo mobiliado:** cada cômodo gerado ganha mobília; geladeiras têm comida, e armários, gavetas, cofres, fornos e lixeiras guardam itens (abrir mostra o inventário, com som próprio de cada móvel).
- **🩸 Decorar (terror):** sujeira, rachaduras e mofo, destruição, sangue e monstros animados (rastejante, alto sem rosto, enforcado, cão esfolado…) num cômodo ou no cenário inteiro, mais um botão "Mais sombrio". "↶" desfaz.
- **⚡ Quadro de luz e gerador:** o quadro só funciona com **2 cilindros de energia** encaixados (nos mapas de terror eles estão escondidos pelos cômodos). Na janela do quadro, ligue ou desligue cada cômodo; o mestre tranca os que os jogadores não podem mudar. O gerador vibra e ronca em 3D quando está ligado.

Limitações: cidades mobiliadas têm de 700 a 1.150 entidades e pesam mais; na planta de imagem, paredes curvas viram retas e o tipo de cômodo é estimado pela área.

### 📡 Comunicação e interface do jogador

- **Interface enxuta do jogador:** o jogador vê só Chat, Fichas, 🎒 Inventário, 📖 Diário e Ajustes (o mestre pode liberar a interface completa). F2 esconde o painel lateral.
- **Voz por proximidade:** com o microfone ligado (🎙️), você ouve os outros pela posição dos tokens. Paredes, portas e janelas fechadas e andares abafam a voz — quanto mais paredes e mais longe, mais abafada; fora do alcance (30 m, ajustável) não se ouve. O mestre sem token é o narrador (todos ouvem limpo) ou fala pela boca de um NPC ("Falar por este token").
- **Eco por ambiente:** na aba 📡 Comunicação, escolha o ambiente de voz da cena (caverna, masmorra, cânion, igreja, banheiro, debaixo d'água…) ou desenhe zonas com a ferramenta 🗣️.
- **📻 Rádio (segure G para falar):** item do inventário ou aparelho no mapa, com canal. Quem está no mesmo canal ouve de qualquer distância, com chiado de rádio; quem está perto de um rádio ouve a voz saindo dele.
- **📱 Celular:** cor e papel de parede, contatos por número, mensagens e fotos (ficam salvas até alguém apagar a conversa) e ligações com viva-voz. O mestre responde pelos celulares dos NPCs.
- **📶 Zonas de sinal:** sem sinal, interferência (chiado e cortes) ou antena — separado para rádio e celular. Cada cena define se tem sinal.
- **📖 Diário:** anotações privadas dos jogadores e entradas do mestre com permissão por jogador (nenhuma, ler, editar), imagens e links para cenas, tokens e fichas. "📢 Mostrar" abre a entrada na tela dos jogadores.
- **🎒 Inventário:** sua mochila e os veículos ou baús que o mestre vinculou a você — você vê de longe, mas só pega, guarda ou usa a até 2 m.

Limitações: a voz é ponto a ponto (cada um recebe o áudio de todos e o próprio navegador decide o que tocar); andares são estimados pela altura; ligação só entre dois celulares.

### 🎒 Inventário, contêineres e itens

- **Mochila**: tecla **I** (ou a aba 🎒 Inventário). Grade de slots com pilhas: arraste entre
  inventários (Shift move 1, Alt move metade, duplo clique usa ou transfere). Soltar no chão cria um
  saco; soltar em outro personagem perto entrega o item.
- **Todo armário, baú, geladeira e veículo tem inventário** (o porta-malas, a caçamba ou o alforje
  da montaria). Só dá para mexer **a até 2 m** do objeto — ou se o mestre **vincular** aquele
  inventário ao jogador. Trancado, só com a chave certa. O mestre edita o número de slots, o peso
  máximo, o nome e quem está vinculado.
- **Inventário da ficha** aparece junto e os itens passam de um para o outro sem perder dados.
- **Lanterna**: equipe e ligue (tecla **L**, fora de veículos). Na mão esquerda/direita, na cabeça,
  no peito ou presa na arma, com a cor que você quiser. Ilumina em cone, faz sombra, enfraquece
  quando a pilha acaba e **falha** conforme o desgaste (o mestre ajusta de 1 = muito desgastada a
  10 = nova; o jogador vê a dica). Pilhas são itens que se trocam.
- **Óculos de visão noturna** (tecla **N**): liga/desliga por token, com bateria e efeito verde só
  para quem usa.
- **Bebidas**: cada uma tem **teor alcoólico** (slider) e cada personagem tem **resistência ao
  álcool** (mestre). Quanto mais bebe, mais bêbado: estágios no chat, andar cambaleando, tela
  embaçada e, no limite, cair.
- **Poções**: cura, dano, regeneração, veneno por tempo, bônus e penalidades na ficha, antídoto,
  visão no escuro, sobriedade — com partículas e aura da cor da poção.
- **Receitas (estilo Breath of the Wild)**: perto de fogueira, fogão, forno ou panela, junte até 5
  ingredientes. Frango + Maçã = Espetinho de maçã; qualquer coisa com sapo = Gororoba podre. A
  qualidade dos ingredientes melhora o prato. O mestre edita o livro de receitas; o jogador vê as
  que já descobriu.
- **Munição**: caixas por calibre e pentes que se carregam com a munição do mesmo calibre (o
  mestre entrega).

Limitação: o inventário de um token chega ao navegador de quem vê o token (a interface não mostra,
mas um jogador técnico conseguiria ler).

### 🎲 Testes automáticos ao agir

Ao tentar uma ação, o jogo **rola a perícia certa da ficha** e mostra "✅ Sucesso / ❌ Falha (CD)"
no chat — em D&D 5e, Tormenta20, Ordem Paranormal, Call of Cthulhu (porcentagem e níveis de
sucesso) e sistemas criados pela mesa.

- Exemplos: **Arrombar** porta = Força; **Esconder** no guarda-roupa = Furtividade; **Agarrar** e
  **Tentar se soltar** = Atletismo/Acrobacia contra o oponente; **Arremessar** = pontaria (falhou,
  cai longe); **Forçar a fechadura** e **Furtar** o que alguém segura = Prestidigitação/Ladinagem/
  Crime; escalar, pular, dirigir, pilotar e beber também usam a ficha.
- Aba **🎲 Regras** (mestre): liga/desliga o teste de cada ação, CD padrão, qual perícia usar,
  rolagem pública/oculta/às cegas e se o jogador clica "🎲 Rolar" ou é automático. "Conferir uma
  ficha" mostra como cada perícia rola para um token.
- Sem ficha (ou com o teste desligado), a ação acontece sem rolar.

### 🙃 Virar a mesa (como no Tabletop Simulator)

O mestre libera em **🎲 Regras → Mesa para o alto** (raio, força, tokens sim/não, tempo de espera).
Liberado, o jogador vê o botão **🙃** (ou botão direito / atalho): objetos soltos, tokens e dados
voam com física e caem espalhados — igual para todos — e o personagem faz cara de bravo. O mestre
tem **↩ Voltar tudo ao lugar**.

### 🎭 Classes e magias

Escolha um estilo de jogo — **D&D 5e Medieval, Cyberpunk, Ronin/Samurai/Ninja, Agente Secreto ou Terror Moderno** — e uma das **32 classes** ao criar a ficha (ou depois, pelo botão "🎭 Classe" da ficha ou pela aba "🎭 Classes"). A classe fica ligada ao token e funciona com qualquer sistema de ficha: recursos (espaços de magia, fúria, ki, RAM, munição, chakra, ofudas…), habilidades e magias com custo, alcance, alvos, ataque ou resistência e dano/cura em fórmula — 143 ao todo.

- **Usar:** botão direito no token, barra de habilidades à direita (teclas 1–9) ou a janela da classe. Clique nos alvos no mapa (clicar de novo no mesmo alvo manda mais um projétil) ou escolha o ponto/direção, com prévia da área; Enter confirma, Esc cancela. Alvos marcados com T são usados direto.
- **Rolagens automáticas:** ataque contra a Defesa/CA do alvo, resistência pela ficha de cada alvo, crítico dobra os dados; o dano/cura e as condições entram no instante do impacto da animação, com cartão no chat.
- **Animação em todas as magias, vista por todos:** mísseis teleguiados (orbes, shurikens, kunais, flechas, ofudas), raios, correntes, bolas de fogo, cones, linhas, ondas, curas, escudos, auras, invocações, teleportes, fumaça, invasões digitais, disparos de sniper, maldições…
- **Fúria do bárbaro:** o personagem puxa o ar, grita, faz uma onda de choque e entra numa aura vermelha estilo anime (chamas, faíscas, pedras flutuando), com expressão de raiva, respiração ofegante com vapor e tremor de câmera para quem está perto. Há também auras de ki, sagrada, guardiões espirituais orbitando, escudos e mais.
- **Mestre:** na aba 🎭, ajuste cada magia — tamanho, área, cor, nº de alvos, nº de projéteis, partículas, duração, CD — com pré-visualização (ex.: Mísseis Mágicos com 6 mísseis num alvo só). Vale na hora para todos.
- Descansos curto/longo recuperam os recursos; efeitos persistentes terminam sozinhos (tempo ou rodadas de combate) ou no ✕.

Limitações: invocações são só visuais (não viram tokens com PV); a magia usa o menor espaço livre do nível dela ou acima (sem escolher círculo maior).

### 🖼️ Personagem a partir de um PNG

No criador de personagens, clique em **🖼️ Importar PNG** (ou, no token, botão direito → **Personagem a partir de PNG**).

1. **Imagem:** um PNG de corpo inteiro, de frente. O fundo sai sozinho; se precisar, use a borracha, a varinha, o restaurar ou o pincel.
2. **Esqueleto:** confira as 17 juntas e arraste as que estiverem fora do lugar (rosa = lado esquerdo do personagem). Marque "saia/vestido/manto longo" se for o caso. O **pincel de partes** diz se um pedaço é do corpo, de um braço ou de uma perna.
3. **Prévia:** o boneco 3D aparece animado nos 8 lados, com as mesmas animações dos personagens do criador.
4. **Ajustes:** cor (brilho, contraste, saturação, matiz, tingir), volume (tronco, cabeça, membros, perfil) e altura.
5. **Costas e lado:** gerados a partir da frente, ou envie as suas imagens — com uma imagem de perfil os lados ficam fiéis.
6. **Acessórios:** chapéus, óculos, máscaras, colares, capas, cintos, pulseiras e armas do catálogo, presos aos ossos.

O personagem vira um token que anda, corre, senta, deita, ataca e morre como os demais. O mestre pode travar a aparência do token.

Limitações honestas: a frente é a sua imagem pixel a pixel, mas costas, lados e ¾ são reconstruídos a partir de uma única vista (sem imagem de lado, o perfil não tem o desenho do rosto). Mãos da mesma cor da roupa, braços cruzados ou poses que não são de frente pedem conferência manual (o assistente avisa). Não há expressões faciais nem dedos animados.
