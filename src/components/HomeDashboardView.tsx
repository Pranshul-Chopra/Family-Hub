import { useEffect, useState } from 'react';
import type { ActiveUserProfile, FamilyActions } from '../lib/familyBackend';
import type {
  FamilyDoc,
  FamilyMemberDoc,
  MemberHolidayInput,
  MemberStatusInput,
} from '../types/family';
import {
  AVAILABILITY_META,
  formatHolidayRange,
  formatLastSeenShort,
  resolveEffectiveMemberStatus,
  STATUS_PRESETS,
  type StatusPreset,
} from '../lib/statusHelpers';
import { friendlyFirebaseError } from '../lib/validation';
import { HolidayEditorDialog } from './HolidayEditorDialog';
import { ModalDialog } from './ModalDialog';
import { StatusEditorDialog } from './StatusEditorDialog';

interface HomeDashboardViewProps {
  user: ActiveUserProfile;
  actions: FamilyActions;
  family: FamilyDoc & { id: string };
  members: FamilyMemberDoc[];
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
  onOpenFamilyTab,
  onNotify,
  onModalStateChange,
}: HomeDashboardViewProps) {
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [holidayModalOpen, setHolidayModalOpen] = useState(false);
  const [inspectMember, setInspectMember] = useState<FamilyMemberDoc | null>(null);
  const [busy, setBusy] = useState(false);
  const [imgErrors, setImgErrors] = useState<Record<string, boolean>>({});

  const selfMember = members.find((m) => m.uid === user.uid) ?? null;
  const selfEffective = selfMember ? resolveEffectiveMemberStatus(selfMember) : null;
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
      const eff = resolveEffectiveMemberStatus(member);
      if (eff.onHolidayToday) acc.holiday += 1;
      if (eff.availability === 'available') acc.available += 1;
      else if (eff.availability === 'busy') acc.busy += 1;
      else if (eff.availability === 'away') acc.away += 1;
      return acc;
    },
    { available: 0, busy: 0, away: 0, holiday: 0 },
  );

  const inspectedEffective = inspectMember ? resolveEffectiveMemberStatus(inspectMember) : null;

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

        {/* Contextual Spotlight */}
        {selfEffective?.label === 'At the Store' && (
          <section className="invite-banner" role="status" aria-label="Store context tip">
            <span aria-hidden="true">🛒</span>
            <div>
              <strong>At the Store context active</strong>
              <p>
                Once Phase 3 ships, low Rations and requested items will automatically highlight right
                here while you shop.
              </p>
            </div>
          </section>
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
              const eff = resolveEffectiveMemberStatus(member);
              const meta = AVAILABILITY_META[eff.availability];
              const initial = (member.displayName || member.email || 'F').charAt(0).toUpperCase();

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
                        {member.photoURL && !imgErrors[member.uid] ? (
                          <img
                            src={member.photoURL}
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
                            {member.deviceLabel} · {formatLastSeenShort(member)}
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
                          {eff.expiresText && <span>· {eff.expiresText}</span>}
                        </p>
                      )}

                      {eff.onHolidayToday && (
                        <div className="holiday-strip">
                          <span aria-hidden="true">🏖️</span>
                          <span>
                            Holiday {eff.holidayRangeText}
                            {eff.holidayLabel ? ` (${eff.holidayLabel})` : ''} · Daily chores
                            paused
                          </span>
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
              {formatLastSeenShort(inspectMember)}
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
