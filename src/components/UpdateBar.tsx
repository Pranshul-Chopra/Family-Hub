import type { VersionManifest } from '../lib/versioning';

interface UpdateBarProps {
  pendingUpdate: VersionManifest | null;
  applying: boolean;
  onApply: () => void;
}

export function UpdateBar({ pendingUpdate, applying, onApply }: UpdateBarProps) {
  if (!pendingUpdate) return null;

  return (
    <div className="update-bar" role="status">
      <div className="update-bar-text">
        <span aria-hidden="true">🔄</span>
        <span>
          Update <strong>v{pendingUpdate.version}</strong> ({pendingUpdate.commit}) is ready.
        </span>
      </div>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        disabled={applying}
        aria-busy={applying}
        onClick={onApply}
      >
        {applying ? 'Updating…' : 'Update now'}
      </button>
    </div>
  );
}
