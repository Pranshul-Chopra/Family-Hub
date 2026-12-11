export const INVITE_CODE_REGEX = /^[A-HJ-NP-Z2-9]{8}$/;
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateInviteCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let code = '';
  for (let i = 0; i < bytes.length; i += 1) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return code;
}

export function normalizeInviteCode(raw: string): string {
  const trimmed = raw.trim();
  // Support pasting a full invite URL (?invite=XXXXXXXX) or formatted code (XXXX-XXXX).
  try {
    if (trimmed.includes('://') || trimmed.includes('invite=')) {
      const url = trimmed.includes('://')
        ? new URL(trimmed)
        : new URL(`https://placeholder.local/${trimmed.startsWith('?') ? trimmed : `?${trimmed}`}`);
      const param = url.searchParams.get('invite');
      if (param) {
        return param.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      }
    }
  } catch {
    // Fall through to plain-string normalization.
  }

  return trimmed.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function formatInviteCode(code: string): string {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (clean.length === 8) {
    return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  }
  return clean;
}

export function validateFamilyName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Enter a name for your family group.';
  if (trimmed.length > 60) return 'Family name must be 60 characters or fewer.';
  return null;
}

export function validateInviteCodeInput(raw: string): string | null {
  const normalized = normalizeInviteCode(raw);
  if (!normalized) return 'Paste an invite link or enter the 8-character invite code.';
  if (!INVITE_CODE_REGEX.test(normalized)) {
    return 'Enter a valid 8-character invite code (letters and digits 2–9, e.g. 7K9M-2P4X).';
  }
  return null;
}

export function getInviteCodeFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const param = new URLSearchParams(window.location.search).get('invite');
  if (!param) return null;
  const normalized = normalizeInviteCode(param);
  return INVITE_CODE_REGEX.test(normalized) ? normalized : null;
}

export function buildInviteUrl(code: string): string {
  if (typeof window === 'undefined') return `?invite=${code}`;
  const url = new URL(window.location.origin);
  url.searchParams.set('invite', code);
  return url.toString();
}

export function safeHttpsUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function clearInviteFromUrl(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.searchParams.has('invite')) {
    url.searchParams.delete('invite');
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  }
}

export function friendlyFirebaseError(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = String((error as { code: unknown }).code);
    switch (code) {
      case 'auth/popup-closed-by-user':
        return 'Google sign-in was cancelled before finishing.';
      case 'auth/popup-blocked':
        return 'Your browser blocked the sign-in popup. Trying redirect sign-in instead.';
      case 'auth/unauthorized-domain':
        return 'This domain is not in Firebase Authorized Domains yet. Add it in Firebase Console → Authentication → Settings.';
      case 'auth/network-request-failed':
        return 'Network error while contacting Google/Firebase. Check your internet connection.';
      case 'permission-denied':
        return 'You do not have permission for this action, or you were removed from the family group.';
      case 'unavailable':
        return 'Connection to Firestore is temporarily unavailable. Changes will sync when online.';
      default:
        break;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}
