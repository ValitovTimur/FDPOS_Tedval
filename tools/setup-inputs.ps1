# Restore the two firmware inputs from the original archives in local/downloads.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$local = Join-Path (Split-Path -Parent $PSScriptRoot) 'local'

function Restore-InputFile($Archive, $ArchiveHash, $Entry, $Destination, $FileHash) {
    $source = Join-Path (Join-Path $local 'downloads') $Archive
    if ((Get-FileHash -LiteralPath $source).Hash -ne $ArchiveHash) {
        throw "Unexpected archive SHA-256: $source"
    }
    $target = Join-Path $local $Destination
    if (Test-Path -LiteralPath $target) {
        if ((Get-FileHash -LiteralPath $target).Hash -ne $FileHash) {
            throw "Existing copy differs from the reference: $target"
        }
    } else {
        [void][IO.Directory]::CreateDirectory((Split-Path -Parent $target))
        $zip = [IO.Compression.ZipFile]::OpenRead($source)
        $part = $target + '.' + [Guid]::NewGuid().ToString('N') + '.part'
        try {
            $item = $zip.GetEntry($Entry)
            if (-not $item) { throw "Missing $Entry in $Archive" }
            [IO.Compression.ZipFileExtensions]::ExtractToFile($item, $part)
            if ((Get-FileHash -LiteralPath $part).Hash -ne $FileHash) { throw "Unexpected extracted SHA-256: $Entry" }
            [IO.File]::Move($part, $target)
        } finally {
            $zip.Dispose()
            if ([IO.File]::Exists($part)) { [IO.File]::Delete($part) }
        }
    }
    Write-Output "Verified $target"
}

Restore-InputFile 'DPOS350P_Firmware_file.zip' 'd7af49078ad990c9a0a5488e259026f56062bc94555975e64bcab1ba41c92b53' `
    'DPOS350P-FNIRSI-2025619.iso' 'stock/DPOS350P-FNIRSI-2025619.iso' '6635ddd661fa6aa6a36672c1428e74d0f78913a24fd5a425cebedff0acefd58c'
Restore-InputFile 'DPOS350P-PS-081226-R21-Full.zip' '763dc81ef6ad3f753cbfa542d2791d5e550f4f3c334de724fe2b301cfa188876' `
    'DPOS350P-JS-0.7.23-R21.html' 'simulator/DPOS350P-JS-0.7.23-R21.html' '0ff97fad50c4703c407dd534f4ea766915b3d499359459123d18fd28f1f917bb'
