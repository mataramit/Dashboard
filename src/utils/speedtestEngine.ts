export type SpeedtestProviderKind = 'mlab' | 'cloudflare' | 'app';

export interface SpeedtestServerPreset {
  id: string;
  name: string;
  shortName?: string;
  city: string;
  country: string;
  provider: string;
  kind: SpeedtestProviderKind;
  isMain?: boolean;
  isSingaporeOption?: boolean;
  recommended?: boolean;
  preferredHostname?: string;
  coords?: { lat: number; lon: number };
}

export interface ResolvedMlabTarget {
  machine: string;
  hostname: string;
  city: string;
  country: string;
  downloadUrl: string;
  uploadUrl: string;
  fetchedAt: number;
}

export interface ProbedServer extends SpeedtestServerPreset {
  pingMs: number | null;
  status: 'pending' | 'ready' | 'unreachable';
  resolvedHost?: string;
  resolvedLocation?: string;
  isClosest?: boolean;
  mlabTarget?: ResolvedMlabTarget;
}

export interface ClientNetworkInfo {
  ip: string | null;
  city: string | null;
  country: string | null;
  colo: string | null;
  asn: string | null;
  isp: string | null;
}

export type SpeedtestPhase =
  | 'idle'
  | 'ping'
  | 'download'
  | 'upload'
  | 'done'
  | 'error'
  | 'cancelled';

export interface SpeedtestProgressUpdate {
  phase: SpeedtestPhase;
  currentMbps: number;
  progressRatio: number; // 0..1 within active phase
  pingMs: number | null;
  jitterMs: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  downloadSamples: number[];
  uploadSamples: number[];
  activeServerName?: string;
  activeServerLocation?: string;
  fallbackNotice?: string;
}

export interface SpeedtestFinalResult {
  serverId: string;
  serverName: string;
  serverLocation: string;
  pingMs: number | null;
  jitterMs: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  downloadBytes: number;
  uploadBytes: number;
  downloadSamples: number[];
  uploadSamples: number[];
  fallbackNotice?: string;
}

export const SPEEDTEST_SERVER_PRESETS: SpeedtestServerPreset[] = [
  {
    id: 'sg-mlab',
    name: 'Singapore (Utama)',
    shortName: 'Singapore',
    city: 'Singapore',
    country: 'SG',
    provider: 'M-Lab NDT7 · Auto SG',
    kind: 'mlab',
    isMain: true,
    isSingaporeOption: true,
    coords: { lat: 1.3521, lon: 103.8198 },
  },
  {
    id: 'mlab-nearest',
    name: 'Auto Terdekat (Global)',
    city: 'Lokasi Terdekat',
    country: 'AUTO',
    provider: 'M-Lab NDT7',
    kind: 'mlab',
  },
  {
    id: 'dps-mlab',
    name: 'Denpasar / Bali',
    city: 'Denpasar',
    country: 'ID',
    provider: 'M-Lab NDT7',
    kind: 'mlab',
    coords: { lat: -8.5833, lon: 116.1167 },
  },
  {
    id: 'jkt-mlab',
    name: 'Jakarta',
    city: 'Jakarta',
    country: 'ID',
    provider: 'M-Lab NDT7',
    kind: 'mlab',
    coords: { lat: -6.2088, lon: 106.8456 },
  },
  {
    id: 'cf-edge',
    name: 'Cloudflare Edge',
    city: 'Edge Terdekat',
    country: 'ANYCAST',
    provider: 'Cloudflare Speed',
    kind: 'cloudflare',
  },
  {
    id: 'kul-mlab',
    name: 'Kuala Lumpur',
    city: 'Kuala Lumpur',
    country: 'MY',
    provider: 'M-Lab NDT7',
    kind: 'mlab',
    coords: { lat: 3.139, lon: 101.6869 },
  },
  {
    id: 'hkg-mlab',
    name: 'Hong Kong',
    city: 'Hong Kong',
    country: 'HK',
    provider: 'M-Lab NDT7',
    kind: 'mlab',
    coords: { lat: 22.3193, lon: 114.1694 },
  },
  {
    id: 'tyo-mlab',
    name: 'Tokyo',
    city: 'Tokyo',
    country: 'JP',
    provider: 'M-Lab NDT7',
    kind: 'mlab',
    coords: { lat: 35.6762, lon: 139.6503 },
  },
  {
    id: 'syd-mlab',
    name: 'Sydney',
    city: 'Sydney',
    country: 'AU',
    provider: 'M-Lab NDT7',
    kind: 'mlab',
    coords: { lat: -33.8688, lon: 151.2093 },
  },
  {
    id: 'app-edge',
    name: 'Server Aplikasi (Aston Hub)',
    city: 'Origin Server',
    country: 'HOST',
    provider: 'Aston Edge',
    kind: 'app',
  },
];

interface MlabLocateApiResponse {
  results?: Array<{
    machine?: string;
    hostname?: string;
    location?: {
      city?: string;
      country?: string;
    };
    urls?: Record<string, string>;
  }>;
}

const KNOWN_PROVIDER_LABELS: ReadonlyArray<[RegExp, string]> = [
  [/googleoim|google/i, 'Google'],
  [/equinix/i, 'Equinix'],
  [/mlab-oti/i, 'M-Lab OTI'],
  [/digitalocean/i, 'DigitalOcean'],
  [/vultr/i, 'Vultr'],
  [/linode|akamai/i, 'Akamai / Linode'],
  [/ovh/i, 'OVH'],
  [/oracle/i, 'Oracle Cloud'],
  [/aws|amazon/i, 'AWS'],
  [/azure/i, 'Azure'],
  [/singtel/i, 'Singtel'],
  [/starhub/i, 'StarHub'],
  [/\bm1\b|m1net/i, 'M1'],
  [/cloudflare/i, 'Cloudflare'],
  [/fastly/i, 'Fastly'],
  [/hetzner/i, 'Hetzner'],
  [/telstra/i, 'Telstra'],
  [/pccw/i, 'PCCW'],
  [/ntt/i, 'NTT'],
  [/gsl/i, 'GSL Networks'],
  [/xcore|datacamp/i, 'Datacamp'],
];

