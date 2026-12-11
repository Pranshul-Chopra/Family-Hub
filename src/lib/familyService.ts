import type { User } from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
  CriteriaDoc,
  CriteriaInput,
  FamilyDoc,
  FamilyMemberDoc,
  InviteCodeDoc,
  InvitePreview,
  MemberHolidayInput,
  MemberRole,
  MemberStatusInput,
  RoutineItemCheckEntry,
  RoutineRunDoc,
  RoutineTemplateDoc,
  RoutineTemplateInput,
  StockItemDoc,
  StockItemInput,
  StockState,
  StockUrgency,
  UserIndexDoc,
} from '../types/family';
import {
  getActiveRoutineCycleKeys,
  getCycleKeyForSchedule,
  getRoutineRunDocId,
  mergeRoutineSnapshots,
  normalizeDueTimeLocal,
  sanitizeRoutineItems,
  sortRoutineTemplates,
} from './routineHelpers';
import { getTodayCalendarDate } from './statusHelpers';
import {
  BUILT_IN_CRITERIA_DEFS,
  mergeStockSnapshots,
  normalizeParticipantUids,
  sanitizeHexColor,
  sortCriteriaList,
} from './stockHelpers';
import { generateInviteCode, normalizeInviteCode, safeHttpsUrl } from './validation';

const INVITE_TTL_DAYS = 30;

function requireDb() {
  if (!db) {
    throw new Error('Firebase is not configured yet.');
  }
  return db;
}

async function commitOfflineFriendly(promise: Promise<void>): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    // Firestore persists local writes in IndexedDB and syncs automatically when reconnected.
    void promise.catch((err) => {
      console.warn('Queued offline Firestore write failed when syncing:', err);
    });
    return;
  }
  await promise;
}

export function detectDeviceLabel(): string {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'Web Device';
  }
  const ua = navigator.userAgent || '';
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;

  let os = 'Web';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Macintosh/i.test(ua)) os = 'Mac';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (isStandalone) browser = 'Installed App';
  else if (/Edg/i.test(ua)) browser = 'Edge';
  else if (/CriOS|Chrome/i.test(ua)) browser = 'Chrome';
  else if (/FxiOS|Firefox/i.test(ua)) browser = 'Firefox';
  else if (/Safari/i.test(ua)) browser = 'Safari';

  return `${os} · ${browser}`.slice(0, 50);
}

function resolveDisplayName(user: User): string {
  const raw = user.displayName?.trim() || user.email?.split('@')[0] || 'Family Member';
  return raw.slice(0, 60);
}

function makeExpiryTimestamp(): Timestamp {
  return Timestamp.fromMillis(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
}

export async function ensureUserIndex(user: User): Promise<UserIndexDoc> {
  const database = requireDb();
  const userRef = doc(database, 'users', user.uid);
  const snap = await getDoc(userRef);
  const safeName = resolveDisplayName(user);
  const email = (user.email ?? '').slice(0, 120);
  const photoURL = safeHttpsUrl(user.photoURL);

  if (!snap.exists()) {
    const newDoc = {
      uid: user.uid,
      email,
      displayName: safeName,
      photoURL,
      activeFamilyId: null,
      updatedAt: serverTimestamp(),
    };
    await setDoc(userRef, newDoc);
    return {
      ...newDoc,
      updatedAt: Timestamp.now(),
    };
  }

  await updateDoc(userRef, {
    email,
    displayName: safeName,
    photoURL,
    updatedAt: serverTimestamp(),
  });

  const data = snap.data() as UserIndexDoc;
  return {
    ...data,
    email,
    displayName: safeName,
    photoURL,
  };
}

export function subscribeUserIndex(
  uid: string,
  onData: (userDoc: UserIndexDoc | null) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const database = requireDb();
  let confirmedFamilyId: string | null = null;
  let hasDeliveredInitial = false;
  let lastEmittedKey = '';

  return onSnapshot(
    doc(database, 'users', uid),
    { includeMetadataChanges: true },
    (snap) => {
      const data = snap.exists() ? (snap.data() as UserIndexDoc) : null;
      const nextFamilyId = data?.activeFamilyId ?? null;

      // Never trigger family group listeners from an uncommitted local batch write
      // (such as joinFamilyWithCode/createFamilyGroup) before the server commits members/{uid}.
      if (snap.metadata.hasPendingWrites && nextFamilyId !== null && nextFamilyId !== confirmedFamilyId) {
        return;
      }

      if (!snap.metadata.hasPendingWrites) {
        confirmedFamilyId = nextFamilyId;
      }

      const emitKey = data
        ? `${nextFamilyId ?? 'null'}|${data.displayName}|${data.email}|${data.photoURL ?? ''}`
        : 'null';
      if (hasDeliveredInitial && emitKey === lastEmittedKey) {
        return;
      }
      hasDeliveredInitial = true;
      lastEmittedKey = emitKey;
      onData(data);
    },
    onError,
  );
}

export async function verifyIsFamilyMemberFromServer(
  familyId: string,
  uid: string,
): Promise<'member' | 'removed' | 'unknown'> {
  const database = requireDb();
  try {
    const snap = await getDocFromServer(doc(database, 'families', familyId, 'members', uid));
    return snap.exists() ? 'member' : 'removed';
  } catch (err) {
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      String((err as { code: unknown }).code) === 'permission-denied'
    ) {
      return 'removed';
    }
    return 'unknown';
  }
}

