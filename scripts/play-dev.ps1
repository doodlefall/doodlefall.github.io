# Starts Gravity Sketch for editing: serves it with dev/serve.py, which turns caching off and lets the level
# editor save levels/<id>.json, and opens it in a new Chrome tab. The server keeps running in the background;
# stop it with -Stop. -Page opens a page of the game's folder instead, e.g. -Page dev/levelai.html (rating
# generated levels).
param([switch]$Stop, [string]$Page = '')

$ErrorActionPreference = 'Stop'
$port = 8137
$gameDir = Split-Path $PSScriptRoot -Parent
$url = "http://localhost:$port/$Page"

function Test-GameServer {
    try {
        $client = [System.Net.Sockets.TcpClient]::new()
        $ok = $client.ConnectAsync('127.0.0.1', $port).Wait(300)
        $client.Dispose()
        return $ok
    } catch { return $false }
}

if ($Stop) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
        ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
    return
}

if (-not (Test-GameServer)) {
    $python = (Get-Command pythonw -ErrorAction SilentlyContinue).Source
    if (-not $python) { $python = (Get-Command python).Source }
    Start-Process -FilePath $python -WindowStyle Hidden `
        -WorkingDirectory $gameDir -ArgumentList "`"$gameDir\dev\serve.py`"", $port
    $deadline = (Get-Date).AddSeconds(10)
    while (-not (Test-GameServer)) {
        if ((Get-Date) -gt $deadline) { throw "The game server did not start on port $port." }
        Start-Sleep -Milliseconds 150
    }
}

$chrome = @(
    (Get-ItemProperty 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe' -ErrorAction SilentlyContinue).'(default)',
    (Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe' -ErrorAction SilentlyContinue).'(default)',
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1

if ($chrome) {
    # With Chrome already open this adds a tab to its window; otherwise Chrome starts on the game
    Start-Process -FilePath $chrome -ArgumentList '--new-tab', $url
} else {
    Start-Process $url
}
