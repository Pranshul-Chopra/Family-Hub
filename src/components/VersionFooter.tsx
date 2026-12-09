import type { VersionManifest } from '../lib/versioning';

interface VersionFooterProps {
  release: VersionManifest;
  checking: boolean;
  onCheckForUpdates: () => void;
}

export function VersionFooter({ release, checking, onCheckForUpdates }: VersionFooterProps) {
  return (
    <footer className="app-footer">
      <span className="version-meta">
        Family Hub <code>v{release.version}</code> · <code>{release.commit}</code>
      </span>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        disabled={checking}
        aria-busy={checking}
        onClick={onCheckForUpdates}
      >
        {checking ? 'Checking…' : 'Check for updates'}
      </button>
    </footer>
  );
}
