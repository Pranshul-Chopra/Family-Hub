import type { FamilyActions } from './familyBackend';
import {
  DEMO_PERSONAS,
  demoClaimStockItem,
  demoClearActiveFamily,
  demoCreateCriteria,
  demoCreateFamilyGroup,
  demoCreateRoutineTemplate,
  demoCreateStockItem,
  demoDeleteRoutineTemplate,
  demoDeleteStockItem,
  demoEnsureDefaultCriteria,
  demoJoinFamilyWithCode,
  demoLeaveFamilyGroup,
  demoLookupInviteCode,
  demoRemoveFamilyMember,
  demoRenameFamilyGroup,
  demoResetInviteLink,
  demoResetRoutineRunCycle,
  demoSetRoutineTemplateArchived,
  demoSetStockItemState,
  demoToggleRoutineRunItem,
  demoTouchPresence,
  demoUpdateCriteria,
  demoUpdateMemberRole,
  demoUpdateMyHoliday,
  demoUpdateMyStatus,
  demoUpdateRoutineTemplate,
  demoUpdateStockItemDetails,
  getDemoFamilySnapshot,
  getDemoUserIndex,
  resetDemoState,
  subscribeDemoChanges,
  type DemoPersona,
} from './demoStore';

export {
  DEMO_PERSONAS,
  demoClearActiveFamily,
  demoTouchPresence,
  getDemoFamilySnapshot,
  getDemoUserIndex,
  resetDemoState,
  subscribeDemoChanges,
  type DemoPersona,
};

/** Adapts demoStore actions behind the FamilyActions interface so live builds lazy-load demo code. */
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
    updateStockItemDetails: async (familyId, itemId, input, existingItem) =>
      demoUpdateStockItemDetails(familyId, persona.uid, itemId, input, existingItem),
    setStockItemState: async (familyId, itemId, nextState, options) =>
      demoSetStockItemState(familyId, persona.uid, itemId, nextState, options),
    claimStockItem: async (familyId, itemId, claimed) =>
      demoClaimStockItem(familyId, persona.uid, itemId, claimed),
    deleteStockItem: async (familyId, itemId) => demoDeleteStockItem(familyId, itemId),
    createRoutineTemplate: async (familyId, input) =>
      demoCreateRoutineTemplate(familyId, persona.uid, input),
    updateRoutineTemplate: async (familyId, templateId, updates, existingTemplate) =>
      demoUpdateRoutineTemplate(familyId, persona.uid, templateId, updates, existingTemplate),
    setRoutineTemplateArchived: async (familyId, templateId, archived) =>
      demoSetRoutineTemplateArchived(familyId, templateId, archived),
    deleteRoutineTemplate: async (familyId, templateId) =>
      demoDeleteRoutineTemplate(familyId, templateId),
    toggleRoutineRunItem: async (familyId, params) =>
      demoToggleRoutineRunItem(familyId, persona.uid, params),
    resetRoutineRunCycle: async (familyId, params) =>
      demoResetRoutineRunCycle(familyId, persona.uid, params),
  };
}
