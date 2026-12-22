export function buildWindowsAgentBat(): string {
  const psScript = String.raw`
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName System.Windows.Forms

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class AimNativeInput {
  [DllImport("user32.dll")]
  public static extern bool SetProcessDPIAware();

  [DllImport("user32.dll")]
  public static extern bool SetCursorPos(int X, int Y);

  [DllImport("user32.dll")]
  public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);

  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern short VkKeyScanW(char ch);

  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT {
    public uint type;
    public INPUTUNION u;
  }

  [StructLayout(LayoutKind.Explicit)]
  public struct INPUTUNION {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
    [FieldOffset(0)] public HARDWAREINPUT hi;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public UIntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public UIntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct HARDWAREINPUT {
    public uint uMsg;
    public ushort wParamL;
    public ushort wParamH;
  }

  [DllImport("user32.dll", SetLastError = true)]
  public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

  public const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
  public const uint MOUSEEVENTF_LEFTUP = 0x0004;
  public const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
  public const uint MOUSEEVENTF_RIGHTUP = 0x0010;
  public const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
  public const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
  public const uint MOUSEEVENTF_WHEEL = 0x0800;
  public const uint MOUSEEVENTF_HWHEEL = 0x01000;

  public const uint KEYEVENTF_KEYUP = 0x0002;
  public const uint KEYEVENTF_UNICODE = 0x0004;

  public static void SendUnicodeChar(char ch) {
    INPUT[] inputs = new INPUT[2];
    inputs[0].type = 1;
    inputs[0].u.ki.wVk = 0;
    inputs[0].u.ki.wScan = (ushort)ch;
    inputs[0].u.ki.dwFlags = KEYEVENTF_UNICODE;

    inputs[1].type = 1;
    inputs[1].u.ki.wVk = 0;
    inputs[1].u.ki.wScan = (ushort)ch;
    inputs[1].u.ki.dwFlags = KEYEVENTF_UNICODE | KEYEVENTF_KEYUP;

    SendInput(2, inputs, Marshal.SizeOf(typeof(INPUT)));
  }
}
"@

[void][AimNativeInput]::SetProcessDPIAware()

$SpecialVkMap = @{
  'Enter' = 0x0D; 'Return' = 0x0D;
  'Backspace' = 0x08;
  'Tab' = 0x09;
  'Escape' = 0x1B; 'Esc' = 0x1B;
  'Space' = 0x20; ' ' = 0x20;
  'Shift' = 0x10; 'ShiftLeft' = 0x10; 'ShiftRight' = 0x10;
  'Control' = 0x11; 'Ctrl' = 0x11; 'ControlLeft' = 0x11; 'ControlRight' = 0x11;
  'Alt' = 0x12; 'AltLeft' = 0x12; 'AltRight' = 0x12;
  'Meta' = 0x5B; 'OS' = 0x5B; 'Win' = 0x5B; 'MetaLeft' = 0x5B; 'MetaRight' = 0x5C;
  'CapsLock' = 0x14;
  'PageUp' = 0x21; 'PageDown' = 0x22;
  'End' = 0x23; 'Home' = 0x24;
  'ArrowLeft' = 0x25; 'ArrowUp' = 0x26; 'ArrowRight' = 0x27; 'ArrowDown' = 0x28;
  'PrintScreen' = 0x2C; 'Insert' = 0x2D; 'Delete' = 0x2E;
  'ContextMenu' = 0x5D;
  'F1' = 0x70; 'F2' = 0x71; 'F3' = 0x72; 'F4' = 0x73;
  'F5' = 0x74; 'F6' = 0x75; 'F7' = 0x76; 'F8' = 0x77;
  'F9' = 0x78; 'F10' = 0x79; 'F11' = 0x7A; 'F12' = 0x7B
}

$script:TargetBounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds

function Update-TargetScreenBounds([int]$hintW, [int]$hintH) {
  if ($hintW -le 0 -or $hintH -le 0) {
    $script:TargetBounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    return
  }
  $allScreens = [System.Windows.Forms.Screen]::AllScreens
  $best = $null
  $bestDiff = [double]::MaxValue
  $hintAspect = [double]$hintW / [double]$hintH
  foreach ($scr in $allScreens) {
    $b = $scr.Bounds
    if ($b.Width -eq $hintW -and $b.Height -eq $hintH) {
      $script:TargetBounds = $b
      return
    }
    $diff = [Math]::Abs(($b.Width / [Math]::Max(1.0, [double]$b.Height)) - $hintAspect)
    if ($diff -lt $bestDiff) {
      $bestDiff = $diff
      $best = $b
    }
  }
  $virt = [System.Windows.Forms.SystemInformation]::VirtualScreen
  if ($virt.Width -eq $hintW -and $virt.Height -eq $hintH) {
    $script:TargetBounds = $virt
    return
  }
  if ($null -ne $best) {
    $script:TargetBounds = $best
  } else {
    $script:TargetBounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  }
}

function Get-VirtualScreenPoint([double]$xRatio, [double]$yRatio) {
  $bounds = $script:TargetBounds
  if ($null -eq $bounds) {
    $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  }
  $xr = [Math]::Max(0.0, [Math]::Min(1.0, $xRatio))
  $yr = [Math]::Max(0.0, [Math]::Min(1.0, $yRatio))
  $px = [int][Math]::Round($bounds.X + ($xr * [Math]::Max(1, $bounds.Width - 1)))
  $py = [int][Math]::Round($bounds.Y + ($yr * [Math]::Max(1, $bounds.Height - 1)))
  return @{ x = $px; y = $py }
}

function Invoke-MouseDownFlag([int]$button) {
  switch ($button) {
    2 { return [AimNativeInput]::MOUSEEVENTF_RIGHTDOWN }
    1 { return [AimNativeInput]::MOUSEEVENTF_MIDDLEDOWN }
    default { return [AimNativeInput]::MOUSEEVENTF_LEFTDOWN }
  }
}

function Invoke-MouseUpFlag([int]$button) {
  switch ($button) {
    2 { return [AimNativeInput]::MOUSEEVENTF_RIGHTUP }
    1 { return [AimNativeInput]::MOUSEEVENTF_MIDDLEUP }
    default { return [AimNativeInput]::MOUSEEVENTF_LEFTUP }
  }
}

function Resolve-VirtualKey([string]$keyName) {
  if ([string]::IsNullOrEmpty($keyName)) { return $null }
  if ($SpecialVkMap.ContainsKey($keyName)) {
    return @{ vk = [byte]$SpecialVkMap[$keyName]; needShift = $false; unicode = $false }
  }
  if ($keyName.Length -eq 1) {
    $ch = [char]$keyName[0]
    $res = [AimNativeInput]::VkKeyScanW($ch)
    if ($res -eq -1) {
      return @{ vk = 0; needShift = $false; unicode = $true; ch = $ch }
    }
    $vk = [byte]($res -band 0xFF)
    $shiftState = ($res -shr 8) -band 0xFF
    if (($shiftState -band 6) -ne 0) {
      return @{ vk = 0; needShift = $false; unicode = $true; ch = $ch }
    }
    return @{ vk = $vk; needShift = (($shiftState -band 1) -ne 0); unicode = $false; ch = $ch }
  }
  return $null
}

function Send-KeyCombo([object]$msg) {
  $keyName = [string]$msg.key
  $hasCtrl = [bool]$msg.ctrlKey
  $hasAlt = [bool]$msg.altKey
  $hasShift = [bool]$msg.shiftKey
  $hasMeta = [bool]$msg.metaKey

  $resolved = Resolve-VirtualKey $keyName
  if ($null -eq $resolved) { return }

  if ($resolved.unicode -and -not $hasCtrl -and -not $hasAlt -and -not $hasMeta) {
    [AimNativeInput]::SendUnicodeChar($resolved.ch)
    return
  }

  $vk = [byte]$resolved.vk
  if ($vk -eq 0) { return }

  $mods = New-Object System.Collections.Generic.List[byte]
  if ($hasCtrl) { $mods.Add(0x11) }
  if ($hasAlt) { $mods.Add(0x12) }
  if ($hasMeta) { $mods.Add(0x5B) }
  if ($hasShift -or $resolved.needShift) { $mods.Add(0x10) }

  foreach ($m in $mods) {
    [AimNativeInput]::keybd_event($m, 0, 0, [UIntPtr]::Zero)
  }
  [AimNativeInput]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds 5
  [AimNativeInput]::keybd_event($vk, 0, [AimNativeInput]::KEYEVENTF_KEYUP, [UIntPtr]::Zero)
  for ($i = $mods.Count - 1; $i -ge 0; $i--) {
    [AimNativeInput]::keybd_event($mods[$i], 0, [AimNativeInput]::KEYEVENTF_KEYUP, [UIntPtr]::Zero)
  }
}

function Send-TextString([string]$text) {
  if ([string]::IsNullOrEmpty($text)) { return }
  foreach ($ch in $text.ToCharArray()) {
    if ($ch -eq [char]13) { continue }
    if ($ch -eq [char]10) {
      [AimNativeInput]::keybd_event(0x0D, 0, 0, [UIntPtr]::Zero)
      [AimNativeInput]::keybd_event(0x0D, 0, [AimNativeInput]::KEYEVENTF_KEYUP, [UIntPtr]::Zero)
    } else {
      [AimNativeInput]::SendUnicodeChar($ch)
    }
  }
}

function Send-ShortcutKeys([string[]]$keys) {
  if ($null -eq $keys -or $keys.Count -eq 0) { return }
  $vks = New-Object System.Collections.Generic.List[byte]
  foreach ($k in $keys) {
    $res = Resolve-VirtualKey $k
    if ($null -ne $res -and $res.vk -ne 0) {
      $vks.Add([byte]$res.vk)
    }
  }
  foreach ($vk in $vks) {
    [AimNativeInput]::keybd_event($vk, 0, 0, [UIntPtr]::Zero)
  }
  Start-Sleep -Milliseconds 15
  for ($i = $vks.Count - 1; $i -ge 0; $i--) {
    [AimNativeInput]::keybd_event($vks[$i], 0, [AimNativeInput]::KEYEVENTF_KEYUP, [UIntPtr]::Zero)
  }
}

function Send-WsText([System.Net.Sockets.NetworkStream]$stream, [string]$text) {
  $payload = [System.Text.Encoding]::UTF8.GetBytes($text)
  $len = $payload.Length
  if ($len -lt 126) {
    $frame = New-Object byte[] (2 + $len)
    $frame[0] = 0x81
    $frame[1] = [byte]$len
    [Array]::Copy($payload, 0, $frame, 2, $len)
  } else {
    $frame = New-Object byte[] (4 + $len)
    $frame[0] = 0x81
    $frame[1] = 126
    $frame[2] = [byte](($len -shr 8) -band 0xFF)
    $frame[3] = [byte]($len -band 0xFF)
    [Array]::Copy($payload, 0, $frame, 4, $len)
  }
  $stream.Write($frame, 0, $frame.Length)
}

function Send-WsPong([System.Net.Sockets.NetworkStream]$stream, [byte[]]$payload) {
  $len = [Math]::Min(125, $payload.Length)
  $frame = New-Object byte[] (2 + $len)
  $frame[0] = 0x8A
  $frame[1] = [byte]$len
  if ($len -gt 0) { [Array]::Copy($payload, 0, $frame, 2, $len) }
  $stream.Write($frame, 0, $frame.Length)
}

function Read-Exact([System.Net.Sockets.NetworkStream]$stream, [int]$count) {
  $buf = New-Object byte[] $count
  $offset = 0
  while ($offset -lt $count) {
    $read = $stream.Read($buf, $offset, $count - $offset)
    if ($read -le 0) { return $null }
    $offset += $read
  }
  return $buf
}

function Read-WsFrame([System.Net.Sockets.NetworkStream]$stream) {
  $hdr = Read-Exact $stream 2
  if ($null -eq $hdr) { return $null }
  $opcode = $hdr[0] -band 0x0F
  $masked = ($hdr[1] -band 0x80) -ne 0
  [long]$payloadLen = $hdr[1] -band 0x7F
  if ($payloadLen -eq 126) {
    $ext = Read-Exact $stream 2
    if ($null -eq $ext) { return $null }
    $payloadLen = ([int]$ext[0] -shl 8) -bor [int]$ext[1]
  } elseif ($payloadLen -eq 127) {
    $ext = Read-Exact $stream 8
    if ($null -eq $ext) { return $null }
    $payloadLen = ([long]$ext[4] -shl 24) -bor ([long]$ext[5] -shl 16) -bor ([long]$ext[6] -shl 8) -bor [long]$ext[7]
  }
  $maskKey = $null
  if ($masked) {
    $maskKey = Read-Exact $stream 4
    if ($null -eq $maskKey) { return $null }
  }
  $data = New-Object byte[] $payloadLen
  if ($payloadLen -gt 0) {
    $data = Read-Exact $stream ([int]$payloadLen)
    if ($null -eq $data) { return $null }
    if ($masked -and $null -ne $maskKey) {
      for ($i = 0; $i -lt $payloadLen; $i++) {
        $data[$i] = $data[$i] -bxor $maskKey[$i % 4]
      }
    }
  }
  return @{ opcode = $opcode; data = $data }
}

$port = 47892
$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $port)
$listener.Start()

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Aston Inn Mataram - Remote Control OS Agent (Windows)" -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " Status  : AKTIF di ws://127.0.0.1:$port" -ForegroundColor Green
Write-Host " Fungsi  : Kendali penuh Mouse, Keyboard, & Clipboard Windows"
Write-Host " Catatan : Biarkan jendela ini tetap terbuka selama remote."
Write-Host ""

try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    $client.NoDelay = $true
    $stream = $client.GetStream()
    try {
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
      $reqLines = New-Object System.Collections.Generic.List[string]
      while ($true) {
        $line = $reader.ReadLine()
        if ($null -eq $line -or $line -eq '') { break }
        $reqLines.Add($line)
      }

      $wsKey = $null
      foreach ($l in $reqLines) {
        if ($l -match '^Sec-WebSocket-Key:\s*(.+)$') {
          $wsKey = $Matches[1].Trim()
        }
      }

      if ([string]::IsNullOrEmpty($wsKey)) {
        $crlf = ([string][char]13) + ([string][char]10)
        $body = '{"ok":true,"platform":"windows","agent":"aim-remote-control"}'
        $resp = "HTTP/1.1 200 OK" + $crlf + "Access-Control-Allow-Origin: *" + $crlf + "Content-Type: application/json" + $crlf + "Content-Length: " + $body.Length + $crlf + "Connection: close" + $crlf + $crlf + $body
        $respBytes = [System.Text.Encoding]::UTF8.GetBytes($resp)
        $stream.Write($respBytes, 0, $respBytes.Length)
        $client.Close()
        continue
      }

      $crlf = ([string][char]13) + ([string][char]10)
      $acceptSrc = $wsKey + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
      $sha1 = [System.Security.Cryptography.SHA1]::Create()
      $acceptHash = [Convert]::ToBase64String($sha1.ComputeHash([System.Text.Encoding]::ASCII.GetBytes($acceptSrc)))
      $handshake = "HTTP/1.1 101 Switching Protocols" + $crlf + "Upgrade: websocket" + $crlf + "Connection: Upgrade" + $crlf + "Sec-WebSocket-Accept: " + $acceptHash + $crlf + $crlf
      $hsBytes = [System.Text.Encoding]::ASCII.GetBytes($handshake)
      $stream.Write($hsBytes, 0, $hsBytes.Length)

      $screenBounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
      $readyJson = (@{
        type = 'agent-ready'
        platform = 'windows'
        screenWidth = $screenBounds.Width
        screenHeight = $screenBounds.Height
      } | ConvertTo-Json -Compress)
      Send-WsText $stream $readyJson
      Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Browser host terhubung - kendali OS siap." -ForegroundColor Green

      while ($client.Connected) {
        $frame = Read-WsFrame $stream
        if ($null -eq $frame) { break }
        if ($frame.opcode -eq 8) { break }
        if ($frame.opcode -eq 9) { Send-WsPong $stream $frame.data; continue }
        if ($frame.opcode -ne 1) { continue }

        $rawJson = [System.Text.Encoding]::UTF8.GetString($frame.data)
        try {
          $msg = $rawJson | ConvertFrom-Json
        } catch {
          continue
        }

        $t = [string]$msg.type
        if ($t -eq 'ping') {
          Send-WsText $stream '{"type":"pong"}'
          continue
        }

        try {
          if ($t -eq 'move') {
            $pt = Get-VirtualScreenPoint ([double]$msg.xRatio) ([double]$msg.yRatio)
            [void][AimNativeInput]::SetCursorPos($pt.x, $pt.y)
          } elseif ($t -eq 'screen-hint') {
            Update-TargetScreenBounds ([int]$msg.width) ([int]$msg.height)
          } elseif ($t -eq 'mousedown') {
            $pt = Get-VirtualScreenPoint ([double]$msg.xRatio) ([double]$msg.yRatio)
            [void][AimNativeInput]::SetCursorPos($pt.x, $pt.y)
            $btn = if ($null -ne $msg.button) { [int]$msg.button } else { 0 }
            [AimNativeInput]::mouse_event((Invoke-MouseDownFlag $btn), 0, 0, 0, [UIntPtr]::Zero)
          } elseif ($t -eq 'mouseup') {
            $pt = Get-VirtualScreenPoint ([double]$msg.xRatio) ([double]$msg.yRatio)
            [void][AimNativeInput]::SetCursorPos($pt.x, $pt.y)
            $btn = if ($null -ne $msg.button) { [int]$msg.button } else { 0 }
            [AimNativeInput]::mouse_event((Invoke-MouseUpFlag $btn), 0, 0, 0, [UIntPtr]::Zero)
          } elseif ($t -eq 'click') {
            $pt = Get-VirtualScreenPoint ([double]$msg.xRatio) ([double]$msg.yRatio)
            [void][AimNativeInput]::SetCursorPos($pt.x, $pt.y)
            $btn = if ($null -ne $msg.button) { [int]$msg.button } else { 0 }
            [AimNativeInput]::mouse_event((Invoke-MouseDownFlag $btn), 0, 0, 0, [UIntPtr]::Zero)
            Start-Sleep -Milliseconds 10
            [AimNativeInput]::mouse_event((Invoke-MouseUpFlag $btn), 0, 0, 0, [UIntPtr]::Zero)
          } elseif ($t -eq 'dblclick') {
            $pt = Get-VirtualScreenPoint ([double]$msg.xRatio) ([double]$msg.yRatio)
            [void][AimNativeInput]::SetCursorPos($pt.x, $pt.y)
            for ($k = 0; $k -lt 2; $k++) {
              [AimNativeInput]::mouse_event([AimNativeInput]::MOUSEEVENTF_LEFTDOWN, 0, 0, 0, [UIntPtr]::Zero)
              Start-Sleep -Milliseconds 10
              [AimNativeInput]::mouse_event([AimNativeInput]::MOUSEEVENTF_LEFTUP, 0, 0, 0, [UIntPtr]::Zero)
              Start-Sleep -Milliseconds 35
            }
          } elseif ($t -eq 'scroll') {
            if ($null -ne $msg.deltaY -and [double]$msg.deltaY -ne 0) {
              $dy = [double]$msg.deltaY
              $scaled = [int][Math]::Round(-$dy * 2.0)
              if ($scaled -eq 0) { $scaled = [int](-[Math]::Sign($dy) * 40) }
              $wheel = [Math]::Max(-360, [Math]::Min(360, $scaled))
              [AimNativeInput]::mouse_event([AimNativeInput]::MOUSEEVENTF_WHEEL, 0, 0, $wheel, [UIntPtr]::Zero)
            }
            if ($null -ne $msg.deltaX -and [double]$msg.deltaX -ne 0) {
              $dx = [double]$msg.deltaX
              $scaledX = [int][Math]::Round($dx * 2.0)
              if ($scaledX -eq 0) { $scaledX = [int]([Math]::Sign($dx) * 40) }
              $hwheel = [Math]::Max(-360, [Math]::Min(360, $scaledX))
              [AimNativeInput]::mouse_event([AimNativeInput]::MOUSEEVENTF_HWHEEL, 0, 0, $hwheel, [UIntPtr]::Zero)
            }
          } elseif ($t -eq 'text') {
            Send-TextString ([string]$msg.text)
          } elseif ($t -eq 'keydown') {
            Send-KeyCombo $msg
          } elseif ($t -eq 'shortcut') {
            if ($null -ne $msg.keys) {
              Send-ShortcutKeys ([string[]]$msg.keys)
            }
          } elseif ($t -eq 'clipboard' -and -not [string]::IsNullOrEmpty([string]$msg.text)) {
            try {
              [System.Windows.Forms.Clipboard]::SetText([string]$msg.text)
            } catch {}
          }
        } catch {
          # Ignore single malformed input event without disconnecting host socket
        }
      }
    } catch {
      Write-Host "Koneksi browser host terputus." -ForegroundColor DarkGray
    } finally {
      try { $client.Close() } catch {}
    }
  }
} finally {
  $listener.Stop()
}
`.trimStart();

  const batHeader = [
    '@echo off',
    'title Aston Inn Mataram - Remote Control OS Agent',
    'set "AIM_SELF=%~f0"',
    'powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -STA -Command "$lines = [IO.File]::ReadAllLines($env:AIM_SELF); $code = ($lines[6..($lines.Length - 1)] -join [Environment]::NewLine); Invoke-Expression $code"',
    'pause',
    'exit /b',
  ];

  return `${batHeader.join('\r\n')}\r\n${psScript.replace(/\r?\n/g, '\r\n')}`;
}

