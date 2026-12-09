# Family Hub — Cloud Firestore Data Model (Google Auth + WhatsApp-Style Group)

> **Edition:** Cloud Firestore Standard Edition (automatic single-field indexes, native offline cache, classic Security Rules)  
> **Tier:** Firebase Spark (Free) — no Cloud Functions required  
> **Phase 1 Focus:** `users`, `inviteCodes`, `families`, and `families/{familyId}/members`  
> **Phase 2–4 Extensions:** `currentStatus` on `members/{uid}`, plus `needs`, `reminders`, and `activities` subcollections

---

## 1. Collection Hierarchy

```text
users/{uid}                                       # Current user profile & activeFamilyId pointer
inviteCodes/{code}                                # Revocable 8-char invite links (get-only, list disabled)

families/{familyId}                               # Family room metadata
└── members/{uid}                                 # Keyed by Google Auth UID (WhatsApp-style member + role)
    │
    │   [Added in Phases 2–4]
    ├── needs/{needId}                            # Shared household & personal needs
    ├── reminders/{reminderId}                    # Shared & personal scheduled reminders
    └── activities/{activityId}                   # Chronological feed + comments subcollection
```

```mermaid
erDiagram
    USERS ||--o| FAMILIES : "activeFamilyId"
    INVITE_CODES }o--|| FAMILIES : "invites to"
    FAMILIES ||--|{ MEMBERS : "has members (keyed by uid)"
    FAMILIES ||--o{ NEEDS : "Phase 3"
    FAMILIES ||--o{ REMINDERS : "Phase 4"
    FAMILIES ||--o{ ACTIVITIES : "Phase 4"
```

---

## 2. Phase 1 Schemas (Active Now)

### 2.1 `users/{uid}`
Personal index document scoped strictly to `request.auth.uid == uid`. Lets any of the user's devices find their current family immediately after Google Sign-In.

| Field | Type | Required | Constraints / Notes |
| :--- | :--- | :--- | :--- |
| `uid` | `string` | Yes | Matches `{uid}` and `request.auth.uid` (immutable) |
| `email` | `string` | Yes | Google account email |
| `displayName` | `string` | Yes | 1–60 chars |
| `photoURL` | `string \| null` | No | Google profile picture URL (`https://...`) |
| `activeFamilyId` | `string \| null` | Yes | Active family group ID (`null` if not in a group) |
| `updatedAt` | `timestamp` | Yes | Server timestamp |

### 2.2 `inviteCodes/{code}`
Top-level lookup document for shareable invite links (`?invite={code}`). `{code}` is an 8-character uppercase non-ambiguous code (`[A-HJ-NP-Z2-9]{8}`). **`list` queries are disabled** in Security Rules to prevent code discovery.

| Field | Type | Required | Constraints / Notes |
| :--- | :--- | :--- | :--- |
| `code` | `string` | Yes | Matches `{code}` |
| `familyId` | `string` | Yes | Target family ID (immutable) |
| `familyName` | `string` | Yes | 1–60 chars (preview shown before tapping Join) |
| `active` | `boolean` | Yes | Set to `false` when Admin resets the invite link |
| `createdByUid` | `string` | Yes | Admin Google Auth UID (immutable) |
| `createdAt` | `timestamp` | Yes | Server timestamp |
| `expiresAt` | `timestamp` | Yes | Default `+30 days` |

### 2.3 `families/{familyId}`
Root document for the family group.

| Field | Type | Required | Constraints / Notes |
| :--- | :--- | :--- | :--- |
| `name` | `string` | Yes | 1–60 chars (e.g. `"Chopra Family"`) |
| `createdByUid` | `string` | Yes | Creator Google Auth UID (immutable) |
| `activeInviteCode` | `string \| null` | Yes | Current invite code (readable only by family members) |
| `createdAt` | `timestamp` | Yes | Server timestamp (immutable) |
| `updatedAt` | `timestamp` | Yes | Server timestamp |

### 2.4 `families/{familyId}/members/{uid}`
Keyed directly by the member's Firebase Auth `uid` (`request.auth.uid`). Serves as both the **UI member card** and the **authoritative Security Rules membership check** (`exists(.../members/$(request.auth.uid))`).

| Field | Type | Required | Constraints / Notes |
| :--- | :--- | :--- | :--- |
| `uid` | `string` | Yes | Matches `{uid}` (immutable) |
| `displayName` | `string` | Yes | 1–60 chars (seeded from Google `displayName`, editable by self) |
| `email` | `string` | Yes | Google email |
| `photoURL` | `string \| null` | No | Google avatar URL |
| `role` | `string` | Yes | `'admin' \| 'member'` (only admins can change roles or remove members) |
| `joinedWithCode` | `string \| null` | Yes | Invite code used to join (`null` for group creator) |
| `deviceLabel` | `string` | Yes | Detected client hint e.g. `"iPhone Safari"`, `"Android Chrome"`, `"Windows Chrome"` (1–50 chars) |
| `lastSeenAt` | `timestamp` | Yes | Updated on session start / heartbeat |
| `joinedAt` | `timestamp` | Yes | Server timestamp (immutable) |
| `updatedAt` | `timestamp` | Yes | Server timestamp |

