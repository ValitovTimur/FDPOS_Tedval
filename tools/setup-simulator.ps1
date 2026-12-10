[CmdletBinding()]
param(
    [string]$EdgeApplication = (Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Microsoft\Edge\Application')
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$tools = Join-Path $root 'local\tools\simulator'
$downloads = Join-Path $root 'local\downloads\simulator'
$edgeVersion = '158.0.4370.61'
$edgeSha = 'a650903e4105d1524e5e71aa19a38879699a803e9393bb60be5a5238c5ed85bd'

function Get-PinnedAsset($Name, $Uri, $Algorithm, $Digest) {
    $file = Join-Path $downloads $Name
    if (Test-Path -LiteralPath $file) {
        if ((Get-FileHash -LiteralPath $file -Algorithm $Algorithm).Hash -ne $Digest) {
            throw "Cached file has an unexpected digest: $file"
        }
        return $file
    }
    $partial = Join-Path $downloads ("$Name." + [guid]::NewGuid().ToString('N') + '.partial')
    try {
        Invoke-WebRequest -UseBasicParsing -Uri $Uri -OutFile $partial -ErrorAction Stop
        if ((Get-FileHash -LiteralPath $partial -Algorithm $Algorithm).Hash -ne $Digest) {
            throw "The download failed verification: $Uri"
        }
        Move-Item -LiteralPath $partial -Destination $file
    } finally {
        if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial }
    }
    return $file
}

function Test-Edge($Application) {
    $exe = Join-Path $Application 'msedge.exe'
    $versionDir = Join-Path $Application $edgeVersion
    foreach ($name in 'msedge.dll', 'msedge_renderer.dll', 'resources.pak', 'icudtl.dat', 'Locales\en-US.pak') {
        if (-not (Test-Path -LiteralPath (Join-Path $versionDir $name))) { return $false }
    }
    return (Test-Path -LiteralPath $exe) -and ((Get-FileHash -LiteralPath $exe).Hash -eq $edgeSha)
}

foreach ($dir in $downloads, $tools) { [void][IO.Directory]::CreateDirectory($dir) }
$nodeSha = '86fc4785327db5f5c7558dc6156c543b433c313e813a222e088086222ab4afa6'
$node = Get-PinnedAsset 'node-v24.22.3-win-x64.exe' 'https://nodejs.org/dist/v24.22.3/win-x64/node.exe' SHA256 $nodeSha
$core = Get-PinnedAsset 'playwright-core-1.62.1.tgz' 'https://registry.npmjs.org/playwright-core/-/playwright-core-1.62.1.tgz' SHA512 'c0f612c0404963d187ada2125eacaab71d276b42e93b75c45fb8cd0e19ed6dec7bb73512ee42e766c3a516bb85241e078bfae10cc8d71aa1dec0367af2761957'
$nodeDir = Join-Path $tools 'node'
$coreDir = Join-Path $tools 'playwright-core'
$edgeDir = Join-Path $tools 'edge'
foreach ($dir in $nodeDir, $coreDir, $edgeDir) { [void][IO.Directory]::CreateDirectory($dir) }
$nodeExe = Join-Path $nodeDir 'node.exe'
if (-not (Test-Path -LiteralPath $nodeExe) -or (Get-FileHash -LiteralPath $nodeExe).Hash -ne $nodeSha) {
    Copy-Item -LiteralPath $node -Destination $nodeExe
}
& tar.exe -xzf $core -C $coreDir --strip-components 1
if ($LASTEXITCODE -ne 0) { throw 'Could not extract the Playwright package with tar.exe' }

if (-not (Test-Edge $edgeDir)) {
    if (-not (Test-Edge $EdgeApplication)) {
        throw "Provide -EdgeApplication pointing to a Microsoft Edge x64 $edgeVersion Application directory. See docs/simulator.md."
    }
    Copy-Item -LiteralPath (Join-Path $EdgeApplication 'msedge.exe') -Destination $edgeDir
    $sourceVersion = Join-Path $EdgeApplication $edgeVersion
    $targetVersion = Join-Path $edgeDir $edgeVersion
    [void][IO.Directory]::CreateDirectory($targetVersion)
    foreach ($item in (Get-ChildItem -LiteralPath $sourceVersion -Force)) {
        Copy-Item -LiteralPath $item.FullName -Destination $targetVersion -Recurse -Force
    }
    if (-not (Test-Edge $edgeDir)) { throw 'Edge file validation failed after copying' }
}
& $nodeExe --version
if ($LASTEXITCODE -ne 0) { throw 'Could not start project Node.js' }
Write-Output ("Playwright " + (Get-Content -Raw (Join-Path $coreDir 'package.json') | ConvertFrom-Json).version)
Write-Output ("Edge " + (Get-Item (Join-Path $edgeDir 'msedge.exe')).VersionInfo.ProductVersion)
