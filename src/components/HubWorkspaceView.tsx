import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { ActiveUserProfile, FamilyActions } from '../lib/familyBackend';
import { useLiveClock } from '../hooks/useLiveClock';
import type {
  CriteriaDoc,
  CriteriaInput,
  FamilyDoc,
  FamilyMemberDoc,
  RoutineRunDoc,
  RoutineTemplateDoc,
  RoutineTemplateInput,
  StockItemDoc,
  StockItemInput,
  StockState,
} from '../types/family';
import {
  indexRoutineRuns,
  resolveRoutineRunForDate,
  type ResolvedRoutineView,
} from '../lib/routineHelpers';
import {
  resolveCriteriaDisplay,
  STOCK_STATE_META,
  validateStockItemName,
} from '../lib/stockHelpers';
import { friendlyFirebaseError } from '../lib/validation';
import { CriteriaManagerDialog } from './CriteriaManagerDialog';
import { RoutineTemplateDialog } from './RoutineTemplateDialog';
import { RoutinesView } from './RoutinesView';
import { StockItemDialog } from './StockItemDialog';

export type HubSection = 'stock' | 'routines';
type HubStateFilter = 'needed' | 'requested' | 'all' | 'in_stock';
type HubVisibilityFilter = 'all' | 'family' | 'private';

interface HubWorkspaceViewProps {
  user: ActiveUserProfile;
  actions: FamilyActions;
  family: FamilyDoc & { id: string };
  members: FamilyMemberDoc[];
  criteria: CriteriaDoc[];
  stockItems: StockItemDoc[];
  routineTemplates: RoutineTemplateDoc[];
  routineRuns: RoutineRunDoc[];
  activeSection: HubSection;
  onSelectSection: (section: HubSection) => void;
  selectedCriteriaFilter: string;
  onSelectCriteriaFilter: (criteriaId: string) => void;
  onNotify: (text: string, tone: 'success' | 'error' | 'info') => void;
  onModalStateChange: (open: boolean) => void;
}

