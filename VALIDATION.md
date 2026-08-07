# Validação da versão 6.11.5 com licenciamento

Data: 4 de agosto de 2026 (America/Sao_Paulo).

## Instalador externo na 6.11.5

- reproduzido que um PowerShell iniciado com `detached: true` é encerrado junto
  com o Electron no Windows;
- reproduzido que o `app.asar` não pode ser substituído enquanto o Hub o mantém aberto;
- processo criado por WMI/CIM sobreviveu ao encerramento de um Electron temporário;
- substituição aguardou um bloqueio exclusivo temporário e terminou após a liberação;
- segundo preparo consecutivo de um ASAR real falhou com `EBUSY` antes da correção
  e passou após usar `original-fs` para remoção e gravação nativas;
- sucesso, falha simulada, backup e rollback foram validados;
- resultado persistido é consumido e removido no próximo início do Hub.

## Ferramentas de memória na 6.11.4

- reproduzido que o PowerShell `-File` não acessa `memory-tools.ps1` dentro do `app.asar`;
- helper copiado para nome aleatório na pasta temporária com criação exclusiva;
- conteúdo e tamanho conferidos após a cópia, com SHA-256 mantido para a execução;
- fluxo elevado lê os bytes uma única vez, valida o SHA-256 e cria o `ScriptBlock` a partir dos bytes verificados;
- teste real `WorkingSets` passou tanto por `-File` quanto pelo comando verificado em memória;
- limpeza do helper temporário validada em `finally`.

## Instalação na 6.11.3

- reproduzido que `fs.statSync` interpreta o caminho externo terminado em `app.asar` pela camada virtual do Electron;
- verificação do arquivo instalado alterada para `original-fs.statSync`;
- preservadas as validações de caminho, permissão de escrita, SHA-256, backup e rollback;
- adicionada verificação automática para impedir o retorno ao `fs` virtual nessa etapa.

## Privacidade da licença na 6.11.2

- removidos da tela de licença ativa o código bruto do computador e o botão de cópia correspondente;
- mantidos o estado “Vinculada a este computador” e a ação para aplicar outra licença;
- preservados o código e o botão de cópia na tela bloqueada de ativação;
- adicionada verificação automática para impedir a reintrodução dos elementos removidos.

## Hotfix 6.11.1

- reproduzido no Electron 43 que `net.fetch` retorna status 200 e `Response.url` vazio para os assets públicos do GitHub;
- confirmado que a 6.10.0 rejeitava esse valor vazio antes de validar a assinatura;
- fallback limitado ao URL de requisição original, que já precisa estar na lista HTTPS permitida;
- URL final explícita fora da lista continua rejeitada;
- removido do fluxo de atualização o extrator genérico que travava dentro do Electron 43; o novo leitor aceita somente um ZIP não-ZIP64 com uma entrada `app.asar` armazenada ou deflate;
- usado `original-fs` para verificar o arquivo externo terminado em `.asar`, impedindo que a camada virtual do Electron intercepte a leitura;
- assinatura Ed25519, tamanho e SHA-256 continuam obrigatórios após o download;
- fluxo real no Electron concluído contra a release pública 6.11.0: detecção, download em 100%, extração e estado `ready`;
- migração manual única exigida porque a correção não pode modificar o atualizador que já está executando dentro da 6.10.0.

## Extensão 6.11.0

