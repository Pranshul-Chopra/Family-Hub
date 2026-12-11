import assert from 'node:assert/strict';
import test from 'node:test';
import type { Timestamp } from 'firebase/firestore';
import type {
  FamilyMemberDoc,
  RoutineRunDoc,
  RoutineTemplateDoc,
} from '../src/types/family.ts';
import {
  computeMemberRoutineProgress,
  formatScheduleLabel,
  getActiveRoutineCycleKeys,
  getCycleKeyForSchedule,
  getIsoWeekKey,
  getRoutineRunDocId,
  indexRoutineRuns,
  isTemplateScheduledForDate,
  mergeRoutineSnapshots,
  resolveRoutineRunForDate,
  sanitizeRoutineItems,
  validateDueTimeLocal,
  validateRoutineItems,
  validateRoutineTitle,
} from '../src/lib/routineHelpers.ts';

function ts(ms: number): Timestamp {
  return { toMillis: () => ms } as unknown as Timestamp;
}

function makeMember(
  uid: string,
  displayName: string,
  holidayActive = false,
): FamilyMemberDoc {
  return {
    uid,
    displayName,
    email: `${uid}@example.com`,
    photoURL: null,
    role: uid === 'u1' ? 'admin' : 'member',
    joinedWithCode: null,
    deviceLabel: 'Web',
    lastSeenAt: ts(1000),
    joinedAt: ts(1000),
    updatedAt: ts(1000),
    holiday: holidayActive
      ? {
          active: true,
          startDate: '2026-12-09',
          endDate: '2026-12-12',
          label: 'Trip',
          updatedAt: ts(1000),
        }
      : null,
  };
}

function makeTemplate(
  overrides: Partial<RoutineTemplateDoc> & { id: string; title: string },
): RoutineTemplateDoc {
  return {
    criteriaId: 'general',
    visibility: 'family',
    participantUids: [],
    schedule: { frequency: 'daily', daysOfWeek: null, dueTimeLocal: '08:30' },
    items: [
      { id: 's1', title: 'Step 1' },
      { id: 's2', title: 'Step 2' },
    ],
    assigneeUids: ['u1'],
    holidayBehavior: { mode: 'skip', backupUid: null },
    isCriticalHealth: false,
    archived: false,
    createdByUid: 'u1',
    createdAt: ts(1000),
    updatedAt: ts(1000),
    ...overrides,
  };
}

test('deterministic cycleKey calculates daily, ISO week, monthly, and on_demand keys', () => {
  // 2026-12-10 is Thursday of ISO week 50
  assert.equal(getIsoWeekKey('2026-12-10'), '2026-W50');
  assert.equal(getIsoWeekKey('2026-01-01'), '2026-W01');
  assert.equal(getCycleKeyForSchedule('daily', '2026-12-10'), '2026-12-10');
  assert.equal(getCycleKeyForSchedule('weekdays', '2026-12-10'), '2026-12-10');
  assert.equal(getCycleKeyForSchedule('weekly', '2026-12-10'), '2026-W50');
  assert.equal(getCycleKeyForSchedule('monthly', '2026-12-10'), '2026-12');
  assert.equal(getCycleKeyForSchedule('on_demand', '2026-12-10'), 'on_demand');
  assert.equal(getRoutineRunDocId('tpl_meds', '2026-12-10'), 'tpl_meds_2026-12-10');
});

test('isTemplateScheduledForDate handles weekdays, weekends, and weekly custom days', () => {
  // 2026-12-10 = Thursday (4), 2026-12-12 = Saturday (6)
  const weekdaysTpl = makeTemplate({
    id: 'w',
    title: 'School prep',
    schedule: { frequency: 'weekdays', daysOfWeek: null, dueTimeLocal: null },
  });
  const weekendTpl = makeTemplate({
    id: 'wknd',
    title: 'Car wash',
    schedule: { frequency: 'weekends', daysOfWeek: null, dueTimeLocal: null },
  });
  const sundayTpl = makeTemplate({
    id: 'sun',
    title: 'Meal plan',
    schedule: { frequency: 'weekly', daysOfWeek: [0], dueTimeLocal: '19:00' },
  });

  assert.equal(isTemplateScheduledForDate(weekdaysTpl, '2026-12-10'), true);
  assert.equal(isTemplateScheduledForDate(weekdaysTpl, '2026-12-12'), false);
  assert.equal(isTemplateScheduledForDate(weekendTpl, '2026-12-10'), false);
  assert.equal(isTemplateScheduledForDate(weekendTpl, '2026-12-12'), true);
  assert.equal(isTemplateScheduledForDate(sundayTpl, '2026-12-12'), false);
  assert.equal(isTemplateScheduledForDate(sundayTpl, '2026-12-13'), true);
  assert.equal(formatScheduleLabel(sundayTpl), 'Weekly (Sun) · 19:00');
});

