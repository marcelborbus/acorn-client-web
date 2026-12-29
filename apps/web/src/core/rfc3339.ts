/**
 * Port of AcornKit/Coding.swift (RFC3339).
 * Uses Howard Hinnant civil calendar algorithms for exact, locale-independent
 * UTC epoch millisecond parsing and formatting.
 * Zero DOM/Node dependencies.
 */

const RFC3339_RE =
  /^(\d{4})-(\d{2})-(\d{2})[Tt](\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,9}))?([Zz]|([+-])(\d{2}):(\d{2}))$/;

const MS_PER_SECOND = 1000;
const SECONDS_PER_DAY = 86_400;
const MS_PER_DAY = SECONDS_PER_DAY * MS_PER_SECOND;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function daysInMonth(year: number, month: number): number {
  switch (month) {
    case 1:
    case 3:
    case 5:
    case 7:
    case 8:
    case 10:
    case 12:
      return 31;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    case 2:
      return isLeapYear(year) ? 29 : 28;
    default:
      return 0;
  }
}

/** Howard Hinnant: days since 1970-01-01 from proleptic Gregorian date. */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400; // [0, 399]
  const mp = month > 2 ? month - 3 : month + 9; // [0, 11]
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1; // [0, 365]
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy; // [0, 146096]
  return era * 146097 + doe - 719468;
}

/** Howard Hinnant: proleptic Gregorian date from days since 1970-01-01. */
function civilFromDays(days: number): { year: number; month: number; day: number } {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097; // [0, 146096]
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  ); // [0, 399]
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)); // [0, 365]
  const mp = Math.floor((5 * doy + 2) / 153); // [0, 11]
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1; // [1, 31]
  const month = mp < 10 ? mp + 3 : mp - 9; // [1, 12]
  const year = month <= 2 ? y + 1 : y;
  return { year, month, day };
}

function pad(value: number, width: number): string {
  const s = Math.trunc(value).toString();
  return s.length >= width ? s : '0'.repeat(width - s.length) + s;
}

/**
 * Parses an RFC 3339 timestamp with 0-9 fractional digits and `Z` or `±HH:MM` offset.
 * Returns rounded UTC epoch milliseconds, or `null` if invalid.
 */
export function parseRFC3339(input: string): number | null {
  const m = RFC3339_RE.exec(input);
  if (!m) {
    return null;
  }

  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6]);
  const fracRaw = m[7];
  const tzSign = m[9];
  const tzHour = m[10] !== undefined ? Number(m[10]) : 0;
  const tzMinute = m[11] !== undefined ? Number(m[11]) : 0;

  if (month < 1 || month > 12) return null;
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) return null;
  if (hour < 0 || hour > 23) return null;
  if (minute < 0 || minute > 59) return null;
  if (second < 0 || second > 59) return null;

  let offsetSeconds = 0;
  if (tzSign !== undefined) {
    if (tzHour > 23 || tzMinute > 59) return null;
    const magnitude = tzHour * 3600 + tzMinute * 60;
    offsetSeconds = tzSign === '+' ? magnitude : -magnitude;
  }

  const days = daysFromCivil(year, month, day);
  const localSeconds = days * SECONDS_PER_DAY + hour * 3600 + minute * 60 + second;
  const utcSeconds = localSeconds - offsetSeconds;

  let fracMs = 0;
  if (fracRaw !== undefined) {
    const nanos = Number(fracRaw.padEnd(9, '0'));
    fracMs = Math.floor((nanos + 500_000) / 1_000_000);
  }

  return utcSeconds * MS_PER_SECOND + fracMs;
}

/**
 * Formats UTC epoch milliseconds as RFC 3339 (`YYYY-MM-DDTHH:MM:SS.mmmZ`).
 */
export function formatRFC3339(ms: number): string {
  const rounded = Math.round(ms);
  const days = Math.floor(rounded / MS_PER_DAY);
  const msOfDay = rounded - days * MS_PER_DAY;

  const { year, month, day } = civilFromDays(days);
  const totalSeconds = Math.floor(msOfDay / MS_PER_SECOND);
  const millis = msOfDay - totalSeconds * MS_PER_SECOND;
  const hour = Math.floor(totalSeconds / 3600);
  const minute = Math.floor((totalSeconds % 3600) / 60);
  const second = totalSeconds % 60;

  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}T${pad(hour, 2)}:${pad(minute, 2)}:${pad(second, 2)}.${pad(millis, 3)}Z`;
}