export function HubWorkspaceView({
  user,
  actions,
  family,
  members,
  criteria,
  stockItems,
  routineTemplates,
  routineRuns,
  activeSection,
  onSelectSection,
  selectedCriteriaFilter,
  onSelectCriteriaFilter,
  onNotify,
  onModalStateChange,
}: HubWorkspaceViewProps) {
  const quickInputRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [stateFilter, setStateFilter] = useState<HubStateFilter>('needed');
  const [visibilityFilter, setVisibilityFilter] = useState<HubVisibilityFilter>('all');

  const [quickName, setQuickName] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingStepKeys, setPendingStepKeys] = useState<Record<string, boolean>>({});
  const { todayIso } = useLiveClock();
  const viewerIsAdmin = members.find((m) => m.uid === user.uid)?.role === 'admin';

  const [topicsModalOpen, setTopicsModalOpen] = useState(false);
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<StockItemDoc | null>(null);
  const [newItemInitialState, setNewItemInitialState] = useState<StockState>('requested');

  const [routineDialogOpen, setRoutineDialogOpen] = useState(false);
  const [editingRoutine, setEditingRoutine] = useState<RoutineTemplateDoc | null>(null);

  const quickInputId = useId();
  const quickErrorId = useId();
  const searchInputId = useId();

  useEffect(() => {
    onModalStateChange(topicsModalOpen || itemDialogOpen || routineDialogOpen);
  }, [itemDialogOpen, onModalStateChange, routineDialogOpen, topicsModalOpen]);

  const activeTopics = criteria.filter((c) => !c.archived);

  const memberName = (uid: string | null): string | null => {
    if (!uid) return null;
    if (uid === user.uid) return 'You';
    const m = members.find((mem) => mem.uid === uid);
    return m?.displayName ?? 'Family';
  };

  const openAddItem = (initialState: StockState) => {
    setEditingItem(null);
    setNewItemInitialState(initialState);
    setItemDialogOpen(true);
  };

  const handleQuickRequestSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const err = validateStockItemName(quickName);
    if (err) {
      setQuickError(err);
      quickInputRef.current?.focus();
      return;
    }

    const targetCriteria =
      selectedCriteriaFilter !== 'all'
        ? selectedCriteriaFilter
        : activeTopics[0]?.id || 'rations';

    setBusy(true);
    try {
      await actions.createStockItem(family.id, {
        name: quickName.trim(),
        criteriaId: targetCriteria,
        visibility: visibilityFilter === 'private' ? 'private' : 'family',
        participantUids: visibilityFilter === 'private' ? [user.uid] : [],
        stockState: 'requested',
        unitLabel: null,
        requestNote: null,
        urgency: 'normal',
        isTrackedStaple: false,
      });
      setQuickName('');
      setQuickError(null);
      if (stateFilter === 'in_stock') {
        setStateFilter('needed');
      }
      onNotify('Added to requests.', 'success');
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveItem = async (input: StockItemInput, existingId?: string) => {
    setBusy(true);
    try {
      if (existingId) {
        await actions.updateStockItemDetails(family.id, existingId, input, editingItem ?? undefined);
        onNotify(`Updated ${input.name}.`, 'success');
      } else {
        await actions.createStockItem(family.id, input);
        onNotify(`Added ${input.name}.`, 'success');
      }
      setItemDialogOpen(false);
      setEditingItem(null);
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    setBusy(true);
    try {
      await actions.deleteStockItem(family.id, itemId);
      setItemDialogOpen(false);
      setEditingItem(null);
      onNotify('Item removed.', 'info');
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStateFlip = async (item: StockItemDoc, nextState: StockState) => {
    setBusy(true);
    try {
      await actions.setStockItemState(family.id, item.id, nextState);
      if (nextState === 'in_stock') {
        onNotify(`${item.name} marked ${item.isTrackedStaple ? 'restocked' : 'completed'}.`, 'success');
      } else if (nextState === 'requested') {
        onNotify(`${item.name} moved to Requested.`, 'info');
      } else {
        onNotify(`${item.name} marked Running Low.`, 'info');
      }
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleClaim = async (item: StockItemDoc) => {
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

  const handleCreateCriteria = async (input: CriteriaInput, sortOrder: number) => {
    setBusy(true);
    try {
      const id = await actions.createCriteria(family.id, input, sortOrder);
      onSelectCriteriaFilter(id);
      onNotify(`Topic "${input.name}" added.`, 'success');
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateCriteria = async (
    criteriaId: string,
    updates: Partial<CriteriaInput> & { archived?: boolean },
  ) => {
    setBusy(true);
    try {
      await actions.updateCriteria(family.id, criteriaId, updates);
      if (updates.archived && selectedCriteriaFilter === criteriaId) {
        onSelectCriteriaFilter('all');
      }
      onNotify('Topics updated.', 'success');
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const openNewRoutine = () => {
    setEditingRoutine(null);
    setRoutineDialogOpen(true);
  };

  const handleSaveRoutine = async (
    input: RoutineTemplateInput & { archived?: boolean },
    existingTemplateId?: string,
  ) => {
    setBusy(true);
    try {
      if (existingTemplateId) {
        await actions.updateRoutineTemplate(
          family.id,
          existingTemplateId,
          input,
          editingRoutine ?? undefined,
        );
        onNotify(`Updated routine "${input.title}".`, 'success');
      } else {
        await actions.createRoutineTemplate(family.id, input);
        onNotify(`Created routine "${input.title}".`, 'success');
      }
      setRoutineDialogOpen(false);
      setEditingRoutine(null);
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRoutineArchive = async (templateId: string, archived: boolean) => {
    setBusy(true);
    try {
      await actions.setRoutineTemplateArchived(family.id, templateId, archived);
      setRoutineDialogOpen(false);
      setEditingRoutine(null);
      onNotify(archived ? 'Routine archived.' : 'Routine restored.', 'info');
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRoutine = async (templateId: string) => {
    setBusy(true);
    try {
      await actions.deleteRoutineTemplate(family.id, templateId);
      setRoutineDialogOpen(false);
      setEditingRoutine(null);
      onNotify('Routine deleted.', 'info');
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRoutineStep = async (
    view: ResolvedRoutineView,
    itemId: string,
    completed: boolean,
  ) => {
    const stepKey = `${view.template.id}_${itemId}`;
    setPendingStepKeys((prev) => ({ ...prev, [stepKey]: true }));
    try {
      await actions.toggleRoutineRunItem(family.id, {
        template: view.template,
        cycleKey: view.cycleKey,
        existingRun: view.run,
        effectiveAssigneeUids: view.effectiveAssigneeUids,
        skippedReason: view.pausedOnHoliday ? 'holiday' : null,
        itemId,
        completed,
      });
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setPendingStepKeys((prev) => {
        const next = { ...prev };
        delete next[stepKey];
        return next;
      });
    }
  };

  const handleResetOnDemandRoutine = async (view: ResolvedRoutineView) => {
    setBusy(true);
    try {
      await actions.resetRoutineRunCycle(family.id, {
        template: view.template,
        cycleKey: view.cycleKey,
        effectiveAssigneeUids: view.effectiveAssigneeUids,
      });
      onNotify(`Started a fresh round of "${view.template.title}".`, 'info');
    } catch (error) {
      onNotify(friendlyFirebaseError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const runsById = useMemo(() => indexRoutineRuns(routineRuns), [routineRuns]);
  const memberByUid = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);
  const activeRoutinesToday = useMemo(
    () =>
      routineTemplates
        .filter((t) => !t.archived)
        .map((t) => resolveRoutineRunForDate(t, members, runsById, todayIso, memberByUid))
        .filter((v) => v.scheduledToday && !v.pausedOnHoliday),
    [memberByUid, members, routineTemplates, runsById, todayIso],
  );
  const doneRoutinesTodayCount = activeRoutinesToday.filter((v) => v.isComplete).length;

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const baseMatches = stockItems.filter((item) => {
    if (selectedCriteriaFilter !== 'all' && item.criteriaId !== selectedCriteriaFilter) {
      return false;
    }
    if (visibilityFilter !== 'all' && item.visibility !== visibilityFilter) {
      return false;
    }
    if (normalizedSearch) {
      const topicName = resolveCriteriaDisplay(item.criteriaId, criteria).name.toLowerCase();
      const hay = `${item.name} ${item.unitLabel ?? ''} ${item.requestNote ?? ''} ${topicName}`.toLowerCase();
      if (!hay.includes(normalizedSearch)) return false;
    }
    return true;
  });

  const requestedCountTotal = stockItems.filter((i) => i.stockState === 'requested').length;
  const lowCountTotal = stockItems.filter((i) => i.stockState === 'low').length;
  const stockedCountTotal = stockItems.filter((i) => i.stockState === 'in_stock').length;

  const neededMatches = baseMatches.filter(
    (item) => item.stockState === 'requested' || item.stockState === 'low',
  );
  const requestedOnlyMatches = baseMatches.filter((item) => item.stockState === 'requested');
  const stockedMatches = baseMatches.filter((item) => item.stockState === 'in_stock');

  const activeNeededList =
    stateFilter === 'requested'
      ? requestedOnlyMatches
      : stateFilter === 'in_stock'
        ? []
        : neededMatches;

  const showStockedSection =
    stateFilter === 'in_stock' || stateFilter === 'all' || (stateFilter === 'needed' && stockedMatches.length > 0);

  const countNeededForTopic = (topicId: string) =>
    stockItems.filter(
      (i) =>
        i.criteriaId === topicId &&
        (i.stockState === 'requested' || i.stockState === 'low'),
    ).length;

  const renderStockItemCard = (item: StockItemDoc) => {
    const topic = resolveCriteriaDisplay(item.criteriaId, criteria);
    const meta = STOCK_STATE_META[item.stockState];
    const requestedBy = memberName(item.requestedByUid);
    const claimedBy = memberName(item.claimedByUid);
    const restockedBy = memberName(item.lastRestockedByUid);
    const isClaimedByMe = item.claimedByUid === user.uid;

    const topicPillStyle = {
      '--criteria-accent': topic.accentColor,
    } as CSSProperties;

    return (
      <li key={item.id} className={`stock-item-card stock-tone-${item.stockState}`}>
        <div className="stock-item-top">
          <div className="stock-badges-row">
            <span className="topic-tag-pill" style={topicPillStyle}>
              <span className="topic-color-dot" aria-hidden="true" />
              <span aria-hidden="true">{topic.emoji}</span>
              <span>{topic.name}</span>
            </span>
            <span className={`pill ${meta.badgeClass}`}>
              <span aria-hidden="true">{meta.dotEmoji}</span> {meta.label}
            </span>
            {item.stockState !== 'in_stock' && item.urgency === 'urgent' && (
              <span className="pill pill-urgent">⚡ Urgent</span>
            )}
            {item.visibility === 'private' && <span className="pill pill-you">🔒 Private</span>}
          </div>
          {item.unitLabel && <span className="stock-unit-label">{item.unitLabel}</span>}
        </div>

        <div className="stock-item-body">
          <strong className="stock-item-name">{item.name}</strong>
          {item.requestNote && <p className="stock-item-note">{item.requestNote}</p>}
          <p className="stock-item-meta">
            {item.stockState === 'in_stock' ? (
              <>
                {item.isTrackedStaple ? 'Tracked staple' : 'One-off completed'}
                {restockedBy ? ` · Last restocked by ${restockedBy}` : ''}
              </>
            ) : (
              <>
                {requestedBy ? `Requested by ${requestedBy}` : 'Running low'}
                {claimedBy ? ` · Claimed by ${claimedBy}` : ''}
              </>
            )}
          </p>
        </div>

        <div className="stock-item-actions">
          {item.stockState === 'low' && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={busy}
              onClick={() => void handleStateFlip(item, 'requested')}
            >
              Need / Request
            </button>
          )}

          {item.stockState !== 'in_stock' && (
            <>
              <button
                type="button"
                className={isClaimedByMe ? 'btn btn-secondary btn-sm' : 'btn btn-outline btn-sm'}
                disabled={busy}
                onClick={() => void handleToggleClaim(item)}
              >
                {isClaimedByMe
                  ? '✓ Claimed (Release)'
                  : item.claimedByUid
                    ? 'Take Over Claim'
                    : "I'll Get This"}
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => void handleStateFlip(item, 'in_stock')}
              >
                {item.isTrackedStaple ? 'Restocked' : 'Got It'}
              </button>
            </>
          )}

          {item.stockState === 'in_stock' && (
            <>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={busy}
                onClick={() => void handleStateFlip(item, 'low')}
              >
                Running Low
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy}
                onClick={() => void handleStateFlip(item, 'requested')}
              >
                Need / Request
              </button>
            </>
          )}

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={busy}
            onClick={() => {
              setEditingItem(item);
              setItemDialogOpen(true);
            }}
          >
            Edit
          </button>
        </div>
      </li>
    );
  };

  return (
    <div className="page-shell">
      <header className="top-bar">
        <div>
          <p className="eyebrow">
            {activeSection === 'stock'
              ? 'Phase 3 · Stock & Requests'
              : 'Phase 4 · Routine Templates'}
          </p>
          <h1 className="page-title">Family Hub</h1>
        </div>
        <div className="button-row">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setTopicsModalOpen(true)}
          >
            🏷️ Topics
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() =>
              activeSection === 'stock' ? openAddItem('requested') : openNewRoutine()
            }
          >
            {activeSection === 'stock' ? '+ Add Item' : '+ New Routine'}
          </button>
        </div>
      </header>

      <main className="content-stack">
        <div className="hub-mode-bar" role="group" aria-label="Hub sections">
          <button
            type="button"
            className={activeSection === 'stock' ? 'hub-mode-btn hub-mode-btn-active' : 'hub-mode-btn'}
            aria-pressed={activeSection === 'stock'}
            onClick={() => onSelectSection('stock')}
          >
            📦 Stock &amp; Requests ({requestedCountTotal + lowCountTotal})
          </button>
          <button
            type="button"
            className={
              activeSection === 'routines' ? 'hub-mode-btn hub-mode-btn-active' : 'hub-mode-btn'
            }
            aria-pressed={activeSection === 'routines'}
            onClick={() => onSelectSection('routines')}
          >
            🔁 Routines ({doneRoutinesTodayCount}/{activeRoutinesToday.length})
          </button>
        </div>

        {activeSection === 'routines' ? (
          <RoutinesView
            user={user}
            members={members}
            criteria={criteria}
            templates={routineTemplates}
            runs={routineRuns}
            todayIso={todayIso}
            pendingStepKeys={pendingStepKeys}
            selectedCriteriaFilter={selectedCriteriaFilter}
            onSelectCriteriaFilter={onSelectCriteriaFilter}
            busy={busy}
            onCreateNew={openNewRoutine}
            onEditTemplate={(tpl) => {
              setEditingRoutine(tpl);
              setRoutineDialogOpen(true);
            }}
            onToggleStep={handleToggleRoutineStep}
            onResetOnDemand={handleResetOnDemandRoutine}
            onRestoreTemplate={(id) => handleToggleRoutineArchive(id, false)}
          />
        ) : (
          <>
            {/* Quick Request Bar & Summary */}
            <section className="panel-card" aria-labelledby="quick-request-heading">
          <div className="section-header">
            <div>
              <h2 id="quick-request-heading" className="section-title">
                Quick request or track
              </h2>
              <p className="section-subtitle">
                🔴 {requestedCountTotal} requested · 🟡 {lowCountTotal} running low · 🟢{' '}
                {stockedCountTotal} in stock
              </p>
            </div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => openAddItem('in_stock')}
            >
              + Track Staple
            </button>
          </div>

          <form
            className="quick-request-form"
            aria-label="Quick request item"
            onSubmit={(e) => void handleQuickRequestSubmit(e)}
            noValidate
          >
            <div className="quick-request-row">
              <label htmlFor={quickInputId} className="visually-hidden">
                Quick request item name
              </label>
              <input
                ref={quickInputRef}
                id={quickInputId}
                name="quickItemName"
                type="text"
                required
                maxLength={80}
                placeholder={
                  selectedCriteriaFilter !== 'all'
                    ? `Add to ${resolveCriteriaDisplay(selectedCriteriaFilter, criteria).name}…`
                    : 'Quick request (e.g. Curd, Bandages, AAA Batteries)…'
                }
                value={quickName}
                onChange={(e) => {
                  setQuickName(e.target.value);
                  if (quickError) setQuickError(null);
                }}
                aria-invalid={quickError ? 'true' : 'false'}
                aria-describedby={quickError ? quickErrorId : undefined}
              />
              <button type="submit" className="btn btn-primary" disabled={busy}>
                + Request
              </button>
            </div>
            {quickError && (
              <div id={quickErrorId} className="error-msg">
                <span role="img" aria-label="Error">
                  ❌
                </span>{' '}
                <span>{quickError}</span>
              </div>
            )}
          </form>
        </section>

        {/* Search & Criteria Filters */}
        <section className="panel-card" aria-labelledby="hub-filter-heading">
          <h2 id="hub-filter-heading" className="section-title">
            Filter by topic or status
          </h2>
          <search className="hub-search-area">
            <div className="field hub-search-field">
              <label htmlFor={searchInputId} className="visually-hidden">
                Search stock and requests
              </label>
              <input
                id={searchInputId}
                name="stockSearch"
                type="search"
                placeholder="Search items, notes, or sizes…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="quick-chip-row" role="group" aria-label="Filter by item state">
              {(
                [
                  { id: 'needed', label: `Needs Buying (${requestedCountTotal + lowCountTotal})` },
                  { id: 'requested', label: `Requested (${requestedCountTotal})` },
                  { id: 'all', label: `All (${stockItems.length})` },
                  { id: 'in_stock', label: `In Stock (${stockedCountTotal})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={stateFilter === tab.id ? 'chip-btn chip-btn-active' : 'chip-btn'}
                  aria-pressed={stateFilter === tab.id}
                  onClick={() => setStateFilter(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="quick-chip-row" role="group" aria-label="Filter by topic">
              <button
                type="button"
                className={
                  selectedCriteriaFilter === 'all' ? 'chip-btn chip-btn-active' : 'chip-btn'
                }
                aria-pressed={selectedCriteriaFilter === 'all'}
                onClick={() => onSelectCriteriaFilter('all')}
              >
                All Topics
              </button>
              {activeTopics.map((topic) => {
                const count = countNeededForTopic(topic.id);
                const selected = selectedCriteriaFilter === topic.id;
                const chipStyle = {
                  '--criteria-accent': topic.accentColor,
                } as CSSProperties;

                return (
                  <button
                    key={topic.id}
                    type="button"
                    className={
                      selected ? 'chip-btn topic-filter-chip chip-btn-active' : 'chip-btn topic-filter-chip'
                    }
                    style={chipStyle}
                    aria-pressed={selected}
                    onClick={() => onSelectCriteriaFilter(topic.id)}
                  >
                    <span className="topic-color-dot" aria-hidden="true" />
                    <span aria-hidden="true">{topic.emoji}</span>
                    <span>
                      {topic.name}
                      {count > 0 ? ` (${count})` : ''}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="quick-chip-row" role="group" aria-label="Filter by visibility">
              {(
                [
                  { id: 'all', label: 'All Visibility' },
                  { id: 'family', label: '👨‍👩‍👧‍👦 Family Shared' },
                  { id: 'private', label: '🔒 Private Only' },
                ] as const
              ).map((vis) => (
                <button
                  key={vis.id}
                  type="button"
                  className={visibilityFilter === vis.id ? 'chip-btn chip-btn-active' : 'chip-btn'}
                  aria-pressed={visibilityFilter === vis.id}
                  onClick={() => setVisibilityFilter(vis.id)}
                >
                  {vis.label}
                </button>
              ))}
            </div>
          </search>
        </section>

        {/* Active Requests & Low Stock List */}
        {stateFilter !== 'in_stock' && (
          <section aria-labelledby="needed-heading">
            <div className="section-header">
              <h2 id="needed-heading" className="section-title">
                {stateFilter === 'requested'
                  ? `Requested (${activeNeededList.length})`
                  : `Needed & Running Low (${activeNeededList.length})`}
              </h2>
            </div>

            {activeNeededList.length > 0 ? (
              <ul className="stock-list">{activeNeededList.map(renderStockItemCard)}</ul>
            ) : (
              <div className="panel-card empty-stock-card">
                <p className="section-subtitle">
                  {normalizedSearch || selectedCriteriaFilter !== 'all' || visibilityFilter !== 'all'
                    ? 'No requests or low items match these filters.'
                    : 'Nothing is currently requested or running low — you are all stocked up.'}
                </p>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openAddItem('requested')}
                >
                  + Add Request
                </button>
              </div>
            )}
          </section>
        )}

        {/* Collapsible In Stock & Completed Section */}
        {showStockedSection && (
          <section className="panel-card" aria-labelledby="stocked-heading">
            <h2 id="stocked-heading" className="visually-hidden">
              In stock and completed items
            </h2>
            {stateFilter === 'in_stock' ? (
              stockedMatches.length > 0 ? (
                <ul className="stock-list">{stockedMatches.map(renderStockItemCard)}</ul>
              ) : (
                <p className="section-subtitle">No stocked items match these filters yet.</p>
              )
            ) : (
              <details className="hub-accordion" open={activeNeededList.length === 0}>
                <summary className="hub-accordion-summary">
                  In stock &amp; completed ({stockedMatches.length})
                </summary>
                <div className="hub-accordion-body">
                  {stockedMatches.length > 0 ? (
                    <ul className="stock-list">{stockedMatches.map(renderStockItemCard)}</ul>
                  ) : (
                    <p className="section-subtitle">No stocked items in this filter.</p>
                  )}
                </div>
              </details>
            )}
          </section>
        )}

          </>
        )}

        {/* Phase 5 Preview Strip */}
        <section className="panel-card roadmap-card" aria-labelledby="hub-next-heading">
          <h2 id="hub-next-heading" className="section-title">
            Coming in Phase 5 (v0.5.0)
          </h2>
          <p className="section-subtitle">
            Group Chat, Private 1-on-1 DMs isolated by Security Rules, and Family Events with
            RSVPs arrive next.
          </p>
        </section>
      </main>

      <CriteriaManagerDialog
        open={topicsModalOpen}
        criteriaList={criteria}
        viewerIsAdmin={Boolean(viewerIsAdmin)}
        busy={busy}
        onCreateCriteria={handleCreateCriteria}
        onUpdateCriteria={handleUpdateCriteria}
        onClose={() => setTopicsModalOpen(false)}
      />

      <StockItemDialog
        open={itemDialogOpen}
        item={editingItem}
        defaultCriteriaId={selectedCriteriaFilter}
        defaultStockState={newItemInitialState}
        criteriaList={criteria}
        members={members}
        selfUid={user.uid}
        busy={busy}
        onSave={handleSaveItem}
        onDelete={handleDeleteItem}
        onClose={() => {
          setItemDialogOpen(false);
          setEditingItem(null);
        }}
      />

      <RoutineTemplateDialog
        open={routineDialogOpen}
        template={editingRoutine}
        defaultCriteriaId={selectedCriteriaFilter}
        criteriaList={criteria}
        members={members}
        selfUid={user.uid}
        busy={busy}
        onSave={handleSaveRoutine}
        onToggleArchive={handleToggleRoutineArchive}
        onDelete={handleDeleteRoutine}
        onClose={() => {
          setRoutineDialogOpen(false);
          setEditingRoutine(null);
        }}
      />
    </div>
  );
}
