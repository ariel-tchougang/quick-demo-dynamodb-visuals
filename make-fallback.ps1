# Regenerates the fallback screenshots (fallback/<lang>/NN-<page>.png): the overview and every
# scene, default controls, already played. Uses headless Edge, or Chrome if Edge is missing.
#   powershell -ExecutionPolicy Bypass -File .\make-fallback.ps1
#   powershell -ExecutionPolicy Bypass -File .\make-fallback.ps1 -Theme dark -Width 1920

param(
  [ValidateSet('light', 'dark')] [string] $Theme = 'light',
  [int] $Width = 1366,
  [int] $Height = 1500,
  [string[]] $Only = @()
)

$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$browser = @(
  "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
  "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $browser) { throw 'Neither Edge nor Chrome found.' }

$pages = 'overview', 'keys', 'design', 'consistency', 'units', 'modes', 'burst', 'lsi', 'gsi', 'scan', 'parallel', 'dax', 'streams'
$page = 'file:///' + ((Join-Path $here 'index.html') -replace '\\', '/')
$profile = Join-Path $env:TEMP 'ddb-visually-headless'

foreach ($lang in 'en', 'fr') {
  $out = Join-Path $here "fallback\$lang"
  New-Item -ItemType Directory -Force $out | Out-Null
  for ($i = 0; $i -lt $pages.Count; $i++) {
    if ($Only.Count -and $Only -notcontains $pages[$i]) { continue }
    $name = '{0:D2}-{1}.png' -f $i, $pages[$i]
    $url = "$page`?run=1&theme=$Theme&lang=$lang#$($pages[$i])"
    $arguments = @('--headless=new', '--disable-gpu', '--hide-scrollbars', "--user-data-dir=$profile",
      "--window-size=$Width,$Height", '--virtual-time-budget=3000', "--screenshot=$(Join-Path $out $name)", "`"$url`"")
    # The browser logs harmless errors to the console; redirecting them makes -Wait hang for ~1 min per shot.
    Start-Process -FilePath $browser -ArgumentList $arguments -Wait -NoNewWindow
    Write-Host "fallback\$lang\$name"
  }
}
