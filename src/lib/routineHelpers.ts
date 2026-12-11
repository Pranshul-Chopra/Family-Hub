import type {
  FamilyMemberDoc,
  RoutineFrequency,
  RoutineRunDoc,
  RoutineStepItem,
  RoutineTemplateDoc,
} from '../types/family.ts';
import {
  getTodayCalendarDate,
  isHolidayActiveOnDate,
  parseCalendarDate,
} from './statusHelpers.ts';

export const ROUTINE_FREQUENCY_OPTIONS: Array<{
  value: RoutineFrequency;
  label: string;
  hint: string;
}> = [
  { value: 'daily', label: 'Daily', hint: 'Refreshes fresh every calendar day' },
  { value: 'weekdays', label: 'Weekdays', hint: 'Monday through Friday' },
  { value: 'weekends', label: 'Weekends', hint: 'Saturday & Sunday' },
  { value: 'weekly', label: 'Weekly', hint: 'Refreshes once each ISO week' },
  { value: 'monthly', label: 'Monthly', hint: 'Refreshes once each month' },
  { value: 'on_demand', label: 'On Demand', hint: 'Reusable checklist you can reset anytime' },
];

export const WEEKDAY_LABELS: Array<{ day: number; short: string }> = [
  { day: 1, short: 'Mon' },
  { day: 2, short: 'Tue' },
  { day: 3, short: 'Wed' },
  { day: 4, short: 'Thu' },
  { day: 5, short: 'Fri' },
  { day: 6, short: 'Sat' },
  { day: 0, short: 'Sun' },
];

const TIME_24H_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validateRoutineTitle(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Enter a routine title (for example, Morning Medicine).';
  if (trimmed.length > 80) return 'Routine title must be 80 characters or fewer.';
  return null;
}

export function validateDueTimeLocal(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  return TIME_24H_RE.test(raw.trim()) ? null : 'Enter a valid time in HH:MM format.';
}

export function normalizeDueTimeLocal(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim() || '';
  return TIME_24H_RE.test(trimmed) ? trimmed : null;
}

export function sanitizeRoutineItems(rawItems: RoutineStepItem[]): RoutineStepItem[] {
  const cleaned: RoutineStepItem[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < rawItems.length; i += 1) {
    const title = rawItems[i].title.trim().slice(0, 80);
    if (!title) continue;
    let id = rawItems[i].id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    if (!id || seenIds.has(id)) {
      id = `step_${cleaned.length + 1}_${i + 1}`;
    }
    seenIds.add(id);
    cleaned.push({ id, title });
    if (cleaned.length >= 25) break;
  }
  return cleaned;
}

export function validateRoutineItems(rawItems: RoutineStepItem[]): string | null {
  const cleaned = sanitizeRoutineItems(rawItems);
  if (cleaned.length === 0) return 'Add at least one checklist step (up to 25).';
  return null;
}

export function getDayOfWeekFromCalendarDate(dateIso: string): number {
  const parsed = parseCalendarDate(dateIso);
  if (!parsed) return new Date().getDay();
  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
}

