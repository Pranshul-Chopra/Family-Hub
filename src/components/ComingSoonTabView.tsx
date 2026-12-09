interface ComingSoonTabViewProps {
  mode: 'hub' | 'chat';
  onGoHome: () => void;
}

export function ComingSoonTabView({ mode, onGoHome }: ComingSoonTabViewProps) {
  const isHub = mode === 'hub';

  return (
    <div className="page-shell">
      <header className="top-bar">
        <div>
          <p className="eyebrow">{isHub ? 'Phases 3 & 4' : 'Phase 5'}</p>
          <h1 className="page-title">{isHub ? 'Family Hub Workspace' : 'Group & Personal Chat'}</h1>
        </div>
      </header>

      <main className="content-stack">
        <section className="panel-card" aria-labelledby="upcoming-tab-title">
          <h2 id="upcoming-tab-title" className="section-title">
            {isHub
              ? 'Flexible Criteria, Stock List & Routine Templates'
              : 'Lightweight Group Chat & Private 1-on-1 DMs'}
          </h2>
          <p className="section-subtitle">
            {isHub
              ? 'Your next two releases unlock customizable topics (Rations, Health, Business, Events, Holiday), a unified Stock + Request list, and daily Routine Templates that auto-pause during holidays.'
              : 'Phase 5 brings a simple WhatsApp-style Family Group Chat alongside private 1-on-1 personal messaging isolated by Firestore Security Rules.'}
          </p>

          <ul className="tip-list tip-list-spaced">
            {isHub ? (
              <>
                <li>
                  <strong>v0.3.0 — Unified Stock &amp; Requests:</strong> Track In Stock / Low /
                  Requested items across Rations, Health, and Business in one list.
                </li>
                <li>
                  <strong>v0.4.0 — Routine Templates:</strong> Set daily/weekly routines once, with
                  automatic holiday skipping.
                </li>
              </>
            ) : (
              <>
                <li>
                  <strong>Public Family Chat:</strong> Optional topic tags, reactions, quote-replies,
                  and quick polls.
                </li>
                <li>
                  <strong>Private 1-on-1 Messaging:</strong> Personal conversations visible only to
                  the two participants.
                </li>
              </>
            )}
          </ul>

          <button type="button" className="btn btn-primary" onClick={onGoHome}>
            Back to Status Dashboard
          </button>
        </section>
      </main>
    </div>
  );
}
