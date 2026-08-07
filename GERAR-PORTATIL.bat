@echo off
setlocal
cd /d "%~dp0"

call node scripts\check.js
if errorlevel 1 (
  pause
  exit /b 1
)

call node scripts\package-windows.js
if errorlevel 1 (
  echo Falha ao criar o cliente portatil.
  pause
  exit /b 1
)

echo.
echo A pasta portatil foi criada em:
echo dist\fzN-Idle-Client-Portable
pause
