@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title Leer para Todos

docker version >nul 2>&1
if errorlevel 1 (
  echo.
  echo  Docker no esta corriendo. Abre Docker Desktop, espera a que diga
  echo  "Engine running" y vuelve a ejecutar este archivo.
  echo  Si no esta instalado: https://www.docker.com/products/docker-desktop/
  echo.
  pause
  exit /b 1
)

if not exist ".env" (
  copy ".env.example" ".env" >nul
  echo.
  echo  Se creo el archivo .env. Completa SUPABASE_ANON_KEY y guardalo.
  echo  Cuando cierres el Bloc de notas la app se va a iniciar.
  echo.
  notepad ".env"
)

set "PERFIL="
findstr /r /c:"^CLOUDFLARE_TUNNEL_TOKEN=..*" ".env" >nul && set "PERFIL=--profile tunel"

echo.
echo  Preparando la app (la primera vez tarda varios minutos)...
docker compose %PERFIL% up -d --build
if errorlevel 1 (
  echo.
  echo  No se pudo iniciar. Revisa el mensaje de arriba.
  pause
  exit /b 1
)

echo.
echo  Listo. En este equipo:  http://localhost
echo  Desde otros equipos de la red, usa una de estas direcciones:
for /f "tokens=2 delims=:" %%i in ('ipconfig ^| findstr /c:"IPv4"') do echo      http://%%i
echo.
echo  Para detenerla:  detener.bat
echo.
start "" "http://localhost"
pause
