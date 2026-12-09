import type {
  AvailabilityState,
  FamilyMemberDoc,
  MemberHoliday,
  MemberStatus,
} from '../types/family.ts';

export interface StatusPreset {
  id: string;
  availability: AvailabilityState;
  emoji: string;
  label: string;
  supportsEta?: boolean;
}

export const STATUS_PRESETS: StatusPreset[] = [
  { id: 'at_home', availability: 'available', emoji: '🏠', label: 'At Home' },
  { id: 'free', availability: 'available', emoji: '🎉', label: 'Free' },
  { id: 'working', availability: 'busy', emoji: '💼', label: 'Working' },
  { id: 'studying', availability: 'busy', emoji: '📚', label: 'Studying' },
  { id: 'on_the_way', availability: 'away', emoji: '🚗', label: 'On the Way', supportsEta: true },
  { id: 'at_store', availability: 'away', emoji: '🛒', label: 'At the Store' },
  { id: 'health_rest', availability: 'health', emoji: '🩺', label: 'Health / Rest' },
  { id: 'sleeping_dnd', availability: 'dnd', emoji: '😴', label: 'Sleeping / DND' },
];

export const AVAILABILITY_META: Record<
  AvailabilityState,
  { badgeText: string; badgeIcon: string; toneClass: string }
> = {
  available: { badgeText: 'Available', badgeIcon: '●', toneClass: 'tone-available' },
  busy: { badgeText: 'Busy', badgeIcon: '◐', toneClass: 'tone-busy' },
  away: { badgeText: 'Away', badgeIcon: '✈', toneClass: 'tone-away' },
  health: { badgeText: 'Health', badgeIcon: '✚', toneClass: 'tone-health' },
  holiday: { badgeText: 'On Holiday', badgeIcon: '☀', toneClass: 'tone-holiday' },
  dnd: { badgeText: 'Do Not Disturb', badgeIcon: '☾', toneClass: 'tone-dnd' },
};

const CALENDAR_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

export function getTodayCalendarDate(now = new Date()): string {
  const maybeTemporal = (globalThis as { Temporal?: { Now?: { plainDateISO?: () => { toString: () => string } } } }).Temporal;
  if (maybeTemporal?.Now?.plainDateISO) {
    try {
      return maybeTemporal.Now.plainDateISO().toString();
    } catch {
      // Fall back to local calendar fields.
    }
  }
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

export function addDaysToCalendarDate(dateIso: string, deltaDays: number): string {
  const parsed = parseCalendarDate(dateIso);
  if (!parsed) return dateIso;
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

export function parseCalendarDate(
  dateIso: string,
): { year: number; month: number; day: number } | null {
  const match = CALENDAR_DATE_RE.exec(dateIso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function isValidCalendarDate(dateIso: string): boolean {
  return parseCalendarDate(dateIso) !== null;
}

export function formatCalendarDateShort(dateIso: string): string {
  const parsed = parseCalendarDate(dateIso);
  if (!parsed) return dateIso;
  return `${MONTH_SHORT[parsed.month - 1]} ${parsed.day}`;
}

export function isHolidayActiveOnDate(
  holiday: MemberHoliday | null | undefined,
  dateIso: string,
): boolean {
  if (!holiday || !holiday.active) return false;
  if (!holiday.startDate && !holiday.endDate) return true;
  if (holiday.startDate && dateIso < holiday.startDate) return false;
  if (holiday.endDate && dateIso > holiday.endDate) return false;
  return true;
}

export function formatHolidayRange(holiday: MemberHoliday): string {
  if (holiday.startDate && holiday.endDate) {
    if (holiday.startDate === holiday.endDate) {
      return formatCalendarDateShort(holiday.startDate);
    }
    return `${formatCalendarDateShort(holiday.startDate)} – ${formatCalendarDateShort(holiday.endDate)}`;
  }
  if (holiday.startDate) return `From ${formatCalendarDateShort(holiday.startDate)}`;
  if (holiday.endDate) return `Until ${formatCalendarDateShort(holiday.endDate)}`;
  return 'Dates flexible';
}

export interface EffectiveMemberStatus {
  availability: AvailabilityState;
  emoji: string;
  label: string;
  note: string | null;
  etaText: string | null;
  expiresText: string | null;
  onHolidayToday: boolean;
  holidayRangeText: string | null;
  holidayLabel: string | null;
}

export function resolveEffectiveMemberStatus(
  member: FamilyMemberDoc,
  nowMs = Date.now(),
  todayIso = getTodayCalendarDate(new Date(nowMs)),
): EffectiveMemberStatus {
  const onHolidayToday = isHolidayActiveOnDate(member.holiday, todayIso);
  const holidayRangeText =
    member.holiday && onHolidayToday ? formatHolidayRange(member.holiday) : null;
  const holidayLabel = onHolidayToday ? member.holiday?.label ?? null : null;

  const raw: MemberStatus | null | undefined = member.currentStatus;
  const isExpired = Boolean(raw?.expiresAt && raw.expiresAt.toMillis() <= nowMs);

  if (!raw || isExpired) {
    if (onHolidayToday) {
      return {
        availability: 'holiday',
        emoji: '🏖️',
        label: holidayLabel || 'On Holiday',
        note: null,
        etaText: null,
        expiresText: null,
        onHolidayToday: true,
        holidayRangeText,
        holidayLabel,
      };
    }
    return {
      availability: 'available',
      emoji: '🏠',
      label: 'At Home',
      note: null,
      etaText: null,
      expiresText: null,
      onHolidayToday: false,
      holidayRangeText: null,
      holidayLabel: null,
    };
  }

  let etaText: string | null = null;
  if (raw.etaAt) {
    const diffMins = Math.round((raw.etaAt.toMillis() - nowMs) / 60_000);
    if (diffMins > 1) {
      etaText = `ETA ~${diffMins} min`;
    } else if (diffMins >= -5) {
      etaText = 'Arriving soon';
    }
  }

  let expiresText: string | null = null;
  if (raw.expiresAt) {
    const minsLeft = Math.max(1, Math.ceil((raw.expiresAt.toMillis() - nowMs) / 60_000));
    if (minsLeft < 60) {
      expiresText = `Clears in ${minsLeft}m`;
    } else {
      const hrs = Math.round((minsLeft / 60) * 10) / 10;
      expiresText = `Clears in ${hrs}h`;
    }
  }

  return {
    availability: raw.availability,
    emoji: raw.emoji,
    label: raw.label,
    note: raw.note ?? null,
    etaText,
    expiresText,
    onHolidayToday,
    holidayRangeText,
    holidayLabel,
  };
}

export function formatLastSeenShort(member: FamilyMemberDoc, nowMs = Date.now()): string {
  if (!member.lastSeenAt) return 'Connected';
  const diffMs = nowMs - member.lastSeenAt.toMillis();
  if (diffMs < 90_000) return 'Active just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `Seen ${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Seen ${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `Seen ${days}d ago`;
}
