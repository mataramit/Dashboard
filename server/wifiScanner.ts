import { execFile } from 'node:child_process';
import os from 'node:os';
import { promisify } from 'node:util';
import {
  bandFromFrequency,
  frequencyFromChannel,
  rssiFromSignalPercent,
  type WifiApEntry,
  type WifiBand,
  type WifiConnectedInfo,
  type WifiScanSnapshot,
} from './wifiAgentTemplates.ts';

export * from './wifiAgentTemplates.ts';

const execFileAsync = promisify(execFile);

function getLocalActiveIpv4(): string | null {
  try {
    const ifaces = os.networkInterfaces();
    const candidates: Array<{ name: string; address: string }> = [];
    for (const [name, entries] of Object.entries(ifaces)) {
      if (!entries) continue;
      for (const item of entries) {
        if (item.family === 'IPv4' && !item.internal) {
          candidates.push({ name, address: item.address });
        }
      }
    }
    const wifiFirst = candidates.find((c) => /wi-?fi|wlan|wl/i.test(c.name));
    return (wifiFirst || candidates[0])?.address ?? null;
  } catch {
    return null;
  }
}

export function parseWindowsNetshInterfaces(output: string): {
  ssid: string;
  bssid: string;
  rssiDbm: number;
  signalPercent: number;
  channel: number | null;
  frequencyMhz: number | null;
  band: WifiBand | null;
  linkSpeedMbps: number | null;
  rxSpeedMbps: number | null;
  radioType: string | null;
} | null {
  if (!output || !/SSID\s*:/i.test(output)) return null;
  const lines = output.split(/\r?\n/);
  let state = '';
  let ssid = '';
  let bssid = '';
  let signalPercent: number | null = null;
  let channel: number | null = null;
  let rxRate: number | null = null;
  let txRate: number | null = null;
  let radioType: string | null = null;

  for (const raw of lines) {
    const idx = raw.indexOf(':');
    if (idx < 0) continue;
    const key = raw.slice(0, idx).trim().toLowerCase();
    const val = raw.slice(idx + 1).trim();
    if (!val) continue;

    if (key === 'state' && !state) state = val.toLowerCase();
    else if (key === 'ssid' && !ssid) ssid = val;
    else if ((key === 'ap bssid' || key === 'bssid') && !bssid) bssid = val.toLowerCase();
    else if (key === 'radio type' && !radioType) radioType = val;
    else if (key === 'channel' && channel === null) {
      const ch = Number.parseInt(val, 10);
      if (Number.isFinite(ch) && ch > 0) channel = ch;
    } else if (key.startsWith('receive rate') && rxRate === null) {
      const n = Number.parseFloat(val);
      if (Number.isFinite(n)) rxRate = Math.round(n);
    } else if (key.startsWith('transmit rate') && txRate === null) {
      const n = Number.parseFloat(val);
      if (Number.isFinite(n)) txRate = Math.round(n);
    } else if (key === 'signal' && signalPercent === null) {
      const pct = Number.parseInt(val.replace(/[^0-9]/g, ''), 10);
      if (Number.isFinite(pct)) signalPercent = Math.max(0, Math.min(100, pct));
    }
  }

  if (state && state !== 'connected' && !ssid) return null;
  if (!ssid && !bssid) return null;

  const pct = signalPercent ?? 0;
  const rssiDbm = rssiFromSignalPercent(pct);
  const freq = channel ? frequencyFromChannel(channel, radioType || '') : 0;

  return {
    ssid: ssid || '(Hidden SSID)',
    bssid: bssid || '-',
    rssiDbm,
    signalPercent: pct,
    channel,
    frequencyMhz: freq > 0 ? freq : null,
    band: freq > 0 ? bandFromFrequency(freq) : null,
    linkSpeedMbps: txRate ?? rxRate,
    rxSpeedMbps: rxRate,
    radioType,
  };
}

