import { useId, useMemo, useState, type CSSProperties } from 'react';
import type { ActiveUserProfile } from '../lib/familyBackend';
import type {
  CriteriaDoc,
  FamilyMemberDoc,
  RoutineRunDoc,
  RoutineTemplateDoc,
} from '../types/family';
import {
  formatScheduleLabel,
  indexRoutineRuns,
  resolveRoutineRunForDate,
  type ResolvedRoutineView,
} from '../lib/routineHelpers';
import { formatHolidayRange, getTodayCalendarDate } from '../lib/statusHelpers';
import { resolveCriteriaDisplay } from '../lib/stockHelpers';

type RoutineFilterMode = 'today' | 'mine' | 'all' | 'paused';

interface RoutinesViewProps {
  user: ActiveUserProfile;
  members: FamilyMemberDoc[];
  criteria: CriteriaDoc[];
  templates: RoutineTemplateDoc[];
  runs: RoutineRunDoc[];
  todayIso?: string;
  pendingStepKeys?: Record<string, boolean>;
  selectedCriteriaFilter: string;
  onSelectCriteriaFilter: (criteriaId: string) => void;
  busy: boolean;
  onCreateNew: () => void;
  onEditTemplate: (template: RoutineTemplateDoc) => void;
  onToggleStep: (view: ResolvedRoutineView, itemId: string, completed: boolean) => Promise<void>;
  onResetOnDemand: (view: ResolvedRoutineView) => Promise<void>;
  onRestoreTemplate: (templateId: string) => Promise<void>;
}

