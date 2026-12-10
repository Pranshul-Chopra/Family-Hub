import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  ensureDefaultCriteria,
  ensureUserIndex,
  subscribeFamily,
  subscribeFamilyCriteria,
  subscribeFamilyMembers,
  subscribeFamilyRoutineRuns,
  subscribeFamilyRoutineTemplates,
  subscribeFamilyStockItems,
  subscribeUserIndex,
  touchDevicePresence,
} from './lib/familyService';
import {
  DEMO_PERSONAS,
  demoClearActiveFamily,
  demoTouchPresence,
  getDemoFamilySnapshot,
  getDemoUserIndex,
  resetDemoState,
  subscribeDemoChanges,
} from './lib/demoStore';
import {
  createDemoFamilyActions,
  createFirebaseFamilyActions,
  type ActiveUserProfile,
  type FamilyActions,
} from './lib/familyBackend';
import {
  clearInviteFromUrl,
  friendlyFirebaseError,
  getInviteCodeFromLocation,
} from './lib/validation';
import type { VersionManifest } from './lib/versioning';
import { useAutoUpdate } from './hooks/useAutoUpdate';
import type {
  CriteriaDoc,
  FamilyDoc,
  FamilyMemberDoc,
  RoutineRunDoc,
  RoutineTemplateDoc,
  StockItemDoc,
  UserIndexDoc,
} from './types/family';
import { AppNav, type AppTab } from './components/AppNav';
import { ComingSoonTabView } from './components/ComingSoonTabView';
import { DemoBar } from './components/DemoBar';
import { FamilyGroupView } from './components/FamilyGroupView';
import { HomeDashboardView } from './components/HomeDashboardView';
import { HubWorkspaceView, type HubSection } from './components/HubWorkspaceView';
import { OnboardingView } from './components/OnboardingView';
import { SignInView } from './components/SignInView';
import { ToastRegion, type ToastMessage } from './components/ToastRegion';
import { UpdateBar } from './components/UpdateBar';
import { VersionFooter } from './components/VersionFooter';

const PENDING_INVITE_STORAGE_KEY = 'familyHub_pendingInvite';
const DEMO_UID_STORAGE_KEY = 'familyHub_demoActiveUid';

function getInitialDemoUid(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const demoParam = params.get('demo');
  if (demoParam === '1' || demoParam === 'true') {
    const stored = sessionStorage.getItem(DEMO_UID_STORAGE_KEY);
    return stored || DEMO_PERSONAS[0].uid;
  }
  return sessionStorage.getItem(DEMO_UID_STORAGE_KEY);
}

