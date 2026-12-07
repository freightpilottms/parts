@echo off
setlocal
cd /d "%~dp0"
set "APP_ORIGIN=http://localhost:3333"
set "PARTS_LOCAL_PREVIEW=0"
set "DATABASE_URL="
node --env-file=.env.local scripts/check-inventory.mjs
if errorlevel 1 echo Supabase trenutno nije dostupan. Lokalna aplikacija ce se ipak pokrenuti.
echo Kada se pojavi Ready, otvorite http://localhost:3333
node --env-file=.env.local node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3333
pause
