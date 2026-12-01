const DAY_SECONDS = 86400;

function isLeapYear(year) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year, month) {
  if(month === 2) return isLeapYear(year) ? 29 : 28;
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

export function parseDate(text) {
  if(typeof text !== 'string') return null;
  const match = text.trim().match(/^(\d{4})[-:.\/](\d{1,2})[-:.\/](\d{1,2})$/);
  if(!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  if(month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

export function formatDate(date) {
  if(!date) return null;
  return `${String(date.year).padStart(4, '0')}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}

// Days since 1970-01-01, independent of the host time zone (Howard Hinnant's algorithm).
export function dateToEpochDay({ year, month, day }) {
  const adjustedYear = year - (month <= 2 ? 1 : 0);
  const era = Math.floor(adjustedYear / 400);
  const yearOfEra = adjustedYear - era * 400;
  const dayOfYear = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1;
  const dayOfEra = yearOfEra * 365 + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100) + dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

export function epochDayToDate(epochDay) {
  const days = Math.floor(epochDay) + 719468;
  const era = Math.floor(days / 146097);
  const dayOfEra = days - era * 146097;
  const yearOfEra = Math.floor((dayOfEra - Math.floor(dayOfEra / 1460) + Math.floor(dayOfEra / 36524) - Math.floor(dayOfEra / 146096)) / 365);
  const year = yearOfEra + era * 400;
  const dayOfYear = dayOfEra - (365 * yearOfEra + Math.floor(yearOfEra / 4) - Math.floor(yearOfEra / 100));
  const monthPart = Math.floor((5 * dayOfYear + 2) / 153);
  const day = dayOfYear - Math.floor((153 * monthPart + 2) / 5) + 1;
  const month = monthPart + (monthPart < 10 ? 3 : -9);
  return { year: year + (month <= 2 ? 1 : 0), month, day };
}

export function addDays(date, count) {
  return epochDayToDate(dateToEpochDay(date) + count);
}

export function parseTimeOfDay(text) {
  if(typeof text !== 'string') return null;
  const match = text.trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,](\d{1,6}))?)?$/);
  if(!match) return null;
  const hours = Number(match[1]), minutes = Number(match[2]), seconds = Number(match[3] ?? 0);
  if(hours > 23 || minutes > 59 || seconds > 59) return null;
  const fraction = match[4] ? Number(`0.${match[4]}`) : 0;
  return hours * 3600 + minutes * 60 + seconds + fraction;
}

export function formatTimeOfDay(seconds) {
  if(!Number.isFinite(seconds)) return null;
  const whole = Math.round(((seconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS);
  const hours = Math.floor(whole / 3600) % 24;
  const minutes = Math.floor(whole % 3600 / 60);
  const rest = whole % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

export function startSeconds(date, timeOfDay) {
  if(!date || !Number.isFinite(timeOfDay)) return null;
  return dateToEpochDay(date) * DAY_SECONDS + timeOfDay;
}

export function splitAbsolute(seconds) {
  const day = Math.floor(seconds / DAY_SECONDS);
  return { date: epochDayToDate(day), timeOfDay: seconds - day * DAY_SECONDS };
}

export function formatAbsolute(seconds) {
  if(!Number.isFinite(seconds)) return '时间未定';
  const { date, timeOfDay } = splitAbsolute(seconds);
  return `${formatDate(date)} ${formatTimeOfDay(timeOfDay)}`;
}

export { DAY_SECONDS };
