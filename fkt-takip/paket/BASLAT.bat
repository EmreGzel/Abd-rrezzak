@echo off
rem FKT Siparis Takip baslatici - kurulum gerektirmez, internet gerektirmez.
chcp 65001 >nul
title FKT Siparis Takip
cd /d "%~dp0"
set "FKT_ROOT=%~dp0."
if not exist "%~dp0program\node.exe" (
  echo.
  echo HATA: program\node.exe bulunamadi. Zip dosyasini tamamen bir klasore cikardiginizdan emin olun.
  echo.
  pause
  exit /b 1
)
"%~dp0program\node.exe" "%~dp0program\app\server.js"
if errorlevel 1 (
  echo.
  echo Program bir hata ile durdu. Ayrinti yukarida ve "yerel\log\fkt-takip.log" dosyasinda.
  echo Pencereyi kapatmak icin bir tusa basin.
  pause >nul
)
