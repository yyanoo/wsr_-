@echo off
REM Deploy scraped data to GitHub Pages

echo.
echo ===== Deploying to GitHub Pages =====
echo.

REM Check if there are changes
git status
echo.

set /p confirm="Do you want to push these changes? (y/n): "
if /i not "%confirm%"=="y" (
    echo Cancelled.
    exit /b 0
)

echo.
echo Adding data files...
git add web/public/data/

echo.
echo Committing changes...
git commit -m "chore: update cards data - scraper run"

echo.
echo Pushing to GitHub...
git push origin main

echo.
echo Deploy complete! GitHub Pages will update shortly.
echo Website: https://yyanoo.github.io/wsr_-/
pause