test('holiday integration auto-skips by default and optionally reassigns to backup member', () => {
  const members = [makeMember('u1', 'Maya', true), makeMember('u2', 'Alex', false)];

  const defaultSkipTpl = makeTemplate({
    id: 'tpl_room',
    title: 'Room tidy',
    assigneeUids: ['u1'],
    holidayBehavior: { mode: 'skip', backupUid: null },
  });
  const skippedView = resolveRoutineRunForDate(defaultSkipTpl, members, [], '2026-12-10');
  assert.equal(skippedView.pausedOnHoliday, true);
  assert.equal(skippedView.holidayState, 'paused');
  assert.deepEqual(skippedView.effectiveAssigneeUids, []);

  const reassignTpl = makeTemplate({
    id: 'tpl_dog',
    title: 'Feed dog',
    assigneeUids: ['u1'],
    holidayBehavior: { mode: 'reassign', backupUid: 'u2' },
  });
  const reassignedView = resolveRoutineRunForDate(reassignTpl, members, [], '2026-12-10');
  assert.equal(reassignedView.pausedOnHoliday, false);
  assert.equal(reassignedView.holidayState, 'reassigned');
  assert.deepEqual(reassignedView.effectiveAssigneeUids, ['u2']);
  assert.equal(reassignedView.backupMember?.uid, 'u2');

  // If backup is also on holiday, safely pauses rather than hanging
  const bothHoliday = [makeMember('u1', 'Maya', true), makeMember('u2', 'Alex', true)];
  const bothPaused = resolveRoutineRunForDate(reassignTpl, bothHoliday, [], '2026-12-10');
  assert.equal(bothPaused.pausedOnHoliday, true);
  assert.deepEqual(bothPaused.effectiveAssigneeUids, []);
});

test('computeMemberRoutineProgress counts active steps and paused holiday counts cleanly', () => {
  const members = [makeMember('u1', 'Maya', true), makeMember('u2', 'Alex', false)];
  const dogTpl = makeTemplate({
    id: 'tpl_dog',
    title: 'Feed dog',
    assigneeUids: ['u1'],
    holidayBehavior: { mode: 'reassign', backupUid: 'u2' },
  });
  const roomTpl = makeTemplate({
    id: 'tpl_room',
    title: 'Room tidy',
    assigneeUids: ['u1'],
    holidayBehavior: { mode: 'skip', backupUid: null },
  });
  const onDemandTpl = makeTemplate({
    id: 'tpl_trip',
    title: 'Packing checklist',
    schedule: { frequency: 'on_demand', daysOfWeek: null, dueTimeLocal: null },
    assigneeUids: ['u2'],
  });

  const runDoc: RoutineRunDoc = {
    id: 'tpl_dog_2026-12-10',
    templateId: 'tpl_dog',
    cycleKey: '2026-12-10',
    visibility: 'family',
    participantUids: [],
    effectiveAssigneeUids: ['u2'],
    completedItemIds: ['s1'],
    itemChecks: { s1: { byUid: 'u2', at: ts(2000) } },
    skippedReason: null,
    updatedAt: ts(2000),
  };

  const alexSummary = computeMemberRoutineProgress(
    'u2',
    [dogTpl, roomTpl, onDemandTpl],
    members,
    [runDoc],
    '2026-12-10',
  );
  assert.equal(alexSummary.activeRoutineCount, 1);
  assert.equal(alexSummary.completedSteps, 1);
  assert.equal(alexSummary.totalSteps, 2);

  const mayaSummary = computeMemberRoutineProgress(
    'u1',
    [dogTpl, roomTpl],
    members,
    [runDoc],
    '2026-12-10',
  );
  assert.equal(mayaSummary.pausedCount, 2);
  assert.equal(mayaSummary.totalSteps, 0);
});

test('routine validators and deduplicating helpers handle invalid inputs', () => {
  assert.ok(validateRoutineTitle(''));
  assert.ok(validateRoutineTitle('a'.repeat(81)));
  assert.equal(validateRoutineTitle('Morning Meds'), null);
  assert.equal(validateDueTimeLocal('08:30'), null);
  assert.ok(validateDueTimeLocal('25:99'));
  assert.ok(validateRoutineItems([{ id: '1', title: '   ' }]));
  assert.equal(sanitizeRoutineItems([{ id: 'a', title: ' Pill ' }, { id: 'a', title: 'Water' }]).length, 2);
  assert.equal(mergeRoutineSnapshots([{ id: 't1' }], [{ id: 't1' }, { id: 't2' }]).length, 2);
});

test('getActiveRoutineCycleKeys and preResolved index map match linear routine resolution', () => {
  const keys = getActiveRoutineCycleKeys('2026-12-10');
  assert.deepEqual(keys, ['2026-12-10', '2026-W50', '2026-12', 'on_demand']);

  const members = [makeMember('u1', 'Maya', false), makeMember('u2', 'Alex', true)];
  const shared = makeTemplate({ id: 't1', title: 'Shared', assigneeUids: ['u1', 'u2'] });
  const runDoc: RoutineRunDoc = {
    id: 't1_2026-12-10',
    templateId: 't1',
    cycleKey: '2026-12-10',
    visibility: 'family',
    participantUids: [],
    effectiveAssigneeUids: ['u1'],
    completedItemIds: ['s1'],
    itemChecks: { s1: { byUid: 'u1', at: ts(2000) } },
    skippedReason: null,
    updatedAt: ts(2000),
  };

  const runsById = indexRoutineRuns([runDoc]);
  const resolved = resolveRoutineRunForDate(shared, members, runsById, '2026-12-10');
  assert.equal(resolved.holidayState, 'partial_holiday');

  const direct = computeMemberRoutineProgress('u1', [shared], members, [runDoc], '2026-12-10');
  const indexed = computeMemberRoutineProgress('u1', [shared], members, runsById, '2026-12-10', [
    resolved,
  ]);
  assert.deepEqual(indexed, direct);
});
