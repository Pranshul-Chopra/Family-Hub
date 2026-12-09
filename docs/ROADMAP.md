# Family Hub — Product Roadmap & Implementation Phases

> **Platform:** Installable Mobile Web App / PWA (iOS & Android)  
> **Backend:** Firebase Auth (Google Sign-In) + Cloud Firestore + Firebase Hosting (**Spark Free Tier**)  
> **Design Goals:** Flexible multi-criteria coordination (`Rations`, `Health`, `Events`, `Business`, `Holiday`, `Discussions`, `Alerts`, `+ Custom`), Member Status Dashboard on Home, zero-redundancy Routine Templates with Holiday auto-skip, unified Stock + Request list, lightweight WhatsApp-style Group Chat + Private 1-on-1 DMs, and Spark-ready Emergency Alerts.

---

## Architecture Principles

1. **One Flexible Criteria Registry (`criteria`):** Instead of hardcoding rigid screens for every life domain, items tag onto customizable family criteria (`Rations`, `Health`, `Events`, `Business`, `Holiday`, `Safety`, `General`, plus user-created topics).
2. **Low-Friction Adoption (No Thread Maze):** Discussions live in a familiar **Family Group Chat** (with optional topic chips, emoji reactions, quote-replies, and quick polls) paired with **Private 1-on-1 Personal Messages** — no complex nested forum threads.
3. **Zero Daily Redundancy via Deterministic Routine Cycles:** Routine Templates automatically materialize as fresh daily/weekly runs via `YYYY-MM-DD` / `YYYY-Www` cycle keys on the client — zero manual daily re-entry and zero Cloud Functions needed.
4. **Holiday-Aware by Default:** Active holiday dates show on the member's Home Dashboard card and **automatically skip/pause** their daily chores by default (with optional per-routine backup reassignment, disabled at core unless opted in).
5. **Stock + Request in One List:** Every pantry/supply item lives in a single **Stock List** (`In Stock` → `Running Low` → `Requested` → `Restocked`), eliminating duplicate grocery/request lists.
6. **Spark-First Budget Discipline:** Every core feature runs within Firebase Spark's free daily quotas (`50k` reads, `20k` writes, `1 GiB` storage), with closed-phone FCM push parked cleanly for an optional future Blaze upgrade.

---

## Implementation Phases

### Phase 1 — Foundation, 4-Device Connection & Auto-Update (`v0.1.0` — Complete)
- [x] Google Sign-In (`GoogleAuthProvider`) across iOS Safari, Android Chrome, and Desktop
- [x] WhatsApp-style Family Group (Create, Share/Copy Invite Link, Reset Link, Promote/Dismiss Admin, Remove Member, Leave Group)
- [x] Interactive 4-device local demo mode + cross-tab sync
- [x] SemVer versioning (`/version.json`), loop-safe PWA auto-updater, and GitHub Actions CI/CD
- [ ] **Go Live Milestone:** Push repo to GitHub + login to Firebase CLI + deploy Spark project so all 4 real devices connect

---

### Phase 2 — Home Member Status Dashboard & Holiday Status (`v0.2.0`)
**Goal:** Turn Home into a live family status dashboard showing everyone's state and holiday schedule at a glance.

- **Deliverables:**
  - Mobile-first 4-tab bottom navigation (`Home`, `Hub`, `Chat`, `Family`)
  - **Member Status Grid on Home:** One card per member showing avatar, device, availability (`Available`, `Busy`, `On the Way + ETA`, `At the Store`, `Health / Rest`, `On Holiday`), custom status note, and auto-expiry timer
  - **Holiday Status Editor:** Set `startDate`–`endDate` + destination/note; displays a clear `🏖️ On Holiday` badge on the member's Home card
  - Quick-action tap on another member's card to view full status (or jump to DM in Phase 5)
- **Firestore & Rules:** Extend `families/{familyId}/members/{uid}` with `currentStatus` and `holiday` maps; update `firestore.rules` via `firestore-rules-author`.

---

### Phase 3 — Flexible Criteria Engine & Unified Stock / Request List (`v0.3.0`)
**Goal:** Track Rations, Health supplies, Business supplies, and custom household items in one Stock + Request workflow.

