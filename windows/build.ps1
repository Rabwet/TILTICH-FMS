param([switch]$WithTests)
$ErrorActionPreference='Stop'
Set-Location -LiteralPath $PSScriptRoot
New-Item -ItemType Directory -Force -Path out | Out-Null
$fw=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$csc=Join-Path $fw 'csc.exe'
$sdk=if($env:WV2_SDK){$env:WV2_SDK}else{"$env:ProgramFiles\Microsoft Visual Studio\18\Professional\Common7\IDE\PrivateAssemblies"}
$flags=@('/nologo','/codepage:65001','/platform:x64','/optimize+','/debug-','/target:winexe','/win32manifest:src\app.manifest','/win32icon:src\Tiltich.ico','/resource:src\Workspace.xaml,Workspace.xaml','/resource:src\farm.png,farm.png','/r:System.Drawing.dll')
foreach($lib in @('PresentationCore','PresentationFramework','WindowsBase')) {$flags+="/r:$fw\WPF\$lib.dll"}
$flags+="/r:$fw\System.Xaml.dll"
foreach($file in @('Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.Wpf.dll','WebView2Loader.dll')){
   $path=Join-Path $sdk $file
   $sig=Get-AuthenticodeSignature -LiteralPath $path
   if($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notlike 'CN=Microsoft Corporation,*'){throw 'WebView2 assembly signature check failed.'}
   if((Get-Item -LiteralPath $path).VersionInfo.FileVersion -ne '1.0.3485.44'){throw 'Use the verified WebView2 SDK version.'}
   if($file -ne 'WebView2Loader.dll'){$flags+="/r:$path"}
   $flags+="/resource:$path,$file"
}
$source=@('src\Entry.cs','src\FarmWindow.cs','src\BrowserFarm.cs')
$exe='out\Tiltich Desktop.exe'
& $csc @flags '/main:Tiltich.Entry' "/out:$exe" @source
if($LASTEXITCODE){throw 'Compilation failed'}
Get-Item -LiteralPath $exe|Select-Object Name,Length
if($WithTests){
   $probe=@('/nologo','/codepage:65001','/platform:x64','/target:winexe','/r:Microsoft.CSharp.dll',"/r:$fw\System.Xaml.dll")
   foreach($lib in @('PresentationCore','PresentationFramework','WindowsBase')) {$probe+="/r:$fw\WPF\$lib.dll"}
   & $csc @probe '/out:qa\Harness.exe' 'qa\Harness.cs'
   if($LASTEXITCODE){throw 'Harness failed'}
}
