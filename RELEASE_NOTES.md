# fzN Idle Hub 6.11.8

- **Fix**: tela preta/branca ao voltar do background (24H) — melhorado `forceViewRepaint` para reaplicar perfil de performance com `suppressPaint: false` e adicionado delay de 300ms na restauração para dar tempo ao renderer acordar
- **Fix**: seleção de modo de desempenho (radio buttons agora aplicam imediatamente ao clicar)
- **UI**: removido dropdown "Limite visual de FPS" (agora fixo por modo: Normal=sem limite, Seguro=45, Experimental=30)
- **Fix**: contas secundárias agora incluídas corretamente nos acessos e credenciais
- **Fix**: remoção de conta agora limpa credenciais e proxy associados
- **Novo**: ao adicionar conta, cria entrada vazia no arquivo de credenciais
- Mantém: proteção 24H, assinatura Ed25519, backup/rollback, licenciamento

Atualização automática disponível para versões 6.11.5+.