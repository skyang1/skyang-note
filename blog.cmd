@echo off
setlocal
cd /d "%~dp0"
set "HUGO_BIN=%~dp0.tools\hugo\hugo.exe"
if not exist "%HUGO_BIN%" set "HUGO_BIN=hugo.exe"
if /i "%~1"=="tikz" (
  node scripts\tikz.mjs
) else if "%~1"=="" (
  where.exe node.exe >nul 2>nul
  if errorlevel 1 (
    "%HUGO_BIN%" server -D --bind 127.0.0.1 --baseURL http://127.0.0.1:1313/ --port 1313 --renderToMemory --disableFastRender --openBrowser
  ) else (
    node scripts\tikz.mjs --preview --openBrowser
  )
) else (
  if /i "%~1"=="--minify" (
    where.exe node.exe >nul 2>nul
    if not errorlevel 1 (
      node scripts\tikz.mjs
      if errorlevel 1 exit /b 1
    )
  )
  "%HUGO_BIN%" %*
)
exit /b %errorlevel%
