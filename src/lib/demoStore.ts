import type { Timestamp } from 'firebase/firestore';
import type {
  AvailabilityState,
  CriteriaDoc,
  CriteriaInput,
  FamilyDoc,
  FamilyMemberDoc,
  HolidayRoutineMode,
  InviteCodeDoc,
  InvitePreview,
  ItemVisibility,
  MemberHolidayInput,
  MemberRole,
  MemberStatusInput,
  RoutineFrequency,
  RoutineItemCheckEntry,
  RoutineRunDoc,
  RoutineStepItem,
  RoutineTemplateDoc,
  RoutineTemplateInput,
  StockItemDoc,
  StockItemInput,
  StockState,
  StockUrgency,
  UserIndexDoc,
} from '../types/family.ts';
import { addDaysToCalendarDate, getTodayCalendarDate } from './statusHelpers.ts';
import {
  getCycleKeyForSchedule,
  getRoutineRunDocId,
  normalizeDueTimeLocal,
  sanitizeRoutineItems,
  sortRoutineTemplates,
} from './routineHelpers.ts';
import {
  BUILT_IN_CRITERIA_DEFS,
  normalizeParticipantUids,
  sanitizeHexColor,
  sortCriteriaList,
  sortStockItemsForHub,
} from './stockHelpers.ts';
import { generateInviteCode, normalizeInviteCode } from './validation.ts';

function fakeTimestamp(ms: number): Timestamp {
  return {
    seconds: Math.floor(ms / 1000),
    nanoseconds: (ms % 1000) * 1_000_000,
    toMillis: () => ms,
    toDate: () => new Date(ms),
    isEqual: (other: Timestamp) => other.toMillis() === ms,
    valueOf: () => String(ms),
    toJSON: () => ({ seconds: Math.floor(ms / 1000), nanoseconds: (ms % 1000) * 1_000_000, type: 'timestamp' }),
  } as unknown as Timestamp;
}

export interface DemoPersona {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  deviceLabel: string;
}

export const DEMO_PERSONAS: DemoPersona[] = [
  {
    uid: 'demo_dad',
    displayName: 'Pranshul (You)',
    email: 'pranshulchopra@gmail.com',
    photoURL: null,
    deviceLabel: 'Windows · Chrome',
  },
  {
    uid: 'demo_mom',
    displayName: 'Mom',
    email: 'mom.chopra@gmail.com',
    photoURL: null,
    deviceLabel: 'iPhone · Installed App',
  },
  {
    uid: 'demo_alex',
    displayName: 'Alex',
    email: 'alex.chopra@gmail.com',
    photoURL: null,
    deviceLabel: 'Android · Chrome',
  },
  {
    uid: 'demo_maya',
    displayName: 'Maya',
    email: 'maya.chopra@gmail.com',
    photoURL: null,
    deviceLabel: 'iPad · Safari',
  },
  {
    uid: 'demo_guest',
    displayName: 'Grandma (New Device)',
    email: 'grandma.chopra@gmail.com',
    photoURL: null,
    deviceLabel: 'Android · Installed App',
  },
];

interface StoredStatus {
  availability: AvailabilityState;
  emoji: string;
  label: string;
  note: string | null;
  etaMs: number | null;
  expiresMs: number | null;
  updatedMs: number;
}

interface StoredHoliday {
  active: boolean;
  startDate: string | null;
  endDate: string | null;
  label: string | null;
  updatedMs: number;
}

interface StoredMember {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  role: MemberRole;
  joinedWithCode: string | null;
  deviceLabel: string;
  lastSeenMs: number;
  joinedMs: number;
  updatedMs: number;
  currentStatus?: StoredStatus | null;
  holiday?: StoredHoliday | null;
}

interface StoredCriteria {
  id: string;
  name: string;
  emoji: string;
  accentColor: string;
  isBuiltIn: boolean;
  archived: boolean;
  sortOrder: number;
  createdByUid: string;
  createdMs: number;
  updatedMs: number;
}

interface StoredStockItem {
  id: string;
  name: string;
  criteriaId: string;
  visibility: ItemVisibility;
  participantUids: string[];
  stockState: StockState;
  unitLabel: string | null;
  requestNote: string | null;
  urgency: StockUrgency;
  isTrackedStaple: boolean;
  requestedByUid: string | null;
  claimedByUid: string | null;
  lastRestockedByUid: string | null;
  lastRestockedMs: number | null;
  createdByUid: string;
  createdMs: number;
  updatedMs: number;
}

interface StoredRoutineTemplate {
  id: string;
  title: string;
  criteriaId: string;
  visibility: ItemVisibility;
  participantUids: string[];
  schedule: {
    frequency: RoutineFrequency;
    daysOfWeek: number[] | null;
    dueTimeLocal: string | null;
  };
  items: RoutineStepItem[];
  assigneeUids: string[];
  holidayBehavior: {
    mode: HolidayRoutineMode;
    backupUid: string | null;
  };
  isCriticalHealth: boolean;
  archived: boolean;
  createdByUid: string;
  createdMs: number;
  updatedMs: number;
}

interface StoredRoutineRun {
  id: string;
  templateId: string;
  cycleKey: string;
  visibility: ItemVisibility;
  participantUids: string[];
  effectiveAssigneeUids: string[];
  completedItemIds: string[];
  itemChecks: Record<string, { byUid: string; atMs: number }>;
  skippedReason: 'holiday' | null;
  updatedMs: number;
}

interface StoredFamily {
  id: string;
  name: string;
  createdByUid: string;
  activeInviteCode: string | null;
  createdMs: number;
  updatedMs: number;
  members: Record<string, StoredMember>;
  criteria?: Record<string, StoredCriteria>;
  stockItems?: Record<string, StoredStockItem>;
  routineTemplates?: Record<string, StoredRoutineTemplate>;
  routineRuns?: Record<string, StoredRoutineRun>;
}

interface StoredInvite {
  code: string;
  familyId: string;
  familyName: string;
  active: boolean;
  createdByUid: string;
  createdMs: number;
  expiresMs: number;
}

export interface DemoDatabaseState {
  families: Record<string, StoredFamily>;
  inviteCodes: Record<string, StoredInvite>;
  users: Record<string, { activeFamilyId: string | null; updatedMs: number }>;
}

const STORAGE_KEY = 'familyHub_demoState_v4';
const CHANNEL_NAME = 'family-hub-demo-sync';
const INVITE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

let memoryFallbackState: DemoDatabaseState | null = null;
const listeners = new Set<() => void>();

function hasStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function getChannel(): BroadcastChannel | null {
  try {
    if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
      return new BroadcastChannel(CHANNEL_NAME);
    }
  } catch {
    // Ignore environments without BroadcastChannel.
  }
  return null;
}

export function createSeededDemoState(nowMs = Date.now()): DemoDatabaseState {
  const familyId = 'demo_fam_chopra';
  const code = '7K9M2P4X';
  const fourConnected = DEMO_PERSONAS.slice(0, 4);
  const todayIso = getTodayCalendarDate(new Date(nowMs));
  const holidayEndIso = addDaysToCalendarDate(todayIso, 3);

  const initialStatuses: Record<string, StoredStatus> = {
    demo_dad: {
      availability: 'available',
      emoji: '🏠',
      label: 'At Home',
      note: 'Free for the evening',
      etaMs: null,
      expiresMs: null,
      updatedMs: nowMs,
    },
    demo_mom: {
      availability: 'away',
      emoji: '🛒',
      label: 'At the Store',
      note: 'At the market — text if you need groceries',
      etaMs: null,
      expiresMs: nowMs + 45 * 60_000,
      updatedMs: nowMs - 140_000,
    },
    demo_alex: {
      availability: 'away',
      emoji: '🚗',
      label: 'On the Way',
      note: 'Heading back from college',
      etaMs: nowMs + 18 * 60_000,
      expiresMs: nowMs + 60 * 60_000,
      updatedMs: nowMs - 280_000,
    },
    demo_maya: {
      availability: 'holiday',
      emoji: '🏖️',
      label: 'On Holiday',
      note: 'School camp trip',
      etaMs: null,
      expiresMs: null,
      updatedMs: nowMs - 420_000,
    },
  };

  const members: Record<string, StoredMember> = {};
  const users: Record<string, { activeFamilyId: string | null; updatedMs: number }> = {};

  fourConnected.forEach((persona, idx) => {
    const offsetMs = idx * 140_000;
    members[persona.uid] = {
      uid: persona.uid,
      displayName: persona.displayName,
      email: persona.email,
      photoURL: persona.photoURL,
      role: idx === 0 ? 'admin' : 'member',
      joinedWithCode: idx === 0 ? null : code,
      deviceLabel: persona.deviceLabel,
      lastSeenMs: nowMs - offsetMs,
      joinedMs: nowMs - 86_400_000 + offsetMs,
      updatedMs: nowMs - offsetMs,
      currentStatus: initialStatuses[persona.uid] ?? null,
      holiday:
        persona.uid === 'demo_maya'
          ? {
              active: true,
              startDate: todayIso,
              endDate: holidayEndIso,
              label: 'School Camp Trip',
              updatedMs: nowMs - offsetMs,
            }
          : null,
    };
    users[persona.uid] = { activeFamilyId: familyId, updatedMs: nowMs };
  });

  users.demo_guest = { activeFamilyId: null, updatedMs: nowMs };

  const criteria: Record<string, StoredCriteria> = {};
  for (const def of BUILT_IN_CRITERIA_DEFS) {
    criteria[def.id] = {
      id: def.id,
      name: def.name,
      emoji: def.emoji,
      accentColor: def.accentColor,
      isBuiltIn: true,
      archived: false,
      sortOrder: def.sortOrder,
      createdByUid: 'demo_dad',
      createdMs: nowMs - 86_400_000,
      updatedMs: nowMs - 86_400_000,
    };
  }
  criteria.pets = {
    id: 'pets',
    name: 'Pets',
    emoji: '🐾',
    accentColor: '#15803d',
    isBuiltIn: false,
    archived: false,
    sortOrder: 70,
    createdByUid: 'demo_mom',
    createdMs: nowMs - 43_200_000,
    updatedMs: nowMs - 43_200_000,
  };

  const stockItems: Record<string, StoredStockItem> = {
    item_milk: {
      id: 'item_milk',
      name: 'Whole Milk',
      criteriaId: 'rations',
      visibility: 'family',
      participantUids: [],
      stockState: 'requested',
      unitLabel: '2L carton',
      requestNote: 'Full cream for breakfast',
      urgency: 'urgent',
      isTrackedStaple: true,
      requestedByUid: 'demo_mom',
      claimedByUid: null,
      lastRestockedByUid: 'demo_dad',
      lastRestockedMs: nowMs - 259_200_000,
      createdByUid: 'demo_mom',
      createdMs: nowMs - 600_000_000,
      updatedMs: nowMs - 120_000,
    },
    item_rice: {
      id: 'item_rice',
      name: 'Basmati Rice',
      criteriaId: 'rations',
      visibility: 'family',
      participantUids: [],
      stockState: 'low',
      unitLabel: '5 kg bag',
      requestNote: 'Bottom of pantry bin',
      urgency: 'normal',
      isTrackedStaple: true,
      requestedByUid: null,
      claimedByUid: 'demo_mom',
      lastRestockedByUid: 'demo_dad',
      lastRestockedMs: nowMs - 1_200_000_000,
      createdByUid: 'demo_dad',
      createdMs: nowMs - 1_500_000_000,
      updatedMs: nowMs - 240_000,
    },
    item_meds: {
      id: 'item_meds',
      name: 'Paracetamol 500mg',
      criteriaId: 'health',
      visibility: 'family',
      participantUids: [],
      stockState: 'requested',
      unitLabel: '2 strips',
      requestNote: 'Medicine box almost empty',
      urgency: 'urgent',
      isTrackedStaple: true,
      requestedByUid: 'demo_dad',
      claimedByUid: null,
      lastRestockedByUid: 'demo_mom',
      lastRestockedMs: nowMs - 864_000_000,
      createdByUid: 'demo_dad',
      createdMs: nowMs - 900_000_000,
      updatedMs: nowMs - 180_000,
    },
    item_paper: {
      id: 'item_paper',
      name: 'A4 Printer Paper',
      criteriaId: 'business',
      visibility: 'family',
      participantUids: [],
      stockState: 'requested',
      unitLabel: '1 ream',
      requestNote: 'Needed for client invoices',
      urgency: 'normal',
      isTrackedStaple: true,
      requestedByUid: 'demo_dad',
      claimedByUid: 'demo_alex',
      lastRestockedByUid: 'demo_dad',
      lastRestockedMs: nowMs - 600_000_000,
      createdByUid: 'demo_dad',
      createdMs: nowMs - 700_000_000,
      updatedMs: nowMs - 360_000,
    },
    item_torch: {
      id: 'item_torch',
      name: 'AA Camp Torch Batteries',
      criteriaId: 'holiday',
      visibility: 'family',
      participantUids: [],
      stockState: 'requested',
      unitLabel: '4 pack',
      requestNote: "For Maya's camp bag",
      urgency: 'normal',
      isTrackedStaple: false,
      requestedByUid: 'demo_maya',
      claimedByUid: null,
      lastRestockedByUid: null,
      lastRestockedMs: null,
      createdByUid: 'demo_maya',
      createdMs: nowMs - 500_000,
      updatedMs: nowMs - 300_000,
    },
    item_pet_treats: {
      id: 'item_pet_treats',
      name: 'Dog Chew Treats',
      criteriaId: 'pets',
      visibility: 'family',
      participantUids: [],
      stockState: 'low',
      unitLabel: '1 pouch',
      requestNote: 'About 3 left in jar',
      urgency: 'normal',
      isTrackedStaple: true,
      requestedByUid: null,
      claimedByUid: null,
      lastRestockedByUid: 'demo_alex',
      lastRestockedMs: nowMs - 400_000_000,
      createdByUid: 'demo_mom',
      createdMs: nowMs - 500_000_000,
      updatedMs: nowMs - 450_000,
    },
    item_oil: {
      id: 'item_oil',
      name: 'Olive Oil',
      criteriaId: 'rations',
      visibility: 'family',
      participantUids: [],
      stockState: 'in_stock',
      unitLabel: '1L bottle',
      requestNote: null,
      urgency: 'normal',
      isTrackedStaple: true,
      requestedByUid: null,
      claimedByUid: null,
      lastRestockedByUid: 'demo_mom',
      lastRestockedMs: nowMs - 172_800_000,
      createdByUid: 'demo_mom',
      createdMs: nowMs - 1_000_000_000,
      updatedMs: nowMs - 172_800_000,
    },
    item_dishwasher: {
      id: 'item_dishwasher',
      name: 'Dishwasher Tablets',
      criteriaId: 'rations',
      visibility: 'family',
      participantUids: [],
      stockState: 'in_stock',
      unitLabel: '30 count',
      requestNote: null,
      urgency: 'normal',
      isTrackedStaple: true,
      requestedByUid: null,
      claimedByUid: null,
      lastRestockedByUid: 'demo_dad',
      lastRestockedMs: nowMs - 86_400_000,
      createdByUid: 'demo_dad',
      createdMs: nowMs - 900_000_000,
      updatedMs: nowMs - 86_400_000,
    },
    item_private_dad: {
      id: 'item_private_dad',
      name: 'Personal Razor Blades',
      criteriaId: 'health',
      visibility: 'private',
      participantUids: ['demo_dad'],
      stockState: 'requested',
      unitLabel: '4 pack',
      requestNote: 'Private reminder for chemist stop',
      urgency: 'normal',
      isTrackedStaple: true,
      requestedByUid: 'demo_dad',
      claimedByUid: null,
      lastRestockedByUid: 'demo_dad',
      lastRestockedMs: nowMs - 600_000_000,
      createdByUid: 'demo_dad',
      createdMs: nowMs - 700_000_000,
      updatedMs: nowMs - 500_000,
    },
  };

  const routineTemplates: Record<string, StoredRoutineTemplate> = {
    tpl_meds: {
      id: 'tpl_meds',
      title: 'Morning Medicine & Hydration',
      criteriaId: 'health',
      visibility: 'family',
      participantUids: [],
      schedule: { frequency: 'daily', daysOfWeek: null, dueTimeLocal: '08:30' },
      items: [
        { id: 'meds_1', title: 'Take morning vitamin & BP dose' },
        { id: 'meds_2', title: 'Refill 1L water bottle' },
        { id: 'meds_3', title: 'Log wellness check in Hub' },
      ],
      assigneeUids: ['demo_dad', 'demo_mom'],
      holidayBehavior: { mode: 'skip', backupUid: null },
      isCriticalHealth: true,
      archived: false,
      createdByUid: 'demo_dad',
      createdMs: nowMs - 86_400_000,
      updatedMs: nowMs - 86_400_000,
    },
    tpl_kitchen: {
      id: 'tpl_kitchen',
      title: 'Evening Kitchen & Pantry Reset',
      criteriaId: 'rations',
      visibility: 'family',
      participantUids: [],
      schedule: { frequency: 'daily', daysOfWeek: null, dueTimeLocal: '21:00' },
      items: [
        { id: 'kit_1', title: 'Clear sink & run dishwasher' },
        { id: 'kit_2', title: 'Check milk & bread stock for morning' },
      ],
      assigneeUids: ['demo_mom', 'demo_alex'],
      holidayBehavior: { mode: 'skip', backupUid: null },
      isCriticalHealth: false,
      archived: false,
      createdByUid: 'demo_mom',
      createdMs: nowMs - 86_400_000,
      updatedMs: nowMs - 86_400_000,
    },
    tpl_maya_room: {
      id: 'tpl_maya_room',
      title: 'Study Desk & Laundry Basket Tidy',
      criteriaId: 'general',
      visibility: 'family',
      participantUids: [],
      schedule: { frequency: 'daily', daysOfWeek: null, dueTimeLocal: '19:00' },
      items: [
        { id: 'maya_1', title: 'Pack school bag for tomorrow' },
        { id: 'maya_2', title: 'Put laundry in hamper' },
      ],
      assigneeUids: ['demo_maya'],
      holidayBehavior: { mode: 'skip', backupUid: null },
      isCriticalHealth: false,
      archived: false,
      createdByUid: 'demo_maya',
      createdMs: nowMs - 86_400_000,
      updatedMs: nowMs - 86_400_000,
    },
    tpl_pets: {
      id: 'tpl_pets',
      title: 'Evening Dog Walk & Feeding',
      criteriaId: 'pets',
      visibility: 'family',
      participantUids: [],
      schedule: { frequency: 'daily', daysOfWeek: null, dueTimeLocal: '18:30' },
      items: [
        { id: 'pet_1', title: 'Fresh water bowl & evening kibble' },
        { id: 'pet_2', title: '15-minute evening walk' },
      ],
      assigneeUids: ['demo_maya'],
      holidayBehavior: { mode: 'reassign', backupUid: 'demo_alex' },
      isCriticalHealth: false,
      archived: false,
      createdByUid: 'demo_mom',
      createdMs: nowMs - 86_400_000,
      updatedMs: nowMs - 86_400_000,
    },
    tpl_private_dad: {
      id: 'tpl_private_dad',
      title: 'Personal Stretches & Desk Wrap-Up',
      criteriaId: 'health',
      visibility: 'private',
      participantUids: ['demo_dad'],
      schedule: { frequency: 'weekdays', daysOfWeek: null, dueTimeLocal: '20:00' },
      items: [
        { id: 'priv_1', title: '10-minute back stretches' },
        { id: 'priv_2', title: 'Clear work desk notes for tomorrow' },
      ],
      assigneeUids: ['demo_dad'],
      holidayBehavior: { mode: 'skip', backupUid: null },
      isCriticalHealth: false,
      archived: false,
      createdByUid: 'demo_dad',
      createdMs: nowMs - 86_400_000,
      updatedMs: nowMs - 86_400_000,
    },
  };

  const todayKey = getCycleKeyForSchedule('daily', todayIso);
  const routineRuns: Record<string, StoredRoutineRun> = {
    [`tpl_meds_${todayKey}`]: {
      id: `tpl_meds_${todayKey}`,
      templateId: 'tpl_meds',
      cycleKey: todayKey,
      visibility: 'family',
      participantUids: [],
      effectiveAssigneeUids: ['demo_dad', 'demo_mom'],
      completedItemIds: ['meds_1'],
      itemChecks: {
        meds_1: { byUid: 'demo_mom', atMs: nowMs - 1_200_000 },
      },
      skippedReason: null,
      updatedMs: nowMs - 1_200_000,
    },
    [`tpl_kitchen_${todayKey}`]: {
      id: `tpl_kitchen_${todayKey}`,
      templateId: 'tpl_kitchen',
      cycleKey: todayKey,
      visibility: 'family',
      participantUids: [],
      effectiveAssigneeUids: ['demo_mom', 'demo_alex'],
      completedItemIds: ['kit_1'],
      itemChecks: {
        kit_1: { byUid: 'demo_alex', atMs: nowMs - 600_000 },
      },
      skippedReason: null,
      updatedMs: nowMs - 600_000,
    },
  };

  return {
    families: {
      [familyId]: {
        id: familyId,
        name: 'Chopra Family',
        createdByUid: 'demo_dad',
        activeInviteCode: code,
        createdMs: nowMs - 86_400_000,
        updatedMs: nowMs,
        members,
        criteria,
        stockItems,
        routineTemplates,
        routineRuns,
      },
    },
    inviteCodes: {
      [code]: {
        code,
        familyId,
        familyName: 'Chopra Family',
        active: true,
        createdByUid: 'demo_dad',
        createdMs: nowMs - 86_400_000,
        expiresMs: nowMs + INVITE_TTL_MS,
      },
    },
    users,
  };
}

