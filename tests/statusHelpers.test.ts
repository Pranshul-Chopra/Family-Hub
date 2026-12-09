import assert from 'node:assert/strict';
import test from 'node:test';
import type { Timestamp } from 'firebase/firestore';
import type { FamilyMemberDoc } from '../src/types/family.ts';
import {
  addDaysToCalendarDate,
  formatHolidayRange,
  isHolidayActiveOnDate,
  isValidCalendarDate,
  resolveEffectiveMemberStatus,
} from '../src/lib/statusHelpers.ts';

function ts(ms: number): Timestamp {
  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: 0,
    toMillis: () => ms,
    toDate: () => new Date(ms),
    isEqual: (o: Timestamp) => o.toMillis() === ms,
    valueOf: () => String(ms),
    toJSON: () => ({ seconds: Math.floor(ms / 1000), nanoseconds: 0 }),
  } as unknown as Timestamp;
}

test('calendar date validation rejects impossible dates and handles leap years', () => {
  assert.equal(isValidCalendarDate('2024-02-29'), true);
  assert.equal(isValidCalendarDate('2026-02-29'), false);
  assert.equal(isValidCalendarDate('2026-13-01'), false);
  assert.equal(addDaysToCalendarDate('2026-12-30', 3), '2027-01-02');
});

test('isHolidayActiveOnDate checks inclusive YYYY-MM-DD bounds', () => {
  const holiday = {
    active: true,
    startDate: '2026-12-10',
    endDate: '2026-12-15',
    label: 'Goa Trip',
    updatedAt: ts(1000),
  };
  assert.equal(isHolidayActiveOnDate(holiday, '2026-12-09'), false);
  assert.equal(isHolidayActiveOnDate(holiday, '2026-12-10'), true);
  assert.equal(isHolidayActiveOnDate(holiday, '2026-12-15'), true);
  assert.equal(isHolidayActiveOnDate(holiday, '2026-12-16'), false);
  assert.equal(formatHolidayRange(holiday), 'Dec 10 – Dec 15');
});

test('resolveEffectiveMemberStatus handles expired status, ETA countdown, and holiday fallback', () => {
  const nowMs = 1_700_000_000_000;
  const member: FamilyMemberDoc = {
    uid: 'u1',
    displayName: 'Alex',
    email: 'alex@example.com',
    photoURL: null,
    role: 'member',
    joinedWithCode: '7K9M2P4X',
    deviceLabel: 'Android · Chrome',
    lastSeenAt: ts(nowMs),
    joinedAt: ts(nowMs - 10_000),
    updatedAt: ts(nowMs),
    currentStatus: {
      availability: 'away',
      emoji: '🚗',
      label: 'On the Way',
      note: 'Heading home',
      etaAt: ts(nowMs + 20 * 60_000),
      expiresAt: ts(nowMs + 60 * 60_000),
      updatedAt: ts(nowMs),
    },
    holiday: {
      active: true,
      startDate: '2026-12-09',
      endDate: '2026-12-12',
      label: 'Camp',
      updatedAt: ts(nowMs),
    },
  };

  const active = resolveEffectiveMemberStatus(member, nowMs, '2026-12-09');
  assert.equal(active.label, 'On the Way');
  assert.equal(active.etaText, 'ETA ~20 min');
  assert.equal(active.onHolidayToday, true);

  // When currentStatus expires, falls back cleanly to active holiday status.
  const expired = resolveEffectiveMemberStatus(member, nowMs + 2 * 3_600_000, '2026-12-09');
  assert.equal(expired.availability, 'holiday');
  assert.equal(expired.label, 'Camp');
});
