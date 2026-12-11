import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { ActiveUserProfile, FamilyActions } from '../lib/familyBackend';
import type { InvitePreview } from '../types/family';
import {
  formatInviteCode,
  friendlyFirebaseError,
  normalizeInviteCode,
  safeHttpsUrl,
  validateFamilyName,
  validateInviteCodeInput,
} from '../lib/validation';

interface OnboardingViewProps {
  user: ActiveUserProfile;
  actions: FamilyActions;
  initialInviteCode: string | null;
  onFamilyConnected: () => void;
  onSignOut: () => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
}

export function OnboardingView({
  user,
  actions,
  initialInviteCode,
  onFamilyConnected,
  onSignOut,
  onNotify,
}: OnboardingViewProps) {
  const [familyName, setFamilyName] = useState('');
  const [familyError, setFamilyError] = useState<string | null>(null);
  const [familyTouched, setFamilyTouched] = useState(false);

  const [inviteInput, setInviteInput] = useState(
    initialInviteCode ? formatInviteCode(initialInviteCode) : '',
  );
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteTouched, setInviteTouched] = useState(false);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);

  const [submittingMode, setSubmittingMode] = useState<'create' | 'join' | null>(null);

  const createHeadingId = useId();
  const joinHeadingId = useId();
  const familyNameInputRef = useRef<HTMLInputElement>(null);
  const inviteInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!initialInviteCode) return;
    setInviteInput(formatInviteCode(initialInviteCode));
    let cancelled = false;
    setCheckingCode(true);
    actions
      .lookupInviteCode(initialInviteCode)
      .then((result) => {
        if (!cancelled) {
          setPreview(result);
        }
      })
      .catch(() => {
        // Handled when user taps Join.
      })
      .finally(() => {
        if (!cancelled) setCheckingCode(false);
      });
    return () => {
      cancelled = true;
    };
  }, [actions, initialInviteCode]);

  const handleInviteChange = async (value: string) => {
    setInviteInput(value);
    if (inviteError) {
      setInviteError(null);
    }
    const normalized = normalizeInviteCode(value);
    if (normalized.length === 8 && !validateInviteCodeInput(normalized)) {
      setCheckingCode(true);
      try {
        const result = await actions.lookupInviteCode(normalized);
        setPreview(result);
      } catch {
        setPreview(null);
      } finally {
        setCheckingCode(false);
      }
    } else {
      setPreview(null);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFamilyTouched(true);
    const err = validateFamilyName(familyName);
    if (err) {
      setFamilyError(err);
      familyNameInputRef.current?.focus();
      return;
    }

    setSubmittingMode('create');
    try {
      await actions.createFamilyGroup(familyName);
      onNotify(`Created "${familyName.trim()}". Share the invite link with your family!`, 'success');
      onFamilyConnected();
    } catch (error) {
      const msg = friendlyFirebaseError(error);
      setFamilyError(msg);
      onNotify(msg, 'error');
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setInviteTouched(true);
    const err = validateInviteCodeInput(inviteInput);
    if (err) {
      setInviteError(err);
      inviteInputRef.current?.focus();
      return;
    }

    setSubmittingMode('join');
    try {
      await actions.joinFamilyWithCode(inviteInput);
      onNotify('Joined your family group!', 'success');
      onFamilyConnected();
    } catch (error) {
      const msg = friendlyFirebaseError(error);
      setInviteError(msg);
      onNotify(msg, 'error');
    } finally {
      setSubmittingMode(null);
    }
  };

  const showFamilyError = Boolean(familyTouched && familyError);
  const showInviteError = Boolean(inviteTouched && inviteError);

  return (
    <div className="page-shell">
      <header className="top-bar">
        <div className="user-pill">
          {safeHttpsUrl(user.photoURL) ? (
            <img
              src={safeHttpsUrl(user.photoURL)!}
              alt=""
              className="avatar-sm"
              referrerPolicy="no-referrer"
            />
          ) : (
            <span className="avatar-fallback avatar-sm" aria-hidden="true">
              {(user.displayName || user.email || 'F').charAt(0).toUpperCase()}
            </span>
          )}
          <div className="user-meta">
            <span className="user-name">{user.displayName || 'Google Account'}</span>
            <span className="user-email">{user.email}</span>
          </div>
        </div>
        <button type="button" className="btn btn-ghost" onClick={onSignOut}>
          Sign out
        </button>
      </header>

      <main className="content-stack">
        <section className="intro-section">
          <h1 className="page-title">Connect your family</h1>
          <p className="lead-text">
            One person creates the family group and shares the invite link. Everyone else taps the
            link or pastes the 8-character code below.
          </p>
        </section>

        <div className="card-grid">
          <section className="panel-card" aria-labelledby={joinHeadingId}>
            <form onSubmit={handleJoinSubmit} noValidate aria-labelledby={joinHeadingId}>
              <h2 id={joinHeadingId} className="section-title">
                Join with an invite link or code
              </h2>

              <div className="field">
                <label htmlFor="invite-code-input">
                  Invite link or code <span aria-hidden="true">*</span>
                </label>
                <span id="invite-code-hint" className="hint">
                  Paste the full link or 8-character code (for example 7K9M-2P4X).
                </span>
                <input
                  ref={inviteInputRef}
                  id="invite-code-input"
                  name="inviteCode"
                  type="text"
                  required
                  value={inviteInput}
                  onChange={(e) => {
                    const next = e.target.value;
                    e.currentTarget.setCustomValidity('');
                    void handleInviteChange(next);
                  }}
                  onBlur={(e) => {
                    setInviteTouched(true);
                    const msg = validateInviteCodeInput(inviteInput);
                    e.currentTarget.setCustomValidity(msg ?? '');
                    setInviteError(msg);
                  }}
                  autoCorrect="off"
                  autoCapitalize="characters"
                  spellCheck={false}
                  enterKeyHint="done"
                  aria-invalid={showInviteError ? 'true' : 'false'}
                  aria-describedby={
                    showInviteError ? 'invite-code-hint invite-code-error' : 'invite-code-hint'
                  }
                />
                {showInviteError && (
                  <div id="invite-code-error" className="error-msg">
                    <span role="img" aria-label="Error">
                      ❌
                    </span>{' '}
                    <span>{inviteError}</span>
                  </div>
                )}
              </div>

              {checkingCode && <p className="status-note">Checking invite code…</p>}

              {!checkingCode && preview && preview.active && !preview.expired && (
                <div className="preview-chip" role="status">
                  <span aria-hidden="true">✅</span>
                  <span>
                    Ready to join <strong>{preview.familyName}</strong>
                  </span>
                </div>
              )}

              {!checkingCode && preview && (!preview.active || preview.expired) && (
                <div className="inline-error" role="status">
                  <span role="img" aria-label="Error">
                    ❌
                  </span>{' '}
                  <span>
                    {!preview.active
                      ? 'This invite link was reset. Ask your admin for the new link.'
                      : 'This invite link has expired.'}
                  </span>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-primary btn-full"
                disabled={submittingMode !== null}
                aria-busy={submittingMode === 'join'}
              >
                {submittingMode === 'join' ? 'Joining family…' : 'Join Family Group'}
              </button>
            </form>
          </section>

          <section className="panel-card" aria-labelledby={createHeadingId}>
            <form onSubmit={handleCreateSubmit} noValidate aria-labelledby={createHeadingId}>
              <h2 id={createHeadingId} className="section-title">
                Create a new family group
              </h2>

              <div className="field">
                <label htmlFor="family-name-input">
                  Family group name <span aria-hidden="true">*</span>
                </label>
                <span id="family-name-hint" className="hint">
                  Up to 60 characters, e.g. “Chopra Family”. You become the group Admin.
                </span>
                <input
                  ref={familyNameInputRef}
                  id="family-name-input"
                  name="familyName"
                  type="text"
                  required
                  maxLength={60}
                  value={familyName}
                  onChange={(e) => {
                    setFamilyName(e.target.value);
                    e.currentTarget.setCustomValidity('');
                    if (familyError) setFamilyError(null);
                  }}
                  onBlur={(e) => {
                    setFamilyTouched(true);
                    const msg = validateFamilyName(familyName);
                    e.currentTarget.setCustomValidity(msg ?? '');
                    setFamilyError(msg);
                  }}
                  enterKeyHint="done"
                  aria-invalid={showFamilyError ? 'true' : 'false'}
                  aria-describedby={
                    showFamilyError ? 'family-name-hint family-name-error' : 'family-name-hint'
                  }
                />
                {showFamilyError && (
                  <div id="family-name-error" className="error-msg">
                    <span role="img" aria-label="Error">
                      ❌
                    </span>{' '}
                    <span>{familyError}</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="btn btn-secondary btn-full"
                disabled={submittingMode !== null}
                aria-busy={submittingMode === 'create'}
              >
                {submittingMode === 'create' ? 'Creating group…' : 'Create Family Group'}
              </button>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
