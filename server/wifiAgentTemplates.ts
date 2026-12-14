export type WifiBand = '2.4 GHz' | '5 GHz' | '6 GHz';

export interface WifiApEntry {
  ssid: string;
  bssid: string;
  rssiDbm: number;
  signalPercent: number;
  channel: number;
  frequencyMhz: number;
  band: WifiBand;
  channelWidthMhz: number;
  security?: string;
  radioType?: string;
  isConnected?: boolean;
}

export interface WifiConnectedInfo {
  ssid: string;
  bssid: string;
  rssiDbm: number;
  signalPercent: number;
  linkSpeedMbps: number | null;
  rxSpeedMbps?: number | null;
  ipAddress: string | null;
  frequencyMhz: number | null;
  channel: number | null;
  band: WifiBand | null;
  channelWidthMhz?: number | null;
  radioType?: string | null;
}

export interface WifiScanSnapshot {
  available: boolean;
  source: 'host-os' | 'agent-push' | 'local-agent';
  hostName?: string;
  osPlatform?: string;
  scannedAt: string;
  reason?: string;
  connected: WifiConnectedInfo | null;
  accessPoints: WifiApEntry[];
}

export function bandFromFrequency(mhz: number): WifiBand {
  if (mhz >= 5925) return '6 GHz';
  if (mhz >= 4900) return '5 GHz';
  return '2.4 GHz';
}

export function frequencyFromChannel(channel: number, radioHint?: string): number {
  if (!Number.isFinite(channel) || channel <= 0) return 0;
  const hint = (radioHint || '').toLowerCase();
  if (hint.includes('6e') || hint.includes('be') || hint.includes('6 ghz')) {
    if (channel <= 233) return 5950 + channel * 5;
  }
  if (channel >= 1 && channel <= 13) return 2407 + channel * 5;
  if (channel === 14) return 2484;
  if (channel >= 32 && channel <= 177) return 5000 + channel * 5;
  return 0;
}

export function channelFromFrequency(mhz: number): number {
  if (!Number.isFinite(mhz) || mhz <= 0) return 0;
  if (mhz === 2484) return 14;
  if (mhz >= 2412 && mhz <= 2472) return Math.round((mhz - 2407) / 5);
  if (mhz >= 5160 && mhz <= 5885) return Math.round((mhz - 5000) / 5);
  if (mhz >= 5955 && mhz <= 7115) return Math.round((mhz - 5950) / 5);
  return 0;
}

export function rssiFromSignalPercent(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  return Math.round(clamped / 2 - 100);
}

export function signalPercentFromRssi(rssiDbm: number): number {
  if (rssiDbm <= -100) return 0;
  if (rssiDbm >= -50) return 100;
  return Math.max(0, Math.min(100, Math.round(2 * (rssiDbm + 100))));
}

function clampRssi(val: unknown): number | null {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  if (n > 0) return -Math.min(110, Math.abs(Math.round(n)));
  return Math.max(-115, Math.min(-5, Math.round(n)));
}

