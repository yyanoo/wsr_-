@echo off
REM WSR Card Scraper - Scrape all expansions

cd /d "%~dp0scraper"
echo.
echo ===== WSR Card Scraper (All Expansions) =====
echo.
echo Installing dependencies...
call npm install
echo.
echo Scraping all expansions...
echo.
call node src/index.js --all --out ../web/public/data --concurrency 2
echo.
echo Scraping complete!
cd ..
echo.
pause
