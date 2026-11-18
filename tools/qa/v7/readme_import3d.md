# Modelo 3D pronto (GLB) para personagens

Além do personagem procedural (o padrão, que continua igual), o mestre pode usar um **modelo 3D pronto** de
um arquivo `.glb` (ou `.vrm`, que é um GLB). O modelo aparece no token, anda, gira para a direção do movimento,
pode ser selecionado e arrastado como qualquer outro token, projeta sombra e chega a todos os jogadores.

## Como usar

1. Abra o criador de personagens (ou o botão direito do token ➜ **Trocar por modelo 3D**, ou do chão ➜
   **Novo personagem com modelo 3D aqui**).
2. No criador, **Aparência** tem duas opções: **🧍 Procedural** (o boneco 2.5D, o padrão) e **📦 Modelo 3D pronto**.
3. Em **Modelo 3D pronto**, escolha um modelo da lista da mesa e clique em **Usar este modelo**: ele vai para o
   token escolhido, para a ficha, ou cria um token novo. Para voltar ao boneco, escolha **Procedural** e clique em
   **Aplicar**.
4. Mestre: **📦 Importar / gerenciar** abre a janela **Modelos 3D da mesa**, onde se importa um `.glb` (botão
   **📦 Importar modelo (.glb)**) e se remove modelos (🗑).
5. Ao remover um modelo, os tokens e fichas que o usavam **voltam ao boneco procedural** (para todos os jogadores).

## Regras

- **Formatos:** `.glb` e `.vrm`. Arquivos `.gltf` com arquivos separados (texturas ou dados em outros arquivos)
  não são aceitos: o arquivo precisa estar inteiro dentro de um só `.glb`.
- **Tamanho:** até **25 MB** por arquivo. Até **10 modelos por mesa**.
- **Triângulos:** acima de **100 mil** o mestre recebe um aviso (pode pesar em PCs mais fracos). Acima de
  **300 mil** o arquivo é recusado.
- **Ajustes automáticos:** câmeras e luzes que vêm no arquivo são removidas; texturas maiores que 2048 px são
  reduzidas para 2048 px; o modelo é centralizado e apoiado no chão; a altura do token é a estatura do modelo
  (se as unidades forem estranhas, o token usa 1,75 m).
- **Animações:** os clipes são ligados aos estados do token pelo nome (sem diferenciar maiúsculas):
  - **morte** (`Death`, `Die`, `Dead`, ou morrer/morto): ao morrer, o token toca esse clipe e deita;
  - **parado** (`Idle`, ou o primeiro clipe que não seja de morte), **andar** (`Walk`, andar), **correr** (`Run`),
    **atacar** (`Attack`), **sentar** (`Sit`), e os demais estados da lista de animações do token (agachar, pular,
    falar, lançar etc.); um clipe serve a um estado só, e "Position" não vira "sentar", nem "Death" vira "comer".
  - **Sem clipe de morte**, o token **tomba** para trás por uma rotação suave, até ficar deitado.
  - **Sem clipe de andar**, o token faz um balanço leve ao andar. **Sem clipes**, o balanço vale para tudo.
- **Jogadores:** só o mestre importa e remove. Jogadores podem usar os modelos **da própria mesa** nos próprios
  personagens: um modelo de outra mesa é recusado, mesmo que o jogador tenha o endereço do arquivo.

## Arquivos e links

- Cada modelo é um arquivo na pasta de arquivos do servidor, com nome pelo conteúdo (hash). O link do arquivo
  (`/assets/<hash>.glb`) é **público**, como o dos demais arquivos da mesa (imagens, sons, mapas): quem não tem a
  mesa não tem como descobrir o endereço, porque o nome é o hash do conteúdo. Não há link por jogador.
- Quando o mestre remove um modelo, o arquivo só é apagado do disco se **nenhuma mesa** do servidor o usa mais
  (o mesmo arquivo pode estar em outra mesa).

## Limitações conhecidas

- Na primeira vez que um modelo aparece em cada computador, há uma pausa até os efeitos visuais dele ficarem
  prontos. A importação já pré-prepara o modelo, mas em computadores sem placa de vídeo essa pausa ainda pode ser
  de alguns segundos.
- Modelos com recursos que a conversão não preserva (materiais muito específicos) podem aparecer um pouco diferentes
  do arquivo original. Os testes foram feitos com modelos de teste gerados pelo projeto, não com modelos de terceiros.
- Não há teste com VRM real nem com modelo de terceiros. Os testes de animação usam os GLBs de teste (`figure.glb`,
  `figure_noclip.glb`).
