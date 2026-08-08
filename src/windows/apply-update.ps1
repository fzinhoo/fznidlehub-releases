param(
  [Parameter(Mandatory = $true)][int]$ProcessId,
  [Parameter(Mandatory = $true)][string]$ResourcesPath,
  [Parameter(Mandatory = $true)][string]$UpdateRoot,
  [Parameter(Mandatory = $true)][string]$StagedAsarPath,
  [Parameter(Mandatory = $true)][string]$ExpectedSha256,
  [Parameter(Mandatory = $true)][string]$BackupPath,
  [Parameter(Mandatory = $true)][string]$ExecutablePath,
  [Parameter(Mandatory = $true)][string]$ResultPath
)

$ErrorActionPreference = 'Stop'
$targetPath = $null
$temporaryPath = $null
$backupCreated = $false
$rolledBack = $false
$testMode = $env:FZN_UPDATE_TEST_MODE -eq '1'

function Get-FullPath([string]$Value) {
  return [System.IO.Path]::GetFullPath($Value)
}

function Test-PathInside([string]$Candidate, [string]$Root) {
  $separator = [System.IO.Path]::DirectorySeparatorChar
  return $Candidate.StartsWith($Root.TrimEnd($separator) + $separator, [System.StringComparison]::OrdinalIgnoreCase)
}

function Write-Result([bool]$Success, [string]$Message, [bool]$DidRollback) {
  $resultDirectory = [System.IO.Path]::GetDirectoryName($ResultPath)
  [System.IO.Directory]::CreateDirectory($resultDirectory) | Out-Null
  $payload = [ordered]@{
    success = $Success
    message = $Message
    rolledBack = $DidRollback
    timestamp = [DateTime]::UtcNow.ToString('o')
  } | ConvertTo-Json -Compress
  [System.IO.File]::WriteAllText($ResultPath, $payload, [System.Text.UTF8Encoding]::new($false))
}

function Show-UpdateError([string]$Message) {
  if ($testMode) { return }
  try {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show(
      $Message,
      'fzN Idle Hub - Falha na atualização',
      [System.Windows.MessageBoxButton]::OK,
      [System.Windows.MessageBoxImage]::Error
    ) | Out-Null
  } catch {}
}