export function createEmptyDemoState(nowMs = Date.now()): DemoDatabaseState {
  const users: Record<string, { activeFamilyId: string | null; updatedMs: number }> = {};
  for (const persona of DEMO_PERSONAS) {
    users[persona.uid] = { activeFamilyId: null, updatedMs: nowMs };
  }
  return { families: {}, inviteCodes: {}, users };
}

export function readDemoState(): DemoDatabaseState {
  if (hasStorage()) {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        return JSON.parse(raw) as DemoDatabaseState;
      } catch {
        // Re-seed if corrupted.
      }
    }
    const seeded = createSeededDemoState();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
    return seeded;
  }
  if (!memoryFallbackState) {
    memoryFallbackState = createSeededDemoState();
  }
  return memoryFallbackState;
}

function writeDemoState(next: DemoDatabaseState): void {
  if (hasStorage()) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } else {
    memoryFallbackState = next;
  }
  const channel = getChannel();
  if (channel) {
    channel.postMessage({ type: 'sync', at: Date.now() });
    channel.close();
  }
  listeners.forEach((cb) => cb());
}

export function resetDemoState(mode: 'seeded' | 'empty' = 'seeded'): void {
  const next = mode === 'seeded' ? createSeededDemoState() : createEmptyDemoState();
  writeDemoState(next);
}