- **Deliverables:**
  - **Criteria Registry:** Built-in topics (`Rations`, `Health`, `Events`, `Business`, `Holiday`, `General`) + **Add / Rename / Recolor Custom Topic**
  - **Unified Stock & Request List (`Hub → Stock`):**
    - Item states: `in_stock` (`🟢 In Stock`), `low` (`🟡 Low`), `requested` (`🔴 Requested`)
    - Built-in request fields (`requestedQty`, `urgency`, `requestedByUid`, `claimedByUid`)
    - 1-tap **"Need / Request"** on any existing item, 1-tap **"I've got this"** claim, and 1-tap **"Restocked"** (flips cleanly back to `in_stock`)
    - Quick-add straight as `Requested` (one-off errands) or `In Stock` (tracked household staples)
  - **Home Context Integration:** Setting status to `🛒 At the Store` highlights `low` and `requested` items right on Home
- **Firestore & Rules:** `families/{familyId}/criteria/{criteriaId}` and `families/{familyId}/stockItems/{itemId}` (supports `visibility: 'family' | 'private'` + `participantUids`).

---

### Phase 4 — Routine Templates & Holiday Auto-Skip (`v0.4.0`)
**Goal:** Eliminate daily repetitive updates with reusable Routine Templates that respect Holiday mode.

- **Deliverables:**
  - **Routine Template Builder:** Title, Criteria tag, checklist items, schedule (`daily`, `weekdays`, `weekends`, `weekly`, `monthly`, `on_demand`), primary assignee(s), and visibility (`family` vs `personal`)
  - **Deterministic Cycle Engine:** Computes today's `cycleKey` (`YYYY-MM-DD` / `YYYY-Www` / `YYYY-MM`) client-side so routines appear fresh every morning without duplicating documents or running cron jobs
  - **Holiday Integration:**
    - Default: When a member's `holiday` covers today, their routine card shows `Paused (On Holiday)` and skips chore tracking without overdue noise
    - Optional (disabled by default): Per-template `holidayFallback` setting (`autoReassign: boolean`, `backupUid: string | null`)
  - **Home Dashboard Integration:** Each member's card shows today's routine progress (`3/5 done` or `On Holiday`)
- **Firestore & Rules:** `families/{familyId}/routineTemplates/{templateId}` and `families/{familyId}/routineRuns/{templateId}_{cycleKey}`.

---

### Phase 5 — Lightweight Group Chat, Personal 1-on-1 DMs & Events (`v0.5.0`)
**Goal:** Replace messy external chats with one simple Family Group Chat, private 1-on-1 messaging, and shared Events.

- **Deliverables:**
  - **Family Group Chat (Public):** Simple WhatsApp-style stream with optional `#Criteria` tag pills, emoji reactions, swipe/tap quote-reply, and 1-tap **Quick Polls**
  - **Personal Messaging (Private 1-on-1 DMs):** Select any family member to open a private chat isolated in Firestore Security Rules via `participantUids`
  - **Events Tracker (`Hub → Events`):** Shared & private events (birthdays, doctor visits, business trips, holidays) with `Going / Maybe / Can't Make It` RSVPs and upcoming countdowns on Home
  - Unread badge counts per chat tracked lightweight via `readCursors`
- **Firestore & Rules:** `families/{familyId}/groupMessages/{msgId}`, `families/{familyId}/directChats/{pairId}/messages/{msgId}`, and `families/{familyId}/events/{eventId}`.

---

### Phase 6 — Spark Emergency Alert System (`v0.6.0`)
**Goal:** High-visibility emergency broadcasting across connected devices on Spark, with native call/SMS safety net.

- **Deliverables:**
  - **1-Tap High Emergency SOS:** Select urgency/reason (`Medical / Health`, `Safety`, `Urgent Help`, `Custom`) → triggers high-contrast full-screen modal, chime/vibration, and open-tab Web Notification across all connected devices
  - **Live Acknowledgment Receipts:** Shows in real time which family members have tapped **"Seen / On It"**
  - **Spark Client Automations:** Configurable escalation rules (e.g., urgent Health status triggers family alert; open devices detect missed critical Health routine past threshold)
  - **Native Escalation Fallback:** 1-tap `tel:` call / prefilled `sms:` emergency contact action for unacknowledged alerts
- **Firestore & Rules:** `families/{familyId}/alerts/{alertId}` with immutable `triggeredByUid` and member-appendable `acknowledgedBy` map.

---

### Future Optional Phase 7 — Native Lock-Screen Push (`Blaze` Upgrade)
When ready to add billing ($0/mo expected within Blaze free tier for 4–5 users):
- Add Firebase Cloud Functions + Firebase Cloud Messaging (FCM) tokens so closed/locked Android and Home-Screen iOS PWAs wake up with native OS push notifications on High Emergency alerts and missed critical routines.