export function parseWindowsNetshNetworks(
  output: string,
  connectedBssid?: string | null
): WifiApEntry[] {
  if (!output) return [];
  const entries: WifiApEntry[] = [];
  const lines = output.split(/\r?\n/);

  let currentSsid = '';
  let currentAuth = '';
  let currentBssid = '';
  let currentSignalPct = 0;
  let currentRadio = '';
  let currentChannel = 0;

  const flushBssid = () => {
    if (!currentBssid) return;
    const ch = currentChannel > 0 ? currentChannel : 1;
    const freq = frequencyFromChannel(ch, currentRadio) || 2412;
    const rssiDbm = rssiFromSignalPercent(currentSignalPct);
    const normBssid = currentBssid.toLowerCase();
    entries.push({
      ssid: currentSsid || '(Hidden SSID)',
      bssid: normBssid,
      rssiDbm,
      signalPercent: currentSignalPct,
      channel: ch,
      frequencyMhz: freq,
      band: bandFromFrequency(freq),
      channelWidthMhz: freq >= 4900 ? 40 : 20,
      security: currentAuth || undefined,
      radioType: currentRadio || undefined,
      isConnected: Boolean(connectedBssid && normBssid === connectedBssid.toLowerCase()),
    });
    currentBssid = '';
    currentSignalPct = 0;
    currentRadio = '';
    currentChannel = 0;
  };

  for (const raw of lines) {
    const idx = raw.indexOf(':');
    if (idx < 0) continue;
    const key = raw.slice(0, idx).trim().toLowerCase();
    const val = raw.slice(idx + 1).trim();

    if (/^ssid\s+\d+$/i.test(key)) {
      flushBssid();
      currentSsid = val || '(Hidden SSID)';
      currentAuth = '';
    } else if (key === 'authentication') {
      currentAuth = val;
    } else if (/^bssid\s+\d+$/i.test(key)) {
      flushBssid();
      currentBssid = val;
    } else if (key === 'signal') {
      const pct = Number.parseInt(val.replace(/[^0-9]/g, ''), 10);
      if (Number.isFinite(pct)) currentSignalPct = Math.max(0, Math.min(100, pct));
    } else if (key === 'radio type') {
      currentRadio = val;
    } else if (key === 'channel') {
      const ch = Number.parseInt(val, 10);
      if (Number.isFinite(ch) && ch > 0) currentChannel = ch;
    }
  }
  flushBssid();

  return entries.sort((a, b) => b.rssiDbm - a.rssiDbm);
}

