# Desempenho e memória

## O que roda continuamente

Os renderizadores dos jogos habilitados continuam executando a lógica das
páginas. O Hub não altera `setInterval`, WebSocket nem requisições dos jogos.
O painel de desempenho só é atualizado enquanto estiver aberto. Com a Engine de
meta ativa, há uma única amostra global de CPU a cada dez segundos. A medição
detalhada por conta existe somente sob demanda e encerra depois de cinco
segundos.

A sincronização do log de capturas também é sob demanda: ocorre ao abrir a aba,
acionar o botão de sincronização ou abrir o log nativo do Poke Idle World. A
fonte principal são as linhas já renderizadas pelo próprio modal, com observer
limitado a esse contêiner. Ela não mantém temporizador periódico e não
intercepta as APIs de rede do jogo.

A verificação de atualização é separada do scheduler de runtime: ocorre uma vez
após a inicialização e é reagendada por seis horas somente quando termina. Não
há polling rápido, hashing contínuo ou download em segundo plano; SHA-256 e
extração são executados apenas quando o usuário autoriza o pacote.

## Proteção da caça 24H

- `backgroundThrottling` permanece desativado nos renderizadores dos jogos;
- nenhum renderizador ativo é congelado ou suspenso;
- a Engine não substitui `setInterval`, `setTimeout`, `WebSocket` ou `fetch`;
- os ajustes adaptativos atuam somente em `requestAnimationFrame` nos jogos
  compatíveis.

O modo de suspensão profunda não faz parte do Hub.

## Redução de pintura invisível

No perfil Seguro, uma folha de estilo temporária torna a raiz visual invisível
quando a conta não está sendo exibida. Isso reduz rasterização e composição sem
alterar o layout da página, `requestAnimationFrame`, timers ou rede. A folha é
removida antes de a conta voltar ao primeiro plano.

O perfil Seguro também configura `setImageAnimationPolicy('noAnimation')`
antes de cada navegação, evitando o custo de novas imagens GIF/APNG animadas.
Vídeos claramente decorativos — autoplay, mudos, loop ou `playsinline` — são
pausados por um listener de eventos, sem `MutationObserver` ou polling, e são
retomados quando o perfil é restaurado.

## Diagnóstico sob demanda

O botão **Medir por 5 segundos** abre uma janela de amostragem usando
`app.getAppMetrics()`. O PID de cada `WebContentsView` é relacionado com seu
jogo e sua conta por `webContents.getOSProcessId()`. Renderizador, processo
principal, GPU e serviços auxiliares são ordenados por CPU.

Durante os cinco segundos, a amostragem periódica do painel é adiada para não
interferir no intervalo. O diagnóstico não injeta código nas páginas, não abre
renderizadores e não permanece ativo após apresentar o resultado.

Na tela de contas, o botão **Medir CPU** inicia a mesma amostragem sem trocar de
página. O jogo e a conta selecionada continuam visíveis; ao terminar, o
resultado permanece no renderizador do Hub para consulta posterior na aba
Desempenho. Dessa forma é possível separar o custo real de pintura do jogo
aberto do custo das contas invisíveis.

## Adaptador visual do Baiak

O Baiak não recebe o limitador genérico de `requestAnimationFrame`, pois versões
anteriores mostraram risco de congelamento da interface. No perfil Visual leve,
cards, painéis, accordions e analisadores usam `content-visibility: auto` com
tamanho intrínseco conservador.

Essa API permite ao Chromium pular layout e pintura de conteúdo fora da área
visível, mas mantém o elemento no documento e não altera a execução do
JavaScript do jogo. Quando o usuário rola até o painel, ele volta a ser pintado
normalmente.

## Engine de meta de CPU opcional

A Engine inicia desativada. Quando o usuário a ativa, a meta inicial é 15%, seis
amostras recentes são usadas e os três níveis atuam somente nas contas
invisíveis:

- **Leve:** até 15 FPS;
- **Forte:** até 10 FPS;
- **Máxima:** até 5 FPS.

O primeiro plano só recebe limite quando o usuário escolhe manualmente o perfil
Experimental para o jogo.

O nível sobe após três amostras consecutivas acima da meta mais 2 pontos e
relaxa após seis amostras abaixo da meta menos 4 pontos. A meta é um objetivo,
não uma garantia, porque o JavaScript dos próprios jogos também consome CPU.

## Limitador visual compartilhado

Todos os callbacks de `requestAnimationFrame` pendentes são executados juntos no
próximo quadro permitido. Entre quadros, um timer interno agenda somente a
próxima liberação necessária. Esse desenho evita que um callback monopolize o
relógio e congele os demais em limites baixos.

## Reduções aplicadas

- cache em disco limitado a 96 MB e cache de mídia a 16 MB;
- Back/Forward Cache e serviços Chromium não utilizados desativados;
- layouts e perfis visuais idênticos ignorados;
- renderizadores de jogos não mantidos em segundo plano são encerrados;
- ocultar ou exibir um jogo no catálogo não cria renderizadores;
- manutenção de cache a cada cinco minutos por um scheduler único;
- cache grande de sessão inativa é removido conforme a política escolhida;
- métricas globais a cada cinco segundos somente na aba Desempenho;
- diagnóstico por processo somente durante cinco segundos quando solicitado;
- imagens animadas desativadas nativamente e vídeos decorativos pausados no
  perfil Seguro;
- observador do pop-up do Poke Idle World limitado aos primeiros 30 segundos.
- Análise de IV acionada por hover, clique ou foco, sem varredura contínua.
- Log de capturas com observer limitado aos contêineres de mensagens e
  notificações; nunca observa o documento inteiro e só grava ao receber uma
  captura.
- cache da PokéAPI limitado a 96 espécies por renderizador.

## Políticas de cache

- **Compacta:** limpa cache de sessões inativas após 10 minutos quando houver
  pelo menos 8 MB;
- **Equilibrada:** limpa após 30 minutos quando houver pelo menos 32 MB;
- **Persistente:** desativa a limpeza automática.

**Otimizar cache agora** limpa somente o cache HTTP das sessões conhecidas. Não
remove cookies, credenciais nem configurações.

## Ferramentas do Windows

- **Empty Working Sets:** solicita ao Windows a redução do Working Set dos
  processos do Hub. A RAM pode crescer novamente e a próxima interação pode
  ficar brevemente mais lenta.
- **Empty Standby List:** limpa a lista de páginas em espera do sistema inteiro,
  exige UAC e deve ser usada apenas para diagnóstico. O Windows voltará a usar
  memória livre como cache quando isso for útil.

Valores de cache e Working Set não representam vazamento por si só. Sistemas
operacionais mantêm dados recentes em RAM para acelerar novos acessos.