export function subscribeDemoChanges(callback: () => void): () => void {
  listeners.add(callback);
  const channel = getChannel();
  const onMessage = () => callback();
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY) callback();
  };

  channel?.addEventListener('message', onMessage);
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  return () => {
    listeners.delete(callback);
    channel?.removeEventListener('message', onMessage);
    channel?.close();
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

export function getDemoUserIndex(uid: string): UserIndexDoc {
  const state = readDemoState();
  const persona = DEMO_PERSONAS.find((p) => p.uid === uid) ?? DEMO_PERSONAS[0];
  const entry = state.users[uid] ?? { activeFamilyId: null, updatedMs: Date.now() };
  return {
    uid: persona.uid,
    email: persona.email,
    displayName: persona.displayName,
    photoURL: persona.photoURL,
    activeFamilyId: entry.activeFamilyId,
    updatedAt: fakeTimestamp(entry.updatedMs),
  };
}

export function getDemoFamilySnapshot(
  familyId: string,
  viewerUid: string,
): {
  family: (FamilyDoc & { id: string }) | null;
  members: FamilyMemberDoc[];
  criteria: CriteriaDoc[];
  stockItems: StockItemDoc[];
  routineTemplates: RoutineTemplateDoc[];
  routineRuns: RoutineRunDoc[];
  denied: boolean;
} {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) {
    return {
      family: null,
      members: [],
      criteria: [],
      stockItems: [],
      routineTemplates: [],
      routineRuns: [],
      denied: false,
    };
  }
  if (!fam.members[viewerUid]) {
    return {
      family: null,
      members: [],
      criteria: [],
      stockItems: [],
      routineTemplates: [],
      routineRuns: [],
      denied: true,
    };
  }

  const members = Object.values(fam.members)
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return a.joinedMs - b.joinedMs;
    })
    .map(
      (m): FamilyMemberDoc => ({
        uid: m.uid,
        displayName: m.displayName,
        email: m.email,
        photoURL: m.photoURL,
        role: m.role,
        joinedWithCode: m.joinedWithCode,
        deviceLabel: m.deviceLabel,
        lastSeenAt: fakeTimestamp(m.lastSeenMs),
        joinedAt: fakeTimestamp(m.joinedMs),
        updatedAt: fakeTimestamp(m.updatedMs),
        currentStatus: m.currentStatus
          ? {
              availability: m.currentStatus.availability,
              emoji: m.currentStatus.emoji,
              label: m.currentStatus.label,
              note: m.currentStatus.note,
              etaAt: m.currentStatus.etaMs ? fakeTimestamp(m.currentStatus.etaMs) : null,
              expiresAt: m.currentStatus.expiresMs ? fakeTimestamp(m.currentStatus.expiresMs) : null,
              updatedAt: fakeTimestamp(m.currentStatus.updatedMs),
            }
          : null,
        holiday: m.holiday
          ? {
              active: m.holiday.active,
              startDate: m.holiday.startDate,
              endDate: m.holiday.endDate,
              label: m.holiday.label,
              updatedAt: fakeTimestamp(m.holiday.updatedMs),
            }
          : null,
      }),
    );

  const criteria = sortCriteriaList(
    Object.values(fam.criteria ?? {}).map(
      (c): CriteriaDoc => ({
        id: c.id,
        name: c.name,
        emoji: c.emoji,
        accentColor: c.accentColor,
        isBuiltIn: c.isBuiltIn,
        archived: c.archived,
        sortOrder: c.sortOrder,
        createdByUid: c.createdByUid,
        createdAt: fakeTimestamp(c.createdMs),
        updatedAt: fakeTimestamp(c.updatedMs),
      }),
    ),
  );

  const stockItems = sortStockItemsForHub(
    Object.values(fam.stockItems ?? {})
      .filter((item) => item.visibility === 'family' || item.participantUids.includes(viewerUid))
      .map(
        (item): StockItemDoc => ({
          id: item.id,
          name: item.name,
          criteriaId: item.criteriaId,
          visibility: item.visibility,
          participantUids: [...item.participantUids],
          stockState: item.stockState,
          unitLabel: item.unitLabel,
          requestNote: item.requestNote,
          urgency: item.urgency,
          isTrackedStaple: item.isTrackedStaple,
          requestedByUid: item.requestedByUid,
          claimedByUid: item.claimedByUid,
          lastRestockedByUid: item.lastRestockedByUid,
          lastRestockedAt: item.lastRestockedMs ? fakeTimestamp(item.lastRestockedMs) : null,
          createdByUid: item.createdByUid,
          createdAt: fakeTimestamp(item.createdMs),
          updatedAt: fakeTimestamp(item.updatedMs),
        }),
      ),
  );

  const routineTemplates = sortRoutineTemplates(
    Object.values(fam.routineTemplates ?? {})
      .filter((t) => t.visibility === 'family' || t.participantUids.includes(viewerUid))
      .map(
        (t): RoutineTemplateDoc => ({
          id: t.id,
          title: t.title,
          criteriaId: t.criteriaId,
          visibility: t.visibility,
          participantUids: [...t.participantUids],
          schedule: {
            frequency: t.schedule.frequency,
            daysOfWeek: t.schedule.daysOfWeek ? [...t.schedule.daysOfWeek] : null,
            dueTimeLocal: t.schedule.dueTimeLocal,
          },
          items: t.items.map((i) => ({ ...i })),
          assigneeUids: [...t.assigneeUids],
          holidayBehavior: { ...t.holidayBehavior },
          isCriticalHealth: t.isCriticalHealth,
          archived: t.archived,
          createdByUid: t.createdByUid,
          createdAt: fakeTimestamp(t.createdMs),
          updatedAt: fakeTimestamp(t.updatedMs),
        }),
      ),
  );

  const routineRuns = Object.values(fam.routineRuns ?? {})
    .filter((r) => r.visibility === 'family' || r.participantUids.includes(viewerUid))
    .map((r): RoutineRunDoc => {
      const mappedChecks: Record<string, RoutineItemCheckEntry> = {};
      for (const [stepId, check] of Object.entries(r.itemChecks ?? {})) {
        mappedChecks[stepId] = { byUid: check.byUid, at: fakeTimestamp(check.atMs) };
      }
      return {
        id: r.id,
        templateId: r.templateId,
        cycleKey: r.cycleKey,
        visibility: r.visibility,
        participantUids: [...r.participantUids],
        effectiveAssigneeUids: [...r.effectiveAssigneeUids],
        completedItemIds: [...r.completedItemIds],
        itemChecks: mappedChecks,
        skippedReason: r.skippedReason,
        updatedAt: fakeTimestamp(r.updatedMs),
      };
    });

  return {
    family: {
      id: fam.id,
      name: fam.name,
      createdByUid: fam.createdByUid,
      activeInviteCode: fam.activeInviteCode,
      createdAt: fakeTimestamp(fam.createdMs),
      updatedAt: fakeTimestamp(fam.updatedMs),
    },
    members,
    criteria,
    stockItems,
    routineTemplates,
    routineRuns,
    denied: false,
  };
}