export function App() {
  const [authReady, setAuthReady] = useState(!isFirebaseConfigured);
  const [user, setUser] = useState<User | null>(null);
  const [userIndex, setUserIndex] = useState<UserIndexDoc | null>(null);
  const [family, setFamily] = useState<(FamilyDoc & { id: string }) | null>(null);
  const [members, setMembers] = useState<FamilyMemberDoc[]>([]);
  const [criteria, setCriteria] = useState<CriteriaDoc[]>([]);
  const [stockItems, setStockItems] = useState<StockItemDoc[]>([]);
  const [routineTemplates, setRoutineTemplates] = useState<RoutineTemplateDoc[]>([]);
  const [routineRuns, setRoutineRuns] = useState<RoutineRunDoc[]>([]);
  const [loadingGroup, setLoadingGroup] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [hubSection, setHubSection] = useState<HubSection>('stock');
  const [hubCriteriaFilter, setHubCriteriaFilter] = useState<string>('all');
  const [demoUid, setDemoUid] = useState<string | null>(getInitialDemoUid);
  const [demoTick, setDemoTick] = useState(0);
  const [simulatedUpdate, setSimulatedUpdate] = useState<VersionManifest | null>(null);
  const [demoReleaseOverride, setDemoReleaseOverride] = useState<VersionManifest | null>(null);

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
  const seededCriteriaFamilyRef = useRef<string | null>(null);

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

  const isDemoMode = Boolean(demoUid);
  const activeDemoPersona = useMemo(
    () => (demoUid ? DEMO_PERSONAS.find((p) => p.uid === demoUid) ?? DEMO_PERSONAS[0] : null),
    [demoUid],
  );

  useEffect(() => {
    if (!isDemoMode) return;
    return subscribeDemoChanges(() => {
      setDemoTick((n) => n + 1);
    });
  }, [isDemoMode]);

  useEffect(() => {
    if (!auth) return;
    getRedirectResult(auth).catch((err) => {
      setAuthError(friendlyFirebaseError(err));
    });
  }, []);

  useEffect(() => {
    if (!auth) return;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        setUserIndex(null);
        setFamily(null);
        setMembers([]);
        setCriteria([]);
        setStockItems([]);
        setRoutineTemplates([]);
        setRoutineRuns([]);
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

  useEffect(() => {
    if (!user || isDemoMode) return;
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
  }, [isDemoMode, notify, user]);

  const activeFamilyId = userIndex?.activeFamilyId ?? null;

  useEffect(() => {
    if (!user || !activeFamilyId || isDemoMode) {
      if (!isDemoMode) {
        setFamily(null);
        setMembers([]);
        setCriteria([]);
        setStockItems([]);
        setRoutineTemplates([]);
        setRoutineRuns([]);
        setLoadingGroup(false);
      }
      return;
    }

    setLoadingGroup(true);
    let cancelled = false;

    const isPermissionDeniedError = (err: unknown) =>
      Boolean(
        err &&
          typeof err === 'object' &&
          'code' in err &&
          String((err as { code: unknown }).code) === 'permission-denied',
      );

    const handleRemovedOrDenied = async (reason: string) => {
      if (cancelled) return;
      setFamily(null);
      setMembers([]);
      setCriteria([]);
      setStockItems([]);
      setRoutineTemplates([]);
      setRoutineRuns([]);
      setLoadingGroup(false);
      try {
        await clearActiveFamily(user.uid, activeFamilyId);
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
        if (isPermissionDeniedError(err)) {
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
        if (isPermissionDeniedError(err)) {
          void handleRemovedOrDenied('You were removed from the family group.');
        }
      },
    );

    const unsubCriteria = subscribeFamilyCriteria(
      activeFamilyId,
      (nextCriteria) => {
        if (cancelled) return;
        setCriteria(nextCriteria);
        if (nextCriteria.length === 0 && seededCriteriaFamilyRef.current !== activeFamilyId) {
          seededCriteriaFamilyRef.current = activeFamilyId;
          void ensureDefaultCriteria(activeFamilyId, user.uid).catch(() => {});
        }
      },
      (err) => {
        if (isPermissionDeniedError(err)) return;
        notify(friendlyFirebaseError(err), 'error');
      },
    );

    const unsubStockItems = subscribeFamilyStockItems(
      activeFamilyId,
      user.uid,
      (nextItems) => {
        if (cancelled) return;
        setStockItems(nextItems);
      },
      (err) => {
        if (isPermissionDeniedError(err)) return;
        notify(friendlyFirebaseError(err), 'error');
      },
    );

    const unsubRoutineTemplates = subscribeFamilyRoutineTemplates(
      activeFamilyId,
      user.uid,
      (nextTemplates) => {
        if (cancelled) return;
        setRoutineTemplates(nextTemplates);
      },
      (err) => {
        if (isPermissionDeniedError(err)) return;
        notify(friendlyFirebaseError(err), 'error');
      },
    );

    const unsubRoutineRuns = subscribeFamilyRoutineRuns(
      activeFamilyId,
      user.uid,
      (nextRuns) => {
        if (cancelled) return;
        setRoutineRuns(nextRuns);
      },
      (err) => {
        if (isPermissionDeniedError(err)) return;
        notify(friendlyFirebaseError(err), 'error');
      },
    );

    return () => {
      cancelled = true;
      unsubFamily();
      unsubMembers();
      unsubCriteria();
      unsubStockItems();
      unsubRoutineTemplates();
      unsubRoutineRuns();
    };
  }, [activeFamilyId, isDemoMode, notify, user]);

  useEffect(() => {
    if (isDemoMode || !user || !activeFamilyId || !members.some((m) => m.uid === user.uid)) {
      return;
    }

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
  }, [activeFamilyId, isDemoMode, members, user]);

  const demoSnapshot = useMemo(() => {
    if (!activeDemoPersona) return null;
    void demoTick;
    const uIndex = getDemoUserIndex(activeDemoPersona.uid);
    if (!uIndex.activeFamilyId) {
      return {
        userIndex: uIndex,
        family: null,
        members: [] as FamilyMemberDoc[],
        criteria: [] as CriteriaDoc[],
        stockItems: [] as StockItemDoc[],
        routineTemplates: [] as RoutineTemplateDoc[],
        routineRuns: [] as RoutineRunDoc[],
        denied: false,
      };
    }
    const snap = getDemoFamilySnapshot(uIndex.activeFamilyId, activeDemoPersona.uid);
    return { userIndex: uIndex, ...snap };
  }, [activeDemoPersona, demoTick]);

  useEffect(() => {
    if (!activeDemoPersona || !demoSnapshot) return;
    if (demoSnapshot.denied || (demoSnapshot.userIndex.activeFamilyId && !demoSnapshot.family)) {
      demoClearActiveFamily(activeDemoPersona.uid);
      setDemoTick((n) => n + 1);
      notify(`${activeDemoPersona.displayName} was removed from the family group.`, 'info');
    }
  }, [activeDemoPersona, demoSnapshot, notify]);

  const clearPendingInvite = useCallback(() => {
    sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    clearInviteFromUrl();
    setPendingInvite(null);
  }, []);

  const handleLaunchDemo = useCallback(
    (mode: 'seeded' | 'empty') => {
      resetDemoState(mode);
      const startUid = DEMO_PERSONAS[0].uid;
      sessionStorage.setItem(DEMO_UID_STORAGE_KEY, startUid);
      setDemoUid(startUid);
      setActiveTab('home');
      setHubSection('stock');
      setHubCriteriaFilter('all');
      setSimulatedUpdate(null);
      setDemoReleaseOverride(null);
      notify(
        mode === 'seeded'
          ? 'Loaded Chopra Family with 4 connected devices.'
          : 'Started a fresh demo onboarding session.',
        'info',
      );
    },
    [notify],
  );

  const handleExitDemo = useCallback(() => {
    sessionStorage.removeItem(DEMO_UID_STORAGE_KEY);
    setDemoUid(null);
    setSimulatedUpdate(null);
    setDemoReleaseOverride(null);
  }, []);

  const handleSelectDemoPersona = useCallback(
    (nextUid: string) => {
      sessionStorage.setItem(DEMO_UID_STORAGE_KEY, nextUid);
      setDemoUid(nextUid);
      const famId = getDemoUserIndex(nextUid).activeFamilyId;
      if (famId) {
        demoTouchPresence(famId, nextUid);
      }
      const persona = DEMO_PERSONAS.find((p) => p.uid === nextUid);
      if (persona) {
        notify(`Switched demo view to ${persona.displayName} (${persona.deviceLabel}).`, 'info');
      }
    },
    [notify],
  );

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
    if (isDemoMode) {
      handleExitDemo();
      notify('Exited demo mode.', 'info');
      return;
    }
    if (!auth) return;
    try {
      await signOut(auth);
      lastPresenceAtRef.current = 0;
      notify('Signed out.', 'info');
    } catch (error) {
      notify(friendlyFirebaseError(error), 'error');
    }
  };

  const effectiveRelease = demoReleaseOverride ?? currentRelease;
  const effectivePendingUpdate = pendingUpdate ?? simulatedUpdate;
  const handleApplyUpdate = () => {
    if (simulatedUpdate && !pendingUpdate) {
      setDemoReleaseOverride(simulatedUpdate);
      setSimulatedUpdate(null);
      notify(`Updated demo to v${simulatedUpdate.version} (${simulatedUpdate.commit})!`, 'success');
      return;
    }
    applyPendingUpdate();
  };

  const renderConnectedFamily = (
    activeUser: ActiveUserProfile,
    activeActions: FamilyActions,
    activeFamily: FamilyDoc & { id: string },
    activeMembers: FamilyMemberDoc[],
    activeCriteria: CriteriaDoc[],
    activeStockItems: StockItemDoc[],
    activeRoutineTemplates: RoutineTemplateDoc[],
    activeRoutineRuns: RoutineRunDoc[],
  ) => {
    if (activeTab === 'home') {
      return (
        <HomeDashboardView
          user={activeUser}
          actions={activeActions}
          family={activeFamily}
          members={activeMembers}
          criteria={activeCriteria}
          stockItems={activeStockItems}
          routineTemplates={activeRoutineTemplates}
          routineRuns={activeRoutineRuns}
          onOpenHubTab={(section, criteriaId) => {
            if (section) setHubSection(section);
            setHubCriteriaFilter(criteriaId ?? 'all');
            setActiveTab('hub');
          }}
          onOpenFamilyTab={() => setActiveTab('family')}
          onNotify={notify}
          onModalStateChange={setModalOpen}
        />
      );
    }
    if (activeTab === 'hub') {
      return (
        <HubWorkspaceView
          user={activeUser}
          actions={activeActions}
          family={activeFamily}
          members={activeMembers}
          criteria={activeCriteria}
          stockItems={activeStockItems}
          routineTemplates={activeRoutineTemplates}
          routineRuns={activeRoutineRuns}
          activeSection={hubSection}
          onSelectSection={setHubSection}
          selectedCriteriaFilter={hubCriteriaFilter}
          onSelectCriteriaFilter={setHubCriteriaFilter}
          onNotify={notify}
          onModalStateChange={setModalOpen}
        />
      );
    }
    if (activeTab === 'chat') {
      return <ComingSoonTabView mode="chat" onGoHome={() => setActiveTab('home')} />;
    }
    return (
      <FamilyGroupView
        user={activeUser}
        actions={activeActions}
        family={activeFamily}
        members={activeMembers}
        onSignOut={() => void handleSignOut()}
        onLeftFamily={clearPendingInvite}
        onNotify={notify}
        onModalStateChange={setModalOpen}
      />
    );
  };

  let content = null;
  let showBottomNav = false;

  if (isDemoMode && activeDemoPersona && demoSnapshot) {
    const demoActions = createDemoFamilyActions(activeDemoPersona);
    if (!demoSnapshot.family || !demoSnapshot.userIndex.activeFamilyId) {
      content = (
        <OnboardingView
          user={activeDemoPersona}
          actions={demoActions}
          initialInviteCode={pendingInvite}
          onFamilyConnected={() => {
            clearPendingInvite();
            setActiveTab('home');
          }}
          onSignOut={() => void handleSignOut()}
          onNotify={notify}
        />
      );
    } else {
      showBottomNav = true;
      content = renderConnectedFamily(
        activeDemoPersona,
        demoActions,
        demoSnapshot.family,
        demoSnapshot.members,
        demoSnapshot.criteria,
        demoSnapshot.stockItems,
        demoSnapshot.routineTemplates,
        demoSnapshot.routineRuns,
      );
    }
  } else if (!authReady || (user && activeFamilyId && loadingGroup && !family)) {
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
        onLaunchDemo={handleLaunchDemo}
      />
    );
  } else {
    const firebaseActions = createFirebaseFamilyActions(user);
    const firebaseProfile: ActiveUserProfile = {
      uid: user.uid,
      displayName: user.displayName || user.email?.split('@')[0] || 'Family Member',
      email: user.email || '',
      photoURL: user.photoURL,
    };

    if (!activeFamilyId || !family) {
      content = (
        <OnboardingView
          user={firebaseProfile}
          actions={firebaseActions}
          initialInviteCode={pendingInvite}
          onFamilyConnected={() => {
            clearPendingInvite();
            setActiveTab('home');
          }}
          onSignOut={() => void handleSignOut()}
          onNotify={notify}
        />
      );
    } else {
      showBottomNav = true;
      content = renderConnectedFamily(
        firebaseProfile,
        firebaseActions,
        family,
        members,
        criteria,
        stockItems,
        routineTemplates,
        routineRuns,
      );
    }
  }

  return (
    <div className={showBottomNav ? 'app-frame has-bottom-nav' : 'app-frame'}>
      {isDemoMode && activeDemoPersona && (
        <DemoBar
          activeUid={activeDemoPersona.uid}
          onSelectPersona={handleSelectDemoPersona}
          onResetSeeded={() => handleLaunchDemo('seeded')}
          onSimulateUpdate={() => {
            setSimulatedUpdate({
              version: '0.4.1',
              commit: 'demo401',
              buildId: '0.4.1+demo401',
              builtAt: new Date().toISOString(),
            });
            notify('Simulated new release v0.4.1 available.', 'info');
          }}
          onExitDemo={handleExitDemo}
        />
      )}
      <UpdateBar
        pendingUpdate={effectivePendingUpdate}
        applying={applyingUpdate}
        onApply={handleApplyUpdate}
      />
      {content}
      <VersionFooter
        release={effectiveRelease}
        checking={checkingUpdate}
        onCheckForUpdates={checkForUpdates}
      />
      {showBottomNav && <AppNav activeTab={activeTab} onSelectTab={setActiveTab} />}
      <ToastRegion toasts={toasts} suppressDisplay={modalOpen} onDismiss={dismissToast} />
    </div>
  );
}
export default App;
