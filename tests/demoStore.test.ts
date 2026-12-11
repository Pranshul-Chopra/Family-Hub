import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyDemoState,
  createSeededDemoState,
  DEMO_PERSONAS,
  demoClaimStockItem,
  demoCreateCriteria,
  demoCreateFamilyGroup,
  demoCreateRoutineTemplate,
  demoCreateStockItem,
  demoJoinFamilyWithCode,
  demoLeaveFamilyGroup,
  demoLookupInviteCode,
  demoRemoveFamilyMember,
  demoResetInviteLink,
  demoResetRoutineRunCycle,
  demoSetStockItemState,
  demoToggleRoutineRunItem,
  demoUpdateRoutineTemplate,
  demoUpdateStockItemDetails,
  getDemoFamilySnapshot,
  resetDemoState,
} from '../src/lib/demoStore.ts';

test('seeded demo state connects 4 devices with 1 admin and 3 members', () => {
  const seeded = createSeededDemoState(1_000_000);
  const fam = seeded.families.demo_fam_chopra;
  assert.ok(fam);
  assert.equal(Object.keys(fam.members).length, 4);
  assert.equal(fam.members.demo_dad.role, 'admin');
  assert.equal(fam.members.demo_mom.role, 'member');
  assert.equal(seeded.inviteCodes['7K9M2P4X'].active, true);
});

test('demo invite reset invalidates old code and blocks removed member rejoin until new code', () => {
  resetDemoState('seeded');
  const famId = 'demo_fam_chopra';
  const newCode = demoResetInviteLink(famId, 'demo_dad');
  assert.notEqual(newCode, '7K9M2P4X');
  assert.equal(demoLookupInviteCode('7K9M2P4X')?.active, false);
  assert.equal(demoLookupInviteCode(newCode)?.active, true);

  demoRemoveFamilyMember(famId, 'demo_alex');
  const snapshotAfterKick = getDemoFamilySnapshot(famId, 'demo_alex');
  assert.equal(snapshotAfterKick.denied, true);

  const guest = DEMO_PERSONAS[4];
  assert.throws(() => demoJoinFamilyWithCode(guest, '7K9M2P4X'));
  const joinedFam = demoJoinFamilyWithCode(guest, newCode);
  assert.equal(joinedFam, famId);
});

test('demo create and last-member exit cleans up empty family', () => {
  const empty = createEmptyDemoState(1_000_000);
  assert.equal(Object.keys(empty.families).length, 0);

  resetDemoState('empty');
  const creator = DEMO_PERSONAS[0];
  const famId = demoCreateFamilyGroup(creator, 'Test Household');
  const snap = getDemoFamilySnapshot(famId, creator.uid);
  assert.equal(snap.members.length, 1);
  assert.equal(snap.members[0].role, 'admin');

  demoLeaveFamilyGroup(famId, creator.uid);
  const afterLeave = getDemoFamilySnapshot(famId, creator.uid);
  assert.equal(afterLeave.family, null);
});

