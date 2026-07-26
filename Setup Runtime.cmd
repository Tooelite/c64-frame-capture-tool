@echo off
setlocal EnableExtensions
set "APPDIR=%~dp0"
set "SETUPLOG=%APPDIR%runtime-setup.log"
set "POWERSHELL=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"

"%POWERSHELL%" -NoProfile -ExecutionPolicy Bypass -File "%APPDIR%app\Setup-Runtime.ps1" -LogPath "%SETUPLOG%" -Language en
set "EXITCODE=%ERRORLEVEL%"
if not "%EXITCODE%"=="0" (
  echo.
  echo Runtime setup failed. Full log:
  echo %SETUPLOG%
  echo.
  if exist "%SETUPLOG%" type "%SETUPLOG%"
  echo.
  pause
) else (
  echo Runtime setup completed successfully.
)
exit /b %EXITCODE%
