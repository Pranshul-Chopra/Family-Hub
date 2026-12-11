import { useState } from 'react';
import { formatLastSeenShort } from '../lib/statusHelpers';
import { safeHttpsUrl } from '../lib/validation';
import type { FamilyMemberDoc } from '../types/family';

interface MemberRowProps {
  member: FamilyMemberDoc;
  isSelf: boolean;
  viewerIsAdmin: boolean;
  onManage: (member: FamilyMemberDoc) => void;
}

export function MemberRow({ member, isSelf, viewerIsAdmin, onManage }: MemberRowProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (member.displayName || member.email || 'F').charAt(0).toUpperCase();
  const safePhoto = safeHttpsUrl(member.photoURL);

  return (
    <li className="member-item">
      <div className="member-main">
        {safePhoto && !imgFailed ? (
          <img
            src={safePhoto}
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
            <span aria-hidden="true">📱</span> {member.deviceLabel} · {formatLastSeenShort(member)}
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
