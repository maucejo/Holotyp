export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

/** Date of a moment in the user's time zone. */
export function localDate(moment: Date): CalendarDate {
  return { year: moment.getFullYear(), month: moment.getMonth() + 1, day: moment.getDate() };
}

/** `YYYY-MM-DD` */
export function toIsoDate({ year, month, day }: CalendarDate): string {
  const pad = (value: number, length: number) => String(value).padStart(length, "0");
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

/** Whether a text is an existing date, written `YYYY-MM-DD`. */
export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

export interface Clock {
  /** Current date in the user's time zone. */
  today(): CalendarDate;
}

export interface IdGenerator {
  uuid(): string;
}
