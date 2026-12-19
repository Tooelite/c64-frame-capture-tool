@echo off
setlocal EnableExtensions
set "APPDIR=%~dp0"
set "STARTUPLOG=%APPDIR%app-startup.log"
set "POWERSHELL=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"

>"%STARTUPLOG%" echo [%DATE% %TIME%] CMD launcher entered - C64 Frame Capture Portable 1.3.3-rc.2

rem Normal application start: no runtime setup and no visible setup preflight.
rem The GUI checks the durable local runtime state silently.
"%POWERSHELL%" -NoProfile -STA -ExecutionPolicy Bypass -File "%APPDIR%app\FrameCapture.ps1" -StartupLog "%STARTUPLOG%"
set "EXITCODE=%ERRORLEVEL%"
if not "%EXITCODE%"=="0" (
  echo.
  echo C64 Frame Capture exited with code %EXITCODE%.
  echo Startup log:
  echo %STARTUPLOG%
  echo.
  if exist "%STARTUPLOG%" type "%STARTUPLOG%"
  echo.
  pause
)
exit /b %EXITCODE%
