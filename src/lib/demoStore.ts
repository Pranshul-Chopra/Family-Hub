import type { Timestamp } from 'firebase/firestore';
import type {
  AvailabilityState,
  FamilyDoc,
  FamilyMemberDoc,
  InviteCodeDoc,
  InvitePreview,
  MemberHolidayInput,
  MemberRole,
  MemberStatusInput,
  UserIndexDoc,
} from '../types/family.ts';
import { addDaysToCalendarDate, getTodayCalendarDate } from './statusHelpers.ts';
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

interface StoredFamily {
  id: string;
  name: string;
  createdByUid: string;
  activeInviteCode: string | null;
  createdMs: number;
  updatedMs: number;
  members: Record<string, StoredMember>;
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

const STORAGE_KEY = 'familyHub_demoState_v2';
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
): { family: (FamilyDoc & { id: string }) | null; members: FamilyMemberDoc[]; denied: boolean } {
  const state = readDemoState();
  const fam = state.families[familyId];
  if (!fam) {
    return { family: null, members: [], denied: false };
  }
  if (!fam.members[viewerUid]) {
    return { family: null, members: [], denied: true };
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

  state.families[familyId] = {
    id: familyId,
    name,
    createdByUid: persona.uid,
    activeInviteCode: code,
    createdMs: now,
    updatedMs: now,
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

export type DemoInviteDocShape = InviteCodeDoc;