function formatMlabNodeInfo(target: ResolvedMlabTarget): {
  providerLabel: string;
  nodeCode: string;
  displayName: string;
  shortName: string;
} {
  const host = target.hostname || target.machine;
  const sinMatch = host.match(/(sin\d+)/i);
  const nodeCode = sinMatch ? sinMatch[1].toUpperCase() : '';

  let providerLabel = '';
  for (const [pattern, label] of KNOWN_PROVIDER_LABELS) {
    if (pattern.test(host)) {
      providerLabel = label;
      break;
    }
  }

  if (!providerLabel) {
    // Parse autojoin token like ndt-sin1234-abc.providername.autojoin.measurement-lab.org
    const parts = host.split('.');
    const autoIdx = parts.indexOf('autojoin');
    if (autoIdx > 0) {
      const raw = parts[autoIdx - 1];
      providerLabel = raw
        .replace(/[-_]+/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
    } else if (parts[0]) {
      providerLabel = parts[0].replace(/^ndt-/i, '').toUpperCase();
    } else {
      providerLabel = 'M-Lab';
    }
  }

  const cityPrefix =
    target.country.toUpperCase() === 'SG'
      ? 'Singapore'
      : target.city || target.country || 'M-Lab';

  const suffix = nodeCode && !providerLabel.toUpperCase().includes(nodeCode)
    ? `${providerLabel} (${nodeCode})`
    : providerLabel;

  return {
    providerLabel,
    nodeCode,
    displayName: `${cityPrefix} · ${suffix}`,
    shortName: `SG · ${providerLabel}`,
  };
}

const MLAB_PROTOCOL = 'net.measurementlab.ndt.v7';
const TEST_DURATION_MS = 8500;
const WARMUP_DISCARD_MS = 1400;

let cachedRandomChunk64K: Uint8Array<ArrayBuffer> | null = null;
function getRandomChunk64K(): Uint8Array<ArrayBuffer> {
  if (cachedRandomChunk64K) return cachedRandomChunk64K;
  const buf = new Uint8Array(new ArrayBuffer(64 * 1024));
  let state = 0x9e3779b9;
  for (let i = 0; i < buf.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    buf[i] = state & 0xff;
  }
  cachedRandomChunk64K = buf;
  return buf;
}

function buildRandomBlob(bytes: number): Uint8Array<ArrayBuffer> {
  const chunk = getRandomChunk64K();
  const out = new Uint8Array(new ArrayBuffer(bytes));
  for (let offset = 0; offset < bytes; offset += chunk.length) {
    const remaining = Math.min(chunk.length, bytes - offset);
    out.set(remaining === chunk.length ? chunk : chunk.subarray(0, remaining), offset);
  }
  return out;
}

function combineSignals(parent: AbortSignal, timeoutMs: number): AbortSignal {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (parent.aborted) {
    controller.abort();
    return controller.signal;
  }
  parent.addEventListener('abort', onAbort, { once: true });
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  controller.signal.addEventListener(
    'abort',
    () => {
      window.clearTimeout(timer);
      parent.removeEventListener('abort', onAbort);
    },
    { once: true }
  );
  return controller.signal;
}

export async function fetchClientNetworkInfo(
  signal?: AbortSignal
): Promise<ClientNetworkInfo> {
  const info: ClientNetworkInfo = {
    ip: null,
    city: null,
    country: null,
    colo: null,
    asn: null,
    isp: null,
  };

  const controller = new AbortController();
  const effectiveSignal = signal ? combineSignals(signal, 4000) : controller.signal;
  const fallbackTimer = signal
    ? null
    : window.setTimeout(() => controller.abort(), 4000);

  try {
    const [cfRes, appRes] = await Promise.allSettled([
      fetch('https://speed.cloudflare.com/__down?bytes=0', {
        cache: 'no-store',
        signal: effectiveSignal,
      }),
      fetch('/api/speedtest/ping', {
        cache: 'no-store',
        signal: effectiveSignal,
      }),
    ]);

    if (cfRes.status === 'fulfilled' && cfRes.value.ok) {
      const h = cfRes.value.headers;
      info.ip = h.get('cf-meta-ip') || info.ip;
      info.city = h.get('cf-meta-city') || info.city;
      info.country = h.get('cf-meta-country') || info.country;
      info.colo = h.get('cf-meta-colo') || info.colo;
      const asn = h.get('cf-meta-asn');
      if (asn) info.asn = `AS${asn}`;
    }

    if (appRes.status === 'fulfilled' && appRes.value.ok) {
      const data = (await appRes.value.json().catch(() => null)) as
        | {
            ip?: string;
            clientIp?: string | null;
            city?: string | null;
            country?: string | null;
            colo?: string | null;
            asn?: number | null;
            isp?: string | null;
          }
        | null;
      if (data) {
        info.ip = info.ip || data.clientIp || null;
        info.city = info.city || data.city || null;
        info.country = info.country || data.country || null;
        info.colo = info.colo || data.colo || null;
        if (!info.asn && data.asn) info.asn = `AS${data.asn}`;
        info.isp = data.isp || info.isp;
      }
    }
  } finally {
    if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
  }

  return info;
}

async function locateMlabTargets(
  coords: { lat: number; lon: number } | undefined,
  signal: AbortSignal
): Promise<ResolvedMlabTarget[]> {
  const qs = coords
    ? `?lat=${encodeURIComponent(coords.lat)}&lon=${encodeURIComponent(coords.lon)}`
    : '';
  const res = await fetch(
    `https://locate.measurementlab.net/v2/nearest/ndt/ndt7${qs}`,
    {
      cache: 'no-store',
      signal: combineSignals(signal, 5500),
    }
  );
  if (!res.ok) {
    throw new Error(`M-Lab locate HTTP ${res.status}`);
  }
  const payload = (await res.json()) as MlabLocateApiResponse;
  const list = Array.isArray(payload.results) ? payload.results : [];
  const targets: ResolvedMlabTarget[] = [];

  for (const entry of list) {
    const machine = entry.machine?.trim();
    const dl = entry.urls?.['wss:///ndt/v7/download'];
    const ul = entry.urls?.['wss:///ndt/v7/upload'];
    if (!machine || !dl || !ul) continue;

    let urlHost = '';
    try {
      urlHost = new URL(dl).hostname;
    } catch {
      urlHost = '';
    }
    // Critical: M-Lab's `entry.machine` does NOT serve HTTPS; `entry.hostname` (matching the WSS URL host) does.
    const hostname = entry.hostname?.trim() || urlHost || machine;

    targets.push({
      machine,
      hostname,
      city: entry.location?.city?.trim() || '',
      country: entry.location?.country?.trim() || '',
      downloadUrl: dl,
      uploadUrl: ul,
      fetchedAt: Date.now(),
    });
  }

  return targets;
}

async function measureHttpsRttSamples(
  url: string,
  options: { count: number; mode: RequestMode },
  signal: AbortSignal
): Promise<{ pingMs: number; jitterMs: number }> {
  const rtts: number[] = [];

  for (let i = 0; i < options.count; i++) {
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const sep = url.includes('?') ? '&' : '?';
    const bustUrl = `${url}${sep}_t=${Date.now()}-${i}`;
    const start = performance.now();
    await fetch(bustUrl, {
      method: 'GET',
      mode: options.mode,
      cache: 'no-store',
      signal: combineSignals(signal, 4000),
    });
    const elapsed = Math.max(0.5, performance.now() - start);
    rtts.push(elapsed);
  }

  // Discard first cold DNS/TLS warmup sample when multiple samples exist
  const clean = rtts.length > 1 ? rtts.slice(1) : rtts;
  const minRtt = Math.min(...clean);
  let jitterSum = 0;
  for (let i = 1; i < clean.length; i++) {
    jitterSum += Math.abs(clean[i] - clean[i - 1]);
  }
  const jitterMs = clean.length > 1 ? jitterSum / (clean.length - 1) : 0;

  return {
    pingMs: Math.round(minRtt * 10) / 10,
    jitterMs: Math.round(jitterMs * 10) / 10,
  };
}

export async function probeServerPreset(
  preset: SpeedtestServerPreset,
  signal: AbortSignal
): Promise<ProbedServer> {
  try {
    if (preset.kind === 'cloudflare') {
      const rtts: number[] = [];
      let colo: string | null = null;
      let cfCity: string | null = null;

      for (let i = 0; i < 3; i++) {
        const start = performance.now();
        const res = await fetch(
          `https://speed.cloudflare.com/__down?bytes=0&_t=${Date.now()}-${i}`,
          {
            cache: 'no-store',
            signal: combineSignals(signal, 4000),
          }
        );
        const elapsed = Math.max(0.5, performance.now() - start);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        colo = res.headers.get('cf-meta-colo') || colo;
        cfCity = res.headers.get('cf-meta-city') || cfCity;
        rtts.push(elapsed);
      }
      const clean = rtts.slice(1);
      return {
        ...preset,
        pingMs: Math.round(Math.min(...clean) * 10) / 10,
        status: 'ready',
        resolvedHost: 'speed.cloudflare.com',
        resolvedLocation: colo
          ? `${cfCity || 'Edge'} (${colo})`
          : 'Anycast Edge',
      };
    }

    if (preset.kind === 'app') {
      const { pingMs } = await measureHttpsRttSamples(
        '/api/speedtest/ping',
        { count: 3, mode: 'same-origin' },
        signal
      );
      return {
        ...preset,
        pingMs,
        status: 'ready',
        resolvedHost: window.location.host,
        resolvedLocation: 'Server Aplikasi',
      };
    }

    // M-Lab NDT7 target
    const targets = await locateMlabTargets(preset.coords, signal);
    const preferred =
      (preset.preferredHostname
        ? targets.find(
            (t) =>
              t.hostname.toLowerCase() === preset.preferredHostname!.toLowerCase()
          )
        : undefined) ||
      (preset.country !== 'AUTO'
        ? targets.find(
            (t) => t.country.toUpperCase() === preset.country.toUpperCase()
          )
        : undefined) ||
      targets[0];

    if (!preferred) {
      throw new Error('Tidak ada node M-Lab tersedia.');
    }

    const { pingMs } = await measureHttpsRttSamples(
      `https://${preferred.hostname}/`,
      { count: 3, mode: 'no-cors' },
      signal
    );

    const locText = [preferred.city, preferred.country].filter(Boolean).join(', ');
    const nodeInfo = formatMlabNodeInfo(preferred);
    return {
      ...preset,
      pingMs,
      status: 'ready',
      resolvedHost: preferred.hostname,
      resolvedLocation:
        preset.id === 'sg-mlab'
          ? `${nodeInfo.providerLabel}${nodeInfo.nodeCode ? ` (${nodeInfo.nodeCode})` : ''} · ${locText || 'Singapore, SG'}`
          : locText || preset.city,
      mlabTarget: preferred,
    };
  } catch {
    return {
      ...preset,
      pingMs: null,
      status: 'unreachable',
    };
  }
}

export async function probeAllSpeedtestServers(
  signal: AbortSignal,
  onPartialUpdate?: (servers: ProbedServer[]) => void
): Promise<{
  servers: ProbedServer[];
  closestId: string;
  recommendedId: string;
  defaultServerId: string;
}> {
  const initial: ProbedServer[] = SPEEDTEST_SERVER_PRESETS.map((p) => ({
    ...p,
    pingMs: null,
    status: 'pending',
  }));
  onPartialUpdate?.(initial);

  const baseResults = [...initial];
  let sgNodeResults: ProbedServer[] = [];

  const emitCombined = () => {
    if (signal.aborted) return;
    const sgMainIdx = baseResults.findIndex((s) => s.id === 'sg-mlab');
    if (sgMainIdx >= 0 && sgNodeResults.length > 0) {
      const merged = [
        ...baseResults.slice(0, sgMainIdx + 1),
        ...sgNodeResults,
        ...baseResults.slice(sgMainIdx + 1),
      ];
      onPartialUpdate?.(merged);
    } else {
      onPartialUpdate?.([...baseResults]);
    }
  };

  // Discover and probe ALL live Singapore M-Lab nodes so users get named Singapore options
  const probeSingaporeNodes = async () => {
    try {
      const sgCoords = { lat: 1.3521, lon: 103.8198 };
      const allTargets = await locateMlabTargets(sgCoords, signal);
      const uniqueSgTargets: ResolvedMlabTarget[] = [];
      const seenHosts = new Set<string>();
      for (const t of allTargets) {
        if (t.country.toUpperCase() !== 'SG') continue;
        const key = t.hostname.toLowerCase();
        if (seenHosts.has(key)) continue;
        seenHosts.add(key);
        uniqueSgTargets.push(t);
      }

      if (uniqueSgTargets.length === 0) {
        const sgIdx = baseResults.findIndex((s) => s.id === 'sg-mlab');
        if (sgIdx >= 0) {
          baseResults[sgIdx] = {
            ...baseResults[sgIdx],
            pingMs: null,
            status: 'unreachable',
          };
          emitCombined();
        }
        return;
      }

      sgNodeResults = uniqueSgTargets.map((target) => {
        const info = formatMlabNodeInfo(target);
        return {
          id: `sg-node-${target.hostname.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: info.displayName,
          shortName: info.shortName,
          city: target.city || 'Singapore',
          country: 'SG',
          provider: `M-Lab NDT7 · ${info.providerLabel}`,
          kind: 'mlab' as const,
          isSingaporeOption: true,
          preferredHostname: target.hostname,
          coords: sgCoords,
          pingMs: null,
          status: 'pending' as const,
          resolvedHost: target.hostname,
          resolvedLocation: [target.city || 'Singapore', 'SG'].filter(Boolean).join(', '),
          mlabTarget: target,
        };
      });
      emitCombined();

      await Promise.all(
        uniqueSgTargets.map(async (target, i) => {
          try {
            const { pingMs } = await measureHttpsRttSamples(
              `https://${target.hostname}/`,
              { count: 3, mode: 'no-cors' },
              signal
            );
            sgNodeResults[i] = {
              ...sgNodeResults[i],
              pingMs,
              status: 'ready',
            };
          } catch {
            sgNodeResults[i] = {
              ...sgNodeResults[i],
              pingMs: null,
              status: 'unreachable',
            };
          }
          emitCombined();
        })
      );

      // Update main Singapore preset ('sg-mlab') to point to the fastest reachable SG node
      const readySg = sgNodeResults
        .filter((n) => n.status === 'ready' && n.pingMs !== null && n.mlabTarget)
        .sort((a, b) => (a.pingMs ?? Infinity) - (b.pingMs ?? Infinity));
      const sgMainIdx = baseResults.findIndex((s) => s.id === 'sg-mlab');
      if (sgMainIdx >= 0) {
        if (readySg.length > 0 && readySg[0].mlabTarget) {
          const best = readySg[0];
          const info = formatMlabNodeInfo(best.mlabTarget!);
          baseResults[sgMainIdx] = {
            ...baseResults[sgMainIdx],
            pingMs: best.pingMs,
            status: 'ready',
            resolvedHost: best.resolvedHost,
            resolvedLocation: `${info.providerLabel}${info.nodeCode ? ` (${info.nodeCode})` : ''} · ${best.city}, SG`,
            preferredHostname: best.mlabTarget!.hostname,
            mlabTarget: best.mlabTarget,
          };
        } else {
          baseResults[sgMainIdx] = {
            ...baseResults[sgMainIdx],
            pingMs: null,
            status: 'unreachable',
          };
        }
        emitCombined();
      }
    } catch {
      const sgMainIdx = baseResults.findIndex((s) => s.id === 'sg-mlab');
      if (sgMainIdx >= 0) {
        baseResults[sgMainIdx] = {
          ...baseResults[sgMainIdx],
          pingMs: null,
          status: 'unreachable',
        };
        emitCombined();
      }
    }
  };

  await Promise.all([
    probeSingaporeNodes(),
    ...SPEEDTEST_SERVER_PRESETS.map(async (preset, idx) => {
      if (preset.id === 'sg-mlab') return;
      const probed = await probeServerPreset(preset, signal);
      baseResults[idx] = probed;
      emitCombined();
    }),
  ]);

  const sgMainIdx = baseResults.findIndex((s) => s.id === 'sg-mlab');
  const combined: ProbedServer[] =
    sgMainIdx >= 0 && sgNodeResults.length > 0
      ? [
          ...baseResults.slice(0, sgMainIdx + 1),
          ...sgNodeResults,
          ...baseResults.slice(sgMainIdx + 1),
        ]
      : [...baseResults];

  // Pick lowest-latency external internet server for "Terdekat"
  // (exclude 'app-edge' localhost/origin and 'sg-mlab' alias so a concrete server is highlighted)
  const readyInternet = combined.filter(
    (s) => s.status === 'ready' && s.pingMs !== null && s.kind !== 'app' && s.id !== 'sg-mlab'
  );
  const readyAny = combined.filter(
    (s) => s.status === 'ready' && s.pingMs !== null
  );
  const pool = readyInternet.length > 0 ? readyInternet : readyAny;

  let closest: ProbedServer | undefined;
  for (const s of pool) {
    if (!closest || (s.pingMs ?? Infinity) < (closest.pingMs ?? Infinity)) {
      closest = s;
    }
  }

  const sgServer = combined.find((s) => s.id === 'sg-mlab');
  const closestId = closest?.id || 'cf-edge';
  const recommendedId = closestId;

  // Main server is always Singapore when reachable; fall back to closest only if Singapore fails
  const defaultServerId =
    sgServer && sgServer.status === 'ready' ? sgServer.id : closestId;

  const finalized = combined.map((s) => ({
    ...s,
    isMain: s.id === 'sg-mlab',
    isClosest: s.id === closestId && s.status === 'ready',
    recommended: s.id === closestId && s.status === 'ready',
  }));

  return {
    servers: finalized,
    closestId,
    recommendedId,
    defaultServerId,
  };
}

