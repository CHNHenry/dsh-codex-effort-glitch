<#
  把 dsh-codex-effort-glitch 装进某个 DSH profile（默认 desktop）。

  为什么需要它：desktop 是 Electron 应用保留的 profile，命令行
  "dsh plugin --profile desktop ..." 会被直接拒绝（"managed exclusively by the
  Electron application"）；当 DSH 的设置侧栏里没有「插件」面板时，就只能手工改
  profile 的 package.json + 建一个链接。这个脚本把那几步封装起来。

  用法：
    pwsh -File install-profile.ps1                    # 装进 desktop
    pwsh -File install-profile.ps1 -Profile tui       # 装进别的 profile
    pwsh -File install-profile.ps1 -WhatIf            # 只看要做什么，不落盘
    pwsh -File install-profile.ps1 -Uninstall         # 卸载（还原依赖与 bundles）

  做的事（每一步都会打印）：
    1. 备份 profile 的 package.json（带时间戳）
    2. 加一条 "link:" 依赖指向本插件目录
    3. 把包名追加进 dsh.profile.bundles
    4. 在 profile 的 node_modules 下建链接（Windows 用 junction，其它平台用符号链接）
    5. 校验写回的文件能解析、两项都在
  之后**完全退出并重开** DSH Desktop 才生效。
#>
[CmdletBinding()]
param(
  [string]$Profile = "desktop",
  [string]$DshHome = $(if ($env:DSH_HOME) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE ".dsh" }),
  [string]$PluginDir = "",
  [switch]$Uninstall,
  [switch]$WhatIf
)

$PackageName = "dsh-codex-effort-glitch"

if (-not $PluginDir) {
  $PluginDir = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
}

$ErrorActionPreference = "Stop"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Say($message) { Write-Host "  $message" }
function Fail($message) { Write-Host "X $message" -ForegroundColor Red; exit 1 }

Write-Host ""
Write-Host "=== dsh-codex-effort-glitch installer ===" -ForegroundColor Cyan
Say "DSH home     : $DshHome"
Say "profile      : $Profile"
Say "plugin dir   : $PluginDir"
Say "mode         : $(if ($Uninstall) { 'uninstall' } else { 'install' })"

# -- 前置检查 ---------------------------------------------------------------
$profileDir = Join-Path $DshHome (Join-Path "profiles" $Profile)
if (-not (Test-Path $profileDir)) {
  Fail "profile directory not found: $profileDir ; start DSH once for this profile first."
}
$manifestPath = Join-Path $profileDir "package.json"
if (-not (Test-Path $manifestPath)) { Fail "profile has no package.json: $manifestPath" }
if (-not $Uninstall) {
  $pluginManifest = Join-Path $PluginDir "package.json"
  if (-not (Test-Path $pluginManifest)) { Fail "plugin has no package.json: $PluginDir" }
  $plugin = Get-Content $pluginManifest -Raw -Encoding utf8 | ConvertFrom-Json
  if (-not $plugin.name) { Fail "plugin package.json has no name" }
  if (-not $plugin.dsh.bundle.patch) { Fail "plugin does not declare dsh.bundle.patch" }
}
$name = if ($Uninstall) { $PackageName } else { $plugin.name }

# -- 读 profile 清单 --------------------------------------------------------
$raw = Get-Content $manifestPath -Raw -Encoding utf8
try { $manifest = $raw | ConvertFrom-Json } catch { Fail "profile package.json parse failed: $($_.Exception.Message)" }
if (-not $manifest.PSObject.Properties["dependencies"]) {
  $manifest | Add-Member -NotePropertyName dependencies -NotePropertyValue ([pscustomobject]@{}) -Force
}
if (-not $manifest.PSObject.Properties["dsh"]) {
  $manifest | Add-Member -NotePropertyName dsh -NotePropertyValue ([pscustomobject]@{}) -Force
}

$depSpec = "link:" + ($PluginDir -replace "\\", "/")
if ($Uninstall) {
  if ($manifest.dependencies.PSObject.Properties[$name]) { $manifest.dependencies.PSObject.Properties.Remove($name) }
  $bundles = @($manifest.dsh.profile.bundles | Where-Object { $_ -ne $name })
} else {
  $manifest.dependencies | Add-Member -NotePropertyName $name -NotePropertyValue $depSpec -Force
  $bundles = @($manifest.dsh.profile.bundles)
  if ($bundles -notcontains $name) { $bundles += $name }
}
if (-not $manifest.dsh.PSObject.Properties["profile"]) {
  $manifest.dsh | Add-Member -NotePropertyName profile -NotePropertyValue ([pscustomobject]@{}) -Force
}
$manifest.dsh.profile | Add-Member -NotePropertyName bundles -NotePropertyValue $bundles -Force

