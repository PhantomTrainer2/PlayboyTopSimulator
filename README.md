# 🎲 PlayboyTop Simulator — Mesa Virtual 3D para RPG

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

No Windows, o jeito mais fácil: dois cliques em **`PlayboyTop Simulator.exe`** — ele confere o Node.js, instala o que falta na 1ª vez, liga a mesa, abre o navegador e (com o `cloudflared` instalado) já abre o link de internet, que aparece pronto em **✉️ Convidar**. Passo a passo para o mestre e para os jogadores: **[`Guia de uso.txt`](Guia%20de%20uso.txt)**. (O `iniciar.bat` continua funcionando; para recompilar o .exe: `powershell -ExecutionPolicy Bypass -File tools/launcher/build.ps1`.)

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
| Mover câmera / girar a câmera tática e isométrica | `W A S D` (setas) / `Ctrl+←` `Ctrl+→` |
| Câmeras: tática, isométrica, 3ª pessoa, livre | `1` `2` `3` `4` |
| Selecionar / régua / área de efeito / ping | `;` / `M` / `'` / `/` (teclas físicas; no teclado ABNT2 aparecem como `Ç` / `M` / `~` / `;`) (ou Alt+clique; Shift centraliza todos) |
| Marcar alvo (com o mouse sobre o token) | `T` |
| Gizmo mover / girar / escalar | `Insert` / `Home` / `End` (ou 🧭 Gizmo na barra da seleção) |
| Desfazer / refazer | `Ctrl+Z` / `Ctrl+Y` |
| 3ª pessoa: pular / agachar / interagir (escada, veículo) | `Espaço` / `Ctrl` / `F` (todos editáveis em ⚙️ Ajustes) |
| Ocultar/mostrar (mestre), excluir, duplicar | `Num .`, `Del`, `Ctrl+D` |
| Atravessar paredes ao arrastar (mestre) / soltar sem grade | segurar `Alt` / `Shift` |
| Esconder a interface | `F1` |
| Painel de iluminação (hora, céu, filtros) | clique no relógio ☀️ da barra superior |
| Modo ação com arma (atacar/atirar) | `5` (dentro: `7` mira livre, clique ataca, `6` recarrega, `Tab` saca/guarda, `8` detona, `Esc` sai) |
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
- **Modo ação** (`5`): 3ª pessoa estilo jogo, com mira presa ao token e câmera atrás do personagem.
  - `7` alterna para mira livre.
  - Clique ataca ou atira; armas automáticas disparam enquanto o botão estiver segurado.
  - `6` recarrega usando os pentes do **inventário da ficha**.
  - `Tab` saca ou guarda a arma.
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
| Agachar (liga/desliga) | Ctrl sozinho (solto sem combinar; Ctrl+Z não agacha) |
| Interagir (escada, veículo…) | F |
| Veículo: farol / buzina / setas / pisca-alerta / sirene | L / H / 9 e 0 / - / J |
| Veículo: motor / caçamba | = / \ |
| Habilidades de classe 1–6 | Q E Z X C V |
| Modo ação: ligar / sacar-guardar / recarregar / estilo / detonar | 5 / Tab / 6 / 7 / 8 |
| Câmeras tática / isométrica / 3ª pessoa / livre | 1 / 2 / 3 / 4 |
| Girar a câmera tática/isométrica | Ctrl+← / Ctrl+→ |
| Flip (Ctrl no ar depois do pulo, ou Ctrl+Espaço) | Ctrl+Espaço |
| Veículo: freio de mão (carro), pulo (montaria), subir (helicóptero) | Espaço |
| Helicóptero: descer · Avião: picar | Shift |

### 🧭 Gizmo só quando você quer

Selecionar um token ou objeto não mostra mais as setas. Com a ferramenta de seleção, ligue o
**🧭 Gizmo** na barra da esquerda, ou aperte `Insert` (mover), `Home` (girar) ou `End` (escalar). Para só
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

- **Entrar/sair**: chegue perto e aperte **F** (ou botão direito → escolha o assento). O motorista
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
| **F** | Interagir com o que está à frente (portas, móveis, objetos); perto de um veículo, entrar. **Segure F** para o menu completo |
| **U** | Sair da ação atual (levantar, sair do esconderijo, soltar, sair do veículo…) |
| **O** / **Shift** | Trocar o modo de andar (andar, furtivo, correr) / correr enquanto segura |
| **I** | Mochila (inventário) |
| **L** | Lanterna — dentro de um veículo, faróis |
| **N** | Óculos de visão noturna |
| **G** | Rádio: segure para falar |
| **K** | Celular |
| **=** | Veículo: liga/desliga o motor |
| **P** | Pescar (lançar/recolher a linha) |
| **Q E Z X C V** | Habilidades e magias da classe (1–6; os slots 7–9 ficam sem tecla até você escolher uma) |
| **1 2 3 4** | Câmeras: tática, isométrica, 3ª pessoa, livre |
| **5** / **Tab** / **6** / **7** / **8** | Modo ação: ligar/desligar / sacar-guardar a arma / recarregar / trocar o estilo / detonar |
| **H**, **9/0**, **-**, **J**, **\**, **R** | No veículo: buzina, setas, pisca-alerta, sirene, caçamba, laser do elefante psíquico (R = ataque de animal) |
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
- **Tecla F para tudo**: em 3ª pessoa, o objeto mais próximo à frente do seu personagem aparece
  como "**F — Abrir a porta**", "F — Abrir a geladeira", "F — Sentar"… Aperte **F** para a ação
  principal e **segure F** para abrir o menu completo daquele objeto (todas as ações). Funciona com o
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
- **Escalada:** de frente para a parede, aperte **F** quando aparecer "F — 🧗 Escalar" (andar contra ela ou pular não escala mais); W/S sobe e desce, A/D anda de lado, Espaço dá impulso, Ctrl solta. Gasta **fôlego** (roda na tela); sem fôlego, cai. Na chuva e na neve escorrega. O mestre define o quanto cada parede/objeto é escalável ("🧗 Escalabilidade…") e o fôlego de cada token ("🫁 Fôlego…").
- **Bebedeira:** quanto mais bêbado, mais o personagem cambaleia, troca os controles de vez em quando e chega a cair.
- **Dentro de veículos** Espaço e Ctrl não mexem mais no assento.

- **Objetos baixos:** Espaço de frente para mesa, mureta, carro ou borda de chafariz sobe em cima deles.
- **Queda:** acima de 3 m dá dano (1d6 a cada 3 m; o mestre muda ou desliga). Em ladeira forte, quem cai ou erra o mortal rola morro abaixo. Água funda não machuca.
- **Sair da água:** de frente para a margem, ande (até 35 cm) ou aperte Espaço (até 1,3 m).
- **Levantar móvel (Força):** F ou botão direito num móvel pesado faz o teste e pode revelar algo escondido.

Limitações: escalada só em faces planas (não contorna quinas).

### 🚗 Veículos e montarias

- **Entrar/sair:** F — o personagem anda até a porta e entra com animação (a porta abre e fecha). Dentro, as teclas passam a ser do veículo.
- **Dirigir:** W/S/A/D; Espaço é o freio de mão; Shift+A/D faz cavalo de pau. Na moto, Shift+W empina. L faróis, H buzina (segure para buzinar longo), 9/0 setas, - pisca-alerta, J sirene, = liga/desliga o motor, \ bascula a caçamba, R dispara o laser do elefante psíquico.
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

- **Usar:** botão direito no token, barra de habilidades à direita (teclas Q E Z X C V; slots 7–9 sem tecla até você escolher) ou a janela da classe. Clique nos alvos no mapa (clicar de novo no mesmo alvo manda mais um projétil) ou escolha o ponto/direção, com prévia da área; Enter confirma, Esc cancela. Alvos marcados com T são usados direto.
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

## 🆕 Versão 5 — o que mudou

Tudo o que foi pedido no "Caludio V3". Situação de cada pedido, números de desempenho e limitações em
[`docs/RELATORIO_V5.md`](docs/RELATORIO_V5.md). Testes automáticos em `tools/qa/`.

### 🎙️ Voz, músicas e sons

#### 🎙️ Microfone: agora todo mundo se escuta

**O problema:** a voz ia direto de navegador para navegador (P2P/WebRTC) e o servidor só apresentava um ao outro.
Pela internet (link do `npm run share`), muitas redes — 4G, roteadores com NAT "simétrico", redes de faculdade
ou empresa — não deixam essa conexão direta fechar. Sem um servidor de retransmissão, ninguém se ouvia, embora o
resto do jogo funcionasse (ele usa a conexão com o servidor).

**A correção:** a voz continua tentando o caminho direto (menor atraso). Se em ~6 s a conexão direta com alguém
não fechar (ou cair), a voz dessa pessoa passa **automaticamente pelo servidor da mesa** — só enquanto ela fala,
em pacotes pequenos (~16 KB/s por pessoa falando). Tudo continua valendo: proximidade, paredes, eco, rádio,
celular, volume de cada um.

- **👥 Jogadores** (mestre) mostra como a voz de cada um está chegando: 🟢 P2P · 🟠 servidor · ⏳ conectando.
- **⚙️ Ajustes → 🎙️ Voz e microfone** (todos, inclusive jogadores com a interface simples):
  - **Medidor** do seu microfone e **🎧 Ouvir minha voz** (use fone) para testar.
  - **Conexão da voz:** Automática (padrão) · Sempre pelo servidor · Só direta.
  - **Mixer só para você:** geral, música, ambiência, efeitos, fogo, vozes **e o volume de cada pessoa**.
- Diagnóstico ao vivo também na aba **📡 Comunicação** (mestre).

#### 🎛️ Filtros de voz

O microfone passa pelo filtro **antes** de sair, então todos ouvem o efeito (voz direta, rádio, celular e relé).

- **📡 Comunicação → 🎛️ Filtros de voz** (mestre): um filtro para cada pessoa — Grave, Agudo, Robô, Demônio,
  Monstro, Gigante, Fantasma, Fada, Alienígena, Rádio, Telefone, Megafone, Caverna, Eco, Debaixo d'água.
- **⚙️** ajusta tudo na hora: tom (−12 a +12 semitons), robô, distorção, abafar, cortar graves, eco, reverberação,
  tremor, volume.
- **🔒** trava o filtro de um jogador. A caixa "Jogadores podem escolher o próprio filtro" libera cada um a
  escolher o seu em ⚙️ Ajustes → Voz.

#### 🎵 Músicas, YouTube e soundboard

- **🎵 Áudio → Playlist:** **Importar** vários arquivos de uma vez (ou arraste para a lista), escolha da Biblioteca ou
  **cole um link do YouTube** (vídeo, youtu.be, shorts, `?t=`). Toca sincronizado para todos; o volume segue o mixer
  "Música" de cada um. Ordene arrastando, com ↑↓, A–Z ou 🔀; ⏮⏯⏭⏹, barra de progresso e "no fim": repetir a
  lista, repetir a faixa ou tocar uma vez. Se o YouTube não carregar (sem internet/bloqueado), aparece um aviso e as
  músicas de arquivo continuam.
- **Faixas simultâneas:** o ＋ numa música a põe tocando junto da trilha principal, com play/pausa, volume e
  repetição próprios (chuva + taverna + tensão, por exemplo).
- **Soundboard (mestre):** cada áudio importado vira um botão que toca **para todos**. ⚙️ no botão: volume,
  velocidade/tom, eco, reverberação, abafado, rádio/telefone, distorção e loop (o loop fica salvo — quem entra depois
  também ouve). "Testar só para mim" e "⏹ Parar tudo".
- **🎵 Música numa área:** num som espacial, marque "Música de área": volume cheio até o raio interno, caindo até o
  externo; para quem está dentro, a música geral pode continuar, abaixar pela metade, abaixar bastante ou silenciar.

#### 🔥 Fogo e chuva no fone

- O som do incêndio sai **das chamas** (antes ficava preso no centro do mapa, por isso parecia invertido). Novo
  slider **Fogo** no mixer de cada um.
- **Dentro de casa** a chuva, o vento e o trovão ficam abafados (~15 dB a menos, sem agudos) e voltam ao sair.

#### 🔊 Sons da mesa — o mestre edita todos os sons do tabuleiro

**Aba 🔊 Sons (só o mestre).** Todos os ~390 sons do jogo num lugar só, por categoria: portas e janelas (um par
abrir/fechar para cada tipo de porta), móveis que abrem (geladeira, cofre, gaveta…), energia (gerador ligando,
desligando, falhando e o motor em loop, disjuntor, cilindros), clima (chuva, vento, chuva no telhado, trovão perto e
longe, estalo do raio), fogo e explosões, impactos e destruição, armas (disparos, golpes, recargas), passos por piso
(pedra, madeira, grama, neve, água…) e detalhes (poça, salto alto, grevas…), ações dos tokens, água e pesca, itens,
rádio e celular, veículos (motores, buzinas, portas, freio a ar…), sangue, dados/ping/avisos e **classes** (os sons
base e cada uma das 143 habilidades das 32 classes). Busca, filtro por categoria e "só os alterados".

Para cada som:
- **📁 Importar arquivo…** (ou arraste o arquivo de áudio para cima do editor) · **🗂️ Da Biblioteca…** ·
  **🎲 Outro som do jogo** (ex.: a porta toca o sino);
- **Volume** (0–300%) e **Tom/velocidade** (0,5–2×; nos sons sintetizados na hora o tom vale com arquivo);
- **🔇 Silenciar**, **▶ Ouvir** (como está), **▶ Original** e **↺ Voltar ao original**. "↺ Restaurar todos" no topo.

Vale na hora para todos e fica salvo na mesa. Sons em loop (chuva, vento, motor do gerador, fogo, motor de veículo)
tocam o arquivo em loop — no motor do veículo o tom acompanha a rotação.

**Atalhos.** Botão direito numa porta, janela, quadro de luz/gerador, móvel, baú ou veículo → **🔊 Sons deste
objeto…**; no chão → **🔊 Sons do clima…**. Na aba **🎭 Classes** (mestre): **🔊 Editar** os sons de todas as
habilidades da classe, 🔊 em cada habilidade e a seção "Som desta habilidade" no 🎚️. O arquivo de uma habilidade toca
uma vez por uso ou em cada som da animação (cada tiro, cada golpe).

Dica: prefira arquivos curtos (até ~1 min); arquivos grandes só são carregados quando tocam pela primeira vez.

### 🛠️ Mestre: ferramentas, interface e modo Criativo

#### 🔐 Ferramentas do mestre e interface

- **Ferramentas dos jogadores:** tudo começa bloqueado (menos o ping). ⚙️ Ajustes → "🔐 Ferramentas e abas dos
  jogadores": libere ferramentas e abas para todos ou por jogador ("Liberar tudo", "Bloquear tudo", "Padrão"). O
  servidor recusa o que não foi liberado.
- **Letreiros editáveis:** botão direito → "🪧 Editar letreiro…" (texto, cor, fundo, fonte, animação do neon,
  cardápio), "Aplicar aos iguais" e "🪧 Letreiros da cena" no menu do chão — inclusive os das fachadas geradas.
- **HUD de combate compacta:** retrato, barras finas (clique edita, roda soma/subtrai), números que rolam no clique,
  brilho no turno; ⤢ completa, ⚙ tamanho/opacidade, ✥ arrastar, ✕ esconder.
- **Menus móveis:** janelas lembram a posição; "🧩 Organizar a tela" move as HUDs; "↺ Lugar padrão" volta tudo.
  ⚙️ Ajustes → 🖥️ Interface: escala de janelas, texto e HUDs.
- **Início e fim de combate:** letreiro "INÍCIO DE COMBATE" (5 cores), som (fanfarra, tambores, gongo, lâmina,
  arquivo seu ou nenhum), música de combate opcional; "VITÓRIA!" automático quando os hostis caem e "FIM DO COMBATE"
  quando o mestre encerra, cada um com seu som (ou nenhum). Configure em ⚔️ Combate.

#### 🛠️ Modo Criativo do mestre (editar e mover TUDO)

**Entrar/sair:** **F4** (ou o 🛠️ da barra de ferramentas; **Esc** com nada selecionado ou **✕ Sair** também saem). Só o
mestre: o servidor confirma a entrada e recusa para jogadores qualquer criação, alteração ou exclusão.

**No mapa (como o modo construção do The Sims):**
- **Clique seleciona qualquer coisa** — objetos, paredes/pisos/telhados/portas/janelas das casas geradas, árvores e
  arbustos, luzes, sons, zonas, emissores, água, tokens, veículos. Clique no **chão** = **terreno e grama**.
  **Shift+clique** soma à seleção · **Ctrl+clique** pega a **construção inteira** · arrastar no vazio = **seleção em caixa**.
- **Arraste com o botão esquerdo para mover** (encaixa na grade; **Shift** solta da grade; **Alt** = sobe/desce).
  O que estava apoiado no chão assenta na superfície do lugar novo (botão ⬇️). Luz/chama da tocha vêm junto.
- **Girar / tamanho / altura:** gizmo **Insert/Home/End** (setas, anéis, cubos), ou **,** e **.** (15°; Shift 90°), **[** e **]**
  (±10%; Shift ×2/÷2), **PgUp/PgDn** (±25 cm; Shift 1 m) — ou os botões ⟲ ⟳ ➖ ➕ ⬇ ⬆ do Editor. Parede/porta/janela:
  arraste as **esferas amarelas** das pontas; girar/tamanho mexem nas pontas (comprimento).
- **Del** apaga · **Ctrl+D** duplica · **Ctrl+C/X/V** copiam/recortam/colam · **Ctrl+Z/Y** desfazem/refazem (o arrasto
  de uma construção inteira e a edição em lote são um passo só) · **Num .** oculta (camada do mestre).

**Catálogo (barra de baixo):** 📦 Objetos · 🌳 Natureza · 🧱 Construção (paredes, portas, janelas, zonas, água, rio,
casa, spray, pincel de terreno, geradores…) · 💡 Luz, som e efeitos · 🎒 Itens · 👹 Monstros D&D · 🧟 Terror ·
♟️ Personagens, com busca e filtros. **Clique no item e clique no mapa** (Shift: vários) **ou arraste para o mapa**.
Ferramentas de construção voltam sozinhas ao Modo Criativo no Esc.

**Janela 🛠️ Editor:** mostra **todos os campos** do que está selecionado — o formulário do inspetor, os
**parâmetros da peça** (espécie/altura/estação/frutas da árvore, tipo e cor do arbusto, animal da carroça, texto e cor
do letreiro, bandeira…), seções de **fogo** (acender/apagar, cozinhar) e **veículo** (PV), e **🧬 Todos os dados**
(qualquer outro valor guardado na entidade: estado do veículo, necessidades do token, módulos…). Com **vários
selecionados**: **edição em lote** dos campos em comum (ex.: 🔁 Iguais → todas as árvores para o outono), "Só:" para
filtrar por tipo, girar/escalar/subir o grupo, ocultar/travar/apagar todos. Sem seleção: atalhos e as **camadas da
cena** (terreno, sangue/marcas, spray, sujeira, fogo na vegetação, entulho) para editar ou limpar.

**Janela 🗺️ Cena** (botão 🗺️): Cena (grade, mapa de fundo, céu, hora, névoa, clima, visão, física) · Luz e céu
(presets, escuridão, filtros, cor) · Natureza e vento (estação, flores, frutas, vento, zonas de vento) · Terreno e
grama (densidade, altura, largura, cor, flores, vento + pincel e área) · Painéis do mestre (atalhos para todas as abas
de módulos e ⚙️ Ajustes) · **Outros dados** (tudo o mais que a cena guarda: água, temperatura, show, veículos…).

O inspetor normal (⚙️ Propriedades) também ganhou os parâmetros das peças e as seções de fogo/veículo/terreno.
Desligado, o modo não custa nada por quadro; ligado, o clique testa só os objetos cujo volume cruza o raio do mouse e
o arrasto usa um plano (sem varrer a cena a cada movimento).

### 🛡️ Regras, movimento e animação

#### 🛡️ Regras dos tokens (mortos, bêbados, lanterna, visão)

- **Mortos:** não atiram, não usam armas nem poderes, não abrem portas, não entram/saem de veículos, não pegam itens
  nem comem — o servidor recusa. O mestre continua movendo e revivendo.
- **Montaria morta** não pode ser montada; **veículo destruído** dá para entrar, mas não liga até o mestre reparar.
- **Embriaguez:** botão direito no token → "🍺 Embriaguez…" (só o mestre): slider, atalhos (Sóbrio… Caído) e
  resistência ao álcool. Comida, água (também do rio) e doces baixam a embriaguez. A partir de 95% o token fica no
  chão até baixar (só o mestre move).
- **Lanterna:** largada no chão mantém bateria, durabilidade e cor; a ponta agora aponta para a frente.
- **Visão:** botão direito → "👁️ Visão…" com sliders que valem na hora (alcance, escuro, térmica, detecção) e
  "ver pelos olhos do token". Na aba ♟️ Tokens, o botão direito numa linha abre o mesmo menu do mapa.
- **Veículo depois de bater:** a ré funciona na hora (antes demorava ~4 s).

#### 🏃 Movimento e animação

- **Sentar:** mãos nas coxas (em poltrona/sofá/trono, encostado com os braços abertos).
- **Escalada estilo Link:** braços e pernas abertos alternando; não atravessa paredes nem telhados; com o teste de
  Escalar ligado, o token fica preso na parede enquanto o dado rola e, se falhar, cai.
- **Queda alta:** cai deitado e leva dano (padrão: a partir de 10 pés, 1d6 a cada 10 pés). Botão direito no token →
  "🤕 Dano de queda…" para o mestre ajustar.
- **Armas nas mãos** do token, do boneco pintado e do personagem de PNG, inclusive no ataque.
- **3ª pessoa:** **Y** liga a câmera pelo mouse (ponteiro preso; Esc solta). O botão direito arrastando continua.
- **Escadas:** sobe e desce andando, sem E.
- **Veículos:** cabeça abaixo do teto e mãos no volante/guidão (carro, caminhão, moto, avião).

#### Animações sociais e de postura


Tudo funciona no **boneco pintado**, no **personagem de PNG** (quadros próprios, 8 lados) e no **token comum**
(imagem/spritesheet/modelo: balanço, pulos e inclinação procedurais + balões de emoji). O estado fica no token e
aparece igual para todos; só o dono do token (ou o mestre) pode mudar — o servidor confere.

##### Onde fica
Botão direito no seu token → seção **💃 Social e posturas**:

| Item | O que faz |
|---|---|
| **Dançar…** | 8 danças: Gingado, Disco, Samba, Robô, Balada (pulando), Balé, Coreografia, Dança lenta. Em loop, todos no mesmo ritmo. Andar para a dança. |
| **Encostar na parede…** | Só aparece com uma parede (ou objeto alto de lado reto) perto. O token vai até ela, fica de costas e encosta: "braços e pernas cruzados" ou "pé na parede". |
| **Árvore: encostar ou descansar…** | Perto de uma árvore: em pé encostado no tronco, sentado descansando (braço no joelho) ou mãos atrás da cabeça com as pernas esticadas. |
| **Estilo de andar…** | Normal, Delicado, Feminino (passarela), Rebolando, Bruto, Desengonçado, Elegante, Com postura (militar), Cansado, Gingado (malandro). Vale para andar e correr; fica salvo no token. |
| **Jeito de sentar no chão…** | Como no Ragnarok: cada classe senta de um jeito (monge medita em lótus, samurai em seiza, ladino/ninja de cócoras, paladino ajoelhado num joelho, bárbaro esparramado…). O jogador pode escolher outro para o próprio token (fica salvo). "Sentar no chão" (Poses e ações) usa esse jeito. |
| **Postura nos assentos…** | Automático (poltrona/sofá com braços abertos, cadeira com mãos nas coxas), reto, pernas cruzadas, esparramado, inclinado (cotovelos nos joelhos), braço no encosto. Vale em qualquer cadeira/sofá/banco. |
| **Conversar com quem está perto…** / **Conversar com Fulano…** | Escolha o tipo: 😊 Agradável, 😬 Tensa, 😠 Desagradável. Os participantes se viram uns para os outros; a cada ~3,6 s um fala e os outros reagem (acenar com a cabeça, rir, pensar, cruzar os braços, dar de ombros, coçar a cabeça, mãos na cintura, balançar a cabeça, apontar, mão na testa…), sempre reações diferentes entre si e de acordo com o tipo. Com vários tokens selecionados: "Conversar (N selecionados)". |

Também: botão direito numa **parede** ("Encostado…") ou numa **árvore** (encostar/descansar) encosta o token que age.

##### Como para
Andar (arrastar, setas, 3ª pessoa), pular, sentar, deitar, agachar, entrar em veículo, escalar ou morrer encerra
dança/encosto/conversa. Também: **U** ("Sair da ação") e "Destravar". Na conversa, quem sai deixa os outros
conversando; quando sobra um, acaba.

##### Regras
- Morto não dança, não encosta e não conversa; caído de bêbado também não (cliente e servidor).
- Jogador puxa conversa com os próprios tokens e com NPCs (sem dono jogador) a até 6 m. Token de **outro jogador**
  recebe um **convite** (janela "Entrar na conversa / Agora não") e só entra se o dono aceitar.
- O mestre pode pôr qualquer token para dançar/conversar (selecione vários e use o menu).

##### Para módulos
`app.social` = { `dance(ids, estilo)`, `lean(id, estilo, { targetId, near })`, `stop(ids)`, `talk(ids, tipo)`,
`join(g, tokenId)`, `setWalkStyle/setSitStyle/setSeatStyle(ids, id)`, `reaction(tokenId)`, `animFor(view, e)`,
`findWall(pos)`, `findTree(pos)` e as listas `DANCES`, `WALK_STYLES`, `FLOOR_SITS`, `SEAT_STYLES`, `LEAN_STYLES`,
`TALK_MOODS`, `CLASS_FLOOR_SIT` }. Estado: `token.social = { k: 'dance'|'lean'|'talk', s, t, p, id?, g?, m?, n?, N?, c? }`,
`token.walkStyle`, `token.sitStyle`, `token.seatStyle`. Mensagens do servidor: `social.talk`, `social.join`,
`social.leave` (e `social.invite` para o convidado). Spritesheet/modelo com animação `dance_<estilo>`, `dance` ou
`talk` usa a própria.

### 🎨 Visual

#### 🎨 Correções visuais

- **Contorno preto do GTAO** atravessando os tokens: corrigido.
- **Quadrado em volta do token no SSR:** corrigido (partículas e efeitos também saíram do SSR).
- **Borrões rosa/coloridos** e **"bola de luz" no para-brisa:** o sol no vidro/verniz estourava o brilho e o bloom
  espalhava pela tela. Agora há um teto de brilho antes do bloom e do SSR (a área estourada caiu de até 72% da tela
  para 0,2%).
- **Bolinhas verdes na vila:** eram vaga-lumes que sobravam de outro mapa e acendiam rápido demais. Agora não sobram,
  acendem devagar e quase somem de dia.
- **Tempo passando:** sol, lua e sombras andam suaves (antes pulavam de tempos em tempos).
- **Vento:** a vegetação balança 1,75× mais (arbustos, flores, samambaias e juncos também) e há o slider
  **Vento aleatório** (rajadas) em 🌿 Natureza → Vento global.

#### ✨ Efeitos visuais: profundidade de campo, luz volumétrica, fachos e tinta sumi-e

Tudo é **escolha de cada um** (mestre e jogadores, cada um no seu computador): ⚙️ **Ajustes → 🖥️ Gráficos**. Fica salvo
no navegador junto com o resto dos gráficos.

| Ajuste | O que faz | Padrão |
|---|---|---|
| **Profundidade de campo (DoF)** + *Intensidade do desfoque* + *Faixa em foco* | Desfoque de câmera de cinema. Em 3ª pessoa o foco fica no **token seguido**; nas outras câmeras, no **centro da tela** (o que estiver na mira), mudando suave quando a distância muda. Na visão tática (orbital) o desfoque é mais leve, para o mapa continuar legível. | Ultra |
| **Luz volumétrica** + *Intensidade* | **Feixes de sol (ou de lua) entrando pelas janelas** das casas — cortados pelo beiral, telhado, móveis e prédios vizinhos (usa a sombra do sol); e **halos de luz no ar** em volta de tochas, postes, lareiras e lâmpadas (somem de dia). | Ultra |
| **Fachos de lanterna e faróis** + *Intensidade* | O **cone de luz no ar** da lanterna do token (tecla **L**), dos **faróis dos veículos** (um facho por farol) e de refletores/spots. Não atravessa paredes. De dia quase não aparecem. | Média, Alta, Ultra |
| **Rastro de tinta nas armas japonesas** | Golpes de **katana, wakizashi, tantō, ninjatō, nodachi, naginata e kusarigama** (e armas com nome japonês) deixam uma **pincelada de tinta preta** que sai da lâmina na mão, segue o arco do golpe, seca com falhas de pincel e se desfaz em **respingos** que caem e mancham o chão; no alvo, um corte de tinta no lugar do corte branco. | Média, Alta, Ultra |

- **Baixa**: nenhum desses efeitos (nem são criados). Dá para ligar qualquer um à mão em qualquer preset.
- **Arsenal (🗡️)**: as armas japonesas novas estão nos modelos prontos (Wakizashi, Tantō, Ninjatō, Nodachi, Naginata,
  Kusarigama, além da Katana). No editor da arma: **Rastro de tinta (sumi-e)** liga/desliga e **Cor da tinta** muda a
  cor (tinta vermelha, dourada…) — vale também para armas da mesa com qualquer forma.
- **Classes**: os cortes de iaijutsu, katana e naginata (samurai, ronin, sohei) também saem em tinta.
- Desempenho: tudo é desenhado depois da cena, em meia resolução, sem mexer nos materiais do mapa; sem lanterna/farol
  aceso na tela, sem janela com sol ou com o efeito desligado, o custo é zero.

#### 🐎 Montarias novas

Cavalos (todas as pelagens e arreios), mula, camelo, lobo gigante e elefante foram **remodelados**: proporções reais
(dorso alto, barriga funda, pernas compridas com canela fina), cernelha e garupa marcadas, pescoço arqueado, cabeça com
olhos, narinas e boca, **crina em mechas e topete**, **cauda de crina**, joelhos/jarretes/boletos e cascos (patas com
garras no lobo, almofadas no camelo), pelagem com barriga clara, pontas escuras no baio, tordilho rodado e malhado.
**Arreios completos**: manta com barra, sela com patilha e arção (cabeça de laço na sela moderna), cilha, loros e
estribos, cabeçada, focinheira, bridão e **rédeas** até a sela; o **cavalo de guerra** tem testeira, crineira,
peitoral e capa com barra dourada. Novo: **🐻 Urso de guerra** (Veículos → Montarias). Cada animal continua uma malha só
(1 desenho) com **malha de longe** automática; o elefante psíquico (mamute) segue como estava.

#### 🌲 Pinheiros e arbustos novos

**Pinheiros** agora têm galhos em andares (verticilos): cada galho é um leque de ramos de agulhas com textura e
transparência, galhinhos de madeira, broto no topo e um miolo escuro (não ficam "ocos" de longe). Balançam com o vento
como as outras árvores (inclusive o vento aleatório), cada árvore tem um tom um pouco diferente, e as folhas ganham
**translucidez** (o sol atrás da copa acende as folhas) e uma borda levemente clara — vale para todas as árvores.
No **inverno** (estação da cena) os pinheiros ficam com geada nas agulhas viradas para cima, mesmo sem nevar; com neve
caindo eles acumulam neve por cima dos galhos. Pinheiro morto perde as agulhas.

**Arbustos** (🌳 Arbusto do catálogo e os dos mapas gerados) deixaram de ser bolhas: hastes saindo do chão e cachos de
folhas num domo, desenhados junto com as árvores (milhares cabem na tela com poucas chamadas de desenho). Há dois tipos:
**caducifólio** (floresce na primavera com cores variadas, fica laranja/vermelho no outono e sobra um emaranhado de
galhos no inverno) e **perene** (folhinhas miúdas, sempre verde). Nos mapas gerados o tipo, o tamanho e a cor variam
sozinhos; no objeto o mestre escolhe em params: `kind` (`auto` | `deciduous` | `evergreen`), `color` (cor das folhas)
e `size` (multiplicador da altura). Balançam com o vento, levam neve e pegam fogo.

#### 🔥 Fogo que se espalha na vegetação

Grama, arbustos e árvores pegam fogo e **o fogo se espalha sozinho** — decidido pelo servidor, todos veem o mesmo:
- **Grama:** o terreno vira uma grade de ~1 m. Célula queimando acende as vizinhas; o **vento** empurra o fogo para a
  frente (e quase não deixa voltar contra ele), com vento forte saltam **fagulhas** alguns metros adiante. A
  **estação seca** (fim do verão/outono) acelera; primavera e inverno seguram. **Chuva** apaga aos poucos (e as brasas
  esfriam rápido), **chão molhado** e **neve** quase não deixam queimar. Onde o fogo passou o chão fica **preto com
  manchas de cinza**, com brasas piscando enquanto esfria, e a grama vira **toco preto baixo**. Só queima onde há grama
  (não em terra, estrada, pedra, areia, água, nem dentro de casas).
- **Arbustos e árvores:** o fogo da grama acende o que está em cima; árvore queimando acende a grama embaixo e passa o
  fogo **de copa em copa** (a favor do vento). Enquanto queima, a parte por onde o fogo passou fica **preta** — o
  carvão sobe do pé até o topo, as folhas acima chamuscam e as de baixo somem; no fim sobra o **tronco preto sem
  folhas** (o arbusto vira galhos pretos). Se a chuva (ou o mestre) apaga no meio, a árvore fica **meio queimada**.
- Objetos inflamáveis (móveis, barris, caixotes…) na grama também pegam fogo, e quem fica no meio do fogo se queima
  (1–3 de dano a cada 2 s, se "Fogo fere quem está perto" estiver ligado).
- **Mestre:** botão direito no chão → 🔥 **Atear fogo na grama aqui** (ou numa área de 4 m), 🧯 **Apagar todo o fogo
  da cena**, 🌱 **Limpar o queimado** (a grama volta e as árvores/arbustos carbonizados voltam ao normal). Na aba
  💥 Destruição → 🔥 Fogo: **Fogo se espalha** (liga/desliga a propagação), **Velocidade do fogo** e **Umidade da
  vegetação** (seca espalha mais); 🧯 Apagar todos os incêndios também apaga a grama (o carvão fica) e 🔧 Reparar tudo
  limpa o queimado. Molotov, explosões e "Incendiar" num arbusto/árvore começam o incêndio do mesmo jeito.
- **Limites (desempenho):** no máximo 2500 células de grama queimando e 350 novas por segundo; chamas, fagulhas e
  fumaça usam as mesmas malhas do fogo dos objetos (as mais perto da câmera primeiro), os focos são agrupados em blocos
  de 8 m que dividem as 2 luzes fixas do fogo (sem sombra) e os sons de crepitar; nada de material novo durante o fogo.

### 🗺️ Mapas e lugares

#### 🏗️ Geradores, terreno, grama, clima dentro de casa, igreja, fogueiras e veículos

**Escolas.** As salas de aula agora são montadas a partir da lousa: ela fica na parede de frente para os alunos, a
mesa do professor na frente dela e todas as carteiras olham para a lousa — nunca mais quadro atrás das cadeiras.

**Terreno sem o limite de 240 m.** O terreno pintável vai até ~1 km de lado com a mesma precisão (0,5 m), ou maior
com amostras maiores (até 4 km).
- 🖌️ Pincel → **"Ampliar ao pintar fora"** (ligado): pintar além da borda aumenta o terreno sozinho, sem apagar nada.
- **📐 Área**: digite o tamanho (20–4096 m); a pintura e o relevo ficam (o que sair da área nova é cortado).
- Gerar um mapa **na cena atual** que já tem terreno amplia o terreno e pinta nele as estradas/trilhas do mapa novo —
  dá para montar uma região grande juntando vila, floresta, cemitério, cidade…
- Desempenho: a malha é dividida em blocos com menos detalhe longe da câmera, a grama só existe perto da câmera e só
  as linhas pintadas sobem para a placa de vídeo. Medido (qualidade alta): cidade grande + terreno de 240 m igual ao
  terreno antigo; com 1 km, +0–1,5 ms por quadro.

**Grama nos mapas gerados (e editável depois).**
- Aba 🏗️ → **🌾 Grama**: Nenhuma / Pouca / Normal / Muita / Densa e **Altura** (vale para vila, floresta, cemitério,
  acampamento, Japão feudal).
- Seção **🌾 Grama desta cena** (aba 🏗️): liga/desliga, quantidade e altura da grama do mapa já gerado, e atalhos
  do pincel.
- 🖌️ Pincel: **✂️ Cortar grama** (Shift repõe), **🌱 Repor grama**, **📏 Grama alta** (Shift: mais baixa) — mexem
  só na grama, não no chão. Mais opções (cor, flores, vento, largura) em 🖌️ → 🌾 Grama e flores.
- Pisos, ruas, calçadas e casas **nunca têm grama** — também nos mapas antigos, ao abrir.

**Chuva e neve não entram nas casas.** Telhados, lajes e marquises protegem: a chuva, a neve, as folhas e as cinzas
caindo somem embaixo deles (vê-se a chuva lá fora pela janela), os respingos não aparecem no chão de dentro, e a neve
acumulada e as poças ficam só do lado de fora. Vale também com o telhado **oculto pelo mestre** para ver dentro.
(Emissores de chuva/neve que o mestre põe de propósito — uma goteira — continuam livres.)

**Igreja** (aba 🏗️ → Estabelecimentos → ⛪ Igreja, moderna ou medieval). Nave com bancos dos dois lados do corredor
com tapete, altar virado para a entrada com crucifixo e velas, púlpito, confessionários, velas votivas, pia batismal,
lustres, vitrais nas janelas e rosácea na fachada, sacristia (e capela lateral nas maiores), padre junto ao altar e
**torre do sino** — o sino toca para todos (E / duplo clique / menu "🔔 Tocar o sino") e balança. Vilas médias e
grandes ganham uma igreja (as pequenas, às vezes) e toda cidade moderna tem uma quadra com a igreja do bairro.
Os objetos estão no catálogo, categoria **Igreja**.

