import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  type AppCheck,
} from 'firebase/app-check';
import {
  connectAuthEmulator,
  getAuth,
  GoogleAuthProvider,
  type Auth,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

const useEmulators = import.meta.env.VITE_USE_EMULATORS === 'true';
const recaptchaSiteKey = (import.meta.env.VITE_FIREBASE_RECAPTCHA_SITE_KEY || '').trim();
const firestoreDatabaseId =
  import.meta.env.VITE_FIREBASE_DATABASE_ID || (useEmulators ? '(default)' : 'family-hub');

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || (useEmulators ? 'demo-api-key' : ''),
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || (useEmulators ? 'localhost' : ''),
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || (useEmulators ? 'demo-family-hub' : ''),
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || (useEmulators ? '1:123456:web:demo' : ''),
};

export const isFirebaseConfigured = Boolean(
  useEmulators ||
    (firebaseConfig.apiKey &&
      firebaseConfig.authDomain &&
      firebaseConfig.projectId &&
      firebaseConfig.appId),
);

let app: FirebaseApp | null = null;
let appCheck: AppCheck | null = null;
let auth: Auth | null = null;
let db: Firestore | null = null;
let googleProvider: GoogleAuthProvider | null = null;

export const isAppCheckConfigured = Boolean(recaptchaSiteKey && !useEmulators);

if (isFirebaseConfigured) {
  app = initializeApp(firebaseConfig);

  if (isAppCheckConfigured && typeof window !== 'undefined') {
    if (import.meta.env.DEV && import.meta.env.VITE_APPCHECK_DEBUG_TOKEN) {
      (
        window as Window & { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | boolean }
      ).FIREBASE_APPCHECK_DEBUG_TOKEN =
        import.meta.env.VITE_APPCHECK_DEBUG_TOKEN === 'true'
          ? true
          : import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
    }
    try {
      appCheck = initializeAppCheck(app, {
        provider: new ReCaptchaV3Provider(recaptchaSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    } catch (err) {
      console.warn('Firebase App Check initialization failed:', err);
    }
  }

  auth = getAuth(app);

  // Real-time onSnapshot listeners and persistentLocalCache are required for live 4-device sync and offline resilience.
  try {
    db = initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firestoreDatabaseId,
    );
  } catch {
    db = getFirestore(app, firestoreDatabaseId);
  }

  googleProvider = new GoogleAuthProvider();
  googleProvider.setCustomParameters({ prompt: 'select_account' });

  if (useEmulators) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
}

export { app, appCheck, auth, db, googleProvider, useEmulators };
