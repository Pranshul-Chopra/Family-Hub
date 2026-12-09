import assert from 'node:assert/strict';
import test from 'node:test';
import type { Timestamp } from 'firebase/firestore';
import type { CriteriaDoc, StockItemDoc } from '../src/types/family.ts';
import {
  getStoreSpotlightItems,
  isValidHexColor,
  mergeStockSnapshots,
  normalizeParticipantUids,
  resolveCriteriaDisplay,
  sanitizeHexColor,
  sortCriteriaList,
  sortStockItemsForHub,
  validateCriteriaName,
  validateStockItemName,
} from '../src/lib/stockHelpers.ts';

function ts(ms: number): Timestamp {
  return { toMillis: () => ms } as unknown as Timestamp;
}

function makeItem(overrides: Partial<StockItemDoc> & { id: string; name: string }): StockItemDoc {
  return {
    criteriaId: 'rations',
    visibility: 'family',
    participantUids: [],
    stockState: 'in_stock',
    unitLabel: null,
    requestNote: null,
    urgency: 'normal',
    isTrackedStaple: true,
    requestedByUid: null,
    claimedByUid: null,
    lastRestockedByUid: null,
    lastRestockedAt: null,
    createdByUid: 'u1',
    createdAt: ts(1000),
    updatedAt: ts(1000),
    ...overrides,
  };
}

test('validateCriteriaName and validateStockItemName enforce bounds', () => {
  assert.ok(validateCriteriaName('   '));
  assert.ok(validateCriteriaName('a'.repeat(41)));
  assert.equal(validateCriteriaName('Car & Fuel'), null);

  assert.ok(validateStockItemName(''));
  assert.ok(validateStockItemName('x'.repeat(81)));
  assert.equal(validateStockItemName('Whole Milk'), null);
});

test('hex color and participant normalization enforce privacy rules', () => {
  assert.equal(isValidHexColor('#0F766E'), true);
  assert.equal(isValidHexColor('red'), false);
  assert.equal(sanitizeHexColor('bad', '#0f766e'), '#0f766e');

  assert.deepEqual(normalizeParticipantUids('family', 'u1', ['u2']), []);
  assert.deepEqual(normalizeParticipantUids('private', 'u1', ['u2', 'u1', '']), ['u1', 'u2']);
});

test('sortStockItemsForHub and getStoreSpotlightItems prioritize requested urgent items over stocked', () => {
  const stocked = makeItem({ id: '1', name: 'Rice', stockState: 'in_stock', updatedAt: ts(9000) });
  const lowNormal = makeItem({ id: '2', name: 'Oats', stockState: 'low', updatedAt: ts(5000) });
  const reqNormal = makeItem({ id: '3', name: 'Apples', stockState: 'requested', updatedAt: ts(4000) });
  const reqUrgent = makeItem({
    id: '4',
    name: 'Milk',
    stockState: 'requested',
    urgency: 'urgent',
    updatedAt: ts(2000),
  });

  const sorted = sortStockItemsForHub([stocked, lowNormal, reqNormal, reqUrgent]);
  assert.deepEqual(
    sorted.map((i) => i.id),
    ['4', '3', '2', '1'],
  );

  const spotlight = getStoreSpotlightItems([stocked, lowNormal, reqUrgent]);
  assert.deepEqual(
    spotlight.map((i) => i.id),
    ['4', '2'],
  );
});

test('mergeStockSnapshots deduplicates overlapping IDs across visibility listeners', () => {
  const famVersion = makeItem({ id: 'item1', name: 'Vitamins', visibility: 'family', updatedAt: ts(100) });
  const privVersion = makeItem({
    id: 'item1',
    name: 'Vitamins',
    visibility: 'private',
    participantUids: ['u1'],
    updatedAt: ts(200),
  });
  const merged = mergeStockSnapshots([famVersion], [privVersion]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].visibility, 'private');
});

test('sortCriteriaList places active topics before archived and resolves fallbacks', () => {
  const archivedTopic: CriteriaDoc = {
    id: 'custom_1',
    name: 'Archived Topic',
    emoji: '📦',
    accentColor: '#334155',
    isBuiltIn: false,
    archived: true,
    sortOrder: 5,
    createdByUid: 'u1',
    createdAt: ts(100),
    updatedAt: ts(100),
  };
  const activeTopic: CriteriaDoc = {
    id: 'rations',
    name: 'Rations',
    emoji: '🧺',
    accentColor: '#0f766e',
    isBuiltIn: true,
    archived: false,
    sortOrder: 10,
    createdByUid: 'u1',
    createdAt: ts(100),
    updatedAt: ts(100),
  };

  const ordered = sortCriteriaList([archivedTopic, activeTopic]);
  assert.deepEqual(
    ordered.map((c) => c.id),
    ['rations', 'custom_1'],
  );
  assert.equal(resolveCriteriaDisplay('health', ordered).name, 'Health');
  assert.equal(resolveCriteriaDisplay('unknown', ordered).name, 'General');
});
