#!/usr/bin/env pwsh
# WSR Card Scraper Runner - Scrape ALL expansions

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$scraperDir = Join-Path $projectRoot "scraper"

Write-Host ""
Write-Host "===== WSR Card Scraper (All Expansions) =====" -ForegroundColor Cyan
Write-Host ""

# Navigate to scraper directory
Push-Location $scraperDir

try {
    Write-Host "Installing dependencies..." -ForegroundColor Yellow
    npm install
    
    Write-Host ""
    Write-Host "Scraping all expansions..." -ForegroundColor Yellow
    Write-Host "This may take several minutes..."
    Write-Host ""
    node src/index.js --all --out ../web/public/data --concurrency 2
    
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
Write-Host "  1. Review the new data in web/public/data/"
Write-Host "  2. Run ./deploy-to-github.ps1 to push to GitHub Pages"
Write-Host ""
