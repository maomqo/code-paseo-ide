@echo off
setlocal
set "PASEO_SETUP=%~dp0app\Setup-PaseoIde.ps1"
if not exist "%PASEO_SETUP%" set "PASEO_SETUP=%~dp0Setup-PaseoIde.ps1"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%PASEO_SETUP%" -Uninstall %*
set "PASEO_UNINSTALL_RESULT=%ERRORLEVEL%"
if not "%PASEO_UNINSTALL_RESULT%"=="0" pause
exit /b %PASEO_UNINSTALL_RESULT%