export function sanitizeWifiSnapshotPayload(
  raw: unknown,
  sourceOverride?: 'agent-push' | 'local-agent'
): WifiScanSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const nowIso = new Date().toISOString();

  let connected: WifiConnectedInfo | null = null;
  if (obj.connected && typeof obj.connected === 'object') {
    const c = obj.connected as Record<string, unknown>;
    const rssi = clampRssi(c.rssiDbm);
    const freqRaw = Number(c.frequencyMhz);
    const chRaw = Number(c.channel);
    const freq =
      Number.isFinite(freqRaw) && freqRaw > 1000
        ? Math.round(freqRaw)
        : Number.isFinite(chRaw) && chRaw > 0
          ? frequencyFromChannel(Math.round(chRaw))
          : null;
    const ch =
      Number.isFinite(chRaw) && chRaw > 0
        ? Math.round(chRaw)
        : freq
          ? channelFromFrequency(freq)
          : null;

    if (rssi !== null || typeof c.ssid === 'string') {
      const safeRssi = rssi ?? rssiFromSignalPercent(Number(c.signalPercent) || 0);
      const pct = Number.isFinite(Number(c.signalPercent))
        ? Math.max(0, Math.min(100, Math.round(Number(c.signalPercent))))
        : signalPercentFromRssi(safeRssi);
      const linkNum = Number(c.linkSpeedMbps);
      const rxNum = Number(c.rxSpeedMbps);

      connected = {
        ssid: String(c.ssid || '(Unknown SSID)').slice(0, 96),
        bssid: String(c.bssid || '-').slice(0, 32).toLowerCase(),
        rssiDbm: safeRssi,
        signalPercent: pct,
        linkSpeedMbps:
          Number.isFinite(linkNum) && linkNum > 0 ? Math.round(linkNum) : null,
        rxSpeedMbps:
          Number.isFinite(rxNum) && rxNum > 0 ? Math.round(rxNum) : undefined,
        ipAddress:
          typeof c.ipAddress === 'string' && c.ipAddress.trim()
            ? c.ipAddress.trim().slice(0, 48)
            : null,
        frequencyMhz: freq,
        channel: ch,
        band: freq ? bandFromFrequency(freq) : null,
        channelWidthMhz:
          Number.isFinite(Number(c.channelWidthMhz)) && Number(c.channelWidthMhz) > 0
            ? Math.round(Number(c.channelWidthMhz))
            : undefined,
        radioType:
          typeof c.radioType === 'string' && c.radioType.trim()
            ? c.radioType.trim().slice(0, 40)
            : undefined,
      };
    }
  }

  const accessPoints: WifiApEntry[] = [];
  if (Array.isArray(obj.accessPoints)) {
    for (const item of obj.accessPoints.slice(0, 80)) {
      if (!item || typeof item !== 'object') continue;
      const ap = item as Record<string, unknown>;
      const rssi = clampRssi(ap.rssiDbm);
      if (rssi === null) continue;
      const chRaw = Number(ap.channel);
      const freqRaw = Number(ap.frequencyMhz);
      const freq =
        Number.isFinite(freqRaw) && freqRaw > 1000
          ? Math.round(freqRaw)
          : Number.isFinite(chRaw) && chRaw > 0
            ? frequencyFromChannel(Math.round(chRaw)) || 2412
            : 2412;
      const ch =
        Number.isFinite(chRaw) && chRaw > 0
          ? Math.round(chRaw)
          : channelFromFrequency(freq) || 1;
      const band = bandFromFrequency(freq);
      const widthRaw = Number(ap.channelWidthMhz);
      const pct = Number.isFinite(Number(ap.signalPercent))
        ? Math.max(0, Math.min(100, Math.round(Number(ap.signalPercent))))
        : signalPercentFromRssi(rssi);

      accessPoints.push({
        ssid: String(ap.ssid || '(Hidden SSID)').slice(0, 96),
        bssid: String(ap.bssid || '-').slice(0, 32).toLowerCase(),
        rssiDbm: rssi,
        signalPercent: pct,
        channel: ch,
        frequencyMhz: freq,
        band,
        channelWidthMhz:
          Number.isFinite(widthRaw) && widthRaw >= 20
            ? Math.round(widthRaw)
            : band === '5 GHz'
              ? 40
              : 20,
        security:
          typeof ap.security === 'string' && ap.security.trim()
            ? ap.security.trim().slice(0, 48)
            : undefined,
        radioType:
          typeof ap.radioType === 'string' && ap.radioType.trim()
            ? ap.radioType.trim().slice(0, 40)
            : undefined,
        isConnected: Boolean(ap.isConnected),
      });
    }
  }

  accessPoints.sort((a, b) => b.rssiDbm - a.rssiDbm);

  return {
    available: Boolean(connected || accessPoints.length > 0),
    source:
      sourceOverride ||
      (obj.source === 'local-agent' ? 'local-agent' : 'agent-push'),
    hostName:
      typeof obj.hostName === 'string' ? obj.hostName.slice(0, 80) : undefined,
    osPlatform:
      typeof obj.osPlatform === 'string' ? obj.osPlatform.slice(0, 40) : undefined,
    scannedAt:
      typeof obj.scannedAt === 'string' && obj.scannedAt.length <= 40
        ? obj.scannedAt
        : nowIso,
    connected,
    accessPoints,
  };
}

