#!/usr/bin/env pwsh
# WSR Card Scraper Runner - Scrape R14

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$scraperDir = Join-Path $projectRoot "scraper"

Write-Host ""
Write-Host "===== WSR Card Scraper =====" -ForegroundColor Cyan
Write-Host ""

# Navigate to scraper directory
Push-Location $scraperDir

try {
    Write-Host "Installing dependencies..." -ForegroundColor Yellow
    npm install
    
    Write-Host ""
    Write-Host "Scraping R14 expansion..." -ForegroundColor Yellow
    Write-Host ""
    node src/index.js --expansion R14 --out ../web/public/data
    
    Write-Host ""
    Write-Host "✓ Scraping complete!" -ForegroundColor Green
    Write-Host ""
}
catch {
    Write-Host "✗ Error: $_" -ForegroundColor Red
    exit 1
}
finally {
    Pop-Location
}

Write-Host ""
Write-Host "Next steps:" -ForegroundColor Cyan
Write-Host "  1. Review the new data in web/public/data/cards/OS14.json"
Write-Host "  2. Run ./deploy-to-github.ps1 to push to GitHub Pages"
Write-Host ""
