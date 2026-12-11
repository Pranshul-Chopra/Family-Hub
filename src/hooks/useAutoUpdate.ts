import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APP_RELEASE,
  applyAppUpdate,
  fetchServerVersion,
  hasVersionChanged,
  isUserActivelyEditing,
  wasReloadedForBuild,
  type VersionManifest,
} from '../lib/versioning';

export const SW_UPDATE_EVENT = 'familyhub:sw-update';
const AUTO_CHECK_MIN_GAP_MS = 60_000;
const PERIODIC_CHECK_MS = 10 * 60_000;

interface UseAutoUpdateOptions {
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
  pauseAutoReload?: boolean;
}

export function useAutoUpdate({ onNotify, pauseAutoReload = false }: UseAutoUpdateOptions) {
  const [checking, setChecking] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<VersionManifest | null>(null);
  const [applying, setApplying] = useState(false);
  const lastCheckAtRef = useRef(0);
  const autoApplyTimerRef = useRef<number | null>(null);

  const scheduleAutoApply = useCallback(
    (manifest: VersionManifest) => {
      if (wasReloadedForBuild(manifest.buildId)) {
        setPendingUpdate(manifest);
        return;
      }

      if (pauseAutoReload || isUserActivelyEditing()) {
        setPendingUpdate(manifest);
        return;
      }

      if (autoApplyTimerRef.current !== null) return;
      onNotify(`Installing update v${manifest.version}…`, 'info');
      setApplying(true);
      autoApplyTimerRef.current = window.setTimeout(() => {
        void applyAppUpdate(manifest.buildId);
      }, 650);
    },
    [onNotify, pauseAutoReload],
  );

  const checkForUpdates = useCallback(
    async (manual = false) => {
      const now = Date.now();
      if (!manual && now - lastCheckAtRef.current < AUTO_CHECK_MIN_GAP_MS) {
        return;
      }
      lastCheckAtRef.current = now;

      if (manual) setChecking(true);
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          await reg?.update().catch(() => undefined);
        }

        const server = await fetchServerVersion();
        if (!server) {
          if (manual) {
            onNotify('Could not reach update server right now.', 'info');
          }
          return;
        }

        if (hasVersionChanged(server, APP_RELEASE)) {
          setPendingUpdate(server);
          scheduleAutoApply(server);
        } else if (manual) {
          onNotify(`You're on the latest version (v${APP_RELEASE.version}).`, 'success');
        }
      } finally {
        if (manual) setChecking(false);
      }
    },
    [onNotify, scheduleAutoApply],
  );

  const applyPendingUpdate = useCallback(() => {
    const target = pendingUpdate?.buildId ?? `${APP_RELEASE.version}+sw-${Date.now()}`;
    setApplying(true);
    void applyAppUpdate(target);
  }, [pendingUpdate]);

  useEffect(() => {
    void checkForUpdates(false);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates(false);
      }
    };

    const onOnline = () => {
      void checkForUpdates(false);
    };

    const onSwUpdate = () => {
      void checkForUpdates(false);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('online', onOnline);
    window.addEventListener(SW_UPDATE_EVENT, onSwUpdate);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForUpdates(false);
      }
    }, PERIODIC_CHECK_MS);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('online', onOnline);
      window.removeEventListener(SW_UPDATE_EVENT, onSwUpdate);
      window.clearInterval(interval);
      if (autoApplyTimerRef.current !== null) {
        window.clearTimeout(autoApplyTimerRef.current);
      }
    };
  }, [checkForUpdates]);

  return {
    currentRelease: APP_RELEASE,
    checking,
    applying,
    pendingUpdate,
    checkForUpdates: () => void checkForUpdates(true),
    applyPendingUpdate,
  };
}