function utf16LeBase64(text: string): string {
  const bytes = new Uint8Array(text.length * 2);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[i * 2] = code & 0xff;
    bytes[i * 2 + 1] = (code >> 8) & 0xff;
  }
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function buildWifiWindowsAgentBat(options?: {
  relayPushUrl?: string;
  relayCode?: string;
  relaySecret?: string;
}): string {
  const pushUrl = (options?.relayPushUrl || '').replace(/'/g, "''");
  const relayCode = (options?.relayCode || '').replace(/'/g, "''");
  const relaySecret = (options?.relaySecret || '').replace(/'/g, "''");

  const psScript = `
$ErrorActionPreference = 'Continue'
$PushUrl = '${pushUrl}'
$RelayCode = '${relayCode}'
$RelaySecret = '${relaySecret}'
$Port = 4577

function Get-FreqFromChan([int]$ch, [string]$radio) {
  if ($ch -le 0) { return 0 }
  if ($radio -match '6E|be|6 GHz') { return 5950 + ($ch * 5) }
  if ($ch -ge 1 -and $ch -le 13) { return 2407 + ($ch * 5) }
  if ($ch -eq 14) { return 2484 }
  if ($ch -ge 32 -and $ch -le 177) { return 5000 + ($ch * 5) }
  return 0
}

function Get-BandFromFreq([int]$freq) {
  if ($freq -ge 5925) { return '6 GHz' }
  if ($freq -ge 4900) { return '5 GHz' }
  return '2.4 GHz'
}

function Read-WifiSnapshot {
  $ifaceRaw = (& netsh wlan show interfaces 2>$null) -join "\`n"
  $netRaw = (& netsh wlan show networks mode=bssid 2>$null) -join "\`n"

  $ssid = ''; $bssid = ''; $sigPct = -1; $chan = 0; $rx = $null; $tx = $null; $radio = ''; $state = ''
  foreach ($line in ($ifaceRaw -split "\`n")) {
    $idx = $line.IndexOf(':')
    if ($idx -lt 0) { continue }
    $k = $line.Substring(0, $idx).Trim().ToLower()
    $v = $line.Substring($idx + 1).Trim()
    if (-not $v) { continue }
    if ($k -eq 'state' -and -not $state) { $state = $v.ToLower() }
    elseif ($k -eq 'ssid' -and -not $ssid) { $ssid = $v }
    elseif (($k -eq 'ap bssid' -or $k -eq 'bssid') -and -not $bssid) { $bssid = $v.ToLower() }
    elseif ($k -eq 'radio type' -and -not $radio) { $radio = $v }
    elseif ($k -eq 'channel' -and $chan -eq 0) { [int]::TryParse($v, [ref]$chan) | Out-Null }
    elseif ($k.StartsWith('receive rate') -and $null -eq $rx) { $n = 0.0; if ([double]::TryParse(($v -replace '[^0-9\\.]',''), [ref]$n)) { $rx = [Math]::Round($n) } }
    elseif ($k.StartsWith('transmit rate') -and $null -eq $tx) { $n = 0.0; if ([double]::TryParse(($v -replace '[^0-9\\.]',''), [ref]$n)) { $tx = [Math]::Round($n) } }
    elseif ($k -eq 'signal' -and $sigPct -lt 0) { $p = 0; if ([int]::TryParse(($v -replace '[^0-9]',''), [ref]$p)) { $sigPct = [Math]::Max(0, [Math]::Min(100, $p)) } }
  }

  $ipAddr = $null
  try {
    $ipObj = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
      $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -match 'Wi-?Fi|WLAN|Wireless'
    } | Select-Object -First 1
    if (-not $ipObj) {
      $ipObj = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object {
        $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*'
      } | Select-Object -First 1
    }
    if ($ipObj) { $ipAddr = $ipObj.IPAddress }
  } catch {}

  $connected = $null
  if ($ssid -or $bssid) {
    $pct = if ($sigPct -ge 0) { $sigPct } else { 0 }
    $rssi = [Math]::Round(($pct / 2.0) - 100)
    $freq = if ($chan -gt 0) { Get-FreqFromChan $chan $radio } else { 0 }
    $connected = @{
      ssid = if ($ssid) { $ssid } else { '(Hidden SSID)' }
      bssid = if ($bssid) { $bssid } else { '-' }
      rssiDbm = $rssi
      signalPercent = $pct
      linkSpeedMbps = if ($null -ne $tx) { $tx } else { $rx }
      rxSpeedMbps = $rx
      ipAddress = $ipAddr
      frequencyMhz = if ($freq -gt 0) { $freq } else { $null }
      channel = if ($chan -gt 0) { $chan } else { $null }
      band = if ($freq -gt 0) { Get-BandFromFreq $freq } else { $null }
      radioType = if ($radio) { $radio } else { $null }
    }
  }

  $aps = New-Object System.Collections.ArrayList
  $curSsid = ''; $curAuth = ''; $curBssid = ''; $curPct = 0; $curRadio = ''; $curChan = 0
  $flush = {
    if ($curBssid) {
      $c = if ($curChan -gt 0) { $curChan } else { 1 }
      $f = Get-FreqFromChan $c $curRadio
      if ($f -le 0) { $f = 2412 }
      $b = Get-BandFromFreq $f
      [void]$aps.Add(@{
        ssid = if ($curSsid) { $curSsid } else { '(Hidden SSID)' }
        bssid = $curBssid.ToLower()
        rssiDbm = [Math]::Round(($curPct / 2.0) - 100)
        signalPercent = $curPct
        channel = $c
        frequencyMhz = $f
        band = $b
        channelWidthMhz = if ($f -ge 4900) { 40 } else { 20 }
        security = if ($curAuth) { $curAuth } else { $null }
        radioType = if ($curRadio) { $curRadio } else { $null }
        isConnected = ($bssid -and ($curBssid.ToLower() -eq $bssid.ToLower()))
      })
      $curBssid = ''; $curPct = 0; $curRadio = ''; $curChan = 0
    }
  }

  foreach ($line in ($netRaw -split "\`n")) {
    $idx = $line.IndexOf(':')
    if ($idx -lt 0) { continue }
    $k = $line.Substring(0, $idx).Trim().ToLower()
    $v = $line.Substring($idx + 1).Trim()
    if ($k -match '^ssid\\s+\\d+$') { . $flush; $curSsid = $v; $curAuth = '' }
    elseif ($k -eq 'authentication') { $curAuth = $v }
    elseif ($k -match '^bssid\\s+\\d+$') { . $flush; $curBssid = $v }
    elseif ($k -eq 'signal') { $p = 0; if ([int]::TryParse(($v -replace '[^0-9]',''), [ref]$p)) { $curPct = [Math]::Max(0, [Math]::Min(100, $p)) } }
    elseif ($k -eq 'radio type') { $curRadio = $v }
    elseif ($k -eq 'channel') { $c = 0; if ([int]::TryParse($v, [ref]$c)) { $curChan = $c } }
  }
  . $flush

  $reason = $null
  if ($null -eq $connected -and $aps.Count -eq 0) {
    if (($ifaceRaw + "\`n" + $netRaw) -match 'location|izin lokasi') {
      $reason = 'Windows memblokir info Wi-Fi karena Location Services belum aktif. Buka Settings -> Privacy & security -> Location -> nyalakan Location services & Let desktop apps access your location.'
    } else {
      $reason = 'Adapter Wi-Fi Windows tidak mendeteksi AP. Pastikan Wi-Fi laptop aktif (bukan hanya kabel LAN).'
    }
  }

  return @{
    available = ($null -ne $connected -or $aps.Count -gt 0)
    source = 'local-agent'
    hostName = $env:COMPUTERNAME
    osPlatform = 'Windows'
    scannedAt = (Get-Date).ToUniversalTime().ToString('o')
    reason = $reason
    connected = $connected
    accessPoints = @($aps)
  }
}

$firstSnap = Read-WifiSnapshot
$script:LatestJson = ($firstSnap | ConvertTo-Json -Depth 5 -Compress)
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://127.0.0.1:$Port/")
$listener.Start()
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host " Aston Inn Mataram - WiFi Signal & Channel Scanner" -ForegroundColor Yellow
Write-Host " Local endpoint : http://127.0.0.1:$Port/scan"
if ($RelayCode) { Write-Host " Live Relay Code: $RelayCode" -ForegroundColor Green }
if ($firstSnap.available) {
  Write-Host (" Status         : Terbaca " + $firstSnap.accessPoints.Count + " AP") -ForegroundColor Green
} else {
  Write-Host (" Peringatan     : " + $firstSnap.reason) -ForegroundColor Red
}
Write-Host " Tekan Ctrl+C atau tutup jendela ini untuk berhenti."
Write-Host "=====================================================" -ForegroundColor Cyan

$lastPoll = [DateTime]::MinValue
while ($listener.IsListening) {
  $ctxTask = $listener.GetContextAsync()
  while (-not $ctxTask.AsyncWaitHandle.WaitOne(250)) {
    if (([DateTime]::UtcNow - $lastPoll).TotalMilliseconds -ge 1500) {
      $lastPoll = [DateTime]::UtcNow
      $snap = Read-WifiSnapshot
      $script:LatestJson = ($snap | ConvertTo-Json -Depth 5 -Compress)
      if ($PushUrl -and $RelayCode -and $RelaySecret) {
        try {
          $body = @{ code = $RelayCode; secret = $RelaySecret; snapshot = $snap } | ConvertTo-Json -Depth 6 -Compress
          Invoke-RestMethod -Uri $PushUrl -Method Post -ContentType 'application/json' -Body $body -TimeoutSec 3 | Out-Null
        } catch {}
      }
    }
  }
  try {
    $ctx = $ctxTask.GetAwaiter().GetResult()
    $res = $ctx.Response
    $res.Headers.Add('Access-Control-Allow-Origin', '*')
    $res.Headers.Add('Access-Control-Allow-Private-Network', 'true')
    $res.Headers.Add('Access-Control-Allow-Methods', 'GET, OPTIONS')
    $res.Headers.Add('Cache-Control', 'no-store')
    if ($ctx.Request.HttpMethod -eq 'OPTIONS') {
      $res.StatusCode = 204
      $res.Close()
      continue
    }
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($script:LatestJson)
    $res.ContentType = 'application/json; charset=utf-8'
    $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
    $res.Close()
  } catch {}
}
`;

  const encodedPs = utf16LeBase64(psScript);
  return [
    '@echo off',
    'title Aston Wi-Fi Signal Scanner',
    'echo Starting Aston Wi-Fi Signal & Channel Scanner...',
    `powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encodedPs}`,
    'pause',
    '',
  ].join('\r\n');
}

export function buildWifiCrossPlatformAgentMjs(options?: {
  relayPushUrl?: string;
  relayCode?: string;
  relaySecret?: string;
}): string {
  const cfg = {
    pushUrl: options?.relayPushUrl || '',
    code: options?.relayCode || '',
    secret: options?.relaySecret || '',
  };

  return `#!/usr/bin/env node
// Aston Inn Mataram - Cross-Platform Wi-Fi Signal & Channel Scanner Agent
// Mendukung Windows, Linux (nmcli), macOS, dan Android Termux (termux-api)
import http from 'node:http';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const PORT = 4577;
const RELAY = ${JSON.stringify(cfg)};

function freqFromChan(ch, radio = '') {
  if (!ch || ch <= 0) return 0;
  if (/6e|6 ghz/i.test(radio)) return 5950 + ch * 5;
  if (ch >= 1 && ch <= 13) return 2407 + ch * 5;
  if (ch === 14) return 2484;
  if (ch >= 32 && ch <= 177) return 5000 + ch * 5;
  return 0;
}

function chanFromFreq(mhz) {
  if (!mhz || mhz <= 0) return 0;
  if (mhz === 2484) return 14;
  if (mhz >= 2412 && mhz <= 2472) return Math.round((mhz - 2407) / 5);
  if (mhz >= 5160 && mhz <= 5885) return Math.round((mhz - 5000) / 5);
  if (mhz >= 5955 && mhz <= 7115) return Math.round((mhz - 5950) / 5);
  return 0;
}

function bandFromFreq(mhz) {
  if (mhz >= 5925) return '6 GHz';
  if (mhz >= 4900) return '5 GHz';
  return '2.4 GHz';
}

function rssiFromPct(pct) {
  const c = Math.max(0, Math.min(100, pct));
  return Math.round(c / 2 - 100);
}

function pctFromRssi(rssi) {
  if (rssi <= -100) return 0;
  if (rssi >= -50) return 100;
  return Math.max(0, Math.min(100, Math.round(2 * (rssi + 100))));
}

function getLocalIp() {
  for (const entries of Object.values(os.networkInterfaces())) {
    if (!entries) continue;
    for (const e of entries) {
      if (e.family === 'IPv4' && !e.internal) return e.address;
    }
  }
  return null;
}

async function scanOnce() {
  const platform = os.platform();
  const hostName = os.hostname();
  const scannedAt = new Date().toISOString();
  const ipAddress = getLocalIp();

  if (process.env.TERMUX_VERSION || process.env.PREFIX?.includes('com.termux')) {
    try {
      const [connOut, scanOut] = await Promise.all([
        execFileAsync('termux-wifi-connectioninfo', [], { timeout: 3500 }),
        execFileAsync('termux-wifi-scaninfo', [], { timeout: 5500 }).catch(() => ({ stdout: '[]' })),
      ]);
      const c = JSON.parse(connOut.stdout || '{}');
      const list = JSON.parse(scanOut.stdout || '[]');
      const freq = Number(c.frequency_mhz) || 2412;
      const ch = chanFromFreq(freq) || 1;
      const rssi = Number(c.rssi) || -70;
      const rawSsid = c.ssid ? String(c.ssid).replace(/^"|"$/g, '') : '';
      const hasValidSsid = Boolean(rawSsid && rawSsid !== '<unknown ssid>');
      const connected = (hasValidSsid || (c.bssid && c.bssid !== '02:00:00:00:00:00')) ? {
        ssid: hasValidSsid ? rawSsid : '(Aktifkan GPS HP)',
        bssid: String(c.bssid || '-').toLowerCase(),
        rssiDbm: rssi,
        signalPercent: pctFromRssi(rssi),
        linkSpeedMbps: Number(c.link_speed_mbps) || null,
        ipAddress: c.ip || ipAddress,
        frequencyMhz: freq,
        channel: ch,
        band: bandFromFreq(freq),
      } : null;
      const accessPoints = (Array.isArray(list) ? list : []).map((ap) => {
        const f = Number(ap.frequency_mhz) || 2412;
        const r = Number(ap.rssi) || -80;
        return {
          ssid: ap.ssid || '(Hidden SSID)',
          bssid: String(ap.bssid || '-').toLowerCase(),
          rssiDbm: r,
          signalPercent: pctFromRssi(r),
          channel: chanFromFreq(f) || 1,
          frequencyMhz: f,
          band: bandFromFreq(f),
          channelWidthMhz: Number(ap.channel_width) || (f >= 4900 ? 40 : 20),
          security: ap.capabilities || undefined,
          isConnected: connected ? String(ap.bssid || '').toLowerCase() === connected.bssid : false,
        };
      });
      return {
        available: Boolean(connected || accessPoints.length),
        source: 'local-agent',
        hostName,
        osPlatform: 'Android Termux',
        scannedAt,
        reason: (!hasValidSsid && accessPoints.length === 0)
          ? 'Aktifkan GPS/Lokasi HP dan berikan izin Lokasi ke aplikasi Termux:API agar Android mengizinkan baca SSID & sinyal Wi-Fi.'
          : undefined,
        connected,
        accessPoints,
      };
    } catch (err) {
      return {
        available: false,
        source: 'local-agent',
        hostName,
        osPlatform: 'Android Termux',
        scannedAt,
        reason: 'Termux membutuhkan paket termux-api + aplikasi Termux:API terpasang dan izin Lokasi HP aktif (pkg install termux-api).',
        connected: null,
        accessPoints: [],
      };
    }
  }

  if (platform === 'win32') {
    const [ifRes, netRes] = await Promise.all([
      execFileAsync('netsh', ['wlan', 'show', 'interfaces'], { timeout: 4000 }),
      execFileAsync('netsh', ['wlan', 'show', 'networks', 'mode=bssid'], { timeout: 4000 }),
    ]);
    let ssid = '', bssid = '', pct = -1, ch = 0, rx = null, tx = null, radio = '';
    for (const line of ifRes.stdout.split(/\\r?\\n/)) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      const k = line.slice(0, i).trim().toLowerCase();
      const v = line.slice(i + 1).trim();
      if (!v) continue;
      if (k === 'ssid' && !ssid) ssid = v;
      else if ((k === 'ap bssid' || k === 'bssid') && !bssid) bssid = v.toLowerCase();
      else if (k === 'radio type' && !radio) radio = v;
      else if (k === 'channel' && !ch) ch = parseInt(v, 10) || 0;
      else if (k.startsWith('receive rate') && rx === null) rx = Math.round(parseFloat(v)) || null;
      else if (k.startsWith('transmit rate') && tx === null) tx = Math.round(parseFloat(v)) || null;
      else if (k === 'signal' && pct < 0) pct = parseInt(v.replace(/[^0-9]/g, ''), 10) || 0;
    }
    const freq = ch ? freqFromChan(ch, radio) : 0;
    const connected = ssid ? {
      ssid, bssid: bssid || '-', rssiDbm: rssiFromPct(Math.max(0, pct)),
      signalPercent: Math.max(0, pct), linkSpeedMbps: tx ?? rx, rxSpeedMbps: rx,
      ipAddress, frequencyMhz: freq || null, channel: ch || null,
      band: freq ? bandFromFreq(freq) : null, radioType: radio || null,
    } : null;

    const aps = [];
    let cSsid = '', cAuth = '', cBssid = '', cPct = 0, cRadio = '', cCh = 0;
    const flush = () => {
      if (!cBssid) return;
      const chN = cCh || 1;
      const f = freqFromChan(chN, cRadio) || 2412;
      aps.push({
        ssid: cSsid || '(Hidden SSID)', bssid: cBssid.toLowerCase(),
        rssiDbm: rssiFromPct(cPct), signalPercent: cPct, channel: chN,
        frequencyMhz: f, band: bandFromFreq(f), channelWidthMhz: f >= 4900 ? 40 : 20,
        security: cAuth || undefined, radioType: cRadio || undefined,
        isConnected: Boolean(bssid && cBssid.toLowerCase() === bssid),
      });
      cBssid = ''; cPct = 0; cRadio = ''; cCh = 0;
    };
    for (const line of netRes.stdout.split(/\\r?\\n/)) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      const k = line.slice(0, i).trim().toLowerCase();
      const v = line.slice(i + 1).trim();
      if (/^ssid\\s+\\d+$/.test(k)) { flush(); cSsid = v; cAuth = ''; }
      else if (k === 'authentication') cAuth = v;
      else if (/^bssid\\s+\\d+$/.test(k)) { flush(); cBssid = v; }
      else if (k === 'signal') cPct = parseInt(v.replace(/[^0-9]/g, ''), 10) || 0;
      else if (k === 'radio type') cRadio = v;
      else if (k === 'channel') cCh = parseInt(v, 10) || 0;
    }
    flush();
    return { available: Boolean(connected || aps.length), source: 'local-agent', hostName, osPlatform: 'Windows', scannedAt, connected, accessPoints: aps };
  }

  if (platform === 'linux') {
    const { stdout } = await execFileAsync('nmcli', ['-t', '-f', 'IN-USE,BSSID,SSID,CHAN,FREQ,SIGNAL,RATE,SECURITY', 'dev', 'wifi', 'list'], { timeout: 5000 });
    const aps = [];
    let connected = null;
    for (const line of stdout.split(/\\r?\\n/)) {
      if (!line.trim()) continue;
      const cols = line.split(/(?<!\\\\):/).map((s) => s.replace(/\\\\:/g, ':'));
      if (cols.length < 6) continue;
      const inUse = cols[0].trim() === '*';
      const bssid = cols[1].trim().toLowerCase();
      const ssid = cols[2].trim() || '(Hidden SSID)';
      const ch = parseInt(cols[3], 10) || 1;
      const freq = parseInt(cols[4].replace(/[^0-9]/g, ''), 10) || freqFromChan(ch) || 2412;
      const pct = Math.max(0, Math.min(100, parseInt(cols[5], 10) || 0));
      const rssi = rssiFromPct(pct);
      const rate = parseInt((cols[6] || '').replace(/[^0-9]/g, ''), 10) || null;
      const item = {
        ssid, bssid, rssiDbm: rssi, signalPercent: pct, channel: ch,
        frequencyMhz: freq, band: bandFromFreq(freq), channelWidthMhz: freq >= 4900 ? 40 : 20,
        security: cols[7] || undefined, isConnected: inUse,
      };
      aps.push(item);
      if (inUse) {
        connected = { ssid, bssid, rssiDbm: rssi, signalPercent: pct, linkSpeedMbps: rate, ipAddress, frequencyMhz: freq, channel: ch, band: item.band };
      }
    }
    return { available: Boolean(connected || aps.length), source: 'local-agent', hostName, osPlatform: 'Linux', scannedAt, connected, accessPoints: aps };
  }

  if (platform === 'darwin') {
    const { stdout } = await execFileAsync('system_profiler', ['SPAirPortDataType', '-json'], { timeout: 6000 });
    const data = JSON.parse(stdout || '{}');
    const iface = data?.SPAirPortDataType?.[0]?.spairport_airport_interfaces?.[0];
    const cur = iface?.spairport_current_network_information;
    let connected = null;
    if (cur) {
      const chStr = String(cur.spairport_network_channel || '1');
      const ch = parseInt(chStr, 10) || 1;
      const freq = freqFromChan(ch) || 2412;
      const rssi = parseInt(String(cur.spairport_signal_noise || '-65').split('/')[0], 10) || -65;
      connected = {
        ssid: cur._name || '(Connected)', bssid: String(cur.spairport_network_bssid || '-').toLowerCase(),
        rssiDbm: rssi, signalPercent: pctFromRssi(rssi), linkSpeedMbps: Number(cur.spairport_network_rate) || null,
        ipAddress, frequencyMhz: freq, channel: ch, band: bandFromFreq(freq),
      };
    }
    const others = Array.isArray(iface?.spairport_airport_other_local_wireless_networks) ? iface.spairport_airport_other_local_wireless_networks : [];
    const aps = others.map((ap) => {
      const ch = parseInt(String(ap.spairport_network_channel || '1'), 10) || 1;
      const freq = freqFromChan(ch) || 2412;
      const rssi = parseInt(String(ap.spairport_signal_noise || '-75').split('/')[0], 10) || -75;
      return {
        ssid: ap._name || '(Hidden SSID)', bssid: '-', rssiDbm: rssi, signalPercent: pctFromRssi(rssi),
        channel: ch, frequencyMhz: freq, band: bandFromFreq(freq), channelWidthMhz: freq >= 4900 ? 40 : 20,
      };
    });
    return { available: Boolean(connected || aps.length), source: 'local-agent', hostName, osPlatform: 'macOS', scannedAt, connected, accessPoints: aps };
  }

  return { available: false, source: 'local-agent', hostName, osPlatform: platform, scannedAt, connected: null, accessPoints: [] };
}

let latestSnapshot = { available: false, source: 'local-agent', scannedAt: new Date().toISOString(), connected: null, accessPoints: [] };

async function refreshLoop() {
  try {
    latestSnapshot = await scanOnce();
    if (RELAY.pushUrl && RELAY.code && RELAY.secret) {
      await fetch(RELAY.pushUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: RELAY.code, secret: RELAY.secret, snapshot: latestSnapshot }),
        signal: AbortSignal.timeout(3500),
      }).catch(() => {});
    }
  } catch (err) {
    console.error('[WiFi Scan Error]', err?.message || err);
  }
}

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(latestSnapshot));
}).listen(PORT, '127.0.0.1', () => {
  console.log(\`[Aston WiFi Scanner] Running at http://127.0.0.1:\${PORT}/scan\`);
  if (RELAY.code) console.log(\`[Aston WiFi Scanner] Live Relay Code: \${RELAY.code}\`);
  void refreshLoop();
  setInterval(refreshLoop, 1500);
});
`;
}
