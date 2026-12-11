import { useEffect, useMemo, useState } from 'react';
import type { ActiveUserProfile, FamilyActions } from '../lib/familyBackend';
import { useLiveClock } from '../hooks/useLiveClock';
import type {
  CriteriaDoc,
  FamilyDoc,
  FamilyMemberDoc,
  MemberHolidayInput,
  MemberStatusInput,
  RoutineRunDoc,
  RoutineTemplateDoc,
  StockItemDoc,
} from '../types/family';
import {
  AVAILABILITY_META,
  formatHolidayRange,
  formatLastSeenShort,
  resolveEffectiveMemberStatus,
  STATUS_PRESETS,
  type StatusPreset,
} from '../lib/statusHelpers';
import {
  computeMemberRoutineProgress,
  indexRoutineRuns,
  resolveRoutineRunForDate,
} from '../lib/routineHelpers';
import { getStoreSpotlightItems, resolveCriteriaDisplay } from '../lib/stockHelpers';
import { friendlyFirebaseError, safeHttpsUrl } from '../lib/validation';
import { HolidayEditorDialog } from './HolidayEditorDialog';
import { ModalDialog } from './ModalDialog';
import { StatusEditorDialog } from './StatusEditorDialog';
import type { HubSection } from './HubWorkspaceView';

interface HomeDashboardViewProps {
  user: ActiveUserProfile;
  actions: FamilyActions;
  family: FamilyDoc & { id: string };
  members: FamilyMemberDoc[];
  criteria: CriteriaDoc[];
  stockItems: StockItemDoc[];
  routineTemplates: RoutineTemplateDoc[];
  routineRuns: RoutineRunDoc[];
  onOpenHubTab: (section?: HubSection, criteriaId?: string) => void;
  onOpenFamilyTab: () => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
  onModalStateChange: (open: boolean) => void;
}

const QUICK_PRESET_IDS = [
  'at_home',
  'working',
  'on_the_way',
  'at_store',
  'health_rest',
  'sleeping_dnd',
];