interface ByteCheckpoint {
  t: number;
  bytes: number;
}

function computeWindowMbps(checkpoints: ByteCheckpoint[], windowMs = 900): number {
  if (checkpoints.length < 2) return 0;
  const latest = checkpoints[checkpoints.length - 1];
  const targetStart = latest.t - windowMs;
  let anchor = checkpoints[0];
  for (let i = checkpoints.length - 2; i >= 0; i--) {
    if (checkpoints[i].t <= targetStart) {
      anchor = checkpoints[i];
      break;
    }
  }
  const dtSec = (latest.t - anchor.t) / 1000;
  const dBytes = latest.bytes - anchor.bytes;
  if (dtSec <= 0.05 || dBytes <= 0) return 0;
  return (dBytes * 8) / (dtSec * 1_000_000);
}

function computeSustainedMbps(
  checkpoints: ByteCheckpoint[],
  warmupMs = WARMUP_DISCARD_MS
): number {
  if (checkpoints.length < 2) return 0;
  const startT = checkpoints[0].t;
  const end = checkpoints[checkpoints.length - 1];
  const totalElapsed = end.t - startT;
  if (totalElapsed <= 0) return 0;

  let anchor = checkpoints[0];
  if (totalElapsed > warmupMs + 1500) {
    const cutoff = startT + warmupMs;
    for (const cp of checkpoints) {
      if (cp.t >= cutoff) {
        anchor = cp;
        break;
      }
    }
  }

  const dtSec = (end.t - anchor.t) / 1000;
  const dBytes = Math.max(0, end.bytes - anchor.bytes);
  if (dtSec <= 0.1) return 0;
  return (dBytes * 8) / (dtSec * 1_000_000);
}