export function RoutinesView({
  user,
  members,
  criteria,
  templates,
  runs,
  todayIso: todayIsoProp,
  pendingStepKeys = {},
  selectedCriteriaFilter,
  onSelectCriteriaFilter,
  busy,
  onCreateNew,
  onEditTemplate,
  onToggleStep,
  onResetOnDemand,
  onRestoreTemplate,
}: RoutinesViewProps) {
  const [filterMode, setFilterMode] = useState<RoutineFilterMode>('today');
  const todayIso = todayIsoProp ?? getTodayCalendarDate();
  const baseHeadingId = useId();

  const activeTemplates = useMemo(() => templates.filter((t) => !t.archived), [templates]);
  const archivedTemplates = useMemo(() => templates.filter((t) => t.archived), [templates]);
  const runsById = useMemo(() => indexRoutineRuns(runs), [runs]);
  const memberByUid = useMemo(() => new Map(members.map((m) => [m.uid, m])), [members]);

  const resolvedAll = useMemo(
    () =>
      activeTemplates.map((tpl) =>
        resolveRoutineRunForDate(tpl, members, runsById, todayIso, memberByUid),
      ),
    [activeTemplates, memberByUid, members, runsById, todayIso],
  );

  const activeTopics = criteria.filter((c) => !c.archived);

  const scheduledTodayCount = resolvedAll.filter(
    (v) => v.scheduledToday && !v.pausedOnHoliday,
  ).length;
  const completedTodayCount = resolvedAll.filter(
    (v) => v.scheduledToday && !v.pausedOnHoliday && v.isComplete,
  ).length;
  const pausedCount = resolvedAll.filter((v) => v.scheduledToday && v.pausedOnHoliday).length;
  const mineCount = resolvedAll.filter(
    (v) =>
      v.scheduledToday &&
      !v.pausedOnHoliday &&
      (v.effectiveAssigneeUids.length === 0 || v.effectiveAssigneeUids.includes(user.uid)),
  ).length;

  const memberName = (uid: string): string => {
    if (uid === user.uid) return 'You';
    return members.find((m) => m.uid === uid)?.displayName ?? 'Family';
  };

  const filteredRoutines = resolvedAll.filter((view) => {
    if (selectedCriteriaFilter !== 'all' && view.template.criteriaId !== selectedCriteriaFilter) {
      return false;
    }
    if (filterMode === 'today') return view.scheduledToday;
    if (filterMode === 'paused') return view.pausedOnHoliday;
    if (filterMode === 'mine') {
      return (
        view.scheduledToday &&
        !view.pausedOnHoliday &&
        (view.effectiveAssigneeUids.length === 0 || view.effectiveAssigneeUids.includes(user.uid))
      );
    }
    return true;
  });

  return (
    <>
      <section className="panel-card" aria-labelledby={baseHeadingId}>
        <div className="section-header">
          <div>
            <h2 id={baseHeadingId} className="section-title">
              Daily &amp; weekly routines
            </h2>
            <p className="section-subtitle">
              {completedTodayCount}/{scheduledTodayCount} due cycles done today · {pausedCount}{' '}
              paused on Holiday
            </p>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onCreateNew}>
            + New Routine
          </button>
        </div>

        <div className="quick-chip-row routine-filter-stack" role="group" aria-label="Filter routines">
          {(
            [
              { id: 'today', label: `Today (${resolvedAll.filter((v) => v.scheduledToday).length})` },
              { id: 'mine', label: `Mine (${mineCount})` },
              { id: 'paused', label: `Holiday Paused (${pausedCount})` },
              { id: 'all', label: `All Templates (${activeTemplates.length})` },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              className={filterMode === opt.id ? 'chip-btn chip-btn-active' : 'chip-btn'}
              aria-pressed={filterMode === opt.id}
              onClick={() => setFilterMode(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="quick-chip-row" role="group" aria-label="Filter routines by topic">
          <button
            type="button"
            className={selectedCriteriaFilter === 'all' ? 'chip-btn chip-btn-active' : 'chip-btn'}
            aria-pressed={selectedCriteriaFilter === 'all'}
            onClick={() => onSelectCriteriaFilter('all')}
          >
            All Topics
          </button>
          {activeTopics.map((topic) => {
            const count = resolvedAll.filter(
              (v) => v.template.criteriaId === topic.id && v.scheduledToday,
            ).length;
            const selected = selectedCriteriaFilter === topic.id;
            return (
              <button
                key={topic.id}
                type="button"
                className={
                  selected ? 'chip-btn topic-filter-chip chip-btn-active' : 'chip-btn topic-filter-chip'
                }
                style={{ '--criteria-accent': topic.accentColor } as CSSProperties}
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
      </section>

      {filteredRoutines.length > 0 ? (
        <ul className="routine-list">
          {filteredRoutines.map((view) => {
            const { template } = view;
            const topic = resolveCriteriaDisplay(template.criteriaId, criteria);
            const scheduleLabel = formatScheduleLabel(template);
            const assigneeNames =
              view.effectiveAssigneeUids.length > 0
                ? view.effectiveAssigneeUids.map(memberName).join(', ')
                : template.assigneeUids.length === 0
                  ? 'Anyone in family'
                  : 'Paused for Holiday';

            return (
              <li
                key={template.id}
                className={`routine-card ${view.pausedOnHoliday ? 'routine-card-paused' : view.isComplete ? 'routine-card-done' : ''}`}
              >
                <div className="stock-item-top">
                  <div className="stock-badges-row">
                    <span
                      className="topic-tag-pill"
                      style={{ '--criteria-accent': topic.accentColor } as CSSProperties}
                    >
                      <span className="topic-color-dot" aria-hidden="true" />
                      <span aria-hidden="true">{topic.emoji}</span>
                      <span>{topic.name}</span>
                    </span>
                    <span className="pill">{scheduleLabel}</span>
                    {template.isCriticalHealth && (
                      <span className="pill pill-urgent">🩺 Health Priority</span>
                    )}
                    {template.visibility === 'private' && (
                      <span className="pill pill-you">🔒 Private</span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => onEditTemplate(template)}
                  >
                    Edit
                  </button>
                </div>

                <div className="routine-header-block">
                  <h3 className="routine-card-title">{template.title}</h3>
                  <p className="stock-item-meta">
                    Cycle: <code>{view.cycleKey}</code> · Assigned: {assigneeNames}
                  </p>
                </div>

                {view.holidayState === 'paused' && (
                  <div className="holiday-strip" role="status">
                    <span aria-hidden="true">🏖️</span>
                    <span>
                      Paused on Holiday (
                      {view.onHolidayAssignees
                        .map((m) =>
                          m.holiday ? `${memberName(m.uid)} ${formatHolidayRange(m.holiday)}` : memberName(m.uid),
                        )
                        .join(', ')}
                      ) · Auto-reassign off by default
                    </span>
                  </div>
                )}

                {view.holidayState === 'reassigned' && view.backupMember && (
                  <div className="holiday-strip routine-reassign-strip" role="status">
                    <span aria-hidden="true">🏖️</span>
                    <span>
                      Holiday cover: {memberName(view.backupMember.uid)} covering for{' '}
                      {view.onHolidayAssignees.map((m) => memberName(m.uid)).join(', ')}
                    </span>
                  </div>
                )}

                {view.holidayState === 'partial_holiday' && (
                  <div className="holiday-strip routine-reassign-strip" role="status">
                    <span aria-hidden="true">🏖️</span>
                    <span>
                      {view.onHolidayAssignees.map((m) => memberName(m.uid)).join(', ')} on
                      Holiday today · Continuing with {assigneeNames}
                    </span>
                  </div>
                )}

                {!view.pausedOnHoliday && (
                  <>
                    <div className="routine-progress-row">
                      <progress
                        className="routine-progress-bar"
                        value={view.completedCount}
                        max={Math.max(1, view.totalCount)}
                        aria-label={`${template.title} progress: ${view.completedCount} of ${view.totalCount} steps complete`}
                      />
                      <span className="routine-progress-label" role="status">
                        {view.isComplete
                          ? `✓ All ${view.totalCount} done`
                          : `${view.completedCount}/${view.totalCount} done`}
                      </span>
                    </div>

                    <ul className="routine-step-list">
                      {template.items.map((step) => {
                        const checked = view.completedItemIds.includes(step.id);
                        const checkMeta = view.run?.itemChecks?.[step.id];
                        const stepBusy = Boolean(pendingStepKeys[`${template.id}_${step.id}`]);
                        return (
                          <li key={step.id} className="routine-step-item">
                            <label className="routine-step-label">
                              <input
                                type="checkbox"
                                className="routine-checkbox"
                                checked={checked}
                                disabled={stepBusy}
                                onChange={(e) =>
                                  void onToggleStep(view, step.id, e.target.checked)
                                }
                              />
                              <span
                                className={
                                  checked ? 'routine-step-text routine-step-done' : 'routine-step-text'
                                }
                              >
                                {step.title}
                              </span>
                            </label>
                            {checked && checkMeta?.byUid && (
                              <span className="routine-step-by">
                                ✓ {memberName(checkMeta.byUid)}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>

                    {template.schedule.frequency === 'on_demand' && view.completedCount > 0 && (
                      <div className="stock-item-actions">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={busy}
                          onClick={() => void onResetOnDemand(view)}
                        >
                          Start Fresh Round
                        </button>
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="panel-card empty-stock-card">
          <p className="section-subtitle">
            {filterMode === 'paused'
              ? 'No routines are paused for Holiday right now.'
              : 'No routines match this filter yet. Create one once to repeat automatically every day or week.'}
          </p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onCreateNew}>
            + New Routine
          </button>
        </div>
      )}

      {archivedTemplates.length > 0 && (
        <section className="panel-card" aria-labelledby="archived-routines-heading">
          <h2 id="archived-routines-heading" className="visually-hidden">
            Archived routines
          </h2>
          <details className="hub-accordion">
            <summary className="hub-accordion-summary">
              Archived routines ({archivedTemplates.length})
            </summary>
            <div className="hub-accordion-body">
              <ul className="topic-manage-list">
                {archivedTemplates.map((tpl) => (
                  <li key={tpl.id} className="topic-manage-item">
                    <div className="topic-row-main">
                      <span>{tpl.title}</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={busy}
                        onClick={() => void onRestoreTemplate(tpl.id)}
                      >
                        Restore
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </details>
        </section>
      )}
    </>
  );
}
