# Family Hub — Product Plan & Architecture

> **Platform:** Installable Mobile Web App / PWA (React + Vite + TypeScript) — runs on iOS (Safari + Add to Home Screen) & Android (Chrome + Install App)  
> **Firebase Plan:** Spark (Free Tier — sized for 4–5 family members, zero Cloud Functions required)  
> **Authentication:** Google Sign-In (`GoogleAuthProvider`)  
> **Group Model:** WhatsApp-style Family Group (Invite Link/Code + Admin Reset/Promote/Remove + Member Exit)  
> **Full Phased Roadmap:** See [ROADMAP.md](ROADMAP.md)

---

## 1. Core Problems Solved

1. **Contextual Visibility:** Home opens directly to a **Live Member Status Dashboard** (availability, ETA, holiday dates, today's routine progress) and surfaces items matching the current context (e.g., showing low/requested Rations when someone is *At the Store*).
2. **Public vs. Personal Separation:**
   - **Public (Family-Wide):** Group Chat discussions, shared Stock/Request items, family Events, shared Routines, and Member Statuses.
   - **Personal (Private):** True Firestore-isolated **1-on-1 Direct Messages**, private Routines, and private Events visible only to `participantUids`.
3. **Flexible Criteria Across All Life Areas:** Customizable topics (**Rations**, **Health**, **Family Discussions**, **Events**, **Business**, **Holiday Status**, **Alerts**, plus user-created custom topics) instead of rigid single-purpose silos.
4. **Zero Daily Redundancy:** Reusable **Routine Templates** generate deterministic daily/weekly checklists automatically and pause by default during a member's **Holiday** dates (with optional backup reassignment disabled by default).
5. **Unified Stock + Request List:** Pantry, medical, and business supplies combine stock tracking (`In Stock`, `Low`) and buying requests (`Requested`, claimed, restocked) inside one list.

---

## 2. Navigation Structure (Phases 2–6)

1. **Home (`Dashboard`)** — Every member's live status & holiday badge, active Emergency Alert banner, contextual spotlight, and quick check-ins.
2. **Hub (`Routines · Stock · Events`)** — Filterable by any flexible Criteria (`Rations`, `Health`, `Events`, `Business`, `Holiday`, custom topics) and scope (`Family` vs `Personal`).
3. **Chat (`Group + Personal DMs`)** — Lightweight WhatsApp-style **Family Group Chat** (with optional `#Topic` tags, quote-replies, reactions, quick polls) alongside **1-on-1 Personal Messages**.
4. **Family (`Phase 1 — Live`)** — Connected devices, invite link/reset, Admin controls, flexible Criteria settings, Holiday & Alert setup, and PWA auto-update status.

---

## 3. Spark-First Emergency Alert Strategy

- **Spark (`v0.6.0`):** Real-time Firestore `<1s` emergency broadcast modal + sound/vibration + open-tab Web Notification + live *"Acknowledged by"* receipts + 1-tap `tel:`/`sms:` native fallback.
- **Future Optional Blaze Upgrade (`Phase 7`):** Cloud Functions + FCM lock-screen push notifications for closed phones and server-side missed-routine timers.
