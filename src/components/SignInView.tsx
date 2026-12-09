import { formatInviteCode } from '../lib/validation';

interface SignInViewProps {
  isConfigured: boolean;
  pendingInviteCode: string | null;
  busy: boolean;
  errorMessage: string | null;
  onGoogleSignIn: () => void;
  onLaunchDemo: (mode: 'seeded' | 'empty') => void;
}

export function SignInView({
  isConfigured,
  pendingInviteCode,
  busy,
  errorMessage,
  onGoogleSignIn,
  onLaunchDemo,
}: SignInViewProps) {
  return (
    <main className="page-shell centered-shell">
      <section className="hero-card" aria-labelledby="app-title">
        <div className="brand-badge" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="44" height="44" aria-hidden="true">
            <rect width="64" height="64" rx="16" fill="#0f766e" />
            <path
              d="M16 31.5L32 18l16 13.5V48a2 2 0 0 1-2 2H18a2 2 0 0 1-2-2V31.5Z"
              fill="#ffffff"
              fillOpacity="0.18"
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
            <circle cx="25.5" cy="34" r="3.5" fill="#fef3c7" />
            <circle cx="38.5" cy="34" r="3.5" fill="#fef3c7" />
            <path
              d="M22 44c0-2.8 1.6-4.5 3.5-4.5S29 41.2 29 44M35 44c0-2.8 1.6-4.5 3.5-4.5S42 41.2 42 44"
              stroke="#ffffff"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          </svg>
        </div>

        <h1 id="app-title" className="page-title">
          Family Hub
        </h1>
        <p className="lead-text">
          Connect your family’s phones on iOS and Android into one private space. Start by linking
          your Google account.
        </p>

        {pendingInviteCode && (
          <div className="invite-banner" role="status">
            <span aria-hidden="true">🔗</span>
            <div>
              <strong>Invite link detected</strong>
              <p>
                Sign in with Google to join family code{' '}
                <code>{formatInviteCode(pendingInviteCode)}</code>.
              </p>
            </div>
          </div>
        )}

        {isConfigured ? (
          <div className="signin-actions">
            {errorMessage && (
              <div className="inline-error" role="alert">
                <span role="img" aria-label="Error">
                  ❌
                </span>{' '}
                <span>{errorMessage}</span>
              </div>
            )}
            <button
              type="button"
              className="btn btn-google btn-large"
              disabled={busy}
              aria-busy={busy}
              onClick={onGoogleSignIn}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>{busy ? 'Signing in…' : 'Continue with Google'}</span>
            </button>
          </div>
        ) : (
          <div className="setup-box" role="region" aria-label="Interactive demo and Firebase setup">
            <h2>Interactive Demo &amp; Firebase Setup</h2>
            <p>
              Preview all 4 connected devices, WhatsApp-style admin controls, and auto-updates
              immediately, or add your Firebase config to <code>.env.local</code> for live Google
              Sign-In.
            </p>
            <div className="signin-actions">
              <button
                type="button"
                className="btn btn-primary btn-large"
                onClick={() => onLaunchDemo('seeded')}
              >
                Launch 4-Device Demo
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-full"
                onClick={() => onLaunchDemo('empty')}
              >
                Try Fresh Onboarding Flow
              </button>
            </div>
            <details className="setup-details">
              <summary>Live Firebase setup steps</summary>
              <ol className="setup-steps">
                <li>
                  Run <code>npx -y firebase-tools@latest login</code>
                </li>
                <li>Create your Firebase project &amp; enable Google Sign-In</li>
                <li>Provision Cloud Firestore &amp; copy credentials to <code>.env.local</code></li>
              </ol>
            </details>
          </div>
        )}
      </section>
    </main>
  );
}