export function demoLookupInviteCode(rawCode: string): InvitePreview | null {
  const code = normalizeInviteCode(rawCode);
  if (code.length !== 8) return null;
  const state = readDemoState();
  const inv: StoredInvite | undefined = state.inviteCodes[code];
  if (!inv) return null;
  return {
    code: inv.code,
    familyId: inv.familyId,
    familyName: inv.familyName,
    active: inv.active,
    expired: inv.expiresMs <= Date.now(),
  };
}

export function demoCreateFamilyGroup(persona: DemoPersona, rawName: string): string {
  const name = rawName.trim().slice(0, 60);
  if (!name) throw new Error('Family name is required.');

  const now = Date.now();
  const familyId = `demo_fam_${now.toString(36)}`;
  const code = generateInviteCode();
  const state = readDemoState();

  const defaultCriteria: Record<string, StoredCriteria> = {};
  for (const def of BUILT_IN_CRITERIA_DEFS) {
    defaultCriteria[def.id] = {
      id: def.id,
      name: def.name,
      emoji: def.emoji,
      accentColor: def.accentColor,
      isBuiltIn: true,
      archived: false,
      sortOrder: def.sortOrder,
      createdByUid: persona.uid,
      createdMs: now,
      updatedMs: now,
    };
  }

  state.families[familyId] = {
    id: familyId,
    name,
    createdByUid: persona.uid,
    activeInviteCode: code,
    createdMs: now,
    updatedMs: now,
    criteria: defaultCriteria,
    stockItems: {},
    routineTemplates: {},
    routineRuns: {},
    members: {
      [persona.uid]: {
        uid: persona.uid,
        displayName: persona.displayName,
        email: persona.email,
        photoURL: persona.photoURL,
        role: 'admin',
        joinedWithCode: null,
        deviceLabel: persona.deviceLabel,
        lastSeenMs: now,
        joinedMs: now,
        updatedMs: now,
      },
    },
  };

  state.inviteCodes[code] = {
    code,
    familyId,
    familyName: name,
    active: true,
    createdByUid: persona.uid,
    createdMs: now,
    expiresMs: now + INVITE_TTL_MS,
  };

  state.users[persona.uid] = { activeFamilyId: familyId, updatedMs: now };
  writeDemoState(state);
  return familyId;
}