$json = $manifest | ConvertTo-Json -Depth 20
try { $null = $json | ConvertFrom-Json } catch { Fail "pre-write validation failed (nothing written): $($_.Exception.Message)" }

Write-Host ""
Write-Host "--- changes to write ---"
Say "dependencies[name=$name] = $(if ($Uninstall) { '(removed)' } else { $depSpec })"
Say "dsh.profile.bundles  = $($bundles -join ', ')"

if ($WhatIf) { Write-Host ""; Write-Host "(-WhatIf: nothing written)" -ForegroundColor Yellow; exit 0 }

# -- 备份 + 落盘 ------------------------------------------------------------
$backup = "$manifestPath.bak-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
Copy-Item $manifestPath $backup -Force
Say ""
Say "backup: $backup"
# 必须写成**无 BOM** 的 UTF-8：Node/pnpm 的 JSON.parse 遇到 BOM 会直接失败
[System.IO.File]::WriteAllText($manifestPath, $json, $utf8NoBom)
$writtenInfo = Get-Item $manifestPath
Say ("written: {0} ({1} bytes, {2})" -f $manifestPath, $writtenInfo.Length, $writtenInfo.LastWriteTime)
$readBack = [System.IO.File]::ReadAllText($manifestPath)
if ($readBack.IndexOf($name) -lt 0) { Fail "write did not take effect (file look unchanged): $manifestPath" }

# -- 链接 -------------------------------------------------------------------
$modulesDir = Join-Path $profileDir "node_modules"
$linkPath = Join-Path $modulesDir $name
if ($Uninstall) {
  if (Test-Path $linkPath) {
    # 只删链接本体：junction 必须用 rmdir，Remove-Item -Recurse 会顺着链接删到插件目录里去
    if ($env:OS -eq "Windows_NT") { cmd /c rmdir "$linkPath" | Out-Null } else { Remove-Item $linkPath -Force }
    Say "removed link: $linkPath"
  }
} else {
  New-Item -ItemType Directory -Force -Path $modulesDir | Out-Null
  if (Test-Path $linkPath) { Say "link already exists, skipped: $linkPath" }
  elseif ($env:OS -eq "Windows_NT") {
    cmd /c mklink /J "$linkPath" "$PluginDir" | Out-Null
    Say "junction created: $linkPath -> $PluginDir"
  } else {
    New-Item -ItemType SymbolicLink -Path $linkPath -Target $PluginDir | Out-Null
    Say "symlink created: $linkPath -> $PluginDir"
  }
}

# -- 校验 -------------------------------------------------------------------
$check = Get-Content $manifestPath -Raw -Encoding utf8 | ConvertFrom-Json
$okDep = if ($Uninstall) { -not $check.dependencies.PSObject.Properties[$name] } else { $check.dependencies.PSObject.Properties[$name].Value -eq $depSpec }
$okBundle = if ($Uninstall) { @($check.dsh.profile.bundles) -notcontains $name } else { @($check.dsh.profile.bundles) -contains $name }
$okLink = if ($Uninstall) { -not (Test-Path $linkPath) } else { Test-Path $linkPath }
Write-Host ""
Write-Host "--- verify ---"
Say "dependencies : $(if ($okDep) { 'OK' } else { 'FAIL' })"
Say "bundles      : $(if ($okBundle) { 'OK' } else { 'FAIL' })"
Say "node_modules : $(if ($okLink) { 'OK' } else { 'FAIL' })"
if (-not ($okDep -and $okBundle -and $okLink)) { Fail "verification failed, restore from: $backup" }

if ($Uninstall) {
  Write-Host ""
  Write-Host "Uninstalled. Fully quit and reopen DSH Desktop to take effect." -ForegroundColor Green
  Write-Host ""
} else {
  Write-Host ""
  Write-Host "Installed. Fully quit and reopen DSH Desktop (closing the window is not enough)." -ForegroundColor Green
  Write-Host "After restart, the effort text on the model button (and in the Effort menu row) will glitch." -ForegroundColor Green
  Write-Host ""
}
