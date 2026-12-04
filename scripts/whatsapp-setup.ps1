<#
  Connect Dorak to Meta's WhatsApp Cloud API on this computer.

  Run from the repo folder:   powershell -ExecutionPolicy Bypass -File scripts\whatsapp-setup.ps1
  Optional, to also send Meta's hello_world test message to your phone:  ... -SendTest

  It asks for the values from your Meta app (see docs/WHATSAPP-SETUP.md), checks them with Meta, and
  writes them to apps/api/.env (never committed). The token and app secret are typed hidden and never printed.
  Press Enter at any question to keep the value already saved.
#>
param([switch]$SendTest)
$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $root 'apps\api\.env'
$example = Join-Path $root 'apps\api\.env.example'
$graph = 'v23.0'
$utf8 = New-Object System.Text.UTF8Encoding($false) # no BOM: Node reads the first key correctly

if (-not (Test-Path $envPath)) {
  Copy-Item $example $envPath
  Write-Host "Created apps\api\.env from the example."
}
$lines = [System.Collections.Generic.List[string]]::new()
[System.IO.File]::ReadAllLines($envPath) | ForEach-Object { $lines.Add($_) }

function Get-EnvValue([string]$key) {
  foreach ($l in $lines) { if ($l -match "^$key=(.*)$") { return $Matches[1] } }
  return ''
}
function Set-EnvValue([string]$key, [string]$value) {
  for ($i = 0; $i -lt $lines.Count; $i++) {
    if ($lines[$i] -match "^#?\s*$key=") { $lines[$i] = "$key=$value"; return }
  }
  $lines.Add("$key=$value")
}
function Read-Plain([string]$prompt, [string]$current) {
  $shown = if ($current) { " [$current]" } else { '' }
  $v = Read-Host "$prompt$shown"
  if ($v) { return $v.Trim() } else { return $current }
}
function Read-Secret([string]$prompt, [string]$current) {
  $shown = if ($current) { ' [saved; Enter keeps it]' } else { '' }
  $s = Read-Host "$prompt$shown" -AsSecureString
  $v = [System.Net.NetworkCredential]::new('', $s).Password
  if ($v) { return $v.Trim() } else { return $current }
}

Write-Host ''
Write-Host 'Dorak - WhatsApp Cloud API setup' -ForegroundColor Cyan
Write-Host 'Values come from developers.facebook.com -> your app -> WhatsApp -> API Setup, and App settings -> Basic.'
Write-Host ''

$pnid = Read-Plain 'Phone number ID (digits, from API Setup - not the phone number)' (Get-EnvValue 'WA_PHONE_NUMBER_ID')
if ($pnid -notmatch '^\d{6,20}$') { throw 'The phone number ID is the long number shown under the From number in API Setup.' }
$token = Read-Secret 'Permanent system-user access token' (Get-EnvValue 'WA_TOKEN')
if (-not $token) { throw 'A token is needed (Business settings -> System users -> Generate token).' }
$secret = Read-Secret 'App secret (App settings -> Basic -> App secret -> Show)' (Get-EnvValue 'WA_APP_SECRET')
if ($secret -notmatch '^[0-9a-f]{32}$') { throw 'The app secret is 32 characters of 0-9 and a-f.' }
$mine = Read-Plain 'Your own WhatsApp number, to receive test messages (e.g. 0100...)' ((Get-EnvValue 'ADMIN_PHONES') -split ',' | Select-Object -First 1)

# 1. Does Meta accept the token for this phone number?
Write-Host ''
Write-Host 'Checking with Meta...'
try {
  $info = Invoke-RestMethod -Uri "https://graph.facebook.com/$graph/$($pnid)?fields=display_phone_number,verified_name,quality_rating" -Headers @{ Authorization = "Bearer $token" }
  Write-Host ("OK: {0} ({1}), quality {2}" -f $info.display_phone_number, $info.verified_name, $info.quality_rating) -ForegroundColor Green
} catch {
  $msg = $_.ErrorDetails.Message
  if (-not $msg) { $msg = $_.Exception.Message }
  throw "Meta refused the token or phone number ID: $msg"
}

# 2. Save. The verify token is made once and kept: Meta's webhook settings must use the same value.
$verify = Get-EnvValue 'WA_VERIFY_TOKEN'
if (-not $verify) { $verify = -join ((48..57) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ }) }
Set-EnvValue 'WA_PROVIDER' 'cloud'
Set-EnvValue 'WA_TOKEN' $token
Set-EnvValue 'WA_PHONE_NUMBER_ID' $pnid
Set-EnvValue 'WA_APP_SECRET' $secret
Set-EnvValue 'WA_VERIFY_TOKEN' $verify
Set-EnvValue 'WA_GRAPH_VERSION' $graph
if ($mine) {
  $admins = @((Get-EnvValue 'ADMIN_PHONES') -split ',' | Where-Object { $_ })
  if ($admins -notcontains $mine) { $admins = @($mine) + $admins }
  Set-EnvValue 'ADMIN_PHONES' ($admins -join ',')
}
[System.IO.File]::WriteAllLines($envPath, $lines, $utf8)
Write-Host 'Saved to apps\api\.env' -ForegroundColor Green

# 3. Optional: Meta's own hello_world template to your phone (works on Meta's test number too).
if ($SendTest -and $mine) {
  $to = ($mine -replace '\D', '') -replace '^0', '20'
  $body = @{ messaging_product = 'whatsapp'; to = $to; type = 'template'; template = @{ name = 'hello_world'; language = @{ code = 'en_US' } } } | ConvertTo-Json -Depth 5
  try {
    Invoke-RestMethod -Method Post -Uri "https://graph.facebook.com/$graph/$pnid/messages" -Headers @{ Authorization = "Bearer $token" } -ContentType 'application/json' -Body $body | Out-Null
    Write-Host "Test message sent to +$to. Reply to it on WhatsApp to open the 24-hour window." -ForegroundColor Green
  } catch {
    $msg = $_.ErrorDetails.Message
    if (-not $msg) { $msg = $_.Exception.Message }
    Write-Host "Test message not sent: $msg" -ForegroundColor Yellow
    Write-Host 'On a test number, first add your phone under API Setup -> To -> Manage phone number list.'
  }
}

Write-Host ''
Write-Host 'Last step, in Meta (WhatsApp -> Configuration -> Webhook -> Edit):' -ForegroundColor Cyan
Write-Host '  Callback URL:  https://<your tunnel or server>/webhooks/whatsapp'
Write-Host "  Verify token:  $verify"
Write-Host '  Then subscribe to the "messages" webhook field.'
Write-Host 'For a laptop test: start Dorak (npm run dev), then in a second window:  cloudflared tunnel --url http://localhost:8787'
Write-Host 'Restart npm run dev so the API reads the new settings; its log then says "WhatsApp: cloud".'
