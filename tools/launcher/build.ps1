# Compila o lançador "PlayboyTop Simulator.exe" (raiz do projeto) com o compilador C# que já vem no Windows (.NET 4).
# Uso: powershell -ExecutionPolicy Bypass -File tools/launcher/build.ps1
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Resolve-Path (Join-Path $here '..\..')
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'csc.exe (.NET Framework 4) não encontrado.' }
$out = Join-Path $root 'PlayboyTop Simulator.exe'
& $csc /nologo /target:exe /optimize+ /codepage:65001 "/out:$out" (Join-Path $here 'Launcher.cs')
if ($LASTEXITCODE -ne 0) { throw "falhou ($LASTEXITCODE)" }
Write-Host "ok: $out"