async function runMlabDownload(
  wsUrl: string,
  signal: AbortSignal,
  onTick: (liveMbps: number, progress: number, samples: number[]) => void
): Promise<{ mbps: number; bytes: number; minRttMs: number | null; samples: number[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl, MLAB_PROTOCOL);
    ws.binaryType = 'arraybuffer';

    const startTime = performance.now();
    let totalBytes = 0;
    let smoothedMbps = 0;
    let minKernelRttMs: number | null = null;
    const checkpoints: ByteCheckpoint[] = [{ t: startTime, bytes: 0 }];
    const samples: number[] = [];
    let lastSamplePush = startTime;
    let closed = false;
    let opened = false;

    const cleanup = () => {
      window.clearTimeout(connectTimer);
      window.clearTimeout(stopTimer);
      window.clearInterval(uiTimer);
      signal.removeEventListener('abort', onAbort);
    };

    const finish = () => {
      if (closed) return;
      closed = true;
      cleanup();
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      const now = performance.now();
      checkpoints.push({ t: now, bytes: totalBytes });
      const sustained = computeSustainedMbps(checkpoints);
      resolve({
        mbps: Math.round(sustained * 100) / 100,
        bytes: totalBytes,
        minRttMs: minKernelRttMs,
        samples,
      });
    };

    const onAbort = () => {
      closed = true;
      cleanup();
      try {
        ws.close();
      } catch {
        // ignore
      }
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    const connectTimer = window.setTimeout(() => {
      if (!opened && !closed) {
        closed = true;
        cleanup();
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error('Koneksi WebSocket download timeout.'));
      }
    }, 4500);

    const stopTimer = window.setTimeout(() => {
      finish();
    }, TEST_DURATION_MS + 1000);

    const uiTimer = window.setInterval(() => {
      if (closed || !opened) return;
      const now = performance.now();
      checkpoints.push({ t: now, bytes: totalBytes });
      const rawMbps = computeWindowMbps(checkpoints, 850);
      smoothedMbps =
        smoothedMbps === 0 ? rawMbps : smoothedMbps * 0.58 + rawMbps * 0.42;
      const progress = Math.min(1, (now - startTime) / TEST_DURATION_MS);

      if (now - lastSamplePush >= 300) {
        lastSamplePush = now;
        samples.push(Math.round(smoothedMbps * 10) / 10);
      }
      onTick(Math.round(smoothedMbps * 100) / 100, progress, [...samples]);

      if (now - startTime >= TEST_DURATION_MS) {
        finish();
      }
    }, 100);

    ws.onopen = () => {
      opened = true;
      window.clearTimeout(connectTimer);
    };

    ws.onmessage = (event) => {
      if (closed) return;
      if (typeof event.data === 'string') {
        try {
          const parsed = JSON.parse(event.data) as {
            BBRInfo?: { MinRTT?: number };
            TCPInfo?: { MinRTT?: number };
          };
          const rawMinRtt = parsed.BBRInfo?.MinRTT ?? parsed.TCPInfo?.MinRTT;
          if (typeof rawMinRtt === 'number' && rawMinRtt > 0) {
            const ms = Math.round((rawMinRtt / 1000) * 10) / 10;
            if (minKernelRttMs === null || ms < minKernelRttMs) {
              minKernelRttMs = ms;
            }
          }
        } catch {
          // ignore telemetry JSON parse error
        }
      } else if (event.data instanceof ArrayBuffer) {
        totalBytes += event.data.byteLength;
      } else if (event.data instanceof Blob) {
        totalBytes += event.data.size;
      }
    };

    ws.onerror = () => {
      if (!closed && !opened) {
        closed = true;
        cleanup();
        reject(new Error('Gagal terhubung ke server download M-Lab.'));
      } else {
        finish();
      }
    };

    ws.onclose = () => {
      if (!closed) {
        if (!opened && totalBytes === 0) {
          closed = true;
          cleanup();
          reject(new Error('Koneksi download M-Lab ditutup sebelum data diterima.'));
        } else {
          finish();
        }
      }
    };
  });
}

