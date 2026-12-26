$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$src = Join-Path $root "native\DesktopWatch.cs"
$out = Join-Path $root "native\DesktopWatch.exe"
$csc = Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
  $csc = Join-Path $env:WINDIR "Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
if (-not (Test-Path $csc)) {
  throw "csc.exe not found"
}
& $csc /nologo /optimize /target:exe /out:$out $src
if ($LASTEXITCODE -ne 0) { throw "DesktopWatch build failed" }
Write-Output "Built $out"
