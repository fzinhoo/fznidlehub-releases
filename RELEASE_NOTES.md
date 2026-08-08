# fzN Idle Hub 6.12.2

- **Fix**: remoção de código morto (`FRAME_LIMITER_BLOCKED_GAMES` e `frameLimiterBlocked`) que não era mais utilizado após a liberação dos modos de desempenho para todos os jogos
- **Já incluído**: proteção contra suspensão do sistema (powerSaveBlocker), recuperação automática ao acordar (powerMonitor), retentativa infinita de slots com backoff limitado, retorno de lista de contas atualizada nos handlers add/remove
- Mantém: modos de desempenho (Normal=sem limite, Seguro=45, Experimental=30), proteção 24H, assinatura Ed25519, backup/rollback, licenciamento

Atualização automática disponível para versões 6.11.5+.