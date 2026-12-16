import moment from "moment-timezone";

export class InputError extends Error {}

export function namedZone(value?: string) {
  return value && moment.tz.zone(value) ? value : undefined;
}

export function localDate(ms: number, zone: string) {
  return moment.tz(ms, zone);
}

export function localDay(date: string, zone: string) {
  return moment.tz(date, "YYYY-MM-DD", true, zone).startOf("day");
}

export function localISO(ms: number, zone: string) {
  return localDate(ms, zone).format("YYYY-MM-DDTHH:mm:ss.SSSZ");
}

export function instant(value: string, zone?: string) {
  if (/(Z|[+-]\d\d:\d\d)$/.test(value)) {
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) throw new InputError("Invalid timestamp.");
    return ms;
  }
  const rules = zone && moment.tz.zone(zone);
  if (!rules)
    throw new InputError("Supply an IANA timezone such as America/Edmonton for local times.");
  const wall = Date.parse(value + "Z");
  const matches = [...new Set(rules.offsets)]
    .map((offset) => wall + offset * 60000)
    .filter((ms) => Number.isFinite(ms) && ms - rules.utcOffset(ms) * 60000 === wall);
  const [match] = matches;
  if (match === undefined || matches.length !== 1)
    throw new InputError(
      matches.length
        ? "This time occurs twice. Include an explicit UTC offset."
        : "This local time does not exist. Check the date and timezone.",
    );
  return match;
}

export function eventInstant(value: string, zone?: string, now = Date.now()) {
  const ms = instant(value, zone);
  if (ms > now + 60000) {
    const here = zone ?? "UTC";
    throw new InputError(
      `Future time: ${localISO(ms, here)}. Current time in ${here} is ${localISO(now, here)}. Check the date and retry the user's local time without a guessed offset.`,
    );
  }
  return ms;
}

export function journalClock(zone: string) {
  const local = (ms: number) => localDate(ms, zone);
  return {
    local,
    time: (ms: number) => local(ms).format("h:mm A"),
    dateInput: (ms: number) => local(ms).format("YYYY-MM-DDTHH:mm"),
  };
}
