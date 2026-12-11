import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { CriteriaDoc, CriteriaInput } from '../types/family';
import {
  CRITERIA_COLOR_OPTIONS,
  CRITERIA_EMOJI_OPTIONS,
  sanitizeHexColor,
  validateCriteriaName,
} from '../lib/stockHelpers';
import { ModalDialog } from './ModalDialog';

interface CriteriaManagerDialogProps {
  open: boolean;
  criteriaList: CriteriaDoc[];
  viewerIsAdmin?: boolean;
  busy: boolean;
  onCreateCriteria: (input: CriteriaInput, sortOrder: number) => Promise<void>;
  onUpdateCriteria: (
    criteriaId: string,
    updates: Partial<CriteriaInput> & { archived?: boolean },
  ) => Promise<void>;
  onClose: () => void;
}

export function CriteriaManagerDialog({
  open,
  criteriaList,
  viewerIsAdmin = true,
  busy,
  onCreateCriteria,
  onUpdateCriteria,
  onClose,
}: CriteriaManagerDialogProps) {
  const newNameRef = useRef<HTMLInputElement>(null);
  const editNameRef = useRef<HTMLInputElement>(null);

  const [newName, setNewName] = useState('');
  const [newEmoji, setNewEmoji] = useState('🚗');
  const [newColor, setNewColor] = useState(CRITERIA_COLOR_OPTIONS[0].hex);
  const [newNameError, setNewNameError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmoji, setEditEmoji] = useState('📌');
  const [editColor, setEditColor] = useState(CRITERIA_COLOR_OPTIONS[0].hex);
  const [editNameError, setEditNameError] = useState<string | null>(null);

  const formHeadingId = useId();
  const newNameId = useId();
  const newNameHintId = useId();
  const newNameErrorId = useId();
  const editNameId = useId();
  const editNameErrorId = useId();

  useEffect(() => {
    if (!open) return;
    setNewName('');
    setNewEmoji('🚗');
    setNewColor(CRITERIA_COLOR_OPTIONS[0].hex);
    setNewNameError(null);
    setEditingId(null);
    setEditNameError(null);
  }, [open]);

  const activeTopics = criteriaList.filter((c) => !c.archived);
  const archivedTopics = criteriaList.filter((c) => c.archived);

  const startEditing = (topic: CriteriaDoc) => {
    setEditingId(topic.id);
    setEditName(topic.name);
    setEditEmoji(topic.emoji || '📌');
    setEditColor(sanitizeHexColor(topic.accentColor));
    setEditNameError(null);
  };

  const handleSaveEdit = async (e: FormEvent, criteriaId: string) => {
    e.preventDefault();
    const err = validateCriteriaName(editName);
    if (err) {
      setEditNameError(err);
      editNameRef.current?.focus();
      return;
    }
    await onUpdateCriteria(criteriaId, {
      name: editName.trim(),
      emoji: editEmoji,
      accentColor: editColor,
    });
    setEditingId(null);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const err = validateCriteriaName(newName);
    if (err) {
      setNewNameError(err);
      newNameRef.current?.focus();
      return;
    }
    const maxSortOrder = criteriaList.reduce((max, item) => Math.max(max, item.sortOrder), 60);
    await onCreateCriteria(
      {
        name: newName.trim(),
        emoji: newEmoji,
        accentColor: newColor,
      },
      maxSortOrder + 10,
    );
    setNewName('');
    setNewNameError(null);
  };

  return (
    <ModalDialog
      open={open}
      title="Manage family topics"
      lightDismiss
      busy={busy}
      onClose={onClose}
    >
      <div className="content-stack topic-manager-body">
        <section aria-label="Active topics">
          <ul className="topic-manage-list">
            {activeTopics.map((topic) => {
              const isEditing = editingId === topic.id;
              const badgeStyle = {
                '--criteria-accent': sanitizeHexColor(topic.accentColor),
              } as CSSProperties;

              return (
                <li key={topic.id} className="topic-manage-item">
                  {isEditing ? (
                    <form
                      className="topic-edit-box"
                      onSubmit={(e) => void handleSaveEdit(e, topic.id)}
                      noValidate
                    >
                      <div className="field">
                        <label htmlFor={editNameId}>Topic name</label>
                        <input
                          ref={editNameRef}
                          id={editNameId}
                          type="text"
                          required
                          maxLength={40}
                          autoFocus
                          value={editName}
                          onChange={(e) => {
                            setEditName(e.target.value);
                            if (editNameError) setEditNameError(null);
                          }}
                          onBlur={() => {
                            const err = validateCriteriaName(editName);
                            if (err) setEditNameError(err);
                          }}
                          aria-invalid={editNameError ? 'true' : 'false'}
                          aria-describedby={editNameError ? editNameErrorId : undefined}
                        />
                        {editNameError && (
                          <div id={editNameErrorId} className="error-msg">
                            <span role="img" aria-label="Error">
                              ❌
                            </span>{' '}
                            <span>{editNameError}</span>
                          </div>
                        )}
                      </div>

                      <fieldset className="preset-fieldset">
                        <legend>Icon</legend>
                        <div className="emoji-picker-grid">
                          {CRITERIA_EMOJI_OPTIONS.map((emoji) => (
                            <label key={emoji} className="emoji-option">
                              <input
                                type="radio"
                                name={`edit-emoji-${topic.id}`}
                                checked={editEmoji === emoji}
                                onChange={() => setEditEmoji(emoji)}
                              />
                              <span className="emoji-face">{emoji}</span>
                            </label>
                          ))}
                        </div>
                      </fieldset>

                      <fieldset className="preset-fieldset">
                        <legend>Color</legend>
                        <div className="color-picker-row">
                          {CRITERIA_COLOR_OPTIONS.map((opt) => (
                            <label key={opt.hex} className="color-swatch-option">
                              <input
                                type="radio"
                                name={`edit-color-${topic.id}`}
                                checked={editColor === opt.hex}
                                onChange={() => setEditColor(opt.hex)}
                              />
                              <span
                                className="color-swatch-dot"
                                style={{ backgroundColor: opt.hex }}
                                title={opt.label}
                                aria-label={opt.label}
                              />
                            </label>
                          ))}
                        </div>
                      </fieldset>

                      <div className="modal-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() => setEditingId(null)}
                        >
                          Cancel
                        </button>
                        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                          Save Topic
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="topic-row-main">
                      <div className="topic-row-labels">
                        <span className="topic-swatch-badge" style={badgeStyle}>
                          <span aria-hidden="true">{topic.emoji}</span>
                          <span>{topic.name}</span>
                        </span>
                        <span className="member-device">
                          {topic.isBuiltIn ? 'Built-in' : 'Custom'}
                        </span>
                      </div>
                      <div className="button-row">
                        {(!topic.isBuiltIn || viewerIsAdmin) ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={busy}
                              onClick={() => startEditing(topic)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              disabled={busy || activeTopics.length <= 1}
                              onClick={() => void onUpdateCriteria(topic.id, { archived: true })}
                            >
                              Archive
                            </button>
                          </>
                        ) : (
                          <span className="member-device">Admin managed</span>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        {archivedTopics.length > 0 && (
          <details className="hub-accordion">
            <summary className="hub-accordion-summary">
              Archived topics ({archivedTopics.length})
            </summary>
            <ul className="topic-manage-list topic-archived-list">
              {archivedTopics.map((topic) => (
                <li key={topic.id} className="topic-manage-item">
                  <div className="topic-row-main">
                    <span>
                      {topic.emoji} {topic.name}
                    </span>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => void onUpdateCriteria(topic.id, { archived: false })}
                    >
                      Restore
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}

        <form
          className="topic-create-box"
          aria-labelledby={formHeadingId}
          onSubmit={(e) => void handleCreateSubmit(e)}
          noValidate
        >
          <h2 id={formHeadingId} className="section-title">
            Add custom topic
          </h2>
          <div className="field">
            <label htmlFor={newNameId}>Topic name</label>
            <span id={newNameHintId} className="hint">
              Examples: Car &amp; Fuel, School, Kitchen, Puja (1–40 characters).
            </span>
            <input
              ref={newNameRef}
              id={newNameId}
              name="topicName"
              type="text"
              required
              maxLength={40}
              placeholder="e.g. Car & Fuel"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (newNameError) setNewNameError(null);
              }}
              onBlur={() => {
                if (newName.length > 0) {
                  setNewNameError(validateCriteriaName(newName));
                }
              }}
              aria-invalid={newNameError ? 'true' : 'false'}
              aria-describedby={
                newNameError ? `${newNameHintId} ${newNameErrorId}` : newNameHintId
              }
            />
            {newNameError && (
              <div id={newNameErrorId} className="error-msg">
                <span role="img" aria-label="Error">
                  ❌
                </span>{' '}
                <span>{newNameError}</span>
              </div>
            )}
          </div>

          <fieldset className="preset-fieldset">
            <legend>Icon</legend>
            <div className="emoji-picker-grid">
              {CRITERIA_EMOJI_OPTIONS.map((emoji) => (
                <label key={emoji} className="emoji-option">
                  <input
                    type="radio"
                    name="new-topic-emoji"
                    checked={newEmoji === emoji}
                    onChange={() => setNewEmoji(emoji)}
                  />
                  <span className="emoji-face">{emoji}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="preset-fieldset">
            <legend>Accent color &amp; preview</legend>
            <div className="color-picker-row">
              {CRITERIA_COLOR_OPTIONS.map((opt) => (
                <label key={opt.hex} className="color-swatch-option">
                  <input
                    type="radio"
                    name="new-topic-color"
                    checked={newColor === opt.hex}
                    onChange={() => setNewColor(opt.hex)}
                  />
                  <span
                    className="color-swatch-dot"
                    style={{ backgroundColor: opt.hex }}
                    title={opt.label}
                    aria-label={opt.label}
                  />
                </label>
              ))}
              <span
                className="topic-swatch-badge"
                style={{ '--criteria-accent': newColor } as CSSProperties}
              >
                <span aria-hidden="true">{newEmoji}</span>
                <span>{newName.trim() || 'Preview'}</span>
              </span>
            </div>
          </fieldset>

          <div className="modal-actions">
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Done
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Add Topic
            </button>
          </div>
        </form>
      </div>
    </ModalDialog>
  );
}
