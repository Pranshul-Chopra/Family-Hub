import { useState } from 'react';
import type { FamilyMemberDoc } from '../types/family';

interface MemberRowProps {
  member: FamilyMemberDoc;
  isSelf: boolean;
  viewerIsAdmin: boolean;
  onManage: (member: FamilyMemberDoc) => void;
}

function formatLastSeen(member: FamilyMemberDoc): string {
  if (!member.lastSeenAt) return 'Connected';
  const diffMs = Date.now() - member.lastSeenAt.toMillis();
  if (diffMs < 90_000) return 'Active just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `Seen ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Seen ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Seen ${days}d ago`;
}

export function MemberRow({ member, isSelf, viewerIsAdmin, onManage }: MemberRowProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (member.displayName || member.email || 'F').charAt(0).toUpperCase();

  return (
    <li className="member-item">
      <div className="member-main">
        {member.photoURL && !imgFailed ? (
          <img
            src={member.photoURL}
            alt=""
            className="avatar-md"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span className="avatar-fallback avatar-md" aria-hidden="true">
            {initial}
          </span>
        )}

        <div className="member-details">
          <div className="member-name-row">
            <span className="member-name">{member.displayName}</span>
            {isSelf && <span className="pill pill-you">You</span>}
            {member.role === 'admin' && <span className="pill pill-admin">Admin</span>}
          </div>
          <p className="member-email">{member.email}</p>
          <p className="member-device">
            <span aria-hidden="true">📱</span> {member.deviceLabel} · {formatLastSeen(member)}
          </p>
        </div>
      </div>

      {viewerIsAdmin && !isSelf && (
        <button
          type="button"
          className="btn btn-outline btn-sm"
          aria-label={`Manage ${member.displayName}`}
          onClick={() => onManage(member)}
        >
          Manage
        </button>
      )}
    </li>
  );
}
