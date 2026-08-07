# Arquitetura — fzN Idle Hub 6.10.0

## Empacotamento e atualização

O código editável permanece no repositório privado. O build cria uma árvore de
produção temporária, minifica somente o JavaScript dessa árvore e usa Electron
Packager para gerar `resources/app.asar` com integridade incorporada. RunAsNode,
`NODE_OPTIONS`, argumentos de inspeção e o fallback para `resources/app` são
desativados por fuses. A distribuição preserva separadamente as licenças do
Electron e Chromium.

`src/main/update-service.js` é independente do scheduler dos jogos. Ele baixa um
manifesto pequeno na inicialização e depois a cada seis horas, verifica sua
assinatura Ed25519 e só baixa o pacote mediante ação do usuário. O ZIP aceita
exatamente uma entrada chamada `app.asar`; tamanho e SHA-256 são conferidos no
ZIP e no arquivo interno.

No Windows, o novo ASAR é preparado na pasta de dados e um helper externo espera
o Hub encerrar. O helper valida todos os caminhos e hashes, usa substituição
atômica com backup e restaura o backup se qualquer etapa falhar. O reinício só
ocorre depois da confirmação do usuário e da instalação bem-sucedida.

## Processo principal

O processo principal gerencia `BrowserWindow`, `WebContentsView`, sessões,
credenciais, navegação, cache e políticas de desempenho. Cada jogo e conta tem
um slot próprio, mas somente as sessões habilitadas do jogo ativo ou marcadas
para execução em segundo plano mantêm um renderizador aberto.

## Renderizador do Hub

A interface recebe apenas estado necessário. Credenciais já salvas são
representadas por `hasUsername` e `hasPassword`; os valores descriptografados
nunca são enviados ao renderizador do Hub. As métricas globais são recebidas
somente quando a página Desempenho está ativa. O diagnóstico detalhado relaciona
PIDs a jogos por cinco segundos e é executado apenas por solicitação do usuário.
Quando iniciado na tela de contas, a navegação permanece inalterada e a view do
jogo continua visível durante a amostra; o resultado fica retido somente na
memória do renderizador do Hub.

## Catálogo de jogos

As definições nativas ficam em `BUILT_IN_GAMES`. Na inicialização, as definições
personalizadas validadas em `src/main/custom-games.js` são combinadas no registro
`GAMES`, enquanto `GAME_IDS` é derivado novamente em ordem alfabética pelo nome
curto exibido. `visibleGameIds` controla somente a
apresentação na barra lateral e na bandeja. Alterar essa lista não chama
`createView`, `syncRunningGames` nem modifica `keepAlive`.

Jogos personalizados são persistidos em `customGames`, dentro do mesmo arquivo
de configurações. O identificador aleatório permanece estável e é usado para as
quatro partições de sessão e para o arquivo de credenciais. Criar ou editar
somente atualiza o registro e os slots vazios; nenhum `WebContentsView` é criado.

A remoção é permitida apenas para definições personalizadas que não sejam o jogo
ativo, não estejam em 24H e não possuam uma view aberta. Os arquivos de sessão e
credenciais permanecem no diretório de dados para evitar exclusão destrutiva
implícita.

O seletor não permite ocultar o jogo atualmente aberto. Dessa forma sempre há
um destino visível e nenhuma troca de renderizador acontece como efeito
colateral de uma alteração do catálogo.

O catálogo ocupa o mesmo espaço da lista na barra lateral. Ele não é desenhado
sobre o `WebContentsView`, cuja camada nativa fica acima do DOM do Hub. A
migração de catálogo versão 2 seleciona somente o jogo atual e jogos com
`keepAlive`; depois disso a escolha do usuário é preservada diretamente.

O formulário de cadastro também ocupa a lateral. Somente endereços HTTPS
públicos são aceitos; host local, IP privado, credenciais embutidas e origem já
cadastrada são rejeitados. A navegação da sessão continua limitada à origem
normalizada do jogo.

