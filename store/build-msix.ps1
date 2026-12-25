# Packs the release exe into an unsigned MSIX. Microsoft signs it when it is submitted to the Store.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent

# Store identity from Partner Center > Product identity (public values, they ship inside the package).
# A repository variable with the same name overrides any of them.
function Pick($value, $default) { if ($value) { $value } else { $default } }
$name = Pick $env:MSIX_IDENTITY_NAME 'Pinchezmedia254.Titanicescapesurvival'
$publisher = Pick $env:MSIX_PUBLISHER 'CN=7C4B5718-ABC5-44CF-90A7-C6509421DA7E'
$display = Pick $env:MSIX_PUBLISHER_DISPLAY 'Pinchezmedia254'
# must be exactly a name reserved in Partner Center
$title = Pick $env:MSIX_DISPLAY_NAME 'Titanic Escape Simulator'
$version = (Get-Content "$root/package.json" -Raw | ConvertFrom-Json).version + '.0'
$exe = "$root/src-tauri/target/release/titanic-escape.exe"
if (-not (Test-Path $exe)) { throw "Missing $exe. Run: npx tauri build --no-bundle" }

$stage = "$root/out/stage"
Remove-Item "$root/out" -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force "$stage/Assets" | Out-Null
Copy-Item $exe $stage
Copy-Item "$root/store/assets/*.png" "$stage/Assets"

$esc = { param($s) [System.Security.SecurityElement]::Escape($s) }
(Get-Content "$root/store/AppxManifest.xml" -Raw).
  Replace('__TITLE__', (& $esc $title.Trim())).
  Replace('__NAME__', (& $esc $name.Trim())).
  Replace('__PUBLISHER_DISPLAY__', (& $esc $display.Trim())).
  Replace('__PUBLISHER__', (& $esc $publisher.Trim())).
  Replace('__VERSION__', $version) | Set-Content "$stage/AppxManifest.xml" -Encoding utf8

$sdk = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin\10.*\x64\makeappx.exe" |
  Sort-Object { [version]$_.Directory.Parent.Name } | Select-Object -Last 1
if (-not $sdk) { throw 'makeappx.exe not found (Windows SDK missing)' }
$kit = $sdk.Directory.FullName

# makepri lets Windows find the targetsize icon variants
& "$kit\makepri.exe" createconfig /cf "$root/out/priconfig.xml" /dq en-US /o
if ($LASTEXITCODE) { throw 'makepri createconfig failed' }
& "$kit\makepri.exe" new /pr $stage /cf "$root/out/priconfig.xml" /mn "$stage/AppxManifest.xml" /of "$stage/resources.pri" /o
if ($LASTEXITCODE) { throw 'makepri new failed' }

$msix = "$root/out/TitanicEscapeSimulator_${version}_x64.msix"
& $sdk.FullName pack /d $stage /p $msix /o
if ($LASTEXITCODE) { throw 'makeappx pack failed' }
Write-Host "Built $msix"