**Fogueiras e lareiras** (catálogo, categoria **Fogo**): lareira de pedra, lareira moderna, fogueira grande, fogueira
de quintal — além da fogueira e do braseiro antigos. Todas **acendem e apagam** (E / duplo clique / menu, inclusive
jogadores): luz, chamas, brasas e o crepitar 3D (volume no mixer "Fogo"). O mestre acende ou apaga todos os fogos da
cena de uma vez pelo menu. Salões e tavernas medievais ganham lareira de pedra; salas modernas às vezes uma lareira
moderna; o acampamento tem a fogueira ligada à luz. Fogueiras e lareiras servem para cozinhar.

**Veículos de verdade em todo lugar.** Os carros, motos, bicicletas e carroças "de enfeite" saíram do catálogo e
dos geradores: cidades, Tóquio, estabelecimentos, vilas (carroça/carruagem), taverna, acampamento e terror vêm com
veículos do sistema de veículos — dá para entrar, dirigir, abastecer, abrir o porta-malas. O carro abandonado do
terror vem sem gasolina e com um vidro trincado. Cenas antigas: ao abrir, os veículos de enfeite viram veículos de
verdade no mesmo lugar e com a mesma cor.

#### 🏙️ Cidades e vilas inteiras, formatos e vilas de terror

**Cidade moderna nova** (aba 🏗️ → Mapas → 🏙️ Cidade moderna). Toda cidade gerada tem **hospital, escola, biblioteca,
açougue, mercado, shopping, supermercado e restaurante**, mais lojas menores (roupas, armas, joias, cabeleireiro,
armazém), farmácia, cafeteria, sorveteria, boate e igreja (nas médias e grandes), **casas pequenas, casas grandes,
mansões** (piscina e grade de ferro) e **prédios de apartamentos**. Os tamanhos se adaptam: na cidade pequena os
prédios grandes vêm na versão menor; a cidade grande ficou bem maior (~300 m de lado, ~40 construções, 4–5 praças).
- **Praças**: grama de verdade, caminhos, árvores, canteiros, bancos, postes, chafariz ou estátua e, nas maiores, **lago
  com ponte de madeira**. Bairros com quintal, caminho até a calçada, cerca/grade, jardim e carro na garagem; quadras de
  comércio com calçada inteira, banco e vaso na fachada; estacionamentos com vagas pintadas; carros de verdade no meio-fio.
- **Gente por toda parte** (NPCs já vestidos): vendedores **conversando com um cliente no balcão** (comprando), gente
  olhando as prateleiras, clientes **sentados às mesas** do restaurante, da praça de alimentação e da cafeteria
  conversando, alunos em grupinhos, professor na sala, médico, pacientes, bibliotecária, fiéis na igreja, **famílias nas
  casas** (casal no sofá, filhos, avós) conversando, governanta na mansão, gente nos bancos das praças, crianças
  brincando e pedestres conversando nas calçadas. As conversas são as (gestos e balões); as necessidades dos
  NPCs continuam desligadas. Só vendedores e funcionários mostram o nome.
- NPCs parecidos **compartilham o mesmo boneco** (um pequeno elenco por época/sexo/idade — crianças mais baixas, idosos
  grisalhos, uniforme de açougueiro, médico, enfermeira, garçom, padre…): cada desenho é pintado uma vez só.

**Formatos** (campo "Formato"; "Aleatório" sorteia pela semente):
- Cidade: quadriculada, praça central, avenida principal (canteiro arborizado), cortada por um rio (orla e pontes nas
  ruas), em cruz, irregular e em L. Quadras de tamanhos diferentes; quadras vazias da borda saem do mapa.
- Vila (medieval): encruzilhada, ao longo da estrada, em volta da praça, à beira do rio (com ponte), espalhada e
  murada (muro de pedra com portões nas estradas). A praça tem poço e **feira** (barracas com feirante e freguês).
- **🏢 Quantas construções**: digite quantas quer de cada tipo (hospital, escola, biblioteca, açougue, mercado,
  supermercado, shopping, restaurante, lojas, farmácia, cafeteria, sorveteria, boate, igreja, casas pequenas, casas
  grandes, mansões, prédios, praças). Vazio = automático (o número sugerido aparece apagado). Pedindo muitas, o mapa
  cresce para caber; a pré-visualização mostra "colocadas/pedidas" e quantos NPCs.

**Terror inteiro** (aba 🏗️ → 🩸 Terror):
- **🏚️ Vila assombrada**: casas destruídas (sujeira, janelas quebradas, portas arrombadas, sangue, às vezes um monstro),
  igreja abandonada, **cemitério** (grade de ferro, lápides, covas abertas, mausoléu com sarcófago e velas, árvores
  mortas, coveiro), **catacumbas** (uma masmorra inteira cercada por muro de pedra) e **lugares macabros**: círculo
  ritual com encapuzados, árvore dos enforcados, vala comum, praça da tortura com o carrasco; poço dos ossos na praça.
  Noite, névoa rasteira e filtro de terror.
- **🌆 Cidade fantasma**: a cidade moderna abandonada — carros largados sem gasolina, prédios destruídos ou escuros com
  luzes falhando, hospital e igreja macabros, cemitério e túneis (masmorra) sob a cidade, poucos sobreviventes estranhos.

**Mais leve e sem travar** (vale para todos os mapas, não só as cidades):
- **Interiores longe da câmera não são desenhados**: com o telhado no lugar, os móveis, paredes e portas internas e os
  NPCs de dentro só aparecem com a câmera perto (vê pelas janelas) ou dentro da construção; telhado oculto ou token
  seguido/selecionado/de jogador lá dentro, tudo aparece. Objetos pequenos de rua (bancos, vasos, postes) somem a mais
  de ~110 m. Na cidade grande: de ~180 ms para ~42 ms por quadro na vista geral (qualidade alta).
- Criar e abrir cenas grandes ficou muito mais rápido: shaders já compilados não são recompilados, a compilação vai
  em fila curta (nada de esperar dezenas de segundos parado) e paredes/portas/água esperam o shader ficar pronto (no
  máximo ~2,5 s) antes de aparecer. A entrada de uma jogadora numa vila caiu de ~50–60 s para ~6–7 s nesta máquina.

#### 👺 Acampamentos de monstros

**Aba 🏗️ → Mapas → 👺 Acampamento de monstros.** "Formato" escolhe a tribo: **Goblins** (goblins, hobgoblins, um bugbear
chefe e lobos), **Orcs** (orcs, ogro senhor da guerra, lobos atrozes), **Kobolds** (kobolds, ratos gigantes e um
filhote de dragão vermelho como "rei"), **Gnolls** ou **Bugbears e goblins**; Tamanho = quantas tendas e monstros.
- **Estruturas espinhosas:** paliçada circular de estacas pontiagudas inclinadas para fora (crânios espetados nas
  pontas), portão entre dois **totens de crânios** com tochas, **barricadas de estacas** do lado de fora, **torres de
  vigia** de toras com parapeito de estacas e telhado de couro (com um arqueiro lá em cima).
- Dentro: **fogueira grande com espeto de javali**, troncos de banco, **tendas de peles** em roda, a **tenda do chefe**
  (iurta de couro com chifres e estandartes da tribo), **montes de saque** (abrem como contêiner: moedas, poções,
  joias), suporte de armas, **tambor de guerra**, **jaulas com um prisioneiro** (NPC humano amigável), ossos e caixotes.
- **Monstros com ficha e arma:** são os do bestiário 👹 — cada um ganha a **sua** ficha automática (CA, PV,
  ataques, ND) e leva as **armas da ficha no inventário** (cimitarra, arco curto, machado grande…). O chefe aparece
  com o nome. Mapa sozinho: terreno de terra batida, trilha até o portão e floresta em volta, fim de tarde.
- **Dentro de outros mapas:** a ferramenta 🏠 (lista "Construção") tem o acampamento; ou **botão direito no chão →
  👺 Acampamento de monstros aqui…** (tribo e tamanho; o portão fica virado para a câmera; o chão vira terra batida
  sem grama). A cidade medieval também põe acampamentos fora das muralhas.

#### 🧩 Masmorras com enigmas

**Aba 🏗️ → Mapas → 🧩 Masmorra de enigmas.** Uma corrente de salas: entrada (com alavanca que abre a 1ª grade) → uma
sala por enigma → cofre. Cada sala termina numa **grade selada** (trancada, sem gazua, indestrutível) que só abre com
o enigma resolvido; o último enigma também **acende as luzes do cofre e revela o baú do tesouro**.
Em **"Quantas…"** o mestre escolhe **quais enigmas entram** e quantos de cada (vazio = sorteio pelo tamanho):
- 🕹️ **Alavancas em sequência** — cada alavanca tem um símbolo; a inscrição diz a ordem por enigma ("o que aquece o
  dia; depois, a que guia a noite…"). Ordem errada: todas voltam. O mestre pode trocar para **combinação** (quais
  ficam para cima).
- ⬛ **Placas de pressão** — pisar na ordem certa (andar até ela ou E em cima). Errou: as placas sobem e a armadilha
  fere (opcional). Pular de longe (teleporte) não conta.
- 🗿 **Estátuas giratórias** — E/clique gira 45°; todas devem olhar para o altar (ou para onde o mestre mandar).
- 🔣 **Enigma de runas** — pedras com tambor de símbolos (Sol, Lua, Estrela, Fogo, Água, Folha, Olho, Caveira); a
  inscrição é uma charada. Resolvido, os símbolos acendem.
- ⚖️ **Pesos na balança** — pesos de ferro em pedestais; ponha no prato os que somam o número do contrapeso.
- 🔦 **Espelhos e feixe de luz** — a tocha eterna solta um feixe que bate nos espelhos; gire-os até acertar o cristal.
- 🗝️ **Portas trancadas e chaves** — três salinhas: cada chave (no chão, nos ossos, num caixote) abre a próxima
  porta.
- 💣 **Armadilha desarmável** — corredor com zonas de armadilha armadas; no painel, **corte o fio certo** (a pista diz a
  cor). Fio errado: a armadilha dispara e fere quem cortou. Fio certo: as armadilhas desarmam e a grade abre.

**Jogando:** E (3ª pessoa), clique ou duplo clique na peça — o rótulo do E diz o que faz ("Puxar a alavanca (Sol)",
"Pôr o peso de 3 kg na balança"…). É preciso estar com o seu personagem perto (o servidor confere). **📜 Ler a
inscrição** na placa de pedra de cada sala. Resolvido: som, brilho, aviso no chat e a grade abre para todos.

**Mestre:** botão direito numa peça (ou na nota 🧩 da sala) → **🧩 Enigma…**: status (resolvido por quem, progresso,
erros), título, **solução** (ordem das alavancas/placas, direção de cada estátua — "🎯 todas para o centro" —, símbolo
de cada runa, peso-alvo, fio certo, embaralhar os espelhos), **pista** (o texto da inscrição; "↺ pista automática"),
**o que ele faz ao resolver** (abrir/destrancar portas, acender/apagar luzes, revelar/esconder objetos, desarmar
armadilhas — selecione no mapa e "➕ Ligar os selecionados"), travar as peças depois de resolvido, dano ao errar,
**🔄 Resetar** (peças voltam ao começo, efeitos desfeitos, portas trancadas de novo, chaves devolvidas aos lugares) e
**✅ Resolver agora**. **Botão direito no chão → 🧩 Enigma aqui…** cria um enigma avulso em qualquer mapa (depois ligue
o que ele abre). A solução fica numa nota oculta: os jogadores não a recebem, e o servidor recusa qualquer tentativa de
mudar peças, portas ou o enigma pelo console.

#### 🏰 Cidade medieval grande com castelo

Aba 🏗️ → Mapas → **🏰 Cidade medieval** (Formato: muralha redonda, octogonal ou quadrada; tamanho pequeno/médio/grande).

- **Muralha de verdade**: paredes de pedra de 7 m (indestrutíveis) com ameias, torres redondas nos cantos e ao longo
  dos lanços, e **4 portões** (porta dupla de 4,6 m no vão da muralha, abertos) com torres de bandeira, tochas,
  guardas na frente e arqueiros no alto das torres.
- **Castelo no centro**: muralha interna com 4 torres de telhado cônico, portão de grade, pátio de pedra com
  **estábulo e cavalos de verdade** (dá para montar), poço, ferraria com forja acesa, campo de treino (bonecos e alvos
  com um cavaleiro treinando) e jardim com sebes, canteiros, chafariz e macieiras.
  **Torreão de 2–3 andares** (escada para subir, ameias e torrinhas no topo): sala do trono (tronos do rei e da
  rainha no estrado, tapete real, colunas, tapeçarias, braseiros e lareira), cozinha, arsenal, quartel, salão de
  banquetes (mesas com comida), biblioteca, capela, sala da guarda, aposentos reais (cama com dossel), solar, quarto
  dos servos e o **tesouro** — porta trancada, baús com moedas e a coroa cerimonial; **a chave fica com o rei**.
- **Gente no castelo**: rei e rainha sentados nos tronos conversando com o conselheiro, cavaleiros da guarda real
  (fichas do bestiário D&D), guardas e sentinelas em cada andar, nobres à mesa do banquete, menestrel, cozinheiro e
  ajudante, criadas, camareira, príncipe e princesa no solar, padre e fiel na capela, estudioso na biblioteca,
  cavalariço, ferreiro, escudeiro. Rei, rainha, guardas, nobres, servos e camponeses já vêm com roupa do papel
  (coroa, cota de malha com lança, gibão…); os demais ganham o elenco medieval compartilhado.
- **Cidade**: ruas calçadas em cruz até os portões, anel em volta do castelo e anel do meio, vielas de terra;
  **praça do mercado** com tendas de feira listradas (lojas de verdade: feirante e freguês conversando) e chafariz;
  igreja; lojas (ferraria, alfaiataria, ourivesaria, armazém, barbeiro), tavernas, açougue, empório, biblioteca e casa
  de cura; casas pequenas, grandes e casarões com famílias dentro; gente conversando nas ruas, crianças brincando,
  **parque** com lago, sebes, canteiros e árvores floridas.
- **Fora da muralha**: estradas até a borda, **rio com peixes** e ponte (com um troll na margem…) e um pescador,
  fazendas com plantações (trigo, repolho, milho), espantalho, medas de feno, galinhas e lavradores, **pasto cercado**
  com vacas, ovelhas e cavalos, prados com cervos e coelhos, floresta ao norte com javalis, **lobos e urso** (bestiário),
  bandidos na estrada e **1–3 acampamentos de monstros** (goblins, orcs, kobolds, gnolls…).
- Objetos novos no catálogo (categorias "Castelo e muralhas", "Cidade medieval", "Animais"): torre redonda, ameias,
  trono real, tapeçaria, estandarte do castelo, cama real, boneco de treino, alvo, estábulo, tenda de feira, chafariz,
  sebe, canteiro, plantação, espantalho, meda de feno e os animais **vaca, ovelha, cervo, javali, coelho e galinha**
  (pastam/bicam com a cabeça; o coelho dá pulinhos).

**Desempenho** (cidade grande: ~4.300 objetos, ~200 NPCs, 55 construções). Geração dos dados 0,1–0,15 s; criar 13–20 s
com a máquina dividida (os objetos surgem aos poucos). Qualidade alta: visão geral 36 ms/quadro, rua 29 ms; ultra
50/36 ms. As construções entram no LOD de interiores do T1 (com a câmera longe, 51 de 55 interiores fora do desenho).
No mesmo navegador, a cidade moderna grande do T1 deu 34,6 ms (geral) e 34,4 ms (rua).

#### ✏️ Desenhar mapa

Gerador de mapas **personalizado e desenhável**, no estilo do Dungeon Alchemist. Só o mestre.

##### Como abrir
Aba **🏗️ Construir** → "🗺️ Gerar cenário":
- **✏️ Desenhar mapa** — prancheta em branco com o tamanho, o estilo (vila = medieval, cidade = moderno), os
  contadores "🏢 Quantas construções" e a grama escolhidos no gerador. Reabrir continua o último desenho.
- **🖍️ Desenhar sobre o mapa atual** — a prancheta começa do mapa da cena: estradas pintadas, ruas de asfalto, rios,
  lagos, mar, construções (como zonas de casa/estabelecimento), florestas (aglomerados de árvores) e relevo são
  detectados e aparecem tracejados ("da cena"); a planta da cena fica ao fundo. "Gerar" cria **só o que é novo**, no
  mesmo lugar, sem mexer no que existe (o terreno é ampliado e pintado, como no "Cena atual" do gerador).

A prancheta cobre a tela (a cena 3D para de desenhar enquanto ela está aberta) e é um canvas 2D vista de cima do
terreno escolhido (30 a 600 m). Roda do mouse = zoom; botão do meio/direito ou Espaço + arrastar = mover a vista; 🔍
ajusta a vista ao mapa.

