import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  CriteriaDoc,
  FamilyMemberDoc,
  ItemVisibility,
  RoutineFrequency,
  RoutineStepItem,
  RoutineTemplateDoc,
  RoutineTemplateInput,
} from '../types/family';
import {
  ROUTINE_FREQUENCY_OPTIONS,
  sanitizeRoutineItems,
  validateDueTimeLocal,
  validateRoutineItems,
  validateRoutineTitle,
  WEEKDAY_LABELS,
} from '../lib/routineHelpers';
import { ModalDialog } from './ModalDialog';

interface RoutineTemplateDialogProps {
  open: boolean;
  template: RoutineTemplateDoc | null;
  defaultCriteriaId: string;
  criteriaList: CriteriaDoc[];
  members: FamilyMemberDoc[];
  selfUid: string;
  busy: boolean;
  onSave: (
    input: RoutineTemplateInput & { archived?: boolean },
    existingTemplateId?: string,
  ) => Promise<void>;
  onToggleArchive?: (templateId: string, archived: boolean) => Promise<void>;
  onDelete?: (templateId: string) => Promise<void>;
  onClose: () => void;
}

export function RoutineTemplateDialog({
  open,
  template,
  defaultCriteriaId,
  criteriaList,
  members,
  selfUid,
  busy,
  onSave,
  onToggleArchive,
  onDelete,
  onClose,
}: RoutineTemplateDialogProps) {
  const titleInputRef = useRef<HTMLInputElement>(null);
  const dueTimeInputRef = useRef<HTMLInputElement>(null);
  const stepsSectionRef = useRef<HTMLFieldSetElement>(null);
  const prevInitKeyRef = useRef<string | null>(null);

  const [title, setTitle] = useState('');
  const [titleError, setTitleError] = useState<string | null>(null);
  const [criteriaId, setCriteriaId] = useState('general');
  const [frequency, setFrequency] = useState<RoutineFrequency>('daily');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([0]);
  const [dueTimeLocal, setDueTimeLocal] = useState('');
  const [dueTimeError, setDueTimeError] = useState<string | null>(null);

  const [steps, setSteps] = useState<RoutineStepItem[]>([
    { id: 'step_1', title: '' },
    { id: 'step_2', title: '' },
  ]);
  const [stepsError, setStepsError] = useState<string | null>(null);

  const [assigneeUids, setAssigneeUids] = useState<string[]>([selfUid]);
  const [reassignOnHoliday, setReassignOnHoliday] = useState(false);
  const [backupUid, setBackupUid] = useState('');
  const [isCriticalHealth, setIsCriticalHealth] = useState(false);

  const [visibility, setVisibility] = useState<ItemVisibility>('family');
  const [participantUids, setParticipantUids] = useState<string[]>([selfUid]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const formId = useId();
  const titleId = useId();
  const titleHintId = useId();
  const titleErrorId = useId();
  const criteriaSelectId = useId();
  const freqSelectId = useId();
  const dueTimeId = useId();
  const dueTimeErrorId = useId();
  const stepsErrorId = useId();
  const holidaySwitchId = useId();
  const backupSelectId = useId();
  const criticalSwitchId = useId();

  useEffect(() => {
    if (!('switch' in HTMLInputElement.prototype)) {
      void import('input-switch-polyfill');
    }
  }, []);

  const activeTopics = useMemo(
    () => criteriaList.filter((c) => !c.archived),
    [criteriaList],
  );
  const selectableTopics =
    template && !activeTopics.some((c) => c.id === template.criteriaId)
      ? criteriaList.filter((c) => !c.archived || c.id === template.criteriaId)
      : activeTopics;

  const initKey = open
    ? `${template?.id ?? 'new'}:${defaultCriteriaId}:${selfUid}`
    : null;

  useEffect(() => {
    if (!initKey) {
      prevInitKeyRef.current = null;
      return;
    }
    if (prevInitKeyRef.current === initKey) return;
    prevInitKeyRef.current = initKey;

    setTitleError(null);
    setDueTimeError(null);
    setStepsError(null);
    setConfirmDelete(false);

    const otherMember = members.find((m) => m.uid !== selfUid)?.uid ?? members[0]?.uid ?? '';
    const validMemberUids = new Set(members.map((m) => m.uid));

    if (template) {
      const sanitizedAssignees = template.assigneeUids.filter((id) => validMemberUids.has(id));
      const sanitizedParticipants = template.participantUids.filter(
        (id) => id === selfUid || id === template.createdByUid || validMemberUids.has(id),
      );
      if (!sanitizedParticipants.includes(template.createdByUid)) {
        sanitizedParticipants.unshift(template.createdByUid);
      }
      if (!sanitizedParticipants.includes(selfUid)) {
        sanitizedParticipants.push(selfUid);
      }
      const savedBackup = template.holidayBehavior.backupUid;
      const validBackup = savedBackup && validMemberUids.has(savedBackup) ? savedBackup : otherMember;

      setTitle(template.title);
      setCriteriaId(template.criteriaId || 'general');
      setFrequency(template.schedule.frequency);
      setDaysOfWeek(
        template.schedule.daysOfWeek?.length ? template.schedule.daysOfWeek : [0],
      );
      setDueTimeLocal(template.schedule.dueTimeLocal ?? '');
      setSteps(
        template.items.length > 0
          ? template.items.map((s) => ({ ...s }))
          : [{ id: 'step_1', title: '' }],
      );
      setAssigneeUids(sanitizedAssignees);
      setReassignOnHoliday(template.holidayBehavior.mode === 'reassign');
      setBackupUid(validBackup);
      setIsCriticalHealth(template.isCriticalHealth);
      setVisibility(template.visibility);
      setParticipantUids(sanitizedParticipants);
    } else {
      const initialTopic =
        defaultCriteriaId !== 'all' && activeTopics.some((c) => c.id === defaultCriteriaId)
          ? defaultCriteriaId
          : activeTopics[0]?.id || 'general';
      setTitle('');
      setCriteriaId(initialTopic);
      setFrequency('daily');
      setDaysOfWeek([0]);
      setDueTimeLocal('08:30');
      setSteps([
        { id: 'step_1', title: '' },
        { id: 'step_2', title: '' },
      ]);
      setAssigneeUids([selfUid]);
      setReassignOnHoliday(false);
      setBackupUid(otherMember);
      setIsCriticalHealth(initialTopic === 'health');
      setVisibility('family');
      setParticipantUids([selfUid]);
    }
  }, [activeTopics, defaultCriteriaId, initKey, members, selfUid, template]);

  const toggleDay = (day: number) => {
    setDaysOfWeek((prev) => {
      if (prev.includes(day)) {
        return prev.length > 1 ? prev.filter((d) => d !== day) : prev;
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const toggleAssignee = (uid: string) => {
    setAssigneeUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const creatorUid = template?.createdByUid ?? selfUid;
  const isCreator = !template || template.createdByUid === selfUid;
  const canDelete = Boolean(
    template && onDelete && (template.visibility === 'family' || template.createdByUid === selfUid),
  );

  const toggleParticipant = (uid: string) => {
    if (uid === selfUid || uid === creatorUid) return;
    setParticipantUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleStepTitleChange = (idx: number, nextValue: string) => {
    setSteps((prev) =>
      prev.map((step, i) => (i === idx ? { ...step, title: nextValue } : step)),
    );
    if (stepsError) setStepsError(null);
  };

  const handleAddStep = () => {
    if (steps.length >= 25) return;
    setSteps((prev) => [
      ...prev,
      { id: `step_${Date.now().toString(36)}_${prev.length + 1}`, title: '' },
    ]);
  };

  const handleRemoveStep = (idx: number) => {
    if (steps.length <= 1) return;
    setSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();

    const tErr = validateRoutineTitle(title);
    const dErr = validateDueTimeLocal(dueTimeLocal);
    const sErr = validateRoutineItems(steps);

    setTitleError(tErr);
    setDueTimeError(dErr);
    setStepsError(sErr);

    if (tErr) {
      titleInputRef.current?.focus();
      return;
    }
    if (dErr) {
      dueTimeInputRef.current?.focus();
      return;
    }
    if (sErr) {
      const firstInput = stepsSectionRef.current?.querySelector('input');
      firstInput?.focus();
      return;
    }

    const cleanedSteps = sanitizeRoutineItems(steps);
    const useReassign = Boolean(reassignOnHoliday && backupUid);

    await onSave(
      {
        title: title.trim(),
        criteriaId: criteriaId || 'general',
        visibility,
        participantUids: visibility === 'private' ? participantUids : [],
        schedule: {
          frequency,
          daysOfWeek: frequency === 'weekly' ? daysOfWeek : null,
          dueTimeLocal: dueTimeLocal.trim() || null,
        },
        items: cleanedSteps,
        assigneeUids,
        holidayBehavior: {
          mode: useReassign ? 'reassign' : 'skip',
          backupUid: useReassign ? backupUid : null,
        },
        isCriticalHealth,
        archived: template?.archived ?? false,
      },
      template?.id,
    );
  };

  const handleConfirmDelete = async () => {
    if (!template || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await onDelete(template.id);
  };

  return (
    <ModalDialog
      open={open}
      title={template ? `Edit ${template.title}` : 'New routine template'}
      busy={busy}
      onClose={onClose}
    >
      <form
        id={formId}
        className="stock-form"
        aria-label={template ? 'Edit routine template' : 'Create routine template'}
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
      >
        <div className="field">
          <label htmlFor={titleId}>Routine title</label>
          <span id={titleHintId} className="hint">
            Example: Morning Medicine, Kitchen Reset, Weekly Filter Clean (1–80 chars).
          </span>
          <input
            ref={titleInputRef}
            id={titleId}
            name="routineTitle"
            type="text"
            required
            maxLength={80}
            autoFocus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (titleError) setTitleError(null);
            }}
            onBlur={() => {
              if (title.length > 0) setTitleError(validateRoutineTitle(title));
            }}
            aria-invalid={titleError ? 'true' : 'false'}
            aria-describedby={titleError ? `${titleHintId} ${titleErrorId}` : titleHintId}
          />
          {titleError && (
            <div id={titleErrorId} className="error-msg">
              <span role="img" aria-label="Error">
                ❌
              </span>{' '}
              <span>{titleError}</span>
            </div>
          )}
        </div>

        <div className="date-grid">
          <div className="field">
            <label htmlFor={criteriaSelectId}>Topic</label>
            <select
              id={criteriaSelectId}
              name="criteriaId"
              value={criteriaId}
              onChange={(e) => setCriteriaId(e.target.value)}
            >
              {selectableTopics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.emoji} {topic.name}
                  {topic.archived ? ' (Archived)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor={freqSelectId}>Repeat cycle</label>
            <select
              id={freqSelectId}
              name="frequency"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as RoutineFrequency)}
            >
              {ROUTINE_FREQUENCY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {frequency === 'weekly' && (
          <fieldset className="preset-fieldset">
            <legend>Preferred weekdays</legend>
            <div className="weekday-chip-row">
              {WEEKDAY_LABELS.map((wd) => (
                <label key={wd.day} className="weekday-chip-option">
                  <input
                    type="checkbox"
                    checked={daysOfWeek.includes(wd.day)}
                    onChange={() => toggleDay(wd.day)}
                  />
                  <span className="weekday-chip-face">{wd.short}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <div className="field">
          <label htmlFor={dueTimeId}>Target time (optional)</label>
          <input
            ref={dueTimeInputRef}
            id={dueTimeId}
            name="dueTimeLocal"
            type="time"
            value={dueTimeLocal}
            onChange={(e) => {
              setDueTimeLocal(e.target.value);
              if (dueTimeError) setDueTimeError(null);
            }}
            aria-invalid={dueTimeError ? 'true' : 'false'}
            aria-describedby={dueTimeError ? dueTimeErrorId : undefined}
          />
          {dueTimeError && (
            <div id={dueTimeErrorId} className="error-msg">
              <span role="img" aria-label="Error">
                ❌
              </span>{' '}
              <span>{dueTimeError}</span>
            </div>
          )}
        </div>

        <fieldset ref={stepsSectionRef} className="preset-fieldset">
          <legend>Checklist steps ({steps.length}/25)</legend>
          <div className="routine-steps-builder">
            {steps.map((step, idx) => (
              <div key={step.id} className="routine-step-input-row">
                <label htmlFor={`${formId}-step-${idx}`} className="visually-hidden">
                  Step {idx + 1}
                </label>
                <input
                  id={`${formId}-step-${idx}`}
                  type="text"
                  maxLength={80}
                  placeholder={`Step ${idx + 1}`}
                  value={step.title}
                  onChange={(e) => handleStepTitleChange(idx, e.target.value)}
                />
                {steps.length > 1 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={`Remove step ${idx + 1}`}
                    onClick={() => handleRemoveStep(idx)}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
            {steps.length < 25 && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleAddStep}
              >
                + Add Step
              </button>
            )}
          </div>
          {stepsError && (
            <div id={stepsErrorId} className="error-msg">
              <span role="img" aria-label="Error">
                ❌
              </span>{' '}
              <span>{stepsError}</span>
            </div>
          )}
        </fieldset>

        <fieldset className="preset-fieldset">
          <legend>Assigned members (leave unchecked for anyone)</legend>
          <div className="participant-check-list">
            {members.map((member) => (
              <label key={member.uid} className="participant-check-item">
                <input
                  type="checkbox"
                  checked={assigneeUids.includes(member.uid)}
                  onChange={() => toggleAssignee(member.uid)}
                />
                <span>
                  {member.displayName}
                  {member.uid === selfUid ? ' (You)' : ''}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset className="preset-fieldset holiday-behavior-box">
          <legend>Holiday Mode behavior</legend>
          <div className="switch-row">
            <label htmlFor={holidaySwitchId} className="switch-label-block">
              <strong>Reassign instead of skipping</strong>
              <span className="hint">
                Off by default: chores automatically pause without overdue alerts while an assignee is
                on Holiday.
              </span>
            </label>
            <input
              id={holidaySwitchId}
              type="checkbox"
              className="native-switch"
              checked={reassignOnHoliday}
              onChange={(e) => setReassignOnHoliday(e.target.checked)}
              {...({ switch: '' } as Record<string, string>)}
            />
          </div>

          {reassignOnHoliday && members.length > 0 && (
            <div className="field holiday-backup-field">
              <label htmlFor={backupSelectId}>Optional backup person</label>
              <select
                id={backupSelectId}
                value={backupUid}
                onChange={(e) => setBackupUid(e.target.value)}
              >
                {members.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName}
                    {m.uid === selfUid ? ' (You)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
        </fieldset>

        <div className="switch-row">
          <label htmlFor={criticalSwitchId} className="switch-label-block">
            <strong>Mark as Critical Health routine</strong>
            <span className="hint">Pins this routine near the top with a Health priority badge.</span>
          </label>
          <input
            id={criticalSwitchId}
            type="checkbox"
            className="native-switch"
            checked={isCriticalHealth}
            onChange={(e) => setIsCriticalHealth(e.target.checked)}
            {...({ switch: '' } as Record<string, string>)}
          />
        </div>

        <fieldset className="preset-fieldset">
          <legend>Visibility{!isCreator ? ' (creator only)' : ''}</legend>
          <div className="preset-grid">
            <label className="preset-option">
              <input
                type="radio"
                name="routineVisibility"
                value="family"
                disabled={!isCreator}
                checked={visibility === 'family'}
                onChange={() => setVisibility('family')}
              />
              <span className="preset-face">👨‍👩‍👧‍👦 Family</span>
            </label>
            <label className="preset-option">
              <input
                type="radio"
                name="routineVisibility"
                value="private"
                disabled={!isCreator}
                checked={visibility === 'private'}
                onChange={() => setVisibility('private')}
              />
              <span className="preset-face">🔒 Private</span>
            </label>
          </div>
        </fieldset>

        {visibility === 'private' && (
          <fieldset className="preset-fieldset">
            <legend>Who can view this private routine</legend>
            <div className="participant-check-list">
              {members.map((member) => {
                const isSelf = member.uid === selfUid;
                const isDocCreator = member.uid === creatorUid;
                const locked = isSelf || isDocCreator;
                const checked = locked || participantUids.includes(member.uid);
                return (
                  <label key={member.uid} className="participant-check-item">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={locked}
                      onChange={() => toggleParticipant(member.uid)}
                    />
                    <span>
                      {member.displayName}
                      {isDocCreator && !isSelf
                        ? ' (Creator · Always included)'
                        : isSelf
                          ? ' (Always included)'
                          : ''}
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        )}

        <div className="modal-actions modal-actions-split">
          <div className="button-row">
            {template && onToggleArchive && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={busy}
                onClick={() => void onToggleArchive(template.id, !template.archived)}
              >
                {template.archived ? 'Restore' : 'Archive'}
              </button>
            )}
            {canDelete && template && onDelete && (
              <button
                type="button"
                className={confirmDelete ? 'btn btn-danger btn-sm' : 'btn btn-danger-outline btn-sm'}
                disabled={busy}
                onClick={() => void handleConfirmDelete()}
              >
                {confirmDelete ? 'Confirm Delete' : 'Delete'}
              </button>
            )}
          </div>

          <div className="button-row">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : template ? 'Save Routine' : 'Create Routine'}
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