try {
  if ($ExpectedSha256 -notmatch '^[a-f0-9]{64}$') {
    throw 'O SHA-256 esperado é inválido.'
  }

  $resourcesFull = Get-FullPath $ResourcesPath
  $updateRootFull = Get-FullPath $UpdateRoot
  $stagedFull = Get-FullPath $StagedAsarPath
  $backupFull = Get-FullPath $BackupPath
  $executableFull = Get-FullPath $ExecutablePath
  $resultFull = Get-FullPath $ResultPath
  $targetPath = Get-FullPath ([System.IO.Path]::Combine($resourcesFull, 'app.asar'))
  $ResultPath = $resultFull

  if (-not [System.IO.Directory]::Exists($resourcesFull)) {
    throw 'A pasta resources não existe.'
  }
  if (-not [System.IO.Directory]::Exists($updateRootFull)) {
    throw 'A pasta de atualização não existe.'
  }
  if ([System.IO.Path]::GetDirectoryName($targetPath) -ne $resourcesFull -or [System.IO.Path]::GetFileName($targetPath) -ne 'app.asar') {
    throw 'O destino do app.asar é inválido.'
  }
  if (-not (Test-PathInside $stagedFull $updateRootFull) -or [System.IO.Path]::GetFileName($stagedFull) -ne 'app.asar') {
    throw 'O app.asar preparado está fora da pasta permitida.'
  }
  if ([System.IO.Path]::GetDirectoryName($backupFull) -ne $resourcesFull -or -not [System.IO.Path]::GetFileName($backupFull).StartsWith('app.asar.backup-v')) {
    throw 'O caminho de backup é inválido.'
  }
  if (-not (Test-PathInside $resultFull $updateRootFull)) {
    throw 'O caminho do resultado é inválido.'
  }
  if (-not $testMode) {
    if ([System.IO.Path]::GetDirectoryName($executableFull) -ne [System.IO.Path]::GetDirectoryName($resourcesFull)) {
      throw 'O executável está fora da pasta portátil esperada.'
    }
    if ([System.IO.Path]::GetExtension($executableFull) -ne '.exe' -or -not [System.IO.File]::Exists($executableFull)) {
      throw 'O executável do Hub não foi encontrado.'
    }
  }

  if (-not [System.IO.File]::Exists($stagedFull) -or -not [System.IO.File]::Exists($targetPath)) {
    throw 'O app.asar atual ou preparado não foi encontrado.'
  }

  if ($ProcessId -gt 0) {
    try {
      $process = Get-Process -Id $ProcessId -ErrorAction Stop
      if (-not $process.WaitForExit(120000)) {
        throw 'O Hub não encerrou dentro de 120 segundos.'
      }
    } catch [Microsoft.PowerShell.Commands.ProcessCommandException] {}
  } elseif (-not $testMode) {
    throw 'O identificador do processo é inválido.'
  }

  $stagedHash = (Get-FileHash -LiteralPath $stagedFull -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($stagedHash -ne $ExpectedSha256) {
    throw 'O SHA-256 do app.asar preparado não confere.'
  }

  $temporaryPath = Get-FullPath ([System.IO.Path]::Combine($resourcesFull, 'app.asar.update-temp'))
  [System.IO.File]::Copy($stagedFull, $temporaryPath, $true)
  $temporaryHash = (Get-FileHash -LiteralPath $temporaryPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($temporaryHash -ne $ExpectedSha256) {
    throw 'O SHA-256 da cópia temporária não confere.'
  }

  $replacementDeadline = [DateTime]::UtcNow.AddSeconds(120)
  while ($true) {
    try {
      [System.IO.File]::Replace($temporaryPath, $targetPath, $backupFull, $true)
      $backupCreated = [System.IO.File]::Exists($backupFull)
      break
    } catch [System.IO.IOException] {
      if ([DateTime]::UtcNow -ge $replacementDeadline) {
        throw 'O app.asar permaneceu em uso por outro processo durante 120 segundos.'
      }
      Start-Sleep -Milliseconds 250
    }
  }

  if ($testMode -and $env:FZN_UPDATE_TEST_FAILURE -eq 'after-replace') {
    throw 'Falha simulada após a substituição.'
  }

  $installedHash = (Get-FileHash -LiteralPath $targetPath -Algorithm SHA256).Hash.ToLowerInvariant()
  if ($installedHash -ne $ExpectedSha256) {
    throw 'O SHA-256 do app.asar instalado não confere.'
  }

  Write-Result $true 'Atualização instalada com sucesso.' $false
  if (-not $testMode) {
    # NÃO usar -WindowStyle Hidden aqui: isso pede ao Windows para criar o
    # processo do Hub já oculto, e como o Hub confia no próprio show()/focus()
    # do Electron ao iniciar, a janela nunca aparece — o usuário via o Hub
    # como "não abre mais" depois de atualizar. O helper PowerShell em si já
    # roda sem janela visível (é iniciado via WMI/broker), então ocultar o
    # app relançado aqui é desnecessário e é a causa da falha relatada.
    Start-Process -FilePath $executableFull -WorkingDirectory ([System.IO.Path]::GetDirectoryName($executableFull))
  }
  exit 0
} catch {
  $message = $_.Exception.Message
  if ($backupCreated -and $targetPath -and [System.IO.File]::Exists($BackupPath)) {
    try {
      [System.IO.File]::Copy($BackupPath, $targetPath, $true)
      $rolledBack = $true
    } catch {
      $message = $message + ' O rollback automático também falhou.'
    }
  }
  if ($temporaryPath -and [System.IO.File]::Exists($temporaryPath)) {
    try { [System.IO.File]::Delete($temporaryPath) } catch {}
  }
  try { Write-Result $false $message $rolledBack } catch {}
  Show-UpdateError ($message + $(if ($rolledBack) { ' O backup foi restaurado.' } else { '' }))
  exit 1
}
