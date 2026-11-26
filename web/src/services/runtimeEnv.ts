export type StorageMode = 'server' | 'local';

let cachedMode: StorageMode | null = null;
let pendingProbe: Promise<StorageMode> | null = null;

function isKnownStaticHost(): boolean {
  if (typeof window === 'undefined') return true;
  const { protocol, hostname } = window.location;
  if (protocol === 'file:') return true;
  if (
    hostname.endsWith('.github.io') ||
    hostname.endsWith('.pages.dev') ||
    hostname.endsWith('.netlify.app') ||
    hostname.endsWith('.vercel.app')
  ) {
    return true;
  }
  return false;
}

export function getCachedStorageMode(): StorageMode {
  if (cachedMode) return cachedMode;
  return isKnownStaticHost() ? 'local' : 'server';
}

export async function detectStorageMode(): Promise<StorageMode> {
  if (cachedMode) return cachedMode;
  if (isKnownStaticHost()) {
    cachedMode = 'local';
    return cachedMode;
  }
  if (pendingProbe) return pendingProbe;

  pendingProbe = (async (): Promise<StorageMode> => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1500);
    try {
      const resp = await fetch('/healthz', {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
      });
      if (resp.ok) {
        const ct = resp.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const data = await resp.json().catch(() => null);
          if (data && data.ok === true) {
            cachedMode = 'server';
            return cachedMode;
          }
        }
      }
    } catch {
      // No backend server detected; use browser-local mode
    } finally {
      window.clearTimeout(timer);
    }
    cachedMode = 'local';
    return cachedMode;
  })();

  return pendingProbe;
}
