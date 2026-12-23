const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The wall clock in an IANA zone. Throws a RangeError for a zone that doesn't exist. */
export function localClock(now: Date, timeZone: string): { date: string; weekday: number; hour: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit" }).formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, weekday: DAYS.indexOf(get("weekday")), hour: Number(get("hour")) };
}

export function isTimeZone(value: string): boolean {
  try {
    localClock(new Date(0), value);
    return true;
  } catch {
    return false;
  }
}
