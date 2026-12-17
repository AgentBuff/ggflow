# Optional local diagnostics, standard user. Never requests a login, opens
# a page, presses a control, or prints UI text, identifiers, file paths or URLs.
[CmdletBinding()]
param([switch]$Flow)
$ErrorActionPreference = 'Stop'
if ($env:OS -ne 'Windows_NT' -or -not [Environment]::Is64BitOperatingSystem) {
    throw 'The Windows x64 preview needs a 64-bit Windows system.'
}
$dir = Join-Path $PSScriptRoot 'dist'
$win = Join-Path $dir 'windows'
$ui = Join-Path $win 'flow-ui.exe'
$media = Join-Path $win 'flow-media.exe'
foreach ($file in @($ui, $media, (Join-Path $dir 'server.cjs'), (Join-Path $dir 'app.html'))) {
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw 'Incomplete package. Extract the entire ZIP.' }
}
function Test-CraftFlowComponent([string]$File, [string]$Label) {
    $output = & $File '--self-test'
    if ($LASTEXITCODE -ne 0 -or ($output | ConvertFrom-Json).ok -ne $true) {
        throw "$Label check failed. Check system components and app permissions."
    }
    Write-Output "$Label OK"
}
Test-CraftFlowComponent $ui 'UI Automation'
Test-CraftFlowComponent $media 'Media Foundation'
if (-not $Flow) { return }

$process = New-Object System.Diagnostics.Process
$process.StartInfo.FileName = $ui
$process.StartInfo.Arguments = '--stdio'
$process.StartInfo.UseShellExecute = $false
$process.StartInfo.RedirectStandardInput = $true
$process.StartInfo.RedirectStandardOutput = $true
$process.StartInfo.StandardOutputEncoding = [Text.Encoding]::UTF8
$process.StartInfo.CreateNoWindow = $true
function Read-CraftFlowControls([string]$Command, [string[]]$Fields) {
    $line = $Command
    foreach ($value in $Fields) {
        $line += "`t" + [BitConverter]::ToString([Text.Encoding]::UTF8.GetBytes($value)).Replace('-','')
    }
    $process.StandardInput.WriteLine($line)
    $process.StandardInput.Flush()
    $task = $process.StandardOutput.ReadLineAsync()
    if (-not $task.Wait(15000)) { throw 'UI Automation read timed out.' }
    try { $reply = $task.Result | ConvertFrom-Json } catch { throw 'Invalid component reply.' }
    if (-not $reply -or $reply.error) { throw 'Could not read the selected project. Check Chrome and retry.' }
    return $reply
}
if (-not $process.Start()) { throw 'Cannot start UI Automation.' }
try {
    $result = Read-CraftFlowControls 'windows' @()
    $selected = @($result.windows | Where-Object { $_.front -and -not $_.minimized -and $_.url -match '^https://flow\.google\.com/(u/[0-9]+/)?project/[0-9a-f-]{36}/?$' })
    if ($selected.Count -ne 1) { throw 'Select a Flow project in the front Chrome window and try again.' }
    $w = $selected[0]
    $page = Read-CraftFlowControls 'snapshot' @($w.pid, $w.window, $w.doc, $w.url)
    $controls = @($page.nodes)
    $checks = [ordered]@{
        Heading = @($controls | Where-Object { $_.heading -or $_.aria -eq 'heading' }).Count
        Prompt = @($controls | Where-Object { ($_.role -eq 'Edit' -or $_.aria -eq 'textbox') -and $null -ne $_.value }).Count
        Buttons = @($controls | Where-Object { $_.role -eq 'Button' }).Count
    }
    foreach ($item in $checks.GetEnumerator()) { Write-Output ("{0} {1}" -f $item.Key,$item.Value) }
    if ($checks.Heading -ne 1 -or $checks.Prompt -ne 1 -or $checks.Buttons -lt 2) {
        throw 'Project controls incomplete. No action was taken.'
    }
    Write-Output 'Selected project controls visible. Check account and cost separately inside Craft Flow.'
} finally {
    if (-not $process.HasExited) {
        $process.StandardInput.Close()
        if (-not $process.WaitForExit(1500)) { $process.Kill() }
    }
    $process.Dispose()
}