export async function clearActiveFamily(
  uid: string,
  expectedFamilyId?: string,
): Promise<void> {
  const database = requireDb();
  const userRef = doc(database, 'users', uid);
  if (expectedFamilyId) {
    const snap = await getDoc(userRef);
    if (!snap.exists()) return;
    const current = snap.data() as UserIndexDoc;
    if (current.activeFamilyId !== expectedFamilyId) {
      return;
    }
  }
  await updateDoc(userRef, {
    activeFamilyId: null,
    updatedAt: serverTimestamp(),
  });
}

export async function lookupInviteCode(rawCode: string): Promise<InvitePreview | null> {
  const database = requireDb();
  const code = normalizeInviteCode(rawCode);
  if (code.length !== 8) return null;

  const snap = await getDoc(doc(database, 'inviteCodes', code));
  if (!snap.exists()) return null;

  const data = snap.data() as InviteCodeDoc;
  const expired = data.expiresAt.toMillis() <= Date.now();
  return {
    code: data.code,
    familyId: data.familyId,
    familyName: data.familyName,
    active: data.active,
    expired,
  };
}

export async function createFamilyGroup(user: User, rawFamilyName: string): Promise<string> {
  const database = requireDb();
  const familyName = rawFamilyName.trim().slice(0, 60);
  if (!familyName) throw new Error('Family name is required.');

  const familyRef = doc(collection(database, 'families'));
  const inviteCode = generateInviteCode();
  const safeName = resolveDisplayName(user);
  const email = (user.email ?? '').slice(0, 120);
  const photoURL = safeHttpsUrl(user.photoURL);

  const batch = writeBatch(database);

  batch.set(familyRef, {
    name: familyName,
    createdByUid: user.uid,
    activeInviteCode: inviteCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(database, 'families', familyRef.id, 'members', user.uid), {
    uid: user.uid,
    displayName: safeName,
    email,
    photoURL,
    role: 'admin' satisfies MemberRole,
    joinedWithCode: null,
    deviceLabel: detectDeviceLabel(),
    lastSeenAt: serverTimestamp(),
    joinedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(database, 'inviteCodes', inviteCode), {
    code: inviteCode,
    familyId: familyRef.id,
    familyName,
    active: true,
    createdByUid: user.uid,
    createdAt: serverTimestamp(),
    expiresAt: makeExpiryTimestamp(),
  });

  for (const def of BUILT_IN_CRITERIA_DEFS) {
    batch.set(doc(database, 'families', familyRef.id, 'criteria', def.id), {
      name: def.name,
      emoji: def.emoji,
      accentColor: def.accentColor,
      isBuiltIn: true,
      archived: false,
      sortOrder: def.sortOrder,
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // Commit family, admin member, invite, default topics, and users pointer in one atomic batch.
  batch.set(doc(database, 'users', user.uid), {
    uid: user.uid,
    email,
    displayName: safeName,
    photoURL,
    activeFamilyId: familyRef.id,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();

  return familyRef.id;
}

export async function joinFamilyWithCode(user: User, rawCode: string): Promise<string> {
  const database = requireDb();
  const preview = await lookupInviteCode(rawCode);
  if (!preview) {
    throw new Error('Invite code not found. Double-check the link with your family admin.');
  }
  if (!preview.active) {
    throw new Error('This invite link was reset by a group admin. Ask for the latest link.');
  }
  if (preview.expired) {
    throw new Error('This invite link has expired. Ask a group admin to reset and share a fresh link.');
  }

  const safeName = resolveDisplayName(user);
  const email = (user.email ?? '').slice(0, 120);
  const photoURL = safeHttpsUrl(user.photoURL);

  const memberRef = doc(database, 'families', preview.familyId, 'members', user.uid);
  let alreadyMember = false;
  try {
    const existingMemberSnap = await getDocFromServer(memberRef);
    alreadyMember = existingMemberSnap.exists();
  } catch {
    alreadyMember = false;
  }

  const batch = writeBatch(database);
  if (alreadyMember) {
    batch.update(memberRef, {
      displayName: safeName,
      photoURL,
      deviceLabel: detectDeviceLabel(),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.set(memberRef, {
      uid: user.uid,
      displayName: safeName,
      email,
      photoURL,
      role: 'member' satisfies MemberRole,
      joinedWithCode: preview.code,
      deviceLabel: detectDeviceLabel(),
      lastSeenAt: serverTimestamp(),
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(database, 'users', user.uid), {
    uid: user.uid,
    email,
    displayName: safeName,
    photoURL,
    activeFamilyId: preview.familyId,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();

  return preview.familyId;
}

export function subscribeFamily(
  familyId: string,
  onData: (family: (FamilyDoc & { id: string }) | null) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const database = requireDb();
  return onSnapshot(
    doc(database, 'families', familyId),
    (snap) => {
      if (!snap.exists()) {
        // Never clear activeFamilyId based solely on an uncached offline/initial miss.
        if (snap.metadata.fromCache) return;
        onData(null);
        return;
      }
      onData({ id: snap.id, ...(snap.data() as FamilyDoc) });
    },
    onError,
  );
}

export function subscribeFamilyMembers(
  familyId: string,
  onData: (members: FamilyMemberDoc[], fromCache: boolean) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const database = requireDb();
  const q = query(
    collection(database, 'families', familyId, 'members'),
    orderBy('role', 'asc'),
    orderBy('joinedAt', 'asc'),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as FamilyMemberDoc);
      onData(list, snapshot.metadata.fromCache);
    },
    onError,
  );
}

export async function touchDevicePresence(familyId: string, user: User): Promise<void> {
  const database = requireDb();
  await updateDoc(doc(database, 'families', familyId, 'members', user.uid), {
    displayName: resolveDisplayName(user),
    photoURL: safeHttpsUrl(user.photoURL),
    deviceLabel: detectDeviceLabel(),
    lastSeenAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function resetInviteLink(
  familyId: string,
  familyName: string,
  oldCode: string | null,
  adminUid: string,
): Promise<string> {
  const database = requireDb();
  const newCode = generateInviteCode();
  const batch = writeBatch(database);

  if (oldCode) {
    batch.update(doc(database, 'inviteCodes', oldCode), {
      active: false,
    });
  }

  batch.set(doc(database, 'inviteCodes', newCode), {
    code: newCode,
    familyId,
    familyName,
    active: true,
    createdByUid: adminUid,
    createdAt: serverTimestamp(),
    expiresAt: makeExpiryTimestamp(),
  });

  batch.update(doc(database, 'families', familyId), {
    activeInviteCode: newCode,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return newCode;
}

export async function renameFamilyGroup(
  familyId: string,
  newName: string,
  activeInviteCode: string | null,
): Promise<void> {
  const database = requireDb();
  const trimmed = newName.trim().slice(0, 60);
  if (!trimmed) throw new Error('Family name cannot be empty.');

  const batch = writeBatch(database);
  batch.update(doc(database, 'families', familyId), {
    name: trimmed,
    updatedAt: serverTimestamp(),
  });

  if (activeInviteCode) {
    batch.update(doc(database, 'inviteCodes', activeInviteCode), {
      familyName: trimmed,
    });
  }

  await batch.commit();
}

const inFlightCriteriaSeeds = new Map<string, Promise<void>>();

export async function ensureDefaultCriteria(familyId: string, uid: string): Promise<void> {
  const existingPromise = inFlightCriteriaSeeds.get(familyId);
  if (existingPromise) {
    return existingPromise;
  }

  const promise = (async () => {
    const database = requireDb();
    const criteriaCol = collection(database, 'families', familyId, 'criteria');
    const existing = await getDocs(criteriaCol);
    const existingIds = new Set(existing.docs.map((d) => d.id));
    const missing = BUILT_IN_CRITERIA_DEFS.filter((def) => !existingIds.has(def.id));
    if (missing.length === 0) return;

    const batch = writeBatch(database);
    for (const def of missing) {
      batch.set(doc(criteriaCol, def.id), {
        name: def.name,
        emoji: def.emoji,
        accentColor: def.accentColor,
        isBuiltIn: true,
        archived: false,
        sortOrder: def.sortOrder,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  })();

  inFlightCriteriaSeeds.set(familyId, promise);
  try {
    await promise;
  } finally {
    inFlightCriteriaSeeds.delete(familyId);
  }
}

export function subscribeFamilyCriteria(
  familyId: string,
  onData: (criteria: CriteriaDoc[]) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const database = requireDb();
  const criteriaCol = collection(database, 'families', familyId, 'criteria');
  return onSnapshot(
    criteriaCol,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<CriteriaDoc, 'id'>),
        id: d.id,
      }));
      onData(sortCriteriaList(list));
    },
    onError,
  );
}

export async function createCriteria(
  familyId: string,
  uid: string,
  input: CriteriaInput,
  sortOrder = 100,
): Promise<string> {
  const database = requireDb();
  const name = input.name.trim().slice(0, 40);
  if (!name) throw new Error('Topic name is required.');

  const criteriaRef = doc(collection(database, 'families', familyId, 'criteria'));
  await commitOfflineFriendly(
    setDoc(criteriaRef, {
      name,
      emoji: input.emoji.trim().slice(0, 8) || '📌',
      accentColor: sanitizeHexColor(input.accentColor),
      isBuiltIn: false,
      archived: false,
      sortOrder: Math.max(0, Math.min(10_000, Math.round(sortOrder))),
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
  return criteriaRef.id;
}

export async function updateCriteria(
  familyId: string,
  criteriaId: string,
  updates: Partial<CriteriaInput> & { archived?: boolean },
): Promise<void> {
  const database = requireDb();
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.name !== undefined) {
    const trimmed = updates.name.trim().slice(0, 40);
    if (!trimmed) throw new Error('Topic name cannot be empty.');
    payload.name = trimmed;
  }
  if (updates.emoji !== undefined) {
    payload.emoji = updates.emoji.trim().slice(0, 8) || '📌';
  }
  if (updates.accentColor !== undefined) {
    payload.accentColor = sanitizeHexColor(updates.accentColor);
  }
  if (updates.archived !== undefined) {
    payload.archived = Boolean(updates.archived);
  }

  await commitOfflineFriendly(updateDoc(doc(database, 'families', familyId, 'criteria', criteriaId), payload));
}

// Split family stock listeners into uncapped active requests/low items plus capped recent stocked history.
export function subscribeFamilyStockItems(
  familyId: string,
  uid: string,
  onData: (items: StockItemDoc[]) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const database = requireDb();
  const itemsCol = collection(database, 'families', familyId, 'stockItems');

  let familyNeeded: StockItemDoc[] = [];
  let familyStocked: StockItemDoc[] = [];
  let privateItems: StockItemDoc[] = [];

  const emit = () => {
    onData(mergeStockSnapshots([...familyNeeded, ...familyStocked], privateItems));
  };

  const unsubFamilyNeeded = onSnapshot(
    query(itemsCol, where('visibility', '==', 'family'), where('stockState', 'in', ['requested', 'low'])),
    (snapshot) => {
      familyNeeded = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<StockItemDoc, 'id'>),
        id: d.id,
      }));
      emit();
    },
    onError,
  );

  const unsubFamilyStocked = onSnapshot(
    query(
      itemsCol,
      where('visibility', '==', 'family'),
      where('stockState', '==', 'in_stock'),
      orderBy('updatedAt', 'desc'),
      limit(80),
    ),
    (snapshot) => {
      familyStocked = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<StockItemDoc, 'id'>),
        id: d.id,
      }));
      emit();
    },
    onError,
  );

  const unsubPrivate = onSnapshot(
    query(
      itemsCol,
      where('visibility', '==', 'private'),
      where('participantUids', 'array-contains', uid),
    ),
    (snapshot) => {
      privateItems = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<StockItemDoc, 'id'>),
        id: d.id,
      }));
      emit();
    },
    onError,
  );

  return () => {
    unsubFamilyNeeded();
    unsubFamilyStocked();
    unsubPrivate();
  };
}

export async function createStockItem(
  familyId: string,
  uid: string,
  input: StockItemInput,
): Promise<string> {
  const database = requireDb();
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error('Item name is required.');

  const itemRef = doc(collection(database, 'families', familyId, 'stockItems'));
  const unitLabel = input.unitLabel?.trim().slice(0, 40) || null;
  const requestNote = input.requestNote?.trim().slice(0, 140) || null;
  const participants = normalizeParticipantUids(input.visibility, uid, input.participantUids);
  const isRequested = input.stockState === 'requested';
  const isStocked = input.stockState === 'in_stock';

  await commitOfflineFriendly(
    setDoc(itemRef, {
      name,
      criteriaId: input.criteriaId.trim().slice(0, 64) || 'general',
      visibility: input.visibility,
      participantUids: participants,
      stockState: input.stockState,
      unitLabel,
      requestNote: isStocked ? null : requestNote,
      urgency: isStocked ? 'normal' : input.urgency,
      isTrackedStaple: Boolean(input.isTrackedStaple),
      requestedByUid: isRequested ? uid : null,
      claimedByUid: null,
      lastRestockedByUid: isStocked ? uid : null,
      lastRestockedAt: isStocked ? serverTimestamp() : null,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );

  return itemRef.id;
}

export async function updateStockItemDetails(
  familyId: string,
  uid: string,
  itemId: string,
  input: StockItemInput,
  existingItem?: StockItemDoc,
): Promise<void> {
  const database = requireDb();
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error('Item name cannot be empty.');

  const unitLabel = input.unitLabel?.trim().slice(0, 40) || null;
  const requestNote = input.requestNote?.trim().slice(0, 140) || null;
  const ownerUid = existingItem?.createdByUid || uid;
  const participants = normalizeParticipantUids(input.visibility, ownerUid, [
    uid,
    ...input.participantUids,
  ]);
  const isStocked = input.stockState === 'in_stock';

  const payload: Record<string, unknown> = {
    name,
    criteriaId: input.criteriaId.trim().slice(0, 64) || 'general',
    visibility: input.visibility,
    participantUids: participants,
    stockState: input.stockState,
    unitLabel,
    requestNote: isStocked ? null : requestNote,
    urgency: isStocked ? 'normal' : input.urgency,
    isTrackedStaple: Boolean(input.isTrackedStaple),
    updatedAt: serverTimestamp(),
  };

  if (input.stockState === 'requested') {
    if (!existingItem || existingItem.stockState !== 'requested' || !existingItem.requestedByUid) {
      payload.requestedByUid = uid;
    }
  } else if (input.stockState === 'low') {
    payload.requestedByUid = null;
  } else {
    payload.requestedByUid = null;
    payload.claimedByUid = null;
    payload.lastRestockedByUid = uid;
    payload.lastRestockedAt = serverTimestamp();
  }

  await commitOfflineFriendly(updateDoc(doc(database, 'families', familyId, 'stockItems', itemId), payload));
}

export async function setStockItemState(
  familyId: string,
  uid: string,
  itemId: string,
  nextState: StockState,
  options?: { urgency?: StockUrgency; note?: string | null },
): Promise<void> {
  const database = requireDb();
  const payload: Record<string, unknown> = {
    stockState: nextState,
    updatedAt: serverTimestamp(),
  };

  if (nextState === 'requested') {
    payload.requestedByUid = uid;
    if (options?.urgency) {
      payload.urgency = options.urgency;
    }
    if (options?.note !== undefined) {
      payload.requestNote = options.note?.trim().slice(0, 140) || null;
    }
  } else if (nextState === 'low') {
    payload.requestedByUid = null;
    if (options?.urgency) {
      payload.urgency = options.urgency;
    }
    if (options?.note !== undefined) {
      payload.requestNote = options.note?.trim().slice(0, 140) || null;
    }
  } else {
    payload.requestedByUid = null;
    payload.claimedByUid = null;
    payload.requestNote = null;
    payload.urgency = 'normal';
    payload.lastRestockedByUid = uid;
    payload.lastRestockedAt = serverTimestamp();
  }

  await commitOfflineFriendly(updateDoc(doc(database, 'families', familyId, 'stockItems', itemId), payload));
}

export async function claimStockItem(
  familyId: string,
  uid: string,
  itemId: string,
  claimed: boolean,
): Promise<void> {
  const database = requireDb();
  await commitOfflineFriendly(
    updateDoc(doc(database, 'families', familyId, 'stockItems', itemId), {
      claimedByUid: claimed ? uid : null,
      updatedAt: serverTimestamp(),
    }),
  );
}

export async function deleteStockItem(familyId: string, itemId: string): Promise<void> {
  const database = requireDb();
  await commitOfflineFriendly(deleteDoc(doc(database, 'families', familyId, 'stockItems', itemId)));
}

// Dual real-time onSnapshot listeners keep shared and personal routine templates synced live and offline.
export function subscribeFamilyRoutineTemplates(
  familyId: string,
  uid: string,
  onData: (templates: RoutineTemplateDoc[]) => void,
  onError: (err: unknown) => void,
): Unsubscribe {
  const database = requireDb();
  const tplCol = collection(database, 'families', familyId, 'routineTemplates');

  let familyTemplates: RoutineTemplateDoc[] = [];
  let privateTemplates: RoutineTemplateDoc[] = [];

  const emit = () => {
    onData(sortRoutineTemplates(mergeRoutineSnapshots(familyTemplates, privateTemplates)));
  };

  const unsubFamily = onSnapshot(
    query(tplCol, where('visibility', '==', 'family')),
    (snapshot) => {
      familyTemplates = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<RoutineTemplateDoc, 'id'>),
        id: d.id,
      }));
      emit();
    },
    onError,
  );

  const unsubPrivate = onSnapshot(
    query(
      tplCol,
      where('visibility', '==', 'private'),
      where('participantUids', 'array-contains', uid),
    ),
    (snapshot) => {
      privateTemplates = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<RoutineTemplateDoc, 'id'>),
        id: d.id,
      }));
      emit();
    },
    onError,
  );

  return () => {
    unsubFamily();
    unsubPrivate();
  };
}