export function HomeDashboardView({
  user,
  actions,
  family,
  members,
  criteria,
  stockItems,
  routineTemplates,
  routineRuns,
  onOpenHubTab,
  onOpenFamilyTab,
  onNotify,
  onModalStateChange,
}: HomeDashboardViewProps) {
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [inspectMember, setInspectMember] = useState<FamilyMemberDoc | null>(null);
  const [busy, setBusy] = useState(false);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const { todayIso, nowMs } = useLiveClock();
  const selfMember = members.find((m) => m.uid === user.uid) ?? null;
  const selfEffective = selfMember ? resolveEffectiveMemberStatus(selfMember, nowMs, todayIso) : null;
  const quickPresets = STATUS_PRESETS.filter((p) => QUICK_PRESET_IDS.includes(p.id));

  const anyModalOpen = Boolean(statusModalOpen || holidayModalOpen || inspectMember);

  useEffect(() => {
    onModalStateChange(anyModalOpen);
  }, [anyModalOpen, onModalStateChange]);

  const handleQuickPreset = async (preset: StatusPreset) => {
    setBusy(true);
    try {
      await actions.updateMyStatus(family.id, {
        availability: preset.availability,
        emoji: preset.emoji,
        label: preset.label,
        note: null,
        etaMinutes: preset.supportsEta ? 20 : null,
        expiresInHours: null,
      });
      onNotify(`Status updated to ${preset.emoji} ${preset.label}`, 'success');
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveStatus = async (input: MemberStatusInput) => {
    setBusy(true);
    try {
      await actions.updateMyStatus(family.id, input);
      setStatusModalOpen(false);
      onNotify(`Status updated to ${input.emoji} ${input.label}`, 'success');
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveHoliday = async (input: MemberHolidayInput) => {
    setBusy(true);
    try {
      await actions.updateMyHoliday(family.id, input);
      setHolidayModalOpen(false);
      onNotify(
        input.active
          ? 'Holiday schedule saved. Your Home card reflects your dates.'
          : 'Holiday mode turned off.',
        'success',
      );
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const counts = members.reduce(
    (acc, member) => {
      const eff = resolveEffectiveMemberStatus(member, nowMs, todayIso);
      if (eff.onHolidayToday) acc.holiday += 1;
      if (eff.availability === 'available') acc.available += 1;
      else if (eff.availability === 'busy') acc.busy += 1;
      else if (eff.availability === 'away') acc.away += 1;
      return acc;
    },
    { available: 0, busy: 0, away: 0, holiday: 0 },
  );

  const runsById = useMemo(() => indexRoutineRuns(routineRuns), [routineRuns]);
  const memberByUid = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const preResolvedRoutines = useMemo(
    () =>
      routineTemplates
        .filter((t) => !t.archived)
        .map((t) => resolveRoutineRunForDate(t, members, runsById, todayIso, memberByUid)),
    [memberByUid, members, routineTemplates, runsById, todayIso],
  );

  const inspectedEffective = inspectMember
    ? resolveEffectiveMemberStatus(inspectMember, nowMs, todayIso)
    : null;
  const storeItems = getStoreSpotlightItems(stockItems);
  const requestedCount = stockItems.filter((i) => i.stockState === 'requested').length;
  const lowCount = stockItems.filter((i) => i.stockState === 'low').length;
  const selfRoutineSummary = selfMember
    ? computeMemberRoutineProgress(
        selfMember.uid,
        routineTemplates,
        members,
        runsById,
        todayIso,
        preResolvedRoutines,
      )
    : null;

  const memberName = (uid: string | null): string | null => {
    if (!uid) return null;
    if (uid === user.uid) return 'You';
    return members.find((m) => m.uid === uid)?.displayName ?? 'Family';
  };

  const handleStoreRestock = async (item: StockItemDoc) => {
    setBusy(true);
    try {
      await actions.setStockItemState(family.id, item.id, 'in_stock');
      onNotify(
        `${item.name} marked ${item.isTrackedStaple ? 'restocked' : 'completed'}.`,
        'success',
      );
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStoreClaim = async (item: StockItemDoc) => {
    setBusy(true);
    try {
      const release = item.claimedByUid === user.uid;
      await actions.claimStockItem(family.id, item.id, !release);
      onNotify(
        release ? `Released claim on ${item.name}.` : `You claimed ${item.name}.`,
        'success',
      );
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page-shell">
      <header className="top-bar">
        <div>
          <p className="eyebrow">Family Status Dashboard</p>
          <h1 className="page-title">{family.name}</h1>
        </div>
        <div className="button-row">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setHolidayModalOpen(true)}
          >
            🏖️ Holiday
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setStatusModalOpen(true)}
          >
            Update Status
          </button>
        </div>
      </header>

      <main className="content-stack">
        {/* Quick 1-Tap Status Bar */}
        <section className="panel-card" aria-labelledby="quick-status-heading">
          <div className="section-header">
            <div>
              <h2 id="quick-status-heading" className="section-title">
                Your quick status
              </h2>
              <p className="section-subtitle">
                {selfEffective
                  ? `Now: ${selfEffective.emoji} ${selfEffective.label}${selfEffective.onHolidayToday ? ' · Holiday active' : ''}`
                  : 'Tap any preset below to update everyone immediately.'}
              </p>
            </div>
            <span className="sync-pill" role="status">
              <span className="sync-dot" aria-hidden="true" />
              Live
            </span>
          </div>

          <div className="quick-chip-row">
            {quickPresets.map((preset) => {
              const isSelected =
                selfEffective?.label === preset.label &&
                selfEffective?.availability === preset.availability;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={isSelected ? 'chip-btn chip-btn-active' : 'chip-btn'}
                  aria-pressed={isSelected}
                  disabled={busy}
                  onClick={() => void handleQuickPreset(preset)}
                >
                  <span aria-hidden="true">{preset.emoji}</span>
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Contextual Store Spotlight / Quick Requests Link */}
        {selfEffective?.label === 'At the Store' ? (
          <section className="panel-card store-spotlight-card" aria-labelledby="store-spotlight-heading">
            <div className="section-header">
              <div>
                <h2 id="store-spotlight-heading" className="section-title">
                  🛒 Shopping list ({storeItems.length} needed)
                </h2>
                <p className="section-subtitle">
                  You are At the Store — check off or claim requested and low items below.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenHubTab('stock', 'all')}
              >
                Full Hub
              </button>
            </div>

            {storeItems.length > 0 ? (
              <ul className="spotlight-item-list">
                {storeItems.slice(0, 6).map((item) => {
                  const topic = resolveCriteriaDisplay(item.criteriaId, criteria);
                  const isClaimedByMe = item.claimedByUid === user.uid;
                  const claimedBy = memberName(item.claimedByUid);
                  return (
                    <li key={item.id} className="spotlight-item-row">
                      <div className="spotlight-item-info">
                        <div className="spotlight-item-title">
                          <span aria-hidden="true">{topic.emoji}</span>
                          <strong>{item.name}</strong>
                          {item.unitLabel && <span className="stock-unit-label">{item.unitLabel}</span>}
                          {item.urgency === 'urgent' && (
                            <span className="pill pill-urgent">⚡ Urgent</span>
                          )}
                        </div>
                        <p className="stock-item-meta">
                          {item.stockState === 'requested' ? '🔴 Requested' : '🟡 Low'}
                          {item.requestNote ? ` · ${item.requestNote}` : ''}
                          {claimedBy ? ` · Claimed by ${claimedBy}` : ''}
                        </p>
                      </div>
                      <div className="button-row">
                        <button
                          type="button"
                          className={
                            isClaimedByMe ? 'btn btn-secondary btn-sm' : 'btn btn-outline btn-sm'
                          }
                          disabled={busy}
                          onClick={() => void handleStoreClaim(item)}
                        >
                          {isClaimedByMe ? '✓ Claimed' : "I'll Get This"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busy}
                          onClick={() => void handleStoreRestock(item)}
                        >
                          {item.isTrackedStaple ? 'Restocked' : 'Got It'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="section-subtitle">
                Everything on the family stock list is currently stocked!
              </p>
            )}
          </section>
        ) : (
          (requestedCount > 0 ||
            lowCount > 0 ||
            (selfRoutineSummary && selfRoutineSummary.totalSteps > 0)) && (
            <section className="invite-banner hub-teaser-banner" aria-label="Stock & routines summary">
              <span aria-hidden="true">🧺</span>
              <div className="hub-teaser-text">
                <strong>
                  {requestedCount} requested · {lowCount} low
                  {selfRoutineSummary && selfRoutineSummary.totalSteps > 0
                    ? ` · ${selfRoutineSummary.completedSteps}/${selfRoutineSummary.totalSteps} your routine steps`
                    : ''}
                </strong>
                <p>Jump straight to Stock &amp; Requests or today&apos;s Routine checklists in Hub.</p>
              </div>
              <div className="button-row">
                {(requestedCount > 0 || lowCount > 0) && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onOpenHubTab('stock', 'all')}
                  >
                    Stock List
                  </button>
                )}
                {selfRoutineSummary && selfRoutineSummary.totalSteps > 0 && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => onOpenHubTab('routines', 'all')}
                  >
                    Routines
                  </button>
                )}
              </div>
            </section>
          )
        )}

        {/* Live Member Status Cards */}
        <section aria-labelledby="dashboard-members-heading">
          <div className="section-header">
            <h2 id="dashboard-members-heading" className="section-title">
              Everyone right now ({members.length})
            </h2>
            <p className="section-subtitle">
              {counts.available} available · {counts.busy} busy · {counts.away} away ·{' '}
              {counts.holiday} on holiday
            </p>
          </div>

          <ul className="status-grid">
            {members.map((member) => {
              const isSelf = member.uid === user.uid;
              const eff = resolveEffectiveMemberStatus(member, nowMs, todayIso);
              const meta = AVAILABILITY_META[eff.availability];
              const initial = (member.displayName || member.email || 'F').charAt(0).toUpperCase();
              const routineSummary = computeMemberRoutineProgress(
                member.uid,
                routineTemplates,
                members,
                runsById,
                todayIso,
                preResolvedRoutines,
              );

              const safePhoto = safeHttpsUrl(member.photoURL);

              return (
                <li key={member.uid} className="status-card-item">
                  <button
                    type="button"
                    className={`status-card ${meta.toneClass}`}
                    onClick={() => {
                      if (isSelf) {
                        setStatusModalOpen(true);
                      } else {
                        setInspectMember(member);
                      }
                    }}
                  >
                    <div className="status-card-top">
                      <div className="member-main">
                        {safePhoto && !imgErrors[member.uid] ? (
                          <img
                            src={safePhoto}
                            alt=""
                            className="avatar-md"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setImgErrors((prev) => ({ ...prev, [member.uid]: true }))
                            }
                          />
                        ) : (
                          <span className="avatar-fallback avatar-md" aria-hidden="true">
                            {initial}
                          </span>
                        )}
                        <div className="member-details">
                          <div className="member-name-row">
                            <span className="member-name">{member.displayName}</span>
                            {isSelf && <span className="pill pill-you">You</span>}
                          </div>
                          <span className="member-device">
                            {member.deviceLabel} · {formatLastSeenShort(member, nowMs)}
                          </span>
                        </div>
                      </div>

                      <span className={`availability-pill ${meta.toneClass}`}>
                        <span aria-hidden="true">{meta.badgeIcon}</span>
                        <span>{meta.badgeText}</span>
                      </span>
                    </div>

                    <div className="status-card-body">
                      <div className="status-headline">
                        <span aria-hidden="true" className="status-emoji">
                          {eff.emoji}
                        </span>
                        <span className="status-label-text">{eff.label}</span>
                      </div>

                      {eff.note && <p className="status-note-text">{eff.note}</p>}

                      {(eff.etaText || eff.expiresText) && (
                        <p className="status-meta-row">
                          {eff.etaText && <span>⏱ {eff.etaText}</span>}
                          {eff.etaText && eff.expiresText && <span> · </span>}
                          {eff.expiresText && <span>{eff.expiresText}</span>}
                        </p>
                      )}

                      {eff.onHolidayToday && (
                        <div className="holiday-strip">
                          <span aria-hidden="true">🏖️</span>
                          <span>
                            Holiday {eff.holidayRangeText}
                            {eff.holidayLabel ? ` (${eff.holidayLabel})` : ''} ·{' '}
                            {routineSummary.pausedCount > 0
                              ? `${routineSummary.pausedCount} routine${routineSummary.pausedCount === 1 ? '' : 's'} paused`
                              : 'Daily chores paused'}
                          </span>
                        </div>
                      )}

                      {routineSummary.totalSteps > 0 && (
                        <div className="member-routine-row">
                          <div className="member-routine-header">
                            <span>
                              🔁 {routineSummary.completedSteps}/{routineSummary.totalSteps}{' '}
                              routine steps done
                            </span>
                          </div>
                          <progress
                            className="member-routine-progress"
                            value={routineSummary.completedSteps}
                            max={routineSummary.totalSteps}
                            aria-label={`${member.displayName} routine progress today`}
                          />
                        </div>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </main>

      <StatusEditorDialog
        open={statusModalOpen}
        currentStatus={selfMember?.currentStatus}
        busy={busy}
        onSave={handleSaveStatus}
        onClose={() => setStatusModalOpen(false)}
      />

      <HolidayEditorDialog
        open={holidayModalOpen}
        holiday={selfMember?.holiday}
        busy={busy}
        onSave={handleSaveHoliday}
        onClose={() => setHolidayModalOpen(false)}
      />

      {/* Inspect Another Member's Details */}
      <ModalDialog
        open={Boolean(inspectMember)}
        title={inspectMember?.displayName ?? 'Family Member'}
        lightDismiss
        onClose={() => setInspectMember(null)}
      >
        {inspectMember && inspectedEffective && (
          <div className="content-stack">
            <p className="modal-body-text">
              {inspectMember.email} · {inspectMember.deviceLabel} ·{' '}
              {formatLastSeenShort(inspectMember, nowMs)}
            </p>
            <div className="invite-code-box">
              <div className="status-headline">
                <span aria-hidden="true" className="status-emoji">
                  {inspectedEffective.emoji}
                </span>
                <strong>{inspectedEffective.label}</strong>
              </div>
              {inspectedEffective.note && <p>{inspectedEffective.note}</p>}
              {inspectedEffective.etaText && <p>⏱ {inspectedEffective.etaText}</p>}
              {inspectMember.holiday?.active && (
                <p>
                  🏖️ Holiday: {formatHolidayRange(inspectMember.holiday)}
                  {inspectMember.holiday.label ? ` — ${inspectMember.holiday.label}` : ''}
                </p>
              )}
            </div>
            <div className="modal-actions">
              {selfMember?.role === 'admin' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => {
                    setInspectMember(null);
                    onOpenFamilyTab();
                  }}
                >
                  Manage in Family
                </button>
              )}
              <button
                type="button"
                className="btn btn-primary"
                autoFocus
                onClick={() => setInspectMember(null)}
              >
                Close
              </button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
