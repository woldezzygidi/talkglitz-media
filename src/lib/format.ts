import { site } from './config';

const dayMonth = new Intl.DateTimeFormat(site.locale, {
  day: 'numeric',
  month: 'short',
  timeZone: site.timeZone,
});

const dayMonthYear = new Intl.DateTimeFormat(site.locale, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: site.timeZone,
});

const full = new Intl.DateTimeFormat(site.locale, {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: site.timeZone,
});

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

export function formatDate(iso: string): string {
  return dayMonthYear.format(new Date(iso));
}

export function formatFull(iso: string): string {
  return full.format(new Date(iso));
}

/** "12 min ago", "Yesterday", then a plain date once it is over a week old. */
export function formatRelative(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  const mins = Math.floor((now - then) / 60_000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  const sameYear = new Date(then).getUTCFullYear() === new Date(now).getUTCFullYear();
  return sameYear ? dayMonth.format(then) : dayMonthYear.format(then);
}

/** How long a story has before Instagram removes it. */
export function formatTimeLeft(expiresAt: string, now = Date.now()): string {
  const mins = Math.max(0, Math.floor((new Date(expiresAt).getTime() - now) / 60_000));
  if (mins < 60) return `${Math.max(1, mins)} min left`;
  return `${Math.floor(mins / 60)} hr left`;
}

export function formatCount(n: number): string {
  return compact.format(n);
}
