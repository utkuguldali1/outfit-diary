@echo off
cd /d "%~dp0"
echo Outfit Diary: http://localhost:8080
start "" http://localhost:8080
where python >nul 2>nul && (python -m http.server 8080 & goto :eof)
where npx >nul 2>nul && (npx --yes serve -l 8080 . & goto :eof)
echo Python or Node.js is needed. Install Python from python.org and run this again.
pause