async function runMlabUpload(
  wsUrl: string,
  signal: AbortSignal,
  onTick: (liveMbps: number, progress: number, samples: number[]) => void
): Promise<{ mbps: number; bytes: number; samples: number[] }> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl, MLAB_PROTOCOL);
    const chunk = getRandomChunk64K();

    const startTime = performance.now();
    let totalSent = 0;
    let lastServerReceived = 0;
    let smoothedMbps = 0;
    const checkpoints: ByteCheckpoint[] = [{ t: startTime, bytes: 0 }];
    const samples: number[] = [];
    let lastSamplePush = startTime;
    let closed = false;
    let opened = false;
    let pumping = true;

    const getEffectiveBytes = () => {
      const clientInFlight = Math.max(0, totalSent - ws.bufferedAmount);
      return Math.max(lastServerReceived, clientInFlight);
    };

    const cleanup = () => {
      window.clearTimeout(connectTimer);
      window.clearTimeout(stopTimer);
      window.clearInterval(pumpTimer);
      window.clearInterval(uiTimer);
      signal.removeEventListener('abort', onAbort);
    };

    const finish = () => {
      if (closed) return;
      closed = true;
      pumping = false;
      cleanup();
      const finalBytes = getEffectiveBytes();
      const now = performance.now();
      checkpoints.push({ t: now, bytes: finalBytes });
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        try {
          ws.close();
        } catch {
          // ignore
        }
      }
      const sustained = computeSustainedMbps(checkpoints);
      resolve({
        mbps: Math.round(sustained * 100) / 100,
        bytes: finalBytes,
        samples,
      });
    };

    const onAbort = () => {
      closed = true;
      pumping = false;
      cleanup();
      try {
        ws.close();
      } catch {
        // ignore
      }
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });

    const connectTimer = window.setTimeout(() => {
      if (!opened && !closed) {
        closed = true;
        cleanup();
        try {
          ws.close();
        } catch {
          // ignore
        }
        reject(new Error('Koneksi WebSocket upload timeout.'));
      }
    }, 4500);

    const stopTimer = window.setTimeout(() => {
      finish();
    }, TEST_DURATION_MS + 1000);

    const pump = () => {
      if (closed || !pumping || ws.readyState !== WebSocket.OPEN) return;
      const elapsed = performance.now() - startTime;
      if (elapsed >= TEST_DURATION_MS - 250) {
        pumping = false;
        window.setTimeout(finish, 250);
        return;
      }
      while (
        pumping &&
        ws.readyState === WebSocket.OPEN &&
        ws.bufferedAmount < 768 * 1024
      ) {
        ws.send(chunk);
        totalSent += chunk.byteLength;
      }
    };

    const pumpTimer = window.setInterval(pump, 16);

    const uiTimer = window.setInterval(() => {
      if (closed || !opened) return;
      const now = performance.now();
      const bytesNow = getEffectiveBytes();
      checkpoints.push({ t: now, bytes: bytesNow });
      const rawMbps = computeWindowMbps(checkpoints, 900);
      smoothedMbps =
        smoothedMbps === 0 ? rawMbps : smoothedMbps * 0.58 + rawMbps * 0.42;
      const progress = Math.min(1, (now - startTime) / TEST_DURATION_MS);

      if (now - lastSamplePush >= 300) {
        lastSamplePush = now;
        samples.push(Math.round(smoothedMbps * 10) / 10);
      }
      onTick(Math.round(smoothedMbps * 100) / 100, progress, [...samples]);
    }, 100);

    ws.onopen = () => {
      opened = true;
      window.clearTimeout(connectTimer);
      pump();
    };

    ws.onmessage = (event) => {
      if (closed || typeof event.data !== 'string') return;
      try {
        const parsed = JSON.parse(event.data) as {
          TCPInfo?: { BytesReceived?: number };
        };
        const recv = parsed.TCPInfo?.BytesReceived;
        if (typeof recv === 'number' && recv > lastServerReceived) {
          lastServerReceived = recv;
        }
      } catch {
        // ignore
      }
    };

    ws.onerror = () => {
      if (!closed && !opened) {
        closed = true;
        cleanup();
        reject(new Error('Gagal terhubung ke server upload M-Lab.'));
      } else {
        finish();
      }
    };

    ws.onclose = () => {
      if (!closed) {
        if (!opened && totalSent === 0) {
          closed = true;
          cleanup();
          reject(new Error('Koneksi upload M-Lab terputus.'));
        } else {
          finish();
        }
      }
    };
  });
}

