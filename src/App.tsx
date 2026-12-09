import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from './lib/firebase';
import {
  clearActiveFamily,
  ensureUserIndex,
  subscribeFamily,
  subscribeFamilyMembers,
  subscribeUserIndex,
  touchDevicePresence,
} from './lib/familyService';
import {
  clearInviteFromUrl,
  friendlyFirebaseError,
  getInviteCodeFromLocation,
} from './lib/validation';
import { useAutoUpdate } from './hooks/useAutoUpdate';
import type { FamilyDoc, FamilyMemberDoc, UserIndexDoc } from './types/family';
import { FamilyGroupView } from './components/FamilyGroupView';
import { OnboardingView } from './components/OnboardingView';
import { SignInView } from './components/SignInView';
import { ToastRegion, type ToastMessage } from './components/ToastRegion';
import { UpdateBar } from './components/UpdateBar';
import { VersionFooter } from './components/VersionFooter';

const PENDING_INVITE_STORAGE_KEY = 'familyHub_pendingInvite';

export function App() {
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [user, setUser] = useState<User | null>(null);
  const [userIndex, setUserIndex] = useState<UserIndexDoc | null>(null);
  const [family, setFamily] = useState<(FamilyDoc & { id: string }) | null>(null);
  const [members, setMembers] = useState<FamilyMemberDoc[]>([]);
  const [loadingGroup, setLoadingGroup] = useState(false);

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [pendingInvite, setPendingInvite] = useState<string | null>(() => {
    const fromUrl = getInviteCodeFromLocation();
    if (fromUrl) {
      sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    return sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY);
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const nextToastIdRef = useRef(1);
  const lastPresenceAtRef = useRef(0);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (text: string, tone: 'success' | 'error' | 'info' = 'info') => {
      const id = nextToastIdRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 5000);
    },
    [dismissToast],
  );

  const {
    currentRelease,
    checking: checkingUpdate,
    applying: applyingUpdate,
    pendingUpdate,
    checkForUpdates,
    applyPendingUpdate,
  } = useAutoUpdate({ onNotify: notify });

  // Resolve any pending OAuth redirect sign-in on mobile browsers.
  useEffect(() => {
    if (!auth) return;
    getRedirectResult(auth).catch((err) => {
      setAuthError(friendlyFirebaseError(err));
    });
  }, []);

  // Track Firebase Auth session.
  useEffect(() => {
    if (!auth) return;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setUserIndex(null);
        setFamily(null);
        setMembers([]);
        return;
      }

      try {
        await ensureUserIndex(nextUser);
      } catch (err) {
        notify(friendlyFirebaseError(err), 'error');
      }
    });

    return unsubscribe;
  }, [notify]);

  // Subscribe to current user's activeFamilyId pointer.
  useEffect(() => {
    if (!user) return;
    const unsubscribe = subscribeUserIndex(
      user.uid,
      (docData) => {
        setUserIndex(docData);
      },
      (err) => {
        notify(friendlyFirebaseError(err), 'error');
      },
    );
    return unsubscribe;
  }, [user, notify]);

  const activeFamilyId = userIndex?.activeFamilyId ?? null;

  // Subscribe to active family & member list; handle removal cleanly.
  useEffect(() => {
    if (!user || !activeFamilyId) {
      setFamily(null);
      setMembers([]);
      setLoadingGroup(false);
      return;
    }

    setLoadingGroup(true);
    let cancelled = false;

    const handleRemovedOrDenied = async (reason: string) => {
      if (cancelled) return;
      setFamily(null);
      setMembers([]);
      setLoadingGroup(false);
      try {
        await clearActiveFamily(user.uid);
      } catch {
        // Ignore if already cleared.
      }
      notify(reason, 'info');
    };

    const unsubFamily = subscribeFamily(
      activeFamilyId,
      (nextFamily) => {
        if (cancelled) return;
        setFamily(nextFamily);
        setLoadingGroup(false);
        if (!nextFamily) {
          void handleRemovedOrDenied('This family group no longer exists.');
        }
      },
      (err) => {
        if (
          err &&
          typeof err === 'object' &&
          'code' in err &&
          String((err as { code: unknown }).code) === 'permission-denied'
        ) {
          void handleRemovedOrDenied('You were removed from the family group.');
        } else {
          setLoadingGroup(false);
          notify(friendlyFirebaseError(err), 'error');
        }
      },
    );

    const unsubMembers = subscribeFamilyMembers(
      activeFamilyId,
      (nextMembers) => {
        if (cancelled) return;
        setMembers(nextMembers);
        const stillMember = nextMembers.some((m) => m.uid === user.uid);
        if (nextMembers.length > 0 && !stillMember) {
          void handleRemovedOrDenied('You were removed from the family group.');
        }
      },
      (err) => {
        if (
          err &&
          typeof err === 'object' &&
          'code' in err &&
          String((err as { code: unknown }).code) === 'permission-denied'
        ) {
          void handleRemovedOrDenied('You were removed from the family group.');
        }
      },
    );

    return () => {
      cancelled = true;
      unsubFamily();
      unsubMembers();
    };
  }, [activeFamilyId, notify, user]);

  // Keep device label & lastSeenAt updated when opening/foregrounding the app.
  useEffect(() => {
    if (!user || !activeFamilyId || !members.some((m) => m.uid === user.uid)) return;

    const ping = () => {
      const now = Date.now();
      if (now - lastPresenceAtRef.current < 120_000) return;
      lastPresenceAtRef.current = now;
      void touchDevicePresence(activeFamilyId, user).catch(() => {});
    };

    ping();

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        ping();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [activeFamilyId, members, user]);

  const clearPendingInvite = useCallback(() => {
    sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    clearInviteFromUrl();
    setPendingInvite(null);
  }, []);

  const handleGoogleSignIn = async () => {
    if (!auth || !googleProvider) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const code =
        error && typeof error === 'object' && 'code' in error
          ? String((error as { code: unknown }).code)
          : '';
      if (code === 'auth/popup-blocked') {
        setAuthError(friendlyFirebaseError(error));
        await signInWithRedirect(auth, googleProvider);
        return;
      }
      setAuthError(friendlyFirebaseError(error));
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      lastPresenceAtRef.current = 0;
      notify('Signed out.', 'info');
    } catch (error) {
      notify(friendlyFirebaseError(error), 'error');
    }
  };

  let content = null;

  if (!authReady || (user && activeFamilyId && loadingGroup && !family)) {
    content = (
      <main className="page-shell centered-shell">
        <div className="hero-card loading-card">
          <h1 className="page-title">Family Hub</h1>
          <p className="lead-text">Connecting your family space…</p>
          <progress aria-label="Loading family space" />
        </div>
      </main>
    );
  } else if (!isFirebaseConfigured || !user) {
    content = (
      <SignInView
        isConfigured={isFirebaseConfigured}
        pendingInviteCode={pendingInvite}
        busy={authBusy}
        errorMessage={authError}
        onGoogleSignIn={() => void handleGoogleSignIn()}
      />
    );
  } else if (!activeFamilyId || !family) {
    content = (
      <OnboardingView
        user={user}
        initialInviteCode={pendingInvite}
        onFamilyConnected={clearPendingInvite}
        onSignOut={() => void handleSignOut()}
        onNotify={notify}
      />
    );
  } else {
    content = (
      <FamilyGroupView
        user={user}
        family={family}
        members={members}
        onSignOut={() => void handleSignOut()}
        onLeftFamily={clearPendingInvite}
        onNotify={notify}
        onModalStateChange={setModalOpen}
      />
    );
  }

  return (
    <div className="app-frame">
      <UpdateBar
        pendingUpdate={pendingUpdate}
        applying={applyingUpdate}
        onApply={applyPendingUpdate}
      />
      {content}
      <VersionFooter
        release={currentRelease}
        checking={checkingUpdate}
        onCheckForUpdates={checkForUpdates}
      />
      <ToastRegion toasts={toasts} suppressDisplay={modalOpen} onDismiss={dismissToast} />
    </div>
  );
}
export default App;
