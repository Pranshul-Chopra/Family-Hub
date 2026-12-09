# Family Hub — Cloud Firestore Data Model

> **Edition:** Cloud Firestore Standard Edition (offline cache, automatic single-field indexes, strict Security Rules)  
> **Tier:** Firebase Spark (Free) — zero Cloud Functions required  
> **Phase 1 Active Collections:** `users`, `inviteCodes`, `families`, `families/{familyId}/members`  
> **Phases 2–6 Planned Collections:** `criteria`, `stockItems`, `routineTemplates`, `routineRuns`, `events`, `groupMessages`, `directChats`, `alerts`

---

## 1. Full Collection Hierarchy

```text
users/{uid}                                       # [Phase 1] Profile & activeFamilyId pointer
inviteCodes/{code}                                # [Phase 1] Revocable 8-char invite links (get-only)

families/{familyId}                               # [Phase 1] Family root metadata
├── members/{uid}                                 # [Phase 1+] Profile, role, device + [Phase 2] currentStatus & holiday
├── criteria/{criteriaId}                         # [Phase 3] Flexible topics (Rations, Health, Business, Custom...)
├── stockItems/{itemId}                           # [Phase 3] Unified Stock + Request list
├── routineTemplates/{templateId}                 # [Phase 4] Reusable routines + optional holidayFallback
├── routineRuns/{templateId}_{cycleKey}           # [Phase 4] Deterministic daily/weekly checkoff records
├── events/{eventId}                              # [Phase 5] Shared & private events + RSVPs
├── groupMessages/{messageId}                     # [Phase 5] Lightweight Family Group Chat + polls
├── directChats/{pairKey}                         # [Phase 5] 1-on-1 DM metadata (`participantUids: [uidA, uidB]`)
│   └── messages/{messageId}                      # [Phase 5] Private messages readable only by `participantUids`
└── alerts/{alertId}                              # [Phase 6] High-emergency broadcasts & ack receipts
```

```mermaid
erDiagram
    USERS ||--o| FAMILIES : "activeFamilyId"
    INVITE_CODES }o--|| FAMILIES : "invites to"
    FAMILIES ||--|{ MEMBERS : "has (keyed by uid)"
    FAMILIES ||--o{ CRITERIA : "custom topics"
    FAMILIES ||--o{ STOCK_ITEMS : "stock + requests"
    FAMILIES ||--o{ ROUTINE_TEMPLATES : "templates"
    ROUTINE_TEMPLATES ||--o{ ROUTINE_RUNS : "daily cycleKey"
    FAMILIES ||--o{ EVENTS : "events + RSVPs"
    FAMILIES ||--o{ GROUP_MESSAGES : "public chat"
    FAMILIES ||--o{ DIRECT_CHATS : "private 1-on-1"
    DIRECT_CHATS ||--o{ MESSAGES : "participantUids only"
    FAMILIES ||--o{ ALERTS : "emergency SOS"
```

---

## 2. Phase 1 Schemas (Implemented in `firestore.rules`)

See [firestore.rules](../firestore.rules) for the active Phase 1 schemas (`users/{uid}`, `inviteCodes/{code}`, `families/{familyId}`, `families/{familyId}/members/{uid}`).

---

## 3. Phases 2–6 Schema Blueprint

### 3.1 Phase 2 Extensions on `families/{familyId}/members/{uid}`
- `currentStatus`: `{ availability: 'available' | 'busy' | 'away' | 'health' | 'holiday' | 'dnd', emoji: string, label: string, note: string | null, etaAt: timestamp | null, expiresAt: timestamp | null, updatedAt: timestamp }`
- `holiday`: `{ active: boolean, startDate: string | null, endDate: string | null, label: string | null }` *(YYYY-MM-DD strings in family timezone; shows on Home card and drives default routine skip)*

### 3.2 `families/{familyId}/criteria/{criteriaId}` (Phase 3)
- `name`: `string` (`"Rations"`, `"Health"`, `"Events"`, `"Business"`, `"Holiday"`, `"General"`, or custom)
- `emoji`: `string`
- `accentColor`: `string`
- `isBuiltIn`: `boolean`
- `archived`: `boolean`
- `sortOrder`: `number`

