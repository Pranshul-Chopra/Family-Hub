import type {
  CriteriaDoc,
  ItemVisibility,
  StockItemDoc,
  StockState,
} from '../types/family.ts';

export interface BuiltInCriteriaDef {
  id: string;
  name: string;
  emoji: string;
  accentColor: string;
  sortOrder: number;
}

export const BUILT_IN_CRITERIA_DEFS: BuiltInCriteriaDef[] = [
  { id: 'rations', name: 'Rations', emoji: '🧺', accentColor: '#0f766e', sortOrder: 10 },
  { id: 'health', name: 'Health', emoji: '🩺', accentColor: '#be123c', sortOrder: 20 },
  { id: 'business', name: 'Business', emoji: '💼', accentColor: '#1d4ed8', sortOrder: 30 },
  { id: 'events', name: 'Events', emoji: '🎉', accentColor: '#7c3aed', sortOrder: 40 },
  { id: 'holiday', name: 'Holiday', emoji: '🏖️', accentColor: '#0369a1', sortOrder: 50 },
  { id: 'general', name: 'General', emoji: '📌', accentColor: '#b45309', sortOrder: 60 },
];

export const CRITERIA_EMOJI_OPTIONS = [
  '🧺',
  '🩺',
  '💼',
  '🎉',
  '🏖️',
  '📌',
  '🚗',
  '🐾',
  '📚',
  '🛠️',
  '🌱',
  '🎁',
];

export const CRITERIA_COLOR_OPTIONS = [
  { hex: '#0f766e', label: 'Teal' },
  { hex: '#0369a1', label: 'Sky' },
  { hex: '#1d4ed8', label: 'Cobalt' },
  { hex: '#7c3aed', label: 'Violet' },
  { hex: '#be123c', label: 'Crimson' },
  { hex: '#b45309', label: 'Amber' },
  { hex: '#15803d', label: 'Forest' },
  { hex: '#334155', label: 'Slate' },
];

export const STOCK_STATE_META: Record<
  StockState,
  { label: string; shortLabel: string; dotEmoji: string; badgeClass: string; order: number }
> = {
  requested: {
    label: 'Requested',
    shortLabel: 'Need',
    dotEmoji: '🔴',
    badgeClass: 'stock-pill-requested',
    order: 0,
  },
  low: {
    label: 'Running Low',
    shortLabel: 'Low',
    dotEmoji: '🟡',
    badgeClass: 'stock-pill-low',
    order: 1,
  },
  in_stock: {
    label: 'In Stock',
    shortLabel: 'Stocked',
    dotEmoji: '🟢',
    badgeClass: 'stock-pill-stocked',
    order: 2,
  },
};

export function isValidHexColor(raw: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(raw.trim());
}

export function sanitizeHexColor(raw: string, fallback = '#0f766e'): string {
  const trimmed = raw.trim().toLowerCase();
  return isValidHexColor(trimmed) ? trimmed : fallback;
}

export function validateCriteriaName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Enter a topic name (for example, Car & Fuel or Pets).';
  if (trimmed.length > 40) return 'Topic name must be 40 characters or fewer.';
  return null;
}

export function validateStockItemName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return 'Enter an item name (for example, Whole Milk or Paracetamol).';
  if (trimmed.length > 80) return 'Item name must be 80 characters or fewer.';
  return null;
}

export function normalizeParticipantUids(
  visibility: ItemVisibility,
  ownerUid: string,
  rawParticipants: string[] = [],
): string[] {
  if (visibility === 'family') return [];
  const unique = new Set<string>();
  if (ownerUid) unique.add(ownerUid);
  for (const uid of rawParticipants) {
    if (uid && typeof uid === 'string') {
      unique.add(uid);
      if (unique.size >= 20) break;
    }
  }
  return Array.from(unique);
}

export function sortCriteriaList(items: CriteriaDoc[]): CriteriaDoc[] {
  return [...items].sort((a, b) => {
    if (a.archived !== b.archived) return a.archived ? 1 : -1;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.name.localeCompare(b.name);
  });
}

function getTimestampMillis(ts: { toMillis?: () => number } | null | undefined): number {
  return typeof ts?.toMillis === 'function' ? ts.toMillis() : 0;
}

export function sortStockItemsForHub(items: StockItemDoc[]): StockItemDoc[] {
  return [...items].sort((a, b) => {
    const stateDiff = STOCK_STATE_META[a.stockState].order - STOCK_STATE_META[b.stockState].order;
    if (stateDiff !== 0) return stateDiff;

    if (a.stockState !== 'in_stock') {
      const aUrgent = a.urgency === 'urgent' ? 0 : 1;
      const bUrgent = b.urgency === 'urgent' ? 0 : 1;
      if (aUrgent !== bUrgent) return aUrgent - bUrgent;
    }

    const timeDiff = getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt);
    if (timeDiff !== 0) return timeDiff;

    return a.name.localeCompare(b.name);
  });
}

export function mergeStockSnapshots(
  familyItems: StockItemDoc[],
  privateItems: StockItemDoc[],
): StockItemDoc[] {
  const byId = new Map<string, StockItemDoc>();
  for (const item of familyItems) {
    byId.set(item.id, item);
  }
  for (const item of privateItems) {
    byId.set(item.id, item);
  }
  return sortStockItemsForHub(Array.from(byId.values()));
}

export function getStoreSpotlightItems(items: StockItemDoc[]): StockItemDoc[] {
  const needed = items.filter(
    (item) => item.stockState === 'requested' || item.stockState === 'low',
  );
  return sortStockItemsForHub(needed);
}

export function resolveCriteriaDisplay(
  criteriaId: string,
  criteriaList: CriteriaDoc[],
): { id: string; name: string; emoji: string; accentColor: string; archived: boolean } {
  const found = criteriaList.find((c) => c.id === criteriaId);
  if (found) {
    return {
      id: found.id,
      name: found.name,
      emoji: found.emoji,
      accentColor: sanitizeHexColor(found.accentColor),
      archived: found.archived,
    };
  }
  const builtIn = BUILT_IN_CRITERIA_DEFS.find((d) => d.id === criteriaId);
  if (builtIn) {
    return {
      id: builtIn.id,
      name: builtIn.name,
      emoji: builtIn.emoji,
      accentColor: builtIn.accentColor,
      archived: false,
    };
  }
  return {
    id: criteriaId || 'general',
    name: 'General',
    emoji: '📌',
    accentColor: '#0f766e',
    archived: false,
  };
}
