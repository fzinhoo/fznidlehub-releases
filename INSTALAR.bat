@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo ERRO: Node.js nao encontrado.
  echo Instale a versao LTS do Node.js.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo ERRO: npm nao encontrado.
  pause
  exit /b 1
)

echo Verificando o projeto...
call node scripts\check.js
if errorlevel 1 (
  echo A verificacao falhou.
  pause
  exit /b 1
)

echo.
echo Instalando somente os arquivos JavaScript, sem executar scripts automaticos...
call npm install --ignore-scripts --no-audit --no-fund
if errorlevel 1 (
  echo A instalacao das dependencias falhou.
  pause
  exit /b 1
)

echo.
echo Executando explicitamente apenas o instalador oficial do Electron...
call node node_modules\electron\install.js
if errorlevel 1 (
  echo O download oficial do Electron falhou.
  pause
  exit /b 1
)

echo.
echo Conferindo dependencias de producao...
call npm audit --omit=dev
if errorlevel 1 (
  echo AVISO: o npm encontrou um alerta. Revise antes de distribuir.
)

echo.
echo Instalacao concluida.
echo Abra por ABRIR-fzN-IDLE-CLIENT.vbs.
pause
