const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export function getIstNow(now: Date = new Date()): Date {
  return new Date(now.getTime() + IST_OFFSET_MS);
}

export function formatIstDate(date: Date): string {
  const ist = getIstNow(date);
  return ist.toISOString().slice(0, 10);
}

export function getIstDayOfWeek(dateStr: string): number {
  // Parse YYYY-MM-DD in UTC midnight; weekday matches IST calendar day
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
}

export function isSundayDate(dateStr: string): boolean {
  return getIstDayOfWeek(dateStr) === 0;
}

export function getAllowedReattemptDates(now: Date = new Date()): string[] {
  const dates: string[] = [];
  for (let offset = 0; offset <= 3; offset++) {
    const candidate = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
    const formatted = formatIstDate(candidate);
    if (!isSundayDate(formatted)) {
      dates.push(formatted);
    }
  }
  return dates;
}

export function resolveDayOffsetToIstDate(
  dayOffset: number,
  now: Date = new Date()
): { date: string; adjustedFromSunday: boolean; validWindow: boolean } {
  if (!Number.isInteger(dayOffset) || dayOffset < 0 || dayOffset > 3) {
    const target = new Date(now.getTime() + Math.max(0, dayOffset) * 24 * 60 * 60 * 1000);
    return {
      date: formatIstDate(target),
      adjustedFromSunday: false,
      validWindow: false,
    };
  }
  const target = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);
  const formatted = formatIstDate(target);
  if (isSundayDate(formatted)) {
    return {
      date: formatted,
      adjustedFromSunday: true,
      validWindow: false,
    };
  }
  return {
    date: formatted,
    adjustedFromSunday: false,
    validWindow: true,
  };
}

export function isValidReattemptDate(dateStr: string, now: Date = new Date()): {
  ok: boolean;
  reason?: 'INVALID_FORMAT' | 'SUNDAY' | 'OUT_OF_WINDOW';
} {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return { ok: false, reason: 'INVALID_FORMAT' };
  }
  if (isSundayDate(dateStr)) {
    return { ok: false, reason: 'SUNDAY' };
  }
  const allowed = getAllowedReattemptDates(now);
  if (!allowed.includes(dateStr)) {
    return { ok: false, reason: 'OUT_OF_WINDOW' };
  }
  return { ok: true };
}
