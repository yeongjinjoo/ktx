$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$programDir = Join-Path $PSScriptRoot '자리봄'
$compiler = Join-Path $env:windir 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $compiler /nologo /target:winexe /platform:x64 /codepage:65001 /optimize+ "/out:$programDir/자리봄.exe" "/reference:$programDir/Microsoft.Web.WebView2.Core.dll" "/reference:$programDir/Microsoft.Web.WebView2.WinForms.dll" /reference:System.Web.Extensions.dll /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "Program.cs"
if ($LASTEXITCODE -ne 0) { throw '컴파일 오류' }