export function demoJoinFamilyWithCode(persona: DemoPersona, rawCode: string): string {
  const preview = demoLookupInviteCode(rawCode);
  if (!preview) {
    throw new Error('Invite code not found. Double-check the link with your family admin.');
  }
  if (!preview.active) {
    throw new Error('This invite link was reset by a group admin. Ask for the latest link.');
  }
  if (preview.expired) {
    throw new Error('This invite link has expired. Ask a group admin to reset and share a fresh link.');
  }

  const state = readDemoState();
  const fam = state.families[preview.familyId];
  if (!fam) {
    throw new Error('This family group no longer exists.');
  }

  const now = Date.now();
  fam.members[persona.uid] = {
    uid: persona.uid,
    displayName: persona.displayName,
    email: persona.email,
    photoURL: persona.photoURL,
    role: 'member',
    joinedWithCode: preview.code,
    deviceLabel: persona.deviceLabel,
    lastSeenMs: now,
    joinedMs: now,
    updatedMs: now,
  };
  state.users[persona.uid] = { activeFamilyId: fam.id, updatedMs: now };
  writeDemoState(state);
  return fam.id;
}

export function demoResetInviteLink(familyId: string, adminUid: string): string {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam || fam.members[adminUid]?.role !== 'admin') {
    throw new Error('Only group admins can reset the invite link.');
  }
  if (fam.activeInviteCode && state.inviteCodes[fam.activeInviteCode]) {
    state.inviteCodes[fam.activeInviteCode].active = false;
  }
  const now = Date.now();
  const newCode = generateInviteCode();
  state.inviteCodes[newCode] = {
    code: newCode,
    familyId,
    familyName: fam.name,
    active: true,
    createdByUid: adminUid,
    createdMs: now,
    expiresMs: now + INVITE_TTL_MS,
  };
  fam.activeInviteCode = newCode;
  fam.updatedMs = now;
  writeDemoState(state);
  return newCode;
}

export function demoRenameFamilyGroup(familyId: string, newName: string): void {
  const trimmed = newName.trim().slice(0, 60);
  if (!trimmed) throw new Error('Family name cannot be empty.');
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) return;
  fam.name = trimmed;
  fam.updatedMs = Date.now();
  if (fam.activeInviteCode && state.inviteCodes[fam.activeInviteCode]) {
    state.inviteCodes[fam.activeInviteCode].familyName = trimmed;
  }
  writeDemoState(state);
}

export function demoUpdateMemberRole(
  familyId: string,
  targetUid: string,
  role: MemberRole,
): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam || !fam.members[targetUid]) return;
  fam.members[targetUid].role = role;
  fam.members[targetUid].updatedMs = Date.now();
  writeDemoState(state);
}

export function demoRemoveFamilyMember(familyId: string, targetUid: string): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) return;
  delete fam.members[targetUid];
  writeDemoState(state);
}

export function demoClearActiveFamily(uid: string): void {
  const state = readDemoState();
  state.users[uid] = { activeFamilyId: null, updatedMs: Date.now() };
  writeDemoState(state);
}

export function demoLeaveFamilyGroup(familyId: string, uid: string): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (fam) {
    delete fam.members[uid];
    if (Object.keys(fam.members).length === 0) {
      if (fam.activeInviteCode) {
        delete state.inviteCodes[fam.activeInviteCode];
      }
      delete state.families[familyId];
    }
  }
  state.users[uid] = { activeFamilyId: null, updatedMs: Date.now() };
  writeDemoState(state);
}

export function demoTouchPresence(familyId: string, uid: string): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam || !fam.members[uid]) return;
  const now = Date.now();
  fam.members[uid].lastSeenMs = now;
  fam.members[uid].updatedMs = now;
  writeDemoState(state);
}

export function demoUpdateMyStatus(
  familyId: string,
  uid: string,
  input: MemberStatusInput | null,
): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam || !fam.members[uid]) return;
  const now = new Date();
  const nowMs = now.getTime();

  if (!input) {
    fam.members[uid].currentStatus = null;
  } else {
    const label = input.label.trim().slice(0, 40) || 'Available';
    const emoji = input.emoji.trim().slice(0, 8) || '🏠';
    const note = input.note?.trim().slice(0, 140) || null;
    const etaMs =
      input.etaMinutes && input.etaMinutes > 0 ? nowMs + input.etaMinutes * 60_000 : null;
    let expiresMs: number | null = null;
    if (input.expiresAtEndOfDay) {
      expiresMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
    } else if (input.expiresInHours && input.expiresInHours > 0) {
      expiresMs = nowMs + input.expiresInHours * 3_600_000;
    }

    fam.members[uid].currentStatus = {
      availability: input.availability,
      emoji,
      label,
      note,
      etaMs,
      expiresMs,
      updatedMs: nowMs,
    };
  }
  fam.members[uid].lastSeenMs = nowMs;
  fam.members[uid].updatedMs = nowMs;
  writeDemoState(state);
}

export function demoUpdateMyHoliday(
  familyId: string,
  uid: string,
  input: MemberHolidayInput,
): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam || !fam.members[uid]) return;
  const nowMs = Date.now();
  const labelTrimmed = input.label?.trim().slice(0, 60) || '';

  fam.members[uid].holiday = {
    active: input.active,
    startDate: input.active ? input.startDate : null,
    endDate: input.active ? input.endDate : null,
    label: input.active && labelTrimmed ? labelTrimmed : null,
    updatedMs: nowMs,
  };
  fam.members[uid].lastSeenMs = nowMs;
  fam.members[uid].updatedMs = nowMs;
  writeDemoState(state);
}

export function demoEnsureDefaultCriteria(familyId: string, uid: string): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) return;
  const criteria = fam.criteria ?? {};
  const nowMs = Date.now();
  let changed = false;
  for (const def of BUILT_IN_CRITERIA_DEFS) {
    if (!criteria[def.id]) {
      criteria[def.id] = {
        id: def.id,
        name: def.name,
        emoji: def.emoji,
        accentColor: def.accentColor,
        isBuiltIn: true,
        archived: false,
        sortOrder: def.sortOrder,
        createdByUid: uid,
        createdMs: nowMs,
        updatedMs: nowMs,
      };
      changed = true;
    }
  }
  fam.criteria = criteria;
  if (changed) writeDemoState(state);
}

