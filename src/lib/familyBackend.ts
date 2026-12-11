import type { User } from 'firebase/auth';
import type {
  CriteriaInput,
  InvitePreview,
  MemberHolidayInput,
  MemberRole,
  MemberStatusInput,
  RoutineRunDoc,
  RoutineTemplateDoc,
  RoutineTemplateInput,
  StockItemDoc,
  StockItemInput,
  StockState,
  StockUrgency,
} from '../types/family';
import {
  claimStockItem,
  createCriteria,
  createFamilyGroup,
  createRoutineTemplate,
  createStockItem,
  deleteRoutineTemplate,
  deleteStockItem,
  ensureDefaultCriteria,
  joinFamilyWithCode,
  leaveFamilyGroup,
  lookupInviteCode,
  removeFamilyMember,
  renameFamilyGroup,
  resetInviteLink,
  resetRoutineRunCycle,
  setRoutineTemplateArchived,
  setStockItemState,
  toggleRoutineRunItem,
  updateCriteria,
  updateMemberRole,
  updateMyHoliday,
  updateMyStatus,
  updateRoutineTemplate,
  updateStockItemDetails,
} from './familyService';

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
  updateStockItemDetails: (
    familyId: string,
    itemId: string,
    input: StockItemInput,
    existingItem?: StockItemDoc,
  ) => Promise<void>;
  setStockItemState: (
    familyId: string,
    itemId: string,
    nextState: StockState,
    options?: { urgency?: StockUrgency; note?: string | null },
  ) => Promise<void>;
  claimStockItem: (familyId: string, itemId: string, claimed: boolean) => Promise<void>;
  deleteStockItem: (familyId: string, itemId: string) => Promise<void>;
  createRoutineTemplate: (familyId: string, input: RoutineTemplateInput) => Promise<string>;
  updateRoutineTemplate: (
    familyId: string,
    templateId: string,
    updates: RoutineTemplateInput & { archived?: boolean },
    existingTemplate?: RoutineTemplateDoc,
  ) => Promise<void>;
  setRoutineTemplateArchived: (
    familyId: string,
    templateId: string,
    archived: boolean,
  ) => Promise<void>;
  deleteRoutineTemplate: (familyId: string, templateId: string) => Promise<void>;
  toggleRoutineRunItem: (
    familyId: string,
    params: {
      template: RoutineTemplateDoc;
      cycleKey: string;
      existingRun?: RoutineRunDoc | null;
      effectiveAssigneeUids: string[];
      skippedReason: 'holiday' | null;
      itemId: string;
      completed: boolean;
    },
  ) => Promise<void>;
  resetRoutineRunCycle: (
    familyId: string,
    params: {
      template: RoutineTemplateDoc;
      cycleKey: string;
      effectiveAssigneeUids: string[];
    },
  ) => Promise<void>;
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
    updateStockItemDetails: (familyId, itemId, input, existingItem) =>
      updateStockItemDetails(familyId, user.uid, itemId, input, existingItem),
    setStockItemState: (familyId, itemId, nextState, options) =>
      setStockItemState(familyId, user.uid, itemId, nextState, options),
    claimStockItem: (familyId, itemId, claimed) => claimStockItem(familyId, user.uid, itemId, claimed),
    deleteStockItem,
    createRoutineTemplate: (familyId, input) => createRoutineTemplate(familyId, user.uid, input),
    updateRoutineTemplate: (familyId, templateId, updates, existingTemplate) =>
      updateRoutineTemplate(familyId, user.uid, templateId, updates, existingTemplate),
    setRoutineTemplateArchived,
    deleteRoutineTemplate,
    toggleRoutineRunItem: (familyId, params) => toggleRoutineRunItem(familyId, user.uid, params),
    resetRoutineRunCycle: (familyId, params) => resetRoutineRunCycle(familyId, user.uid, params),
  };
}