- branch criada sobre a implementação protegida: `agent/v6.11.0-licensing`;
- `npm run check`: sintaxe, testes existentes e nova suíte de licenciamento aprovados;
- licença válida aceita; assinatura adulterada, licença expirada e vínculo com outra máquina rejeitados;
- persistência e recarga da licença verificadas em diretório temporário;
- o processo principal impede a criação de `WebContentsView` sem licença válida;
- a expiração usa um único timeout, limitado a uma reavaliação diária para validades longas, sem polling de rede;
- HTTP 404 sem nenhuma release resulta em estado `unpublished`, sem mensagem de erro;
- HTTP 404 com release existente resulta em `UPDATE_FEED_MISCONFIGURED`;
- consulta real ao endpoint `releases/latest` em 3 de agosto de 2026 confirmou HTTP 404 porque nenhuma release foi publicada;
- `npm run package:win`, `package:verify`, `package:smoke` e `release:verify` aprovados para 6.11.0;
- cliente contém somente as chaves públicas de atualização e licenciamento; as duas chaves privadas permanecem fora do projeto;
- gerador privado empacotado separadamente e sem chave privada;
- nenhuma release foi publicada.

Ainda é obrigatório testar manualmente uma ativação real e manter as contas em caça 24H por período prolongado antes da publicação.

## Base

- `main` remota confirmada em `cc963cd6fd8285fe327de41e981742392ad80baa`;
- `package.json` remoto e local confirmados como 6.9.3 antes das alterações;
- cópia local inicialmente idêntica ao commit remoto;
- branch criada a partir dessa base: `agent/v6.10.0-protected`.

## Verificações automatizadas

- `npm run check`: sintaxe e testes existentes aprovados;
- invariantes de caçadas 24H: nenhuma substituição de timer/rede, nenhum freeze
  ou suspend e `setBackgroundThrottling(false)` preservado;
- modo Experimental e bloqueios específicos por jogo preservados;
- catálogo/jogos personalizados, OAuth, Análise Pokémon e diagnóstico sob
  demanda aprovados pelas suítes existentes;
- assinatura Ed25519 válida aceita e manifesto adulterado rejeitado;
- checksum incorreto, downgrade e entrada ZIP fora de `app.asar` rejeitados;
- helper Windows aprovado tanto no caminho de instalação bem-sucedida quanto em
  falha simulada após a substituição, com rollback do conteúdo original;
- `npm run package:win`: build protegido concluído;
- `npm run package:verify`: `resources/app.asar` presente, `resources/app`
  ausente, integridade SHA-256 no ASAR, cinco fuses esperados, nenhuma source map
  e nenhum marcador de chave privada;
- `npm run package:smoke`: portátil inicializado pelo ASAR e encerrado com código
  zero, inclusive com `ELECTRON_RUN_AS_NODE=1` herdado pelo ambiente de teste;
- `npm run release:verify`: manifesto, assinatura, tamanhos, hashes e lista
  fechada de artefatos aprovados; nenhum release publicado.

## Comparação básica de recursos

Ambas as versões foram iniciadas com perfil de dados novo e uma conta padrão.
Após 20 segundos de aquecimento, foram feitas quatro leituras em uma janela de
20 segundos. Os valores abaixo são medianas agregadas de sete processos:

| Versão | CPU total | CPU normalizada (12 lógicos) | Memória privada mediana |
|---|---:|---:|---:|
| 6.9.3 | 5,00% | 0,42% | 600.956.928 bytes |
| 6.10.0 | 0,00% | 0,00% | 648.378.368 bytes |

A diferença de memória privada foi de 47.421.440 bytes (7,9%). O Working Set foi
descartado de maneira muito diferente pelo Windows entre execuções e não foi
usado como comparação. A amostra não indica aumento de CPU; a variação de
memória fica abaixo de 10% e inclui carregamento remoto do jogo e a verificação
única de atualização. O atualizador não executa processamento contínuo.

## Validação manual ainda obrigatória

Antes de publicar o release, testar com as contas reais por período prolongado:

1. caçadas 24H ao minimizar, fechar para a bandeja e trocar de jogo;
2. jogos marcados para segundo plano e modo Experimental em 30 FPS;
3. download real a partir do repositório público de releases;
4. instalação em pasta gravável e mensagem em pasta sem permissão;
5. reinício, preservação de sessões e restauração manual do backup, se desejado.

O script de publicação cria somente release draft e exige a confirmação manual.