export function demoCreateCriteria(
  familyId: string,
  uid: string,
  input: CriteriaInput,
  sortOrder = 100,
): string {
  const name = input.name.trim().slice(0, 40);
  if (!name) throw new Error('Topic name is required.');
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) throw new Error('Family group not found.');
  const criteria = fam.criteria ?? {};
  const nowMs = Date.now();
  const id = `crit_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  criteria[id] = {
    id,
    name,
    emoji: input.emoji.trim().slice(0, 8) || '📌',
    accentColor: sanitizeHexColor(input.accentColor),
    isBuiltIn: false,
    archived: false,
    sortOrder: Math.max(0, Math.min(10_000, Math.round(sortOrder))),
    createdByUid: uid,
    createdMs: nowMs,
    updatedMs: nowMs,
  };
  fam.criteria = criteria;
  writeDemoState(state);
  return id;
}

export function demoUpdateCriteria(
  familyId: string,
  criteriaId: string,
  updates: Partial<CriteriaInput> & { archived?: boolean },
): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam || !fam.criteria?.[criteriaId]) return;
  const target = fam.criteria[criteriaId];
  if (updates.name !== undefined) {
    const trimmed = updates.name.trim().slice(0, 40);
    if (!trimmed) throw new Error('Topic name cannot be empty.');
    target.name = trimmed;
  }
  if (updates.emoji !== undefined) {
    target.emoji = updates.emoji.trim().slice(0, 8) || '📌';
  }
  if (updates.accentColor !== undefined) {
    target.accentColor = sanitizeHexColor(updates.accentColor);
  }
  if (updates.archived !== undefined) {
    target.archived = Boolean(updates.archived);
  }
  target.updatedMs = Date.now();
  writeDemoState(state);
}

export function demoCreateStockItem(
  familyId: string,
  uid: string,
  input: StockItemInput,
): string {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error('Item name is required.');
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) throw new Error('Family group not found.');
  const stockItems = fam.stockItems ?? {};
  const nowMs = Date.now();
  const id = `item_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const isStocked = input.stockState === 'in_stock';

  stockItems[id] = {
    id,
    name,
    criteriaId: input.criteriaId.trim().slice(0, 64) || 'general',
    visibility: input.visibility,
    participantUids: normalizeParticipantUids(input.visibility, uid, input.participantUids),
    stockState: input.stockState,
    unitLabel: input.unitLabel?.trim().slice(0, 40) || null,
    requestNote: isStocked ? null : input.requestNote?.trim().slice(0, 140) || null,
    urgency: isStocked ? 'normal' : input.urgency,
    isTrackedStaple: Boolean(input.isTrackedStaple),
    requestedByUid: input.stockState === 'requested' ? uid : null,
    claimedByUid: null,
    lastRestockedByUid: isStocked ? uid : null,
    lastRestockedMs: isStocked ? nowMs : null,
    createdByUid: uid,
    createdMs: nowMs,
    updatedMs: nowMs,
  };
  fam.stockItems = stockItems;
  writeDemoState(state);
  return id;
}

export function demoUpdateStockItemDetails(
  familyId: string,
  uid: string,
  itemId: string,
  input: StockItemInput,
  existingItem?: StockItemDoc,
): void {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error('Item name cannot be empty.');
  const state = readDemoState();
  const fam = state.families[familyId];
  const item = fam?.stockItems?.[itemId];
  if (!fam || !item) return;

  const nowMs = Date.now();
  const isStocked = input.stockState === 'in_stock';
  const ownerUid = existingItem?.createdByUid || item.createdByUid || uid;

  item.name = name;
  item.criteriaId = input.criteriaId.trim().slice(0, 64) || 'general';
  item.visibility = input.visibility;
  item.participantUids = normalizeParticipantUids(input.visibility, ownerUid, [
    uid,
    ...input.participantUids,
  ]);
  item.stockState = input.stockState;
  item.unitLabel = input.unitLabel?.trim().slice(0, 40) || null;
  item.requestNote = isStocked ? null : input.requestNote?.trim().slice(0, 140) || null;
  item.urgency = isStocked ? 'normal' : input.urgency;
  item.isTrackedStaple = Boolean(input.isTrackedStaple);
  item.updatedMs = nowMs;

  if (input.stockState === 'requested') {
    if (item.requestedByUid === null || existingItem?.stockState !== 'requested') {
      item.requestedByUid = uid;
    }
  } else if (input.stockState === 'low') {
    item.requestedByUid = null;
  } else {
    item.requestedByUid = null;
    item.claimedByUid = null;
    item.lastRestockedByUid = uid;
    item.lastRestockedMs = nowMs;
  }
  writeDemoState(state);
}

export function demoSetStockItemState(
  familyId: string,
  uid: string,
  itemId: string,
  nextState: StockState,
  options?: { urgency?: StockUrgency; note?: string | null },
): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  const item = fam?.stockItems?.[itemId];
  if (!fam || !item) return;
  const nowMs = Date.now();
  item.stockState = nextState;
  item.updatedMs = nowMs;

  if (nextState === 'requested') {
    item.requestedByUid = uid;
    if (options?.urgency) item.urgency = options.urgency;
    if (options?.note !== undefined) item.requestNote = options.note?.trim().slice(0, 140) || null;
  } else if (nextState === 'low') {
    item.requestedByUid = null;
    if (options?.urgency) item.urgency = options.urgency;
    if (options?.note !== undefined) item.requestNote = options.note?.trim().slice(0, 140) || null;
  } else {
    item.requestedByUid = null;
    item.claimedByUid = null;
    item.requestNote = null;
    item.urgency = 'normal';
    item.lastRestockedByUid = uid;
    item.lastRestockedMs = nowMs;
  }
  writeDemoState(state);
}

export function demoClaimStockItem(
  familyId: string,
  uid: string,
  itemId: string,
  claimed: boolean,
): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  const item = fam?.stockItems?.[itemId];
  if (!fam || !item) return;
  item.claimedByUid = claimed ? uid : null;
  item.updatedMs = Date.now();
  writeDemoState(state);
}

export function demoDeleteStockItem(familyId: string, itemId: string): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam?.stockItems?.[itemId]) return;
  delete fam.stockItems[itemId];
  writeDemoState(state);
}