##### Ferramentas (atalhos 1–9 ou letras)
| | Ferramenta | Como |
|---|---|---|
| 🖐️ V | Selecionar/mover | clique seleciona (painel com tudo editável), arraste move, **Del** apaga, **R** gira o ponto |
| 🛣️ E | Estrada | arraste à mão (fica suave) ou clique a clique (duplo clique/Enter termina). Trilha de terra, estrada de pedra ou rua de cidade (asfalto na cidade, calçamento na vila, postes); largura em metros |
| 🌊 A | Água | **rio** (traço com largura), **lago**/**pântano** (arraste a caixa; Shift = redondo), **mar** (retângulo; perto da borda gruda nela e passa do mapa, com praia) |
| 🟩 Z | Zonas | retângulo, polígono (clique a clique) ou laço à mão: **casas** (pequenas/grandes/mansões/prédios; número ou "enche"), **estabelecimento** do tipo escolhido, **praça** (arborizada ou da feira), **floresta** (rala/normal/densa/morta), **campo** (florido ou pasto), **plantação**, **cemitério**, **acampamento**, **área de terror**, **masmorra/catacumbas** |
| 🏠 C | Cômodos | arraste retângulos na grade de 0,75 m com o tipo do cômodo (sala, cozinha, quarto, banheiro… e todos os tipos dos estabelecimentos). Cômodos encostados viram **uma construção**: paredes externas no contorno (L, T, U…), paredes internas, **portas automáticas** entre vizinhos (todo cômodo alcançável), porta de entrada virada para a estrada mais próxima, janelas, piso, **mobília e luz pelo tipo**, telhado. Contorno retangular usa a mesma montagem das casas (energia, interruptores, ar-condicionado). Estilo/material/telhado por construção no painel |
| 📍 P | Pontos | NPC, monstro (bestiário D&D, com ficha), baú (com moedas), fogueira (acende/apaga), poço, ponte (atravessa o rio mais próximo), árvore, poste/lampião, carroça/carro (de verdade), barraca, estátua, barraca de feira (com feirante), rochedo, chafariz. Arraste ao clicar para apontar a direção |
| ⛰️ H | Relevo | elevar (morro/espinhaço) ou rebaixar (vale/fosso), raio e altura em metros |
| 🧽 X | Borracha | clique ou arraste por cima |
| ✋ | Vista | arrastar a vista |

**Ctrl+Z / Ctrl+Y** desfazem/refazem tudo (inclusive borracha e movimentos). Os atalhos da mesa ficam desligados
enquanto a prancheta está aberta.

##### Automático, prévia e gerar
- **Completar o que não desenhei** (ligado por padrão): os contadores por tipo do gerador valem; o que foi desenhado
  conta (3 zonas de casa = 3 casas a menos) e o resto vai ao longo das estradas, fora das zonas. Árvores soltas
  (nenhuma/poucas/normal/muitas), grama, NPCs, mobília e luzes.
- Barra de cima: nome, tamanho do terreno, estilo, 🩸 terror (decoração macabra, névoa), 🌙 noite, semente (🎲 = outra
  versão do mesmo desenho).
- **👁 Prévia** gera na memória e mostra a planta do resultado por cima do desenho, com o resumo (zonas colocadas,
  construções automáticas que couberam, avisos).
- **✨ Gerar mapa**: nova cena ou cena atual (no centro da vista, ou sobre o mapa). Cria pelo mesmo caminho do gerador
  (lotes, NPCs vestidos antes, aquecimento de shaders aos poucos). Estradas cruzando rios ganham **ponte** sozinhas.
- **💾 Salvar / 📂 Abrir**: desenhos ficam na mesa (só o mestre vê; jogadores nem recebem), até 60 por mesa.

##### Para quem mexe no código
- `public/js/build/drawingData.js` — formato do desenho, limpeza (`normalizeDrawing`, usada também pelo servidor),
  geometria 2D. Sem imports.
- `public/js/build/fromDrawing.js` — `generateFromDrawing(drawing, { skipScene, obstacles })` → `{ entities, scene,
  report }` (dados puros, determinístico pela semente), `buildDrawnBuilding(rooms, o)`, `drawingFromScene(entities)`,
  `sceneObstacles(entities)`. Reaproveita `build/city.js` (casas, estabelecimentos, quintais, moradores, praças,
  cemitério, catacumbas, lugares macabros) e `buildFromPlan`/`Furnisher`/`planDoors` de `engine/generators.js`.
- `public/js/ui/mapDraw.js` — a prancheta; `public/js/mods/mapDraw.js` — `app.mapDraw` (carrega a prancheta só na
  primeira abertura); `server/mods/mapDraw.js` — `mapdraw.list/get/save/delete` (requireGM).
- Testes: `tools/qa/tests/v5x_draw.mjs` (mouse de verdade, mestre + jogadora), `v5x_over.mjs` (sobre o mapa atual),
  `v5x_ui.mjs` (seleção, arrastar, borracha, atalhos), `v5x_node.mjs` (Node: todos os tipos, validação),
  `v5x_perf.mjs` (informativo).

#### Estabelecimentos e objetos

##### 🥫 Produtos com paródias de marcas
- 65 produtos com nomes e rótulos de paródia (nenhuma marca ou logotipo real): refrigerantes (Koka-Lola, Pepsei,
  Fantasma, Spraite, Guaraná Pinguim, Tubaína Bolinha), energéticos (Red Boi, Monstrão), água, sucos, cervejas
  (Brahmosa, Skool, Heinekão, Coroa Extra, Itaipeba), destilados (Smirnova, Johnny Talker, Jack Danúbio, Pinga 52,
  Jägermestre, Bacardão, Sangue de Boiada), salgadinhos e doces (Dorinhos, Rúfulos, Chitos, Pringuels, Kit Kot, Orelo,
  Trakinhas, Nutelinha), mercearia (Miojinho, Tio Joca, Kicalvo, Café Pilantra, Heinsz, Hellmão…), remédios (Dorflexo,
  Neosaudina, Tylenou, Engove, Benegripe, Xarope Vique, Sal de Enho), higiene e limpeza (Colgato, Pombo, Rexonha,
  Pumpers, Omô, Ipezinho, Bombrilho, Raide) e versões japonesas/cyberpunk (Pokari Suor, Kirim, Poky, Kap Nudo,
  Neo-Kola, Synth-Up).
- Rótulos desenhados no próprio navegador (um atlas de 2048 px): latas, garrafas long neck, PET, garrafas de destilado,
  caixinhas, pacotes, potes, tubos, cartelas de remédio.
- Onde aparecem: gôndolas dos mercados e konbinis, expositores refrigerados (portas de vidro que abrem), prateleiras de
  farmácia/armazém/conveniência, estante de bebidas dos bares e boates, e DENTRO de geladeiras, armários, gavetas,
  armários de remédio e freezers dos mapas gerados (viram itens de verdade).
- Como item: comida/bebida/remédio com preço (aba 🧺 Itens, valor/raridade), nutrição (fome, sede, cansaço, estômago) e
  quente/gelado; cervejas e destilados embriagam; remédios curam ou tiram a ressaca. Mercado, farmácia, lanchonete e
  armazém passam a vender os produtos.
- Objeto avulso "Produto (paródia)" (catálogo → Mercado): escolha o produto no inspetor (parâmetro id); dá para pegar,
  examinar e comer/beber.

##### 🍦 Sorveterias e ☕ Cafeterias
- Aba 🏗️ → Estabelecimentos → **Sorveteria** / **Cafeteria**, com "Formato": loja de rua ou loja de shopping
  (gera o shopping com ela). Também aparecem sozinhas no sorteio das lojas do shopping e nas cidades grandes
  (9 quadras); a ferramenta 🏠 põe só a loja no mapa atual.
- Sorveteria: balcão refrigerado com 12 cubas de sabores atrás do vidro curvo, casquinhas e copinhos, bancada de
  coberturas, freezer de picolés, letreiro com casquinha gigante (texto editável), cardápio de parede, mesinhas
  bistrô, luminárias pendentes. Sorveteiro(a) vende casquinha, copinho, sundae, banana split, milkshake, açaí e picolé
  (cada sabor com a sua cor).
- Cafeteria: balcão com caixa, máquina de espresso (com vapor), moedor, vitrine de doces, cardápio, prateleira de
  cafés, sacas de café, cantinho do sofá, mesinhas. Barista vende espresso, coado, cappuccino (com desenho na espuma),
  latte, mocha, chocolate quente, chá, café gelado, croissant, pão de queijo, bolo e cookie.
- O pedido aparece no balcão/mesa e é consumível (E / duplo clique). Sorvetes e bebidas geladas vêm marcados como
  gelados (etiquetas "sorvete"/"gelado"), cafés e chás como quentes — a resistência ao calor/frio usa isso.

##### 🪩 Boates e show de luzes
- Aba 🏗️ → Estabelecimentos → **Boate** (Formato: Moderna ou Cyberpunk). A cidade moderna ganha uma boate num
  quarteirão e o mapa Cyberpunk pode sortear uma.
- Por dentro: entrada com bilheteria e dois seguranças, pista de LED, cabine do DJ (toca-discos girando, painel de
  LED), caixas de som com anel de luz, treliças com moving heads e estrobos, lasers em leque, globo espelhado, fitas
  de LED, bar com bartender e estante de bebidas, área VIP com sofás e corda, banheiros. Gente dançando na pista (as
  danças).
- **Show de luzes** (só o mestre): botão direito no DJ, na pista, numa caixa/luz do show → "🪩 Show de luzes…".
  Ligar/desligar, modo (Balada pesada, Disco, Arco-íris, Lounge, Uma cor, Só estrobo), 4 cores, velocidade, BPM,
  intensidade, luz da casa, e liga/desliga estrobo, lasers, moving heads e globo. "Sincronizar com a música": as
  luzes seguem os graves da música tocada na aba Áudio (sem música, seguem o BPM). Todos veem o mesmo show.
- Leve: as luzes são materiais e cones aditivos animados (nenhum shader muda); as luzes de verdade são só as 2 do
  palco + a da casa, que o show muda de cor/brilho.

##### ♨️ Fontes termais
- Aba 🏗️ → Temas → **Fonte termal (onsen)** (Japão feudal ou moderno): casa de banho com recepção (toalha, yukata,
  leite com café gelado, chá), vestiários masculino e feminino (cestos, armários, estações de banho), e duas fontes de
  água quente ao ar livre com pedras, vapor, bica de bambu, lanternas de pedra e cerca de bambu. Banhistas já relaxando.
- Botão direito na fonte → "♨️ Entrar na fonte termal" (ou E / duplo clique): o token anda até a borda, pula para
  dentro, senta no banco submerso encostado nas pedras, rosto sereno. "Sair da fonte" (ou andar / U) volta para fora.
- De molho, o cansaço baixa bem mais rápido (necessidades), e a água quente aquece quem está perto (temperatura).

### 🌊 Água, fogo e bombeiros

#### 🌊 Água com corpo, mundo aquático e natação

- **Água de verdade, vista de lado:** a água funda agora RECORTA o chão/terreno embaixo dela — a bacia real (fundo
  de areia, pedras, cascalho ou azulejo, plantas, troncos, peixes nadando em cardumes, itens que afundaram e tokens
  mergulhados) aparece pela água transparente, de cima e de lado. A parte da água ACIMA do chão em volta ganha
  **paredes d'água** transparentes que acompanham as ondas: olhando na horizontal, a água tem corpo (não é mais um
  tapete fino). Água rebaixada (nível abaixo do chão) ganha um barranco de terra até a superfície.
- **Volume de água que estica:** selecione uma água (ferramenta Selecionar) → aparece a caixa do volume com duas
  alças: **▲ topo** (sobe/desce a superfície, o fundo fica) e **▼ fundo** (profundidade, inclusive abaixo do chão).
  Botão direito no chão → **🧊 Criar volume de água aqui** (caixa d'água clara 1,5 m acima do chão). A ferramenta
  🌊 Água da lista da esquerda já cria água com 1,6 m de fundo.
- **Água avançada** (botão direito na água): "Chão em volta (m)", "Ver o fundo real", "Paredes d'água", "Peixes"
  (0 a 3), transparência (turva ↔ cristalina — em água clara dá para procurar itens no fundo).
- **Plataforma e fosso no terreno:** pincel 🖌️ → **🧱 Plataforma / fosso**: arraste para erguer um platô na altura
  escolhida (borda íngreme) ou cavar (altura negativa ou Shift). Se a altura passar da faixa do terreno, ela é
  ampliada sozinha mantendo o relevo já feito. Ponha a água em cima da plataforma ou dentro do fosso.
- **Gerador — água em volta do mapa:** "Mar (costa curva de um lado)" agora contorna os cantos do mapa com baías e
  cabos (não é mais uma faixa reta); "Mar em volta (ilha, costa irregular)" e a nova **"Lagoa clara em volta"**.
  A ilha ganhou a forma "Orgânica" também na janela da água.
- **Natação:** quem entra em água funda nada (animação de nado vista por todos). Em 3ª pessoa: **Ctrl mergulha,
  Espaço sobe**; parado, quem nada bem fica na profundidade e quem nada mal afunda. No tabuleiro: botão direito no
  token → **🤿 Mergulhar 1 m / ⬆️ Subir**.
- **Quão bem nada:** botão direito no token (mestre) → **🏊 Natação…**: slider de 0 (não sabe nadar) a 100
  (excelente). Afeta a velocidade de nado (0,45× a 1,55×), quanto tempo segura o ar (15 s a 120 s) e a flutuação
  (quem não sabe nadar fica com a cabeça debaixo d'água). Sem valor, usa o Atletismo da ficha.
- **Fôlego (🫁):** barra que só aparece debaixo d'água; esvazia com a cabeça submersa e enche na superfície. Sem
  fôlego, a regra do mestre (⚙️ Ajustes → Natação): perde PV aos poucos (padrão 2 PV a cada 3 s), cai a 0 PV, ou
  só avisa. **Equipamento de mergulho** (itens prontos em "Equipamento"): cilindro de mergulho (não perde fôlego),
  snorkel (respira logo abaixo da superfície) e máscara de mergulho (enxerga mais longe e perde fôlego mais devagar).

Limitações: o oceano infinito (mar/ilha/lagoa em volta) continua com o fundo desenhado pelo shader (sem recorte do
chão) — peixes e plantas dele só aparecem debaixo d'água; as paredes d'água de lagos arredondados usam a elipse
(não a costa irregular) para calcular a espessura; o cilindro de mergulho não esvazia; a velocidade pela ficha só
vale no cliente (o fôlego no servidor usa o valor do mestre, ou 50); o relevo do terreno continua com 256 degraus
de altura (plataformas muito altas ficam em degraus de alguns centímetros).

#### Água, bombeiros e barro


##### Torneiras e recipientes (79)
- **Pias com torneira** (pia de cozinha, pia de banheiro, pia inox): botão direito → **🚰 Abrir/Fechar a torneira**
  (ou duplo clique / **F** em 3ª pessoa). Torneira aberta = fio d'água caindo na cuba e som de água correndo (para todos).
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

##### Hidrantes e bombeiros (78)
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

##### Barro (85)
- Com **chuva** (depois de ~2 min o chão fica encharcado), **terra e grama viram barro**: aparecem manchas de barro
  molhado no chão (iguais para todos).
- Andar no barro **suja os pés e as canelas**; **correr** suja mais rápido e **espirra barro** (gotas marrons); correndo
  no barro dá para **escorregar** e cair (o corpo inteiro suja). **Deitado/caído** no barro (deitar, dormir, caído de
  bêbado, desmaiado, morto) também suja o **corpo inteiro**. O barro aumenta a 🧼 Sujeira.
- **Limpar**: chuveiro/banheira ligados, entrar fundo num rio/lago/mar, ou levar um jato de mangueira/hidrante. Sem
  lavar, o barro seco sai sozinho devagar (pés em ~20 min, corpo em ~90 min; o mestre muda). Mestre: botão direito no
  token → 🟫 Barro (sujar pés/corpo, limpar).

##### Ajustes do mestre
⚙️ Ajustes → **🚒 Água, bombeiros e barro**: comprimento da mangueira, alcance/vazão/raio do jato, água para apagar
objetos, tanque e enchimento, mangueiras por caminhão, vazamento do hidrante (liga/desliga, m²/s, área máxima), barro
(liga/desliga, quão molhado o chão precisa estar, sujeira, chance de escorregar, tempo para sair sozinho, respingos).
Sons novos na aba 🔊 Sons, categoria **🚒 Água e bombeiros** (torneira, enchendo, água jogada, jato, hidrante, sirene,
engate da mangueira): o mestre troca por arquivo, muda volume/tom ou silencia.

##### Para quem gera mapas
O gerador de cidades já põe `pack:fire-hydrant` nas esquinas dos quarteirões (`engine/generators.js`, `tryPut('fire-hydrant', …)`).

### 🧺 Itens, fichas, D&D, livros e calendário

#### 🧺 Biblioteca de itens, valores, dinheiro dos NPCs e fichas aleatórias

**Biblioteca de itens (aba 🧺 Itens, só o mestre).** Todos os itens do jogo num lugar só, por categoria — comida,
bebidas, poções e remédios, armas (as do Arsenal), munição e explosivos, armaduras, lanternas e eletrônicos, chaves,
ferramentas, livros e papéis, roupas, tesouros e joias, dinheiro, ingredientes, frutas e sementes, pesca e tudo o que
os armários dos mapas gerados guardam. Busca, quantidade e:
- **arraste para o chão** → o item fica num saquinho que qualquer jogador pega ("🎒 Guardar na mochila");
- **arraste para cima de um token ou baú** → vai direto para o inventário dele;
- 🎒 dar ao token selecionado · ⬇️ pôr no chão · ✏️ editar (nome, valor, raridade, dados) · ➕ item novo.
Os cartões do **Arsenal** também podem ser arrastados para o mapa. Só o mestre cria itens (o servidor recusa o resto).

**Valor dos itens.** Cada item tem preço e raridade (sem valor, comum, incomum, raro, muito raro, lendário — cor na
borda do slot). Itens medievais seguem os livros de D&D (pc, pp, po, pl); modernos, preços reais (R$ ou US$).
A moeda vem do sistema da mesa (D&D: moedas · Tormenta20: T$ · Chamado de Cthulhu: US$ · outros: R$) ou de
⚙️ Ajustes → 💰 Economia. O valor aparece na dica e nos detalhes do item; o mestre muda o valor de qualquer item (✏️).

**Dinheiro dos NPCs e venda.** NPCs têm dinheiro no inventário (vendedores têm mais; animais, nada). Botão direito
no NPC → **💰 Vender itens…** (ou "Vender itens aqui" na loja): o NPC paga metade do valor (ajustável) com o dinheiro
dele e fica com o item; sem dinheiro, hostil ou longe, ele recusa. Você recebe na ficha (moedas do D&D, tibares) ou em
notas no inventário — e esse dinheiro também paga as compras nas lojas.

**Fichas aleatórias.** Ficha nova já vem com atributos sorteados do jeito do sistema (D&D, Tormenta20, Ordem
Paranormal, Chamado de Cthulhu, Genérico e sistemas próprios). Todo token novo sem ficha — inimigos, aliados, NPCs dos
mapas gerados e montarias — ganha uma ficha própria (grupo "🎲 Automáticas" na aba Fichas). Fichas já preenchidas não
mudam. 🎲 "Rolar de novo" na ficha ou no menu do token; desligar em ⚙️ Ajustes → 🎲 Fichas automáticas.

#### 🐉 D&D: raças, equipamento e bestiário (criador de personagens)

**Raças (aba 🧝 Raça do criador).** 54 raças e 108 opções com sub-raças/ancestralidades do Livro do Jogador (2014 e
2024) e dos suplementos: humano (e variante), anão (colina, montanha, duergar), elfo (alto, floresta, drow, eladrin,
do mar, shadar-kai, pálido, astral), halfling (4 + 2024), draconato (as 10 cores + cromático, metálico e de gema),
gnomo (floresta, rochas, svirfneblin), meio-elfo, meio-orc, tiferino (9 legados infernais + abissal/ctônico/infernal de
2024), aasimar (protetor, flagelo, caído), firbolg, golias (e as 6 ancestralidades de gigante de 2024), kenku,
povo-lagarto, tabaxi, tritão, bugbear, goblin, hobgoblin, kobold, orc, yuan-ti, tortle, aarakocra, genasi (ar, terra,
fogo, água), centauro, leonino, minotauro, sátiro, changeling, kalashtar, metamorfo/shifter (4), forjado bélico,
githyanki, githzerai, fada, lebrino (harengon), corujino (owlin), dhampir, sangue de bruxa, renascido, plasmoide,
thri-kreen, giff, hadozee, autognomo, loxodonte, vedalken, híbrido simic, verdan, locathah, grung, kender e linhagem
personalizada. Cada uma mostra tamanho, deslocamento (voo/natação/escalada), visão no escuro, bônus de atributo,
idiomas, CA natural, armas naturais e os traços resumidos.
- **O boneco muda junto**: cor de pele/cabelo/olhos da raça, altura (halfling ~0,9 m, golias ~2,3 m) e proporções,
  orelhas (pontudas, élficas, de goblin, barbatanas, caídas, de elefante), **chifres** (tiferino, carneiro, bode,
  touro, espinhos dracônicos), **cauda** (diabólica, réptil, felina, leão, lobo, touro, cavalo, coelho), **focinho ou
  bico** (dragão, réptil, felino, touro, corvo, coruja, tartaruga, hipopótamo, tromba, mandíbulas), **presas**,
  orelhas no alto da cabeça (gato, coelho, tufos de coruja, antenas), **pele com escamas, penas, pelo, manchas, pedra,
  placas de forjado, quitina ou gosma**, pernas de bode/centauro, casco de tortle e olhos que brilham. Tudo ajustável
  na mesma aba ("Traços visuais") e vale nos 8 lados e em todas as animações. 🎲 "Variar aparência" sorteia outra
  aparência da mesma raça.
- **Ficha D&D**: ao aplicar, a raça entra na ficha — bônus de atributo, deslocamento, visão no escuro (também no
  token), idiomas, traços (bloco "【Raça】" nas notas), armas naturais e sopro do draconato. Trocar de raça depois
  desfaz os bônus antigos. O mestre escolhe a regra em ⚙️ Ajustes → 🐉 D&D: clássica (bônus fixos), flexível (Tasha:
  os mesmos bônus nos atributos que quiser) ou 2024 (sem bônus de raça).

**Equipamento (aba 🛡️ Equipamento).** Armaduras leves/médias/pesadas, escudo (heráldico, redondo ou torre), elmos,
todas as armas simples e marciais (corpo a corpo e à distância), munição, pacotes (explorador, aventureiro, assaltante,
artista, diplomata, sacerdote, estudioso), equipamento de aventura, ferramentas e focos de conjuração — com CA, dano,
propriedades, peso e preço do Livro do Jogador (na moeda da mesa). O quadro do topo mostra a **CA final** e o
**ataque de cada arma** (+acerto, dano) já com os atributos da ficha. A armadura, o elmo, o escudo (no braço esquerdo)
e a arma (na mão) aparecem no boneco. Ao aplicar, a ficha recebe CA, ataques, itens do inventário (os pacotes vêm item
por item) e, se marcar, o preço sai das moedas. As armas e o equipamento também estão na 🧺 biblioteca de itens.

**Monstros (aba 👹 Monstros, só o mestre — ou botão direito no chão → "Monstro aqui").** 50 monstros com billboard e
ficha (CA, PV, deslocamento, atributos, ataques, traços, ND/XP): goblin, hobgoblin, bugbear, kobold, orc, gnoll,
bandido, cultista, homem-lagarto, drow, cavaleiro, esqueleto, zumbi, carniçal, múmia, espectro, fantasma, vampiro,
lich, lobisomem, ogro, troll, gigante da colina, minotauro, harpia, gárgula, diabrete, diabo barbado, quasit, vrock,
cão infernal, lobo, lobo atroz, urso-pardo, urso-coruja, rato e morcego gigantes, aranha gigante, basilisco, filhote
de dragão vermelho, dragão vermelho jovem, serpe, hidra, o "Olho Tirano" (paródia de contemplador), mímico, cubo
gelatinoso e os 4 elementais. Busca, filtro por ambiente e ND.
- **Arraste o cartão para o mapa** (ou ➕ Colocar / 📍 Escolher lugar).
- **🎲 Inimigos aleatórios**: ND/nível do grupo + ambiente → um monstro, um grupo (líder + capangas) ou uma horda, com
  o XP do encontro; "Colocar" põe todos no mapa.
- **⚔️ Exército em lote**: N monstros (até 300) em grade, linha, coluna, cunha, círculo ou espalhados; inimigos,
  neutros ou aliados; PV médios ou rolados. **Cada um ganha a própria ficha.**
- Os billboards são pintados uma vez por tipo de monstro (50 goblins usam a mesma imagem), viram para o lado em que
  andam, respiram e os voadores pairam.

#### 📚 Livros, notas, estantes, calendário e examinar

###### 🔍 Examinar objetos
- Botão direito num objeto do mapa → **🔍 Examinar (ver em 3D)**. O objeto flutua no centro da **sua** tela
  (ninguém mais vê): **arraste** para girar em qualquer direção, **roda do mouse** aproxima/afasta, botão direito
  (ou Shift) arrastando desloca, **duplo clique** volta ao enquadramento, setas giram, **Esc** ou ✕ fecha.
- Itens da mochila com forma 3D também: objetos pegos do chão, armas do Arsenal e itens com o mesmo nome de um
  objeto do catálogo ("Barril", "Caveira"…) ganham o botão **🔍 Examinar** nos detalhes do item.
- Enquanto examina, as teclas não vão para o jogo (WASD não anda) e as janelas abertas somem; voltam ao fechar.
- É só uma cópia da forma: o objeto real não muda.

###### 📜 Notas e 📕 livros (mestre)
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

###### 📚 Estantes
- As estantes dos mapas gerados (estante antiga, moderna, estante dupla de biblioteca) já funcionam: duplo clique
  ou **F** abre a estante com as lombadas. Qualquer objeto vira estante pelo menu do mestre (**📚 Tornar estante**).
- Mestre (na janela da estante): **➕ Pôr livro** da coleção (livre, à venda, para alugar ou os dois),
  **📷 Novo livro com páginas PNG**, **💲 Preço / aluguel** por livro (venda, aluguel por N dias, multa por dia de
  atraso, "dá para folhear antes"), **🗑 Tirar**, **✏️ Nome**.
- Jogador perto da estante (2 m): **🎒 Pegar** (livre), **💰 Comprar**, **📅 Alugar** (cobra da carteira — moedas da
  ficha no D&D/T20 ou dinheiro do inventário — e marca a devolução no calendário dele), **↩️ Devolver** (com multa se
  atrasou), **📥 Guardar** um livro seu. Livro à venda/aluguel não sai pelo inventário comum.

###### 📅 Calendário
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

### 🍖 Necessidades, temperatura e higiene

#### Necessidades, cansaço e estados com animação


##### Fome, sede, cansaço e estômago
Cada personagem tem barras de 0 a 100 que andam com o **tempo de JOGO** (a hora da cena ativa + o dia do
calendário): quando a hora corre, quando o mestre adianta a hora ou quando vira a meia-noite. Parar o relógio para
tudo. Mudar a data pelo calendário (◀ dia ▶, "definir data") não conta como tempo passado.

| Barra | Padrão | Diminui com |
|---|---|---|
| 🍖 Fome | +4 por hora (metade dormindo) | comer |
| 💧 Sede | +6 por hora (metade dormindo) | beber (água do rio também) |
| 😴 Cansaço | +4 por hora acordado | dormir (−12,8/h) e descansar sentado/deitado (−2/h); café e energético tiram um pouco |
| 🫃 Estômago | −20 por hora (digere) | — comida e bebida **ocupam** o estômago |

**Limite para comer:** com o estômago cheio o personagem não come nem bebe mais (o servidor recusa: "🫃 Estômago
cheio — não cabe mais nada agora"). Comendo algo grande na mão, ele come mordida por mordida e para quando enche
(o resto fica na mão). Poções de cura não são barradas.

**Limiares** (avisam o dono e mostram um balão): Com fome (50), Faminto (75: anda curvado com a mão na barriga, mais
devagar), Inanição (100: perde 1 PV por hora). Com sede / Desidratado / Desidratação grave (perde 2 PV/h, a tela
escurece para o dono). Cansado (boceja), Muito cansado (curvado, mais devagar), Exausto (cambaleia). Empanturrado.
Nos limiares fortes entram as **condições do sistema da mesa** (Tormenta20: fraco, fatigado, exausto; Ordem:
debilitado, fatigado; D&D: exaustão) — saem sozinhas quando a barra baixa.

**HUD** (canto superior direito): o dono vê as barras do seu token (o da 3ª pessoa, o selecionado ou o primeiro dele),
os estados e o descanso em andamento; botões **💤 Dormir** e **☕ Descansar**. O mestre vê a do token selecionado
(⚙ abre a janela do token). Clique no título encolhe; ✕ esconde (Ajustes → 🍖 Necessidades mostra de novo). Move com
"🧩 Organizar a tela".

##### Dormir e descansar
Botão direito no seu token (ou a HUD): **💤 Dormir** (deita e dorme) ou **☕ Descansar** (senta). Também vale deitar
numa cama ou sentar numa cadeira. Com o tempo de jogo passando:
- **8 h dormindo = descanso longo**; **1 h sentado/deitado = descanso curto** (o mestre muda as horas). Acordar antes
  das 8 h (com pelo menos 1 h) dá o curto.
- As regras são as do **sistema da mesa**:
  - **D&D 5e** — longo: PV cheios e todos os espaços de magia · curto: 1 dado de vida + mod. de Constituição.
  - **Tormenta20** — longo: PV e PM + nível (dobro numa cama) · curto: o sistema não tem (só o cansaço baixa).
  - **Ordem Paranormal** — longo ("Dormir"): PV e PE + limite de PE (dobro numa cama) · curto ("Relaxar"): SAN + limite de PE.
  - **Chamado de Cthulhu** — longo: +1 PV e PM cheios · curto: +1 PM por hora.
  - **Genérico / outros** — longo: recursos cheios · curto: PV +25%, os outros +50%.
  - Recursos de **classe** do token (espaços, fúria, ki…) também voltam (longo: todos; curto: os de descanso curto).
  - Estados que melhoram com descanso (resfriado, debilitado, tonto…) baixam.
- O chat mostra o que voltou: "🌙 completou um descanso longo: +7 PV · +7 PE".

##### Estados com animação (só o mestre)
Botão direito no token → **🤒 Aplicar estado ▸** (rápido) ou **🍖 Necessidades e estados…**; também na janela
**✚ Condições…** (seção "Estados com animação") e no botão **🤒 Estados** da ficha. Jogadores só veem.

| Estado | Animação | Efeitos padrão |
|---|---|---|
| 🤧 Resfriado | treme um pouco, espirra e tosse | −5% velocidade; **quentes aliviam** |
| 🤒 Febre | treme, curvado, tosse | −15%; tela mais pálida para o dono |
| 🥵 Com calor | abana o rosto, enxuga a testa | **gelados aliviam** |
| 🥶 Com frio | abraça o corpo e treme | −10%; **quentes aliviam** |
| 😩 Debilitado | curvado, sem força | −20%; condição do sistema (Ordem: debilitado; T20: fraco) |
| 🩸 Sangrando | aperta o ferimento, pinga sangue | perde 3 PV/h de jogo; condição "sangrando" |
| 🦯 Mancando | manca (por cima do estilo de andar) | −35% |
| 🦵 Perna ferida | arrasta a perna, braço abre para equilibrar | −50%; T20/Ordem: lento |
| 💪 Braço ferido | segura o braço junto ao corpo | — |
| 😵‍💫 Tonto | cambaleia, mão na testa | −20%; a tela gira um pouco para o dono |
| 🤢 Enjoado | mão na barriga, ânsia de vômito | −10%; T20: enjoado |

Cada estado tem **intensidade** (slider), e por token o mestre liga/desliga **🔥 quentes diminuem** e **🧊 gelados
diminuem**. Em **Ajustes → 🍖 Necessidades → 🤒 Estados da mesa…** o mestre muda, para a mesa toda, a animação
(perna, braços, curvado, tremendo, rosto, animação de vez em quando), a velocidade, quanto quentes/gelados/descanso
aliviam, se passa sozinho com o tempo, PV perdidos por hora, gotas de sangue e a condição do sistema — e cria
**estados novos** ("➕ Novo estado").

Funciona no **boneco pintado** e no **personagem de PNG** (quadros próprios; mancar e tremer compõem com o estilo de
andar) e no **token comum** (balança, afunda o passo, treme — por transformação, sem trocar shader).

##### Comida e bebida
Cada comida/bebida sacia fome/sede e ocupa o estômago por tipo (água, suco, café — que tira cansaço —, cerveja,
destilado — que dá sede —, sopa, refeição, banquete, pão, fruta, doce, sorvete…) e sabe se é **quente** ou **gelada**
pelo nome. O mestre muda no item (**✏️ Editar → 🍖 Nutrição**) ou no prato do mapa (botão direito → **🍖 Nutrição
deste prato…**). Os detalhes do item mostram "🍖 −35 · 💧 −0 · 🫃 30% · 🔥 quente".

##### Mestre: Ajustes → 🍖 Necessidades e cansaço
Liga/desliga a mesa; **NPCs também** (desligado: só personagens de jogadores); avisos; condições do sistema; cada barra
(liga e multiplicador da taxa); velocidade geral; horas do descanso longo/curto; recuperação ×; **⏩ Passar o tempo**
(+1/+4/+8/+24 h). Por token (janela do token): valores ao vivo, **🥴 Exausto agora** (cansaço imediato), +25 cansaço,
+25 fome e sede, zerar, "neste token: padrão / sempre ligado / desligado", **☕ Descanso curto agora**, **🌙 Descanso
longo agora**, mandar dormir, acordar e os estados.

#### Temperatura: frio, calor, roupas, fogueiras, ar-condicionado e aquecedor


##### Frio e calor
Cada personagem tem duas barras novas na HUD de necessidades (aparecem quando passam de 25): **🥶 Frio** e **🥵 Calor**.
Elas seguem a **temperatura sentida** pelo token e andam em tempo real (cerca de 2,5 min para chegar quase lá, o
mestre muda) e também com o relógio de jogo. A HUD mostra a temperatura sentida (🌡️ −6 °C · ar −2 °C) e um 🏠 quando
o personagem está dentro de casa; clicar abre "de onde vem" o frio/calor.

| Limiar | Frio | Calor |
|---|---|---|
| 25 | 🥶 Com frio — abraça o corpo, treme, pele perde a cor | 🥵 Com calor — abana o rosto, enxuga o suor, pele corada |
| 60 | 🧊 Congelando — mais lento (T20/Ordem: lento) | 🌡️ Muito calor — fatigado |
| 85 | 💀 Hipotermia — perde 2 PV por hora de jogo, tela escurece | 💀 Insolação — cambaleia, perde 2 PV por hora de jogo |

As animações usam os estados "com frio"/"com calor", que entram e saem **sozinhos** pela barra (o mestre
continua podendo aplicá-los à mão; os dele não são mexidos). Tremor e pele azulada/pálida valem para boneco pintado,
personagem de PNG, imagem e modelo 3D.

##### De onde vem a temperatura
- **Clima da cena** (botão direito no chão → "🌡️ Clima / temperatura da cena…", ou Ajustes → 🌡️): automático por
  clima (temperado, subtropical, tropical, deserto com noites frias, frio, polar) + estação (a da natureza da cena ou
  escolhida) + hora do dia; ou **fixo** (o mestre digita os °C). Ajuste ±°C, temperatura de dentro de casa e isolamento.
- **Ao ar livre**: chuva esfria (−2 a −5 °C), nevando o ar fica abaixo de zero, vento esfria.
- **Dentro de casa**: sem vento nem chuva e mais perto da temperatura de dentro. O servidor sabe onde é "dentro" pelo
  telhado das construções geradas e pelas paredes (cômodo fechado; porta aberta deixa entrar o ar de fora). Cena com
  o céu desligado = masmorra/interior (12 °C no automático).
- **Fogueiras e lareiras acesas**, objetos pegando fogo e efeitos de fogo do mestre aquecem; **aquecedores** e
  **ar-condicionado** aquecem/esfriam até a temperatura escolhida. O calor **contorna paredes**: porta fechada segura
  no cômodo; porta aberta e o raio passa do cômodo → vaza para o lado de lá. Perto do fogo o frio "derrete" mais rápido.
- **Roupas**: casacos, agasalhos, capas, luvas, gorros, botas… vestidos pelo inventário (🧥 Vestir / 👕 Tirar) e a
  roupa do boneco pintado (casaco, sobretudo, capa, luvas). Casaco pesado esquenta no deserto; chapéu de palha e
  roupas leves protegem do calor.
- **Molhado** (chuva, rio) sente mais frio.
- **Comidas e bebidas quentes/geladas** (abaixo).

##### Roupas quentes e fontes de calor (mestre)
- Ajustes → 🌡️ → **🧥 Roupas quentes…**: tabela de regras (palavras do nome do item ou da peça do boneco → quanto
  aquece no frio e quanto protege do calor). Cada item também pode ter o seu valor (✏️ Editar → "🧥 Roupa quente").
- Ajustes → 🌡️ → **🔥 Fontes de calor…**: força (°C), raio (m) e "derrete o frio ×" por tipo (lareira de pedra,
  lareira moderna, fogueira, braseiro, objeto pegando fogo, ar-condicionado, aquecedor…).
- Botão direito em qualquer objeto → **🌡️ Fonte de calor…**: raio/força só daquela lareira, ou transforma qualquer
  objeto em fonte de calor (forno) ou de frio (bloco de gelo, câmara fria: força negativa). **👁 Mostrar alcance**
  pinta no chão até onde ela chega (respeitando paredes e portas).
- Botão direito num token → **🌡️ Temperatura…**: tudo o que está somando (ar, lugar, cada fonte com a distância,
  roupas, resistências, molhado), resistência natural ao frio/calor, "não sente frio nem calor" (morto-vivo, robô),
  dar/tirar resistência.

##### Ar-condicionado e aquecedor
Catálogo → categoria **Climatização**: ar-condicionado split (parede, só com controle remoto), ar-condicionado
portátil, aquecedor a óleo e aquecedor elétrico (as resistências acendem). Casas e estabelecimentos **modernos**
gerados já vêm com ar-condicionado na parede dos cômodos (desligado), com o **controle numa gaveta/armário** do cômodo.
- Ligar/desligar: E, duplo clique ou botão direito; **🎛️ Ajustar temperatura…** abre o painel (16–30 °C, resfriar,
  aquecer, ventilar).
- **Controle remoto** (item 🎛️, aba 🧺 Itens → Luz e eletrônicos, ou "🎛️ Dar controle remoto…" no aparelho): funciona
  até 15 m **apontado para o aparelho** (parede ou porta fechada no caminho bloqueia). Pode ser universal ou só de
  aparelhos escolhidos.
- Mestre: **⚙️ Configurar aparelho** — raio, força, "só com controle remoto", mostrar alcance.
- Sons de ligar, desligar, bipe e funcionando (loop) — editáveis na aba 🔊 Sons → "❄️ Ar-condicionado e aquecedor".

##### Gelados e quentes (estilo Breath of the Wild)
Bebidas geladas, sorvetes, picolés, açaí, milkshake… dão **resistência ao calor**; chocolate quente, café, chá, sopa,
ensopado, quentão… dão **resistência ao frio**, por alguns **minutos reais**, e aliviam a barra na hora. Valores
naturais por tipo (sorvete +8 °C por 6 min; refrigerante gelado +5 °C por 4 min; sopa +9 °C por 8 min; café +5 °C por
5 min); o mestre muda com os sliders no ✏️ Editar do item ("🛡️ Resistência"). Aparece na HUD com o tempo que falta.
Na aba 🧺 Itens há as categorias **🧊 Gelados** e **♨️ Quentes** e as roupas de frio (casaco de inverno, de peles, parka,
agasalho, manto de lã, luvas, gorro, cachecol, botas de neve…).

##### Configuração da mesa (Ajustes → 🌡️ Temperatura e clima, mestre)
Liga/desliga a simulação; animação automática; pele perdendo a cor; jogadores veem a temperatura; roupa do boneco
conta; velocidade (segundos reais e horas de jogo); faixa de conforto; frio/calor máximos; quanto o molhado esfria.
As barras 🥶/🥵 também podem ser ligadas/desligadas em Ajustes → 🍖 Necessidades (e só valem para os personagens que as
necessidades acompanham: jogadores, ou NPCs com "NPCs também").

##### Segurança
Jogadores não mudam temperatura, resistências, roupas vestidas de outros, nem configuram aparelhos pelo console: o
servidor recusa (`thermo`, `tbuff`, `worn`, `thermal`, `heat`, `interact` do aparelho, `temp.cfg`, `temp.token`,
`temp.device { cfg }`, clima da cena).

#### Banheiro, necessidades fisiológicas, nojo e higiene


##### Bexiga e intestino
Duas barras novas na HUD de necessidades: **💦 Bexiga** e **💩 Intestino** (0–100). Começam vazias e sobem quando o
personagem **bebe** (bexiga) ou **come** (intestino): o que entra fica "a caminho" e escoa em tempo real — quanto mais
bebeu, mais rápido sobe (a água leva ~1,5 min para chegar quase toda; o mestre muda). Com o relógio de jogo correndo
também sobem devagar. Cada comida/bebida tem um **slider** de quanto enche cada barra (✏️ Editar → 🍖 Nutrição; padrão
pelo quanto sacia: água ~29, cerveja ~14, banquete enche o intestino ~50).

| Limiar | Efeito |
|---|---|
| 1% | já dá para urinar/evacuar |
| 60% | 🚻 vontade (aviso ao dono e balão) |
| 90% | 😖 **apertado**: pernas juntas e pulinhos, mãos segurando, anda mais devagar (×0,6), e chance de **acidente** |
| 100% | faz na roupa |

**Como fazer** (o personagem precisa estar vivo e fora de veículo):
- **Atalhos**: **F8** urinar aqui, **F9** evacuar aqui (⚙️ Ajustes → ⌨️ Atalhos; "os dois" e "tapar o nariz" também têm
  atalho configurável). Os botões 💦/💩 também aparecem na HUD. Apertar de novo para.
- **Botão direito no chão** → "💦 Urinar aqui / 💩 Evacuar aqui / 🚽 Os dois aqui": o personagem vai até o lugar.
  Masculino urina em pé e o jato vai até o ponto; feminino agacha em cima do lugar.
- **Vaso sanitário** (botão direito → "Urinar/Evacuar/Os dois no vaso", ou duplo clique/E → painel do vaso): sem limite,
  menos entupido; feminino senta, masculino urina em pé na frente; evacuar é sentado para os dois. Urinar e evacuar
  juntos alivia as duas barras.
- A sujeira fica no chão do tamanho da porcentagem (1% = poça/pilha pequena, 100% = grande). A poça de urina seca em
  20 min reais e o vômito em 40 (o mestre muda; 0 = nunca); fezes ficam até o mestre limpar.

**Acidente (≥ 90%)**: de vez em quando sobe uma notificação **só para o dono** do token: **😣 Segurar** (a barra sobe
1% por minuto real; em 100% acontece na roupa) ou **💦 Fazer aqui**. Sem resposta, segura. Feito na roupa: poça embaixo,
o personagem fica **🦨 sujo** (fede) até tomar banho. NPCs seguram sozinhos.

O **sexo da animação** vem do boneco pintado (base feminina/masculina) ou da ficha; o mestre escolhe no token.

##### Fedor e nojo
Poças, pilhas, vômito, vaso sem descarga e gente imunda/suja de acidente têm um **raio de fedor** proporcional ao
tamanho. Dentro dele sobe a barra **🤢 Nojo** — mais rápido perto da origem (o próprio fedor não conta). Opções:
- **Máscara** (item da biblioteca: cirúrgica, de gás, de bico; ou a máscara do boneco pintado): anula o fedor. Coloque
  pelo inventário (😷 Pôr a máscara) ou pelo botão direito no token.
- **Tapar o nariz**: perto do fedor aparece o botão "🤏 Tapar o nariz" no canto esquerdo (não cobre os outros
  prompts); reduz o nojo para 25% e o personagem segura o nariz. Solta sozinho longe do fedor.
- **Constituição/Vigor** alto resiste (D&D CON, T20 CON, Ordem VIG, CoC CON).
- Longe do fedor o nojo cai. Com 65% o personagem fica enjoado (mão na barriga, ânsias); em **100% vomita** (poça
  verde, que também fede) e **todos os atributos da ficha caem 1** por 10 minutos reais (o mestre muda a penalidade e
  o tempo); depois voltam sozinhos.

##### Sujeira, suor e banho
**🧼 Sujeira** sobe com o tempo de jogo, correndo, em combate e no calor.
Com 70% o personagem **fede** (afeta o nojo de quem está perto). Só **chuveiro**, **banheira** ou banho em **rio/lago/
mar** limpam: botão direito no chuveiro → "🧼 Tomar banho" (entra no box e abre a água) ou "Abrir/Fechar a água";
a água cai do chuveirinho, o personagem esfrega a cabeça e o corpo e fica molhado. Na água grande, basta entrar.

##### Vaso sanitário
Painel do vaso (botão direito → "🚽 Vaso sanitário…" ou duplo clique/E): estado, entupimento, itens dentro, sentar,
urinar/evacuar, **🌊 Dar descarga**, **🗑️ Jogar item no vaso…** (da mochila), **🪠 Desentupir** (precisa de um
desentupidor na mochila), **🧤 Tirar os itens** (dá nojo).
- Cada item tem um **tamanho** (1 = entope sozinho): papel e moedas quase nada; chaves, comida pequenos; livro médio;
  espadas, armaduras, roupas e botas grandes. O mestre muda por item (✏️ Editar → 🚽 Tamanho) e por tipo (Ajustes →
  🚽 → 📏 Tamanho dos itens por tipo). Itens pequenos acumulam aos poucos.
- **Entupido + descarga**: a água transborda e **se espalha pelo chão do cômodo respeitando paredes e portas** (porta
  fechada segura a água no banheiro; aberta, passa). Quem pisa fica molhado e faz respingos. Seca sozinha (15 min
  reais) ou pelo mestre.
- **Desentupidor**: cada uso baixa o entupimento e empurra os itens; desentupido, a próxima descarga leva tudo.
- **Vaso destruído** (qualquer dano/explosão/fogo): **jorra água para cima** sem parar e a água se espalha, até o mestre
  **fechar o registro** ou **consertar**.

##### Mestre
- Ajustes → **🚽 Banheiro e higiene**: liga/desliga o sistema e cada parte (acidentes, fedor/nojo, vômito, sujeira,
  inundação, jato), NPCs também, velocidades, chance de acidente, % por minuto segurando, tempo para responder, raio do
  fedor, Constituição, penalidade do vômito e duração, chuveiro, inundação (m² por descarga, por segundo, máximo,
  secagem), tamanhos por tipo, limpar toda a sujeira da cena. As barras também ligam/desligam e têm taxa em Ajustes →
  🍖 Necessidades.
- Botão direito num token → **🚽 Banheiro e higiene…**: sliders de bexiga, intestino, nojo e sujeira; sexo da
  animação; nariz tapado, máscara, sujo, segurando; na hora: urinar, evacuar, os dois, acidente, vomitar, parar, banho
  instantâneo, tirar a penalidade; simulação deste token sempre ligada/desligada.
- Painel do vaso: slider de **entupimento**, tirar itens, limpar, fechar/abrir o registro, consertar, secar a água.
- Botão direito no chão: "🧽 Limpar a sujeira aqui".
- Todo token gerado já vem com o sistema (NPCs também, a menos que o mestre desligue).
- Sons no catálogo editável (🔊 Sons → 🚽 Banheiro): descarga, entupido, desentupidor, plop, vômito, xixi, chuveiro,
  jato do vaso quebrado.

##### Limitações
- O fedor não é bloqueado por paredes (é um raio). A inundação é rasa (uma lâmina por célula de 0,5 m) e só no andar
  do vaso; não sobe escadas nem sai por janelas.
- O "banho" em água grande é avisado pelo cliente do dono quando o personagem está dentro de um rio/lago/mar com
  profundidade (o servidor confere a área da água por alto).
- O personagem de imagem comum (sem boneco/PNG) só agacha/inclina; as poses completas são do boneco pintado e do PNG.

### 🩸 Combate, gore, terror e portas

#### 💀 Morte e gore

**Morte por cenário.** O personagem morre do jeito em que está: **sentado** numa cadeira, banco ou sofá morre sentado
(tranco, cabeça tombada para a frente ou jogada para trás, braços pendurados) e continua no assento; **na cama** fica
deitado na cama; **dentro do carro** o motorista cai sobre o volante e o passageiro tomba no banco; **na água** o corpo
boia de bruços, balançando; **em pé** cai de costas (golpe pela frente) ou de bruços (golpe pelas costas). Vale para o
boneco pintado, o personagem de PNG e a imagem comum (que tomba de lado na cadeira/no banco do carro). Quem entra
depois vê igual (o cenário fica gravado no token).

**Corpo que desliza (ragdoll leve).** Ao cair, o corpo recebe o empurrão do golpe que matou: escorrega um pouco no chão,
**desce rampas e telhados inclinados**, cai da beira de mesas e degraus e para nas paredes, deixando um **rastro de
sangue**. Parado, o sangue continua **jorrando** por alguns segundos, a **poça cresce** e escorre para o lado mais baixo.
Dura no máximo ~3,5 s e depois o corpo congela (custo zero). Desligável em 💥 → "Gore em combate".

**Sangue no sentido do corte.** Golpes de espada, machado, faca e tiros espirram sangue **para onde a lâmina/bala foi**:
golpe lateral → o rastro corre pelo chão para o lado do corte, sobe no tampo da mesa que estiver no caminho, respinga
na lateral do armário e termina na **parede mais próxima** com respingo e escorrido; estocada e tiro → atrás do alvo;
golpe de cima → à frente. Luta longa suja a sala inteira: até 1400 manchas por cena, e quando enche as manchas antigas
**se fundem** em poças maiores (nada some de repente). **O mestre controla a quantidade**: aba 💥 Destruição →
"Quantidade de sangue nos golpes" (**0 = sem sangue**, 1 = normal, 3 = muito). Cada jogador ainda pode esconder o sangue
só para si (⚙️ Ajustes → 🩸 Sangue).

**Desmembrar pelo menu (mestre).** Botão direito em qualquer token → 🪓 **Desmembrar (parte e atacante)…**: escolha a
parte (braço/mão esquerda ou direita, perna esquerda ou direita, cabeça) e **quem executa** (monstro/NPC com arma branca;
sem arma = garras/dentes). O atacante avança, golpeia, a parte voa com o toco jorrando e o sangue corre no sentido do
corte. Braço/mão: grito e recuo; perna: o alvo desaba; cabeça: o corpo fica de pé um instante jorrando pelo pescoço e cai
morto. **Jogadores podem desmembrar** (golpes cortantes e explosões em tokens com desmembramento ligado) só se o mestre
deixar: 💥 → "Gore em combate" → *Jogadores podem desmembrar* (desligado, o servidor recusa).

**GLORY KILLS.** Ligue em 💥 → "Gore em combate" → *GLORY KILLS* e escolha se vale **só para jogadores** ou **para todos**
(o mestre também escolhe). Quando um golpe vai zerar o PV do alvo, **o alvo não cai**: quem bateu vê
**💀 GLORY KILL · 🏳️ Poupar · 💤 Desmaiar** (teclas 1/2/3; sem escolha no prazo, morte comum).
- **GLORY KILL**: execução animada conforme o **tamanho** do alvo — pequeno (pisão, chute para longe), médio
  (decapitação, braço + estocada, pernas e cabeça), grande (tendões e cabeça com salto, escalada com estocadas), enorme
  (estripar, golpe na coroa) — atacante e vítima animados, membros arrancados, jorros, tremor e câmera cinematográfica
  opcional (para quem escolheu; os outros ligam em ⚙️ Ajustes → 💀 Glory kills). Todos veem a mesma cena.
- **Poupar**: o alvo volta com 1 PV e foge correndo.
- **Desmaiar**: o alvo só cai (PV 0, deitado), **sem sangue**. O mestre acorda pelo botão direito → 🫁 Acordar.

#### 🧟 Monstros de terror

**Só o mestre.** Aba **🧟 Terror** na barra lateral (jogadores não veem; o servidor recusa jogador que tente criar,
salvar ou transformar o próprio token em monstro). Também: botão direito no chão → "🧟 Monstro de terror aqui…".

**Criador próprio, separado do de personagens.** Prévia grande (gira nos 8 lados, toca 🧍 parado, 🚶 andar, 🏃 correr,
😱 grito, 🌀 espasmo e 🩸 ataque **com som**). A prévia usa os mesmos quadros que vão para o mapa. Abas:
- **🧬 Corpo**: humanoide, curvado e esquelético, gigante pesado, rastejante (de quatro), **aracnídeo** (torso sobre corpo
  de aranha com 8 patas), **cauda de serpente**, **massa amorfa** de carne, **fantasma** flutuante; altura de 0,6 a 5 m,
  músculos, gordura, braços compridos demais, corcunda, pescoço esticado.
- **🦴 Partes**: 2/4/6 braços; cabeça (rosto humano, sem rosto, caveira, **sem cabeça**, elmo de sino, elmo de cunha,
  gaiola de ferro, caixa, saco costurado, cacho de olhos, **cabeça que se abre em 3 mandíbulas**, duas cabeças, pescoço
  comprido); olhos (órbitas vazias escorrendo, brilhando, olhos demais, um olho só, costurados, nenhum); boca (**rasgada de
  orelha a orelha**, **mandíbula deslocada**, costurada, presas); garras, costelas expostas, pele costurada, espinhos de
  osso, boca na barriga, tentáculos (0–6), asas rasgadas ou de osso, cabelo (inclusive longo cobrindo o rosto).
- **⛓️ Arma**: cutelo gigante, lâmina enorme, marreta, gancho de açougue — **arrastada no chão** ao andar —
  e até 3 correntes arrastando com ganchos.
- **🎨 Pele**: cor, material (pálida, podre, queimada em brasa, retalhos costurados, mofo, veias, quitina, ossos),
  sangue, brilho nos olhos, translucidez fantasmagórica, roupa (trapos, avental de açougueiro, vestido, manto, hospital).
- **🏃 Movimento**: parado (espasmos, balanço pesado, **cabeça girando 360°**, agachado de quatro, imóvel), andar
  (**quebrado** com a perna arrastando, pesado, rastejar, **de costas como aranha**), correr (frenético, **de quatro**,
  investida) e expressão exagerada (grito, sorriso arreganhado, fúria, vazio, agonia).
- **🔊 Sons**: passos, arrasto, rosnado, grito, respiração e ambiente — cada um pode ser automático, uma das 19
  sínteses de terror, **outro som do jogo**, um áudio da mesa (🗂️) ou um **arquivo importado** (📁), com volume e tom.
  As sínteses também ficam no **🔊 Sons** do mestre (categoria 🧟 Monstros de terror) para trocar em toda a mesa.
- **📜 Ficha**: ameaça (ND automático ou escolhido), notas; mostra o bloco de estatísticas.
- **📚 Presets**: 15 criaturas prontas (Carrasco de Ferro, Açougueiro, Coisa sem Rosto, Noiva Afogada, Rastejante do
  Porão, Mãe-Aranha, Serpente de Carne, Massa Faminta, Decapitado Acorrentado, Gêmeos Costurados, Anjo Carbonizado,
  Criança da Caixa, Pescoço Comprido, Cão de Carne, Enxame de Olhos) e os monstros **💾 salvos na mesa**.
- **🎲 Aleatório** com a barra "simples ↔ bizarro"; **✅ Criar no mapa** (vários de uma vez) ou **📍** escolher o lugar.

**No mapa.** O monstro é um token comum (mesmo material dos outros tokens): vira para os 8 lados, anda/corre com as
animações contorcidas, pode ser desmembrado, morrer e sofrer o gore como os outros. Faz barulho sozinho: pisadas e
corrente/lâmina a cada passada, respiração e rosnados parado, grito quando dispara a correr. Botão direito no monstro
(mestre): **😱 Gritar**, **🌀 Espasmo**, **🔄 Girar a cabeça**, ✏️ Editar. Fantasmas ficam translúcidos e tremulando.

**Ficha automática.** Em D&D 5e o monstro ganha um bloco de monstro (CA, PV em dados, ataques pelas partes — garras,
mordida, arma gigante, correntes, tentáculos —, Presença Aterrorizante, Grito Horrendo, traços do corpo); nos outros
sistemas, ficha de criatura hostil com os ataques e traços nas notas. "Rolar de novo" rola os PV do monstro.

#### 🔑 Portas trancadas, chaves e arrombamento

**O mestre tranca e destranca qualquer porta** (botão direito → 🔒 Trancar / 🔓 Destrancar, ou ⚙️ Configurar porta →
"Trancada"). Vale para as portas das paredes e para as portas soltas do catálogo.

**Chaves (só o mestre cria).** Botão direito numa porta → 🗝️ **Criar chave para esta porta…**: nome, ícone (🗝️ 🔑 💳)
e onde ela fica — **no chão, ao lado da porta** (pode ficar *oculta* até alguém achar) ou **no inventário de um token**.
Selecione várias portas (Shift+clique) antes para uma chave que abre todas. 🔎 **Onde estão as chaves** mostra quem
está com cada uma (e apaga, se quiser). A chave é um item do inventário: passa de mão em mão, vai para baús etc.
Jogadores não criam nem copiam chaves (o servidor recusa).

**Com a chave.** Num personagem seu perto da porta (até ~3 m): **E / duplo clique** destranca e abre a porta trancada;
botão direito → 🔑 Destrancar / Trancar com a chave. Sem a chave: "🔒 Está trancada" — só arrombando ou, se o mestre
deixar, forçando a fechadura. Na chave caída no chão, **F** pega direto para a mochila.

**Porta do mestre.** ⚙️ Configurar porta → **Porta do mestre** (ou botão direito → 👑): os jogadores não abrem, não
fecham, não trancam, não usam chave e não forçam a fechadura — só o mestre (e botões/alavancas que ele ligou à porta).

**Arrombar.** 🦶 **Arrombar (chute)** perto da porta: o servidor rola o chute (1d6+2) contra os **PV da porta** e conta
no chat ("PV da porta 18/25"); a 0 PV ela se despedaça (porta solta: sobra só o batente). O mestre escolhe em
⚙️ Configurar porta: **Pode ser arrombada/destruída** (desmarcado = indestrutível: "ela não cede"), **PV máximos** e
**PV atuais** (vazio = padrão: madeira 25, metal 70), e **Fechadura aceita gazua**. 🔧 Consertar devolve a porta.
Armas de jogador também tiram PV da porta (no máximo 40 por golpe).

### ⚡ Desempenho

#### ⚡ Sem travadas

- **Entrar na mesa:** uma jogadora entrando numa mesa com vila levava ~50 s (compilação de shaders sem paralelismo e
  uma busca interna refeita a cada objeto). Agora 3–7 s. Construções aparecem aos poucos enquanto a placa de vídeo
  prepara os gráficos (no máximo 2,5 s escondidas cada), em vez de a tela parar.
- **1º token da sessão** numa cena vazia: 1,2 s (alta) / 2,7 s (ultra) de tela parada → um soluço único de ~0,4 s.
- **Lanterna, farol e golpe com tinta** não compilam nada no meio do jogo (a 1ª lanterna em ultra travava 1,5 s).
- **Cidades grandes** têm LOD: com o telhado no lugar e a câmera longe, o interior sai do desenho (182 → 43 ms por
  quadro na cidade grande em "alta").
- **Vegetação:** pinheiros e arbustos novos ficaram mais leves (floresta grande em ultra: 69 → 8 ms de GPU).
- **Efeitos novos** (profundidade de campo, luz volumétrica) vêm desligados em "alta" e ligados em "ultra"; ligue em
  ⚙️ Ajustes → Gráficos.
- **Para quem cria módulos:** pré-aqueça com `app.scenes.warmObject`, nunca troque o shader de algo visível, e meça
  com `tools/qa/tests/{hitch,spawnhitch,tokenhitch,joinprof}.mjs` (programas novos e pior quadro).

## 🆕 Versão 6 — o que mudou

Tudo o que foi pedido no "Claudio4". Situação de cada pedido, números e limitações em
[`docs/RELATORIO_V6.md`](docs/RELATORIO_V6.md). Testes automáticos em `tools/qa/tests/v6*`.

### 🎮 Ajustes rápidos

- **Novo nome:** o projeto agora se chama **PlayboyTop Simulator**.
- **Frio:** a barra de frio sobe 2× mais rápido (esquentar perto do fogo continua igual).
- **Pulo mais alto:** 1,15 m sem ficha (antes 0,95 m), e no ar o personagem agarra bordas baixas (até 60 cm acima dos pés) e sobe: dá para pular
  cercas e subir no teto de carros correndo + Espaço.
- **d10:** o lado 10 agora mostra "10". No d100 os dados continuam 00–90 e 0–9.
- **Desfoque (profundidade de campo):** intensidade mais gradual — 15% é leve, 45% (padrão) moderado, 100% forte.
- **Mortos ficam parados:** personagem morto (ou com PV zerado) não anda, não levanta, não vira e não anima pelo
  jogador — só o mestre move. Outro personagem ainda pode carregar o corpo.
- **Proteção da aba (Ctrl+W):** atalhos do navegador (Ctrl+S, Ctrl+D, Ctrl+P, F3…) não atrapalham mais o jogo fora de
  campos de texto. Ctrl+W, Ctrl+T e Ctrl+N o navegador não deixa bloquear numa aba comum, então fechar ou recarregar
  a aba no meio da mesa pede confirmação. Para bloquear até o Ctrl+W, use a **tela cheia do jogo** (botão ⛶ na barra
  de cima ou F11); para sair dela, segure Esc. Liga/desliga em ⚙️ Ajustes → "🛡️ Proteção da aba".

### 🌊 Água, gelo e pontes

**Pontes firmes.** Dá para andar, correr e pular por cima de todas as pontes (rio da vila, praças e rio da cidade,
cidade medieval, ponte arqueada do Japão, pontes do mapa desenhado) sem cair no rio nem "quicar" na água. Os
corrimãos seguram quem anda de lado e, por baixo da ponte, quem está nadando passa normalmente. Na cidade medieval
a ponte de pedra agora atravessa o rio no caminho da estrada. Os passos em cima da ponte soam como madeira, não como
água.

**Grama só em terra.** A grama, as flores do terreno e a "Grama animada (área)" não nascem mais dentro de nenhuma
água: mar, rio, lago, piscina, pântano, água rasa, volume de água ou poça. Criou, moveu ou apagou uma água, a grama
em volta se ajusta sozinha.

**Mar mais leve.** O mar não é mais desenhado embaixo da terra (ilha, costa ou morros do terreno que saem da água), e
corais, algas, pedras e peixes não aparecem onde a terra cobre a água. Nada muda na aparência — só sobra processamento.

**Água congelada.** Com **neve no máximo** (🗺️ Cena → Clima → ❄️ Neve no último ponto), toda a água da cena — mar, rios,
lagos, piscinas, pântanos — vai virando gelo em cerca de 40 segundos (e derrete em cerca de 1 minuto quando a neve
diminui). Com o gelo firme:
- dá para andar por cima (ninguém afunda nem nada; quem estava nadando sobe para cima do gelo);
- em 3ª pessoa o personagem **desliza**: arranca devagar e continua escorregando depois de soltar as teclas;
- correndo — e principalmente virando de repente — ele pode **escorregar e cair** (levanta sozinho em seguida);
  quem tem Acrobacia/Atletismo alto na ficha cai menos;
- os passos soam como piso duro (ou neve, se estiver acumulando).

O mestre controla em **⚙️ Ajustes → 🌊 Água e umidade → Água congelada** ou clicando com o botão direito em qualquer água:
*Automático (congela com a neve no máximo)*, *Congelar agora* ou *Nunca congelar*. Só o mestre muda isso. Quando derrete,
quem estiver em cima do gelo cai na água.

### 🧍 Personagens e animações

#### 🧍 Personagem de PNG visto de lado e de ¾
O personagem importado de um PNG ("Personagem a partir de PNG") continuava perfeito de frente e de costas, mas de lado
e na diagonal aparecia quebrado. Agora:
- **Cabeça**: não fica mais com o alto em forma de "taça" de perfil nem com uma placa de cabelo solta atrás do rosto na
  diagonal — a profundidade da cabeça segue a altura dela (mesmo quando a pele e o cabelo têm cores parecidas) e o alto
  da cabeça fecha como numa esfera. O pescoço não vira mais uma "gola" funda quando o cabelo cai pelos ombros.
- **Braços e mãos**: o pedaço de calça/quadril que aparece entre o punho e o corpo na imagem não é mais "colado" no braço
  (na diagonal virava uma faixa ou um bloco de calça no meio do braço, com a mão solta embaixo). A parte do tronco e da
  coxa escondida atrás do braço só é usada de frente e de costas; na diagonal e de lado ela some.
- Nada muda de frente: a imagem continua pixel a pixel.
- Billboards de 2 e 4 lados (Propriedades → Mídia → Lados do billboard) foram conferidos em 8 ângulos e estão certos.

Limitação: os lados e o ¾ continuam reconstruídos a partir de uma imagem só — para perfis fiéis, envie uma imagem de lado
no assistente.

#### 💬 NPCs e personagens conversando sentados
Quem está **sentado** (cadeira, sofá, banco, banquinho ou no chão) agora **conversa sentado**: as pernas e o jeito de
sentar continuam (pernas cruzadas, esparramado, lótus…) e o tronco, a cabeça, os braços e o rosto fazem os gestos da
conversa — quem fala gesticula, quem escuta acena, ri, cruza os braços, coça a cabeça, aponta…, alternando quem fala.
- Vale para os grupos que os geradores já criam sentados: mesas de bar, restaurante e refeitório, bancos de praça,
  guardas no quartel, príncipes no salão etc.
- Para começar: botão direito no seu personagem sentado → 💬 Conversar com quem está perto (ou selecione vários e
  converse), como de pé.
- Levantar no lugar continua a conversa de pé; andar para longe sai dela. Editar o token não encerra mais a conversa de
  quem está sentado.

#### ⚔️ Finalizações (ataque letal)
Com 💥 → "Gore em combate" → **💀 Finalizações** ligado, quando um golpe vai zerar o PV do alvo ele **não cai** e quem
atacou escolhe (teclas **1 a 5**, só enquanto a escolha está aberta):
1. **🥊 Nocautear** — golpe na nuca ou dois socos; o alvo cai **desacordado e vivo** (PV 0). O mestre acorda pelo botão
   direito → 🫁 Acordar.
2. **💀 Matar** — execução animada conforme o tamanho do alvo (estocada no peito, golpes em sequência, pisão, chute para
   longe, escalada e estocadas, estripar) **sem arrancar membros**.
3. **🗡️ Desarmar** — a arma do alvo voa da mão e **cai no chão** (num saquinho que dá para pegar); o alvo **se rende de
   joelhos com as mãos para o alto**, com 1 PV, até andar.
4. **🦵 Desmembrar** — arranca **um braço ou uma perna**; o alvo cai **em choque, vivo** (PV 0), sangrando.
5. **🪓 Decapitar** — arranca a cabeça (degola, salto e degola, golpe na coroa…); morto.
- **Ataque de NPC** (token sem dono jogador): a escolha aparece para o **mestre**, nunca para os jogadores ("Finalizações
  valem para: Todos" — padrão novo). Ataque de jogador: só aquele jogador escolhe (nem o mestre escolhe por ele).
- A escolha reaparece sozinha se a página for recarregada enquanto o prazo corre.
- **Sem escolha no prazo** (padrão 20 s, ajustável): morte comum, como antes.

#### 🛁 Banho de banheira
"Tomar banho na banheira" agora é **sentado e reclinado dentro da banheira** — o corpo fica abaixo da borda, as pernas
esticadas ao longo dela, um braço apoiado na borda e a outra mão esfregando o braço (trocando de lado). O personagem se
encaixa na banheira mesmo girada. O chuveiro continua de pé.

#### 🐎 Cavalos
- A coxa de trás tinha uma "placa" solta saindo do corpo (parado, andando e galopando): sumiu.
- A crina era uma fileira de plaquinhas soltas que, de lado, pareciam dentes pretos; agora é uma crina contínua que cai
  pelo lado do pescoço, com a ponta ondulada.
- Conferido parado, a passo, a trote, a galope e montado, de 6 ângulos (mula e camelo também).

#### 👻 Monstros de terror translúcidos
Os monstros com translucidez (fantasmas e qualquer criatura com "Translucidez fantasmagórica") ficavam riscados por
**linhas pretas** — a transparência era um pontilhado que deixava buracos e o contorno/sombreamento dos gráficos "alta" e
"ultra" desenhava uma grade escura em cima. Agora a translucidez é **de verdade** (suave, tremulando como antes), sem
linhas, em todas as qualidades. O 1º fantasma da sessão aparece sem travar.

### 🛠️ Mestre e interação

#### 🎒 Guardar na mochila o que você pega do cenário
- Olhando para um objeto pequeno (vela, garrafa, livro, comida…), o aviso mostra **"F — Pegar … · B guarda na mochila"**.
  **F** põe na mão; **B** pega e guarda direto na mochila, num passo só.
- Com algo na mão aparece a etiqueta **"✋ Na mão"** na tela, com **🎒 Guardar (B)**, **⬇️ Largar** e um atalho para abrir
  a mochila. Dá para **arrastar a etiqueta** para dentro da mochila aberta (tecla I) — ou o bloco "✋ Na mão" que aparece
  dentro da própria janela da mochila.
- Botão direito no objeto: **🎒 Guardar direto na mochila**. Botão direito no seu personagem segurando algo:
  **🎒 Guardar na mochila**.
- Se não couber (mochila cheia ou pesada demais), aparece o aviso e o objeto continua onde estava. Ao guardar, a
  confirmação mostra quantos espaços sobraram (e o peso, se o mestre limitou).
- A tecla pode ser trocada em ⚙️ Ajustes → Atalhos ("Guardar na mochila").

#### 🧱 Nada de interagir através das paredes
- Cadeiras, camas, armários, baús, geladeiras, portas, aparelhos e objetos do outro lado de uma parede (ou de uma porta
  ou janela fechada) não mostram mais o "E", e o botão direito avisa **"Tem uma parede no caminho — dê a volta"**.
- Abra a porta e passe por ela (ou chegue pelo outro lado) para usar. O mestre continua podendo mexer em tudo.

#### 🖱️ Mouse leve depois do Modo Criativo
- Fora do Modo Criativo, cada movimento do mouse procurava "o que está embaixo do cursor" na cena inteira — numa cidade
  isso deixava girar a câmera pesado. Agora a procura só acontece com o mouse solto e no máximo algumas vezes por
  segundo; girar/arrastar a câmera não faz busca nenhuma.

#### 🚧 Áreas do mestre: área travada e área de teleporte
Ferramenta **🚧** na barra da esquerda (ou botão direito no chão → "🚧 Áreas do mestre"). Só o mestre vê as áreas.
- **Desenhar**: escolha o tipo e a forma na barra da ferramenta. *Retângulo*: arraste no chão. *Polígono*: clique os
  cantos; duplo clique ou Enter fecha, Backspace desfaz o último ponto, Esc cancela. Botão direito no chão também cria uma
  área 6 × 6 m na hora.
- **🚧 Área travada ("paredes invisíveis de mão única")**: entrar é livre; o personagem de jogador que estiver dentro
  **não sai** — nem andando, pulando, escalando, pela janela, empurrado, de veículo/montaria ou "teleportando". Não há
  parede para escalar. O mestre move qualquer token livremente, desliga a área ou **libera um token** (propriedades da
  área, ou botão direito no token → "Liberar da área travada").
- **🌀 Área de teleporte (ATP)**: cada uma ganha um número da mesa — ATP1, ATP2, ATP3… (números nunca se repetem, mesmo
  apagando). Nas **propriedades** (duplo clique ou botão direito na área) você escolhe o **destino** entre todas as ATPs
  de **todas as cenas**. Nada é ligado à força: a ATP1 pode levar à ATP2 sem que a ATP2 volte para a ATP1.
  - Quem entra é levado para o destino. Na mesma cena, aparece lá na hora; em **outra cena**, você escolhe: a mesa vai
    junto com todos os personagens dos jogadores (padrão), a mesa vai só com quem entrou, ou só o token vai.
  - Quem chega numa ATP que também tem destino não é mandado de volta: precisa sair e entrar de novo.
  - "Quem usa": personagens dos jogadores (padrão) ou qualquer token (inclusive os que o mestre arrastar).
  - A câmera de quem atravessou acompanha o personagem.
- **📋 Áreas da mesa**: lista de todas as áreas de todas as cenas, com liga/desliga, propriedades e "ir até".

### 🗺️ Geradores e desempenho

**Nada nascendo duplicado.** Os mapas gerados foram varridos em busca de objetos repetidos um dentro do outro. Além
do computador extra em cima da mesa de escritório (a mesa já vem com monitor e teclado), saíram:
- a louça e a comida "de enfeite" das mesas quando o gerador serve comida de verdade nelas (mesa de restaurante, mesa
  redonda com giratório, mesa baixa japonesa/árabe e mesa longa da taverna) — antes o bule, as tigelas, a vela e as
  canecas do modelo ficavam por baixo/dentro dos pratos servidos. Mesas sem comida continuam com a louça;
- a luz de emergência das casas de terror, que ficava no mesmo ponto da luz do teto (agora fica no alto da parede);
- xícaras empilhadas quatro vezes no mesmo lugar no balcão da cafeteria, uma rodela de cebolinha repetida no lámen e
  os raios da roda da mesa de tortura (eram a mesma barra repetida; agora são raios de verdade).

**Escolas sem armário no meio do caminho.** Os armários (lockers), estantes e outros móveis de parede não vão mais
para a "parede" que não existe entre o pátio e o corredor da escola (nem em nenhuma outra passagem aberta entre dois
cômodos, em casas, hospitais e lojas). Ficam encostados nas paredes de verdade, longe das portas.

**Tochas no lugar.** As tochas de parede de todos os mapas (vila, cidade medieval, taverna, masmorra, igreja,
acampamento de monstros, castelo e portões da cidade) estavam 1,6 m acima do lugar — enfiadas no teto ou flutuando
acima da parede. Agora ficam na altura dos olhos, encostadas na parede, e mostram a chama. Nas praças da vila (e no
mapa desenhado), o "lampião" que era uma tocha de parede solta no ar virou um **poste de madeira com lampião** (também
no catálogo: Medieval → "Poste com lampião"). Os lustres dos salões medievais agora ficam onde está a luz deles, e
uma tocha não cai mais num vão aberto sem parede.

**Modelos mais leves (mesma aparência).** Os objetos mais usados foram revisados para tirar polígonos que nunca
aparecem ou estavam sobrando: miolo das chamas escondido dentro da chama, fundo e costas dos livros e produtos nas
prateleiras, metade dos aros de barril enterrada no barril, tampas das hastes das flores, grãos de café, folhas de
vaso, almofadas de sofá/cama. Resultado: a cidade gerada tem cerca de 10% menos triângulos nos objetos e a vila cerca
de 12% (barril −35%, estantes −28%, sofá −24%, vaso de planta −31%, lustre −15%).

### 🏯 Mapas temáticos e NPCs especiais

#### 🗾 Mapas temáticos no padrão das cidades e vilas (Japão feudal, Tóquio e Cyberpunk)
Os três mapas temáticos do gerador (🗺️ Gerar mapa → aba "tema") foram refeitos com o mesmo capricho da cidade moderna e
da vila: bairros inteiros, construções mobiliadas com portas e janelas que abrem, gente por toda parte e detalhes de rua.
- **⛩️ Japão feudal** — uma vila inteira: santuário com caminho de torii, lanternas de pedra (acesas), pagode e jardim
  zen (com monge, miko e fiéis rezando); casas machiya com a família sentada no tatame em volta da mesa baixa,
  conversando; casa de chá (chaya) com fregueses sentados no chão e a dona no balcão; ryokan (pousada) com hóspede;
  ferreiro de katanas; loja de saquê; dojo com o sensei e alunos nos bonecos de treino; feira no cruzamento com poço,
  barracas e fregueses; lago de carpas com ponte arqueada e pescador; onsen (médio/grande); **arrozais alagados** com
  lavradores de chapéu de palha e espantalho; bambuzais, cerejeiras e pinheiros; samurais e rōnin pela estrada.
  Telhados de telha japonesa cinza (kawara).
- **🗼 Tóquio** — bairro quadriculado de ruas estreitas: **faixa de pedestres em todos os cruzamentos**, postes com
  transformador e **fios** entre eles, konbini (com apartamentos em cima), izakaya, lámen, sushi, fliperama (game
  center), hotel-cápsula, **estação de metrô** (bilheteria com atendente e máquinas de bilhete), escola, hospital,
  supermercado, farmácia, cafeteria, lojas, casas e prédios com famílias, praça com **santuário de bairro** (torii,
  lanternas e cerejeiras), máquinas de bebidas em cada fachada (dá para comprar), letreiros verticais e luminosos,
  lanternas vermelhas nos izakaya, bicicletas, **carrinhos de lámen (yatai)** com clientes sentados conversando, carros
  e táxis. Nomes japoneses. Horário: aleatório, dia ou noite (no gerador).
- **🌃 Cyberpunk** — megacidade à noite, na chuva: bares neon, ripperdocs, hotéis-cápsula, fliperamas, noodles 24h,
  konbini 24/7, boate, clínica, **megablocos** de apartamentos com famílias, **arranha-céus** nas quadras vazias e no
  horizonte, **mercado noturno** (fileiras de barracas com feirantes e fregueses, holograma no meio), neon animado em
  todas as fachadas, hologramas nas esquinas, drones, vapor saindo do chão, poças refletindo, fios atravessando a rua,
  barracas de comida nas calçadas e postes de luz colorida.
- Tóquio e Cyberpunk têm, como a cidade, **formato** (quadriculada, avenida, rio…) e **quantas construções de cada tipo**
  no gerador; os interiores longe da câmera somem sozinhos (como na cidade), então o peso fica igual ao da cidade
  moderna do mesmo tamanho (medido: ver relatório).

#### 🎭 Personagens especiais escondidos entre os NPCs (easter eggs)
- Ao gerar mapas, construções avulsas ou mapas desenhados, **raramente** um NPC comum é, na verdade, um personagem de
  série ou jogo — com a aparência dele no boneco (cabelo, barba, roupa, cores e acessórios marcantes) e uma ficha com a
  descrição e os atributos que combinam com ele:
  - **The Mentalist**: Patrick Jane, Teresa Lisbon, Wayne Rigsby, Grace Van Pelt, Kimball Cho
  - **House**: Dr. House, Cuddy, Wilson, Foreman, Chase, Cameron (no hospital eles aparecem mais)
  - **Sherlock**: Sherlock Holmes e John Watson · **Lucifer**: Lucifer Morningstar e Chloe Decker
  - **Assassin's Creed**: Ezio, Altaïr, Connor, Edward Kenway, Arno, Jacob e Evie Frye
- Chance padrão: **1 em 100** por NPC; e **1 em 100** por grupo (uma família em casa, gente conversando na praça, na mesa
  ou na calçada) de o grupo inteiro virar o **elenco completo** de uma série, conversando junto.
- **No máximo 1 de cada personagem por mapa** (contando os que já estão na cena).
- Séries modernas aparecem em mapas modernos e cyberpunk; Assassin's Creed em mapas medievais, feudais e de fantasia.
- O mestre liga/desliga, muda as chances ("1 em N") e escolhe as séries em **⚙️ Ajustes → 🎭 NPCs especiais**. A seção
  também mostra quem está na cena atual.

## 🆕 Versão 7 — o que mudou

Os pedidos da V7 (arquivo "Caludio V4.txt"): mapas, personagens, desempenho, lojas, Japão, cidade cyberpunk, terror, veículos e mais. Em cada seção, o que já está pronto e o que ainda não está. Situação de cada pedido, números medidos e limitações em [`docs/RELATORIO_V7.md`](docs/RELATORIO_V7.md).

### 🖥️ Abrir pelo executável

#### Dois cliques e a mesa abre

Dê dois cliques em **PlayboyTop Simulator.exe** (na pasta do jogo). Ele prepara o servidor, abre o navegador e, se o programa de túnel (cloudflared) estiver instalado, cria o link para convidar jogadores de fora da sua rede. Para desligar, feche a janela: tudo é encerrado junto. O passo a passo para o mestre e para os jogadores está no **Guia de uso.txt**.

### 🎯 Câmera de mira, lanterna e combate

#### Câmera de mira, lanterna e combate (novidades)

##### Lanterna na mão de verdade
- A lanterna agora aparece **na mão** do personagem (um objeto 3D) e o facho **sai dela** — antes a luz saía da altura
  da cabeça. Vale para personagens pintados, personagens feitos de PNG e imagens comuns (a mão é a borda da figura).
- Com uma arma na mão direita, a lanterna passa para a mão esquerda. Com fuzil, escopeta ou arco ela fica presa
  embaixo do cano. Lanterna de cabeça e de peito continuam no lugar delas.
- A lente acende com a cor da luz; ligar/desligar (tecla L) não "repinta" o personagem.

##### Câmera de mira (tecla Y)
- Em 3ª pessoa com o seu personagem, aperte **Y**: a câmera vai para trás do ombro, aparece uma mira no centro da tela
  e o **mouse decide para onde o personagem olha e aponta** — para os lados e para cima/baixo, como num jogo de tiro
  em 3ª pessoa ou de terror (Resident Evil, Alan Wake).
- **WASD anda sem girar o corpo**: dá para andar de lado e para trás mirando; as pernas seguem o movimento e o tronco
  fica virado para a mira (andando para trás, os passos vão para trás).
- A lanterna e a arma apontam exatamente para o que está sob a mira.
- **Botão direito**: aproxima (mira fina) e anda mais devagar. **Botão esquerdo**: ataca com a arma equipada (mesma
  munição, ritmo e recarga do modo ação; 6 recarrega). **Botão do meio**: troca o ombro da câmera. **Esc** solta.
- Sentado, deitado, nadando, escalando, dirigindo ou montado, o Y continua só girando a câmera pelo mouse.
- O modo ação (5) também usa a câmera sobre o ombro e o personagem acompanha a mira.

###### Jogo de cintura
- Mirando, tronco, ombros, braço e cabeça viram e inclinam para a direção da mira (pistola com as duas mãos, fuzil no
  ombro, lanterna esticada).
- Fora da mira, a cabeça e o tronco acompanham levemente para onde a câmera olha (até uns 70°); com a lanterna ligada
  na mão, ela acompanha também.
- **Os outros jogadores veem** para onde você mira: o corpo, o facho e a arma apontam certo nas telas deles.
- Personagem de imagem comum (PNG sem esqueleto): a lanterna/arma ficam na borda da figura e apontam para a mira; o
  desenho em si não se curva. Modelo 3D com esqueleto: tronco e cabeça giram/inclinam pelos ossos.

###### Ajustes (⚙️ Ajustes → 🎯 Câmera de mira)
- Tecla Y: "aperta e solta: liga/desliga" ou "segurar para mirar".
- Ombro da câmera: direito ou esquerdo.
- Cabeça e tronco acompanham o olhar fora da mira (liga/desliga).
- Modo clássico: Y só gira a câmera pelo mouse, como antes.

##### Combate com peso
- Cada tipo de arma tem o seu golpe: adaga dá duas estocadas rápidas; espada corta na diagonal com passo; machado e
  montante erguem a arma, param no alto e descem dobrando o corpo; martelo e maça balançam pesado; lança recua e avança
  fundo; desarmado dá jab e direto; pistola é segurada com as duas mãos e sobe no coice; fuzil recua no ombro.
- Quem apanha reage pelo lado atingido (pela esquerda, pela direita, pelas costas; golpe pesado de frente faz cambalear).
- No impacto, os dois "congelam" um instante (hit stop) — o golpe pesa.

##### Finalizações por arma
Com as finalizações ligadas (aba 💥), a execução agora depende da **arma de quem executa**:
- **Adaga/faca**: facadas na barriga segurando o ombro; garganta cortada por trás; degola.
- **Espada/katana**: empala e chuta para fora da lâmina; corte em X e estocada; giro e degola.
- **Machado/montante**: chute que derruba de joelhos e machadada; golpe que racha.
- **Martelo/maça**: esmagar o crânio (golpes seguidos com a vítima de joelhos); golpe de baixo para cima que arremessa.
- **Lança**: empala e ergue a vítima no alto; derruba e prega no chão.
- **Pistola**: coronhada e tiro na cabeça com a vítima de joelhos; joelho, peito e cabeça.
- **Fuzil/escopeta**: coronhada e rajada; disparo à queima-roupa que arremessa o corpo.
- **Mãos nuas**: socos, gancho e pisão; quebrar o pescoço por trás; arrancar a cabeça.
- A câmera cinematográfica muda conforme a execução (colada, de baixo, em volta).

##### Sangue de verdade
- Acabou a "explosão" de quadradinhos: o sangue sai do ferimento **na direção do golpe ou do tiro** (sai pelas costas
  num tiro), em gotas que voam com gravidade e resistência do ar, esticadas no voo, e que se quebram ao bater no chão.
  Um pouco volta pela entrada do ferimento e pinga logo depois.
- As manchas no chão são alongadas **no sentido em que o sangue voava** (com gotas-satélite e respingos em forma de
  lágrima); na parede, o respingo **escorre devagar** para baixo; as poças crescem por vários segundos.
- A "Quantidade de sangue" da aba 💥 continua valendo (0 = sem sangue) e "esconder sangue" também.

### 🎒 Inventário, dinheiro, fichas e movimento

#### 🎒 Inventário único, dinheiro, fichas privadas, movimento e menus

**Um inventário só por personagem.** A mochila do token (tecla **I**), a tabela de inventário da ficha e o dinheiro
agora são a MESMA coisa:
- O que o personagem pega do chão, compra numa loja, tira de um baú/armário, ganha do mestre ou de outro jogador
  aparece na mochila **e** na ficha ao mesmo tempo. Na ficha, a tabela de itens ganhou o botão **🎒 Abrir como
  mochila** e mostra o dinheiro total.
- Os itens ficam guardados na ficha: se o mestre colocar o personagem em outra cena (ou criar um token novo da mesma
  ficha), a mochila vai junto.
- Arma empunhada e lanterna/óculos ligados são só um "estado" do item (✔️ na grade), não outro inventário. Vender,
  largar ou dar a arma empunhada guarda a arma.
- Mesas antigas são convertidas sozinhas na primeira vez que abrem: os itens da mochila do token são somados aos da
  ficha e as moedas vão para os campos de dinheiro da ficha.

**Dinheiro que funciona.** Há uma carteira só: em D&D são as moedas da ficha (pc, pp, pe, po, pl), em Tormenta20 os
tibares; nos sistemas sem campo de dinheiro, as notas/moedas da mochila. Lojas, vendas para NPCs e trocas usam essa
carteira.
- Mestre: botão direito no token → **💰 Dar dinheiro…** / **💸 Tirar dinheiro…** (digite "15 po", "R$ 30" ou só o
  número). Arrastar moedas da aba 🧺 Itens para o token também funciona.
- Jogador: botão direito no personagem de outra pessoa (perto, até ~3 m) → **💸 Dar dinheiro a …**. Itens se passam
  arrastando da sua mochila para o outro token.

**Fichas privadas.** Cada jogador só vê e abre as fichas que são dele. As fichas dos outros jogadores e dos NPCs ficam
só com o mestre (nem pelo console chegam). O mestre libera por ficha em **🔑 Permissões**: "Visível para todos os
jogadores" ou só "Barras do token (PV, PM…) visíveis para todos". Fichas antigas que estavam como "todos podem ver"
voltam a ser privadas — libere de novo as que quiser.

**Arrastar o token = correr.** O jogador que arrasta o próprio token vê o personagem **correr** atrás do mouse (na
velocidade de corrida da 3ª pessoa, desviando das paredes) em vez de teletransportar; ao soltar, ele termina o caminho.
O mestre continua movendo na hora.
- ⚙️ Ajustes → **🏃 Movimento dos jogadores**: velocidade máxima, "sem limite" e se jogadores podem carregar/agarrar
  personagens vivos que não são deles.
- Por token: botão direito → **🏃 Velocidade de arrasto…** (vazio = da mesa, 0 = sem limite).
- O servidor confere: posição mais rápida que o permitido (por exemplo, pelo console) é limitada.
- Jogador não move token que não é dele (arrastar, 3ª pessoa, teclas, console). Carregar alguém que não é seu só se a
  pessoa estiver caída (morta, desmaiada, dormindo) ou se o mestre liberar.

**Produtos das prateleiras.** Nos mercados, botão direito (ou duplo clique / E) numa gôndola, prateleira, estante de
bebidas ou expositor → **🛒 Pegar produtos…**: cada produto vai para a mochila com nome, ícone, peso, preço e o
formato 3D (dá para segurar na mão). O que sai sem pagar fica com **🧾** e o mestre vê no chat. No caixa (ou num
vendedor): **🧾 Pagar a cesta**. **↩️ Devolver** põe de volta na prateleira. O mestre pode **Cobrar**, **Considerar
furto**, **🔄 Repor** a prateleira ou deixá-la **🎁 grátis** (mercado abandonado).

**Menu do botão direito organizado.** O menu dos tokens, objetos e do chão agora vem em grupos que abrem com um clique
(Ações, Personagem, Itens, Combate, Social, Câmera, Ambiente, Mestre, Edição, Outros). Os itens que você mais usa
aparecem no topo (⭐), e menus grandes têm uma **busca** (é só começar a digitar). Menus pequenos continuam como antes.

**Estandartes das fachadas.** O estandarte e as tochas da entrada das construções medievais ficam ao lado da porta (não
mais pendurados na frente dela, parados no ar quando a porta abre).

### 🚀 Desempenho

#### Desempenho: andar com o token não derruba mais o FPS

**O que mudou**

- **Mover o próprio token** (arrastando no tabuleiro ou andando em 3ª pessoa) não faz mais o jogo cair para 10–20 FPS.
  A causa era a névoa de guerra: a cada passo, o jogo recalculava do zero o que o personagem enxerga **e** a área
  iluminada por todas as luzes do mapa (numa cidade, centenas de postes e lâmpadas). Agora só é recalculado o que mudou:
  a visão de quem andou; as luzes paradas ficam guardadas e só são refeitas quando uma porta abre perto delas, um objeto
  muda ou a própria luz se mexe.
- **Visão do Grupo e Visão do Selecionado** (mestre) não travam mais enquanto os jogadores andam — pelo mesmo motivo.
- **Arrastar e andar** ficaram mais leves também por dentro: a colisão com paredes, a altura do chão (escadas, pisos de
  cima, pontes), os passos e o abafamento do som atrás das paredes agora olham só o que está perto do personagem, em vez
  de percorrer o mapa inteiro.
- **Mapas grandes no geral** (mesmo parado) ficaram mais leves: menos trabalho repetido a cada quadro com objetos
  parados, com as sombras e com a "bolha" que mostra o personagem atrás das paredes. NPCs **longe e fora da tela**
  animam com menos frequência (quem está na tela anima igual a antes).
- **Água na tela** (chafariz, lago, rio, fosso): o cálculo da espuma e da cor da água agora considera só o que está em
  volta da água e, com a câmera parada, reaproveita o quadro anterior — o resultado na tela é o mesmo.
- A área já explorada da névoa continua sendo lembrada, mas é gravada sem dar "engasgos" a cada poucos segundos.

**Quanto melhorou** (qualidade "Média", medido no computador de testes — no seu PC os números serão outros, mas a
proporção é parecida):

| Situação | Antes | Depois |
|---|---|---|
| Cidade média — jogadora arrastando o token | ~28 FPS (quedas a 10) | ~80 FPS |
| Cidade média — jogadora andando em 3ª pessoa | ~10 FPS | ~44 FPS |
| Cidade média — mestre na Visão do Grupo com a jogadora andando | ~13 FPS | ~56 FPS |
| Cidade média — mestre na Visão do Selecionado | ~13 FPS | ~61 FPS |
| Cidade média — jogadora parada | ~56 FPS | ~77 FPS |
| Cidade de terror — jogadora andando em 3ª pessoa | ~5 FPS | ~40 FPS |
| Cyberpunk — jogadora arrastando / andando | ~14 / ~6 FPS | ~42 / ~30 FPS |
| Vila — jogadora andando em 3ª pessoa | ~3 FPS | ~37 FPS |

**Como usar:** nada a fazer — vale para todos automaticamente, e o visual é o mesmo (nenhum ajuste gráfico mudou).
Se ainda faltar FPS num PC mais fraco, em ⚙️ Ajustes → Gráficos: "Sombras dinâmicas" é o que mais pesa nos mapas
grandes; "Escala de resolução" abaixo de 1 também ajuda. A cidade medieval grande continua sendo o mapa mais pesado.

#### Desempenho: mais melhorias

- **Viajantes não nascem mais dentro do rio.** Na cidade medieval, dois viajantes paravam no leito do rio, sob a ponte.
  Agora nascem na estrada seca. O gerador também confere todos os mapas: nenhum NPC ou monstro nasce dentro d'água
  sem estar nadando (se achar algum, leva para a margem).
- **Ligar profundidade de campo e luz volumétrica** (Ajustes, Gráficos) agora prepara os efeitos em segundo plano antes
  de aparecerem. Na nossa medição não houve travamento antes nem depois, então ainda não dá para prometer um ganho.
- **Primeiro carro da sessão**: o pico ficou perto de 75 ms na nossa máquina.
  O primeiro token comum ainda pesa (cerca de 400 ms na nossa medição) e segue em aberto.
- **Mapas grandes** (cidade, cidade medieval, vila, terror): a otimização de desenho (menos chamadas de desenho) não
  foi feita.

#### Chamadas de desenho: antes e depois (qualidade média)

Mesma sessão, lote de construções desligado e depois ligado.
Chamadas = mediana por quadro (principal + sombra). Os tempos de quadro são ruído da máquina e não foram usados.

| Mapa | Chamadas (sem agrupar) | Chamadas (agrupado) | Redução |
|---|---|---|---|
| Cidade média | 526 | 519 | 1% |
| Vila média | 344 | 317 | 8% |
| Cidade medieval média | 1.022 | 991 | 3% |

Meta (30% menos na cidade, vila e medieval): NÃO atingida. O que ficou para depois: instanciamento de repetidos
(cercas, árvores, postes, tochas, cadeiras, veículos iguais), que é a alavanca grande que falta.

O agrupamento de construções segue DESLIGADO por padrão, com o interruptor em Ajustes → Gráficos. Motivo: a 1ª
acendida da lanterna não passou no critério com ele ligado (e também não passou com ele desligado, então o problema
não é só dele), e uma sequência de 5 medições disparou a proteção por erro de WebGL. Quando ligado, se algo der errado o próprio
agrupamento se desliga nesta sessão e o jogo segue normal (com um aviso discreto).

#### Agrupamento de objetos repetidos (desligado por padrão)

Existe um interruptor novo em Ajustes → Gráficos: "Agrupar objetos repetidos" (desligado em todas as qualidades).
Ele junta props estáticos iguais (mesma geometria e mesmo material) num desenho só por quadra de 48 m. Medido,
o ganho é pequeno (abaixo), por isso não foi ligado por padrão. Quando ligado, quem está selecionado ou sendo editado
sai do grupo na hora; se a montagem der problema, o agrupamento se desliga sozinho nesta sessão.

Chamadas de desenho (principal + sombra), mesma sessão, lote de paredes desligado, qualidade "média", semente 3, câmera de visão geral:

| Mapa | Sem agrupar | Com agrupar | Redução |
|---|---|---|---|
| Cidade média (3.895 objetos) | 804 | 800 | 0,5% |
| Cidade medieval média | 1.808 | 1.732 | 4,2% |

Não chega perto dos 30% pedidos. Os grupos atingem sobretudo pisos, tetos, lâmpadas, vasos e mobília; veículos,
árvores de movimento e tochas com luz ficam de fora.
Observação: uma primeira medição mostrou 1.125 → 780 na cidade média, mas essa queda NÃO foi reproduzida e não veio do
agrupamento; a causa ficou em aberto.

#### Desempenho: objetos fora da vista

- **Objetos fora da vista deixam de ser atualizados a cada quadro.** Numa cidade grande, os milhares de
  objetos que estão dentro de prédios longe da câmera (ou pequenos e muito distantes) não são mais "animados" a cada
  quadro: são atualizados a cada meio segundo, e recebem o tempo acumulado quando voltam à vista. O visual é o mesmo.
- **Agrupamento de objetos repetidos (Ajustes → Gráficos):** continua desligado por padrão. Medido de novo: ganho de
  0,4% a 1% na cidade média e de 4% na cidade medieval, bem abaixo do que justificaria ligá-lo por padrão. Quando ligado,
  um objeto selecionado agora sai do grupo corretamente (antes isso não acontecia com objetos soltos).
- **Veículos estacionados** não mudaram: são cerca de 14% a 16% do desenho numa visão de rua ou geral, e
  não há como reduzi-los sem mexer na aparência ou no dano dos carros. Fica para depois, em separado.

#### Desempenho, quarta etapa (cyberpunk: interiores e portas de fachada)

- **Interiores de prédio saem do desenho longe da câmera, mas parede e piso nunca somem (V9, 1.1a).** O que sai com a
  câmera de fora e a mais de 26 m (24 m, mais 10% de folga na saída) é só o recheio: móveis, portas internas, NPCs e
  luzes. Parede (externa, interna e casca do prédio), piso e escada nunca saem com a câmera dentro; de fora, parede
  interna só sai a mais de 80 vezes o lado da maior janela do prédio (cerca de 96 m) e piso/escada a mais de 25 vezes.
  Dentro do prédio os interiores voltam.
- **Portas de entrada (fachada) saem pela distância real, não pela altura da câmera (V9, 1.1b).** O alcance vai de 80 m
  (baixa) a 150 m (ultra); a altura da câmera não esconde mais nenhuma. Fachadas, telhados e tokens não mudam.
- **Sem pisca no limite (V9, 1.1c).** Tudo o que tem alcance (recheio, portas, objetos de rua, carros) volta na
  distância D e só sai a D × 1,1, e as trocas entram em parcelas de 60 por passada, sem quadro longo. Alcance dos objetos
  pequenos: 110 m (baixa) a 200 m (ultra), proporcional ao tamanho. Grama: 50, 85, 110 e 130 m (baixa a ultra);
  árvores só trocam para o detalhe simples a 60 m (eram 42 m). Carros parados continuam saindo a cerca de 150 m.
- **Câmera de 3ª pessoa nunca fica dentro da espessura de uma parede.** Ela continua atravessando paredes (a bolha do
  raio-X abre a parede), mas sai para o lado de cá ou de lá. Ajustes → "Câmera para nas paredes (3ª pessoa)" (desligada
  por padrão) faz a câmera parar antes da parede.
- **Lote de construções (Ajustes → Gráficos → "Agrupar construções", ainda desligado por padrão):** ao ligar, o lote
  desenhava de novo paredes de interior que o corte de andar tinha escondido. Corrigido: só entra no lote parede
  presente na cena e não escondida. Com o lote ligado, a cena cyberpunk cai cerca de 22% no topo e na meia altura.
- **Números (cyberpunk grande, semente 4, qualidade alta; chamadas de desenho por quadro inteiro):**

| Configuração | topo | meia | rua |
|---|---|---|---|
| Antes (padrão) | 2.773 | 2.567 | 409 |
| Depois (padrão, com corte de portas) | 2.420 | 2.240 | 414 |
| Antes com lote ligado (corrigido) | 2.134 | 1.959 | 380 |
| Depois com lote ligado e corte de portas | 1.794 | 1.641 | 382 |

- **Meta NÃO atingida:** o objetivo era 1.580 no topo e 950 na meia altura. O que sobra é fachada (paredes externas),
  ruas (pisos sem prédio), tokens e telhados, que ficam visíveis por regra. Para chegar perto seria preciso fundir as
  ruas e as fachadas de forma mais agressiva ou mexer em sombra, o que muda a aparência.
- **Outros temas (corte de portas, padrão, mesma sessão):** cidade moderna 2.260 → 1.920 no topo (−15%); Tóquio
  2.410 → 2.043 (−15%); cidade medieval 3.262 → 2.965 (−9%); vila 1.234 → 974 (−21%). Na rua, −3% a −10%.
- Para testar o antes/depois na mesma sessão existe a opção de sessão `app.settings.cityLodDoors` (padrão ligado).
- **Ainda não feito:** ligar o lote de construções por padrão (precisa de medição com máquina livre e da espera de
  montagem, que hoje derruba o lote na sessão se passar de 500 ms); fundir as ruas e os veículos da vista aérea.

#### Preparando gráficos (nota ao usuário)

Ao entrar numa mesa ou trocar a qualidade gráfica, o jogo pode mostrar **"Preparando gráficos… N%"**. É o aquecimento dos shaders (os programas que a placa de vídeo precisa montar antes de desenhar): feito antes de você agir, para que o primeiro token, o primeiro andar ou o primeiro golpe não travem depois.

- O aviso some quando termina, ou depois de 20 s (aí o jogo libera e continua preparando em segundo plano).
- Botão **Pular** no próprio aviso.
- Em ⚙️ Ajustes → Gráficos: **"Pré-compilar gráficos ao entrar"** (ligado por padrão). Desligado, nada é preparado antes: os shaders são montados na hora do uso, e o primeiro uso pode travar.
- Trocar só o brilho, a exposição ou o campo de visão não mostra o aviso.
- Em máquinas sem GPU de verdade, o tempo do aviso é maior (a compilação roda na CPU). Nos nossos testes, a troca para "Ultra" ficou entre 18 e 22 s, então pode ser que o teto de 20 s seja atingido.

#### K4 (aquecimento, GPU real)
- 1º token de imagem: 0 programas em ultra; 1 programa em alta e média (~0,8–1,2 s de quadro). Origem: composer, ainda não corrigida.
- 1º token GLB: 0 programas, pior quadro 76 ms (antes: 1 programa, 0,85–1,6 s), por causa do remendo de molhado/tingimento no prewarm do modelo.
- Overlay: ultra bate o teto de 20 s; média ~8,9 s; alta 2,5–18 s (variável). Meta ultra (≤20 s) quase atingida sem o teto; alta e média variam entre etapas.

#### Medições de hitch com aquecimento assentado
Pior quadro e programas novos depois que o aquecimento de shaders assenta (uma execução por preset). Primeiro token: 20 ms e 0 (alta), 19 ms e 0 (media). Lanterna 1ª vez: 15 ms e 2 (alta), 11 ms e 0 (media). Carro farol 1ª vez: 17 ms e 0 (alta), 13 ms e 0 (media). Pisos na troca de andar: 35 ms e 0 (alta), 21 ms e 0 (media). Primeiro golpe com tinta: 22 ms e 0 (alta), 25 ms e 0 (media). Todos dentro do critério (≤3 programas novos e pior quadro <100 ms).

### 🐛 Correções: mapa por imagem, telhado, ponte, água e tokens que sumiam

#### Mapas, personagens, telhado, ponte, água e terror

##### 🖼️ Mapa a partir de uma imagem (aba 🏗️ Construir → "Planta de imagem")
Antes a escala automática se perdia (o mapa saía com 3 a 6 metros e uma parede só) e uma battlemap colorida virava
paredes espalhadas pelo mapa. Agora:
- **Dois tipos de imagem**, escolhidos sozinhos (ou no campo **Tipo**):
  - **Planta (traços no papel)** — paredes cheias, hachuradas ou contornadas viram paredes; texto, cotas, pontinhos da
    grade e arcos de porta são ignorados; janelas no meio da parede não abrem buraco; vãos viram portas e os cômodos
    fechados ganham piso e mobília.
  - **Battlemap (mapa colorido visto de cima)** — o fundo preto/pergaminho de fora vira rocha (inclusive pilares e
    pedras da mesma cor no meio do mapa), a grama em volta continua chão, as paredes desenhadas escuras viram paredes,
    o azul vira água (dá para nadar). A própria imagem vira o chão e os móveis desenhados ficam (não entra mobília
    gerada por cima).
- **Escala automática de verdade**: se a imagem tem grade, 1 quadrado = 1,5 m e o mapa é **alinhado com a grade da
  mesa**; sem grade, a escala sai do tamanho do desenho e da espessura das paredes. O número aparece em
  "Escala (px/m)" — mude se quiser; ✨ volta ao automático.
- **Fora do desenho**: "Automático", "Rocha / vazio (parede)" ou "Chão (terreno)" — para quando a imagem tem terra ou
  areia em volta e você quer andar por ela (ou o contrário).
- As paredes de caverna/rocha seguem a borda do chão (laço fechado, sem buracos) e não aparecem muros na borda da
  imagem.

##### 🧍 Personagem a partir de uma imagem (assistente "Personagem a partir de PNG")
- **Fundos difíceis agora funcionam**: foto com cenário, degradê com manchas, desenho com outra arte atrás, imagem com
  moldura branca e foto antiga em moldura oval. Quando o recorte simples falha (comia o personagem inteiro ou deixava
  o fundo todo), o assistente usa sozinho o **recorte inteligente** (separa as cores do personagem das do fundo e
  segue os contornos). Também há o botão **✂️ Recorte inteligente (fundo difícil)** na aba Imagem.
- Fundos lisos e PNG já recortado continuam como antes.
- Se sobrar um pedaço do fundo, a borracha e o "restaurar" da aba Imagem corrigem; depois confira o esqueleto.

##### 🏠 Telhado
- Em cima do telhado o personagem **não cai mais dentro da casa**: o telhado continua aparecendo e é chão. Ao entrar
  na casa (no modo 🏠 "esconder telhado") ele some como antes.

##### 🌉 Pontes, rampas e degraus (animação)
- Andar ou correr em ponte, rampa ou pisar num degrau **não toca mais a animação de pulo/queda** — nem para quem anda,
  nem para quem está vendo outro jogador passar. Pular de verdade e cair continuam animando.

##### 🌊 Água embaixo da ponte
- Dentro do rio, embaixo da ponte, o personagem **nada** (a ponte em cima não conta mais como chão). Antes ele ficava
  de pé no fundo com o tronco embaixo d'água, piscando entre nadar e andar — ou "subia" no tabuleiro por baixo.

##### 👻 Mapas de terror — tokens que sumiam
- Um NPC/monstro que estava dentro de uma casa e saía correndo (ou era levado para longe) **sumia** quando a câmera se
  afastava da casa (ele continuava "fazendo parte" do interior escondido). Agora quem sai da casa deixa de ser
  interior, e o token seguido/selecionado ou de jogador nunca é escondido.

##### 🐘 Câmera de veículos e montarias
- Ao montar/entrar num veículo e voltar para a 3ª pessoa, a câmera às vezes ficava virada de lado (~90°) e não voltava
  com o veículo parado. Agora ela fica atrás do veículo; arrastar o mouse continua girando a câmera.

### 🧍 Personagens: desenho, rosto, cabelo, roupas e corpo

#### Personagens mais bonitos (estilo Anime / Toon)

Os personagens desenhados pelo criador (e todos os NPCs gerados nas cidades, vilas e lugares) ganharam um visual novo,
no estilo de desenho animado / anime — pensado para ficarem bonitos e "vistosos" na mesa, em vez de engraçados:

- **Rosto novo**: olhos grandes e expressivos (íris em degradê, pupila, dois brilhos, cílios marcados — mais delicados
  nas personagens femininas), sobrancelhas finas, nariz pequeno e simples, boca pequena, bochechas coradas. As
  expressões (feliz, triste, raiva, surpresa, dormindo…) continuam funcionando.
- **Proporção estilizada**: cabeça um pouco maior, pescoço mais fino, mãos e pés menores e postura de pé reta (antes os
  joelhos ficavam sempre meio dobrados, com o quadril para trás). O personagem lê melhor de longe, na câmera de cima.
- **Sombra em dois tons e contorno limpo**: as cores ficam limpas no lado da luz e uma sombra suave e colorida acompanha
  a forma de cada peça (rosto, cabelo, roupa) — sem a "granulação" de pincel e sem o brilho de plástico de antes.
- **Cabelo de desenho**: mechas com pontas, franja em mechas, faixa de brilho no alto, sombra do cabelo na testa,
  mechas nas têmporas nos cortes curtos.
- Desenhar o personagem ficou mais rápido (cerca de 2 a 3 vezes nos tamanhos de perto).

##### Como usar

- Não precisa fazer nada: personagens já salvos nas mesas abrem com o visual novo, sem perder nenhuma escolha.
- Para voltar ao visual antigo de um personagem: **Criador de personagem → aba 🧍 Corpo → Estilo do desenho →
  Clássico (pintado)** (também em 🎭 Expressões → Estilo da pintura). "Anime / Toon" é o padrão.
- Os monstros de terror continuam no estilo pintado de sempre.

##### Novidades para montar personagens

- **Cabelos novos** (aba 💇 Cabelo): curto texturizado, médio liso com franja de lado, médio ondulado, cacheado médio,
  topete penteado, curto com entradas, calvície (coroa careca), afro curto, preso baixo (rabinho), longo meio preso,
  longo repicado, chanel ondulado, repicado (wolf cut), coque bagunçado, curto repartido no meio. Cores novas de
  grisalho (sal e pimenta) e branco para cabelo e barba.
- **Barbas novas**: por fazer (leve), bigode guidão, cavanhaque fechado, mosca, barba rente.
- **Marcas novas** (aba 🙂 Rosto): rugas, queixo furado, covinhas (aparecem no sorriso).
- **Roupas novas** (aba 👕 Roupas): colete social para terno de três peças (vai por baixo do paletó), sobretudo longo de
  gola levantada, sobrecasaca de assassino, jaqueta de camurça, camiseta henley, vestido leve e vestido social; e
  conjuntos prontos "Terno de três peças", "Sobretudo e cachecol", "Henley e jaqueta de camurça", "Vestido leve",
  "Vestido social" e "Assassino (capuz com bico)".
- **Acessórios novos**: capuz com bico (assassino) e bengala (na mão esquerda, sempre em pé até o chão).

##### NPCs especiais (easter eggs) mais fiéis

Os 22 personagens especiais foram refeitos com as peças novas — por exemplo: Dr. House com cabelo curto grisalho
bagunçado, barba por fazer grisalha, olheiras, blazer sobre camiseta e bengala; Dr. Chase loiro, cabelo médio liso com
franja de lado, barba por fazer leve, jaleco sobre camisa social; Patrick Jane com cabelo loiro ondulado e terno de
três peças; Sherlock com cabelo escuro cacheado, sobretudo de gola levantada e cachecol azul; Lucifer de terno de três
peças preto; e os assassinos com capuz de bico, sobrecasaca com acabamento, faixa e braçadeiras.

#### Rostos dos personagens (Anime / Toon)

##### O que mudou
- **Personagens novos** saem com rostos mais diferentes entre si: formato do rosto (9 formatos, incluindo pera e em V),
  olhos (10 formatos, do grande ao cansado, com tamanho e distância entre eles mais variados), sobrancelhas
  (12 estilos, com 3 novos: preocupadas, afiadas e marcantes), nariz (8 formatos, com comprimento e largura mais
  visíveis), boca (8 formatos, com 2 novos: beicinho e sorriso largo com dentes).
- **Marcas que aparecem no token pequeno**: covinhas, queixo furado, olheiras, rugas e pintas/cicatrizes no rosto.
- **Sorteio por raça**: elfo tende a rosto em V e olhos puxados, anão a maxilar largo e sobrancelha cerrada,
  halfling a rosto redondo e sorriso largo, draconato a rosto alongado e sobrancelha afiada, tiferino a rosto em
  coração e olhos caídos. A preferência é só um empurrão: a maioria dos sorteios continua variada.
- **Expressões (V9, personagens novos)**: as seis expressões fortes e o deboche ganharam desenho próprio, para se reconhecer no tamanho do token (128 px):
  - **Feliz**: olhos fechados em arco (^ ^), bochechas coradas, boca aberta em D com dentes e língua.
  - **Triste**: olhos grandes e úmidos com brilho, lágrima em cada olho, sobrancelhas de dentro para cima, boca pequena com cantos para baixo, rosto um pouco mais frio.
  - **Com raiva**: sobrancelha grossa em V encostando nos olhos, olhos apertados com a íris no alto, boca em retângulo com dentes cerrados, veia na têmpora, rosto avermelhado.
  - **Surpresa**: sobrancelhas altas e arqueadas, olhos arregalados com íris pequena, boca em O.
  - **Assustada**: sobrancelhas altas e de dentro para cima, olhos arregalados com íris pequena, boca larga e tensa com dentes, gotas de suor, rosto pálido.
  - **Nojo**: olhos semicerrados, vincos no nariz, lábio de cima erguido com dentes e língua para fora, rosto esverdeado.
  - **Deboche (sorriso torto)**: um canto da boca bem alto, uma sobrancelha arqueada e a outra baixa, um olho semicerrado.
  - As demais (neutra, serena, dor, sono etc.) seguem o desenho de antes, com as mesmas opções. Fichas antigas (fv 1) não mudam.
  assustada, nojo) ficaram mais marcadas no rosto de personagens novos.
- **Personagem morto** fica com os olhos fechados (antes ficava uma fenda clara).

##### Como usar
- **Criador > aba Rosto**: o botão **🎲 Sortear rosto** troca só o rosto (formato, olhos, sobrancelhas, nariz, boca,
  marcas). Corpo, roupa, cabelo e cores ficam como estão. Os controles abaixo continuam livres.
- **Menu do token (botão direito) > Expressão do rosto…**: escolha a expressão na hora. "Padrão (da ficha)" volta à
  expressão da ficha. Morto e dormindo continuam automáticos.
- Falar mexe a boca e dano mostra dor, como antes.

##### Fichas antigas
Fichas e personagens salvos antes desta versão **continuam com o mesmo rosto**. Para ganhar os rostos novos, abra o
criador e use **🎲 Sortear rosto** (ou crie um personagem novo).

##### Limitações
- No tamanho do token (128 px), feliz, com raiva, surpresa e nojo se leem à primeira vista. Triste, assustada e deboche dependem das marcas (lágrima, suor, cor do rosto, canto da boca) e são mais fracas no tamanho real.
- O cabelo que cai sobre a testa ou a têmpora esconde a sobrancelha, a veia e o suor. Nesses penteados a expressão fica mais fraca.
- A cabeça não se abaixa na tristeza: isso é postura do corpo (animação), não do rosto.
- A grade de teste das expressões é `tools/qa/tests/v7face8_grid.mjs` (critério visual: olhar as 8 imagens).

##### Criador: miniaturas dos presets
- As 32 miniaturas da aba Rosto (96 px) usam uma referência neutra por sexo:
  pele fixa, camiseta cinza, sem acessórios e cabelo raspado (masculino) ou penteado para trás (feminino). Só o rosto varia.
- O recorte é de busto (cabeça e ombros) com giro de ¾ suave, para o rosto ficar em primeiro plano.
- Olhar: `tools/qa/tests/v7face9_thumbs.mjs` gera as folhas `thumbs-{masc,fem}-96x2.png` e `thumbs-{masc,fem}-256.png`.
- Limitação: em alguns presets (Redondo, Bobo, Doce) o olho ainda passa da silhueta em ¾, e o maxilar largo de Rude,
  Triângulo largo e Bruto deixa abas estranhas. Isso é do desenho da cabeça, não do criador.

##### Cabelo e chapéus em fv 2
- `paint/hair.js`: afro em fv 2 tem calota mais justa (0,12) e massa atrás menor (0,70 × 0,60 da largura). fv 1 é igual.
- `paint/club.js` (faixa de LED) sobe 0,06 em fv 2; `paint/health.js` (touca cirúrgica) encaixa com calota mais justa em fv 2.
- Ainda aberto: a borda reta da calota de afro (R6, R12) ainda lembra boina; o capacete tático sobre
  cabelo ainda aparece como boina (R25); a touca cirúrgica ainda não cobre o cabelo longo por baixo.
- Compatibilidade fv 1: `tests/v7z_face_compat.mjs` agora inclui `paint/hair.js`, `paint/club.js` e `paint/health.js`.

##### Rostos 11a (ajuste de ¾ e maxilar)
- Em ¾, o olho de trás fica dentro da silhueta (recorte por dentro do contorno e olho puxado para dentro conforme o giro). Só fichas novas (fv 2).
- A mandíbula das formas angulosas (Triângulo largo, Bruto, Durão, Rude) tem quinas arredondadas: a aba deixou de ser chapada. Os presets mantêm a mesma identidade.

##### Rostos 11b (chapéus em fv 2)
- Os 36 chapéus do catálogo foram olhados com 8 penteados em frente, ¾, perfil e costas. Em fv 2 eles assentam na cabeça maior. Ajustados: elmo de cavaleiro (calota que segue o crânio), elmos abertos (descem até a nuca), panamá e quepe (copa e aba seguem o crânio), touca cirúrgica (calota desce atrás da orelha), capacete de guerra (calota mais alta).
- Fichas antigas (fv 1) não mudam.
- Limitação: o halo do afro ainda aparece acima de alguns capacetes e da touca. Vem do volume do cabelo, não do chapéu.

##### Cabelos 3 (fechamento do cabelo em fv 2)
- Dez penteados ficaram mais limpos em fv 2 (personagens novos): longos ondulados e cacheados, chanel ondulado, longo repicado, cacheado curto, undercut com franja longa, coque, messy, textured e topete penteado.
- Longos e chanel: a aba que caía sobre a testa diminuiu em ¾ e de perfil.
- Cacheado curto: a borda da calota virou massa de cachos com lóbulos irregulares. Ainda parece um pouco boina de ¾.
- Undercut com franja longa: laterais mais raspadas e um moicano curto no topo, em vez da calota chapada.
- Coque: topo redondo, sem a forma de pires.
- Topete penteado: o talo na nuca saiu.
- Messy e textured: a emenda entre testa e orelha no perfil ficou suave.
- Fichas antigas (fv 1) não mudam.
- Limitações que continuam: a faixa reta da testa em calvície e entradas (balding, receding_short) ainda lembra viseira; a barba que aparece em alguns cabelos vem do rosto e não do cabelo; o halo do afro sob capacetes ficou pequeno e não foi alterado.

#### Cabelos mais bonitos e mais opções

O cabelo dos personagens (criador e NPCs) foi refeito no estilo desenho animado / anime, com menos cara de "capacete":

- **Mechas mais naturais**: a borda do cabelo não tem mais dentes nem emendas retas. As mechas são curvas e seguem a forma da cabeça.
- **Volume e brilho**: uma faixa de luz suave no alto da cabeça (tingida pela cor do cabelo, não cinza de plástico) e alguns fios claros finos.
- **Cabelo curto**: a linha do cabelo sobe nas têmporas e a orelha aparece. As costeletas continuam nas laterais.
- **Afro redondo**: o volume ficou redondo e cheio, atrás da cabeça, em vez de chapéu de aba.
- **Trança lateral**: nova; cai sobre o ombro, na frente ou nas costas conforme o lado que aparece.

##### Novidades para montar personagens

- **Coque baixo na nuca** (aba 💇 Cabelo → Médio): coque preso na altura da nuca.
- **Infantil (tigela)** (aba 💇 Cabelo → Curto): corte de criança, em tigela, com franja reta.
- **Trança lateral** (aba 💇 Cabelo → Médio).
- **Grisalho (fios brancos misturados)**: controle novo em 💇 Cabelo, logo abaixo da cor. Zero deixa a cor como está; quanto mais alto, mais fios brancos aparecem misturados à cor escolhida. Funciona com qualquer cor de cabelo.
- As pontas e mechas coloridas (já existentes) continuam funcionando junto com o grisalho.

##### Como usar

- Não precisa fazer nada: personagens salvos nas mesas mantêm o mesmo corte e a mesma cor. A mudança é só no desenho.
- Para ver o grisalho, abra o criador, escolha o cabelo e mexa no controle "Grisalho".

##### Limitações conhecidas

- O afro e os cabelos muito volumosos ainda são uma aproximação do desenho: a forma está boa de frente e de perfil, mas os cachos da borda são discretos de longe.
- O personagem "Dr. House" usa um cinza frio no cadastro; o tom castanho que aparecia era do sombreado, e esta versão reduz isso, mas não foi reajustado personagem por personagem.

#### Roupas, detalhes e acessórios dos personagens (novidades)

Os personagens ganharam roupas mais vivas, detalhes de costura e novos acessórios, sem mudar o jeito de criar ou usar o boneco.

##### O que mudou

- **Estampas de tecido**: xadrez, listras, bolinhas, florido, tweed, risca de giz, camuflagem e tie-dye.
  As estampas seguem a roupa inteira (manga, tronco e perna continuam alinhadas).
- **Escolha de estampa no criador**: em cada peça de tecido (parte de cima, por cima, armadura e parte de baixo)
  aparece a opção **Estampa**. Você escolhe o desenho e, em **Cor secundária (cor do desenho)**, a cor dele.
  A prévia já mostra a escolha.
- **Roupas organizadas por categoria** no criador: Casuais e esportivas, Estampadas, Sociais e ternos,
  e as épocas (Medieval, Fantasia, Japão feudal, Cyberpunk). Não é mais uma lista única.
- **Detalhes de costura**:
  - bolsos aplicados (retalho com aba e pesponto) na camisa xadrez, na jaqueta e na calça chino e na bermuda;
  - paletó e terno com acabamento de cetim na lapela e entalhe onde ela começa;
  - lenço de bolso branco no bolso do paletó e do terno;
  - punhos de camisa com uma faixa mais escura.
- **Peças novas com a mesma forma das antigas**: camisa xadrez, camisa listrada, camiseta de bolinhas,
  camiseta camuflada, camiseta tie-dye, blusa florida, suéter de tweed, jaqueta universitária,
  jaqueta xadrez, calça xadrez, calça de risca de giz, jeans claro e branco, saia xadrez e saia florida,
  bermuda camuflada.
- **Calçados novos**: tênis de cano alto, tênis azul, mocassim, sapato social marrom, botina Chelsea e chinelo.
- **Acessórios novos**:
  - chapéu panamá (aba larga e macia, com fita escura) e touca de lã (cobre a cabeça até a testa);
  - **Bolsa** (nova categoria "Bolsa"): bolsa transversal com alça no ombro, bolsa carteiro e pochete no quadril.
- **Conjuntos prontos novos** (no criador, em "Conjuntos prontos", e no guarda-roupa): Xadrez social, Listrado e jeans claro,
  Bolinhas e tênis, Florido de verão, Tweed de outono, Camuflado, Tie-dye, Terno xadrez, Terno de risca de giz,
  Terno cinza, Terno marrom, Terno bordô, Terno de linho creme, Universitário e Escocesa.

##### Como usar

- No criador, aba **Roupas**, escolha a peça dentro da categoria. Depois, se a peça for de tecido, escolha a **Estampa**.
- Em **Acessórios**, a categoria **Bolsa** tem as bolsas novas; as bolsas também podem aparecer em personagens sorteados.
- Chapéu panamá e touca ficam em **Chapéu / capacete**.
- O conjunto "Florido de verão" não aparece para personagens masculinos nos sorteios.
- Mesas salvas não mudam: a receita de cada personagem é guardada como estava.

##### Limitações

- A estampa escolhida vale para a peça inteira; não há estampa diferente para cada parte.
- A lapela de terno continua com a forma simples; o detalhe fino é de desenho.
- Os bolsos aplicados aparecem com nitidez de perto; de longe são só um traço.
- Não há cache por peça: pintar o personagem custa o mesmo que antes (medido: não ficou mais lento).

#### Mãos mais legíveis nos personagens (desenho Anime / Toon)

No estilo Anime / Toon, as mãos dos personagens agora mostram os dedos separados, com polegar e unhas simples,
em vez de um bloco único. A mudança aparece de perto (zoom na câmera ou no criador de personagem):

- **Mão relaxada**: dedos mais finos e afastados uns dos outros, com a mão levemente aberta.
- **Polegar** um pouco mais fino, com a mesma cor da pele.
- **Unhas simples** no dorso da mão, visíveis quando a mão está de frente ou de lado.
- **Mão segurando algo** (arma, ferramenta, copo, lanterna): continua fechada em volta do objeto, como antes.
  Só ficou com dedos um pouco mais finos.

Não mudou nada que dependa da mão: armas, lanternas e itens continuam na mesma posição da mão.

##### Como usar

- Não precisa fazer nada: personagens já salvos mostram as mãos novas automaticamente.
- Para voltar ao visual antigo de um personagem: Criador de personagem → aba 🧍 Corpo → Estilo do desenho → Clássico (pintado).

##### Tipos de corpo

No criador de personagem, aba 🧍 Corpo, há a linha **Tipo de corpo**: Médio, Magro, Atlético, Robusto,
Curvilíneo, Baixo e Alto. Cada um ajusta de uma vez músculos, peso, ombros, cintura, quadril, pescoço e
pernas (e a altura, pela base escolhida). Depois dá para mexer nos controles para ajuste fino.

- Ombros e cintura têm mais variação no estilo Anime / Toon: atlético e robusto ficam mais largos, magro
  mais estreito; o pescoço acompanha a musculatura.
- Os NPCs gerados da cidade já saem com tipos de corpo variados (por base e idade). Personagens salvos
  não mudam de forma.
- Estilo Clássico (pintado): a forma não muda, só os tipos de corpo novos ficam disponíveis.

### 🌆 Cidade Cyberpunk

#### Cidade Cyberpunk: o que mudou

##### O que você vê agora
- **Prédios com fachada de janelas acesas**: os prédios de vários andares têm janelas em grade, a maioria acesa, em cores neon (rosa, ciano, laranja, verde, roxo, amarelo).
- **Letreiros verticais e painéis de LED** nas fachadas, com kanji, inglês e palavras como HOTEL, ARMAS e 24H.
- **Faixa de neon no topo** dos prédios e nas quinas, com brilho de cor no chão em frente.
- **Brilho colorido no chão** mais forte, visível nas calçadas e ruas à noite.
- **Torres e arranha-céus** com recuos, torres gêmeas, agulha, helipad ou antena com farol vermelho, e versões destruídas com fumaça e fogo.
- **Névoa noturna** mais escura e com menos excesso de roxo, para as janelas e o neon aparecerem.

##### Como usar
- Escolha o tipo **Cyberpunk** no diálogo de gerar mapa. Tamanho "grande" tem mais quadras com prédios.
- Para ver o efeito completo, use a qualidade **alta** ou **ultra** à noite. Em "média" o brilho do chão e o reflexo nas poças são menores.

##### Limitações conhecidas
- O mapa grande ainda pesa mais que a cidade moderna grande (cerca de 10% a 40% a mais de chamadas de desenho na vista de cima). A redução de custo ainda não foi concluída.
- Carros andando pela cidade (tráfego) **ainda não foram feitos**. Hologramas e blimps de propaganda existem em versão simples.
- Algumas quadras continuam vazias (blocos escuros na vista de cima).

##### Desempenho (atualização)
- Carros estacionados longe da câmera (mais de 150 m) deixam de ser desenhados, o que deixa a cidade cyberpunk grande
  mais leve. Carros perto continuam aparecendo, inclusive na vista de cima.
- Ainda não mudou: quadras vazias escuras no topo, bairros diferentes entre si e becos. Isso fica para depois.

##### Atmosfera
- **Horizonte poluído**: faixa verde-ácida e laranja-magenta no limite da cidade, atrás dos prédios de fundo.
- **Relâmpagos de neon ao longe**: clarões magenta e ciano que piscam a cada 5 a 14 segundos.
- **Monotrilho elevado**: trilho com faixa de luz ciano sobre a avenida mais longa, com dois trens que passam.
- **Chuva ácida**: o traço da chuva fica verde-ácido no mapa cyberpunk.
- **Vapor de bueiro**: pequenas nuvens de vapor em alguns cruzamentos.
- **Névoa por zona**: a cor da névoa muda conforme a parte do mapa (magenta, ciano, verde, laranja).
- **⚙️ Ajustes (mestre)**: seção "Atmosfera cyberpunk" para ligar ou desligar cada parte na sala.

##### Sons e intensidade
- **Sons ambientes da cidade cyberpunk**, feitos na hora pelo navegador (sem arquivos de áudio):
  - **Trânsito ao longe**: um ronco baixo que sobe e desce devagar.
  - **Vozes ao longe**: um murmúrio de multidão, com pulsação lenta.
  - **Sirene ocasional**: uma sirene a cada 25 a 70 segundos, para um lado ou para o outro.
  - **Música de bar**: perto de um letreiro BAR (até dois bares ao mesmo tempo, dentro de 45 m), um acorde em loop com baixo e chiado de chimbal, que fica mais baixo quanto mais longe você está.
  - **Zumbido de neon**: continua como antes.
- Os sons saem pelo mixer de **Ambiente**: o volume mestre e o de Ambiente já valem.
- **Intensidade por categoria** (mestre, em Ajustes): além de ligar ou desligar, cada categoria tem um controle de 0 a 100%.
  - **Hologramas, drones/blimps e vapor de bueiro**: a porcentagem é a quantidade de objetos mostrados (sempre os mesmos).
  - **Névoa por zona**: quanto a cor da zona aparece na névoa.
  - **Sons**: o volume de todos os sons da atmosfera.
  - **Monotrilho e chuva ácida**: só ligar ou desligar (não têm controle de quantidade).

##### Limitações da atmosfera
- A música de bar não é bloqueada por paredes: some só pela distância.
- Os sons não mudam por bairro; são os mesmos em toda a cidade.
- A névoa por zona usa quadrantes do mapa, não bairros reais, e a diferença de cor é discreta no horizonte.
- Os respingos das poças continuam com a cor padrão da chuva.
- O botão **Atmosfera toda** não desliga o relâmpago de neon nem o horizonte poluído (são leves); para tirar, use os outros controles.

##### Bairros (em andamento)
- **Bairros**: a paleta e os lotes por região (corporativo no centro, neon no anel do meio, docas, industrial, favela e
  ruínas na borda) continuam os mesmos. Não houve mudança visual: os prints de cima, de meia
  altura e de rua mostram quadras cheias e neon colorido, mas os bairros ainda se distinguem pouco.
- **Desempenho (ainda acima da meta)**: na vista de cima, o cyberpunk grande desenha cerca de 3.100 chamadas por
  quadro contra cerca de 1.050 da cidade moderna grande (mesma máquina, mesma semente). A meta é até 70% da cidade.
  Na vista de meia altura a diferença é parecida (cerca de 2.700 contra 710). Na rua as duas ficam perto (cerca de 490 contra 440).
  Causa principal: cerca de 445 peças de piso na vista de cima (a cidade tem cerca de 100), além de mais prédios e postes.
- **Agrupar construções e agrupar objetos repetidos** (Ajustes → Gráficos): ligá-los no cyberpunk fez o número de
  chamadas SUBIR (cerca de 3.700 na vista de cima). Por isso não foram ligados para o cyberpunk.
- **Criar um mapa grande demora**: nesta máquina de teste, o cyberpunk grande levou cerca de 2 minutos e meio para
  criar (a cidade moderna, cerca de 1 minuto). Parte disso é a máquina de teste sem placa de vídeo de verdade.
- **Becos estreitos e passarelas andáveis**: não feitos.

##### Desempenho: quadras e pisos
- O piso das ruas e pátios de cada quadra agora é uma peça só (uma por quadra, em vez de uma por retângulo). Visual: as faixas ficam com cor lisa por região, sem a textura de asfalto/pedra. Os lotes com objetos (praça, fliperama, contêineres) continuam como antes.
- Na vista de cima, o mapa cyberpunk grande agora desenha cerca de 2.200 peças por quadro (antes ~3.100). A cidade moderna grande desenha cerca de 1.900 na mesma conta, então o cyberpunk ainda pesa mais de cima. Na rua, ele já desenha menos que a cidade.
- Ainda não mudou: criação do mapa (demora mais que a cidade), bairros mais distintos, becos e poças agrupadas.

##### Carros andando pelas ruas
- **Carros de verdade na cidade**: no mapa Cyberpunk, carros andam pelas ruas nas faixas, respeitam mão única em algumas
  ruas estreitas e usam duas faixas por sentido nas avenidas.
- **Semáforo e prioridade**: cruzamentos grandes têm semáforo (troca a cada 12 s); nos menores, quem chega primeiro passa
  primeiro. Um carro não entra no cruzamento se a rua de saída estiver cheia.
- **Batem em tudo que está na frente**: param atrás de outro carro, de carro estacionado, de um carro de jogador e antes de
  paredes. Uma parede que atravessa a rua faz os carros pararem antes dela.
- **Pessoas bloqueiam a rua**: um token parado na faixa faz o carro parar antes, sem dano.
- **Atropelamento** (ainda não verificado nos testes): a intenção é que uma pessoa que surja logo à frente de um carro rápido
  leve dano (o mesmo dano de batida da mesa) e o carro pare por alguns segundos.
- **Carros voando**: poucos carros passam em altura, acima dos prédios. São só visuais: param se houver alguém voando
  na mesma altura à frente deles.

###### Como usar (mestre)
- ⚙️ Ajustes > **🌃 Atmosfera cyberpunk (mestre)** > **Tráfego de carros nas ruas**: liga e desliga. Vem ligado.
- **Densidade** (logo abaixo): padrão 25%, com até 40 carros no chão e 6 voadores. Em 100% a cidade fica bem movimentada.
- O tráfego só aparece no mapa Cyberpunk gerado depois desta versão (ele guarda o desenho das ruas no mapa). Mapas
  Cyberpunk antigos e outros temas não têm carros.

###### Limitações
- Carros de tráfego não podem ser assumidos pelos jogadores (não dá para entrar num carro do tráfego).
- Os carros andam só nas ruas: prédios e paredes bloqueiam, mas o tráfego não sabe desviar de objetos pequenos de rua (lixeiras, bancos, postes).
- Carros do tráfego não reagem a pessoas que correm para a rua de propósito: só param ou batem.
- A quantidade de carros é o que a densidade pede; em mapas enormes eles ficam concentrados perto das ruas principais.

##### Bairros nas bordas (Cyber 6a, parcial)
- **Prédios de região nas bordas**: docas, industrial, favela e ruínas agora têm prédios próprios (paredes na cor do bairro,
  telhado plano e uma faixa de neon voltada para a rua). Antes, as bordas quase não tinham prédio com cor de bairro.
- **Lojas de borda**: oficina mecânica, mercado negro e loja de armas vão para as quadras mais externas.
- **Torres de borda sem torre central**: a quadra vazia da borda não ganha mais a torre no meio; o espaço vira prédio de região e lotes.
- **Cor da torre por bairro**: as torres do centro e do anel do meio usam a cor de fachada e o neon do seu bairro.

###### Limitações da atmosfera
- Os prédios de borda NÃO têm interior (são cascas); não dá para entrar neles.
- Moradores dentro de prédios: já existem 24 (moradores e crianças em apartamentos e casas, sentados nos móveis).
  Não foram acrescentados novos; os 48 NPCs de rua são vendedores e fregueses de barraca, que não foram tirados da rua.
- Custo: mapa grande ~+3% de entidades; na vista de cima ~+5% de chamadas de desenho (acima da meta de 3%), na meia altura e na rua ~+1%.

##### Cyber 7 (parcial): becos, passarelas e escada de incêndio andável
- **Becos estreitos (2,2 m)**: em quadras grandes (≥ 18 m), 1 beco por quadra quando há um vão livre de rua a rua.
  Piso escuro próprio, lixeira encostada na parede (sobram 1,6 m livres), neon, vapor, fios, gato e ratos (sem colisão).
  Não são arestas de tráfego: os carros não entram neles.
- **Passarelas elevadas**: 4 por mapa (grande e médio), tabuleiro a 5,4 m sobre a rua (acima dos carros), escada sólida
  de 12 degraus de 0,45 m em cada ponta, fora da pista, com corrimão de colisão e filete de neon. Não ficam sobre o trecho
  mais longo (monotrilho) e ficam a ≥ 10 m de cruzamentos. Os pilares são as próprias escadas, na calçada.
- **Escada de incêndio andável**: prédios com 3+ andares. Sobe da calçada até o telhado em lances zigue-zague (degraus de
  0,45 m), com patamares e corrimão de colisão. O patamar do topo avança 1,2 m sobre o telhado, porque o raio do motor não
  acerta a malha do telhado (ver limitações).
- **Fachadas**: a pele cyber-facade agora tem colisão 'none' (antes, a caixa padrão de 0,8 m bloqueava a calçada).
- Verificado no Node (semente 4/6/9, grande e média): validador 0 erros; entidades +2,3% a +3,4% (grande); distritos ok.
- Verificado no navegador: passarela 1 e 2 (sobe a escada,
  cruza o tabuleiro a 5,465 m, desce; por baixo, no chão, nada bloqueia); beco de ponta a ponta sem bloqueio;
  escada de incêndio 2: sobe todos os lances e chega ao patamar do topo (18,84 m) sem bloqueio.

##### Limitações (Cyber 7)
- **Escada de incêndio 1 (semente 4)**: o passeio bloqueia num patamar intermediário, encostado na parede externa do prédio
  (causa não isolada; suspeita: folga entre a faixa do lance e a face da parede). Ainda NÃO resolvido.
- **Telhado**: o raio do motor (surfaceHeightAt) não acerta a malha do telhado de prédio gerado, então andar sobre o telhado
  em si não funciona; por isso o patamar do topo tem laje própria.
- **Ordem do piso e do telhado**: a escada depende da visão de telhados (cityLod ligada oculta o telhado de prédio longe da
  câmera). O teste desliga a LOD.
- **Não medido**: custo de desenho (v7ub_attr, 3 repetições) antes/depois. Os testes de regressão listados em Cyber 7
  (v5p_validate com semente 4/9, v6e_themes, v7u_atmos, v7z_traffic no navegador, smoke, etc.) NÃO foram rodados; só os de Node (districts, people, traffic_sim) e o walk novo.
- Carros do tráfego: passarelas não estão no grafo de ruas (não bloqueiam carros); a passagem "por baixo" foi testada
  com um token no chão, não com carros.

##### Cyber 8 — orçamento e becos/escadas (atualização)
- **Orçamento (mapa, sem tráfego, cyberpunk grande, qualidade alta, sementes 4/6/9, média)**: entidades +3,7% contra o
  commit af8b62f (meta até +4%); draw calls na vista de cima +0,4% e na de meia altura −3,5% (meta até +3%); na rua −5,7%.
  Números por semente em `agents.md` (seção "Cyber 8/9").
- **O que saiu para caber no orçamento**: menos prédios nas bordas (chance de 45% para 20% por quadra); o emissor de
  fumaça e os fios de energia do beco; um rato por beco (antes 1 a 2); peças de borda com chance de 35% para 20%; o piso
  escuro do beco agora faz parte do piso da quadra (mesma peça, cor própria). Os becos, as passarelas e as escadas
  de incêndio continuam andáveis.
- **Escadas de incêndio**: a chance de uma escada em prédio alto subiu de 70% para 85%, para que o mapa tenha pelo menos
  uma escada andável nas sementes 4, 6 e 9 (com menos prédios de borda, a semente 4 e a 9 ficavam sem escada).
- **Tráfego**: carros não somem mais no fim de uma rua sem saída quando há outro caminho; o dano de atropelamento
  informa qual carro bateu.
- **Limitação**: as draw calls mudam de uma execução para outra, porque os modelos de carros estacionados são sorteados
  com o mesmo gerador do mapa (qualquer mudança no sorteio troca os modelos). As entidades são estáveis; as chamadas
  têm uns ±100 de variação por semente.
- **Carros do tráfego** entram na conta de draw calls quando o tráfego está ligado (uns 110 a 120 desenhos na vista de cima
  na semente 4). A medição de orçamento é feita com o tráfego desligado.

#### Gente com implantes no cyberpunk

##### O que mudou
- **Moradores do cyberpunk**: todo mapa cyberpunk agora é povoado por gente com implantes. São 17 tipos de morador, cada um com roupa, implantes e cabelo próprios: executivo corporativo, ripperdoc, vendedor de noodle, hacker com visor, membro de gangue, mendigo com implantes, guarda da corporação, androide de serviço, DJ, barista androide, criança de rua, médico de clínica, mecânico, dançarina neon, camelô de implantes, morador de torre e segurança de loja.
- **Sem gente comum**: os NPCs das lojas, da clínica, da farmácia, do noodle e do arcade passam a ser do cyberpunk. Nenhum recebe uniforme comum de cidade nesse mapa.
- **Peças novas para os personagens** (criador de personagem):
  - **Perna cibernética** (esquerda, direita ou as duas).
  - **Olho-câmera**, com anel de metal, lente e luz vermelha de gravação.
  - **Olhos de LED** que brilham em cores diferentes.
  - **Androide**, com juntas de metal no rosto.
  - **Orelha-antena**, com ponta luminosa.
  - **Circuitos brilhantes** no pescoço, nas têmporas e na pele do rosto.
  - **Tatuagem neon** no peito.
  - **Conectores na nuca** (maiores).

##### Como usar
- Num mapa cyberpunk, a gente aparece sozinha nos prédios e nas lojas, sem andar pela rua.
- No criador de personagem, escolha o implante, a perna, o olho ou a marca na lista correspondente. As cores são as que você escolher.

##### Ainda não está pronto
- Gente nos andares dos prédios baixos, com mobília e atividades: não foi feito.
- Tatuagem neon só no peito (não há versão no braço).
- Capa luminosa e macacão corporativo como peças de roupa próprias: não foram feitos.
- Os olhos e os circuitos pequenos ficam discretos na escala do token; em close aparecem bem.

### 🩸 Mapas de terror

#### Mapas de terror: gente perturbada, cenas de morte e cidade fantasma

**O que mudou**

- **Monstros de verdade no mapa.** Os monstros de pedra/carne que pulsavam foram trocados por monstros aleatórios de verdade (tokens com ficha, feitos no criador 🧟 Terror). Eles aparecem em lugares escolhidos: celas da delegacia, hospital, igreja, cemitério, cômodos grandes.
- **Enforcados são corpos de verdade.** Os bonecos de enforcado viraram tokens que ficam pendurados pelo pescoço ou pelos pés, com corda e balanço físico. Você pode empurrá-los (botão direito, "Empurrar o corpo pendurado").
- **Corpos com ragdoll.** Corpos caídos no chão, deitados em macas e mesas, ou decapitados. Quem está perto pode empurrar ou chutar um corpo solto.
- **Prender corpos (mestre).** Botão direito num corpo morto → 🪢 Prender o corpo: pendurar (pescoço ou pés), deitar em cima de mesa/maca, ou prender no chão. Também dá para cortar a corda ou soltar.
- **Cenas em loop (esfaquear, estrangular, devorar, decapitar, monstro contra monstro).** Dois personagens fazem a mesma animação ao mesmo tempo, em loop, com sangue e som. A cena começa no botão direito do mestre (🎬 Cena macabra aqui…) ou com uma seleção de dois tokens.
- **Decapitação por gatilho.** Em algumas cenas o golpe só acontece quando alguém chega perto da vítima.
- **Gente perturbada (sem NPC alegre).** Em mapas de terror, as conversas viram sombrias e as pessoas fazem coisas como chorar sentadas, balançar no canto, falar sozinhas, encarar a parede, bater a cabeça na parede, arranhar a porta, rezar de joelhos, fazer ritual, cavar cova com pá, tentar reanimar um corpo, ninar um corpo, tremer encolhidas.
- **Cidade fantasma (estilo Silent Hill).** Névoa densa, cinzas caindo, cartazes de desaparecido nos postes, fita de isolamento, barricadas, carros batidos, viatura abandonada, abismo onde a rua acaba. Construções novas: delegacia (com celas), motel, lanchonete, funerária e sanatório. As casas e os lotes vazios têm interior deteriorado, bilhetes e portas trancadas. Não há lote vazio.
- **Menu do mestre (🩸 Terror).** Comportamento perturbado de um token (ou de vários selecionados), cenas, corpos, enforcados, e o "Disparar o golpe agora" das cenas com gatilho.

**Como usar**

1. Gere um mapa 🩸 Terror (vila assombrada ou cidade fantasma). Os monstros, cenas e corpos já vêm no mapa.
2. Para pôr uma cena nova: botão direito no chão → 🎬 Cena macabra aqui.
3. Para prender um corpo: botão direito no corpo morto → 🪢 Prender o corpo.
4. Para mudar o comportamento de alguém: botão direito → 🎭 Comportamento perturbado.

**Ajustes depois de olhar o jogo**

- A névoa da cidade fantasma estava tão densa que escondia a cidade; agora dá para ver as ruas e as fachadas.
- Corpos e cenas funcionam também para jogadoras: a decapitação é disparada pelo cliente da jogadora quando o token dela
  chega perto da vítima.

**Limitações**

- O balanço dos corpos pendurados é simulado em cada computador e não fica salvo: ao recarregar, eles voltam à posição de repouso.
- A decapitação com gatilho só dispara quando um token de jogador chega perto (ou pelo menu do mestre).
- Mapas gerados antes desta versão continuam com os objetos antigos.
- O interior das casas da cidade fantasma é mais "suja e vazia" do que "super detalhada" — dá para aprofundar depois.
- O sanatório aparece só em cidades grandes.
- O papel de parede de algumas salas tem um padrão escuro que de perto parece pontilhado.

### 🏯 Japão e Tóquio

#### Mapas japoneses: o que mudou

**Japão feudal**
- **Cerejeiras (sakura)**: as árvores rosas agora têm tronco torcido, galhos em arco e copa de flores em tons de rosa e branco, em três formas (jovem, velha e chorão). Antes eram bolas rosas.
- **Castelo no morro**: um castelo de muralha e torre fica no alto de um morro de terra, com um fosso de água em volta. Ele aparece nas beiras da vila, ao fundo.
- **Acampamentos de bandidos**: duas fogueiras com tendas de ronins, uma perto da estrada e outra mais afastada.
- **Escadaria de torii**: uma subida de portões vermelhos que leva a um ponto alto da vila.
- **Colinas de fundo**: duas colinas verdes ao redor da vila.
- **Campos de flores**: mais campos com flores de várias cores (quantidade maior nos mapas grandes).
- **Roupas**: aparecem yukatas de verão, gueixas na casa de chá e comerciantes de kosode e haori.
- **Atividades**: monges e fiéis rezam, samurais treinam espada no dojo, aldeões varrem o pátio. Quem está parado faz a atividade; ninguém sai andando sozinho.
- **Viajantes**: pessoas paradas na estrada ao lado de uma carroça.

**Tóquio**
- **Estátuas e gatos**: tanukis e kitsunes de pedra e gatos sentados aparecem em muito mais portas de lojas e nas esquinas dos cruzamentos.
- **Uniformes**: os estudantes vestem uniforme de escola (marinheiro para meninas, gakuran para meninos).

**Japão feudal: mais novidades**
- **Cavaleiro**: um viajante a cavalo, sentado na montaria, parado ao lado da estrada (médio e grande).
- **Moinho d'água** na margem do lago, com roda que gira no desenho (parada), barcos de pesca na água e um varal de redes.
- **Cemitério** na encosta de trás da vila, com fileiras de lápides e lanternas de pedra.
- **Santuário de beira de estrada**: um torii pequeno com lanterna de pedra.
- **Gente trabalhando**: pescador lançando a vara na margem, lavadeira no tanque, ferreiro batendo na bigorna na forja, cozinheiro na casa de chá, crianças brincando na praça e feirante atrás da barraca.

**Como usar**
- Basta gerar o mapa de Japão feudal ou Tóquio como antes. Não há opções novas.
- Com o castelo, as colinas e os campos ocupando espaço, a vila de Japão feudal fica um pouco menos cheia de casas do que antes.

**Ainda não tem**
- Vilarejo de pescadores completo (só há dois barcos no lago e um varal de redes).
- Trilhas extras no Japão feudal.
- Ramen-ya com clientes novos e bicicletas extras em Tóquio.
- Kanzashi (enfeite de cabelo) das gueixas.

**Mais novidades (Tóquio e Japão feudal)**

**Tóquio**
- **Becos estreitos**: entre alguns prédios de uma mesma quadra há becos com letreiros verticais coloridos nas paredes,
  lanternas vermelhas (chōchin) penduradas e fios elétricos cruzando de um prédio ao outro. Em alguns becos há um gato ou
  uma estátua de pedra na entrada, e às vezes um santuário pequeno escondido, com torii e duas lanternas de pedra.
- **Ruas**: poças de chuva com reflexo em algumas faixas de rua e semáforos em algumas esquinas.

**Japão feudal**
- **Cerca do cemitério**: o cemitério agora tem uma cerca de madeira baixa, com um portão do lado da trilha.
- **Trilha de terra** da porta do cemitério até a estrada mais próxima.
- **Um só ferreiro** na forja (antes apareciam dois).
- **Manhã com neblina**: novo tipo de mapa "Japão feudal (manhã com neblina)". É a mesma vila, com luz baixa e neblina
  branca sobre o lago e os telhados. O Japão feudal normal continua como estava.

**Como usar**
- Tóquio e Japão feudal se geram como antes. Para a manhã com neblina, escolha "Japão feudal (manhã com neblina)" na lista de mapas.

**Ainda não tem**
- Ramen-ya com balcão e clientes comendo, pachinko, estação com catraca e trem, gente nova em Tóquio (salaryman, turista, moda).
- Pegadas no chão.
- Tóquio ainda tem mais objetos que uma cidade moderna do mesmo tamanho (cerca de duas vezes mais desenhos), por isso
  pode ficar mais pesada em computadores fracos.

**Tóquio: mais leve**
- **Construções agrupadas por quarteirão**: as paredes dos prédios são juntas por quarteirão, o que reduz bastante os desenhos. Fica desligado por padrão (é experimental). Para ligar: Ajustes → Gráficos → "Agrupar construções (experimental)".
- **Faixas de pedestres**: uma peça por quarteirão, em vez de uma por faixa.
- **Gatos e estátuas de pedra** não projetam sombra.
- **Portas**: cada porta tem menos peças. Abrir, fechar e editar continuam iguais.
- **Carros parados**: as partes que não se mexem são juntadas. Carros a mais de 30 m não projetam sombra. Continuam dirigíveis.
- **Ruas, calçadas e pátios** no térreo não projetam sombra.
- **Validação**: as lanternas chōchin dos becos não se sobrepõem mais.

**Ainda não tem**
- Tóquio ainda tem bem mais desenhos que uma cidade moderna no topo da tela (cerca de duas vezes). Na vista de meia altura já está perto da cidade moderna. Por isso ramen-ya com clientes, pachinko, estação com catraca, vapor, bicicletas extras, corvos e gente nova ficaram para depois.
- Em alguns computadores, o agrupamento de construções pode se desligar sozinho durante a sessão (com aviso na tela). Quando isso acontece, o mapa segue normal, só que com mais desenhos.

**Passagem Z (cavaleiro e pegadas)**
- **Cavaleiro sentado**: o viajante a cavalo agora aparece sentado na sela, com boneco pintado e pose de montaria (pernas
  dobradas, mãos à frente). Antes aparecia como disco com inicial sobre o dorso. O viajante de pé na estrada também tem boneco.
- **Montarias**: a montaria do viajante pode ser cavalo, mula ou camelo (cavalo mais comum).
- **Desmontar e remontar**: o jogador desmonta e remonta pelo jeito normal de veículos.
- **Pegadas**: quem anda sobre neve, lama, areia, terra molhada ou poça de sangue deixa pegadas. Somem sozinhas depois de
  60 s (20 a 120 s em Ajustes → 👣 Pegadas). Liga e desliga também fica em Ajustes. Até 120 pegadas por cena.

- **Japão feudal (inverno)**: novo tipo de mapa, a mesma vila com neve acumulada no chão e nos telhados e luz fria. Aí as pegadas
  na neve aparecem ao andar.

**Ainda não tem**
- Mapa de deserto: não existe no gerador. As pegadas de areia funcionam em qualquer mapa com piso de areia.
- Pegadas em chão seco de terra e de grama: não aparecem (só em chão molhado, lama, neve, areia e sangue).

**Tóquio 3 (estação, pachinko, lámen e gente nova)**
- **Estação com trem**: em todo mapa médio e grande de Tóquio há uma estação com catraca (duas, no saguão). Atrás do prédio
  fica o pátio: plataforma com guarda-corpo (o trilho é protegido, ninguém entra nele), trilho e um trem de dois vagões que
  anda de um lado ao outro da plataforma (vai, para, volta, para; ciclo de 14 s). Quatro pessoas esperam na plataforma
  (dois executivos e uma turista). Se as quadras da estação não tiverem espaço atrás, o gerador põe uma estação nova
  no lugar de um parque ou de uma quadra vazia.
- **Pachinko**: prédio próprio com letreiro neon rosa (パチンコ / PACHINKO), uma ou duas fileiras de máquinas acesas dentro e
  banquetas com jogadores sentados. Em mapas médios e grandes há sempre um salão (se faltar, o gerador põe um).
- **Lámen**: o balcão tem cozinheiro atrás, banquetas e clientes sentados comendo (antes era um salão com mesas baixas).
- **Gente nova**: executivos de terno; turistas; um idoso e uma turista em frente ao santuário de beira de rua; harajuku
  parados nas esquinas, de roupa colorida; um entregador de jaqueta laranja parado na calçada.
- **Trilho e guarda-corpo** só ficam dentro do pátio da estação (não atravessam a cidade).

**Ainda não tem**
- O trem só anda no próprio pátio: não passa pela cidade nem aparece em mapas pequenos.
- O balcão do lámen não vende pelo cardápio (o salão de restaurante que havia antes tinha garçom e menu).
- Gente nova não tem falas próprias: fica parada ou conversa como os outros moradores.
- Os programas de sombra e de luz continuam os mesmos: o trem e o letreiro não projetam sombra.

### 🏰 Vilas e cidades medievais

#### Vilas e cidades medievais com morros e colinas

##### O que mudou
- Ao gerar uma **Vila** ou uma **Cidade medieval**, o diálogo do gerador tem a opção **Relevo**:
  - **Colinas e morros** (padrão): o terreno ondula, com colinas, morros suaves e vales rasos.
  - **Suave**: o mesmo, com menos altura.
  - **Plano**: como era antes.
- **Casas, lojas e a igreja** ficam em platôs: o chão é nivelado sob o prédio (as paredes de um mesmo prédio ficam na
  mesma altura) e o terreno cai suavemente ao redor. Os prédios são girados como estão no mapa, e o platô acompanha essa
  rotação, então um prédio não invade o chão do vizinho.
- **Cidade medieval**: o **castelo** fica num morro baixo, com a fortaleza em cima. A **muralha** acompanha o relevo: ela
  afunda no morro quando precisa, mas não fica flutuando. As **ameias** ficam no topo da muralha.
- **Torres da muralha e do castelo**: agora podem ser **entradas**, com porta de madeira e escada por dentro. Nas torres dos portões há três tipos de conteúdo: guarita de vigia (com guarda no alto), torre de mago (laboratório e biblioteca) e
  torre-prisão (com um prisioneiro numa cela trancada). Os baús têm itens.
- As **ruas** acompanham o relevo, sem degraus. O **rio** corre num vale plano, e a **praça** (com poço e barracas)
  fica nivelada.
- **Árvores, carroças, barracas, cercas, o poço e as pessoas da rua** assentam no chão do lugar onde estão. Tochas
  presas na parede acompanham a altura do prédio (não ficam penduradas no ar).
- Um personagem anda normalmente sobre os morros: sobe e desce, com os pés no chão.

##### Como usar
1. Abra o gerador de mapas e escolha **Vila** ou **Cidade medieval**.
2. Em **Relevo**, escolha Colinas e morros (padrão), Suave ou Plano.
3. Gere o mapa. Para um mapa sem morros, use **Plano**.
4. Para entrar numa torre, ande até a porta de madeira (algumas torres-prisão têm porta trancada).

##### Limitações conhecidas
- Mapas gerados antes desta versão continuam planos: é preciso gerar de novo.
- Algumas casas da cidade ficam encostadas umas nas outras e, em alguns pontos, uma delas pode ficar com um degrau
  de até cerca de 0,7 m no canto em que as duas se tocam.
- A **cidade medieval** ainda não tem **ponte levadiça** sobre o fosso.
- A **vila assombrada** continua plana.

##### Atualização: casa de cura e torres
- **Casa de cura** da cidade medieval agora ocupa o espaço que realmente usa (30 × 24 m): deixou de ficar sobreposta a casas vizinhas
  nos mapas grandes.
- **Torres da muralha**: só as torres ao lado dos portões têm mobília, guardas e baús. As outras torres da muralha são guaritas
  pequenas (2 andares) e as de canto são cascas: continuam entráveis, com porta e escada, mas sem móveis. O mapa carrega mais rápido.
- Ainda não tem ponte levadiça.

##### Fosso, caverna e luz da vila
- **Fosso com água**: a cidade medieval pode ter um fosso em volta da muralha, com pontes de pedra nos portões e onde as
  estradas de fora cruzam. No gerador, em **Fosso**: Desligado (padrão desde a V8-Y), Automático (só cidade grande e
  com qualidade alta/ultra) ou Ligado. Nada nasce dentro da água; o terreno sob o fosso fica nivelado.
- **Caverna**: no morro fora da muralha há uma **boca de caverna** de pedra. Quando a cidade é gerada (opção **Caverna
  ligada (ATP)**, ligada por padrão), a caverna é criada numa cena nova. Quem entra na área da boca cai na caverna; a
  saída da caverna leva de volta à cidade (são duas áreas de teleporte, ATP).
- **Vila**: as luzes dos cômodos com candelabro agora têm lustre de velas no teto (antes eram luzes no ar).

Limitações: a caverna é uma cena separada (não é escavada no morro); o fosso ainda não tem ponte levadiça; mapas
gerados antes desta versão não têm fosso nem caverna.

##### Atualização: galinhas, torre no platô, caverna no lugar
- **Fazendas voltam com o fosso**: com o fosso ligado (cidade grande), o anel do fosso tirava as três fazendas do mapa
  (nenhuma nascia, portanto nenhuma galinha). Agora, se o primeiro raio da fazenda está bloqueado, o gerador tenta raios
  fixos mais afastados (sem sorteio extra, então o resto da cidade não sai do lugar). Galinhas: 0 → 10 a 15 por cidade grande.
- **Torre entrável no platô do castelo**: a torre de canto do castelo sobe ao nível do platô do castelo (não há degrau entre os
  dois). Torres isoladas ganham margem plana de 2,5 m, para que a grade do terreno não misture a borda com a encosta.
- **Caverna**: a boca e as pedras da entrada estavam com a altura do chão somada duas vezes (a boca flutuava 2,5 m; a "Pedra do
  topo" ficava 3,6–6 m no ar). Agora assentam no terreno. A boca fica com o centro no chão e o dobro da altura (2,7 m aparecem).
- Limitação: alguns prédios encostados (casa com loja, loja com casa) ainda passam de 0,15 m de desvio no piso, porque os
  platôs se sobrepõem na borda; é preciso espaçar esses prédios no posicionamento. Também há torre da muralha que pode
  encostar numa loja. A "Boca da caverna" lê como um monólito escuro na encosta, não como uma escavação.

##### Atualização: prédios sem sobreposição, entrada de caverna com arco
- **Prédios e torres sem sobreposição**: a folga mínima entre pegadas de prédios passou a 1,8 m, as torres da muralha ficam
  reservadas (nada nasce sobre elas) e a parede é cortada pela pegada real da torre (antes 0,4–0,6 m entravam na torre).
- **Platôs**: o referencial de cada prédio usava o ângulo com o sinal trocado; a caixa do platô sobrava e vizinhos
  ficavam com alturas misturadas. Corrigido em `build/medievalRelief.js`.
  Desvio do piso sob os prédios: até 0,58 m → ≤ 0,05 m nas 72 combinações do verificador.
- **Caverna**: a boca fica num morro (topo plano de ~11 m, 2,6 m acima do entorno) com arco de pedra (dois pés-direitos
  de parede e lintel), abertura escura recuada, pedras de desmoronamento e uma tocha presa no pé-direito. A ATP fica dentro
  da abertura. A estrutura é um grupo `caverna-…` (não entra na conta de objetos de rua).
- Limitações: o morro é aterrado no relevo (não é uma escavação na encosta); a tocha tem uma luz real, do mesmo tipo das
  tochas de portão. A caminhada até a boca foi confirmada andando com a tecla W. A altura
  real do morro não foi medida de forma confiável.

#### Torres entráveis com conteúdo

##### O que mudou
- As torres brancas e vermelhas das **muralhas**, dos **portões** e dos **cantos do castelo** agora são **torres de verdade**: dá para entrar, subir pela escada interna e andar em cada andar.
- Cada torre tem **porta de madeira** (a porta da prisão fica trancada), escada entre os andares, janelas, paredes brancas e **telhado vermelho** (quando você sobe ao topo, o telhado não some sobre você).
- As torres dos **portões** e as torres avulsas têm uma **função** e um **conteúdo** por andar:
  - **Torre de vigia**: guarita no térreo (armas, armaduras, mesa, baú com cordas e tochas), armaria no 1º andar (baú com espada, escudo e flechas), sala do mapa no 2º (mesa grande, tapeçaria, lareira) e **posto de vigia** no topo (bacia de fogo, banco e um guarda).
  - **Torre de mago**: laboratório no térreo (caldeirão com vapor verde, estantes, globo, baú com poções), biblioteca, quarto do mago e topo.
  - **Torre de prisão**: cela com grades e correntes no térreo (um prisioneiro, porta trancada), depósito de mantimentos, dormitório com baú e o posto de vigia no topo.
- Os **baús** têm itens (cordas, armas, poções, pergaminhos, comida, moedas).
- Os **NPCs** (guarda, prisioneiro, mago) ficam parados nos seus lugares, como os outros moradores.

##### Como usar
1. **Cidade medieval**: as torres dos portões já saem prontas, com conteúdo. As demais torres da muralha e do castelo são guaritas de dois andares ou cascas entráveis, sem móveis. Os portões ganham duas torres de cada lado.
2. **Estrutura avulsa**: no 🏠 (ferramenta de construções), escolha **Torre medieval** e a variante (vigia, mago ou prisão).
3. **Mapa isolado**: no gerador de mapas, escolha **Torre medieval** e o tamanho (pequeno, médio ou grande): a torre fica no meio de um gramado, com um caminho até a porta.

##### O que ainda não tem
- O **topo** é um posto de vigia dentro da torre: a parte de cima ainda não é um terraço para andar nas ameias.
- As **torres pequenas da muralha** têm só dois andares (guarita e posto de vigia).
- As **torrinhas e as torres das laterais do portão do castelo** continuam como antes (redondas e vazias).
- A **torre de sino** da igreja, o **farol** da costa e a **torre de arqueiros** não foram feitos.
- Mapas que já foram gerados antes não mudam: é preciso gerar de novo.

### 🛒 Feirinhas e estátuas

#### Estátuas e feirinhas

##### Estátuas
- As estátuas agora são figuras modeladas, não empilhamento de caixas e cilindros. Cada uma tem cabeça com rosto
  (nariz, olhos, boca, orelhas), pescoço, ombros, tronco, braços em pose, mãos, pernas e pés, sobre um pedestal com
  placa com o nome.
- 16 tipos: guerreiro (espada e escudo), rei (cetro e coroa), rainha (cálice), anjo (asas e auréola), mago (cajado),
  monge sentado (Buda, em lótus), samurai (armadura e katana), guardião (leão-cão), gárgula, deusa (jarra no ombro),
  busto sobre coluna, herói moderno (apontando), chafariz com figuras, esfinge, santo orando e cavaleiro a cavalo.
- Materiais: mármore, pedra (com musgo e sujeira nos pés), bronze, ouro e gelo. Cada estátua sai com um tipo e um
  material sorteados ao ser colocada numa praça de cidade ou de vila.
- Tamanho: entre 590 e 2.100 triângulos por estátua (o rei fica um pouco acima).
- Limitações: o cavalo do cavaleiro ainda parece pouco detalhado de perto; as estátuas só aparecem nas praças das
  cidades (não foram colocadas em igrejas, castelos, cemitérios nem no Japão ainda).

##### Feirinhas (feitas em parte)
- 17 tipos de barraca: frutas e verduras, pães e queijos, peixe fresco, açougue, flores, ferreiro, especiarias,
  brinquedos, vinho e barris, cerâmica, joalheiro, livros e pergaminhos, ervas e poções, tecidos, curiosidades,
  curandeiro e mercador exótico. Cada uma tem 4 mercadorias com preço e peso.
- Mercadoria no balcão em 3D (potes, cestos, peixes, pães, flores, ferramentas, garrafas). Cada barraca é montada em
  três partes, para a cidade ter muita variedade sem pesar.
- 4 estilos: medieval, japonesa (yatai com cortinas e lanternas), moderna (fita de luz e placa) e fantasia (cristais).
  A japonesa aparece na vila japonesa feudal; a fantasia ainda só por parâmetro.
- Como usar: botão direito numa barraca, "Pegar mercadoria da barraca…". O item vai para a mochila marcado 🧾
  (não pago). Pague no balcão (a própria barraca conta como caixa) ou pelo botão "Pagar a cesta". "↩️ Devolver"
  põe a mercadoria de volta no estoque (12 por produto; o mestre repõe).
- Não pega: barraca de cenário de terror (sem loja) e quem está a mais de 2,8 m.
- Ainda não feito: fusão/LOD das barracas; tendas medievais
  continuam como estavam (sem venda); a loja da barraca ainda mostra a lista antiga da cidade; vendedor não conferido
  na tela; barracas da grade do mercado saem todas como frutas.

### 🏪 Lojas, comida e supermercado

#### Estabelecimentos de comércio e comida

##### O que mudou

- **Cada tipo de loja tem cara própria e dá para reconhecer de longe.** O mercadinho de esquina tem parede de tijolo,
  toldo verde e branco e caixotes de frutas na calçada. O supermercado tem toldo azul, prédio de concreto e carrinhos na
  entrada. O açougue tem toldo vermelho, placa de açougue sobre a porta e parede de reboco. A cafeteria tem tijolo, toldo
  marrom e dourado e mesinhas na calçada. A sorveteria tem toldo rosa e branco e um cone de sorvete gigante na esquina.
  O restaurante tem toldo preto e dourado e vasos na entrada.
- **Mercadinho de esquina de verdade.** Não é mais um supermercado pequeno: tem balcão com o dono atrás, prateleiras altas
  nas paredes, geladeira de bebidas e freezer.
- **Supermercado por seções.** Corredores de gôndolas numerados (placa "CORREDOR 1", "CORREDOR 2"…), cada um com a seção
  na ponta: Bebidas, Mercearia, Snacks e doces, Adega, Higiene, Farmácia, Congelados, Hortifrúti, Padaria, Pet shop,
  Eletrônicos, Brinquedos, Cama e banho e Utilidades. Os produtos das gôndolas continuam pegáveis, como antes.
- **Supermercado com movimento.** Caixas na frente com fila de clientes (com boneco) à espera; a pose da fila é de quem segura a cesta.
  Cestas empilhadas e carrinhos na entrada. Padaria com forno de tijolo e padeiro. Açougue e frios no fundo; farmácia com
  farmacêutico. Repositor empurrando o carrinho de caixas, empilhadeira manual, segurança na entrada e câmeras no teto.
  O repositor dobra o corpo e ergue os braços para repor a prateleira (sem caixa na mão: a caixa é só sugerida).
- **Açougue com cortes.** O balcão mostra bifes, costela, linguiça, frango inteiro e carne moída, com etiquetas de preço.
  Na câmara fria há um varal com meias-carcaças e presuntos. Há moedor de carne. No salão moderno, um cepo de corte fica
  junto ao balcão e ganchos de carne na parede.
- **Cafeteria maior.** Mais mesas, duas ou três baristas de uniforme (quando o espaço deixa, o balcão ganha um módulo a
  mais e uma terceira barista), vitrine de doces com croissants, máquina de espresso, moedor e quadro de cafés. Clientes
  sentados nas mesas.
- **Sorveteria maior.** Piso xadrez preto e branco, letreiro de neon "ICE CREAM" na parede, freezers com potes de sorvete
  de vários sabores, sofás vermelhos, jukebox, mais mesinhas e clientes sentados.
- **Restaurante com gente.** Garçom de terno com gravata-borboleta, maître, e clientes sentados jantando nas mesas
  (até seis pessoas por salão). O salão caro tem lambril de madeira mais claro na parte de baixo das paredes, quadros
  com moldura dourada e mesa posta (vela acesa, taças e guardanapo).
- **Pessoas com movimento.** Clientes sentados comem, bebem, leem o cardápio ou conversam. Garçons servem e limpam mesas,
  baristas trabalham no balcão, o cozinheiro mexe a chapa, o açougueiro corta, o caixa digita. Cada cliente tem um jeito
  próprio, que não muda a cada instante.
- **Cliente sentado com a altura certa.** O boneco senta na cadeira (e não no chão), com a cabeça acima do encosto.
- **Croissant corrigido.** Antes aparecia como um cubo magenta; agora é um croissant de verdade.

##### Como usar

- Gere os estabelecimentos pelo gerador de mapas, como antes (Mercadinho, Supermercado, Açougue, Restaurante, Cafeteria,
  Sorveteria). Os tamanhos pequeno, médio e grande continuam valendo.
- Cafeteria e sorveteria de rua também aparecem como lojas das cidades, já com a fachada nova.
- As gôndolas do supermercado e do mercadinho: clique em **Pegar produtos** para pegar itens, como na parte de prateleiras.
- Os clientes e funcionários são bonecos comuns: você pode mover, arrastar e interagir com eles normalmente.

- **Tipos novos de comida.** Padaria (vitrine de pães e bolos, forno de tijolo, padeiro de gorro), pizzaria
  (forno de lenha com pizzaiolo de gorro de cozinheiro, caixa, cardápio e mesas vermelhas) e lanchonete (balcão com fila
  de clientes, chapa de grelhados com cozinheiro e mesas fixas vermelhas e brancas). Cada um tem fachada própria, cardápio
  com nomes próprios e aparece como estabelecimento de mapa (pequeno, médio e grande) e como lote nas cidades.
- **Uniformes novos.** Cozinheiro com avental preto e gorro de cozinheiro (toque); padeiro com avental bege e gorro de
  padeiro; açougueiro com colete de aço e lenço vermelho no pescoço; barista com avental marrom.
- **Sorveteria com mais cubas.** Até seis freezers de potes de sorvete, em cores alternadas.

##### O que ainda não tem

- **Garçom levando a bandeja até a mesa.** Os NPCs não andam sozinhos no jogo. O garçom serve e limpa no lugar.
- **Objetos na mão do repositor e do freguês.** O repositor não segura a caixa e o freguês da fila não segura a cesta:
  as poses mostram o gesto, não o objeto.
- **Cafeteria com balcão maior.** Só cabe o módulo extra quando o espaço deixa (em alguns mapas não cabe).
- **Mesas e cadeiras repetidas mais leves.** Cada mesa, cadeira e xícara ainda é um objeto separado. Por isso a cafeteria,
  a sorveteria e as novas lojas de comida ainda têm mais desenhos na tela do que antes.

### 🏬 Shopping e boate

#### Shoppings — o que mudou

- **Shopping de verdade, em três tamanhos.** Pequeno (36×27 m, 2 andares), médio (45×36 m, 3 andares) e grande
  (60×45 m, 4 andares). Todos têm átrio vazado com guarda-corpos, corredores de lojas dos dois lados e uma praça de
  alimentação grande, com balcões de fast food paródia, atendentes de uniforme e clientes sentados comendo.
- **Lojas variadas.** Roupas, calçados, eletrônicos, livraria, brinquedos, joalheria, perfumaria, celulares, esportes e
  farmácia, com letreiro e vitrine.
- **Cinema com 3 a 4 salas.** Fica no último andar: o grande tem 4 salas, com tela e poltronas em fileiras.
- **Banheiro em cada andar.** Antes só havia um, no térreo.
- **Mapa e informações.** Um quiosque com letreiro "MAPA E INFORMAÇÕES" no saguão de entrada.
- **Academia no segundo andar.** Duas esteiras, com alguém correndo em cada uma.
- **Elevador.** Cada andar tem uma cabine, no corredor da ala direita, na mesma posição. Para usar: chegue perto da
  cabine (até 2,6 m) com o seu token, clique com o botão direito na cabine e escolha o andar ("Ir ao 2º andar"). A
  porta abre e fecha e o token aparece na cabine do outro andar. Não funciona se o token estiver num veículo, montaria
  ou móvel, nem para token que você não controla (o mestre pode usar qualquer um).
- **Escada rolante animada e que carrega personagens.** Os degraus andam para cima e a escada leva quem está em cima
  dela: um personagem parado na escada sobe sozinho até o andar de cima, no ritmo dos degraus (0,45 m/s, uns 14 s).
  Se o jogador anda, o que ele caminha soma ao que a escada leva (subindo, sobe mais rápido; descendo, desce mais
  devagar). Quando você solta o token, o que a escada levou durante o arrasto entra aos poucos (0,5 m/s), sem salto. Enquanto você arrasta o próprio token na escada, ela não mexe nele; ao soltar, ele segue. Não leva quem está
  caído, dormindo, morto, em veículo ou montaria, nem quem está em combate. Um personagem sem dono (do mestre) também
  é levado. No topo, o personagem chega ao andar de cima (a parede que parava a subida foi cortada: o
  corte da parede do vão nunca tinha funcionado). Cada escada é desenhada em uma só malha, o que deixa a cena mais leve.
- **Estacionamento na cobertura (shopping médio e grande).** Um piso de cobertura com mureta, uma guarita com segurança,
  uma fileira de vagas numeradas e carros parados nas vagas. A escada da cobertura sobe por baixo da laje até o topo (o
  poço da laje fica aberto só sobre o lance). Pelo elevador, a cabine da cobertura aparece como "Ir à cobertura
  (estacionamento)". Um carro que desce ao chão volta ao andar térreo.
- **Mais leve dentro do prédio.** Quando você está dentro de um shopping (ou de outro prédio de vários andares), só o
  andar em que você está e os vizinhos de cima e de baixo têm o recheio desenhado. Além disso, no mesmo andar, o recheio
  (móveis, NPCs) a mais de 24 a 36 m de você (conforme a Qualidade) também some. Paredes e pisos nunca somem (V9, 1.1a).
  O recheio dos demais andares some até você sair do prédio.

- **Pessoas no shopping.** Dois seguranças de pé no corredor da frente (1º e último andar), um faxineiro com carrinho de limpeza na praça de alimentação do térreo e uma fila de 5 a 8 pessoas na bilheteria do cinema.

**Ainda não tem:** shopping de 90×70 m, shopping médio como lote na cidade, shopping dentro das cidades grandes, loja âncora (supermercado ou loja de departamento), praça infantil, vestiário na academia, treino com halteres e famílias.

#### Boate maior, com mais gente e equipamento de DJ

##### O que mudou
- **Boate em três tamanhos**: pequena (30×24 m), média (45×34 m) e grande (60×45 m). Use a ferramenta 🏠 ou o tipo de mapa "Boate" e escolha o tamanho.
- **Pista de dança central**, maior, com até 22×16 m. Dezenas de pessoas dançando (16 na pequena, 26 na média, 36 na grande), cada uma com sua dança.
- **Palco do DJ no fundo**, com mesa comprida, dois toca-discos que giram quando as luzes do show estão ligadas, mixer, laptop, monitores e telão de LED.
- **Caixas de som grandes**: pilhas empilhadas nas laterais do palco e nos cantos da pista.
- **Dois bares**, um em cada parede lateral, com prateleira de garrafas de formas e cores diferentes (agora com luz quente atrás e sob as prateleiras, para aparecer de noite), baristas e banquetas.
- **Área VIP** na frente, com sofás, mesinhas com espumante, corda e garçom.
- **Atrás**: banheiro masculino, banheiro feminino e depósito.
- **Fachada**: toldo preto e rosa, letreiro neon e vasos na porta. Fora, uma fila de clientes na calçada e um banco para fumantes.
- **Gente com função**: DJ mixando atrás da mesa, seguranças na porta do salão e na entrada, baristas nos bares e garçons no VIP.

- **Mezanino (camarotes)**: nas laterais do fundo do salão, dois camarotes com grade e sofá, cada um com dois
  convidados e mesa com espumante. Sobe-se por uma escada em cada lado, andando (3ª pessoa) ou pelo botão direito.
- **Roupas e cabelos de balada**: dançarinos, DJ, seguranças e convidados usam conjuntos de balada (top de paetê,
  regata neon, camiseta de rede, calça de couro, plataforma), cabelos "espetado", "cortina" e "wolf cut" e, em alguns,
  uma faixa de LED na testa.
- **Música da boate**: batida sintetizada que toca só com o show de luzes ligado. No menu do show: ligar/desligar
  e volume (25%, 50%, 75%, 100%). Cada um escolhe no próprio menu; o controle geral "Música" do Áudio também vale.

##### Como usar
- Gere uma boate pela ferramenta 🏠 (escolha "Boate") ou pelo gerador de mapas. Os NPCs recebem bonecos pelo diálogo do gerador, como nos outros estabelecimentos.
- O show de luzes continua o mesmo: botão direito na pista, no DJ ou numa luz, e "🪩 Show de luzes…".

##### O que ainda não tem
- Os camarotes são só nas laterais do fundo do salão: o centro (palco, telão) não tem 2º andar em cima.
- Na pista, quem dança embaixo não vê o mezanino acima (como em casas de dois andares).
- A boate da cidade (lote fixo) continua sem mezanino; só a boate dos mapas e da ferramenta 🏠 tem.
- Não há spots novos varrendo a pista (as cabeças móveis e lasers já varrem; o show é o mesmo de antes).
- O fumódromo é só um banco e vasos, sem área coberta.
- A boate cyberpunk usa o gerador de NPCs normal (sem roupas de balada), como antes.
- Os bonecos da fila e os clientes do bar continuam no gerador normal.
- A música só toca com o show de luzes ligado, e é sintetizada (sem arquivos de som): é uma batida simples em loop.

### 🏫 Escola, igreja e hospital

#### Escola americana

Como gerar: na ferramenta 🏠 (estabelecimentos), escolha **Escola**. O estilo moderno agora monta uma escola de
colégio americano; o estilo medieval continua com o layout antigo.

##### O que tem dentro
- **Entrada**: saguão com vitrine de troféus e mural, bebedouro e a bandeira na calçada, perto da porta.
- **Corredor central largo** (4,5 m): os armários ficam só encostados nas paredes compridas; as portas e a passagem
  da entrada ficam livres.
- **Térreo**: secretaria, diretoria, orientação, enfermaria, sala dos professores, laboratório de ciências (bancadas,
  pias, microscópios e esqueleto), sala de música (piano e bateria), salas de aula com carteiras, cantina (balcão de
  bandejas, mesas longas e cozinha), vestiários, ginásio (quadra de basquete marcada, tabelas, arquibancada e placar),
  auditório (palco e poltronas), biblioteca e banheiros.
- **Andar de cima**: salas de aula, laboratório de informática (estações com computador), sala de artes (cavaletes),
  sala de estudo e banheiros.
- **Escada** à esquerda, ligando os dois andares.
- **Área externa**: ponto de ônibus e bicicletário na calçada, ônibus escolar amarelo parado na rua, estacionamento,
  campo com arquibancada e traves, e quadra de basquete ao ar livre.

##### Tamanhos
- Pequena (cerca de 36 × 28 m), média (55 × 40 m) e grande (80 × 55 m). Todas têm dois andares.
- Salas estreitas (como a sala dos professores de escolas pequenas) agora sempre têm algum objeto e nenhuma porta fica bloqueada.

##### Pessoas
- **Alunos sentados** nas carteiras (até 4 por sala de aula), escrevendo; 4 alunos sentados comendo na primeira mesa
  da cantina; 2 alunos em pé conversando no corredor do térreo; 2 alunos brincando na lateral da quadra.
- **Professores**: um por sala de aula, em pé na frente da lousa, em dois visuais diferentes (com colete ou com blazer).
- **Equipe**: secretária atrás do balcão, enfermeira junto da maca, treinador na lateral da quadra.
- Uniformes usam as roupas que já existem no catálogo (polo azul-marinho para alunos, polo vermelho para o treinador,
  camisa e colete para professores).
- Nenhuma pessoa anda sozinha: cada uma fica na atividade dela.

##### Ônibus
- Ônibus escolar amarelo com janelas, rodas, faixa preta, espelhos, braço de parada vermelho e luz de emergência.

##### Desempenho
- Cada carteira e armário ainda é um objeto separado. Com o Ajustes → Gráficos → "Agrupar objetos repetidos" ligado,
  a cena da escola média desenha cerca de 20% menos peças dentro dos prédios. O ajuste vem desligado por padrão.
- Ao ligar esse ajuste, a primeira vez trava a tela por 2 a 3 segundos (o jogo prepara os grupos).
- Os andares de cima somem quando você olha de dentro do térreo (e o contrário), como nas outras construções.

##### Ainda não tem
- Aulas com movimento: alunos e professores não se levantam nem andam.
- Pessoas nas salas de informática, artes e música e nos corredores do andar de cima.
- As escolas pequena e grande ainda não foram revisadas depois dos últimos ajustes (só a média foi conferida).

#### Igreja e hospital

##### O que mudou

- **Igreja: o teto não fica mais vazio.** A nave ganhou um forro de madeira (medieval) ou de reboco
  (moderna) preso à face de baixo do telhado. Vale para igrejas geradas sozinhas e para as que aparecem em vilas e cidades.
- **Hospital de vários andares.** Pequeno com 2 andares, médio com 3 e grande com 4. Cada andar tem escada e
  elevador. Térreo com recepção, sala de espera com TV, pronto-socorro com leitos, soro e monitor, raio-X, farmácia,
  laboratório e necrotério. Andares de cima com UTI, enfermarias, quartos, posto de enfermagem, centro cirúrgico escuro
  (só o foco sobre a mesa), consultórios e administração. Telhado moderno com heliponto.
- **Gente no hospital:** recepcionista atendendo, fila e pessoas sentadas na sala de espera (vendo TV, lendo, com a mão
  na cabeça), família em pé conversando perto da porta, médicos examinando e anotando, enfermeiras no posto e nas
  enfermarias, cirurgiões e anestesista em volta da mesa, técnico de raio-X, legista, faxineiro empurrando o carrinho,
  segurança na entrada e pacientes em cadeira de rodas.
- **Pacientes deitados:** aparecem deitados nos leitos do pronto-socorro, da UTI, das enfermarias e na mesa de cirurgia,
  com o soro ao lado. Também na maca do corredor e na mesa do tomógrafo.
- **Ambulância:** a van branca fica na lateral do pronto-socorro, na entrada da ambulância (coberta). Dois paramédicos de
  uniforme laranja ficam ao lado dela, de frente para a entrada. Dá para dirigir a van.
- **Heliponto:** no telhado, com um paramédico de guarda.
- **Uniformes de saúde (modernos):** jaleco de médico (com estetoscópio no pescoço), scrub de cirurgia e de
  enfermagem, touca cirúrgica, máscara, avental de paciente, curativo na cabeça de alguns pacientes, jaqueta de
  paramédico, avental de chumbo no raio-X e óculos no laboratório.
- **Desempenho:** o hospital grande por dentro ficou mais leve que uma cidade média. A maioria das luzes de teto agora
  brilha sem ser luz de verdade: só o pronto-socorro, a UTI e a recepção têm luz de verdade. Isso deixa o jogo mais
  rápido em hospitais grandes. Os andares ainda aparecem pelo corte padrão do jogo (andar de cima e de baixo).

##### Como usar

- As pessoas do hospital são personagens (NPCs) normais e podem ser selecionadas e movidas.

##### Ainda não feito

- **Tipoia e gesso** não foram pintados.
- **Curativo e travesseiro:** no paciente deitado, o travesseiro da cabeceira do leito cobre parte da cabeça (o curativo
  pode não aparecer de todos os ângulos).
- **Ambulância e pronto-socorro:** não há regra no sistema que deite um personagem por pouca vida (PV baixo). Hoje só o
  PV zerado vira morto. Por isso os pacientes da ambulância são de cena, sem regra de PV.

### 🚗 Veículos e montarias

#### Veículos: carga visível (e o que ainda falta)

##### O que mudou

**Porta-malas e caçamba mostram o que está dentro.**
- Sedã, esportivo, hatch, SUV, van e picape: quando a tampa do porta-malas (ou a caçamba) está aberta, os itens do
  inventário do veículo aparecem em 3D, no lugar certo. Itens que vieram de objetos do tabuleiro aparecem com o
  próprio modelo; os demais aparecem como caixas, garrafas, sacos ou armas longas, com o ícone por cima.
- A carga se atualiza sozinha quando alguém guarda ou retira um item. Todos os jogadores veem a mesma coisa.
- Porta-malas vazio mostra o fundo vazio.
- Quando há muitos itens, o excedente vira uma caixa com a contagem ("pilha de N"), para o jogo não pesar.
  Na prática, o espaço de um sedã cabe poucas peças antes de virar pilha.
- Para ver a carga: abra o inventário do veículo (a tampa sobe sozinha) ou use "Abrir porta-malas" no menu do carro.
  A tampa desce quando a janela do inventário fecha.

##### Como usar
1. Clique no veículo com o botão direito e escolha "Abrir porta-malas", ou abra o inventário dele.
2. Guarde itens arrastando-os para a janela do porta-malas. Eles aparecem em cima do assoalho.
3. Para esvaziar, retire os itens pela janela. Com o porta-malas vazio, o fundo fica vazio.

##### Ainda não está pronto
- Os modelos de porta-malas são aproximados: o sedã tem pouco espaço, por causa da forma da carroceria.

---

##### Motor visível e manutenção

**O motor aparece quando o capô abre.**
- Sedã, hatch, táxi e viatura: motor de quatro cilindros em linha (viatura: V6).
- Esportivo e picape: V8. SUV e van: V6.
- Cada motor tem peças identificáveis: bloco, cabeçotes, coletor de admissão, velas, correia dentada com polias, alternador, bateria, filtro de ar, filtro de óleo, tampa e vareta de óleo, radiador, ventoinha, reservatório de arrefecimento e mangueiras.
- A cor mostra o estado: peça nova tem a cor de fábrica; peça gasta fica embaçada e enferrujada; peça quebrada fica escura e queimada. Pouco óleo ou pouco líquido de arrefecimento deixa uma mancha embaixo do motor.
- O motor só é desenhado com o capô aberto e a câmera perto, então não pesa no resto da cena.

**Inspecionar o motor.**
- No menu do veículo (botão direito), escolha "Inspecionar motor". O capô sobe e a câmera vai para uma visão orbital presa ao vão do motor.
- Um painel lista as peças por grupo (Motor, Arrefecimento, Elétrica, Rodas), com o estado em porcentagem e uma barra colorida.
- Passe o mouse sobre uma peça no motor, ou sobre a linha dela no painel: a peça é destacada.
- Esc ou o botão X sai da visão.

**As peças têm estado e afetam o carro.**
- Peças gastas ou quebradas reduzem potência, velocidade máxima e frenagem; pneus e amortecedores ruins tiram aderência.
- Radiador ruim, pouco líquido de arrefecimento ou pouco óleo fazem o motor esquentar; com o motor quente a potência cai até esfriar.
- Bateria fraca: o motor não pega.
- Cada viagem gasta um pouco as peças (óleo, pneus, freios, filtros). O consumo de combustível também depende do estado do motor.

**Para o mestre.**
- No painel do motor, o mestre pode trocar, apertar, limpar, completar o óleo ou reparar cada peça, e ajustar quanto as peças afetam o carro (efeito das peças, superaquecimento, falha de partida, consumo).
- Jogadoras podem inspecionar o motor de um veículo que está perto de um dos seus tokens, mas só o mestre mexe nas peças por enquanto. A manutenção com minigame (rolagem de dados por perícia) ainda não está pronta.

**Ainda não está pronto.**
- Caminhões, motos, aviões e barcos ainda não têm capô: o motor deles não tem visão própria.
- Minigames de manutenção e mecânicos tradicionais e cyberpunk: ainda não feitos.
- Não há ainda uma tela de ajustes globais do mestre para as peças: os ajustes são por veículo, no painel do motor.

##### Faróis e desempenho do primeiro carro (ajuste)
- Os faróis dos carros agora usam 2 luzes fixas compartilhadas, dadas aos dois carros ligados mais perto da câmera. Os outros carros ligados mostram a lâmpada acesa e revelam a névoa, mas não iluminam o cenário.
- Modelos de carro são preparados logo que a cena carrega, então o primeiro carro que você coloca na mesa tem muito menos travada. Ainda pode haver uma pequena pausa de 2 a 4 tipos de pintura do corpo.
- O motorista cabe na cabine: a folga sob o teto é de cerca de 2 cm com a cabeça.

---

##### Manutenção, mecânicos e garagens

**Você mexe no motor com minigames.** Abra o motor do carro (menu do veículo → "Inspecionar motor") e, com um dos seus tokens a até 2,5 m do carro, clique em uma peça:
- 🎮 abre um minigame curto (5 a 12 s) na tela: arraste a chave até os parafusos e segure (reparar ou trocar peça); acerte a faixa verde do medidor (trocar óleo, ajustar freio); repita a sequência de setas (recarregar bateria); clique nas sujeiras (limpar filtro).
- 🎲 faz um teste de perícia da ficha no lugar do minigame (d20 contra uma dificuldade).
- Quem ganha ou perde é o servidor: o jogo não aceita resultado que chegue rápido demais ou fora do prazo. Se o serviço der certo, o item usado (peça de reposição ou óleo) sai do inventário do token; se der errado, nada é gasto.
- A peça volta com um estado que depende da qualidade do serviço. O chat conta o que foi feito.
- Precisa de capô aberto e de nenhuma parede entre o token e o carro.

**O mestre controla.** No painel "Ajustes do mestre" do motor: desligar os minigames (a manutenção passa a ser só perícia), dificuldade (0,5 fácil a 2 difícil) e a duração da oficina (100% = tempo cheio; menos = mais rápido). O mestre também pode aplicar qualquer conserto direto, como antes.

**Diagnóstico.** O painel do motor mostra a quilometragem do carro, os códigos de falha em linguagem simples e a previsão de troca da peça que mais desgasta (km até 35%).

**Mecânicos.** Um mecânico (NPC de camisa azul, calça cargo e boné) fica nas oficinas. Com o carro a até 6 m dele e o seu token a até 3 m, o painel do motor lista os serviços e o preço. O preço sai da ficha do personagem (se a ficha tiver dinheiro) e o carro fica na oficina por um tempo; depois o serviço fica pronto sozinho.

**Oficinas.** Em 🏠 aparecem duas novidades:
- **Oficina mecânica**: porta de garagem, elevador de carro, armários de ferramenta, caixas empilhadas e dois mecânicos.
- **Garagem cyberpunk**: mecânicos de visual cyberpunk, holograma de diagnóstico, neon e céu noturno.

**Ainda não está pronto.**
- A oficina ainda não mostra um carro em reparo dentro do galpão (o elevador fica vazio).
- As oficinas ainda não aparecem como lotes nas cidades geradas (só em 🏠).
- Peças de reposição ainda não são vendidas em lojas: entram pelo mestre (inventário) ou vêm no conserto pago.
- A perícia usa o primeiro valor da ficha com nome de mecânica, consertos, tecnologia ou ofício (o nome muda de sistema para sistema; não há tabela por sistema ainda).
- Os cenários com minigame não têm sons próprios.

#### 🐎 Montarias com corpo de verdade
Todas as montarias (cavalo, mula, camelo, lobo gigante, urso de guerra, elefante e o elefante psíquico de guerra) foram
remodeladas sem pesar mais no jogo:
- **Corpo inteiro numa peça só**: garupa, dorso, cernelha e pescoço formam uma silhueta contínua, com barriga, peito,
  ombros e ancas marcados (antes o corpo era um tubo redondo e o pescoço uma peça grudada). O alto das pernas não sai mais
  do corpo como uma "placa" — a pele do ombro e da coxa acompanha a perna ao andar e galopar.
- **Pernas** com joelho, jarrete e boleto no lugar e mais juntas, **cascos** inclinados, **cauda** de crina com volume e
  **crina** que encosta no pescoço.
- **Andar, trotar e galopar** mais naturais: a perna dobra ao sair do chão e estica antes de pousar (antes a perna de trás
  "abria" ao levantar).
- **Arreios assentados**: manta, sela, abas, barrigueira e a capa do cavalo e do urso de guerra seguem o corpo (antes eram
  cilindros e a manta parecia um tambor). Carruagens e carroças ganharam a coalheira ajustada ao pescoço novo.
- **Elefante**: o corpo agora tem volume (antes as pernas eram placas largas e a orelha um disco chato — de lado parecia
  "só um círculo"); orelhas com espessura e formato, tromba lisa, presas curvas e lisas, manta e liteira assentadas. O condutor vai **no
  pescoço** e os outros lugares ficam dentro da liteira.
- **Camelo** com a corcova de verdade e a sela em cima dela; **lobo** com peito fundo e cabeça maior; **urso** com a
  corcova do ombro — e quem monta o urso não flutua mais acima das costas.
- **Elefante psíquico de guerra**: pernas de coluna, manto de pelo comprido com franja, corcova e presas em espiral; laser pelos olhos,
  levitação e plataforma de guerra continuam iguais.
- **Cavaleiro**: de lado e na diagonal, as pernas de quem está montado aparecem sobre o flanco do animal (antes sumiam
  dentro do cavalo).

Desempenho: o mesmo número de desenhos e materiais por montaria; de perto, entre −4% e +28% de triângulos (a maioria até
+11%), e a versão vista de longe ficou mais leve.

### ⚔️ Guerra futurista genérica

#### Guerra futurista: personagens e campo de guerra

**O que mudou**
- **Personagens de guerra genérica.** Novo visual de soldado, sargento, atirador, pesado, médica de campo, oficial e inimigo bestial. Peças: armadura de placas, colete de campo, ombreiras grandes, capacete com viseira (com faixa de posto no oficial), mochila de energia com células de luz e capa. Tudo original, sem nomes, símbolos ou facções registrados.
- **Armas novas.** Fuzil de plasma, espada de energia e lança-granadas. Usam as poses de mira e de ataque que já existem.
- **Campo de guerra (tipo de mapa).** Aparece no gerador como "Campo de guerra", em três tamanhos (pequeno, médio, grande). Tem crateras, duas trincheiras com muretas de concreto, barricadas, cavalos de frisa, torres de vigia, tendas de comando e enfermaria, veículos parados, fogueiras com fumaça e tropas em guarda. Os inimigos bestiais estão do lado sul.

**Como usar**
- Gerador de mapas: escolha "Campo de guerra" e o tamanho.
- Criador de personagem: o sorteio aleatório aceita a época "Guerra futurista". Os conjuntos de guerra estão na lista de roupas.

**Tanque de guerra (Guerra 3)**
- Catálogo: `veh:war-tank` ("Tanque de guerra"). Dirige como carro (2 assentos: motorista e artilheiro), casco e torre em 2 malhas (624 triângulos). A torre gira só de forma cosmética (parada, varre devagar; em marcha, alinha com o casco).

**Armas de guerra (Guerra 3)**
- Fuzil de plasma, espada de energia e lança-granadas estão no arsenal de combate. Dano, munição e animação conferidos em `v7z_war_weapons`.
- Lança-granadas: tinha dano zero porque não havia entrada em `ORDNANCE`; agora explode ao bater (raio 4,5 m, dano 36 no centro, cai com a distância).
- O Glory Kill reconhece as três: fuzil de plasma e lança-granadas como "arma longa", espada de energia como "espada".

**Limitações**
- Os soldados ficam em guarda. Não há animação de tiro em loop.
- Mecânica de tiro do fuzil de plasma: o rastro usa materiais compartilhados por cor (antes criava 2 materiais por tiro).
- Pico de compilação de shaders em cenas novas continua existindo; não é específico da guerra.

### 🧊 Modelo 3D pronto (GLB) para personagens

#### Modelo 3D pronto (GLB) para personagens

Além do personagem procedural (o padrão, que continua igual), o mestre pode usar um **modelo 3D pronto** de
um arquivo `.glb`. O modelo aparece no token, anda, gira para a direção do movimento,
pode ser selecionado e arrastado como qualquer outro token, projeta sombra e chega a todos os jogadores.

##### Como usar

1. Abra o criador de personagens (ou o botão direito do token ➜ **Trocar por modelo 3D**, ou do chão ➜
   **Novo personagem com modelo 3D aqui**).
2. No criador, **Aparência** tem duas opções: **🧍 Procedural** (o boneco 2.5D, o padrão) e **📦 Modelo 3D pronto**.
3. Em **Modelo 3D pronto**, escolha um modelo da lista da mesa e clique em **Usar este modelo**: ele vai para o
   token escolhido, para a ficha, ou cria um token novo. Para voltar ao boneco, escolha **Procedural** e clique em
   **Aplicar**.
4. Mestre: **📦 Importar / gerenciar** abre a janela **Modelos 3D da mesa**, onde se importa um `.glb` (botão
   **📦 Importar modelo (.glb)**) e se remove modelos (🗑).
5. Ao remover um modelo, os tokens e fichas que o usavam **voltam ao boneco procedural** (para todos os jogadores).

##### Regras

- **Formatos:** `.glb` e `.vrm`. Arquivos `.gltf` com arquivos separados (texturas ou dados em outros arquivos)
  não são aceitos: o arquivo precisa estar inteiro dentro de um só `.glb`.
- **Tamanho:** até **25 MB** por arquivo. Até **10 modelos por mesa**.
- **Triângulos:** acima de **100 mil** o mestre recebe um aviso (pode pesar em PCs mais fracos). Acima de
  **300 mil** o arquivo é recusado.
- **Ajustes automáticos:** câmeras e luzes que vêm no arquivo são removidas; texturas maiores que 2048 px são
  reduzidas para 2048 px; o modelo é centralizado e apoiado no chão; a altura do token é a estatura do modelo
  (se as unidades forem estranhas, o token usa 1,75 m).
- **Animações:** os clipes são ligados aos estados do token pelo nome (sem diferenciar maiúsculas):
  - **morte**: ao morrer, o token toca esse clipe e deita;
  - **parado**, **andar**, **correr**,
    **atacar**, **sentar**, e os demais estados da lista de animações do token (agachar, pular,
    falar, lançar etc.); um clipe serve a um estado só, e "Position" não vira "sentar", nem "Death" vira "comer".
  - **Sem clipe de morte**, o token **tomba** para trás por uma rotação suave, até ficar deitado.
  - **Sem clipe de andar**, o token faz um balanço leve ao andar. **Sem clipes**, o balanço vale para tudo.
- **Jogadores:** só o mestre importa e remove. Jogadores podem usar os modelos **da própria mesa** nos próprios
  personagens: um modelo de outra mesa é recusado, mesmo que o jogador tenha o endereço do arquivo.

##### Arquivos e links

- Cada modelo é um arquivo na pasta de arquivos do servidor, com nome pelo conteúdo (hash). O link do arquivo é **público**, como o dos demais arquivos da mesa (imagens, sons, mapas): quem não tem a
  mesa não tem como descobrir o endereço, porque o nome é o hash do conteúdo. Não há link por jogador.
- Quando o mestre remove um modelo, o arquivo só é apagado do disco se **nenhuma mesa** do servidor o usa mais
  (o mesmo arquivo pode estar em outra mesa).

##### Limitações conhecidas

- Na primeira vez que um modelo aparece em cada computador, há uma pausa até os efeitos visuais dele ficarem
  prontos. A importação já pré-prepara o modelo, mas em computadores sem placa de vídeo essa pausa ainda pode ser
  de alguns segundos.
- Modelos com recursos que a conversão não preserva (materiais muito específicos) podem aparecer um pouco diferentes
  do arquivo original. Os testes foram feitos com modelos de teste gerados pelo projeto, não com modelos de terceiros.
- Não há teste com VRM real nem com modelo de terceiros. Os testes de animação usam os GLBs de teste (`figure.glb`,
  `figure_noclip.glb`).

## 🆕 Versão 8 — o que mudou

Os pedidos da V8 (arquivo "CLAUDE V5 - UPDATE.txt"): um "Adendo visual" e oito fases — bugs de UI/permissões/áudio, mecânicas de RPG, motor visual, personagens 2D, reformas medievais, cidade moderna, Japão e mundo-fortaleza de guerra. Em cada seção, o que o mestre e os jogadores veem, como usar e o que ainda tem limitação. Situação item a item e números medidos em [`tools/qa/v8/status.md`](tools/qa/v8/status.md); relatórios curtos por pacote em `tools/qa/v8/readme_*.md`; testes automáticos em `tools/qa/tests/x5_*`.

Regras que valem para toda a V8: **mapas e fichas salvos antes da V8 continuam abrindo** (os geradores antigos ficam disponíveis por trás de interruptores de teste, veja "Para desenvolvedores"); a mesma semente continua gerando o mesmo mapa; os efeitos novos foram medidos para não compilar programas de shader novos ao trocar a qualidade ou ligar/desligar opções.

### 🧰 Para desenvolvedores (resumo da V8)

Módulos e contratos novos (cada um é explicado na fase onde aparece):

| Módulo / API | Para que serve |
|---|---|
| `engine/combatRules.js` + `app.rangeGate` | Distância e alcance antes de rolar dados (`distanceTo`, `rangeGate`, `reachFromText`, `rangeOfLine`); servidor: `combat.spend` (1 ação + 1 bônus por turno), `scenes.isDown` (Caído). |
| `engine/keys.js` → `DEFAULT_BINDS` | Tabela única de atalhos (antes/depois em `tools/qa/v8/binds.md`); `validate`/`rebind` recusam duplicados, teclas fixas e atalhos do navegador. |
| `engine/vistaRing.js`, `engine/floraRing.js`, `build/floraArchetypes.js` | Anel de horizonte (1 draw call) e anel instanciado de flora (13 desenhos), material único `vtt-flora-1` (`uTramplePositions[16]`). |
| `environment.vista`, `environment.sunKelvin`, `environment.bloomStrength`, `environment.cloudCover/skyColor` | Chaves de cena novas: horizonte, cor do sol em Kelvin, força do bloom por cena, nuvens e cor do céu. |
| `scene.grid.baseOpacity` (+ `mods/smartGrid.js`) | Opacidade-base da grade por cena (0 = só aparece em construção/combate/foco). Contrato `app.smartGrid` com `uGridFocus/uGridBase`. |
| `engine/buildingDirt.js` | Faixa de sujeira de 0,4 m na base de todas as paredes (malha global; vale para mapas antigos). Por parede: `dirt: false`. |
| `engine/fakeInterior.js` | Interior falso atrás das janelas (1 material, atlas em cache, parte acesa à noite). Por prédio: `plan.fakeInterior = false`. |
| `build/rooftops.js` + `build/rooftopKit.js` | Equipamento de teto (platibanda, HVAC, caixa d'água, mastro, claraboia, casa de máquinas, exaustor). Por prédio: `plan.rooftop = false`. |
| `build/glowKit.js` | Emissivos/letreiros padronizados (brilho sem luz real). |
| `build/streetFurniture.js` (`urbanize`), `build/curbs.js` + `mods/curbs.js` | Mobiliário de rua e meio-fio da cidade moderna. |
| `engine/levels.js` → `stairPath(e)` | Caminho de subida de escada; entidades `stairs` helicoidais da torre redonda (`build/roundTower.js`). |
| `build/villageHouses.js` (`buildVillageHouse`), `build/medievalVillage.js` | Casas A/B/C e gerador da vila medieval; reutilizável pela cidade. |
| `build/cityKit.js`, `medievalCity.js`, `cityAssets.js`, `cityBuildings.js`, `cityPort.js` | Cidade medieval monumental (níveis, muralha, porto, catedral). |
| `characters/framing.js`, `characters/paint/centaur.js` | Enquadramento automático por receita/animação e corpo de cavalo do centauro. |
| `engine/ivy.js` + `mods/ivy.js`, `mods/floraFx.js`, `mods/layers.js`, `mods/corpse.js`, `mods/puzzleBuilder.js` (+ servidor `server/mods/puzzleBuilder.js`, `server/mods/buoy.js`) | Hera, pólen/sementes, camadas do mestre, menu de cadáver, construtor de puzzles, flutuação de objetos. |
| `build/horrorPsycho.js` + `horrorProps2.js` + `mods/horrorPsycho.js`, `build/horrorVillageV8.js` + `horrorProps3.js` (`pack:h3-*`), `build/ghostCity.js`, `mods/horrorV8.js` | Formato `psycho` do tipo `horror` (hospital, porão alagado), vila assombrada nova, Pripyat (`horror-city`; formato `silent` = cidade antiga). `mods/horrorV8.js` importa os 3 geradores e faz as janelas apagarem/acenderem por distância (14/20 m, sem trocar de shader). `villageHouses` ganhou a opção aditiva `decay` (casas podres). `city.js` ganhou 4 linhas de gancho (`o.floorBag`, `blood: !o.pripyat`, export `cityLib`). |
| Interruptores de teste `globalThis.__legacyVillage`, `__legacyMedCity`, `__legacyTavern`, `__legacyJpFeudal`, `__legacyHorrorVillage`, `__ppOff` | Devolvem o gerador/visual anterior para comparação A/B (sem recarregar a página). |

Notas de compatibilidade: `generatorDialog.js` zera `sunKelvin`/`skyColor`/`grid.baseOpacity` ao gerar um mapa na cena atual (para a luz de um mapa não vazar para o próximo). Testes antigos que disparam `KeyboardEvent` só com `key` (sem `code`) precisam mandar `code`; `v6a_grass` depende de blocos por malha que a flora nova não tem; `v8w2_C_towers` e `w4_torres_subida` assumem chão a 10 m (a cidadela da cidade medieval agora fica a 24 m — use as cópias `x5_d3b_towers*.mjs`).

### 🎨 Adendo visual

O adendo reúne correções cirúrgicas e o overhaul de vegetação. Cada item foi feito dentro de uma fase; o mapa abaixo diz onde ler:

- **Presets de rosto sem "cabeça de cone/batata"** e **olho no perfil esquerdo** → Fase 4 (rostos e corpo).
- **Glúteos arredondados** de perfil e ¾ → Fase 4.
- **Anel de seleção sob os tokens** mais fino e discreto, com sombra de contato → Fase 1 (tokens).
- **Árvores e terreno do Japão feudal** (sem cones empilhados, sem meia-esfera verde nem fosso branco) → Fases 3 e 7.
- **Grama, flores e vegetação em 4 camadas** (estilo Ghost of Tsushima / The Witcher 3) → Fase 3.
- **Bloom do cyberpunk e janelas 70/30** → Fase 7.
- **Fim dos quarteirões vazios** (cidade moderna e vila medieval, grade branca da vila) → Fases 5 e 6.

### 🔧 Fase 1 — Bugs de UI, permissões, câmera, controles e áudio

#### 🧍 Token: anel e sombra

O anel amarelo sob o token ficou fino (2,5 cm) e quase transparente: 22% parado, 55% com o mouse em cima, 85% selecionado. Sob os pés fica uma sombra de contato suave (gradiente radial).

#### 📜 Fichas, permissões e economia

- **Fichas legíveis:** o fundo padrão ficou ardósia escura com texto claro e rótulos dourados (contraste de pelo menos 4,5:1, conferido em 5 sistemas × 6 paletas). Antes, texto escuro sobre fundo escuro em vários sistemas.
- **Cores da ficha (🎨):** o botão 🎨 na ficha e em ⚙️ Ajustes abre 9 cores editáveis, 5 presets, "Restaurar" e um aviso quando o contraste fica baixo. Fica salvo no navegador.
- **Trava por ficha (🔒):** o mestre trava uma ficha para o dono não editar. As **condições** só quem muda é o mestre (ou as regras e habilidades): o jogador não consegue se colocar uma condição à mão; o tique de rodada do dono vale só em combate ativo.
- **Tokens:** o mestre ganha o filtro "Todos os Tokens da Campanha"; o jogador, a aba **🧍 Meus tokens**. O menu de criar token é só do mestre (o servidor recusa token novo de jogador, exceto o da própria ficha, 1 por cena). Jogador só põe a câmera "seguir" num token que controla.
- **Dinheiro e itens:** a aba Equipamento mostra preço só ao mestre; vender a um NPC (`npc.sell`) cai numa **fila de aprovação** do mestre; dar um item a outro jogador vira **oferta com aceite** (jogador offline recusa); há uma carteira só — a ficha e o token mostram o mesmo saldo.

#### 🖱️ Menu, sidebar e camadas

- Os grupos do menu **só abrem por clique** (não mais ao passar o mouse); **Esc** fecha o menu de qualquer lugar.
- Abrir/fechar a sidebar muitas vezes seguidas não gera mais uma rajada de redimensionamentos (1 resize em vez de 34–40) e a posição é lembrada.
- **Camadas do mestre:** seletor na barra de cima — **Jogo** (padrão: zonas de áudio e de efeito ocultas e sem clique), **Áudio** (só reverb/sinal/som) ou **Cenário** (tudo menos as zonas de áudio). Fica salvo no navegador.
- Mouse/teclado "grudados" (soltar a aba, mudar de cena, entrar/sair de veículo) são resetados sozinhos.
- Sentado e arrastado: levanta antes de mover (a cadeira fica livre). Laser do elefante psíquico: não fica mais preso depois de trocar de aba.

#### ⌨️ Atalhos sem conflito

Os atalhos viraram **uma tabela só** (⚙️ Ajustes → Atalhos). Resumo do padrão novo — a tabela da seção **⌨️ Controles**, lá no começo deste arquivo, já mostra o essencial:

- Câmeras `1` tática, `2` isométrica, `3` 3ª pessoa, `4` livre (não disparam mais a habilidade de mesmo número). Girar a câmera tática/iso: `Ctrl+←` `Ctrl+→`.
- **Habilidades de classe:** `Q E Z X C V` (1 a 6). 7 a 9 ficam sem tecla (você escolhe).
- `F` interage e entra/sai de veículo; `Espaço` pula; `Ctrl` agacha; `Ctrl+Espaço` (ou `Ctrl` no ar) dá o **flip**; `R` ataca com o animal.
- **Modo ação:** `5` liga, `Tab` saca/guarda, `6` recarrega, `7` estilo, `8` detona. **Veículo:** setas `9` `0`, alerta `-`, motor `=`, caçamba `\`.
- Ferramentas: `;` selecionar, `M` régua, `'` área, `/` ping (rótulos mostrados no layout real do seu teclado, ex.: ABNT2). Gizmo: `Insert` / `Home` / `End`.
- **Proteção:** o jogo **recusa** (com aviso, sem salvar) atalho repetido, tecla fixa da mesa e atalho reservado do navegador (Ctrl+W/T/N/R, F5, F11, F12, Alt+F4…).

#### 🔊 Áudio, microfone e boate

- **Microfone:** um único contexto de áudio, cancelamento de eco/ruído e ganho automático, "ouvir minha voz" desligado por padrão, limitador master. O painel de voz traz a dica do Windows (Som → Comunicações → "Não fazer nada") e a de fones Bluetooth.
- **Música da boate espacial:** a caixa/pista mais próxima toca a 100% perto, cai com a distância e some a 60 m. A trilha de fundo do mestre continua global (de propósito).
- **Oclusão fracionária:** sem obstáculo o som é cheio; porta ou janela aberta abafa um pouco; 1 parede abafa forte (~750 Hz, −8 dB); 2 e 3+ paredes, mais ainda. A transição é suave.

#### 🧱 Câmera, paredes e placas

- Mouse-look com pitch ±1,5 rad (cabeça até 65°, o corpo gira pelo excedente).
- **Placas internas** de lojas, hospital, shopping e supermercado ficavam a ~4,75 m (acima do teto): agora a ≤ 2,9 m (403 placas conferidas em 24 mapas). **Bancos** deixaram de ficar de frente para a parede.
- **Paredes que sumiam:** corrigida a causa real (um corte de lote deixava a parede invisível para sempre) e criada uma rede de reparo.

Limitações: o microfone não foi reproduzido em hardware real (ducking do Windows/HFP); a oclusão é 2D (piso entre andares não conta); o sintoma geral de "parede sumida" não foi reproduzido sem GPU; rampa/colina não testadas com o novo pitch.

### ⚔️ Fase 2 — Mecânicas de RPG, combate, veículos, água e interações

#### 🎯 Combate mais justo

- **Distância antes dos dados:** marcou um alvo (`T`) e ele está fora do alcance? Aparece **"Longe demais para realizar esta ação"** e **nenhum dado é rolado**, nem recurso gasto. O alcance vem do item, de textos como "alcance 9 m", "30 pés", "toque", "corpo a corpo" (1,9 m) ou da arma com o mesmo nome; se o jogo não descobre, não bloqueia.
- **Uma ação + uma bônus por turno** (combate ativo e "Restringir" ligado): atacar e habilidades de Ação gastam a ação; de Ação bônus, a bônus; arma automática = 1 ação por gatilho. A barra de turnos mostra "Ação ✓/✗ · Bônus ✓/✗". O mestre ajusta "Ataques por ação" em Combate → Regras do combate e não é limitado.
- **Modo de Ação Livre (🎲 Regras):** ligado (padrão), fora do combate cada golpe rola d20 + bônus contra a CA e só dá dano se acertar (o chat mostra "d20 (14) +5 = 19 vs CA 15 — acertou"). Desligado, jogadores **não causam dano** fora do combate.
- **Caído:** quem está Caído (e vivo) não anda, ataca nem usa itens, mas pode encerrar o turno, falar, abrir a ficha e mexer a câmera. Levanta por **"Ajudar a levantar"** de alguém a até 2 m, cura acima de zero ou pelo mestre. Não é morte (sem sangue nem "VOCÊ MORREU").
- **Fôlego (Constituição/Vigor):** correr gasta fôlego e desacelera; zerou, o personagem fica **5 s ofegante** e só caminha até recuperar. Atacar escalando gasta fôlego e solta da parede em zero. Em ⚙️ Ajustes → 🫁 Fôlego o mestre liga/desliga para personagens e monstros (monstros começam sem), e por token no menu 🫁.
- **Flip (`Ctrl` no ar ou `Ctrl+Espaço`):** teste de Acrobacia CD 12; sucesso gira no ar, falha cai e perde 2 PV.
- **Animais (`R`):** cavalo/mula/camelo dão coice atrás; lobo morde, urso dá patada, elefante e mamute usam a tromba — cada um com animação, som e dano. Valem as mesmas regras de alcance, ação por turno e Caído.
- **Conversa:** quem escuta vira a cabeça (até 70°) para quem fala.

#### ☠️ Cadáveres

- O menu de um corpo para o **jogador** só traz Revistar/Inventário, Examinar (painel só de leitura: estado, ferimentos, membros perdidos, causa provável), **Carregar**, **Arrastar** (pelos braços, mais lento) e Decapitar/Mutilar (só a até 2,5 m e se o mestre permitir). Carregar/arrastar não pede teste; a velocidade cai pela Força.
- Carro passa por cima de um cadáver como numa lombada (sem bater).

#### 🚗 Veículos e destruição

- O carro **não atravessa mais paredes** (nem a 40 m/s). Bater machuca estrutura e carro; poste, semáforo, placa e cerca **tombam de verdade** e continuam caídos ao recarregar (o mestre pode "Restaurar objeto").
- **Atropelar** arremessa a vítima com ragdoll e ela levanta sozinha; o mestre ajusta a força em ⚙️ Ajustes → 🚗 Veículos (0 a 5, padrão 1).
- **Veículo prestes a explodir:** com PV 0 pega fogo e entra em contagem (padrão 7 s, faixa "explode em N s" e bipe). Quem sai durante a contagem é desvinculado na hora; só leva dano quem está no raio no instante da explosão.
- **Subir em carros:** capô baixo, teto só sobre a cabine e porta-malas; pule para subir e quem está em cima anda junto com o veículo.
- **Caminhão de bombeiros:** mira livre do jato (use a câmera `Y`), **canhão do teto** com assento de operador, o jato derruba (tremor ~1,8 s) e molha chão, fachadas e janelas onde bate (até 16 pontos, seca em ~8 min). Veículo em chamas ou destruído não aceita ninguém. O mestre liga/desliga em ⚙️ Ajustes → 🚒.

#### 🧰 Cenário interativo

- **Baús, caixões, sarcófagos e lixeiras ocos:** a tampa abre e dá para ver o modelo 3D dos itens (pilha de N quando são muitos). **Mestre → botão direito → "Conteúdo"** (ouro, ossos, cadáver, pessoa viva, refém, vampiro, tesouros, armas, armadilha 2d6, mímico ou vazio); refém, vampiro e mímico viram token quando alguém abre. A **sacola de lixo** (6 espaços) pode ser carregada nas mãos.
- **Item largado** mostra o modelo 3D deitado no chão; itens a ≤ 40 cm viram uma pilha.
- **Arrastar item para o mapa:** chave → porta/baú (destranca e é consumida); tábuas → porta/janela (barricada no lado do personagem, 15 PV por tábua); fusível → gerador; controle remoto → ar-condicionado (não se gasta).
- **Vaso e pia quebrados** deixam cacos e um toco de cano que vaza; o jogador conserta com ferramenta (caixa de ferramentas ou chave inglesa) a até 2 m e teste de Consertar (CD 12, conferido pelo servidor). O mestre tem "🔧 Consertar (mestre)".
- **Cozinha explosiva:** cozinhar um item que não é comida gera uma explosão cômica (som, fuligem, dano opcional). Ajustes em Configurações → 🍳 Cozinha explosiva (dano 0 = só efeito).
- **Olho mágico** em portas de madeira, velhas e de metal: botão direito → "👁️ Olhar pelo olho mágico" (lente olho de peixe, olhar em volta ±35°; `Esc` ou botão direito saem). **Mestre → "👊 Bater forte"** em portas e janelas: 3 pancadas com som posicional, poeira e tremor; há versão ×3 e em loop (terror).
- **Lagos de verdade:** o mestre escava o leito (botão **"⛏ Escavar leito"** na janela da água ou botão direito na água; automático ao criar lago, pântano ou rio). Personagens nadam e mergulham até o fundo real; **madeira boia, metal afunda**; carros afundam em ~3 s e o motor morre com mais de ~1 m de água. Mapas antigos só mudam quando o mestre escava.

Limitações da fase: a ficha oculta ao jogador conta como CA 10 no Modo de Ação Livre; fusível e controle só funcionam vindos da mochila; pular/agachar não são bloqueados ao espiar pelo olho mágico; encolher um lago escavado deixa o buraco; degraus de ~8 cm no fundo; o flip não tem frames de spritesheet (boneco 3D); a mangueira só é operada do chão pelo mestre.

### 🌤️ Fase 3 — Motor visual global: céu, névoa de guerra, luz, chão e vegetação

#### ☁️ Céu e horizonte

- **Horizonte com cenário:** em volta do mapa aparecem montanhas, colinas, floresta ou uma cidade ao longe (com janelas acesas à noite), fundidos com a névoa. A escolha é automática pelo nome da cena (cidade → prédios, Japão feudal → montanhas, vila → colinas, floresta → mata; masmorras ficam sem); o mestre troca em Cenas → Céu e clima → **"Horizonte (cenário distante)"**.
- **Nuvens em 3 camadas** (cirros, cúmulos com base sombreada, fiapos) sempre em movimento.
- **Painel 🌤️ de 1 clique (mestre):** Alvorada, Dia, Golden Hour, Crepúsculo, Noite; cobertura de nuvens; cor do céu; clima (Limpo, Neblina, Chuva, Neve).
- **Luz de cinema:** o sol passa a no máximo 45° (ajustável em "Altura máxima do sol"), sombras de 1024/2048/4096 conforme a qualidade, ambiente mais azulado de dia.

#### 🌫️ Editor de névoa de guerra (mestre)

Botão **🌫️⚙** na barra de cima (ao lado do seletor Mestre / Visão do grupo) ou Cenas → Abrir editor de névoa. Estilos: **Tático clássico**, **Névoa volumétrica** (animada, borda fofa) e **Desfoque**. Sliders com número para densidade, brilho do que já foi explorado, suavidade da borda e cor (4 presets); **raio global** (vale também para visão no escuro) e alcance por token; área da cena; "Limpar explorado", "Ver como jogador" e "Restaurar padrão". O valor só é enviado aos jogadores quando você solta o slider. Limitação: a borda por parede continua dura (só o raio é suave).

#### 🔲 Grade inteligente

A grade fica quase invisível (5%) e aparece nítida perto do cursor (6 m), em torno dos tokens selecionados (4 m), em combate e durante a construção. Liga/desliga em ⚙️ Ajustes → "Grade inteligente" (padrão ligado); também vale para a grade desenhada sobre o terreno.

#### 🌱 Chão, vegetação e árvores

- **Grama, flores e plantas em 4 camadas** (rasteira, tufos, alta — susuki, trigo, junco — e sub-bosque com samambaias, arbustos e pedras), distribuídas por ruído em manchas naturais, com **16 espécies de flor em 5 arquétipos** agrupadas em faixas e tapetes de uma cor (sem "confete"). Luz com gradiente, translucidez do sol, **ondas de vento** que atravessam o campo e **pisoteio** (a grama dobra sob 16 tokens). Pólen, sementes e (no Japão) pétalas flutuam com o vento. Toda a flora cabe em ~13 desenhos e some das estradas, pisos e água. Presets de qualidade ganharam densidade e raio da grama.
- **Chão PBR:** relevo real em grama, terra, pedra e areia (sulcos, pedras salientes), sem repetição visível; bordas por altura (terra "invade" a grama em manchas); **faixa de terra de 40 cm** no pé das paredes; brotos na emenda parede/chão. Em qualidade baixa o relevo é simples, em média só perto da câmera, em alta/ultra completo com fade suave. **Meio-fio** nas cidades geradas (cyberpunk sem).
- **Hera nas paredes** (⚙️ Ajustes → "Hera nas paredes"): Automática (vilas, castelos, ruínas e Japão feudal), Sempre ligada ou Desligada nesta cena; por parede, botão direito → "Hera". Balança com o vento e nunca cobre porta ou janela.
- **Árvores orgânicas:** tronco retorcido com casca em relevo, copas assimétricas; espécies sakura, momiji (bordo) e matsu (pinheiro japonês, copa em plataformas de propósito). Fogo, frutos e corte continuam.

Limitações: a hera "automática" depende do nome da cena (gerou dentro de uma cena existente com outro nome → escolha "Sempre ligada"); a faixa de terra vale para as 48 paredes mais próximas e só no terreno pintável; o meio-fio não existe em calçadas giradas nem em cyberpunk; o flower-field e grass-patch antigos seguem no sistema antigo; a névoa continua no pós-processamento (`FogExp2` recompilaria tudo) e o filtro de sombra segue PCF por regra do projeto; em mapas grandes o chão novo custa um pouco de GPU (+5–14% na cidade).

### 🧑‍🎨 Fase 4 — Personagens 2D, centauro e guerras futuristas

#### 🙂 Rostos e corpo

- **Rostos naturais:** a deformação dos formatos (Magro, Alongado, Fina, Cansado, Maxila larga, Gordinho, Batata, Bruto…) caiu cerca de 70% e a largura da cabeça fica sempre entre 76% e 94% da altura. Orelhas e pescoço seguem a mandíbula. Sliders de largura/altura da cabeça agora vão de 0,93 a 1,07. Personagens já salvos melhoram sozinhos.
- **Olho no perfil:** olho, íris, sobrancelha e cílios corretos nos dois perfis e no ¾ (inclusive piscar, dormir e morto).
- **Glúteos** com curva contínua de perfil/¾ e **pescoço sem linha na base** em todas as 8 direções.
- **Proporção Anime/Toon:** ~5,5 cabeças; ombro mais largo no masculino, ampulheta no feminino, mãos com polegar legível, pés em perspectiva. Todos os sprites toon mudam um pouco de proporção.

#### 🐴 Centauro

Corpo de cavalo completo (peito, dorso, garupa, 4 patas com joelho/curvilhão/boleto/quartela/casco, cauda), humano cortado na cintura. **Anda em 4 tempos e galopa em 4 batidas**; a cauda balança. Teste no criador de personagem (raça Centauro) girando nas 8 direções. A crina opcional não foi feita.

#### 🖼️ Enquadramento e acabamento

- **Nada mais é cortado na borda:** cada personagem calcula o próprio quadro vendo as 8 direções e todas as animações (centauro correndo, Vanguarda de 2,4 m, armas longas). Humano comum mantém a altura e o ponto dos pés (custo zero); só os largos ou altos ganham espaço.
- **Acabamento "desenho animado":** contorno escuro (#181412), linha interna 40% mais escura, 3 tons (base, sombra fria, luz de recorte) e sombra de contato elíptica nas folhas e prévias.
- Corrigidos: retângulo claro na costeleta, faixa pálida no cotovelo dobrado, ombreiras e escudo-torre da Vanguarda.
- Limitações: criaturas de terror mantêm o quadro antigo; a 1ª vez que um personagem "especial" aparece custa 10 a 30 ms (uma vez); personagens largos usam +50% a +70% de memória por quadro (humano comum +7%); em miniatura as mãos viram forma simples; a 1ª geração de mapa de guerra com "todas" as facções levou ~6,4 s (provável compilação).

#### ⚔️ Pacote Guerras Futuristas: 5 facções

Genérico, sem direitos autorais: **Vanguarda do Bastion** (2,4 m, 5 Ordens de cor — Azul e Ouro, Carmesim e Latão, Obsidiana e Prata, Verde e Osso, Amarelo e Preto — e 5 papéis/armas), **Horda da Sucata**, **Renegados do Abismo**, **Enxame Quitinoso** e **Legião do Sepulcro** (os dois últimos como criaturas). Cada facção ganha uma estátua 3D no mapa.

- **Mapa de guerra:** gerador → tipo de guerra → **"Facções em conflito"** (escolha um conflito, "todas as cinco" ou sorteio pela semente). "Ordens clássicas" gera o mesmo mapa de antes. O céu "tarde" agora funciona na Cidade em ruínas e no Campo de guerra.
- **Personagem:** criador de personagem → aba Roupas → época Guerra → facção, Ordem e papel (aplica corpo, armadura, armas e cores de uma vez, editável peça a peça). **Monstros:** as criaturas das facções entram em "Criaturas prontas", com botões de placas dorsais e lâminas orgânicas.
- Limitações: Enxame e Sepulcro usam a base humanoide do criador (caveira escurecida), não corpos de inseto ou esqueleto; a rugosidade pedida (cobalto, ouro, quitina) é aproximada nos bonecos 2D.

### 🏰 Fase 5 — Reformas medievais

#### 🗝️ Masmorras e enigmas

- **Teto de verdade em todas as masmorras** (a antiga e as catacumbas das vilas, enigmas e a nova modular): salas de 4,5 m, corredores abobadados de 3,5 m. Ninguém foge pulando ou subindo: paredes não escaláveis e perímetro fechado.
- **Masmorra de enigmas — "🎚️ Dificuldade"** no gerador: Clássico (como antes), **Fácil** (≤ 3 enigmas, erro só volta ao começo), **Médio** (pista em pedaços escondidos + alavancas-isca) e **Difícil** (mais iscas, tempo limite, erro com armadilha, enigma bônus na entrada e condição composta E).
- Janela "🧩 Enigma" do mestre: "Só funciona depois de", "Tempo limite (s)", fragmentos da pista e o tipo **"🔀 Condição composta (E / OU)"**.
- **Novo tipo "Masmorra modular (abóbadas)":** 4 zonas encadeadas (posto de guarda, celas, interrogatório e alquimia, cripta e poço), duas portas trancadas (chaves em caixotes) e uma grade aberta por alavanca; 173 desenhos (metade da masmorra antiga).
- **🧩 Construtor de puzzles (só mestre):** ferramenta na barra (ou botão direito no chão → "Construtor de puzzles…"). Paleta com sala, porta, chave, placa, alavanca, **alçapão com dano**, gatilho, tocha, baú, parede secreta, inscrição e condição E/OU; liga **causa → efeito** com setas 3D, **▶ Testar** e **↺ Resetar**; salva **modelos reutilizáveis**. As rotas do servidor só aceitam o mestre.
- Limitações: a escada do posto de guarda é cenário (portão lacrado); o alçapão fere ao entrar, sem animação de queda; a masmorra antiga com teto desenha mais (340 → 471) mas a GPU fica igual.

#### 🍺 Taverna, torre redonda e vendinhas

- **Taverna** (gerador → Taverna, tamanho médio): prédio 14 × 18 m com base de pedra e andar em enxaimel (balanço de 0,4 m), balcão de 5 m, lareira em arco, 5 mesas comunais + 2 redondas, lustres de roda, **mezanino com escada andável e 4 quartos** (o 2 tem um baú), estalajadeiro com loja e cozinha. Só 6 luzes reais; o resto é brilho emissivo. O telhado é de duas águas a 45,5° (cumeeira 9,6 m — desvio do pedido para não passar de 12 m).
- **Torre redonda** (castelo, portões, muralha e mapa Torre): cilindro de pedra com relevo, talude e seteiras, **escada em caracol que se sobe andando** (menu Subir/Descer e duplo clique continuam), ameias e bandeira. No gerador, tipo Torre: **"Forma"** (Redonda ou Quadrada) e **"Telhado cônico"** (só na redonda). Mapas salvos mantêm as torres quadradas. Limitação: a espiral não dispara a animação de escada.
- **Vendinhas:** 17 mercadorias 3D (frutas, pão, peixe, açougue, flores, ferreiro, especiarias, brinquedos, vinho, cerâmica, joalheiro, livros, ervas, tecidos, curiosidades, curandeiro, exóticos), toldos desbotados com franjas. Nunca fica balcão vazio; japonesas e modernas não mudaram.

#### 🏘️ Vila medieval imersiva

O tipo **Vila** foi refeito: colina de 3,2 m com capela ou torre redonda, **riacho sinuoso com margens e ponte de pedra em arco**, praça 25 × 25 m com poço coberto e 3–4 barracas, estrada de 4,5 m e vielas de 2,5 m, cercas/muros/hortas/varais, periferia com campos, moinho e estábulo. **3 casas:** A camponês (6 × 8, palha e musgo), B artesão (8 × 10, enxaimel em balanço de 0,5 m, com loja) e C ferreiro (9 × 7, forja acesa). Luz Golden Hour (sol 24°, 3200 K, céu azul-acinzentado) e **grade branca desligada** fora de construção e combate. Médio: −40% de desenhos. Limitação: hospital/escola/mercado dentro da vila ainda vêm do `city.js`.

#### 🏙️ Cidade medieval monumental

O tipo **Cidade medieval** tem agora **3 níveis**: porto (0,9 m), cidade baixa (5–7 m), cidade alta (16–24 m) e cidadela (20–28 m); avenidas de 7,2 m, ruas de 4,4 m com sarjeta e vielas de 2,2 m com placas; **muralha de 11 m** com talude, mata-cães, ameias, torres de 16 m e barbacã; praça com salão arcado, campanário, pelourinho e casas geminadas de 3–4 andares; **porto** com cais, píeres, guindastes, armazéns, barcos e ponte habitada; **catedral** em cruz latina com interior, rio escuro, varais, aves, braseiros e estandartes. Caminhada porto → cidadela sem bloqueios.

- **Dia/Noite:** no diálogo do gerador (tipo Cidade medieval) o seletor **"Luz"** escolhe *Dia (fim de tarde dourado)* ou *Noite*; "Fosso" começa em Desligado.
- Parciais: poucas mansões (0 em small); casa em obra depende da semente; adarve e grade da barbacã são só visuais; as torres de 16 m são maciças (menos as do portão e do castelo); rosácea e torres gêmeas não foram conferidas de perto em foto.

### 🏙️ Fase 6 — Cidade moderna, placas de rua e estabelecimentos

#### 🏢 Todos os prédios modernos

- **Telhado equipado** (ar-condicionado com duto, caixa d'água, antenas, claraboias, casa de máquinas, exaustor; some ao esconder o telhado), **vidro mais brilhante com recuo**, **marquises**, faixa de sujeira de 40 cm na base de toda parede (mapas antigos também) e **cômodos de verdade atrás das janelas**, com parte acesa à noite (só em prédios gerados de novo). Cyberpunk, terror e medieval ficam sem teto equipado e sem interior falso.
- **Desligar:** `plan.rooftop = false` (teto), `plan.fakeInterior = false` (janelas), `dirt: false` (sujeira da parede).

#### 🛣️ Ruas, esquinas e quarteirões

- **Faixas de pedestres** e **semáforos** acesos (só visuais; o trânsito não obedece), **placas azuis de esquina** com nomes brasileiros por semente, hidrantes ativos, lixeiras que guardam itens (algumas com sacola de lixo), bancos virados para a calçada e pontos de ônibus.
- **Pátios** viraram estacionamento com vagas pintadas, carros parados, postes e canteiros; supermercado e shopping têm estacionamento em ~60% dos casos.
- **Apartamentos de 2 a 12 andares**, com escada em todos (sem elevador). Lojas e hospital seguem 1–2 andares.
- Limitação: ao trocar de dia para noite, +7–9 programas de shader são compilados uma vez.

#### 🏥 Os 18 estabelecimentos

- **Hospital** (marquise de emergência com ambulância, heliponto, macas), **escola** (torre do relógio, pátio, bandeira; **sem nenhuma arma** em 17 083 entidades testadas), **biblioteca** neoclássica, **igreja** (contrafortes, vitrais, jardim), **mercadinho**, **supermercado** (pórtico de vidro, doca, carrinhos; placas das seções abaixo do forro), **shopping** (fachada de vidro curva, letreiro 3D, cúpula, telões, palmeiras), **açougue** e **restaurante**.
- **Novos/refeitos:** **Loja 24h** (nova: letreiro "24H", geladeiras com LED, caixa eletrônico; pelo estabelecimento 🏠 "Loja 24h" e como lote da cidade moderna, com contador próprio no diálogo), **sorveteria**, **cafeteria**, **padaria**, **pizzaria** (forno a lenha com luz pulsante), **lanchonete**, **boate** (fachada que pulsa, holofotes, globo de espelhos), **oficina** e **garagem cyberpunk**.
- **Boate:** a música sai das caixas — alta e nítida dentro, abafada do lado de fora (450 Hz, −24 dB). Liga pelo show de luzes (volume no menu do objeto).
- Limitações: biblioteca com escadaria rasa (porta no nível do piso); o chafariz do shopping não tem luz própria; estacionamento/doca do supermercado, fonte da biblioteca e jardim da igreja só aparecem nos mapas avulsos (não no lote da cidade); na boate, a queda de volume com a distância satura entre 5 e 10 m nos tamanhos pequeno e médio; a garagem cyberpunk tem um retângulo rosa não identificado perto do teto e o piso molhado é uma mancha brilhante. Mapas salvos só ganham os objetos novos ao gerar o prédio de novo.

### ⛩️ Fase 7 — Japão: feudal, onsen, Tóquio e cyberpunk

#### 🏯 Japão feudal renovado — 4 climas

- **Pagode** de 3 a 5 andares (padrão 5; campo `floors` em "Parâmetros — Pagode") com telhados curvos de telha, pilares vermelhos e torre de anéis. **Castelo** sobre base de pedra inclinada e curva (ishigaki) com escadaria, **fosso de água de verdade** com borda de pedra, **lago de carpas** orgânico com ponte arqueada e **relevo real** (acabaram as meias-esferas verdes; o morro antigo vira um montinho suave). **Jardim karesansui** de cascalho rastelado com pedras de musgo; torii vermelhos, shoji âmbar.
- No gerador, tipo "Japão feudal": **Japão feudal** (primavera, padrão), **Japão feudal (outono)** (bordos vermelhos e laranja, folhas na estrada), **Japão feudal (manhã com neblina)** (névoa fria, montanhas em camadas, raios de luz) e **Japão feudal (inverno)** (neve em telhados, torii e pinheiros, poças de gelo).
- Limitações: o lago perdeu vitória-régia e juncos; a 1ª geração do mapa novo demora ~7% a mais que a do legado.

#### ♨️ Onsen e vegetação japonesa

- **Novo mapa "Fonte termal (onsen)"** (tipo de mapa, "Formato": Japão feudal ou moderno; pequeno, médio, grande): pavilhão de cipreste com telhado curvo, recepção, estações de banho, **piscinas em terraços** de água leitosa, esmeralda ou jade, rochas vulcânicas molhadas e facetadas, **vapor denso**, bicas de bambu e shishi-odoshi, biombos, baldes, lanternas, fim de tarde. Clique numa piscina → **"Entrar na fonte termal"** (funciona em todas); "Sair da fonte" volta ao terraço. A piscina de onsen da vila feudal e do estabelecimento também ganhou rochas, vapor e bica.
- **Vegetação em todos os mapas do Japão:** bambu, touceira e **bambuzal denso** balançam ao vento; o campo de flores é feito de flores de verdade, em ondas; **cerejeiras, bordos, pinheiros, ginkgos e cedros dos mapas salvos** passam a usar o gerador orgânico (sem regerar o mapa).
- Limitações: a sombra do bambu não balança; os postes do pavilhão não têm colisão; árvores antigas com colisão em caixa passam a usar a colisão de tronco.

#### 🗼 Tóquio moderna

Mapa "Japão moderno": **Torre de Tóquio** de treliça (faixas laranja e brancas, 2 mirantes, antena com luzes piscando; fica na borda do mapa e não bloqueia o movimento), **arranha-céus espelhados** em anel ao fundo e no centro, **yokochō** (fileiras de izakayas de 3 a 5 andares, só fachada, com chōchin, letreiros verticais de kanji e fios) e **viaduto com trem de 4 carros** animado. Limitações: o yokochō não tem interior navegável; faltam placas com o nome da rua em Tóquio.

#### 🌃 Cidade cyberpunk

- **Bloom controlado:** o brilho dos neons ficou fino e perto da fonte (força 0,22, limiar 2,0 por cena), sem "estourar" a tela em branco.
- **Janelas:** ~70% escuras e refletivas, ~30% acesas (branco frio, âmbar e raros toques de ciano e magenta). A paleta mais sóbria vale para todas as cidades; o brilho novo e as janelas 70/30 só vêm em mapas gerados agora.
- **Megaestruturas brutalistas** (favelas penduradas nos andares baixos, torre corporativa, passarela, heliponto), asfalto molhado e vapor de bueiro. O reflexo real do neon no asfalto só aparece com os reflexos em tela (preset **Ultra**).
- Limitação: neons de peças antigas perderam um pouco de halo.

### 🏰 Fase 8 — Mundo-fortaleza gótico futurista

#### ⚙️ 8.1 Mundo-fortaleza gótico em guerra

Novo mapa **"Mundo-fortaleza gótico"** (gerador → grupo dos mapas de guerra; pequeno, médio e grande; o campo "Facções em conflito" também vale aqui). É uma batalha ao redor das ruínas de uma **basílica gótica de pedra escura fundida a bunkers de concreto**:

- **Basílica em ruínas:** nave com arcadas, janelas ogivais, contrafortes e arcobotantes quebrados, abside, rosácea de vitral estilhaçada, duas torres gêmeas de alturas diferentes, friso de caveiras; brechas remendadas com concreto e vergalhão. Os **vitrais** são vidro com chumbo, em tons de joia foscos, com cacos faltando e caídos no chão.
- **Linhas de combate:** duas trincheiras (a nossa e a inimiga) com estrado e parapeito de sacos de areia, trincheiras de ligação até a basílica, arame farpado (concertina), bunkers com seteiras e **passarelas de metal enferrujado com escadas de verdade**.
- **Cenário:** cavaleiros gigantes de pedra com espadões, colunas quebradas, blindados destruídos soltando fogo e fumaça, crateras fumegantes, braseiros e holofotes industriais.
- **Clima:** céu coberto de fumaça, cinzas e brasas no ar, névoa azul-fria contra o laranja dos fogos; a cena já nasce com visão global ligada.
- **Exércitos:** nascem como nos outros mapas de guerra (linha amiga na trincheira, atiradores, oficial, pesado e médico; inimigos e bestas do outro lado).

**Como usar:** ferramenta de gerar mapa → **Mundo-fortaleza gótico**. A mesma semente gera o mesmo mapa e os mapas de guerra antigos não mudaram. Comparado ao mapa de guerra comum: 0,67–0,86× os desenhos e 0,67–0,90× o tempo de quadro (médio).

Limitações: só há braseiros (sem tochas de parede); a 1ª geração numa página recém-aberta demora alguns segundos (preparo gráfico); visto de cima tem ~25% mais detalhe que o mapa de guerra comum, mas desenha menos objetos por quadro; os cavaleiros e a basílica ficam bem sombrios sob o céu nublado, aparecendo mais à luz dos braseiros e holofotes.

#### 👻 8.2 Os 3 mapas de terror

Três mapas de terror renovados, todos integrados ao **olho mágico** e às **batidas** da Fase 2: em cada um, de 1 a 3 portas fechadas escondem um monstro hostil logo atrás. Só o mestre sabe: cada porta e cada monstro marcado leva uma nota oculta ("Dica do mestre") visível só para ele. **Nada dispara sozinho**: o mestre espia pelo olho mágico e, no menu da porta, escolhe "👊 Bater forte" ou "(monstro) bate forte na porta".

##### 🏥 8.2.1 Terror psicológico (hospital abandonado)

Ferramenta de gerar mapa → **Terror** → "Formato" → **"Psicológico (enfermaria, porão inundado, espelhos)"**. Os formatos antigos (mansão, casa pequena, caminho linear) e o "Aleatório" ficam exatamente como eram; a mesma semente gera o mesmo mapa. Tamanhos pequeno (corredor em L), médio e grande (em U, com 2 curvas cegas).

- **Hospital em dois andares:** corredores estreitos (2,2 m livres, 3,5 m de pé-direito) com curvas cegas, ligando enfermaria com macas, posto de enfermagem, consultório, banheiro, depósito, sala de TV, **sala de espelhos** e uma sala dos fundos com **círculo de velas** (ritual).
- **Porão alagado:** escada reta do corredor até um porão de concreto e tijolo com água escura e parada na altura dos tornozelos (corredor em anel em volta de uma cisterna com ilha de pedra e velas, casa de máquinas, necrotério e depósito). As fichas andam dentro d'água.
- **Escuridão quase total:** fundo #05070a, neblina baixa, poeira no ar; a luz vem de lâmpadas que falham de forma errática, do luar azul-gelo entre as tábuas das janelas, das velas e da estática azulada das TVs. A lanterna do jogador mostra o cone de luz na névoa.
- **Detalhes de pavor:** papel de parede rasgado, azulejos rachados, poças lisas que refletem as luzes, arranhões, quadros tortos, espelhos antigos (um rachado, outro com um vulto pálido), cadeiras de rodas e macas enferrujadas, **tábuas soltas que rangem** sob os passos.
- Uma ficha "Paciente" assustada, um corpo no necrotério, bilhetes e prontuários espalhados e uma nota de início na enfermaria (a gaveta do criado-mudo tem uma lanterna velha e pilhas). As portas dos corredores são do tipo "velha" ou "metal", então têm olho mágico.
- Desempenho (médio): 157–513 chamadas de desenho contra 699 do formato "caminho linear".
- Limitações: o motor não tem andares abaixo do chão, então a enfermaria fica no 1º andar e o "porão" no térreo (o telhado cobre os dois); portas não ficam "entreabertas" (só fechada, aberta, trancada ou destruída — ficam fechadas ou abertas por sorteio); os espelhos não refletem o ambiente (vidro escuro com brilho e vulto desenhados); a quantidade de luzes ligadas ao mesmo tempo segue limitada pelo motor (as mais distantes apagam); a água do porão é uma só, sem correnteza.

##### 🏚️ 8.2.2 Vila assombrada

O tipo **Vila assombrada** (`horror-village`, mesmo rótulo e opções) ganhou um gerador novo.

- **Estrada de lama** (sulcos de carroça, poças que espelham a lua) que **sobe uma colina** até um **casarão sombrio de 3 andares** ou uma **igreja de madeira abandonada** (pelo contador do diálogo; sem preferência a semente decide), com **cemitério** ao lado: grades de ferro tortas, lápides musgosas, covas, árvores mortas e coveiro.
- **Casas podres** (madeira cinza-esverdeada, portas velhas, janelas tapadas com tábuas ou quebradas), **lua cheia gigante** (#b8c9e6), neblina rasteira de 1,3 m e chão molhado.
- **Janelas à distância** com brilho âmbar ou espectral que **apagam quando um personagem chega a menos de 14 m** e voltam a acender depois de 20 m.
- Árvores mortas retorcidas, espantalhos com corvos, poço lacrado com tábuas, corvos nos telhados, lanternas que balançam e **portões que rangem** (som quando a câmera está a menos de 26 m).
- **Mantém todo o conteúdo antigo:** ritual, árvore dos enforcados, vala comum, forca, catacumbas (masmorra), mausoléu e sarcófago, casas destruídas com sangue e monstros, moradores dentro das casas e as cenas em loop.
- Desempenho (rua): 473 → 152 chamadas de desenho, triângulos +29%, +20 programas de shader compilados uma vez.
- Limitações: o conteúdo legado (cenas, monstros, corpos, covas) foi escrito para chão plano e é ajustado ao relevo (catacumbas e cenas macabras ficam em platôs planos ao nível 0); o vidro tem um tom único (sem controle de rugosidade nas janelas); a batida forte é a do mod de batidas existente; no primeiro quadro, o nível de detalhe esconde o interior de casas distantes da câmera inicial.

##### ☢️ 8.2.3 Cidade fantasma (estilo Pripyat)

O tipo **Cidade fantasma** (`horror-city`) agora gera **Pripyat por padrão** ("Formato" → **"Pripyat (dia nublado) — formato automático"**). O visual antigo continua em **"Neblina / noite (antigo)"** (idêntico ao de antes, byte a byte); os outros formatos antigos viram variantes de Pripyat.

- **Avenidas vazias:** sem funcionários, corpos nem gente na rua; ficam só alguns moradores parados **dentro** das casas e os monstros.
- Blocos de 4 a 8 andares, escola, hospital, igreja e loja vazios, vidros sujos e quebrados, concreto com ferrugem escorrida, tinta descascando, asfalto rachado com mato e mudas, hera, **carros enferrujados de portas abertas**, carrinhos tombados, placas tortas e fios arrebentados.
- Uma quadra vira **parque de diversões enferrujado** (roda-gigante parada com cabine caída e carrossel inclinado), outra um **posto de gasolina abandonado**; as sobras viram terreno tomado pelo mato.
- Céu cinza-chumbo (#6e7b8b, novo preset de céu "Pripyat"), névoa cinza-esverdeada, sem energia e sem sangue. As portas de entrada de casas marcadas (madeira) aceitam olho mágico.
- Limitações: o teste de carga `v7q_horror` na cidade só passa com folga de CPU (estoura o tempo também no formato antigo); os moradores parados dentro das casas são um desvio mantido porque testes antigos os exigem.
