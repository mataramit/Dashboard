#!/usr/bin/env node
/**
 * DisplayGrid Hotel TV VLAN ADB Relay
 * Auto-syncs real TVs registered in DisplayGrid, or accepts manual flags:
 *   node hotel-adb-relay.mjs --server https://astonim.my.id
 *   node hotel-adb-relay.mjs --server https://astonim.my.id --tv TV-309=172.131.0.249
 *   node hotel-adb-relay.mjs --server https://astonim.my.id --range 192.168.50.101-230
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const args = process.argv.slice(2);
const serverIdx = args.lastIndexOf('--server');
const positionalServer = args.find((arg) => /^https?:\/\//i.test(arg));
const rawServer =
  serverIdx !== -1 && args[serverIdx + 1]
    ? args[serverIdx + 1]
    : positionalServer || 'https://astonim.my.id';
const SERVER = rawServer.trim().replace(/\/+$/, '').replace(/\/ris$/i, '');

const CLI_TV_MAP = args
  .filter((_, idx) => args[idx - 1] === '--tv')
  .map((pair) => {
    const [deviceId, target] = pair.split('=');
    return { deviceId: (deviceId || '').trim(), target: (target || '').trim() };
  })
  .filter((item) => item.deviceId && item.target);

const rangeIdx = args.indexOf('--range');
if (rangeIdx !== -1 && args[rangeIdx + 1]) {
  const [prefixWithStart, endStr] = args[rangeIdx + 1].split('-');
  const parts = prefixWithStart.split('.');
  const startOctet = Number(parts.pop());
  const endOctet = Number(endStr);
  const base = parts.join('.');
  for (let oct = startOctet, n = 1; oct <= endOctet; oct++, n++) {
    CLI_TV_MAP.push({ deviceId: `TV-${String(n).padStart(3, '0')}`, target: `${base}.${oct}:5555` });
  }
}

const ADB_BIN =
  process.platform === 'win32' && fs.existsSync('C:\\platform-tools\\adb.exe')
    ? 'C:\\platform-tools\\adb.exe'
    : 'adb';

const normalizeTarget = (raw) => {
  const clean = String(raw || '').trim();
  if (!clean || clean === '0.0.0.0') return '';
  return clean.includes(':') ? clean : `${clean}:5555`;
};

const isExcludedClearDataPkg = (pkg) => {
  const lower = String(pkg || '').toLowerCase();
  return lower.includes('youtube') || lower.includes('spotify');
};

async function adb(target, cmdArgs) {
  const { stdout } = await execFileAsync(ADB_BIN, ['-s', target, ...cmdArgs], { timeout: 8000 });
  return stdout.trim();
}

async function applyLockPolicy(target, policy) {
  const lockPlayStore = Boolean(policy?.blockPlayStore ?? policy?.settingsLocked);
  const lockSettings = Boolean(policy?.blockSystemSettings ?? policy?.settingsLocked);
  await adb(target, ['shell', 'pm', lockPlayStore ? 'disable-user' : 'enable', ...(lockPlayStore ? ['--user', '0'] : []), 'com.android.vending']).catch(() => {});
  await adb(target, ['shell', 'pm', lockSettings ? 'disable-user' : 'enable', ...(lockSettings ? ['--user', '0'] : []), 'com.android.tv.settings']).catch(() => {});
}

let quotaBlockedUntil = 0;

async function fetchRegisteredTvTargets() {
  if (Date.now() < quotaBlockedUntil) return [];
  try {
    const res = await fetch(`${SERVER}/api/fleet`);
    if (res.status === 429) {
      quotaBlockedUntil = Date.now() + 5 * 60_000;
      console.warn('[Relay] Kuota server (HTTP 429) tercapai, jeda 5 menit.');
      return [];
    }
    if (!res.ok) return [];
    const data = await res.json();
    const devices = Array.isArray(data?.devices) ? data.devices : [];
    return devices
      .filter((d) => d?.connectionMode === 'real')
      .map((d) => ({
        deviceId: d.id,
        target: normalizeTarget(d.adbTarget || d.network?.ipAddress),
      }))
      .filter((item) => item.deviceId && item.target);
  } catch (err) {
    console.error(`[Relay] Tidak dapat terhubung ke ${SERVER}:`, err.message);
    return [];
  }
}

async function pollDevice({ deviceId, target }) {
  if (Date.now() < quotaBlockedUntil) return;
  const adbTarget = normalizeTarget(target);
  if (!adbTarget) return;
  const ipOnly = adbTarget.split(':')[0];

  try {
    await execFileAsync(ADB_BIN, ['connect', adbTarget], { timeout: 5000 });
    const memOut = await adb(adbTarget, ['shell', 'cat', '/proc/meminfo']);
    const totalMatch = memOut.match(/MemTotal:\s+(\d+)\s+kB/);
    const availMatch = memOut.match(/MemAvailable:\s+(\d+)\s+kB/);
    const ramTotalMb = totalMatch ? Math.round(Number(totalMatch[1]) / 1024) : 2048;
    const ramAvailMb = availMatch ? Math.round(Number(availMatch[1]) / 1024) : 1024;
    const ramUsedMb = Math.max(256, ramTotalMb - ramAvailMb);

    const pkgOut = await adb(adbTarget, ['shell', 'pm', 'list', 'packages', '-3']);
    const installedApps = pkgOut
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const pkg = line.replace('package:', '').trim();
        return {
          packageName: pkg,
          name: pkg.split('.').pop() || pkg,
          version: 'installed',
          sizeMb: 85,
          dataSizeMb: 45,
          hasUserAccountData: !isExcludedClearDataPkg(pkg),
          category: 'media',
          removable: true,
          lastUsed: new Date().toISOString(),
        };
      });

    const res = await fetch(`${SERVER}/api/agent/heartbeat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId,
        ipAddress: ipOnly,
        ramTotalMb,
        ramUsedMb,
        installedApps,
      }),
    });
    if (res.status === 429) {
      quotaBlockedUntil = Date.now() + 5 * 60_000;
      console.warn(`[Relay] [${deviceId}] HTTP 429 diterima, jeda semua request 5 menit.`);
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    for (const cmd of data.commands || []) {
      if (cmd.type === 'clear_app_data' && cmd.payload?.packageName && !isExcludedClearDataPkg(cmd.payload.packageName)) {
        await adb(adbTarget, ['shell', 'pm', 'clear', cmd.payload.packageName]);
      } else if (cmd.type === 'checkout_reset') {
        for (const pkg of cmd.payload?.packages || []) {
          if (isExcludedClearDataPkg(pkg)) continue;
          await adb(adbTarget, ['shell', 'pm', 'clear', pkg]).catch(() => {});
        }
        await applyLockPolicy(adbTarget, cmd.payload?.lockPolicy || { settingsLocked: true, blockPlayStore: true, blockSystemSettings: true });
      } else if (cmd.type === 'uninstall_app' && cmd.payload?.packageName) {
        await adb(adbTarget, ['uninstall', cmd.payload.packageName]);
      } else if (cmd.type === 'reboot') {
        await adb(adbTarget, ['reboot']);
      } else if (cmd.type === 'lock_policy') {
        await applyLockPolicy(adbTarget, cmd.payload);
      }
      await fetch(`${SERVER}/api/agent/ack`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, commandId: cmd.id, resultMessage: `Executed ${cmd.type} via Hotel TV VLAN ADB` }),
      });
    }
  } catch (err) {
    console.error(`[${deviceId} @ ${adbTarget}] ADB error:`, err.message);
  }
}

let lastSummary = '';

const NORMAL_CYCLE_MS = 60_000;

async function runCycle() {
  if (Date.now() < quotaBlockedUntil) {
    const waitMs = Math.max(NORMAL_CYCLE_MS, quotaBlockedUntil - Date.now());
    setTimeout(runCycle, waitMs);
    return;
  }
  const targets = CLI_TV_MAP.length > 0 ? CLI_TV_MAP : await fetchRegisteredTvTargets();
  const summary = targets.map((t) => `${t.deviceId}=${normalizeTarget(t.target)}`).join(', ');
  if (summary !== lastSummary) {
    lastSummary = summary;
    if (targets.length === 0) {
      console.log(`[Relay] Menunggu TV terdaftar dengan IP LAN di ${SERVER}...`);
    } else {
      console.log(`[Relay] Memantau ${targets.length} TV: ${summary}`);
    }
  }
  await Promise.all(targets.map(pollDevice));
  setTimeout(runCycle, NORMAL_CYCLE_MS);
}

console.log(
  CLI_TV_MAP.length > 0
    ? `DisplayGrid Hotel LAN ADB Relay running against ${SERVER} for ${CLI_TV_MAP.length} TV(s) (interval 60s)...`
    : `DisplayGrid Hotel LAN ADB Relay (Auto-Sync) running against ${SERVER} (interval 60s)...`
);

runCycle();
