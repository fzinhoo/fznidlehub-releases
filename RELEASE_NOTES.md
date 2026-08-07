# fzN Idle Hub 6.11.6

- **Fix**: tela preta/branca ao voltar do background (24H) — removido `visibility: hidden` residual do `suppressPaint` e adicionado `forceViewRepaint()` na restauração
- **Novo**: gerenciador de contas dinâmico — cada jogo inicia com 1 conta (máx. 10), botão "+ Adicionar conta" e "× Remover" por conta
- **Novo**: suporte a proxy por conta (host, porta, usuário, senha) — configurado nas credenciais, aplicado via `session.setProxy()`
- **UI**: aba "Acessos" reformulada com campos de proxy, contador de contas, botões de ação inline
- Mantém: assinatura Ed25519, SHA-256, backup/rollback, proteção 24H, licenciamento

Atualização automática disponível para versões 6.11.5+.