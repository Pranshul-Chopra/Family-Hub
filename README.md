# Family Hub

A cross-platform (iOS & Android) installable Progressive Web App (PWA) for household coordination — powered by **React + Vite**, **Firebase Authentication (Google Sign-In)**, **Cloud Firestore (Real-Time Sync)**, and **Firebase Hosting** on the **Spark (free) tier**.

## Current Milestone: Phase 1 — Connect 4 Family Devices

- **Google Sign-In:** One-tap Google account sign-in across iOS Safari, Android Chrome, and desktop.
- **WhatsApp-Style Family Group:**
  - Create a family group (creator becomes Admin).
  - Share or copy a revocable invite link/code (`?invite=CODE`) so the other 3–4 family devices can join immediately.
  - Admin controls: **Reset Invite Link**, **Promote / Dismiss Admin**, and **Remove Member** (instant Firestore access revocation).
  - Member control: **Leave Group**.
- **Live Connected Members View:** Real-time Firestore listener showing all joined family members, their device hint, and live connection/last-seen status.
- **Automatic Updates on Phones:** Build-stamped `/version.json` manifest + network-first Service Worker ([sw.js](public/sw.js)) + loop-safe auto-updater ([useAutoUpdate.ts](src/hooks/useAutoUpdate.ts)) so installed iOS/Android PWAs pick up new deployments automatically without interrupting active typing.

## Versioning & Release Commands

Every build emits `dist/version.json` with `{ version, commit, buildId, builtAt }` from [package.json](package.json) and Git HEAD:

```powershell
npm run release:patch   # 0.1.0 -> 0.1.1 (updates package.json, lockfile, CHANGELOG.md, commits & tags)
npm run release:minor   # 0.1.0 -> 0.2.0
npm run release:major   # 0.1.0 -> 1.0.0
```

You can also trigger a version bump + release directly from GitHub via **Actions → Family Hub CI/CD → Run workflow**.

## CI/CD Pipeline

Every push or pull request to `main` runs [.github/workflows/ci-cd.yml](.github/workflows/ci-cd.yml):
1. **Quality job:** Installs dependencies (`npm ci`), runs `npm run typecheck`, `npm test`, and builds `dist/` (including `dist/version.json`).
2. **Release job (on `push` / dispatch to `main`):** Automatically creates git tag `v<version>` (if missing) and publishes a GitHub Release with generated notes.
3. **Deploy job (on `push` / dispatch to `main`):** Automatically deploys Firebase Hosting, Firestore Rules, and Firestore Indexes once the repository has:
   - **Secret:** `FIREBASE_SERVICE_ACCOUNT` (Firebase Admin / Deployment service account JSON)
   - **Variables (or Secrets):** `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`

## Upcoming Phases

- **Phase 2:** Live Member Statuses (At Home, At the Store, On the Way + ETA, Busy/DND).
- **Phase 3:** Shared Needs board (groceries, rides, errands with claiming & fulfillment).
- **Phase 4:** Shared Reminders & Family Activity Feed.

## Design Documents

- [Phased Roadmap & Implementation Plan](docs/ROADMAP.md)
- [Product Plan & Architecture](docs/PRODUCT_PLAN.md)
- [Firestore Data Model & Rules Design](docs/DATA_MODEL.md)