test('demo criteria and stock items enforce private visibility isolation and state transitions', () => {
  resetDemoState('seeded');
  const famId = 'demo_fam_chopra';

  const dadSnap = getDemoFamilySnapshot(famId, 'demo_dad');
  const momSnap = getDemoFamilySnapshot(famId, 'demo_mom');
  assert.ok(dadSnap.criteria.length >= 6);
  assert.ok(dadSnap.stockItems.some((item) => item.id === 'item_private_dad'));
  assert.equal(
    momSnap.stockItems.some((item) => item.id === 'item_private_dad'),
    false,
  );

  const carId = demoCreateCriteria(famId, 'demo_dad', {
    name: 'Car & Fuel',
    emoji: '🚗',
    accentColor: '#1d4ed8',
  });
  const washerId = demoCreateStockItem(famId, 'demo_dad', {
    name: 'Windshield Fluid',
    criteriaId: carId,
    visibility: 'family',
    participantUids: [],
    stockState: 'requested',
    unitLabel: '1 bottle',
    requestNote: 'Halfords or petrol pump',
    urgency: 'urgent',
    isTrackedStaple: true,
  });

  demoClaimStockItem(famId, 'demo_alex', washerId, true);
  let alexSnap = getDemoFamilySnapshot(famId, 'demo_alex');
  const claimed = alexSnap.stockItems.find((i) => i.id === washerId);
  assert.equal(claimed?.claimedByUid, 'demo_alex');
  assert.equal(claimed?.stockState, 'requested');

  demoSetStockItemState(famId, 'demo_alex', washerId, 'in_stock');
  alexSnap = getDemoFamilySnapshot(famId, 'demo_alex');
  const restocked = alexSnap.stockItems.find((i) => i.id === washerId);
  assert.equal(restocked?.stockState, 'in_stock');
  assert.equal(restocked?.claimedByUid, null);
  assert.equal(restocked?.requestedByUid, null);
  assert.equal(restocked?.lastRestockedByUid, 'demo_alex');
});

test('demo routine templates and deterministic runs isolate private routines and toggle steps', () => {
  resetDemoState('seeded');
  const famId = 'demo_fam_chopra';

  const dadSnap = getDemoFamilySnapshot(famId, 'demo_dad');
  const momSnap = getDemoFamilySnapshot(famId, 'demo_mom');
  assert.ok(dadSnap.routineTemplates.some((t) => t.id === 'tpl_private_dad'));
  assert.equal(
    momSnap.routineTemplates.some((t) => t.id === 'tpl_private_dad'),
    false,
  );

  const tplId = demoCreateRoutineTemplate(famId, 'demo_dad', {
    title: 'Car Weekly Wash',
    criteriaId: 'general',
    visibility: 'family',
    participantUids: [],
    schedule: { frequency: 'on_demand', daysOfWeek: null, dueTimeLocal: null },
    items: [
      { id: 'c1', title: 'Check tire pressure' },
      { id: 'c2', title: 'Top up wiper fluid' },
    ],
    assigneeUids: ['demo_dad'],
    holidayBehavior: { mode: 'skip', backupUid: null },
    isCriticalHealth: false,
  });

  const snapAfterCreate = getDemoFamilySnapshot(famId, 'demo_dad');
  const tpl = snapAfterCreate.routineTemplates.find((t) => t.id === tplId)!;
  assert.ok(tpl);

  demoToggleRoutineRunItem(famId, 'demo_dad', {
    template: tpl,
    cycleKey: 'on_demand',
    effectiveAssigneeUids: ['demo_dad'],
    skippedReason: null,
    itemId: 'c1',
    completed: true,
  });

  let runSnap = getDemoFamilySnapshot(famId, 'demo_dad').routineRuns.find(
    (r) => r.id === `${tplId}_on_demand`,
  );
  assert.deepEqual(runSnap?.completedItemIds, ['c1']);

  demoResetRoutineRunCycle(famId, 'demo_dad', {
    template: tpl,
    cycleKey: 'on_demand',
    effectiveAssigneeUids: ['demo_dad'],
  });

  runSnap = getDemoFamilySnapshot(famId, 'demo_dad').routineRuns.find(
    (r) => r.id === `${tplId}_on_demand`,
  );
  assert.deepEqual(runSnap?.completedItemIds, []);
});