> **Phase 2 Extension:** A `currentStatus` map (`availability`, `emoji`, `label`, `note`, `etaAt`, `expiresAt`, `updatedAt`) will be added directly onto `members/{uid}` so all live member statuses stream in the same listener.

---

## 3. Atomic Multi-Document Operations (`writeBatch`)

| Action | Operations Executed Atomically |
| :--- | :--- |
| **Create Family** | `set(families/{familyId})` + `set(families/{familyId}/members/{uid})` (`role: 'admin'`) + `set(inviteCodes/{code})` + `set(users/{uid}, { activeFamilyId })` |
| **Join Family via Link/Code** | `set(families/{familyId}/members/{uid})` (`role: 'member'`, `joinedWithCode: code`) + `set(users/{uid}, { activeFamilyId })` |
| **Reset Invite Link (Admin)** | `update(inviteCodes/{oldCode}, { active: false })` + `set(inviteCodes/{newCode})` + `update(families/{familyId}, { activeInviteCode: newCode })` |
| **Promote / Demote Member (Admin)** | `update(families/{familyId}/members/{targetUid}, { role, updatedAt })` |
| **Remove Member (Admin)** | `delete(families/{familyId}/members/{targetUid})` (immediately revokes Firestore access; target client clears `users/{targetUid}.activeFamilyId` on next read/snapshot) |
| **Leave Group (Self)** | `delete(families/{familyId}/members/{uid})` + `update(users/{uid}, { activeFamilyId: null })` |

---

## 4. Phase 1 Security Rules Architecture (`firestore.rules`)

Authored via `firestore-rules-author` and verified with the Firebase Emulator Suite:

1. **Default Deny:** `match /{document=**} { allow read, write: if false; }`
2. **`users/{uid}`:** `allow read, create, update: if isOwner(uid)` with `uid == request.auth.uid` immutable.
3. **`inviteCodes/{code}`:**
   - `allow list: if false;` (prevents brute-force scanning)
   - `allow get: if isAuthenticated();`
   - `allow create:` valid if either `isFamilyAdmin(request.resource.data.familyId)` OR `getAfter(/databases/$(database)/documents/families/$(request.resource.data.familyId)).data.createdByUid == request.auth.uid` (bootstrap family creation batch).
   - `allow update, delete: if isFamilyAdmin(resource.data.familyId);`
4. **`families/{familyId}`:**
   - `allow read: if isFamilyMember(familyId);`
   - `allow create: if isAuthenticated() && request.resource.data.createdByUid == request.auth.uid && getAfter(/databases/$(database)/documents/families/$(familyId)/members/$(request.auth.uid)).data.role == 'admin';`
   - `allow update: if isFamilyAdmin(familyId);`
   - `allow delete: if isFamilyAdmin(familyId);`
5. **`families/{familyId}/members/{memberUid}`:**
   - `allow read: if isFamilyMember(familyId);`
   - `allow create:` valid for `request.auth.uid == memberUid` when either:
     - **Creator bootstrap:** `role == 'admin'` and `getAfter(.../families/$(familyId)).data.createdByUid == request.auth.uid`, OR
     - **Valid invite join:** `role == 'member'` and `inviteCodes/{joinedWithCode}` exists with `familyId == familyId`, `active == true`, and `expiresAt > request.time`.
   - `allow update:`
     - Self can update only profile/heartbeat fields (`displayName`, `photoURL`, `deviceLabel`, `lastSeenAt`, `updatedAt`) — cannot escalate `role`!
     - Admin can update `role` (`'admin' | 'member'`) and `updatedAt` on any member.
   - `allow delete: if isFamilyAdmin(familyId) || request.auth.uid == memberUid;` (Admin kick or self exit).

---

## 5. Planned Phase 2–4 Subcollections (Schema Reserved)

- `families/{familyId}/needs/{needId}`: `title`, `details`, `category`, `urgency`, `urgencyRank`, `status` (`open`/`claimed`/`fulfilled`/`cancelled`), `isActive`, `forMemberId`, `createdByUid`, `claimedByUid`, `fulfilledByUid`, `neededBy`, `createdAt`, `updatedAt`.
- `families/{familyId}/reminders/{reminderId}`: `title`, `notes`, `dueAt`, `allDay`, `assignedUids`, `recurrence`, `status` (`pending`/`completed`), `createdByUid`, `createdAt`, `updatedAt`.
- `families/{familyId}/activities/{activityId}`: `type`, `actorUid`, `summary`, `targetId`, `targetType`, `metadata`, `reactions`, `commentCount`, `createdAt`, `expiresAt`.
