import type { Timestamp } from 'firebase/firestore';

export type MemberRole = 'admin' | 'member';

export type AvailabilityState = 'available' | 'busy' | 'away' | 'health' | 'holiday' | 'dnd';

export interface MemberStatus {
  availability: AvailabilityState;
  emoji: string;
  label: string;
  note: string | null;
  etaAt: Timestamp | null;
  expiresAt: Timestamp | null;
  updatedAt: Timestamp;
}

export interface MemberHoliday {
  active: boolean;
  startDate: string | null;
  endDate: string | null;
  label: string | null;
  updatedAt: Timestamp;
}

export interface MemberStatusInput {
  availability: AvailabilityState;
  emoji: string;
  label: string;
  note: string | null;
  etaMinutes: number | null;
  expiresInHours: number | null;
  expiresAtEndOfDay?: boolean;
}

export interface MemberHolidayInput {
  active: boolean;
  startDate: string | null;
  endDate: string | null;
  label: string | null;
}

export interface UserIndexDoc {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  activeFamilyId: string | null;
  updatedAt: Timestamp;
}

export interface FamilyDoc {
  name: string;
  createdByUid: string;
  activeInviteCode: string | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface InviteCodeDoc {
  code: string;
  familyId: string;
  familyName: string;
  active: boolean;
  createdByUid: string;
  createdAt: Timestamp;
  expiresAt: Timestamp;
}

export interface FamilyMemberDoc {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
  role: MemberRole;
  joinedWithCode: string | null;
  deviceLabel: string;
  lastSeenAt: Timestamp;
  joinedAt: Timestamp;
  updatedAt: Timestamp;
  currentStatus?: MemberStatus | null;
  holiday?: MemberHoliday | null;
}

export interface InvitePreview {
  code: string;
  familyId: string;
  familyName: string;
  active: boolean;
  expired: boolean;
}

export type StockState = 'in_stock' | 'low' | 'requested';

export type StockUrgency = 'normal' | 'urgent';

export type ItemVisibility = 'family' | 'private';

export interface CriteriaDoc {
  id: string;
  name: string;
  emoji: string;
  accentColor: string;
  isBuiltIn: boolean;
  archived: boolean;
  sortOrder: number;
  createdByUid: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface CriteriaInput {
  name: string;
  emoji: string;
  accentColor: string;
}

export interface StockItemDoc {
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
  lastRestockedAt: Timestamp | null;
  createdByUid: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface StockItemInput {
  name: string;
  criteriaId: string;
  visibility: ItemVisibility;
  participantUids: string[];
  stockState: StockState;
  unitLabel: string | null;
  requestNote: string | null;
  urgency: StockUrgency;
  isTrackedStaple: boolean;
}