export function demoCreateRoutineTemplate(
  familyId: string,
  uid: string,
  input: RoutineTemplateInput,
): string {
  const title = input.title.trim().slice(0, 80);
  if (!title) throw new Error('Routine title is required.');
  const items = sanitizeRoutineItems(input.items);
  if (items.length === 0) throw new Error('Add at least one checklist step.');

  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) throw new Error('Family group not found.');
  const routineTemplates = fam.routineTemplates ?? {};
  const nowMs = Date.now();
  const id = `tpl_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const useReassign =
    input.holidayBehavior.mode === 'reassign' && Boolean(input.holidayBehavior.backupUid);

  routineTemplates[id] = {
    id,
    title,
    criteriaId: input.criteriaId.trim().slice(0, 64) || 'general',
    visibility: input.visibility,
    participantUids: normalizeParticipantUids(input.visibility, uid, input.participantUids),
    schedule: {
      frequency: input.schedule.frequency,
      daysOfWeek: input.schedule.daysOfWeek ? [...input.schedule.daysOfWeek] : null,
      dueTimeLocal: normalizeDueTimeLocal(input.schedule.dueTimeLocal),
    },
    items,
    assigneeUids: Array.from(new Set(input.assigneeUids)).slice(0, 20),
    holidayBehavior: {
      mode: useReassign ? 'reassign' : 'skip',
      backupUid: useReassign ? input.holidayBehavior.backupUid : null,
    },
    isCriticalHealth: Boolean(input.isCriticalHealth),
    archived: false,
    createdByUid: uid,
    createdMs: nowMs,
    updatedMs: nowMs,
  };
  fam.routineTemplates = routineTemplates;
  writeDemoState(state);
  return id;
}

export function demoUpdateRoutineTemplate(
  familyId: string,
  uid: string,
  templateId: string,
  updates: RoutineTemplateInput & { archived?: boolean },
  existingTemplate?: RoutineTemplateDoc,
): void {
  const title = updates.title.trim().slice(0, 80);
  if (!title) throw new Error('Routine title cannot be empty.');
  const items = sanitizeRoutineItems(updates.items);
  if (items.length === 0) throw new Error('Add at least one checklist step.');

  const state = readDemoState();
  const fam = state.families[familyId];
  const target = fam?.routineTemplates?.[templateId];
  if (!fam || !target) return;

  const useReassign =
    updates.holidayBehavior.mode === 'reassign' && Boolean(updates.holidayBehavior.backupUid);
  const ownerUid = existingTemplate?.createdByUid || target.createdByUid || uid;

  target.title = title;
  target.criteriaId = updates.criteriaId.trim().slice(0, 64) || 'general';
  target.visibility = updates.visibility;
  target.participantUids = normalizeParticipantUids(updates.visibility, ownerUid, [
    uid,
    ...updates.participantUids,
  ]);
  target.schedule = {
    frequency: updates.schedule.frequency,
    daysOfWeek: updates.schedule.daysOfWeek ? [...updates.schedule.daysOfWeek] : null,
    dueTimeLocal: normalizeDueTimeLocal(updates.schedule.dueTimeLocal),
  };
  target.items = items;
  target.assigneeUids = Array.from(new Set(updates.assigneeUids)).slice(0, 20);
  target.holidayBehavior = {
    mode: useReassign ? 'reassign' : 'skip',
    backupUid: useReassign ? updates.holidayBehavior.backupUid : null,
  };
  target.isCriticalHealth = Boolean(updates.isCriticalHealth);
  target.archived = Boolean(updates.archived);
  target.updatedMs = Date.now();

  const todayKey = getCycleKeyForSchedule(target.schedule.frequency, getTodayCalendarDate());
  const runId = getRoutineRunDocId(templateId, todayKey);
  if (fam.routineRuns?.[runId]) {
    fam.routineRuns[runId].visibility = target.visibility;
    fam.routineRuns[runId].participantUids = [...target.participantUids];
  }

  writeDemoState(state);
}

export function demoSetRoutineTemplateArchived(
  familyId: string,
  templateId: string,
  archived: boolean,
): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  const target = fam?.routineTemplates?.[templateId];
  if (!fam || !target) return;
  target.archived = Boolean(archived);
  target.updatedMs = Date.now();
  writeDemoState(state);
}

export function demoDeleteRoutineTemplate(familyId: string, templateId: string): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam?.routineTemplates?.[templateId]) return;
  delete fam.routineTemplates[templateId];
  writeDemoState(state);
}

export function demoToggleRoutineRunItem(
  familyId: string,
  uid: string,
  params: {
    template: RoutineTemplateDoc;
    cycleKey: string;
    existingRun?: RoutineRunDoc | null;
    effectiveAssigneeUids: string[];
    skippedReason: 'holiday' | null;
    itemId: string;
    completed: boolean;
  },
): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) return;
  const runs = fam.routineRuns ?? {};
  const runId = getRoutineRunDocId(params.template.id, params.cycleKey);
  const nowMs = Date.now();

  const existing = runs[runId];
  const validStepIds = new Set(params.template.items.map((i) => i.id));
  const completedSet = new Set((existing?.completedItemIds ?? []).filter((id) => validStepIds.has(id)));
  const nextChecks: Record<string, { byUid: string; atMs: number }> = {};
  for (const [k, v] of Object.entries(existing?.itemChecks ?? {})) {
    if (validStepIds.has(k)) nextChecks[k] = v;
  }

  if (params.completed) {
    completedSet.add(params.itemId);
    nextChecks[params.itemId] = { byUid: uid, atMs: nowMs };
  } else {
    completedSet.delete(params.itemId);
    delete nextChecks[params.itemId];
  }

  runs[runId] = {
    id: runId,
    templateId: params.template.id,
    cycleKey: params.cycleKey,
    visibility: params.template.visibility,
    participantUids:
      params.template.visibility === 'family' ? [] : [...params.template.participantUids],
    effectiveAssigneeUids: params.effectiveAssigneeUids.slice(0, 20),
    completedItemIds: Array.from(completedSet),
    itemChecks: nextChecks,
    skippedReason: params.skippedReason,
    updatedMs: nowMs,
  };
  fam.routineRuns = runs;
  writeDemoState(state);
}

export function demoResetRoutineRunCycle(
  familyId: string,
  _uid: string,
  params: {
    template: RoutineTemplateDoc;
    cycleKey: string;
    effectiveAssigneeUids: string[];
  },
): void {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) return;
  const runs = fam.routineRuns ?? {};
  const runId = getRoutineRunDocId(params.template.id, params.cycleKey);
  runs[runId] = {
    id: runId,
    templateId: params.template.id,
    cycleKey: params.cycleKey,
    visibility: params.template.visibility,
    participantUids:
      params.template.visibility === 'family' ? [] : [...params.template.participantUids],
    effectiveAssigneeUids: params.effectiveAssigneeUids.slice(0, 20),
    completedItemIds: [],
    itemChecks: {},
    skippedReason: null,
    updatedMs: Date.now(),
  };
  fam.routineRuns = runs;
  writeDemoState(state);
}

export type DemoInviteDocShape = InviteCodeDoc;
