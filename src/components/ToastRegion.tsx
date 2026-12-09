import { useEffect, useRef } from 'react';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

interface ToastRegionProps {
  toasts: ToastMessage[];
  suppressDisplay: boolean;
  onDismiss: (id: number) => void;
}

export function ToastRegion({ toasts, suppressDisplay, onDismiss }: ToastRegionProps) {
  const regionRef = useRef<HTMLDivElement>(null);
  const announcerRef = useRef<HTMLDivElement>(null);
  const lastAnnouncedIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
      import('@oddbird/popover-polyfill');
    }
  }, []);

  useEffect(() => {
    const el = regionRef.current as (HTMLDivElement & {
      showPopover?: () => void;
      hidePopover?: () => void;
    }) | null;
    if (!el) return;

    const shouldShow = toasts.length > 0 && !suppressDisplay;
    try {
      const isOpen = el.matches(':popover-open');
      if (shouldShow && !isOpen) {
        el.showPopover?.();
      } else if (!shouldShow && isOpen) {
        el.hidePopover?.();
      }
    } catch {
      // Fallback if polyfill is still loading.
    }

    const latest = toasts[toasts.length - 1];
    if (shouldShow && latest && latest.id !== lastAnnouncedIdRef.current && announcerRef.current) {
      lastAnnouncedIdRef.current = latest.id;
      announcerRef.current.textContent = '';
      window.setTimeout(() => {
        if (announcerRef.current) {
          announcerRef.current.textContent = latest.text;
        }
      }, 60);
    }
  }, [suppressDisplay, toasts]);

  return (
    <>
      <div ref={announcerRef} className="visually-hidden" aria-live="polite" aria-atomic="true" />
      <div
        ref={regionRef}
        role="region"
        aria-label="Notifications"
        className="toast-stack"
        {...({ popover: 'manual' } as Record<string, string>)}
      >
        {!suppressDisplay &&
          toasts.map((toast) => (
            <div key={toast.id} className={`toast-card toast-${toast.tone}`}>
              <span aria-hidden="true" className="toast-icon">
                {toast.tone === 'error' ? '❌' : toast.tone === 'success' ? '✅' : 'ℹ️'}
              </span>
              <span className="toast-text">{toast.text}</span>
              <button
                type="button"
                className="toast-close"
                aria-label={`Dismiss notification: ${toast.text}`}
                onClick={() => onDismiss(toast.id)}
              >
                ✕
              </button>
            </div>
          ))}
      </div>
    </>
  );
}
