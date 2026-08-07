# fzN Idle Hub 6.11.5

- corrige o instalador auxiliar que era encerrado pelo job do Electron quando o Hub fechava;
- cria o aplicador por WMI/CIM fora desse job e só fecha o Hub depois que o Windows confirma o processo;
- espera processos auxiliares liberarem o `app.asar` antes da troca atômica;
- corrige o erro `EBUSY` ao baixar e preparar novamente um pacote já existente;
- mostra no próximo início se a instalação terminou, falhou ou restaurou o backup;
- mantém assinatura Ed25519, SHA-256, backup e rollback, além das correções anteriores.

Todas as versões até 6.11.4 devem instalar este portátil manualmente uma única vez. A partir da 6.11.5, as próximas atualizações poderão ser instaladas diretamente pelo Hub.