## Scheduler

Um scheduler adaptativo com um único `setTimeout` coordena painel, amostra global
da meta de CPU e manutenção de cache. Não há polling do Hunt Analyzer nem
medição contínua por conta. Durante o diagnóstico manual, as leituras periódicas
são adiadas para preservar uma janela de amostragem limpa. Atualizações de
layout e injeções de perfil usam assinaturas para ignorar estados idênticos.

## Performance visual

`src/extensions/visual-performance.js` instala um broker compartilhado de
`requestAnimationFrame`. Cada renderizador mantém seus callbacks independentes,
mas todos os callbacks vencidos são liberados no mesmo quadro permitido. A
Engine possui três níveis e nunca modifica timers, rede ou o ciclo de vida da
página.

Como adaptadores específicos não podem ser presumidos para sites fornecidos pelo
usuário, o limitador experimental de FPS é bloqueado para jogos personalizados.
Eles iniciam no perfil Seguro, sem `keepAlive`, e só executam depois da seleção.

Perfis são aplicados por uma fila e um número de revisão por conta. Quando uma
conta troca de visibilidade, qualquer aplicação antiga fica obsoleta antes de
injetar CSS ou o broker. Contas invisíveis no perfil Seguro recebem apenas uma
folha de supressão de pintura, sem mudar a visibilidade da página para as APIs
do navegador.

No perfil Seguro, a política nativa de animação de imagens é aplicada antes da
navegação. Vídeos decorativos são pausados por eventos `play`, sem observador de
DOM, e retomados ao restaurar o perfil.

O adaptador do Baiak é aplicado junto ao Visual leve. Ele usa apenas contenção
visual nativa (`content-visibility`) em painéis potencialmente fora da tela. Não
há limitador de FPS, observer, polling ou alteração de APIs do jogo.

## Poke Idle World

As correções específicas são limitadas à origem configurada do jogo. O chat é
protegido das regras visuais genéricas e retomado ao reaparecer. Um observador
temporário, encerrado após 30 segundos, fecha somente diálogos que combinem
termos de diamantes com termos comerciais.

A Análise Pokémon mantém a leitura de IV sob demanda: hover, clique e foco
agendam uma busca curta pelo tooltip visível. No mercado, a busca reconhece o
card apontado ou, no modo Linhas, o painel lateral completo. Os atributos abaixo
da dobra continuam no DOM e são lidos sem alterar a rolagem do jogo.

O log de capturas não observa `document.body` nem `document.documentElement`.
Ao localizar o modal **Log de Capturas** já aberto pelo usuário, o Hub lê apenas
as linhas desse modal e instala nele um observer restrito a inserções. Nome,
nível, qualidade, IV, bola e horário formam uma chave estável com índice de
ocorrência, permitindo preservar capturas idênticas sem duplicá-las ao reabrir
o modal. Cada partição guarda no máximo 500 registros em `localStorage`,
portanto as quatro contas continuam isoladas. Não há requisição adicional,
substituição de `fetch`, XHR, WebSocket ou polling permanente.

O login Google usa uma `BrowserWindow` temporária com a mesma partição
persistente da conta que iniciou a autenticação. A navegação dessa janela é
restrita a `accounts.google.com` e aos hosts HTTPS pertencentes ao domínio raiz
`idleworld.online`. A validação é feita pelo hostname normalizado, impedindo
sufixos falsos. Ao concluir ou fechar o fluxo, o renderizador da conta é
recarregado para reconhecer a sessão, sem compartilhar cookies com as outras
contas.

## Windows

O helper `src/windows/memory-tools.ps1` implementa duas ações manuais:

- `EmptyWorkingSet` somente para os PIDs pertencentes ao Hub;
- limpeza da Standby List via `NtSetSystemInformation`, com UAC e privilégio
  administrativo.
