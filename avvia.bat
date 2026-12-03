@echo off
title MagicStore Accelerator
cd /d "%~dp0"
echo Avvio di MagicStore Accelerator...
echo.
echo   App:    http://localhost:5173
echo   Proxy:  http://127.0.0.1:8787
echo.
echo Chiudi questa finestra per fermare tutto.
echo.
call npm run dev
pause
