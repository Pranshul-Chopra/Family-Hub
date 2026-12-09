import { useEffect, useState, type FormEvent } from 'react';
import type { MemberHoliday, MemberHolidayInput } from '../types/family';
import {
  addDaysToCalendarDate,
  getTodayCalendarDate,
  isValidCalendarDate,
} from '../lib/statusHelpers';
import { ModalDialog } from './ModalDialog';

interface HolidayEditorDialogProps {
  open: boolean;
  holiday?: MemberHoliday | null;
  busy: boolean;
  onSave: (input: MemberHolidayInput) => Promise<void>;
  onClose: () => void;
}

export function HolidayEditorDialog({
  open,
  holiday,
  busy,
  onSave,
  onClose,
}: HolidayEditorDialogProps) {
  const [active, setActive] = useState(true);
  const [startDate, setStartDate] = useState(getTodayCalendarDate);
  const [endDate, setEndDate] = useState(() => addDaysToCalendarDate(getTodayCalendarDate(), 3));
  const [label, setLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const today = getTodayCalendarDate();
    setErrorMsg(null);
    if (holiday?.active) {
      setActive(true);
      setStartDate(holiday.startDate ?? today);
      setEndDate(holiday.endDate ?? addDaysToCalendarDate(holiday.startDate ?? today, 3));
      setLabel(holiday.label ?? '');
    } else {
      setActive(true);
      setStartDate(today);
      setEndDate(addDaysToCalendarDate(today, 3));
      setLabel('');
    }
  }, [holiday, open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!active) {
      await onSave({ active: false, startDate: null, endDate: null, label: null });
      return;
    }

    if (!isValidCalendarDate(startDate) || !isValidCalendarDate(endDate)) {
      setErrorMsg('Please select valid start and end calendar dates.');
      return;
    }
    if (endDate < startDate) {
      setErrorMsg('End date must be on or after the start date.');
      return;
    }

    await onSave({
      active: true,
      startDate,
      endDate,
      label: label.trim() || null,
    });
  };

  return (
    <ModalDialog open={open} title="Holiday status" lightDismiss busy={busy} onClose={onClose}>
      <form onSubmit={(e) => void handleSubmit(e)} noValidate>
        <p className="modal-body-text">
          Active holidays appear on your Home card and automatically pause your daily chore
          routines (reassignment stays off unless opted in).
        </p>

        <div className="checkbox-row">
          <input
            id="holiday-active-toggle"
            type="checkbox"
            checked={active}
            onChange={(e) => {
              setActive(e.target.checked);
              setErrorMsg(null);
            }}
          />
          <label htmlFor="holiday-active-toggle">Mark me on holiday / away</label>
        </div>

        {active && (
          <>
            <div className="date-grid">
              <div className="field">
                <label htmlFor="holiday-start-input">Start date</label>
                <input
                  id="holiday-start-input"
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setErrorMsg(null);
                  }}
                  aria-invalid={errorMsg ? 'true' : 'false'}
                />
              </div>

              <div className="field">
                <label htmlFor="holiday-end-input">End date</label>
                <input
                  id="holiday-end-input"
                  type="date"
                  required
                  value={endDate}
                  min={startDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setErrorMsg(null);
                  }}
                  aria-invalid={errorMsg ? 'true' : 'false'}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="holiday-label-input">Trip or note (optional)</label>
              <span id="holiday-label-hint" className="hint">
                Shown on your status card, e.g. “Goa Trip” or “Out of town”.
              </span>
              <input
                id="holiday-label-input"
                type="text"
                maxLength={60}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                aria-describedby="holiday-label-hint"
              />
            </div>
          </>
        )}

        {errorMsg && (
          <div className="inline-error" role="alert">
            <span role="img" aria-label="Error">
              ❌
            </span>{' '}
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="modal-actions">
          {holiday?.active && (
            <button
              type="button"
              className="btn btn-danger-outline"
              disabled={busy}
              onClick={() =>
                void onSave({ active: false, startDate: null, endDate: null, label: null })
              }
            >
              End Holiday
            </button>
          )}
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>
            {busy ? 'Saving…' : 'Save Holiday'}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
