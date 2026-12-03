@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

:: Richiedi elevazione se non già admin
net session >nul 2>&1
if errorlevel 1 (
    echo Richiedo privilegi amministratore...
    powershell -Command "Start-Process '%~f0' -Verb RunAs"
    exit /b
)

echo ============================================
echo   DSMagic Standalone Proxy
echo ============================================

:: Registra il prefisso URL (idempotente, non fa nulla se già presente)
netsh http add urlacl url=http://127.0.0.1:8787/ user=Everyone >nul 2>&1

:: Avvia il proxy
start "DSMagic Proxy" /min powershell.exe -ExecutionPolicy Bypass -File "%~dp0proxy.ps1"

timeout /t 3 >nul
start http://127.0.0.1:8787

echo Proxy avviato. Chiudi la finestra del proxy per fermarlo.
pause