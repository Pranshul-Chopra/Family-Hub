interface ComingSoonTabViewProps {
  mode: 'chat';
  onGoHome: () => void;
}

export function ComingSoonTabView({ onGoHome }: ComingSoonTabViewProps) {
  return (
    <div className="page-shell">
      <header className="top-bar">
        <div>
          <p className="eyebrow">Phase 5</p>
          <h1 className="page-title">Group &amp; Personal Chat</h1>
        </div>
      </header>

      <main className="content-stack">
        <section className="panel-card" aria-labelledby="upcoming-tab-title">
          <h2 id="upcoming-tab-title" className="section-title">
            Lightweight Group Chat &amp; Private 1-on-1 DMs
          </h2>
          <p className="section-subtitle">
            Phase 5 brings a simple WhatsApp-style Family Group Chat alongside private 1-on-1
            personal messaging isolated by Firestore Security Rules, plus Events &amp; RSVPs.
          </p>

          <ul className="tip-list tip-list-spaced">
            <li>
              <strong>Public Family Chat:</strong> Optional topic tags, reactions, quote-replies,
              and quick polls without confusing thread mazes.
            </li>
            <li>
              <strong>Private 1-on-1 Messaging:</strong> Personal conversations visible only to
              the two participants.
            </li>
          </ul>

          <button type="button" className="btn btn-primary" onClick={onGoHome}>
            Back to Status Dashboard
          </button>
        </section>
      </main>
    </div>
  );
}