// Query shared runs by active cycle keys so monthly/on_demand runs never drop off; cap personal runs cleanly.
export function subscribeFamilyRoutineRuns(
  familyId: string,
  uid: string,
  onData: (runs: RoutineRunDoc[]) => void,
  onError: (err: unknown) => void,
  todayIso = getTodayCalendarDate(),
): Unsubscribe {
  const database = requireDb();
  const runsCol = collection(database, 'families', familyId, 'routineRuns');
  const activeCycleKeys = getActiveRoutineCycleKeys(todayIso);

  let familyRuns: RoutineRunDoc[] = [];
  let privateRuns: RoutineRunDoc[] = [];

  const emit = () => {
    onData(mergeRoutineSnapshots(familyRuns, privateRuns));
  };

  const unsubFamily = onSnapshot(
    query(runsCol, where('visibility', '==', 'family'), where('cycleKey', 'in', activeCycleKeys)),
    (snapshot) => {
      familyRuns = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<RoutineRunDoc, 'id'>),
        id: d.id,
      }));
      emit();
    },
    onError,
  );

  const unsubPrivate = onSnapshot(
    query(
      runsCol,
      where('visibility', '==', 'private'),
      where('participantUids', 'array-contains', uid),
      orderBy('updatedAt', 'desc'),
      limit(120),
    ),
    (snapshot) => {
      privateRuns = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<RoutineRunDoc, 'id'>),
        id: d.id,
      }));
      emit();
    },
    onError,
  );

  return () => {
    unsubFamily();
    unsubPrivate();
  };
}

