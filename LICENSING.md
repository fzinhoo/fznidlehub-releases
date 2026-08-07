# Licenciamento do fzN Idle Hub

O Hub aceita somente licenças Ed25519 assinadas pela chave privada do proprietário. O cliente contém apenas `src/main/license-public.pem`; essa chave verifica licenças, mas não consegue criá-las.

## Preparação única

Execute no repositório privado:

```powershell
npm run license:keys
```

A chave privada é salva fora do Git em `%USERPROFILE%\.fzn-idle-hub\licensing\license-private.pem`. Faça duas cópias offline protegidas. Se essa chave for perdida, novas licenças não poderão ser emitidas para clientes já instalados. Se ela for substituída, todas as licenças anteriores deixarão de funcionar em builds futuros.

Nunca envie a chave privada ao cliente, ao GitHub, ao ZIP do gerador ou a releases.

## Gerar uma licença

No Windows, abra `GERAR-LICENCA.bat`. O modo recomendado vincula a licença ao código de máquina exibido na tela de ativação do cliente.

Também é possível usar o CLI:

```powershell
npm run license:generate -- --customer "Nome do cliente" --days 365 --machine FZN-0000-0000-0000-0000-0000-0000
```

Para uma licença vitalícia, use `--lifetime` no lugar de `--days 365`. O arquivo `.fznlicense` será criado em `licenses/`; envie somente esse arquivo ao titular.

Licenças sem `--machine` são transferíveis. Elas continuam assinadas, mas podem ser copiadas entre computadores.

## Ativação pelo cliente

O cliente pode colar o conteúdo da licença ou selecionar o arquivo `.fznlicense`. Sem uma licença válida, nenhuma sessão de jogo é criada pelo processo principal do Electron.

O licenciamento é validado localmente e não cria monitoramento de rede. Como em qualquer aplicativo Electron executado no computador do usuário, a proteção aumenta o esforço contra cópia casual, mas não torna o binário impossível de modificar.
