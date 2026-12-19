#!/usr/bin/env pwsh
# Deploy scraped data to GitHub Pages

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host ""
Write-Host "===== Deploying to GitHub Pages =====" -ForegroundColor Cyan
Write-Host ""

Push-Location $projectRoot

try {
    # Show current status
    Write-Host "Current git status:" -ForegroundColor Yellow
    Write-Host ""
    git status
    Write-Host ""
    
    # Ask for confirmation
    $confirm = Read-Host "Do you want to push these changes to GitHub? (y/n)"
    
    if ($confirm -ne "y" -and $confirm -ne "Y") {
        Write-Host "Cancelled."
        exit 0
    }
    
    Write-Host ""
    Write-Host "Adding data files..." -ForegroundColor Yellow
    git add web/public/data/
    
    Write-Host "Committing changes..." -ForegroundColor Yellow
    git commit -m "chore: update cards data - scraper run

- Updated card data
- Ready for GitHub Pages deployment"
    
    Write-Host "Pushing to GitHub..." -ForegroundColor Yellow
    git push origin main
    
    Write-Host ""
    Write-Host "✓ Deploy complete!" -ForegroundColor Green
    Write-Host ""
    Write-Host "Website will update shortly:"
    Write-Host "  https://yyanoo.github.io/wsr_-/" -ForegroundColor Cyan
    Write-Host ""
}
catch {
    Write-Host "✗ Error: $_" -ForegroundColor Red
    exit 1
}
finally {
    Pop-Location
}
