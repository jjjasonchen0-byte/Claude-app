@echo off
rem Double-click to play from a copy of the repository. The first start fetches Electron (about 130 MB).
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is missing. Install it from https://nodejs.org and start this again. & pause & exit /b 1)
call npm install --no-audit --no-fund || (echo. & echo Fetching what the game needs did not work: see above. & pause & exit /b 1)
call npm start || (echo. & echo The game did not start: see above. & pause)
