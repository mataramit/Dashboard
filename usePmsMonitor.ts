import { useCallback, useEffect, useRef, useState } from 'react';
import type { PmsStatusResult } from '../types';

const PMS_HOST = 'apse1.pms.sentec.io';
const PMS_URL = `https://${PMS_HOST}/`;

export function usePmsMonitor(intervalMs = 5000) {
  const [current, setCurrent] = useState<PmsStatusResult | null>(null);
  const [isChecking, setIsChecking] = useState(true);
  const abortRef = useRef<AbortController | null>(null);

  const checkNow = useCallback(async () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setIsChecking(true);

    let timedOut = false;
    const timeoutId = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 5000);
    const start = performance.now();

    try {
      // Probe directly from the user's device/browser so latency reflects each device's connection
      await fetch(`${PMS_URL}?_ping=${Date.now()}`, {
        method: 'HEAD',
        mode: 'no-cors',
        cache: 'no-store',
        signal: controller.signal,
      });

      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      const status: PmsStatusResult['status'] =
        latencyMs <= 240 ? 'online' : 'degraded';

      setCurrent({
        ok: true,
        host: PMS_HOST,
        status,
        latencyMs,
        httpLatencyMs: latencyMs,
        httpStatus: null,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      if ((err as Error).name === 'AbortError' && !timedOut) {
        return;
      }

      setCurrent({
        ok: false,
        host: PMS_HOST,
        status: 'offline',
        latencyMs: null,
        httpLatencyMs: null,
        httpStatus: null,
        checkedAt: new Date().toISOString(),
        error: 'Terputus',
      });
    } finally {
      window.clearTimeout(timeoutId);
      setIsChecking(false);
    }
  }, []);

  useEffect(() => {
    checkNow();
    const timer = window.setInterval(checkNow, intervalMs);
    return () => {
      window.clearInterval(timer);
      abortRef.current?.abort();
    };
  }, [checkNow, intervalMs]);

  return {
    current,
    isChecking,
    checkNow,
  };
}