async function runHttpDownload(
  buildDownloadUrl: (bytes: number, seq: number) => string,
  signal: AbortSignal,
  onTick: (liveMbps: number, progress: number, samples: number[]) => void
): Promise<{ mbps: number; bytes: number; samples: number[] }> {
  const startTime = performance.now();
  const endTime = startTime + TEST_DURATION_MS;
  let totalBytes = 0;
  let seq = 0;
  let smoothedMbps = 0;
  const checkpoints: ByteCheckpoint[] = [{ t: startTime, bytes: 0 }];
  const samples: number[] = [];
  let lastSamplePush = startTime;

  const loopController = new AbortController();
  const combined = combineSignals(signal, TEST_DURATION_MS + 1500);
  const onParentAbort = () => loopController.abort();
  combined.addEventListener('abort', onParentAbort, { once: true });

  const uiTimer = window.setInterval(() => {
    const now = performance.now();
    checkpoints.push({ t: now, bytes: totalBytes });
    const rawMbps = computeWindowMbps(checkpoints, 850);
    smoothedMbps =
      smoothedMbps === 0 ? rawMbps : smoothedMbps * 0.58 + rawMbps * 0.42;
    const progress = Math.min(1, (now - startTime) / TEST_DURATION_MS);
    if (now - lastSamplePush >= 300) {
      lastSamplePush = now;
      samples.push(Math.round(smoothedMbps * 10) / 10);
    }
    onTick(Math.round(smoothedMbps * 100) / 100, progress, [...samples]);
    if (now >= endTime) {
      loopController.abort();
    }
  }, 100);

  const worker = async (workerIndex: number) => {
    const sizes = [512 * 1024, 2 * 1024 * 1024, 6 * 1024 * 1024, 12 * 1024 * 1024];
    let step = workerIndex === 0 ? 0 : 1;
    while (!loopController.signal.aborted && performance.now() < endTime) {
      const targetBytes = sizes[Math.min(step, sizes.length - 1)];
      step += 1;
      try {
        const res = await fetch(buildDownloadUrl(targetBytes, ++seq), {
          cache: 'no-store',
          signal: loopController.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (res.body) {
          const reader = res.body.getReader();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) totalBytes += value.byteLength;
            if (performance.now() >= endTime) {
              await reader.cancel().catch(() => {});
              break;
            }
          }
        } else {
          const buf = await res.arrayBuffer();
          totalBytes += buf.byteLength;
        }
      } catch (err) {
        if (loopController.signal.aborted || signal.aborted) break;
        if (workerIndex === 0 && totalBytes === 0) throw err;
        break;
      }
    }
  };

  try {
    await Promise.all([worker(0), worker(1), worker(2)]);
  } finally {
    window.clearInterval(uiTimer);
    combined.removeEventListener('abort', onParentAbort);
  }

  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  checkpoints.push({ t: performance.now(), bytes: totalBytes });
  const sustained = computeSustainedMbps(checkpoints);
  return {
    mbps: Math.round(sustained * 100) / 100,
    bytes: totalBytes,
    samples,
  };
}

function sendXhrUpload(
  url: string,
  payload: Uint8Array,
  signal: AbortSignal,
  onDeltaBytes: (delta: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let prevLoaded = 0;

    const onAbort = () => {
      xhr.abort();
      resolve();
    };
    signal.addEventListener('abort', onAbort, { once: true });

    xhr.open('POST', url, true);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');

    xhr.upload.onprogress = (ev) => {
      if (ev.loaded > prevLoaded) {
        const delta = ev.loaded - prevLoaded;
        prevLoaded = ev.loaded;
        onDeltaBytes(delta);
      }
    };

    xhr.onload = () => {
      signal.removeEventListener('abort', onAbort);
      if (payload.byteLength > prevLoaded && xhr.status >= 200 && xhr.status < 300) {
        onDeltaBytes(payload.byteLength - prevLoaded);
      }
      if (xhr.status >= 200 && xhr.status < 400) {
        resolve();
      } else {
        reject(new Error(`HTTP ${xhr.status}`));
      }
    };

    xhr.onerror = () => {
      signal.removeEventListener('abort', onAbort);
      reject(new Error('Upload XHR error'));
    };

    xhr.onabort = () => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    };

    const copy = new Uint8Array(payload.byteLength);
    copy.set(payload);
    xhr.send(new Blob([copy.buffer], { type: 'application/octet-stream' }));
  });
}

