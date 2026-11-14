/**
 * Posting times, Lagos time (UTC+1 all year, no daylight saving).
 * 8 a day, every two hours from 7:30am to 9:30pm.
 */
export const SLOTS_LAGOS = ['07:30', '09:30', '11:30', '13:30', '15:30', '17:30', '19:30', '21:30'];

const LAGOS_OFFSET_MS = 3600_000;

function slotsForLagosDay(dayStartUtc: number): number[] {
  return SLOTS_LAGOS.map((t) => {
    const [h, m] = t.split(':').map(Number);
    return dayStartUtc + (h * 60 + m) * 60_000 - LAGOS_OFFSET_MS;
  });
}

/** The next free posting time at least a few minutes from now. */
export function nextFreeSlot(taken: number[], now = Date.now()): number {
  const busy = new Set(taken);
  const lagosNow = new Date(now + LAGOS_OFFSET_MS);
  const todayUtcMidnight = Date.UTC(lagosNow.getUTCFullYear(), lagosNow.getUTCMonth(), lagosNow.getUTCDate());
  for (let day = 0; day < 14; day++) {
    for (const s of slotsForLagosDay(todayUtcMidnight + day * 86_400_000)) {
      if (s > now + 3 * 60_000 && !busy.has(s)) return s;
    }
  }
  return now + 15 * 86_400_000;
}

export function formatLagos(ms: number): string {
  return new Intl.DateTimeFormat('en-NG', {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos',
  }).format(ms);
}
