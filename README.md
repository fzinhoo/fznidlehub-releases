# fzN Idle Hub 6.11.5

Cliente Electron multi-jogo com até quatro contas isoladas por jogo, sessões
persistentes, credenciais protegidas e controles de desempenho.

## Correção definitiva do instalador na 6.11.5

- inicia o aplicador da atualização pelo serviço de processos do Windows, fora
  do job do Electron, para que ele continue ativo após o Hub fechar;
- aguarda por até 120 segundos a liberação do `app.asar` por processos
  auxiliares antes de fazer a substituição atômica;
- permite baixar e preparar novamente uma atualização já existente sem o erro
  `EBUSY` causado pela virtualização de arquivos ASAR do Electron;
- registra o resultado da instalação e o apresenta no Hub após reiniciar;
- preserva SHA-256, backup automático e rollback;
- versões até 6.11.4 precisam instalar a 6.11.5 manualmente uma única vez;
  as versões seguintes poderão usar “Instalar e reiniciar”.

## Ferramentas de memória na 6.11.4

- corrige `Empty Working Sets` e `Empty Standby List` no cliente protegido;
- copia `memory-tools.ps1` do `app.asar` para um arquivo temporário real e único
  antes de chamar o PowerShell;
- verifica o SHA-256 da cópia e, no fluxo elevado, lê, valida e executa os mesmos
  bytes em memória antes de solicitar a limpeza da Standby List;
- remove o arquivo temporário ao terminar ou falhar.

## Correção da instalação na 6.11.3

- corrige o falso erro “O app.asar instalado não foi encontrado” ao clicar em
  “Instalar e reiniciar”;
- usa a interface nativa de arquivos do Electron para confirmar o `app.asar`
  externo antes de iniciar a substituição transacional;
- mantém verificação SHA-256, backup automático e rollback.

## Privacidade da licença na 6.11.2

- o código bruto do computador não aparece mais na tela de licença ativa;
- a tela mostra somente se a licença está vinculada ao computador ou é transferível;
- o código e o botão de cópia continuam disponíveis apenas na tela de ativação,
  onde são necessários para gerar uma licença vinculada.

## Correção do atualizador na 6.11.1

- aceita a ausência documentada de `Response.url` no `net.fetch` do Electron 43
  usando como fallback somente o endereço HTTPS originalmente validado;
- continua rejeitando qualquer URL final explícita fora dos domínios permitidos;
- extrai somente um `app.asar` de um ZIP de formato fechado, evitando o travamento
  do extrator genérico observado no Electron 43;
- usa a leitura nativa do Electron para conferir o SHA-256 do `app.asar` externo,
  sem tratá-lo como um arquivo virtual;
- assinatura Ed25519, tamanho e SHA-256 permanecem obrigatórios, portanto um
  conteúdo redirecionado ou adulterado não pode ser instalado;
- esta versão precisa ser instalada manualmente por usuários da 6.10.0 ou da
  6.11.0; depois da migração, as próximas atualizações funcionam pelo Hub.

## Licenciamento obrigatório na 6.11.0

- nenhuma sessão de jogo é criada sem uma licença Ed25519 válida;
- a verificação ocorre no processo principal, antes dos `WebContentsView`;
- licenças podem expirar ou ser vitalícias e podem ser vinculadas ao código da máquina;
- a chave privada de licenciamento fica somente na máquina do proprietário;
- o erro HTTP 404 do atualizador agora é tratado como “nenhuma atualização publicada” quando o repositório público ainda não possui release;
- uma release existente sem manifesto ou assinatura continua sendo apresentada como erro de configuração.

Veja [LICENSING.md](./LICENSING.md) para gerar e entregar licenças.

## Distribuição protegida desde a 6.10.0

- código de produção minificado em uma cópia temporária e empacotado somente em
  `resources/app.asar`, sem alterar os fontes e sem source maps;
- fuses do Electron desativam RunAsNode, `NODE_OPTIONS` e inspeção, exigem o
  carregamento por ASAR e habilitam a integridade incorporada no Windows;
- o atualizador consulta apenas `fzinhoo/fznidlehub-releases`, verifica um
  manifesto Ed25519 e confere tamanho e SHA-256 antes e depois do download;
- nenhuma atualização é baixada ou instalada sem ação do usuário; a instalação
  cria backup, restaura-o em caso de falha e só reinicia após confirmação;
- a consulta automática ocorre 15 segundos após a interface carregar e depois
  usa um único `setTimeout` de seis horas, sem monitoramento contínuo;
- a proteção não altera timers, rede, WebSockets, renderizadores, perfis de FPS,
  jogos personalizados, Análise Pokémon ou diagnóstico sob demanda.

## Orientação de sincronização na 6.9.3

- a aba **Capturas** informa de forma destacada que o Log de Capturas nativo
  precisa ser aberto por alguns segundos para importar novos registros;
- depois da importação, o modal do jogo pode ser fechado: o histórico permanece
  salvo separadamente na conta;
- o funcionamento continua sob demanda, sem polling, requisições repetidas ou
  monitoramento permanente dos eventos internos do jogo.