async function runHttpUpload(
  buildUploadUrl: (seq: number) => string,
  signal: AbortSignal,
  onTick: (liveMbps: number, progress: number, samples: number[]) => void
): Promise<{ mbps: number; bytes: number; samples: number[] }> {
  const startTime = performance.now();
  const endTime = startTime + TEST_DURATION_MS;
  let totalBytes = 0;
  let seq = 0;
  let smoothedMbps = 0;
  const checkpoints: ByteCheckpoint[] = [{ t: startTime, bytes: 0 }];
  const samples: number[] = [];
  let lastSamplePush = startTime;

  const loopController = new AbortController();
  const combined = combineSignals(signal, TEST_DURATION_MS + 1500);
  const onParentAbort = () => loopController.abort();
  combined.addEventListener('abort', onParentAbort, { once: true });

  const payloads = [
    buildRandomBlob(256 * 1024),
    buildRandomBlob(1024 * 1024),
    buildRandomBlob(3 * 1024 * 1024),
  ];

  const uiTimer = window.setInterval(() => {
    const now = performance.now();
    checkpoints.push({ t: now, bytes: totalBytes });
    const rawMbps = computeWindowMbps(checkpoints, 900);
    smoothedMbps =
      smoothedMbps === 0 ? rawMbps : smoothedMbps * 0.58 + rawMbps * 0.42;
    const progress = Math.min(1, (now - startTime) / TEST_DURATION_MS);
    if (now - lastSamplePush >= 300) {
      lastSamplePush = now;
      samples.push(Math.round(smoothedMbps * 10) / 10);
    }
    onTick(Math.round(smoothedMbps * 100) / 100, progress, [...samples]);
    if (now >= endTime) {
      loopController.abort();
    }
  }, 100);

  const worker = async (workerIndex: number) => {
    let step = workerIndex === 0 ? 0 : 1;
    while (!loopController.signal.aborted && performance.now() < endTime) {
      const payload = payloads[Math.min(step, payloads.length - 1)];
      step += 1;
      try {
        await sendXhrUpload(
          buildUploadUrl(++seq),
          payload,
          loopController.signal,
          (delta) => {
            totalBytes += delta;
          }
        );
      } catch (err) {
        if (loopController.signal.aborted || signal.aborted) break;
        if (workerIndex === 0 && totalBytes === 0) throw err;
        break;
      }
    }
  };

  try {
    await Promise.all([worker(0), worker(1), worker(2)]);
  } finally {
    window.clearInterval(uiTimer);
    combined.removeEventListener('abort', onParentAbort);
  }

  if (signal.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  checkpoints.push({ t: performance.now(), bytes: totalBytes });
  const sustained = computeSustainedMbps(checkpoints);
  return {
    mbps: Math.round(sustained * 100) / 100,
    bytes: totalBytes,
    samples,
  };
}

export async function executeSpeedtest(
  server: ProbedServer,
  signal: AbortSignal,
  onProgress: (update: SpeedtestProgressUpdate) => void
): Promise<SpeedtestFinalResult> {
  let effectiveKind: SpeedtestProviderKind = server.kind;
  let activeName = server.name;
  let activeLocation =
    server.resolvedLocation ||
    [server.city, server.country].filter(Boolean).join(', ');
  let fallbackNotice: string | undefined;

  let mlabTarget: ResolvedMlabTarget | null = null;
  let pingMs: number | null = null;
  let jitterMs: number | null = null;

  // Phase 1: Ping & Jitter
  onProgress({
    phase: 'ping',
    currentMbps: 0,
    progressRatio: 0.15,
    pingMs: null,
    jitterMs: null,
    downloadMbps: null,
    uploadMbps: null,
    downloadSamples: [],
    uploadSamples: [],
    activeServerName: activeName,
    activeServerLocation: activeLocation,
  });

  if (effectiveKind === 'mlab') {
    try {
      const freshTargets = await locateMlabTargets(server.coords, signal);
      const orderedCandidates: ResolvedMlabTarget[] = [];
      const seen = new Set<string>();
      const pushCandidate = (t?: ResolvedMlabTarget) => {
        if (!t) return;
        const k = t.hostname.toLowerCase();
        if (seen.has(k)) return;
        seen.add(k);
        orderedCandidates.push(t);
      };

      if (server.preferredHostname) {
        pushCandidate(
          freshTargets.find(
            (t) =>
              t.hostname.toLowerCase() === server.preferredHostname!.toLowerCase()
          )
        );
      }
      if (server.country !== 'AUTO') {
        freshTargets
          .filter((t) => t.country.toUpperCase() === server.country.toUpperCase())
          .forEach(pushCandidate);
      }
      freshTargets.forEach(pushCandidate);

      if (orderedCandidates.length === 0) {
        throw new Error('Node M-Lab tidak tersedia.');
      }

      let lastPingError: unknown = null;
      for (const candidate of orderedCandidates.slice(0, 3)) {
        try {
          const pingRes = await measureHttpsRttSamples(
            `https://${candidate.hostname}/`,
            { count: 5, mode: 'no-cors' },
            signal
          );
          mlabTarget = candidate;
          pingMs = pingRes.pingMs;
          jitterMs = pingRes.jitterMs;

          const nodeInfo = formatMlabNodeInfo(candidate);
          const loc = [candidate.city, candidate.country].filter(Boolean).join(', ');
          if (server.id === 'sg-mlab') {
            activeName = nodeInfo.displayName;
          }
          if (loc) activeLocation = `${nodeInfo.providerLabel} · ${loc}`;
          lastPingError = null;
          break;
        } catch (candidateErr) {
          if (signal.aborted) throw candidateErr;
          lastPingError = candidateErr;
        }
      }

      if (!mlabTarget) {
        throw lastPingError || new Error('Semua node M-Lab gagal merespons.');
      }
    } catch (err) {
      if (signal.aborted) throw err;
      effectiveKind = 'cloudflare';
      activeName = 'Cloudflare Edge';
      activeLocation = 'Anycast Edge (Fallback)';
      fallbackNotice = `Server ${server.name} tidak merespons, beralih ke Cloudflare Edge.`;
    }
  }

  if (effectiveKind === 'cloudflare') {
    try {
      const pingRes = await measureHttpsRttSamples(
        'https://speed.cloudflare.com/__down?bytes=0',
        { count: 6, mode: 'cors' },
        signal
      );
      pingMs = pingRes.pingMs;
      jitterMs = pingRes.jitterMs;
    } catch (err) {
      if (signal.aborted) throw err;
      effectiveKind = 'app';
      activeName = 'Server Aplikasi (Aston Hub)';
      activeLocation = 'Origin Server (Fallback)';
      fallbackNotice = 'Endpoint eksternal diblokir jaringan, memakai Server Aplikasi.';
    }
  }

  if (effectiveKind === 'app') {
    const pingRes = await measureHttpsRttSamples(
      '/api/speedtest/ping',
      { count: 6, mode: 'same-origin' },
      signal
    );
    pingMs = pingRes.pingMs;
    jitterMs = pingRes.jitterMs;
  }

  // Phase 2: Download
  let downloadMbps = 0;
  let downloadBytes = 0;
  let downloadSamples: number[] = [];

  onProgress({
    phase: 'download',
    currentMbps: 0,
    progressRatio: 0,
    pingMs,
    jitterMs,
    downloadMbps: null,
    uploadMbps: null,
    downloadSamples: [],
    uploadSamples: [],
    activeServerName: activeName,
    activeServerLocation: activeLocation,
    fallbackNotice,
  });

  if (effectiveKind === 'mlab' && mlabTarget) {
    try {
      const dl = await runMlabDownload(
        mlabTarget.downloadUrl,
        signal,
        (liveMbps, progress, samples) => {
          onProgress({
            phase: 'download',
            currentMbps: liveMbps,
            progressRatio: progress,
            pingMs,
            jitterMs,
            downloadMbps: liveMbps,
            uploadMbps: null,
            downloadSamples: samples,
            uploadSamples: [],
            activeServerName: activeName,
            activeServerLocation: activeLocation,
            fallbackNotice,
          });
        }
      );
      downloadMbps = dl.mbps;
      downloadBytes = dl.bytes;
      downloadSamples = dl.samples;
      if (dl.minRttMs !== null && (pingMs === null || dl.minRttMs < pingMs)) {
        pingMs = dl.minRttMs;
      }
    } catch (err) {
      if (signal.aborted) throw err;
      effectiveKind = 'cloudflare';
      activeName = 'Cloudflare Edge';
      activeLocation = 'Anycast Edge (Fallback)';
      fallbackNotice = `Stream download ${server.name} gagal, menggunakan Cloudflare Edge.`;
    }
  }

  if (effectiveKind === 'cloudflare') {
    try {
      const dl = await runHttpDownload(
        (bytes, seq) =>
          `https://speed.cloudflare.com/__down?bytes=${bytes}&_t=${Date.now()}-${seq}`,
        signal,
        (liveMbps, progress, samples) => {
          onProgress({
            phase: 'download',
            currentMbps: liveMbps,
            progressRatio: progress,
            pingMs,
            jitterMs,
            downloadMbps: liveMbps,
            uploadMbps: null,
            downloadSamples: samples,
            uploadSamples: [],
            activeServerName: activeName,
            activeServerLocation: activeLocation,
            fallbackNotice,
          });
        }
      );
      downloadMbps = dl.mbps;
      downloadBytes = dl.bytes;
      downloadSamples = dl.samples;
    } catch (err) {
      if (signal.aborted) throw err;
      effectiveKind = 'app';
      activeName = 'Server Aplikasi (Aston Hub)';
      activeLocation = 'Origin Server (Fallback)';
      fallbackNotice = 'Beralih ke Server Aplikasi karena koneksi eksternal terputus.';
    }
  }

  if (effectiveKind === 'app') {
    const dl = await runHttpDownload(
      (bytes, seq) =>
        `/api/speedtest/download?bytes=${bytes}&_t=${Date.now()}-${seq}`,
      signal,
      (liveMbps, progress, samples) => {
        onProgress({
          phase: 'download',
          currentMbps: liveMbps,
          progressRatio: progress,
          pingMs,
          jitterMs,
          downloadMbps: liveMbps,
          uploadMbps: null,
          downloadSamples: samples,
          uploadSamples: [],
          activeServerName: activeName,
          activeServerLocation: activeLocation,
          fallbackNotice,
        });
      }
    );
    downloadMbps = dl.mbps;
    downloadBytes = dl.bytes;
    downloadSamples = dl.samples;
  }

  // Phase 3: Upload
  let uploadMbps = 0;
  let uploadBytes = 0;
  let uploadSamples: number[] = [];

  onProgress({
    phase: 'upload',
    currentMbps: 0,
    progressRatio: 0,
    pingMs,
    jitterMs,
    downloadMbps,
    uploadMbps: null,
    downloadSamples,
    uploadSamples: [],
    activeServerName: activeName,
    activeServerLocation: activeLocation,
    fallbackNotice,
  });

  if (effectiveKind === 'mlab' && mlabTarget) {
    try {
      const ul = await runMlabUpload(
        mlabTarget.uploadUrl,
        signal,
        (liveMbps, progress, samples) => {
          onProgress({
            phase: 'upload',
            currentMbps: liveMbps,
            progressRatio: progress,
            pingMs,
            jitterMs,
            downloadMbps,
            uploadMbps: liveMbps,
            downloadSamples,
            uploadSamples: samples,
            activeServerName: activeName,
            activeServerLocation: activeLocation,
            fallbackNotice,
          });
        }
      );
      uploadMbps = ul.mbps;
      uploadBytes = ul.bytes;
      uploadSamples = ul.samples;
    } catch (err) {
      if (signal.aborted) throw err;
      effectiveKind = 'cloudflare';
      fallbackNotice =
        fallbackNotice ||
        `Upload ke ${server.name} terganggu, mengukur upload via Cloudflare Edge.`;
    }
  }

  if (effectiveKind === 'cloudflare') {
    try {
      const ul = await runHttpUpload(
        (seq) => `https://speed.cloudflare.com/__up?_t=${Date.now()}-${seq}`,
        signal,
        (liveMbps, progress, samples) => {
          onProgress({
            phase: 'upload',
            currentMbps: liveMbps,
            progressRatio: progress,
            pingMs,
            jitterMs,
            downloadMbps,
            uploadMbps: liveMbps,
            downloadSamples,
            uploadSamples: samples,
            activeServerName: activeName,
            activeServerLocation: activeLocation,
            fallbackNotice,
          });
        }
      );
      uploadMbps = ul.mbps;
      uploadBytes = ul.bytes;
      uploadSamples = ul.samples;
    } catch (err) {
      if (signal.aborted) throw err;
      effectiveKind = 'app';
    }
  }

  if (effectiveKind === 'app') {
    const ul = await runHttpUpload(
      (seq) => `/api/speedtest/upload?_t=${Date.now()}-${seq}`,
      signal,
      (liveMbps, progress, samples) => {
        onProgress({
          phase: 'upload',
          currentMbps: liveMbps,
          progressRatio: progress,
          pingMs,
          jitterMs,
          downloadMbps,
          uploadMbps: liveMbps,
          downloadSamples,
          uploadSamples: samples,
          activeServerName: activeName,
          activeServerLocation: activeLocation,
          fallbackNotice,
        });
      }
    );
    uploadMbps = ul.mbps;
    uploadBytes = ul.bytes;
    uploadSamples = ul.samples;
  }

  const finalResult: SpeedtestFinalResult = {
    serverId: server.id,
    serverName: activeName,
    serverLocation: activeLocation,
    pingMs,
    jitterMs,
    downloadMbps,
    uploadMbps,
    downloadBytes,
    uploadBytes,
    downloadSamples,
    uploadSamples,
    fallbackNotice,
  };

  onProgress({
    phase: 'done',
    currentMbps: downloadMbps,
    progressRatio: 1,
    pingMs,
    jitterMs,
    downloadMbps,
    uploadMbps,
    downloadSamples,
    uploadSamples,
    activeServerName: activeName,
    activeServerLocation: activeLocation,
    fallbackNotice,
  });

  return finalResult;
}
