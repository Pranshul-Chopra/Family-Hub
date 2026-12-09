import type { Timestamp } from 'firebase/firestore';

export type MemberRole = 'admin' | 'member';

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
}

export interface InvitePreview {
  code: string;
  familyId: string;
  familyName: string;
  active: boolean;
  expired: boolean;
}
