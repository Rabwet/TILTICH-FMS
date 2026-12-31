param([switch]$MetadataOnly)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
$exe=(Resolve-Path -LiteralPath '..\out\Tiltich Desktop.exe').Path
if (-not $MetadataOnly) {
$created=$false
$guard=[Threading.Mutex]::new($true,'Local\Tiltich.SmartFarm.Desktop.Run',[ref]$created)
if(-not $created){ $guard.Dispose();throw 'Instance already in use' }
try{
    $notice=[Threading.EventWaitHandle]::new($false,[Threading.EventResetMode]::AutoReset,'Local\Tiltich.SmartFarm.Desktop.Show')
    try{
        $p=Start-Process -FilePath $exe -PassThru -WindowStyle Hidden
        if(-not $p.WaitForExit(12000) -or $p.ExitCode -ne 0 -or -not $notice.WaitOne(3500)){throw 'Second launch signal failed'}
        'PASS executable started through Windows and signaled an existing instance without opening another farm'
    }finally{$notice.Dispose()}
}finally{$guard.ReleaseMutex();$guard.Dispose()}
}
$bytes=[IO.File]::ReadAllBytes($exe)
$pe=[BitConverter]::ToInt32($bytes,60)
if([BitConverter]::ToUInt16($bytes,$pe+4) -ne 0x8664){throw 'Wrong architecture'}
$asm=[Reflection.Assembly]::LoadFile($exe)
$files=@($asm.GetManifestResourceNames()|Sort-Object)
$expected=@('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll','farm.png','Workspace.xaml')|Sort-Object
if (Compare-Object $files $expected){throw 'Unexpected release resource'}
if($asm.GetName().Version.Major -ne 30 -or $asm.EntryPoint.DeclaringType.Name -ne 'Entry'){throw 'Version check failed'}
'PASS Windows x64 release metadata and embedded resource allowlist'
