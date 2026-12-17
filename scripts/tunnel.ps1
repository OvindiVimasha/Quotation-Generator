<#
  Opens a FREE Cloudflare "quick tunnel" so a customer's phone can reach the
  public quote page on this PC. No Cloudflare account is needed.

  What it does:
    1. Starts cloudflared pointing at the backend (http://localhost:8080).
    2. Waits for the https://<random>.trycloudflare.com address.
    3. Writes that address to data/public-origin.txt. The server reads this
       file on every request, so quote links use the tunnel at once - no
       restart needed.
    4. On Ctrl+C it stops the tunnel and deletes the file, so links go back
       to normal.

  The address changes every time you start it, and only exists while this
  window is open. It is for TESTING; a real deployment uses your own domain
  (see the Caddy section of the README).
#>
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$originFile = Join-Path $root 'data\public-origin.txt'
$log = Join-Path $env:TEMP 'qg-cloudflared.log'
$port = 8080

$cf = Get-Command cloudflared -ErrorAction SilentlyContinue
if (-not $cf) {
  Write-Host ''
  Write-Host 'cloudflared is not installed. Install it once, then run this again:' -ForegroundColor Yellow
  Write-Host ''
  Write-Host '    winget install --id Cloudflare.cloudflared'
  Write-Host ''
  Write-Host 'Then close and reopen PowerShell so the new command is found.'
  exit 1
}

# The tunnel is pointless without the backend behind it.
try {
  Invoke-RestMethod "http://127.0.0.1:$port/api/health" -TimeoutSec 3 | Out-Null
} catch {
  Write-Host "The backend is not running on port $port. Start it first:  npm run dev:server" -ForegroundColor Yellow
  exit 1
}

New-Item -ItemType Directory -Force (Split-Path $originFile) | Out-Null
Remove-Item $log, "$log.out" -ErrorAction SilentlyContinue

# cloudflared writes its progress (and the address) to stderr.
$proc = Start-Process -FilePath $cf.Source `
  -ArgumentList @('tunnel', '--no-autoupdate', '--url', "http://localhost:$port") `
  -RedirectStandardError $log -RedirectStandardOutput "$log.out" -PassThru -WindowStyle Hidden

try {
  $url = $null
  for ($i = 0; $i -lt 60 -and -not $url; $i++) {
    Start-Sleep -Milliseconds 500
    if ($proc.HasExited) { break }
    if (Test-Path $log) {
      $m = Select-String -Path $log -Pattern 'https://[a-z0-9-]+\.trycloudflare\.com' -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($m) { $url = $m.Matches[0].Value }
    }
  }
  if (-not $url) {
    Write-Host 'Could not get a tunnel address. Last lines of the log:' -ForegroundColor Red
    if (Test-Path $log) { Get-Content $log -Tail 15 }
    exit 1
  }

  Set-Content -Path $originFile -Value $url -NoNewline -Encoding ascii
  Write-Host ''
  Write-Host 'Tunnel is up:' -ForegroundColor Green
  Write-Host "    $url"
  Write-Host ''
  Write-Host 'Quote links now use this address. Leave this window open.'
  Write-Host 'Press Ctrl+C to stop the tunnel.'
  while (-not $proc.HasExited) { Start-Sleep -Seconds 1 }
  Write-Host 'cloudflared stopped.' -ForegroundColor Yellow
}
finally {
  # Only stop the process this script started.
  if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item $originFile -ErrorAction SilentlyContinue
}
