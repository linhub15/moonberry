import moment from "moment-timezone";

export const genders = ["Girl", "Boy", "Other"] as const;
export type Child = {
  id: string;
  name: string;
  birthdate: string | null;
  gender: (typeof genders)[number] | null;
};

// Compare calendar dates without letting daylight saving changes shorten a day.
export function ageUnits(birthdate: string | null, today: string) {
  if (!birthdate) return null;
  const birth = moment.utc(birthdate, "YYYY-MM-DD", true);
  const date = moment.utc(today, "YYYY-MM-DD", true);
  const days = date.diff(birth, "days");
  if (!Number.isFinite(days) || days < 0) return null;
  const months = date.diff(birth, "months");
  return { days, months };
}

export function babyAge(birthdate: string | null, today: string) {
  const age = ageUnits(birthdate, today);
  if (!age) return null;
  const { days, months } = age;
  if (months >= 3) return months + " months";
  if (days <= 7) return days === 1 ? "1 day" : days + " days";
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? "1 week" : weeks + " weeks";
}