### 3.3 `families/{familyId}/stockItems/{itemId}` (Phase 3 — Unified Stock & Request)
- `name`: `string` (1–80 chars, e.g., `"Whole Milk"`, `"Paracetamol"`)
- `criteriaId`: `string`
- `visibility`: `'family' | 'private'`
- `participantUids`: `string[]` (empty/ignored when `'family'`; `[uid]` or `[uidA, uidB]` when `'private'`)
- `stockState`: `'in_stock' | 'low' | 'requested'`
- `unitLabel`: `string | null` (e.g., `"2L"`, `"5 kg"`)
- `requestNote`: `string | null`
- `urgency`: `'normal' | 'urgent'`
- `isTrackedStaple`: `boolean` (`true` keeps item on Stock List after restocking; `false` marks one-off request complete)
- `requestedByUid`: `string | null`
- `claimedByUid`: `string | null`
- `lastRestockedByUid`: `string | null`
- `lastRestockedAt`: `timestamp | null`
- `updatedAt`: `timestamp`

### 3.4 `families/{familyId}/routineTemplates/{templateId}` & `routineRuns/{runId}` (Phase 4)
**Template:**
- `title`, `criteriaId`, `visibility`, `participantUids`
- `schedule`: `{ frequency: 'daily' | 'weekdays' | 'weekends' | 'weekly' | 'monthly' | 'on_demand', daysOfWeek: number[] | null, dueTimeLocal: string | null }`
- `items`: `Array<{ id: string, title: string }>` (capped e.g. 25 items)
- `assigneeUids`: `string[]`
- `holidayBehavior`: `{ mode: 'skip' | 'reassign', backupUid: string | null }` *(defaults to `{ mode: 'skip', backupUid: null }`)*
- `isCriticalHealth`: `boolean`
- `archived`: `boolean`

**Run (`{templateId}_{cycleKey}`, e.g. `tpl_meds_2026-12-09`):**
- `templateId`, `cycleKey`, `effectiveAssigneeUids`
- `completedItemIds`: `string[]`
- `itemChecks`: `map<itemId, { byUid: string, at: timestamp }>`
- `skippedReason`: `'holiday' | null`
- `updatedAt`: `timestamp`

### 3.5 `families/{familyId}/groupMessages/{messageId}` & `directChats/{pairKey}/messages/{messageId}` (Phase 5)
**Group Chat Message:**
- `authorUid`, `text` (1–1000 chars), `criteriaId` (`string | null`), `replyTo`: `{ messageId, authorUid, preview } | null`, `reactions`: `map<uid, emoji>`, `poll`: `{ question, options: [{ id, label }], votes: map<uid, optionId> } | null`, `createdAt`

**Direct Chat (`directChats/{pairKey}` where `pairKey = [uidA, uidB].sort().join('_')`):**
- `participantUids`: `[uidA, uidB]` (Security Rules enforce `request.auth.uid in resource.data.participantUids` on both the chat doc and `messages` subcollection!)
- `lastMessagePreview`, `lastMessageAt`, `readCursors`: `map<uid, timestamp>`
- Subcollection `messages/{messageId}`: `{ senderUid, text, reactions, createdAt }`

### 3.6 `families/{familyId}/events/{eventId}` (Phase 5)
- `title`, `criteriaId`, `visibility`, `participantUids`, `startAt`, `endAt`, `allDay`, `location`, `notes`, `rsvps`: `map<uid, 'going' | 'maybe' | 'declined'>`, `createdByUid`, `createdAt`

### 3.7 `families/{familyId}/alerts/{alertId}` (Phase 6 — Spark)
- `title`, `reason`: `'medical' | 'safety' | 'urgent_help' | 'routine_escalation' | 'custom'`
- `severity`: `'high' | 'emergency'`
- `triggeredByUid`: `string`
- `status`: `'active' | 'resolved'`
- `acknowledgedBy`: `map<uid, timestamp>`
- `resolvedByUid`: `string | null`
- `createdAt`, `resolvedAt`
