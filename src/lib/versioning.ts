export interface VersionManifest {
  version: string;
  commit: string;
  buildId: string;
  builtAt: string;
}

const RELOAD_GUARD_KEY = 'familyHub_reloadedForBuild';

function readBuildConst(value: string | undefined, fallback: string): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

export const APP_RELEASE: VersionManifest = {
  version: readBuildConst(typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : undefined, '0.1.0'),
  commit: readBuildConst(typeof __APP_COMMIT__ !== 'undefined' ? __APP_COMMIT__ : undefined, 'local'),
  buildId: readBuildConst(typeof __APP_BUILD_ID__ !== 'undefined' ? __APP_BUILD_ID__ : undefined, '0.1.0+local'),
  builtAt: readBuildConst(typeof __APP_BUILT_AT__ !== 'undefined' ? __APP_BUILT_AT__ : undefined, ''),
};

export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => Number.parseInt(n, 10) || 0);

  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function isValidVersionManifest(raw: unknown): raw is VersionManifest {
  if (!raw || typeof raw !== 'object') return false;
  const candidate = raw as Record<string, unknown>;
  return (
    typeof candidate.version === 'string' &&
    candidate.version.length > 0 &&
    typeof candidate.commit === 'string' &&
    typeof candidate.buildId === 'string' &&
    candidate.buildId.length > 0 &&
    typeof candidate.builtAt === 'string'
  );
}

export function hasVersionChanged(server: VersionManifest, current: VersionManifest): boolean {
  if (server.buildId === current.buildId) return false;
  // Never downgrade to an older semver if CDN edge caches briefly lag behind.
  if (compareSemver(server.version, current.version) < 0) return false;
  return true;
}

export async function fetchServerVersion(): Promise<VersionManifest | null> {
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return isValidVersionManifest(data) ? data : null;
  } catch {
    return null;
  }
}

export function wasReloadedForBuild(buildId: string): boolean {
  try {
    return sessionStorage.getItem(RELOAD_GUARD_KEY) === buildId;
  } catch {
    return false;
  }
}

export function isUserActivelyEditing(): boolean {
  if (typeof document === 'undefined') return false;
  if (document.querySelector('dialog[open]')) return true;
  const active = document.activeElement;
  if (!active) return false;
  const tag = active.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export async function applyAppUpdate(targetBuildId: string): Promise<void> {
  try {
    sessionStorage.setItem(RELOAD_GUARD_KEY, targetBuildId);
  } catch {
    // Ignore storage quota issues.
  }

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update();
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }
    } catch {
      // Proceed with cache purge and reload.
    }
  }

  if ('caches' in window) {
    try {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith('family-hub-'))
          .map((key) => caches.delete(key)),
      );
    } catch {
      // Ignore cache API errors.
    }
  }

  window.location.reload();
}