## Hotfix do Log de Capturas na 6.9.2

- corrige a leitura do formato realmente exibido pelo **Log de Capturas** do
  Poke Idle World: nome, nível, qualidade, IV, Poké Ball e horário;
- ao abrir o log nativo, as linhas visíveis são importadas automaticamente para
  a aba **Capturas** da Análise Pokémon;
- cada linha recebe uma identidade estável baseada no conteúdo, horário e
  ocorrência, impedindo duplicatas ao fechar, reabrir ou filtrar o log;
- o observer fica restrito ao modal nativo enquanto ele existe; não observa o
  documento inteiro e não cria polling permanente.

## Correções da Análise Pokémon na 6.9.1

- o log consulta diretamente o histórico oficial da conta ao abrir a aba
  **Capturas**, ao usar **Sincronizar** ou ao abrir o log nativo do jogo;
- registros já importados usam o identificador oficial ou uma chave estável de
  conteúdo e horário, impedindo duplicatas quando o log do jogo é reaberto;
- capturas detectadas provisoriamente no DOM são conciliadas com o registro
  oficial, preservando o limite de 500 itens por conta;
- o mercado agora é reconhecido tanto em **Cards** quanto em **Linhas**;
- no modo Linhas, o leitor usa também os atributos existentes abaixo da dobra
  do painel lateral, sem mover a barra de rolagem do usuário;
- a sincronização é sob demanda: não intercepta `fetch`, WebSocket, XHR ou
  timers e não cria polling permanente.

## Análise Pokémon da 6.9.0

- nova aba **Capturas**, com total, contagem de shinies, busca por nome e
  filtros para Fraco, Comum, Incomum, Rara, Épica, Lendária, Mítica, Antiga e
  Divina;
- o histórico guarda até 500 capturas separadamente em cada sessão/conta e pode
  ser limpo pelo próprio painel;
- a captura é lida somente nos contêineres de chat, notificações ou log já
  existentes; não há observer global no documento nem polling contínuo;
- o analisador de IV agora escolhe o tooltip visível mais recente e reconhece
  cards do mercado em português ou inglês;
- dados da PokéAPI são mantidos em um cache limitado a 96 espécies para evitar
  requisições repetidas ao alternar entre Pokémon;
- nenhuma rotina modifica timers, rede, batalha ou a caça 24H do jogo.

## Medição visível e adaptador Baiak da 6.8.2

- o botão **Medir CPU** fica disponível enquanto o jogo está aberto e mantém a
  view nativa visível durante toda a amostra de cinco segundos;
- o resultado é guardado e aparece na aba Desempenho, identificando contas
  visíveis, contas em segundo plano, GPU e processo principal;
- o Baiak usa `content-visibility: auto` somente em cards, painéis e seções de
  análise, permitindo ao Chromium ignorar pintura fora da área visível;
- o adaptador não limita FPS, não remove painéis e não altera JavaScript,
  timers, WebSocket, requisições ou a caça 24H.

## Diagnóstico e economia visual da 6.8.1

- diagnóstico de cinco segundos, iniciado manualmente, relaciona cada processo
  renderizador ao jogo e à conta correspondente;
- nenhuma medição por conta permanece rodando depois que o diagnóstico termina;
- o perfil Seguro usa a política nativa do Electron para impedir novas
  animações de GIF/APNG;
- vídeos decorativos em autoplay, mudos ou loop são pausados no perfil Seguro e
  retomados quando o perfil é removido;
- timers, `setTimeout`, `setInterval`, `fetch`, WebSocket e o ciclo de vida das
  páginas continuam intocados para proteger as caçadas 24H.

## Jogos personalizados da 6.8.0

- o usuário pode adicionar um jogo diretamente no catálogo usando nome, URL e
  cor de destaque;
- cada jogo personalizado recebe quatro contas, credenciais protegidas e
  partições persistentes próprias;
- cadastrar, editar ou exibir um jogo na lateral não abre renderizadores: a
  página só começa a rodar quando o jogo é selecionado;
- o favicon é obtido automaticamente e as iniciais são usadas como fallback;
- URLs precisam usar HTTPS público, sem credenciais no endereço, e não podem
  duplicar o domínio de um jogo já cadastrado;
- o endereço fica imutável após a criação para impedir que uma sessão existente
  seja reaproveitada acidentalmente em outro domínio;
- jogos personalizados podem ser editados e removidos, mas a remoção é bloqueada
  enquanto o jogo estiver aberto ou com o modo 24H ativo;
- o limitador experimental de FPS começa indisponível nesses jogos; os perfis
  Normal e Seguro continuam disponíveis sem alterar timers ou rede.

## Hotfix OAuth da 6.7.3

- mantém na janela de autenticação os redirecionamentos HTTPS entre os
  subdomínios oficiais de `idleworld.online`;
- impede que uma etapa intermediária do login seja enviada ao navegador externo;
- rejeita domínios parecidos ou sufixos falsos, como
  `idleworld.online.evil.example`;
- preserva o isolamento por conta introduzido na 6.7.2.

