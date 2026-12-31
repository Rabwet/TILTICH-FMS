$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$base = Join-Path $PSScriptRoot 'out'
$exe = Get-Item -LiteralPath (Join-Path $base 'Tiltich Desktop.exe')
$report = Get-Item -LiteralPath (Join-Path $base 'Windows-tests.txt')
$tests = Get-Content -LiteralPath $report.FullName
if ($exe.VersionInfo.FileVersion -ne '30.0.0.0' -or $report.LastWriteTimeUtc -lt $exe.LastWriteTimeUtc) {
    throw 'Build v30 and rerun the Windows tests before packaging.'
}
if ($tests.Count -lt 29 -or ($tests -notmatch '^PASS ') -or $tests[-1] -ne 'PASS Windows end-to-end fixture finished') {
    throw 'Missing or failed desktop checks.'
}
$folder = Join-Path $base 'release'
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$name = 'Tiltich-Smart-Farm-v30.exe'
Copy-Item -LiteralPath $exe.FullName -Destination (Join-Path $folder $name)
Copy-Item -LiteralPath $report.FullName -Destination $folder
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.md') -Destination $folder
$hash = (Get-FileHash -LiteralPath $exe.FullName -Algorithm SHA256).Hash
Set-Content -LiteralPath (Join-Path $folder 'SHA256.txt') -Value "$hash  $name" -Encoding Ascii
$files = @($name, 'README.md', 'Windows-tests.txt', 'SHA256.txt')
$allow = @($files | ForEach-Object { Join-Path $folder $_ })
$zip = Join-Path $base 'Tiltich-Smart-Farm-v30-Windows-x64.zip'
Compress-Archive -LiteralPath $allow -DestinationPath $zip -CompressionLevel Optimal -Force
$archive = [IO.Compression.ZipFile]::OpenRead($zip)
try {
    if (Compare-Object $files @($archive.Entries.FullName)) { throw 'Unexpected release contents.' }
    foreach ($entry in $archive.Entries) {
        $stream = $entry.Open()
        try { $actual = (Get-FileHash -InputStream $stream -Algorithm SHA256).Hash }
        finally { $stream.Dispose() }
        $expected = (Get-FileHash -LiteralPath (Join-Path $folder $entry.FullName) -Algorithm SHA256).Hash
        if ($expected -ne $actual -or ($entry.FullName -eq $name -and $actual -ne $hash)) { throw 'Release verification failed.' }
    }
} finally { $archive.Dispose() }
Write-Output "Verified $zip"
Write-Output "SHA-256 $hash"
