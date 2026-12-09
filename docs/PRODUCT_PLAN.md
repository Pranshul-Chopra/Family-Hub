# Family Hub — Product Plan & Architecture

> **Platform:** Installable Mobile Web App / PWA (React + Vite + TypeScript) — runs on iOS (Safari + Add to Home Screen) & Android (Chrome + Install App)  
> **Firebase Plan:** Spark (Free Tier — sized for 4–5 family members, zero Cloud Functions required)  
> **Authentication:** Google Sign-In (`GoogleAuthProvider`)  
> **Group Model:** WhatsApp-style Family Group (Invite Link/Code + Admin Add/Reset/Promote/Remove + Member Exit)

---

## 1. Delivery Strategy: Connect 4 Devices First, Expand Incrementally

### Phase 1 (Current Target): Connect & Verify the 4 Family Devices
Before adding rich boards and feeds, Phase 1 delivers a rock-solid, installable multi-device foundation:
1. **Google Sign-In Screen:** Clean mobile-first sign-in using Google accounts.
2. **Create or Join Family Group:**
   - **Create Family:** Enter family name -> generates an 8-character non-ambiguous invite code & shareable URL (`https://<project>.web.app/?invite=CODE`). Creator is automatically **Admin**.
   - **Join Family:** Open the shared invite link (auto-fills code) or type the 8-character code -> joins the family room immediately.
3. **WhatsApp-Style Group Info & Member Controls:**
   - Real-time member list showing avatar/photo, Google name, email, role badge (`Admin` / `Member`), and connected device info (`iPhone`, `Android`, `Desktop`, last active time).
   - **Share / Copy Invite Link** button (supports Web Share API on iOS/Android + clipboard copy fallback).
   - **Admin Actions:**
     - **Reset Invite Link:** Invalidates the previous invite code and issues a fresh one.
     - **Make Admin / Dismiss Admin:** Toggle admin privileges for another member.
     - **Remove from Family:** Immediately removes the member's Firestore membership doc, revoking access in real time.
   - **Member Action:** **Exit Family Group** (with confirmation dialog; prevents orphan group by requiring another admin or closing if last member).
4. **Installable PWA Experience:** Web App Manifest + icons + iOS/Android install hints so all 4 devices can pin Family Hub to their home screens.

### Phase 2+: Incremental Feature Expansion
Once all 4 devices are connected and verified:
- **Phase 2 — Live Statuses:** One-tap presets (`At Home`, `At the Store`, `On the Way` + ETA, `Busy / DND`) right on each member card.
- **Phase 3 — Shared Needs:** Groceries, errands, rides, household needs with `"I've got this"` claiming and Store-status highlights.
- **Phase 4 — Reminders & Activity Feed:** Shared/recurring reminders, manual check-ins, auto-logged batch events, and emoji reactions.

---

## 2. WhatsApp-Style Access & Invite Flow

```text
Open App (or tap ?invite=7K9M2P4X link)
   │
   ▼
Sign In with Google (`GoogleAuthProvider`)
   │  Produces verified `request.auth.uid`, `email`, `displayName`, `photoURL`
   ▼
Check `users/{uid}.activeFamilyId` (and verify `families/{id}/members/{uid}` still exists)
   ├─ Active Member ──▶ Family Group Home (Live Connected Members + Invite / Manage)
   └─ Not in a Family ──▶ Create / Join Screen:
         ├─ [Create Family] ──▶ Atomic batch creates `families/{id}`, `members/{uid}` (admin), `inviteCodes/{code}`, `users/{uid}`
         └─ [Join via Link/Code] ──▶ `getDoc(inviteCodes/{code})` validates active & unexpired code
                                     └─ Atomic batch creates `members/{uid}` (member) & updates `users/{uid}`
```

### Handling Removal & Link Reset (Just Like WhatsApp)
- **Instant Removal:** Deleting `families/{familyId}/members/{targetUid}` immediately causes Firestore Security Rules to deny all reads/writes for `targetUid`. The client detects the removal/denial, clears `users/{uid}.activeFamilyId`, and cleanly returns that device to the onboarding screen.
- **Resetting the Invite Link:** Sets `inviteCodes/{oldCode}.active = false` and creates `inviteCodes/{newCode}` atomically, blocking anyone with the old link (including removed members) from rejoining.

---

## 3. Spark Free Tier Architecture

| Concern | Spark-Friendly Implementation |
| :--- | :--- |
| **Hosting & HTTPS** | Firebase Hosting (`*.web.app`, free SSL, SPA rewrite to `/index.html`) |
| **Auth** | Firebase Authentication — Google Sign-In provider |
| **Real-Time Sync** | Cloud Firestore Standard Edition (`onSnapshot` + local offline persistence) |
| **Access Control** | `firestore.rules` checking `exists(.../members/$(request.auth.uid))` & `role == 'admin'` |
| **Activity Logging (Phase 4)** | Client `writeBatch` atomic writes (zero Cloud Functions needed) |
| **Usage Budget** | 4–5 users easily fit inside Spark free quotas (50k reads / 20k writes / 1 GiB storage per day) |
