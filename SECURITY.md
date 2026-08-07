# Segurança do fzN Idle Hub

- `safeStorage` obrigatório, sem fallback em texto puro;
- usuário e senha descriptografados não são expostos ao renderizador do Hub;
- uma partição persistente por jogo e conta;
- navegação interna restrita à origem configurada;
- downloads e permissões bloqueados;
- links externos abertos no navegador padrão;
- `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` e
  `webSecurity: true`;
- atualização semiautomática com manifesto Ed25519, tamanho e SHA-256;
- licença Ed25519 obrigatória validada antes da criação de sessões de jogo;
- cache pode ser limpo sem remover cookies e logins.

## Código e atualizações

O pacote de produção usa `resources/app.asar`, minificação conservadora sem
source maps e fuses de segurança do Electron. ASAR e minificação dificultam
inspeção casual, mas não tornam um aplicativo Electron impossível de analisar.

A chave pública de atualização integra o aplicativo. A chave privada fica fora
do projeto em `%USERPROFILE%\.fzn-idle-hub\signing\update-private.pem` e não pode
ser incluída no Git, no aplicativo ou em releases. O atualizador rejeita
manifestos adulterados, downgrade, nomes inesperados, tamanho divergente e
checksum inválido. O download e o reinício sempre dependem de confirmação.

O repositório público `fzinhoo/fznidlehub-releases` recebe somente binários,
pacote incremental, manifesto, assinatura, checksums e notas. `Source.zip` não é
gerado nem aceito pelo script de publicação.

## Licenciamento

A chave pública de licenciamento integra o `app.asar`. A chave privada fica
separada em `%USERPROFILE%\.fzn-idle-hub\licensing\license-private.pem` e nunca
entra no cliente, no ZIP do gerador ou no Git. Licenças são assinadas localmente
e podem ser vinculadas ao código estável da máquina.

O processo principal valida assinatura, produto, emissão, validade e vínculo de
máquina antes de criar qualquer navegador de jogo. A expiração usa um único
agendamento de baixa frequência; não existe polling de rede para licenças.

Os endereços dos jogos, incluindo Dragonball Idle e PokeHunt, são origens
externas configuradas explicitamente. O cliente aplica isolamento técnico, mas
não representa auditoria completa da segurança dos próprios sites.

## Jogos personalizados

O cadastro aceita somente HTTPS público, rejeita host local, IP privado,
credenciais embutidas e origens já usadas no catálogo. Nome, cor e URL são
normalizados no processo principal; o renderizador não escolhe identificadores
de partição. O endereço não pode ser alterado depois da criação, evitando que
cookies de uma sessão sejam reaproveitados em outro domínio.

O Hub não audita jogos adicionados pelo usuário. Eles continuam com downloads,
permissões e Node.js bloqueados, navegação interna restrita à origem cadastrada
e quatro partições independentes. Links que saem dessa origem são encaminhados
ao navegador padrão.

## Ferramentas de memória

**Empty Working Sets** recebe somente PIDs enumerados pelo próprio Electron para
o Hub. **Empty Standby List** afeta o cache de memória do Windows inteiro e, por
isso, exige confirmação na interface e autorização UAC. Ambas são ações
manuais; nenhuma limpeza de memória do sistema roda em segundo plano.

## Integração Pokémon

A análise Pokémon integrada roda localmente no Poke Idle World e consulta a
PokéAPI somente para atributos-base das espécies. Ela pode ser desativada nas
configurações. A detecção ocorre somente após interação do usuário; não há
observador permanente sobre o DOM do jogo.

## Garantia de execução 24H

A Engine de meta de CPU não usa congelamento de página, suspensão de
renderizador ou substituição de timers e APIs de rede. Somente os quadros
visuais de jogos compatíveis podem ser limitados.
