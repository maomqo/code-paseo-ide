@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0Setup-PaseoIde.ps1" %*
set "PASEO_INSTALL_RESULT=%ERRORLEVEL%"
if not "%PASEO_INSTALL_RESULT%"=="0" pause
exit /b %PASEO_INSTALL_RESULT%