export function getIsoWeekKey(dateIso: string): string {
  const parsed = parseCalendarDate(dateIso);
  if (!parsed) return '1970-W01';
  const dateUtc = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
  const dayNum = dateUtc.getUTCDay() || 7;
  dateUtc.setUTCDate(dateUtc.getUTCDate() + 4 - dayNum);
  const isoYear = dateUtc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const weekNo = Math.ceil(((dateUtc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${isoYear}-W${String(weekNo).padStart(2, '0')}`;
}

export function getCycleKeyForSchedule(frequency: RoutineFrequency, dateIso: string): string {
  if (frequency === 'weekly') return getIsoWeekKey(dateIso);
  if (frequency === 'monthly') return dateIso.slice(0, 7);
  if (frequency === 'on_demand') return 'on_demand';
  return dateIso;
}

export function getRoutineRunDocId(templateId: string, cycleKey: string): string {
  return `${templateId}_${cycleKey}`;
}

export function getActiveRoutineCycleKeys(dateIso = getTodayCalendarDate()): string[] {
  return Array.from(new Set([dateIso, getIsoWeekKey(dateIso), dateIso.slice(0, 7), 'on_demand']));
}

export function indexRoutineRuns(runs: RoutineRunDoc[]): Map<string, RoutineRunDoc> {
  const map = new Map<string, RoutineRunDoc>();
  for (const run of runs) {
    map.set(run.id, run);
  }
  return map;
}

export function isTemplateScheduledForDate(
  template: RoutineTemplateDoc,
  dateIso: string,
): boolean {
  if (template.archived) return false;
  const freq = template.schedule.frequency;
  if (freq === 'daily' || freq === 'monthly' || freq === 'on_demand') return true;
  const dow = getDayOfWeekFromCalendarDate(dateIso);
  if (freq === 'weekdays') return dow >= 1 && dow <= 5;
  if (freq === 'weekends') return dow === 0 || dow === 6;
  if (freq === 'weekly') {
    const days = template.schedule.daysOfWeek;
    if (days && days.length > 0) {
      return days.includes(dow);
    }
    return true;
  }
  return true;
}

export type RoutineHolidayState = 'none' | 'paused' | 'reassigned' | 'partial_holiday';

export interface ResolvedRoutineView {
  template: RoutineTemplateDoc;
  run: RoutineRunDoc | null;
  cycleKey: string;
  runDocId: string;
  scheduledToday: boolean;
  holidayState: RoutineHolidayState;
  pausedOnHoliday: boolean;
  onHolidayAssignees: FamilyMemberDoc[];
  effectiveAssigneeUids: string[];
  backupMember: FamilyMemberDoc | null;
  completedItemIds: string[];
  completedCount: number;
  totalCount: number;
  isComplete: boolean;
}

export function resolveRoutineRunForDate(
  template: RoutineTemplateDoc,
  members: FamilyMemberDoc[],
  runs: RoutineRunDoc[] | ReadonlyMap<string, RoutineRunDoc>,
  dateIso = getTodayCalendarDate(),
  memberByUidMap?: ReadonlyMap<string, FamilyMemberDoc>,
): ResolvedRoutineView {
  const cycleKey = getCycleKeyForSchedule(template.schedule.frequency, dateIso);
  const runDocId = getRoutineRunDocId(template.id, cycleKey);
  const run = Array.isArray(runs)
    ? (runs.find((r) => r.id === runDocId) ?? null)
    : (runs.get(runDocId) ?? null);
  const scheduledToday = isTemplateScheduledForDate(template, dateIso);

  const memberByUid = memberByUidMap ?? new Map(members.map((m) => [m.uid, m]));
  const activeAssignees = template.assigneeUids.filter((uid) => memberByUid.has(uid));

  const onHolidayAssignees: FamilyMemberDoc[] = [];
  const homeAssigneeUids: string[] = [];

  for (const uid of activeAssignees) {
    const member = memberByUid.get(uid)!;
    if (isHolidayActiveOnDate(member.holiday, dateIso)) {
      onHolidayAssignees.push(member);
    } else {
      homeAssigneeUids.push(uid);
    }
  }

  let holidayState: RoutineHolidayState = 'none';
  let pausedOnHoliday = false;
  let effectiveAssigneeUids: string[] = [...homeAssigneeUids];
  let backupMember: FamilyMemberDoc | null = null;

  if (onHolidayAssignees.length > 0) {
    const wantReassign =
      template.holidayBehavior.mode === 'reassign' && Boolean(template.holidayBehavior.backupUid);
    const candidateBackup = template.holidayBehavior.backupUid
      ? memberByUid.get(template.holidayBehavior.backupUid) ?? null
      : null;
    const backupAvailable =
      Boolean(candidateBackup) && !isHolidayActiveOnDate(candidateBackup!.holiday, dateIso);

    if (homeAssigneeUids.length === 0) {
      if (wantReassign && backupAvailable && candidateBackup) {
        holidayState = 'reassigned';
        effectiveAssigneeUids = [candidateBackup.uid];
        backupMember = candidateBackup;
      } else {
        holidayState = 'paused';
        pausedOnHoliday = true;
        effectiveAssigneeUids = [];
      }
    } else if (wantReassign && backupAvailable && candidateBackup) {
      holidayState = 'reassigned';
      backupMember = candidateBackup;
      if (!effectiveAssigneeUids.includes(candidateBackup.uid)) {
        effectiveAssigneeUids.push(candidateBackup.uid);
      }
    } else {
      holidayState = 'partial_holiday';
    }
  }

  const validStepIds = new Set(template.items.map((item) => item.id));
  const completedItemIds = (run?.completedItemIds ?? []).filter((id) => validStepIds.has(id));
  const totalCount = template.items.length;
  const completedCount = completedItemIds.length;

  return {
    template,
    run,
    cycleKey,
    runDocId,
    scheduledToday,
    holidayState,
    pausedOnHoliday,
    onHolidayAssignees,
    effectiveAssigneeUids,
    backupMember,
    completedItemIds,
    completedCount,
    totalCount,
    isComplete: totalCount > 0 && completedCount >= totalCount,
  };
}

export interface MemberRoutineSummary {
  completedSteps: number;
  totalSteps: number;
  activeRoutineCount: number;
  completedRoutineCount: number;
  pausedCount: number;
}

export function computeMemberRoutineProgress(
  memberUid: string,
  templates: RoutineTemplateDoc[],
  members: FamilyMemberDoc[],
  runs: RoutineRunDoc[] | ReadonlyMap<string, RoutineRunDoc>,
  dateIso = getTodayCalendarDate(),
  preResolved?: ResolvedRoutineView[],
): MemberRoutineSummary {
  let completedSteps = 0;
  let totalSteps = 0;
  let activeRoutineCount = 0;
  let completedRoutineCount = 0;
  let pausedCount = 0;

  if (preResolved) {
    for (const resolved of preResolved) {
      const tpl = resolved.template;
      if (tpl.archived || tpl.schedule.frequency === 'on_demand' || !resolved.scheduledToday) {
        continue;
      }

      const assignedOriginally = tpl.assigneeUids.includes(memberUid);
      const assignedToday = resolved.effectiveAssigneeUids.includes(memberUid);
      const onHoliday = resolved.onHolidayAssignees.some((m) => m.uid === memberUid);

      if (onHoliday && (resolved.pausedOnHoliday || assignedOriginally)) {
        pausedCount += 1;
        continue;
      }

      if (assignedToday) {
        activeRoutineCount += 1;
        totalSteps += resolved.totalCount;
        completedSteps += resolved.completedCount;
        if (resolved.isComplete) completedRoutineCount += 1;
      }
    }
    return {
      completedSteps,
      totalSteps,
      activeRoutineCount,
      completedRoutineCount,
      pausedCount,
    };
  }

  const runMap = Array.isArray(runs) ? indexRoutineRuns(runs) : runs;
  const memberByUid = new Map(members.map((m) => [m.uid, m]));

  for (const tpl of templates) {
    if (tpl.archived || tpl.schedule.frequency === 'on_demand') continue;
    const resolved = resolveRoutineRunForDate(tpl, members, runMap, dateIso, memberByUid);
    if (!resolved.scheduledToday) continue;

    const assignedOriginally = tpl.assigneeUids.includes(memberUid);
    const assignedToday = resolved.effectiveAssigneeUids.includes(memberUid);
    const onHoliday = resolved.onHolidayAssignees.some((m) => m.uid === memberUid);

    if (onHoliday && (resolved.pausedOnHoliday || assignedOriginally)) {
      pausedCount += 1;
      continue;
    }

    if (assignedToday) {
      activeRoutineCount += 1;
      totalSteps += resolved.totalCount;
      completedSteps += resolved.completedCount;
      if (resolved.isComplete) completedRoutineCount += 1;
    }
  }

  return {
    completedSteps,
    totalSteps,
    activeRoutineCount,
    completedRoutineCount,
    pausedCount,
  };
}

export function formatScheduleLabel(template: RoutineTemplateDoc): string {
  const { frequency, daysOfWeek, dueTimeLocal } = template.schedule;
  const opt = ROUTINE_FREQUENCY_OPTIONS.find((o) => o.value === frequency);
  let label = opt?.label ?? 'Daily';

  if (frequency === 'weekly' && daysOfWeek && daysOfWeek.length > 0) {
    const names = daysOfWeek
      .map((d) => WEEKDAY_LABELS.find((w) => w.day === d)?.short)
      .filter(Boolean);
    if (names.length > 0) {
      label = `Weekly (${names.join(', ')})`;
    }
  }

  if (dueTimeLocal) {
    return `${label} · ${dueTimeLocal}`;
  }
  return label;
}

export function mergeRoutineSnapshots<T extends { id: string }>(
  familyDocs: T[],
  privateDocs: T[],
): T[] {
  const map = new Map<string, T>();
  for (const item of familyDocs) map.set(item.id, item);
  for (const item of privateDocs) map.set(item.id, item);
  return Array.from(map.values());
}

export function sortRoutineTemplates(list: RoutineTemplateDoc[]): RoutineTemplateDoc[] {
  return [...list].sort((a, b) => {
    if (a.archived !== b.archived) return a.archived ? 1 : -1;
    if (a.isCriticalHealth !== b.isCriticalHealth) return a.isCriticalHealth ? -1 : 1;
    const aDue = a.schedule.dueTimeLocal ?? '99:99';
    const bDue = b.schedule.dueTimeLocal ?? '99:99';
    if (aDue !== bDue) return aDue.localeCompare(bDue);
    return a.title.localeCompare(b.title);
  });
}
