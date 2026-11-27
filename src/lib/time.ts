/**
 * The lab's calendar is America/Sao_Paulo. The API wants every moment with a UTC offset and answers in UTC, so this
 * is the one place that turns "what the wall clock of the lab said" into an instant and back.
 */

export const LAB_TIME_ZONE = "America/Sao_Paulo";

const wallClock = new Intl.DateTimeFormat("en-US", {
  timeZone: LAB_TIME_ZONE,
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

interface Wall {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function wallOf(utcMs: number): Wall {
  const found: Record<string, number> = {};
  for (const part of wallClock.formatToParts(new Date(utcMs))) {
    if (part.type !== "literal") found[part.type] = Number(part.value);
  }
  return {
    year: found.year ?? 0,
    month: found.month ?? 0,
    day: found.day ?? 0,
    hour: found.hour ?? 0,
    minute: found.minute ?? 0,
  };
}

/** Minutes the lab's wall clock is ahead of UTC at an instant (-180 for UTC-3). */
export function offsetMinutesAt(utcMs: number): number {
  const wall = wallOf(utcMs);
  const asIfUtc = Date.UTC(wall.year, wall.month - 1, wall.day, wall.hour, wall.minute);
  return Math.round((asIfUtc - Math.floor(utcMs / 60000) * 60000) / 60000);
}

export function formatOffset(minutes: number): string {
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, "0")}:${String(abs % 60).padStart(2, "0")}`;
}

const pad = (n: number, width = 2): string => String(n).padStart(width, "0");

/** "2026-12-07" from an instant, as the lab's calendar sees it: 22:00 on 31 October there is still 31 October. */
export function labDay(instant: string | Date): string {
  const wall = wallOf(new Date(instant).getTime());
  return `${pad(wall.year, 4)}-${pad(wall.month)}-${pad(wall.day)}`;
}

/** "2026-12-07 08:05" */
export function formatLabDateTime(instant: string | Date): string {
  const wall = wallOf(new Date(instant).getTime());
  return `${pad(wall.year, 4)}-${pad(wall.month)}-${pad(wall.day)} ${pad(wall.hour)}:${pad(wall.minute)}`;
}

/** The value a <input type="datetime-local"> shows: "2026-12-07T08:05". */
export function toLocalInput(instant: string | Date): string {
  return formatLabDateTime(instant).replace(" ", "T");
}

const LOCAL_INPUT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

/** "2026-12-04T09:00" (the lab's wall clock) as the API wants it: "2026-12-04T09:00:00-03:00". Null if it is not a date. */
export function fromLocalInput(value: string): string | null {
  const match = LOCAL_INPUT.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  if (new Date(guess).getUTCMonth() !== month - 1) return null; // 31 February
  // The offset depends on the instant, which depends on the offset: take one step, and look again for a clock change.
  const firstTry = offsetMinutesAt(guess);
  const offset = offsetMinutesAt(guess - firstTry * 60000);
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:00${formatOffset(offset)}`;
}

/** The first moment of a day of the lab, for a filter: "2026-12-04" => "2026-12-04T00:00:00-03:00". */
export function startOfLabDay(day: string): string | null {
  return fromLocalInput(`${day}T00:00`);
}

/** The first moment of the day after: a filter "to" is exclusive, so "until 4 December" is "before 5 December". */
export function startOfNextLabDay(day: string): string | null {
  const parsed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!parsed || startOfLabDay(day) === null) return null; // not a day of the calendar: 31 February would roll over into March
  const next = new Date(Date.UTC(Number(parsed[1]), Number(parsed[2]) - 1, Number(parsed[3]) + 1));
  return startOfLabDay(next.toISOString().slice(0, 10));
}

export function todayInLab(now: Date = new Date()): string {
  return labDay(now);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-03-01" => "Mar 2026" */
export function formatMonth(day: string): string {
  const [year, month] = day.split("-");
  return `${MONTHS[Number(month) - 1] ?? "?"} ${year ?? ""}`.trim();
}
