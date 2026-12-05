$ErrorActionPreference = 'Stop'
$name = 'Attendwise API 3001'
if (-not (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue)) {
  New-NetFirewallRule -DisplayName $name -Description 'Allow phone to reach local Attendwise dev API' -Direction Inbound -Protocol TCP -LocalPort 3001 -Action Allow -Profile Any | Out-Null
}
'OK' | Out-File -Force "$env:TEMP\attendwise-firewall-ok.txt"
