param(
  [int]$Port = 3000
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

function Test-App {
  try {
    $res = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/api/health" -TimeoutSec 2
    return [bool]$res.ok
  } catch {
    return $false
  }
}

if (-not (Test-App)) {
  Write-Host "[1/2] Starting Node server..." -ForegroundColor Cyan
  Start-Process -FilePath "node" -ArgumentList "server/index.js" -WorkingDirectory $root -WindowStyle Hidden
  $ready = $false
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-App) { $ready = $true; break }
  }
  if (-not $ready) {
    Write-Host "Server did not start. Run 'npm start' in another terminal and retry." -ForegroundColor Red
    exit 1
  }
}

$cfPath = (Get-Command cloudflared -ErrorAction SilentlyContinue).Source
if (-not $cfPath) {
  $candidates = @(
    (Join-Path $env:LOCALAPPDATA 'cloudflared\cloudflared.exe'),
    (Join-Path $root 'tools\cloudflared.exe')
  )
  foreach ($candidate in $candidates) {
    if (Test-Path $candidate) { $cfPath = $candidate; break }
  }
}

if (-not $cfPath) {
  Write-Host "[2/2] cloudflared is not installed." -ForegroundColor Yellow
  Write-Host "Install it once with:" -ForegroundColor Yellow
  Write-Host "  winget install --id Cloudflare.cloudflared" -ForegroundColor White
  Write-Host "Or download cloudflared.exe into: $env:LOCALAPPDATA\cloudflared\" -ForegroundColor Yellow
  Write-Host "Then run this script again." -ForegroundColor Yellow
  exit 1
}

Write-Host "[2/2] Creating a public HTTPS tunnel..." -ForegroundColor Cyan
Write-Host "Keep this window open. Share the https://*.trycloudflare.com URL." -ForegroundColor Green
Write-Host ""
& $cfPath tunnel --url "http://localhost:$Port" --no-autoupdate