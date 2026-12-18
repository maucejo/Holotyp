export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

export interface Clock {
  /** Current date in the user's time zone. */
  today(): CalendarDate;
}

export interface IdGenerator {
  uuid(): string;
}
