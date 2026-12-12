param(
    [ValidateRange(1, 65535)]
    [int]$Port = 8765
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$python = Join-Path $project 'local/tools/python-3.13.5/python.exe'
if (-not (Test-Path -LiteralPath $python -PathType Leaf)) {
    throw "Project Python is missing. Run tools/setup-build.ps1 first."
}
Write-Host "Open http://127.0.0.1:$Port/ in desktop Opera, Chrome or Edge. Press Ctrl+C to stop."
& $python -B (Join-Path $PSScriptRoot 'serve-usb-viewer.py') $Port
exit $LASTEXITCODE