function splitEscapedColon(line: string): string[] {
  const out: string[] = [];
  let buf = '';
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (escaped) {
      buf += ch;
      escaped = false;
    } else if (ch === '\\') {
      escaped = true;
    } else if (ch === ':') {
      out.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  out.push(buf);
  return out;
}

export async function scanHostOsWifi(): Promise<WifiScanSnapshot> {
  const platform = os.platform();
  const hostName = os.hostname();
  const scannedAt = new Date().toISOString();
  const ipAddress = getLocalActiveIpv4();

  if (platform === 'win32') {
    try {
      const [ifaceRes, netRes] = await Promise.all([
        execFileAsync('netsh', ['wlan', 'show', 'interfaces'], { timeout: 4500 }),
        execFileAsync('netsh', ['wlan', 'show', 'networks', 'mode=bssid'], {
          timeout: 4500,
        }),
      ]);
      const iface = parseWindowsNetshInterfaces(ifaceRes.stdout);
      const accessPoints = parseWindowsNetshNetworks(netRes.stdout, iface?.bssid);
      if (!iface && accessPoints.length === 0) {
        return {
          available: false,
          source: 'host-os',
          hostName,
          osPlatform: 'Windows',
          scannedAt,
          reason:
            'Tidak ada antarmuka Wi-Fi aktif pada host server Windows ini.',
          connected: null,
          accessPoints: [],
        };
      }
      return {
        available: true,
        source: 'host-os',
        hostName,
        osPlatform: 'Windows',
        scannedAt,
        connected: iface
          ? {
              ...iface,
              ipAddress,
            }
          : null,
        accessPoints,
      };
    } catch (err) {
      return {
        available: false,
        source: 'host-os',
        hostName,
        osPlatform: 'Windows',
        scannedAt,
        reason:
          err instanceof Error
            ? `Gagal menjalankan pemindaian netsh: ${err.message}`
            : 'Adaptor Wi-Fi tidak tersedia.',
        connected: null,
        accessPoints: [],
      };
    }
  }

  if (platform === 'linux') {
    try {
      const { stdout } = await execFileAsync(
        'nmcli',
        [
          '-t',
          '-f',
          'IN-USE,BSSID,SSID,CHAN,FREQ,SIGNAL,RATE,SECURITY',
          'dev',
          'wifi',
          'list',
        ],
        { timeout: 5000 }
      );
      const accessPoints: WifiApEntry[] = [];
      let connected: WifiConnectedInfo | null = null;

      for (const raw of stdout.split(/\r?\n/)) {
        if (!raw.trim()) continue;
        const cols = splitEscapedColon(raw);
        if (cols.length < 6) continue;
        const inUse = cols[0].trim() === '*';
        const bssid = cols[1].trim().toLowerCase();
        const ssid = cols[2].trim() || '(Hidden SSID)';
        const ch = Number.parseInt(cols[3], 10) || 1;
        const freq =
          Number.parseInt(cols[4].replace(/[^0-9]/g, ''), 10) ||
          frequencyFromChannel(ch) ||
          2412;
        const pct = Math.max(0, Math.min(100, Number.parseInt(cols[5], 10) || 0));
        const rssiDbm = rssiFromSignalPercent(pct);
        const rateNum = Number.parseInt((cols[6] || '').replace(/[^0-9]/g, ''), 10);
        const security = (cols[7] || '').trim() || undefined;
        const band = bandFromFrequency(freq);

        accessPoints.push({
          ssid,
          bssid,
          rssiDbm,
          signalPercent: pct,
          channel: ch,
          frequencyMhz: freq,
          band,
          channelWidthMhz: band === '5 GHz' ? 40 : 20,
          security,
          isConnected: inUse,
        });

        if (inUse) {
          connected = {
            ssid,
            bssid,
            rssiDbm,
            signalPercent: pct,
            linkSpeedMbps: Number.isFinite(rateNum) && rateNum > 0 ? rateNum : null,
            ipAddress,
            frequencyMhz: freq,
            channel: ch,
            band,
          };
        }
      }

      if (!connected && accessPoints.length === 0) {
        return {
          available: false,
          source: 'host-os',
          hostName,
          osPlatform: 'Linux',
          scannedAt,
          reason:
            'Host Linux ini tidak memiliki adaptor Wi-Fi aktif. Jalankan Agen Wi-Fi Scanner di laptop Windows/Mac/Linux atau HP Termux.',
          connected: null,
          accessPoints: [],
        };
      }

      return {
        available: true,
        source: 'host-os',
        hostName,
        osPlatform: 'Linux',
        scannedAt,
        connected,
        accessPoints: accessPoints.sort((a, b) => b.rssiDbm - a.rssiDbm),
      };
    } catch {
      return {
        available: false,
        source: 'host-os',
        hostName,
        osPlatform: 'Linux',
        scannedAt,
        reason:
          'Server host tidak memiliki hardware Wi-Fi (lingkungan cloud/container). Jalankan Agen Wi-Fi Scanner di perangkat lapangan.',
        connected: null,
        accessPoints: [],
      };
    }
  }

  return {
    available: false,
    source: 'host-os',
    hostName,
    osPlatform: platform,
    scannedAt,
    reason:
      'Gunakan Agen Wi-Fi Scanner pada laptop Windows/Mac/Linux atau HP Termux untuk memindai sinyal & channel hardware.',
    connected: null,
    accessPoints: [],
  };
}
