# Sobe (ou reinicia) um servidor de teste: powershell -File server.ps1 3311
# Dados do teste ficam em tools/qa/data<porta> (fora das mesas reais).
param([int]$Port = 3311)
$qa = $PSScriptRoot
$root = Resolve-Path (Join-Path $qa '..\..')
$c = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($c) { Stop-Process -Id $c.OwningProcess -Force; Start-Sleep 1 }
$data = Join-Path $qa "data$Port"
New-Item -ItemType Directory -Force $data | Out-Null
$env:VTT_DATA = $data; $env:PORT = "$Port"
Start-Process node -ArgumentList 'server/index.js' -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput (Join-Path $data 'server.log') -RedirectStandardError (Join-Path $data 'server.err')
Start-Sleep 4
try { (Invoke-WebRequest "http://localhost:$Port/" -UseBasicParsing).StatusCode } catch { "falhou: $_"; Get-Content (Join-Path $data 'server.err') -Tail 20 }
