@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js nao foi encontrado. Instale o Node.js LTS para usar o gerador.
  pause
  exit /b 1
)

echo Gerador privado de licencas - fzN Idle Hub
echo.
set /p "FZN_CUSTOMER=Nome do cliente: "
set /p "FZN_MACHINE=Codigo da maquina exibido no Hub: "
set /p "FZN_DAYS=Dias de validade ^(ex.: 365^): "

if "%FZN_CUSTOMER%"=="" (
  echo O nome do cliente e obrigatorio.
  pause
  exit /b 1
)
if "%FZN_DAYS%"=="" (
  echo A validade e obrigatoria neste assistente.
  pause
  exit /b 1
)

if "%FZN_MACHINE%"=="" (
  node scripts\generate-license.js --customer "%FZN_CUSTOMER%" --days "%FZN_DAYS%"
) else (
  node scripts\generate-license.js --customer "%FZN_CUSTOMER%" --days "%FZN_DAYS%" --machine "%FZN_MACHINE%"
)

if errorlevel 1 (
  echo.
  echo A licenca nao foi gerada.
) else (
  echo.
  echo Envie ao cliente somente o arquivo .fznlicense criado na pasta licenses.
)
pause
endlocal