export function buildCrossPlatformAgentMjs(): string {
  return [
    '#!/usr/bin/env node',
    '/**',
    ' * Aston Inn Mataram - Cross-Platform Local OS Remote Control Agent',
    ' * Jalankan di PC Host: node aston-remote-agent.mjs',
    ' * Mendukung macOS (cliclick/osascript) & Linux (xdotool/xclip).',
    ' * Untuk Windows, disarankan memakai Aston-Remote-Control-Agent.bat (tanpa Node).',
    ' */',
    "import crypto from 'node:crypto';",
    "import http from 'node:http';",
    "import os from 'node:os';",
    "import { execFile } from 'node:child_process';",
    '',
    'const PORT = 47892;',
    'const PLATFORM = os.platform();',
    '',
    'let screenW = 1920;',
    'let screenH = 1080;',
    '',
    'function runCmd(cmd, args) {',
    '  return new Promise((resolve) => {',
    "    execFile(cmd, args, { timeout: 2500 }, (_err, stdout) => resolve((stdout || '').trim()));",
    '  });',
    '}',
    '',
    'async function detectScreenSize() {',
    "  if (PLATFORM === 'linux') {",
    "    const out = await runCmd('xdotool', ['getdisplaygeometry']);",
    '    const [w, h] = out.split(/\\s+/).map(Number);',
    '    if (w > 0 && h > 0) { screenW = w; screenH = h; }',
    "  } else if (PLATFORM === 'darwin') {",
    "    const out = await runCmd('osascript', ['-e', 'tell application \"Finder\" to get bounds of window of desktop']);",
    "    const parts = out.split(',').map((s) => Number(s.trim()));",
    '    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {',
    '      screenW = parts[2];',
    '      screenH = parts[3];',
    '    }',
    '  }',
    '}',
    '',
    'function toPx(xRatio = 0.5, yRatio = 0.5) {',
    '  const xr = Math.max(0, Math.min(1, Number(xRatio) || 0));',
    '  const yr = Math.max(0, Math.min(1, Number(yRatio) || 0));',
    '  return { x: Math.round(xr * Math.max(1, screenW - 1)), y: Math.round(yr * Math.max(1, screenH - 1)) };',
    '}',
    '',
    'async function handleInput(msg) {',
    '  const { x, y } = toPx(msg.xRatio, msg.yRatio);',
    "  if (PLATFORM === 'linux') {",
    "    const btn = msg.button === 2 ? '3' : msg.button === 1 ? '2' : '1';",
    "    if (msg.type === 'move') return runCmd('xdotool', ['mousemove', String(x), String(y)]);",
    "    if (msg.type === 'mousedown') return runCmd('xdotool', ['mousemove', String(x), String(y), 'mousedown', btn]);",
    "    if (msg.type === 'mouseup') return runCmd('xdotool', ['mousemove', String(x), String(y), 'mouseup', btn]);",
    "    if (msg.type === 'click') return runCmd('xdotool', ['mousemove', String(x), String(y), 'click', btn]);",
    "    if (msg.type === 'dblclick') return runCmd('xdotool', ['mousemove', String(x), String(y), 'click', '--repeat', '2', '1']);",
    "    if (msg.type === 'scroll') return runCmd('xdotool', ['click', msg.deltaY > 0 ? '5' : '4']);",
    "    if (msg.type === 'text' && msg.text) return runCmd('xdotool', ['type', '--clearmodifiers', '--delay', '0', String(msg.text)]);",
    "    if (msg.type === 'keydown' && msg.key) {",
    "      const k = msg.key === ' ' ? 'space' : msg.key === 'Enter' ? 'Return' : msg.key === 'Escape' ? 'Escape' : msg.key;",
    '      const mods = [];',
    "      if (msg.ctrlKey) mods.push('ctrl');",
    "      if (msg.altKey) mods.push('alt');",
    "      if (msg.shiftKey) mods.push('shift');",
    "      if (msg.metaKey) mods.push('super');",
    "      const combo = mods.length ? mods.join('+') + '+' + k : k;",
    "      return runCmd('xdotool', ['key', '--clearmodifiers', combo]);",
    '    }',
    "    if (msg.type === 'shortcut' && Array.isArray(msg.keys)) {",
    "      const combo = msg.keys.map((k) => k === 'Control' ? 'ctrl' : k === 'Meta' ? 'super' : k === 'Escape' ? 'Escape' : k).join('+');",
    "      return runCmd('xdotool', ['key', combo]);",
    '    }',
    "  } else if (PLATFORM === 'darwin') {",
    "    if (msg.type === 'move') return runCmd('cliclick', ['m:' + x + ',' + y]);",
    "    if (msg.type === 'mousedown') return runCmd('cliclick', ['dd:' + x + ',' + y]);",
    "    if (msg.type === 'mouseup') return runCmd('cliclick', ['du:' + x + ',' + y]);",
    "    if (msg.type === 'click') return runCmd('cliclick', [(msg.button === 2 ? 'rc' : 'c') + ':' + x + ',' + y]);",
    "    if (msg.type === 'dblclick') return runCmd('cliclick', ['dc:' + x + ',' + y]);",
    "    if (msg.type === 'text' && msg.text) {",
    "      const safe = String(msg.text).replace(/\\\\/g, '\\\\\\\\').replace(/\"/g, '\\\\\"');",
    "      return runCmd('osascript', ['-e', 'tell application \"System Events\" to keystroke \"' + safe + '\"']);",
    '    }',
    "    if (msg.type === 'keydown' && msg.key && msg.key.length === 1) {",
    "      const safe = msg.key.replace(/\"/g, '\\\\\"');",
    "      return runCmd('osascript', ['-e', 'tell application \"System Events\" to keystroke \"' + safe + '\"']);",
    '    }',
    "    if (msg.type === 'clipboard' && msg.text) {",
    "      const child = execFile('pbcopy');",
    '      child.stdin?.end(String(msg.text));',
    '    }',
    '  }',
    '}',
    '',
    'function sendWsText(socket, text) {',
    "  const payload = Buffer.from(text, 'utf8');",
    '  const len = payload.length;',
    '  const header = len < 126',
    '    ? Buffer.from([0x81, len])',
    '    : Buffer.from([0x81, 126, (len >> 8) & 0xff, len & 0xff]);',
    '  socket.write(Buffer.concat([header, payload]));',
    '}',
    '',
    'await detectScreenSize();',
    '',
    'const server = http.createServer((_req, res) => {',
    "  res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });",
    '  res.end(JSON.stringify({ ok: true, platform: PLATFORM, screenWidth: screenW, screenHeight: screenH }));',
    '});',
    '',
    "server.on('upgrade', (req, socket) => {",
    "  const key = req.headers['sec-websocket-key'];",
    '  if (!key) { socket.destroy(); return; }',
    "  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');",
    '  socket.write([',
    "    'HTTP/1.1 101 Switching Protocols',",
    "    'Upgrade: websocket',",
    "    'Connection: Upgrade',",
    "    'Sec-WebSocket-Accept: ' + accept,",
    "    '', '',",
    "  ].join('\\r\\n'));",
    '',
    "  sendWsText(socket, JSON.stringify({ type: 'agent-ready', platform: PLATFORM, screenWidth: screenW, screenHeight: screenH }));",
    '',
    '  let buf = Buffer.alloc(0);',
    "  socket.on('data', (chunk) => {",
    '    buf = Buffer.concat([buf, chunk]);',
    '    while (buf.length >= 2) {',
    '      const opcode = buf[0] & 0x0f;',
    '      const masked = (buf[1] & 0x80) !== 0;',
    '      let len = buf[1] & 0x7f;',
    '      let offset = 2;',
    '      if (len === 126) {',
    '        if (buf.length < 4) return;',
    '        len = buf.readUInt16BE(2);',
    '        offset = 4;',
    '      } else if (len === 127) {',
    '        if (buf.length < 10) return;',
    '        len = Number(buf.readBigUInt64BE(2));',
    '        offset = 10;',
    '      }',
    '      const maskLen = masked ? 4 : 0;',
    '      if (buf.length < offset + maskLen + len) return;',
    '      const mask = masked ? buf.subarray(offset, offset + 4) : null;',
    '      const payload = Buffer.from(buf.subarray(offset + maskLen, offset + maskLen + len));',
    '      buf = buf.subarray(offset + maskLen + len);',
    '      if (mask) {',
    '        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];',
    '      }',
    '      if (opcode === 8) { socket.end(); return; }',
    '      if (opcode === 9) { socket.write(Buffer.from([0x8a, 0x00])); continue; }',
    '      if (opcode === 1) {',
    '        try {',
    "          const msg = JSON.parse(payload.toString('utf8'));",
    "          if (msg.type === 'ping') sendWsText(socket, '{\"type\":\"pong\"}');",
    '          else void handleInput(msg);',
    '        } catch {}',
    '      }',
    '    }',
    '  });',
    '});',
    '',
    "server.listen(PORT, '127.0.0.1', () => {",
    "  console.log('Aston Inn Mataram Remote Control Agent (' + PLATFORM + ') aktif di ws://127.0.0.1:' + PORT);",
    '});',
  ].join('\n');
}