## Login Google do PokeIdle na 6.7.2

- corrige a tela branca depois de selecionar uma conta Google;
- a autenticação abre em uma janela segura vinculada à sessão da conta ativa;
- o retorno do Google volta para a mesma partição isolada do PokeIdle;
- cada uma das quatro contas mantém cookies e login separados;
- somente `accounts.google.com` e o domínio oficial do PokeIdle participam do
  fluxo; outros links continuam abrindo no navegador padrão;
- a janela de autenticação é fechada após o retorno e somente a conta
  correspondente é atualizada;
- timers, rede, caçadas 24H e perfis de desempenho permanecem inalterados.

## Correção do catálogo na 6.7.1

- o catálogo agora abre dentro da própria barra lateral e não fica atrás do jogo;
- a lista lateral exibe somente os jogos marcados pelo usuário;
- novas instalações começam apenas com PokeIdle visível;
- ao migrar da 6.7.0, permanecem visíveis o jogo atual e os jogos marcados 24H;
- ocultar um jogo da lateral não fecha renderizadores, não muda `keepAlive` e não
  interrompe caçadas 24H;
- o antigo botão de adição foi substituído por um gerenciador completo da lista.

## Catálogo de jogos da 6.7.0

- adiciona Dragonball Idle (`dragonballidle.online`);
- adiciona PokeHunt (`pkhunt.online`);
- novo seletor persistente para escolher quais jogos aparecem na barra lateral;
- selecionar um jogo no catálogo não abre nem cria renderizadores;
- catálogo, barra lateral e menu da bandeja usam ordem alfabética;
- ícones locais para Dragonball Idle, PokeHunt e PokeDream;
- jogos novos começam no perfil Seguro e sem execução em segundo plano;
- todas as correções de CPU e a proteção 24H da 6.6.4 foram preservadas.

## Performance preservada da 6.6.4

- corrige a regressão de CPU observada na 6.6.3;
- a Engine de meta de CPU agora é opcional e inicia desativada;
- configurações automáticas gravadas pela 6.6.3 são migradas para desativado;
- contas invisíveis no perfil Seguro deixam de pintar a página, mas preservam
  layout, JavaScript, timers, RAF, WebSocket e requisições;
- a Engine automática, quando ativada, limita somente contas invisíveis;
- trocas de perfil são serializadas para impedir injeções visuais obsoletas;
- permanece o limitador compartilhado sem starvation e a Análise Pokémon sob
  demanda introduzidos na 6.6.3.

## Performance

O Hub usa um scheduler único baseado em `setTimeout`. O painel recebe métricas a
cada cinco segundos somente na tela de desempenho. Somente quando o usuário
ativa a meta de CPU uma amostra global é feita a cada dez segundos. O
diagnóstico detalhado roda apenas por cinco segundos quando solicitado. Layouts
e perfis idênticos não são reinjetados.

Detalhes e recomendações estão em [PERFORMANCE.md](./PERFORMANCE.md).

## Credenciais e sessões

Cada combinação de jogo e conta usa uma partição persistente própria. As
credenciais são gravadas separadamente com `safeStorage`; sem criptografia do
sistema, o Hub se recusa a salvá-las. Depois do primeiro salvamento, usuário e
senha aparecem apenas como valores protegidos e podem ser mantidos deixando os
campos vazios.

## Contas

- renomeação inline pelo ícone de lápis (`Enter` salva e `Esc` cancela);
- zoom individual de 50% a 200%;
- áudio e visual leve por conta;
- modos Foco e Grade;
- opção de manter um jogo ativo ao alternar para outro.

## Catálogo

O botão de menu ao lado de **Jogos** substitui temporariamente a lista lateral
pelo catálogo completo. Marcar ou desmarcar apenas altera a barra lateral; uma
sessão só é criada quando o jogo é aberto ou quando **Manter jogo em segundo
plano** já estiver habilitado. O jogo atualmente aberto permanece visível até o
usuário trocar para outro. O botão **Adicionar jogo** abre o formulário dentro
da própria lateral, portanto ele nunca fica atrás da camada nativa do jogo.

## Desenvolvimento

```bash
npm install
npm run check
npm start
```

Para criar o pacote portátil do Windows:

```bash
npm run package:win
```

O build exige uma chave privada Ed25519 fora do repositório. Na primeira
máquina de publicação, execute `npm run keys:generate` e faça backup offline
criptografado de `%USERPROFILE%\.fzn-idle-hub\signing\update-private.pem`.
Nunca copie essa chave para o projeto. A saída permitida fica em `dist/release`.

O licenciamento usa outro par Ed25519. Execute `npm run license:keys` somente na
preparação inicial, faça backup offline de
`%USERPROFILE%\.fzn-idle-hub\licensing\license-private.pem` e use
`GERAR-LICENCA.bat` ou `npm run license:generate`. Nunca publique o gerador nem a
chave privada no repositório de releases.

`npm run release:verify` valida localmente a assinatura e os artefatos sem
publicar. `npm run release:publish` cria somente um release draft no repositório
público e deve ser executado apenas após o teste manual das caçadas 24H.