function buildSanitizedRoutinePayload(ownerUid: string, input: RoutineTemplateInput, extraUid?: string) {
  const title = input.title.trim().slice(0, 80);
  if (!title) throw new Error('Routine title is required.');

  const items = sanitizeRoutineItems(input.items);
  if (items.length === 0) throw new Error('Add at least one checklist step.');

  const participants = normalizeParticipantUids(
    input.visibility,
    ownerUid,
    extraUid ? [extraUid, ...input.participantUids] : input.participantUids,
  );
  const days =
    input.schedule.frequency === 'weekly' && input.schedule.daysOfWeek?.length
      ? Array.from(
          new Set(input.schedule.daysOfWeek.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)),
        ).sort((a, b) => a - b)
      : null;

  const assignees = Array.from(
    new Set(input.assigneeUids.filter((id) => typeof id === 'string' && id.length > 0)),
  ).slice(0, 20);

  const useReassign =
    input.holidayBehavior.mode === 'reassign' && Boolean(input.holidayBehavior.backupUid);

  return {
    title,
    criteriaId: input.criteriaId.trim().slice(0, 64) || 'general',
    visibility: input.visibility,
    participantUids: participants,
    schedule: {
      frequency: input.schedule.frequency,
      daysOfWeek: days && days.length > 0 ? days : null,
      dueTimeLocal: normalizeDueTimeLocal(input.schedule.dueTimeLocal),
    },
    items,
    assigneeUids: assignees,
    holidayBehavior: {
      mode: useReassign ? ('reassign' as const) : ('skip' as const),
      backupUid: useReassign ? input.holidayBehavior.backupUid : null,
    },
    isCriticalHealth: Boolean(input.isCriticalHealth),
  };
}

