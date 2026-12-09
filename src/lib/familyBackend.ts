import type { User } from 'firebase/auth';
import type {
  InvitePreview,
  MemberHolidayInput,
  MemberRole,
  MemberStatusInput,
} from '../types/family';
import {
  createFamilyGroup,
  joinFamilyWithCode,
  leaveFamilyGroup,
  lookupInviteCode,
  removeFamilyMember,
  renameFamilyGroup,
  resetInviteLink,
  updateMemberRole,
  updateMyHoliday,
  updateMyStatus,
} from './familyService';
import {
  demoCreateFamilyGroup,
  demoJoinFamilyWithCode,
  demoLeaveFamilyGroup,
  demoLookupInviteCode,
  demoRemoveFamilyMember,
  demoRenameFamilyGroup,
  demoResetInviteLink,
  demoUpdateMemberRole,
  demoUpdateMyHoliday,
  demoUpdateMyStatus,
  type DemoPersona,
} from './demoStore';

export interface ActiveUserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string | null;
}

export interface FamilyActions {
  lookupInviteCode: (rawCode: string) => Promise<InvitePreview | null>;
  createFamilyGroup: (familyName: string) => Promise<string>;
  joinFamilyWithCode: (rawCode: string) => Promise<string>;
  resetInviteLink: (familyId: string, familyName: string, oldCode: string | null) => Promise<string>;
  renameFamilyGroup: (
    familyId: string,
    newName: string,
    activeInviteCode: string | null,
  ) => Promise<void>;
  updateMemberRole: (familyId: string, targetUid: string, role: MemberRole) => Promise<void>;
  removeFamilyMember: (familyId: string, targetUid: string) => Promise<void>;
  leaveFamilyGroup: (
    familyId: string,
    activeInviteCode: string | null,
    isLastMember: boolean,
  ) => Promise<void>;
  updateMyStatus: (familyId: string, input: MemberStatusInput | null) => Promise<void>;
  updateMyHoliday: (familyId: string, input: MemberHolidayInput) => Promise<void>;
}

export function createFirebaseFamilyActions(user: User): FamilyActions {
  return {
    lookupInviteCode,
    createFamilyGroup: (name) => createFamilyGroup(user, name),
    joinFamilyWithCode: (code) => joinFamilyWithCode(user, code),
    resetInviteLink: (familyId, familyName, oldCode) =>
      resetInviteLink(familyId, familyName, oldCode, user.uid),
    renameFamilyGroup,
    updateMemberRole,
    removeFamilyMember,
    leaveFamilyGroup: (familyId, activeInviteCode, isLastMember) =>
      leaveFamilyGroup(familyId, user.uid, activeInviteCode, isLastMember),
    updateMyStatus: (familyId, input) => updateMyStatus(familyId, user.uid, input),
    updateMyHoliday: (familyId, input) => updateMyHoliday(familyId, user.uid, input),
  };
}

export function createDemoFamilyActions(persona: DemoPersona): FamilyActions {
  return {
    lookupInviteCode: async (code) => demoLookupInviteCode(code),
    createFamilyGroup: async (name) => demoCreateFamilyGroup(persona, name),
    joinFamilyWithCode: async (code) => demoJoinFamilyWithCode(persona, code),
    resetInviteLink: async (familyId) => demoResetInviteLink(familyId, persona.uid),
    renameFamilyGroup: async (familyId, newName) => demoRenameFamilyGroup(familyId, newName),
    updateMemberRole: async (familyId, targetUid, role) =>
      demoUpdateMemberRole(familyId, targetUid, role),
    removeFamilyMember: async (familyId, targetUid) => demoRemoveFamilyMember(familyId, targetUid),
    leaveFamilyGroup: async (familyId) => demoLeaveFamilyGroup(familyId, persona.uid),
    updateMyStatus: async (familyId, input) => demoUpdateMyStatus(familyId, persona.uid, input),
    updateMyHoliday: async (familyId, input) => demoUpdateMyHoliday(familyId, persona.uid, input),
  };
}
