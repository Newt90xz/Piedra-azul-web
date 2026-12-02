@echo off
cd /d "%~dp0"
docker compose --profile tunel down
echo La app se detuvo. Los datos siguen guardados en Supabase.
pause
