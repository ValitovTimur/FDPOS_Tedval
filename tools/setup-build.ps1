# Run from any directory on 64-bit Windows. Existing archives are verified before use.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$downloads = Join-Path $root 'local/downloads'
$toolRoot = Join-Path $root 'local/tools'
$upstream = Join-Path $root 'local/upstream/dpos350p-decomp'
$revision = '14c4cbec6ed654df7c834a49539a4da9f4434f11'
$armName = 'arm-gnu-toolchain-15.2.rel1-mingw-w64-x86_64-arm-none-eabi.zip'
$pythonName = 'python-3.13.5-embed-amd64.zip'
$capstoneName = 'capstone-5.0.7-py3-none-win_amd64.whl'
$armDir = Join-Path $toolRoot 'arm-gnu-15.2.rel1'
$pythonDir = Join-Path $toolRoot 'python-3.13.5'

function Get-Archive($Name, $Url, $Sha256) {
    $path = Join-Path $downloads $Name
    if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
        $partial = $path + '.' + [Guid]::NewGuid().ToString('N') + '.part'
        try {
            & curl.exe -fLsS --retry 2 -o $partial $Url
            if ($LASTEXITCODE -ne 0) { throw "Download failed: $Url" }
            if ((Get-FileHash -LiteralPath $partial).Hash -ne $Sha256) {
                throw "Checksum mismatch in download: $Name"
            }
            Move-Item -LiteralPath $partial -Destination $path
        } finally {
            if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial }
        }
    }
    if ((Get-FileHash -LiteralPath $path).Hash -ne $Sha256) {
        throw "Checksum mismatch in cache: $path"
    }
    return $path
}

function Install-ZipEntries($Archive, $Destination, $Names) {
    $zip = [IO.Compression.ZipFile]::OpenRead($Archive)
    try {
        $entries = $zip.Entries
        if ($Names) {
            $entries = foreach ($name in $Names) {
                $entry = $zip.GetEntry($name)
                if (-not $entry) { throw "Archive missing $name" }
                $entry
            }
        }
        foreach ($entry in $entries) {
            if (-not $entry.Name) { continue }
            $path = Join-Path $Destination $entry.FullName
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $path))
            [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $path, $true)
        }
    } finally { $zip.Dispose() }
}

[void][IO.Directory]::CreateDirectory($downloads)
if (-not (Test-Path -LiteralPath $upstream)) {
    [void][IO.Directory]::CreateDirectory((Split-Path -Parent $upstream))
    & git -c core.autocrlf=false clone --no-checkout https://github.com/dev-marcos/dpos350p-decomp.git $upstream
    if ($LASTEXITCODE -ne 0) { throw 'Cloning dpos350p-decomp failed.' }
    & git -C $upstream -c core.autocrlf=false checkout --detach $revision
    if ($LASTEXITCODE -ne 0) { throw 'Checking out the pinned source failed.' }
}
$actual = & git -C $upstream rev-parse HEAD
if ($LASTEXITCODE -ne 0 -or $actual -ne $revision) {
    throw "Source revision differs from $revision in $upstream"
}

$arm = Get-Archive $armName ("https://armkeil.blob.core.windows.net/developer/files/downloads/gnu/15.2.rel1/binrel/" + $armName) '7936cac895611023ffb22a64b8e426098c7104cb689778c1894572ca840b9ece'
$python = Get-Archive $pythonName ("https://www.python.org/ftp/python/3.13.5/" + $pythonName) '7d2650fd9d1b9d002d4a315d5f354247fd6a44f30517c7ef577b08f57a0fb6d9'
$capstone = Get-Archive $capstoneName ("https://files.pythonhosted.org/packages/70/39/2138d890a8e827636b9de9924fbc8527fe83e38b6d26605b30ac55e30ebe/" + $capstoneName) '4ab8bcb7da8f221ff45926ca168ca33e76f7237d06fbf3c10780002faa2670e1'

Add-Type -AssemblyName System.IO.Compression.FileSystem
$binutils = 'as','ld','objcopy','objdump','nm','readelf','size' | ForEach-Object { "bin/arm-none-eabi-$_.exe" }
$compiler = 'bin/arm-none-eabi-gcc.exe','libexec/gcc/arm-none-eabi/15.2.1/cc1.exe'
Install-ZipEntries $arm $armDir ($binutils + $compiler)
Install-ZipEntries $python $pythonDir
Install-ZipEntries $capstone $pythonDir
Write-Output "Build tools are ready in $toolRoot"