test('demo update preserves creator, clears requestedByUid on low, and prunes removed routine steps', () => {
  resetDemoState('seeded');
  const famId = 'demo_fam_chopra';

  // Non-creator editing a requested item preserves original requester & creator
  const privId = demoCreateStockItem(famId, 'demo_dad', {
    name: 'Shared Meds',
    criteriaId: 'health',
    visibility: 'private',
    participantUids: ['demo_dad', 'demo_mom'],
    stockState: 'requested',
    unitLabel: '1 box',
    requestNote: null,
    urgency: 'normal',
    isTrackedStaple: true,
  });
  const initial = getDemoFamilySnapshot(famId, 'demo_dad').stockItems.find((i) => i.id === privId)!;
  assert.equal(initial.requestedByUid, 'demo_dad');

  demoUpdateStockItemDetails(
    famId,
    'demo_mom',
    privId,
    {
      name: 'Shared Meds 2x',
      criteriaId: 'health',
      visibility: 'private',
      participantUids: ['demo_mom'],
      stockState: 'requested',
      unitLabel: '2 boxes',
      requestNote: null,
      urgency: 'normal',
      isTrackedStaple: true,
    },
    initial,
  );
  const edited = getDemoFamilySnapshot(famId, 'demo_dad').stockItems.find((i) => i.id === privId)!;
  assert.equal(edited.requestedByUid, 'demo_dad');
  assert.ok(edited.participantUids.includes('demo_dad'));
  assert.ok(edited.participantUids.includes('demo_mom'));

  // Moving requested -> low clears requestedByUid
  demoUpdateStockItemDetails(
    famId,
    'demo_mom',
    privId,
    {
      name: 'Shared Meds 2x',
      criteriaId: 'health',
      visibility: 'private',
      participantUids: ['demo_dad', 'demo_mom'],
      stockState: 'low',
      unitLabel: '2 boxes',
      requestNote: null,
      urgency: 'normal',
      isTrackedStaple: true,
    },
    edited,
  );
  const movedLow = getDemoFamilySnapshot(famId, 'demo_mom').stockItems.find((i) => i.id === privId)!;
  assert.equal(movedLow.requestedByUid, null);

  // Removing a checked step from routine template prunes stale IDs on next toggle
  const tplId = demoCreateRoutineTemplate(famId, 'demo_dad', {
    title: 'Steps Test',
    criteriaId: 'general',
    visibility: 'family',
    participantUids: [],
    schedule: { frequency: 'on_demand', daysOfWeek: null, dueTimeLocal: null },
    items: [
      { id: 'old_step', title: 'Old' },
      { id: 'keep_step', title: 'Keep' },
    ],
    assigneeUids: ['demo_dad'],
    holidayBehavior: { mode: 'skip', backupUid: null },
    isCriticalHealth: false,
  });
  let tpl = getDemoFamilySnapshot(famId, 'demo_dad').routineTemplates.find((t) => t.id === tplId)!;
  demoToggleRoutineRunItem(famId, 'demo_dad', {
    template: tpl,
    cycleKey: 'on_demand',
    effectiveAssigneeUids: ['demo_dad'],
    skippedReason: null,
    itemId: 'old_step',
    completed: true,
  });

  demoUpdateRoutineTemplate(
    famId,
    'demo_dad',
    tplId,
    {
      title: 'Steps Test',
      criteriaId: 'general',
      visibility: 'family',
      participantUids: [],
      schedule: { frequency: 'on_demand', daysOfWeek: null, dueTimeLocal: null },
      items: [
        { id: 'keep_step', title: 'Keep' },
        { id: 'new_step', title: 'New' },
      ],
      assigneeUids: ['demo_dad'],
      holidayBehavior: { mode: 'skip', backupUid: null },
      isCriticalHealth: false,
    },
    tpl,
  );
  tpl = getDemoFamilySnapshot(famId, 'demo_dad').routineTemplates.find((t) => t.id === tplId)!;
  demoToggleRoutineRunItem(famId, 'demo_dad', {
    template: tpl,
    cycleKey: 'on_demand',
    effectiveAssigneeUids: ['demo_dad'],
    skippedReason: null,
    itemId: 'new_step',
    completed: true,
  });
  const prunedRun = getDemoFamilySnapshot(famId, 'demo_dad').routineRuns.find(
    (r) => r.id === `${tplId}_on_demand`,
  );
  assert.deepEqual(prunedRun?.completedItemIds, ['new_step']);
});
