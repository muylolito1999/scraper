export interface DateRange {
  from: string; // YYYY-MM-DD
  to: string;
}

export function toSortable(date: string): string {
  const [day, month, year] = date.trim().split('/');
  return year ? `${year}-${month}-${day}` : '9999-99-99';
}

export function inRange(date: string, range: DateRange): boolean {
  const iso = toSortable(date);
  return iso >= range.from && iso <= range.to;
}

const dateInRome = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome' });
const timeInRome = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit',
});

export function kickOff(timestamp: string | number) {
  const instant = new Date(timestamp);
  return { date: dateInRome.format(instant), time: timeInRome.format(instant) };
}
