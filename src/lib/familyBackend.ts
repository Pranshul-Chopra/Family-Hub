import type { User } from 'firebase/auth';
import type {
  CriteriaInput,
  InvitePreview,
  MemberHolidayInput,
  MemberRole,
  MemberStatusInput,
  StockItemInput,
  StockState,
  StockUrgency,
} from '../types/family';
import {
  claimStockItem,
  createCriteria,
  createFamilyGroup,
  createStockItem,
  deleteStockItem,
  ensureDefaultCriteria,
  joinFamilyWithCode,
  leaveFamilyGroup,
  lookupInviteCode,
  removeFamilyMember,
  renameFamilyGroup,
  resetInviteLink,
  setStockItemState,
  updateCriteria,
  updateMemberRole,
  updateMyHoliday,
  updateMyStatus,
  updateStockItemDetails,
} from './familyService';
import {
  demoClaimStockItem,
  demoCreateCriteria,
  demoCreateFamilyGroup,
  demoCreateStockItem,
  demoDeleteStockItem,
  demoEnsureDefaultCriteria,
  demoJoinFamilyWithCode,
  demoLeaveFamilyGroup,
  demoLookupInviteCode,
  demoRemoveFamilyMember,
  demoRenameFamilyGroup,
  demoResetInviteLink,
  demoSetStockItemState,
  demoUpdateCriteria,
  demoUpdateMemberRole,
  demoUpdateMyHoliday,
  demoUpdateMyStatus,
  demoUpdateStockItemDetails,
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
  ensureDefaultCriteria: (familyId: string) => Promise<void>;
  createCriteria: (familyId: string, input: CriteriaInput, sortOrder?: number) => Promise<string>;
  updateCriteria: (
    familyId: string,
    criteriaId: string,
    updates: Partial<CriteriaInput> & { archived?: boolean },
  ) => Promise<void>;
  createStockItem: (familyId: string, input: StockItemInput) => Promise<string>;
  updateStockItemDetails: (familyId: string, itemId: string, input: StockItemInput) => Promise<void>;
  setStockItemState: (
    familyId: string,
    itemId: string,
    nextState: StockState,
    options?: { urgency?: StockUrgency; note?: string | null },
  ) => Promise<void>;
  claimStockItem: (familyId: string, itemId: string, claimed: boolean) => Promise<void>;
  deleteStockItem: (familyId: string, itemId: string) => Promise<void>;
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
    ensureDefaultCriteria: (familyId) => ensureDefaultCriteria(familyId, user.uid),
    createCriteria: (familyId, input, sortOrder) => createCriteria(familyId, user.uid, input, sortOrder),
    updateCriteria,
    createStockItem: (familyId, input) => createStockItem(familyId, user.uid, input),
    updateStockItemDetails: (familyId, itemId, input) =>
      updateStockItemDetails(familyId, user.uid, itemId, input),
    setStockItemState: (familyId, itemId, nextState, options) =>
      setStockItemState(familyId, user.uid, itemId, nextState, options),
    claimStockItem: (familyId, itemId, claimed) => claimStockItem(familyId, user.uid, itemId, claimed),
    deleteStockItem,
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
    ensureDefaultCriteria: async (familyId) => demoEnsureDefaultCriteria(familyId, persona.uid),
    createCriteria: async (familyId, input, sortOrder) =>
      demoCreateCriteria(familyId, persona.uid, input, sortOrder),
    updateCriteria: async (familyId, criteriaId, updates) =>
      demoUpdateCriteria(familyId, criteriaId, updates),
    createStockItem: async (familyId, input) => demoCreateStockItem(familyId, persona.uid, input),
    updateStockItemDetails: async (familyId, itemId, input) =>
      demoUpdateStockItemDetails(familyId, persona.uid, itemId, input),
    setStockItemState: async (familyId, itemId, nextState, options) =>
      demoSetStockItemState(familyId, persona.uid, itemId, nextState, options),
    claimStockItem: async (familyId, itemId, claimed) =>
      demoClaimStockItem(familyId, persona.uid, itemId, claimed),
    deleteStockItem: async (familyId, itemId) => demoDeleteStockItem(familyId, itemId),
  };
}
