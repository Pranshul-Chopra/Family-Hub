import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import type {
  CriteriaDoc,
  FamilyMemberDoc,
  ItemVisibility,
  StockItemDoc,
  StockItemInput,
  StockState,
  StockUrgency,
} from '../types/family';
import { validateStockItemName } from '../lib/stockHelpers';
import { ModalDialog } from './ModalDialog';

interface StockItemDialogProps {
  open: boolean;
  item: StockItemDoc | null;
  defaultCriteriaId: string;
  defaultStockState: StockState;
  criteriaList: CriteriaDoc[];
  members: FamilyMemberDoc[];
  selfUid: string;
  busy: boolean;
  onSave: (input: StockItemInput, existingItemId?: string) => Promise<void>;
  onDelete?: (itemId: string) => Promise<void>;
  onClose: () => void;
}

export function StockItemDialog({
  open,
  item,
  defaultCriteriaId,
  defaultStockState,
  criteriaList,
  members,
  selfUid,
  busy,
  onSave,
  onDelete,
  onClose,
}: StockItemDialogProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const prevInitKeyRef = useRef<string | null>(null);

  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [criteriaId, setCriteriaId] = useState('rations');
  const [stockState, setStockState] = useState<StockState>('requested');
  const [unitLabel, setUnitLabel] = useState('');
  const [urgency, setUrgency] = useState<StockUrgency>('normal');
  const [requestNote, setRequestNote] = useState('');
  const [isTrackedStaple, setIsTrackedStaple] = useState(true);
  const [visibility, setVisibility] = useState<ItemVisibility>('family');
  const [participantUids, setParticipantUids] = useState<string[]>([selfUid]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const formId = useId();
  const nameId = useId();
  const nameHintId = useId();
  const nameErrorId = useId();
  const criteriaSelectId = useId();
  const unitId = useId();
  const noteId = useId();
  const stapleId = useId();

  const activeTopics = useMemo(
    () => criteriaList.filter((c) => !c.archived),
    [criteriaList],
  );
  const selectableTopics =
    item && !activeTopics.some((c) => c.id === item.criteriaId)
      ? criteriaList.filter((c) => !c.archived || c.id === item.criteriaId)
      : activeTopics;

  const initKey = open
    ? `${item?.id ?? 'new'}:${defaultCriteriaId}:${defaultStockState}:${selfUid}`
    : null;

  useEffect(() => {
    if (!initKey) {
      prevInitKeyRef.current = null;
      return;
    }
    if (prevInitKeyRef.current === initKey) return;
    prevInitKeyRef.current = initKey;

    setNameError(null);
    setConfirmDelete(false);

    if (item) {
      const validMemberUids = new Set(members.map((m) => m.uid));
      const sanitizedParticipants = item.participantUids.filter(
        (id) => id === selfUid || id === item.createdByUid || validMemberUids.has(id),
      );
      if (!sanitizedParticipants.includes(item.createdByUid)) {
        sanitizedParticipants.unshift(item.createdByUid);
      }
      if (!sanitizedParticipants.includes(selfUid)) {
        sanitizedParticipants.push(selfUid);
      }
      setName(item.name);
      setCriteriaId(item.criteriaId || 'rations');
      setStockState(item.stockState);
      setUnitLabel(item.unitLabel ?? '');
      setUrgency(item.urgency);
      setRequestNote(item.requestNote ?? '');
      setIsTrackedStaple(item.isTrackedStaple);
      setVisibility(item.visibility);
      setParticipantUids(sanitizedParticipants);
    } else {
      const initialTopic =
        defaultCriteriaId !== 'all' && activeTopics.some((c) => c.id === defaultCriteriaId)
          ? defaultCriteriaId
          : activeTopics[0]?.id || 'rations';
      setName('');
      setCriteriaId(initialTopic);
      setStockState(defaultStockState);
      setUnitLabel('');
      setUrgency('normal');
      setRequestNote('');
      setIsTrackedStaple(defaultStockState !== 'requested');
      setVisibility('family');
      setParticipantUids([selfUid]);
    }
  }, [activeTopics, defaultCriteriaId, defaultStockState, initKey, item, members, selfUid]);

  const creatorUid = item?.createdByUid ?? selfUid;
  const isCreator = !item || item.createdByUid === selfUid;
  const canDelete = Boolean(
    item && onDelete && (item.visibility === 'family' || item.createdByUid === selfUid),
  );

  const toggleParticipant = (uid: string) => {
    if (uid === selfUid || uid === creatorUid) return;
    setParticipantUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const err = validateStockItemName(name);
    if (err) {
      setNameError(err);
      nameInputRef.current?.focus();
      return;
    }

    await onSave(
      {
        name: name.trim(),
        criteriaId: criteriaId || 'general',
        visibility,
        participantUids: visibility === 'private' ? participantUids : [],
        stockState,
        unitLabel: unitLabel.trim() || null,
        requestNote: requestNote.trim() || null,
        urgency,
        isTrackedStaple,
      },
      item?.id,
    );
  };

  const handleConfirmDelete = async () => {
    if (!item || !onDelete) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await onDelete(item.id);
  };

  return (
    <ModalDialog
      open={open}
      title={item ? `Edit ${item.name}` : 'Add stock or request item'}
      busy={busy}
      onClose={onClose}
    >
      <form
        id={formId}
        className="stock-form"
        aria-label={item ? 'Edit item details' : 'Add stock or request item'}
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
      >
        <div className="field">
          <label htmlFor={nameId}>Item name</label>
          <span id={nameHintId} className="hint">
            Example: Whole Milk, Paracetamol, Printer Paper (1–80 characters).
          </span>
          <input
            ref={nameInputRef}
            id={nameId}
            name="itemName"
            type="text"
            required
            maxLength={80}
            autoFocus
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (nameError) setNameError(null);
            }}
            onBlur={() => {
              if (name.length > 0) {
                setNameError(validateStockItemName(name));
              }
            }}
            aria-invalid={nameError ? 'true' : 'false'}
            aria-describedby={nameError ? `${nameHintId} ${nameErrorId}` : nameHintId}
          />
          {nameError && (
            <div id={nameErrorId} className="error-msg">
              <span role="img" aria-label="Error">
                ❌
              </span>{' '}
              <span>{nameError}</span>
            </div>
          )}
        </div>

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

        <fieldset className="preset-fieldset">
          <legend>Status</legend>
          <div className="preset-grid preset-grid-three">
            <label className="preset-option">
              <input
                type="radio"
                name="stockState"
                value="requested"
                checked={stockState === 'requested'}
                onChange={() => setStockState('requested')}
              />
              <span className="preset-face">🔴 Need</span>
            </label>
            <label className="preset-option">
              <input
                type="radio"
                name="stockState"
                value="low"
                checked={stockState === 'low'}
                onChange={() => setStockState('low')}
              />
              <span className="preset-face">🟡 Low</span>
            </label>
            <label className="preset-option">
              <input
                type="radio"
                name="stockState"
                value="in_stock"
                checked={stockState === 'in_stock'}
                onChange={() => setStockState('in_stock')}
              />
              <span className="preset-face">🟢 Stocked</span>
            </label>
          </div>
        </fieldset>

        <div className="field">
          <label htmlFor={unitId}>Quantity or pack size (optional)</label>
          <input
            id={unitId}
            name="unitLabel"
            type="text"
            maxLength={40}
            placeholder="e.g. 2L carton, 2 strips, 5 kg"
            value={unitLabel}
            onChange={(e) => setUnitLabel(e.target.value)}
          />
        </div>

        {stockState !== 'in_stock' && (
          <>
            <fieldset className="preset-fieldset">
              <legend>Priority</legend>
              <div className="preset-grid">
                <label className="preset-option">
                  <input
                    type="radio"
                    name="urgency"
                    value="normal"
                    checked={urgency === 'normal'}
                    onChange={() => setUrgency('normal')}
                  />
                  <span className="preset-face">Normal</span>
                </label>
                <label className="preset-option">
                  <input
                    type="radio"
                    name="urgency"
                    value="urgent"
                    checked={urgency === 'urgent'}
                    onChange={() => setUrgency('urgent')}
                  />
                  <span className="preset-face">⚡ Urgent</span>
                </label>
              </div>
            </fieldset>

            <div className="field">
              <label htmlFor={noteId}>Note (optional)</label>
              <input
                id={noteId}
                name="requestNote"
                type="text"
                maxLength={140}
                placeholder="Brand, aisle, or context"
                value={requestNote}
                onChange={(e) => setRequestNote(e.target.value)}
              />
            </div>
          </>
        )}

        <div className="checkbox-row checkbox-row-stacked">
          <input
            id={stapleId}
            type="checkbox"
            checked={isTrackedStaple}
            onChange={(e) => setIsTrackedStaple(e.target.checked)}
          />
          <div>
            <label htmlFor={stapleId}>Keep on Stock List after restocking</label>
            <p className="hint">Uncheck for one-off requests so buying them marks them done.</p>
          </div>
        </div>

        <fieldset className="preset-fieldset">
          <legend>Visibility{!isCreator ? ' (creator only)' : ''}</legend>
          <div className="preset-grid">
            <label className="preset-option">
              <input
                type="radio"
                name="visibility"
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
                name="visibility"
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
            <legend>Who can view this private item</legend>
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
          {canDelete && item && onDelete ? (
            <button
              type="button"
              className={confirmDelete ? 'btn btn-danger btn-sm' : 'btn btn-danger-outline btn-sm'}
              disabled={busy}
              onClick={() => void handleConfirmDelete()}
            >
              {confirmDelete ? 'Confirm Delete' : 'Delete'}
            </button>
          ) : (
            <span />
          )}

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
              {busy ? 'Saving…' : item ? 'Save Item' : 'Add Item'}
            </button>
          </div>
        </div>
      </form>
    </ModalDialog>
  );
}
