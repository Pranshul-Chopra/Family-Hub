import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  verifyIsFamilyMemberFromServer,
} from './lib/familyService';
import {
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
import { useLiveClock } from './hooks/useLiveClock';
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
import type { HubSection } from './components/HubWorkspaceView';
import { SignInView } from './components/SignInView';
import { ToastRegion, type ToastMessage } from './components/ToastRegion';
import { UpdateBar } from './components/UpdateBar';
import { VersionFooter } from './components/VersionFooter';

type DemoBackendModule = typeof import('./lib/demoBackend');

const DemoBar = lazy(() =>
  import('./components/DemoBar').then((m) => ({ default: m.DemoBar })),
);

const ComingSoonTabView = lazy(() =>
  import('./components/ComingSoonTabView').then((m) => ({ default: m.ComingSoonTabView })),
);
const FamilyGroupView = lazy(() =>
  import('./components/FamilyGroupView').then((m) => ({ default: m.FamilyGroupView })),
);
const HomeDashboardView = lazy(() =>
  import('./components/HomeDashboardView').then((m) => ({ default: m.HomeDashboardView })),
);
const HubWorkspaceView = lazy(() =>
  import('./components/HubWorkspaceView').then((m) => ({ default: m.HubWorkspaceView })),
);
const OnboardingView = lazy(() =>
  import('./components/OnboardingView').then((m) => ({ default: m.OnboardingView })),
);

const PENDING_INVITE_STORAGE_KEY = 'familyHub_pendingInvite';
const DEMO_UID_STORAGE_KEY = 'familyHub_demoActiveUid';

function getInitialDemoUid(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const demoParam = params.get('demo');
  if (demoParam === '1' || demoParam === 'true') {
    const stored = sessionStorage.getItem(DEMO_UID_STORAGE_KEY);
    return stored || 'demo_dad';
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
  const [demoBackend, setDemoBackend] = useState<DemoBackendModule | null>(null);
  const nextToastIdRef = useRef(1);
  const lastPresenceAtRef = useRef(0);
  const seededCriteriaFamilyRef = useRef<string | null>(null);
  const intentionalLeaveRef = useRef(false);
  const { todayIso } = useLiveClock();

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
  } = useAutoUpdate({ onNotify: notify, pauseAutoReload: authBusy });

  const isDemoMode = Boolean(demoUid);
  useEffect(() => {
    if (!isDemoMode || demoBackend) return;
    let cancelled = false;
    void import('./lib/demoBackend').then((mod) => {
      if (!cancelled) {
        setDemoBackend(mod);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [demoBackend, isDemoMode]);

  const activeDemoPersona = useMemo(
    () =>
      demoUid && demoBackend
        ? demoBackend.DEMO_PERSONAS.find((p) => p.uid === demoUid) ?? demoBackend.DEMO_PERSONAS[0]
        : null,
    [demoBackend, demoUid],
  );

  useEffect(() => {
    if (!isDemoMode || !demoBackend) return;
    return demoBackend.subscribeDemoChanges(() => {
      setDemoTick((n) => n + 1);
    });
  }, [demoBackend, isDemoMode]);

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

    let handlingRemoval = false;

    const handleRemovedOrDenied = async (reason: string) => {
      if (cancelled || handlingRemoval) return;
      handlingRemoval = true;
      try {
        // Confirm removal against the server so transient batch/cache races never kick a valid member.
        if (!intentionalLeaveRef.current) {
          const membershipStatus = await verifyIsFamilyMemberFromServer(activeFamilyId, user.uid);
          if (cancelled || membershipStatus !== 'removed') {
            return;
          }
        }
        const wasVoluntaryLeave = intentionalLeaveRef.current;
        intentionalLeaveRef.current = false;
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
        if (!wasVoluntaryLeave) {
          notify(reason, 'info');
        }
      } finally {
        handlingRemoval = false;
      }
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
      (nextMembers, fromCache) => {
        if (cancelled) return;
        setMembers(nextMembers);
        const stillMember = nextMembers.some((m) => m.uid === user.uid);
        if (!fromCache && nextMembers.length > 0 && !stillMember) {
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
      todayIso,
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
  }, [activeFamilyId, isDemoMode, notify, todayIso, user]);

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
    if (!activeDemoPersona || !demoBackend) return null;
    void demoTick;
    const uIndex = demoBackend.getDemoUserIndex(activeDemoPersona.uid);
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
    const snap = demoBackend.getDemoFamilySnapshot(uIndex.activeFamilyId, activeDemoPersona.uid);
    return { userIndex: uIndex, ...snap };
  }, [activeDemoPersona, demoBackend, demoTick]);

  useEffect(() => {
    if (!activeDemoPersona || !demoSnapshot || !demoBackend) return;
    if (demoSnapshot.denied || (demoSnapshot.userIndex.activeFamilyId && !demoSnapshot.family)) {
      demoBackend.demoClearActiveFamily(activeDemoPersona.uid);
      setDemoTick((n) => n + 1);
      notify(`${activeDemoPersona.displayName} was removed from the family group.`, 'info');
    }
  }, [activeDemoPersona, demoBackend, demoSnapshot, notify]);

  const clearPendingInvite = useCallback(() => {
    sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    clearInviteFromUrl();
    setPendingInvite(null);
  }, []);

  const handleLaunchDemo = useCallback(
    async (mode: 'seeded' | 'empty') => {
      const mod = demoBackend ?? (await import('./lib/demoBackend'));
      setDemoBackend(mod);
      mod.resetDemoState(mode);
      const startUid = mod.DEMO_PERSONAS[0].uid;
      sessionStorage.setItem(DEMO_UID_STORAGE_KEY, startUid);
      setDemoUid(startUid);
      setDemoTick((n) => n + 1);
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
    [demoBackend, notify],
  );

  const handleExitDemo = useCallback(() => {
    sessionStorage.removeItem(DEMO_UID_STORAGE_KEY);
    setDemoUid(null);
    setSimulatedUpdate(null);
    setDemoReleaseOverride(null);
  }, []);

  const handleSelectDemoPersona = useCallback(
    (nextUid: string) => {
      if (!demoBackend) return;
      sessionStorage.setItem(DEMO_UID_STORAGE_KEY, nextUid);
      setDemoUid(nextUid);
      const famId = demoBackend.getDemoUserIndex(nextUid).activeFamilyId;
      if (famId) {
        demoBackend.demoTouchPresence(famId, nextUid);
      }
      const persona = demoBackend.DEMO_PERSONAS.find((p) => p.uid === nextUid);
      if (persona) {
        notify(`Switched demo view to ${persona.displayName} (${persona.deviceLabel}).`, 'info');
      }
    },
    [demoBackend, notify],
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
        onStartingLeave={() => {
          intentionalLeaveRef.current = true;
        }}
        onLeftFamily={() => {
          intentionalLeaveRef.current = false;
          clearPendingInvite();
        }}
        onNotify={notify}
        onModalStateChange={setModalOpen}
      />
    );
  };

  let content = null;
  let showBottomNav = false;

  if (isDemoMode && (!demoBackend || !activeDemoPersona || !demoSnapshot)) {
    content = (
      <main className="page-shell centered-shell">
        <div className="hero-card loading-card">
          <h1 className="page-title">Family Hub</h1>
          <p className="lead-text">Loading interactive 4-device demo…</p>
          <progress aria-label="Loading demo workspace" />
        </div>
      </main>
    );
  } else if (isDemoMode && demoBackend && activeDemoPersona && demoSnapshot) {
    const demoActions = demoBackend.createDemoFamilyActions(activeDemoPersona);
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
        onLaunchDemo={(mode) => void handleLaunchDemo(mode)}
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
      {isDemoMode && demoBackend && activeDemoPersona && (
        <Suspense fallback={null}>
          <DemoBar
            activeUid={activeDemoPersona.uid}
            personas={demoBackend.DEMO_PERSONAS}
            nextVersionLabel="0.4.4"
            onSelectPersona={handleSelectDemoPersona}
            onResetSeeded={() => void handleLaunchDemo('seeded')}
            onSimulateUpdate={() => {
              setSimulatedUpdate({
                version: '0.4.4',
                commit: 'demo404',
                buildId: '0.4.4+demo404',
                builtAt: new Date().toISOString(),
              });
              notify('Simulated new release v0.4.4 available.', 'info');
            }}
            onExitDemo={handleExitDemo}
          />
        </Suspense>
      )}
      <UpdateBar
        pendingUpdate={effectivePendingUpdate}
        applying={applyingUpdate}
        onApply={handleApplyUpdate}
      />
      <Suspense
        fallback={
          <main className="page-shell centered-shell">
            <div className="hero-card loading-card">
              <h1 className="page-title">Family Hub</h1>
              <p className="lead-text">Loading view…</p>
              <progress aria-label="Loading view" />
            </div>
          </main>
        }
      >
        {content}
      </Suspense>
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
