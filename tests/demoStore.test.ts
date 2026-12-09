import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createEmptyDemoState,
  createSeededDemoState,
  DEMO_PERSONAS,
  demoCreateFamilyGroup,
  demoJoinFamilyWithCode,
  demoLeaveFamilyGroup,
  demoLookupInviteCode,
  demoRemoveFamilyMember,
  demoResetInviteLink,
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
