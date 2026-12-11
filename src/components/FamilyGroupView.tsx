import { useEffect, useState, type FormEvent } from 'react';
import type { ActiveUserProfile, FamilyActions } from '../lib/familyBackend';
import type { FamilyDoc, FamilyMemberDoc } from '../types/family';
import {
  buildInviteUrl,
  formatInviteCode,
  friendlyFirebaseError,
  validateFamilyName,
} from '../lib/validation';
import { ConfirmDialog } from './ConfirmDialog';
import { ModalDialog } from './ModalDialog';
import { MemberRow } from './MemberRow';

interface FamilyGroupViewProps {
  user: ActiveUserProfile;
  actions: FamilyActions;
  family: FamilyDoc & { id: string };
  members: FamilyMemberDoc[];
  onSignOut: () => void;
  onStartingLeave?: () => void;
  onLeftFamily: () => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
  onModalStateChange: (open: boolean) => void;
}

export function FamilyGroupView({
  user,
  actions,
  family,
  members,
  onSignOut,
  onStartingLeave,
  onLeftFamily,
  onNotify,
  onModalStateChange,
}: FamilyGroupViewProps) {
  const [selectedMember, setSelectedMember] = useState<FamilyMemberDoc | null>(null);
  const [confirmRemoveMember, setConfirmRemoveMember] = useState<FamilyMemberDoc | null>(null);
  const [confirmResetLink, setConfirmResetLink] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState(family.name);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const currentMember = members.find((m) => m.uid === user.uid) ?? null;
  const isAdmin = currentMember?.role === 'admin';
  const adminCount = members.filter((m) => m.role === 'admin').length;
  const isSoleAdminWithOthers = isAdmin && adminCount === 1 && members.length > 1;
  const isLastMember = members.length <= 1;

  const anyModalOpen = Boolean(
    selectedMember || confirmRemoveMember || confirmResetLink || confirmLeave || renameOpen,
  );

  useEffect(() => {
    onModalStateChange(anyModalOpen);
  }, [anyModalOpen, onModalStateChange]);

  useEffect(() => {
    setRenameDraft(family.name);
  }, [family.name]);

  const inviteUrl = family.activeInviteCode ? buildInviteUrl(family.activeInviteCode) : '';

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      onNotify('Invite link copied! Paste it into WhatsApp or Messages.', 'success');
    } catch {
      onNotify('Copy failed — select and copy the invite code manually.', 'info');
    }
  };

  const handleShareInvite = async () => {
    if (!inviteUrl) return;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Join ${family.name} on Family Hub`,
          text: `Tap this link to join our ${family.name} group on Family Hub:`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyInvite();
  };

  const handleResetInviteLink = async () => {
    setBusyAction(true);
    try {
      await actions.resetInviteLink(family.id, family.name, family.activeInviteCode);
      setConfirmResetLink(false);
      onNotify('Invite link reset. Previous links no longer work.', 'success');
    } catch (err) {
      onNotify(friendlyFirebaseError(err), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const err = validateFamilyName(renameDraft);
    if (err) {
      setRenameError(err);
      return;
    }
    setBusyAction(true);
    try {
      await actions.renameFamilyGroup(family.id, renameDraft, family.activeInviteCode);
      setRenameOpen(false);
      onNotify('Family name updated.', 'success');
    } catch (error) {
      setRenameError(friendlyFirebaseError(error));
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleRole = async (member: FamilyMemberDoc) => {
    const nextRole = member.role === 'admin' ? 'member' : 'admin';
    setBusyAction(true);
    try {
      await actions.updateMemberRole(family.id, member.uid, nextRole);
      setSelectedMember(null);
      onNotify(
        nextRole === 'admin'
          ? `${member.displayName} is now a Group Admin.`
          : `${member.displayName} is now a Member.`,
        'success',
      );
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleRemoveConfirmed = async () => {
    if (!confirmRemoveMember) return;
    const target = confirmRemoveMember;
    setBusyAction(true);
    try {
      await actions.removeFamilyMember(family.id, target.uid);
      if (family.activeInviteCode) {
        await actions.resetInviteLink(family.id, family.name, family.activeInviteCode);
      }
      setConfirmRemoveMember(null);
      onNotify(
        family.activeInviteCode
          ? `${target.displayName} was removed and the invite link was reset.`
          : `${target.displayName} was removed from the family group.`,
        'info',
      );
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleLeaveConfirmed = async () => {
    if (isSoleAdminWithOthers) return;
    setBusyAction(true);
    onStartingLeave?.();
    try {
      await actions.leaveFamilyGroup(family.id, family.activeInviteCode, isLastMember);
      setConfirmLeave(false);
      onNotify('You left the family group.', 'info');
      onLeftFamily();
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="page-shell">
      <header className="top-bar">
        <div>
          <p className="eyebrow">Connected Family Space</p>
          <div className="title-row">
            <h1 className="page-title">{family.name}</h1>
            {isAdmin && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label="Rename family group"
                onClick={() => {
                  setRenameError(null);
                  setRenameDraft(family.name);
                  setRenameOpen(true);
                }}
              >
                Rename
              </button>
            )}
          </div>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onSignOut}>
          Sign out
        </button>
      </header>

      <main className="content-stack">
        <section className="panel-card invite-card" aria-labelledby="invite-heading">
          <div className="section-header">
            <div>
              <h2 id="invite-heading" className="section-title">
                Invite family devices
              </h2>
              <p className="section-subtitle">
                Share this link on WhatsApp or iMessage so your other family devices can sign in
                with Google and join.
              </p>
            </div>
            <span className="sync-pill" role="status">
              <span className="sync-dot" aria-hidden="true" />
              Live sync
            </span>
          </div>

          {family.activeInviteCode ? (
            <>
              <div className="invite-code-box">
                <div>
                  <span className="code-label">Invite Code</span>
                  <code className="invite-code-value">
                    {formatInviteCode(family.activeInviteCode)}
                  </code>
                </div>
                <p className="invite-url-text">{inviteUrl}</p>
              </div>

              <div className="button-row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleShareInvite()}
                >
                  Share Invite Link
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleCopyInvite()}
                >
                  Copy Link
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setConfirmResetLink(true)}
                  >
                    Reset Link
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="section-subtitle">No active invite link right now.</p>
          )}
        </section>

        <section className="panel-card" aria-labelledby="members-heading">
          <div className="section-header">
            <h2 id="members-heading" className="section-title">
              Family members ({members.length})
            </h2>
            <span className="section-subtitle">Spark tier · Ideal for 4–5 devices</span>
          </div>

          <ul className="member-list">
            {members.map((member) => (
              <MemberRow
                key={member.uid}
                member={member}
                isSelf={member.uid === user.uid}
                viewerIsAdmin={Boolean(isAdmin)}
                onManage={(target) => setSelectedMember(target)}
              />
            ))}
          </ul>
        </section>

        <section className="panel-card install-tip-card" aria-labelledby="install-heading">
          <h2 id="install-heading" className="section-title">
            Pin to iPhone &amp; Android Home Screens
          </h2>
          <ul className="tip-list">
            <li>
              <strong>iPhone / iPad (Safari):</strong> Tap the <strong>Share</strong> button, then
              choose <strong>Add to Home Screen</strong>.
            </li>
            <li>
              <strong>Android (Chrome):</strong> Tap the <strong>⋮ Menu</strong> and choose{' '}
              <strong>Install app</strong> or <strong>Add to Home screen</strong>.
            </li>
          </ul>
        </section>

        <section className="panel-card roadmap-card" aria-labelledby="next-heading">
          <h2 id="next-heading" className="section-title">
            Upcoming phases
          </h2>
          <p className="section-subtitle">
            Phases 5–6 add lightweight Group &amp; Personal Chat, Events with RSVPs, and Spark
            Emergency Alerts.
          </p>
          <div className="danger-footer">
            <button
              type="button"
              className="btn btn-danger-outline"
              onClick={() => setConfirmLeave(true)}
            >
              Exit Family Group
            </button>
          </div>
        </section>
      </main>

      {/* Admin: Rename Family Dialog */}
      <ModalDialog
        open={renameOpen}
        title="Rename family group"
        lightDismiss
        busy={busyAction}
        onClose={() => setRenameOpen(false)}
      >
        <form onSubmit={handleRenameSubmit} noValidate>
          <div className="field">
            <label htmlFor="rename-family-input">Family name</label>
            <span id="rename-family-hint" className="hint">
              Visible to everyone in the group (1–60 characters).
            </span>
            <input
              id="rename-family-input"
              type="text"
              required
              maxLength={60}
              autoFocus
              value={renameDraft}
              onChange={(e) => {
                setRenameDraft(e.target.value);
                if (renameError) setRenameError(null);
              }}
              aria-invalid={renameError ? 'true' : 'false'}
              aria-describedby={
                renameError ? 'rename-family-hint rename-family-error' : 'rename-family-hint'
              }
            />
            {renameError && (
              <div id="rename-family-error" className="error-msg">
                <span role="img" aria-label="Error">
                  ❌
                </span>{' '}
                <span>{renameError}</span>
              </div>
            )}
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busyAction}
              onClick={() => setRenameOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busyAction}>
              {busyAction ? 'Saving…' : 'Save Name'}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Admin: Manage Member Sheet */}
      <ModalDialog
        open={Boolean(selectedMember)}
        title={`Manage ${selectedMember?.displayName ?? 'member'}`}
        lightDismiss
        busy={busyAction}
        onClose={() => setSelectedMember(null)}
      >
        {selectedMember && (
          <>
            <p className="modal-body-text">
              {selectedMember.email} · {selectedMember.deviceLabel}
            </p>
            <div className="manage-actions">
              <button
                type="button"
                className="btn btn-secondary btn-full"
                disabled={busyAction}
                onClick={() => void handleToggleRole(selectedMember)}
              >
                {selectedMember.role === 'admin' ? 'Dismiss as Admin' : 'Make Group Admin'}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-full"
                disabled={busyAction}
                onClick={() => {
                  const target = selectedMember;
                  setSelectedMember(null);
                  setConfirmRemoveMember(target);
                }}
              >
                Remove from Family
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-full"
                autoFocus
                disabled={busyAction}
                onClick={() => setSelectedMember(null)}
              >
                Cancel
              </button>
            </div>
          </>
        )}
      </ModalDialog>

      {/* Confirm Remove Member */}
      <ConfirmDialog
        open={Boolean(confirmRemoveMember)}
        title={`Remove ${confirmRemoveMember?.displayName ?? 'member'}?`}
        confirmLabel="Remove Member"
        cancelLabel="Keep Member"
        destructive
        busy={busyAction}
        onCancel={() => setConfirmRemoveMember(null)}
        onConfirm={() => void handleRemoveConfirmed()}
      >
        <p>
          They will immediately lose access to <strong>{family.name}</strong>, and the group invite
          link will automatically rotate so old links cannot rejoin.
        </p>
      </ConfirmDialog>

      {/* Confirm Reset Invite Link */}
      <ConfirmDialog
        open={confirmResetLink}
        title="Reset invite link?"
        confirmLabel="Reset Link"
        cancelLabel="Keep Current Link"
        destructive
        busy={busyAction}
        onCancel={() => setConfirmResetLink(false)}
        onConfirm={() => void handleResetInviteLink()}
      >
        <p>
          Anyone with the previous invite link or code will no longer be able to use it to join{' '}
          <strong>{family.name}</strong>.
        </p>
      </ConfirmDialog>

      {/* Confirm Exit Family Group */}
      <ConfirmDialog
        open={confirmLeave}
        title={isLastMember ? 'Exit & delete empty group?' : 'Exit family group?'}
        confirmLabel={
          isSoleAdminWithOthers ? 'Got it' : isLastMember ? 'Exit & Delete' : 'Exit Group'
        }
        cancelLabel="Stay"
        destructive={!isSoleAdminWithOthers}
        busy={busyAction}
        onCancel={() => setConfirmLeave(false)}
        onConfirm={() => {
          if (isSoleAdminWithOthers) {
            setConfirmLeave(false);
          } else {
            void handleLeaveConfirmed();
          }
        }}
      >
        {isSoleAdminWithOthers ? (
          <p>
            You are the only Group Admin. Tap <strong>Manage</strong> on another family member and
            choose <strong>Make Group Admin</strong> before exiting.
          </p>
        ) : isLastMember ? (
          <p>
            You are the last member in <strong>{family.name}</strong>. Leaving will remove this
            empty family group.
          </p>
        ) : (
          <p>
            You will leave <strong>{family.name}</strong> and will need a new invite link to rejoin
            later.
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
