@echo off
REM WSR Card Scraper Runner
REM 爬取 R14 新系列

cd /d "%~dp0scraper"
echo.
echo ===== WSR Card Scraper =====
echo.
echo Installing dependencies...
call npm install
echo.
echo Scraping R14 expansion...
echo.
call node src/index.js --expansion R14 --out ../web/public/data
echo.
echo Scraping complete! Updating website...
cd ..
echo.
echo Done. R14 cards have been scraped and data updated.
pause