export async function createRoutineTemplate(
  familyId: string,
  uid: string,
  input: RoutineTemplateInput,
): Promise<string> {
  const database = requireDb();
  const payload = buildSanitizedRoutinePayload(uid, input);
  const tplRef = doc(collection(database, 'families', familyId, 'routineTemplates'));

  await commitOfflineFriendly(
    setDoc(tplRef, {
      ...payload,
      archived: false,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
  return tplRef.id;
}

export async function updateRoutineTemplate(
  familyId: string,
  uid: string,
  templateId: string,
  updates: RoutineTemplateInput & { archived?: boolean },
  existingTemplate?: RoutineTemplateDoc,
): Promise<void> {
  const database = requireDb();
  const ownerUid = existingTemplate?.createdByUid || uid;
  const payload = buildSanitizedRoutinePayload(ownerUid, updates, uid);
  await commitOfflineFriendly(
    updateDoc(doc(database, 'families', familyId, 'routineTemplates', templateId), {
      ...payload,
      archived: Boolean(updates.archived),
      updatedAt: serverTimestamp(),
    }),
  );

  if (existingTemplate) {
    const cycleKey = getCycleKeyForSchedule(payload.schedule.frequency, getTodayCalendarDate());
    const runId = getRoutineRunDocId(templateId, cycleKey);
    const visChanged =
      existingTemplate.visibility !== payload.visibility ||
      existingTemplate.participantUids.join(',') !== payload.participantUids.join(',');
    if (visChanged) {
      await commitOfflineFriendly(
        updateDoc(doc(database, 'families', familyId, 'routineRuns', runId), {
          visibility: payload.visibility,
          participantUids: payload.participantUids,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined),
      );
    }
  }
}

export async function setRoutineTemplateArchived(
  familyId: string,
  templateId: string,
  archived: boolean,
): Promise<void> {
  const database = requireDb();
  await commitOfflineFriendly(
    updateDoc(doc(database, 'families', familyId, 'routineTemplates', templateId), {
      archived: Boolean(archived),
      updatedAt: serverTimestamp(),
    }),
  );
}

export async function deleteRoutineTemplate(familyId: string, templateId: string): Promise<void> {
  const database = requireDb();
  await commitOfflineFriendly(deleteDoc(doc(database, 'families', familyId, 'routineTemplates', templateId)));
}

export async function toggleRoutineRunItem(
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
): Promise<void> {
  const database = requireDb();
  const runId = getRoutineRunDocId(params.template.id, params.cycleKey);
  const runRef = doc(database, 'families', familyId, 'routineRuns', runId);

  const runVisibility = params.template.visibility;
  const runParticipants =
    runVisibility === 'family' ? [] : [...params.template.participantUids];
  const validStepIds = new Set(params.template.items.map((item) => item.id));
  const safeAssignees = params.effectiveAssigneeUids.slice(0, 20);
  const existing = params.existingRun ?? null;

  if (!existing) {
    if (!params.completed) return;
    await commitOfflineFriendly(
      setDoc(
        runRef,
        {
          templateId: params.template.id,
          cycleKey: params.cycleKey,
          visibility: runVisibility,
          participantUids: runParticipants,
          effectiveAssigneeUids: safeAssignees,
          completedItemIds: arrayUnion(params.itemId),
          itemChecks: {
            [params.itemId]: {
              byUid: uid,
              at: Timestamp.now(),
            },
          },
          skippedReason: params.skippedReason,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      ),
    );
    return;
  }

  const hasStaleCompleted = existing.completedItemIds.some((id) => !validStepIds.has(id));
  const hasStaleChecks = Object.keys(existing.itemChecks ?? {}).some((id) => !validStepIds.has(id));

  if (!hasStaleCompleted && !hasStaleChecks) {
    await commitOfflineFriendly(
      updateDoc(runRef, {
        visibility: runVisibility,
        participantUids: runParticipants,
        effectiveAssigneeUids: safeAssignees,
        completedItemIds: params.completed ? arrayUnion(params.itemId) : arrayRemove(params.itemId),
        [`itemChecks.${params.itemId}`]: params.completed
          ? {
              byUid: uid,
              at: Timestamp.now(),
            }
          : deleteField(),
        skippedReason: params.skippedReason,
        updatedAt: serverTimestamp(),
      }),
    );
    return;
  }

  const nextCompleted = new Set(existing.completedItemIds.filter((id) => validStepIds.has(id)));
  const nextChecks: Record<string, RoutineItemCheckEntry> = {};
  for (const [stepId, entry] of Object.entries(existing.itemChecks ?? {})) {
    if (validStepIds.has(stepId)) {
      nextChecks[stepId] = entry;
    }
  }

  if (params.completed) {
    nextCompleted.add(params.itemId);
    nextChecks[params.itemId] = {
      byUid: uid,
      at: Timestamp.now(),
    };
  } else {
    nextCompleted.delete(params.itemId);
    delete nextChecks[params.itemId];
  }

  await commitOfflineFriendly(
    updateDoc(runRef, {
      visibility: runVisibility,
      participantUids: runParticipants,
      effectiveAssigneeUids: safeAssignees,
      completedItemIds: Array.from(nextCompleted),
      itemChecks: nextChecks,
      skippedReason: params.skippedReason,
      updatedAt: serverTimestamp(),
    }),
  );
}

export async function resetRoutineRunCycle(
  familyId: string,
  _uid: string,
  params: {
    template: RoutineTemplateDoc;
    cycleKey: string;
    effectiveAssigneeUids: string[];
  },
): Promise<void> {
  const database = requireDb();
  const runId = getRoutineRunDocId(params.template.id, params.cycleKey);
  const runRef = doc(database, 'families', familyId, 'routineRuns', runId);

  const runVisibility = params.template.visibility;
  const runParticipants =
    runVisibility === 'family' ? [] : [...params.template.participantUids];

  await commitOfflineFriendly(
    setDoc(runRef, {
      templateId: params.template.id,
      cycleKey: params.cycleKey,
      visibility: runVisibility,
      participantUids: runParticipants,
      effectiveAssigneeUids: params.effectiveAssigneeUids.slice(0, 20),
      completedItemIds: [],
      itemChecks: {},
      skippedReason: null,
      updatedAt: serverTimestamp(),
    }),
  );
}

export async function updateMyStatus(
  familyId: string,
  uid: string,
  input: MemberStatusInput | null,
): Promise<void> {
  const database = requireDb();
  const memberRef = doc(database, 'families', familyId, 'members', uid);

  if (!input) {
    await commitOfflineFriendly(
      updateDoc(memberRef, {
        currentStatus: null,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }),
    );
    return;
  }

  const label = input.label.trim().slice(0, 40) || 'Available';
  const emoji = input.emoji.trim().slice(0, 8) || '🏠';
  const noteTrimmed = input.note?.trim().slice(0, 140) || '';
  const now = new Date();
  const etaAt =
    input.etaMinutes && input.etaMinutes > 0
      ? Timestamp.fromMillis(now.getTime() + input.etaMinutes * 60_000)
      : null;

  let expiresAt: Timestamp | null = null;
  if (input.expiresAtEndOfDay) {
    const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    expiresAt = Timestamp.fromMillis(endOfDay.getTime());
  } else if (input.expiresInHours && input.expiresInHours > 0) {
    expiresAt = Timestamp.fromMillis(now.getTime() + input.expiresInHours * 3_600_000);
  }

  await commitOfflineFriendly(
    updateDoc(memberRef, {
      currentStatus: {
        availability: input.availability,
        emoji,
        label,
        note: noteTrimmed || null,
        etaAt,
        expiresAt,
        updatedAt: serverTimestamp(),
      },
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
}

export async function updateMyHoliday(
  familyId: string,
  uid: string,
  input: MemberHolidayInput,
): Promise<void> {
  const database = requireDb();
  const memberRef = doc(database, 'families', familyId, 'members', uid);
  const labelTrimmed = input.label?.trim().slice(0, 60) || '';

  await commitOfflineFriendly(
    updateDoc(memberRef, {
      holiday: {
        active: input.active,
        startDate: input.active ? input.startDate : null,
        endDate: input.active ? input.endDate : null,
        label: input.active && labelTrimmed ? labelTrimmed : null,
        updatedAt: serverTimestamp(),
      },
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }),
  );
}

export async function updateMemberRole(
  familyId: string,
  targetUid: string,
  role: MemberRole,
): Promise<void> {
  const database = requireDb();
  await updateDoc(doc(database, 'families', familyId, 'members', targetUid), {
    role,
    updatedAt: serverTimestamp(),
  });
}

export async function removeFamilyMember(familyId: string, targetUid: string): Promise<void> {
  const database = requireDb();
  await deleteDoc(doc(database, 'families', familyId, 'members', targetUid));
}

export async function leaveFamilyGroup(
  familyId: string,
  uid: string,
  activeInviteCode: string | null,
  isLastMember: boolean,
): Promise<void> {
  const database = requireDb();

  let shouldDeleteFamily = false;
  if (isLastMember) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error('Reconnect to the internet before deleting the empty family group.');
    }
    const serverMembers = await getDocsFromServer(
      query(collection(database, 'families', familyId, 'members'), limit(2)),
    );
    shouldDeleteFamily =
      serverMembers.docs.length === 1 &&
      serverMembers.docs[0].id === uid &&
      serverMembers.docs[0].data()?.role === 'admin';
  }

  const batch = writeBatch(database);

  batch.delete(doc(database, 'families', familyId, 'members', uid));
  batch.update(doc(database, 'users', uid), {
    activeFamilyId: null,
    updatedAt: serverTimestamp(),
  });

  if (shouldDeleteFamily) {
    if (activeInviteCode) {
      batch.delete(doc(database, 'inviteCodes', activeInviteCode));
    }
    batch.delete(doc(database, 'families', familyId));
  }

  await batch.commit();
}
