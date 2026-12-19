@echo off
setlocal
chcp 65001 >nul
set "PASEO_START_SCRIPT=%~dp0scripts\paseo\start-paseo-ide.mjs"
if not exist "%PASEO_START_SCRIPT%" set "PASEO_START_SCRIPT=%~dp0start-paseo-ide.mjs"
node.exe "%PASEO_START_SCRIPT%" %*
set "PASEO_START_RESULT=%ERRORLEVEL%"
if not "%PASEO_START_RESULT%"=="0" pause
exit /b %PASEO_START_RESULT%
