import { useEffect, useState, type FormEvent } from 'react';
import type { MemberStatus, MemberStatusInput } from '../types/family';
import { STATUS_PRESETS } from '../lib/statusHelpers';
import { ModalDialog } from './ModalDialog';

interface StatusEditorDialogProps {
  open: boolean;
  currentStatus?: MemberStatus | null;
  busy: boolean;
  onSave: (input: MemberStatusInput) => Promise<void>;
  onClose: () => void;
}

export function StatusEditorDialog({
  open,
  currentStatus,
  busy,
  onSave,
  onClose,
}: StatusEditorDialogProps) {
  const [selectedPresetId, setSelectedPresetId] = useState('at_home');
  const [customLabel, setCustomLabel] = useState('At Home');
  const [note, setNote] = useState('');
  const [etaMinutes, setEtaMinutes] = useState<string>('');
  const [expiryMode, setExpiryMode] = useState<'none' | '1' | '2' | '4' | 'eod'>('none');

  const etaPresetValues = ['10', '20', '30', '45', '60'];
  const hasCustomEta = Boolean(etaMinutes && !etaPresetValues.includes(etaMinutes));

  useEffect(() => {
    if (!open) return;
    const nowMs = Date.now();
    const isExpired = Boolean(
      currentStatus?.expiresAt && currentStatus.expiresAt.toMillis() <= nowMs,
    );
    if (currentStatus && !isExpired) {
      const matched = STATUS_PRESETS.find(
        (p) => p.label === currentStatus.label && p.availability === currentStatus.availability,
      );
      setSelectedPresetId(matched?.id ?? STATUS_PRESETS[0].id);
      setCustomLabel(currentStatus.label);
      setNote(currentStatus.note ?? '');
      if (currentStatus.etaAt) {
        const mins = Math.max(5, Math.round((currentStatus.etaAt.toMillis() - nowMs) / 60_000));
        setEtaMinutes(String(mins));
      } else {
        setEtaMinutes('');
      }
      setExpiryMode('none');
    } else {
      setSelectedPresetId('at_home');
      setCustomLabel('At Home');
      setNote('');
      setEtaMinutes('');
      setExpiryMode('none');
    }
  }, [currentStatus, open]);

  const activePreset =
    STATUS_PRESETS.find((p) => p.id === selectedPresetId) ?? STATUS_PRESETS[0];

  const handlePresetPick = (presetId: string) => {
    const next = STATUS_PRESETS.find((p) => p.id === presetId);
    if (!next) return;
    setSelectedPresetId(next.id);
    setCustomLabel(next.label);
    if (!next.supportsEta) {
      setEtaMinutes('');
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedEta = etaMinutes ? Number.parseInt(etaMinutes, 10) : null;
    await onSave({
      availability: activePreset.availability,
      emoji: activePreset.emoji,
      label: customLabel.trim() || activePreset.label,
      note: note.trim() || null,
      etaMinutes: parsedEta && Number.isFinite(parsedEta) && parsedEta > 0 ? parsedEta : null,
      expiresInHours:
        expiryMode === '1' || expiryMode === '2' || expiryMode === '4'
          ? Number.parseInt(expiryMode, 10)
          : null,
      expiresAtEndOfDay: expiryMode === 'eod',
    });
  };

  return (
    <ModalDialog open={open} title="Update my status" lightDismiss busy={busy} onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} noValidate>
        <fieldset className="preset-fieldset">
          <legend>Choose status</legend>
          <div className="preset-grid">
            {STATUS_PRESETS.map((preset) => (
              <label key={preset.id} className="preset-option">
                <input
                  type="radio"
                  name="statusPreset"
                  value={preset.id}
                  checked={selectedPresetId === preset.id}
                  onChange={() => handlePresetPick(preset.id)}
                />
                <span className="preset-face">
                  <span aria-hidden="true">{preset.emoji}</span>
                  <span>{preset.label}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor="status-label-input">Status text</label>
          <span id="status-label-hint" className="hint">
            Short label shown on your Home card (up to 40 characters).
          </span>
          <input
            id="status-label-input"
            type="text"
            maxLength={40}
            required
            value={customLabel}
            onChange={(e) => setCustomLabel(e.target.value)}
            aria-describedby="status-label-hint"
          />
        </div>

        <div className="field">
          <label htmlFor="status-note-input">Optional note</label>
          <span id="status-note-hint" className="hint">
            Extra context like store name or when you’re free (up to 140 characters).
          </span>
          <input
            id="status-note-input"
            type="text"
            maxLength={140}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-describedby="status-note-hint"
          />
        </div>

        {(activePreset.supportsEta || activePreset.availability === 'away') && (
          <div className="field">
            <label htmlFor="status-eta-select">Estimated arrival (ETA)</label>
            <select
              id="status-eta-select"
              value={etaMinutes}
              onChange={(e) => setEtaMinutes(e.target.value)}
            >
              <option value="">No ETA</option>
              {hasCustomEta && (
                <option value={etaMinutes}>In ~{etaMinutes} minutes (current)</option>
              )}
              <option value="10">In ~10 minutes</option>
              <option value="20">In ~20 minutes</option>
              <option value="30">In ~30 minutes</option>
              <option value="45">In ~45 minutes</option>
              <option value="60">In ~1 hour</option>
            </select>
          </div>
        )}

        <div className="field">
          <label htmlFor="status-expiry-select">Auto-clear status</label>
          <select
            id="status-expiry-select"
            value={expiryMode}
            onChange={(e) =>
              setExpiryMode(e.target.value as 'none' | '1' | '2' | '4' | 'eod')
            }
          >
            <option value="none">Keep until I change it</option>
            <option value="1">Clear after 1 hour</option>
            <option value="2">Clear after 2 hours</option>
            <option value="4">Clear after 4 hours</option>
            <option value="eod">Clear at end of today</option>
          </select>
        </div>

        <div className="modal-actions">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Saving…' : 'Save Status'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
